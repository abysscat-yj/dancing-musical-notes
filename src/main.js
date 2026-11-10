import { Stage } from './scene.js';
import { LOOKS, buildLook } from './look.js';
import { buildGui, loadSavedLook, saveTemplate } from './gui.js';
import { rasterize } from './score.js';
import { listLibrary, sourceFromLibrary, sourceFromFiles, loadSource } from './library.js';
import { reportSummary } from './align.js';
import { renderMidi, SYNTH_VERSION, hashBytes, wavBlob } from './synth.js';
import { Player } from './audio.js';
import { startRecording, download } from './recorder.js';

const $ = (id) => document.getElementById(id);
const stage = new Stage($('stage'));
const player = new Player();
let score = null;
let recording = null;
let library = [];

// Look：每首曲库曲目一份（library/<slug>/look.json，控制台改动自动保存）；
// 没有保存过的曲目 / 导入的曲子从"通用默认"开始（浏览器 localStorage）。
// 调试：URL ?look=预设名 时固定使用该预设，不读也不写任何保存。
const q = new URLSearchParams(location.search);
const pinned = q.get('look') && LOOKS[q.get('look')] ? q.get('look') : null;
const templateLook = () => loadSavedLook() || buildLook({});
const look = pinned ? buildLook(LOOKS[pinned]) : templateLook();
stage.setLook(look);
/** 纸色 / 墨色 / 留白变了：重新栅格化当前曲谱（排队执行，只保留最后一次的结果） */
function paperChanged() {
  if (!score) return;
  paperBusy = paperBusy.then(async () => {
    const s = score, key = JSON.stringify(paperTheme());
    const e = [...pieces.values()].find((x) => x.score === s);
    if (e?.tex?.key === key) return; // 已经是这个样子
    const tex = await rasterize(s, paperTheme(), stage.maxTextureSize);
    if (e) e.tex = { key, tex };
    if (s === score && key === JSON.stringify(paperTheme())) stage.setTiles(tex, s);
  }).catch(fail);
}
const paperTheme = () => ({ paper: look.colors.paper, ink: look.colors.ink, paperAlpha: look.paper.alpha, widthTop: look.paper.widthTop ?? 1, widthBottom: look.paper.widthBottom ?? 1 });
let paperBusy = Promise.resolve();
const pieces = new Map(); // slug → { src, prepared, score, tex: { key, tex }, audio }
let loadSeq = 0;

let current = null; // 当前曲目在曲库中的条目（配置与文字都保存到它名下）
const display = { title: '', subtitle: '', tagline: '' };
const songName = () => current ? (current.meta?.title || current.slug) : '自定义曲目';

/* ---------- 配置保存：改动后 0.5 秒写入当前曲目；切歌前先把未写完的写掉 ---------- */
let pendingSave = null; // { item, timer }
function persistLook() {
  if (pinned) return gui.setSaveState(`调试模式（?look=${pinned}）：不保存`, 'warn');
  if (pendingSave) clearTimeout(pendingSave.timer);
  pendingSave = { item: current, timer: setTimeout(flushLook, 500) };
  gui.setSaveState('保存中…');
}
function flushLook({ beacon = false } = {}) {
  if (!pendingSave) return;
  const { item, timer } = pendingSave;
  clearTimeout(timer);
  pendingSave = null;
  const body = JSON.stringify(look);
  if (!item) { saveTemplate(look); gui.setSaveState('已保存为通用默认（导入的曲子没有曲库目录）', 'ok'); return; }
  item.look = JSON.parse(body);
  const url = `/api/library/look?slug=${encodeURIComponent(item.slug)}`;
  if (beacon) { navigator.sendBeacon(url, new Blob([body], { type: 'application/json' })); return; }
  fetch(url, { method: 'POST', body })
    .then((r) => { if (item === current) gui.setSaveState(r.ok ? `✓ 已自动保存到「${item.meta?.title || item.slug}」` : '保存失败', r.ok ? 'ok' : 'err'); })
    .catch(() => gui.setSaveState('保存失败：本地服务没有运行？', 'err'));
}
addEventListener('pagehide', () => { flushLook({ beacon: true }); flushDisplay({ beacon: true }); });

/** 把整份配置换成 next（切歌 / 恢复通用默认时） */
function applyLook(next) {
  gui.applyLook(next);
  stage.setLook(look);
  stage.refreshTitle();
  syncRecEnd();
}

/* ---------- 曲目文字：改完自动写回 meta.json ---------- */
let pendingDisplay = null;
function flushDisplay({ beacon = false } = {}) {
  if (!pendingDisplay) return;
  const { item, timer, text } = pendingDisplay;
  clearTimeout(timer);
  pendingDisplay = null;
  const url = `/api/library/meta?slug=${encodeURIComponent(item.slug)}`, body = JSON.stringify({ display: text });
  item.meta = { ...item.meta, display: text };
  if (beacon) { navigator.sendBeacon(url, new Blob([body], { type: 'application/json' })); return; }
  fetch(url, { method: 'POST', body }).then((r) => status(r.ok ? `文字已保存到 library/${item.slug}/meta.json` : '文字保存失败')).catch(() => status('文字保存失败：本地服务没有运行？'));
}

const gui = buildGui(look, {
  onChange: persistLook,
  saveTemplate: () => { if (pinned) return; saveTemplate(look); gui.setSaveState('★ 已设为新曲目的默认配置', 'ok'); },
  resetToTemplate: () => {
    applyLook(templateLook());
    paperChanged();
    persistLook();
  },
  onPaper: () => paperChanged(),
  onPath: () => stage.setPath(look.paper.path, look.paper.curve),
  onTitle: () => stage.refreshTitle(),
  onOutput: () => { stage.resize(); stage.refreshTitle(); },
  onTiming: () => syncTimeline(),
  display,
  onDisplay: () => {
    stage.setDisplay({ ...stage.display, ...display });
    if (!current) return status('导入的曲子没有曲库目录，文字只在本次有效');
    if (pendingDisplay) clearTimeout(pendingDisplay.timer);
    pendingDisplay = { item: current, text: { ...display }, timer: setTimeout(flushDisplay, 400) };
  },
});

/** 曲目文字：meta.display 优先；否则用曲名 + 作曲 */
function displayFromMeta(meta, title) {
  const d = meta.display || {};
  return { title: d.title ?? title, subtitle: d.subtitle ?? meta.composer ?? '', tagline: d.tagline ?? '', captions: meta.captions || [] };
}

const status = (msg) => ($('status').textContent = msg);
const fail = (err) => { console.error(err); status('错误：' + err.message); };

/** 解码录音文件，并按 offset（录音中音乐第 0 秒所在位置）对齐 */
async function decodeAudio(url, offset) {
  const buf = await player.ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
  if (!offset) return buf;
  const sr = buf.sampleRate, shift = Math.round(offset * sr);
  const out = player.ctx.createBuffer(buf.numberOfChannels, Math.max(1, buf.length - shift), sr);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const a = buf.getChannelData(c), o = out.getChannelData(c);
    for (let i = 0; i < o.length; i++) { const j = i + shift; o[i] = j >= 0 && j < a.length ? a[j] : 0; }
  }
  return out;
}

/*
 * 加载流程（切换曲目要快、而且不能串台）：
 *  - 每次加载取一个序号，只有"最新一次"的加载才允许改画面 / 换音频 / 写状态；
 *    之前那首还没做完的工作照常在后台做完并进缓存，切回来时直接用。
 *  - 曲库曲目的排版结果、纸带纹理、音频都按 slug 缓存在内存里。
 *  - MIDI 混音最慢（几十秒），第一次合成后存成 library/<slug>/.cache/*.wav，之后刷新页面也是秒开。
 */
let engraveQueue = Promise.resolve();
/** 排版引擎（Verovio / abcjs）共用页面里的同一个容器，必须一首一首来 */
const serial = (fn) => { const p = engraveQueue.then(fn, fn); engraveQueue = p.catch(() => {}); return p; };

/** 解析出一首曲子的音频 AudioBuffer（不改动播放器） */
async function audioFor(audio, src, slug, say) {
  if (audio.kind === 'abcjs') { say('合成钢琴音频…'); return player.synthAbc(audio.visualObj); }
  if (audio.kind === 'file') { say('解码录音…'); return decodeAudio(audio.url, audio.offset); }
  const bytes = src.midi || src.score?.data;
  const name = slug && bytes ? `audio-v${SYNTH_VERSION}-${hashBytes(bytes)}.wav` : null;
  const url = name && `library/${encodeURIComponent(slug)}/.cache/${name}`;
  if (url) {
    try {
      const r = await fetch(url, { cache: 'no-store' });
      if (r.ok) { say('读取混音缓存…'); return await player.ctx.decodeAudioData(await r.arrayBuffer()); }
    } catch { /* 没有缓存就重新合成 */ }
  }
  const buf = await renderMidi(audio.midi, { onProgress: say });
  if (url) fetch(`/api/library/cache?slug=${encodeURIComponent(slug)}&name=${encodeURIComponent(name)}`, { method: 'POST', body: wavBlob(buf) }).catch(() => {});
  return buf;
}

/** 加载任意来源的曲目（曲库条目 / 本地文件 / ABC 文本）。entry：曲库缓存条目（自定义曲目为 null） */
async function loadPiece(src, entry = null) {
  const my = ++loadSeq;
  const alive = () => my === loadSeq;
  const say = (m) => { if (alive()) status(m); };
  player.pause();
  player.loadBuffer(null); // 新曲子的音频准备好之前保持静音，绝不能继续放上一首
  let prepared = entry?.prepared;
  if (!prepared) {
    prepared = serial(() => loadSource(src, say));
    if (entry) { entry.prepared = prepared.catch((e) => { entry.prepared = null; throw e; }); entry.prepared.catch(() => {}); }
  }
  let res;
  try { res = await prepared; } catch (e) { if (!alive()) return; throw e; }
  if (!alive()) return;
  const { score: s, audio, abc } = res;
  if (entry) entry.score = s;
  if (abc != null) $('abc').value = abc;
  const key = JSON.stringify(paperTheme());
  let tex = entry?.tex?.key === key ? entry.tex.tex : null;
  if (!tex) {
    say('生成纸带纹理…');
    tex = await rasterize(s, paperTheme(), stage.maxTextureSize);
    if (entry) entry.tex = { key, tex };
    if (!alive()) return;
  }
  stage.setTiles(tex, s);
  stage.setScore(s);
  score = s;
  const d = displayFromMeta(s.meta || {}, s.title);
  Object.assign(display, { title: d.title, subtitle: d.subtitle, tagline: d.tagline });
  gui.controllersRecursive().forEach((c) => c.updateDisplay());
  stage.setDisplay(d);
  const meta = s.meta || {};
  stage.setPieceBackdrop({ theme: meta.backdrop || 'none', scenes: meta.scenes || [], base: entry ? `library/${encodeURIComponent(entry.slug)}/` : '' });
  window.__report = s.report;
  $('report').textContent = reportSummary(s.report);
  stage.setMusicOffset(0);
  player.t0 = 0;
  syncTimeline();
  const ready = () => {
    const n = s.voices.reduce((k, v) => k + v.events.length, 0);
    status(`就绪 · ${s.title} · ${s.voices.length} 颗球 · ${n} 个落点 · ${s.duration.toFixed(1)}s`);
  };
  try {
    let buf = entry?.buffer;
    if (!buf) {
      // 音频的 Promise 也进缓存：中途切走时它继续在后台合成，切回来不用从头再来
      const job = entry?.audio || audioFor(audio, src, entry?.slug, say);
      if (entry) { entry.audio = job.then((b) => (entry.buffer = b)).catch((e) => { entry.audio = null; throw e; }); entry.audio.catch(() => {}); }
      buf = await job;
    }
    if (!alive()) return;
    player.loadBuffer(buf);
    syncTimeline();
    ready();
  } catch (err) {
    if (!alive()) return;
    console.warn(err);
    syncTimeline();
    status('音频合成失败，将静音播放：' + err.message);
  }
}

/** 第一声：音频里第一个非静音采样 与 第一个落点 中较早者 */
function firstSoundTime() {
  const firstNote = Math.min(...score.voices.map((v) => v.events[0]?.t ?? Infinity));
  const b = player.buffer;
  if (!b) return firstNote;
  const a = b.getChannelData(0), thr = 0.004;
  for (let i = 0; i < a.length; i += 32) if (Math.abs(a[i]) > thr) return Math.min(i / b.sampleRate, firstNote);
  return firstNote;
}

/** 按 Look.timing 计算开头裁剪，并同步播放器的时间轴 */
function syncTimeline() {
  if (!score) return;
  const T = look.timing || {};
  stage.setMusicOffset(T.trimSilence === false ? 0 : Math.max(0, firstSoundTime() - 0.08));
  player.lead = stage.audioLead;
  player.total = stage.total;
  syncRecEnd();
  stage.refreshTitle(); // 标题位置跟随开场镜头，时间轴变了要重新摆放
}

async function loadById(id) {
  if (id === 'custom') { $('editor').hidden = false; return; }
  const item = library.find((it) => it.slug === id);
  if (!item) throw new Error('曲库里没有：' + id);
  flushLook(); flushDisplay(); // 上一首没写完的配置 / 文字先保存
  current = item;
  gui.setSong(songName());
  if (!pinned) {
    applyLook(item.look ? buildLook(item.look) : templateLook());
    gui.setSaveState(item.look ? '已载入本曲保存的配置 · 改动自动保存' : '本曲还没有单独配置：使用通用默认 · 改动后自动保存为本曲配置');
  }
  if (!pieces.has(id)) pieces.set(id, { slug: id });
  const entry = pieces.get(id);
  if (!entry.prepared) {
    const my = loadSeq;
    status('读取曲库文件…');
    entry.src = await sourceFromLibrary(item);
    if (my !== loadSeq || current !== item) return; // 读取期间又切了别的曲子
  }
  await loadPiece(entry.src, entry);
}

/* ---------- UI 事件 ---------- */
$('score').onchange = (e) => loadById(e.target.value).catch(fail);
$('edit').onclick = () => ($('editor').hidden = !$('editor').hidden);
$('apply').onclick = () => {
  if (current) { flushLook(); flushDisplay(); current = null; gui.setSong(songName()); $('score').value = 'custom'; }
  const data = new TextEncoder().encode($('abc').value).buffer;
  loadPiece({ name: '自定义 ABC', meta: { title: '自定义' }, score: { name: 'custom.abc', data } }).catch(fail);
};
$('file').onchange = async (e) => {
  if (!e.target.files.length) return;
  $('score').value = 'custom';
  flushLook(); flushDisplay();
  current = null;
  gui.setSong(songName());
  loadPiece(await sourceFromFiles(e.target.files)).catch(fail);
};
$('report-dl').onclick = () => score && download(new Blob([JSON.stringify(score.report, null, 2)], { type: 'application/json' }), 'report.json');
const togglePlay = () => (player.playing ? player.pause() : player.play());
$('play').onclick = togglePlay;
$('restart').onclick = () => player.seek(0);
$('seek').oninput = (e) => player.seek(+e.target.value * player.total);
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && recording) { e.preventDefault(); return stopRecordingSoon(); }
  if (e.target.closest?.('input, textarea, select, [contenteditable]')) return; // 在输入框里打字（标题等）时不触发快捷键
  if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
  if (e.key === 'h' || e.key === 'H') { $('panel').classList.toggle('hidden'); document.querySelector('.lil-gui.root')?.classList.toggle('hidden'); }
});

/* ---------- 录制 ---------- */
// 录制终点：存在本曲配置里（look.timing.recordEnd，时间轴秒，0 = 录到曲终）。到点前声音与画面一起淡出。
const fmt = (x, dec = 0) => { const m = Math.floor(x / 60), sec = x - m * 60; return `${m}:${(dec ? sec.toFixed(dec) : String(Math.floor(sec))).padStart(dec ? 3 + dec : 2, '0')}`; };
const parseTime = (str) => {
  const v = String(str).trim(), m = v.match(/^(\d+)[:：](\d+(?:\.\d+)?)$/);
  const x = m ? +m[1] * 60 + +m[2] : +v;
  return Number.isFinite(x) && x > 0 ? x : 0;
};
const recordEnd = () => { const e = look.timing.recordEnd || 0; return e > 0 && e < player.total ? e : player.total; };
function syncRecEnd() {
  const e = look.timing.recordEnd || 0;
  if (document.activeElement !== $('rec-end')) $('rec-end').value = e > 0 ? fmt(e, 1) : '';
  const mark = $('seek-end');
  mark.hidden = !(e > 0 && player.total && e < player.total);
  if (!mark.hidden) mark.style.left = `calc(${(e / player.total) * 100}% + ${8 - 16 * (e / player.total)}px)`; // 对齐滑块圆点的中心
}
const setRecEnd = (e) => { look.timing.recordEnd = Math.max(0, Math.round(e * 10) / 10); syncRecEnd(); persistLook(); };
$('rec-end').onchange = () => setRecEnd(parseTime($('rec-end').value));
$('rec-end').onkeydown = (e) => { if (e.key === 'Enter') e.target.blur(); };
$('rec-end-here').onclick = () => setRecEnd(player.time());
$('rec-end-clear').onclick = () => setRecEnd(0);

/** 提前结束：从现在起 dur 秒内声音与画面淡出，然后停止录制 */
function stopRecordingSoon(dur = 0.8) {
  if (!recording || recording.stopping) return;
  recording.stopping = true;
  const e = Math.min(recording.end, player.time() + dur);
  recording.end = e;
  stage.endAt = e; stage.endFade = Math.max(0.05, e - player.time());
  player.fadeOutAt(e, stage.endFade);
  $('rec-stop').disabled = true;
  $('rec-stop').textContent = '淡出中…';
}

let recStarting = false;
$('record').onclick = async () => {
  if (recording) return stopRecordingSoon();
  if (!score || recStarting) return;
  recStarting = true;
  try { await beginRecording(); } catch (e) { abortRecording(); fail(e); } finally { recStarting = false; }
};
async function beginRecording() {
  player.pause();
  stage.setFixedSize(stage.outputSize());
  await player.seek(0);
  const end = recordEnd(), early = end < player.total - 0.05;
  stage.endAt = end; stage.endFade = early ? 1.2 : null;
  stage.render(0);
  recording = startRecording($('stage'), player.recDest.stream, 60);
  recording.end = end;
  $('record').classList.add('on');
  $('record').textContent = '■ 停止录制';
  $('panel').classList.add('hidden');
  $('rec-stop').disabled = false;
  $('rec-stop').textContent = '■ 在这里结束';
  $('rec-hud').hidden = false;
  await player.play();
  if (!recording) return; // 起播前已经被取消
  recording.started = true;
  if (early) player.fadeOutAt(end, 1.2);
}
/** 开始录制的过程中出错：恢复界面，丢弃半截录制 */
function abortRecording() {
  const r = recording;
  recording = null;
  r?.stop().catch(() => {});
  restoreAfterRecording();
}
function restoreAfterRecording() {
  stage.endAt = stage.endFade = null;
  stage.setFixedSize(null);
  $('rec-hud').hidden = true;
  $('record').classList.remove('on');
  $('record').textContent = '● 录制视频';
  $('panel').classList.remove('hidden');
}
$('rec-stop').onclick = () => stopRecordingSoon();
/** 本地时间戳：20261109-1530-12 */
const stamp = (d = new Date(), p = (x) => String(x).padStart(2, '0')) => `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}-${p(d.getSeconds())}`;
async function finishRecording() {
  const r = recording;
  recording = null;
  player.pause();
  const title = current?.meta?.title || current?.slug || 'video'; // 现在就取：转换期间可能已经切到别的曲子
  const { blob, ext } = await r.stop();
  restoreAfterRecording();
  const name = `dancing-notes-${title}-${stamp()}`;
  // 浏览器录出的是分片 MP4 / WebM，剪映、相册不认：交给本地服务用 ffmpeg 转成标准 MP4 再下载
  status(`录制完成（${(blob.size / 1e6).toFixed(0)} MB），正在转换为标准 MP4（剪映 / 相册兼容），约需视频时长的 1/3…`);
  try {
    const res = await fetch(`/api/finalize?name=${encodeURIComponent(name)}`, { method: 'POST', body: blob }).then((r) => r.json());
    if (!res.ok) throw new Error(res.error || '转换失败');
    const a = document.createElement('a');
    a.href = res.url;
    a.download = `${name}.mp4`;
    a.click();
    status(`已导出标准 MP4（${(res.size / 1e6).toFixed(0)} MB）· 同时保存在 ${res.file}`);
  } catch (e) {
    console.warn('finalize failed', e);
    download(blob, `${name}-原始.${ext}`);
    status(`转换失败（${e.message}），已下载浏览器原始录制文件，可能无法直接导入剪映`);
  }
}

/* ---------- 主循环 ---------- */
function frame() {
  if (window.__exporting) return requestAnimationFrame(frame);
  const t = player.time();
  // 录到终点，或录制途中播放被打断（空格暂停 / 切换曲目）→ 收尾并导出已录的部分
  if (recording && (t >= recording.end || (recording.started && !player.playing))) finishRecording();
  else if (player.playing && t >= player.total) player.pause();
  if (recording) {
    $('rec-time').textContent = `${fmt(Math.min(t, recording.end))} / ${fmt(recording.end)}`;
    $('rec-bar').style.width = `${Math.min(100, (t / recording.end) * 100)}%`;
  }
  stage.render(t);
  $('play').textContent = player.playing ? '❚❚ 暂停' : '▶ 播放';
  if (player.total && document.activeElement !== $('seek')) $('seek').value = t / player.total;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// 供逐帧导出 / 调试使用：window.renderAt(秒)
window.renderAt = (t) => stage.render(t);
window.__app = { stage, player };
// 调试：渲染某一时刻的 1080p 画面并存到 out/snaps/<name>.jpg
window.snap = async (t, name = 'snap') => {
  window.__exporting = true;
  stage.setFixedSize(stage.outputSize());
  stage.render(t);
  const blob = await new Promise((r) => stage.renderer.domElement.toBlob(r, 'image/jpeg', 0.9));
  await fetch(`/export/snap?name=${encodeURIComponent(name)}`, { method: 'POST', body: blob });
  stage.setFixedSize(null);
  window.__exporting = false;
  return name;
};

(async () => {
  library = await listLibrary();
  $('score').replaceChildren(
    ...library.map((it) => new Option(`${it.meta?.title || it.slug}${it.meta?.composer ? ' · ' + it.meta.composer : ''}`, it.slug)),
    new Option('自定义（编辑 ABC / 导入文件）', 'custom'),
  );
  const want = q.get('score');
  const first = library.find((it) => it.slug === want) || library[0];
  if (!first) { status('曲库为空：把曲子放进 library/<名称>/ 或点「导入」'); return; }
  $('score').value = first.slug;
  await loadById(first.slug);
})().catch(fail);
