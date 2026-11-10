// 对齐：把排版得到的音符（谱面坐标 + 谱面时间）组织成"每颗球一条落点序列"，
// 并把谱面时间换成真实演奏时间（来自 MIDI），同时生成对齐报告。
import { U } from './score.js';

/**
 * 谱面起音组 ↔ 演奏起音簇 的单调最优对齐（编辑距离 / DTW）。
 * score: [{ ms, pitches:Set }]，perf: [{ t, pitches:Set }]
 * 返回 match: Int32Array(score.length)，未匹配为 -1
 */
function alignSequences(score, perf) {
  const N = score.length, M = perf.length;
  const SKIP_PERF = 0.12, SKIP_SCORE = 0.9;
  const cost = (i, j) => {
    const a = score[i].pitches, b = perf[j].pitches;
    let hit = 0;
    for (const p of a) {
      if (b.has(p)) hit += 1;
      else if (b.has(p + 12) || b.has(p - 12)) hit += 0.5; // 八度记谱差异给部分分
    }
    return 1 - hit / a.size;
  };
  const W = M + 1;
  const D = new Float32Array((N + 1) * W).fill(Infinity);
  const B = new Uint8Array((N + 1) * W); // 1=匹配 2=跳过演奏 3=跳过谱面
  D[0] = 0;
  for (let j = 1; j <= M; j++) { D[j] = j * SKIP_PERF; B[j] = 2; }
  for (let i = 1; i <= N; i++) {
    D[i * W] = i * SKIP_SCORE; B[i * W] = 3;
    for (let j = 1; j <= M; j++) {
      const m = D[(i - 1) * W + j - 1] + cost(i - 1, j - 1);
      const sp = D[i * W + j - 1] + SKIP_PERF;
      const ss = D[(i - 1) * W + j] + SKIP_SCORE;
      let best = m, b = 1;
      if (sp < best) { best = sp; b = 2; }
      if (ss < best) { best = ss; b = 3; }
      D[i * W + j] = best; B[i * W + j] = b;
    }
  }
  const match = new Int32Array(N).fill(-1);
  let i = N, j = M;
  while (i > 0 && j > 0) {
    const b = B[i * W + j];
    if (b === 1) { if (cost(i - 1, j - 1) < 0.75) match[i - 1] = j - 1; i--; j--; }
    else if (b === 2) j--;
    else i--;
  }
  return match;
}

/** 演奏 MIDI → 起音簇（35ms 内视为同时） */
function perfClusters(midi) {
  const notes = midi.tracks.filter((t) => !t.drums).flatMap((t) => t.notes).sort((a, b) => a.t - b.t);
  const out = [];
  for (const n of notes) {
    const last = out[out.length - 1];
    if (last && n.t - last.t < 0.035) last.pitches.add(n.pitch);
    else out.push({ t: n.t, pitches: new Set([n.pitch]) });
  }
  return out;
}

/**
 * 由排版结果构建 Score 模型。
 * eng：engrave() 的返回；opts.onsets：Map(id → 秒)（MIDI 自动记谱时精确对应）；
 * opts.perf：演奏 MIDI（parseMidi 结果，需要对齐）；opts.balls：[{ staff, pick }]
 */
export function buildScore(eng, { onsets = null, perf = null, balls = null, title = '', duration: durHint = 0 } = {}) {
  const staves = [...new Set(eng.notes.map((n) => n.staff))].sort((a, b) => a - b);
  balls ??= staves.slice(0, 4).map((s, i) => ({ staff: s, pick: i > 0 && i === staves.length - 1 ? 'bottom' : 'top' }));

  // 1) 每个时间点一组（全部谱表），用于对齐
  const byMs = new Map();
  for (const n of eng.notes) {
    if (!byMs.has(n.ms)) byMs.set(n.ms, []);
    byMs.get(n.ms).push(n);
  }
  const groups = [...byMs.entries()].sort((a, b) => a[0] - b[0]).map(([ms, ns]) => ({ ms, notes: ns, pitches: new Set(ns.map((n) => n.pitch)) }));

  // 2) 谱面时间 → 真实时间
  const report = { source: '', scoreOnsets: groups.length, matched: groups.length, unmatched: [], perfOnsets: 0, unusedPerf: 0, meanHit: 1 };
  let timeOf;
  if (onsets) {
    report.source = 'MIDI 自动记谱（按音符 ID 精确对应）';
    const tm = new Map(groups.map((g) => [g.ms, g.notes.map((n) => onsets.get(n.id)).find((t) => t != null)]));
    let miss = 0;
    for (const g of groups) if (tm.get(g.ms) == null) { miss++; tm.set(g.ms, g.ms / 1000); }
    report.matched -= miss;
    timeOf = (g) => tm.get(g.ms);
  } else if (perf) {
    report.source = '演奏 MIDI 对齐';
    const pc = perfClusters(perf);
    report.perfOnsets = pc.length;
    const match = alignSequences(groups, pc);
    const T = new Float64Array(groups.length).fill(NaN);
    const used = new Set();
    match.forEach((j, i) => { if (j >= 0) { T[i] = pc[j].t; used.add(j); } });
    report.matched = used.size;
    report.unusedPerf = pc.length - used.size;
    let hits = 0;
    match.forEach((j, i) => { if (j >= 0) { const s = groups[i].pitches; let h = 0; for (const p of s) if (pc[j].pitches.has(p)) h++; hits += h / s.size; } });
    report.meanHit = used.size ? hits / used.size : 0;
    // 未匹配的起音：在相邻匹配点之间按谱面时间线性插值（两端按局部速度外推）
    const known = [...T.keys()].filter((i) => !Number.isNaN(T[i]));
    if (!known.length) throw new Error('演奏 MIDI 与谱面完全对不上：请确认是同一首曲子 / 同一版本');
    for (let i = 0; i < groups.length; i++) {
      if (!Number.isNaN(T[i])) continue;
      report.unmatched.push({ ms: groups[i].ms, ids: groups[i].notes.map((n) => n.id), pitches: [...groups[i].pitches] });
      let a = -1, b = -1;
      for (const k of known) { if (k < i) a = k; else { b = k; break; } }
      if (a < 0) { a = b; b = known[1] ?? b; }
      if (b < 0) { b = a; a = known[known.length - 2] ?? a; }
      const ga = groups[a].ms, gb = groups[b].ms;
      T[i] = gb === ga ? T[a] + (groups[i].ms - ga) / 1000 : T[a] + ((T[b] - T[a]) * (groups[i].ms - ga)) / (gb - ga);
    }
    const tm = new Map(groups.map((g, i) => [g.ms, T[i]]));
    timeOf = (g) => tm.get(g.ms);
  } else {
    report.source = '谱面速度标记';
    timeOf = (g) => g.ms / 1000;
  }

  // 3) 每颗球的落点序列：该谱表在每个时间点的最高 / 最低音
  const voices = balls.map((bl, vi) => {
    const events = [];
    for (const g of groups) {
      const ns = g.notes.filter((n) => n.staff === bl.staff);
      if (!ns.length) continue;
      const lead = ns.reduce((a, b) => ((bl.pick === 'bottom' ? b.y > a.y : b.y < a.y) ? b : a));
      events.push({ t: timeOf(g), x: lead.x * U, y: -lead.y * U, heads: ns.map((n) => ({ x: n.x * U, y: -n.y * U })), ids: ns.map((n) => n.id) });
    }
    events.sort((a, b) => a.t - b.t);
    return { id: vi, staff: bl.staff, events };
  }).filter((v) => v.events.length);
  if (!voices.length) throw new Error('所选谱表上没有音符（检查 meta.balls）');

  const lastOff = Math.max(...eng.notes.map((n) => n.ms + n.durMs)) / 1000;
  const lastT = Math.max(...voices.map((v) => v.events[v.events.length - 1].t));
  const duration = Math.max(lastT + 0.5, perf ? perf.duration : onsets ? durHint : lastOff);
  report.duration = duration;
  report.balls = voices.map((v) => ({ staff: v.staff, landings: v.events.length }));
  return { engraver: 'verovio', title, svg: eng.svg, width: eng.width, height: eng.height, voices, duration, report };
}

/** 报告的一行摘要 */
export function reportSummary(r) {
  const pct = r.scoreOnsets ? ((100 * r.matched) / r.scoreOnsets).toFixed(1) : '100';
  let s = `${r.source}：起音 ${r.matched}/${r.scoreOnsets}（${pct}%）`;
  if (r.perfOnsets) s += ` · 演奏多余 ${r.unusedPerf} · 音高命中 ${(100 * r.meanHit).toFixed(0)}%`;
  if (r.unmatched.length) s += ` · 未匹配 ${r.unmatched.length} 处（已插值）`;
  if (r.notes?.length) s += ' · ' + r.notes.join(' · ');
  return s;
}
