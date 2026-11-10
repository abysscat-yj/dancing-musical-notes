// 3D 空间曲线：把"平面曲谱坐标 (x 沿谱, y 横向, z 离纸高度)"弯折到一条空间曲线上。
// 曲线按弧长参数化，曲谱不会被拉伸；每个采样点带一个正交标架 T(切向) S(横向) N(法向)。
//   world = C(x) + S(x)·(y - yc) + N(x)·z

const TAU = Math.PI * 2;

// 每种路径给出：中心线 c(u, A) 和期望的"上方向" up(u, A, c)
export const PATHS = {
  flat: {
    label: '平铺直线',
    c: (u) => [u, 0, 0],
  },
  wave: {
    label: '柔波丝带（左右摇曳 + 起伏）',
    c: (u, A) => [u, A * 1.5 * Math.sin((TAU * u) / 17), A * 0.75 * Math.sin((TAU * u) / 11.5 + 1.1)],
    bank: 0.6,
  },
  spiral: {
    label: '螺旋穿梭（星河隧道）',
    c: (u, A) => { const th = (TAU * u * A) / 34, R = 3.2; return [u, R * Math.sin(th), R * (1 - Math.cos(th))]; },
    up: (u, A) => { const th = (TAU * u * A) / 34; return [0, -Math.sin(th), Math.cos(th)]; },
  },
  coaster: {
    label: '星河过山车（大回旋 + 俯冲）',
    c: (u, A) => [
      u,
      A * (3.6 * Math.sin((TAU * u) / 36) + 1.2 * Math.sin((TAU * u) / 13 + 0.7)),
      A * (2.4 * Math.sin((TAU * u) / 24 + 2.0) + 0.8 * Math.sin((TAU * u) / 9.5)),
    ],
    bank: 0.55,
  },
};

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const rotAround = (v, k, ang) => { // Rodrigues
  const c = Math.cos(ang), s = Math.sin(ang), d = v[0] * k[0] + v[1] * k[1] + v[2] * k[2], x = cross(k, v);
  return [v[0] * c + x[0] * s + k[0] * d * (1 - c), v[1] * c + x[1] * s + k[1] * d * (1 - c), v[2] * c + x[2] * s + k[2] * d * (1 - c)];
};

export class SpacePath {
  /** x0..x1：需要覆盖的曲谱 x 范围；yc：横向的中心线 */
  constructor(kind, amount, x0, x1, yc) {
    this.kind = kind;
    this.yc = yc;
    const P = PATHS[kind] || PATHS.flat;
    const A = kind === 'flat' ? 0 : amount;
    const pad = 30;
    x0 -= pad; x1 += pad;

    // 1) 细采样曲线参数 u，累计弧长
    const du = 0.01;
    const n = Math.ceil((x1 - x0) / du) + 1;
    const us = new Float64Array(n), Ls = new Float64Array(n);
    let prev = P.c(x0, A);
    for (let i = 0; i < n; i++) {
      const u = x0 + i * du, p = P.c(u, A);
      us[i] = u;
      Ls[i] = i ? Ls[i - 1] + Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]) : 0;
      prev = p;
    }
    // 弧长原点对齐：u = 0 处弧长为 0（保证 x 与谱面坐标一致）
    const L0 = Ls[Math.round(-x0 / du)] ?? 0;

    // 2) 按弧长等间隔重采样 → 标架表
    this.dx = 0.02;
    this.x0 = x0;
    const m = Math.ceil((x1 - x0) / this.dx) + 1;
    this.n = m;
    this.C = new Float32Array(m * 3);
    this.T = new Float32Array(m * 3);
    this.S = new Float32Array(m * 3);
    this.N = new Float32Array(m * 3);
    let j = 0;
    const uAt = (L) => {
      while (j < n - 2 && Ls[j + 1] < L) j++;
      while (j > 0 && Ls[j] > L) j--;
      const f = (L - Ls[j]) / Math.max(1e-9, Ls[j + 1] - Ls[j]);
      return us[j] + f * du;
    };
    const h = 0.02;
    for (let i = 0; i < m; i++) {
      const x = x0 + i * this.dx;
      const u = uAt(x + L0); // 从 u=0 起算的弧长 = 谱面 x
      const p = P.c(u, A);
      const t = norm(sub(P.c(u + h, A), P.c(u - h, A)));
      let up = P.up ? P.up(u, A) : [0, 0, 1];
      if (P.bank) {
        // 根据横向曲率做"压弯"倾斜，像过山车一样向弯道内侧倾斜
        const a = P.c(u - 4 * h, A), b = P.c(u + 4 * h, A);
        const k = ((b[1] - 2 * p[1] + a[1]) / (16 * h * h));
        up = rotAround(up, t, Math.atan(-k * P.bank * 2.2));
      }
      const s = norm(cross(up, t));
      const nn = cross(t, s);
      this.C.set(p, i * 3); this.T.set(t, i * 3); this.S.set(s, i * 3); this.N.set(nn, i * 3);
    }
  }

  _idx(x) {
    const f = (x - this.x0) / this.dx;
    const i = Math.max(0, Math.min(this.n - 2, Math.floor(f)));
    return [i, Math.max(0, Math.min(1, f - i))];
  }

  /** 谱面坐标 → 世界坐标，写入 out(Vector3 或 {x,y,z}) */
  warp(x, y, z, out) {
    const [i, f] = this._idx(x);
    const a = i * 3, b = a + 3, g = 1 - f, yy = y - this.yc;
    const C = this.C, S = this.S, N = this.N;
    out.x = (C[a] * g + C[b] * f) + (S[a] * g + S[b] * f) * yy + (N[a] * g + N[b] * f) * z;
    out.y = (C[a + 1] * g + C[b + 1] * f) + (S[a + 1] * g + S[b + 1] * f) * yy + (N[a + 1] * g + N[b + 1] * f) * z;
    out.z = (C[a + 2] * g + C[b + 2] * f) + (S[a + 2] * g + S[b + 2] * f) * yy + (N[a + 2] * g + N[b + 2] * f) * z;
    return out;
  }

  /** 取 x 处的标架（THREE.Vector3 ×3） */
  frame(x, T, S, N) {
    const [i, f] = this._idx(x);
    const a = i * 3, b = a + 3, g = 1 - f;
    T.set(this.T[a] * g + this.T[b] * f, this.T[a + 1] * g + this.T[b + 1] * f, this.T[a + 2] * g + this.T[b + 2] * f).normalize();
    S.set(this.S[a] * g + this.S[b] * f, this.S[a + 1] * g + this.S[b + 1] * f, this.S[a + 2] * g + this.S[b + 2] * f).normalize();
    N.set(this.N[a] * g + this.N[b] * f, this.N[a + 1] * g + this.N[b + 1] * f, this.N[a + 2] * g + this.N[b + 2] * f).normalize();
  }
}
