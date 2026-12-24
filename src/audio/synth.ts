/** WebAudio 合成原语：全部音乐/音效/环境声由振荡器 + 噪声实时合成（原创，无采样、无外部音频）。 */

export function midiToFreq(m: number): number {
  return 440 * Math.pow(2, (m - 69) / 12);
}

export function createNoiseBuffer(ctx: BaseAudioContext, seconds = 2): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  // 近似粉噪：白噪 + 一阶低通
  let last = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    last = last * 0.72 + white * 0.28;
    d[i] = white * 0.55 + last * 0.9;
  }
  return buf;
}

export interface PluckOpts {
  type?: OscillatorType;
  dur?: number;
  gain?: number;
  attack?: number;
  detune?: number;
  filterFreq?: number;
  filterType?: BiquadFilterType;
  wet?: AudioNode;
}

/** 拨弦/木琴音色：主音 + 少量泛音，指数衰减。 */
export function pluck(ctx: BaseAudioContext, dest: AudioNode, time: number, freq: number, o: PluckOpts = {}): void {
  const dur = o.dur ?? 0.9;
  const g = o.gain ?? 0.25;
  const osc = ctx.createOscillator();
  osc.type = o.type ?? 'triangle';
  osc.frequency.value = freq;
  if (o.detune) osc.detune.value = o.detune;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, g), time + (o.attack ?? 0.006));
  gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
  let node: AudioNode = osc;
  if (o.filterFreq) {
    const f = ctx.createBiquadFilter();
    f.type = o.filterType ?? 'lowpass';
    f.frequency.value = o.filterFreq;
    osc.connect(f);
    node = f;
  }
  node.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + dur + 0.05);
}

/** 木琴/八音盒：正弦基音 + 两个衰减更快的泛音（带一点“木头敲击”的质感）。 */
export function mallet(ctx: BaseAudioContext, dest: AudioNode, time: number, freq: number, dur = 0.8, gain = 0.22): void {
  const partials: [number, number, number][] = [
    [1, 1, dur],
    [2.0, 0.28, dur * 0.55],
    [3.01, 0.12, dur * 0.32],
    [4.2, 0.06, dur * 0.18],
  ];
  for (const [ratio, amp, d] of partials) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq * ratio;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0003, gain * amp), time + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, time + d);
    osc.connect(g);
    g.connect(dest);
    osc.start(time);
    osc.stop(time + d + 0.05);
  }
}

/** 软铺底和弦：多振荡器 + 低通 + 慢起慢落。 */
export function pad(ctx: BaseAudioContext, dest: AudioNode, time: number, freqs: number[], o: { dur?: number; attack?: number; release?: number; gain?: number } = {}): void {
  const dur = o.dur ?? 6.5;
  const attack = o.attack ?? 1.6;
  const release = o.release ?? 2.4;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, time);
  g.gain.linearRampToValueAtTime(o.gain ?? 0.06, time + attack);
  g.gain.setValueAtTime(o.gain ?? 0.06, time + Math.max(attack + 0.1, dur - release));
  g.gain.linearRampToValueAtTime(0.0001, time + dur);
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 780;
  filter.Q.value = 0.4;
  filter.connect(g);
  g.connect(dest);
  for (const f of freqs) {
    for (const [type, det, amp] of [
      ['triangle', -4, 0.5],
      ['sine', 5, 0.7],
    ] as [OscillatorType, number, number][]) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = f;
      osc.detune.value = det;
      const og = ctx.createGain();
      og.gain.value = amp;
      osc.connect(og);
      og.connect(filter);
      osc.start(time);
      osc.stop(time + dur + 0.1);
    }
  }
}

/** 轻鼓“咚”：正弦下滑。 */
export function thump(ctx: BaseAudioContext, dest: AudioNode, time: number, freq = 120, gain = 0.22, dur = 0.16): void {
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, time);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.45), time + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, time);
  g.gain.exponentialRampToValueAtTime(gain, time + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
  osc.connect(g);
  g.connect(dest);
  osc.start(time);
  osc.stop(time + dur + 0.05);
}

/** 滤波噪声（呼啦/沙沙/水花/轻扫）。 */
export function noiseBurst(
  ctx: BaseAudioContext,
  dest: AudioNode,
  noise: AudioBuffer,
  time: number,
  o: { dur?: number; gain?: number; type?: BiquadFilterType; f0?: number; f1?: number; q?: number; attack?: number },
): void {
  const dur = o.dur ?? 0.25;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = o.type ?? 'bandpass';
  filter.Q.value = o.q ?? 0.9;
  const f0 = o.f0 ?? 800;
  const f1 = o.f1 ?? f0;
  filter.frequency.setValueAtTime(f0, time);
  if (f1 !== f0) filter.frequency.exponentialRampToValueAtTime(Math.max(40, f1), time + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, time);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0003, o.gain ?? 0.2), time + (o.attack ?? 0.012));
  g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
  src.connect(filter);
  filter.connect(g);
  g.connect(dest);
  src.start(time, Math.random() * 1.2);
  src.stop(time + dur + 0.05);
}

/** 小铃铛/钟。 */
export function bell(ctx: BaseAudioContext, dest: AudioNode, time: number, freq: number, gain = 0.18, dur = 0.9): void {
  const partials: [number, number, number][] = [
    [1, 1, dur],
    [2.76, 0.4, dur * 0.5],
    [5.4, 0.18, dur * 0.28],
  ];
  for (const [ratio, amp, d] of partials) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq * ratio;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0003, gain * amp), time + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, time + d);
    osc.connect(g);
    g.connect(dest);
    osc.start(time);
    osc.stop(time + d + 0.05);
  }
}

/** 短促气泡音（水/咿呀）。 */
export function blip(ctx: BaseAudioContext, dest: AudioNode, time: number, f0: number, f1: number, dur = 0.09, gain = 0.16, type: OscillatorType = 'sine'): void {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(f0, time);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, f1), time + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, time);
  g.gain.exponentialRampToValueAtTime(gain, time + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
  osc.connect(g);
  g.connect(dest);
  osc.start(time);
  osc.stop(time + dur + 0.04);
}
