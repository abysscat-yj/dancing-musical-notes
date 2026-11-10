"""曲库管理。

  python3 tools/library.py list
  python3 tools/library.py add <文件...> [--slug 名称] [--title 标题] [--composer 作曲] [--license 授权] [--source 来源]

add 会在 library/<slug>/ 下放入：
  - .mxl/.musicxml/.xml/.abc/.mei → score.<ext>
  - .mscz/.mscx                    → 调用 MuseScore CLI 转成 score.mxl（需安装 MuseScore Studio）
  - .mid/.midi                     → performance.mid
  - .mp3/.wav/.m4a/...             → audio.<ext>
并生成 / 更新 meta.json。同一首曲子的谱面、MIDI、录音可以一次传入。
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIBRARY = os.path.join(ROOT, "library")
SCORE_EXT = {".mxl", ".musicxml", ".xml", ".abc", ".mei"}
MUSESCORE_EXT = {".mscz", ".mscx"}
MIDI_EXT = {".mid", ".midi"}
AUDIO_EXT = {".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg"}
MSCORE_CANDIDATES = [
    "/Applications/MuseScore 4.app/Contents/MacOS/mscore",
    "/Applications/MuseScore Studio 4.app/Contents/MacOS/mscore",
    "/Applications/MuseScore 3.app/Contents/MacOS/mscore",
    "mscore", "mscore4", "musescore", "MuseScore4",
]


def slugify(name):
    s = re.sub(r"[^\w一-鿿]+", "-", name.strip().lower()).strip("-")
    return s or "untitled"


def find_mscore():
    for c in MSCORE_CANDIDATES:
        p = c if os.path.isabs(c) else shutil.which(c)
        if p and os.path.exists(p):
            return p
    return None


def add(files, slug=None, **meta_fields):
    first = os.path.splitext(os.path.basename(files[0]))[0]
    slug = slug or slugify(first)
    d = os.path.join(LIBRARY, slug)
    os.makedirs(d, exist_ok=True)
    for f in files:
        ext = os.path.splitext(f)[1].lower()
        if ext in SCORE_EXT:
            dst = os.path.join(d, "score" + ext)
            shutil.copyfile(f, dst)
        elif ext in MUSESCORE_EXT:
            ms = find_mscore()
            if not ms:
                sys.exit("需要 MuseScore Studio 来转换 .mscz：请安装 https://musescore.org ，或在 MuseScore 里手动「导出 → MusicXML」")
            dst = os.path.join(d, "score.mxl")
            subprocess.run([ms, "-o", dst, f], check=True)
        elif ext in MIDI_EXT:
            dst = os.path.join(d, "performance.mid")
            shutil.copyfile(f, dst)
        elif ext in AUDIO_EXT:
            dst = os.path.join(d, "audio" + ext)
            shutil.copyfile(f, dst)
        else:
            print(f"跳过不支持的文件：{f}")
            continue
        print(f"  {os.path.basename(f)} → {os.path.relpath(dst, ROOT)}")
    mp = os.path.join(d, "meta.json")
    meta = {}
    if os.path.exists(mp):
        with open(mp, encoding="utf-8") as fh:
            meta = json.load(fh)
    meta.setdefault("title", first)
    meta.update({k: v for k, v in meta_fields.items() if v})
    with open(mp, "w", encoding="utf-8") as fh:
        json.dump(meta, fh, ensure_ascii=False, indent=2)
    print(f"已加入曲库：library/{slug}/")


def list_library():
    if not os.path.isdir(LIBRARY):
        return
    for slug in sorted(os.listdir(LIBRARY)):
        d = os.path.join(LIBRARY, slug)
        if not os.path.isdir(d):
            continue
        files = ", ".join(f for f in sorted(os.listdir(d)) if f != "meta.json")
        title = ""
        if os.path.exists(os.path.join(d, "meta.json")):
            with open(os.path.join(d, "meta.json"), encoding="utf-8") as fh:
                title = json.load(fh).get("title", "")
        print(f"{slug:32s} {title:36s} {files}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="曲库管理")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("list")
    a = sub.add_parser("add")
    a.add_argument("files", nargs="+")
    for k in ("slug", "title", "composer", "license", "source"):
        a.add_argument("--" + k)
    args = ap.parse_args()
    if args.cmd == "list":
        list_library()
    else:
        add(args.files, slug=args.slug, title=args.title, composer=args.composer, license=args.license, source=args.source)
