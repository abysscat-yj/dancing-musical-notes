// MIDI 导入：解析 .mid → 音符 / 速度表 → 量化记谱 → 写出 MusicXML（旋律 + 低音两行谱，每个音符带稳定 ID）
// 小球落点时间直接按 ID 取 MIDI 的真实时间（含变速），与合成音频严格同步。

/* ---------------- 解析 ---------------- */
export function parseMidi(buf) {
  const d = new Uint8Array(buf);
  const dv = new DataView(buf);
  const str = (i, n) => String.fromCharCode(...d.subarray(i, i + n));
  if (str(0, 4) !== 'MThd') throw new Error('不是有效的 MIDI 文件');
  const ntr = dv.getUint16(10), div = dv.getUint16(12);
  if (div & 0x8000) throw new Error('暂不支持 SMPTE 时间格式的 MIDI');
  const vlq = (p) => { let v = 0, b; do { b = d[p.i++]; v = (v << 7) | (b & 127); } while (b & 128); return v; };
  const dec = new TextDecoder();
  let i = 14;
  const tempos = [], tracks = [];
  let timeSig = [4, 4], keySig = { sf: 0, minor: false };
  for (let tr = 0; tr < ntr && i < d.length; tr++) {
    if (str(i, 4) !== 'MTrk') break;
    const len = dv.getUint32(i + 4);
    const p = { i: i + 8 }, end = p.i + len;
    i = end;
    let t = 0, rs = 0, name = '';
    const on = new Map(), notes = [], prog = new Array(16).fill(0), vol = new Array(16).fill(100), pan = new Array(16).fill(64);
    while (p.i < end) {
      t += vlq(p);
      let st = d[p.i];
      if (st === 0xff) {
        const ty = d[p.i + 1]; p.i += 2;
        const ln = vlq(p), data = d.subarray(p.i, p.i + ln); p.i += ln;
        if (ty === 0x51) tempos.push({ tick: t, uspq: (data[0] << 16) | (data[1] << 8) | data[2] });
        else if (ty === 0x58 && t === 0) timeSig = [data[0], 2 ** data[1]];
        else if (ty === 0x59 && t === 0) keySig = { sf: (data[0] << 24) >> 24, minor: !!data[1] };
        else if (ty === 0x03 && !name) name = dec.decode(data);
        continue;
      }
      if (st === 0xf0 || st === 0xf7) { p.i++; p.i += vlq(p); continue; }
      if (st & 0x80) { rs = st; p.i++; }
      const hi = rs & 0xf0, ch = rs & 15;
      if (hi === 0xc0) { prog[ch] = d[p.i++]; continue; }
      if (hi === 0xd0) { p.i++; continue; }
      const a = d[p.i], b = d[p.i + 1]; p.i += 2;
      if (hi === 0xb0) { if (a === 7) vol[ch] = b; if (a === 10) pan[ch] = b; continue; }
      const key = ch * 128 + a;
      if (hi === 0x90 && b > 0) {
        if (on.has(key)) { const o = on.get(key); notes.push({ ...o, dur: t - o.tick }); }
        on.set(key, { tick: t, pitch: a, vel: b, ch, program: prog[ch], vol: vol[ch], pan: pan[ch] });
      } else if (hi === 0x80 || hi === 0x90) {
        const o = on.get(key);
        if (o) { on.delete(key); notes.push({ ...o, dur: Math.max(1, t - o.tick) }); }
      }
    }
    for (const o of on.values()) notes.push({ ...o, dur: div });
    notes.sort((x, y) => x.tick - y.tick || y.pitch - x.pitch);
    if (notes.length) tracks.push({ name, notes, drums: notes.every((n) => n.ch === 9) });
  }
  tempos.sort((a, b) => a.tick - b.tick);
  if (!tempos.length || tempos[0].tick > 0) tempos.unshift({ tick: 0, uspq: 500000 });
  // 速度表 → 秒
  let sec = 0;
  for (let k = 0; k < tempos.length; k++) {
    if (k) sec += ((tempos[k].tick - tempos[k - 1].tick) * tempos[k - 1].uspq) / div / 1e6;
    tempos[k].sec = sec;
  }
  const toSec = (tick) => {
    let k = tempos.length - 1;
    while (k > 0 && tempos[k].tick > tick) k--;
    return tempos[k].sec + ((tick - tempos[k].tick) * tempos[k].uspq) / div / 1e6;
  };
  for (const tr of tracks) for (const n of tr.notes) { n.t = toSec(n.tick); n.d = toSec(n.tick + n.dur) - n.t; }
  const endTick = Math.max(...tracks.map((tr) => Math.max(...tr.notes.map((n) => n.tick + n.dur))));
  return { div, tempos, timeSig, keySig, tracks, toSec, endTick, duration: toSec(endTick) };
}

/* ---------------- 记谱 ---------------- */
const LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const FLAT_NAMES = [['C', 0], ['D', -1], ['D', 0], ['E', -1], ['E', 0], ['F', 0], ['G', -1], ['G', 0], ['A', -1], ['A', 0], ['B', -1], ['B', 0]];
const SHARP_NAMES = [['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0], ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0]];

function keyAlter(sf) {
  const m = { C: 0, D: 0, E: 0, F: 0, G: 0, A: 0, B: 0 };
  if (sf > 0) for (const l of 'FCGDAEB'.slice(0, sf)) m[l] = 1;
  if (sf < 0) for (const l of 'BEADGCF'.slice(0, -sf)) m[l] = -1;
  return m;
}

function spell(pitch, sf) {
  const [letter, alter] = (sf < 0 ? FLAT_NAMES : SHARP_NAMES)[pitch % 12];
  const oct = Math.floor((pitch - alter - LETTER_PC[letter]) / 12) - 1;
  return { letter, alter, oct };
}

const meanPitch = (tr) => tr.notes.reduce((s, n) => s + n.pitch, 0) / tr.notes.length;

/** 选出旋律声部与低音声部；某小节空着时，从其他乐器借音补齐，让两颗小球一直有落点 */
function pickVoices(midi, barTicks, pref = {}) {
  let mel = midi.tracks.filter((t) => !t.drums);
  if (!mel.length) throw new Error('MIDI 中没有旋律乐器');
  // 钢琴独奏常见"双手在同一轨"：按音高拆成右手 / 左手两轨（分界默认中央 C，可用 meta.midi.splitPitch 调整）
  if (mel.length === 1 || pref.splitPitch != null) {
    const src = mel.length === 1 ? mel[0] : midi.tracks[pref.splitTrack ?? 0];
    const sp = pref.splitPitch ?? 60;
    const rh = { name: 'Right Hand', notes: src.notes.filter((n) => n.pitch >= sp), drums: false };
    const lh = { name: 'Left Hand', notes: src.notes.filter((n) => n.pitch < sp), drums: false };
    if (rh.notes.length && lh.notes.length) {
      return { voices: [{ name: rh.name, clef: 'treble', notes: rh.notes, top: true }, { name: lh.name, clef: 'bass', notes: lh.notes, top: false }], nBars: Math.ceil(midi.endTick / barTicks) };
    }
  }
  const highs = mel.filter((t) => meanPitch(t) >= 60);
  const lead = midi.tracks[pref.melodyTrack] || (highs.length ? highs : mel).reduce((a, b) => (b.notes.length > a.notes.length ? b : a));
  const rest = mel.filter((t) => t !== lead);
  const bass = midi.tracks[pref.bassTrack] || (rest.length ? rest.reduce((a, b) => (meanPitch(b) < meanPitch(a) ? b : a)) : null);
  const others = rest.filter((t) => t !== bass);
  const nBars = Math.ceil(midi.endTick / barTicks);

  const fill = (main, top) => {
    const busy = new Uint8Array(nBars + 1);
    for (const n of main.notes) for (let b = Math.floor(n.tick / barTicks); b <= Math.floor((n.tick + n.dur - 1) / barTicks); b++) busy[b] = 1;
    const out = main.notes.map((n) => ({ ...n }));
    const pool = [...others, ...(top ? (bass ? [bass] : []) : [lead])];
    for (let b = 0; b < nBars; b++) {
      if (busy[b]) continue;
      const cands = pool
        .map((t) => ({ t, ns: t.notes.filter((n) => Math.floor(n.tick / barTicks) === b && (top ? n.pitch >= 55 : n.pitch < 64)) }))
        .filter((c) => c.ns.length);
      if (!cands.length) continue;
      const best = cands.reduce((a, c) => ((top ? meanPitch(c.t) > meanPitch(a.t) : meanPitch(c.t) < meanPitch(a.t)) ? c : a));
      out.push(...best.ns.map((n) => ({ ...n, borrowed: true })));
    }
    return out.sort((a, b) => a.tick - b.tick || b.pitch - a.pitch);
  };
  const voices = [{ name: lead.name || 'Melody', clef: 'treble', notes: fill(lead, true), top: true }];
  if (bass) voices.push({ name: bass.name || 'Bass', clef: meanPitch(bass) < 60 ? 'bass' : 'treble', notes: fill(bass, false), top: false });
  return { voices, nBars };
}

/** 把一个声部的音符量化为 [{s, e, pitches, t}]（单位：16 分音符），保证不重叠 */
function quantize(notes, unit, top) {
  const groups = new Map();
  for (const n of notes) {
    const s = Math.round(n.tick / unit);
    if (!groups.has(s)) groups.set(s, []);
    groups.get(s).push(n);
  }
  const items = [...groups.entries()].sort((a, b) => a[0] - b[0]).map(([s, ns]) => {
    ns.sort((a, b) => b.pitch - a.pitch);
    const borrowed = ns.some((n) => n.borrowed);
    // 保留和弦（最多 4 个音；借来的音只取最高 / 最低音）。小球落在哪个音由 meta.balls 决定（默认高音谱最高、低音谱最低）
    const pick = borrowed ? (top ? ns.slice(0, 1) : ns.slice(-1)) : top ? ns.slice(0, 4) : ns.slice(-4);
    const lead = pick[0];
    const e = Math.max(s + 1, Math.round((lead.tick + lead.dur) / unit));
    return { s, e, pitches: [...new Set(pick.map((n) => n.pitch))].sort((a, b) => a - b), t: Math.min(...ns.map((n) => n.t)) };
  });
  for (let k = 0; k < items.length - 1; k++) items[k].e = Math.min(items[k].e, items[k + 1].s);
  return items;
}

const ALIGN = { 16: 16, 12: 4, 8: 8, 6: 2, 4: 2, 3: 1, 2: 1, 1: 1 };
function splitLen(s, len) {
  const out = [];
  while (len > 0) {
    const L = [16, 12, 8, 6, 4, 3, 2, 1].find((l) => l <= len && s % ALIGN[l] === 0);
    out.push(L);
    s += L; len -= L;
  }
  return out;
}

/* ---------------- MusicXML 写出 ---------------- */
const TYPE = { 1: ['16th', 0], 2: ['eighth', 0], 3: ['eighth', 1], 4: ['quarter', 0], 6: ['quarter', 1], 8: ['half', 0], 12: ['half', 1], 16: ['whole', 0] };
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * 一个谱表的全部小节。返回 { bars: [[piece...]], onsets: Map(id → 秒) }
 * piece = { pos, len, rest, heads:[{letter,alter,oct,acc}], ids, tieStart, tieStop }
 */
function voicePieces(items, nBars, barUnits, sf, staff) {
  const keyMap = keyAlter(sf);
  const bars = [];
  const onsets = new Map();
  let k = 0, onsetNo = 0;
  for (let b = 0; b < nBars; b++) {
    const b0 = b * barUnits, b1 = b0 + barUnits;
    const state = new Map(); // 本小节内的临时记号状态：letter+oct → alter
    const out = [];
    let cur = b0;
    const push = (len, make) => {
      for (const [j, L] of splitLen(cur - b0, len).entries()) { out.push({ pos: cur - b0, len: L, ...make(j) }); cur += L; }
    };
    while (cur < b1) {
      while (k < items.length && items[k].e <= cur) k++;
      const it = items[k];
      if (!it || it.s >= b1) { push(b1 - cur, () => ({ rest: true })); break; }
      if (it.s > cur) { push(it.s - cur, () => ({ rest: true })); continue; }
      const segEnd = Math.min(it.e, b1);
      const isStart = it.s === cur;
      const pieces = splitLen(cur - b0, segEnd - cur).length;
      let ids = null;
      if (isStart) {
        const base = `s${staff}n${++onsetNo}`;
        ids = it.pitches.map((_, i) => `${base}${i ? 'c' + i : ''}`);
        onsets.set(ids[0], it.t);
      }
      const heads = it.pitches.slice().reverse().map((p) => { // 高音在前
        const n = spell(p, sf);
        const id = n.letter + n.oct;
        const curAlt = state.has(id) ? state.get(id) : keyMap[n.letter];
        let acc = null;
        if (isStart && curAlt !== n.alter) { acc = n.alter === 1 ? 'sharp' : n.alter === -1 ? 'flat' : 'natural'; state.set(id, n.alter); }
        return { ...n, acc };
      });
      const contIn = !isStart, contOut = it.e > segEnd;
      push(segEnd - cur, (j) => ({
        heads: j === 0 ? heads : heads.map((h) => ({ ...h, acc: null })),
        ids: j === 0 ? ids : null,
        tieStop: j > 0 || contIn,
        tieStart: j < pieces - 1 || contOut,
      }));
    }
    beam(out, barUnits);
    bars.push(out);
  }
  return { bars, onsets };
}

/** 按拍分组加符杠（8 分及更短的连续音符） */
function beam(pieces, barUnits) {
  const beat = barUnits % 6 === 0 && barUnits !== 12 ? 6 : 4; // 6/8、12/8 按附点四分音符分组
  const groups = new Map();
  for (const p of pieces) {
    const g = Math.floor(p.pos / beat);
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(p);
  }
  for (const list of groups.values()) {
    let run = [];
    const flush = () => {
      if (run.length >= 2) {
        run.forEach((p, i) => { p.beam1 = i === 0 ? 'begin' : i === run.length - 1 ? 'end' : 'continue'; });
        run.forEach((p, i) => {
          if (p.len !== 1) return;
          const prev = run[i - 1]?.len === 1, next = run[i + 1]?.len === 1;
          p.beam2 = prev && next ? 'continue' : prev ? 'end' : next ? 'begin' : i === 0 ? 'forward hook' : 'backward hook';
        });
      }
      run = [];
    };
    for (const p of list) { if (!p.rest && p.len <= 3) run.push(p); else flush(); }
    flush();
  }
}

function pieceXml(p, staff, barUnits) {
  if (p.rest) {
    if (p.len === barUnits && p.pos === 0) return `<note><rest measure="yes"/><duration>${p.len}</duration><voice>${staff}</voice><staff>${staff}</staff></note>`;
    const [type, dot] = TYPE[p.len];
    return `<note><rest/><duration>${p.len}</duration><voice>${staff}</voice><type>${type}</type>${dot ? '<dot/>' : ''}<staff>${staff}</staff></note>`;
  }
  const [type, dot] = TYPE[p.len];
  return p.heads.map((h, i) => {
    const id = p.ids?.[i] ? ` id="${p.ids[i]}"` : '';
    const ties = (p.tieStop ? '<tie type="stop"/>' : '') + (p.tieStart ? '<tie type="start"/>' : '');
    const tied = (p.tieStop ? '<tied type="stop"/>' : '') + (p.tieStart ? '<tied type="start"/>' : '');
    const beams = i === 0 ? (p.beam1 ? `<beam number="1">${p.beam1}</beam>` : '') + (p.beam2 ? `<beam number="2">${p.beam2}</beam>` : '') : '';
    return `<note${id}>${i ? '<chord/>' : ''}<pitch><step>${h.letter}</step>${h.alter ? `<alter>${h.alter}</alter>` : ''}<octave>${h.oct}</octave></pitch>` +
      `<duration>${p.len}</duration>${ties}<voice>${staff}</voice><type>${type}</type>${dot ? '<dot/>' : ''}` +
      `${h.acc ? `<accidental>${h.acc}</accidental>` : ''}<staff>${staff}</staff>${beams}${tied ? `<notations>${tied}</notations>` : ''}</note>`;
  }).join('');
}

/**
 * MIDI → MusicXML（单个 part，多谱表）。
 * 返回 { xml, onsets: Map(音符ID → 秒), staves, duration }
 */
export function midiToMusicXML(midi, { title = 'Untitled', composer = '', melodyTrack, bassTrack, busyNear = 'auto' } = {}) {
  const [num, den] = midi.timeSig;
  const barTicks = (midi.div * 4 * num) / den;
  const unit = midi.div / 4;
  const barUnits = (16 * num) / den;
  if (!Number.isInteger(barUnits)) throw new Error(`暂不支持的拍号 ${num}/${den}`);
  const picked = pickVoices(midi, barTicks, { melodyTrack, bassTrack });
  const nBars = picked.nBars;
  const sf = Math.max(-7, Math.min(7, midi.keySig.sf));
  const qs = picked.voices.map((v) => quantize(v.notes, unit, v.top));
  // 镜头从下方谱表一侧看过去：下方谱表离镜头近、显得大，人眼会把它当主角。
  // 旋律（上方）明显比低音密时（快的一侧），把它换到下方谱表，让"快的"离镜头近。meta.busyNear: true / false / 'auto'
  const swap = picked.voices.length === 2 && busyNear !== false && (busyNear === true || qs[0].length > qs[1].length * 1.3);
  const order = swap ? [1, 0] : picked.voices.map((_, i) => i);
  const voices = order.map((i) => picked.voices[i]);
  const parts = order.map((i, k) => voicePieces(qs[i], nBars, barUnits, sf, k + 1));
  // 小球：旋律永远是第 1 颗（主色），落在和弦最高音；低音落在最低音
  const balls = picked.voices.map((v, i) => ({ staff: order.indexOf(i) + 1, pick: v.top ? 'top' : 'bottom' }));
  const onsets = new Map(parts.flatMap((p) => [...p.onsets]));
  const bpm = Math.round(60e6 / midi.tempos[0].uspq);
  const measures = [];
  for (let b = 0; b < nBars; b++) {
    let x = `<measure number="${b + 1}">`;
    if (b === 0) {
      x += `<attributes><divisions>4</divisions><key><fifths>${sf}</fifths><mode>${midi.keySig.minor ? 'minor' : 'major'}</mode></key>` +
        `<time><beats>${num}</beats><beat-type>${den}</beat-type></time><staves>${voices.length}</staves>` +
        voices.map((v, i) => (v.clef === 'bass' ? `<clef number="${i + 1}"><sign>F</sign><line>4</line></clef>` : `<clef number="${i + 1}"><sign>G</sign><line>2</line></clef>`)).join('') +
        `</attributes>` + (midi.tempos.length === 1 ? `<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${bpm}</per-minute></metronome></direction-type><sound tempo="${bpm}"/></direction>` : `<sound tempo="${bpm}"/>`); // 有变速时不显示固定速度记号
    }
    parts.forEach((p, i) => {
      if (i) x += `<backup><duration>${barUnits}</duration></backup>`;
      x += p.bars[b].map((pc) => pieceXml(pc, i + 1, barUnits)).join('');
    });
    measures.push(x + (b === nBars - 1 ? '<barline location="right"><bar-style>light-heavy</bar-style></barline>' : '') + '</measure>');
  }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0"><work><work-title>${esc(title)}</work-title></work>
<identification>${composer ? `<creator type="composer">${esc(composer)}</creator>` : ''}<encoding><software>Dancing Notes MIDI→MusicXML</software></encoding></identification>
<part-list><score-part id="P1"><part-name print-object="no"></part-name></score-part></part-list>
<part id="P1">${measures.join('\n')}</part></score-partwise>`;
  return { xml, onsets, staves: voices.length, duration: midi.duration, balls, swapped: swap };
}
