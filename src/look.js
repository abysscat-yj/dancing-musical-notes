// "外观配置"（Look）：画面的全部可调参数集中在一个可序列化的 JSON 里。
// 控制台面板、预设、保存/导入、逐帧导出都基于同一份 Look —— 同一份 Look + 同一首曲子 = 同一个视频。

/* ---------------- 小球材质 ---------------- */
// 着色器参数：tint 体积色 / core 内核亮度 / coreSize 内核大小 / heart 中心白点 / fresnel 边缘反射
// spec 高光强度 / sharp 高光锐度 / frost 磨砂 / iri 虹彩 / iriSpeed 虹彩流动 / rim 彩色描边
// alpha 本体不透明度 / caustic 焦散亮弧 / shell 外壳可见度 / halo 外晕 / glint 星芒
export const BALL_STYLES = {
  crystal: { label: '水晶（通透 + 焦散）', tint: 0.25, core: 1.15, coreSize: 0.42, heart: 2.2, fresnel: 1.5, spec: 1, sharp: 260, frost: 0, iri: 0.45, iriSpeed: 0.2, rim: 0.9, alpha: 0.12, caustic: 1.2, shell: 1, halo: 0.5, glint: 1 },
  clear: { label: '清透玻璃（微微半透明）', tint: 0.08, core: 0.45, coreSize: 0.3, heart: 1.0, fresnel: 1.9, spec: 1.3, sharp: 500, frost: 0, iri: 0.18, iriSpeed: 0.1, rim: 0.45, alpha: 0.05, caustic: 0.7, shell: 1, halo: 0.25, glint: 0.8 },
  frosted: { label: '磨砂玻璃（柔光乳白）', tint: 0.75, core: 0.75, coreSize: 0.5, heart: 0.9, fresnel: 0.7, spec: 0.45, sharp: 28, frost: 1, iri: 0.08, iriSpeed: 0.1, rim: 0.55, alpha: 0.6, caustic: 0.5, shell: 1, halo: 0.6, glint: 0.25 },
  pearl: { label: '珍珠欧泊（流光虹彩）', tint: 0.55, core: 0.35, coreSize: 0.4, heart: 0.6, fresnel: 1.0, spec: 0.7, sharp: 90, frost: 0.35, iri: 1.0, iriSpeed: 0.6, rim: 0.4, alpha: 0.78, caustic: 0.3, shell: 1, halo: 0.35, glint: 0.4 },
  bubble: { label: '肥皂泡（空灵薄膜）', tint: 0.02, core: 0.0, coreSize: 0.3, heart: 0.0, fresnel: 1.2, spec: 1.4, sharp: 650, frost: 0, iri: 1.5, iriSpeed: 1.2, rim: 0.25, alpha: 0.02, caustic: 0.2, shell: 1, halo: 0.18, glint: 0.6 },
  orb: { label: '光灵（柔和发光体）', tint: 0.0, core: 1.5, coreSize: 0.55, heart: 2.4, fresnel: 0, spec: 0, sharp: 100, frost: 0, iri: 0, iriSpeed: 0, rim: 0, alpha: 0, caustic: 0, shell: 0, halo: 1.3, glint: 0.35 },
};

/* ---------------- 镜头 ---------------- */
// dist 距离 / elev 俯仰角 / azim 方位角(0=从谱下方看, 90=顺着谱往前看) / roll 画面旋转
// fov 视角 / lookAhead 前瞻(秒) / swing 左右摆动(度) / period 摆动周期(秒)
export const CAMERAS = {
  portrait: { label: '竖屏远望（谱面伸向地平线）', dist: 3.4, elev: 30, azim: 60, roll: 0, fov: 55, lookAhead: 0.3, swing: 0, period: 20 },
  cinema: { label: '电影运镜（摇臂 + 微摆）', dist: 2.5, elev: 27, azim: 24, roll: -3, fov: 36, lookAhead: 0.3, swing: 8, period: 23 },
  tilt: { label: '倾斜跟随（参考视频）', dist: 3.0, elev: 30, azim: 30, roll: -4, fov: 38, lookAhead: 0.3, swing: 0, period: 20 },
  fly: { label: '顺谱前行', dist: 3.0, elev: 22, azim: 38, roll: -2, fov: 40, lookAhead: 0.2, swing: 6, period: 21 },
  close: { label: '贴近特写', dist: 1.7, elev: 24, azim: 34, roll: -6, fov: 40, lookAhead: 0.15, swing: 4, period: 17 },
  sweep: { label: '缓慢环绕', dist: 3.2, elev: 34, azim: 10, roll: 0, fov: 38, lookAhead: 0.3, swing: 26, period: 18 },
  top: { label: '俯视平移', dist: 4.2, elev: 78, azim: 0, roll: 0, fov: 35, lookAhead: 0.3, swing: 0, period: 20 },
};

/* ---------------- 配色 ---------------- */
export const PALETTES = {
  starlit: { label: '星夜紫 · 金 / 蓝', paper: '#2a2363', ink: '#f6ecd6', trim: '#ffd98a', voice1: '#ffcf4a', voice2: '#5fb8ff', voice3: '#ff7ac8', voice4: '#9dffb0', skyTop: '#0b0920', skyBottom: '#020208', fog: '#0a0822', nebula1: '#5a2a93', nebula2: '#1f4fa0', moon: '#fff1d6' },
  moonlight: { label: '月光银白 · 银 / 玫瑰金', paper: '#1c2340', ink: '#e4ecff', trim: '#cfe0ff', voice1: '#e8efff', voice2: '#ffb38a', voice3: '#9fd4ff', voice4: '#ffd1f0', skyTop: '#08101f', skyBottom: '#010205', fog: '#070d1c', nebula1: '#21407a', nebula2: '#3a5aa8', moon: '#f4f7ff' },
  aurora: { label: '极光青 · 青 / 粉', paper: '#10262e', ink: '#c9f4ef', trim: '#7ff5e0', voice1: '#4ff3ff', voice2: '#ff6fd8', voice3: '#ffe45c', voice4: '#7dff8a', skyTop: '#04141a', skyBottom: '#010407', fog: '#05141a', nebula1: '#0f6b6a', nebula2: '#2b3f9a', moon: '#e8fff8' },
  rose: { label: '暮色玫瑰 · 粉 / 金', paper: '#2e1b2e', ink: '#ffe9ef', trim: '#ffc2d1', voice1: '#ff9ec4', voice2: '#ffd27a', voice3: '#b9a4ff', voice4: '#7fe0ff', skyTop: '#1a0a1a', skyBottom: '#040205', fog: '#140814', nebula1: '#7a2a5a', nebula2: '#3a2a7a', moon: '#fff0f4' },
  ivory: { label: '象牙纸 · 蓝 / 红', paper: '#efe6d3', ink: '#1b1814', trim: '#ffe7b0', voice1: '#3f7dff', voice2: '#ff4747', voice3: '#18b37a', voice4: '#b24dff', skyTop: '#14111f', skyBottom: '#030206', fog: '#110e1c', nebula1: '#3d2a73', nebula2: '#1b3a7a', moon: '#fff4dc' },
};

/* ---------------- 默认 Look ---------------- */
/* ---------------- 画幅 ---------------- */
export const ASPECTS = { '9:16': 9 / 16, '16:9': 16 / 9, '1:1': 1, '4:5': 4 / 5, '3:4': 3 / 4 };
/** 输出分辨率：短边 = short（默认 1080），宽高取偶数 */
export function outputSize(output = {}) {
  const ar = ASPECTS[output.aspect] || 16 / 9, s = output.short || 1080;
  const even = (x) => Math.round(x / 2) * 2;
  return ar >= 1 ? [even(s * ar), s] : [s, even(s / ar)];
}

export const LOOK_VERSION = 3;
export const DEFAULT_LOOK = {
  v: LOOK_VERSION,
  output: { aspect: '9:16', short: 1080 }, // 画幅与分辨率（竖屏 1080×1920）
  // 开场节奏：短视频要第一秒就有声音 —— 自动裁掉 MIDI / 音频开头的静音，镜头摇臂与标题和音乐同时进行
  timing: { lead: 0.15, trimSilence: true, intro: 2.4, crane: 0.4, fadeIn: 0.3, recordEnd: 0 }, // recordEnd：录制终点（时间轴秒，0 = 录到曲终）
  motion: {
    type: 'hop',      // hop 弧线跳跃 / glide 平滑滑行
    height: 0.15,     // Δt = timeRef 时的弧线高度
    timeRef: 0.35,    // 参考时间间隔（秒）
    maxHeight: 0.45,  // 长音的高度上限
    minHeight: 0.03,  // 快速音符的最低高度
    distGain: 0.12,   // 距离越远额外增加的高度
    contact: 0.03,    // 触地停留占间隔的比例（0 = 落地即起跳）
    ease: 0,          // 水平缓动：0 匀速（抛物线最自然）→ 1 两端减速
    maxFlight: 1.6,   // 单次腾空最长秒数（更长的音先悬浮再起跳）
    float: 0.012,     // 停在长音上时的悬浮幅度
    squash: 0.12,     // 落地挤压回弹
    roll: true,       // 小球随移动滚动（磨砂/珍珠材质可见）
  },
  ball: { style: 'crystal', size: 1, ...BALL_STYLES.crystal, watercolor: 0.7 }, // watercolor：水彩晕染光晕
  trail: { length: 0.75, width: 1, fade: 1.5, core: 0.7, shimmer: 0.12, opacity: 0.8, dust: 0.6 },
  landing: {
    ring: 0.35,       // 已演奏音符的常亮光环
    ringPop: 1,       // 落地瞬间光环弹出
    ripple: 0.55,     // 纸面水波涟漪
    rippleCount: 3,   // 涟漪圈数
    rippleSize: 1,    // 涟漪扩散范围
    shock: 0.45,      // 空间波纹（向上扩散的半透明光罩）
    shockSize: 1,
    sparks: 6,        // 星屑数量
    flash: 0.5,       // 落点闪光
    pool: 0.8,        // 小球投在纸面上的光斑
    light: 1,         // 小球照亮纸面的强度
  },
  sky: {
    stars: 1,         // 星星亮度
    starSize: 1,
    starCount: 1,
    twinkle: 0.55,    // 闪烁幅度
    twinkleSpeed: 1,
    gradient: 0.6,    // 天空渐变（极淡）
    nebula: 0,        // 星云（0 = 关闭）
    milkyWay: 0,      // 银河带
    moon: false,
    meteors: false,
    glitter: 0,       // 月光亮片
    motes: 0.18,      // 曲谱附近漂浮的微尘
  },
  paper: { path: 'flat', curve: 1, alpha: 0.92, trim: 0.3, lightUp: 1, widthTop: 0.5, widthBottom: 0.4 }, // widthTop / widthBottom：谱表上方（写标题）/ 下方的纸面留白
  camera: { preset: 'cinema', ...CAMERAS.cinema, autoFrame: 1, frameSafe: 0.68, frameX: -0.1, frameY: 0.03, vary: 0.6 }, // frameX/Y：小球群在画面中的位置；vary：镜头变化 // autoFrame：自动构图强度（保证小球在画面安全区内）
  post: { bloom: 0.7, threshold: 0.95, radius: 0.55, dof: 0.7, vignette: 1.0, exposure: 1.0 },
  colors: { palette: 'starlit', ...PALETTES.starlit },
  // 主题远景（视差剪影 + 灯海 + 散景 + 剧照）；场景时间线写在曲目 meta.json 的 scenes 里
  backdrop: {
    theme: 'auto',        // auto = 用曲目 meta.backdrop；也可强制指定 / none
    amount: 1,            // 整体强度
    mood: 'auto',         // auto = 曲目自带的场景时间线，没有就用主题自带的情绪剧本；也可固定为某一种情绪
    horizon: 0.3,         // 地平线在画面中的高度（-1 底 ~ 1 顶）
    height: 1,            // 远景整体高度
    parallax: 1,          // 视差滚动速度
    glow: 1,              // 地平线天光
    windows: 1,           // 城市灯光亮度
    twinkle: 1,           // 灯光闪烁
    near: 1,              // 近景（棕榈 / 路灯 / 长椅）
    bokeh: 1,             // 散景光斑（派对等段落）
    fall: 1,              // 飘雪 / 萤火（雪夜小镇、星光原野主题）
    mediaOpacity: 0.85, mediaFit: 'sky', mediaHeight: 1.3, duotone: 0.65, kenBurns: 1, // 剧照 / 视频图层
  },
  // 标题与字幕的样式（文字内容属于曲目，见 meta.json 的 display / captions）
  title: {
    mode: 'paper',         // paper 写在纸带上 / overlay 片头字幕 / both / none
    layout: 'stack',       // stack 三行竖排 / row 沿纸带横向排开
    position: 'auto',      // auto / above（谱表上方）/ below（谱表下方）；竖屏时自动转正、放在镜头开场看得到的位置
    reveal: 'wipe',        // wipe 从左到右书写般显现 / fade 淡入 / none
    revealAhead: 3,        // 横排时：文字在镜头前方多远开始显现（世界单位）
    revealTime: 2.4,       // 竖排时：每行显现用时（秒）
    stagger: 0,            // 竖排时：行与行错开开始（× 显现时长；0 = 三行同时书写）
    // 三行文字各自的字体 / 大小 / 颜色
    t1Latin: 'Didot', t1Cjk: 'Songti SC', t1Size: 64, t1Color: '#f6ecd6',
    t2Latin: 'Snell Roundhand', t2Cjk: 'Kaiti SC', t2Size: 40, t2Color: '#cdb8f2',
    t3Latin: 'Didot', t3Cjk: 'Kaiti SC', t3Size: 32, t3Color: '#d8cfe9',
    gap12: 0.9, gap23: 0.8, // 行间距（以下一行字号为单位）
    rowGap: 1.4,           // 横排时三段之间的距离（世界单位）
    size: 1, spacing: 0.04,
    glow: 0.5, glowColor: '#ffd98a',
    start: 0.3, hold: 2.6, overlayY: 0.42, backdrop: 0.6, // 片头字幕：出现时间、停留时长、垂直位置、背后暗晕
    paperSize: 1,                              // 纸带标题整体大小
    captionLatin: 'Avenir Next', captionCjk: 'PingFang SC', captionSize: 1.3, captionColor: '#f2ecff', captionY: -0.78,
  },
};
for (const k of ['ball', 'camera', 'colors']) delete DEFAULT_LOOK[k].label;

/* ---------------- 成套预设 ---------------- */
// 只写与默认值不同的部分
export const LOOKS = {
  default: { label: '星夜流光（默认）' },
  crystal: {
    label: '星光水晶', ball: { style: 'crystal', size: 1 }, camera: { preset: 'cinema' }, colors: { palette: 'starlit' },
    paper: { path: 'flat', alpha: 0.92 }, post: { dof: 0.7 },
    trail: { length: 0.75, width: 1, fade: 1.5, opacity: 0.8, dust: 0.6 },
    landing: { ring: 0.35, ripple: 0.55, rippleCount: 3, shock: 0.45, sparks: 6 },
  },
  frost: { label: '磨砂月光', ball: { style: 'frosted' }, colors: { palette: 'moonlight' }, landing: { ripple: 0.9, shock: 0.3, sparks: 3 }, trail: { length: 0.6, dust: 0.3 } },
  bubble: { label: '空灵泡泡', ball: { style: 'bubble', size: 1.25 }, landing: { ripple: 1, rippleCount: 4, shock: 0.7, sparks: 0, ring: 0.2 }, trail: { opacity: 0.55, core: 0.4, dust: 0.3 }, colors: { palette: 'aurora' } },
  firefly: { label: '光灵萤火', ball: { style: 'orb', size: 0.9 }, trail: { length: 1.2, dust: 1.4, width: 0.8 }, landing: { sparks: 12, shock: 0.2, ripple: 0.4 }, sky: { motes: 0.5 } },
  pearl: { label: '珍珠欧泊', ball: { style: 'pearl' }, colors: { palette: 'rose' }, landing: { ripple: 0.8, shock: 0.35 } },
  // 用户调好的完整配置（look_default.json）
  classic: { label: '清透经典', ...{"motion": {"type": "hop", "height": 0.15, "timeRef": 0.35, "maxHeight": 0.45, "minHeight": 0.03, "distGain": 0.12, "contact": 0.03, "ease": 0, "maxFlight": 1.6, "float": 0.012, "squash": 0.12, "roll": true}, "ball": {"style": "clear", "size": 1.21, "tint": 0.08, "core": 0.45, "coreSize": 0.56, "heart": 1, "fresnel": 0.96, "spec": 1.46, "sharp": 500, "frost": 0, "iri": 0.77, "iriSpeed": 0.1, "rim": 0.45, "alpha": 0.05, "caustic": 0.7, "shell": 0, "halo": 0.25, "glint": 0.24}, "trail": {"length": 0.5, "width": 0.44, "fade": 0.3, "core": 0.7, "shimmer": 0.12, "opacity": 0.8, "dust": 0.52}, "landing": {"ring": 0.55, "ringPop": 1, "ripple": 0.3, "rippleCount": 1, "rippleSize": 1, "shock": 0, "shockSize": 1, "sparks": 7, "flash": 0.5, "pool": 0.8, "light": 1}, "sky": {"stars": 1, "starSize": 1, "starCount": 1, "twinkle": 0.55, "twinkleSpeed": 1, "gradient": 0.6, "nebula": 0, "milkyWay": 0, "moon": false, "meteors": false, "glitter": 0, "motes": 0.18}, "paper": {"path": "coaster", "curve": 1, "alpha": 0.92, "trim": 0.3, "lightUp": 1}, "camera": {"preset": "tilt", "dist": 3, "elev": 30, "azim": 30, "roll": -4, "fov": 38, "lookAhead": 0.3, "swing": 0, "period": 20}, "post": {"bloom": 0.7, "threshold": 0.95, "radius": 0.55, "dof": 0, "vignette": 1.01, "exposure": 1}, "colors": {"palette": "starlit", "paper": "#1a1a1f", "ink": "#f6ecd6", "trim": "#eae4d7", "voice1": "#ffcf4a", "voice2": "#5fb8ff", "voice3": "#ff7ac8", "voice4": "#9dffb0", "skyTop": "#0b0920", "skyBottom": "#020208", "fog": "#0a0822", "nebula1": "#5a2a93", "nebula2": "#1f4fa0", "moon": "#fff1d6"}} },
};

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
export function deepMerge(base, over) {
  const out = structuredClone(base);
  for (const [k, v] of Object.entries(over || {})) out[k] = isObj(v) && isObj(out[k]) ? deepMerge(out[k], v) : v;
  return out;
}

/** 由预设名 / 部分配置生成完整 Look（自动展开小球材质、镜头、配色的预设值） */
export function buildLook(partial = {}) {
  const p = structuredClone(partial);
  const look = structuredClone(DEFAULT_LOOK);
  const style = p.ball?.style;
  if (style && BALL_STYLES[style]) Object.assign(look.ball, BALL_STYLES[style], { style });
  const cam = p.camera?.preset;
  if (cam && CAMERAS[cam]) Object.assign(look.camera, CAMERAS[cam], { preset: cam });
  if (p.colors?.palette === 'lalaland') p.colors.palette = 'starlit'; // 旧名
  const pal = p.colors?.palette;
  if (pal && PALETTES[pal]) Object.assign(look.colors, PALETTES[pal], { palette: pal });
  for (const k of ['ball', 'camera', 'colors']) delete look[k].label;
  // 兼容旧版标题配置（latin/cjk/color/subLatin/subCjk/subColor）
  const ot = p.title;
  if (ot && ot.latin && !ot.t1Latin) {
    Object.assign(ot, { t1Latin: ot.latin, t1Cjk: ot.cjk, t1Color: ot.color, t2Latin: ot.subLatin, t2Cjk: ot.subCjk, t2Color: ot.subColor, t3Latin: ot.subLatin, t3Cjk: ot.subCjk, t3Color: ot.subColor });
    for (const k of ['latin', 'cjk', 'color', 'subLatin', 'subCjk', 'subColor']) delete ot[k];
  }
  // v3 之前 mood 只在"没有时间线"时生效，旧值 dusk 等价于现在的 auto
  if ((p.v ?? 0) < 3 && p.backdrop?.mood === 'dusk') p.backdrop.mood = 'auto';
  p.v = LOOK_VERSION;
  if (p.paper) { delete p.paper.width; delete p.paper.straight; } // 已移除的旧参数
  const merged = deepMerge(look, p);
  delete merged.label;
  return merged;
}

// 默认配置：一套手工调校好的成品风格（水晶小球 · 星夜紫配色 · 竖屏远望镜头）
const TUNED_DEFAULT = {
  "motion": {
    "type": "hop",
    "height": 0.15,
    "timeRef": 0.35,
    "maxHeight": 0.45,
    "minHeight": 0.03,
    "distGain": 0.12,
    "contact": 0.03,
    "ease": 0,
    "maxFlight": 1.6,
    "float": 0.012,
    "squash": 0.12,
    "roll": true
  },
  "ball": {
    "style": "clear",
    "size": 1.21,
    "tint": 0.08,
    "core": 0.45,
    "coreSize": 0.56,
    "heart": 1,
    "fresnel": 0.96,
    "spec": 1.46,
    "sharp": 500,
    "frost": 0,
    "iri": 0.77,
    "iriSpeed": 0.1,
    "rim": 0.45,
    "alpha": 0.05,
    "caustic": 0.7,
    "shell": 0,
    "halo": 0.25,
    "glint": 0.24
  },
  "trail": {
    "length": 0.5,
    "width": 0.44,
    "fade": 0.3,
    "core": 0.7,
    "shimmer": 0.12,
    "opacity": 0.8,
    "dust": 0.52
  },
  "landing": {
    "ring": 0.55,
    "ringPop": 1,
    "ripple": 0.3,
    "rippleCount": 1,
    "rippleSize": 1,
    "shock": 0,
    "shockSize": 1,
    "sparks": 7,
    "flash": 0.5,
    "pool": 0.8,
    "light": 1
  },
  "sky": {
    "stars": 1,
    "starSize": 1,
    "starCount": 1,
    "twinkle": 0.55,
    "twinkleSpeed": 1,
    "gradient": 0.6,
    "nebula": 0,
    "milkyWay": 0,
    "moon": false,
    "meteors": false,
    "glitter": 0,
    "motes": 0.18
  },
  "paper": {
    "path": "wave",
    "curve": 1,
    "alpha": 0.66,
    "trim": 0.3,
    "lightUp": 1
  },
  "camera": {
    "preset": "portrait", "dist": 3.4, "elev": 30, "azim": 60, "roll": 0, "fov": 55, "lookAhead": 0.3, "autoFrame": 1, "frameSafe": 0.68,
    "swing": 0,
    "period": 20
  },
  "post": {
    "bloom": 0.7,
    "threshold": 0.95,
    "radius": 0.55,
    "dof": 0,
    "vignette": 1.01,
    "exposure": 1
  },
  "colors": {
    "palette": "starlit",
    "paper": "#1a1a1f",
    "ink": "#f6ecd6",
    "trim": "#eae4d7",
    "voice1": "#ffcf4a",
    "voice2": "#5fb8ff",
    "voice3": "#ff7ac8",
    "voice4": "#9dffb0",
    "skyTop": "#0b0920",
    "skyBottom": "#020208",
    "fog": "#0a0822",
    "nebula1": "#5a2a93",
    "nebula2": "#1f4fa0",
    "moon": "#fff1d6"
  },
  "backdrop": {
    "theme": "auto",
    "amount": 1,
    "mood": "auto",
    "horizon": 0.3,
    "height": 1,
    "parallax": 1,
    "glow": 1,
    "windows": 1,
    "twinkle": 1,
    "near": 1,
    "bokeh": 1,
    "mediaOpacity": 0.85,
    "mediaFit": "sky",
    "mediaHeight": 1.3,
    "duotone": 0.65,
    "kenBurns": 1
  },
  "title": {
    "mode": "paper",
    "layout": "stack",
    "reveal": "wipe",
    "revealAhead": 3,
    "revealTime": 2.4,
    "stagger": 0,
    "t1Latin": "Didot",
    "t1Cjk": "Songti SC",
    "t1Size": 99,
    "t1Color": "#f6ecd6",
    "t2Latin": "Zapfino",
    "t2Cjk": "Kaiti SC",
    "t2Size": 60,
    "t2Color": "#877a9f",
    "t3Latin": "Zapfino",
    "t3Cjk": "PingFang SC",
    "t3Size": 50,
    "t3Color": "#877a9f",
    "gap12": 2,
    "gap23": 1.85,
    "rowGap": 1.4,
    "size": 0.96,
    "spacing": 0.065,
    "glow": 0.4,
    "glowColor": "#ffd98a",
    "start": 0.3,
    "hold": 0.5,
    "overlayY": 0.38,
    "backdrop": 0.73,
    "paperSize": 1.04,
    "captionLatin": "Zapfino",
    "captionCjk": "Ma Shan Zheng",
    "captionSize": 1.3,
    "captionColor": "#f2ecff",
    "captionY": -0.78
  }
};
Object.assign(DEFAULT_LOOK, deepMerge(DEFAULT_LOOK, TUNED_DEFAULT));
