// Three.js 场景：曲谱纸带（平铺或沿 3D 曲线）+ 多材质玻璃小球 + 光带拖尾 + 星尘
//               + 落点特效（光环 / 涟漪 / 空间波纹 / 星屑 / 闪光）+ 静谧星空 + 镜头 + 后期
// 全部参数来自 Look（src/look.js），每帧实时读取；render(t) 是 t 的纯函数，可逐帧精确导出。
// 所有对象先在"谱面坐标"(x 沿谱, y 横向, z 离纸高度) 里计算，再经 SpacePath.warp 映射到世界坐标。
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { VignetteShader } from 'three/addons/shaders/VignetteShader.js';
import { U, BAND, paperBand } from './score.js';
import { textCanvas } from './text.js';
import { Backdrop } from './backdrop.js';
import { storyScenes } from './themes.js';
import { SpacePath } from './path.js';
import { voicePos, findIndex, smoothstep, hash, easeOutCubic, easeOutQuad } from './motion.js';
import { DEFAULT_LOOK, ASPECTS, outputSize } from './look.js';

// 时间轴：t（视频秒）↔ m（音乐秒）：m = t - lead + musicOffset；lead / 开场时长等在 Look.timing 里
const TAIL = 4.0;   // 音乐结束后的停留时间
const BALL_R = 0.046;
const TRAIL_N = 80;
const PARTICLE_LIFE = 1.1;
const DUST_RATE = 70, DUST_LIFE = 1.5;
const MAX_SPARKS = 12000;
const N_MOTES = 1100, N_GLITTER = 700, N_STARS = 9000;
const RIPPLE_LIFE = 1.5, SHOCK_LIFE = 0.9, FLASH_LIFE = 0.45;
const MAX_FX = 600; // 同时存在的涟漪 / 波纹实例上限
/* ================= 程序化贴图 ================= */
function canvasTex(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/**
 * 水彩光晕：几团相邻色相的颜料晕染叠在一起（中心淡、边缘颜料沉积更浓、边界不规则），
 * 加上少量"水渍花"和细碎的闪亮颗粒（颜料结晶的璀璨感）。kind：'halo' 球身外的晕染 / 'bloom' 落在纸面上的晕开
 */
function watercolorTexture(hex, seed, kind = 'halo') {
  const S = 512, m = S / 2;
  let s0 = seed * 9301 + 49297;
  const R = () => ((s0 = (s0 * 9301 + 49297) % 233280) / 233280);
  const base = new THREE.Color(hex), hsl = {};
  base.getHSL(hsl);
  const soft = document.createElement('canvas'); soft.width = soft.height = S;
  const g = soft.getContext('2d');
  g.globalCompositeOperation = 'lighter';
  const shifts = [0, 0.035, -0.045, 0.08, -0.07, 0.02, 0.11];
  const nBlob = kind === 'bloom' ? 5 : 7;
  for (let b = 0; b < nBlob; b++) {
    const col = new THREE.Color().setHSL((hsl.h + shifts[b] + 1) % 1, Math.min(1, 0.35 + hsl.s * 0.7), Math.min(0.78, 0.42 + hsl.l * 0.35 + R() * 0.1));
    const rgb = `${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)}`;
    const cx = m + (R() - 0.5) * (kind === 'bloom' ? 60 : 110), cy = m + (R() - 0.5) * (kind === 'bloom' ? 60 : 110);
    const r0 = (kind === 'bloom' ? 120 : 95) + R() * 75;
    const p1 = R() * 6.3, p2 = R() * 6.3, p3 = R() * 6.3;
    g.beginPath();
    for (let i = 0; i <= 120; i++) {
      const th = (i / 120) * Math.PI * 2;
      const r = r0 * (1 + 0.05 * Math.sin(3 * th + p1) + 0.028 * Math.sin(7 * th + p2) + 0.012 * Math.sin(15 * th + p3));
      g.lineTo(cx + Math.cos(th) * r, cy + Math.sin(th) * r);
    }
    g.closePath();
    const grd = g.createRadialGradient(cx, cy, 0, cx, cy, r0 * 1.12);
    const k = kind === 'bloom' ? 1 : 0.8;
    grd.addColorStop(0, `rgba(${rgb},${0.05 * k})`);
    grd.addColorStop(0.6, `rgba(${rgb},${0.08 * k})`);
    grd.addColorStop(0.85, `rgba(${rgb},${0.17 * k})`);   // 边缘颜料沉积（淡淡一圈）
    grd.addColorStop(0.94, `rgba(${rgb},${0.24 * k})`);
    grd.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = grd; g.fill();
  }
  // 水渍花：边缘附近几朵小的不规则晕圈
  for (let i = 0; i < 6; i++) {
    const a = R() * Math.PI * 2, d = 110 + R() * 70, r = 12 + R() * 20, cx = m + Math.cos(a) * d, cy = m + Math.sin(a) * d;
    const col = new THREE.Color().setHSL((hsl.h + (R() - 0.5) * 0.25 + 1) % 1, 0.7, 0.68);
    const grd = g.createRadialGradient(cx, cy, r * 0.3, cx, cy, r);
    grd.addColorStop(0, `rgba(${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)},0.02)`);
    grd.addColorStop(0.85, `rgba(${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)},0.12)`);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
  }
  const c = document.createElement('canvas'); c.width = c.height = S;
  const o = c.getContext('2d');
  o.filter = 'blur(5px)'; o.drawImage(soft, 0, 0); o.filter = 'none'; // 湿画法的柔边
  // 颜料颗粒 + 璀璨闪点
  o.globalCompositeOperation = 'lighter';
  const nSpark = kind === 'bloom' ? 160 : 260;
  for (let i = 0; i < nSpark; i++) {
    const a = R() * Math.PI * 2, d = (kind === 'bloom' ? 40 : 60) + R() ** 0.7 * 170;
    const x = m + Math.cos(a) * d, y = m + Math.sin(a) * d, r = 0.5 + R() ** 4 * 1.8;
    const wh = R() < 0.35;
    const col = wh ? [255, 250, 240] : (() => { const cc = new THREE.Color().setHSL((hsl.h + (R() - 0.5) * 0.2 + 1) % 1, 0.8, 0.75); return [cc.r * 255, cc.g * 255, cc.b * 255].map(Math.round); })();
    o.fillStyle = `rgba(${col.join(',')},${0.15 + R() * 0.55})`;
    o.beginPath(); o.arc(x, y, r, 0, Math.PI * 2); o.fill();
  }
  // 整体收边：保证贴图边缘完全透明
  o.globalCompositeOperation = 'destination-in';
  const fade = o.createRadialGradient(m, m, m * 0.55, m, m, m);
  fade.addColorStop(0, 'rgba(0,0,0,1)'); fade.addColorStop(1, 'rgba(0,0,0,0)');
  o.fillStyle = fade; o.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const radialTexture = () => canvasTex(128, (g) => {
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.18, 'rgba(255,255,255,0.55)');
  grd.addColorStop(0.45, 'rgba(255,255,255,0.12)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
});
// 星芒：两道细长主光芒 + 两道短斜光芒 + 柔和核心
const glintTexture = () => canvasTex(256, (g, s) => {
  const c = s / 2;
  g.globalCompositeOperation = 'lighter';
  const ray = (ang, len, w, a) => {
    g.save(); g.translate(c, c); g.rotate(ang);
    const grd = g.createLinearGradient(-len, 0, len, 0);
    grd.addColorStop(0, 'rgba(255,255,255,0)');
    grd.addColorStop(0.5, `rgba(255,255,255,${a})`);
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.beginPath(); g.moveTo(-len, 0); g.lineTo(0, -w); g.lineTo(len, 0); g.lineTo(0, w); g.closePath(); g.fill();
    g.restore();
  };
  ray(0, c, 3.2, 1); ray(Math.PI / 2, c, 3.2, 1);
  ray(Math.PI / 4, c * 0.45, 2, 0.55); ray(-Math.PI / 4, c * 0.45, 2, 0.55);
  const grd = g.createRadialGradient(c, c, 0, c, c, c * 0.35);
  grd.addColorStop(0, 'rgba(255,255,255,0.9)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.25)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, s, s);
});
// 音符点亮后的光环：一道锐利细环 + 外侧柔光
const ringTexture = () => canvasTex(256, (g, s) => {
  const c = s / 2;
  const grd = g.createRadialGradient(c, c, 0, c, c, c);
  grd.addColorStop(0.0, 'rgba(255,255,255,0)');
  grd.addColorStop(0.50, 'rgba(255,255,255,0.05)');
  grd.addColorStop(0.62, 'rgba(255,255,255,0.35)');
  grd.addColorStop(0.68, 'rgba(255,255,255,1)');
  grd.addColorStop(0.73, 'rgba(255,255,255,0.3)');
  grd.addColorStop(0.86, 'rgba(255,255,255,0.06)');
  grd.addColorStop(1.0, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, s, s);
});
// 月亮：环形山 + 月海 + 临边昏暗
const moonTexture = () => canvasTex(512, (g, s) => {
  const c = s / 2, R = s * 0.42;
  g.save();
  g.beginPath(); g.arc(c, c, R, 0, Math.PI * 2); g.clip();
  const base = g.createRadialGradient(c - R * 0.3, c - R * 0.3, 0, c, c, R);
  base.addColorStop(0, '#fffaf0'); base.addColorStop(0.7, '#efe6d6'); base.addColorStop(1, '#cfc4b8');
  g.fillStyle = base; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 9; i++) { // 月海
    const x = c + (hash(i * 3.1) - 0.5) * R * 1.2, y = c + (hash(i * 5.7) - 0.5) * R * 1.2, r = R * (0.18 + hash(i * 1.9) * 0.3);
    const m = g.createRadialGradient(x, y, 0, x, y, r);
    m.addColorStop(0, 'rgba(150,140,150,0.32)'); m.addColorStop(1, 'rgba(150,140,150,0)');
    g.fillStyle = m; g.fillRect(0, 0, s, s);
  }
  for (let i = 0; i < 70; i++) { // 环形山
    const x = c + (hash(i * 7.3 + 1) - 0.5) * R * 1.9, y = c + (hash(i * 2.9 + 4) - 0.5) * R * 1.9, r = R * (0.015 + hash(i * 4.1) ** 3 * 0.12);
    g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = r * 0.25;
    g.beginPath(); g.arc(x - r * 0.12, y - r * 0.12, r, 0, Math.PI * 2); g.stroke();
    g.fillStyle = 'rgba(120,110,120,0.18)';
    g.beginPath(); g.arc(x, y, r * 0.9, 0, Math.PI * 2); g.fill();
  }
  const limb = g.createRadialGradient(c, c, R * 0.6, c, c, R);
  limb.addColorStop(0, 'rgba(40,30,60,0)'); limb.addColorStop(1, 'rgba(40,30,60,0.35)');
  g.fillStyle = limb; g.fillRect(0, 0, s, s);
  g.restore();
});
// 丝带边缘的发光饰线（横向剖面：中间锐亮，两侧柔和）
const trimTexture = () => canvasTex(64, (g, s) => {
  const grd = g.createLinearGradient(0, 0, 0, s);
  grd.addColorStop(0, 'rgba(255,255,255,0)');
  grd.addColorStop(0.38, 'rgba(255,255,255,0.12)');
  grd.addColorStop(0.5, 'rgba(255,255,255,1)');
  grd.addColorStop(0.62, 'rgba(255,255,255,0.12)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, s, s);
});

/* ================= 着色器 ================= */
const NOISE_GLSL = /* glsl */`
float h3(vec3 p){ p = fract(p*0.3183099+vec3(.1,.2,.3)); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vnoise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x), mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x), mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y), f.z); }
float fbm(vec3 p){ float a=.5, s=0.; for(int i=0;i<6;i++){ s+=a*vnoise(p); p=p*2.03+vec3(1.7,9.2,3.1); a*=.5; } return s; }
`;

// 月光光柱：从月亮屏幕位置做径向模糊（只采样月亮附近的亮部）
const ShaftShader = {
  uniforms: { tDiffuse: { value: null }, uSun: { value: new THREE.Vector2(0.5, 0.5) }, uStrength: { value: 0 }, uAspect: { value: 16 / 9 } },
  vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform vec2 uSun; uniform float uStrength, uAspect; varying vec2 vUv;
    void main(){
      vec4 base = texture2D(tDiffuse, vUv);
      if (uStrength <= 0.0) { gl_FragColor = base; return; }
      vec2 dlt = (vUv - uSun) / 72.0;
      vec2 uv = vUv; float decay = 1.0; vec3 acc = vec3(0.0);
      for (int i = 0; i < 72; i++) {
        uv -= dlt;
        vec2 q = (uv - uSun) * vec2(uAspect, 1.0);
        vec3 s = texture2D(tDiffuse, clamp(uv, 0.001, 0.999)).rgb;
        float l = max(s.r, max(s.g, s.b));
        acc += s * smoothstep(0.55, 1.6, l) * smoothstep(0.16, 0.02, length(q)) * decay;
        decay *= 0.972;
      }
      gl_FragColor = vec4(base.rgb + acc * uStrength / 72.0, base.a);
    }`,
};


// 涟漪：一道细锐的环 + 内侧淡淡的余波
const rippleTexture = () => canvasTex(256, (g, s) => {
  const c = s / 2;
  const grd = g.createRadialGradient(c, c, 0, c, c, c);
  grd.addColorStop(0.0, 'rgba(255,255,255,0)');
  grd.addColorStop(0.62, 'rgba(255,255,255,0.0)');
  grd.addColorStop(0.82, 'rgba(255,255,255,0.12)');
  grd.addColorStop(0.93, 'rgba(255,255,255,1)');
  grd.addColorStop(0.97, 'rgba(255,255,255,0.25)');
  grd.addColorStop(1.0, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, s, s);
});

/* ================= 着色器 ================= */
// 天空穹顶：极淡的深空渐变；星云 / 银河 / 月光光晕默认关闭，可在控制台打开
const skyMaterial = () => new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: {
    uTime: { value: 0 }, uTop: { value: new THREE.Color() }, uBottom: { value: new THREE.Color() }, uGrad: { value: 0.6 },
    uNeb1: { value: new THREE.Color() }, uNeb2: { value: new THREE.Color() }, uNebAmt: { value: 0 }, uBandAmt: { value: 0 },
    uBandN: { value: new THREE.Vector3(0.3, -0.5, 0.8).normalize() },
    uMoonDir: { value: new THREE.Vector3(1, 0, 0) }, uMoonCol: { value: new THREE.Color() }, uMoonAmt: { value: 0 },
  },
  vertexShader: /* glsl */`varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position = p.xyww; }`,
  fragmentShader: /* glsl */`
    uniform float uTime, uGrad, uNebAmt, uBandAmt, uMoonAmt; uniform vec3 uTop, uBottom, uNeb1, uNeb2, uBandN, uMoonDir, uMoonCol;
    varying vec3 vDir;
    ${NOISE_GLSL}
    void main(){
      vec3 d = normalize(vDir);
      vec3 col = mix(uBottom, mix(uBottom, uTop, smoothstep(-0.7, 0.6, d.z)), uGrad);
      if (uNebAmt > 0.0) {
        vec3 q = d*1.8 + vec3(0.0, 0.0, uTime*0.003);
        float n1 = fbm(q + fbm(q*1.7 + 3.1)*0.9), n2 = fbm(d*3.6 + vec3(5.2, 1.3, 0.7));
        col += mix(uNeb1, uNeb2, smoothstep(0.3, 0.7, n2)) * smoothstep(0.45, 0.9, n1) * 0.4 * uNebAmt;
      }
      if (uBandAmt > 0.0) {
        float bd = dot(d, uBandN), band = exp(-bd*bd*9.0);
        float lanes = smoothstep(0.5, 0.72, fbm(d*7.0 + 2.0));
        col += mix(uNeb1, vec3(0.6), 0.6) * band * (0.15 + 0.3*fbm(d*3.0)) * (1.0 - 0.7*lanes) * uBandAmt;
      }
      float m = max(dot(d, uMoonDir), 0.0);
      col += uMoonCol * (pow(m, 10.0)*0.1 + pow(m, 120.0)*0.3) * uMoonAmt;
      gl_FragColor = vec4(col, 1.0);
    }`,
});

// 点精灵：柔和核心 + 外晕 + 十字星芒；screenSize=true 时 size 为像素（远景星星）
const sparkleMaterial = (screenSize = false) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  uniforms: { uScale: { value: 500 }, uTime: { value: 0 }, uBright: { value: 1 }, uSize: { value: 1 }, uTwinkle: { value: 0.5 }, uTwSpeed: { value: 1 }, uSpike: { value: 1 } },
  vertexShader: /* glsl */`
    attribute float aSize; attribute float aPhase; attribute vec3 color;
    uniform float uScale, uTime, uBright, uSize, uTwinkle, uTwSpeed; varying vec3 vColor; varying float vSpike;
    void main(){
      vec4 mv = modelViewMatrix*vec4(position,1.);
      float px = ${screenSize ? 'aSize*uScale*uSize' : 'aSize*uScale*uSize/max(0.05,-mv.z)'};
      float s = sin(uTime*uTwSpeed*(0.7 + fract(aPhase*7.13)*1.8) + aPhase*6.283);
      float tw = ${screenSize ? '1.0 - uTwinkle*0.5 + uTwinkle*0.5*s*abs(s)' : '1.0'};
      vColor = color * tw * uBright * min(1.0, px*px/4.0); // 小于 2 像素时按面积减弱，避免闪烁
      vSpike = smoothstep(5.0, 14.0, px);
      gl_PointSize = clamp(px, 2.0, 96.0);
      gl_Position = projectionMatrix*mv;
    }`,
  fragmentShader: /* glsl */`
    uniform float uSpike; varying vec3 vColor; varying float vSpike;
    void main(){
      vec2 p = gl_PointCoord*2.0 - 1.0; float r2 = dot(p,p);
      if (r2 > 1.0) discard;
      float core = exp(-r2*20.0), glow = exp(-r2*4.5)*0.3;
      float spike = (exp(-abs(p.x)*26.0)*exp(-abs(p.y)*2.4) + exp(-abs(p.y)*26.0)*exp(-abs(p.x)*2.4)) * 0.6 * vSpike * uSpike;
      gl_FragColor = vec4(vColor*(core + glow + spike), 1.0);
    }`,
});

// 光带拖尾 / 流星：头部宽、尾部收细；横向剖面 = 白色锐利芯 + 彩色柔光
const ribbonMaterial = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide,
  uniforms: { uColor: { value: new THREE.Color() }, uFade: { value: 1.5 }, uOpacity: { value: 1 }, uTime: { value: 0 }, uCore: { value: 0.7 }, uShimmer: { value: 0.15 } },
  // 横向坐标用 (v·w, w) 插值再相除（梯形条带的投影校正），否则宽度变化处的光芯会折成锯齿
  vertexShader: /* glsl */`attribute vec2 aUv; attribute float aW; varying vec3 vUv;
    void main(){ float q = max(aW, 1e-5); vUv = vec3(aUv.x, aUv.y*q, q); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: /* glsl */`
    uniform vec3 uColor; uniform float uFade, uOpacity, uTime, uCore, uShimmer; varying vec3 vUv;
    void main(){
      float a = vUv.x, v = vUv.y / vUv.z;
      float fade = pow(max(0.0, 1.0 - a), uFade) * smoothstep(0.0, 0.05, a + 0.015);
      float core = exp(-v*v*22.0), glow = exp(-v*v*2.6);
      float shimmer = 1.0 - uShimmer + uShimmer*sin(a*70.0 - uTime*14.0);
      vec3 col = mix(uColor, vec3(1.0), core*uCore) * (core*1.4 + glow*0.5*shimmer);
      gl_FragColor = vec4(col*fade*uOpacity, 1.0);
    }`,
});

// 小球外壳：一套参数化着色器覆盖 水晶 / 清透 / 磨砂 / 珍珠 / 泡泡 / 光灵 等材质
const glassMaterial = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, fog: false,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  uniforms: {
    uColor: { value: new THREE.Color() }, uKeyDir: { value: new THREE.Vector3(0, 0, 1) },
    uSkyA: { value: new THREE.Color() }, uSkyB: { value: new THREE.Color() },
    uGlow: { value: 1 }, uPulse: { value: 0 }, uTime: { value: 0 },
    uTint: { value: 0.25 }, uFres: { value: 1.5 }, uSpec: { value: 1 }, uSharp: { value: 260 }, uFrost: { value: 0 },
    uIri: { value: 0.45 }, uIriSpeed: { value: 0.2 }, uRim: { value: 0.9 }, uAlpha: { value: 0.12 }, uCaus: { value: 1.2 }, uShell: { value: 1 },
  },
  vertexShader: /* glsl */`varying vec3 vN, vW, vO;
    void main(){ vO = normal; vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; vN = normalize(mat3(modelMatrix)*normal); gl_Position = projectionMatrix*viewMatrix*w; }`,
  fragmentShader: /* glsl */`
    uniform vec3 uColor, uKeyDir, uSkyA, uSkyB; uniform float uGlow, uPulse, uTime;
    uniform float uTint, uFres, uSpec, uSharp, uFrost, uIri, uIriSpeed, uRim, uAlpha, uCaus, uShell;
    varying vec3 vN, vW, vO;
    ${NOISE_GLSL}
    void main(){
      vec3 N = normalize(vN);
      if (uFrost > 0.0) { // 磨砂：微观法线扰动（跟随小球滚动）
        vec3 o = normalize(vO) * 70.0;
        vec3 gr = vec3(vnoise(o), vnoise(o + 17.3), vnoise(o + 41.7)) - 0.5;
        N = normalize(N + gr * uFrost * 0.55);
      }
      vec3 V = normalize(cameraPosition - vW);
      float NV = clamp(dot(N, V), 0.0, 1.0);
      float F = 0.04 + 0.96*pow(1.0 - NV, 5.0);
      vec3 R = reflect(-V, N);
      vec3 env = mix(uSkyA, uSkyB, 0.5 + 0.5*R.z);
      // 主高光 + 柔光"窗"反射 + 背光轮廓
      float k = max(dot(R, uKeyDir), 0.0);
      float sharp = mix(uSharp, 10.0, uFrost*0.85);
      vec3 spec = vec3(1.0) * pow(k, sharp) * min(28.0, (sharp + 2.0)/10.0) * uSpec;
      float win = smoothstep(0.78, 0.9, dot(R, normalize(uKeyDir + vec3(0.6, -0.5, 0.0))));
      spec += vec3(0.75, 0.82, 1.0) * win * 0.6 * uSpec * (1.0 - uFrost*0.7);
      // 体积：内部散射（磨砂/珍珠明显）+ 焦散亮弧
      float wrap = clamp((dot(N, uKeyDir) + 0.7)/1.7, 0.0, 1.0);
      float caus = pow(max(dot(N, -uKeyDir), 0.0), 2.5) * uCaus;
      vec3 body = uColor * (uTint*(0.3 + 0.7*wrap) + caus*0.6) * (1.0 + uPulse*0.8) * uGlow;
      // 薄膜虹彩：沿边缘流动（泡泡 / 珍珠）
      float fr = pow(1.0 - NV, 2.0);
      float flow = dot(normalize(vO), vec3(1.3, 0.7, 0.4)) * 0.8 + uTime*0.08;
      vec3 iri = 0.5 + 0.5*cos(6.2831*(vec3(0.0, 0.33, 0.67) + fr*1.6 + flow*uIriSpeed + 0.1));
      vec3 col = body*(1.0 - F) + env*F*uFres + spec
               + iri*mix(fr, 0.55 + 0.45*fr, uFrost*0.5)*uIri*0.5*uGlow
               + uColor*pow(fr, 3.0)*uRim*uGlow;
      float a = clamp(uAlpha + F*0.8*uFres + fr*0.18*uFres + length(spec)*0.2, 0.0, 1.0);
      gl_FragColor = vec4(col*uShell, a*uShell);
    }`,
});

// 空间波纹：从落点向上扩散的半透明光罩，只有菲涅尔边缘发亮（实例化，颜色/强度来自 instanceColor）
const shockMaterial = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide,
  vertexShader: /* glsl */`varying vec3 vN, vW, vC, vL;
    void main(){
      vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
      vW = w.xyz; vL = position;
      vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
      #ifdef USE_INSTANCING_COLOR
        vC = instanceColor;
      #else
        vC = vec3(1.0);
      #endif
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: /* glsl */`varying vec3 vN, vW, vC, vL;
    void main(){
      vec3 V = normalize(cameraPosition - vW);
      float e = 1.0 - abs(dot(normalize(vN), V));
      float rim = pow(e, 3.5) * 1.4 + pow(e, 12.0) * 2.0;
      float base = smoothstep(0.0, 0.35, normalize(vL).z); // 贴近纸面处收淡
      gl_FragColor = vec4(vC * rim * (0.35 + 0.65*base), 1.0);
    }`,
});

// 纸带文字：从左到右"书写"般显现，书写前沿带一点光
const titleMaterial = (map, pad, glowColor) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
  uniforms: { map: { value: map }, uOpacity: { value: 1 }, uReveal: { value: 1 }, uSoft: { value: 0.12 }, uPad: { value: pad }, uEdge: { value: 0 }, uGlow: { value: glowColor } },
  vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D map; uniform float uOpacity, uReveal, uSoft, uPad, uEdge; uniform vec3 uGlow; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(map, vUv);
      float u = (vUv.x - uPad) / (1.0 - 2.0*uPad);
      float e = uReveal*(1.0 + uSoft) - u;
      float a = smoothstep(0.0, uSoft, e);
      float front = exp(-pow((e - uSoft*0.5)/(uSoft*0.5), 2.0)) * uEdge;
      gl_FragColor = vec4(c.rgb*0.88 + uGlow*front*c.a*1.5, c.a*a*uOpacity);
    }`,
});

/** 景深：星空等远景不参与景深（保持锐利），且深度为"无穷远"的像素不模糊 */
class SharpSkyBokehPass extends BokehPass {
  constructor(scene, camera, params, hide) {
    super(scene, camera, params);
    this.hide = hide;
    this.materialBokeh.fragmentShader = this.materialBokeh.fragmentShader.replace(
      'float viewZ = getViewZ( getDepth( vUv ) );',
      'float dd = getDepth( vUv ); float viewZ = dd > 0.9999 ? -focus : getViewZ( dd );');
    this.materialBokeh.needsUpdate = true;
  }
  render(renderer, writeBuffer, readBuffer, deltaTime, maskActive) {
    const vis = this.hide.map((o) => o.visible);
    this.hide.forEach((o) => (o.visible = false));
    super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
    this.hide.forEach((o, i) => (o.visible = vis[i]));
  }
}

/* ================= 场景 ================= */
export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true }));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    this.look = structuredClone(DEFAULT_LOOK);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0x000000, 7, 30);
    this.camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.03, 300);
    this.ambient = new THREE.AmbientLight(0xffffff, 1.15);
    this.moonLight = new THREE.DirectionalLight(0xdfe6ff, 0.0);
    this.scene.add(this.ambient, this.moonLight, this.moonLight.target);
    this.tex = { radial: radialTexture(), glint: glintTexture(), ring: ringTexture(), ripple: rippleTexture(), moon: moonTexture(), trim: trimTexture() };

    // 天空（跟随相机，永远在无穷远）
    this.sky = new THREE.Group();
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(100, 64, 32), skyMaterial());
    this.skyDome.renderOrder = -20;
    this.skyDome.frustumCulled = false;
    this.sky.add(this.skyDome);
    this._buildStars();
    this.moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.moon, fog: false, depthWrite: false, transparent: true }));
    this.moonHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.radial, fog: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending }));
    this.moon.renderOrder = -17; this.moonHalo.renderOrder = -18;
    this.sky.add(this.moon, this.moonHalo);
    this.meteors = Array.from({ length: 3 }, () => this._makeStrip(24, -16));
    this.meteors.forEach((m) => this.sky.add(m.mesh));
    this.scene.add(this.sky);

    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.sheet = new THREE.Group();
    this.scene.add(this.sheet);

    // 后期
    this.composer = new EffectComposer(r);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.shafts = new ShaderPass(ShaftShader);
    this.composer.addPass(this.shafts);
    this.bokeh = new SharpSkyBokehPass(this.scene, this.camera, { focus: 3, aperture: 0.002, maxblur: 0.005 }, [this.sky]);
    this.composer.addPass(this.bokeh);
    // 主题远景（视差剪影 / 灯海 / 散景 / 剧照），同样不参与景深
    this.backdrop = new Backdrop(this.scene);
    this.bokeh.hide.push(this.backdrop.group, this.backdrop.front);
    this.pieceBackdrop = { theme: 'none', scenes: [], base: '' };
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1920, 1080), 0.7, 0.55, 0.95);
    this.composer.addPass(this.bloom);
    this.vignette = new ShaderPass(VignetteShader);
    this.vignette.uniforms.offset.value = 0.9;
    this.composer.addPass(this.vignette);
    this.composer.addPass(new OutputPass());

    // 屏幕叠加层（片头字幕 / 字幕）：在后期之后绘制，不受景深 / 泛光影响，逐帧导出时一并录入
    this.hud = new THREE.Scene();
    this.hudCam = new THREE.OrthographicCamera(-16 / 9, 16 / 9, 1, -1, -1, 1);
    this.display = { title: '', subtitle: '', tagline: '', captions: [] };
    this.captionTex = new Map();
    this.titleOverlay = null;
    this.titleMeshes = [];

    this.paperFade = { near: { value: 8 }, far: { value: 17 } };
    this.pathKind = 'flat';
    this.pathCurve = 1;
    this.score = null;
    this.voiceObjs = [];
    this.fixedSize = null;
    this._tmp = { x: 0, y: 0, z: 0, contact: 0 };
    this._tmp2 = { x: 0, y: 0, z: 0, contact: 0 };
    this._m4 = new THREE.Matrix4();
    this._v = new THREE.Vector3(); this._v2 = new THREE.Vector3(); this._v3 = new THREE.Vector3();
    this._T = new THREE.Vector3(); this._S = new THREE.Vector3(); this._N = new THREE.Vector3();
    this._c = new THREE.Color();
    this._white = new THREE.Color(1, 1, 1);
    this._origin = new THREE.Vector3();
    this._key = new THREE.Vector3();
    this._target = new THREE.Vector3();
    this._w = new THREE.Vector3();
    this._q = new THREE.Quaternion();
    this.voiceColors = [1, 2, 3, 4].map(() => new THREE.Color());
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  get maxTextureSize() { return this.renderer.capabilities.maxTextureSize; }
  /** 第一声之前的留白（秒） */
  get lead() { return this.look.timing?.lead ?? 0.15; }
  /** 跳过的开头静音（秒，音乐时间） */
  get musicOffset() { return this._musicOffset || 0; }
  setMusicOffset(v) { this._musicOffset = Math.max(0, v || 0); }
  /** 播放器 / 导出用：音乐第 0 秒在视频时间轴上的位置（可为负，表示开头被裁掉） */
  get audioLead() { return this.lead - this.musicOffset; }
  get total() { return this.score ? this.lead + (this.score.duration - this.musicOffset) + TAIL : 0; }

  /* ---------- 尺寸 ---------- */
  resize() {
    let w, h, pr;
    if (this.fixedSize) { [w, h] = this.fixedSize; pr = 1; }
    else {
      // 预览按输出画幅等比显示（竖屏时画面居中、两侧留黑），所见即所得
      const ar = ASPECTS[this.look?.output?.aspect] || window.innerWidth / window.innerHeight;
      w = Math.min(window.innerWidth, window.innerHeight * ar); h = w / ar;
      pr = Math.min(window.devicePixelRatio, 2);
      if (!(w > 1 && h > 1)) { [w, h] = this.outputSize(); pr = 1; } // 窗口被隐藏 / 最小化（尺寸为 0）时按输出画幅计算，避免镜头比例变成 NaN
    }
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.pxH = h * pr;
    this.shafts.uniforms.uAspect.value = w / h;
    this.hudCam.left = -w / h; this.hudCam.right = w / h; this.hudCam.updateProjectionMatrix();
  }
  setFixedSize(size) { this.fixedSize = size; this.resize(); }
  /** 当前 Look 的输出分辨率 [宽, 高] */
  outputSize() { return outputSize(this.look.output); }

  /* ---------- 配置 ---------- */
  setLook(look) {
    this.look = look;
    this.resize();
    const p = look.paper;
    if (p.path !== this.pathKind || p.curve !== this.pathCurve) this.setPath(p.path, p.curve);
    if (this.path) this._placeMoon();
  }
  setPath(kind, amount = this.pathCurve) {
    this.pathKind = kind;
    this.pathCurve = amount;
    if (this.score) this._buildPath();
  }

  /* ---------- 构建 ---------- */
  _buildStars() {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(N_STARS * 3), col = new Float32Array(N_STARS * 3), size = new Float32Array(N_STARS), ph = new Float32Array(N_STARS);
    const tints = [[0.78, 0.86, 1.0], [1.0, 1.0, 1.0], [1.0, 0.94, 0.82], [0.9, 0.88, 1.0], [1.0, 0.86, 0.8]];
    for (let i = 0; i < N_STARS; i++) {
      const u = hash(i * 3 + 0.5) * 2 - 1, a = hash(i * 3 + 1.5) * Math.PI * 2, rr = Math.sqrt(1 - u * u);
      pos.set([90 * rr * Math.cos(a), 90 * rr * Math.sin(a), 90 * u], i * 3);
      const b = hash(i * 3 + 2.5) ** 6; // 幂律分布：绝大多数是暗弱的小星，极少数稍亮
      const tint = tints[Math.floor(hash(i * 7.7) * tints.length)];
      const L = 0.22 + 1.1 * b;
      col.set([tint[0] * L, tint[1] * L, tint[2] * L], i * 3);
      size[i] = 1.3 + 3.6 * b;
      ph[i] = hash(i * 11.3);
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
    this.stars = new THREE.Points(g, sparkleMaterial(true));
    this.stars.material.uniforms.uSpike.value = 0.25;
    this.stars.renderOrder = -19;
    this.stars.frustumCulled = false;
    this.sky.add(this.stars);
  }

  _makeStrip(n, renderOrder = 2) {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array((n + 1) * 2 * 3), uv = new Float32Array((n + 1) * 2 * 2), idx = [];
    for (let k = 0; k <= n; k++) {
      uv.set([k / n, -1, k / n, 1], k * 4);
      if (k < n) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aUv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('aW', new THREE.BufferAttribute(new Float32Array((n + 1) * 2), 1).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(idx);
    const mesh = new THREE.Mesh(g, ribbonMaterial());
    mesh.frustumCulled = false;
    mesh.renderOrder = renderOrder;
    return { mesh, n, pts: Array.from({ length: n + 1 }, () => new THREE.Vector3()), side: new THREE.Vector3(0, 0, 1) };
  }

  /** 根据点列和相机位置，把条带展开成面向镜头的光带 */
  _updateStrip(st, widthAt, cam = this.camera.position) {
    const pa = st.mesh.geometry.attributes.position.array, wa = st.mesh.geometry.attributes.aW.array;
    const t = this._v, v = this._v2, s = this._v3;
    for (let k = 0; k <= st.n; k++) {
      const p = st.pts[k];
      t.subVectors(st.pts[Math.max(0, k - 1)], st.pts[Math.min(st.n, k + 1)]);
      v.subVectors(cam, p);
      s.crossVectors(t, v);
      if (s.lengthSq() > 1e-14) { s.normalize(); if (s.dot(st.side) < 0) s.negate(); st.side.copy(s); } // 保持朝向连续，避免条带翻转成锯齿
      const w = widthAt(k / st.n, p);
      wa[k * 2] = wa[k * 2 + 1] = w;
      pa[k * 6] = p.x - st.side.x * w; pa[k * 6 + 1] = p.y - st.side.y * w; pa[k * 6 + 2] = p.z - st.side.z * w;
      pa[k * 6 + 3] = p.x + st.side.x * w; pa[k * 6 + 4] = p.y + st.side.y * w; pa[k * 6 + 5] = p.z + st.side.z * w;
    }
    st.mesh.geometry.attributes.position.needsUpdate = true;
    st.mesh.geometry.attributes.aW.needsUpdate = true;
  }

  /** 曲谱纹理切片（换曲谱或换纸色/墨色时调用） */
  setTiles({ tiles }, score) {
    for (const m of this.sheet.children) { m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); }
    this.sheet.clear();
    const aniso = this.renderer.capabilities.getMaxAnisotropy();
    this.tileMeshes = tiles.map((tile) => {
      const tex = new THREE.CanvasTexture(tile.canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = aniso;
      const W = tile.w * U, H = tile.h * U;
      const geo = new THREE.PlaneGeometry(W, H, Math.max(1, Math.ceil(W / 0.04)), 12);
      const base = geo.attributes.position.array.slice(); // 记住谱面坐标，路径变化时重新映射
      for (let i = 0; i < base.length; i += 3) { base[i] += (tile.x0 + tile.w / 2) * U; base[i + 1] += -(tile.y0 + tile.h / 2) * U; }
      geo.userData.base = base;
      const mat = new THREE.MeshStandardMaterial({
        // 只画正面：过山车等弯曲路径下，远处翻过来的纸带背面不受光、墨迹发黑，会叠在近处谱面上像一层"黑色重影"
        map: tex, roughness: 0.7, metalness: 0.0, transparent: true, side: THREE.FrontSide, depthWrite: true, alphaTest: 0.01,
      });
      // 远处的纸带随距离淡出（而不是被雾染成一块暗色剪影挡住远景）
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uFadeNear = this.paperFade.near; sh.uniforms.uFadeFar = this.paperFade.far;
        sh.fragmentShader = 'uniform float uFadeNear, uFadeFar;\n' + sh.fragmentShader.replace('#include <fog_fragment>',
          '#include <fog_fragment>\n#ifdef USE_FOG\n gl_FragColor.a *= 1.0 - smoothstep(uFadeNear, uFadeFar, vFogDepth);\n#endif');
      };
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      this.sheet.add(mesh);
      return mesh;
    });
    // 纸带上下边缘的发光饰线：与纸带范围（谱表系统）严格对齐，开头 / 结尾与纸带同步渐隐
    const W = score.width * U, H = score.height * U;
    const band = paperBand(score.band || { left: 0, right: score.width, top: 0, bottom: score.height }, this.look.paper.widthTop ?? 1, this.look.paper.widthBottom ?? 1, score.height);
    const L = band.left * U, R = band.right * U, FX = BAND.fadeX * U, inset = BAND.feather * 0.5 * U;
    this.trims = [-(band.top * U + inset), -(band.bottom * U - inset)].map((y) => {
      const geo = new THREE.PlaneGeometry(R - L, 0.05, Math.ceil((R - L) / 0.05), 1);
      const base = geo.attributes.position.array.slice();
      const col = new Float32Array(base.length);
      for (let i = 0; i < base.length; i += 3) {
        base[i] += (L + R) / 2; base[i + 1] += y; base[i + 2] = 0.001;
        const f = smoothstep(L, L + FX * 1.4, base[i]) * smoothstep(R, R - FX, base[i]);
        col[i] = col[i + 1] = col[i + 2] = f;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.userData.base = base;
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        map: this.tex.trim, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, vertexColors: true,
      }));
      mesh.frustumCulled = false;
      mesh.renderOrder = 1;
      this.sheet.add(mesh);
      return mesh;
    });
    this._sheetSize = { W, H };
    for (const m of this.titleMeshes || []) this.sheet.add(m);
    if (this.path && this._pathFor === score) this._warpSheet();
  }

  /** 曲目的主题远景：theme（BACKDROP_THEMES 的键）、scenes（场景时间线）、base（媒体文件根路径） */
  setPieceBackdrop({ theme = 'none', scenes = [], base = '' } = {}) {
    this.pieceBackdrop = { theme, scenes, base };
    this._sceneKey = null; // 下一帧按当前主题 / 情绪设置重新安排时间线
  }

  /** 逐帧导出前调用（视频媒体需要精确定位帧） */
  async prepareFrame(t) { await this.backdrop.prepare(t); }

  /* ---------- 标题与字幕 ---------- */
  /** 曲目的文字内容：{ title, subtitle, tagline, captions: [{ t(音乐秒), dur, text }] } */
  setDisplay(display) {
    this.display = { title: '', subtitle: '', tagline: '', captions: [], ...display };
    for (const t of this.captionTex.values()) t.dispose();
    this.captionTex.clear();
    return this.refreshTitle();
  }

  /** 三行文字的排版参数（每行独立字体 / 字号 / 颜色） */
  _titleLines() {
    const D = this.display, T = this.look.title, k = T.size;
    return [
      { text: D.title, size: T.t1Size * k, latin: T.t1Latin, cjk: T.t1Cjk, color: T.t1Color, spacing: T.spacing },
      { text: D.subtitle, size: T.t2Size * k, latin: T.t2Latin, cjk: T.t2Cjk, color: T.t2Color, spacing: T.spacing * 1.5, gap: T.gap12 },
      { text: D.tagline, size: T.t3Size * k, latin: T.t3Latin, cjk: T.t3Cjk, color: T.t3Color, spacing: T.spacing * 2, gap: T.gap23 },
    ];
  }

  /**
   * 竖屏标题落点：文字与曲谱平行（沿纸带书写），在谱表上方（或下方）的标题区里，
   * 找一个让整块文字在书写全过程（start ~ start + 显现时长 + 0.8s）都完整留在画面内的位置，并尽量写大。
   * 返回 { cx, cy, k }（纸面坐标；k = 世界单位/像素）。fixedK：缩放固定为 kMax，只找位置
   */
  _paperParallelSpot(T, band, maxWpx, totalHpx, kMax, below = false, fixedK = false) {
    if (!this.score || !this.path) return null;
    const cam = this.camera, saved = cam.position.clone(), savedQ = cam.quaternion.clone(), savedT = this._target.clone(), savedTx = this._tx;
    const span = T.revealTime + 0.8, cams = [];
    let tx = 0;
    for (let j = 0; j <= 4; j++) {
      this.render(T.start + (span * j) / 4, { noComposer: true });
      cam.updateMatrixWorld();
      cams.push({ vm: cam.matrixWorldInverse.clone(), pm: cam.projectionMatrix.clone() });
      if (j === 2) tx = this._tx;
    }
    cam.position.copy(saved); cam.quaternion.copy(savedQ); this._target.copy(savedT); this._tx = savedTx;
    const edgeY = below ? -band.staffBottom * U - 0.08 : -band.staffTop * U + 0.08; // 文字不压到谱表
    const paperY = below ? -band.bottom * U : -band.top * U;                       // 纸带外缘
    const sgn = below ? -1 : 1, goal = [0.05];
    const pts = [], w = new THREE.Vector3(), v = new THREE.Vector3();
    // 超出画面的程度（0 = 书写全程完整可见）
    const overflow = (cx, cy, W, H) => {
      pts.length = 0;
      for (const a of [-0.5, 0, 0.5]) for (const b of [-0.5, 0, 0.5]) pts.push(this.path.warp(cx + a * W, cy + b * H, 0.002, new THREE.Vector3()));
      let o = 0;
      for (const c of cams) for (const p of pts) {
        v.copy(p).applyMatrix4(c.vm);
        if (v.z > -0.05) { o += 3; continue; }
        v.applyMatrix4(c.pm);
        o += Math.max(0, Math.abs(v.x) - 0.9) + Math.max(0, Math.abs(v.y) - 0.9);
      }
      return o;
    };
    const mid = cams[2];
    let fallback = null;
    // 文字必须完整写在纸带内：可用高度 = 谱表到纸带外缘的距离（再让出一点羽化边）
    const room = Math.max(0.05, sgn * (paperY - edgeY) - 0.1);
    const k0 = fixedK ? kMax : Math.min(kMax, room / totalHpx);
    for (let k = k0; fixedK ? k === k0 : k > k0 * 0.3; k *= 0.93) {
      const W = maxWpx * k, H = totalHpx * k;
      const cy0 = edgeY + sgn * H / 2, slack = Math.max(0, room - H);
      let best = null;
      for (let dx = -5; dx <= 7; dx += 0.1) {
        for (let dy = 0; dy <= slack + 1e-6; dy += 0.05) {
          const cx = tx + dx, cy = cy0 + sgn * dy;
          w.copy(this.path.warp(cx, cy, 0.002, w)).applyMatrix4(mid.vm).applyMatrix4(mid.pm);
          const d = dy * 0.8 + Math.abs(w.x - goal[0]) * 0.6; // 紧贴谱表上方、画面左右居中
          const o = overflow(cx, cy, W, H);
          if (o === 0) { if (!best || d < best.d) best = { d, cx, cy }; }
          else if (!fallback || o + d * 0.05 < fallback.s) fallback = { s: o + d * 0.05, cx, cy, k };
        }
      }
      if (best) return { cx: best.cx, cy: best.cy, k };
    }
    return fallback; // 任何尺寸都无法完整入画（镜头很近/很斜）：取出画最少的位置，保证标题总会写出来
  }

  /** 标题书写过程中（start ~ start + 显现时长）镜头对准的谱面 x 位置 */
  _introAnchorX(T) {
    if (!this.score || !this.path) return NaN;
    const tMid = T.start + T.revealTime * 1.1; // 大约第二行写完的时刻
    const saved = this.camera.position.clone(), savedQ = this.camera.quaternion.clone(), savedT = this._target.clone(), savedTx = this._tx;
    this.render(tMid, { noComposer: true });
    const x = this._tx;
    this.camera.position.copy(saved); this.camera.quaternion.copy(savedQ); this._target.copy(savedT); this._tx = savedTx;
    return x;
  }

  /** 文字或样式变化后重建标题（片头叠加层 + 纸带上的逐行文字） */
  async refreshTitle() {
    const D = this.display, T = this.look.title;
    const key = JSON.stringify([D.title, D.subtitle, D.tagline, T, this.score?.band, this.look.paper.widthTop, this.look.paper.widthBottom, this.camera.aspect < 1, this.look.camera, this.look.timing, this.musicOffset]);
    if (key === this._titleKey) return;
    this._titleKey = key;
    const lines = this._titleLines();
    const overlayCanvas = await textCanvas(lines, { glow: T.glow, glowColor: T.glowColor, backdrop: T.backdrop });
    const PR = 2, PAD = 60 * PR; // textCanvas 的像素倍率与留白
    const lineCanvases = await Promise.all(lines.map((l) => textCanvas([{ ...l, gap: 0 }], { glow: T.glow * 0.5, glowColor: T.glowColor })));
    if (key !== this._titleKey) return; // 期间又有新的修改
    const mkTex = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

    // 片头叠加层（竖排）
    if (this.titleOverlay) { this.hud.remove(this.titleOverlay); this.titleOverlay.material.map?.dispose(); this.titleOverlay.material.dispose(); this.titleOverlay = null; }
    if (overlayCanvas) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: mkTex(overlayCanvas), transparent: true, depthTest: false, toneMapped: false }));
      m.userData.aspect = overlayCanvas.width / overlayCanvas.height;
      this.titleOverlay = m;
      this.hud.add(m);
    }

    // 纸带上的文字：每行一个网格，可竖排（叠在谱表上方）或横排（沿纸带依次排开，随镜头前进逐段显现）
    for (const m of this.titleMeshes || []) { this.sheet.remove(m); m.geometry.dispose(); m.material.uniforms.map.value?.dispose(); m.material.dispose(); }
    this.titleMeshes = [];
    if (!this.score?.band) return;
    const band = paperBand(this.score.band, this.look.paper.widthTop ?? 1, this.look.paper.widthBottom ?? 1, this.score.height); // 文字只写在纸面范围内
    const items = lines.map((l, i) => ({ l, c: lineCanvases[i], idx: i })).filter((it) => it.c);
    if (!items.length) return;
    const contentH = (it) => it.l.size * PR * 1.25;
    const contentW = (it) => it.c.width - 2 * PAD;
    // 竖排的行位置（相对第一行中心，像素）与总高度；sizeOf 可换成参考字号来估算"标准尺寸"的文字块
    const stack = (sizeOf = (it) => it.l.size) => {
      const h = (it) => sizeOf(it) * PR * 1.25;
      let y = 0;
      const ys = items.map((it, i) => { if (i) y += h(items[i - 1]) / 2 + (it.l.gap ?? 0.8) * sizeOf(it) * PR + h(it) / 2; return y; });
      return { ys, total: ys[ys.length - 1] + h(items[0]) / 2 + h(items[items.length - 1]) / 2 };
    };
    // 整体缩放只由"参考字号"的文字块决定（与各行实际字号无关）：这样调某一行的字号只改变那一行，
    // 不会因为整体重新适配而让其它行跟着变小；"字号整体缩放"和"纸带文字整体大小"仍然整体生效
    const REF = [99, 60, 50], refSize = (it) => REF[it.idx] ?? it.l.size;
    const ref = stack(refSize), refW = Math.max(...items.map((it) => contentW(it) * refSize(it) / it.l.size));
    const refLineH = REF[0] * PR * 1.25;
    // 标题区：谱表上方或下方
    const below = T.position === 'below';
    const room = (below ? band.bottom - band.staffBottom : band.staffTop - band.top) * U * 0.9;
    const fitK = Math.min(1, Math.max(0.55, Math.sqrt(this.camera.aspect / (16 / 9))));
    const k0 = (0.3 * T.paperSize * fitK) / refLineH; // 参考主标题行高 ≈ 0.3（一行五线谱约 0.4）
    const firstX = Math.min(...(this.score.voices || []).map((v) => v.events[0]?.x ?? Infinity));
    const yMid = below ? -((band.staffBottom + band.bottom) / 2) * U : -((band.top + band.staffTop) / 2) * U;
    const x0 = (band.left + BAND.fadeX * 0.8) * U;
    const place = [];
    const { ys, total } = stack();
    if (T.layout === 'row') {
      const k = k0; // 世界单位 / 像素
      let x = x0;
      for (const it of items) { place.push({ it, k, cx: x + (contentW(it) * k) / 2, cy: yMid }); x += contentW(it) * k + T.rowGap; }
    } else if (this.camera.aspect < 1) {
      // 竖屏：文字与曲谱平行地写在纸带上。先用参考字号的文字块算出"书写全程都在画面内"的整体缩放，
      // 再按实际字号排版、在这个缩放下挑最合适的位置
      const kMax = (0.34 * T.paperSize) / refLineH;
      const k = this._paperParallelSpot(T, band, refW * (T.size || 1), ref.total * (T.size || 1), kMax, below)?.k ?? kMax * 0.5;
      const fit = this._paperParallelSpot(T, band, Math.max(...items.map(contentW)), total, k, below, true);
      if (fit) {
        const top = fit.cy + (total * k) / 2 - (contentH(items[0]) / 2) * k;
        items.forEach((it, i) => place.push({ it, k, cx: fit.cx, cy: top - ys[i] * k }));
      }
    } else {
      const k = Math.min(k0, room / (ref.total * (T.size || 1))); // 放不下时整体缩小（按参考字号判断）
      const maxW = Math.max(...items.map(contentW)) * k;
      const top = yMid + (total * k) / 2 - (contentH(items[0]) / 2) * k;
      // 放在"开场镜头正对的位置"：音乐一开始镜头就跟着小球前进，标题写在镜头经过的那段纸带上，书写显现时正好在画面里
      const anchor = this._introAnchorX(T);
      const cx = isFinite(anchor) ? Math.max(x0 + maxW / 2, anchor + (below ? 0.4 : 0)) : this.camera.aspect < 1 && isFinite(firstX) ? Math.max(x0 + maxW / 2, firstX + 0.4) : x0 + maxW / 2;
      items.forEach((it, i) => place.push({ it, k, cx, cy: top - ys[i] * k }));
    }
    for (const [i, p] of place.entries()) {
      const w = p.it.c.width * p.k, h = p.it.c.height * p.k;
      const geo = new THREE.PlaneGeometry(w, h, Math.max(1, Math.ceil(w / 0.05)), 4);
      const base = geo.attributes.position.array.slice();
      const cr = Math.cos(p.rot || 0), sr = Math.sin(p.rot || 0);
      for (let j = 0; j < base.length; j += 3) {
        const lx = base[j], ly = base[j + 1];
        base[j] = p.cx + lx * cr - ly * sr; base[j + 1] = p.cy + lx * sr + ly * cr; base[j + 2] = 0.0015;
      }
      geo.userData.base = base;
      const pad = PAD / p.it.c.width;
      const mesh = new THREE.Mesh(geo, titleMaterial(mkTex(p.it.c), pad, new THREE.Color(T.glowColor)));
      mesh.frustumCulled = false;
      mesh.renderOrder = 1;
      mesh.userData = { line: i, x0: p.cx - w / 2 + PAD * p.k, width: w - 2 * PAD * p.k };
      this.titleMeshes.push(mesh);
      this.sheet.add(mesh);
    }
    if (this.path) this._warpSheet();
  }

  async _captionTexture(text) {
    const T = this.look.title, key = text + '|' + JSON.stringify([T.captionLatin, T.captionCjk, T.captionSize, T.captionColor, T.glow, T.glowColor]);
    if (this.captionTex.has(key)) return this.captionTex.get(key);
    this.captionTex.set(key, null);
    const c = await textCanvas([{ text, size: 40 * T.captionSize, latin: T.captionLatin, cjk: T.captionCjk, color: T.captionColor, spacing: 0.06 }], { glow: T.glow * 0.7, glowColor: T.glowColor });
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    tex.userData = { aspect: c.width / c.height };
    this.captionTex.set(key, tex);
    return tex;
  }

  /** 纸带文字的显现进度（必须在绘制场景之前更新） */
  _updatePaperTitle(t) {
    const T = this.look.title, show = (m) => T.mode === m || T.mode === 'both';
    // 纸带文字：竖排按时间逐行显现；横排随镜头前进逐段显现
    for (const mesh of this.titleMeshes || []) {
      mesh.visible = show('paper');
      if (!mesh.visible) continue;
      const u = mesh.material.uniforms, i = mesh.userData.line;
      let p = 1;
      if (T.reveal !== 'none') {
        p = T.layout === 'row'
          ? Math.min(1, Math.max(0, ((this._tx ?? 0) + T.revealAhead - mesh.userData.x0) / Math.max(0.3, mesh.userData.width)))
          : Math.min(1, Math.max(0, (t - T.start - i * (T.stagger ?? 0) * T.revealTime) / T.revealTime)); // stagger=0 时三行同时书写
      }
      const e = p * p * (3 - 2 * p);
      u.uReveal.value = T.reveal === 'wipe' ? e : 1;
      u.uOpacity.value = T.reveal === 'fade' ? e : 1;
      u.uEdge.value = T.reveal === 'wipe' && p > 0 && p < 1 ? T.glow : 0;
    }
  }

  /** 每帧更新屏幕叠加层；返回是否需要绘制 */
  _updateHud(t) {
    const T = this.look.title, show = (m) => T.mode === m || T.mode === 'both';
    let any = false;
    if (this.titleOverlay) {
      const a = show('overlay') ? smoothstep(T.start, T.start + 0.9, t) * (1 - smoothstep(T.start + 0.9 + T.hold, T.start + 2.1 + T.hold, t)) : 0;
      const o = this.titleOverlay;
      o.visible = a > 0.001;
      if (o.visible) {
        const h = 0.5 * T.size, w = Math.min(h * o.userData.aspect, this.hudCam.right * 1.8);
        o.scale.set(w, w / o.userData.aspect, 1);
        o.position.set(0, T.overlayY + 0.03 * (1 - a), 0); // 淡入时轻轻上浮
        o.material.opacity = a;
        any = true;
      }
    }
    // 字幕：按音乐时间出现，淡入淡出
    if (!this.captionMesh) {
      this.captionMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, toneMapped: false }));
      this.hud.add(this.captionMesh);
    }
    const m = t - this.audioLead, cm = this.captionMesh;
    const cap = (this.display.captions || []).find((c) => m >= c.t - 0.6 && m <= c.t + (c.dur ?? 4) + 0.6);
    cm.visible = false;
    if (cap) {
      const tex = this.captionTex.get(cap.text + '|' + JSON.stringify([T.captionLatin, T.captionCjk, T.captionSize, T.captionColor, T.glow, T.glowColor]));
      if (tex === undefined) this._captionTexture(cap.text);
      if (tex) {
        const a = smoothstep(cap.t - 0.6, cap.t, m) * (1 - smoothstep(cap.t + (cap.dur ?? 4), cap.t + (cap.dur ?? 4) + 0.6, m));
        if (cm.material.map !== tex) { cm.material.map = tex; cm.material.needsUpdate = true; }
        cm.material.opacity = a;
        const h = 0.13 * T.captionSize, w = h * tex.userData.aspect;
        cm.scale.set(w, h, 1);
        cm.position.set(0, cap.y ?? T.captionY, 0);
        cm.visible = a > 0.001;
        any = any || cm.visible;
      }
    }
    return any;
  }

  _buildPath() {
    const S = this.score;
    const W = S.width * U, H = S.height * U;
    this.path = new SpacePath(this.pathKind, this.pathCurve, -12, W + 12, -H / 2);
    this._pathFor = S;
    this._warpSheet();
    this._placeMoon();
  }

  _warpSheet() {
    const o = this._v;
    for (const mesh of [...(this.tileMeshes || []), ...(this.trims || []), ...(this.titleMeshes || [])]) {
      const geo = mesh.geometry, base = geo.userData.base, pa = geo.attributes.position.array;
      for (let i = 0; i < base.length; i += 3) {
        this.path.warp(base[i], base[i + 1], base[i + 2], o);
        pa[i] = o.x; pa[i + 1] = o.y; pa[i + 2] = o.z;
      }
      geo.attributes.position.needsUpdate = true;
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
    }
  }

  /** 月亮方向（"平铺谱面"局部坐标）：放在常规镜头视野的左上方 */
  _placeMoon() {
    const C = this.look.camera;
    const a = THREE.MathUtils.degToRad(C.azim), e = THREE.MathUtils.degToRad(C.elev);
    const f = new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.cos(a) * Math.cos(e), -Math.sin(e));
    const right = new THREE.Vector3().crossVectors(f, new THREE.Vector3(0, 0, 1)).normalize();
    const up = new THREE.Vector3().crossVectors(right, f).normalize();
    this.moonLocal = f.addScaledVector(right, -0.5).addScaledVector(up, 0.4).normalize();
    this.moonDir = this.moonLocal.clone();
  }

  /** 路径在 x 附近的平均朝向（四元数），让天空平滑地跟随路径 */
  _smoothFrame(x, q) {
    const T = this._T, S = this._S, N = this._N;
    const tA = new THREE.Vector3(), nA = new THREE.Vector3();
    for (let k = -8; k <= 8; k++) {
      const wt = Math.exp(-(k * k) / 30);
      this.path.frame(x + k * 1.2, T, S, N);
      tA.addScaledVector(T, wt); nA.addScaledVector(N, wt);
    }
    tA.normalize();
    const sA = new THREE.Vector3().crossVectors(nA, tA).normalize();
    nA.crossVectors(tA, sA);
    return q.setFromRotationMatrix(this._m4.makeBasis(tA, sA, nA));
  }

  /** 构建与曲谱相关的动态对象 */
  setScore(score) {
    this.root.traverse((o) => { if (o.isMesh || o.isPoints || o.isSprite) { o.geometry?.dispose(); o.material?.dispose?.(); } });
    this.root.clear();
    this.score = score;
    this.voiceObjs = [];

    const sphere = new THREE.SphereGeometry(BALL_R, 64, 48);
    score.voices.forEach((voice, vi) => {
      const group = new THREE.Group();   // 位置 + 曲面朝向 + 挤压
      const roller = new THREE.Group();  // 滚动
      // 内核用柔和的径向光（体积感），而不是实心球（会显得像一张圆片）
      const glowMat = () => new THREE.SpriteMaterial({ map: this.tex.radial, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
      const core = new THREE.Sprite(glowMat());
      const heart = new THREE.Sprite(glowMat());
      core.renderOrder = 5; heart.renderOrder = 5;
      const shell = new THREE.Mesh(sphere, glassMaterial());
      shell.renderOrder = 6;
      roller.add(core, heart, shell);
      group.add(roller);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.radial, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
      halo.renderOrder = 7;
      const glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.glint, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
      glint.renderOrder = 8;
      // 水彩晕染：两层不同大小、反向缓慢旋转（贴图在 _syncLook 里按声部颜色生成）
      const washMat = () => new THREE.SpriteMaterial({ blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
      const wash = new THREE.Sprite(washMat()), wash2 = new THREE.Sprite(washMat());
      wash.renderOrder = wash2.renderOrder = 7;
      const fx = new THREE.Group();
      fx.add(wash, wash2, halo, glint);
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), new THREE.MeshBasicMaterial({
        map: this.tex.radial, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, fog: false,
      }));
      pool.renderOrder = 3;
      const light = new THREE.PointLight(0xffffff, 1, 0, 2);
      const trail = this._makeStrip(TRAIL_N, 4);
      this.root.add(group, fx, pool, light, trail.mesh);
      this.voiceObjs.push({ voice, vi, group, roller, core, heart, shell, halo, glint, wash, wash2, fx, pool, light, trail });
    });

    // 常亮光环：每个符头一个实例（贴在纸面）
    this.heads = [];
    score.voices.forEach((voice, vi) => voice.events.forEach((e) => e.heads.forEach((h) => this.heads.push({ ...h, t: e.t, vi }))));
    this.heads.sort((a, b) => a.t - b.t);
    // 贴在纸面上的平面特效：纸带弯曲时平面会有一部分"沉到"纸面下被遮挡，所以不做深度测试（叠加发光，顺序无影响）
    const addMat = (map) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false });
    this.rings = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.17, 0.17), addMat(this.tex.ring), Math.max(1, this.heads.length));
    // 落点：闪光 / 涟漪 / 空间波纹
    this.hits = [];
    score.voices.forEach((voice, vi) => voice.events.forEach((e) => this.hits.push({ x: e.x, y: e.y, t: e.t, vi })));
    this.hits.sort((a, b) => a.t - b.t);
    this.flashes = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.3, 0.3), addMat(this.tex.radial), MAX_FX);
    this.ripples = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.2, 0.2), addMat(this.tex.ripple), MAX_FX);
    const dome = new THREE.SphereGeometry(1, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2);
    this.shocks = new THREE.InstancedMesh(dome, shockMaterial(), MAX_FX);
    for (const [m, ro] of [[this.rings, 2], [this.flashes, 2], [this.ripples, 2], [this.shocks, 5]]) {
      m.frustumCulled = false;
      m.renderOrder = ro;
      m.setColorAt(0, this._c.set(0));
      this.root.add(m);
    }

    const mkPoints = (n, mat) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('aPhase', new THREE.BufferAttribute(new Float32Array(n), 1));
      const p = new THREE.Points(g, mat);
      p.frustumCulled = false;
      p.renderOrder = 5;
      this.root.add(p);
      return p;
    };
    this.sparks = mkPoints(MAX_SPARKS, sparkleMaterial());   // 落地星屑 + 拖尾星尘
    this.sparks.material.uniforms.uSpike.value = 0.45;
    this.motes = mkPoints(N_MOTES, sparkleMaterial());       // 纸带附近漂浮的微尘
    this.glitter = mkPoints(N_GLITTER, sparkleMaterial());   // 月光亮片
    this.resize();
    this._buildPath();
  }

  /** 每帧从 Look 同步颜色、材质、灯光、后期等参数（都很便宜） */
  _syncLook() {
    const L = this.look, C = L.colors, B = L.ball, K = L.sky, P = L.post;
    ['voice1', 'voice2', 'voice3', 'voice4'].forEach((k, i) => this.voiceColors[i].set(C[k]));
    this.scene.fog.color.set(C.fog);
    this.scene.background = this.scene.fog.color;
    const su = this.skyDome.material.uniforms;
    su.uTop.value.set(C.skyTop); su.uBottom.value.set(C.skyBottom); su.uGrad.value = K.gradient;
    su.uNeb1.value.set(C.nebula1); su.uNeb2.value.set(C.nebula2);
    su.uNebAmt.value = K.nebula; su.uBandAmt.value = K.milkyWay;
    su.uMoonCol.value.set(C.moon); su.uMoonAmt.value = K.moon ? 1 : 0;
    const st = this.stars.material.uniforms;
    st.uBright.value = K.stars; st.uSize.value = K.starSize; st.uTwinkle.value = K.twinkle; st.uTwSpeed.value = K.twinkleSpeed;
    this.stars.geometry.setDrawRange(0, Math.round(N_STARS * Math.min(1, Math.max(0, K.starCount))));
    this.moon.visible = this.moonHalo.visible = !!K.moon;
    this.moon.material.color.set(C.moon).multiplyScalar(1.3);
    this.moonHalo.material.color.set(C.moon).multiplyScalar(0.14);
    this.moonLight.color.set(C.moon);
    this.bloom.strength = P.bloom;
    this.bloom.threshold = P.threshold;
    this.bloom.radius = P.radius;
    this.vignette.uniforms.darkness.value = P.vignette;
    for (const m of this.trims || []) m.material.color.set(C.trim).multiplyScalar(L.paper.trim);
    for (const vo of this.voiceObjs) {
      const col = this.voiceColors[vo.vi % 4];
      vo.color = col;
      vo.core.scale.setScalar(BALL_R * 2 * (0.4 + 2.2 * B.coreSize));
      vo.heart.scale.setScalar(BALL_R * 0.9);
      vo.core.visible = B.core > 0;
      vo.core.material.color.copy(col).lerp(this._white, 0.2).multiplyScalar(B.core);
      vo.heart.visible = B.heart > 0;
      vo.heart.material.color.copy(col).lerp(this._white, 0.7).multiplyScalar(B.heart);
      const u = vo.shell.material.uniforms;
      u.uColor.value.copy(col);
      u.uSkyA.value.set(C.skyBottom).multiplyScalar(2);
      u.uSkyB.value.set(C.skyTop).multiplyScalar(3);
      u.uTint.value = B.tint; u.uFres.value = B.fresnel; u.uSpec.value = B.spec; u.uSharp.value = B.sharp; u.uFrost.value = B.frost;
      u.uIri.value = B.iri; u.uIriSpeed.value = B.iriSpeed; u.uRim.value = B.rim; u.uAlpha.value = B.alpha; u.uCaus.value = B.caustic; u.uShell.value = B.shell;
      vo.shell.visible = B.shell > 0;
      vo.halo.material.color.copy(col).multiplyScalar(B.halo);
      vo.glint.material.color.copy(col).lerp(this._white, 0.6);
      const hex = col.getHexString();
      if (vo.washHex !== hex) { // 换了声部颜色才重新生成水彩贴图
        vo.washHex = hex;
        for (const t of vo.washTex || []) t.dispose();
        vo.washTex = [watercolorTexture(col, vo.vi * 7 + 3), watercolorTexture(col, vo.vi * 7 + 5), watercolorTexture(col, vo.vi * 7 + 1, 'bloom')];
        vo.wash.material.map = vo.washTex[0]; vo.wash2.material.map = vo.washTex[1];
        vo.wash.material.needsUpdate = vo.wash2.material.needsUpdate = true;
      }
      const wc = B.watercolor ?? 0;
      const poolMap = wc > 0.01 ? vo.washTex[2] : this.tex.radial; // 水彩模式：落点像颜料在纸上晕开
      if (vo.pool.material.map !== poolMap) { vo.pool.material.map = poolMap; vo.pool.material.needsUpdate = true; }
      vo.pool.material.color.copy(wc > 0.01 ? this._white : col).multiplyScalar(wc > 0.01 ? 0.3 + 0.35 * Math.min(1, wc) : 0.9);
      vo.light.color.copy(col);
      const tu = vo.trail.mesh.material.uniforms;
      tu.uColor.value.copy(col); tu.uFade.value = L.trail.fade; tu.uCore.value = L.trail.core; tu.uShimmer.value = L.trail.shimmer;
    }
  }

  /* ---------- 渲染某一时刻（纯函数式：同一个 t + 同一份 Look 总是得到同一帧） ---------- */
  render(t, { noComposer = false } = {}) {
    const S = this.score;
    if (!S || !this.path) { this.composer.render(); return; }
    this._syncLook();
    const L = this.look, M = L.motion, C = L.camera, B = L.ball, TR = L.trail, LD = L.landing, K = L.sky, path = this.path;
    const m = t - this.audioLead; // 音乐时间
    const tmp = this._tmp, tmp2 = this._tmp2;
    const T = this._T, Sv = this._S, N = this._N, Mx = this._m4, c = this._c, w = this._w;
    const firstT = Math.min(...S.voices.map((v) => v.events[0].t));
    const visIn = smoothstep(firstT - 1.3, firstT - 0.3, m);
    const visOut = 1 - smoothstep(S.duration + 0.6, S.duration + 2.2, m);
    const vis = visIn * visOut;
    const R = BALL_R * B.size;

    /* ---- 镜头：对小球轨迹做高斯时间平滑；正在长时间休止 / 已演奏完的声部降低权重 ---- */
    let sx = 0, sy = 0, sw = 0;
    for (let k = -12; k <= 12; k++) {
      const wt = Math.exp(-(k * k) / 50); // σ ≈ 0.9s 的高斯窗，镜头如滑轨般平稳
      const tt = m + k * 0.18 + C.lookAhead;
      for (const vo of this.voiceObjs) {
        const E = vo.voice.events, i = findIndex(E, tt);
        const gap = Math.min(i >= 0 ? tt - E[i].t : Infinity, i + 1 < E.length ? E[i + 1].t - tt : Infinity);
        const act = 0.04 + Math.exp(-Math.max(0, gap - 0.6) / 1.2);
        voicePos(E, tt, M, 0, tmp);
        sx += tmp.x * wt * act; sy += tmp.y * wt * act; sw += wt * act;
      }
    }
    const tx = sx / sw, ty = sy / sw;
    this._tx = tx;
    const inS = smoothstep(0, L.timing?.intro ?? 2.4, t);             // 开场：从高处摇臂降下（与音乐同时进行）
    const outS = smoothstep(S.duration + 0.3, S.duration + TAIL, m);  // 结尾：缓缓升起拉远
    const crane = L.timing?.crane ?? 0.4; // 开场摇臂幅度（音乐一开始就在播，幅度小一些画面更稳，纸面标题也更好读）
    // 镜头变化：大部分时间是预设的侧面视角，偶尔（约每 57 秒一次、持续十几秒）缓缓转到小球身后"顺着纸带往前看"，
    // 其间叠加很慢的俯仰 / 远近呼吸。全部是音乐时间的平滑函数：预览与导出一致，也不会突然甩镜头
    const V = (C.vary ?? 0) * inS * (1 - outS), TAU = 2 * Math.PI;
    const fwd = smoothstep(0.5, 0.95, 0.5 + 0.5 * Math.sin((TAU * m) / 57 - 1.2));
    const dAzim = V * (36 * fwd + 7 * Math.sin((TAU * m) / 37 + 2.1));
    const dElev = V * (5 * Math.sin((TAU * m) / 43 + 0.4) - 6 * fwd);
    const dDist = 1 + V * (0.08 * Math.sin((TAU * m) / 31 + 1.7) - 0.06 * fwd);
    const d = C.dist * dDist * (1 + 0.9 * crane * (1 - inS) + 0.9 * outS);
    const e = THREE.MathUtils.degToRad(Math.min(80, Math.max(6, C.elev + dElev + 30 * crane * (1 - inS) + 22 * outS)));
    const a = THREE.MathUtils.degToRad(Math.min(85, C.azim + dAzim + (C.swing ? C.swing * Math.sin((2 * Math.PI * m) / C.period) : 0)));
    const ox = Math.sin(a) * Math.cos(e) * d, oy = Math.cos(a) * Math.cos(e) * d, oz = Math.sin(e) * d;
    if (this.camera.fov !== C.fov) { this.camera.fov = C.fov; this.camera.updateProjectionMatrix(); }
    path.warp(tx - ox, ty - oy, oz, this.camera.position);
    const target = path.warp(tx, ty, 0, this._target);
    path.frame(tx - ox * 0.5, T, Sv, N);
    this.camera.up.copy(N);
    this.camera.lookAt(target);
    this.camera.rotateZ(THREE.MathUtils.degToRad(C.roll));
    this.camera.updateMatrixWorld();
    this._autoFrame(m, M, BALL_R * B.size, (C.autoFrame ?? 1) * inS * (1 - outS), C);
    this.renderer.toneMappingExposure = L.post.exposure * smoothstep(0, L.timing?.fadeIn ?? 0.3, t) * (1 - smoothstep((this.endAt ?? this.total) - (this.endFade ?? 1.4), this.endAt ?? this.total, t)); // 结尾（或录制终点）淡出
    const camPos = this.camera.position;
    if (noComposer) return;

    /* ---- 天空跟随相机，朝向跟随平滑后的路径 ---- */
    this.sky.position.copy(camPos);
    this._smoothFrame(tx, this.sky.quaternion);
    this.sky.updateMatrixWorld();
    this.moonDir.copy(this.moonLocal).applyQuaternion(this.sky.quaternion);
    this.skyDome.material.uniforms.uMoonDir.value.copy(this.moonLocal);
    this.skyDome.material.uniforms.uTime.value = t;
    this.stars.material.uniforms.uTime.value = t;
    this.stars.material.uniforms.uScale.value = this.pxH / 1080;
    const md = this.moonDir;
    this.moon.position.copy(this.moonLocal).multiplyScalar(80);
    this.moon.scale.setScalar(9);
    this.moonHalo.position.copy(this.moonLocal).multiplyScalar(82);
    this.moonHalo.scale.setScalar(34);
    this.moonLight.position.copy(target).addScaledVector(md, 10);
    this.moonLight.target.position.copy(target);
    this.moonLight.intensity = K.moon ? 0.5 : 0;
    const sp = this._v2.copy(camPos).addScaledVector(md, 80).project(this.camera);
    const onScreen = K.moon && sp.z < 1 ? smoothstep(1.35, 0.85, Math.max(Math.abs(sp.x), Math.abs(sp.y))) : 0;
    this.shafts.uniforms.uSun.value.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5);
    this.shafts.uniforms.uStrength.value = 0.9 * onScreen;
    this._meteors(t);
    // 主题远景
    const BD = L.backdrop, piece = this.pieceBackdrop;
    const th = (BD.theme === 'auto' ? piece.theme : BD.theme) || 'none';
    this.backdrop.setTheme(th);
    // 情绪时间线：固定情绪 > 曲目自己的时间线（主题与曲目设定一致时）> 主题的情绪剧本
    const sk = `${th}|${BD.mood}|${S.duration}`;
    if (sk !== this._sceneKey) {
      this._sceneKey = sk;
      this.backdrop.setScenes(BD.mood && BD.mood !== 'auto' ? [{ t: -1e9, mood: BD.mood }]
        : th === piece.theme && piece.scenes.length ? piece.scenes : storyScenes(th, S.duration));
    }
    const pulse = this.voiceObjs.map((vo) => { const E = vo.voice.events, i = findIndex(E, m); return i >= 0 ? Math.exp(-(m - E[i].t) * 5) : 0; });
    this.backdrop.update(this.camera, { t, m, tx, look: L, colors: L.colors, base: this.pieceBackdrop.base, lead: this.audioLead, exporting: !!window.__exporting, pulse });

    /* ---- 小球 + 灯光 + 拖尾 ---- */
    const trailLen = TR.length;
    const keyDir = this._key.copy(N).multiplyScalar(1.2).add(T).addScaledVector(Sv, -0.6).normalize();
    for (const vo of this.voiceObjs) {
      const E = vo.voice.events;
      voicePos(E, m, M, 1, tmp);
      const z = tmp.z + R;
      path.warp(tmp.x, tmp.y, z, vo.group.position);
      path.frame(tmp.x, T, Sv, N);
      Mx.makeBasis(T, Sv, N);
      vo.group.quaternion.setFromRotationMatrix(Mx);
      const li = findIndex(E, m);
      const age = li >= 0 ? m - E[li].t : 1e9;
      const pulse = Math.exp(-age * 6); // 落地瞬间脉冲
      // 落地挤压回弹（阻尼振荡），空中沿运动方向轻微拉伸
      const sq = M.squash * Math.exp(-age * 14) * Math.cos(age * 38) * (li >= 0 ? 1 : 0);
      const stretch = M.squash * 0.35 * Math.sin(Math.PI * tmp.u) * (tmp.flight > 0 ? 1 : 0);
      vo.group.scale.set((1 + sq * 0.6 - stretch * 0.3) * vis, (1 + sq * 0.6 - stretch * 0.3) * vis, (1 - sq + stretch) * vis);
      vo.group.visible = vis > 0.001;
      if (M.roll) vo.roller.rotation.set(tmp.y / R * 0.5, tmp.x / R * 0.5, 0);
      vo.roller.scale.setScalar(B.size);
      vo.fx.position.copy(vo.group.position);
      vo.halo.scale.setScalar(0.26 * B.size * vis * (1 + 0.5 * pulse));
      vo.glint.scale.setScalar(0.2 * B.size * vis * (0.45 + 1.2 * pulse) * (B.glint > 0 ? 1 : 0));
      vo.glint.material.rotation = t * 0.35 + vo.vi * 0.7 + pulse * 0.4;
      vo.glint.material.opacity = Math.min(1, B.glint * (0.35 + 0.65 * pulse));
      const wc = B.watercolor ?? 0;
      vo.wash.visible = vo.wash2.visible = wc > 0.01 && vis > 0.001;
      if (vo.wash.visible) {
        const breathe = 1 + 0.04 * Math.sin(t * 0.9 + vo.vi * 2);
        vo.wash.scale.setScalar(0.34 * B.size * vis * breathe * (1 + 0.25 * pulse));
        vo.wash2.scale.setScalar(0.21 * B.size * vis * (1 + 0.4 * pulse));
        vo.wash.material.rotation = t * 0.07 + vo.vi * 1.9;
        vo.wash2.material.rotation = -t * 0.11 + vo.vi;
        vo.wash.material.opacity = Math.min(1, wc * (0.55 + 0.5 * pulse));
        vo.wash2.material.opacity = Math.min(1, wc * (0.45 + 0.55 * pulse));
      }
      const u = vo.shell.material.uniforms;
      u.uKeyDir.value.copy(keyDir);
      u.uPulse.value = pulse;
      u.uTime.value = t;
      // 纸面光斑：球越低越亮
      path.warp(tmp.x, tmp.y, 0.004, vo.pool.position);
      vo.pool.quaternion.copy(vo.group.quaternion);
      const near = Math.exp(-tmp.z * 6);
      vo.pool.scale.setScalar((0.55 + 0.6 * (1 - near) + 0.5 * pulse) * vis * B.size);
      vo.pool.material.opacity = (0.25 + 0.55 * near + 0.5 * pulse) * vis * LD.pool;
      path.warp(tmp.x, tmp.y, z + 0.3, vo.light.position);
      vo.light.intensity = 0.45 * LD.light * vis * (1 + 0.6 * pulse);

      // 光带拖尾
      const tr = vo.trail;
      tr.mesh.visible = trailLen > 0.001 && vis > 0.01 && TR.opacity > 0;
      if (tr.mesh.visible) {
        for (let k = 0; k <= tr.n; k++) {
          voicePos(E, m - (k / tr.n) * trailLen, M, 1, tmp2);
          path.warp(tmp2.x, tmp2.y, tmp2.z + R, tr.pts[k]);
        }
        const w0 = R * 0.9 * TR.width, head = tr.pts[0];
        // 头部在球体内的部分收细淡出，避免光带"插进"玻璃球
        this._updateStrip(tr, (q, p) => w0 * (0.2 + 0.8 * (1 - q) ** 0.8) * smoothstep(R * 0.5, R * 1.8, p.distanceTo(head)));
        tr.mesh.material.uniforms.uOpacity.value = vis * TR.opacity;
        tr.mesh.material.uniforms.uTime.value = t;
      }
    }

    /* ---- 常亮光环（已演奏的符头） ---- */
    const nh = Math.max(0, findIndex(this.heads, m) + 1);
    for (let i = 0; i < nh; i++) {
      const h = this.heads[i], dt = m - h.t;
      const pop = Math.exp(-dt * 9) * LD.ringPop;
      const inten = LD.ring + (1.6 * LD.ringPop - LD.ring) * Math.exp(-dt * 3) * (LD.ringPop > 0 ? 1 : 0);
      const s = 1 + 0.9 * pop;
      path.frame(h.x, T, Sv, N);
      path.warp(h.x, h.y, 0.003, w);
      Mx.makeBasis(T.multiplyScalar(1.15 * s), Sv.multiplyScalar(0.95 * s), N);
      Mx.setPosition(w);
      this.rings.setMatrixAt(i, Mx);
      this.rings.setColorAt(i, c.copy(this.voiceColors[h.vi % 4]).lerp(this._white, 0.2).multiplyScalar(Math.max(0, inten) * visOut * L.paper.lightUp));
    }
    this.rings.count = nh;
    this.rings.instanceMatrix.needsUpdate = true;
    if (this.rings.instanceColor) this.rings.instanceColor.needsUpdate = true;

    /* ---- 落点：闪光 / 涟漪 / 空间波纹 ---- */
    const life = Math.max(FLASH_LIFE, RIPPLE_LIFE * LD.rippleSize + 0.12 * LD.rippleCount, SHOCK_LIFE * LD.shockSize);
    const i1 = findIndex(this.hits, m);
    let nf = 0, nr = 0, ns = 0;
    for (let i = i1; i >= 0 && m - this.hits[i].t < life; i--) {
      const h = this.hits[i], dt = m - h.t, col = this.voiceColors[h.vi % 4];
      path.frame(h.x, T, Sv, N);
      const t0 = T.clone(), s0 = Sv.clone();
      // 闪光
      if (LD.flash > 0 && dt < FLASH_LIFE && nf < MAX_FX) {
        const u = dt / FLASH_LIFE, s = 0.6 + 1.6 * easeOutQuad(u);
        path.warp(h.x, h.y, 0.005, w);
        Mx.makeBasis(T.copy(t0).multiplyScalar(s), Sv.copy(s0).multiplyScalar(s), N);
        Mx.setPosition(w);
        this.flashes.setMatrixAt(nf, Mx);
        this.flashes.setColorAt(nf++, c.copy(col).lerp(this._white, 0.3).multiplyScalar(LD.flash * (1 - u) ** 2));
      }
      // 涟漪：多圈错开、外扩减速、逐渐变淡
      if (LD.ripple > 0) {
        const L1 = RIPPLE_LIFE * LD.rippleSize;
        for (let k = 0; k < LD.rippleCount && nr < MAX_FX; k++) {
          const dk = dt - k * 0.13;
          if (dk < 0 || dk > L1) continue;
          const u = dk / L1, s = (0.4 + 3.2 * easeOutCubic(u)) * LD.rippleSize;
          path.warp(h.x, h.y, 0.002 + k * 0.0005, w);
          Mx.makeBasis(T.copy(t0).multiplyScalar(s * 1.1), Sv.copy(s0).multiplyScalar(s), N);
          Mx.setPosition(w);
          this.ripples.setMatrixAt(nr, Mx);
          const fade = (1 - u) ** 1.7 * smoothstep(0, 0.06, u) * (1 - k * 0.22);
          this.ripples.setColorAt(nr++, c.copy(col).lerp(this._white, 0.25).multiplyScalar(LD.ripple * 1.3 * fade));
        }
      }
      // 空间波纹：半透明光罩向上、向外扩散
      const L2 = SHOCK_LIFE * LD.shockSize;
      if (LD.shock > 0 && dt < L2 && ns < MAX_FX) {
        const u = dt / L2, r = (0.04 + 0.32 * easeOutCubic(u)) * LD.shockSize;
        path.warp(h.x, h.y, 0, w);
        Mx.makeBasis(T.copy(t0).multiplyScalar(r), Sv.copy(s0).multiplyScalar(r), N.multiplyScalar(r * 0.55));
        Mx.setPosition(w);
        this.shocks.setMatrixAt(ns, Mx);
        this.shocks.setColorAt(ns++, c.copy(col).lerp(this._white, 0.35).multiplyScalar(LD.shock * 0.5 * (1 - u) ** 2 * smoothstep(0, 0.08, u)));
      }
    }
    for (const [mesh, n] of [[this.flashes, nf], [this.ripples, nr], [this.shocks, ns]]) {
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }

    /* ---- 星屑：落地迸发 + 拖尾洒落的星尘 ---- */
    const sg = this.sparks.geometry, pa = sg.attributes.position.array, ca = sg.attributes.color.array, za = sg.attributes.aSize.array;
    let np = 0;
    const put = (x, y, z, col, b, size) => {
      if (np >= MAX_SPARKS) return;
      path.warp(x, y, z, w);
      pa[np * 3] = w.x; pa[np * 3 + 1] = w.y; pa[np * 3 + 2] = w.z;
      ca[np * 3] = col.r * b; ca[np * 3 + 1] = col.g * b; ca[np * 3 + 2] = col.b * b;
      za[np] = size;
      np++;
    };
    for (const vo of this.voiceObjs) {
      const E = vo.voice.events;
      if (LD.sparks > 0) {
        const j1 = findIndex(E, m);
        for (let i = Math.max(0, findIndex(E, m - PARTICLE_LIFE) + 1); i <= j1 && i >= 0; i++) {
          const ev = E[i], dt = m - ev.t;
          const fade = (1 - dt / PARTICLE_LIFE) ** 2;
          for (let j = 0; j < LD.sparks; j++) {
            const seed = vo.vi * 100003 + i * 131 + j;
            const ang = hash(seed) * Math.PI * 2, spd = 0.15 + 0.5 * hash(seed + 1), up = 0.4 + 0.9 * hash(seed + 2);
            const drag = (1 - Math.exp(-dt * 2.5)) / 2.5; // 空气阻力：先快后慢
            const tw = 0.6 + 0.4 * Math.sin(dt * (18 + 20 * hash(seed + 4)) + seed);
            put(ev.x + Math.cos(ang) * spd * drag, ev.y + Math.sin(ang) * spd * drag, Math.max(0.004, 0.03 + up * drag - 0.25 * dt * dt),
              hash(seed + 5) < 0.35 ? this._white : vo.color, fade * (1.1 + hash(seed + 3)) * tw, 0.016 + 0.02 * hash(seed + 6));
          }
        }
      }
      // 拖尾星尘：沿运动轨迹按固定时间网格洒落，缓慢飘散、闪烁、熄灭
      if (vis > 0.01 && TR.dust > 0) {
        const n1 = Math.floor(m * DUST_RATE), n0 = Math.ceil((m - DUST_LIFE) * DUST_RATE);
        for (let n = n0; n <= n1; n++) {
          const te = n / DUST_RATE, age = m - te;
          if (age < 0) continue;
          voicePos(E, te, M, 1, tmp);
          voicePos(E, te - 0.03, M, 1, tmp2);
          const spd = Math.hypot(tmp.x - tmp2.x, tmp.y - tmp2.y, tmp.z - tmp2.z) / 0.03;
          const moving = smoothstep(0.15, 1.2, spd);
          if (moving < 0.02) continue;
          const seed = vo.vi * 7919 + n * 13;
          const ang = hash(seed) * Math.PI * 2, r = 0.05 * hash(seed + 1);
          const lf = 1 - age / DUST_LIFE;
          const tw = 0.5 + 0.5 * Math.sin(age * (10 + 16 * hash(seed + 2)) + hash(seed + 3) * 6.28);
          put(tmp.x + Math.cos(ang) * r * (0.4 + age), tmp.y + Math.sin(ang) * r * (0.4 + age), tmp.z + R + (hash(seed + 4) - 0.5) * 0.04 - 0.05 * age,
            hash(seed + 5) < 0.4 ? this._white : vo.color, TR.dust * moving * lf ** 1.5 * smoothstep(0, 0.15, age) * tw * vis * 1.6, 0.01 + 0.016 * hash(seed + 6));
        }
      }
    }
    sg.attributes.position.needsUpdate = true;
    sg.attributes.color.needsUpdate = true;
    sg.attributes.aSize.needsUpdate = true;
    sg.setDrawRange(0, np);

    /* ---- 漂浮微尘：在镜头附近的谱面空间里循环 ---- */
    this.motes.visible = K.motes > 0;
    if (this.motes.visible) {
      const g = this.motes.geometry, mp = g.attributes.position.array, mc = g.attributes.color.array, ms = g.attributes.aSize.array;
      const c0 = this.voiceColors[0], c1 = this.voiceColors[1];
      const span = 14, H = this._sheetSize.H;
      for (let i = 0; i < N_MOTES; i++) {
        const s1 = hash(i * 7 + 1), s2 = hash(i * 7 + 2), s3 = hash(i * 7 + 3), ph = hash(i * 7 + 4) * 6.283, f = 0.6 + hash(i * 7 + 5) * 1.8;
        let x = s1 * span + 0.05 * t * f;
        x = tx - span / 2 + (((x - (tx - span / 2)) % span) + span) % span;
        const y = 1.2 - s2 * (H + 2.4) + 0.1 * Math.cos(t * 0.11 * f + ph * 1.3);
        const zz = -0.6 + s3 ** 1.3 * 2.2 + 0.08 * Math.sin(t * 0.17 * f + ph * 0.7);
        path.warp(x, y, zz, w);
        mp[i * 3] = w.x; mp[i * 3 + 1] = w.y; mp[i * 3 + 2] = w.z;
        const edgeFade = Math.min(1, Math.min(x - (tx - span / 2), tx + span / 2 - x) / 2);
        const tw = K.motes * edgeFade * (0.2 + 0.8 * (0.5 + 0.5 * Math.sin(t * f * 1.3 + ph)) ** 3);
        const tint = hash(i * 7 + 6), tc = tint < 0.35 ? c0 : tint < 0.6 ? c1 : this._white;
        mc[i * 3] = tc.r * tw; mc[i * 3 + 1] = tc.g * tw; mc[i * 3 + 2] = tc.b * tw;
        ms[i] = 0.012 + 0.03 * hash(i * 7 + 8) ** 2;
      }
      g.attributes.position.needsUpdate = true;
      g.attributes.color.needsUpdate = true;
      g.attributes.aSize.needsUpdate = true;
    }

    /* ---- 月光亮片：沿月光方向缓缓飘落（世界空间，围绕镜头循环） ---- */
    this.glitter.visible = K.glitter > 0;
    if (this.glitter.visible) {
      const g = this.glitter.geometry, gp = g.attributes.position.array, gc = g.attributes.color.array, gs = g.attributes.aSize.array;
      const box = 9, mc = this._c.set(L.colors.moon);
      const wrap = (v, c0) => c0 - box / 2 + ((((v - (c0 - box / 2)) % box) + box) % box);
      for (let i = 0; i < N_GLITTER; i++) {
        const f = 0.5 + hash(i * 5 + 4);
        const X = wrap((hash(i * 5 + 1) - 0.5) * box - md.x * t * 0.12 * f, camPos.x);
        const Y = wrap((hash(i * 5 + 2) - 0.5) * box - md.y * t * 0.12 * f, camPos.y);
        const Z = wrap((hash(i * 5 + 3) - 0.5) * box - md.z * t * 0.12 * f, camPos.z);
        gp[i * 3] = X; gp[i * 3 + 1] = Y; gp[i * 3 + 2] = Z;
        const dist = Math.hypot(X - camPos.x, Y - camPos.y, Z - camPos.z);
        const fade = smoothstep(0.5, 1.4, dist) * (1 - smoothstep(box * 0.3, box * 0.5, dist));
        const tw = (0.5 + 0.5 * Math.sin(t * (2 + 5 * hash(i * 5 + 6)) + i)) ** 4;
        const b = K.glitter * fade * (0.15 + 1.6 * tw);
        gc[i * 3] = mc.r * b; gc[i * 3 + 1] = mc.g * b; gc[i * 3 + 2] = mc.b * b;
        gs[i] = 0.012 + 0.012 * hash(i * 5 + 7);
      }
      g.attributes.position.needsUpdate = true;
      g.attributes.color.needsUpdate = true;
      g.attributes.aSize.needsUpdate = true;
    }

    const pxScale = this.pxH / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
    for (const p of [this.sparks, this.motes, this.glitter]) p.material.uniforms.uScale.value = pxScale;

    /* ---- 后期 ---- */
    const aperture = L.post.dof * 0.003;
    this.bokeh.enabled = aperture > 0.00001;
    this.bokeh.uniforms.focus.value = camPos.distanceTo(target);
    this.bokeh.uniforms.aperture.value = aperture;

    this._updatePaperTitle(t);
    this.composer.render();
    // 屏幕叠加层（标题 / 字幕）
    if (this._updateHud(t)) {
      this.renderer.autoClear = false;
      this.renderer.render(this.hud, this.hudCam);
      this.renderer.autoClear = true;
    }
  }

  /** 以当前镜头测量 mm 时刻前后小球群在画面上的加权中心与半宽（NDC）；amt 为可信度 0~1 */
  _frameMeasure(mm, M, R) {
    const cam = this.camera, path = this.path, tmp = this._tmp, w = this._w;
    let sw = 0, sx = 0, sy = 0, wact = 0, wsum0 = 0;
    const pts = [];
    for (const vo of this.voiceObjs) {
      const E = vo.voice.events;
      for (let k = -3; k <= 6; k++) { // 过去 0.3 秒 + 未来 0.6 秒（更关心小球要去哪儿）
        const tt = mm + k * 0.1, wk = Math.exp(-(k * k) / 14);
        const i = findIndex(E, tt);
        const gap = Math.min(i >= 0 ? tt - E[i].t : Infinity, i + 1 < E.length ? E[i + 1].t - tt : Infinity);
        const act = smoothstep(0.15, 0.6, Math.exp(-Math.max(0, gap - 0.6) / 1.2)) ** 2; // 长时间休止的声部不强求入画
        wsum0 += wk;
        if (act <= 1e-4) continue;
        voicePos(E, tt, M, 1, tmp);
        path.warp(tmp.x, tmp.y, tmp.z + R, w);
        const depth = -this._v.copy(w).applyMatrix4(cam.matrixWorldInverse).z;
        const wd = smoothstep(0.3, 2.5, depth);
        if (wd <= 0) continue;
        w.project(cam);
        // 权重只取决于音乐时间（活跃度）与深度，不取决于它在画面里的位置 —— 否则会形成"越出画越被忽略"的突变；
        // 画面外很远的点用截断限制其影响，活跃度随时间平滑衰减时，构图也随之平滑回收
        const wt = act * wk * wd;
        wact += act * wk;
        if (wt <= 1e-5) continue;
        const x = Math.max(-1.6, Math.min(1.6, w.x)), y = Math.max(-1.6, Math.min(1.6, w.y));
        pts.push([x, y, wt]);
        sw += wt; sx += x * wt; sy += y * wt;
      }
    }
    if (sw <= 1e-6) return { amt: 0 };
    const cx = sx / sw, cy = sy / sw;
    let vx = 0, vy = 0;
    for (const [x, y, wt] of pts) { vx += (x - cx) ** 2 * wt; vy += (y - cy) ** 2 * wt; }
    // 可信度：活跃声部占比 × 可用采样占比（都连续变化）
    const amt = Math.min(1, (2 * wact) / (wsum0 || 1)) * smoothstep(0.05, 0.5, sw / (wact || 1));
    return { amt, cx, cy, hx: Math.sqrt(vx / sw) * 1.9 + 0.06, hy: Math.sqrt(vy / sw) * 1.9 + 0.06 };
  }

  /**
   * 自动构图：检查小球在当前时刻前后 ±0.8 秒内在画面上的位置，
   * 让它们落在安全区内（必要时平移 + 拉远），并把小球整体放在画面略偏左下，给前方的音符留出空间。
   * 只依赖时间 t，预览与逐帧导出完全一致；竖屏等窄画幅尤其需要。
   */
  _autoFrame(m, M, R, amount, C) {
    if (amount <= 0.001 || !this.voiceObjs.length) return;
    const cam = this.camera, target = this._target;
    // 在 m 附近多个时刻测量"小球群在画面中的范围"，再做时间上的高斯平均 → 修正量平滑变化，不会甩镜头
    let W = 0, cx = 0, cy = 0, hx = 0, hy = 0, amt = 0;
    for (let j = -8; j <= 8; j++) { // ±1.2 秒、σ≈0.6 秒的高斯平均
      const g = Math.exp(-(j * j) / 32);
      const r = this._frameMeasure(m + j * 0.15, M, R);
      amt += g * r.amt;
      W += g;
      if (r.amt <= 1e-4) continue;
      cx += g * r.amt * r.cx; cy += g * r.amt * r.cy; hx += g * r.amt * r.hx; hy += g * r.amt * r.hy;
    }
    const wa = amt;
    amt /= W;
    if (wa <= 1e-4 || amt <= 1e-4) return;
    cx /= wa; cy /= wa; hx /= wa; hy /= wa;
    amount *= amt;
    const x0 = cx - hx, x1 = cx + hx, y0 = cy - hy, y1 = cy + hy;
    const safeX = C.frameSafe ?? 0.68, safeY = (C.frameSafe ?? 0.68) * 0.9;
    const wantX = C.frameX ?? -0.12, wantY = C.frameY ?? -0.08; // 小球群的理想中心（略偏左，前方留白；高度可调）
    const clampN = (v) => Math.max(-1.2, Math.min(1.2, v));
    const shiftX = clampN((x0 + x1) / 2 - wantX) * amount, shiftY = clampN((y0 + y1) / 2 - wantY) * amount;
    const smax = (a, b, k = 0.15) => (a + b + Math.sqrt((a - b) ** 2 + k * k)) / 2; // 平滑的 max，避免镜头在临界处急停
    const zr = smax(smax((x1 - x0) / (2 * safeX), (y1 - y0) / (2 * safeY)), 1) - 0.075;
    const zoom = 1 + 0.4 * Math.tanh((zr - 1) / 0.4) * amount; // 软上限：最多拉远约 40%
    // NDC 偏移 → 目标深度处的世界位移
    const dist = cam.position.distanceTo(target);
    const hh = dist * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), hw = hh * cam.aspect;
    const right = this._v.setFromMatrixColumn(cam.matrixWorld, 0), up = this._v2.setFromMatrixColumn(cam.matrixWorld, 1);
    const shift = this._v3.copy(right).multiplyScalar(shiftX * hw).addScaledVector(up, shiftY * hh);
    target.add(shift);
    cam.position.add(shift);
    cam.position.sub(target).multiplyScalar(zoom).add(target);
    const upv = cam.up.clone();
    cam.lookAt(target);
    cam.up.copy(upv);
    cam.rotateZ(THREE.MathUtils.degToRad(C.roll));
    cam.updateMatrixWorld();
  }

  /** 流星：每隔几秒从画面上方划过（相对镜头的方向，确保在画面里） */
  _meteors(t) {
    const on0 = this.look.sky.meteors;
    if (!on0) { this.meteors.forEach((st) => (st.mesh.visible = false)); return; }
    const cam = this.camera;
    const f = cam.getWorldDirection(this._v).clone();
    const right = this._v2.crossVectors(f, cam.up).normalize().clone();
    const up = this._v3.crossVectors(right, f).normalize().clone();
    const inv = this.sky.quaternion.clone().invert(); // 流星挂在天空组里，需要转回天空的局部坐标
    const period = 6.5, life = 1.1;
    this.meteors.forEach((st, j) => {
      const k = Math.floor((t - j * 2.3) / period), t0 = k * period + j * 2.3, age = t - t0;
      const seed = k * 17 + j * 101;
      const on = k >= 0 && age < life && hash(seed + 9) < 0.8;
      st.mesh.visible = on;
      if (!on) return;
      const sx = -0.9 + 1.8 * hash(seed), sy = 0.25 + 0.3 * hash(seed + 1);
      const dirx = -0.55 - 0.3 * hash(seed + 2), diry = -0.35 - 0.2 * hash(seed + 3);
      const fade = Math.sin(Math.PI * Math.min(1, age / life));
      for (let i = 0; i <= st.n; i++) {
        const tt = Math.max(0, age - i * 0.012);
        const x = sx + dirx * tt * 0.9, y = sy + diry * tt * 0.9;
        st.pts[i].copy(f).addScaledVector(right, x * 0.6).addScaledVector(up, y * 0.38).normalize().applyQuaternion(inv).multiplyScalar(70);
      }
      this._updateStrip(st, (u) => 0.12 * (1 - u), this._origin);
      const mu = st.mesh.material.uniforms;
      mu.uColor.value.set(this.look.colors.moon);
      mu.uFade.value = 1.2;
      mu.uOpacity.value = fade * 1.0;
      mu.uTime.value = t;
    });
  }
}
