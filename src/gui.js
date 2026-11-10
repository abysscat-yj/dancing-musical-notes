// 控制台面板：由 Look 结构生成（lil-gui），改动实时生效。
// 保存策略：每首曲库曲目各有一份配置（library/<slug>/look.json，由 main.js 自动保存）；
// 浏览器 localStorage 里另存一份"通用默认"，新曲目 / 导入的曲子从它开始。
import GUI from 'lil-gui';
import { BALL_STYLES, CAMERAS, PALETTES, LOOKS, buildLook, ASPECTS, outputSize } from './look.js';
import { PATHS } from './path.js';
import { CJK_FONTS, LATIN_FONTS } from './text.js';
import { BACKDROP_THEMES, MOODS } from './backdrop.js';

const STORE = 'dancing-notes.look.v2';
const opts = (table) => Object.fromEntries(Object.entries(table).map(([k, v]) => [v.label, k]));
const opts2 = (table) => Object.fromEntries(Object.entries(table).map(([k, v]) => [v, k]));

/** 通用默认配置（新曲目从它开始） */
export function loadSavedLook() {
  try { const s = localStorage.getItem(STORE); return s ? buildLook(JSON.parse(s)) : null; } catch { return null; }
}
export function saveTemplate(look) { localStorage.setItem(STORE, JSON.stringify(look)); }

/** 就地替换 Look 的内容（面板控件绑定在各分组对象上，分组对象本身不能换） */
export function assignLook(look, next) {
  for (const [k, v] of Object.entries(next)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && look[k] && typeof look[k] === 'object') {
      for (const kk of Object.keys(look[k])) if (!(kk in v)) delete look[k][kk];
      Object.assign(look[k], structuredClone(v));
    } else look[k] = structuredClone(v);
  }
}

/**
 * look：要被编辑的 Look 对象（就地修改）
 * hooks.onChange()：任何改动后调用（main.js 负责保存到当前曲目）
 * hooks.onPaper()：纸色 / 墨色 / 透明度 / 留白变化 → 重新栅格化曲谱
 * hooks.onPath()：路径变化 → 重新弯折纸带
 * hooks.onTitle()：标题样式变化；hooks.onOutput()：画幅变化；hooks.onTiming()：开场节奏变化
 * hooks.display：当前曲目的文字（标题 / 副标题 / 题记），hooks.onDisplay() 改动后刷新并保存
 * hooks.saveTemplate() / hooks.resetToTemplate()：通用默认的保存与套用
 */
export function buildGui(look, hooks) {
  const gui = new GUI({ title: '画面控制台', width: 340 });
  gui.domElement.classList.add('dn-gui');
  const refresh = () => gui.controllersRecursive().forEach((c) => c.updateDisplay());
  const changed = () => hooks.onChange?.();
  gui.onChange(changed);

  /* ================= 本曲配置 ================= */
  const fs = gui.addFolder('本曲配置');
  const bar = document.createElement('div');
  bar.className = 'dn-songbar';
  bar.innerHTML = '<div class="dn-song">—</div><div class="dn-save">改动会自动保存到当前曲目</div>';
  fs.$children.prepend(bar);
  const state = { look: '' };
  const replaceLook = (next) => {
    assignLook(look, next);
    refresh(); hooks.onPaper(); hooks.onPath(); hooks.onOutput?.(); hooks.onTiming?.(); changed();
  };
  fs.add(state, 'look', { '（选择后整体套用）': '', ...opts(LOOKS) }).name('套用风格预设').onChange((v) => {
    if (!v) return;
    // 预设只换"效果"，保留本曲的主题、画幅、开场与标题排版
    const keep = { backdrop: structuredClone(look.backdrop), output: structuredClone(look.output), title: structuredClone(look.title), timing: structuredClone(look.timing) };
    replaceLook({ ...buildLook(LOOKS[v]), ...keep });
    state.look = '';
    refresh();
  });
  fs.add({ f: () => hooks.saveTemplate() }, 'f').name('★ 把当前配置设为新曲目的默认');
  fs.add({ f: () => hooks.resetToTemplate() }, 'f').name('↺ 本曲恢复为通用默认');
  const fio = fs.addFolder('导入 / 导出');
  fio.add({ f: () => download(JSON.stringify(look, null, 2), 'look.json') }, 'f').name('⤓ 导出配置 JSON');
  fio.add({ f: () => pickFile((text) => replaceLook(buildLook(JSON.parse(text)))) }, 'f').name('⤒ 导入配置 JSON');
  fio.add({ f: () => navigator.clipboard?.writeText(JSON.stringify(look)) }, 'f').name('⧉ 复制配置到剪贴板');
  fio.add({ f: () => replaceLook(buildLook({})) }, 'f').name('⟲ 恢复出厂设置');
  fio.close();

  /* ================= 主题场景 ================= */
  const BD = look.backdrop, fbd = gui.addFolder('主题场景');
  fbd.add(BD, 'theme', { '跟随曲目设置': 'auto', ...opts(BACKDROP_THEMES) }).name('远景主题');
  fbd.add(BD, 'mood', { '自动（曲目时间线 / 主题情绪剧本）': 'auto', ...Object.fromEntries(Object.entries(MOODS).map(([k, v]) => ['固定：' + v.label, k])) }).name('情绪变化');
  fbd.add(BD, 'amount', 0, 1.5, 0.01).name('整体强度');
  fbd.add(BD, 'near', 0, 1.5, 0.01).name('近景剪影');
  fbd.add(BD, 'fall', 0, 3, 0.01).name('飘落粒子（雪 / 花 / 雨 / 萤火）');
  fbd.add(BD, 'bokeh', 0, 3, 0.01).name('散景光斑');
  const fbx = fbd.addFolder('远景细节');
  fbx.add(BD, 'horizon', -0.6, 0.9, 0.01).name('地平线高度');
  fbx.add(BD, 'height', 0.4, 2, 0.01).name('远景高度');
  fbx.add(BD, 'parallax', 0, 4, 0.01).name('视差速度');
  fbx.add(BD, 'glow', 0, 3, 0.01).name('地平线天光');
  fbx.add(BD, 'windows', 0, 3, 0.01).name('窗户 / 灯火');
  fbx.add(BD, 'twinkle', 0, 3, 0.01).name('灯光闪烁');
  fbx.close();
  const fmd = fbd.addFolder('剧照 / 视频图层');
  fmd.add(BD, 'mediaOpacity', 0, 1, 0.01).name('不透明度');
  fmd.add(BD, 'mediaFit', { '天空区域': 'sky', '铺满画面': 'full' }).name('范围');
  fmd.add(BD, 'mediaHeight', 0.5, 2.5, 0.01).name('高度');
  fmd.add(BD, 'duotone', 0, 1, 0.01).name('统一调色');
  fmd.add(BD, 'kenBurns', 0, 3, 0.01).name('缓推');
  fmd.close();

  /* ================= 标题文字 ================= */
  const D = hooks.display, TT = look.title, ftt = gui.addFolder('标题文字');
  ftt.add(D, 'title').name('主标题').onFinishChange(hooks.onDisplay);
  ftt.add(D, 'subtitle').name('副标题').onFinishChange(hooks.onDisplay);
  ftt.add(D, 'tagline').name('题记').onFinishChange(hooks.onDisplay);
  ftt.add(TT, 'mode', { '写在纸带上': 'paper', '片头字幕': 'overlay', '纸带 + 片头字幕': 'both', '不显示': 'none' }).name('显示方式').onChange(hooks.onTitle);
  ftt.add(TT, 'position', { '自动（谱表上方）': 'auto', '谱表上方': 'above', '谱表下方': 'below' }).name('写在哪里').onChange(hooks.onTitle);
  ftt.add(TT, 'layout', { '竖排（叠在谱表上方）': 'stack', '横排（沿纸带依次展开）': 'row' }).name('纸带排版').onChange(hooks.onTitle);
  ftt.add(TT, 'reveal', { '书写般显现': 'wipe', '淡入': 'fade', '直接显示': 'none' }).name('显现方式');
  ftt.add(TT, 'paperSize', 0.3, 2, 0.01).name('纸带文字整体大小').onFinishChange(hooks.onTitle);
  const frv = ftt.addFolder('书写节奏与间距');
  frv.add(TT, 'revealTime', 0.3, 8, 0.1).name('书写时长（秒）').onFinishChange(hooks.onTitle);
  frv.add(TT, 'stagger', 0, 1, 0.05).name('行间错开（0 = 同时写）');
  frv.add(TT, 'gap12', 0, 4, 0.05).name('主标题 ↔ 副标题').onFinishChange(hooks.onTitle);
  frv.add(TT, 'gap23', 0, 4, 0.05).name('副标题 ↔ 题记').onFinishChange(hooks.onTitle);
  frv.add(TT, 'rowGap', 0, 8, 0.05).name('横排：段间距').onFinishChange(hooks.onTitle);
  frv.add(TT, 'revealAhead', -2, 10, 0.1).name('横排：提前显现距离');
  frv.close();
  for (const [k, label] of [['t1', '主标题'], ['t2', '副标题'], ['t3', '题记']]) {
    const f = ftt.addFolder(label + '字体');
    f.add(TT, k + 'Latin', opts2(LATIN_FONTS)).name('西文字体').onChange(hooks.onTitle);
    f.add(TT, k + 'Cjk', opts2(CJK_FONTS)).name('中文字体').onChange(hooks.onTitle);
    f.add(TT, k + 'Size', 10, 160, 1).name('字号').onFinishChange(hooks.onTitle);
    f.addColor(TT, k + 'Color').name('颜色').onFinishChange(hooks.onTitle);
    f.close();
  }
  const fgl = ftt.addFolder('字形与柔光');
  fgl.add(TT, 'size', 0.4, 2.5, 0.01).name('字号整体缩放').onFinishChange(hooks.onTitle);
  fgl.add(TT, 'spacing', 0, 0.4, 0.005).name('字距').onFinishChange(hooks.onTitle);
  fgl.add(TT, 'glow', 0, 2, 0.01).name('柔光').onFinishChange(hooks.onTitle);
  fgl.addColor(TT, 'glowColor').name('柔光颜色').onFinishChange(hooks.onTitle);
  fgl.close();
  const fov = ftt.addFolder('片头字幕 / 歌词字幕');
  fov.add(TT, 'start', 0, 10, 0.1).name('片头出现(秒)');
  fov.add(TT, 'hold', 0.5, 15, 0.1).name('片头停留(秒)');
  fov.add(TT, 'overlayY', -0.9, 0.9, 0.01).name('片头垂直位置');
  fov.add(TT, 'backdrop', 0, 1.5, 0.01).name('片头背后暗晕').onFinishChange(hooks.onTitle);
  fov.add(TT, 'captionLatin', opts2(LATIN_FONTS)).name('字幕西文字体');
  fov.add(TT, 'captionCjk', opts2(CJK_FONTS)).name('字幕中文字体');
  fov.add(TT, 'captionSize', 0.4, 2.5, 0.01).name('字幕大小');
  fov.addColor(TT, 'captionColor').name('字幕颜色');
  fov.add(TT, 'captionY', -0.95, 0.95, 0.01).name('字幕垂直位置');
  fov.close();

  /* ================= 画幅与开场 ================= */
  const O = look.output, TM = look.timing, fo = gui.addFolder('画幅与开场');
  const sizeLabel = { text: '' };
  const updSize = (notify = true) => { const [w, h] = outputSize(O); sizeLabel.text = `${w} × ${h}`; refresh(); if (notify) hooks.onOutput?.(); };
  fo.add(O, 'aspect', Object.fromEntries(Object.keys(ASPECTS).map((k) => [{ '9:16': '9:16 竖屏（抖音 / 视频号 / 小红书）', '16:9': '16:9 横屏', '1:1': '1:1 方形', '4:5': '4:5 竖版信息流', '3:4': '3:4 竖版' }[k], k]))).name('画幅').onChange(updSize);
  fo.add(O, 'short', { '720p': 720, '1080p': 1080, '1440p': 1440, '4K（2160）': 2160 }).name('清晰度（短边）').onChange(updSize);
  fo.add(sizeLabel, 'text').name('输出尺寸').disable();
  fo.add(TM, 'trimSilence').name('裁掉开头静音（第一秒就出声）').onChange(() => hooks.onTiming?.());
  fo.add(TM, 'lead', 0, 5, 0.05).name('第一声前留白(秒)').onFinishChange(() => hooks.onTiming?.());
  fo.add(TM, 'intro', 0.5, 8, 0.1).name('开场镜头时长(秒)');
  fo.add(TM, 'crane', 0, 1.5, 0.01).name('开场摇臂幅度');
  fo.add(TM, 'fadeIn', 0, 3, 0.05).name('画面淡入(秒)');
  updSize(false);
  fo.close();

  /* ================= 镜头 ================= */
  const CA = look.camera, fca = gui.addFolder('镜头');
  fca.add(CA, 'preset', opts(CAMERAS)).name('镜头预设').onChange((v) => { Object.assign(CA, CAMERAS[v]); delete CA.label; refresh(); });
  fca.add(CA, 'vary', 0, 1.5, 0.01).name('运镜变化（偶尔向前看）');
  fca.add(CA, 'frameY', -0.5, 0.5, 0.01).name('小球画面高度（上 +）');
  fca.add(CA, 'frameX', -0.5, 0.5, 0.01).name('小球画面左右（右 +）');
  fca.add(CA, 'autoFrame', 0, 1, 0.01).name('自动构图（小球始终入画）');
  fca.add(CA, 'frameSafe', 0.3, 0.95, 0.01).name('安全区大小');
  const fcd = fca.addFolder('机位细节');
  fcd.add(CA, 'dist', 0.6, 8, 0.01).name('距离');
  fcd.add(CA, 'elev', 5, 85, 0.5).name('俯仰角');
  fcd.add(CA, 'azim', -60, 90, 0.5).name('方位角');
  fcd.add(CA, 'roll', -20, 20, 0.5).name('画面倾斜');
  fcd.add(CA, 'fov', 20, 70, 0.5).name('视角');
  fcd.add(CA, 'lookAhead', -0.5, 1.5, 0.01).name('前瞻(秒)');
  fcd.add(CA, 'swing', 0, 40, 0.5).name('摆动幅度');
  fcd.add(CA, 'period', 5, 60, 0.5).name('摆动周期');
  fcd.close();
  fca.close();

  /* ================= 曲谱纸带 ================= */
  const P = look.paper, fpp = gui.addFolder('曲谱纸带');
  fpp.add(P, 'path', opts(PATHS)).name('空间路径').onChange(hooks.onPath);
  fpp.add(P, 'curve', 0, 2, 0.05).name('曲线强度').onFinishChange(hooks.onPath);
  fpp.add(P, 'widthTop', 0.1, 1.5, 0.01).name('上沿留白（写标题）').onFinishChange(hooks.onPaper);
  fpp.add(P, 'widthBottom', 0.1, 1.5, 0.01).name('下沿留白').onFinishChange(hooks.onPaper);
  fpp.add(P, 'alpha', 0.2, 1, 0.01).name('纸带不透明').onFinishChange(hooks.onPaper);
  fpp.add(P, 'trim', 0, 2, 0.01).name('边缘饰线');
  fpp.add(P, 'lightUp', 0, 2, 0.01).name('音符点亮');
  fpp.close();

  /* ================= 小球 ================= */
  const B = look.ball, fb = gui.addFolder('小球');
  fb.add(B, 'style', opts(BALL_STYLES)).name('材质预设').onChange((v) => { Object.assign(B, BALL_STYLES[v]); delete B.label; refresh(); });
  fb.add(B, 'size', 0.4, 2.5, 0.01).name('大小');
  fb.add(B, 'watercolor', 0, 2, 0.01).name('水彩晕染');
  fb.add(B, 'halo', 0, 2, 0.01).name('外晕');
  fb.add(B, 'glint', 0, 2, 0.01).name('星芒');
  const fbm = fb.addFolder('玻璃材质细节');
  fbm.add(B, 'shell', 0, 1, 0.01).name('玻璃外壳');
  fbm.add(B, 'alpha', 0, 1, 0.01).name('本体不透明');
  fbm.add(B, 'tint', 0, 1.5, 0.01).name('体积色');
  fbm.add(B, 'frost', 0, 1, 0.01).name('磨砂');
  fbm.add(B, 'fresnel', 0, 3, 0.01).name('边缘反射');
  fbm.add(B, 'spec', 0, 3, 0.01).name('高光强度');
  fbm.add(B, 'sharp', 5, 1000, 1).name('高光锐度');
  fbm.add(B, 'iri', 0, 2, 0.01).name('虹彩');
  fbm.add(B, 'iriSpeed', 0, 2, 0.01).name('虹彩流动');
  fbm.add(B, 'rim', 0, 2, 0.01).name('彩色描边');
  fbm.add(B, 'caustic', 0, 2, 0.01).name('焦散亮弧');
  fbm.add(B, 'core', 0, 3, 0.01).name('内核亮度');
  fbm.add(B, 'coreSize', 0.1, 0.9, 0.01).name('内核大小');
  fbm.add(B, 'heart', 0, 5, 0.01).name('中心光点');
  fbm.close();
  const T = look.trail, ft = fb.addFolder('拖尾');
  ft.add(T, 'length', 0, 3, 0.01).name('长度(秒)');
  ft.add(T, 'width', 0, 3, 0.01).name('宽度');
  ft.add(T, 'fade', 0.3, 4, 0.01).name('衰减');
  ft.add(T, 'opacity', 0, 2, 0.01).name('亮度');
  ft.add(T, 'core', 0, 1, 0.01).name('白色光芯');
  ft.add(T, 'shimmer', 0, 0.6, 0.01).name('流光');
  ft.add(T, 'dust', 0, 3, 0.01).name('星尘');
  ft.close();
  const M = look.motion, fm = fb.addFolder('跳跃运动');
  fm.add(M, 'type', { '弧线跳跃': 'hop', '平滑滑行': 'glide' }).name('运动方式');
  fm.add(M, 'height', 0, 0.6, 0.005).name('弧线高度');
  fm.add(M, 'timeRef', 0.1, 1.5, 0.01).name('参考间隔(秒)');
  fm.add(M, 'maxHeight', 0.05, 1.2, 0.01).name('最大高度');
  fm.add(M, 'minHeight', 0, 0.2, 0.005).name('最小高度');
  fm.add(M, 'distGain', 0, 0.6, 0.01).name('距离加高');
  fm.add(M, 'contact', 0, 0.5, 0.01).name('触地停留比例');
  fm.add(M, 'ease', 0, 1, 0.01).name('水平缓动');
  fm.add(M, 'maxFlight', 0.2, 4, 0.05).name('最长腾空(秒)');
  fm.add(M, 'float', 0, 0.06, 0.001).name('长音悬浮');
  fm.add(M, 'squash', 0, 0.4, 0.01).name('挤压回弹');
  fm.add(M, 'roll').name('滚动');
  fm.close();
  fb.close();

  /* ================= 落点特效 ================= */
  const LD = look.landing, fl = gui.addFolder('落点特效');
  fl.add(LD, 'ripple', 0, 2, 0.01).name('水波涟漪');
  fl.add(LD, 'rippleCount', 1, 6, 1).name('涟漪圈数');
  fl.add(LD, 'rippleSize', 0.3, 3, 0.01).name('涟漪范围');
  fl.add(LD, 'shock', 0, 2, 0.01).name('空间波纹');
  fl.add(LD, 'shockSize', 0.3, 3, 0.01).name('波纹大小');
  fl.add(LD, 'ring', 0, 1.5, 0.01).name('常亮光环');
  fl.add(LD, 'ringPop', 0, 2, 0.01).name('光环弹出');
  fl.add(LD, 'flash', 0, 2, 0.01).name('落点闪光');
  fl.add(LD, 'sparks', 0, 40, 1).name('星屑数量');
  fl.add(LD, 'pool', 0, 2, 0.01).name('纸面光斑');
  fl.add(LD, 'light', 0, 3, 0.01).name('照亮纸面');
  fl.close();

  /* ================= 配色 ================= */
  const C = look.colors, fc = gui.addFolder('配色');
  fc.add(C, 'palette', opts(PALETTES)).name('配色方案').onChange((v) => { Object.assign(C, PALETTES[v]); delete C.label; refresh(); hooks.onPaper(); });
  fc.addColor(C, 'voice1').name('旋律小球');
  fc.addColor(C, 'voice2').name('伴奏小球');
  fc.addColor(C, 'voice3').name('声部 3');
  fc.addColor(C, 'voice4').name('声部 4');
  fc.addColor(C, 'paper').name('纸色').onFinishChange(hooks.onPaper);
  fc.addColor(C, 'ink').name('墨色').onFinishChange(hooks.onPaper);
  fc.addColor(C, 'trim').name('饰线');
  fc.addColor(C, 'skyTop').name('天空（上）');
  fc.addColor(C, 'skyBottom').name('天空（下）');
  fc.addColor(C, 'fog').name('远景雾色');
  fc.addColor(C, 'nebula1').name('星云 1');
  fc.addColor(C, 'nebula2').name('星云 2');
  fc.addColor(C, 'moon').name('月光');
  fc.close();

  /* ================= 星空与后期 ================= */
  const K = look.sky, PO = look.post, fk = gui.addFolder('星空与后期');
  fk.add(K, 'stars', 0, 3, 0.01).name('星星亮度');
  fk.add(K, 'starCount', 0, 1, 0.01).name('星星数量');
  fk.add(K, 'starSize', 0.3, 3, 0.01).name('星星大小');
  fk.add(K, 'twinkle', 0, 1, 0.01).name('闪烁幅度');
  fk.add(K, 'twinkleSpeed', 0, 4, 0.01).name('闪烁速度');
  fk.add(K, 'gradient', 0, 1.5, 0.01).name('天空渐变');
  fk.add(K, 'motes', 0, 1.5, 0.01).name('漂浮微尘');
  fk.add(K, 'nebula', 0, 2, 0.01).name('星云');
  fk.add(K, 'milkyWay', 0, 2, 0.01).name('银河');
  fk.add(K, 'moon').name('月亮 + 光柱');
  fk.add(K, 'glitter', 0, 2, 0.01).name('月光亮片');
  fk.add(K, 'meteors').name('流星');
  const fpo = fk.addFolder('后期');
  fpo.add(PO, 'bloom', 0, 2.5, 0.01).name('泛光强度');
  fpo.add(PO, 'threshold', 0, 1.5, 0.01).name('泛光阈值');
  fpo.add(PO, 'radius', 0, 1, 0.01).name('泛光半径');
  fpo.add(PO, 'dof', 0, 3, 0.01).name('景深模糊');
  fpo.add(PO, 'vignette', 0, 2, 0.01).name('暗角');
  fpo.add(PO, 'exposure', 0.3, 2, 0.01).name('曝光');
  fk.close();

  /** 换曲目时：整份替换配置（不触发保存） */
  gui.applyLook = (next) => { assignLook(look, next); updSize(false); refresh(); };
  gui.refresh = refresh;
  /** 顶部的曲目信息条 */
  gui.setSong = (name) => { bar.querySelector('.dn-song').textContent = name; };
  gui.setSaveState = (text, kind = '') => { const el = bar.querySelector('.dn-save'); el.textContent = text; el.dataset.kind = kind; };
  return gui;
}

function download(text, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name;
  a.click();
}
function pickFile(cb) {
  const i = document.createElement('input');
  i.type = 'file'; i.accept = '.json,application/json';
  i.onchange = async () => i.files[0] && cb(await i.files[0].text());
  i.click();
}
