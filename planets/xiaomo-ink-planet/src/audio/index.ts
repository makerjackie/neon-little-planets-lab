import type { InkCue, InkSound } from '../contracts';

/**
 * Authentic Chinese ink-wash & real cat soundscape engine for
 * 《小墨 · 水墨屋顶猫星球》 (Xiaomo: Ink Rooftop Cat Planet).
 *
 * Audio assets in `public/audio/` are generated via Volcano Engine Seed Audio 1.0
 * (`seed-audio-1.0`) and decoded asynchronously on first user gesture (`unlock()`):
 *   - `bgm-ink.mp3`: serene 42s guqin + bamboo xiao instrumental seamless loop
 *   - `amb-bamboo.mp3`: tranquil 14s bamboo grove breeze + koi pond ripple seamless loop
 *   - `sfx-meow.mp3`, `sfx-purr.mp3`, `sfx-swipe.mp3`, `sfx-pot.mp3`,
 *     `sfx-jump.mp3`, `sfx-join.mp3`, `sfx-seal.mp3`
 *
 * Features:
 *   - Dynamic parade bloom via `setProgress(recruited, finale)` (0..4 cats + finale)
 *     that gently opens warmth, airiness, and volume on the guqin/xiao mix.
 *   - Subtle natural pitch jitter (`0.95..1.06`) on repeated cues.
 *   - Complete procedural Chinese pentatonic WebAudio fallback so offline or
 *     headless environments run with ZERO console errors or unhandled rejections.
 */

type SampleKey =
  | 'bgm_ink'
  | 'amb_bamboo'
  | 'sfx_meow'
  | 'sfx_purr'
  | 'sfx_swipe'
  | 'sfx_pot'
  | 'sfx_jump'
  | 'sfx_join'
  | 'sfx_seal';

const SAMPLE_FILES: Readonly<Record<SampleKey, string>> = {
  bgm_ink: 'bgm-ink.mp3',
  amb_bamboo: 'amb-bamboo.mp3',
  sfx_meow: 'sfx-meow.mp3',
  sfx_purr: 'sfx-purr.mp3',
  sfx_swipe: 'sfx-swipe.mp3',
  sfx_pot: 'sfx-pot.mp3',
  sfx_jump: 'sfx-jump.mp3',
  sfx_join: 'sfx-join.mp3',
  sfx_seal: 'sfx-seal.mp3',
};

// D major pentatonic (宮商角徵羽) frequencies for procedural guqin fallback
const INK_PENTATONIC = [
  293.66, // D4
  329.63, // E4
  369.99, // F#4
  440.0,  // A4
  493.88, // B4
  587.33, // D5
  659.25, // E5
  739.99, // F#5
  880.0,  // A5
] as const;

interface SamplePlayOptions {
  gain?: number;
  rateMin?: number;
  rateMax?: number;
  delaySend?: number;
  maxDuration?: number;
  offset?: number;
}

function resolveAudioUrl(filename: string): string {
  const env = (import.meta as { env?: { BASE_URL?: string } }).env;
  const base = (env?.BASE_URL ?? '/').replace(/\/?$/, '/');
  return `${base}audio/${filename}`;
}

function randRange(min: number, max: number): number {
  return min + Math.random() * Math.max(0, max - min);
}

class InkSoundEngine implements InkSound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private delayIn: GainNode | null = null;

  private bgmFilter: BiquadFilterNode | null = null;
  private bgmShelf: BiquadFilterNode | null = null;
  private bgmGain: GainNode | null = null;
  private realAmbGain: GainNode | null = null;
  private synthAmbGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private readonly buffers = new Map<SampleKey, AudioBuffer>();
  private assetsRequested = false;
  private bgmStarted = false;
  private ambStarted = false;
  private fallbackTimer: ReturnType<typeof setInterval> | null = null;
  private fallbackStep = 0;

  private muted = false;
  private hidden = false;
  private recruited = 0;
  private finale = false;

  private lastStepAt = 0;
  private lastSplashAt = 0;
  private lastButterflyAt = 0;

  constructor() {
    if (typeof document !== 'undefined') {
      this.hidden = Boolean(document.hidden);
      document.addEventListener('visibilitychange', () => {
        this.hidden = Boolean(document.hidden);
        this.syncMasterGain();
      });
    }
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      try {
        this.ctx = new Ctx();
        this.buildGraph();
      } catch {
        this.ctx = null;
        return;
      }
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {
        /* ignore browser autoplay gesture restriction */
      });
    }

    this.ensureAssetsLoading();
    this.ensureFallbackBgmLoop();
    this.syncMasterGain();
    this.syncMixLevels();
  }

  setMuted(muted: boolean): void {
    this.muted = Boolean(muted);
    if (!this.muted) this.unlock();
    this.syncMasterGain();
  }

  isMuted(): boolean {
    return this.muted;
  }

  setProgress(recruited: number, finale: boolean): void {
    const clamped = Number.isFinite(recruited) ? Math.max(0, Math.min(4, Math.round(recruited))) : 0;
    this.recruited = clamped;
    this.finale = Boolean(finale);
    this.syncMixLevels();
  }

  cue(name: InkCue): void {
    if (this.effectiveMuted) return;
    this.unlock();
    const ctx = this.ctx;
    if (!ctx || !this.master || ctx.state === 'closed') return;

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();

    switch (name) {
      case 'meow': {
        if (!this.playSample('sfx_meow', { gain: 0.66, rateMin: 0.95, rateMax: 1.06, delaySend: 0.14 })) {
          this.synthMeow();
        }
        break;
      }

      case 'purr': {
        if (!this.playSample('sfx_purr', { gain: 0.62, rateMin: 0.95, rateMax: 1.05, delaySend: 0.06 })) {
          this.synthPurr();
        }
        break;
      }

      case 'jump': {
        if (!this.playSample('sfx_jump', { gain: 0.56, rateMin: 0.95, rateMax: 1.06, delaySend: 0.06 })) {
          this.synthJump(1.0);
        }
        break;
      }

      case 'pounce': {
        const jumped = this.playSample('sfx_jump', {
          gain: 0.54,
          rateMin: 1.12,
          rateMax: 1.21,
          delaySend: 0.1,
        });
        const swiped = this.playSample('sfx_swipe', {
          gain: 0.26,
          rateMin: 1.2,
          rateMax: 1.32,
          delaySend: 0.12,
          maxDuration: 0.65,
        });
        if (!jumped && !swiped) {
          this.synthJump(1.24);
          this.synthBrushWhoosh(0.045, 0.22);
        }
        break;
      }

      case 'swipe': {
        if (!this.playSample('sfx_swipe', { gain: 0.64, rateMin: 0.95, rateMax: 1.06, delaySend: 0.1 })) {
          this.synthBrushWhoosh(0.068, 0.28);
          this.synthSoftTap(320, 0.04, 0.055);
        }
        break;
      }

      case 'pot_break': {
        if (!this.playSample('sfx_pot', { gain: 0.7, rateMin: 0.95, rateMax: 1.06, delaySend: 0.16 })) {
          this.synthPotClink();
        }
        break;
      }

      case 'butterfly': {
        if (nowMs - this.lastButterflyAt < 160) return;
        this.lastButterflyAt = nowMs;
        const played = this.playSample('sfx_join', {
          gain: 0.34,
          rateMin: 1.34,
          rateMax: 1.48,
          delaySend: 0.24,
          maxDuration: 0.95,
        });
        if (!played) {
          this.synthGuqinPluck(739.99 * randRange(0.98, 1.03), 0.036, 0.9, true);
          this.scheduleCueTimeout(() => {
            this.synthGuqinPluck(880.0 * randRange(0.98, 1.03), 0.03, 1.1, true);
          }, 75);
        }
        break;
      }

      case 'cat_join': {
        if (!this.playSample('sfx_join', { gain: 0.74, rateMin: 0.96, rateMax: 1.05, delaySend: 0.24 })) {
          const arpeggio = [293.66, 369.99, 440.0, 587.33, 739.99];
          arpeggio.forEach((freq, i) => {
            this.scheduleCueTimeout(() => {
              this.synthGuqinPluck(freq, 0.062 - i * 0.005, 1.8 + i * 0.14, true);
            }, i * 82);
          });
        }
        break;
      }

      case 'splash': {
        if (nowMs - this.lastSplashAt < 130) return;
        this.lastSplashAt = nowMs;
        this.synthSplash();
        break;
      }

      case 'step': {
        if (nowMs - this.lastStepAt < 110) return;
        this.lastStepAt = nowMs;
        this.synthRooftopStep();
        break;
      }

      case 'finale_seal': {
        this.finale = true;
        this.syncMixLevels();
        if (!this.playSample('sfx_seal', { gain: 0.82, rateMin: 0.99, rateMax: 1.02, delaySend: 0.28 })) {
          this.synthFinaleSeal();
        }
        break;
      }
    }
  }

  private get effectiveMuted(): boolean {
    return this.muted || this.hidden;
  }

  private scheduleCueTimeout(fn: () => void, ms: number): void {
    setTimeout(() => {
      if (!this.effectiveMuted && this.ctx && this.ctx.state === 'running') {
        fn();
      }
    }, ms);
  }

  private buildGraph(): void {
    const ctx = this.ctx!;

    // Soft safety limiter so layered BGM + bamboo wind + playful cues never clip
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -3.0;
    limiter.knee.value = 12.0;
    limiter.ratio.value = 4.0;
    limiter.attack.value = 0.006;
    limiter.release.value = 0.15;
    limiter.connect(ctx.destination);

    const master = ctx.createGain();
    master.gain.value = this.effectiveMuted ? 0 : 0.82;
    master.connect(limiter);
    this.master = master;

    const sfxBus = ctx.createGain();
    sfxBus.gain.value = 0.94;
    sfxBus.connect(master);
    this.sfxBus = sfxBus;

    // Gentle misty courtyard delay bus for guqin harmonics & jade chime shimmer
    const delay = ctx.createDelay(1.0);
    delay.delayTime.value = 0.36;
    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 2100;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.25;
    const delayOut = ctx.createGain();
    delayOut.gain.value = 0.3;
    const delayIn = ctx.createGain();
    delayIn.gain.value = 1.0;

    delayIn.connect(delay);
    delay.connect(damp);
    damp.connect(feedback);
    feedback.connect(delay);
    damp.connect(delayOut);
    delayOut.connect(master);
    this.delayIn = delayIn;

    // BGM chain: lowpass + gentle airy high-shelf that bloom as cats join (0 -> 4 -> finale)
    const bgmFilter = ctx.createBiquadFilter();
    bgmFilter.type = 'lowpass';
    bgmFilter.frequency.value = 4600;
    bgmFilter.Q.value = 0.55;

    const bgmShelf = ctx.createBiquadFilter();
    bgmShelf.type = 'highshelf';
    bgmShelf.frequency.value = 2600;
    bgmShelf.gain.value = -1.2;

    const bgmGain = ctx.createGain();
    bgmGain.gain.value = 0.0;

    bgmFilter.connect(bgmShelf);
    bgmShelf.connect(bgmGain);
    bgmGain.connect(master);
    this.bgmFilter = bgmFilter;
    this.bgmShelf = bgmShelf;
    this.bgmGain = bgmGain;

    // Real bamboo wind & pond ambience bus (fades in once `amb-bamboo.mp3` decodes)
    const realAmbGain = ctx.createGain();
    realAmbGain.gain.value = 0.0;
    realAmbGain.connect(master);
    this.realAmbGain = realAmbGain;

    // Reusable 4s soft pink noise buffer for rooftop steps, brush whoosh & fallback wind
    const len = ctx.sampleRate * 4;
    const noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = noise.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.996 * b0 + white * 0.03;
      b1 = 0.984 * b1 + white * 0.034;
      b2 = 0.945 * b2 + white * 0.05;
      ch[i] = (b0 + b1 + b2 + white * 0.022) * 0.85;
    }
    this.noiseBuffer = noise;

    // Procedural bamboo-breeze fallback (crossfades cleanly to 0 once `amb-bamboo.mp3` loads)
    const synthAmbGain = ctx.createGain();
    synthAmbGain.gain.value = 0.055;
    synthAmbGain.connect(master);
    this.synthAmbGain = synthAmbGain;

    const breeze = ctx.createBufferSource();
    breeze.buffer = noise;
    breeze.loop = true;

    const breezeFilter = ctx.createBiquadFilter();
    breezeFilter.type = 'bandpass';
    breezeFilter.frequency.value = 520;
    breezeFilter.Q.value = 0.85;

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 1 / 6.4;
    const lfoAmp = ctx.createGain();
    lfoAmp.gain.value = 170;
    lfo.connect(lfoAmp);
    lfoAmp.connect(breezeFilter.frequency);

    breeze.connect(breezeFilter);
    breezeFilter.connect(synthAmbGain);
    breeze.start();
    lfo.start();
  }

  private ensureAssetsLoading(): void {
    if (this.assetsRequested || !this.ctx || typeof fetch !== 'function') return;
    this.assetsRequested = true;

    const entries = Object.entries(SAMPLE_FILES) as [SampleKey, string][];
    for (const [key, filename] of entries) {
      void this.loadSample(key, filename);
    }
  }

  private isCtxClosed(ctx: AudioContext | null): boolean {
    return !ctx || ctx.state === 'closed';
  }

  private async loadSample(key: SampleKey, filename: string): Promise<void> {
    if (this.isCtxClosed(this.ctx)) return;
    try {
      const response = await fetch(resolveAudioUrl(filename));
      if (!response.ok) return;
      const contentType = response.headers.get('content-type') ?? '';
      if (contentType.includes('text/html')) return;
      const data = await response.arrayBuffer();
      const ctx = this.ctx;
      if (this.isCtxClosed(ctx) || data.byteLength === 0) return;
      const decoded = await ctx!.decodeAudioData(data);
      if (this.isCtxClosed(this.ctx)) return;
      this.buffers.set(key, decoded);
      this.onSampleLoaded(key, decoded);
    } catch {
      // Graceful silent fallback to procedural WebAudio (e.g. headless / offline)
    }
  }

  private onSampleLoaded(key: SampleKey, buffer: AudioBuffer): void {
    if (!this.ctx || this.ctx.state === 'closed') return;

    if (key === 'bgm_ink' && !this.bgmStarted && this.bgmFilter) {
      this.bgmStarted = true;
      this.stopFallbackBgmLoop();
      this.startLoopingBuffer(buffer, this.bgmFilter);
      this.syncMixLevels();
    } else if (key === 'amb_bamboo' && !this.ambStarted && this.realAmbGain) {
      this.ambStarted = true;
      this.startLoopingBuffer(buffer, this.realAmbGain);
      this.syncMixLevels();
    }
  }

  private startLoopingBuffer(buffer: AudioBuffer, target: AudioNode): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state === 'closed') return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.connect(target);
      src.start(0);
    } catch {
      /* ignore if context closed */
    }
  }

  private ensureFallbackBgmLoop(): void {
    if (this.bgmStarted || this.fallbackTimer !== null) return;
    this.fallbackTimer = setInterval(() => {
      if (this.bgmStarted || !this.ctx || this.ctx.state === 'closed') {
        this.stopFallbackBgmLoop();
        return;
      }
      if (this.effectiveMuted || this.ctx.state !== 'running') return;
      const idx = (this.fallbackStep * 3 + Math.floor(Math.random() * 2)) % INK_PENTATONIC.length;
      this.fallbackStep++;
      const freq = INK_PENTATONIC[idx];
      const bloom = 1 + this.recruited * 0.08 + (this.finale ? 0.2 : 0);
      this.synthGuqinPluck(freq, 0.026 * bloom, 2.4, true);
      if (this.recruited >= 2 && this.fallbackStep % 2 === 0) {
        const fifth = INK_PENTATONIC[Math.min(INK_PENTATONIC.length - 1, idx + 2)];
        this.scheduleCueTimeout(() => {
          this.synthGuqinPluck(fifth, 0.018 * bloom, 2.0, true);
        }, 420);
      }
    }, 3400);
  }

  private stopFallbackBgmLoop(): void {
    if (this.fallbackTimer !== null) {
      clearInterval(this.fallbackTimer);
      this.fallbackTimer = null;
    }
  }

  private syncMasterGain(): void {
    if (!this.ctx || !this.master || this.ctx.state === 'closed') return;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(this.effectiveMuted ? 0 : 0.82, now, 0.075);
    this.syncMixLevels();
  }

  private syncMixLevels(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state === 'closed') return;
    const now = ctx.currentTime;
    const progress = this.recruited / 4; // 0 .. 1

    // 1. Ambience handoff: procedural breeze -> real `amb-bamboo.mp3`
    if (this.synthAmbGain) {
      const target = this.effectiveMuted || this.ambStarted ? 0.0 : 0.055;
      this.synthAmbGain.gain.cancelScheduledValues(now);
      this.synthAmbGain.gain.setTargetAtTime(target, now, 0.85);
    }
    if (this.realAmbGain) {
      const target = !this.ambStarted ? 0.0 : this.finale ? 0.17 : 0.22;
      this.realAmbGain.gain.cancelScheduledValues(now);
      this.realAmbGain.gain.setTargetAtTime(target, now, 1.1);
    }

    // 2. BGM brightness & warmth bloom as recruited ink cats grow (0 -> 4 -> finale)
    if (this.bgmFilter) {
      const cutoff = this.finale ? 18000 : 4600 + progress * 10800;
      this.bgmFilter.frequency.cancelScheduledValues(now);
      this.bgmFilter.frequency.setTargetAtTime(cutoff, now, 1.25);
    }
    if (this.bgmShelf) {
      const shelfDb = this.finale ? 2.8 : -1.2 + progress * 3.0;
      this.bgmShelf.gain.cancelScheduledValues(now);
      this.bgmShelf.gain.setTargetAtTime(shelfDb, now, 1.25);
    }
    if (this.bgmGain) {
      const vol = !this.bgmStarted ? 0.0 : this.finale ? 0.44 : 0.27 + progress * 0.13;
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setTargetAtTime(vol, now, 1.2);
    }
  }

  private playSample(key: SampleKey, opts: SamplePlayOptions = {}): boolean {
    const ctx = this.ctx;
    const bus = this.sfxBus;
    const buffer = this.buffers.get(key);
    if (!ctx || !bus || !buffer || ctx.state === 'closed') return false;

    try {
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = buffer;

      const rate = randRange(opts.rateMin ?? 0.95, opts.rateMax ?? 1.06);
      src.playbackRate.setValueAtTime(rate, now);

      const peak = opts.gain ?? 0.62;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(peak, now + 0.008);

      const offset = opts.offset ?? 0;
      const maxDur = opts.maxDuration;
      if (maxDur !== undefined && maxDur > 0.05) {
        const fadeStart = now + Math.max(0.02, maxDur - 0.08);
        env.gain.setValueAtTime(peak, fadeStart);
        env.gain.exponentialRampToValueAtTime(0.0001, now + maxDur);
      }

      src.connect(env);
      env.connect(bus);

      let sendNode: GainNode | null = null;
      const delaySend = opts.delaySend ?? 0;
      if (delaySend > 0 && this.delayIn) {
        sendNode = ctx.createGain();
        sendNode.gain.setValueAtTime(delaySend, now);
        env.connect(sendNode);
        sendNode.connect(this.delayIn);
      }

      src.onended = () => {
        try {
          src.disconnect();
          env.disconnect();
          sendNode?.disconnect();
        } catch {
          /* ignore */
        }
      };

      if (maxDur !== undefined) {
        src.start(now, offset, maxDur * rate);
      } else {
        src.start(now, offset);
      }
      return true;
    } catch {
      return false;
    }
  }

  // ---- Procedural Chinese Ink-Wash & Cat Fallbacks (zero-error offline/headless) ----

  private synthGuqinPluck(freq: number, peak: number, decay: number, sendDelay: boolean): void {
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus || ctx.state === 'closed') return;
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq * 1.008, now);
    osc1.frequency.exponentialRampToValueAtTime(freq, now + 0.04);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, now);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(freq * 5.2, now);
    lp.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 1.4), now + decay * 0.7);

    const g1 = ctx.createGain();
    g1.gain.setValueAtTime(0.0001, now);
    g1.gain.linearRampToValueAtTime(peak, now + 0.012);
    g1.gain.exponentialRampToValueAtTime(0.0001, now + decay);

    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.0001, now);
    g2.gain.linearRampToValueAtTime(peak * 0.22, now + 0.01);
    g2.gain.exponentialRampToValueAtTime(0.0001, now + decay * 0.45);

    osc1.connect(lp);
    lp.connect(g1);
    osc2.connect(g2);
    g1.connect(bus);
    g2.connect(bus);
    if (sendDelay && this.delayIn) g1.connect(this.delayIn);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + decay + 0.06);
    osc2.stop(now + decay * 0.5 + 0.06);
  }

  private synthMeow(): void {
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus || ctx.state === 'closed') return;
    const now = ctx.currentTime;
    const pitch = randRange(0.95, 1.06);

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(540 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(890 * pitch, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(620 * pitch, now + 0.42);

    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(1250 * pitch, now);
    formant.frequency.exponentialRampToValueAtTime(1750 * pitch, now + 0.16);
    formant.frequency.exponentialRampToValueAtTime(1050 * pitch, now + 0.42);
    formant.Q.value = 3.2;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.46);

    osc.connect(formant);
    formant.connect(gain);
    gain.connect(bus);
    if (this.delayIn) gain.connect(this.delayIn);

    osc.start(now);
    osc.stop(now + 0.5);
  }

  private synthPurr(): void {
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus || ctx.state === 'closed') return;
    const now = ctx.currentTime;

    const carrier = ctx.createOscillator();
    carrier.type = 'sawtooth';
    carrier.frequency.setValueAtTime(82 * randRange(0.95, 1.05), now);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;

    const am = ctx.createOscillator();
    am.type = 'sine';
    am.frequency.value = 25;
    const amDepth = ctx.createGain();
    amDepth.gain.value = 0.032;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.055, now + 0.12);
    gain.gain.setValueAtTime(0.052, now + 0.72);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.05);

    carrier.connect(lp);
    lp.connect(gain);
    am.connect(amDepth);
    amDepth.connect(gain.gain);
    gain.connect(bus);

    carrier.start(now);
    am.start(now);
    carrier.stop(now + 1.1);
    am.stop(now + 1.1);
  }

  private synthJump(pitchScale: number): void {
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus || ctx.state === 'closed') return;
    const now = ctx.currentTime;
    const p = pitchScale * randRange(0.96, 1.05);

    this.synthSoftTap(360 * p, 0.045, 0.055);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240 * p, now);
    osc.frequency.exponentialRampToValueAtTime(520 * p, now + 0.12);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.05, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

    osc.connect(g);
    g.connect(bus);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  private synthBrushWhoosh(peak: number, dur: number): void {
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus || !this.noiseBuffer || ctx.state === 'closed') return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(620, now);
    bp.frequency.exponentialRampToValueAtTime(1950, now + dur * 0.45);
    bp.frequency.exponentialRampToValueAtTime(780, now + dur);
    bp.Q.value = 1.4;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + dur * 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(bp);
    bp.connect(g);
    g.connect(bus);
    src.start(now, Math.random() * 1.5, dur + 0.04);
  }

  private synthPotClink(): void {
    const pitch = randRange(0.95, 1.06);
    const clinks = [
      { delay: 0, freq: 1120 * pitch, amp: 0.06 },
      { delay: 85, freq: 860 * pitch, amp: 0.048 },
      { delay: 170, freq: 1380 * pitch, amp: 0.036 },
    ];
    this.synthSoftTap(740 * pitch, 0.06, 0.075);
    for (const c of clinks) {
      this.scheduleCueTimeout(() => {
        this.synthGuqinPluck(c.freq, c.amp, 0.28, false);
      }, c.delay);
    }
  }

  private synthSplash(): void {
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus || ctx.state === 'closed') return;
    const now = ctx.currentTime;
    const p = randRange(0.92, 1.1);

    this.synthSoftTap(1180 * p, 0.038, 0.09);

    const drop = ctx.createOscillator();
    drop.type = 'sine';
    drop.frequency.setValueAtTime(380 * p, now);
    drop.frequency.exponentialRampToValueAtTime(920 * p, now + 0.09);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.03, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);

    drop.connect(g);
    g.connect(bus);
    drop.start(now);
    drop.stop(now + 0.14);
  }

  private synthRooftopStep(): void {
    const pitch = randRange(0.92, 1.12);
    // Subtle terracotta roof tile paw tap
    this.synthSoftTap(310 * pitch, 0.022, 0.042);
    this.synthSoftTap(980 * pitch, 0.01, 0.024);
  }

  private synthSoftTap(cutoff: number, peak: number, dur: number): void {
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus || !this.noiseBuffer || ctx.state === 'closed') return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(cutoff, now);
    bp.Q.value = 1.6;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(bp);
    bp.connect(g);
    g.connect(bus);
    src.start(now, Math.random() * 2.5, dur + 0.02);
  }

  private synthFinaleSeal(): void {
    this.synthBrushWhoosh(0.08, 0.65);
    const chord = [293.66, 440.0, 587.33, 739.99, 880.0];
    chord.forEach((freq, i) => {
      this.scheduleCueTimeout(() => {
        this.synthGuqinPluck(freq, 0.075 - i * 0.006, 3.2, true);
      }, i * 165);
    });
  }
}

export function createInkSound(): InkSound {
  return new InkSoundEngine();
}
