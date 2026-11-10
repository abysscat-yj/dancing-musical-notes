"""本地开发服务器：提供静态文件 + 曲库 API + 录制视频转码 + 接收浏览器逐帧导出的 JPEG 与 WAV。

用法： python3 tools/export_server.py [端口]   （默认 8765，仅监听 127.0.0.1）
只用标准库；录制视频转标准 MP4 需要本机装有 ffmpeg。
输出都写在 out/ 下：videos/（录制的视频）、frames/ + audio.wav（逐帧导出）、snaps/（截图）。
"""
import json
import os
import re
import shutil
import subprocess
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "out")
FRAMES = os.path.join(OUT, "frames")
VIDEOS = os.path.join(OUT, "videos")
LIBRARY = os.path.join(ROOT, "library")
SCORE_EXT = (".mxl", ".musicxml", ".xml", ".abc", ".mei")
MIDI_EXT = (".mid", ".midi")
AUDIO_EXT = (".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg")
PORT = 8765


def scan_library():
    """列出 library/ 下每首曲子：meta.json + 识别出的谱面 / 演奏 / 录音文件"""
    items = []
    if not os.path.isdir(LIBRARY):
        return items
    for slug in sorted(os.listdir(LIBRARY)):
        d = os.path.join(LIBRARY, slug)
        if not os.path.isdir(d) or slug.startswith((".", "_")):
            continue
        files = sorted(os.listdir(d))
        meta = {}
        if "meta.json" in files:
            try:
                with open(os.path.join(d, "meta.json"), encoding="utf-8") as fh:
                    meta = json.load(fh)
            except Exception as e:  # noqa: BLE001
                meta = {"error": f"meta.json 解析失败: {e}"}
        pick = lambda exts, prefer: next((f for f in files if f.lower().startswith(prefer) and f.lower().endswith(exts)), None) or next((f for f in files if f.lower().endswith(exts)), None)
        item = {
            "slug": slug,
            "meta": meta,
            "score": meta.get("score") or pick(SCORE_EXT, "score"),
            "midi": meta.get("midiFile") or pick(MIDI_EXT, "performance"),
            "audio": meta.get("audioFile") or pick(AUDIO_EXT, "audio"),
        }
        if "look.json" in files:  # 这首曲子自己的画面配置（控制台改动自动保存）
            try:
                with open(os.path.join(d, "look.json"), encoding="utf-8") as fh:
                    item["look"] = json.load(fh)
            except Exception:  # noqa: BLE001
                pass
        if item["score"] or item["midi"]:
            items.append(item)
    return items


def finalize_video(raw, dst):
    """把浏览器 MediaRecorder 录出的分片 MP4（moof 分段、全范围 sRGB、可变帧率）转成剪映 / 相册都认的标准 MP4：
    H.264 High · yuv420p 有限范围 · BT.709 · 恒定 60fps · AAC 48k · moov 前置（faststart）"""
    if not shutil.which("ffmpeg"):
        return False, "本机没有安装 ffmpeg（macOS: brew install ffmpeg）"
    vf = ("scale=in_range=pc:out_range=tv:in_color_matrix=bt709:out_color_matrix=bt709,format=yuv420p,"
          "setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709")
    base = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", raw, "-map", "0:v:0", "-map", "0:a:0?", "-vf", vf,
            "-fps_mode", "cfr", "-r", "60"]
    tail = ["-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", "-tag:v", "avc1", dst]
    hw = ["-c:v", "h264_videotoolbox", "-profile:v", "high", "-b:v", "14M", "-maxrate", "20M", "-bufsize", "28M"]
    sw = ["-c:v", "libx264", "-profile:v", "high", "-preset", "fast", "-crf", "18", "-maxrate", "20M", "-bufsize", "28M"]
    r = subprocess.run(base + hw + tail, capture_output=True, text=True)
    if r.returncode != 0:  # 没有硬件编码器时退回 x264
        r = subprocess.run(base + sw + tail, capture_output=True, text=True)
    return r.returncode == 0, r.stderr[-800:]


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, fmt, *args):
        if self.command != "POST":
            super().log_message(fmt, *args)

    def _local(self):
        """只接受从本页面发来的请求：Host 必须是本机地址（防 DNS 重绑定），带 Origin 的必须同源
        （否则任何网页都能往 127.0.0.1 POST，改写曲库文件、触发 ffmpeg）。"""
        hosts = (f"127.0.0.1:{PORT}", f"localhost:{PORT}")
        origin = self.headers.get("Origin")
        if self.headers.get("Host") in hosts and (origin is None or origin in tuple(f"http://{h}" for h in hosts)):
            return True
        self.send_error(403, "local requests only")
        return False

    def do_GET(self):
        if not self._local():
            return
        if urlparse(self.path).path == "/api/library":
            body = json.dumps(scan_library(), ensure_ascii=False).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def end_headers(self):
        # 开发期间不缓存脚本，改完代码刷新即生效
        if self.command == "GET" and self.path.split("?")[0].endswith((".js", ".html", ".css")):
            self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _body(self):
        return self.rfile.read(int(self.headers.get("Content-Length", 0)))

    def _ok(self):
        self.send_response(200)
        self.send_header("Content-Length", "2")
        self.end_headers()
        self.wfile.write(b"ok")

    def do_POST(self):
        if not self._local():
            return
        try:
            self._post()
        except (KeyError, ValueError) as e:  # 缺参数 / JSON 不合法
            self.send_error(400, str(e)[:120].encode("ascii", "replace").decode())

    def _post(self):
        url = urlparse(self.path)
        q = parse_qs(url.query)
        os.makedirs(OUT, exist_ok=True)
        if url.path == "/export/start":
            os.makedirs(FRAMES, exist_ok=True)
            for f in os.listdir(FRAMES):
                if f.endswith(".jpg"):
                    os.remove(os.path.join(FRAMES, f))
            for f in ("audio.wav", "done.json"):
                if os.path.exists(os.path.join(OUT, f)):
                    os.remove(os.path.join(OUT, f))
            print("export started", flush=True)
        elif url.path == "/export/frame":
            i = int(q["i"][0])
            with open(os.path.join(FRAMES, f"{i:06d}.jpg"), "wb") as fh:
                fh.write(self._body())
            if i % 300 == 0:
                print(f"frame {i}", flush=True)
        elif url.path == "/export/snap":
            os.makedirs(os.path.join(OUT, "snaps"), exist_ok=True)
            name = os.path.basename(q.get("name", ["snap"])[0])
            with open(os.path.join(OUT, "snaps", f"{name}.jpg"), "wb") as fh:
                fh.write(self._body())
        elif url.path == "/export/look":
            with open(os.path.join(OUT, "look.json"), "wb") as fh:
                fh.write(self._body())
        elif url.path == "/api/library/meta":
            # 合并更新某首曲目的 meta.json（例如控制台里编辑的标题文字）
            slug = os.path.basename(q.get("slug", [""])[0])
            d = os.path.join(LIBRARY, slug)
            if not slug or not os.path.isdir(d):
                self.send_error(404)
                return
            mp = os.path.join(d, "meta.json")
            meta = {}
            if os.path.exists(mp):
                with open(mp, encoding="utf-8") as fh:
                    meta = json.load(fh)
            patch = json.loads(self._body() or b"{}")
            if not isinstance(patch, dict):
                raise ValueError("meta patch must be an object")
            for k, v in patch.items():
                meta[k] = {**meta.get(k, {}), **v} if isinstance(v, dict) and isinstance(meta.get(k), dict) else v
            tmp = os.path.join(d, ".meta.json.tmp")  # 先写临时文件再替换：中途出错不会留下半截 meta.json
            with open(tmp, "w", encoding="utf-8") as fh:
                json.dump(meta, fh, ensure_ascii=False, indent=2)
            os.replace(tmp, mp)
        elif url.path == "/api/library/look":
            # 当前曲目的画面配置：写入 library/<slug>/look.json（下次打开这首曲子自动套用）
            slug = os.path.basename(q.get("slug", [""])[0])
            d = os.path.join(LIBRARY, slug)
            if not slug or not os.path.isdir(d):
                self.send_error(404)
                return
            look = json.loads(self._body() or b"{}")
            tmp = os.path.join(d, ".look.json.tmp")
            with open(tmp, "w", encoding="utf-8") as fh:
                json.dump(look, fh, ensure_ascii=False, indent=1)
            os.replace(tmp, os.path.join(d, "look.json"))
        elif url.path == "/api/library/cache":
            # 浏览器合成好的混音缓存：library/<slug>/.cache/<name>（下次加载直接读取，免去几十秒的离线合成）
            slug = os.path.basename(q.get("slug", [""])[0])
            name = os.path.basename(q.get("name", [""])[0])
            d = os.path.join(LIBRARY, slug)
            if not slug or not os.path.isdir(d) or not re.fullmatch(r"[\w-]+\.wav", name):
                self.send_error(404)
                return
            cache = os.path.join(d, ".cache")
            os.makedirs(cache, exist_ok=True)
            kind = name.split("-")[0] + "-"  # 同类旧缓存（合成算法 / MIDI 变了）一并清掉
            for f in os.listdir(cache):
                if f.startswith(kind) and f != name:
                    os.remove(os.path.join(cache, f))
            with open(os.path.join(cache, name), "wb") as fh:
                fh.write(self._body())
        elif url.path == "/api/finalize":
            # 录制完成的视频：先落盘，再用 ffmpeg 转成标准 MP4，返回下载地址
            name = re.sub(r'[\\/:*?"<>|\s]+', "_", q.get("name", ["dancing-notes"])[0]).strip("._") or "dancing-notes"
            os.makedirs(VIDEOS, exist_ok=True)
            raw = os.path.join(VIDEOS, f".raw-{name}")
            left = int(self.headers.get("Content-Length", 0))
            with open(raw, "wb") as fh:
                while left > 0:
                    chunk = self.rfile.read(min(left, 8 << 20))
                    if not chunk:
                        break
                    fh.write(chunk)
                    left -= len(chunk)
            dst = os.path.join(VIDEOS, f"{name}.mp4")
            print(f"finalizing {name}.mp4 ...", flush=True)
            ok, err = finalize_video(raw, dst)
            if ok:
                os.remove(raw)  # 转换失败时保留原始录制文件（.raw-*），不白录
                res = {"ok": True, "url": f"/out/videos/{name}.mp4", "file": f"out/videos/{name}.mp4", "size": os.path.getsize(dst)}
            else:
                res = {"ok": False, "error": err}
            print("finalize", res, flush=True)
            body = json.dumps(res, ensure_ascii=False).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        elif url.path == "/export/report":
            with open(os.path.join(OUT, "report.json"), "wb") as fh:
                fh.write(self._body())
        elif url.path == "/export/audio":
            with open(os.path.join(OUT, "audio.wav"), "wb") as fh:
                fh.write(self._body())
        elif url.path == "/export/done":
            info = {k: v[0] for k, v in q.items()}
            with open(os.path.join(OUT, "done.json"), "w") as fh:
                json.dump(info, fh)
            print("export done", info, flush=True)
        else:
            self.send_error(404)
            return
        self._ok()


if __name__ == "__main__":
    PORT = int(sys.argv[1]) if len(sys.argv) > 1 else PORT
    print(f"跳动音符 · Dancing Notes → http://127.0.0.1:{PORT}  （Ctrl-C 退出）", flush=True)
    if not shutil.which("ffmpeg"):
        print("提示：没有找到 ffmpeg，录制的视频将无法转成标准 MP4（macOS: brew install ffmpeg）", flush=True)
    try:
        ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
    except KeyboardInterrupt:
        pass
