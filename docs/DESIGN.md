# 跳动音符 · 整体设计

> 目标：任何来源的乐曲（MusicXML / MuseScore / MIDI / ABC），都走同一条流水线，
> 得到"谱面准确、落点精确、声画同步、效果可调、可逐帧复现"的曲谱动画视频。

## 1. 设计原则

1. **记谱与演奏分离**：谱面（写了什么）以 **MusicXML** 为准；时间与声音（怎么演奏）以 **MIDI** 为准。
   两者通过"对齐"连接，而不是互相猜测。
2. **一个内部模型**：所有输入最终变成同一个 `Score` 对象，后面的动画 / 渲染 / 导出完全不关心来源格式。
3. **纯函数渲染**：`render(t, look)` 只依赖时间和配置，预览、逐帧导出、复现都是同一套代码。
4. **配置即作品**：画面效果全部在 `Look` JSON 里；曲目信息全部在 `meta.json` 里。曲目 + Look = 可复现的视频。
5. **可验证**：每次导入都输出对齐报告（多少音符匹配 / 缺失 / 多余），不靠肉眼猜是否对齐。
6. **零安装可用**：浏览器打开即可预览调参；可选工具（MuseScore CLI）只在需要转换专有格式时才用。

## 2. 总体流水线

```
            ┌──────────── 输入适配器 ────────────┐
 .mxl/.musicxml ─────────────────────────────┐    │
 .mscz ──(MuseScore CLI)──▶ .mxl ────────────┤    │
 .mid  ──(量化 + 记谱)──▶ MusicXML(带稳定 ID) ┤    │
 .abc  ──────────────────────────────────────┼─▶ abcjs 排版（兼容通道）
                                             ▼
                               Verovio 排版（单行长卷轴 SVG）
                                             │
            ┌────────────────────────────────┼─────────────────────────┐
            ▼                                ▼                         ▼
   符头几何（SVG 真实坐标）          谱面时间轴 timemap(ms)       谱面 MIDI（无演奏 MIDI 时用）
            │                                │
            └──────────────┬─────────────────┘
                           ▼
            对齐 align：谱面起音 ↔ 演奏 MIDI 起音（DTW，按音高 + 顺序）
                           ▼
        Score 模型 { 谱面 SVG, 声部 voices[events{t,x,y,heads}], 时长, 音频来源, 对齐报告 }
                           ▼
        Stage.render(t, Look) ──▶ 预览 / 逐帧导出 ──▶ MP4（AVFoundation）
```

## 3. 曲库（library）

每首曲子一个文件夹，放进 `library/` 即被自动发现：

```
library/
  debussy-clair-de-lune/
    meta.json              曲目信息（见下）
    score.mxl              谱面（可选；MusicXML / .musicxml / .xml / .mxl / .abc）
    performance.mid        演奏（可选；决定时间和声音）
    audio.mp3              录音（可选；需与 performance.mid 同一演奏，配 audioOffset）
```

至少要有 `score.*` 或 `performance.mid` 之一：

| 有什么 | 谱面来源 | 时间来源 | 声音来源 |
|---|---|---|---|
| 只有 MIDI | MIDI 自动记谱（近似） | MIDI（精确） | MIDI 多乐器合成 |
| 只有 MusicXML | MusicXML（准确） | 谱面速度标记 | 谱面生成的 MIDI 合成 |
| MusicXML + MIDI | MusicXML（准确） | MIDI，经对齐（精确） | MIDI 多乐器合成 |
| + 录音 | 同上 | 同上 | 录音文件 |

`meta.json`：

```json
{
  "title": "Clair de Lune",
  "composer": "Claude Debussy",
  "source": "MuseTrainer public domain MusicXML library",
  "license": "public-domain",
  "parts": ["P1"],                 // 只显示哪些声部（MusicXML part id 或名称），缺省全部
  "balls": [{ "staff": 1, "pick": "top" }, { "staff": 2, "pick": "bottom" }],
  "look": "default",               // 推荐的成套预设，可缺省
  "audioOffset": 0,                // 录音相对 MIDI 的偏移（秒）
  "display": { "title": "", "subtitle": "", "tagline": "" },   // 标题文字（样式在 Look.title）
  "captions": [{ "t": 8, "dur": 4, "text": "" }],               // 按音乐时间出现的字幕
  "backdrop": "city-dusk",                                         // 主题远景
  "scenes": [{ "t": 0, "mood": "dusk" }, { "t": 44.8, "mood": "party", "media": "media/x.jpg" }], // 场景时间线
  "midi": { "melodyTrack": null, "bassTrack": null, "splitPitch": 60 }
                                   // MIDI 自动记谱：手动指定旋律 / 低音轨；钢琴双手同轨时按音高拆分（默认中央 C）
}
```

来源与授权写在 meta 里，便于以后区分可公开发布与仅个人使用的曲目。

## 4. 输入适配器

| 格式 | 处理 | 说明 |
|---|---|---|
| MusicXML / MXL | 直接交给 Verovio（MXL 用 `loadZipDataBuffer`） | **首选**。可按 `meta.parts` 预先裁掉不显示的声部 |
| MSCZ / MSCX | `tools/library.py add` 调用 MuseScore CLI 转 MXL | 本机装了 MuseScore Studio 才可用 |
| MIDI | `midi.js`：解析 → 选旋律/低音声部 → 16 分音符量化 → **写 MusicXML**（每个音符带稳定 ID、调号、临时记号、连音线、符杠） | 起音时间直接按 ID 对应，无需对齐 |
| ABC | abcjs 排版（兼容通道） | Verovio 的 ABC 导入不支持多声部，所以 ABC 保留 abcjs；输出同一个 Score 模型 |

## 5. 排版与几何（Verovio）

- 选项：`breaks: 'none'`（整首一行）、`adjustPageWidth/Height`、页边距留出纸带上下空间、`scale`、`spacingLinear` 控制疏密。
- 渲染后把 SVG 放进隐藏容器，用 `getBoundingClientRect` 取每个 `g.note .notehead` 的中心 → 谱面坐标；
  所在谱表 = 该音符在小节内 `g.staff` 的序号（跨 part 全局编号）。
- `renderToTimemap()` 给出每个音符的起止时间（ms）；连音线后半段不会产生新的起音，自然不算落点。
- 纸带纹理：SVG 着墨色后栅格化成纹理切片（沿用现有 `rasterize`）。

## 6. 对齐（align.js）

- **谱面起音组**：按谱面时间把同一时刻的音符合成一组（含所有显示的谱表），带音高集合。
- **演奏起音簇**：MIDI 中所有非鼓音符，起音相差 < 35ms 的聚成一簇。
- **DTW / 编辑距离对齐**：代价 = 1 − 谱面音高在演奏簇中的命中比例；
  跳过演奏簇（伴奏里的多余音）代价低，跳过谱面起音代价高；单调、全局最优。
- 匹配到的起音取 MIDI 时间；未匹配的按谱面时间在相邻匹配点之间线性插值。
- **报告**：谱面起音数、匹配数、未匹配列表（含音符 ID）、平均音高命中率、多余演奏簇数。显示在面板上并可下载。

## 7. Score 模型（内部统一）

```js
Score = {
  title, engraver: 'verovio' | 'abcjs',
  svg, width, height,                 // 单行谱面（SVG 单位）
  voices: [{ id, staff, events: [{ t, x, y, heads:[{x,y}], ids:[] }] }],   // 每个谱表一颗球
  duration,                           // 秒
  audio: { kind: 'midi' | 'file', midi, url, offset },
  report,                             // 对齐报告
}
```

动画层（`motion.js` / `scene.js`）只读这个模型。

## 8. 动画与渲染（已实现，保持）

- 运动：前一个起音即起跳，水平匀速 + 抛物线，恰在下一个起音落地；长音悬浮；所有参数在 Look.motion。
- 画面：小球材质（6 种参数化着色器）、光带拖尾、星尘、落点涟漪 / 空间波纹 / 光环、静谧星空、可选 3D 路径。
- 配置：`look.js` 定义 Look 结构与预设，`gui.js` 自动生成控制台。每首曲库曲目一份配置（`library/<slug>/look.json`，改动 0.5 秒后自动保存，切歌 / 关页前先写完）；没有配置的曲目从浏览器里的"通用默认"开始；JSON 导入导出。Look 带版本号 `v`，`buildLook` 负责补默认值与迁移旧字段。

## 8.1 主题画面（远景合成）

业界音乐视频常用"2.5D 视差剪影分层 + 媒体占位 + 光效粒子 + 段落驱动"。本项目对应实现：
- 远景层挂在镜头上（合成板），随曲谱前进按层级做视差滚动，任何空间路径下都稳定；不参与景深。
- 程序化主题共 9 套（`themes.js`），覆盖浪漫、怀旧、童真、治愈、心动、温暖、忧伤、欢庆、壮阔等情绪；每套有配色、分层绘制、粒子类型、默认情绪与"情绪剧本"（按曲长比例切换情绪），所以任何新曲子都能直接套用。
- 时间线优先级：控制台固定的情绪 > 曲目 meta.scenes（主题与 meta.backdrop 一致时）> 主题情绪剧本。
- 场景时间线按音乐时间切换情绪（灯光冷暖、散景、天光强度、粒子多少、月亮 / 落日、烟花、极光），平滑过渡。
- 媒体层：用户提供的剧照 / 视频，Ken Burns + 双色调映射到当前配色 + 羽化，保证与整体色调统一；导出时视频逐帧对齐。

## 9. 导出

- 浏览器逐帧精确渲染（子帧运动模糊）→ 本地服务器收帧 → `tools/encode.swift`（AVFoundation，H.264 + AAC）。
- 每次导出写出 `out/look.json` 与 `out/report.json`，可复现、可追溯。
- 后续：无头批量渲染（Playwright 驱动同一页面），摆脱"页面必须可见"的限制。

## 10. 曲目获取策略

| 类型 | 来源 | 由谁获取 |
|---|---|---|
| 公版古典 | OpenScore（CC0，MusicXML）、PDMX 数据集、music21 语料、Mutopia、IMSLP（部分有 MusicXML） | 我可检索并下载（下载前列清单确认） |
| 受版权保护的影视 / 流行 | MuseScore.com 官方授权编曲（订阅可下 MusicXML/MIDI）、Musicnotes 等 | 用户自行获取，放进曲库后自动处理 |
| 原创 | 直接编写 MusicXML / ABC | 我可创作 |

不凭记忆转写受版权保护的旋律。

## 11. 目录结构

```
index.html / src/
  main.js        应用入口、播放控制、曲库加载
  library.js     曲库发现与加载（meta.json + 文件）
  engrave.js     Verovio 排版 + 符头几何 + timemap
  musicxml.js    MusicXML 读写工具（声部裁剪、MIDI→MusicXML 写出）
  midi.js        MIDI 解析与量化记谱
  align.js       谱面 ↔ 演奏对齐 + 报告
  score.js       abcjs 兼容通道 + 纸带栅格化
  synth.js       多乐器采样合成
  motion.js / scene.js / path.js / look.js / gui.js   动画、渲染、配置
  exporter.js    逐帧导出
tools/
  export_server.py  静态服务 + 曲库 API + 导出接收
  library.py        曲库管理（add：复制 / MSCZ 转换 / 生成 meta.json；list）
  encode.swift      帧序列 + 音频 → MP4
library/          曲库
docs/DESIGN.md    本文档
```

## 12. 已知限制与路线图

- [x] 反复记号（repeat / 跳房 / D.C. / D.S.）：Verovio `expandAlways` 按演奏顺序展开成线性小节，单行卷轴一路向前（`meta.unrollRepeats: false` 可关闭）。
- [ ] 跨谱表音符（如左手临时写在高音谱）：小球会跟着符头跨到另一行，必要时可在 meta.balls 改为按声部跟随。
- [ ] 超长曲目的纸带纹理内存优化（目前总像素预算约 6400 万）。
- [ ] 装饰音：随 timemap 处理，必要时单独标记为不落球。
- [ ] 无头批量渲染、CLI 一键出片。
- [ ] 封装为 Skill：曲名 → 检索/下载 → 入库 → 校验 → 预览 → 出片。
- [ ] 歌词显示、多页 / 超长曲目的纹理分块优化。
