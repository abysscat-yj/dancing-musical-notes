// 主题远景的程序化绘制（2.5D 视差剪影分层）+ 主题清单 BACKDROP_THEMES + 场景情绪 MOODS。
// 每个主题：label（名称 · 情绪）、pal（配色）、build(pal, L)（用 L.layer 添加图层）、particles（粒子）、
// mood（默认情绪）、story（情绪剧本：按曲长比例切换情绪，任何新曲子选了这个主题都能直接用）。
import { hash } from './motion.js';

/* ================= 程序化绘制工具 ================= */
export const TW = 4096; // 远景贴图宽度（横向可无缝循环）
export function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
// 周期为 TW 的平滑噪声（几组正弦叠加），保证横向首尾相接
const periodic = (x, seed, octaves = [[1, 1], [2.3, 0.45], [4.7, 0.2], [9.3, 0.07], [19.1, 0.025]]) => {
  let v = 0;
  for (const [f, a] of octaves) { const k = Math.round(f * 3); v += a * Math.sin((2 * Math.PI * k * x) / TW + hash(seed + k) * 6.283); }
  return v;
};
const rnd = (seed) => { let s = seed; return () => (s = hash(s * 1.37 + 0.71) * 1000 + 1, hash(s)); };

/** 远山 + 山脊上的天文台（原创几何造型） */
function drawHills(pal, { observatory = true, seeds = [11, 23], softRim = false } = {}) {
  const H = 900, c = mkCanvas(TW, H), g = c.getContext('2d');
  const ridge = (x, base, amp, seed) => base - amp * (0.55 + 0.45 * periodic(x, seed));
  const layers = [
    { base: 520, amp: 210, seed: seeds[0], col: pal.hillFar, rim: pal.rimFar },
    { base: 640, amp: 170, seed: seeds[1], col: pal.hillNear, rim: pal.rimNear },
  ];
  for (const L of layers) {
    g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= TW; x += 4) g.lineTo(x, ridge(x, L.base, L.amp, L.seed));
    g.lineTo(TW, H); g.closePath();
    const grd = g.createLinearGradient(0, L.base - L.amp, 0, H);
    grd.addColorStop(0, L.col); grd.addColorStop(1, pal.ground);
    g.fillStyle = grd; g.fill();
    // 山脊边缘的天光轮廓
    g.save(); g.beginPath();
    for (let x = 0; x <= TW; x += 4) g.lineTo(x, ridge(x, L.base, L.amp, L.seed) + 1.5);
    g.strokeStyle = L.rim; g.lineWidth = 2.2; g.globalAlpha = 0.7;
    if (softRim) { g.lineWidth = 5; g.globalAlpha = 0.28; g.filter = 'blur(2px)'; } // 柔和的受光边，而不是一根细亮线
    g.stroke(); g.restore();
  }
  if (!observatory) return c;
  // 天文台：坐落在近处山脊的一个高点上
  const L = layers[1];
  let bx = 0, by = Infinity;
  for (let x = 900; x < 1700; x += 4) { const y = ridge(x, L.base, L.amp, L.seed); if (y < by) { by = y; bx = x; } }
  g.save(); g.translate(bx, by + 10); g.scale(1.7, 1.7); g.fillStyle = L.col;
  const dome = (cx, r, drumH, drumW) => {
    g.fillRect(cx - drumW / 2, -drumH, drumW, drumH);
    g.beginPath(); g.arc(cx, -drumH, r, Math.PI, 0); g.fill();
  };
  g.fillRect(-150, -34, 300, 34);          // 主楼
  dome(0, 46, 52, 104);                    // 主穹顶
  dome(-128, 22, 50, 48); dome(128, 22, 50, 48); // 两侧小穹顶
  g.fillRect(-6, -150, 12, 100);           // 前方纪念柱
  // 穹顶受光边
  g.strokeStyle = L.rim; g.globalAlpha = 0.8; g.lineWidth = 2;
  g.beginPath(); g.arc(0, -52, 46, Math.PI * 1.05, Math.PI * 1.6); g.stroke();
  g.beginPath(); g.arc(-128, -50, 22, Math.PI * 1.1, Math.PI * 1.6); g.stroke();
  // 几扇亮着的窗
  g.globalAlpha = 1; g.fillStyle = pal.window;
  for (const wx of [-100, -70, -40, 30, 60, 90]) g.fillRect(wx, -24, 6, 10);
  g.restore();
  return c;
}

/** 城市：市中心楼群 + 铺满平原的灯海；另画一张"窗户 / 灯光"遮罩用于逐帧闪烁 */
function drawCity(pal, { seed = 7, tall = 1, carpet = true, cool = 0.25 } = {}) {
  const H = 900, c = mkCanvas(TW, H), g = c.getContext('2d');
  const w = mkCanvas(TW, H), gw = w.getContext('2d'); // R=随机相位 G=类型 B=航标灯 A=亮度
  const R = rnd(seed);
  const ground = 760;
  // 楼群：中间的市中心更高更密，两侧低矮
  const towers = [];
  for (let x = 0; x < TW;) {
    const center = Math.exp(-(((x - TW * 0.42) / 520) ** 2)) + 0.55 * Math.exp(-(((x - TW * 0.82) / 300) ** 2));
    const bw = 18 + R() * (center > 0.5 ? 70 : 45);
    const bh = Math.min(ground - 60, (24 + R() * 60 + center * (120 + R() * 360) * (R() < 0.85 ? 1 : 0.4)) * tall);
    towers.push({ x, w: bw, h: bh, top: R() < 0.25 && bh > 200 });
    x += bw + (R() < 0.3 ? R() * 14 : 0);
  }
  for (const t of towers) {
    const y0 = ground - t.h;
    const grd = g.createLinearGradient(0, y0, 0, ground);
    grd.addColorStop(0, pal.tower); grd.addColorStop(1, pal.ground);
    g.fillStyle = grd;
    g.fillRect(t.x, y0, t.w, t.h);
    if (t.top) { // 塔顶天线 + 航标灯
      g.fillRect(t.x + t.w / 2 - 1, y0 - 40, 2, 40);
      gw.fillStyle = `rgba(${Math.floor(R() * 255)},0,255,1)`;
      gw.fillRect(t.x + t.w / 2 - 2, y0 - 44, 4, 4);
    }
    // 楼的一侧受天光
    g.fillStyle = pal.towerLit; g.globalAlpha = 0.35; g.fillRect(t.x, y0, Math.max(2, t.w * 0.18), t.h); g.globalAlpha = 1;
    // 窗户
    for (let wy = y0 + 8; wy < ground - 6; wy += 9) {
      for (let wx = t.x + 4; wx < t.x + t.w - 4; wx += 7) {
        if (R() > 0.42) continue;
        gw.fillStyle = `rgba(${Math.floor(R() * 255)},${R() < 1 - cool ? 0 : 255},0,${0.5 + R() * 0.5})`;
        gw.fillRect(wx, wy, 3, 4);
      }
    }
  }
  // 平原灯海：越靠近地平线越密越小（透视）
  g.fillStyle = pal.ground; g.fillRect(0, ground, TW, H - ground);
  for (let i = 0; i < (carpet ? 26000 : 0); i++) {
    const d = R() ** 1.7; // 0 = 地平线
    const y = ground + 2 + d * (H - ground - 4);
    const x = R() * TW;
    const s = 1 + d * 2.2;
    gw.fillStyle = `rgba(${Math.floor(R() * 255)},${R() < 0.7 ? 0 : 255},0,${0.35 + R() * 0.65})`;
    gw.fillRect(x, y, s, s * 0.8);
  }
  return { c, w };
}

/** 路灯剪影 + 暖色辉光（g：剪影画布，gg：辉光画布） */
function lampPost(g, gg, pal, x, base, h) {
  const top = base - h, fs = g.fillStyle;
  g.fillRect(x - 3, top + 30, 6, h - 30);                  // 灯杆
  g.fillRect(x - 10, base - 26, 20, 26);                   // 底座
  g.beginPath(); g.moveTo(x - 14, top + 30); g.lineTo(x + 14, top + 30); g.lineTo(x + 9, top + 2); g.lineTo(x - 9, top + 2); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(x - 12, top + 2); g.lineTo(x, top - 12); g.lineTo(x + 12, top + 2); g.closePath(); g.fill(); // 灯罩
  g.fillStyle = pal.lampGlass; g.fillRect(x - 7, top + 6, 14, 20); g.fillStyle = fs; // 灯玻璃
  const grd = gg.createRadialGradient(x, top + 16, 0, x, top + 16, 130);
  grd.addColorStop(0, 'rgba(255,214,150,0.95)'); grd.addColorStop(0.12, 'rgba(255,190,120,0.45)'); grd.addColorStop(1, 'rgba(255,170,100,0)');
  gg.fillStyle = grd; gg.fillRect(x - 130, top - 114, 260, 260);
}

/** 近景：棕榈树、路灯与长椅（剪影），另画一张灯光辉光层 */
function drawNear(pal) {
  const H = 1100, c = mkCanvas(TW, H), g = c.getContext('2d');
  const gl = mkCanvas(TW, H), gg = gl.getContext('2d');
  let R = rnd(31);
  g.fillStyle = pal.near; g.strokeStyle = pal.near;
  const palm = (x, h, lean) => {
    const base = H - 8, top = base - h, cx = x + lean;
    // 树干：略弯、上细下粗，带环纹
    g.beginPath();
    g.moveTo(x - 9, base);
    g.quadraticCurveTo(x + lean * 0.35 - 7, base - h * 0.5, cx - 3.5, top);
    g.lineTo(cx + 3.5, top);
    g.quadraticCurveTo(x + lean * 0.35 + 7, base - h * 0.5, x + 9, base);
    g.closePath(); g.fill();
    // 树冠：每片叶子是一条拱起后下垂的弧形叶带，下缘做成锯齿状的小叶，读起来像真实的棕榈剪影
    const n = 12 + Math.floor(R() * 4);
    for (let i = 0; i < n; i++) {
      const side = i / (n - 1) * 2 - 1;                       // -1 左 … 1 右
      const len = h * (0.2 + R() * 0.07) * (1 - 0.25 * Math.abs(side) ** 3);
      const dir = side * 1.25 + (R() - 0.5) * 0.25;           // 水平展开程度
      const lift = (1 - Math.abs(side)) * 0.9 + 0.15;         // 中间的叶子更向上拱
      const ex = cx + Math.sin(dir) * len, ey = top + len * (0.55 - lift * 0.55) + len * 0.35 * Math.abs(Math.sin(dir));
      const mx = cx + Math.sin(dir) * len * 0.5, my = top - len * (0.18 + lift * 0.3);
      const pts = (k) => [(1 - k) ** 2 * cx + 2 * (1 - k) * k * mx + k * k * ex, (1 - k) ** 2 * top + 2 * (1 - k) * k * my + k * k * ey];
      const up = [], lo = [];
      const N = 26;
      for (let j = 0; j <= N; j++) {
        const k = j / N, [px, py] = pts(k), [qx, qy] = pts(Math.min(1, k + 0.01));
        const tl = Math.hypot(qx - px, qy - py) || 1, nx = -(qy - py) / tl, ny = (qx - px) / tl;
        const wd = len * 0.075 * Math.sin(Math.PI * Math.min(1, k * 1.15)) ** 0.8 + 0.6;
        const sgn = Math.sign(ny) || 1; // 让"下缘"朝下
        up.push([px - nx * sgn * wd * 0.35, py - ny * sgn * wd * 0.35]);
        const tooth = j % 2 ? 1.9 : 1.0;                       // 锯齿：小叶尖
        lo.push([px + nx * sgn * wd * tooth, py + ny * sgn * wd * tooth + (j % 2 ? wd * 0.6 : 0)]);
      }
      g.beginPath(); g.moveTo(up[0][0], up[0][1]);
      for (const q of up) g.lineTo(q[0], q[1]);
      for (const q of lo.reverse()) g.lineTo(q[0], q[1]);
      g.closePath(); g.fill();
    }
    // 树冠中心的叶基
    g.beginPath(); g.ellipse(cx, top + 4, 10, 7, 0, 0, Math.PI * 2); g.fill();
  };
  const lamp = (x, h) => lampPost(g, gg, pal, x, H - 8, h);
  const bench = (x) => {
    const base = H - 8;
    g.fillRect(x, base - 34, 120, 6); g.fillRect(x, base - 62, 120, 5); g.fillRect(x, base - 52, 120, 4); // 座板 + 靠背
    g.fillRect(x + 8, base - 34, 5, 34); g.fillRect(x + 107, base - 34, 5, 34); g.fillRect(x + 8, base - 62, 4, 30); g.fillRect(x + 108, base - 62, 4, 30);
  };
  // 地面（近景小坡）
  g.beginPath(); g.moveTo(0, H);
  for (let x = 0; x <= TW; x += 8) g.lineTo(x, H - 18 - 10 * (0.5 + 0.5 * periodic(x, 77)));
  g.lineTo(TW, H); g.closePath(); g.fill();
  // 先画一遍偏移的受光轮廓（被城市 / 天光从背后照亮的边缘），再画剪影本体
  const drawAll = () => {
    R = rnd(31); // 两遍绘制用同一组随机数，保证轮廓与本体重合
    palm(420, 700, 60); palm(600, 590, -35); palm(1700, 760, 90);
    palm(3000, 650, -50); palm(3160, 790, 70);
  };
  g.save(); g.translate(0, -2); g.fillStyle = pal.nearRim; g.strokeStyle = pal.nearRim; drawAll(); g.restore();
  g.fillStyle = pal.near; g.strokeStyle = pal.near;
  drawAll();
  lamp(2350, 420); bench(2400); lamp(820, 380);
  return { c, gl };
}

/**
 * 云杉剪影：一层层下垂的枝条，枝条下沿是细碎的针叶锯齿，顶上一根细尖。
 * 返回每根枝条上沿的曲线（给积雪描边用）。R：随机数（两遍绘制传同一种子，保证受光边与本体重合）
 */
function conifer(g, x, base, h, R, { levels = Math.max(7, Math.round(h / 13)), spread = 0.27 } = {}) {
  const crownTop = base - h, crownBot = base - h * 0.07, span = crownBot - crownTop;
  const tw = Math.max(1.5, h * 0.014);
  g.fillRect(x - tw, crownBot - h * 0.06, tw * 2, base - crownBot + h * 0.06); // 树干
  const caps = [];
  for (let i = 0; i < levels; i++) {
    const f = (i + 0.6) / levels;                     // 0 = 树顶
    const y = crownTop + f * span;
    const thick = Math.max(2.5, (span / levels) * 1.5);
    for (const s of [-1, 1]) {
      const w = h * spread * f ** 0.82 * (0.78 + R() * 0.44) + 2;
      const droop = w * (0.22 + R() * 0.2) + thick * 0.3;
      const tipX = x + s * w, tipY = y + droop;
      const cx = x + s * w * 0.5, cy = y - thick * 0.35;   // 枝条先微微上拱再下垂
      g.beginPath();
      g.moveTo(x, y - thick * 0.7);
      g.quadraticCurveTo(cx, cy, tipX, tipY);
      const teeth = Math.max(3, Math.round(w / 6));
      for (let k = teeth; k >= 0; k--) {
        const u = k / teeth;
        const bx = x + s * w * u, by = y - thick * 0.1 + droop * u * u + thick * 0.55 * (1 - u * 0.5);
        g.lineTo(bx + s * (R() - 0.5) * 3, by + (k % 2 ? thick * (0.35 + R() * 0.7) : 0));
      }
      g.closePath(); g.fill();
      caps.push([x + s * tw, y - thick * 0.7, cx, cy, tipX, tipY, thick]);
    }
  }
  // 顶梢
  g.beginPath(); g.moveTo(x - tw * 1.6, crownTop + span * 0.05); g.lineTo(x, crownTop - h * 0.04); g.lineTo(x + tw * 1.6, crownTop + span * 0.05); g.closePath(); g.fill();
  return caps;
}

/** 枝条上沿的积雪（不规则地盖住一段，不是每根都满） */
function snowOnBranches(g, caps, col, R, alpha = 0.7) {
  g.save(); g.strokeStyle = col; g.lineCap = 'round';
  for (const [x0, y0, cx, cy, x1, y1, th] of caps) {
    if (R() < 0.45) continue;                           // 只有一部分枝条积雪
    const a = 0.08 + R() * 0.3, b = a + 0.25 + R() * 0.35; // 只盖住枝条的一段
    const P = (u) => [(1 - u) ** 2 * x0 + 2 * (1 - u) * u * cx + u * u * x1, (1 - u) ** 2 * y0 + 2 * (1 - u) * u * cy + u * u * y1];
    g.globalAlpha = alpha * (0.5 + R() * 0.5); g.lineWidth = Math.max(1.2, th * 0.32);
    g.beginPath();
    for (let k = 0; k <= 10; k++) { const [px, py] = P(a + (b - a) * k / 10); k ? g.lineTo(px, py) : g.moveTo(px, py); }
    g.stroke();
  }
  g.restore();
}

/** 落叶乔木剪影：递归分叉的枝干 + 枝梢上一簇簇不规则的叶团（叶团之间透出天空） */
function broadTree(g, x, base, h, R, { leaves = true } = {}) {
  const seg = (x0, y0, x1, y1, w0, w1) => {
    const a = Math.atan2(y1 - y0, x1 - x0) + Math.PI / 2, c = Math.cos(a), s = Math.sin(a);
    g.beginPath(); g.moveTo(x0 - c * w0, y0 - s * w0); g.lineTo(x1 - c * w1, y1 - s * w1); g.lineTo(x1 + c * w1, y1 + s * w1); g.lineTo(x0 + c * w0, y0 + s * w0); g.closePath(); g.fill();
    g.beginPath(); g.arc(x1, y1, w1, 0, Math.PI * 2); g.fill();
  };
  const tips = [];
  const branch = (x0, y0, ang, len, w, depth) => {
    const x1 = x0 + Math.cos(ang) * len, y1 = y0 + Math.sin(ang) * len;
    seg(x0, y0, x1, y1, w, w * 0.68);
    if (depth === 0 || len < 10) { tips.push([x1, y1, len]); return; }
    const n = depth > 3 ? 2 : 2 + (R() < 0.4);
    for (let i = 0; i < n; i++) {
      const da = (i - (n - 1) / 2) * (0.5 + R() * 0.35) + (R() - 0.5) * 0.3;
      branch(x1, y1, ang + da - (ang + Math.PI / 2) * 0.12, len * (0.68 + R() * 0.16), w * 0.68, depth - 1);
    }
  };
  // 根部外扩的树干
  const tw = h * 0.045;
  g.beginPath(); g.moveTo(x - tw * 2.2, base); g.quadraticCurveTo(x - tw, base - h * 0.08, x - tw * 0.8, base - h * 0.42);
  g.lineTo(x + tw * 0.8, base - h * 0.42); g.quadraticCurveTo(x + tw, base - h * 0.08, x + tw * 2.4, base); g.closePath(); g.fill();
  const fork = base - h * 0.4;
  branch(x, fork, -Math.PI / 2 - 0.42, h * 0.24, tw * 0.75, 5);
  branch(x, fork, -Math.PI / 2 + 0.38, h * 0.26, tw * 0.8, 5);
  branch(x, fork + h * 0.04, -Math.PI / 2 - 0.05, h * 0.2, tw * 0.6, 5);
  if (!leaves) return tips;
  // 叶团：每个枝梢一簇小圆，边缘参差
  for (const [tx, ty] of tips) {
    const k = 5 + Math.floor(R() * 5);
    for (let i = 0; i < k; i++) {
      const a = R() * Math.PI * 2, d = R() * h * 0.06;
      g.beginPath(); g.arc(tx + Math.cos(a) * d, ty + Math.sin(a) * d * 0.7 - h * 0.01, h * (0.012 + R() * 0.022), 0, Math.PI * 2); g.fill();
    }
  }
  return tips;
}

/* ---------- 雪夜小镇（《在法国的十三天》：阿尔卑斯雪山 · 小镇灯火 · 雪人秋千 · 飘雪） ---------- */
/** 雪山：两层尖峰山脊，山顶积雪 */
function drawAlps(pal) {
  const H = 900, c = mkCanvas(TW, H), g = c.getContext('2d');
  // |sin| 折叠出尖峰；整数频率保证横向周期为 TW
  const peaks = (x, seed) => {
    let v = 0;
    for (const [f, a] of [[3, 1], [7, 0.5], [13, 0.22], [31, 0.06]]) v += a * (1 - Math.abs(Math.sin((Math.PI * f * x) / TW + hash(seed + f) * 6.283)));
    return v / 1.78;
  };
  const layers = [
    { base: 600, amp: 430, seed: 3, col: pal.hillFar, rim: pal.rimFar, snow: 0.55 },
    { base: 720, amp: 300, seed: 9, col: pal.hillNear, rim: pal.rimNear, snow: 0.7 },
  ];
  for (const L of layers) {
    const ridge = (x) => L.base - L.amp * peaks(x, L.seed);
    const snowLine = (x) => L.base - L.amp * L.snow + 26 * periodic(x, L.seed + 40, [[9, 1], [23, 0.5], [47, 0.3]]);
    g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= TW; x += 3) g.lineTo(x, ridge(x));
    g.lineTo(TW, H); g.closePath();
    const grd = g.createLinearGradient(0, L.base - L.amp, 0, H);
    grd.addColorStop(0, L.col); grd.addColorStop(1, pal.ground);
    g.fillStyle = grd; g.fill();
    // 积雪：山脊与雪线之间
    g.beginPath();
    for (let x = 0; x <= TW; x += 3) g.lineTo(x, ridge(x));
    for (let x = TW; x >= 0; x -= 3) g.lineTo(x, Math.max(ridge(x), snowLine(x)));
    g.closePath();
    const sg = g.createLinearGradient(0, L.base - L.amp, 0, L.base - L.amp * L.snow + 30);
    sg.addColorStop(0, pal.snow); sg.addColorStop(1, pal.snowShade);
    g.fillStyle = sg; g.fill();
    g.beginPath();
    for (let x = 0; x <= TW; x += 3) g.lineTo(x, ridge(x) + 1.2);
    g.save(); g.strokeStyle = L.rim; g.lineWidth = 5; g.globalAlpha = 0.3; g.filter = 'blur(2px)'; g.stroke(); g.restore();
  }
  return c;
}

/**
 * 巴黎天际线（远景，偏雾蓝）：奥斯曼式孟莎屋顶 + 烟囱群、埃菲尔铁塔（镂空桁架 + 三层平台 + 塔顶灯）、
 * 凯旋门、荣军院金顶、圣心堂。窗灯 / 铁塔灯光写进遮罩（R 相位，A 亮度，B 塔顶信标）。
 */
function drawParis(pal) {
  const H = 900, c = mkCanvas(TW, H), g = c.getContext('2d');
  const w = mkCanvas(TW, H), gw = w.getContext('2d');
  const R = rnd(91), base = 860;
  const col = pal.paris, lite = pal.parisLit;
  const light = (x, y, s, a, beacon = 0) => { gw.fillStyle = `rgba(${Math.floor(R() * 255)},0,${beacon},${a})`; gw.fillRect(x - s / 2, y - s / 2, s, s); };

  // —— 埃菲尔铁塔 ——
  const eiffel = (cx, Ht) => {
    const by = base + 4, ty = by - Ht;
    const half = (f) => Ht * (0.185 * (1 - f) ** 2.35 + 0.011);        // 外轮廓半宽（f：0 底 → 1 顶）
    const yAt = (f) => by - f * Ht;
    const outline = () => {
      g.beginPath();
      for (let i = 0; i <= 60; i++) { const f = i / 60 * 0.93; g.lineTo(cx - half(f), yAt(f)); }
      for (let i = 60; i >= 0; i--) { const f = i / 60 * 0.93; g.lineTo(cx + half(f), yAt(f)); }
      g.closePath();
    };
    g.save();
    outline(); g.clip();
    // 镂空桁架：半透明本体 + 实心的边梁、横梁与 X 形斜撑
    g.fillStyle = col; g.globalAlpha = 0.42; g.fillRect(cx - Ht * 0.3, ty, Ht * 0.6, Ht + 10); g.globalAlpha = 1;
    g.strokeStyle = col; g.lineCap = 'round';
    const rows = 26;
    for (let i = 0; i < rows; i++) {
      const f0 = i / rows * 0.93, f1 = (i + 1) / rows * 0.93, y0 = yAt(f0), y1 = yAt(f1), h0 = half(f0), h1 = half(f1);
      g.lineWidth = Math.max(0.8, 2.6 * (1 - f0));
      g.beginPath();
      for (const s of [-1, 1]) { // 两侧的 X 撑
        const a0 = cx + s * h0, a1 = cx + s * h1, b0 = cx + s * h0 * 0.45, b1 = cx + s * h1 * 0.45;
        g.moveTo(a0, y0); g.lineTo(b1, y1); g.moveTo(b0, y0); g.lineTo(a1, y1);
      }
      g.moveTo(cx - h1, y1); g.lineTo(cx + h1, y1);
      if (f0 > 0.3) { g.moveTo(cx - h0 * 0.45, y0); g.lineTo(cx + h1 * 0.45, y1); g.moveTo(cx + h0 * 0.45, y0); g.lineTo(cx - h1 * 0.45, y1); }
      g.stroke();
    }
    g.restore();
    // 外轮廓的主梁
    g.strokeStyle = col; g.lineWidth = 3.2;
    for (const s of [-1, 1]) { g.beginPath(); for (let i = 0; i <= 60; i++) { const f = i / 60 * 0.93; g.lineTo(cx + s * half(f), yAt(f)); } g.stroke(); }
    // 底部大拱：在四脚之间挖出拱形（透出后面的天空）
    const legIn = half(0) * 0.62, archTop = yAt(0.125);
    g.save(); g.globalCompositeOperation = 'destination-out';
    g.beginPath(); g.moveTo(cx - legIn, by + 2);
    g.bezierCurveTo(cx - legIn, archTop + (by - archTop) * 0.15, cx - legIn * 0.45, archTop, cx, archTop);
    g.bezierCurveTo(cx + legIn * 0.45, archTop, cx + legIn, archTop + (by - archTop) * 0.15, cx + legIn, by + 2);
    g.closePath(); g.fill(); g.restore();
    g.strokeStyle = col; g.lineWidth = 2.4;
    g.beginPath(); g.moveTo(cx - legIn, by); g.bezierCurveTo(cx - legIn, archTop + (by - archTop) * 0.15, cx - legIn * 0.45, archTop, cx, archTop);
    g.bezierCurveTo(cx + legIn * 0.45, archTop, cx + legIn, archTop + (by - archTop) * 0.15, cx + legIn, by); g.stroke();
    // 三层平台
    g.fillStyle = col;
    for (const [f, hh, ex] of [[0.17, Ht * 0.022, 1.12], [0.36, Ht * 0.016, 1.15], [0.86, Ht * 0.012, 1.6]]) {
      const hw = half(f) * ex; g.fillRect(cx - hw, yAt(f) - hh, hw * 2, hh);
      g.globalAlpha = 0.5; g.fillRect(cx - hw * 1.02, yAt(f) - hh * 1.9, hw * 2.04, hh * 0.5); g.globalAlpha = 1; // 栏杆
    }
    // 塔顶：小屋 + 天线
    g.fillRect(cx - Ht * 0.014, yAt(0.95), Ht * 0.028, Ht * 0.03);
    g.fillRect(cx - 1.5, ty - Ht * 0.05, 3, Ht * 0.08);
    // 灯光：沿着塔身稀疏的金色亮点 + 塔顶信标
    for (let i = 0; i < 420; i++) {
      const f = R() ** 1.15 * 0.92, hw = half(f), side = R() < 0.5 ? -1 : 1, edge = R() < 0.6;
      const x = cx + side * (edge ? hw * (0.9 + R() * 0.1) : hw * R());
      if (f < 0.12 && Math.abs(x - cx) < legIn) continue;
      light(x, yAt(f), 1.5 + R() * 1.5, 0.25 + R() * 0.55);
    }
    light(cx, ty - Ht * 0.04, 5, 1, 255);
  };

  // —— 凯旋门 ——
  const arc = (cx, s) => {
    const by = base + 2, w0 = 120 * s, h0 = 130 * s;
    g.fillStyle = col; g.fillRect(cx - w0 / 2, by - h0, w0, h0);
    g.fillRect(cx - w0 / 2 - 3 * s, by - h0 - 6 * s, w0 + 6 * s, 8 * s);                 // 檐口
    g.fillRect(cx - w0 / 2 + 2 * s, by - h0 - 26 * s, w0 - 4 * s, 20 * s);               // 顶层
    g.save(); g.globalCompositeOperation = 'destination-out';
    const aw = w0 * 0.17; g.beginPath(); g.moveTo(cx - aw, by); g.lineTo(cx - aw, by - h0 * 0.5); g.arc(cx, by - h0 * 0.5, aw, Math.PI, 0); g.lineTo(cx + aw, by); g.closePath(); g.fill();
    g.restore();
    g.fillStyle = lite; g.globalAlpha = 0.35; g.fillRect(cx - w0 / 2, by - h0 * 0.72, w0, 2 * s); g.globalAlpha = 1;
  };
  // —— 金顶（荣军院式）——
  const dome = (cx, s) => {
    const by = base + 2; g.fillStyle = col;
    g.fillRect(cx - 120 * s, by - 50 * s, 240 * s, 50 * s);
    g.fillRect(cx - 46 * s, by - 105 * s, 92 * s, 60 * s);
    g.beginPath(); g.ellipse(cx, by - 105 * s, 50 * s, 64 * s, 0, Math.PI, 0); g.fill();
    g.fillRect(cx - 9 * s, by - 190 * s, 18 * s, 24 * s); g.fillRect(cx - 1.5 * s, by - 222 * s, 3 * s, 34 * s);
    g.save(); g.strokeStyle = lite; g.globalAlpha = 0.35; g.lineWidth = 2; g.beginPath(); g.ellipse(cx, by - 105 * s, 49 * s, 63 * s, 0, Math.PI * 1.1, Math.PI * 1.45); g.stroke(); g.restore();
    for (let i = -3; i <= 3; i++) light(cx + i * 30 * s, by - 26 * s, 3, 0.5);
  };
  // —— 圣心堂（小山上）——
  const sacre = (cx, s) => {
    const by = base - 40 * s; g.fillStyle = col;
    g.beginPath(); g.moveTo(cx - 420 * s, base + 4); g.quadraticCurveTo(cx, by - 30 * s, cx + 420 * s, base + 4); g.closePath(); g.fill();
    g.fillRect(cx - 80 * s, by - 60 * s, 160 * s, 60 * s);
    for (const [dx, r, hh] of [[0, 34, 110], [-62, 18, 74], [62, 18, 74], [-32, 12, 70], [32, 12, 70]]) {
      g.fillRect(cx + (dx - r) * s, by - hh * s, r * 2 * s, (hh - 40) * s);
      g.beginPath(); g.ellipse(cx + dx * s, by - hh * s, r * s, r * 1.35 * s, 0, Math.PI, 0); g.fill();
      g.fillRect(cx + dx * s - 1.5 * s, by - (hh + r * 1.35 + 14) * s, 3 * s, 16 * s);
    }
    g.fillRect(cx + 95 * s, by - 150 * s, 22 * s, 150 * s); g.beginPath(); g.ellipse(cx + 106 * s, by - 150 * s, 11 * s, 18 * s, 0, Math.PI, 0); g.fill();
  };

  // 奥斯曼式街区：孟莎屋顶、老虎窗、成排的烟囱
  const EIFFEL = TW * 0.6, ARC = TW * 0.22, DOME = TW * 0.86, SACRE = TW * 0.38;
  for (let x = 0; x < TW;) {
    const bw = 70 + R() * 120, bh = 70 + R() * 70, rh = 26 + R() * 18, top = base - bh;
    const nearL = Math.abs(x + bw / 2 - EIFFEL) < 160;
    const hh = nearL ? bh * 0.6 : bh, tp = base - hh;
    g.fillStyle = col; g.fillRect(x, tp, bw, hh + 10);
    g.beginPath(); g.moveTo(x - 2, tp); g.lineTo(x + 8, tp - rh); g.lineTo(x + bw - 8, tp - rh); g.lineTo(x + bw + 2, tp); g.closePath(); g.fill(); // 孟莎屋顶
    for (let dx = x + 14; dx < x + bw - 14; dx += 22) { g.fillRect(dx, tp - rh * 0.75, 8, rh * 0.55); g.beginPath(); g.moveTo(dx - 1, tp - rh * 0.75); g.lineTo(dx + 4, tp - rh * 0.95); g.lineTo(dx + 9, tp - rh * 0.75); g.fill(); }
    const nc = 1 + Math.floor(R() * 3);
    for (let k = 0; k < nc; k++) { const cx0 = x + 10 + R() * (bw - 26); g.fillRect(cx0, tp - rh - 14, 12, 16); for (let j = 0; j < 3; j++) g.fillRect(cx0 + 1 + j * 4, tp - rh - 19, 2.5, 6); }
    g.fillStyle = lite; g.globalAlpha = 0.18; g.fillRect(x, tp, 3, hh); g.globalAlpha = 1;
    for (let wy = tp + 10; wy < base - 8; wy += 16) for (let wx = x + 8; wx < x + bw - 8; wx += 13) if (R() < 0.38) light(wx + 2, wy + 4, 4, 0.35 + R() * 0.5);
    x += bw + R() * 6;
  }
  sacre(SACRE, 1.1);
  arc(ARC, 1.15);
  dome(DOME, 1.05);
  eiffel(EIFFEL, 640);
  // 远处的光点（街灯）
  for (let i = 0; i < 900; i++) light(R() * TW, base - R() * 30, 1.5, 0.2 + R() * 0.3);
  return { c, w };
}

/** 小镇：坡顶小屋（屋顶积雪、烟囱）+ 一座尖顶教堂 + 雪松；窗户另画遮罩用于暖灯闪烁 */
function drawVillage(pal) {
  const H = 700, c = mkCanvas(TW, H), g = c.getContext('2d');
  const w = mkCanvas(TW, H), gw = w.getContext('2d');
  const R = rnd(13);
  const gy = (x) => 600 - 16 * (0.5 + 0.5 * periodic(x, 41));
  const win = (x, y, ww, hh) => { gw.fillStyle = `rgba(${Math.floor(R() * 255)},0,0,${0.55 + R() * 0.45})`; gw.fillRect(x, y, ww, hh); };
  const roofSnow = (pts) => { g.save(); g.strokeStyle = pal.snow; g.globalAlpha = 0.75; g.lineWidth = 4; g.lineJoin = 'round'; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); g.restore(); };
  const pine = (x, h) => {
    g.fillStyle = pal.tower;
    snowOnBranches(g, conifer(g, x, gy(x) + 4, h * 1.25, R, { levels: Math.max(7, Math.round(h / 8)) }), pal.snow, R, 0.45);
    g.fillStyle = pal.tower;
  };
  // 雪地
  g.beginPath(); g.moveTo(0, H);
  for (let x = 0; x <= TW; x += 4) g.lineTo(x, gy(x));
  g.lineTo(TW, H); g.closePath();
  const sg = g.createLinearGradient(0, 580, 0, H); sg.addColorStop(0, pal.snowGround); sg.addColorStop(1, pal.ground);
  g.fillStyle = sg; g.fill();
  const church = TW * 0.38;
  for (let x = 30; x < TW - 140;) {
    if (Math.abs(x - church) < 140) { x = church + 140; continue; }
    const dens = 0.5 + 0.5 * periodic(x, 57);
    if (dens < 0.38) { pine(x + 20, 50 + R() * 50); x += 50 + R() * 60; continue; }
    const ww = 46 + R() * 70, hh = 30 + R() * 36, roof = 20 + R() * 24, base = gy(x + ww / 2) + 6, top = base - hh;
    g.fillStyle = pal.tower; g.fillRect(x, top, ww, hh);
    g.fillStyle = pal.towerLit; g.globalAlpha = 0.3; g.fillRect(x, top, Math.max(3, ww * 0.15), hh); g.globalAlpha = 1;
    g.fillStyle = pal.tower;
    if (R() < 0.6) g.fillRect(x + ww * 0.7, top - roof * 0.9, 8, roof * 0.7);    // 烟囱
    g.beginPath(); g.moveTo(x - 7, top); g.lineTo(x + ww / 2, top - roof); g.lineTo(x + ww + 7, top); g.closePath(); g.fill();
    roofSnow([[x - 7, top], [x + ww / 2, top - roof], [x + ww + 7, top]]);
    for (let wy = top + 7; wy < base - 12; wy += 15) for (let wx = x + 7; wx < x + ww - 10; wx += 15) if (R() < 0.62) win(wx, wy, 7, 8);
    x += ww + 10 + R() * 34;
  }
  // 教堂：主殿 + 钟楼尖顶 + 圆窗
  { const x = church, base = gy(x) + 6; g.fillStyle = pal.tower;
    g.fillRect(x - 70, base - 70, 120, 70);
    g.beginPath(); g.moveTo(x - 78, base - 70); g.lineTo(x - 10, base - 108); g.lineTo(x + 58, base - 70); g.closePath(); g.fill();
    g.fillRect(x + 40, base - 150, 34, 150);
    g.beginPath(); g.moveTo(x + 34, base - 150); g.lineTo(x + 57, base - 235); g.lineTo(x + 80, base - 150); g.closePath(); g.fill();
    g.fillRect(x + 56, base - 262, 2, 30); g.fillRect(x + 50, base - 252, 14, 2); // 十字
    roofSnow([[x - 78, base - 70], [x - 10, base - 108], [x + 58, base - 70]]);
    roofSnow([[x + 34, base - 150], [x + 57, base - 235], [x + 80, base - 150]]);
    gw.fillStyle = 'rgba(40,0,0,1)'; gw.beginPath(); gw.arc(x - 10, base - 80, 9, 0, Math.PI * 2); gw.fill();
    for (const wx of [-56, -36, 12]) win(x + wx, base - 50, 8, 18);
    win(x + 52, base - 128, 10, 16);
  }
  // 远处平原零星灯火
  for (let i = 0; i < 2600; i++) { const d = R() ** 1.5, y = 612 + d * 80, x = R() * TW; if (y < gy(x) + 8) continue; gw.fillStyle = `rgba(${Math.floor(R() * 255)},0,0,${0.3 + R() * 0.5})`; gw.fillRect(x, y, 1 + d * 2, 1 + d * 1.5); }
  return { c, w };
}

/** 近景：覆雪松树、雪人、空荡荡的秋千、路灯（剪影 + 受光边 + 灯光辉光） */
function drawWinterNear(pal) {
  const H = 1100, c = mkCanvas(TW, H), g = c.getContext('2d');
  const gl = mkCanvas(TW, H), gg = gl.getContext('2d');
  const gy = (x) => H - 22 - 16 * (0.5 + 0.5 * periodic(x, 83));
  let R;
  const PINES = [[300, 640], [470, 470], [1580, 720], [3050, 560], [3230, 760], [3900, 420], [3720, 300], [140, 330], [1760, 380]];
  let caps = [];
  const pine = (x, h) => { caps = caps.concat(conifer(g, x, gy(x) + 4, h, R)); };
  const snowman = (x) => {
    const b = gy(x) + 6;
    for (const [r, dy] of [[46, 46], [34, 118], [24, 172]]) { g.beginPath(); g.arc(x, b - dy, r, 0, Math.PI * 2); g.fill(); }
    g.fillRect(x - 20, b - 202, 40, 6); g.fillRect(x - 13, b - 232, 26, 30);     // 帽子
    g.save(); g.lineWidth = 4; g.lineCap = 'round'; g.strokeStyle = g.fillStyle;
    g.beginPath(); g.moveTo(x - 30, b - 122); g.lineTo(x - 78, b - 150); g.moveTo(x - 60, b - 140); g.lineTo(x - 70, b - 162);
    g.moveTo(x + 30, b - 122); g.lineTo(x + 76, b - 104); g.stroke(); g.restore();
  };
  const swing = (x) => {
    const b = gy(x) + 4, top = b - 300, span = 260;
    g.save(); g.lineWidth = 9; g.lineCap = 'round'; g.strokeStyle = g.fillStyle;
    g.beginPath();
    for (const lx of [x, x + span]) { g.moveTo(lx - 50, b); g.lineTo(lx, top); g.lineTo(lx + 50, b); }
    g.moveTo(x - 6, top); g.lineTo(x + span + 6, top); g.stroke();
    g.lineWidth = 2.2;
    for (const sx of [x + 60, x + 160]) { g.beginPath(); g.moveTo(sx, top); g.lineTo(sx, b - 80); g.moveTo(sx + 40, top); g.lineTo(sx + 40, b - 80); g.stroke(); g.fillRect(sx - 6, b - 82, 52, 7); }
    g.restore();
  };
  // 雪坡
  g.beginPath(); g.moveTo(0, H);
  for (let x = 0; x <= TW; x += 8) g.lineTo(x, gy(x));
  g.lineTo(TW, H); g.closePath(); g.fill();
  const drawAll = () => {
    R = rnd(29);
    caps = [];
    for (const [x, h] of PINES) pine(x, h);
    snowman(1050); swing(2250);
  };
  const body = pal.near;
  g.save(); g.translate(0, -2.5); g.fillStyle = pal.nearRim; drawAll(); g.restore();
  g.fillStyle = body; drawAll();
  // 松枝上的积雪：枝条上沿盖一段雪（受光边一样亮，所以只画在本体上）
  snowOnBranches(g, caps, pal.snowNear, rnd(71), 0.5);
  g.fillStyle = body;
  lampPost(g, gg, pal, 1300, gy(1300) + 4, 400); lampPost(g, gg, pal, 2700, gy(2700) + 4, 430);
  return { c, gl };
}

/* ---------- 星光原野（大月亮 · 柔和山丘 · 孤树秋千 · 亮灯小屋 · 萤火） ---------- */
/** 月亮：圆盘 + 柔光晕 + 淡淡的月海（独立贴图，不横向循环） */
function drawMoon(pal) {
  const S = 1024, c = mkCanvas(S, S), g = c.getContext('2d'), m = S / 2, r = 150;
  let grd = g.createRadialGradient(m, m, r * 0.9, m, m, m);
  grd.addColorStop(0, pal.moonHalo); grd.addColorStop(0.25, 'rgba(255,240,220,0.12)'); grd.addColorStop(1, 'rgba(255,240,220,0)');
  g.fillStyle = grd; g.fillRect(0, 0, S, S);
  grd = g.createRadialGradient(m - r * 0.3, m - r * 0.3, 0, m, m, r);
  grd.addColorStop(0, pal.moonA); grd.addColorStop(1, pal.moonB);
  g.fillStyle = grd; g.beginPath(); g.arc(m, m, r, 0, Math.PI * 2); g.fill();
  g.save(); g.clip(); g.filter = 'blur(10px)';
  const R = rnd(5);
  for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(150,140,170,${0.08 + R() * 0.1})`; g.beginPath(); g.arc(m + (R() - 0.5) * r * 1.4, m + (R() - 0.5) * r * 1.4, r * (0.12 + R() * 0.25), 0, Math.PI * 2); g.fill(); }
  g.restore();
  return c;
}

/** 近景：起伏草坡 + 孤树（树下秋千）+ 亮着灯的小屋与篱笆 */
function drawMeadowNear(pal) {
  const H = 1100, c = mkCanvas(TW, H), g = c.getContext('2d');
  const gl = mkCanvas(TW, H), gg = gl.getContext('2d');
  const gy = (x) => H - 60 - 120 * (0.5 + 0.5 * periodic(x, 91, [[1, 1], [2.3, 0.35], [4.7, 0.1]]));
  let R;
  const tree = (x) => {
    const b = gy(x) + 6;
    broadTree(g, x, b, 520, R);
    // 横伸的粗枝，挂着秋千
    g.save(); g.lineCap = 'round'; g.strokeStyle = g.fillStyle;
    g.lineWidth = 13; g.beginPath(); g.moveTo(x + 8, b - 215); g.quadraticCurveTo(x + 95, b - 268, x + 185, b - 262); g.stroke();
    g.lineWidth = 6; g.beginPath(); g.moveTo(x + 150, b - 266); g.quadraticCurveTo(x + 190, b - 300, x + 222, b - 296); g.stroke();
    g.lineWidth = 1.6; g.beginPath(); g.moveTo(x + 122, b - 255); g.lineTo(x + 124, b - 78); g.moveTo(x + 166, b - 262); g.lineTo(x + 164, b - 78); g.stroke();
    g.restore(); g.fillRect(x + 114, b - 80, 58, 6);
    // 树下几株小灌木 + 远一点的小树
    for (const [dx, r] of [[-120, 26], [-90, 18], [60, 22]]) { g.beginPath(); g.ellipse(x + dx, b + 4, r * 1.4, r, 0, Math.PI, 0); g.fill(); }
  };
  const cottage = (x) => {
    const b = gy(x) + 8, w = 190, h = 110, top = b - h;
    g.fillRect(x, top, w, h);
    g.fillRect(x + w * 0.68, top - 80, 22, 60);
    g.beginPath(); g.moveTo(x - 18, top); g.lineTo(x + w / 2, top - 86); g.lineTo(x + w + 18, top); g.closePath(); g.fill();
    for (let k = 0; k < 9; k++) g.fillRect(x + w + 30 + k * 26, b - 44, 6, 44);   // 篱笆
    g.fillRect(x + w + 26, b - 34, 9 * 26, 5); g.fillRect(x + w + 26, b - 18, 9 * 26, 5);
    return [[x + 34, top + 30, 34, 40], [x + 120, top + 30, 34, 40]];
  };
  // 草坡 + 坡顶草叶
  g.beginPath(); g.moveTo(0, H);
  for (let x = 0; x <= TW; x += 6) g.lineTo(x, gy(x));
  g.lineTo(TW, H); g.closePath(); g.fill();
  const grass = () => { R = rnd(61); g.save(); g.lineWidth = 2; g.strokeStyle = g.fillStyle; g.beginPath(); for (let x = 0; x < TW; x += 4) { const y = gy(x) + 2, h = 6 + R() * 16; g.moveTo(x, y); g.quadraticCurveTo(x + 2, y - h * 0.6, x + (R() - 0.4) * 9, y - h); } g.stroke(); g.restore(); };
  let windows;
  const drawAll = () => { R = rnd(47); tree(820); windows = cottage(2560); broadTree(g, 3500, gy(3500) + 6, 260, R); broadTree(g, 1500, gy(1500) + 6, 200, R); };
  g.save(); g.translate(0, -2.5); g.fillStyle = pal.nearRim; drawAll(); grass(); g.restore();
  g.fillStyle = pal.near; drawAll(); grass();
  for (const [x, y, w, h] of windows) {
    g.fillStyle = pal.window; g.fillRect(x, y, w, h);
    g.fillStyle = pal.near; g.fillRect(x + w / 2 - 1.5, y, 3, h); g.fillRect(x, y + h / 2 - 1.5, w, 3);
    const grd = gg.createRadialGradient(x + w / 2, y + h / 2, 0, x + w / 2, y + h / 2, 150);
    grd.addColorStop(0, 'rgba(255,214,150,0.8)'); grd.addColorStop(0.2, 'rgba(255,190,120,0.3)'); grd.addColorStop(1, 'rgba(255,170,100,0)');
    gg.fillStyle = grd; gg.fillRect(x + w / 2 - 150, y + h / 2 - 150, 300, 300);
  }
  return { c, gl };
}

/* ================= 新主题的共用小部件 ================= */
/** 窗灯 / 光点写进遮罩：R 随机相位，G 冷色（0 暖 / 255 冷），B 信标，A 亮度 */
const lit = (gw, R, x, y, w, h, a, cool = 0, beacon = 0) => { gw.fillStyle = `rgba(${Math.floor(R() * 255)},${cool},${beacon},${a})`; gw.fillRect(x, y, w, h); };
/** 两遍绘制：先画偏移一点的受光轮廓，再画剪影本体（R 用同一个种子重置，保证两遍形状一致） */
const twoPass = (g, pal, seed, draw, dy = -2.5) => {
  g.save(); g.translate(0, dy); g.fillStyle = g.strokeStyle = pal.nearRim; draw(rnd(seed)); g.restore();
  g.fillStyle = g.strokeStyle = pal.near; draw(rnd(seed));
};
/** 飞檐屋顶（檐角上翘）：x,y 为檐口左端与檐线，w 宽，h 屋顶高，f 檐角外挑 */
function eaveRoof(g, x, y, w, h, f = w * 0.14) {
  g.beginPath();
  g.moveTo(x + w * 0.22, y - h); g.lineTo(x + w * 0.78, y - h);
  g.quadraticCurveTo(x + w * 0.86, y - h * 0.12, x + w + f, y - h * 0.34);
  g.lineTo(x + w + f * 0.7, y - h * 0.12);
  g.quadraticCurveTo(x + w * 0.92, y + h * 0.08, x + w * 0.5, y + h * 0.08);
  g.quadraticCurveTo(x + w * 0.08, y + h * 0.08, x - f * 0.7, y - h * 0.12);
  g.lineTo(x - f, y - h * 0.34);
  g.quadraticCurveTo(x + w * 0.14, y - h * 0.12, x + w * 0.22, y - h);
  g.closePath(); g.fill();
}
/** 串灯：两点之间下垂的弧线，挂一串灯笼（彩色本体画在 g，暖色辉光画在 gg） */
function lanternString(g, gg, pal, x0, y0, x1, y1, sag, gap = 56, size = 1) {
  const P = (u) => [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u + sag * 4 * u * (1 - u)];
  g.save(); g.lineWidth = 1.6; g.strokeStyle = pal.near; g.beginPath();
  for (let k = 0; k <= 40; k++) { const [x, y] = P(k / 40); k ? g.lineTo(x, y) : g.moveTo(x, y); }
  g.stroke(); g.restore();
  const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / gap));
  for (let i = 1; i < n; i++) {
    const [x, y] = P(i / n), r = 11 * size, hy = y + 6 * size + r;
    g.fillStyle = pal.near; g.fillRect(x - 0.8, y, 1.6, 6 * size);
    const grd = g.createRadialGradient(x - r * 0.3, hy - r * 0.3, 1, x, hy, r * 1.2);
    grd.addColorStop(0, pal.lanternLit); grd.addColorStop(1, pal.lantern);
    g.fillStyle = grd; g.beginPath(); g.ellipse(x, hy, r, r * 1.15, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = pal.near; g.fillRect(x - r * 0.45, hy - r * 1.2, r * 0.9, 3 * size); g.fillRect(x - r * 0.45, hy + r * 1.05, r * 0.9, 3 * size);
    g.fillRect(x - 0.8, hy + r * 1.15, 1.6, 8 * size);
    const gl = gg.createRadialGradient(x, hy, 0, x, hy, 70 * size);
    gl.addColorStop(0, 'rgba(255,150,90,0.75)'); gl.addColorStop(0.25, 'rgba(255,110,70,0.25)'); gl.addColorStop(1, 'rgba(255,90,60,0)');
    gg.fillStyle = gl; gg.fillRect(x - 70 * size, hy - 70 * size, 140 * size, 140 * size);
  }
}
/* ---------- 海边晚霞：落日 + 海面倒影 + 远岛灯塔 + 帆影 + 礁石栈桥 ---------- */
/** 落日：上半是沉到海平线的半个太阳与光晕，下半是海面上的金色倒影（独立贴图，中心线 = 海平线） */
function drawSun(pal) {
  const S = 1024, c = mkCanvas(S, S), g = c.getContext('2d'), m = S / 2, r = 110;
  g.save(); g.beginPath(); g.rect(0, 0, S, m); g.clip();
  let grd = g.createRadialGradient(m, m, r * 0.6, m, m, m);
  grd.addColorStop(0, pal.sunHalo); grd.addColorStop(0.35, 'rgba(255,160,110,0.12)'); grd.addColorStop(1, 'rgba(255,140,100,0)');
  g.fillStyle = grd; g.fillRect(0, 0, S, m);
  grd = g.createLinearGradient(0, m - r, 0, m + r * 0.4);
  grd.addColorStop(0, pal.sunA); grd.addColorStop(1, pal.sunB);
  g.fillStyle = grd; g.beginPath(); g.arc(m, m + r * 0.35, r, 0, Math.PI * 2); g.fill();
  g.restore();
  const R = rnd(19);
  g.save(); g.filter = 'blur(0.6px)';
  for (let i = 0; i < 420; i++) {
    const d = R() ** 1.25, y = m + 3 + d * (m - 8);
    const spread = r * (0.45 + d * 1.5);
    const x = m + (R() + R() - 1) * spread;
    const fall = Math.exp(-(((x - m) / spread) ** 2) * 1.6);
    const w = (10 + R() * 60) * (0.5 + d) * fall + 2;
    g.fillStyle = `rgba(255,${190 + Math.floor(R() * 50)},${120 + Math.floor(R() * 60)},${(0.2 + R() * 0.6) * (1 - d * 0.7) * fall})`;
    g.fillRect(x - w / 2, y, w, 1.2 + d * 3.5);
  }
  g.restore();
  return c;
}
/** 海面：近处深、远处泛光的渐变 + 细碎的浪线；粼粼波光写进遮罩逐帧闪烁 */
function drawSea(pal) {
  const H = 640, c = mkCanvas(TW, H), g = c.getContext('2d'), w = mkCanvas(TW, H), gw = w.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, H);
  grd.addColorStop(0, pal.seaFar); grd.addColorStop(0.3, pal.sea); grd.addColorStop(1, pal.ground);
  g.fillStyle = grd; g.fillRect(0, 0, TW, H);
  const R = rnd(23);
  g.fillStyle = pal.seaLine;
  for (let i = 0; i < 2600; i++) {
    const d = R() ** 1.7, y = 1 + d * (H - 4), x = R() * TW, len = 6 + (20 + d * 160) * R();
    g.globalAlpha = (0.05 + 0.2 * R()) * (1 - d * 0.6); g.fillRect(x, y, len, 0.8 + d * 2.5);
  }
  g.globalAlpha = 1;
  for (let i = 0; i < 3200; i++) { const d = R() ** 2.2, y = 1 + d * (H - 6), x = R() * TW; lit(gw, R, x, y, 1.5 + d * 9 * R(), 0.8 + d * 1.6, 0.15 + R() * 0.45); }
  return { c, w };
}
/** 远岛：几座低矮的岛屿剪影，其中一座有灯塔（塔顶信标闪烁），海平线上点点帆影 */
function drawIsles(pal) {
  const H = 700, c = mkCanvas(TW, H), g = c.getContext('2d'), w = mkCanvas(TW, H), gw = w.getContext('2d');
  const base = 692, R = rnd(37);
  const isle = (x, wd, ht, seed) => {
    const top = (u) => base - ht * Math.sin(Math.PI * u) ** 0.7 * (0.82 + 0.18 * Math.sin(u * 13 + seed)) - 6 * Math.sin(u * 41 + seed) * Math.sin(Math.PI * u);
    g.fillStyle = pal.isle; g.beginPath(); g.moveTo(x - wd / 2, base + 8);
    for (let k = 0; k <= 80; k++) { const u = k / 80; g.lineTo(x - wd / 2 + u * wd, top(u)); }
    g.lineTo(x + wd / 2, base + 8); g.closePath(); g.fill();
    g.save(); g.strokeStyle = pal.isleRim; g.globalAlpha = 0.35; g.lineWidth = 4; g.filter = 'blur(1.5px)'; g.beginPath();
    for (let k = 0; k <= 80; k++) { const u = k / 80; g.lineTo(x - wd / 2 + u * wd, top(u) + 1); }
    g.stroke(); g.restore();
    return top;
  };
  isle(TW * 0.1, 640, 110, 1); isle(TW * 0.33, 300, 55, 2); isle(TW * 0.86, 460, 85, 4);
  const LX = TW * 0.6, top = isle(LX, 820, 160, 3);
  // 灯塔：立在大岛一端的高点
  const tx = LX + 180, ty = top((tx - (LX - 410)) / 820) + 4;
  g.fillStyle = pal.isle;
  g.beginPath(); g.moveTo(tx - 16, ty); g.lineTo(tx - 10, ty - 120); g.lineTo(tx + 10, ty - 120); g.lineTo(tx + 16, ty); g.closePath(); g.fill();
  g.fillRect(tx - 15, ty - 128, 30, 8); g.fillRect(tx - 9, ty - 148, 18, 20);
  g.beginPath(); g.moveTo(tx - 12, ty - 148); g.lineTo(tx, ty - 162); g.lineTo(tx + 12, ty - 148); g.fill();
  g.fillRect(tx + 18, ty - 26, 34, 26); g.beginPath(); g.moveTo(tx + 14, ty - 26); g.lineTo(tx + 35, ty - 40); g.lineTo(tx + 56, ty - 26); g.fill(); // 守塔人小屋
  lit(gw, R, tx - 7, ty - 145, 14, 12, 1, 60, 255);
  lit(gw, R, tx + 26, ty - 18, 7, 8, 0.9); lit(gw, R, tx + 40, ty - 18, 7, 8, 0.8);
  // 帆影
  for (const [x, s] of [[TW * 0.22, 1], [TW * 0.45, 0.7], [TW * 0.74, 0.85], [TW * 0.96, 0.6]]) {
    g.fillStyle = pal.isle;
    g.beginPath(); g.moveTo(x - 30 * s, base - 4); g.lineTo(x + 34 * s, base - 4); g.lineTo(x + 26 * s, base + 4); g.lineTo(x - 24 * s, base + 4); g.fill();
    g.beginPath(); g.moveTo(x, base - 6); g.lineTo(x, base - 92 * s); g.lineTo(x + 30 * s, base - 10); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(x - 3, base - 84 * s); g.lineTo(x - 26 * s, base - 12); g.lineTo(x - 3, base - 12); g.closePath(); g.fill();
    lit(gw, R, x - 2, base - 96 * s, 3, 3, 0.8);
  }
  return { c, w };
}
/** 近景：礁石与海草、伸向海里的木栈桥（栈桥上一对路灯）、长椅 */
function drawShoreNear(pal) {
  const H = 1100, c = mkCanvas(TW, H), g = c.getContext('2d'), gl = mkCanvas(TW, H), gg = gl.getContext('2d');
  const gy = (x) => H - 30 - 26 * (0.5 + 0.5 * periodic(x, 101));
  g.fillStyle = pal.near; g.beginPath(); g.moveTo(0, H);
  for (let x = 0; x <= TW; x += 8) g.lineTo(x, gy(x));
  g.lineTo(TW, H); g.closePath(); g.fill();
  const rock = (R, x, wd, ht) => {
    const b = gy(x) + 12; g.beginPath(); g.moveTo(x - wd / 2, b);
    const n = 9; for (let k = 1; k < n; k++) { const u = k / n; g.lineTo(x - wd / 2 + u * wd + (R() - 0.5) * wd * 0.08, b - ht * Math.sin(Math.PI * u) ** 0.6 * (0.7 + R() * 0.3)); }
    g.lineTo(x + wd / 2, b); g.closePath(); g.fill();
  };
  const grass = (R, x, n) => { g.save(); g.lineWidth = 2; for (let i = 0; i < n; i++) { const xx = x + (R() - 0.5) * 120, y = gy(xx) + 2, h = 30 + R() * 70; g.beginPath(); g.moveTo(xx, y); g.quadraticCurveTo(xx + (R() - 0.5) * 20, y - h * 0.6, xx + (R() - 0.3) * 40, y - h); g.stroke(); } g.restore(); };
  const PX = 1500, PL = 1300, deck = H - 190;
  const pier = () => {
    g.fillRect(PX, deck, PL, 12);
    for (let x = PX + 20; x < PX + PL; x += 70) g.fillRect(x, deck + 10, 9, H - deck);
    g.fillRect(PX, deck - 50, PL, 4); for (let x = PX; x <= PX + PL; x += 52) g.fillRect(x, deck - 50, 4, 50);
  };
  const scene = (R) => {
    rock(R, 260, 520, 220); rock(R, 560, 300, 120); rock(R, 3500, 600, 260); rock(R, 3820, 360, 150); rock(R, 1180, 260, 90);
    grass(R, 300, 40); grass(R, 3600, 50); grass(R, 1250, 20);
    pier();
    g.fillRect(2950, gy(2950) - 34, 120, 6); g.fillRect(2950, gy(2950) - 62, 120, 5); g.fillRect(2958, gy(2950) - 34, 5, 34); g.fillRect(3057, gy(2950) - 34, 5, 34);
  };
  twoPass(g, pal, 41, scene);
  lampPost(g, gg, pal, PX + 60, deck, 330); lampPost(g, gg, pal, PX + PL - 60, deck, 330);
  // 路灯在湿沙 / 海面上的倒影
  for (const x of [PX + 60, PX + PL - 60]) { const gr = gg.createLinearGradient(0, deck, 0, H); gr.addColorStop(0, 'rgba(255,190,120,0.35)'); gr.addColorStop(1, 'rgba(255,170,100,0)'); gg.fillStyle = gr; gg.fillRect(x - 10, deck + 14, 20, H - deck); }
  return { c, gl };
}

/* ---------- 夜樱河畔：远山 · 河边人家与拱桥 · 串灯 · 樱花树 · 花瓣飘落 ---------- */
/** 中景：飞檐小屋沿河排开、一座石拱桥、一座小塔；河面映着灯影 */
function drawRiverside(pal) {
  const H = 820, c = mkCanvas(TW, H), g = c.getContext('2d'), w = mkCanvas(TW, H), gw = w.getContext('2d');
  const bank = 690, R = rnd(53);
  // 河面
  let grd = g.createLinearGradient(0, bank, 0, H); grd.addColorStop(0, pal.river); grd.addColorStop(1, pal.ground);
  g.fillStyle = grd; g.fillRect(0, bank, TW, H - bank);
  g.fillStyle = pal.tower;
  g.fillRect(0, bank - 8, TW, 10); // 河岸
  const BRIDGE = TW * 0.47, PAGODA = TW * 0.78;
  for (let x = 20; x < TW - 120;) {
    if (Math.abs(x - BRIDGE) < 260 || Math.abs(x - PAGODA) < 120) { x += 60; continue; }
    const ww = 70 + R() * 90, hh = 34 + R() * 34, rh = 20 + R() * 16, top = bank - hh;
    g.fillStyle = pal.tower; g.fillRect(x, top, ww, hh);
    g.fillStyle = pal.towerLit; g.globalAlpha = 0.25; g.fillRect(x, top, 3, hh); g.globalAlpha = 1; g.fillStyle = pal.tower;
    eaveRoof(g, x, top, ww, rh);
    if (R() < 0.35) { const t2 = top - rh * 0.9, w2 = ww * 0.55; g.fillRect(x + ww * 0.22, t2, w2, rh * 0.7); eaveRoof(g, x + ww * 0.22, t2, w2, rh * 0.8); }
    for (let wx = x + 8; wx < x + ww - 14; wx += 18) if (R() < 0.6) { lit(gw, R, wx, top + 8, 10, Math.min(16, hh - 14), 0.6 + R() * 0.4); lit(gw, R, wx + 2, bank + 6 + R() * 10, 6, 30 + R() * 40, 0.12 + R() * 0.15); }
    x += ww + 18 + R() * 30;
  }
  // 石拱桥
  { const x = BRIDGE, span = 420, rise = 90; g.fillStyle = pal.tower;
    g.beginPath(); g.moveTo(x - span / 2 - 40, bank); g.quadraticCurveTo(x, bank - rise * 2.1, x + span / 2 + 40, bank); g.lineTo(x + span / 2 + 40, bank + 4); g.lineTo(x - span / 2 - 40, bank + 4); g.closePath(); g.fill();
    g.save(); g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.ellipse(x, bank + 4, span * 0.3, rise * 0.75, 0, Math.PI, 0); g.fill(); g.restore();
    g.fillStyle = pal.tower; for (let k = -5; k <= 5; k++) { const px = x + k * 34, py = bank - rise * 1.05 * (1 - (k / 6.2) ** 2); g.fillRect(px - 2, py - 22, 4, 22); }
    g.save(); g.strokeStyle = pal.tower; g.lineWidth = 3; g.beginPath(); g.moveTo(x - 190, bank - 30); g.quadraticCurveTo(x, bank - rise * 2.1 - 22, x + 190, bank - 30); g.stroke(); g.restore();
    // 拱下水面的倒影（拱洞的环）
    g.save(); g.strokeStyle = pal.towerLit; g.globalAlpha = 0.2; g.lineWidth = 2; g.beginPath(); g.ellipse(x, bank + 6, span * 0.3, rise * 0.6, 0, 0, Math.PI); g.stroke(); g.restore();
  }
  // 小塔（五层）
  { const x = PAGODA; let y = bank, wd = 120; g.fillStyle = pal.tower;
    for (let i = 0; i < 5; i++) { const hh = 42 - i * 3; g.fillRect(x - wd / 2 + 10, y - hh, wd - 20, hh); eaveRoof(g, x - wd / 2, y - hh, wd, 26 - i * 2, 22); lit(gw, R, x - 6, y - hh + 10, 12, 14, 0.8); y -= hh + 18; wd *= 0.84; }
    g.fillRect(x - 2, y - 70, 4, 74); for (let k = 0; k < 5; k++) g.fillRect(x - 8 + k, y - 20 - k * 10, 16 - 2 * k, 3);
  }
  // 沿河的串灯（小光点）
  for (let k = 0; k < 2; k++) {
    const y0 = bank - 70 - k * 30;
    for (let x = 0; x < TW; x += 9) { const y = y0 + 16 * Math.sin((x / 300) * Math.PI) ** 2; if (R() < 0.75) { lit(gw, R, x, y, 3, 3, 0.7); lit(gw, R, x, bank + 10 + (bank - y) * 0.6, 2, 5, 0.18); } }
  }
  return { c, w };
}
/** 近景：樱花树（或秋天的枫树）+ 石灯笼 + 长椅；cols：花 / 叶的颜色 */
function drawBlossomNear(pal, cols, { maple = false } = {}) {
  const H = 1100, c = mkCanvas(TW, H), g = c.getContext('2d'), gl = mkCanvas(TW, H), gg = gl.getContext('2d');
  const gy = (x) => H - 40 - 50 * (0.5 + 0.5 * periodic(x, 67, [[1, 1], [2.3, 0.4], [4.7, 0.1]]));
  g.fillStyle = pal.near; g.beginPath(); g.moveTo(0, H);
  for (let x = 0; x <= TW; x += 8) g.lineTo(x, gy(x));
  g.lineTo(TW, H); g.closePath(); g.fill();
  const TREES = maple ? [[380, 560], [820, 360], [1700, 640], [2200, 300], [2900, 520], [3350, 400], [3800, 600]]
    : [[300, 540], [760, 360], [1600, 660], [2180, 300], [2950, 560], [3420, 420], [3860, 620]];
  const shade = maple ? '#5a2018' : '#7a4a78'; // 花簇背光一侧的暗色，让树冠有层次、透气
  // 枝干剪影（带受光边）
  twoPass(g, pal, 19, (R) => { for (const [x, h] of TREES) broadTree(g, x, gy(x) + 6, h, R, { leaves: false }); });
  // 花簇 / 叶簇：同一套随机数重新走一遍枝条，只画颜色
  { // 用同一个种子重算一遍枝梢位置（不消耗别的随机数，保证与剪影完全重合），再用另一组随机数画花簇
    const Rs = rnd(19), tmp = mkCanvas(1, 1).getContext('2d');
    const all = TREES.map(([x, h]) => [h, broadTree(tmp, x, gy(x) + 6, h, Rs, { leaves: false })]);
    const R = rnd(77);
    for (const [h, tips] of all) {
      for (const [tx, ty] of tips) {
        if (R() < 0.12) continue; // 有些枝梢空着，透出天空
        // 先画背光的暗色花簇（偏下），再画受光的亮色小花簇（偏上），最后点几颗高光
        for (let i = 0, k = 3 + Math.floor(R() * 3); i < k; i++) {
          const a = R() * Math.PI * 2, d = R() * h * 0.06, r = h * (0.014 + R() * 0.018);
          g.globalAlpha = 0.35 + R() * 0.3; g.fillStyle = shade;
          g.beginPath(); g.arc(tx + Math.cos(a) * d, ty + Math.abs(Math.sin(a)) * d * 0.6 + r * 0.4, r, 0, Math.PI * 2); g.fill();
        }
        for (let i = 0, k = 6 + Math.floor(R() * 6); i < k; i++) {
          const a = R() * Math.PI * 2, d = R() * h * 0.07, r = h * (0.007 + R() * 0.016);
          g.globalAlpha = 0.45 + R() * 0.45; g.fillStyle = cols[Math.floor(R() * cols.length)];
          g.beginPath(); g.ellipse(tx + Math.cos(a) * d, ty + Math.sin(a) * d * 0.6 - r * 0.3, r * (1 + R() * 0.5), r, R() * 3, 0, Math.PI * 2); g.fill();
        }
        g.globalAlpha = 0.8; g.fillStyle = cols[cols.length - 1];
        for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(tx + (R() - 0.5) * h * 0.08, ty - R() * h * 0.04, 1.5 + R() * 2, 0, Math.PI * 2); g.fill(); }
      }
    }
    g.globalAlpha = 1;
    // 地上的落花 / 落叶
    for (let i = 0; i < 1600; i++) { const x = R() * TW, y = gy(x) + 4 + R() * 30; g.globalAlpha = 0.25 + R() * 0.5; g.fillStyle = cols[Math.floor(R() * cols.length)]; g.beginPath(); g.ellipse(x, y, 2 + R() * 3, 1 + R() * 1.5, R() * 3, 0, Math.PI * 2); g.fill(); }
    g.globalAlpha = 1;
  }
  g.fillStyle = pal.near;
  // 石灯笼（樱花）/ 路灯（枫树）
  for (const x of [1050, 2350]) {
    const b = gy(x) + 4;
    if (maple) { lampPost(g, gg, pal, x, b, 380); continue; }
    g.fillRect(x - 20, b - 14, 40, 14); g.fillRect(x - 7, b - 90, 14, 76); g.fillRect(x - 24, b - 100, 48, 10);
    g.fillRect(x - 18, b - 140, 36, 40); eaveRoof(g, x - 26, b - 140, 52, 22, 10); g.fillRect(x - 4, b - 172, 8, 14);
    g.fillStyle = pal.lampGlass; g.fillRect(x - 11, b - 132, 22, 24); g.fillStyle = pal.near;
    const grd = gg.createRadialGradient(x, b - 120, 0, x, b - 120, 120);
    grd.addColorStop(0, 'rgba(255,214,150,0.85)'); grd.addColorStop(0.18, 'rgba(255,190,130,0.3)'); grd.addColorStop(1, 'rgba(255,170,110,0)');
    gg.fillStyle = grd; gg.fillRect(x - 120, b - 240, 240, 240);
  }
  { const x = 2500, b = gy(x) + 4; g.fillRect(x, b - 34, 120, 6); g.fillRect(x, b - 62, 120, 5); g.fillRect(x + 8, b - 34, 5, 34); g.fillRect(x + 107, b - 34, 5, 34); }
  return { c, gl };
}

/* ---------- 秋日田园：起伏麦田 · 谷仓 · 风车 · 草垛 · 枫树落叶 ---------- */
function drawFarmland(pal) {
  const H = 800, c = mkCanvas(TW, H), g = c.getContext('2d'), w = mkCanvas(TW, H), gw = w.getContext('2d');
  const R = rnd(61), gy = (x) => 650 - 40 * (0.5 + 0.5 * periodic(x, 71, [[1, 1], [2.3, 0.5], [4.7, 0.15]]));
  // 远处一排树林（暖色树冠，很淡）
  for (let x = 0; x < TW; x += 18 + R() * 26) { const b = gy(x) + 4, r = 14 + R() * 26; g.fillStyle = R() < 0.5 ? pal.leafFar : pal.leafFar2; g.globalAlpha = 0.85; g.beginPath(); g.arc(x, b - r * 0.8, r, 0, Math.PI * 2); g.fill(); }
  g.globalAlpha = 1;
  // 田地
  g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= TW; x += 6) g.lineTo(x, gy(x)); g.lineTo(TW, H); g.closePath();
  const grd = g.createLinearGradient(0, 600, 0, H); grd.addColorStop(0, pal.field); grd.addColorStop(1, pal.ground); g.fillStyle = grd; g.fill();
  g.save(); g.strokeStyle = pal.fieldLine; g.globalAlpha = 0.25; g.lineWidth = 1.5;
  for (let k = 1; k < 9; k++) { g.beginPath(); for (let x = 0; x <= TW; x += 12) g.lineTo(x, gy(x) + k * k * 1.8 + 6 * Math.sin(x / 420 + k)); g.stroke(); }
  g.restore();
  g.fillStyle = pal.tower;
  // 谷仓（复折屋顶）
  const barn = (x) => { const b = gy(x) + 6, ww = 150, hh = 70; g.fillRect(x, b - hh, ww, hh);
    g.beginPath(); g.moveTo(x - 6, b - hh); g.lineTo(x + 18, b - hh - 40); g.lineTo(x + ww / 2, b - hh - 62); g.lineTo(x + ww - 18, b - hh - 40); g.lineTo(x + ww + 6, b - hh); g.closePath(); g.fill();
    lit(gw, R, x + ww / 2 - 9, b - hh - 34, 18, 18, 0.9); lit(gw, R, x + 18, b - 40, 12, 14, 0.8); };
  // 风车：桁架塔 + 一圈叶片 + 尾翼
  const mill = (x) => { const b = gy(x) + 4, ht = 230;
    g.save(); g.strokeStyle = pal.tower; g.lineWidth = 3;
    g.beginPath(); g.moveTo(x - 30, b); g.lineTo(x - 4, b - ht); g.moveTo(x + 30, b); g.lineTo(x + 4, b - ht);
    for (let k = 1; k < 7; k++) { const y = b - (ht * k) / 7, hw = 30 - (26 * k) / 7; g.moveTo(x - hw, y); g.lineTo(x + hw, y); }
    for (let k = 0; k < 7; k++) { const y0 = b - (ht * k) / 7, y1 = b - (ht * (k + 1)) / 7, h0 = 30 - (26 * k) / 7, h1 = 30 - (26 * (k + 1)) / 7; g.moveTo(x - h0, y0); g.lineTo(x + h1, y1); g.moveTo(x + h0, y0); g.lineTo(x - h1, y1); }
    g.stroke(); g.lineWidth = 2.5; const cy = b - ht - 4;
    for (let k = 0; k < 18; k++) { const a = (k / 18) * Math.PI * 2; g.beginPath(); g.moveTo(x + Math.cos(a) * 10, cy + Math.sin(a) * 10); g.lineTo(x + Math.cos(a) * 52, cy + Math.sin(a) * 52); g.stroke(); }
    g.beginPath(); g.arc(x, cy, 52, 0, Math.PI * 2); g.stroke(); g.restore();
    g.fillStyle = pal.tower; g.beginPath(); g.moveTo(x, cy); g.lineTo(x + 80, cy - 14); g.lineTo(x + 80, cy + 14); g.closePath(); g.fill(); };
  const stack = (x, s) => { const b = gy(x) + 6; g.beginPath(); g.ellipse(x, b, 34 * s, 30 * s, 0, Math.PI, 0); g.fill(); g.fillRect(x - 2, b - 38 * s, 4, 10 * s); };
  barn(TW * 0.3); mill(TW * 0.3 + 260); mill(TW * 0.82);
  for (const [x, s] of [[TW * 0.12, 1], [TW * 0.15, 0.8], [TW * 0.52, 1.1], [TW * 0.55, 0.9], [TW * 0.68, 1]]) stack(x, s);
  // 小屋 + 篱笆
  { const x = TW * 0.62, b = gy(x) + 6; g.fillRect(x, b - 50, 90, 50); g.beginPath(); g.moveTo(x - 10, b - 50); g.lineTo(x + 45, b - 86); g.lineTo(x + 100, b - 50); g.fill(); g.fillRect(x + 64, b - 92, 12, 30); lit(gw, R, x + 14, b - 36, 12, 14, 0.95); lit(gw, R, x + 56, b - 36, 12, 14, 0.85); }
  for (let x = 0; x < TW; x += 40) { const b = gy(x) + 30; if (Math.sin(x / 700) > 0.2) { g.fillRect(x, b - 18, 3, 18); g.fillRect(x, b - 14, 40, 2); } }
  return { c, w };
}

/* ---------- 雨夜都市：雨幕里的楼群 · 湿漉漉的街道 · 撑伞的人 · 路灯倒影 ---------- */
function drawRainStreet(pal) {
  const H = 1100, c = mkCanvas(TW, H), g = c.getContext('2d'), gl = mkCanvas(TW, H), gg = gl.getContext('2d');
  const road = H - 70;
  g.fillStyle = pal.near; g.fillRect(0, road, TW, H - road);
  const LAMPS = [500, 1350, 2200, 3050, 3850];
  const person = (x, s = 1) => { const b = road + 2;
    g.fillRect(x - 7 * s, b - 46 * s, 5 * s, 46 * s); g.fillRect(x + 2 * s, b - 46 * s, 5 * s, 46 * s);         // 腿
    g.beginPath(); g.moveTo(x - 14 * s, b - 40 * s); g.lineTo(x - 11 * s, b - 100 * s); g.lineTo(x + 11 * s, b - 100 * s); g.lineTo(x + 15 * s, b - 40 * s); g.closePath(); g.fill(); // 大衣
    g.beginPath(); g.arc(x, b - 110 * s, 9 * s, 0, Math.PI * 2); g.fill();
    g.fillRect(x + 8 * s, b - 150 * s, 2.5 * s, 62 * s);                                                     // 伞柄
    g.beginPath(); g.moveTo(x - 50 * s, b - 140 * s); g.quadraticCurveTo(x + 9 * s, b - 205 * s, x + 68 * s, b - 140 * s);
    for (let k = 4; k >= 0; k--) { const u = k / 4; g.quadraticCurveTo(x - 50 * s + (u + 0.125) * 118 * s, b - 132 * s, x - 50 * s + u * 118 * s, b - 140 * s); }
    g.fill(); };
  const scene = () => {
    // 栏杆 + 行道树（光秃的枝丫）
    g.fillRect(0, road - 46, TW, 4); g.fillRect(0, road - 24, TW, 3); for (let x = 0; x < TW; x += 46) g.fillRect(x, road - 46, 3, 46);
    const R = rnd(83); for (const [x, h] of [[900, 380], [1800, 470], [2650, 330], [3500, 430]]) broadTree(g, x, road, h, R, { leaves: false });
    person(1420, 1.05); person(2900, 0.9);
    // 公交站棚
    { const x = 1950; g.fillRect(x, road - 190, 8, 190); g.fillRect(x + 230, road - 190, 8, 190); g.fillRect(x - 20, road - 200, 278, 12); g.fillRect(x + 20, road - 60, 190, 6); }
  };
  twoPass(g, pal, 1, scene, -2);
  for (const x of LAMPS) lampPost(g, gg, pal, x, road + 2, 440);
  // 湿路面：灯光拉长的倒影 + 霓虹色小光斑
  for (const x of LAMPS) {
    const gr = gg.createLinearGradient(0, road, 0, H); gr.addColorStop(0, 'rgba(255,200,140,0.55)'); gr.addColorStop(1, 'rgba(255,180,120,0)');
    gg.fillStyle = gr; gg.fillRect(x - 14, road + 4, 28, H - road);
  }
  const R = rnd(87);
  for (let i = 0; i < 160; i++) { const x = R() * TW, y = road + 8 + R() * (H - road - 10); gg.fillStyle = [`rgba(255,90,160,${0.12 + R() * 0.2})`, `rgba(90,170,255,${0.12 + R() * 0.2})`, `rgba(255,190,120,${0.1 + R() * 0.15})`][Math.floor(R() * 3)]; gg.fillRect(x, y, 3 + R() * 6, 10 + R() * 40); }
  return { c, gl };
}

/* ---------- 灯会烟火：飞檐古镇 · 宝塔 · 柳树 · 红灯笼 · 烟花 · 孔明灯 ---------- */
function drawOldTown(pal) {
  const H = 860, c = mkCanvas(TW, H), g = c.getContext('2d'), w = mkCanvas(TW, H), gw = w.getContext('2d');
  const base = 820, R = rnd(97);
  g.fillStyle = pal.ground; g.fillRect(0, base, TW, H - base);
  const PAGODA = TW * 0.36, GATE = TW * 0.72;
  for (let x = 0; x < TW;) {
    if (Math.abs(x - PAGODA) < 130 || Math.abs(x - GATE) < 230) { x += 50; continue; }
    const ww = 80 + R() * 110, hh = 40 + R() * 50, rh = 24 + R() * 18, top = base - hh;
    g.fillStyle = pal.tower; g.fillRect(x, top, ww, hh + 4); eaveRoof(g, x, top, ww, rh);
    g.fillStyle = pal.towerLit; g.globalAlpha = 0.22; g.fillRect(x, top, 3, hh); g.globalAlpha = 1;
    for (let wx = x + 10; wx < x + ww - 16; wx += 20) if (R() < 0.65) lit(gw, R, wx, top + 10, 11, Math.min(18, hh - 16), 0.6 + R() * 0.4);
    x += ww + 8 + R() * 22;
  }
  g.fillStyle = pal.tower;
  { // 宝塔：七层，层层飞檐，檐下挂灯
    const x = PAGODA; let y = base, wd = 170;
    for (let i = 0; i < 7; i++) { const hh = 52 - i * 4; g.fillRect(x - wd / 2 + 14, y - hh, wd - 28, hh + 2); eaveRoof(g, x - wd / 2, y - hh, wd, 30 - i * 2, 26);
      for (const dx of [-0.42, 0.42]) lit(gw, R, x + dx * wd - 3, y - hh + 2, 6, 8, 1);
      lit(gw, R, x - 8, y - hh + 14, 16, 18, 0.85); y -= hh + 20; wd *= 0.86; }
    g.fillRect(x - 3, y - 90, 6, 94); for (let k = 0; k < 6; k++) g.beginPath(), g.ellipse(x, y - 12 - k * 12, 10 - k, 3, 0, 0, Math.PI * 2), g.fill();
  }
  { // 城门楼：台基 + 门洞 + 重檐
    const x = GATE, b = base; g.fillRect(x - 200, b - 120, 400, 120);
    g.save(); g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.moveTo(x - 40, b); g.lineTo(x - 40, b - 60); g.arc(x, b - 60, 40, Math.PI, 0); g.lineTo(x + 40, b); g.fill(); g.restore();
    g.fillRect(x - 150, b - 190, 300, 70); eaveRoof(g, x - 170, b - 190, 340, 44, 40);
    g.fillRect(x - 100, b - 262, 200, 40); eaveRoof(g, x - 120, b - 262, 240, 40, 36);
    for (let k = -3; k <= 3; k++) lit(gw, R, x + k * 38 - 7, b - 176, 14, 30, 0.85);
    for (let k = -2; k <= 2; k++) lit(gw, R, x + k * 36 - 6, b - 254, 12, 18, 0.8);
  }
  // 远处街上的灯笼光点
  for (let i = 0; i < 1600; i++) lit(gw, R, R() * TW, base - 4 + R() * 30, 2 + R() * 2, 2 + R() * 2, 0.25 + R() * 0.5);
  return { c, w };
}
/** 近景：垂柳 + 石桥栏杆 + 一串串红灯笼 */
function drawFestivalNear(pal) {
  const H = 1100, c = mkCanvas(TW, H), g = c.getContext('2d'), gl = mkCanvas(TW, H), gg = gl.getContext('2d');
  const gy = (x) => H - 36 - 14 * (0.5 + 0.5 * periodic(x, 113));
  g.fillStyle = pal.near; g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= TW; x += 8) g.lineTo(x, gy(x)); g.lineTo(TW, H); g.closePath(); g.fill();
  const willow = (R, x, h) => {
    const b = gy(x) + 6, tips = broadTree(g, x, b, h, R, { leaves: false });
    g.save(); g.lineCap = 'round';
    for (const [tx, ty] of tips) for (let k = 0; k < 6; k++) {
      const len = h * (0.25 + R() * 0.35), sx = tx + (R() - 0.5) * 30, sw = (R() - 0.5) * 30;
      g.lineWidth = 1 + R() * 1.4; g.beginPath(); g.moveTo(sx, ty); g.bezierCurveTo(sx + sw * 0.2, ty + len * 0.3, sx + sw, ty + len * 0.6, sx + sw * 0.8, Math.min(b, ty + len)); g.stroke();
    }
    g.restore();
  };
  const scene = (R) => {
    willow(R, 360, 560); willow(R, 3720, 600); willow(R, 2050, 420);
    // 石桥栏杆
    const y = gy(1200) - 4; g.fillRect(900, y - 60, 900, 8); g.fillRect(900, y - 12, 900, 12);
    for (let x = 900; x <= 1800; x += 75) { g.fillRect(x - 6, y - 76, 12, 76); g.beginPath(); g.arc(x, y - 78, 8, 0, Math.PI * 2); g.fill(); }
  };
  twoPass(g, pal, 7, scene);
  lanternString(g, gg, pal, 0, 300, 1200, 360, 120, 70, 1.3);
  lanternString(g, gg, pal, 1200, 360, 2600, 300, 140, 70, 1.3);
  lanternString(g, gg, pal, 2600, 300, TW, 300, 130, 70, 1.3);
  lanternString(g, gg, pal, 400, 520, 1900, 560, 90, 90, 1);
  lanternString(g, gg, pal, 2300, 540, 3800, 500, 90, 90, 1);
  return { c, gl };
}

/* ---------- 极光雪湖：极光 · 雪峰 · 针叶林湖岸 · 木屋 · 帐篷篝火 ---------- */
function drawLakeShore(pal) {
  const H = 760, c = mkCanvas(TW, H), g = c.getContext('2d'), w = mkCanvas(TW, H), gw = w.getContext('2d');
  const shore = 600, R = rnd(131);
  // 湖面：映出天光的冷色渐变 + 几道浅亮的水纹
  let grd = g.createLinearGradient(0, shore, 0, H); grd.addColorStop(0, pal.lake); grd.addColorStop(1, pal.ground);
  g.fillStyle = grd; g.fillRect(0, shore, TW, H - shore);
  g.fillStyle = pal.lakeLine;
  for (let i = 0; i < 900; i++) { const d = R() ** 1.5, y = shore + 4 + d * (H - shore - 6), x = R() * TW; g.globalAlpha = 0.06 + R() * 0.16; g.fillRect(x, y, 20 + R() * 120 * (0.4 + d), 1 + d * 1.5); }
  g.globalAlpha = 1;
  for (let i = 0; i < 1400; i++) { const d = R() ** 2, y = shore + 4 + d * (H - shore - 8), x = R() * TW; lit(gw, R, x, y, 2 + d * 8 * R(), 1 + d, 0.12 + R() * 0.3, 255); }
  // 湖岸针叶林：密密的小云杉，倒映在湖里
  g.fillStyle = pal.tower;
  const trees = [];
  for (let x = 0; x < TW; x += 7 + R() * 16) { const dens = 0.5 + 0.5 * periodic(x, 133); if (dens < 0.25) continue; trees.push([x, 30 + R() * 80 * (0.5 + dens)]); }
  for (const [x, h] of trees) { g.beginPath(); g.moveTo(x - h * 0.2, shore + 2); g.lineTo(x, shore - h); g.lineTo(x + h * 0.2, shore + 2); g.fill(); }
  g.save(); g.globalAlpha = 0.28; for (const [x, h] of trees) { g.beginPath(); g.moveTo(x - h * 0.2, shore + 2); g.lineTo(x, shore + h * 0.8); g.lineTo(x + h * 0.2, shore + 2); g.fill(); } g.restore();
  g.fillRect(0, shore - 4, TW, 8);
  // 木屋
  for (const x of [TW * 0.28, TW * 0.71]) { const b = shore; g.fillRect(x, b - 44, 80, 44); g.beginPath(); g.moveTo(x - 10, b - 44); g.lineTo(x + 40, b - 80); g.lineTo(x + 90, b - 44); g.fill(); g.fillRect(x + 58, b - 86, 10, 26);
    lit(gw, R, x + 12, b - 32, 12, 14, 1); lit(gw, R, x + 52, b - 32, 12, 14, 0.9); lit(gw, R, x + 10, b + 6, 16, 50, 0.22); lit(gw, R, x + 50, b + 6, 16, 44, 0.18); }
  return { c, w };
}
function drawCampNear(pal) {
  const H = 1100, c = mkCanvas(TW, H), g = c.getContext('2d'), gl = mkCanvas(TW, H), gg = gl.getContext('2d');
  const gy = (x) => H - 30 - 40 * (0.5 + 0.5 * periodic(x, 141, [[1, 1], [2.3, 0.4], [4.7, 0.1]]));
  g.fillStyle = pal.near; g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= TW; x += 8) g.lineTo(x, gy(x)); g.lineTo(TW, H); g.closePath(); g.fill();
  const PINES = [[220, 700], [430, 520], [600, 380], [3300, 620], [3520, 780], [3760, 460], [1900, 300]];
  let caps = [];
  twoPass(g, pal, 23, (R) => { caps = []; for (const [x, h] of PINES) caps = caps.concat(conifer(g, x, gy(x) + 4, h, R)); });
  snowOnBranches(g, caps, pal.snowNear, rnd(29), 0.45);
  g.fillStyle = pal.near;
  // 帐篷（门帘里透出暖光）+ 篝火
  const tx = 2400, tb = gy(tx) + 4;
  g.beginPath(); g.moveTo(tx - 110, tb); g.lineTo(tx, tb - 150); g.lineTo(tx + 120, tb); g.closePath(); g.fill();
  g.fillStyle = pal.lampGlass; g.globalAlpha = 0.85; g.beginPath(); g.moveTo(tx - 26, tb); g.lineTo(tx, tb - 92); g.lineTo(tx + 24, tb); g.closePath(); g.fill(); g.globalAlpha = 1; g.fillStyle = pal.near;
  const fx = 2640, fb = gy(fx) + 2;
  g.save(); g.lineWidth = 7; g.lineCap = 'round'; g.strokeStyle = pal.near; g.beginPath(); g.moveTo(fx - 30, fb); g.lineTo(fx + 26, fb - 16); g.moveTo(fx + 30, fb); g.lineTo(fx - 24, fb - 18); g.stroke(); g.restore();
  for (const [x, y, r, a] of [[tx, tb - 50, 240, 0.55], [fx, fb - 20, 300, 0.85]]) {
    const grd = gg.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, `rgba(255,190,110,${a})`); grd.addColorStop(0.15, `rgba(255,150,80,${a * 0.35})`); grd.addColorStop(1, 'rgba(255,130,70,0)');
    gg.fillStyle = grd; gg.fillRect(x - r, y - r, r * 2, r * 2);
  }
  gg.fillStyle = 'rgba(255,220,150,0.9)'; gg.beginPath(); gg.moveTo(fx - 16, fb - 8); gg.quadraticCurveTo(fx - 4, fb - 60, fx + 2, fb - 70); gg.quadraticCurveTo(fx + 8, fb - 40, fx + 16, fb - 8); gg.fill();
  return { c, gl };
}

/*
 * 主题清单。label：名称 · 适合的情绪；desc：画面元素；particles：粒子（snow 雪 / fireflies 萤火 / fireworks 烟花 → 圆点层；
 * petals 花瓣 / leaves 落叶 / rain 雨丝 / lanterns 孔明灯 → 形状层）；mood：默认情绪；story：情绪剧本（at = 曲长的比例）。
 * 曲目 meta.json 里写了 scenes 时间线并且用的就是 meta.backdrop 这个主题，就用曲目自己的时间线；否则按主题的 story 自动安排。
 */
export const BACKDROP_THEMES = {
  none: { label: '无（只有星空）' },
  'city-dusk': {
    label: '城市暮色 · 浪漫 / 爵士', desc: '天文台山脊 · 城市灯海 · 棕榈 · 路灯长椅',
    mood: 'dusk',
    story: [{ at: 0, mood: 'dusk' }, { at: 0.3, mood: 'night', fade: 3 }, { at: 0.55, mood: 'party', fade: 2 }, { at: 0.82, mood: 'night', fade: 4 }],
    pal: {
      hillFar: '#2a1c47', hillNear: '#1b1233', rimFar: '#c08ad8', rimNear: '#e3a0c8', ground: '#0b0816',
      tower: '#1a1430', towerLit: '#6b4f9e', near: '#06040b', nearRim: '#5b3b7a', lampGlass: '#ffe2a8', window: '#ffd9a0',
      glowLow: '#ff8f7a', glowHigh: '#8a3fc4',
    },
    build(pal, L) {
      const city = drawCity(pal), near = drawNear(pal);
      L.layer('hills', drawHills(pal), { order: -13, y0: -0.1, h: 0.62, speed: 0.012, texH: 900, zoom: 1.9, fade: 0.35 });
      L.layer('city', city.c, { win: city.w, order: -12, y0: -0.26, h: 0.5, speed: 0.03, texH: 900, zoom: 1.3, fade: 0.3 });
      L.layer('near', near.c, { order: -11, y0: -0.3, h: 0.9, speed: 0.09, texH: 1100, isNear: true, zoom: 1.1, fade: 0.08 });
      L.layer('lamps', near.gl, { additive: true, order: -10.5, y0: -0.3, h: 0.9, speed: 0.09, texH: 1100, isNear: true, zoom: 1.1, fade: 0.08 });
    },
  },
  'snow-town': {
    label: '雪夜法兰西 · 怀旧 / 思念', desc: '阿尔卑斯雪山 · 巴黎铁塔 · 小镇灯火 · 雪人秋千 · 飘雪',
    particles: ['snow'], mood: 'memory',
    story: [{ at: 0, mood: 'memory' }, { at: 0.25, mood: 'snowfall', fade: 4 }, { at: 0.42, mood: 'hush', fade: 4 }, { at: 0.55, mood: 'snowfall', fade: 3 }, { at: 0.68, mood: 'lantern', fade: 3 }, { at: 0.86, mood: 'memory', fade: 6 }],
    pal: {
      hillFar: '#26304f', hillNear: '#1a2140', rimFar: '#c9d6ff', rimNear: '#e8ecff', ground: '#080a16',
      snow: '#eef2ff', snowShade: '#7d88b8', snowGround: '#2c3456', snowNear: '#cfd9ff',
      tower: '#141a33', towerLit: '#5a6aa8', near: '#05060d', nearRim: '#55608f', lampGlass: '#ffe2a8', window: '#ffd9a0',
      paris: '#232c55', parisLit: '#9aa8e6',
      glowLow: '#ffb27a', glowHigh: '#5b6fc4',
    },
    build(pal, L) {
      const vil = drawVillage(pal), near = drawWinterNear(pal);
      L.layer('alps', drawAlps(pal), { order: -13, y0: -0.12, h: 0.78, speed: 0.012, texH: 900, zoom: 1.7, fade: 0.35 });
      const paris = drawParis(pal);
      L.layer('paris', paris.c, { win: paris.w, order: -12.5, y0: -0.26, h: 0.95, speed: 0.02, texH: 900, zoom: 1.2, fade: 0.03 });
      L.layer('village', vil.c, { win: vil.w, order: -12, y0: -0.27, h: 0.42, speed: 0.03, texH: 700, zoom: 1.25, fade: 0.3 });
      L.layer('near', near.c, { order: -11, y0: -0.3, h: 0.9, speed: 0.09, texH: 1100, isNear: true, zoom: 1.1, fade: 0.08 });
      L.layer('lamps', near.gl, { additive: true, lit: true, order: -10.5, y0: -0.3, h: 0.9, speed: 0.09, texH: 1100, isNear: true, zoom: 1.1, fade: 0.08 });
    },
  },
  'starry-meadow': {
    label: '星光原野 · 童真 / 梦想', desc: '大月亮 · 柔和山丘 · 孤树秋千 · 亮灯小屋 · 萤火',
    particles: ['fireflies'], mood: 'twilight',
    story: [{ at: 0, mood: 'twilight' }, { at: 0.22, mood: 'starry', fade: 4 }, { at: 0.45, mood: 'lullaby', fade: 3 }, { at: 0.62, mood: 'starry', fade: 4 }, { at: 0.85, mood: 'lullaby', fade: 3 }],
    pal: {
      hillFar: '#1f2a5a', hillNear: '#152048', rimFar: '#a9b8ff', rimNear: '#d6c8ff', ground: '#070a1a',
      near: '#04050e', nearRim: '#4a5394', window: '#ffd08a', lampGlass: '#ffe2a8',
      moonA: '#fffaf0', moonB: '#f3e2c4', moonHalo: 'rgba(255,236,205,0.5)',
      glowLow: '#9a8cff', glowHigh: '#2f4fb0',
    },
    build(pal, L) {
      const near = drawMeadowNear(pal);
      L.layer('moon', drawMoon(pal), { sprite: { x: 0.34, y: 0.5, size: 1.25 }, moon: true, order: -13.5 });
      L.layer('hills', drawHills(pal, { observatory: false, seeds: [17, 5], softRim: true }), { order: -13, y0: -0.12, h: 0.5, speed: 0.012, texH: 900, zoom: 2.2, fade: 0.35 });
      L.layer('near', near.c, { order: -11, y0: -0.32, h: 0.8, speed: 0.07, texH: 1100, isNear: true, zoom: 1.1, fade: 0.08 });
      L.layer('lamps', near.gl, { additive: true, lit: true, order: -10.5, y0: -0.32, h: 0.8, speed: 0.07, texH: 1100, isNear: true, zoom: 1.1, fade: 0.08 });
    },
  },
  'sea-sunset': {
    label: '海边晚霞 · 治愈 / 释然', desc: '落日与海面倒影 · 远岛灯塔 · 帆影 · 礁石栈桥',
    mood: 'golden',
    story: [{ at: 0, mood: 'golden' }, { at: 0.35, mood: 'afterglow', fade: 6 }, { at: 0.7, mood: 'bluehour', fade: 6 }],
    pal: {
      isle: '#2b2140', isleRim: '#ffb08a', sea: '#1d1734', seaFar: '#5a3550', seaLine: '#ffc8a0', ground: '#06040c',
      near: '#05030a', nearRim: '#7a4a6a', lampGlass: '#ffe2a8', window: '#ffd9a0',
      sunA: '#fff4d8', sunB: '#ff9a5a', sunHalo: 'rgba(255,170,110,0.55)', glowLow: '#ff9a6a', glowHigh: '#8a3f9a',
    },
    build(pal, L) {
      const sea = drawSea(pal), isles = drawIsles(pal), near = drawShoreNear(pal);
      L.layer('isles', isles.c, { win: isles.w, order: -13, y0: -0.03, h: 0.32, speed: 0.012, texH: 700, zoom: 1.6, fade: 0 });
      L.layer('sea', sea.c, { win: sea.w, order: -12.5, y0: -1.5, h: 1.5, speed: 0.02, texH: 640, zoom: 1, fade: 0.2 });
      L.layer('sun', drawSun(pal), { sprite: { x: -0.12, y: 0, size: 1.5 }, moon: true, order: -12.2 });
      L.layer('near', near.c, { order: -11, y0: -0.3, h: 0.9, speed: 0.09, texH: 1100, isNear: true, zoom: 1.1, fade: 0.08 });
      L.layer('lamps', near.gl, { additive: true, lit: true, order: -10.5, y0: -0.3, h: 0.9, speed: 0.09, texH: 1100, isNear: true, zoom: 1.1, fade: 0.08 });
    },
  },
  'sakura-night': {
    label: '夜樱河畔 · 温柔 / 心动', desc: '月夜远山 · 河边人家与石拱桥 · 小塔 · 串灯 · 樱花树 · 花瓣飘落',
    particles: ['petals'], mood: 'yozakura',
    story: [{ at: 0, mood: 'yozakura' }, { at: 0.35, mood: 'hanafubuki', fade: 4 }, { at: 0.65, mood: 'moonblossom', fade: 5 }, { at: 0.85, mood: 'hanafubuki', fade: 4 }],
    pal: {
      hillFar: '#2c2350', hillNear: '#211a42', rimFar: '#e6b8e0', rimNear: '#ffc6dc', ground: '#08060f',
      tower: '#17122a', towerLit: '#8a6aa8', river: '#1c1838', near: '#06040b', nearRim: '#6a4a7a', lampGlass: '#ffe2b0', window: '#ffd9a0',
      moonA: '#fffaf2', moonB: '#f6e2d8', moonHalo: 'rgba(255,225,235,0.45)', glowLow: '#ff9ec4', glowHigh: '#5a4fb8',
    },
    build(pal, L) {
      const town = drawRiverside(pal), near = drawBlossomNear(pal, ['#ffc3d8', '#ffb0cb', '#ffe1ec', '#f59ac0', '#fff0f5']);
      L.layer('moon', drawMoon(pal), { sprite: { x: -0.3, y: 0.55, size: 1.0 }, moon: true, order: -13.5 });
      L.layer('hills', drawHills(pal, { observatory: false, seeds: [31, 7], softRim: true }), { order: -13, y0: -0.1, h: 0.5, speed: 0.012, texH: 900, zoom: 2, fade: 0.35 });
      L.layer('town', town.c, { win: town.w, order: -12, y0: -0.3, h: 0.55, speed: 0.03, texH: 820, zoom: 1.25, fade: 0.25 });
      L.layer('near', near.c, { order: -11, y0: -0.3, h: 0.9, speed: 0.09, texH: 1100, isNear: true, zoom: 1.1, fade: 0.08 });
      L.layer('lamps', near.gl, { additive: true, lit: true, order: -10.5, y0: -0.3, h: 0.9, speed: 0.09, texH: 1100, isNear: true, zoom: 1.1, fade: 0.08 });
    },
  },
  'autumn-farm': {
    label: '秋日田园 · 温暖 / 感恩', desc: '远山 · 麦田谷仓 · 风车 · 草垛 · 枫树 · 落叶',
    particles: ['leaves'], mood: 'harvest',
    story: [{ at: 0, mood: 'harvest' }, { at: 0.35, mood: 'windfall', fade: 4 }, { at: 0.65, mood: 'hearth', fade: 5 }, { at: 0.85, mood: 'windfall', fade: 4 }],
    pal: {
      hillFar: '#3a2440', hillNear: '#2a1a32', rimFar: '#ffb98a', rimNear: '#ffcf9a', ground: '#0a0608',
      tower: '#1a1018', towerLit: '#a0603a', field: '#2a1a20', fieldLine: '#ffc080', leafFar: '#5a2e2a', leafFar2: '#6a3a22',
      near: '#070407', nearRim: '#7a4630', lampGlass: '#ffe2a8', window: '#ffd9a0', glowLow: '#ffa050', glowHigh: '#8a3f6e',
    },
    build(pal, L) {
      const farm = drawFarmland(pal), near = drawBlossomNear(pal, ['#ff8c3a', '#e8552e', '#ffb347', '#c9402a', '#ffcf6a'], { maple: true });
      L.layer('hills', drawHills(pal, { observatory: false, seeds: [41, 19], softRim: true }), { order: -13, y0: -0.1, h: 0.55, speed: 0.012, texH: 900, zoom: 2, fade: 0.35 });
      L.layer('farm', farm.c, { win: farm.w, order: -12, y0: -0.3, h: 0.55, speed: 0.03, texH: 800, zoom: 1.25, fade: 0.25 });
      L.layer('near', near.c, { order: -11, y0: -0.3, h: 0.9, speed: 0.09, texH: 1100, isNear: true, zoom: 1.1, fade: 0.08 });
      L.layer('lamps', near.gl, { additive: true, lit: true, order: -10.5, y0: -0.3, h: 0.9, speed: 0.09, texH: 1100, isNear: true, zoom: 1.1, fade: 0.08 });
    },
  },
  'rain-city': {
    label: '雨夜都市 · 忧伤 / 孤独', desc: '雨幕里的楼群 · 湿漉漉的街道 · 撑伞的人 · 路灯倒影 · 雨丝',
    particles: ['rain'], mood: 'drizzle',
    story: [{ at: 0, mood: 'drizzle' }, { at: 0.3, mood: 'downpour', fade: 4 }, { at: 0.55, mood: 'neon', fade: 4 }, { at: 0.82, mood: 'afterrain', fade: 6 }],
    pal: {
      tower: '#151a2a', towerLit: '#4a5a80', ground: '#05070d', near: '#030409', nearRim: '#3a4a6a',
      lampGlass: '#ffe2b0', window: '#ffd9a0', glowLow: '#6a7ab8', glowHigh: '#2a2f5a',
    },
    build(pal, L) {
      const far = drawCity(pal), mid = drawCity({ ...pal, tower: '#0e1220' }, { seed: 29, tall: 1.9, carpet: false, cool: 0.45 }), near = drawRainStreet(pal);
      L.layer('city', far.c, { win: far.w, order: -13, y0: -0.2, h: 0.5, speed: 0.02, texH: 900, zoom: 1.4, fade: 0.3 });
      L.layer('towers', mid.c, { win: mid.w, order: -12, y0: -0.3, h: 0.95, speed: 0.04, texH: 900, zoom: 1.1, fade: 0.2 });
      L.layer('near', near.c, { order: -11, y0: -0.3, h: 0.9, speed: 0.09, texH: 1100, isNear: true, zoom: 1.1, fade: 0.08 });
      L.layer('lamps', near.gl, { additive: true, lit: true, order: -10.5, y0: -0.3, h: 0.9, speed: 0.09, texH: 1100, isNear: true, zoom: 1.1, fade: 0.08 });
    },
  },
  'lantern-festival': {
    label: '灯会烟火 · 欢庆 / 团圆', desc: '飞檐古镇 · 宝塔与城门楼 · 垂柳石桥 · 红灯笼 · 烟花 · 孔明灯',
    particles: ['fireworks', 'lanterns'], mood: 'lanternEve',
    story: [{ at: 0, mood: 'lanternEve' }, { at: 0.3, mood: 'fireworks', fade: 3 }, { at: 0.6, mood: 'reunion', fade: 4 }, { at: 0.8, mood: 'fireworks', fade: 3 }],
    pal: {
      hillFar: '#2a1838', hillNear: '#1f1230', rimFar: '#ff9a7a', rimNear: '#ffb08a', ground: '#0a0508',
      tower: '#1a0f1a', towerLit: '#a05048', near: '#070307', nearRim: '#7a3a3a', lantern: '#c8202a', lanternLit: '#ffb070',
      lampGlass: '#ffe2a8', window: '#ffd9a0', glowLow: '#ff7a5a', glowHigh: '#7a2a6a',
    },
    build(pal, L) {
      const town = drawOldTown(pal), near = drawFestivalNear(pal);
      L.layer('hills', drawHills(pal, { observatory: false, seeds: [23, 47], softRim: true }), { order: -13, y0: -0.1, h: 0.5, speed: 0.012, texH: 900, zoom: 2, fade: 0.35 });
      L.layer('town', town.c, { win: town.w, order: -12, y0: -0.3, h: 0.6, speed: 0.03, texH: 860, zoom: 1.2, fade: 0.2 });
      L.layer('near', near.c, { order: -11, y0: -0.3, h: 0.9, speed: 0.09, texH: 1100, isNear: true, zoom: 1.1, fade: 0.08 });
      L.layer('lamps', near.gl, { additive: true, lit: true, order: -10.5, y0: -0.3, h: 0.9, speed: 0.09, texH: 1100, isNear: true, zoom: 1.1, fade: 0.08 });
    },
  },
  'aurora-lake': {
    label: '极光雪湖 · 壮阔 / 空灵', desc: '流动的极光 · 雪峰 · 针叶林湖岸与木屋 · 帐篷篝火 · 细雪',
    particles: ['snow'], mood: 'polar',
    story: [{ at: 0, mood: 'polar' }, { at: 0.25, mood: 'auroraDance', fade: 6 }, { at: 0.6, mood: 'stillness', fade: 6 }, { at: 0.8, mood: 'auroraDance', fade: 6 }],
    pal: {
      hillFar: '#1a2a44', hillNear: '#132036', rimFar: '#9ff0d8', rimNear: '#c8fff0', ground: '#03070c', snow: '#e8fff8', snowShade: '#5a8090',
      tower: '#0a1420', towerLit: '#3a6a7a', lake: '#10283a', lakeLine: '#8fffe0', near: '#020508', nearRim: '#2a5a5a', snowNear: '#cfeee8',
      lampGlass: '#ffd9a0', window: '#ffd9a0', glowLow: '#4fd8b0', glowHigh: '#2a3f8a', auroraA: '#3fffb0', auroraB: '#4fc8ff', auroraC: '#b07aff',
    },
    build(pal, L) {
      const lake = drawLakeShore(pal), near = drawCampNear(pal);
      L.aurora({ order: -13.8, y0: 0.02, h: 1.3, speed: 0.008 });
      L.layer('alps', drawAlps(pal), { order: -13, y0: -0.08, h: 0.62, speed: 0.012, texH: 900, zoom: 1.8, fade: 0.35 });
      L.layer('lake', lake.c, { win: lake.w, order: -12, y0: -0.36, h: 0.5, speed: 0.025, texH: 760, zoom: 1.3, fade: 0.2 });
      L.layer('near', near.c, { order: -11, y0: -0.3, h: 0.9, speed: 0.09, texH: 1100, isNear: true, zoom: 1.1, fade: 0.08 });
      L.layer('lamps', near.gl, { additive: true, lit: true, order: -10.5, y0: -0.3, h: 0.9, speed: 0.09, texH: 1100, isNear: true, zoom: 1.1, fade: 0.08 });
    },
  },
};

/*
 * 场景情绪：时间线上切换，参数平滑过渡。glow 地平线天光 / windows 灯火 / warm 灯色偏暖 / bokeh 散景 / near 近景 /
 * fall 飘落粒子多少 / moon 主题月亮（或落日）/ burst 烟花 / aurora 极光 / tint 远景整体色调 / glowLow·glowHigh 天光颜色（缺省用主题配色）
 */
export const MOODS = {
  dusk: { label: '暮色', glow: 1, windows: 0.8, warm: 0, bokeh: 0, near: 1, tint: '#ffffff' },
  night: { label: '入夜', glow: 0.45, windows: 1.15, warm: 0, bokeh: 0.6, near: 1, tint: '#c9c4ff' },
  party: { label: '派对', glow: 1.25, windows: 1.4, warm: 1, bokeh: 1, near: 1, tint: '#ffe2f2' },
  dream: { label: '梦境', glow: 0.8, windows: 0.6, warm: 0, bokeh: 0.6, near: 0.6, tint: '#d8e4ff' },
  memory: { label: '旧时光（暖黄回忆）', glow: 1.15, windows: 0.75, warm: 1, bokeh: 0, near: 1, fall: 0.3, tint: '#ffe4c4', glowLow: '#ffb070', glowHigh: '#a0607e' },
  snowfall: { label: '落雪', glow: 0.75, windows: 1.05, warm: 0.5, bokeh: 0, near: 1, fall: 0.85, tint: '#dfe5ff' },
  hush: { label: '夜深人静', glow: 0.45, windows: 0.7, warm: 0.2, bokeh: 0, near: 0.9, fall: 0.4, tint: '#c4ccf2', glowLow: '#6f7fc8', glowHigh: '#2a3570' },
  lantern: { label: '万家灯火', glow: 0.7, windows: 1.35, warm: 0.8, bokeh: 0.5, near: 1, fall: 0.7, tint: '#ead8ff' },
  twilight: { label: '星光初现', glow: 1, windows: 0.7, warm: 0, bokeh: 0, near: 1, fall: 0.25, moon: 0.75, tint: '#e6e0ff' },
  starry: { label: '满天星光', glow: 0.65, windows: 1, warm: 0, bokeh: 0.15, near: 1, fall: 0.75, moon: 1, tint: '#d0d6ff' },
  lullaby: { label: '摇篮梦境', glow: 0.85, windows: 1.2, warm: 0.6, bokeh: 0.55, near: 1, fall: 1, moon: 1, tint: '#e8dcff', glowLow: '#c39cff', glowHigh: '#3b4fb8' },
  golden: { label: '金色余晖', glow: 1.35, windows: 0.6, warm: 1, bokeh: 0, near: 1, moon: 1, tint: '#ffe6cc', glowLow: '#ffae6a', glowHigh: '#c0507a' },
  afterglow: { label: '晚霞漫天', glow: 1.15, windows: 0.9, warm: 0.7, bokeh: 0.2, near: 1, moon: 0.55, tint: '#f6d8f0', glowLow: '#ff8a8a', glowHigh: '#7a4fc0' },
  bluehour: { label: '蓝调时刻', glow: 0.6, windows: 1.25, warm: 0.2, bokeh: 0.35, near: 1, moon: 0, tint: '#cfdcff', glowLow: '#7a9cff', glowHigh: '#2b3a8a' },
  yozakura: { label: '夜樱', glow: 0.9, windows: 1.1, warm: 0.6, bokeh: 0.2, near: 1, fall: 0.55, moon: 0.8, tint: '#ffe4f0' },
  hanafubuki: { label: '花吹雪', glow: 1, windows: 1, warm: 0.4, bokeh: 0.45, near: 1, fall: 1.3, moon: 0.9, tint: '#ffe0ee', glowLow: '#ffa6cc', glowHigh: '#6a4fc0' },
  moonblossom: { label: '月下花影', glow: 0.55, windows: 0.8, warm: 0.3, bokeh: 0, near: 1, fall: 0.35, moon: 1, tint: '#e0dcff', glowLow: '#c09cff', glowHigh: '#2f3a8a' },
  harvest: { label: '金秋暖阳', glow: 1.35, windows: 0.7, warm: 1, bokeh: 0, near: 1, fall: 0.45, tint: '#ffe4c4' },
  windfall: { label: '落叶纷飞', glow: 1.05, windows: 0.9, warm: 0.8, bokeh: 0.25, near: 1, fall: 1.3, tint: '#ffdcc0', glowLow: '#ff8a50', glowHigh: '#7a3f6e' },
  hearth: { label: '炉火温馨', glow: 0.55, windows: 1.35, warm: 1, bokeh: 0.45, near: 1, fall: 0.3, tint: '#ffd6bc', glowLow: '#c06a50', glowHigh: '#3a2a50' },
  drizzle: { label: '细雨', glow: 0.55, windows: 1, warm: 0.2, bokeh: 0.3, near: 1, fall: 0.55, tint: '#c8d4ff' },
  downpour: { label: '大雨滂沱', glow: 0.35, windows: 0.85, warm: 0, bokeh: 0.15, near: 0.95, fall: 1.3, tint: '#b4c0e4', glowLow: '#4a5a90', glowHigh: '#1a2040' },
  neon: { label: '霓虹雨夜', glow: 0.8, windows: 1.45, warm: 0.3, bokeh: 1, near: 1, fall: 0.35, tint: '#ffd8f0', glowLow: '#ff5fa0', glowHigh: '#4a3fd0' },
  afterrain: { label: '雨停了', glow: 0.75, windows: 1.1, warm: 0.5, bokeh: 0.55, near: 1, fall: 0, tint: '#e0dcff', glowLow: '#ff9a8a', glowHigh: '#4a4fa0' },
  lanternEve: { label: '华灯初上', glow: 0.9, windows: 1.1, warm: 0.9, bokeh: 0.3, near: 1, fall: 0.35, burst: 0.15, tint: '#ffe2d0' },
  fireworks: { label: '烟花绽放', glow: 1.1, windows: 1.3, warm: 1, bokeh: 0.6, near: 1, fall: 0.6, burst: 1, tint: '#ffe6e0', glowLow: '#ff7a5a', glowHigh: '#8a2a7a' },
  reunion: { label: '阖家团圆', glow: 0.8, windows: 1.45, warm: 1, bokeh: 0.8, near: 1, fall: 1, burst: 0.35, tint: '#ffdcc8' },
  polar: { label: '极光初现', glow: 0.6, windows: 0.9, warm: 0.3, bokeh: 0, near: 1, fall: 0.25, aurora: 0.5, tint: '#d8fff0' },
  auroraDance: { label: '极光漫舞', glow: 0.8, windows: 1, warm: 0.3, bokeh: 0, near: 1, fall: 0.15, aurora: 1.25, tint: '#d0fff4' },
  stillness: { label: '雪夜静谧', glow: 0.45, windows: 1.1, warm: 0.6, bokeh: 0, near: 1, fall: 0.7, aurora: 0.3, tint: '#d4e2ff', glowLow: '#5a7ac8', glowHigh: '#1a2a5a' },
};

/** 主题的情绪剧本 → 场景时间线（按曲长换算成秒） */
export function storyScenes(theme, duration) {
  const T = BACKDROP_THEMES[theme];
  if (!T?.story) return T?.mood ? [{ t: 0, mood: T.mood }] : [];
  return T.story.map((s) => ({ t: s.at * duration, mood: s.mood, fade: s.fade }));
}
