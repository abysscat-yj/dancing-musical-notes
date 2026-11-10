<div align="center">

<a href="README.md"><img src="https://img.shields.io/badge/English-Switch%20to%20English-3d7be0?style=for-the-badge" alt="English"></a>
<a href="README.zh-CN.md"><img src="https://img.shields.io/badge/%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-%E5%BD%93%E5%89%8D-555?style=for-the-badge" alt="简体中文"></a>

# 🎼 跳动音符 · Dancing Musical Notes

**把一份曲谱，变成一支会发光的竖屏音乐短片。**

玻璃小球踩着音符一路跳过去，身后拖着光带与星尘；<br>
曲谱铺成一条伸向地平线的纸带，远处是会随音乐变换情绪的夜景。

[![License: MIT](https://img.shields.io/badge/License-MIT-f6c84c.svg?style=flat-square)](LICENSE)
![three.js](https://img.shields.io/badge/three.js-r170-8a7cff?style=flat-square&logo=threedotjs&logoColor=white)
![No build step](https://img.shields.io/badge/build-%E4%B8%8D%E9%9C%80%E8%A6%81-5fb8ff?style=flat-square)
![Python](https://img.shields.io/badge/server-Python%203%20%E6%A0%87%E5%87%86%E5%BA%93-ff7ac8?style=flat-square&logo=python&logoColor=white)
![Output](https://img.shields.io/badge/%E8%BE%93%E5%87%BA-1080%C3%971920%20%C2%B7%2060fps-9dffb0?style=flat-square)

<img src="docs/images/hero.jpg" alt="跳动音符画面：月光、夜樱、灯会烟火、极光雪湖、城市暮色" width="100%">

<sub>以上画面全部由浏览器实时渲染，曲目为内置的公版 / 原创曲谱（德彪西《月光》、巴赫 C 大调前奏曲、《欢乐颂》、原创《Starlight Waltz》、乔普林《枫叶拉格》）。</sub>

</div>

---

## ✨ 这是什么

一个**零构建、纯浏览器**的音乐可视化工具：丢进去一份 MusicXML / MIDI / ABC，它会

- 🎹 **排好谱** —— 用 Verovio 把曲谱排成单行长卷轴，贴在一条 3D 纸带上；
- 🔮 **让小球跳起来** —— 每个声部一颗玻璃球，精确落在每一个符头上，带抛物线、拖尾、涟漪、星屑；
- 🌃 **配上夜景** —— 9 套手绘风格的程序化主题（城市暮色、夜樱河畔、极光雪湖…），情绪跟着曲子的进行自动变化；
- 🎬 **录成视频** —— 一键录制 9:16 竖屏 1080p / 60fps，自动转成剪映、相册都认的标准 MP4。

屏幕上的一切都只是时间的函数，所以拖动进度条、暂停、逐帧离线导出看到的都是同一帧。

<div align="center">
<img src="docs/images/console.jpg" alt="界面：左侧曲谱与录制面板、中间实时画面、右侧画面控制台" width="100%">
<br><sub>实际界面：左侧选曲 / 播放 / 录制，中间是实时 9:16 画面，右侧是画面控制台。</sub>
</div>

## 🖼 九套主题 · 九种情绪

<div align="center">
<img src="docs/images/themes.jpg" alt="九套主题" width="100%">
<br><sub>同一首曲子、同一时刻换上九套主题（顺序与下表一致：从左到右、从上到下）</sub>
</div>

| 主题 | 情绪 | 画面元素 |
|---|---|---|
| 🌆 城市暮色 | 浪漫 / 爵士 | 山脊上的天文台、城市灯海、棕榈、路灯长椅 |
| ❄️ 雪夜法兰西 | 怀旧 / 思念 | 雪山、铁塔、小镇灯火、雪人秋千、飘雪 |
| 🌙 星光原野 | 童真 / 梦想 | 大月亮、山丘、孤树秋千、亮灯小屋、萤火 |
| 🌅 海边晚霞 | 治愈 / 释然 | 落日与海面倒影、远岛灯塔、帆影、礁石栈桥 |
| 🌸 夜樱河畔 | 温柔 / 心动 | 月夜、石拱桥、小塔、串灯、樱花树、花瓣飘落 |
| 🍂 秋日田园 | 温暖 / 感恩 | 麦田谷仓、风车、草垛、枫树、落叶 |
| 🌧 雨夜都市 | 忧伤 / 孤独 | 雨幕楼群、湿街道、撑伞的人、路灯倒影 |
| 🏮 灯会烟火 | 欢庆 / 团圆 | 飞檐古镇、宝塔城门、红灯笼、烟花、孔明灯 |
| 🌌 极光雪湖 | 壮阔 / 空灵 | 流动的极光、雪峰、针叶林湖岸、木屋篝火 |

每套主题都是代码画出来的（没有任何图片素材），并自带一份**情绪剧本**：按曲长比例自动切换情绪
（例如海边晚霞：金色余晖 → 晚霞漫天 → 蓝调时刻），新曲子选上就能直接用。

## 🚀 快速开始

需要：**Python 3**、**Chrome**（或其它 Chromium 内核浏览器）、联网（three.js / Verovio / 乐器采样走 CDN）。<br>
录制视频另需 **ffmpeg**（macOS：`brew install ffmpeg`）。

```bash
git clone https://github.com/abysscat-yj/dancing-musical-notes.git
```

```bash
cd dancing-musical-notes
```

```bash
python3 tools/export_server.py 8765
```

然后用 Chrome 打开 <http://127.0.0.1:8765>，在左上角选一首曲子，按 **空格** 播放。

| 按键 | 作用 |
|---|---|
| `空格` | 播放 / 暂停 |
| `H` | 隐藏 / 显示所有面板 |
| `Esc` | 录制中：淡出并结束录制 |

> 服务只监听 `127.0.0.1`，并且只接受本页面发来的请求；没有任何第三方依赖，全部是 Python 标准库。

## 🎹 放进你自己的曲子

每首曲子是 `library/` 下的一个文件夹，放进去刷新页面就会出现在下拉框里：

```
library/<名称>/
  meta.json          标题、作曲、来源、授权；可选：主题、标题文字、字幕、声部筛选…
  score.mxl          谱面：MusicXML（.mxl / .musicxml / .xml）/ .mei / .abc      （可选）
  performance.mid    演奏 MIDI：决定落点时间与声音                               （可选）
  audio.mp3          录音：需与 performance.mid 是同一次演奏                     （可选）
```

| 你有什么 | 谱面 | 落点时间 | 声音 |
|---|---|---|---|
| 只有 MIDI | MIDI 自动记谱（近似） | MIDI（精确） | 多乐器采样合成 |
| 只有 MusicXML | **准确**（Verovio 排版） | 谱面速度标记 | 由谱面生成 |
| MusicXML + MIDI | **准确** | MIDI，自动对齐（DTW） | 多乐器采样合成 |
| 再加录音 | 同上 | 同上 | 原录音 |

**推荐 MusicXML**：MuseScore / Sibelius / Finale / Dorico 都能导出。

```bash
python3 tools/library.py add 某曲.mxl 某曲.mid --title "曲名" --composer "作曲" --license public-domain
```

```bash
python3 tools/library.py list
```

也可以直接在网页里点「导入文件」，多选 谱面 + MIDI + 录音 立刻试看。每次加载后，左侧面板会给出一份
**对齐报告**（起音匹配率、未匹配处、演奏里多出来的音），可以下载 JSON 细看。

<details>
<summary><b>meta.json 能写什么</b></summary>

```jsonc
{
  "title": "Clair de Lune",
  "composer": "Claude Debussy",
  "license": "public-domain",

  // 画面上的文字（也可以在控制台「标题文字」里直接改，会自动写回这里）
  "display": { "title": "Clair de Lune", "subtitle": "Claude Debussy · 月光", "tagline": "～ 月亮把山坡照成了一首诗" },
  "captions": [{ "t": 8, "dur": 4, "text": "按音乐时间（秒）出现的字幕" }],

  // 这首曲子默认的主题，以及（可选）自己的情绪时间线
  "backdrop": "starry-meadow",
  "scenes": [
    { "t": 0, "mood": "twilight" },
    { "t": 42, "mood": "starry", "fade": 4 },
    { "t": 90, "mood": "lullaby", "media": "media/still.jpg", "duotone": 0.6, "opacity": 0.8 }
  ],

  // 进阶：只显示哪些声部、每颗球跟哪条谱表、钢琴 MIDI 的左右手分界、录音偏移
  "parts": ["P1"],
  "balls": [{ "staff": 1, "pick": "top" }, { "staff": 2, "pick": "bottom" }],
  "midi": { "splitPitch": 57 },
  "audioOffset": 0
}
```

`scenes[].media` 指向 `library/<曲目>/media/` 里的图片或视频，会自动缓推、按当前配色做双色调统一、四周羽化融入夜空。

</details>

## 🎛 画面控制台

右侧面板里的每一个参数都实时生效，并且**每首曲子各存一份**：
改动 0.5 秒后自动保存到 `library/<曲目>/look.json`，下次打开这首曲子还是原来的样子。

| 分组 | 可以调什么 |
|---|---|
| 🎚 本曲配置 | 套用成套风格预设、把当前配置设为新曲目的默认、恢复默认、导入 / 导出 JSON |
| 🌃 主题场景 | 9 套远景主题、情绪（自动剧本 / 固定某一种）、强度、近景、飘落粒子、散景、剧照图层 |
| ✍️ 标题文字 | 主标题 / 副标题 / 题记、位置、中西文字体、手写节奏、片头字幕 / 歌词字幕 |
| 📐 画幅与开场 | 9:16 / 16:9 / 1:1 / 4:5 / 3:4，720p – 4K；裁掉开头静音；开场镜头 |
| 🎥 镜头 | 7 种机位（竖屏远望、电影运镜、贴近特写、缓慢环绕…）、运镜变化、自动构图 |
| 📜 曲谱纸带 | 空间路径（平铺 / 柔波丝带 / 过山车…）、曲线强度、上下留白、透明度、音符点亮 |
| 🔮 小球 | 6 种材质（水晶、清透玻璃、磨砂、珍珠欧泊、肥皂泡、光灵）、拖尾、跳跃运动 |
| 💫 落点特效 / 配色 / 后期 | 涟漪、冲击波、光环、星屑；5 套配色；星空、泛光、景深、暗角 |

**自动构图**默认开启：每一帧都会检查小球接下来约 1 秒的走向，平滑地平移 / 拉远镜头，
让正在演奏的小球始终留在画面安全区里——换任何画幅、任何机位都不用重新调镜头。

## 📼 录制与导出

### 一键录制（推荐）

点 **「● 录制视频」**：从头播放并按所选画幅实时录制，结束后本地服务用 ffmpeg 转成
**H.264 High · yuv420p · BT.709 · 恒定 60fps · AAC · faststart** 的标准 MP4，
自动下载，同时保存在 `out/videos/`。剪映、秒剪、系统相册都能直接导入。

- **录到哪里结束**：在「录制终点」里填时间（`1:23.5` 或秒数），或播放到想要的位置点「设为当前位置」；留空则录到曲终。到点前声音和画面会一起淡出。
- **随时收尾**：录制时顶部浮条的「■ 在这里结束」或 `Esc`，淡出后结束并导出已录的部分。
- 录制期间请保持页面可见（切到后台浏览器会降帧）。

### 逐帧精确导出（带子帧运动模糊）

实时录制在机器吃紧时会掉帧；因为每一帧都是时间的纯函数，可以离线逐帧渲染：

```js
// 在页面的开发者控制台里执行
const { exportFrames } = await import('/src/exporter.js');
await exportFrames(__app.stage, __app.player, { onProgress: (i, n) => console.log(i, n) });
```

帧写到 `out/frames/`，音频写到 `out/audio.wav`，然后任选一种方式合成：

```bash
ffmpeg -framerate 60 -i out/frames/%06d.jpg -i out/audio.wav -c:v libx264 -crf 16 -pix_fmt yuv420p -c:a aac -b:a 192k -movflags +faststart out/video.mp4
```

```bash
swiftc -O tools/encode.swift -o /tmp/dn_encode && /tmp/dn_encode out/frames out/audio.wav out/video.mp4 60 40
```

（第二种用 macOS 自带的 AVFoundation，不需要 ffmpeg。）

## 🧠 工作原理

```mermaid
flowchart LR
  subgraph IN["输入"]
    X["MusicXML / MXL / MEI"]
    M["演奏 MIDI"]
    A["ABC"]
    R["录音"]
  end
  X --> V["Verovio<br>单行排版"]
  M -- "没有谱面时<br>量化记谱" --> V
  A --> J["abcjs 排版"]
  V --> G["符头坐标<br>+ 谱面时间轴"]
  J --> G
  M -- "DTW 对齐" --> AL["真实落点时间<br>+ 对齐报告"]
  G --> AL
  AL --> S(("Score 模型"))
  M --> SY["多乐器采样<br>离线合成"]
  R --> AU["AudioBuffer"]
  SY --> AU
  S --> RD["render(t)<br>纯函数"]
  AU --> P["播放 / 录制"]
  RD --> FX["景深 → 泛光 → 暗角"]
  FX --> P
```

- **谱面坐标**：所有对象先在「沿谱 x / 横向 y / 高度 z」里计算，再由 `SpacePath.warp` 弯到 3D 空间曲线上，所以换路径不影响任何逻辑。
- **纯函数渲染**：`stage.render(t)` 只依赖时间 `t`，拖动进度条、暂停、逐帧导出看到的是同一帧。
- **主题 = 代码**：远景是 `canvas 2D` 画出的多层剪影贴图，在 three.js 里做 2.5D 视差，再叠天光、灯火闪烁、粒子、散景。

<details>
<summary><b>源码导览</b></summary>

| 文件 | 作用 |
|---|---|
| `index.html` · `src/main.js` | 页面与主流程：曲库、播放、录制、每曲配置的读写 |
| `src/library.js` | 曲库发现与统一加载（任意格式 → Score + 音频来源） |
| `src/engrave.js` | Verovio 排版、MXL 解压、声部筛选、符头几何、时间轴 |
| `src/align.js` | 谱面 ↔ 演奏 MIDI 对齐、Score 模型、对齐报告 |
| `src/midi.js` | MIDI 解析、声部挑选、量化记谱 → MusicXML |
| `src/synth.js` · `src/audio.js` | MIDI 多乐器离线合成；播放器（Web Audio） |
| `src/score.js` | ABC 通道（abcjs）+ 纸带纹理栅格化 |
| `src/path.js` · `src/motion.js` | 3D 空间曲线与局部标架；跳跃 / 滑行运动学（纯函数） |
| `src/scene.js` | 小球着色器、拖尾、星尘、落点特效、星空、标题、镜头、后期 |
| `src/themes.js` · `src/backdrop.js` | 主题远景的程序化绘制与情绪剧本；视差合成、极光、粒子、散景、剧照 |
| `src/text.js` | 标题 / 字幕排版（中西文字体组合、手写显现、柔光） |
| `src/look.js` · `src/gui.js` | Look 配置（默认值、预设、迁移）；由它自动生成的控制台 |
| `src/recorder.js` · `src/exporter.js` | 实时录制；逐帧精确导出 |
| `tools/export_server.py` | 本地服务：静态文件、曲库 API、ffmpeg 转码、收帧 |
| `tools/library.py` · `tools/encode.swift` | 曲库管理；帧序列 → MP4（AVFoundation） |

更完整的设计说明见 [docs/DESIGN.md](docs/DESIGN.md)。

</details>

## 🎵 内置曲目与版权

仓库里只带**公有领域**和**原创**的曲谱，可以放心拿来试：

| 曲目 | 作曲 | 默认主题 | 来源 |
|---|---|---|---|
| Prelude in C major, BWV 846 | J. S. Bach | 🌸 夜樱河畔 | 公有领域 |
| Ode to Joy | L. van Beethoven | 🏮 灯会烟火 | 公有领域 |
| Clair de Lune | Claude Debussy | 🌙 星光原野 | 公有领域 · [MuseTrainer library](https://github.com/musetrainer/library) |
| Gymnopédie No. 1 | Erik Satie | 🌧 雨夜都市 | 公有领域 · MuseTrainer library |
| Maple Leaf Rag | Scott Joplin | 🌆 城市暮色 | 公有领域 · MuseTrainer library |
| Starlight Waltz | 本项目原创 | 🌌 极光雪湖 | 原创 |

> ⚠️ 用自己的曲子做视频时，请确认你有权使用对应的曲谱、MIDI 和录音；受版权保护的素材请不要提交到公开仓库。

## 💡 小贴士

- **字体**：标题默认用 macOS 自带的 Didot、Zapfino、宋体、楷体等；在 Windows / Linux 上会回退到系统衬线体，可在「标题文字」里换成网络字体。
- **性能**：4K 画幅和高景深比较吃显卡，实时录制建议 1080p；要更高规格请用逐帧导出。
- **调试**：`?score=<文件夹名>` 直接打开某首曲子；`?look=frost` 固定使用某个预设且不读写任何保存；控制台里 `snap(12.5, 'name')` 把第 12.5 秒按输出尺寸存成 `out/snaps/name.jpg`。

## 🙏 致谢

- [three.js](https://threejs.org/) —— 渲染与后期
- [Verovio](https://www.verovio.org/) —— 曲谱排版（LGPL，经 CDN 加载）
- [abcjs](https://www.abcjs.net/) —— ABC 记谱与合成
- [lil-gui](https://lil-gui.georgealways.com/) —— 控制台面板
- [midi-js-soundfonts](https://github.com/paulrosen/midi-js-soundfonts)（FluidR3 GM）—— 乐器采样
- [MuseTrainer library](https://github.com/musetrainer/library) —— 公有领域 MusicXML 曲谱

## 📄 License

代码以 [MIT](LICENSE) 协议开源。内置曲谱为公有领域或本项目原创；第三方库各自遵循其许可证。

<div align="center">
<sub>如果它帮你做出了一支好看的视频，欢迎点个 ⭐</sub>
</div>
