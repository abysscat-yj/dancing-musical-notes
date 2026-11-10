// 文字排版：标题 / 副标题 / 题记 / 字幕 → 高清 Canvas 纹理（支持中西文字体组合、字距、柔光）
// 字体既可用 macOS 自带字体（导出在同一台机器上，所见即所得），也可用 Google Fonts（需联网）。

export const CJK_FONTS = {
  'Songti SC': '宋体（典雅）',
  'Kaiti SC': '楷体（温柔）',
  'Xingkai SC': '行楷（书法）',
  'Libian SC': '隶变（古典）',
  'Weibei SC': '魏碑（厚重）',
  'Hannotate SC': '手札体（手写）',
  'Yuanti SC': '圆体（柔和）',
  'PingFang SC': '苹方（现代）',
  'Ma Shan Zheng': '马善政毛笔（网络字体）',
  'Zhi Mang Xing': '志莽行书（网络字体）',
  'Long Cang': '龙藏手写（网络字体）',
  'ZCOOL XiaoWei': '站酷小薇（网络字体）',
  'Noto Serif SC': '思源宋体（网络字体）',
};
export const LATIN_FONTS = {
  'Didot': 'Didot（优雅衬线）',
  'Baskerville': 'Baskerville（古典）',
  'Bodoni 72': 'Bodoni（高对比）',
  'Snell Roundhand': 'Snell Roundhand（花体）',
  'Savoye LET': 'Savoye（细花体）',
  'Zapfino': 'Zapfino（书法）',
  'Georgia': 'Georgia',
  'Avenir Next': 'Avenir Next（现代无衬线）',
  'Great Vibes': 'Great Vibes（网络花体）',
  'Cormorant Garamond': 'Cormorant Garamond（网络衬线）',
  'Playfair Display': 'Playfair Display（网络衬线）',
};
const WEB_FONTS = ['Ma Shan Zheng', 'Zhi Mang Xing', 'Long Cang', 'ZCOOL XiaoWei', 'Noto Serif SC', 'Great Vibes', 'Cormorant Garamond', 'Playfair Display'];

let webFontsLinked = false;
function linkWebFonts() {
  if (webFontsLinked) return;
  webFontsLinked = true;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = 'https://fonts.googleapis.com/css2?' + WEB_FONTS.map((f) => 'family=' + f.replace(/ /g, '+')).join('&') + '&display=swap';
  document.head.appendChild(l);
}

/** 字体栈：西文字体在前（负责字母），中文字体在后（负责汉字） */
export const fontStack = (latin, cjk) => `"${latin}", "${cjk}", "Songti SC", serif`;

/**
 * 把若干行文字画成一张透明背景的 Canvas。
 * lines: [{ text, size(px), latin, cjk, color, weight, spacing(em), italic, gap(行前间距倍数) }]
 * opts: { glow(0~1), glowColor, align }
 */
export async function textCanvas(lines, { glow = 0.5, glowColor = '#ffffff', pixelRatio = 2, backdrop = 0 } = {}) {
  lines = lines.filter((l) => l.text && l.text.trim());
  if (!lines.length) return null;
  if (lines.some((l) => WEB_FONTS.includes(l.latin) || WEB_FONTS.includes(l.cjk))) linkWebFonts();
  const fontOf = (l) => `${l.italic ? 'italic ' : ''}${l.weight || 400} ${l.size * pixelRatio}px ${fontStack(l.latin, l.cjk)}`;
  await Promise.all(lines.map((l) => document.fonts.load(fontOf(l), l.text).catch(() => {})));
  await document.fonts.ready;

  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const pad = 60 * pixelRatio;
  const metrics = lines.map((l) => {
    g.font = fontOf(l);
    g.letterSpacing = `${(l.spacing || 0) * l.size * pixelRatio}px`;
    const w = g.measureText(l.text).width;
    return { w, h: l.size * pixelRatio * 1.25, gap: (l.gap ?? 0.35) * l.size * pixelRatio };
  });
  const W = Math.ceil(Math.max(...metrics.map((m) => m.w)) + pad * 2);
  const H = Math.ceil(metrics.reduce((s, m, i) => s + m.h + (i ? m.gap : 0), 0) + pad * 2);
  c.width = W; c.height = H;
  if (backdrop > 0) { // 文字背后一层极淡的椭圆暗晕，压住背景，保证可读
    g.save();
    g.translate(W / 2, H / 2);
    g.scale(1, H / W);
    const r = W / 2;
    const grd = g.createRadialGradient(0, 0, 0, 0, 0, r);
    grd.addColorStop(0, `rgba(0,0,0,${0.75 * backdrop})`);
    grd.addColorStop(0.6, `rgba(0,0,0,${0.45 * backdrop})`);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(-r, -r, 2 * r, 2 * r);
    g.restore();
  }
  let y = pad;
  lines.forEach((l, i) => {
    const m = metrics[i];
    if (i) y += m.gap;
    g.font = fontOf(l);
    g.letterSpacing = `${(l.spacing || 0) * l.size * pixelRatio}px`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const cy = y + m.h / 2;
    if (glow > 0) { // 两层柔光：大范围淡晕 + 贴边亮晕
      g.save();
      g.shadowColor = glowColor;
      g.fillStyle = l.color;
      g.shadowBlur = l.size * pixelRatio * 0.9 * glow;
      g.globalAlpha = 0.55 * Math.min(1, glow);
      g.fillText(l.text, W / 2, cy);
      g.shadowBlur = l.size * pixelRatio * 0.25 * glow;
      g.globalAlpha = 0.8 * Math.min(1, glow);
      g.fillText(l.text, W / 2, cy);
      g.restore();
    }
    g.fillStyle = l.color;
    g.fillText(l.text, W / 2, cy);
    y += m.h;
  });
  return c;
}
