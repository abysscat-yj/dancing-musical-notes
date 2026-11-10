// 曲谱解析：ABC 文本 → abcjs 排版(SVG) + 每个声部的音符事件(时间, 位置)
const ABCJS = window.ABCJS;

export const U = 0.01; // 1 个 SVG 单位 = 0.01 世界单位

/**
 * 把多行 ABC 合并成"每个声部一整行"，让曲谱成为一条不换行的长卷轴。
 * 已有 %%dn-staffwidth 的曲谱视为已经是单行，原样返回。
 */
export function toSingleLine(abc) {
  if (/^%%dn-staffwidth/m.test(abc)) return abc;
  const lines = abc.split(/\r?\n/);
  const k = lines.findIndex((l) => /^K:/.test(l));
  if (k < 0) return abc;
  const head = lines.slice(0, k + 1), bodies = new Map();
  let cur = '_';
  for (const raw of lines.slice(k + 1)) {
    let l = raw.replace(/%.*$/, '').trim();
    if (!l) continue;
    const m = l.match(/^\[V:\s*([^\]\s]+)[^\]]*\]\s*(.*)$/) || l.match(/^V:\s*(\S+)\s*$/);
    if (m) { cur = m[1]; l = m[2] || ''; }
    if (/^[A-Za-z]:/.test(l)) { head.push(l); continue; }
    if (!bodies.has(cur)) bodies.set(cur, []);
    bodies.get(cur).push(l.replace(/\\$/, ''));
  }
  if ([...bodies.values()].every((b) => b.length <= 1)) return abc;
  const joined = [...bodies.entries()].map(([id, b]) => [id, b.join(' ').replace(/\|\s*\|(?!\])/g, '|')]);
  const bars = Math.max(...joined.map(([, b]) => (b.match(/\|/g) || []).length));
  const notes = Math.max(...joined.map(([, b]) => (b.match(/[A-Ga-g]/g) || []).length));
  const width = Math.round(Math.max(bars * 170, notes * 22) + 200);
  return [...head.slice(0, -1), `%%dn-staffwidth ${width}`, '%%titleleft true', head[head.length - 1],
    ...joined.map(([id, b]) => (id === '_' ? b : `[V:${id}] ${b}`))].join('\n');
}

/**
 * 解析 ABC 曲谱。
 * opts.onsets：可选，每个声部每个落点的时间（秒，来自 MIDI）；不给则用 abcjs 按 Q: 计算的时间。
 * 返回 { visualObj, svg, width, height, duration, voices: [{ id, events: [{ t, x, y, heads }] }] }
 * 其中 x/y 已转换为谱面坐标（页面左上角为原点，y 向下为负）。
 */
export function parseScore(abcText, { staffWidth = 1100, onsets = null, duration = null } = {}) {
  abcText = toSingleLine(abcText);
  const sw = abcText.match(/^%%dn-staffwidth\s+(\d+)/m); // 自定义指令：谱表宽度（单行长卷轴用）
  if (sw) staffWidth = +sw[1];
  const host = document.getElementById('abc-host');
  host.innerHTML = '';
  const visualObj = ABCJS.renderAbc(host, abcText, {
    add_classes: true,
    staffwidth: staffWidth,
    scale: 1,
    paddingtop: 220, paddingbottom: 200, paddingleft: 120, paddingright: 120,
  })[0];
  const svg = host.querySelector('svg');
  if (!visualObj || !svg) throw new Error('曲谱解析失败，请检查 ABC 语法');
  const width = parseFloat(svg.getAttribute('width'));
  const height = parseFloat(svg.getAttribute('height'));

  // abcjs 的时间轴：SVG 元素 → 毫秒
  const msBySvg = new Map();
  const timings = visualObj.setTiming();
  for (const ev of timings) {
    if (ev.type !== 'event') continue;
    for (const group of ev.elements) for (const svgEl of group) if (!msBySvg.has(svgEl)) msBySvg.set(svgEl, ev.milliseconds);
  }

  // 按 谱表→声部 的顺序遍历所有音符（多行时把同一声部跨行拼起来）
  const voiceMap = new Map();
  for (const line of visualObj.lines) {
    if (!line.staff) continue;
    line.staff.forEach((staff, si) => staff.voices.forEach((voice, vi) => {
      const key = si * 16 + vi;
      if (!voiceMap.has(key)) voiceMap.set(key, []);
      const out = voiceMap.get(key);
      for (const el of voice) {
        if (el.el_type !== 'note' || el.rest || !el.abselem) continue;
        const pitches = el.pitches || [];
        if (pitches.length && pitches.every((p) => p.endTie)) continue; // 连音线的后半段不算新的落点
        const heads = (el.abselem.notePositions || []).map((p) => ({ x: p.x * U, y: -p.y * U }));
        if (!heads.length) continue;
        out.push({ el, heads });
      }
    }));
  }

  const voices = [];
  [...voiceMap.entries()].sort((a, b) => a[0] - b[0]).forEach(([key, list], vIdx) => {
    const ons = onsets?.[vIdx];
    const events = [];
    list.forEach(({ el, heads }, k) => {
      let t;
      if (ons) t = ons[k];
      else { const ms = msBySvg.get(el.abselem.elemset?.[0]); t = ms == null ? undefined : ms / 1000; }
      if (t == null || !isFinite(t)) return;
      const top = heads.reduce((a, b) => (b.y > a.y ? b : a)); // 和弦时小球落在最高的符头上
      events.push({ t, x: top.x, y: top.y, heads });
    });
    if (ons && ons.length !== list.length) console.warn(`声部 ${vIdx}: MIDI 落点 ${ons.length} 个，谱面音符 ${list.length} 个`);
    events.sort((a, b) => a.t - b.t);
    if (events.length) voices.push({ id: key, events });
  });
  if (!voices.length) throw new Error('曲谱中没有找到音符');

  const end = timings.length ? timings[timings.length - 1].milliseconds / 1000 : 0;
  const lastNote = Math.max(...voices.map((v) => v.events[v.events.length - 1].t));
  return { visualObj, svg, width, height, duration: duration ?? Math.max(end, lastNote + 0.5), voices };
}

/**
 * 把 SVG 曲谱栅格化为若干张纹理切片（避免超出 GPU 纹理尺寸上限）。
 * 返回 { scale, tiles: [{ canvas, y0, h }] }，y0/h 为 SVG 单位。
 */
/** 纸带范围（SVG 单位）：以谱表系统为准，上方预留标题空间；左右以谱表起止为准 */
export const BAND = { padTop: 190, padBottom: 190, padX: 80, fadeX: 300, feather: 16 }; // 上下都留出标题区

/**
 * 量出谱表系统的实际范围（含谱号、连谱号、力度记号、上下加线音符）。
 * 必须在 SVG 还挂在页面里时调用。返回 { left, right, top, bottom, staffTop, staffBottom }（SVG 单位）
 */
export function measureBand(svg) {
  const width = parseFloat(svg.getAttribute('width')), height = parseFloat(svg.getAttribute('height'));
  const sr = svg.getBoundingClientRect(), k = width / sr.width;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const el of svg.querySelectorAll('g.measure, g.grpSym, .abcjs-staff, .abcjs-staff-extra, .abcjs-note, .abcjs-brace, .abcjs-bar')) {
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) continue;
    x0 = Math.min(x0, r.left); x1 = Math.max(x1, r.right); y0 = Math.min(y0, r.top); y1 = Math.max(y1, r.bottom);
  }
  if (!isFinite(x0)) return { left: 0, right: width, top: 0, bottom: height, staffTop: 0, staffBottom: height };
  const staffTop = (y0 - sr.top) * k, staffBottom = (y1 - sr.top) * k;
  return {
    left: Math.max(0, (x0 - sr.left) * k - BAND.padX), right: Math.min(width, (x1 - sr.left) * k + BAND.padX),
    top: Math.max(0, staffTop - BAND.padTop), bottom: Math.min(height, staffBottom + BAND.padBottom),
    staffTop, staffBottom,
  };
}

/** 实际铺纸的范围：谱表上下的留白按 k 缩放（k = 1 时与 band 一致；标题位置仍按 band 计算） */
export function paperBand(band, kTop = 1, kBottom = kTop, height = Infinity) {
  if (band.staffTop == null) return band;
  return { ...band, top: Math.max(0, band.staffTop - BAND.padTop * kTop), bottom: Math.min(height, band.staffBottom + BAND.padBottom * kBottom) };
}

/** 半透明纸带：只铺在谱表系统范围内，上下边缘柔和，开头 / 结尾逐渐淡入淡出（与饰线一致） */
function paperFill(g, theme, px, py, w, h, band, scale) {
  const a = theme.paperAlpha ?? 1;
  g.clearRect(0, 0, w, h);
  const L = band.left * scale - px, R = band.right * scale - px, T = band.top * scale - py, B = band.bottom * scale - py;
  const f = BAND.feather * scale, fx = BAND.fadeX * scale;
  const gy = g.createLinearGradient(0, T, 0, B);
  const fy = Math.min(0.49, f / (B - T));
  gy.addColorStop(0, 'rgba(0,0,0,0)');
  gy.addColorStop(fy, `rgba(0,0,0,${a})`);
  gy.addColorStop(1 - fy, `rgba(0,0,0,${a})`);
  gy.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gy;
  g.fillRect(0, Math.max(0, T), w, Math.min(h, B) - Math.max(0, T));
  const gx = g.createLinearGradient(L, 0, R, 0);
  const fxr = Math.min(0.49, fx / (R - L));
  gx.addColorStop(0, 'rgba(0,0,0,0)');
  gx.addColorStop(fxr, 'rgba(0,0,0,1)');
  gx.addColorStop(1 - fxr, 'rgba(0,0,0,1)');
  gx.addColorStop(1, 'rgba(0,0,0,0)');
  g.globalCompositeOperation = 'destination-in';
  g.fillStyle = gx;
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = theme.paper;
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'source-over';
}

export async function rasterize(score, theme, maxTex = 8192) {
  const { svg, width, height } = score;
  // 总像素预算约 6400 万，分辨率上限 4x
  const scale = Math.min(4, Math.max(1.5, Math.sqrt(64e6 / (width * height))));
  const clone = svg.cloneNode(true);
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('viewBox', `0 0 ${width} ${height}`);
  clone.setAttribute('width', width * scale);
  clone.setAttribute('height', height * scale);
  clone.setAttribute('color', theme.ink); // Verovio 的音符默认继承 fill / currentColor
  clone.setAttribute('fill', theme.ink);
  // 曲名等页眉由我们自己的标题系统绘制（可编辑文字 / 字体），这里去掉排版引擎自带的
  for (const el of clone.querySelectorAll('.pgHead, .pgFoot, .abcjs-title, .abcjs-subtitle, .abcjs-composer, .abcjs-rhythm, .abcjs-text')) el.remove();
  let str = new XMLSerializer().serializeToString(clone);
  str = str.replaceAll('currentColor', theme.ink).replaceAll('#000000', theme.ink);
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(str);
  await img.decode();

  const tilePx = Math.min(4096, maxTex);
  const totalW = Math.ceil(width * scale), totalH = Math.ceil(height * scale);
  const tiles = [];
  for (let py = 0; py < totalH; py += tilePx) {
    for (let px = 0; px < totalW; px += tilePx) {
      const w = Math.min(tilePx, totalW - px), h = Math.min(tilePx, totalH - py);
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const g = c.getContext('2d');
      paperFill(g, theme, px, py, w, h, paperBand(score.band || { left: 0, right: width, top: 0, bottom: height }, theme.widthTop ?? 1, theme.widthBottom ?? 1, height), scale);
      g.drawImage(img, px, py, w, h, 0, 0, w, h);
      tiles.push({ canvas: c, x0: px / scale, y0: py / scale, w: w / scale, h: h / scale });
    }
  }
  return { scale, tiles };
}
