<div align="center">

<a href="README.md"><img src="https://img.shields.io/badge/English-current-555?style=for-the-badge" alt="English"></a>
<a href="README.zh-CN.md"><img src="https://img.shields.io/badge/%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-%E5%88%87%E6%8D%A2%E5%88%B0%E4%B8%AD%E6%96%87-e0533d?style=for-the-badge" alt="简体中文"></a>

# 🎼 Dancing Musical Notes

**Turn a music score into a glowing vertical music video.**

Glass marbles hop from note to note, trailing light and stardust;<br>
the score unrolls as a ribbon of paper toward the horizon, under a night sky whose mood follows the music.

[![License: MIT](https://img.shields.io/badge/License-MIT-f6c84c.svg?style=flat-square)](LICENSE)
![three.js](https://img.shields.io/badge/three.js-r170-8a7cff?style=flat-square&logo=threedotjs&logoColor=white)
![No build step](https://img.shields.io/badge/build-none-5fb8ff?style=flat-square)
![Python](https://img.shields.io/badge/server-Python%203%20stdlib-ff7ac8?style=flat-square&logo=python&logoColor=white)
![Output](https://img.shields.io/badge/output-1080%C3%971920%20%C2%B7%2060fps-9dffb0?style=flat-square)

<img src="docs/images/hero.jpg" alt="Clair de Lune, sakura night, lantern festival fireworks, aurora lake and city dusk" width="100%">

<sub>Every frame above is rendered live in the browser from the bundled public-domain / original scores
(Debussy's <i>Clair de Lune</i>, Bach's Prelude in C, <i>Ode to Joy</i>, the original <i>Starlight Waltz</i>, Joplin's <i>Maple Leaf Rag</i>).</sub>

</div>

---

## ✨ What is it

A **zero-build, browser-only** music visualizer. Give it a MusicXML / MIDI / ABC file and it will

- 🎹 **Engrave the score** — Verovio lays the music out as one long single-line scroll, mapped onto a 3D paper ribbon.
- 🔮 **Make the marbles dance** — one glass marble per voice lands exactly on every notehead, with arcs, trails, ripples and sparkles.
- 🌃 **Paint a night scene** — nine hand-drawn-style procedural themes (city dusk, sakura riverside, aurora lake…) whose mood changes as the piece unfolds.
- 🎬 **Record a video** — one click records 9:16 vertical 1080p / 60 fps and converts it into a standard MP4 that phones and video editors accept.

Everything on screen is a pure function of time, so scrubbing, pausing and frame-exact offline export all show exactly the same frame.

<div align="center">
<img src="docs/images/console.jpg" alt="The app: score panel, live preview and the look console" width="100%">
<br><sub>The app in action: score &amp; recording panel on the left, live 9:16 preview in the middle, the look console on the right.</sub>
</div>

## 🖼 Nine themes · nine moods

<div align="center">
<img src="docs/images/themes.jpg" alt="The nine themes" width="100%">
<br><sub>Same piece, same moment, nine themes (left to right, top to bottom, in the order of the table below).</sub>
</div>

| Theme | Mood | What's in the scene |
|---|---|---|
| 🌆 City Dusk | romance / jazz | observatory on the ridge, sea of city lights, palm trees, lamp-lit bench |
| ❄️ Snowy French Town | nostalgia / longing | snowy Alps, iron tower, village lights, snowman and swing, falling snow |
| 🌙 Starlit Meadow | innocence / dreams | huge moon, soft hills, lone tree with a swing, lit cottage, fireflies |
| 🌅 Seaside Sunset | healing / letting go | sunset reflected on the sea, island lighthouse, sails, rocky pier |
| 🌸 Sakura Riverside | tenderness / first crush | moonlit hills, stone arch bridge, pagoda, string lights, cherry trees, drifting petals |
| 🍂 Autumn Farmland | warmth / gratitude | wheat fields and barn, windmill, haystacks, maples, falling leaves |
| 🌧 Rainy City Night | melancholy / solitude | towers behind a curtain of rain, wet streets, people with umbrellas, reflected lamps |
| 🏮 Lantern Festival | celebration / reunion | old town with flying eaves, pagoda and gate tower, red lanterns, fireworks, sky lanterns |
| 🌌 Aurora Snow Lake | vast / ethereal | flowing aurora, snow peaks, pine-lined lake shore, cabin and campfire |

Every theme is drawn in code (no image assets) and ships with a **mood script** that switches moods at
fixed fractions of the piece (e.g. Seaside Sunset: golden glow → blazing afterglow → blue hour), so any new piece works out of the box.

## 🚀 Quick start

You need **Python 3**, **Chrome** (or another Chromium-based browser) and an internet connection
(three.js / Verovio / instrument samples load from CDNs). Recording also needs **ffmpeg** (macOS: `brew install ffmpeg`).

```bash
git clone https://github.com/abysscat-yj/dancing-musical-notes.git
```

```bash
cd dancing-musical-notes
```

```bash
python3 tools/export_server.py 8765
```

Open <http://127.0.0.1:8765> in Chrome, pick a piece in the top-left panel and press **Space**.

| Key | Action |
|---|---|
| `Space` | play / pause |
| `H` | hide / show all panels |
| `Esc` | while recording: fade out and stop |

> The UI labels are in Chinese; the buttons mentioned below are given as 「Chinese label」 (English meaning).
> The server listens on `127.0.0.1` only and accepts requests from this page only. No third-party packages — just the Python standard library.

## 🎹 Bring your own music

Each piece is a folder under `library/`. Drop one in, refresh, and it shows up in the dropdown:

```
library/<name>/
  meta.json          title, composer, source, license; optional theme, on-screen text, captions, part filters…
  score.mxl          the score: MusicXML (.mxl / .musicxml / .xml) / .mei / .abc     (optional)
  performance.mid    a performance MIDI: drives note timing and sound                  (optional)
  audio.mp3          a recording: must be the same performance as performance.mid      (optional)
```

| What you have | Notation | Note timing | Sound |
|---|---|---|---|
| MIDI only | auto-transcribed from MIDI (approximate) | MIDI (exact) | multi-instrument sample synth |
| MusicXML only | **exact** (Verovio engraving) | tempo marks in the score | rendered from the score |
| MusicXML + MIDI | **exact** | MIDI, auto-aligned (DTW) | multi-instrument sample synth |
| plus a recording | same | same | the original recording |

**MusicXML is recommended** — MuseScore, Sibelius, Finale and Dorico can all export it.

```bash
python3 tools/library.py add piece.mxl piece.mid --title "Title" --composer "Composer" --license public-domain
```

```bash
python3 tools/library.py list
```

You can also click 「导入文件」 (Import files) and multi-select score + MIDI + recording to preview instantly.
After every load the left panel shows an **alignment report** (onset match rate, unmatched spots, extra notes in the performance), downloadable as JSON.

<details>
<summary><b>What goes into meta.json</b></summary>

```jsonc
{
  "title": "Clair de Lune",
  "composer": "Claude Debussy",
  "license": "public-domain",

  // on-screen text (also editable live in the console; edits are written back here)
  "display": { "title": "Clair de Lune", "subtitle": "Claude Debussy", "tagline": "~ the moon turns the hillside into a poem" },
  "captions": [{ "t": 8, "dur": 4, "text": "a caption shown at 8 s of music time" }],

  // default theme for this piece, plus (optionally) its own mood timeline
  "backdrop": "starry-meadow",
  "scenes": [
    { "t": 0, "mood": "twilight" },
    { "t": 42, "mood": "starry", "fade": 4 },
    { "t": 90, "mood": "lullaby", "media": "media/still.jpg", "duotone": 0.6, "opacity": 0.8 }
  ],

  // advanced: which parts to show, which staff each marble follows, piano MIDI hand split, audio offset
  "parts": ["P1"],
  "balls": [{ "staff": 1, "pick": "top" }, { "staff": 2, "pick": "bottom" }],
  "midi": { "splitPitch": 57 },
  "audioOffset": 0
}
```

`scenes[].media` points to an image or video in `library/<piece>/media/`; it gets a slow Ken Burns push,
a duotone in the current palette and feathered edges so it melts into the night sky.

Theme keys: `city-dusk`, `snow-town`, `starry-meadow`, `sea-sunset`, `sakura-night`, `autumn-farm`, `rain-city`, `lantern-festival`, `aurora-lake`.

</details>

## 🎛 The look console

Every control in the right-hand panel applies live and is **saved per piece**: 0.5 s after a change it is written to
`library/<piece>/look.json`, so the piece looks the same next time you open it.

| Group | What you can tune |
|---|---|
| 🎚 Piece settings | apply a style preset, make the current look the default for new pieces, reset, import / export JSON |
| 🌃 Theme | 9 backdrop themes, mood (auto script / one fixed mood), intensity, foreground, falling particles, bokeh, still-image layer |
| ✍️ Title text | title / subtitle / tagline, position, Latin + CJK font pairing, handwriting reveal, intro and lyric captions |
| 📐 Frame & intro | 9:16 / 16:9 / 1:1 / 4:5 / 3:4, 720p – 4K, trim leading silence, opening shot |
| 🎥 Camera | 7 rigs (vertical vista, cinematic, close-up, slow orbit…), camera moves, auto framing |
| 📜 Score ribbon | spatial path (flat / soft wave / roller coaster…), curvature, margins, opacity, note highlighting |
| 🔮 Marbles | 6 materials (crystal, clear glass, frosted, pearl opal, soap bubble, light sprite), trails, hop motion |
| 💫 Effects / palette / post | ripples, shockwaves, halos, sparkles; 5 palettes; starfield, bloom, depth of field, vignette |

**Auto framing** is on by default: every frame looks about one second ahead at where the marbles are heading and
smoothly pans / pulls back so the active marble stays in the safe area — whatever the aspect ratio or camera rig.

## 📼 Recording and export

### One-click recording (recommended)

Click 「● 录制视频」 (Record video). The piece plays from the start and is recorded live at the chosen size; the local server
then uses ffmpeg to convert it into a standard MP4 — **H.264 High · yuv420p · BT.709 · constant 60 fps · AAC · faststart** —
which downloads automatically and is also saved to `out/videos/`. Phone galleries and video editors import it directly.

- **Where to stop**: type a time in 「录制终点」 (Record end) — `1:23.5` or seconds — or scrub to a spot and click 「设为当前位置」 (Set to current position). Leave it empty to record to the end. Sound and picture fade out together before the end point.
- **Stop any time**: the 「■ 在这里结束」 (Stop here) button in the recording bar, or `Esc`, fades out and exports what has been recorded so far.
- Keep the page visible while recording (background tabs get throttled).

### Frame-exact export (with sub-frame motion blur)

Live recording can drop frames on a busy machine. Because every frame is a pure function of time, you can render offline instead:

```js
// run in the page's developer console
const { exportFrames } = await import('/src/exporter.js');
await exportFrames(__app.stage, __app.player, { onProgress: (i, n) => console.log(i, n) });
```

Frames go to `out/frames/` and audio to `out/audio.wav`. Then mux with either:

```bash
ffmpeg -framerate 60 -i out/frames/%06d.jpg -i out/audio.wav -c:v libx264 -crf 16 -pix_fmt yuv420p -c:a aac -b:a 192k -movflags +faststart out/video.mp4
```

```bash
swiftc -O tools/encode.swift -o /tmp/dn_encode && /tmp/dn_encode out/frames out/audio.wav out/video.mp4 60 40
```

(The second uses macOS's built-in AVFoundation, no ffmpeg needed.)

## 🧠 How it works

```mermaid
flowchart LR
  subgraph IN["Inputs"]
    X["MusicXML / MXL / MEI"]
    M["Performance MIDI"]
    A["ABC"]
    R["Recording"]
  end
  X --> V["Verovio<br>single-line engraving"]
  M -- "no score:<br>quantized transcription" --> V
  A --> J["abcjs engraving"]
  V --> G["notehead positions<br>+ score timeline"]
  J --> G
  M -- "DTW alignment" --> AL["real onset times<br>+ alignment report"]
  G --> AL
  AL --> S(("Score model"))
  M --> SY["multi-instrument<br>offline synth"]
  R --> AU["AudioBuffer"]
  SY --> AU
  S --> RD["render(t)<br>pure function"]
  AU --> P["playback / recording"]
  RD --> FX["DoF → bloom → vignette"]
  FX --> P
```

- **Score space**: everything is first computed in "along-score x / across y / height z" and then bent onto a 3D space curve by `SpacePath.warp`, so switching paths never touches any logic.
- **Pure rendering**: `stage.render(t)` depends only on the time `t` — scrubbing, pausing and frame export all show the same frame.
- **Themes are code**: backdrops are multi-layer silhouettes drawn with `canvas 2D`, composited in three.js with 2.5D parallax, then layered with sky glow, flickering windows, particles and bokeh.

<details>
<summary><b>Source tour</b></summary>

| File | Role |
|---|---|
| `index.html` · `src/main.js` | page and main flow: library, playback, recording, per-piece look persistence |
| `src/library.js` | library discovery and unified loading (any format → Score + audio source) |
| `src/engrave.js` | Verovio engraving, MXL unzip, part filtering, notehead geometry, timeline |
| `src/align.js` | score ↔ performance MIDI alignment, Score model, alignment report |
| `src/midi.js` | MIDI parsing, voice picking, quantized transcription → MusicXML |
| `src/synth.js` · `src/audio.js` | multi-instrument offline MIDI synth; player (Web Audio) |
| `src/score.js` | ABC path (abcjs) + ribbon texture rasterization |
| `src/path.js` · `src/motion.js` | 3D space curves and local frames; hop / glide kinematics (pure functions) |
| `src/scene.js` | marble shaders, trails, stardust, impact effects, starfield, titles, camera, post-processing |
| `src/themes.js` · `src/backdrop.js` | procedural theme drawing and mood scripts; parallax compositing, aurora, particles, bokeh, stills |
| `src/text.js` | title / caption typesetting (Latin + CJK pairing, handwriting reveal, soft glow) |
| `src/look.js` · `src/gui.js` | look config (defaults, presets, migrations); the console generated from it |
| `src/recorder.js` · `src/exporter.js` | live recording; frame-exact export |
| `tools/export_server.py` | local server: static files, library API, ffmpeg transcoding, frame sink |
| `tools/library.py` · `tools/encode.swift` | library management; frame sequence → MP4 (AVFoundation) |

A fuller design write-up (in Chinese) lives in [docs/DESIGN.md](docs/DESIGN.md).

</details>

## 🎵 Bundled pieces and copyright

The repository only ships **public-domain** and **original** scores, free to experiment with:

| Piece | Composer | Default theme | Source |
|---|---|---|---|
| Prelude in C major, BWV 846 | J. S. Bach | 🌸 Sakura Riverside | public domain |
| Ode to Joy | L. van Beethoven | 🏮 Lantern Festival | public domain |
| Clair de Lune | Claude Debussy | 🌙 Starlit Meadow | public domain · [MuseTrainer library](https://github.com/musetrainer/library) |
| Gymnopédie No. 1 | Erik Satie | 🌧 Rainy City Night | public domain · MuseTrainer library |
| Maple Leaf Rag | Scott Joplin | 🌆 City Dusk | public domain · MuseTrainer library |
| Starlight Waltz | original to this project | 🌌 Aurora Snow Lake | original |

> ⚠️ When making videos of your own music, make sure you have the rights to the score, MIDI and recording you use, and don't commit copyrighted material to a public repository.

## 💡 Tips

- **Fonts**: titles default to fonts bundled with macOS (Didot, Zapfino, Songti, Kaiti…); on Windows / Linux they fall back to system serif fonts — pick web fonts under 「标题文字」 (Title text) if you like.
- **Performance**: 4K output and heavy depth of field are GPU-hungry; record live at 1080p and use frame-exact export for anything bigger.
- **Debugging**: `?score=<folder>` opens a piece directly; `?look=frost` pins a preset without reading or writing any saved look; `snap(12.5, 'name')` in the console saves second 12.5 at output size to `out/snaps/name.jpg`.

## 🙏 Credits

- [three.js](https://threejs.org/) — rendering and post-processing
- [Verovio](https://www.verovio.org/) — music engraving (LGPL, loaded from CDN)
- [abcjs](https://www.abcjs.net/) — ABC notation and synthesis
- [lil-gui](https://lil-gui.georgealways.com/) — console panel
- [midi-js-soundfonts](https://github.com/paulrosen/midi-js-soundfonts) (FluidR3 GM) — instrument samples
- [MuseTrainer library](https://github.com/musetrainer/library) — public-domain MusicXML scores

## 📄 License

Code is released under the [MIT](LICENSE) license. Bundled scores are public domain or original to this project; third-party libraries follow their own licenses.

<div align="center">
<sub>If it helped you make a beautiful video, a ⭐ is always appreciated.</sub>
</div>
