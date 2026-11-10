// Verovio 排版：MusicXML / MXL / MEI → 单行长卷轴 SVG + 每个符头的真实坐标 + 谱面时间轴 + 谱面 MIDI
const VEROVIO = 'https://cdn.jsdelivr.net/npm/verovio@6.4.1/dist/';
let toolkit = null;

/** 懒加载 Verovio（约 6MB wasm，首次加载后缓存） */
export function verovio() {
  toolkit ??= (async () => {
    const { default: createModule } = await import(VEROVIO + 'verovio-module.mjs');
    const { VerovioToolkit } = await import(VEROVIO + 'verovio.mjs');
    return new VerovioToolkit(await createModule());
  })();
  return toolkit;
}

/* ---------------- MXL（zip）解压：用浏览器自带的 DecompressionStream ---------------- */
async function inflateRaw(bytes) {
  const ds = new DecompressionStream('deflate-raw');
  const out = new Response(new Blob([bytes]).stream().pipeThrough(ds));
  return new Uint8Array(await out.arrayBuffer());
}
async function unzip(buf) {
  const d = new Uint8Array(buf), v = new DataView(buf);
  let eocd = -1;
  for (let i = d.length - 22; i >= Math.max(0, d.length - 66000); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('MXL 文件损坏（找不到 zip 目录）');
  const n = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const files = new Map(), dec = new TextDecoder();
  for (let k = 0; k < n; k++) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true), extraLen = v.getUint16(p + 30, true), cmtLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = dec.decode(d.subarray(p + 46, p + 46 + nameLen));
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const raw = d.subarray(start, start + size);
    files.set(name, method === 8 ? () => inflateRaw(raw) : async () => raw);
    p += 46 + nameLen + extraLen + cmtLen;
  }
  return files;
}
/** .mxl → MusicXML 文本 */
export async function mxlToXml(buf) {
  const files = await unzip(buf);
  const dec = new TextDecoder();
  let root = null;
  if (files.has('META-INF/container.xml')) {
    const c = dec.decode(await files.get('META-INF/container.xml')());
    root = c.match(/full-path="([^"]+)"/)?.[1];
  }
  root ??= [...files.keys()].find((f) => /\.(musicxml|xml)$/i.test(f) && !f.startsWith('META-INF'));
  if (!root || !files.has(root)) throw new Error('MXL 中没有找到 MusicXML 文件');
  return dec.decode(await files.get(root)());
}

/** 只保留指定的声部（part id 或 part-name，大小写不敏感） */
export function filterParts(xml, keep) {
  if (!keep?.length) return xml;
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const want = keep.map((k) => String(k).toLowerCase());
  const ids = new Set();
  for (const sp of doc.querySelectorAll('part-list > score-part')) {
    const id = sp.getAttribute('id'), name = sp.querySelector('part-name')?.textContent?.trim().toLowerCase();
    if (want.includes(id.toLowerCase()) || (name && want.includes(name))) ids.add(id);
    else sp.remove();
  }
  if (!ids.size) throw new Error(`meta.parts 中的声部都没找到：${keep.join(', ')}`);
  for (const p of doc.querySelectorAll('score-partwise > part')) if (!ids.has(p.getAttribute('id'))) p.remove();
  return new XMLSerializer().serializeToString(doc);
}

/** 读出各声部（供界面 / meta 参考） */
export function listParts(xml) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  return [...doc.querySelectorAll('part-list > score-part')].map((sp) => ({ id: sp.getAttribute('id'), name: sp.querySelector('part-name')?.textContent?.trim() || '' }));
}

/**
 * 排版。data：MusicXML / MEI 文本。
 * 返回 { svg(元素), width, height, notes: [{ id, x, y, staff, ms, durMs, pitch }], midi: Uint8Array, title, expanded }
 * x/y 为 SVG 单位（左上角为原点，y 向下）。只包含真正发声的起音（连音线后半段不在其中）。
 */
export async function engrave(data, { layout = {}, unrollRepeats = true } = {}) {
  const tk = await verovio();
  tk.resetXmlIdSeed(1);
  tk.setOptions({
    breaks: 'none', adjustPageWidth: true, adjustPageHeight: true, header: 'none', footer: 'none', svgViewBox: false,
    scale: 40, pageMarginTop: 100, pageMarginBottom: 450, pageMarginLeft: 450, pageMarginRight: 450, // 页边距按 scale 缩放（×0.4）
    spacingLinear: 0.32, spacingNonLinear: 0.6, spacingStaff: 14, mdivAll: true,
    svgAdditionalAttribute: ['tie@startid', 'tie@endid'], // 用来识别连音线的后半段
    // 反复记号：按实际演奏顺序把反复段展开成线性小节，单行卷轴一路向前，不会在反复处"跳回去"
    expand: '', expandAlways: unrollRepeats, expandNever: !unrollRepeats,
    ...layout,
  });
  if (!tk.loadData(data)) throw new Error('Verovio 无法解析该乐谱：' + tk.getLog().slice(0, 300));
  const svgText = tk.renderToSVG(1);
  const timemap = tk.renderToTimemap({ includeMeasures: false, includeRests: false });
  const midiB64 = tk.renderToMIDI();

  const host = document.getElementById('abc-host');
  host.innerHTML = svgText;
  const svg = host.querySelector('svg');
  // 关掉页眉后 Verovio 会裁掉顶部页边距：自己在上方补出空白（放标题），所有内容整体下移
  const PAD_TOP = 200;
  const wrap = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  wrap.setAttribute('transform', `translate(0,${PAD_TOP})`);
  for (const ch of [...svg.childNodes]) if (ch.nodeName !== 'defs' && ch.nodeName !== 'desc') wrap.appendChild(ch);
  svg.appendChild(wrap);
  svg.setAttribute('height', parseFloat(svg.getAttribute('height')) + PAD_TOP + 'px');
  const width = parseFloat(svg.getAttribute('width')), height = parseFloat(svg.getAttribute('height'));
  const srcMeasures = (data.split('</part>')[0].match(/<measure\b/g) || []).length; // 只数第一个声部
  const expanded = srcMeasures > 0 && svg.querySelectorAll('g.measure').length > srcMeasures;
  const sr = svg.getBoundingClientRect();
  const k = width / sr.width;

  // 起音时间：timemap 的 on 列表
  const onMs = new Map(), offMs = new Map();
  for (const e of timemap) {
    for (const id of e.on || []) if (!onMs.has(id)) onMs.set(id, e.tstamp);
    for (const id of e.off || []) offMs.set(id, e.tstamp);
  }
  // 连音线的后半段不是新的起音，不落球
  const tieEnds = new Set([...svg.querySelectorAll('g.tie')].map((t) => (t.getAttribute('data-endid') || '').replace(/^#/, '')).filter(Boolean));
  const notes = [];
  for (const g of svg.querySelectorAll('g.note')) {
    if (!onMs.has(g.id) || tieEnds.has(g.id)) continue;
    if (g.closest('g.graceGrp')) continue; // 装饰音不落球
    const head = g.querySelector('.notehead') || g;
    const r = head.getBoundingClientRect();
    const measure = g.closest('g.measure');
    const staffEl = g.closest('g.staff');
    const staves = measure ? [...measure.children].filter((c) => c.classList?.contains('staff')) : [];
    const staff = Math.max(1, staves.indexOf(staffEl) + 1);
    const ms = onMs.get(g.id);
    notes.push({
      id: g.id, staff, ms, durMs: (offMs.get(g.id) ?? ms) - ms,
      x: (r.x + r.width / 2 - sr.x) * k, y: (r.y + r.height / 2 - sr.y) * k,
      pitch: tk.getMIDIValuesForElement(g.id)?.pitch ?? 60,
    });
  }
  if (!notes.length) throw new Error('排版成功但没有找到可落点的音符');
  const bin = atob(midiB64), midi = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) midi[i] = bin.charCodeAt(i);
  const title = new DOMParser().parseFromString(data, 'application/xml').querySelector('work-title, movement-title')?.textContent?.trim() || '';
  return { svg, width, height, notes, midi, title, expanded };
}
