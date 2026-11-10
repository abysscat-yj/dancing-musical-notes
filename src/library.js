// 曲库：发现 library/ 下的曲目，并把任意来源（MusicXML / MXL / MEI / MIDI / ABC [+ 演奏 MIDI] [+ 录音]）
// 统一加载成 Score 模型 + 音频来源。
import { parseMidi, midiToMusicXML } from './midi.js';
import { engrave, mxlToXml, filterParts, listParts } from './engrave.js';
import { buildScore } from './align.js';
import { parseScore, measureBand } from './score.js';

const ext = (name = '') => name.toLowerCase().match(/\.[a-z0-9]+$/)?.[0] || '';
export const SCORE_EXT = ['.mxl', '.musicxml', '.xml', '.mei', '.abc'];
export const MIDI_EXT = ['.mid', '.midi'];
export const AUDIO_EXT = ['.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg'];

/** 曲库列表（由本地服务器 /api/library 提供） */
export async function listLibrary() {
  try {
    const r = await fetch('/api/library', { cache: 'no-store' });
    return r.ok ? await r.json() : [];
  } catch { return []; }
}

/** 曲库条目 → 加载源 */
export async function sourceFromLibrary(item) {
  const base = `library/${encodeURIComponent(item.slug)}/`;
  const get = async (f) => {
    const r = await fetch(base + encodeURIComponent(f));
    if (!r.ok) throw new Error(`读取 ${base}${f} 失败（HTTP ${r.status}）`);
    return r.arrayBuffer();
  };
  return {
    name: item.meta?.title || item.slug,
    meta: item.meta || {},
    score: item.score ? { name: item.score, data: await get(item.score) } : null,
    midi: item.midi ? await get(item.midi) : null,
    audioUrl: item.audio ? base + encodeURIComponent(item.audio) : null,
  };
}

/** 本地选择的文件（可多选：谱面 + MIDI + 录音）→ 加载源 */
export async function sourceFromFiles(files) {
  const list = [...files];
  const sc = list.find((f) => SCORE_EXT.includes(ext(f.name)));
  const mi = list.find((f) => MIDI_EXT.includes(ext(f.name)));
  const au = list.find((f) => AUDIO_EXT.includes(ext(f.name)));
  if (!sc && !mi) throw new Error('请选择 MusicXML / MXL / MEI / ABC 谱面或 MIDI 文件');
  const name = (sc || mi).name.replace(/\.[^.]+$/, '');
  return {
    name, meta: { title: name },
    score: sc ? { name: sc.name, data: await sc.arrayBuffer() } : null,
    midi: mi ? await mi.arrayBuffer() : null,
    audioUrl: au ? URL.createObjectURL(au) : null,
  };
}

/**
 * 统一加载。返回 { score, audio, parts, abc }
 *  audio: { kind: 'abcjs', visualObj } | { kind: 'midi', midi } | { kind: 'file', url, offset }
 */
export async function loadSource(src, onStatus = () => {}) {
  const meta = src.meta || {};
  const title = meta.title || src.name || 'Untitled';
  const perf = src.midi ? parseMidi(src.midi) : null;
  const fileAudio = src.audioUrl ? { kind: 'file', url: src.audioUrl, offset: meta.audioOffset || 0 } : null;
  let score, audio, parts = [], abc = null;

  const e = src.score ? ext(src.score.name) : '';
  if (e === '.abc') {
    // ABC：abcjs 兼容通道（Verovio 的 ABC 导入不支持多声部）
    onStatus('排版曲谱（abcjs）…');
    abc = new TextDecoder().decode(src.score.data);
    score = parseScore(abc);
    score.engraver = 'abcjs';
    score.report = { source: 'ABC 谱面速度标记', scoreOnsets: 0, matched: 0, unmatched: [], perfOnsets: 0, unusedPerf: 0, meanHit: 1 };
    score.report.scoreOnsets = score.report.matched = score.voices.reduce((n, v) => n + v.events.length, 0);
    audio = fileAudio || { kind: 'abcjs', visualObj: score.visualObj };
  } else if (e) {
    // MusicXML / MXL / MEI：Verovio 排版；有演奏 MIDI 时对齐到真实演奏时间
    onStatus('读取谱面…');
    let xml = e === '.mxl' ? await mxlToXml(src.score.data) : new TextDecoder().decode(src.score.data);
    if (e !== '.mei') {
      parts = listParts(xml);
      xml = filterParts(xml, meta.parts);
    }
    onStatus('排版曲谱（Verovio，首次需加载引擎）…');
    const eng = await engrave(xml, { layout: meta.layout, unrollRepeats: meta.unrollRepeats !== false });
    onStatus(perf ? '对齐演奏 MIDI…' : '生成时间轴…');
    score = buildScore(eng, { perf, balls: meta.balls, title });
    if (eng.expanded) score.report.notes = (score.report.notes || []).concat('反复记号已展开为线性小节');
    audio = fileAudio || { kind: 'midi', midi: perf || parseMidi(eng.midi.buffer) };
  } else {
    // 只有 MIDI：自动记谱成 MusicXML（每个音符带 ID）→ Verovio 排版 → 按 ID 取真实时间
    onStatus('MIDI 自动记谱…');
    const conv = midiToMusicXML(perf, { title, composer: meta.composer, busyNear: meta.busyNear ?? 'auto', ...(meta.midi || {}) });
    onStatus('排版曲谱（Verovio，首次需加载引擎）…');
    const eng = await engrave(conv.xml, { layout: meta.layout });
    score = buildScore(eng, { onsets: conv.onsets, balls: meta.balls || conv.balls, title, duration: perf.duration });
    if (conv.swapped) (score.report.notes ||= []).push('旋律比低音密：旋律放在下方谱表（离镜头近），低音放在上方');
    audio = fileAudio || { kind: 'midi', midi: perf };
  }
  score.band = measureBand(score.svg); // 此时 SVG 仍挂在页面里，可以量出谱表系统范围
  score.title = title;
  score.meta = meta;
  return { score, audio, parts, abc };
}
