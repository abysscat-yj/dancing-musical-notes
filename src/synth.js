// MIDI 多乐器离线合成：真实乐器采样（midi-js-soundfonts）+ 立体声声像 + 混响 → AudioBuffer
// 全部乐器（含鼓）都会被渲染，速度变化与 MIDI 完全一致。
const SF_BASES = [
  'https://paulrosen.github.io/midi-js-soundfonts/abcjs/',
  'https://paulrosen.github.io/midi-js-soundfonts/FluidR3_GM/',
];
const GM = ('acoustic_grand_piano bright_acoustic_piano electric_grand_piano honkytonk_piano electric_piano_1 electric_piano_2 harpsichord clavinet ' +
  'celesta glockenspiel music_box vibraphone marimba xylophone tubular_bells dulcimer drawbar_organ percussive_organ rock_organ church_organ ' +
  'reed_organ accordion harmonica tango_accordion acoustic_guitar_nylon acoustic_guitar_steel electric_guitar_jazz electric_guitar_clean ' +
  'electric_guitar_muted overdriven_guitar distortion_guitar guitar_harmonics acoustic_bass electric_bass_finger electric_bass_pick fretless_bass ' +
  'slap_bass_1 slap_bass_2 synth_bass_1 synth_bass_2 violin viola cello contrabass tremolo_strings pizzicato_strings orchestral_harp timpani ' +
  'string_ensemble_1 string_ensemble_2 synth_strings_1 synth_strings_2 choir_aahs voice_oohs synth_choir orchestra_hit trumpet trombone tuba ' +
  'muted_trumpet french_horn brass_section synth_brass_1 synth_brass_2 soprano_sax alto_sax tenor_sax baritone_sax oboe english_horn bassoon ' +
  'clarinet piccolo flute recorder pan_flute blown_bottle shakuhachi whistle ocarina lead_1_square lead_2_sawtooth lead_3_calliope lead_4_chiff ' +
  'lead_5_charang lead_6_voice lead_7_fifths lead_8_bass__lead pad_1_new_age pad_2_warm pad_3_polysynth pad_4_choir pad_5_bowed pad_6_metallic ' +
  'pad_7_halo pad_8_sweep fx_1_rain fx_2_soundtrack fx_3_crystal fx_4_atmosphere fx_5_brightness fx_6_goblins fx_7_echoes fx_8_scifi sitar ' +
  'banjo shamisen koto kalimba bagpipe fiddle shanai tinkle_bell agogo steel_drums woodblock taiko_drum melodic_tom synth_drum reverse_cymbal ' +
  'guitar_fret_noise breath_noise seashore bird_tweet telephone_ring helicopter applause gunshot').split(' ');
const NOTE = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const noteName = (p) => NOTE[p % 12] + (Math.floor(p / 12) - 1);

const cache = new Map(); // `${inst}/${pitch}` → Promise<AudioBuffer|null>

function fetchSample(ctx, inst, pitch) {
  const key = `${inst}/${pitch}`;
  if (!cache.has(key)) {
    cache.set(key, (async () => {
      for (const base of SF_BASES) {
        try {
          const r = await fetch(`${base}${inst}-mp3/${noteName(pitch)}.mp3`);
          if (!r.ok) continue;
          return await ctx.decodeAudioData(await r.arrayBuffer());
        } catch { /* 换下一个音源 */ }
      }
      return null;
    })());
  }
  return cache.get(key);
}

/** 找最近的可用采样（极端音域没有采样时，用相邻音变调） */
async function sampleFor(ctx, inst, pitch) {
  for (const off of [0, -1, 1, -2, 2, -3, 3, -5, 5, -7, 7, -12, 12]) {
    const p = pitch + off;
    if (p < 21 || p > 108) continue;
    const b = await fetchSample(ctx, inst, p);
    if (b) return { buffer: b, rate: 2 ** (-off / 12) };
  }
  return null;
}

/** 生成确定性的混响脉冲响应（立体声、指数衰减的噪声） */
function impulse(ctx, secs = 2.6, decay = 3.2) {
  const n = Math.round(ctx.sampleRate * secs);
  const ir = ctx.createBuffer(2, n, ctx.sampleRate);
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
  for (let c = 0; c < 2; c++) {
    const a = ir.getChannelData(c);
    for (let i = 0; i < n; i++) {
      const u = i / n;
      a[i] = rnd() * (1 - u) ** decay * Math.min(1, i / (ctx.sampleRate * 0.012));
    }
  }
  return ir;
}

/**
 * 渲染整首 MIDI。onProgress(msg) 用于显示进度。
 * 返回 AudioBuffer（从音乐第 0 秒开始）。
 */
export async function renderMidi(midi, { sampleRate = 44100, onProgress } = {}) {
  const notes = midi.tracks.flatMap((tr) => tr.notes);
  const total = midi.duration + 3;
  const ctx = new OfflineAudioContext(2, Math.ceil(total * sampleRate), sampleRate);

  // 预加载所有用到的采样
  const jobs = new Map();
  for (const n of notes) {
    const inst = n.ch === 9 ? 'percussion' : GM[n.program] || 'acoustic_grand_piano';
    n.inst = inst;
    const k = `${inst}/${n.pitch}`;
    if (!jobs.has(k)) jobs.set(k, null);
  }
  let done = 0;
  const keys = [...jobs.keys()];
  await Promise.all(keys.map(async (k) => {
    const [inst, p] = k.split('/');
    jobs.set(k, await sampleFor(ctx, inst, +p));
    if (++done % 8 === 0 || done === keys.length) onProgress?.(`下载乐器采样 ${done}/${keys.length}`);
  }));
  onProgress?.('混音中…');

  // 总线：干声 + 混响 → 压缩 → 输出
  const master = ctx.createGain();
  master.gain.value = 0.9;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -30; comp.knee.value = 18; comp.ratio.value = 2.4; comp.attack.value = 0.01; comp.release.value = 0.25;
  const verb = ctx.createConvolver();
  verb.buffer = impulse(ctx);
  const wet = ctx.createGain();
  wet.gain.value = 0.28;
  verb.connect(wet).connect(master);
  master.connect(comp).connect(ctx.destination);

  const buses = new Map();
  const busFor = (n) => {
    const k = `${n.ch}/${n.vol}/${n.pan}`;
    if (!buses.has(k)) {
      const g = ctx.createGain();
      g.gain.value = (n.vol / 127) ** 1.6;
      const pan = ctx.createStereoPanner();
      pan.pan.value = (n.pan - 64) / 64;
      g.connect(pan);
      pan.connect(master);
      pan.connect(verb);
      buses.set(k, g);
    }
    return buses.get(k);
  };

  for (const n of notes) {
    const s = jobs.get(`${n.inst}/${n.pitch}`);
    if (!s) continue;
    const src = ctx.createBufferSource();
    src.buffer = s.buffer;
    src.playbackRate.value = s.rate;
    const env = ctx.createGain();
    const v = 0.55 * (n.vel / 127) ** 1.4;
    const t0 = n.t;
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(v, t0 + 0.006);
    if (n.ch !== 9) {
      const rel = Math.min(0.45, 0.12 + n.d * 0.2);
      const tEnd = t0 + Math.max(0.05, n.d);
      env.gain.setValueAtTime(v, tEnd);
      env.gain.setTargetAtTime(0, tEnd, rel / 3);
      src.start(t0);
      src.stop(Math.min(total, tEnd + rel * 2));
    } else {
      src.start(t0);
    }
    src.connect(env).connect(busFor(n));
  }

  const out = await ctx.startRendering();
  // 归一化到 -1 dBFS
  let peak = 0;
  for (let c = 0; c < out.numberOfChannels; c++) { const a = out.getChannelData(c); for (let i = 0; i < a.length; i++) peak = Math.max(peak, Math.abs(a[i])); }
  if (peak > 0) {
    const g = 0.89 / peak;
    for (let c = 0; c < out.numberOfChannels; c++) { const a = out.getChannelData(c); for (let i = 0; i < a.length; i++) a[i] *= g; }
  }
  return out;
}

/** 合成算法 / 采样源有改动时加 1，旧的混音缓存会自动失效 */
export const SYNTH_VERSION = 1;

/** 字节内容的短哈希（FNV-1a），用来给混音缓存命名 */
export function hashBytes(buf) {
  const a = new Uint8Array(buf);
  let h = 0x811c9dc5;
  for (let i = 0; i < a.length; i++) { h ^= a[i]; h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0') + a.length.toString(16);
}

/** AudioBuffer → 16 bit PCM WAV（混音缓存用） */
export function wavBlob(buf) {
  const ch = buf.numberOfChannels, n = buf.length, sr = buf.sampleRate;
  const out = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const str = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); out.setUint32(4, 36 + n * ch * 2, true); str(8, 'WAVE');
  str(12, 'fmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true);
  out.setUint32(24, sr, true); out.setUint32(28, sr * ch * 2, true); out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true);
  str(36, 'data'); out.setUint32(40, n * ch * 2, true);
  const data = [...Array(ch)].map((_, c) => buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++, o += 2) out.setInt16(o, Math.max(-1, Math.min(1, data[c][i])) * 0x7fff, true);
  return new Blob([out.buffer], { type: 'audio/wav' });
}
