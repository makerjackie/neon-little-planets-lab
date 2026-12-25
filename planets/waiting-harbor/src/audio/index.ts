import type { Vector3 } from 'three';

/** Hybrid real-sample + procedural WebAudio soundscape for Little Planet: Waiting Harbor.
 * - Asynchronously loads & decodes compressed MP3 assets from `${BASE_URL}audio/` on first unlock():
 *     - Continuous seamless dusk harbor sea ambience (`amb-sea.mp3`)
 *     - Two seamless pure-instrumental BGM loops (`bgm-harbor.mp3`, `bgm-finale.mp3`)
 *       with smooth crossfades driven by story progression:
 *         * Initial harbor -> calm `bgm-harbor`
 *         * `clock_freed` -> brighter/warmer `bgm-harbor` presence
 *         * `beacon_opened` -> smooth crossfade into hopeful `bgm-finale`
 *         * `boat_sailed` / `finale_sail` -> radiant elevated `bgm-finale` bloom
 *     - Tactile real foley SFX (`wind_call`, `clock`, `lighthouse`, `rope`, `cat`, `ticket`,
 *       `glide`, `boat`, plus graceful aliases) with subtle pitch variation (`0.96..1.05`).
 * - Preserves 100% graceful procedural WebAudio fallback while assets load or if decoding fails
 *   (e.g. headless tests / offline), with zero uncaught promise rejections or console errors. */

type SampleKey =
  | 'amb_sea'
  | 'bgm_harbor'
  | 'bgm_finale'
  | 'sfx_windcall'
  | 'sfx_clock'
  | 'sfx_lighthouse'
  | 'sfx_rope'
  | 'sfx_cat'
  | 'sfx_ticket'
  | 'sfx_glide'
  | 'sfx_boat';

const SAMPLE_FILES: Readonly<Record<SampleKey, string>> = {
  amb_sea: 'amb-sea.mp3',
  bgm_harbor: 'bgm-harbor.mp3',
  bgm_finale: 'bgm-finale.mp3',
  sfx_windcall: 'sfx-windcall.mp3',
  sfx_clock: 'sfx-clock.mp3',
  sfx_lighthouse: 'sfx-lighthouse.mp3',
  sfx_rope: 'sfx-rope.mp3',
  sfx_cat: 'sfx-cat.mp3',
  sfx_ticket: 'sfx-ticket.mp3',
  sfx_glide: 'sfx-glide.mp3',
  sfx_boat: 'sfx-boat.mp3',
};

// D major / B minor coastal twilight pentatonic frequencies (Hz) for procedural fallback & UI tones
const HARBOR_SCALE = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25, 739.99, 880.0];
const CLOCK_CHIME_PATTERNS: readonly (readonly number[])[] = [
  [587.33, 739.99, 880.0],
  [440.0, 587.33, 739.99],
  [493.88, 659.25, 739.99],
  [587.33, 440.0, 659.25],
];
const FINALE_MOTIF = [587.33, 659.25, 739.99, 880.0, 739.99, 659.25, 493.88, 587.33];

interface SamplePlayOptions {
  gain?: number;
  rateMin?: number;
  rateMax?: number;
  delaySend?: number;
}

function resolveAudioUrl(filename: string): string {
  const env = (import.meta as { env?: { BASE_URL?: string } }).env;
  const base = (env?.BASE_URL ?? '/').replace(/\/?$/, '/');
  return `${base}audio/${filename}`;
}

export class GameSound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private synthAmbientGain: GainNode | null = null;
  private realAmbientGain: GainNode | null = null;
  private bgmHarborGain: GainNode | null = null;
  private bgmHarborFilter: BiquadFilterNode | null = null;
  private bgmFinaleGain: GainNode | null = null;
  private delayIn: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private padGain: GainNode | null = null;

  private readonly buffers = new Map<SampleKey, AudioBuffer>();
  private assetsRequested = false;
  private realAmbStarted = false;
  private bgmHarborStarted = false;
  private bgmFinaleStarted = false;

  private enabled = true;
  private paused = false;
  private clockLayerUnlocked = false;
  private beaconLayerUnlocked = false;
  private finaleMode = false;
  private musicTimer = 2.4;
  private clockChimeTimer = 3.2;
  private clockPatternStep = 0;
  private motifStep = 0;
  private stepAccum = 0;
  private lastPos: { x: number; y: number; z: number } | null = null;
  private ropeStep = 0;

  constructor() {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        this.setPaused(document.hidden);
      });
    }
  }

  /** Lazily initialize and resume AudioContext on the first user gesture, and prefetch real audio. */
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
        /* ignore autoplay lock */
      });
    }
    this.ensureAssetsLoading();
    this.syncMasterGain();
    this.syncMixLevels();
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (enabled) this.unlock();
    this.syncMasterGain();
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.syncMasterGain();
  }

  /** Sync layered soundtrack progression with story facts. */
  setStoryLayers(clockFreed: boolean, beaconOpened: boolean, boatSailed: boolean): void {
    const clockNewlyUnlocked = clockFreed && !this.clockLayerUnlocked;
    this.clockLayerUnlocked = clockFreed;
    this.beaconLayerUnlocked = beaconOpened;
    this.finaleMode = boatSailed;
    if (clockNewlyUnlocked) this.clockChimeTimer = Math.min(this.clockChimeTimer, 1.4);
    if (boatSailed) this.musicTimer = Math.min(this.musicTimer, 0.7);
    this.syncMixLevels();
  }

  setFinale(active: boolean): void {
    this.finaleMode = active;
    this.syncMixLevels();
    if (active) this.musicTimer = Math.min(this.musicTimer, 0.7);
  }

  get isMuted(): boolean {
    return !this.enabled || this.paused;
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  ui(kind: 'click' | 'open' | 'close' | 'interact'): void {
    if (!this.enabled || this.paused) return;
    this.unlock();
    if (!this.ctx || !this.master) return;
    const freq =
      kind === 'interact' ? 587.33 : kind === 'open' ? 523.25 : kind === 'close' ? 392.0 : 440.0;
    this.playCelestaNote(freq, 0.045, 0.42, false);
  }

  cue(name: string, _at?: Vector3): void {
    if (!this.enabled || this.paused) return;
    this.unlock();
    if (!this.ctx || !this.master) return;

    switch (name) {
      case 'wind_call':
      case 'windcall': {
        if (!this.playSample('sfx_windcall', { gain: 0.62, rateMin: 0.97, rateMax: 1.04, delaySend: 0.24 })) {
          this.playWindWhoosh(0.055, 0.95);
          const chimes = [587.33, 739.99, 880.0, 1174.66, 1318.51];
          chimes.forEach((f, i) => {
            setTimeout(() => {
              if (!this.isMuted) this.playCelestaNote(f, 0.058 - i * 0.006, 1.85 + i * 0.15, true);
            }, i * 68);
          });
        }
        break;
      }
      case 'clock_freed':
      case 'clock': {
        if (name === 'clock_freed') {
          this.clockLayerUnlocked = true;
          this.clockChimeTimer = 2.6;
          this.syncMixLevels();
        }
        if (!this.playSample('sfx_clock', { gain: 0.72, rateMin: 0.98, rateMax: 1.02, delaySend: 0.18 })) {
          const notes = [293.66, 440.0, 739.99, 587.33];
          notes.forEach((f, i) => {
            setTimeout(() => {
              if (!this.isMuted) this.playBrassBell(f, 0.095, 2.8);
            }, i * 240);
          });
        }
        break;
      }
      case 'beacon_opened':
      case 'lighthouse': {
        if (name === 'beacon_opened') {
          this.beaconLayerUnlocked = true;
          this.syncMixLevels();
        }
        if (!this.playSample('sfx_lighthouse', { gain: 0.68, rateMin: 0.98, rateMax: 1.02, delaySend: 0.2 })) {
          this.playBrassBell(220.0, 0.08, 3.4);
          setTimeout(() => { if (!this.isMuted) this.playBrassBell(329.63, 0.075, 3.0); }, 140);
          setTimeout(() => { if (!this.isMuted) this.playCelestaNote(659.25, 0.075, 2.4, true); }, 320);
          setTimeout(() => { if (!this.isMuted) this.playCelestaNote(739.99, 0.065, 2.8, true); }, 560);
        }
        break;
      }
      case 'rope_untied':
      case 'rope': {
        const stepIdx = Math.min(2, this.ropeStep++);
        const baseRate = 0.96 + stepIdx * 0.04;
        const played = this.playSample('sfx_rope', {
          gain: 0.64,
          rateMin: baseRate,
          rateMax: baseRate + 0.02,
          delaySend: 0.1,
        });
        // Add a subtle ascending tonal confirmation across ropes 1 -> 2 -> 3
        const f = [440.0, 587.33, 739.99][stepIdx];
        if (played) {
          this.playCelestaNote(f, 0.042, 1.5, true);
        } else {
          this.playSoftNoiseTap(420, 0.048, 0.09);
          setTimeout(() => {
            if (!this.isMuted) {
              this.playSoftNoiseTap(980, 0.042, 0.13);
              this.playSoftDroplet(520, 0.026);
            }
          }, 125);
          this.playCelestaNote(f, 0.082, 1.9, true);
        }
        break;
      }
      case 'cat_meow':
      case 'cat': {
        if (!this.playSample('sfx_cat', { gain: 0.56, rateMin: 0.96, rateMax: 1.05, delaySend: 0.08 })) {
          this.playSoftMeow();
        }
        break;
      }
      case 'ticket': {
        if (!this.playSample('sfx_ticket', { gain: 0.66, rateMin: 0.97, rateMax: 1.04, delaySend: 0.22 })) {
          const arpeggio = [587.33, 739.99, 880.0, 1174.66];
          arpeggio.forEach((f, i) => {
            setTimeout(() => {
              if (!this.isMuted) this.playCelestaNote(f, 0.072, 1.7 + i * 0.25, true);
            }, i * 95);
          });
        }
        break;
      }
      case 'glide': {
        if (!this.playSample('sfx_glide', { gain: 0.58, rateMin: 0.96, rateMax: 1.05, delaySend: 0.16 })) {
          this.playWindWhoosh(0.068, 1.1);
          this.playCelestaNote(659.25, 0.042, 1.2, true);
          setTimeout(() => {
            if (!this.isMuted) this.playCelestaNote(880.0, 0.036, 1.4, true);
          }, 90);
        }
        break;
      }
      case 'boat': {
        if (!this.playSample('sfx_boat', { gain: 0.62, rateMin: 0.96, rateMax: 1.05, delaySend: 0.2 })) {
          this.playSoftDroplet(520 + Math.random() * 90, 0.032);
          this.playSoftNoiseTap(880, 0.03, 0.14);
          setTimeout(() => {
            if (!this.isMuted) this.playCelestaNote(739.99, 0.045, 1.5, true);
          }, 80);
        }
        break;
      }
      case 'splash': {
        // Lightweight responsive shallow-water wading splash (keeps fast steps crisp & clean)
        this.playSoftNoiseTap(1120 + Math.random() * 340, 0.036, 0.085);
        this.playSoftDroplet(460 + Math.random() * 140, 0.022);
        break;
      }
      case 'rescue': {
        this.playSample('sfx_boat', { gain: 0.42, rateMin: 0.88, rateMax: 0.94, delaySend: 0.18 });
        this.playWindWhoosh(0.062, 0.85);
        this.playSoftNoiseTap(680, 0.038, 0.18);
        const notes = [369.99, 440.0, 587.33];
        notes.forEach((f, i) => {
          setTimeout(() => {
            if (!this.isMuted) this.playCelestaNote(f, 0.06, 1.8, true);
          }, i * 110);
        });
        break;
      }
      case 'finale_sail': {
        this.setFinale(true);
        const hasRealFinale = this.buffers.has('bgm_finale');
        this.playSample('sfx_windcall', { gain: 0.45, rateMin: 0.98, rateMax: 1.01, delaySend: 0.28 });
        if (!hasRealFinale) {
          const chord = [293.66, 440.0, 587.33, 739.99, 880.0];
          chord.forEach((f, i) => {
            setTimeout(() => {
              if (!this.isMuted) this.playBrassBell(f, 0.082, 3.8);
            }, i * 290);
          });
        }
        break;
      }
      case 'sit': {
        this.playCelestaNote(369.99, 0.04, 1.3, true);
        break;
      }
      case 'shutter': {
        this.playSoftNoiseTap(1400, 0.05, 0.045);
        setTimeout(() => { if (!this.isMuted) this.playSoftNoiseTap(900, 0.035, 0.035); }, 55);
        break;
      }
      case 'step': {
        const pitch = 190 + Math.random() * 75;
        this.playSoftNoiseTap(pitch, 0.024, 0.055);
        break;
      }
      default: {
        this.playCelestaNote(587.33, 0.055, 1.0, true);
      }
    }
  }

  resetProgress(): void {
    this.ropeStep = 0;
    this.clockLayerUnlocked = false;
    this.beaconLayerUnlocked = false;
    this.setFinale(false);
  }

  update(dt: number, playerPos?: Vector3, playerSpeed = 0, wading = false): void {
    if (!this.ctx || !this.master || this.isMuted || this.ctx.state !== 'running') return;

    // 1. Procedural sparse twilight music-box notes only when real BGM is not active yet
    if (!this.hasRealBgmActive()) {
      this.musicTimer -= dt;
      if (this.musicTimer <= 0) {
        if (this.finaleMode) {
          const freq = FINALE_MOTIF[this.motifStep % FINALE_MOTIF.length];
          this.motifStep++;
          this.playCelestaNote(freq, 0.055, 2.3, true);
          if (this.motifStep % 4 === 0) {
            this.playCelestaNote(freq * 0.5, 0.035, 2.9, true);
          }
          this.musicTimer = 1.65 + Math.random() * 1.1;
        } else {
          const idx = Math.floor(Math.random() * HARBOR_SCALE.length);
          const freq = HARBOR_SCALE[idx];
          this.playCelestaNote(freq, 0.036, 2.1, true);
          if (Math.random() < 0.28) {
            const fifth = HARBOR_SCALE[Math.min(HARBOR_SCALE.length - 1, idx + 2)];
            setTimeout(() => {
              if (!this.isMuted && this.ctx?.state === 'running') {
                this.playCelestaNote(fifth, 0.024, 1.9, true);
              }
            }, 420);
          }
          this.musicTimer = 3.8 + Math.random() * 3.4;
        }
      }

      // 2. Unlocked Astronomical Clock melodic chime layer (`clock_freed`, procedural fallback)
      if (this.clockLayerUnlocked) {
        this.clockChimeTimer -= dt;
        if (this.clockChimeTimer <= 0) {
          const pattern = CLOCK_CHIME_PATTERNS[this.clockPatternStep++ % CLOCK_CHIME_PATTERNS.length];
          pattern.forEach((freq, i) => {
            setTimeout(() => {
              if (!this.isMuted && this.ctx?.state === 'running') {
                this.playCelestaNote(freq, 0.028 - i * 0.004, 1.95, true);
              }
            }, i * 280);
          });
          this.clockChimeTimer = this.finaleMode ? 5.6 : 6.8 + Math.random() * 2.8;
        }
      }
    }

    // 3. Soft muted wooden/stone footsteps (skipped while wading since shallow splash cues handle steps)
    if (playerPos && playerSpeed > 0.35) {
      if (this.lastPos && !wading) {
        const d = Math.hypot(
          playerPos.x - this.lastPos.x,
          playerPos.y - this.lastPos.y,
          playerPos.z - this.lastPos.z,
        );
        this.stepAccum += Math.min(d, 0.6);
        const stride = playerSpeed > 3.2 ? 0.92 : 0.72;
        if (this.stepAccum >= stride) {
          this.stepAccum = 0;
          const pitch = 190 + Math.random() * 75;
          this.playSoftNoiseTap(pitch, Math.min(0.032, 0.014 + playerSpeed * 0.004), 0.055);
        }
      }
      this.lastPos = { x: playerPos.x, y: playerPos.y, z: playerPos.z };
    } else {
      this.stepAccum = Math.min(this.stepAccum, 0.35);
      this.lastPos = playerPos ? { x: playerPos.x, y: playerPos.y, z: playerPos.z } : null;
    }
  }

  private hasRealBgmActive(): boolean {
    return this.bgmHarborStarted || this.bgmFinaleStarted;
  }

  private ensureAssetsLoading(): void {
    if (this.assetsRequested || !this.ctx || typeof fetch !== 'function') return;
    this.assetsRequested = true;

    const entries = Object.entries(SAMPLE_FILES) as [SampleKey, string][];
    for (const [key, filename] of entries) {
      void this.loadOneSample(key, filename);
    }
  }

  private isContextClosed(): boolean {
    return !this.ctx || this.ctx.state === 'closed';
  }

  private async loadOneSample(key: SampleKey, filename: string): Promise<void> {
    if (this.isContextClosed()) return;
    try {
      const response = await fetch(resolveAudioUrl(filename));
      if (!response.ok) return;
      const arrayBuffer = await response.arrayBuffer();
      if (this.isContextClosed() || !this.ctx || arrayBuffer.byteLength === 0) return;
      const decoded = await this.ctx.decodeAudioData(arrayBuffer);
      if (this.isContextClosed()) return;
      this.buffers.set(key, decoded);
      this.onSampleLoaded(key, decoded);
    } catch {
      // Silent graceful fallback to procedural WebAudio (e.g. headless test or offline)
    }
  }

  private onSampleLoaded(key: SampleKey, buffer: AudioBuffer): void {
    if (!this.ctx || this.ctx.state === 'closed') return;

    if (key === 'amb_sea' && !this.realAmbStarted && this.realAmbientGain) {
      this.realAmbStarted = true;
      this.startLoopingBuffer(buffer, this.realAmbientGain);
      this.syncMixLevels();
    } else if (key === 'bgm_harbor' && !this.bgmHarborStarted && this.bgmHarborFilter) {
      this.bgmHarborStarted = true;
      this.startLoopingBuffer(buffer, this.bgmHarborFilter);
      this.syncMixLevels();
    } else if (key === 'bgm_finale' && !this.bgmFinaleStarted && this.bgmFinaleGain) {
      this.bgmFinaleStarted = true;
      this.startLoopingBuffer(buffer, this.bgmFinaleGain);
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
      /* ignore if context closed mid-start */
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
      const rateMin = opts.rateMin ?? 0.96;
      const rateMax = opts.rateMax ?? 1.05;
      const rate = rateMin + Math.random() * Math.max(0, rateMax - rateMin);
      src.playbackRate.setValueAtTime(rate, now);

      const peak = opts.gain ?? 0.6;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(peak, now + 0.008);

      src.connect(env);
      env.connect(bus);

      const delaySend = opts.delaySend ?? 0;
      let sendNode: GainNode | null = null;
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
      src.start(now);
      return true;
    } catch {
      return false;
    }
  }

  private buildGraph(): void {
    const ctx = this.ctx!;

    // Gentle safety limiter before destination so layered BGM + SFX never clip
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -3.0;
    limiter.knee.value = 12.0;
    limiter.ratio.value = 4.0;
    limiter.attack.value = 0.006;
    limiter.release.value = 0.14;
    limiter.connect(ctx.destination);

    const master = ctx.createGain();
    master.gain.value = this.isMuted ? 0 : 0.78;
    master.connect(limiter);
    this.master = master;

    const sfxBus = ctx.createGain();
    sfxBus.gain.value = 0.92;
    sfxBus.connect(master);
    this.sfxBus = sfxBus;

    // Soft stereo-ish feedback echo bus for nocturnal spatial warmth
    const delay = ctx.createDelay(1.0);
    delay.delayTime.value = 0.38;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.28;
    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 1800;
    const delayOut = ctx.createGain();
    delayOut.gain.value = 0.34;
    const delayIn = ctx.createGain();
    delayIn.gain.value = 1.0;

    delayIn.connect(delay);
    delay.connect(damp);
    damp.connect(feedback);
    feedback.connect(delay);
    damp.connect(delayOut);
    delayOut.connect(master);
    this.delayIn = delayIn;

    // Real looping ocean ambience bus (starts at 0, fades in once `amb-sea.mp3` decodes)
    const realAmbientGain = ctx.createGain();
    realAmbientGain.gain.value = 0.0;
    realAmbientGain.connect(master);
    this.realAmbientGain = realAmbientGain;

    // Real looping BGM buses (smooth crossfade between harbor & finale)
    const bgmHarborFilter = ctx.createBiquadFilter();
    bgmHarborFilter.type = 'lowpass';
    bgmHarborFilter.frequency.value = this.clockLayerUnlocked ? 16000 : 5200;
    bgmHarborFilter.Q.value = 0.5;

    const bgmHarborGain = ctx.createGain();
    bgmHarborGain.gain.value = 0.0;
    bgmHarborFilter.connect(bgmHarborGain);
    bgmHarborGain.connect(master);
    this.bgmHarborFilter = bgmHarborFilter;
    this.bgmHarborGain = bgmHarborGain;

    const bgmFinaleGain = ctx.createGain();
    bgmFinaleGain.gain.value = 0.0;
    bgmFinaleGain.connect(master);
    this.bgmFinaleGain = bgmFinaleGain;

    // Build reusable 4-second pink-ish noise buffer for footsteps, splashes & fallback tide
    const len = ctx.sampleRate * 4;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.025) * 0.85;
    }
    this.noiseBuffer = buffer;

    // Procedural ocean tide swell fallback (~7.2s wave period; smoothly crossfades out once `amb-sea.mp3` loads)
    const synthAmbientGain = ctx.createGain();
    synthAmbientGain.gain.value = 0.085;
    synthAmbientGain.connect(master);
    this.synthAmbientGain = synthAmbientGain;

    const ocean = ctx.createBufferSource();
    ocean.buffer = buffer;
    ocean.loop = true;

    const oceanFilter = ctx.createBiquadFilter();
    oceanFilter.type = 'lowpass';
    oceanFilter.frequency.value = 340;
    oceanFilter.Q.value = 0.7;

    const swellGain = ctx.createGain();
    swellGain.gain.value = 0.55;

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 1 / 7.2;
    const lfoAmp = ctx.createGain();
    lfoAmp.gain.value = 135;
    lfo.connect(lfoAmp);
    lfoAmp.connect(oceanFilter.frequency);

    const lfoVol = ctx.createGain();
    lfoVol.gain.value = 0.25;
    lfo.connect(lfoVol);
    lfoVol.connect(swellGain.gain);

    ocean.connect(oceanFilter);
    oceanFilter.connect(swellGain);
    swellGain.connect(synthAmbientGain);
    ocean.start();
    lfo.start();

    // Procedural evening harmonic drone chord (fallback only when real BGM is not active)
    const padGain = ctx.createGain();
    padGain.gain.value = this.targetPadGain();
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 720;
    padGain.connect(padFilter);
    padFilter.connect(master);
    this.padGain = padGain;

    for (const freq of [146.83, 220.0, 293.66, 369.99]) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      osc.connect(padGain);
      osc.start();
    }
  }

  private targetPadGain(): number {
    if (this.hasRealBgmActive()) return 0.0;
    if (this.finaleMode) return 0.052;
    if (this.beaconLayerUnlocked) return 0.028;
    return 0.0;
  }

  private syncMixLevels(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state === 'closed') return;
    const now = ctx.currentTime;

    // 1. Ambience handoff: procedural ocean -> real `amb-sea.mp3`
    if (this.synthAmbientGain) {
      const synthTarget = this.isMuted || this.realAmbStarted ? 0.0 : 0.085;
      this.synthAmbientGain.gain.cancelScheduledValues(now);
      this.synthAmbientGain.gain.setTargetAtTime(synthTarget, now, 0.85);
    }
    if (this.realAmbientGain) {
      const ambTarget = !this.realAmbStarted ? 0.0 : this.finaleMode ? 0.19 : 0.23;
      this.realAmbientGain.gain.cancelScheduledValues(now);
      this.realAmbientGain.gain.setTargetAtTime(ambTarget, now, 1.2);
    }

    // 2. BGM crossfade: calm `bgm-harbor` -> elevated `bgm-finale` when beacon opened or boat sailed
    const wantFinale = this.finaleMode || this.beaconLayerUnlocked;
    const useFinale = wantFinale && this.bgmFinaleStarted;

    if (this.bgmHarborGain) {
      const harborTarget = !this.bgmHarborStarted || useFinale
        ? 0.0
        : this.finaleMode
          ? 0.38
          : this.clockLayerUnlocked
            ? 0.34
            : 0.28;
      this.bgmHarborGain.gain.cancelScheduledValues(now);
      this.bgmHarborGain.gain.setTargetAtTime(harborTarget, now, 1.5);
    }

    if (this.bgmHarborFilter) {
      const cutoff = this.clockLayerUnlocked || this.beaconLayerUnlocked || this.finaleMode ? 16000 : 5200;
      this.bgmHarborFilter.frequency.cancelScheduledValues(now);
      this.bgmHarborFilter.frequency.setTargetAtTime(cutoff, now, 1.4);
    }

    if (this.bgmFinaleGain) {
      const finaleTarget = !useFinale ? 0.0 : this.finaleMode ? 0.42 : 0.33;
      this.bgmFinaleGain.gain.cancelScheduledValues(now);
      this.bgmFinaleGain.gain.setTargetAtTime(finaleTarget, now, 1.6);
    }

    // 3. Procedural drone pad (silenced cleanly once real BGM is playing)
    if (this.padGain) {
      this.padGain.gain.cancelScheduledValues(now);
      this.padGain.gain.setTargetAtTime(this.targetPadGain(), now, 1.2);
    }
  }

  private syncMasterGain(): void {
    if (!this.ctx || !this.master || this.ctx.state === 'closed') return;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(this.isMuted ? 0 : 0.78, now, 0.08);
    this.syncMixLevels();
  }

  private playCelestaNote(freq: number, peak: number, decay: number, sendDelay: boolean): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || ctx.state === 'closed') return;
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, now);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2, now);

    const g1 = ctx.createGain();
    g1.gain.setValueAtTime(0.0001, now);
    g1.gain.linearRampToValueAtTime(peak, now + 0.018);
    g1.gain.exponentialRampToValueAtTime(0.0001, now + decay);

    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.0001, now);
    g2.gain.linearRampToValueAtTime(peak * 0.16, now + 0.012);
    g2.gain.exponentialRampToValueAtTime(0.0001, now + decay * 0.45);

    osc1.connect(g1);
    osc2.connect(g2);
    g1.connect(master);
    g2.connect(master);
    if (sendDelay && this.delayIn) g1.connect(this.delayIn);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + decay + 0.06);
    osc2.stop(now + decay * 0.5 + 0.06);
  }

  private playBrassBell(freq: number, peak: number, decay: number): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || ctx.state === 'closed') return;
    const now = ctx.currentTime;
    const partials: [number, number, number][] = [
      [1.0, peak, decay],
      [2.0, peak * 0.34, decay * 0.65],
      [2.99, peak * 0.12, decay * 0.38],
    ];
    for (const [mult, amp, dur] of partials) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * mult, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(amp, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(master);
      if (mult === 1 && this.delayIn) gain.connect(this.delayIn);
      osc.start(now);
      osc.stop(now + dur + 0.08);
    }
  }

  private playSoftNoiseTap(cutoff: number, peak: number, dur: number): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || !this.noiseBuffer || ctx.state === 'closed') return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(cutoff, now);
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(now, Math.random() * 2.0, dur + 0.03);
  }

  private playSoftDroplet(baseFreq: number, peak: number): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || ctx.state === 'closed') return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.42, now + 0.085);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);

    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  private playWindWhoosh(peak: number, dur: number): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || !this.noiseBuffer || ctx.state === 'closed') return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 2.2;
    filter.frequency.setValueAtTime(460, now);
    filter.frequency.exponentialRampToValueAtTime(1280, now + dur * 0.45);
    filter.frequency.exponentialRampToValueAtTime(520, now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + dur * 0.25);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    if (this.delayIn) gain.connect(this.delayIn);
    src.start(now, Math.random() * 1.5, dur + 0.06);
  }

  private playSoftMeow(): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || ctx.state === 'closed') return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(560, now);
    osc.frequency.linearRampToValueAtTime(780, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.27);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1450;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.045, now + 0.035);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.29);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    if (this.delayIn) gain.connect(this.delayIn);
    osc.start(now);
    osc.stop(now + 0.32);
  }
}
