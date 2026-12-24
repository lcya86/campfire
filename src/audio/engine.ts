/**
 * AudioEngine：WebAudio 实时原创音频。
 * - 冷/暖两层自动音乐（按世界暖度交叉淡化）；
 * - 环境声：风 / 海 / 火塘噼啪 / 泉水叮咚（随状态淡入淡出）；
 * - 20 个程序化 SFX + 角色咿呀回应；
 * - 单字念白与提示短句：public/assets/audio/voice/*.mp3（离线合成）经虚拟模块内联为 data URI 解码播放；
 * - 首次用户手势解锁；静音/音量；不使用 speechSynthesis、不请求网络。
 */
import VOICE_CLIPS from 'virtual:voice-clips';
import type { AudioFile, MusicDef } from '../content/schema';
import { bell, blip, createNoiseBuffer, mallet, midiToFreq, noiseBurst, pad, pluck, thump } from './synth';

export interface AudioMix {
  warmth: number;
  fireLit: boolean;
  campfire: boolean;
  waterOut: boolean;
  lampLit: boolean;
  afterglow: boolean;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function base64ToArrayBuffer(dataUri: string): ArrayBuffer {
  const b64 = dataUri.slice(dataUri.indexOf(',') + 1);
  const bin = atob(b64);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

export class AudioEngine {
  private cfg: AudioFile;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicCold: GainNode | null = null;
  private musicWarm: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private ambientBus: GainNode | null = null;
  private voiceBus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private seaGain: GainNode | null = null;
  private fireGain: GainNode | null = null;
  private waterGain: GainNode | null = null;
  private timer: number | null = null;

  private muted = false;
  private volume = 0.8;
  private unlockedFlag = false;
  private failed = false;
  private ducked = false;
  private paused = false;

  private mix: AudioMix = { warmth: 0, fireLit: false, campfire: false, waterOut: false, lampLit: false, afterglow: false };

  private coldStep = 0;
  private warmStep = 0;
  private nextCold = 0;
  private nextWarm = 0;
  private lastTick = 0;
  private crackleAcc = 0;
  private bubbleAcc = 0;

  private voiceBuffers = new Map<string, AudioBuffer>();
  private voiceLoading = new Map<string, Promise<AudioBuffer | null>>();

  constructor(cfg: AudioFile) {
    this.cfg = cfg;
  }

  get unlocked(): boolean {
    return this.unlockedFlag;
  }

  get available(): boolean {
    return !this.failed;
  }

  /** 首次用户手势时调用（浏览器自动播放策略）。 */
  async unlock(): Promise<boolean> {
    if (this.unlockedFlag && this.ctx) {
      if (this.ctx.state === 'suspended') await this.ctx.resume().catch(() => undefined);
      return true;
    }
    if (this.failed) return false;
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) {
        this.failed = true;
        return false;
      }
      const ctx = new Ctor({ latencyHint: 'interactive' });
      this.ctx = ctx;
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : this.volume;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 3;
      comp.attack.value = 0.006;
      comp.release.value = 0.22;
      master.connect(comp);
      comp.connect(ctx.destination);
      this.master = master;

      const bus = (g: number) => {
        const n = ctx.createGain();
        n.gain.value = g;
        n.connect(master);
        return n;
      };
      this.musicCold = bus(0.85);
      this.musicWarm = bus(0.0);
      this.sfxBus = bus(0.9);
      this.ambientBus = bus(1.0);
      this.voiceBus = bus(1.0);
      this.noise = createNoiseBuffer(ctx, 2.2);

      this.buildAmbient(ctx);
      if (ctx.state === 'suspended') await ctx.resume().catch(() => undefined);
      this.unlockedFlag = true;
      this.lastTick = ctx.currentTime;
      this.nextCold = ctx.currentTime + 0.15;
      this.nextWarm = ctx.currentTime + 0.4;
      this.timer = window.setInterval(() => this.tick(), 60);
      return true;
    } catch (e) {
      console.warn('[audio] unlock failed', e);
      this.failed = true;
      return false;
    }
  }

  private buildAmbient(ctx: AudioContext): void {
    const noise = this.noise!;
    const src = (): AudioBufferSourceNode => {
      const s = ctx.createBufferSource();
      s.buffer = noise;
      s.loop = true;
      return s;
    };
    // 冷风：带通噪声 + 慢速起伏
    const wind = src();
    const wf = ctx.createBiquadFilter();
    wf.type = 'bandpass';
    wf.frequency.value = 420;
    wf.Q.value = 0.75;
    const wg = ctx.createGain();
    wg.gain.value = 0.0001;
    wind.connect(wf);
    wf.connect(wg);
    wg.connect(this.ambientBus!);
    wind.start(0);
    this.windGain = wg;
    this.windFilter = wf;

    // 海浪：低通噪声，慢呼吸
    const sea = src();
    const sf = ctx.createBiquadFilter();
    sf.type = 'lowpass';
    sf.frequency.value = 520;
    sf.Q.value = 0.4;
    const sg = ctx.createGain();
    sg.gain.value = 0.0001;
    sea.connect(sf);
    sf.connect(sg);
    sg.connect(this.ambientBus!);
    sea.start(0.3);
    this.seaGain = sg;

    // 火塘：中频噪声底 + 随机噼啪（噼啪在 tick 里触发）
    const fire = src();
    const ff = ctx.createBiquadFilter();
    ff.type = 'bandpass';
    ff.frequency.value = 760;
    ff.Q.value = 0.55;
    const fg = ctx.createGain();
    fg.gain.value = 0.0001;
    fire.connect(ff);
    ff.connect(fg);
    fg.connect(this.ambientBus!);
    fire.start(0.7);
    this.fireGain = fg;

    // 泉水：高频窄带
    const wat = src();
    const waf = ctx.createBiquadFilter();
    waf.type = 'bandpass';
    waf.frequency.value = 1250;
    waf.Q.value = 2.2;
    const wag = ctx.createGain();
    wag.gain.value = 0.0001;
    wat.connect(waf);
    waf.connect(wag);
    wag.connect(this.ambientBus!);
    wat.start(1.1);
    this.waterGain = wag;
  }

  applySettings(patch: { muted?: boolean; volume?: number }): void {
    if (typeof patch.muted === 'boolean') this.muted = patch.muted;
    if (typeof patch.volume === 'number' && Number.isFinite(patch.volume)) this.volume = clamp(patch.volume, 0, 1);
    const ctx = this.ctx;
    if (ctx && this.master) {
      const target = this.muted ? 0 : this.volume;
      this.master.gain.cancelScheduledValues(ctx.currentTime);
      this.master.gain.setTargetAtTime(target, ctx.currentTime, 0.06);
    }
  }

  setMix(mix: Partial<AudioMix>): void {
    this.mix = { ...this.mix, ...mix };
  }

  setPaused(p: boolean): void {
    this.paused = p;
    const ctx = this.ctx;
    if (ctx && ctx.state === 'running' && p) {
      // 暂停时压低环境/音乐，不停掉音效
      this.ducked = true;
    } else {
      this.ducked = false;
    }
  }

  setDucked(d: boolean): void {
    this.ducked = d;
  }

  private tick(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') {
      if (ctx && this.master) this.master.gain.value = this.muted ? 0 : this.volume;
      return;
    }
    const now = ctx.currentTime;
    const dt = Math.min(0.25, Math.max(0, now - this.lastTick));
    this.lastTick = now;

    // ---- 混音目标 ----
    const m = this.mix;
    const warmth = clamp(m.warmth, 0, 1);
    const coldMix = clamp(1 - warmth * 1.3, 0, 1);
    const warmMix = clamp((warmth - 0.16) * 1.5, 0, 1);
    const duck = this.ducked ? 0.45 : 1;
    this.musicCold!.gain.setTargetAtTime(coldMix * 0.85 * duck, now, 0.35);
    this.musicWarm!.gain.setTargetAtTime(warmMix * 0.95 * duck, now, 0.35);
    this.windGain!.gain.setTargetAtTime(0.15 * (1 - warmth * 0.62) * duck, now, 0.6);
    if (this.windFilter) this.windFilter.frequency.setTargetAtTime(420 + Math.sin(now * 0.37) * 110 + Math.sin(now * 0.13) * 70, now, 0.5);
    const wave = 0.07 + 0.045 * (0.5 + 0.5 * Math.sin(now * 0.55));
    this.seaGain!.gain.setTargetAtTime(wave * duck, now, 0.4);
    this.fireGain!.gain.setTargetAtTime((m.fireLit ? (m.campfire ? 0.2 : 0.12) : 0) * duck, now, 0.4);
    this.waterGain!.gain.setTargetAtTime((m.waterOut ? 0.13 : 0) * duck, now, 0.4);

    // ---- 火塘噼啪 ----
    if (m.fireLit) {
      this.crackleAcc += dt;
      const rate = m.campfire ? 0.11 : 0.19;
      while (this.crackleAcc > rate) {
        this.crackleAcc -= rate * (0.5 + Math.random());
        noiseBurst(ctx, this.sfxBus!, this.noise!, now + Math.random() * 0.04, {
          dur: 0.025 + Math.random() * 0.03,
          gain: 0.05 + Math.random() * 0.07,
          type: 'bandpass',
          f0: 1400 + Math.random() * 2400,
          q: 1.4,
        });
      }
    } else this.crackleAcc = 0;

    // ---- 泉水叮咚 ----
    if (m.waterOut) {
      this.bubbleAcc += dt;
      while (this.bubbleAcc > 0.32) {
        this.bubbleAcc -= 0.22 + Math.random() * 0.3;
        const f = 480 + Math.random() * 420;
        blip(ctx, this.sfxBus!, now + Math.random() * 0.05, f, f * 1.7, 0.07, 0.035 + Math.random() * 0.03);
      }
    } else this.bubbleAcc = 0.2;

    // ---- 音乐：冷层 ----
    const cold = this.cfg.music.cold;
    const coldStepDur = (60 / cold.bpm) * cold.stepBeats;
    if (this.nextCold < now - 1) this.nextCold = now + 0.05;
    let guard = 0;
    while (this.nextCold < now + 0.28 && guard++ < 8) {
      this.scheduleCold(ctx, cold, this.coldStep % cold.stepsPerLoop, this.nextCold, coldStepDur);
      this.coldStep++;
      this.nextCold += coldStepDur;
    }
    // ---- 音乐：暖层 ----
    const warm = this.cfg.music.warm;
    const warmStepDur = (60 / warm.bpm) * warm.stepBeats;
    if (this.nextWarm < now - 1) this.nextWarm = now + 0.05;
    guard = 0;
    while (this.nextWarm < now + 0.28 && guard++ < 12) {
      this.scheduleWarm(ctx, warm, this.warmStep % warm.stepsPerLoop, this.nextWarm, warmStepDur);
      this.warmStep++;
      this.nextWarm += warmStepDur;
    }
  }

  private scheduleCold(ctx: AudioContext, m: MusicDef, step: number, time: number, stepDur: number): void {
    const dest = this.musicCold!;
    const noteIdx = m.melody[step % m.melody.length] ?? -1;
    if (noteIdx >= 0) {
      const f = midiToFreq(m.scale[noteIdx]);
      mallet(ctx, dest, time, f, stepDur * 1.7, 0.2 * m.melodyGain * 2.2);
      // 轻微延迟回声（第二声更轻更晚）
      mallet(ctx, dest, time + stepDur * 0.5, f, stepDur * 1.4, 0.07 * m.melodyGain * 2.2);
    }
    const stepsPerChord = Math.max(1, Math.round((4 * m.barsPerChord) / m.stepBeats));
    if (step % stepsPerChord === 0) {
      const chord = m.chords[(step / stepsPerChord) % m.chords.length];
      if (chord) {
        pad(ctx, dest, time, chord.map(midiToFreq), {
          dur: stepsPerChord * stepDur * 1.08 + 1.4,
          attack: 1.5,
          release: 2.2,
          gain: m.padGain * 0.42,
        });
      }
    }
  }

  private scheduleWarm(ctx: AudioContext, m: MusicDef, step: number, time: number, stepDur: number): void {
    const dest = this.musicWarm!;
    const noteIdx = m.melody[step % m.melody.length] ?? -1;
    if (noteIdx >= 0) {
      const f = midiToFreq(m.scale[noteIdx]);
      mallet(ctx, dest, time, f, stepDur * 2.2, 0.22 * m.melodyGain * 2.1);
    }
    const stepsPerChord = Math.max(1, Math.round((4 * m.barsPerChord) / m.stepBeats));
    if (step % stepsPerChord === 0) {
      const chord = m.chords[(step / stepsPerChord) % m.chords.length];
      if (chord) {
        pad(ctx, dest, time, chord.map(midiToFreq), {
          dur: stepsPerChord * stepDur * 1.05 + 0.8,
          attack: 0.9,
          release: 1.6,
          gain: m.padGain * 0.4,
        });
        // 和弦根音轻轻一拨
        pluck(ctx, dest, time, midiToFreq(chord[0]), { type: 'triangle', dur: stepDur * stepsPerChord * 0.9, gain: 0.09, filterFreq: 420 });
      }
    }
    const stepsPerBar = Math.round(4 / m.stepBeats);
    const inBar = step % stepsPerBar;
    // 轻鼓：第 1、3 拍重一点，第 2、4 拍轻一点
    if (inBar % 2 === 0) {
      const strong = inBar === 0 || inBar === stepsPerBar / 2;
      thump(ctx, dest, time, strong ? 118 : 104, strong ? 0.13 : 0.065, 0.14);
    } else {
      noiseBurst(ctx, dest, this.noise!, time, { dur: 0.03, gain: 0.022, type: 'highpass', f0: 5200, q: 0.7 });
    }
    // 八音盒点缀（每两小节一次）
    if (step % (stepsPerBar * 2) === stepsPerBar * 2 - 2) {
      const f = midiToFreq(m.scale[m.scale.length - 1] + 12);
      bell(ctx, dest, time, f, 0.045, 0.8);
    }
  }

  /* ------------------------------ SFX ------------------------------ */

  sfx(name: string): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.sfxBus) return;
    const dest = this.sfxBus;
    const noise = this.noise!;
    const t = ctx.currentTime + 0.008;
    try {
      switch (name) {
        case 'tap':
          blip(ctx, dest, t, 360, 190, 0.07, 0.16, 'sine');
          noiseBurst(ctx, dest, noise, t, { dur: 0.03, gain: 0.05, type: 'bandpass', f0: 1800, q: 1 });
          break;
        case 'cardPick':
          mallet(ctx, dest, t, midiToFreq(76), 0.5, 0.2);
          mallet(ctx, dest, t + 0.07, midiToFreq(81), 0.6, 0.2);
          bell(ctx, dest, t + 0.07, midiToFreq(88), 0.05, 0.5);
          break;
        case 'wrong':
          blip(ctx, dest, t, 250, 196, 0.16, 0.11, 'sine');
          blip(ctx, dest, t + 0.1, 220, 180, 0.16, 0.08, 'sine');
          break;
        case 'stroke':
          noiseBurst(ctx, dest, noise, t, { dur: 0.11, gain: 0.07, type: 'bandpass', f0: 1500, f1: 700, q: 1.2 });
          break;
        case 'strokeDone':
          bell(ctx, dest, t, midiToFreq(88), 0.09, 0.35);
          break;
        case 'traceDone': {
          const notes = [72, 76, 79, 84, 88];
          notes.forEach((n, i) => mallet(ctx, dest, t + i * 0.075, midiToFreq(n), 0.7, 0.17));
          bell(ctx, dest, t + 0.4, midiToFreq(91), 0.07, 0.8);
          break;
        }
        case 'fireLight':
          noiseBurst(ctx, dest, noise, t, { dur: 0.75, gain: 0.24, type: 'lowpass', f0: 260, f1: 1500, q: 0.8, attack: 0.08 });
          noiseBurst(ctx, dest, noise, t + 0.18, { dur: 0.5, gain: 0.12, type: 'bandpass', f0: 900, f1: 380, q: 0.7 });
          thump(ctx, dest, t, 92, 0.22, 0.22);
          for (let i = 0; i < 6; i++) noiseBurst(ctx, dest, noise, t + 0.3 + i * 0.09, { dur: 0.03, gain: 0.07, type: 'bandpass', f0: 1800 + Math.random() * 1600, q: 1.4 });
          break;
        case 'waterOut':
          for (let i = 0; i < 8; i++) {
            const f = 420 + Math.random() * 420;
            blip(ctx, dest, t + i * 0.075, f, f * 1.6, 0.08, 0.09 + Math.random() * 0.04);
          }
          noiseBurst(ctx, dest, noise, t, { dur: 0.7, gain: 0.09, type: 'bandpass', f0: 1500, f1: 1100, q: 1.8 });
          break;
        case 'woodPlace':
          thump(ctx, dest, t, 150, 0.2, 0.14);
          noiseBurst(ctx, dest, noise, t, { dur: 0.06, gain: 0.1, type: 'bandpass', f0: 700, q: 1.2 });
          break;
        case 'campfire':
          noiseBurst(ctx, dest, noise, t, { dur: 1.15, gain: 0.3, type: 'lowpass', f0: 180, f1: 1900, q: 0.8, attack: 0.12 });
          noiseBurst(ctx, dest, noise, t + 0.35, { dur: 0.7, gain: 0.18, type: 'bandpass', f0: 1100, f1: 360, q: 0.7 });
          thump(ctx, dest, t + 0.05, 78, 0.3, 0.34);
          for (let i = 0; i < 12; i++) noiseBurst(ctx, dest, noise, t + 0.5 + i * 0.075, { dur: 0.03, gain: 0.075, type: 'bandpass', f0: 1700 + Math.random() * 2000, q: 1.4 });
          break;
        case 'lampLight': {
          const chord = [84, 88, 91, 96];
          chord.forEach((n, i) => bell(ctx, dest, t + i * 0.06, midiToFreq(n), 0.12, 1.4));
          mallet(ctx, dest, t, midiToFreq(96), 1.2, 0.14);
          noiseBurst(ctx, dest, noise, t, { dur: 0.4, gain: 0.06, type: 'highpass', f0: 4200, q: 0.7 });
          break;
        }
        case 'characterHappy': {
          const notes = [72, 76, 79, 84];
          notes.forEach((n, i) => pluck(ctx, dest, t + i * 0.09, midiToFreq(n), { type: 'triangle', dur: 0.5, gain: 0.15 }));
          break;
        }
        case 'bubble':
          blip(ctx, dest, t, 620, 980, 0.05, 0.1, 'sine');
          break;
        case 'star':
          bell(ctx, dest, t, midiToFreq(96), 0.06, 0.3);
          break;
        case 'page':
          noiseBurst(ctx, dest, noise, t, { dur: 0.22, gain: 0.08, type: 'bandpass', f0: 600, f1: 1700, q: 0.6 });
          break;
        case 'sparkle': {
          const scale = [72, 76, 79, 84, 88];
          for (let i = 0; i < 5; i++) mallet(ctx, dest, t + i * 0.055, midiToFreq(scale[Math.floor(Math.random() * scale.length)] + 12), 0.35, 0.07);
          break;
        }
        case 'splash':
          noiseBurst(ctx, dest, noise, t, { dur: 0.28, gain: 0.12, type: 'bandpass', f0: 1500, f1: 800, q: 1.1 });
          blip(ctx, dest, t + 0.03, 700, 1100, 0.07, 0.07);
          break;
        case 'saved':
          mallet(ctx, dest, t, midiToFreq(79), 0.5, 0.13);
          mallet(ctx, dest, t + 0.12, midiToFreq(84), 0.7, 0.13);
          break;
        case 'open':
          noiseBurst(ctx, dest, noise, t, { dur: 0.16, gain: 0.05, type: 'bandpass', f0: 900, f1: 1500, q: 0.8 });
          mallet(ctx, dest, t + 0.04, midiToFreq(81), 0.35, 0.08);
          break;
        default:
          blip(ctx, dest, t, 520, 680, 0.06, 0.08);
      }
    } catch (e) {
      console.warn('[audio] sfx failed', name, e);
    }
  }

  /** 角色“咿呀”回应（不是语音，是像动物森友会那样的音高小句）。 */
  babble(base: number, range = 80, syllables = 3): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.sfxBus) return;
    const t0 = ctx.currentTime + 0.01;
    for (let i = 0; i < syllables; i++) {
      const f = base + (Math.random() * 2 - 1) * range;
      const up = Math.random() < 0.6;
      blip(ctx, this.sfxBus, t0 + i * 0.105, f, up ? f * 1.22 : f * 0.82, 0.085, 0.075, 'triangle');
    }
  }

  /* ------------------------------ voices ------------------------------ */

  private async loadVoice(key: string): Promise<AudioBuffer | null> {
    const ctx = this.ctx;
    if (!ctx) return null;
    const cached = this.voiceBuffers.get(key);
    if (cached) return cached;
    const pending = this.voiceLoading.get(key);
    if (pending) return pending;
    const uri = (VOICE_CLIPS as Record<string, string | undefined>)[key];
    if (!uri) return null;
    const job = (async () => {
      try {
        const buf = base64ToArrayBuffer(uri);
        const audio = await ctx.decodeAudioData(buf);
        this.voiceBuffers.set(key, audio);
        return audio;
      } catch (e) {
        console.warn('[audio] voice decode failed', key, e);
        return null;
      } finally {
        this.voiceLoading.delete(key);
      }
    })();
    this.voiceLoading.set(key, job);
    return job;
  }

  /** 播放单字念白 / 提示短句（离线合成，内联 data URI）。 */
  voice(key: string, opts: { delay?: number; gain?: number; fallbackSfx?: string } = {}): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.voiceBus) return;
    const start = Math.max(0.01, opts.delay ?? 0);
    void this.loadVoice(key).then((buf) => {
      if (!this.ctx || this.ctx.state !== 'running' || !this.voiceBus) return;
      if (!buf) {
        if (opts.fallbackSfx) this.sfx(opts.fallbackSfx);
        return;
      }
      try {
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        const g = this.ctx.createGain();
        g.gain.value = opts.gain ?? 0.95;
        src.connect(g);
        g.connect(this.voiceBus);
        src.start(this.ctx.currentTime + start);
      } catch (e) {
        console.warn('[audio] voice play failed', key, e);
      }
    });
    if (opts.fallbackSfx) {
      // 解码/启动都失败时的兜底音效（播放前先给一次柔和小铃，不刺耳）
      this.sfx('star');
    }
  }

  /** 预热念白缓冲（开始游戏后调用，不阻塞）。 */
  preloadVoices(): void {
    if (!this.ctx) return;
    for (const key of ['char_huo', 'char_shui', 'char_mu', 'char_deng', 'welcome']) void this.loadVoice(key);
  }

  destroy(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    try {
      void this.ctx?.close();
    } catch {
      /* ignore */
    }
    this.ctx = null;
    this.unlockedFlag = false;
  }
}
