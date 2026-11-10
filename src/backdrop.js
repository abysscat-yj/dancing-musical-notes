// 主题画面（远景层）：业界常用的 2.5D 视差剪影分层 + 氛围光 + 粒子 + 媒体图层（剧照 / 视频，统一调色）
// 所有层挂在镜头上（像电影里的"远景合成板"），随曲谱前进按不同速度视差滚动，任何空间路径下都稳定。
// 画面随"场景时间线"（meta.scenes）变化：如前奏暮色 → 派对段落灯光更暖、散景光斑出现。
import * as THREE from 'three';
import { smoothstep, hash } from './motion.js';

import { BACKDROP_THEMES, MOODS, TW, mkCanvas } from './themes.js';
export { BACKDROP_THEMES, MOODS };

const DOT_MODES = ['snow', 'fireflies', 'fireworks'], SHAPE_MODES = ['petals', 'leaves', 'rain', 'lanterns'];
const FIREWORK_COLORS = ['#ffd27a', '#ff7a8a', '#8ad8ff', '#c49aff', '#fff4e0', '#ff9a4a', '#9affc0'].map((x) => new THREE.Color(x));
const SHAPE_COLORS = {
  petals: ['#ffc3d8', '#ffb0cb', '#ffe1ec', '#f7a6c6', '#fff0f5'],
  leaves: ['#ff8c3a', '#e8552e', '#ffb347', '#d9442a', '#ffcf6a'],
  rain: ['#cfdcff', '#b8c8f0', '#e0e8ff'],
  lanterns: ['#ffb060', '#ffc070', '#ff9a50'],
};

function tex(c, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  return t;
}

/** 飘雪 / 萤火用的柔和小光点 */
function dotTexture() {
  const S = 64, c = mkCanvas(S, S), g = c.getContext('2d');
  const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.3, 'rgba(255,255,255,0.55)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, S, S);
  return tex(c, false);
}

/** 形状粒子贴图：花瓣 / 落叶（同一张，靠颜色区分）、雨丝、孔明灯 */
function shapeTextures() {
  const S = 128, m = S / 2;
  const petal = mkCanvas(S, S), g1 = petal.getContext('2d');
  g1.filter = 'blur(1.2px)';
  const grd = g1.createRadialGradient(m, m * 0.9, 2, m, m, m * 0.8);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.7, 'rgba(255,255,255,0.85)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g1.fillStyle = grd;
  g1.beginPath(); g1.moveTo(m, S * 0.1); g1.bezierCurveTo(S * 0.95, S * 0.3, S * 0.8, S * 0.85, m, S * 0.92); g1.bezierCurveTo(S * 0.2, S * 0.85, S * 0.05, S * 0.3, m, S * 0.1); g1.fill();
  const rain = mkCanvas(16, S), g2 = rain.getContext('2d');
  const rg = g2.createLinearGradient(0, 0, 0, S); rg.addColorStop(0, 'rgba(255,255,255,0)'); rg.addColorStop(0.75, 'rgba(255,255,255,0.9)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
  g2.fillStyle = rg; g2.fillRect(6, 0, 4, S);
  const lan = mkCanvas(S, S), g3 = lan.getContext('2d');
  let lg = g3.createRadialGradient(m, m, 0, m, m, m);
  lg.addColorStop(0, 'rgba(255,255,255,0.55)'); lg.addColorStop(0.35, 'rgba(255,255,255,0.18)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
  g3.fillStyle = lg; g3.fillRect(0, 0, S, S);
  lg = g3.createLinearGradient(0, m - 22, 0, m + 22); lg.addColorStop(0, 'rgba(255,255,255,0.75)'); lg.addColorStop(1, 'rgba(255,255,255,1)');
  g3.fillStyle = lg; g3.beginPath(); g3.moveTo(m - 13, m - 20); g3.lineTo(m + 13, m - 20); g3.lineTo(m + 16, m + 18); g3.quadraticCurveTo(m, m + 24, m - 16, m + 18); g3.closePath(); g3.fill();
  return { petal: tex(petal, false), rain: tex(rain, false), lantern: tex(lan, false) };
}

/** 散景光斑贴图：两种淡淡的圆形光晕（夜色里失焦的远灯） */
function bokehTextures() {
  const S = 256, c = S / 2;
  // 1. 柔焦圆斑：中间实、边缘柔和地散开
  const soft = mkCanvas(S, S), g1 = soft.getContext('2d');
  let grd = g1.createRadialGradient(c, c, 0, c, c, c);
  grd.addColorStop(0, 'rgba(255,255,255,0.6)'); grd.addColorStop(0.6, 'rgba(255,255,255,0.5)'); grd.addColorStop(0.82, 'rgba(255,255,255,0.3)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g1.fillStyle = grd; g1.fillRect(0, 0, S, S);
  // 2. 圆形光晕：内部通透，边缘只比内部略亮一点，再柔和收掉（不做色散、不做纹理）
  const disc = mkCanvas(S, S), g2 = disc.getContext('2d');
  g2.filter = 'blur(3px)';
  grd = g2.createRadialGradient(c, c, 0, c, c, c * 0.92);
  grd.addColorStop(0, 'rgba(255,255,255,0.32)'); grd.addColorStop(0.75, 'rgba(255,255,255,0.38)'); grd.addColorStop(0.93, 'rgba(255,255,255,0.55)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g2.fillStyle = grd; g2.beginPath(); g2.arc(c, c, c * 0.92, 0, Math.PI * 2); g2.fill();
  return [soft, disc].map((cv) => tex(cv, false));
}

/* ================= 着色器 ================= */
const layerMaterial = (map, winMap = null, additive = false) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, depthTest: false, fog: false,
  blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  defines: winMap ? { WINDOWS: 1 } : {},
  uniforms: {
    map: { value: map }, winMap: { value: winMap }, uScroll: { value: 0 }, uRepeat: { value: 1 }, uTime: { value: 0 },
    uOpacity: { value: 1 }, uTint: { value: new THREE.Color(1, 1, 1) }, uWin: { value: 1 }, uTwinkle: { value: 1 }, uWarm: { value: 0 }, uFade: { value: 0 },
  },
  vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D map, winMap; uniform float uScroll, uRepeat, uTime, uOpacity, uWin, uTwinkle, uWarm, uFade; uniform vec3 uTint; varying vec2 vUv;
    void main(){
      vec2 uv = vec2(vUv.x*uRepeat + uScroll, vUv.y);
      vec4 c = texture2D(map, uv);
      vec3 col = c.rgb * uTint;
      float a = c.a;
      #ifdef WINDOWS
        vec4 w = texture2D(winMap, uv);
        float ph = w.r;
        float on = step(0.1, fract(ph*13.7 + uTime*0.012*uTwinkle));          // 偶尔有灯熄灭 / 亮起
        float fl = 1.0 - 0.35*uTwinkle*(0.5 + 0.5*sin(uTime*(0.8 + ph*2.5) + ph*60.0)); // 轻微闪烁
        vec3 warm = mix(vec3(1.0, 0.72, 0.38), vec3(1.0, 0.55, 0.3), uWarm);
        vec3 wc = mix(warm, vec3(0.72, 0.86, 1.0), w.g);
        col += wc * w.a * on * fl * uWin * 1.7;
        float beacon = w.b * pow(0.5 + 0.5*sin(uTime*2.4 + ph*20.0), 12.0);
        col += vec3(1.0, 0.12, 0.08) * beacon * 4.0;
        a = max(a, clamp(w.a*on*uWin + beacon, 0.0, 1.0));
      #endif
      a *= smoothstep(0.0, uFade + 1e-4, vUv.y); // 底部渐隐，融入黑暗，不留硬边
      gl_FragColor = vec4(col, a*uOpacity);
    }`,
});

// 地平线天光：暮色渐变 + 缓慢流动的薄云
const glowMaterial = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, depthTest: false, fog: false, blending: THREE.AdditiveBlending,
  uniforms: { uTime: { value: 0 }, uLow: { value: new THREE.Color() }, uHigh: { value: new THREE.Color() }, uAmt: { value: 1 }, uH: { value: 0.3 }, uScroll: { value: 0 } },
  vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: /* glsl */`
    uniform float uTime, uAmt, uH, uScroll; uniform vec3 uLow, uHigh; varying vec2 vUv;
    float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); float a=fract(sin(dot(i,vec2(127.1,311.7)))*43758.5), b=fract(sin(dot(i+vec2(1,0),vec2(127.1,311.7)))*43758.5), c=fract(sin(dot(i+vec2(0,1),vec2(127.1,311.7)))*43758.5), d=fract(sin(dot(i+vec2(1,1),vec2(127.1,311.7)))*43758.5); return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
    void main(){
      float y = vUv.y - uH;
      float band = exp(-max(y, 0.0)*3.2) * smoothstep(-0.18, 0.02, y);
      vec3 col = mix(uLow, uHigh, smoothstep(0.0, 0.35, y));
      vec2 p = vec2(vUv.x*3.0 + uScroll*0.6 + uTime*0.004, y*9.0);
      float cl = n2(p)*0.6 + n2(p*2.1)*0.3 + n2(p*4.3)*0.1;
      float clouds = smoothstep(0.45, 0.85, cl) * exp(-pow((y - 0.12)/0.09, 2.0));
      gl_FragColor = vec4(col * (band*0.75 + clouds*0.3) * uAmt, 1.0);
    }`,
});

// 极光：几条缓慢飘动的光幕，底边清楚、向上拉出细细的光柱，绿 → 青 → 紫
const auroraMaterial = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, depthTest: false, fog: false, blending: THREE.AdditiveBlending,
  uniforms: { uTime: { value: 0 }, uAmt: { value: 0 }, uScroll: { value: 0 }, uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uC: { value: new THREE.Color() } },
  vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: /* glsl */`
    uniform float uTime, uAmt, uScroll; uniform vec3 uA, uB, uC; varying vec2 vUv;
    float h1(float x){ return fract(sin(x*127.1)*43758.5453); }
    float n1(float x){ float i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(h1(i), h1(i+1.), f); }
    float curtain(vec2 uv, float seed, float base, float amp){
      float x = uv.x*2.2 + uScroll + seed;
      float y0 = base + amp*(n1(x*1.3 + uTime*0.035 + seed*3.)*0.7 + n1(x*3.1 - uTime*0.05)*0.3 - 0.5);
      float d = uv.y - y0;
      float body = smoothstep(-0.015, 0.01, d) * exp(-max(d, 0.)*5.5);          // 底边清楚、向上渐隐
      float rays = 0.55 + 0.45*n1(x*38. + uTime*0.25 + seed*10.);                 // 细细的竖向光柱
      float fold = 0.6 + 0.4*sin(x*6.28*0.7 + uTime*0.12 + seed);                  // 光幕的明暗褶皱
      return body * rays * fold;
    }
    void main(){
      float a = curtain(vUv, 0.0, 0.18, 0.18), b = curtain(vUv, 4.7, 0.34, 0.14)*0.7, c = curtain(vUv, 9.1, 0.08, 0.12)*0.5;
      float i = a + b + c;
      float hgt = clamp((vUv.y - 0.08)/0.6, 0., 1.);
      vec3 col = mix(uA, uB, smoothstep(0.0, 0.5, hgt)); col = mix(col, uC, smoothstep(0.45, 1.0, hgt));
      float edge = smoothstep(0.0, 0.15, vUv.x) * smoothstep(0.0, 0.15, 1.0 - vUv.x) * smoothstep(1.0, 0.75, vUv.y);
      gl_FragColor = vec4(col * i * uAmt * edge * 0.75, 1.0);
    }`,
});

// 媒体图层（剧照 / 视频）：Ken Burns 缓推 + 双色调映射到当前配色 + 羽化边缘
const mediaMaterial = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, depthTest: false, fog: false,
  uniforms: { map: { value: null }, uOpacity: { value: 0 }, uZoom: { value: 1 }, uPan: { value: new THREE.Vector2() }, uDuo: { value: 0.7 },
    uDark: { value: new THREE.Color() }, uLight: { value: new THREE.Color() }, uFeather: { value: 0.25 }, uCover: { value: new THREE.Vector2(1, 1) } },
  vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D map; uniform float uOpacity, uZoom, uDuo, uFeather; uniform vec2 uPan, uCover; uniform vec3 uDark, uLight; varying vec2 vUv;
    void main(){
      vec2 uv = (vUv - 0.5) * uCover / uZoom + 0.5 + uPan;
      vec3 c = texture2D(map, uv).rgb;
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      vec3 duo = mix(uDark, uLight, smoothstep(0.02, 0.95, l));
      vec3 col = mix(c, duo, uDuo);
      float e = smoothstep(0.0, uFeather, vUv.x) * smoothstep(0.0, uFeather, 1.0 - vUv.x) * smoothstep(0.0, uFeather*1.4, vUv.y) * smoothstep(0.0, uFeather*0.6, 1.0 - vUv.y);
      gl_FragColor = vec4(col, e * uOpacity);
    }`,
});

/* ================= 主题与场景情绪 ================= */

/* ================= 远景合成 ================= */
export class Backdrop {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.renderOrder = -15;
    scene.add(this.group);
    this.theme = 'none';
    this.layers = [];
    this.scenes = [];
    this.mediaCache = new Map();
    this._c = new THREE.Color();
    // 媒体层（最远）
    this.media = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mediaMaterial());
    this.media.renderOrder = -16; this.media.visible = false;
    this.group.add(this.media);
    // 散景光斑：两种圆形光晕各一组实例
    this.bokehLayers = bokehTextures().map((map, li) => {
      const n = [18, 15][li];
      const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
        map, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false,
      }), n);
      m.renderOrder = -10 + li * 0.1;
      m.frustumCulled = false;
      m.setColorAt(0, this._c.set(0));
      this.group.add(m);
      return m;
    });
    // 飘雪 / 萤火：一组柔和小光点
    this.flakes = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      map: dotTexture(), transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false,
    }), 260);
    this.flakes.frustumCulled = false;
    this.flakes.setColorAt(0, this._c.set(0));
    // 雪花 / 萤火画在曲谱前面（稀疏、淡），才能让整个画面都"在下雪"
    this.front = new THREE.Group();
    this.front.renderOrder = 30;
    this.front.add(this.flakes);
    // 花瓣 / 落叶 / 雨丝 / 孔明灯：有形状、会旋转的粒子（贴图随主题切换）
    this.shapeTex = shapeTextures();
    this.shapes = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      map: this.shapeTex.petal, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false,
    }), 220);
    this.shapes.frustumCulled = false;
    this.shapes.setColorAt(0, this._c.set(0));
    this.front.add(this.shapes);
    scene.add(this.front);
  }

  setTheme(name) {
    if (name === this.theme) return;
    for (const L of this.layers) { this.group.remove(L.mesh); L.mesh.geometry.dispose(); L.mesh.material.dispose(); for (const t of L.tex) t.dispose(); }
    this.layers = [];
    this.theme = name;
    const T = BACKDROP_THEMES[name];
    if (!T?.pal) return;
    const pal = T.pal;
    const add = (key, mesh, o) => { mesh.renderOrder = o.order; this.group.add(mesh); this.layers.push({ key, mesh, tex: o.tex || [], ...o }); };
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glowMaterial());
    add('glow', glow, { order: -14, y0: -0.25, h: 1.6, speed: 0.01, full: true });
    T.build(pal, {
      aurora: (o = {}) => add('aurora', new THREE.Mesh(new THREE.PlaneGeometry(1, 1), auroraMaterial()), { ...o, aurora: true }),
      layer: (key, canvas, o = {}) => {
        const map = tex(canvas, !o.sprite), win = o.win ? tex(o.win) : null;
        if (win) win.colorSpace = THREE.NoColorSpace; // 遮罩：原样读取数值
        add(key, new THREE.Mesh(new THREE.PlaneGeometry(1, 1), layerMaterial(map, win, o.additive)), { ...o, tex: win ? [map, win] : [map] });
      },
    });
  }

  /** 场景时间线：[{ t(音乐秒), mood, media, ... }] */
  setScenes(scenes = []) { this.scenes = [...scenes].sort((a, b) => a.t - b.t); }

  /** 当前时刻的场景参数（相邻场景之间平滑过渡） */
  _mood(m) {
    const T = BACKDROP_THEMES[this.theme] || {}, def = MOODS[T.mood] || MOODS.dusk;
    const S = this.scenes.length ? this.scenes : [{ t: -1e9, mood: T.mood || 'dusk' }];
    let i = 0;
    while (i + 1 < S.length && S[i + 1].t <= m) i++;
    const cur = { ...(MOODS[S[i].mood] || def), ...S[i] };
    const prev = i > 0 ? { ...(MOODS[S[i - 1].mood] || def), ...S[i - 1] } : cur;
    const k = i > 0 ? smoothstep(S[i].t - 0.2, S[i].t + (S[i].fade ?? 2.5), m) : 1;
    const mix = (key, kk = k) => (prev[key] ?? 0) + ((cur[key] ?? 0) - (prev[key] ?? 0)) * kk;
    const kb = i > 0 ? smoothstep(S[i].t - 0.2, S[i].t + Math.max(6, (S[i].fade ?? 2.5) * 3), m) : 1; // 光晕 / 粒子慢慢地一点点出现、隐去
    const pal = T.pal || {};
    const C = (this._moodCols ||= [0, 1, 2, 3, 4, 5].map(() => new THREE.Color()));
    const col = (n, key, d) => C[n * 2].set(prev[key] || d || '#000').lerp(C[n * 2 + 1].set(cur[key] || d || '#000'), k);
    return {
      glow: mix('glow'), windows: mix('windows'), warm: mix('warm'), bokeh: mix('bokeh', kb), near: mix('near'), fall: mix('fall', kb), moon: mix('moon', kb),
      burst: mix('burst', kb), aurora: mix('aurora', kb),
      tint: col(0, 'tint', '#ffffff'), glowLow: col(1, 'glowLow', pal.glowLow), glowHigh: col(2, 'glowHigh', pal.glowHigh),
      scene: S[i], prevScene: i > 0 ? S[i - 1] : null, k,
    };
  }


  _mediaTexture(url) {
    if (!url) return null;
    if (this.mediaCache.has(url)) return this.mediaCache.get(url);
    let t;
    if (/\.(mp4|webm|mov|m4v)$/i.test(url)) {
      const v = document.createElement('video');
      v.src = url; v.muted = true; v.loop = true; v.playsInline = true; v.crossOrigin = 'anonymous'; v.preload = 'auto';
      t = new THREE.VideoTexture(v);
      t.userData.video = v;
    } else {
      t = new THREE.TextureLoader().load(url, (tx) => { tx.userData.ready = true; });
    }
    t.colorSpace = THREE.SRGBColorSpace;
    this.mediaCache.set(url, t);
    return t;
  }

  /** 逐帧导出前调用：把视频定位到准确的帧 */
  async prepare(t) {
    const v = this._activeVideo;
    if (!v) return;
    const target = Math.max(0, t - (this._videoStart ?? 0)) % (v.duration || 1e9);
    if (Math.abs(v.currentTime - target) < 1 / 120) return;
    await new Promise((res) => { v.addEventListener('seeked', res, { once: true }); v.currentTime = target; setTimeout(res, 500); });
  }

  /**
   * camera：当前镜头；ctx：{ t(时间轴秒), m(音乐秒), tx(镜头在谱面上的位置), look, colors, base(媒体根路径) }
   */
  update(camera, ctx) {
    const B = ctx.look.backdrop;
    const on = B.amount > 0.001;
    this.group.visible = this.front.visible = on;
    if (!on) return;
    for (const G of [this.group, this.front]) { G.position.copy(camera.position); G.quaternion.copy(camera.quaternion); G.updateMatrixWorld(); }
    const D = 60, vh = D * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), vw = vh * camera.aspect;
    const md = this._mood(ctx.m);
    // 竖屏画面窄：远景整体缩小，避免天文台 / 楼群撑满画面
    const fit = Math.min(1, Math.max(0.6, Math.sqrt(camera.aspect / (16 / 9))));
    const scroll = ctx.tx * B.parallax;
    const horizon = B.horizon;
    for (const L of this.layers) {
      const u = L.mesh.material.uniforms;
      const yb = horizon + L.y0 * B.height * fit, h = L.h * B.height * fit;
      const w = vw * 2.3;
      L.mesh.scale.set(w, h * vh, 1);
      L.mesh.position.set(0, (yb + h / 2) * vh, -D);
      let op = B.amount;
      if (L.key === 'glow') {
        u.uTime.value = ctx.t; u.uAmt.value = B.glow * md.glow * B.amount; u.uH.value = (-L.y0 * B.height) / h; u.uScroll.value = scroll * 0.01;
        u.uLow.value.copy(md.glowLow); u.uHigh.value.copy(md.glowHigh);
        continue;
      }
      if (L.aurora) {
        const pal = BACKDROP_THEMES[this.theme].pal;
        u.uTime.value = ctx.t; u.uAmt.value = md.aurora * B.amount; u.uScroll.value = scroll * L.speed;
        u.uA.value.set(pal.auroraA); u.uB.value.set(pal.auroraB); u.uC.value.set(pal.auroraC);
        L.mesh.visible = md.aurora * B.amount > 0.002;
        continue;
      }
      if (L.sprite) { // 不循环的独立图层（月亮）：固定在天空中
        const sz = L.sprite.size * fit * vh;
        L.mesh.scale.set(sz, sz, 1);
        L.mesh.position.set(L.sprite.x * vw, (horizon + L.sprite.y) * vh, -D); // 高挂在纸带上方的天空里
        op *= L.moon ? md.moon : 1;
        L.mesh.visible = op > 0.001;
        u.uRepeat.value = 1; u.uScroll.value = 0; u.uFade.value = 0; u.uOpacity.value = op; u.uTint.value.set(1, 1, 1);
        continue;
      }
      if (L.isNear) op *= B.near * md.near;
      if (L.lit) op *= Math.min(1.4, md.windows);
      L.mesh.visible = op > 0.001;
      // 贴图横向重复次数：保持像素比例（贴图宽 TW，高 texH）
      u.uRepeat.value = (w / (h * vh)) / (TW / L.texH) / (L.zoom || 1);
      u.uFade.value = L.fade || 0;
      u.uScroll.value = scroll * L.speed;
      u.uTime.value = ctx.t;
      u.uOpacity.value = op;
      u.uTint.value.copy(md.tint);
      u.uWin.value = B.windows * md.windows;
      u.uTwinkle.value = B.twinkle;
      u.uWarm.value = md.warm;
    }

    // 散景光晕（中后段）：淡淡的、深浅大小不一的圆形光晕，各自缓慢淡入 → 停留漂移 → 淡出，再换个位置出现；
    // 不随音乐跳动。场景切入时按各自的阈值一盏盏亮起，而不是一齐出现
    const bkMax = Math.max(1e-3, B.bokeh * B.amount), bk = md.bokeh * bkMax, level = md.bokeh;
    const cols = ['#ffc9a0', '#f5a9c9', '#bca8ff', '#9fc6ff', '#ffe0b5'].map((c) => new THREE.Color(c));
    const M = this._m4 ||= new THREE.Matrix4(), q = this._q ||= new THREE.Quaternion(), p = this._p ||= new THREE.Vector3(), scl = this._s ||= new THREE.Vector3();
    const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    this.bokehLayers.forEach((mesh, li) => {
      mesh.visible = bk > 0.002;
      if (!mesh.visible) return;
      for (let i = 0; i < mesh.count; i++) {
        const seed = li * 97 + i * 13.1;
        const th = hash(seed + 11) * 0.8, gate = smoothstep(th, th + 0.2, level); // 一盏盏亮起
        const P = 10 + 9 * hash(seed + 1);                      // 生命周期 10~19 秒
        const ph = hash(seed + 2) * P;
        const cyc = Math.floor((ctx.t + ph) / P), u = (ctx.t + ph) / P - cyc;
        const life = Math.sin(Math.PI * u) ** 2;                 // 缓入缓出
        const r1 = hash(seed + cyc * 7.77), r2 = hash(seed + cyc * 3.31 + 5), r3 = hash(seed + cyc * 1.91 + 9), r4 = hash(seed + cyc * 2.3 + 4);
        const z = [24, 16][li] + r3 * 14;
        const sp = z * tanH;
        const x = (r1 * 2 - 1) * 1.1 + (u - 0.5) * 0.1 * (r2 - 0.5) - scroll * 0.0015 * (30 / z);
        const y = horizon + 0.04 + r2 * 0.8 + u * 0.04;         // 极缓地上浮
        const size = (0.5 + 1.7 * r4 * r4) * (sp / 12) * (0.96 + 0.08 * u) * [1, 1.15][li];
        p.set(x * sp * camera.aspect, y * sp, -z);
        scl.set(size, size, 1);
        mesh.setMatrixAt(i, M.compose(p, q.identity(), scl));
        // 颜色在相邻两种暖/冷夜色之间缓慢流转；深浅不一：大的更淡，小的稍亮
        const ci = Math.floor(hash(seed + cyc) * cols.length), hueT = 0.5 + 0.5 * Math.sin(ctx.t * 0.08 + seed);
        this._c.copy(cols[ci]).lerp(cols[(ci + 1) % cols.length], hueT);
        const depth = (0.35 + 0.65 * hash(seed + cyc * 4.4 + 2)) * (1.25 - 0.45 * r4);
        mesh.setColorAt(i, this._c.multiplyScalar(bk * [0.12, 0.13][li] * life * gate * depth));
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    });

    // 粒子（随主题）：不随音乐跳动，只随场景参数慢慢变多 / 变少
    const modes = [].concat(BACKDROP_THEMES[this.theme]?.particles || []);
    const amt = (B.fall ?? 1) * B.amount;
    const env = { t: ctx.t, aspect: camera.aspect, scroll, horizon, tanH, md, amt };
    this._dots(modes.find((m) => DOT_MODES.includes(m)), env);
    this._shapes(modes.find((m) => SHAPE_MODES.includes(m)), env);

    // 媒体层：当前场景有 media 时显示（与上一场景的媒体交叉淡化交给不透明度）
    const sc = md.scene, url = sc?.media ? ctx.base + sc.media : null;
    const mt = this._mediaTexture(url);
    const mu = this.media.material.uniforms;
    this._activeVideo = mt?.userData.video || null;
    if (this._activeVideo) {
      this._videoStart = sc.t + ctx.lead;
      const v = this._activeVideo;
      if (!ctx.exporting) {
        const target = Math.max(0, ctx.t - this._videoStart) % (v.duration || 1e9);
        if (v.paused) v.play().catch(() => {});
        if (Math.abs(v.currentTime - target) > 0.25) v.currentTime = target;
      }
    }
    const ready = mt && (mt.userData.ready || mt.userData.video?.readyState >= 2);
    const mop = ready ? (sc.opacity ?? B.mediaOpacity) * B.amount * md.k : 0;
    this.media.visible = mop > 0.001;
    if (this.media.visible) {
      const img = mt.image;
      const iw = img.videoWidth || img.width, ih = img.videoHeight || img.height;
      const full = (sc.fit || B.mediaFit) === 'full';
      const h = full ? 2 * vh * 1.05 : (B.mediaHeight * vh);
      const w = vw * 2 * 1.05;
      this.media.scale.set(w, h, 1);
      this.media.position.set(0, full ? 0 : (horizon + 0.02) * vh + h / 2 - 0.15 * vh, -D * 1.4);
      this.media.scale.multiplyScalar(1.4);
      const planeAR = w / h, imgAR = iw / ih;
      mu.uCover.value.set(planeAR > imgAR ? 1 : planeAR / imgAR, planeAR > imgAR ? imgAR / planeAR : 1); // 等比填满（cover）
      mu.map.value = mt;
      const dur = (this.scenes[this.scenes.indexOf(sc) + 1]?.t ?? sc.t + 20) - sc.t;
      const prog = Math.min(1, Math.max(0, (ctx.m - sc.t) / dur));
      mu.uZoom.value = 1.0 + 0.08 * B.kenBurns * prog;
      mu.uPan.value.set((hash(sc.t) - 0.5) * 0.04 * B.kenBurns * prog, 0);
      mu.uDuo.value = sc.duotone ?? B.duotone;
      mu.uDark.value.set(ctx.colors.skyBottom);
      mu.uLight.value.set(sc.lightColor || ctx.colors.voice1).lerp(this._c.set('#ffffff'), 0.35);
      mu.uOpacity.value = mop;
    }
  }

  /** 圆点粒子：飘雪 / 萤火 / 烟花 */
  _dots(mode, { t, aspect, scroll, horizon, tanH, md, amt }) {
    const fl = this.flakes, M = this._m4, q = this._q.identity(), p = this._p, scl = this._s, c = (this._c2 ||= new THREE.Color());
    const level = mode === 'fireworks' ? md.burst * amt : md.fall * amt;
    fl.visible = !!mode && level > 0.002;
    if (!fl.visible) return;
    const put = (i, x, y, z, px, col, bright) => {
      const sp = z * tanH, size = (px / 1000) * 2 * sp;
      p.set(x * sp * aspect, y * sp, -z); scl.set(size, size, 1);
      fl.setMatrixAt(i, M.compose(p, q, scl));
      fl.setColorAt(i, col.multiplyScalar(Math.max(0, bright)));
    };
    const hide = (i) => { fl.setMatrixAt(i, M.makeScale(0, 0, 0)); fl.setColorAt(i, c.set(0)); };
    if (mode === 'fireworks') {
      // 烟花：6 个发射位轮流升空、炸开，火花向外散开后缓缓下坠、闪烁熄灭。level 决定多久放一次
      const PER = 40, cols = FIREWORK_COLORS;
      for (let slot = 0; slot < 6; slot++) {
        const P = 3.4 + 2.6 * hash(slot + 0.3), ph = hash(slot + 7.1) * P;
        const cyc = Math.floor((t + ph) / P), u = (t + ph) / P - cyc;
        const on = hash(slot * 13.7 + cyc * 3.1) < Math.min(1, level * 0.9);
        const r1 = hash(slot + cyc * 5.3), r2 = hash(slot + cyc * 2.9 + 1), r3 = hash(slot + cyc * 7.7 + 2);
        const cx = (r1 * 2 - 1) * 0.75, cy = horizon + 0.3 + r2 * 0.42, z = 34 + r3 * 10, R = (0.16 + 0.12 * r3) * (40 / z);
        const col = cols[Math.floor(hash(slot + cyc * 1.7) * cols.length)], col2 = cols[Math.floor(hash(slot + cyc * 4.1) * cols.length)];
        for (let j = 0; j < PER; j++) {
          const i = slot * PER + j;
          if (!on) { hide(i); continue; }
          if (u < 0.16) { // 升空：只有一颗亮点
            if (j) { hide(i); continue; }
            const k = u / 0.16;
            put(i, cx + 0.01 * Math.sin(k * 9), horizon - 0.15 + (cy - horizon + 0.15) * (1 - (1 - k) ** 2), z, 6, c.set('#ffe2b0'), 0.9 * Math.min(1, level * 2));
            continue;
          }
          const tau = (u - 0.16) / 0.84, a = (j / PER) * Math.PI * 2 + hash(i + cyc) * 0.5, sp = j % 4 ? 0.55 + 0.45 * hash(i * 1.3 + cyc) : 0.25 + 0.3 * hash(i + cyc * 2); // 内外几层，像一朵花而不是一个圈
          if (!j && tau < 0.12) { put(i, cx, cy, z, 34 * (1 - tau / 0.12), c.set('#fff4e0'), 1.4 * Math.min(1, level * 1.5)); continue; } // 炸开瞬间的闪光
          const rr = R * sp * (1 - Math.exp(-tau * 4)) / (1 - Math.exp(-4));
          const flick = 0.55 + 0.45 * Math.sin(t * 27 + j * 2.3) ** 2;
          const b = (1 - tau) ** 1.6 * (tau > 0.55 ? flick : 1) * Math.min(1, level * 1.5);
          put(i, cx + (Math.cos(a) * rr) / aspect, cy + Math.sin(a) * rr - 0.09 * tau * tau, z, 8 + 4 * (1 - tau), c.copy(j % 3 ? col : col2), 1.3 * b);
        }
      }
      for (let i = 6 * PER; i < fl.count; i++) hide(i);
    } else {
      const cSnow = (this._cs ||= new THREE.Color()), cA = (this._cA ||= new THREE.Color('#fff3a6')), cB = (this._cB ||= new THREE.Color('#c9ff9e'));
      for (let i = 0; i < fl.count; i++) {
        const s = i * 7.31 + 3;
        const th = hash(s + 1) * 0.9, gate = smoothstep(th, th + 0.12, md.fall); // 越往后越多，一片片加入
        let x, y, z, px, bright;
        if (mode === 'snow') {
          const zn = hash(s + 2);
          z = 8 + 40 * zn;
          const v = (0.05 + 0.06 * hash(s + 3)) * (30 / (z + 10));               // 近处落得快
          y = 1.15 - ((((t * v + hash(s + 4) * 2.3) % 2.3) + 2.3) % 2.3);
          x = (hash(s + 5) * 2 - 1) * 1.2 + 0.035 * Math.sin(t * (0.35 + 0.5 * hash(s + 6)) + s) - scroll * 0.0015 * (30 / z);
          x = ((((x + 1.2) % 2.4) + 2.4) % 2.4) - 1.2;
          px = (2.5 + 4.5 * hash(s + 7)) * (1 + (1 - zn) * 2.2);
          bright = (0.45 + 0.4 * hash(s + 8)) * (0.45 + 0.55 * zn);           // 近处的大雪花失焦、更淡
          cSnow.set('#f2f5ff').multiply(md.tint);
        } else {
          if (i >= 70) { hide(i); continue; }
          const P = 8 + 7 * hash(s + 1.5), ph = hash(s + 2) * P;
          const cyc = Math.floor((t + ph) / P), u = (t + ph) / P - cyc;
          const r1 = hash(s + cyc * 7.7), r2 = hash(s + cyc * 3.3 + 5), r3 = hash(s + cyc * 1.9 + 9);
          z = 10 + 22 * r3;
          x = (r1 * 2 - 1) * 1.1 + 0.08 * Math.sin(t * 0.22 * (1 + r2) + s) - scroll * 0.0015 * (30 / z);
          y = horizon - 0.5 + r2 * 0.7 + 0.05 * Math.sin(t * 0.3 * (1 + r3) + s * 2) + u * 0.06;
          px = 4.5 + 5 * hash(s + 7);
          bright = 0.9 * smoothstep(0, 0.25, u) * smoothstep(1, 0.7, u) * (0.45 + 0.55 * Math.sin(t * (0.9 + hash(s + 9)) + s) ** 2);
          cSnow.copy(cA).lerp(cB, hash(s + 10));
        }
        put(i, x, y, z, px, cSnow, bright * Math.min(1, 0.4 + level) * Math.min(1.5, amt) * gate);
      }
    }
    fl.instanceMatrix.needsUpdate = true;
    fl.instanceColor.needsUpdate = true;
  }

  /** 形状粒子：花瓣 / 落叶（翻飞旋转）、雨丝（斜向拉长）、孔明灯（缓缓升起、摇曳） */
  _shapes(mode, { t, aspect, scroll, horizon, tanH, md, amt }) {
    const sh = this.shapes, M = this._m4, q = this._q, p = this._p, scl = this._s, c = (this._c3 ||= new THREE.Color());
    const level = md.fall * amt;
    sh.visible = !!mode && level > 0.002;
    if (!sh.visible) return;
    const map = mode === 'rain' ? this.shapeTex.rain : mode === 'lanterns' ? this.shapeTex.lantern : this.shapeTex.petal;
    if (sh.material.map !== map) { sh.material.map = map; sh.material.needsUpdate = true; }
    const Z = (this._zAxis ||= new THREE.Vector3(0, 0, 1));
    const cols = SHAPE_COLORS[mode] || SHAPE_COLORS.petals;
    const n = mode === 'lanterns' ? 36 : sh.count;
    for (let i = 0; i < sh.count; i++) {
      const s = i * 5.17 + 11;
      const th = hash(s + 1) * 0.92, gate = i < n ? smoothstep(th, th + 0.1, md.fall) : 0;
      if (gate <= 0) { sh.setMatrixAt(i, M.makeScale(0, 0, 0)); sh.setColorAt(i, c.set(0)); continue; }
      const zn = hash(s + 2);
      let x, y, z, w, h, ang, bright;
      if (mode === 'rain') {
        z = 5 + 38 * zn;
        const v = (1.5 + 0.8 * hash(s + 3)) * (30 / (z + 12));
        y = 1.2 - ((((t * v + hash(s + 4) * 2.6) % 2.6) + 2.6) % 2.6);
        x = (hash(s + 5) * 2 - 1) * 1.25 - y * 0.12 - scroll * 0.0015 * (30 / z);
        x = ((((x + 1.25) % 2.5) + 2.5) % 2.5) - 1.25;
        w = 2.4 + 2 * (1 - zn); h = w * (10 + 8 * hash(s + 6)); ang = 0.12;
        bright = (0.32 + 0.38 * hash(s + 7)) * (0.55 + 0.45 * zn);
      } else if (mode === 'lanterns') {
        const P = 34 + 20 * hash(s + 3), ph = hash(s + 4) * P, cyc = Math.floor((t + ph) / P), u = (t + ph) / P - cyc;
        z = 16 + 26 * hash(s + cyc * 2.1);
        x = (hash(s + cyc * 3.7) * 2 - 1) * 1.05 + 0.06 * Math.sin(t * 0.25 + s) + u * 0.12 * (hash(s + 8) - 0.5) - scroll * 0.0015 * (30 / z);
        y = horizon - 0.25 + u * 1.15 + 0.01 * Math.sin(t * 0.8 + s);
        w = h = 12 + 8 * hash(s + 6); ang = 0.06 * Math.sin(t * 0.7 + s);
        bright = 0.85 * smoothstep(0, 0.08, u) * smoothstep(1, 0.75, u) * (0.8 + 0.2 * Math.sin(t * 3.1 + s * 4));
      } else { // 花瓣 / 落叶
        z = 6 + 36 * zn;
        const leaf = mode === 'leaves', v = (leaf ? 0.055 : 0.032) * (0.7 + 0.6 * hash(s + 3)) * (30 / (z + 10));
        y = 1.2 - ((((t * v + hash(s + 4) * 2.5) % 2.5) + 2.5) % 2.5);
        x = (hash(s + 5) * 2 - 1) * 1.25 + 0.12 * Math.sin(t * (0.25 + 0.3 * hash(s + 6)) + s) + t * 0.012 * (leaf ? 1.4 : 1) - scroll * 0.0015 * (30 / z);
        x = ((((x + 1.25) % 2.5) + 2.5) % 2.5) - 1.25;
        const flip = Math.abs(Math.cos(t * (0.9 + hash(s + 8)) + s));
        h = (leaf ? 13 : 8) + (leaf ? 9 : 6) * hash(s + 9); w = h * (0.25 + 0.75 * flip) * (leaf ? 0.75 : 0.85);
        ang = t * (0.6 + hash(s + 10)) * (hash(s + 11) < 0.5 ? -1 : 1) + s;
        bright = (0.32 + 0.35 * hash(s + 12)) * (0.45 + 0.55 * zn) * (0.75 + 0.25 * flip);
        const k = 1 + (1 - zn) * 1.6; w *= k; h *= k;
      }
      const sp = z * tanH, k2 = (2 / 1000) * sp;
      p.set(x * sp * aspect, y * sp, -z); scl.set(w * k2, h * k2, 1); q.setFromAxisAngle(Z, ang);
      sh.setMatrixAt(i, M.compose(p, q, scl));
      c.set(cols[Math.floor(hash(s + 13) * cols.length)]);
      if (mode !== 'lanterns') c.multiply(md.tint);
      sh.setColorAt(i, c.multiplyScalar(bright * Math.min(1, 0.4 + level) * Math.min(1.5, amt) * gate));
    }
    q.identity();
    sh.instanceMatrix.needsUpdate = true;
    sh.instanceColor.needsUpdate = true;
  }
}
