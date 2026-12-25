import type { DeliveryCue, DeliverySound } from '../contracts';

type AssetKey =
  | 'bgm'
  | 'amb'
  | 'horn'
  | 'coin'
  | 'jump'
  | 'spill'
  | 'vo_new_order'
  | 'vo_pickup'
  | 'vo_deliver'
  | 'vo_spill'
  | 'vo_shift_done';

const ASSET_FILES: Record<AssetKey, string> = {
  bgm: 'bgm-city.mp3',
  amb: 'amb-nightmarket.mp3',
  horn: 'sfx-horn.mp3',
  coin: 'sfx-coin.mp3',
  jump: 'sfx-jump.mp3',
  spill: 'sfx-spill.mp3',
  vo_new_order: 'vo-new-order.mp3',
  vo_pickup: 'vo-pickup.mp3',
  vo_deliver: 'vo-deliver.mp3',
  vo_spill: 'vo-spill.mp3',
  vo_shift_done: 'vo-shift-done.mp3',
};

const BGM_BASE_GAIN = 0.34;
const BGM_DUCK_GAIN = 0.14;
const AMB_BASE_GAIN = 0.22;
const AMB_DUCK_GAIN = 0.1;

function resolveAudioUrl(filename: string): string {
  const base =
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof import.meta.env.BASE_URL === 'string'
      ? import.meta.env.BASE_URL
      : '/';
  const normalized = base.endsWith('/') ? base : `${base}/`;
  return `${normalized}audio/${filename}`;
}

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

interface ActiveVoice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  timer: ReturnType<typeof setTimeout> | null;
}

interface PendingVoice {
  timer: ReturnType<typeof setTimeout>;
}

/**
 * Late-night city audio engine for 《深夜外卖模拟小星球 · 袋鼠快送》.
 *
 * Assets are authored with Volcengine Seed Audio 1.0 (BGM, night market ambience,
 * scooter horn, payment chime, turbo jump, drink spill) and Seed TTS 3.0
 * (Chinese rider dispatch voice alerts), paired with a dynamic WebAudio e-scooter
 * hub-motor synthesizer and graceful WebAudio fallbacks for headless/offline runs.
 */
export function createDeliverySound(): DeliverySound {
  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let bgmGain: GainNode | null = null;
  let ambGain: GainNode | null = null;
  let sfxGain: GainNode | null = null;
  let voGain: GainNode | null = null;
  let motorGain: GainNode | null = null;
  let motorFilter: BiquadFilterNode | null = null;
  let motorSubOsc: OscillatorNode | null = null;
  let motorWhineOsc: OscillatorNode | null = null;
  let noiseBuffer: AudioBuffer | null = null;

  let unlocked = false;
  let muted = false;
  let assetsRequested = false;

  const buffers = new Map<AssetKey, AudioBuffer>();
  const pendingLoads = new Map<AssetKey, Promise<AudioBuffer | null>>();
  let bgmSource: AudioBufferSourceNode | null = null;
  let ambSource: AudioBufferSourceNode | null = null;

  let activeVoice: ActiveVoice | null = null;
  let pendingVoice: PendingVoice | null = null;
  let voiceToken = 0;

  let lastSpeedRatio = 0;
  let lastRiding = false;
  let lastBoosting = false;

  const lastCueAt = new Map<string, number>();

  function nowMs(): number {
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
  }

  function passCooldown(key: string, cooldownMs: number): boolean {
    const t = nowMs();
    const prev = lastCueAt.get(key) ?? -Infinity;
    if (t - prev < cooldownMs) return false;
    lastCueAt.set(key, t);
    return true;
  }

  function createNoiseBuffer(audioCtx: AudioContext): AudioBuffer {
    const length = Math.max(1, Math.floor(audioCtx.sampleRate * 1.0));
    const buf = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  function ensureGraph(): AudioContext | null {
    if (ctx) return ctx;
    const Ctor = getAudioContextCtor();
    if (!Ctor) return null;

    try {
      const audioCtx = new Ctor();
      const compressor = audioCtx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.16;

      const master = audioCtx.createGain();
      master.gain.value = muted ? 0 : 1;
      master.connect(compressor);
      compressor.connect(audioCtx.destination);

      const bgm = audioCtx.createGain();
      bgm.gain.value = BGM_BASE_GAIN;
      bgm.connect(master);

      const amb = audioCtx.createGain();
      amb.gain.value = AMB_BASE_GAIN;
      amb.connect(master);

      const sfx = audioCtx.createGain();
      sfx.gain.value = 0.8;
      sfx.connect(master);

      const vo = audioCtx.createGain();
      vo.gain.value = 0.94;
      vo.connect(master);

      // Smooth brushless e-scooter hub-motor synth (starts completely silent).
      const mGain = audioCtx.createGain();
      mGain.gain.value = 0;
      mGain.connect(master);

      const mFilter = audioCtx.createBiquadFilter();
      mFilter.type = 'lowpass';
      mFilter.frequency.value = 320;
      mFilter.Q.value = 1.3;
      mFilter.connect(mGain);

      const subOsc = audioCtx.createOscillator();
      subOsc.type = 'sine';
      subOsc.frequency.value = 72;

      const subMix = audioCtx.createGain();
      subMix.gain.value = 0.72;
      subOsc.connect(subMix);
      subMix.connect(mFilter);

      const whineOsc = audioCtx.createOscillator();
      whineOsc.type = 'triangle';
      whineOsc.frequency.value = 216;

      const whineMix = audioCtx.createGain();
      whineMix.gain.value = 0.28;
      whineOsc.connect(whineMix);
      whineMix.connect(mFilter);

      subOsc.start();
      whineOsc.start();

      ctx = audioCtx;
      masterGain = master;
      bgmGain = bgm;
      ambGain = amb;
      sfxGain = sfx;
      voGain = vo;
      motorGain = mGain;
      motorFilter = mFilter;
      motorSubOsc = subOsc;
      motorWhineOsc = whineOsc;
      noiseBuffer = createNoiseBuffer(audioCtx);

      return audioCtx;
    } catch {
      return null;
    }
  }

  function startLoopIfReady(kind: 'bgm' | 'amb'): void {
    if (!ctx || !unlocked) return;
    if (kind === 'bgm' && bgmSource) return;
    if (kind === 'amb' && ambSource) return;

    const buffer = buffers.get(kind);
    const targetBus = kind === 'bgm' ? bgmGain : ambGain;
    if (!buffer || !targetBus) return;

    try {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;

      const fade = ctx.createGain();
      const now = ctx.currentTime;
      fade.gain.setValueAtTime(0.0001, now);
      fade.gain.linearRampToValueAtTime(1, now + 0.65);

      src.connect(fade);
      fade.connect(targetBus);
      src.start(now);

      if (kind === 'bgm') {
        bgmSource = src;
      } else {
        ambSource = src;
      }
    } catch {
      // Ignore loop startup failures in restricted/headless contexts.
    }
  }

  function preloadAssets(): void {
    if (assetsRequested || !ctx || typeof fetch !== 'function') return;
    assetsRequested = true;
    const audioCtx = ctx;

    (Object.keys(ASSET_FILES) as AssetKey[]).forEach((key) => {
      const url = resolveAudioUrl(ASSET_FILES[key]);
      const loadPromise = fetch(url)
        .then((res) => {
          if (!res.ok) return null;
          return res.arrayBuffer();
        })
        .then((raw) => {
          if (!raw) return null;
          return audioCtx.decodeAudioData(raw.slice(0));
        })
        .then((decoded) => {
          if (!decoded) return null;
          buffers.set(key, decoded);
          if (key === 'bgm' || key === 'amb') {
            startLoopIfReady(key);
          }
          return decoded;
        })
        .catch(() => null);
      pendingLoads.set(key, loadPromise);
    });
  }

  function applyMotorTargets(): void {
    if (!ctx || !motorGain || !motorFilter || !motorSubOsc || !motorWhineOsc) return;
    const now = ctx.currentTime;
    const speed = clamp(lastSpeedRatio, 0, 1.4);

    if (!lastRiding || muted || !unlocked) {
      motorGain.gain.setTargetAtTime(0, now, 0.05);
      return;
    }

    const boostAdd = lastBoosting ? 1 : 0;
    const clampedSpeed = clamp(speed, 0, 1);
    const targetGain =
      clampedSpeed < 0.02
        ? 0.005
        : 0.014 + clampedSpeed * 0.048 + boostAdd * 0.024;
    const subFreq = 68 + clampedSpeed * 122 + boostAdd * 36;
    const whineFreq = 204 + clampedSpeed * 340 + boostAdd * 135;
    const cutoff = 260 + clampedSpeed * 680 + boostAdd * 360;

    motorGain.gain.setTargetAtTime(targetGain, now, 0.06);
    motorSubOsc.frequency.setTargetAtTime(subFreq, now, 0.055);
    motorWhineOsc.frequency.setTargetAtTime(whineFreq, now, 0.055);
    motorFilter.frequency.setTargetAtTime(cutoff, now, 0.06);
  }

  function setDucking(ducked: boolean): void {
    if (!ctx || !bgmGain || !ambGain) return;
    const now = ctx.currentTime;
    const tau = ducked ? 0.06 : 0.22;
    bgmGain.gain.setTargetAtTime(ducked ? BGM_DUCK_GAIN : BGM_BASE_GAIN, now, tau);
    ambGain.gain.setTargetAtTime(ducked ? AMB_DUCK_GAIN : AMB_BASE_GAIN, now, tau);
  }

  function stopCurrentVoice(fadeSec = 0.055): void {
    if (pendingVoice) {
      clearTimeout(pendingVoice.timer);
      pendingVoice = null;
    }

    if (!activeVoice) return;
    const prev = activeVoice;
    activeVoice = null;
    if (prev.timer) {
      clearTimeout(prev.timer);
    }

    if (ctx) {
      try {
        const now = ctx.currentTime;
        prev.gain.gain.cancelScheduledValues(now);
        prev.gain.gain.setValueAtTime(Math.max(0.0001, prev.gain.gain.value), now);
        prev.gain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
        prev.source.stop(now + fadeSec + 0.015);
      } catch {
        // Already stopped.
      }
    }
  }

  function playVoice(key: AssetKey, delayMs = 0): void {
    if (!ctx || !voGain || muted) return;

    stopCurrentVoice(0.05);
    const token = ++voiceToken;
    const requestedAt = nowMs();

    const startBuffer = (buffer: AudioBuffer | null) => {
      if (!buffer || !ctx || !voGain || muted || token !== voiceToken) return;
      // Do not play a stale voice line if network decoding took >1.5s.
      if (nowMs() - requestedAt > 1500 + delayMs) return;

      try {
        const src = ctx.createBufferSource();
        src.buffer = buffer;

        const gain = ctx.createGain();
        const now = ctx.currentTime;
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(1, now + 0.02);

        src.connect(gain);
        gain.connect(voGain);

        setDucking(true);

        const finish = () => {
          if (token === voiceToken) {
            if (activeVoice?.timer) {
              clearTimeout(activeVoice.timer);
            }
            activeVoice = null;
            setDucking(false);
          }
        };

        src.onended = finish;
        const safetyTimer = setTimeout(finish, Math.ceil(buffer.duration * 1000) + 250);
        activeVoice = { source: src, gain, timer: safetyTimer };
        src.start(now);
      } catch {
        if (token === voiceToken) {
          activeVoice = null;
          setDucking(false);
        }
      }
    };

    const launch = () => {
      pendingVoice = null;
      if (!ctx || !voGain || muted || token !== voiceToken) return;
      const ready = buffers.get(key);
      if (ready) {
        startBuffer(ready);
        return;
      }
      const inFlight = pendingLoads.get(key);
      if (inFlight) {
        inFlight.then((decoded) => startBuffer(decoded)).catch(() => {});
      }
    };

    if (delayMs > 0) {
      pendingVoice = { timer: setTimeout(launch, delayMs) };
    } else {
      launch();
    }
  }

  function playSample(
    key: AssetKey,
    options?: { volume?: number; rate?: number; delaySec?: number },
  ): boolean {
    if (!ctx || !sfxGain || muted) return false;
    const buffer = buffers.get(key);
    if (!buffer) return false;

    try {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = options?.rate ?? 1;

      const gain = ctx.createGain();
      gain.gain.value = options?.volume ?? 1;

      src.connect(gain);
      gain.connect(sfxGain);
      src.start(ctx.currentTime + (options?.delaySec ?? 0));
      return true;
    } catch {
      return false;
    }
  }

  // --- Lightweight WebAudio synth accents & offline/headless fallbacks ---

  function synthTone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType,
    volume: number,
    delaySec = 0,
  ): void {
    if (!ctx || !sfxGain || muted) return;
    try {
      const now = ctx.currentTime + delaySec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + durationSec);
      }

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.015, durationSec * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

      osc.connect(gain);
      gain.connect(sfxGain);
      osc.start(now);
      osc.stop(now + durationSec + 0.02);
    } catch {
      // Ignore synth error.
    }
  }

  function synthNoise(
    durationSec: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    q: number,
    volume: number,
    delaySec = 0,
  ): void {
    if (!ctx || !sfxGain || !noiseBuffer || muted) return;
    try {
      const now = ctx.currentTime + delaySec;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.Q.value = q;
      filter.frequency.setValueAtTime(freqStart, now);
      if (freqEnd !== freqStart) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + durationSec);
      }

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.012, durationSec * 0.2));
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(sfxGain);
      src.start(now);
      src.stop(now + durationSec + 0.02);
    } catch {
      // Ignore synth error.
    }
  }

  function synthDispatchBell(): void {
    synthTone(880, 880, 0.12, 'triangle', 0.22, 0);
    synthTone(1318.5, 1318.5, 0.2, 'sine', 0.24, 0.09);
  }

  function synthPickupChime(): void {
    synthTone(587.3, 587.3, 0.1, 'triangle', 0.18, 0);
    synthTone(880, 880, 0.18, 'sine', 0.22, 0.07);
  }

  function synthCoinFallback(rate = 1): void {
    synthTone(987.8 * rate, 987.8 * rate, 0.11, 'sine', 0.22, 0);
    synthTone(1318.5 * rate, 1318.5 * rate, 0.24, 'triangle', 0.25, 0.085);
  }

  function synthFiveStarSparkle(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((n, i) => {
      synthTone(n, n, 0.22, 'triangle', 0.14, i * 0.055);
    });
  }

  function synthUpgradeFanfare(): void {
    const chord = [440, 554.37, 659.25, 880, 1108.73];
    chord.forEach((n, i) => {
      synthTone(n, n * 1.005, 0.34, 'triangle', 0.15, i * 0.055);
    });
  }

  function synthShiftDoneFanfare(): void {
    const notes = [523.25, 659.25, 783.99, 987.77, 1046.5];
    notes.forEach((n, i) => {
      synthTone(n, n, 0.38, 'triangle', 0.16, i * 0.065);
    });
  }

  function synthHornFallback(): void {
    synthTone(660, 645, 0.11, 'sawtooth', 0.12, 0);
    synthTone(880, 860, 0.11, 'triangle', 0.14, 0);
    synthTone(660, 645, 0.14, 'sawtooth', 0.12, 0.15);
    synthTone(880, 860, 0.14, 'triangle', 0.14, 0.15);
  }

  function synthJumpFallback(heavy: boolean): void {
    const start = heavy ? 170 : 240;
    const end = heavy ? 680 : 860;
    synthTone(start, end, heavy ? 0.26 : 0.2, 'triangle', heavy ? 0.22 : 0.18, 0);
    synthNoise(heavy ? 0.28 : 0.18, 'bandpass', 700, 2600, 1.8, heavy ? 0.18 : 0.13, 0.02);
  }

  function synthSpillFallback(): void {
    synthNoise(0.24, 'bandpass', 950, 420, 2.2, 0.2, 0);
    synthTone(540, 240, 0.14, 'sine', 0.18, 0.04);
    synthTone(420, 180, 0.16, 'sine', 0.14, 0.14);
  }

  function synthDismount(): void {
    // Crisp kickstand clack + brief scooter standby chime.
    synthNoise(0.05, 'bandpass', 1800, 700, 2.4, 0.18, 0);
    synthTone(520, 390, 0.09, 'triangle', 0.13, 0.04);
    synthTone(390, 330, 0.1, 'sine', 0.1, 0.11);
  }

  function synthSplash(): void {
    synthNoise(0.32, 'bandpass', 1500, 420, 1.4, 0.24, 0);
    synthTone(320, 620, 0.09, 'sine', 0.1, 0.05);
    synthTone(460, 880, 0.08, 'sine', 0.08, 0.13);
  }

  function synthStep(): void {
    const jitter = 0.88 + Math.random() * 0.24;
    synthNoise(0.042, 'lowpass', 620 * jitter, 240, 0.8, 0.09, 0);
    synthTone(145 * jitter, 82, 0.038, 'sine', 0.055, 0);
  }

  // --- Public DeliverySound API ---

  function unlock(): void {
    const audioCtx = ensureGraph();
    if (!audioCtx) return;

    unlocked = true;
    preloadAssets();

    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {
        // Autoplay may require a later user gesture; silently retry on next unlock().
      });
    }

    startLoopIfReady('bgm');
    startLoopIfReady('amb');
    applyMotorTargets();
  }

  function setMuted(nextMuted: boolean): void {
    muted = Boolean(nextMuted);
    if (ctx && masterGain) {
      const now = ctx.currentTime;
      masterGain.gain.setTargetAtTime(muted ? 0 : 1, now, 0.025);
    }
    if (muted) {
      stopCurrentVoice(0.03);
      setDucking(false);
    }
    applyMotorTargets();
  }

  function isMuted(): boolean {
    return muted;
  }

  function setSpeed(speedRatio: number, riding: boolean, boosting: boolean): void {
    lastSpeedRatio = clamp(speedRatio, 0, 1.4);
    lastRiding = Boolean(riding);
    lastBoosting = Boolean(boosting);
    applyMotorTargets();
  }

  function cue(name: DeliveryCue): void {
    if (muted) return;
    if (!unlocked) {
      // Allow unlock-on-cue only if context already exists & running; never throw.
      if (!ctx || ctx.state !== 'running') return;
    }

    const audioCtx = ensureGraph();
    if (!audioCtx) return;
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }

    switch (name) {
      case 'new_order': {
        synthDispatchBell();
        playVoice('vo_new_order', 135);
        break;
      }
      case 'pickup': {
        synthPickupChime();
        playVoice('vo_pickup', 100);
        break;
      }
      case 'deliver': {
        if (!playSample('coin', { volume: 0.88 })) {
          synthCoinFallback(1);
        }
        playVoice('vo_deliver', 210);
        break;
      }
      case 'five_star': {
        synthFiveStarSparkle();
        if (!playSample('coin', { volume: 0.65, rate: 1.12, delaySec: 0.08 })) {
          synthCoinFallback(1.15);
        }
        break;
      }
      case 'spill_warn': {
        if (passCooldown('spill_sfx', 420)) {
          if (!playSample('spill', { volume: 0.85 })) {
            synthSpillFallback();
          }
        }
        if (passCooldown('spill_vo', 2600)) {
          playVoice('vo_spill', 150);
        }
        break;
      }
      case 'horn': {
        if (!passCooldown('horn', 240)) return;
        const pitch = 0.97 + Math.random() * 0.06;
        if (!playSample('horn', { volume: 0.86, rate: pitch })) {
          synthHornFallback();
        }
        break;
      }
      case 'jump': {
        if (!passCooldown('jump', 160)) return;
        if (!playSample('jump', { volume: 0.78, rate: 1.06 })) {
          synthJumpFallback(false);
        }
        break;
      }
      case 'turbo': {
        if (!passCooldown('turbo', 280)) return;
        if (!playSample('jump', { volume: 0.9, rate: 0.92 })) {
          synthJumpFallback(true);
        } else {
          // Subtle electric punch under the turbo sample.
          synthTone(135, 380, 0.2, 'sine', 0.16, 0);
        }
        break;
      }
      case 'coin': {
        const pitch = 0.98 + Math.random() * 0.05;
        if (!playSample('coin', { volume: 0.85, rate: pitch })) {
          synthCoinFallback(pitch);
        }
        break;
      }
      case 'upgrade': {
        synthUpgradeFanfare();
        playSample('coin', { volume: 0.55, rate: 1.14, delaySec: 0.14 });
        break;
      }
      case 'dismount': {
        if (!passCooldown('dismount', 180)) return;
        synthDismount();
        break;
      }
      case 'splash': {
        if (!passCooldown('splash', 260)) return;
        synthSplash();
        playSample('spill', { volume: 0.42, rate: 0.88 });
        break;
      }
      case 'step': {
        if (!passCooldown('step', 150)) return;
        synthStep();
        break;
      }
      case 'shift_done': {
        synthShiftDoneFanfare();
        playSample('coin', { volume: 0.72, rate: 1.06, delaySec: 0.12 });
        playVoice('vo_shift_done', 260);
        break;
      }
    }
  }

  return {
    unlock,
    setMuted,
    isMuted,
    setSpeed,
    cue,
  };
}
