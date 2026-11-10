// 逐帧精确导出：每一帧按时间渲染（不依赖实时性能，绝不掉帧），
// 并在快门时间内渲染多个子帧取平均，得到真实的运动模糊 → 画面更丝滑。
// 需要配合 tools/export_server.py 运行，最后用 tools/encode.swift 合成 MP4。

function encodeWav(buf, lead, total) {
  const sr = buf.sampleRate;
  const n = Math.ceil(total * sr);
  const off = Math.round(lead * sr);
  const L = buf.getChannelData(0);
  const R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L;
  const out = new DataView(new ArrayBuffer(44 + n * 4));
  const str = (o, s) => [...s].forEach((ch, i) => out.setUint8(o + i, ch.charCodeAt(0)));
  str(0, 'RIFF'); out.setUint32(4, 36 + n * 4, true); str(8, 'WAVE');
  str(12, 'fmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 2, true);
  out.setUint32(24, sr, true); out.setUint32(28, sr * 4, true); out.setUint16(32, 4, true); out.setUint16(34, 16, true);
  str(36, 'data'); out.setUint32(40, n * 4, true);
  for (let i = Math.max(0, -off); i < buf.length && i + off < n; i++) { // off < 0：开头的静音被裁掉
    const p = 44 + (i + off) * 4;
    out.setInt16(p, Math.max(-1, Math.min(1, L[i])) * 32767, true);
    out.setInt16(p + 2, Math.max(-1, Math.min(1, R[i])) * 32767, true);
  }
  return new Blob([out.buffer], { type: 'audio/wav' });
}

export async function exportFrames(stage, player, { fps = 60, width, height, subframes = 4, shutter = 0.5, quality = 0.93, startFrame = 0, onProgress } = {}) {
  [width, height] = width && height ? [width, height] : stage.outputSize(); // 默认按 Look 的画幅（竖屏 1080×1920）
  window.__exporting = true;
  player.pause();
  stage.setFixedSize([width, height]);
  const gl = stage.renderer.domElement;
  // OffscreenCanvas.convertToBlob 比 HTMLCanvas.toBlob 快很多
  const acc = new OffscreenCanvas(width, height);
  const g = acc.getContext('2d');
  try {
    if (startFrame === 0) await fetch('/export/start', { method: 'POST' }); // startFrame>0：断点续传
    if (startFrame === 0 && stage.score?.report) await fetch('/export/report', { method: 'POST', body: JSON.stringify(stage.score.report, null, 2) });
    if (startFrame === 0) await fetch('/export/look', { method: 'POST', body: JSON.stringify(stage.look, null, 2) }); // 记录本次导出所用配置
    if (startFrame === 0 && player.buffer) await fetch('/export/audio', { method: 'POST', body: encodeWav(player.buffer, stage.audioLead, stage.total) });
    const N = Math.ceil(stage.total * fps);
    const inflight = [];
    for (let i = startFrame; i < N; i++) {
      const t = i / fps;
      for (let k = 0; k < subframes; k++) {
        const tt = Math.max(0, t + ((k + 0.5) / subframes - 0.5) * (shutter / fps));
        if (stage.backdrop?._activeVideo) await stage.prepareFrame(tt); // 视频媒体：精确定位到这一帧
        stage.render(tt);
        g.globalAlpha = 1 / (k + 1); // 逐步平均
        g.drawImage(gl, 0, 0, width, height);
      }
      const blob = await acc.convertToBlob({ type: 'image/jpeg', quality });
      inflight.push(fetch(`/export/frame?i=${i}`, { method: 'POST', body: blob }));
      if (inflight.length > 6) await inflight.shift();
      onProgress?.(i + 1, N);
    }
    await Promise.all(inflight);
    await fetch(`/export/done?frames=${N}&fps=${fps}&width=${width}&height=${height}`, { method: 'POST' });
    return N;
  } finally {
    stage.setFixedSize(null);
    window.__exporting = false;
  }
}
