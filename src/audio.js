// 音频：用 abcjs 把曲谱离线合成为钢琴 AudioBuffer，再由我们自己的时钟播放，
// 这样画面与声音共用同一个时间轴，也能把声音接到录屏流里。
const ABCJS = window.ABCJS;

export class Player {
  constructor() {
    this.ctx = new AudioContext();
    this.recDest = this.ctx.createMediaStreamDestination(); // 录制用的音频流
    this.out = this.ctx.createGain(); // 总音量（录制提前结束时在这里淡出）
    this.out.connect(this.ctx.destination);
    this.out.connect(this.recDest);
    this.buffer = null;
    this.src = null;
    this.playing = false;
    this.t0 = 0;      // 暂停时 / 开始播放时的时间轴位置
    this.ctx0 = 0;    // 开始播放时对应的 AudioContext 时间
    this.lead = 0;    // 音乐在时间轴上的起点
    this.total = 0;
  }

  async load(visualObj) {
    this.pause();
    this.buffer = null;
    this.buffer = await this.synthAbc(visualObj);
  }

  /** 用 abcjs 合成，返回 AudioBuffer（不替换当前播放的音频） */
  async synthAbc(visualObj) {
    const synth = new ABCJS.synth.CreateSynth();
    await synth.init({
      visualObj,
      audioContext: this.ctx,
      millisecondsPerMeasure: visualObj.millisecondsPerMeasure(),
      options: {},
    });
    await synth.prime();
    return synth.audioBuffers?.[0] ?? null;
  }

  /** 直接使用已合成好的 AudioBuffer（MIDI 多乐器合成） */
  loadBuffer(buffer) {
    this.pause();
    this.buffer = buffer;
  }

  time() {
    if (!this.playing) return this.t0;
    return Math.max(this.t0, this.t0 + (this.ctx.currentTime - this.ctx0));
  }

  async play() {
    if (this.playing) return;
    if (this.ctx.state !== 'running') await this.ctx.resume();
    if (this.t0 >= this.total) this.t0 = 0;
    this.ctx0 = this.ctx.currentTime + 0.05;
    this.out.gain.cancelScheduledValues(0);
    this.out.gain.setValueAtTime(1, this.ctx.currentTime);
    if (this.buffer) {
      const offset = Math.max(0, this.t0 - this.lead);
      if (offset < this.buffer.duration) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.buffer;
        src.connect(this.out);
        src.start(this.ctx0 + Math.max(0, this.lead - this.t0), offset);
        this.src = src;
      }
    }
    this.playing = true;
  }

  /** 在时间轴 tEnd 处把声音淡出到 0（用时 dur 秒） */
  fadeOutAt(tEnd, dur = 1) {
    if (!this.playing) return;
    const g = this.out.gain, now = this.ctx.currentTime, at = this.ctx0 + (tEnd - this.t0);
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.setValueAtTime(g.value, Math.max(now, at - dur));
    g.linearRampToValueAtTime(0, Math.max(now + 0.05, at));
  }

  pause() {
    if (!this.playing) return;
    this.t0 = Math.min(this.time(), this.total);
    this.playing = false;
    try { this.src?.stop(); } catch {}
    this.src = null;
  }

  async seek(t) {
    const was = this.playing;
    this.pause();
    this.t0 = Math.max(0, Math.min(t, this.total));
    if (was) await this.play();
  }
}
