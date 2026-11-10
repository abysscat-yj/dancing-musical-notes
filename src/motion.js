// 运动学：所有函数都是"时间 → 状态"的纯函数，任意时刻都能精确重现（预览 / 逐帧导出同一套逻辑）。

export const clamp01 = (x) => Math.min(1, Math.max(0, x));
export const smoothstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;
export const easeInOutSine = (u) => 0.5 - 0.5 * Math.cos(Math.PI * u);
export const easeOutCubic = (u) => 1 - (1 - u) ** 3;
export const easeOutQuad = (u) => 1 - (1 - u) * (1 - u);
export function hash(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

/** 返回最后一个 E[i].t <= t 的下标，没有则 -1 */
export function findIndex(E, t) {
  if (!E.length || t < E[0].t) return -1;
  let lo = 0, hi = E.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (E[mid].t <= t) lo = mid; else hi = mid - 1; }
  return lo;
}

const cr = (p0, p1, p2, p3, u) => {
  const u2 = u * u, u3 = u2 * u;
  return 0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3);
};

/**
 * 两个音符之间一次完整腾空的高度（谱面世界单位）。
 * 时间越长跳得越高（类重力 h ∝ Δt²，平滑饱和到 maxHeight），距离越远略高；极短的快速音符保留可见的小跳。
 */
export function hopHeight(dt, dist, M) {
  const g = M.height / (M.timeRef * M.timeRef);          // 让 Δt = timeRef 时恰好跳到 height
  const hTime = M.maxHeight * (1 - Math.exp(-(g * dt * dt) / M.maxHeight));
  return Math.max(M.minHeight, hTime + M.distGain * Math.min(1.5, dist) * Math.min(1, dt / M.timeRef));
}

/**
 * 某声部小球在时间 t 的位置。out = { x, y, z, contact, u, flight }
 *  - hop：前一个音符一发声就起跳（可留极短触地时间 contact），水平匀速、竖直抛物线，
 *         恰好在下一个音符发声的瞬间落地 → 音符间距 = 时间间隔 = 一道完整的弧线。
 *         间隔超过 maxFlight 时先在音符上轻轻悬浮，再用 maxFlight 秒飞过去。
 *  - glide：Catmull-Rom 平滑滑行。
 * contact ∈ [0,1]：贴近纸面的程度（用于挤压形变 / 纸面光斑）。
 */
export function voicePos(E, t, M, heightMul, out) {
  const i = findIndex(E, t);
  out.contact = 1; out.u = 0; out.flight = 0;
  const idle = (e, since) => {
    out.x = e.x; out.y = e.y;
    // 停在音符上时轻轻呼吸般浮动（起落时归零，保证准确触地）
    out.z = M.float * heightMul * Math.sin(Math.PI * clamp01(since)) ** 2 * (0.6 + 0.4 * Math.sin(t * 2.1));
    return out;
  };
  if (i < 0) { out.x = E[0].x; out.y = E[0].y; out.z = 0; return out; }
  if (i >= E.length - 1) return idle(E[E.length - 1], (t - E[E.length - 1].t) / 0.8);
  const a = E[i], b = E[i + 1];
  const dt = b.t - a.t;

  if (M.type === 'glide') {
    const p0 = E[Math.max(0, i - 1)], p3 = E[Math.min(E.length - 1, i + 2)];
    const u = (t - a.t) / dt;
    out.x = cr(p0.x, a.x, b.x, p3.x, u);
    out.y = cr(p0.y, a.y, b.y, p3.y, u);
    out.z = M.height * 0.5 * heightMul * Math.sin(Math.PI * u);
    out.contact = 1 - Math.sin(Math.PI * u);
    out.u = u; out.flight = dt;
    return out;
  }

  const flight = Math.min(dt * (1 - M.contact), M.maxFlight);
  const start = b.t - flight;
  if (t < start) {
    // 长音：先在原地悬浮，起飞前 0.25s 内回落到纸面附近
    const wait = start - a.t;
    return idle(a, wait > 0.3 ? Math.min((t - a.t) / 0.25, (start - t) / 0.25, 1) : 0);
  }
  const u = (t - start) / flight;
  const p = lerp(u, easeInOutSine(u), M.ease); // ease=0：水平匀速（物理正确的抛物线）
  out.x = a.x + (b.x - a.x) * p;
  out.y = a.y + (b.y - a.y) * p;
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  out.z = hopHeight(flight, dist, M) * heightMul * 4 * u * (1 - u);
  out.contact = clamp01(1 - Math.min(u, 1 - u) / 0.12);
  out.u = u; out.flight = flight;
  return out;
}
