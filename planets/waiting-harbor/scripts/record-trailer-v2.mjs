#!/usr/bin/env node
/** High-Energy Beat-Synced 1080p Promotional Trailer Recorder & Audio/Video Mixer (v2)
 * for 《给大人的小星球 · 等风港》 (Little Planet: Waiting Harbor).
 *
 * Benchmarks chaoshan/film Pure-Cut rhythm:
 *  - 33.80s total, 16 crisp beat-locked shots (avg 2.11s/shot), ZERO sleepy dissolves!
 *  - Every single cut anchored to actual DP-detected beats in release/audio/trailer-v2-beats.json
 *    from Seed Audio 1.0 upbeat 124.7 BPM pure-instrumental soundtrack (trailer-v2-bgm.wav).
 *  - Hard cuts on the beat + 1.055->1.000 punch-zoom on montage hits + ONE bright flash-cut
 *    into the soaring strings chorus + bold minimalist corner stamps + 1 finale VO punchline.
 *  - Two-pass -15 LUFS loudnorm + alimiter, H.264 High@L4.1 yuv420p +faststart (~12-18 MB).
 *
 * Usage:
 *   node scripts/record-trailer-v2.mjs --scout                # Capture mid/key frames of ALL 16 shots -> /tmp/harbor-trailer-v2-scout/
 *   node scripts/record-trailer-v2.mjs --shot s08_launch      # Re-shoot specific shot(s) (comma-separated)
 *   node scripts/record-trailer-v2.mjs --encode-only          # Re-run FFmpeg mix/encode from existing frames
 *   node scripts/record-trailer-v2.mjs                        # Full 16-shot 1014-frame capture + FFmpeg mix + final QA sheet
 *   node scripts/record-trailer-v2.mjs --keep-frames          # Keep /tmp/harbor-trailer-v2-frames after encode
 */
import { chromium } from 'playwright';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

const args = process.argv.slice(2);
const SCOUT = args.includes('--scout');
const KEEP_FRAMES = args.includes('--keep-frames');
const ENCODE_ONLY = args.includes('--encode-only');
const ONLY_SHOTS = (() => {
  const idx = args.indexOf('--shot');
  if (idx === -1 || !args[idx + 1]) return null;
  return new Set(args[idx + 1].split(',').map(s => s.trim()).filter(Boolean));
})();

const PORT = 4189;
const BASE_URL = `http://127.0.0.1:${PORT}/`;
const WIDTH = 1920;
const HEIGHT = 1080;
const FPS = 30;
const DT_MS = 1000 / FPS;

const FRAMES_DIR = '/tmp/harbor-trailer-v2-frames';
const SCOUT_DIR = '/tmp/harbor-trailer-v2-scout';
const QA_DIR = '/tmp/harbor-trailer-v2-qa';
const OUTPUT_MP4 = resolve(ROOT, 'release/waiting-harbor-trailer.mp4');
const BEATS_PATH = resolve(ROOT, 'release/audio/trailer-v2-beats.json');
const BGM_PATH = resolve(ROOT, 'release/audio/trailer-v2-bgm.wav');

// Load actual DP-detected beat grid from trailer-v2-bgm.wav (124.72 BPM, 70 beats)
const beatsJson = JSON.parse(readFileSync(BEATS_PATH, 'utf-8'));
const BEATS = beatsJson.beats;
function beatTime(idx) {
  if (idx <= 0) return 0.0;
  if (idx < BEATS.length) return BEATS[idx];
  return BEATS[BEATS.length - 1] + (idx - (BEATS.length - 1)) * beatsJson.beat_period;
}

const TOTAL_END_SEC = 33.80;

// 16-Cut High-Energy Beat-Locked Storyboard (every cut lands on an exact musical beat!)
// Snap every shot boundary to exact integer 30fps frames so video + audio stay 100% locked.
const RAW_SHOTS = [
  { id: 's01_dive',      name: 'Orbital Dive Hook',       b0: 0,  b1: 6,  punch: false, flash: 0,    stamp: null,               stampStyle: 'seal' },
  { id: 's02_windcall',  name: 'Lantern Wind-Call',       b0: 6,  b1: 10, punch: true,  flash: 0,    stamp: '提灯呼风',         stampStyle: 'seal' },
  { id: 's03_boat',      name: 'Paper Boat Launch',       b0: 10, b1: 14, punch: false, flash: 0,    stamp: '折纸浮灯',         stampStyle: 'seal' },
  { id: 's04_archway',   name: 'Running the Archway',     b0: 14, b1: 16, punch: true,  flash: 0,    stamp: null,               stampStyle: 'seal' },
  { id: 's05_clock',     name: 'Clocktower Awakens',      b0: 16, b1: 20, punch: true,  flash: 0,    stamp: '唤醒钟楼',         stampStyle: 'seal' },
  { id: 's06_fountain',  name: 'Back Village Fountain',   b0: 20, b1: 23, punch: true,  flash: 0,    stamp: '背海星村',         stampStyle: 'seal' },
  { id: 's07_windmill',  name: 'Coastal Stone Windmill',  b0: 23, b1: 26, punch: true,  flash: 0,    stamp: '海崖风车',         stampStyle: 'seal' },
  { id: 's08_launch',    name: 'Launch Into The Wind',    b0: 26, b1: 32, punch: true,  flash: 0,    stamp: '折翼滑翔',         stampStyle: 'seal' },
  { id: 's09_soar',      name: 'Soaring Over Rooftops',   b0: 32, b1: 38, punch: true,  flash: 0.92, stamp: '乘着晚风滑过屋顶', stampStyle: 'hero' },
  { id: 's10_beacon',    name: 'Lighthouse Beacon',       b0: 38, b1: 42, punch: true,  flash: 0.42, stamp: '点亮灯塔',         stampStyle: 'seal' },
  { id: 's11_ropes',     name: 'Ropes Snap Free',         b0: 42, b1: 45, punch: true,  flash: 0,    stamp: '解开缆绳',         stampStyle: 'seal' },
  { id: 's12_timelapse', name: 'Planet Glow Timelapse',   b0: 45, b1: 48, punch: false, flash: 0,    stamp: null,               stampStyle: 'seal' },
  { id: 's13_sail',      name: 'Sailing Into Starlight',  b0: 48, b1: 56, punch: false, flash: 0,    stamp: '扬帆出港',         stampStyle: 'seal' },
  { id: 's14_farewell',  name: 'Pier Farewell',           b0: 56, b1: 60, punch: false, flash: 0,    stamp: null,               stampStyle: 'seal' },
  { id: 's15_ticket',    name: 'Stamped Ticket Card',     b0: 60, b1: 64, punch: true,  flash: 0,    stamp: null,               stampStyle: 'seal' },
  { id: 's16_endslam',   name: 'End Card Slam',           b0: 64, b1: -1, punch: true,  flash: 0,    stamp: null,               stampStyle: 'seal' },
];

const SHOTS = RAW_SHOTS.map((s, idx) => {
  const startFrame = s.b0 === 0 ? 0 : Math.round(beatTime(s.b0) * FPS);
  const endFrame = s.b1 < 0 ? Math.round(TOTAL_END_SEC * FPS) : Math.round(beatTime(s.b1) * FPS);
  const frames = endFrame - startFrame;
  return {
    ...s,
    index: idx,
    startFrame,
    endFrame,
    frames,
    startSec: startFrame / FPS,
    endSec: endFrame / FPS,
    duration: frames / FPS,
  };
});
const TOTAL_FRAMES = SHOTS[SHOTS.length - 1].endFrame;
const TOTAL_DURATION = TOTAL_FRAMES / FPS;

function resolveBrowserExecutable() {
  try {
    const pw = chromium.executablePath();
    if (pw && existsSync(pw)) return undefined;
  } catch { /* fall through */ }
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
  ].filter(Boolean);
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  return undefined;
}

async function startPreviewServer() {
  const child = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', d => { stderr += d.toString(); });
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(BASE_URL);
      if (res.ok) return child;
    } catch { /* retry */ }
    await new Promise(r => setTimeout(r, 150));
  }
  child.kill('SIGTERM');
  throw new Error(`vite preview failed to start on ${PORT}: ${stderr}`);
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}
function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}
function easeOutCubic(t) {
  const u = clamp(t, 0, 1);
  return 1 - Math.pow(1 - u, 3);
}
function easeOutBack(t) {
  const u = clamp(t, 0, 1);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
}

/** Compute deterministic per-frame cinema overlay & punch-zoom/flash state. */
function computeFrameOverlay(shot, localFrame, totalFrames) {
  const localT = localFrame / FPS;
  const remT = (totalFrames - 1 - localFrame) / FPS;

  // Punch-zoom on montage hits: 1.055 -> 1.000 over 7 frames (0.233s), chaoshan-inspired!
  const punchScale = shot.punch
    ? 1.0 + 0.055 * (1.0 - easeOutCubic(localFrame / 7))
    : 1.0;

  // Crisp bright flash-cut overlay (ONLY on chorus explosion s09_soar & micro glint on s10_beacon)
  let flashOpacity = 0;
  if (shot.flash > 0 && localFrame < 9) {
    if (localFrame <= 1) flashOpacity = shot.flash;
    else flashOpacity = shot.flash * Math.pow(1 - (localFrame - 1) / 8, 1.5);
  }

  // Opening title slam over glowing twilight planet during s01_dive (0.08s -> 2.30s)
  let openTitleOp = 0;
  let openTitleScale = 1;
  let openTitleBlur = 0;
  if (shot.id === 's01_dive') {
    const pop = easeOutBack(clamp((localT - 0.06) / 0.42, 0, 1));
    const fin = clamp((localT - 0.04) / 0.14, 0, 1);
    const fout = 1 - smoothstep(1.90, 2.38, localT);
    openTitleOp = fin * fout;
    openTitleScale = 0.80 + 0.20 * pop;
    openTitleBlur = (1 - clamp((localT - 0.06) / 0.28, 0, 1)) * 7;
  }

  // Minimalist top-left corner stamp (chaoshan-style snappy spring pop-in!)
  let stampText = shot.stamp || '';
  let stampStyle = shot.stampStyle || 'seal';
  let stampOp = 0;
  let stampScale = 1;
  let stampRot = 0;
  if (stampText) {
    const inn = easeOutBack(clamp((localT - 0.05) / 0.25, 0, 1));
    const fin = clamp((localT - 0.03) / 0.10, 0, 1);
    const fout = clamp(remT / 0.16, 0, 1);
    stampOp = fin * fout;
    stampScale = 1.24 - 0.24 * inn;
    stampRot = (1 - clamp((localT - 0.05) / 0.25, 0, 1)) * -5;
  }

  // Postcard showcase mode for s15_ticket
  const isTicket = shot.id === 's15_ticket';
  const ticketScale = isTicket ? (0.94 + 0.06 * easeOutCubic(clamp(localT / 0.40, 0, 1))) : 1.0;

  // End Card Slam for s16_endslam
  let endOp = 0;
  let endScale = 1;
  let endSubOp = 0;
  let endPulse = 0;
  let blackVeil = 0;
  if (shot.id === 's16_endslam') {
    const pop = easeOutBack(clamp(localT / 0.42, 0, 1));
    endOp = clamp(localT / 0.14, 0, 1);
    endScale = 0.84 + 0.16 * pop;
    endSubOp = smoothstep(0.24, 0.62, localT);
    // Warm glow pulse right on Beat 67 (32.32s -> localT ~1.43s, final bright chord slam!)
    const dtChord = Math.abs(localT - 1.43);
    endPulse = Math.max(0, 1 - dtChord / 0.45);
    // Crisp dark fade-out during final 0.38s chord decay
    blackVeil = smoothstep(shot.duration - 0.40, shot.duration - 0.02, localT);
  }

  // Tiny 4-frame opening iris-in from deep twilight on frame 0..3 so frame 0 isn't jarring
  if (shot.id === 's01_dive' && localFrame < 5) {
    blackVeil = Math.max(blackVeil, 1 - localFrame / 4);
  }

  return {
    punchScale,
    flashOpacity,
    openTitleOp,
    openTitleScale,
    openTitleBlur,
    stampText,
    stampStyle,
    stampOp,
    stampScale,
    stampRot,
    isTicket,
    ticketScale,
    endOp,
    endScale,
    endSubOp,
    endPulse,
    blackVeil,
  };
}

/** Deterministic virtual clock + preserveDrawingBuffer shim injected before app loads. */
const INIT_SCRIPT = () => {
  localStorage.clear();
  const origGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, attrs) {
    if (type === 'webgl2' || type === 'webgl' || type === 'experimental-webgl') {
      return origGetContext.call(this, type, { ...(attrs || {}), preserveDrawingBuffer: true });
    }
    return origGetContext.call(this, type, attrs);
  };

  const realPerfNow = performance.now.bind(performance);
  const realRAF = window.requestAnimationFrame.bind(window);
  const realCAF = window.cancelAnimationFrame.bind(window);

  let enabled = false;
  let virtualNow = realPerfNow();
  let nextId = 1;
  const queue = new Map();

  performance.now = () => (enabled ? virtualNow : realPerfNow());
  window.requestAnimationFrame = cb => {
    if (!enabled) return realRAF(cb);
    const id = nextId++;
    queue.set(id, cb);
    return id;
  };
  window.cancelAnimationFrame = id => {
    if (queue.has(id)) queue.delete(id);
    else realCAF(id);
  };

  window.__captureClock = {
    enable() {
      if (enabled) return;
      virtualNow = realPerfNow();
      enabled = true;
    },
    now() {
      return virtualNow;
    },
    step(dtMs) {
      virtualNow += dtMs;
      const batch = Array.from(queue.values());
      queue.clear();
      for (const cb of batch) cb(virtualNow);
    },
    waitPaint() {
      return new Promise(resolve => realRAF(() => resolve()));
    },
  };
};

async function setupBrowserHelpers(page) {
  await page.evaluate(() => {
    const d = window.__debug;
    const Vec3 = d.camera.position.constructor;
    const origFollowUpdate = d.follow.update.bind(d.follow);
    let customCamUpdater = null;

    d.follow.update = (dt, player, world) => {
      if (customCamUpdater) customCamUpdater(dt, player, world);
      else origFollowUpdate(dt, player, world);
    };

    const dir = (lat, lon) => {
      const a = (lat * Math.PI) / 180;
      const b = (lon * Math.PI) / 180;
      return new Vec3(Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b));
    };

    const tangent = (n, hint) => {
      const h = (hint ? hint.clone() : new Vec3(0, 1, 0)).addScaledVector(n, -(hint ? hint.dot(n) : n.y));
      if (h.lengthSq() < 1e-8) return new Vec3(1, 0, 0).addScaledVector(n, -n.x).normalize();
      return h.normalize();
    };

    const slerpDir = (a, b, t) => {
      const dot = Math.min(1, Math.max(-1, a.dot(b)));
      const ang = Math.acos(dot);
      if (ang < 1e-4) return a.clone().lerp(b, t).normalize();
      const s = Math.sin(ang);
      return a.clone().multiplyScalar(Math.sin((1 - t) * ang) / s).addScaledVector(b, Math.sin(t * ang) / s).normalize();
    };

    window.__tr2 = {
      Vec3,
      dir,
      tangent,
      slerpDir,
      useFollowCamera() { customCamUpdater = null; },
      setCustomCamera(fn) { customCamUpdater = fn; },
      placeCamera(eyePos, lookAtPos, upVec, fov = 45) {
        const cam = d.camera;
        if (Math.abs(cam.fov - fov) > 0.01) {
          cam.fov = fov;
          cam.updateProjectionMatrix();
        }
        cam.position.copy(eyePos);
        cam.up.copy(upVec).normalize();
        cam.lookAt(lookAtPos);
        cam.updateMatrixWorld(true);
      },
      anchorFrame(lat, lon) {
        const u = dir(lat, lon);
        const r = d.world.sampleRadius(u);
        const base = u.clone().multiplyScalar(r);
        const north = tangent(u, new Vec3(0, 1, 0));
        const east = new Vec3().crossVectors(north, u).normalize();
        return { u, r, base, north, east };
      },
    };

    // Bold modern trailer typography + punch-zoom + flash-cut CSS/DOM
    const style = document.createElement('style');
    style.id = 'tr2-cinema-style';
    style.textContent = `
      body { overflow: hidden !important; background: #0c1220 !important; }
      #world {
        transform-origin: center center;
        will-change: transform;
      }
      body.tr2-hide-title .title-screen,
      body.tr2-hide-title .overview-places,
      body.tr2-hide-title .overview-strip,
      body.tr2-hide-title .overview-tags,
      body.tr2-hide-title .overview-hint,
      body.tr2-hide-title .overview-bar {
        opacity: 0 !important;
        visibility: hidden !important;
        display: none !important;
      }

      #tr2-overlay {
        position: fixed;
        inset: 0;
        z-index: 80;
        pointer-events: none;
        font-family: "Songti SC", "STSong", "Noto Serif SC", Georgia, serif;
      }

      /* Opening Title Slam right over the luminous diving planet (chaoshan-inspired!) */
      .tr2-open-title {
        position: fixed;
        inset: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        padding-bottom: 18px;
        opacity: 0;
        will-change: opacity, transform, filter;
      }
      .tr2-open-main {
        margin: 0;
        font-size: 94px;
        font-weight: 700;
        letter-spacing: 0.16em;
        padding-left: 0.16em;
        color: #fff9e6;
        -webkit-text-stroke: 3px rgba(12, 18, 34, 0.92);
        paint-order: stroke fill;
        text-shadow:
          0 6px 26px rgba(5, 9, 22, 0.98),
          0 0 44px rgba(5, 9, 22, 0.92),
          0 0 36px rgba(248, 206, 114, 0.50);
      }
      .tr2-open-rule {
        width: 210px;
        height: 2px;
        margin: 14px 0 12px;
        background: linear-gradient(90deg, rgba(246,204,116,0), rgba(246,204,116,0.98), rgba(246,204,116,0));
        box-shadow: 0 0 16px rgba(5, 9, 22, 0.9);
      }
      .tr2-open-sub {
        font: 700 22px/1.2 "PingFang SC", "Hiragino Sans GB", ui-monospace, sans-serif;
        letter-spacing: 0.48em;
        padding-left: 0.48em;
        color: #ffe299;
        -webkit-text-stroke: 1px rgba(10, 15, 28, 0.80);
        paint-order: stroke fill;
        text-shadow: 0 3px 18px rgba(5, 9, 22, 0.98), 0 0 22px rgba(5, 9, 22, 0.90);
      }

      /* Minimalist Corner Stamp (chaoshan Seal energy, tailored to Waiting Harbor) */
      .tr2-stamp {
        position: fixed;
        left: 56px;
        top: 48px;
        opacity: 0;
        transform-origin: top left;
        display: inline-flex;
        align-items: center;
        gap: 12px;
        padding: 13px 24px 13px 18px;
        border-radius: 10px;
        background: linear-gradient(135deg, rgba(192, 66, 46, 0.95) 0%, rgba(160, 48, 34, 0.95) 100%);
        border: 2px solid rgba(255, 238, 205, 0.72);
        outline: 3px solid rgba(176, 56, 38, 0.92);
        box-shadow: 0 10px 28px rgba(8, 12, 24, 0.58), 0 0 22px rgba(240, 180, 90, 0.22);
      }
      .tr2-stamp.hero {
        background: linear-gradient(135deg, rgba(18, 31, 56, 0.92) 0%, rgba(28, 46, 78, 0.92) 100%);
        border: 2px solid rgba(248, 208, 120, 0.92);
        outline: 3px solid rgba(18, 31, 56, 0.88);
        padding: 15px 28px 15px 22px;
        box-shadow: 0 12px 34px rgba(5, 9, 20, 0.68), 0 0 32px rgba(248, 204, 112, 0.36);
      }
      .tr2-stamp-star {
        font-size: 24px;
        color: #ffe094;
        text-shadow: 0 0 12px rgba(255, 218, 120, 0.75);
      }
      .tr2-stamp-text {
        font-family: "Kaiti SC", "STKaiti", "Songti SC", serif;
        font-size: 38px;
        font-weight: 700;
        line-height: 1.05;
        letter-spacing: 0.14em;
        color: #fff8e8;
        text-shadow: 0 2px 10px rgba(15, 8, 5, 0.45);
      }
      .tr2-stamp.hero .tr2-stamp-text {
        font-size: 42px;
        color: #ffe8ad;
      }

      /* Crisp Bright Flash-Cut Overlay */
      .tr2-flash {
        position: fixed;
        inset: 0;
        background: #fffaf0;
        opacity: 0;
      }

      /* End Card Slam over Glowing Night-Festival Planet */
      .tr2-end-slam {
        position: fixed;
        inset: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        background: radial-gradient(circle at 50% 50%, rgba(10, 16, 32, 0.22) 0%, rgba(9, 14, 28, 0.56) 100%);
        opacity: 0;
      }
      .tr2-end-title {
        margin: 0;
        font-size: 82px;
        font-weight: 700;
        letter-spacing: 0.18em;
        padding-left: 0.18em;
        color: #fff5d8;
        -webkit-text-stroke: 2.5px rgba(16, 22, 40, 0.85);
        paint-order: stroke fill;
        text-shadow:
          0 10px 44px rgba(5, 9, 22, 0.94),
          0 0 var(--end-glow, 34px) rgba(248, 206, 114, 0.58);
      }
      .tr2-end-rule {
        width: 240px;
        height: 2px;
        margin: 20px 0 22px;
        background: linear-gradient(90deg, rgba(248,206,114,0), rgba(248,206,114,0.95), rgba(248,206,114,0));
      }
      .tr2-end-tagline {
        margin: 0;
        font-size: 36px;
        font-weight: 600;
        letter-spacing: 0.18em;
        padding-left: 0.18em;
        color: #f8e5b8;
        text-shadow: 0 4px 24px rgba(5, 9, 22, 0.96), 0 0 18px rgba(5, 9, 22, 0.85);
      }
      .tr2-end-corner {
        position: fixed;
        right: 52px;
        bottom: 40px;
        font: 600 18px/1.2 "PingFang SC", ui-monospace, SFMono-Regular, Menlo, monospace;
        letter-spacing: 0.34em;
        color: rgba(246, 224, 174, 0.82);
        text-shadow: 0 2px 12px rgba(5, 9, 22, 0.9);
      }

      .tr2-black-veil {
        position: fixed;
        inset: 0;
        background: #0b1120;
        opacity: 0;
      }

      /* Clean Cinema Ticket Showcase for s15_ticket */
      body.tr2-ticket-mode .postcard-modal {
        background: rgba(10, 16, 30, 0.56) !important;
        backdrop-filter: blur(8px) !important;
        -webkit-backdrop-filter: blur(8px) !important;
        padding-bottom: 24px !important;
      }
      body.tr2-ticket-mode .postcard-sheet {
        width: 1180px !important;
        max-height: none !important;
        padding: 18px !important;
        border-radius: 22px !important;
        background: linear-gradient(180deg, rgba(22, 34, 58, 0.92) 0%, rgba(14, 22, 40, 0.96) 100%) !important;
        border: 1.5px solid rgba(244, 212, 146, 0.55) !important;
        box-shadow: 0 32px 96px rgba(3, 7, 16, 0.82), 0 0 48px rgba(246, 204, 114, 0.16) !important;
        transform: scale(var(--tr2-ticket-scale, 1));
        transform-origin: center center;
      }
      body.tr2-ticket-mode .postcard-note-row,
      body.tr2-ticket-mode .postcard-actions {
        display: none !important;
      }
    `;
    document.head.appendChild(style);

    const overlay = document.createElement('div');
    overlay.id = 'tr2-overlay';
    overlay.innerHTML = `
      <div class="tr2-open-title" id="tr2-open-title">
        <h1 class="tr2-open-main">给大人的小星球 · 等风港</h1>
        <div class="tr2-open-rule"></div>
        <div class="tr2-open-sub">WAITING HARBOR</div>
      </div>
      <div class="tr2-stamp" id="tr2-stamp">
        <span class="tr2-stamp-star">✦</span>
        <span class="tr2-stamp-text" id="tr2-stamp-text"></span>
      </div>
      <div class="tr2-end-slam" id="tr2-end-slam">
        <h1 class="tr2-end-title" id="tr2-end-title">给大人的小星球 · 等风港</h1>
        <div class="tr2-end-rule"></div>
        <p class="tr2-end-tagline" id="tr2-end-tagline">有些答案很大，只能放在很小的星球上</p>
        <div class="tr2-end-corner">LITTLE PLANET · WAITING HARBOR</div>
      </div>
      <div class="tr2-flash" id="tr2-flash"></div>
      <div class="tr2-black-veil" id="tr2-black-veil"></div>
    `;
    document.body.appendChild(overlay);

    window.__tr2.applyOverlay = st => {
      const worldEl = document.getElementById('world');
      if (worldEl) {
        worldEl.style.transform = st.punchScale !== 1 ? `scale(${st.punchScale.toFixed(5)})` : 'none';
      }
      const openEl = document.getElementById('tr2-open-title');
      openEl.style.opacity = st.openTitleOp.toFixed(4);
      openEl.style.transform = `scale(${st.openTitleScale.toFixed(4)})`;
      openEl.style.filter = st.openTitleBlur > 0.05 ? `blur(${st.openTitleBlur.toFixed(2)}px)` : 'none';

      const stampEl = document.getElementById('tr2-stamp');
      const stampTextEl = document.getElementById('tr2-stamp-text');
      stampEl.className = st.stampStyle === 'hero' ? 'tr2-stamp hero' : 'tr2-stamp';
      if (st.stampText && stampTextEl.textContent !== st.stampText) stampTextEl.textContent = st.stampText;
      stampEl.style.opacity = st.stampOp.toFixed(4);
      stampEl.style.transform = `scale(${st.stampScale.toFixed(4)}) rotate(${st.stampRot.toFixed(2)}deg)`;

      const endEl = document.getElementById('tr2-end-slam');
      const endTitle = document.getElementById('tr2-end-title');
      const endTag = document.getElementById('tr2-end-tagline');
      endEl.style.opacity = st.endOp.toFixed(4);
      endTitle.style.transform = `scale(${st.endScale.toFixed(4)})`;
      endTitle.style.setProperty('--end-glow', `${(34 + 28 * st.endPulse).toFixed(1)}px`);
      endTag.style.opacity = st.endSubOp.toFixed(4);
      endTag.style.transform = `translate3d(0, ${((1 - st.endSubOp) * 14).toFixed(2)}px, 0)`;

      document.getElementById('tr2-flash').style.opacity = st.flashOpacity.toFixed(4);
      document.getElementById('tr2-black-veil').style.opacity = st.blackVeil.toFixed(4);

      document.body.classList.toggle('tr2-ticket-mode', !!st.isTicket);
      document.documentElement.style.setProperty('--tr2-ticket-scale', st.ticketScale.toFixed(4));
    };
  });
}

async function warmup(page, frames, stepMs = DT_MS) {
  await page.evaluate(({ n, dt }) => {
    for (let i = 0; i < n; i++) window.__captureClock.step(dt);
  }, { n: frames, dt: stepMs });
  await page.evaluate(() => window.__captureClock.waitPaint());
}

async function releaseKeys(page) {
  for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'Space']) {
    await page.keyboard.up(k).catch(() => {});
  }
}

async function resetCommonState(page) {
  await releaseKeys(page);
  await page.evaluate(() => {
    const d = window.__debug;
    d.release();
    d.setOverview(false);
    d.setPhase('playing');
    d.setHudHidden(true);
    // Close postcard modal cleanly if it was open from a previous shot
    const modal = document.querySelector('.postcard-modal');
    if (modal) {
      const continueBtn = modal.querySelector('.postcard-actions button:last-child');
      if (continueBtn) continueBtn.click();
      modal.classList.add('hidden');
    }
    document.body.classList.remove('tr2-ticket-mode');
  });
}

async function captureShot({ page, cdp, shot, setupFn, perFrameFn, stepScale = 1 }) {
  if (ONLY_SHOTS && !ONLY_SHOTS.has(shot.id)) return;

  const totalFrames = shot.frames;
  // In scout mode, capture early (18%), mid (52%), late (86%) of EVERY shot so zero glitches can hide!
  const scoutIndices = new Set([
    Math.min(totalFrames - 1, Math.max(0, Math.round(totalFrames * 0.18))),
    Math.min(totalFrames - 1, Math.max(0, Math.round(totalFrames * 0.52))),
    Math.min(totalFrames - 1, Math.max(0, Math.round(totalFrames * 0.86))),
  ]);
  const outDir = SCOUT ? SCOUT_DIR : FRAMES_DIR;

  console.log(`\n▶ [${shot.id}] ${shot.name} | ${shot.startSec.toFixed(2)}s→${shot.endSec.toFixed(2)}s (${shot.duration.toFixed(2)}s / ${totalFrames}f${shot.punch ? ' PUNCH' : ''}${shot.flash ? ' FLASH' : ''})`);
  await setupFn();

  const t0 = Date.now();
  let captured = 0;
  for (let i = 0; i < totalFrames; i++) {
    const localT = i / FPS;
    if (perFrameFn) await perFrameFn(i, localT, totalFrames);

    const ov = computeFrameOverlay(shot, i, totalFrames);
    await page.evaluate(({ dt, ovState, steps }) => {
      window.__tr2.applyOverlay(ovState);
      for (let s = 0; s < steps; s++) window.__captureClock.step(dt);
    }, { dt: DT_MS, ovState: ov, steps: stepScale });

    const shouldSave = !SCOUT || scoutIndices.has(i);
    if (shouldSave) {
      await page.evaluate(() => window.__captureClock.waitPaint());
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      const buf = Buffer.from(data, 'base64');
      const filename = SCOUT
        ? `${shot.id}_f${String(i).padStart(3, '0')}.png`
        : `${shot.id}_${String(i + 1).padStart(4, '0')}.png`;
      await writeFile(resolve(outDir, filename), buf);
      captured++;
    }
  }
  await releaseKeys(page);
  console.log(`   ✓ ${shot.id}: ${captured} pngs in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

async function recordAllShots() {
  const server = await startPreviewServer();
  let browser;
  try {
    if (SCOUT) {
      if (!ONLY_SHOTS) await rm(SCOUT_DIR, { recursive: true, force: true });
      await mkdir(SCOUT_DIR, { recursive: true });
    } else {
      if (!ONLY_SHOTS) await rm(FRAMES_DIR, { recursive: true, force: true });
      await mkdir(FRAMES_DIR, { recursive: true });
    }

    const executablePath = resolveBrowserExecutable();
    browser = await chromium.launch({
      headless: true,
      ...(executablePath ? { executablePath } : {}),
      args: [
        '--use-angle=metal',
        '--enable-gpu',
        '--ignore-gpu-blocklist',
        '--autoplay-policy=no-user-gesture-required',
        '--font-render-hinting=none',
      ],
    });

    const context = await browser.newContext({
      viewport: { width: WIDTH, height: HEIGHT },
      deviceScaleFactor: 1,
    });
    await context.addInitScript(INIT_SCRIPT);

    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', err => errors.push(`pageerror: ${err.message}`));
    page.on('console', m => {
      if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
    });

    const cdp = await context.newCDPSession(page);
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
    await page.locator('.begin-button').waitFor({ state: 'visible', timeout: 60_000 });
    await page.waitForFunction(() => {
      const b = document.querySelector('.begin-button');
      return b && !b.disabled;
    }, null, { timeout: 60_000 });
    await page.waitForTimeout(350);

    await setupBrowserHelpers(page);
    await page.evaluate(() => {
      document.body.classList.add('tr2-hide-title');
      window.__debug.setHudHidden(true);
      window.__captureClock.enable();
    });

    // =========================================================================
    // SHOT 1: ORBITAL DIVE HOOK (0.00s -> 3.00s)
    // Start on full luminous twilight planet + giant Ringed Ocean Moon,
    // DIVE exponentially straight down toward the glowing Harbor Cove & Pier!
    // =========================================================================
    await captureShot({
      page, cdp, shot: SHOTS[0],
      async setupFn() {
        await page.evaluate(() => {
          const d = window.__debug;
          const tr = window.__tr2;
          tr.useFollowCamera();
          d.setOverview(true);
          d.setHudHidden(true);
          d.fact('clock_freed', false);
          d.fact('beacon_opened', false);
          d.fact('rope_1_untied', false);
          d.fact('rope_2_untied', false);
          d.fact('rope_3_untied', false);
          d.setMood(0.45);
          d.overview.aim(tr.dir(13.0, -24.0), new tr.Vec3(0, 1, 0), 68.0);
        });
        await warmup(page, 36);
      },
      async perFrameFn(i, _localT, total) {
        const p = i / Math.max(1, total - 1);
        // Snappy smooth-in, fast plunge-dive into the harbor!
        const e = p * p * (3 - 2 * p);
        const plunge = Math.pow(p, 1.55);
        await page.evaluate(({ e, plunge }) => {
          const d = window.__debug;
          const tr = window.__tr2;
          const lat = 13.0 - 15.5 * e;       // 13.0 -> -2.5 (straight into Harbor Pier!)
          const lon = -24.0 + 16.5 * e;      // -24.0 -> -7.5
          // Exponential dive: 68u -> 26.5u (stops cleanly above harbor rooftops & pier!)
          const dist = 68.0 * Math.pow(26.5 / 68.0, plunge);
          d.overview.aim(tr.dir(lat, lon), new tr.Vec3(0, 1, 0), dist);
          d.setMood(0.45 + 0.45 * e);
        }, { e, plunge });
      },
    });

    // =========================================================================
    // SHOT 2: LANTERN WIND-CALL ON PIER (3.00s -> 4.93s)
    // Traveler raises glowing brass lantern -> golden firefly ribbon erupts
    // across night sky & ginger cat「潮汐」hops excitedly right beside!
    // =========================================================================
    await captureShot({
      page, cdp, shot: SHOTS[1],
      async setupFn() {
        await resetCommonState(page);
        await page.evaluate(() => {
          const d = window.__debug;
          const tr = window.__tr2;
          d.setMood(0.75);
          const sp = d.world.anchors.spawn;
          d.player.restorePose(sp.position.clone().addScaledVector(sp.normal, 0.04), sp.forward.clone());
          d.catFollow(false);
          d.follow.reset(d.player, d.world);

          const startTime = window.__captureClock.now();
          tr.setCustomCamera(() => {
            const sec = Math.max(0, (window.__captureClock.now() - startTime) / 1000);
            const p = Math.min(1, sec / 1.93);
            const e = p * p * (3 - 2 * p);
            const pPos = d.player.renderPosition;
            const up = d.player.renderNormal;
            const fwd = tr.tangent(up, tr.dir(-9.5, -14.8).sub(up));
            const right = new tr.Vec3().crossVectors(fwd, up).normalize();
            const eye = pPos.clone()
              .addScaledVector(fwd, -2.65 + 0.30 * e)
              .addScaledVector(right, -0.35 - 0.35 * e)
              .addScaledVector(up, 1.48 + 0.25 * e);
            const look = pPos.clone()
              .addScaledVector(fwd, 2.20)
              .addScaledVector(right, -0.15)
              .addScaledVector(up, 0.92 + 0.20 * e);
            tr.placeCamera(eye, look, up, 46);
          });
        });
        await warmup(page, 10);
      },
      async perFrameFn(i) {
        if (i === 4) {
          await page.evaluate(() => window.__debug.triggerWindCall('clock'));
        }
      },
    });

    // =========================================================================
    // SHOT 3: PAPER BOAT LAUNCH (4.93s -> 6.84s)
    // Low shimmering turquoise water hero angle cleanly seaward of pier lamps:
    // glowing origami paper boats float & launch onto cove water with golden ripples!
    // =========================================================================
    await captureShot({
      page, cdp, shot: SHOTS[2],
      async setupFn() {
        await resetCommonState(page);
        await page.evaluate(() => {
          const d = window.__debug;
          const tr = window.__tr2;
          d.setMood(0.95);
          const sp = d.world.anchors.spawn;
          d.player.restorePose(sp.position.clone().addScaledVector(sp.normal, 0.04), sp.forward.clone());
          d.follow.reset(d.player, d.world);

          // Pre-launch two glowing boats cleanly into open turquoise water, plus 2 more right on beat!
          const up0 = d.player.normal.clone();
          d.player.forward.copy(tr.tangent(up0, tr.dir(-13.8, -11.5).sub(up0)));
          d.releasePaperBoat();
          d.player.forward.copy(tr.tangent(up0, tr.dir(-11.8, -13.0).sub(up0)));
          d.releasePaperBoat();

          const startTime = window.__captureClock.now();
          // Hover low & wide-open directly over the shimmering turquoise cove water (ZERO pier lamp blocking!)
          const eyeDir1 = tr.dir(-14.2, -5.8);
          const eyeDir2 = tr.dir(-12.4, -4.6);
          const look1 = tr.dir(-11.2, -13.6).multiplyScalar(17.95);
          const look2 = tr.dir(-10.2, -14.8).multiplyScalar(18.05);

          tr.setCustomCamera(() => {
            const sec = Math.max(0, (window.__captureClock.now() - startTime) / 1000);
            const p = Math.min(1, sec / 1.90);
            const e = p * p * (3 - 2 * p);
            const eDir = tr.slerpDir(eyeDir1, eyeDir2, e);
            const radius = 19.35 - 0.30 * e; // Low ~1.9u above shimmering water surface!
            tr.placeCamera(eDir.clone().multiplyScalar(radius), look1.clone().lerp(look2, e), eDir, 46);
          });
        });
        await warmup(page, 18);
      },
      async perFrameFn(i) {
        if (i === 4) {
          await page.evaluate(() => {
            const d = window.__debug;
            const tr = window.__tr2;
            const up = d.player.normal.clone();
            d.player.forward.copy(tr.tangent(up, tr.dir(-12.6, -12.2).sub(up)));
            d.releasePaperBoat();
          });
        }
        if (i === 18) {
          await page.evaluate(() => {
            const d = window.__debug;
            const tr = window.__tr2;
            const up = d.player.normal.clone();
            d.player.forward.copy(tr.tangent(up, tr.dir(-13.8, -10.8).sub(up)));
            d.releasePaperBoat();
          });
        }
      },
    });

    // =========================================================================
    // SHOT 4: RUNNING THE ARCHWAY (6.84s -> 7.80s, crisp 2-beat kinetic sprint!)
    // Brisk sprint up lantern-lit cobblestone steps under fluttering colorful
    // maritime pennants straight toward & under the Stone Archway!
    // =========================================================================
    await captureShot({
      page, cdp, shot: SHOTS[3],
      async setupFn() {
        await resetCommonState(page);
        await page.evaluate(() => {
          const d = window.__debug;
          const tr = window.__tr2;
          d.setMood(0.95);
          // Start on Waterfront -> Town Archway cobbled staircase (clear open lane!)
          const startN = tr.dir(7.6, 1.9);
          const aimN = tr.dir(15.2, 4.5);
          const fwd = tr.tangent(startN, aimN.clone().sub(startN));
          d.player.reset(startN, fwd);
          d.catFollow(true);
          d.follow.reset(d.player, d.world);

          // Low heroic tracking camera strictly centered inside the open cobbled staircase lane!
          tr.setCustomCamera(() => {
            const pPos = d.player.renderPosition;
            const up = d.player.renderNormal;
            const pFwd = tr.tangent(up, tr.dir(15.2, 4.5).sub(up));
            const eye = pPos.clone()
              .addScaledVector(pFwd, -2.35)
              .addScaledVector(up, 1.32);
            const look = pPos.clone()
              .addScaledVector(pFwd, 3.60)
              .addScaledVector(up, 1.45);
            d.follow.forward.copy(pFwd);
            tr.placeCamera(eye, look, up, 50);
          });
        });
        await warmup(page, 6);
        await page.keyboard.down('KeyW');
        await page.keyboard.down('ShiftLeft');
      },
    });

    // =========================================================================
    // SHOT 5: CLOCKTOWER AWAKENS (7.80s -> 9.70s — BAND + DRUMS DROP-IN!)
    // Low dramatic upward hero shot of the golden Astronomical Clock dials
    // blazing alive & brass wind-vanes spinning on the summit plaza!
    // =========================================================================
    await captureShot({
      page, cdp, shot: SHOTS[4],
      async setupFn() {
        await resetCommonState(page);
        await page.evaluate(() => {
          const d = window.__debug;
          const tr = window.__tr2;
          d.fact('clock_freed', false);
          d.setMood(0.45);
          const a = d.world.anchors.interacts.clock_brake;
          d.player.restorePose(a.position.clone(), a.forward.clone());
          d.catFollow(true);

          const frame = tr.anchorFrame(36.0, 6.0);
          const south = frame.north.clone().negate();
          const east = frame.east;
          const up = frame.u;
          const base = frame.base;

          const startTime = window.__captureClock.now();
          tr.setCustomCamera(() => {
            const sec = Math.max(0, (window.__captureClock.now() - startTime) / 1000);
            const p = Math.min(1, sec / 1.90);
            const e = p * p * (3 - 2 * p);
            const ang = -0.26 + 0.52 * e;
            const dist = 5.85 + 0.50 * e;
            const elev = 1.65 + 0.85 * e;
            const radial = south.clone().multiplyScalar(Math.cos(ang)).addScaledVector(east, Math.sin(ang)).normalize();
            const eye = base.clone().addScaledVector(radial, dist).addScaledVector(up, elev);
            const look = base.clone().addScaledVector(up, 2.55 + 0.45 * e);
            tr.placeCamera(eye, look, up, 48);
          });
        });
        await warmup(page, 8);
      },
      async perFrameFn(i, localT) {
        if (i === 5) {
          await page.evaluate(() => {
            const d = window.__debug;
            d.fact('clock_freed', true);
            d.player.performWave(0.8);
          });
        }
        if (localT >= 0.16) {
          const mp = Math.min(1, (localT - 0.16) / 1.3);
          await page.evaluate(v => window.__debug.setMood(v), 0.45 + 0.90 * mp);
        }
      },
    });

    // =========================================================================
    // SHOT 6: BACK VILLAGE SUNDIAL FOUNTAIN (9.70s -> 11.17s)
    // Crisp energetic scenic sweep past the glowing Starlit Back Village
    // Sundial Fountain & warm lantern cottages!
    // =========================================================================
    await captureShot({
      page, cdp, shot: SHOTS[5],
      async setupFn() {
        await resetCommonState(page);
        await page.evaluate(() => {
          const d = window.__debug;
          const tr = window.__tr2;
          d.fact('clock_freed', true);
          d.setMood(1.25);

          // Place traveler near the glowing sundial fountain strolling briskly around the sunlit square
          const pN = tr.dir(7.6, 143.5);
          const aimN = tr.dir(10.8, 148.0);
          d.player.reset(pN, tr.tangent(pN, aimN.clone().sub(pN)));
          d.catFollow(true);

          const frame = tr.anchorFrame(9.5, 145.0);
          const south = frame.north.clone().negate();
          const east = frame.east;
          const up = frame.u;
          const base = frame.base;

          const startTime = window.__captureClock.now();
          tr.setCustomCamera(() => {
            const sec = Math.max(0, (window.__captureClock.now() - startTime) / 1000);
            const p = Math.min(1, sec / 1.47);
            const e = p * p * (3 - 2 * p);
            // Smooth arc strictly inside the clear open Sundial Square (ZERO western window wall clip!)
            const ang = -0.18 + 0.62 * e;
            const dist = 4.05 - 0.25 * e;
            const elev = 1.65 + 0.42 * e;
            const radial = south.clone().multiplyScalar(Math.cos(ang)).addScaledVector(east, Math.sin(ang)).normalize();
            const eye = base.clone().addScaledVector(radial, dist).addScaledVector(up, elev);
            const look = base.clone().addScaledVector(up, 1.05);
            tr.placeCamera(eye, look, up, 48);
          });
        });
        await warmup(page, 8);
      },
    });

    // =========================================================================
    // SHOT 7: COASTAL STONE WINDMILL (11.17s -> 12.63s)
    // Dramatic upward sweeping hero shot of the West Cliff Old Stone Windmill
    // (`lat 21.8, lon -88`) with turning 4-blade canvas-lattice sails!
    // =========================================================================
    await captureShot({
      page, cdp, shot: SHOTS[6],
      async setupFn() {
        await resetCommonState(page);
        await page.evaluate(() => {
          const d = window.__debug;
          const tr = window.__tr2;
          d.fact('clock_freed', true);
          d.setMood(1.30);

          // Traveler standing on the open Windmill Forecourt admiring the spinning blades
          const pN = tr.dir(18.2, -89.4);
          const aimN = tr.dir(21.8, -88.0);
          d.player.reset(pN, tr.tangent(pN, aimN.clone().sub(pN)));

          const frame = tr.anchorFrame(21.8, -88.0);
          const south = frame.north.clone().negate();
          const east = frame.east;
          const up = frame.u;
          const base = frame.base;

          const startTime = window.__captureClock.now();
          tr.setCustomCamera(() => {
            const sec = Math.max(0, (window.__captureClock.now() - startTime) / 1000);
            const p = Math.min(1, sec / 1.46);
            const e = p * p * (3 - 2 * p);
            // Open west-south forecourt sweep (ZERO foreground cottage roof crossing the lens!)
            const ang = -0.82 + 0.42 * e;
            const dist = 5.45 - 0.50 * e;
            const elev = 1.85 + 0.95 * e;
            const radial = south.clone().multiplyScalar(Math.cos(ang)).addScaledVector(east, Math.sin(ang)).normalize();
            const eye = base.clone().addScaledVector(radial, dist).addScaledVector(up, elev);
            const look = base.clone().addScaledVector(up, 2.75 + 0.30 * e);
            tr.placeCamera(eye, look, up, 48);
          });
        });
        await warmup(page, 10);
      },
    });

    // =========================================================================
    // SHOT 8: LAUNCH INTO THE WIND! (12.63s -> 15.56s)
    // 100% UNOBSTRUCTED STARFLOWER PINE HEADLAND CLIFF (`lat -6.2, lon 17.5`)!
    // ZERO houses, ZERO walls, ZERO roofs anywhere behind or ahead! Traveler
    // sprints off the open starflower ridge straight out over the luminous
    // turquoise Harbor Cove, Sailboat, Lighthouse & Ringed Moon and pops open
    // the cream-and-brass origami paper-wing glider in wide-open air!
    // =========================================================================
    await captureShot({
      page, cdp, shot: SHOTS[7],
      async setupFn() {
        await resetCommonState(page);
        await page.evaluate(() => {
          const d = window.__debug;
          const tr = window.__tr2;
          d.fact('clock_freed', true);
          d.setMood(1.45);

          // High unobstructed Headland Cliff front terrace (`lat 0.6, lon -23.5`, cleanly SE of lighthouse tower!)
          // Camera sits seaward over open twilight ocean (ZERO tower/wall/cottage!), framing traveler leaping & popping glider over town & pier!
          const startN = tr.dir(0.6, -23.5);
          const aimN = tr.dir(-7.5, 4.0);
          const fwd = tr.tangent(startN, aimN.clone().sub(startN));
          d.player.reset(startN, fwd);
          d.follow.reset(d.player, d.world);

          const startTime = window.__captureClock.now();
          let smoothPos = d.player.renderPosition.clone();
          let smoothFwd = d.player.renderForward.clone();
          tr.setCustomCamera(dt => {
            const sec = Math.max(0, (window.__captureClock.now() - startTime) / 1000);
            const pPos = d.player.renderPosition;
            const up = d.player.renderNormal;
            const pFwd = tr.tangent(up, d.player.renderForward);
            smoothPos.lerp(pPos, 1 - Math.exp(-dt * 9.0));
            smoothFwd = tr.tangent(up, smoothFwd.lerp(pFwd, 1 - Math.exp(-dt * 5.0)));
            const right = new tr.Vec3().crossVectors(smoothFwd, up).normalize();

            const g = Math.min(1, Math.max(0, (sec - 0.42) / 0.65));
            const ge = g * g * (3 - 2 * g);
            // Seaward open-sky 3/4 rear-right chase camera: 100% clear open ocean behind, glowing town + pier + pines ahead!
            const backDist = 3.10 + 1.05 * ge;
            const sideShift = 1.45 - 0.55 * ge;
            const lift = 1.75 + 0.90 * ge;
            const eye = smoothPos.clone()
              .addScaledVector(smoothFwd, -backDist)
              .addScaledVector(right, sideShift)
              .addScaledVector(up, lift);
            const eyeDir = eye.clone().normalize();
            const minEyeR = Math.max(17.44, d.world.sampleRadius(eyeDir)) + 2.20;
            if (eye.length() < minEyeR) eye.copy(eyeDir.multiplyScalar(minEyeR));

            const look = smoothPos.clone()
              .addScaledVector(smoothFwd, 3.40 + 1.20 * ge)
              .addScaledVector(up, 0.15 - 0.55 * ge);
            d.follow.forward.copy(smoothFwd);
            tr.placeCamera(eye, look, up, 48);
          });
        });
        await warmup(page, 6);
        await page.keyboard.down('KeyW');
        await page.keyboard.down('ShiftLeft');
      },
      async perFrameFn(i) {
        // Leap cleanly off the unobstructed headland cliff & unfurl origami paper-wing glider at localT = 0.45s!
        if (i === Math.round(0.45 * FPS)) {
          await page.keyboard.up('ShiftLeft');
          await page.evaluate(() => {
            const d = window.__debug;
            const up = d.player.normal.clone();
            d.player.physics.position.addScaledVector(up, 2.15);
            d.player.physics.previousPosition.copy(d.player.physics.position);
            d.startGlide();
          });
        }
        // Keep generous altitude cushion over the open cove & rooftops so glider swoops heroically!
        if (i > Math.round(0.60 * FPS) && i % 2 === 0) {
          await page.evaluate(() => {
            const d = window.__debug;
            const p = d.player;
            if (!p.isGliding) d.startGlide();
            const n = p.physics.position.clone().normalize();
            const minAlt = Math.max(17.44, d.world.sampleRadius(n)) + 2.55;
            if (p.physics.position.length() < minAlt) {
              p.physics.position.copy(n.multiplyScalar(minAlt));
              p.physics.previousPosition.copy(p.physics.position);
            }
          });
        }
      },
    });

    // =========================================================================
    // SHOT 9: SOARING OVER THE PLANET! (15.56s -> 18.45s — CHORUS FLASH-CUT!)
    // Hero high-3/4 aerial spectacle pitched downward so GLOWING TERRACOTTA
    // ROOFTOPS, AMBER LANTERN ALLEYS, PINE TREES, CURVED CEDAR PIER & TURQUOISE
    // HARBOR COVE fill 65% of the frame right beneath the soaring origami glider!
    // =========================================================================
    await captureShot({
      page, cdp, shot: SHOTS[8],
      async setupFn() {
        await resetCommonState(page);
        await page.evaluate(() => {
          const d = window.__debug;
          const tr = window.__tr2;
          d.fact('clock_freed', true);
          d.setMood(1.75);

          // Glide cleanly across the glowing heart of Lantern Old Town -> Pier -> Turquoise Harbor Cove!
          const startN = tr.dir(20.5, 9.0);
          const aimN = tr.dir(-10.0, -15.0);
          const fwd = tr.tangent(startN, aimN.clone().sub(startN));
          d.player.reset(startN, fwd);
          const up0 = d.player.normal.clone();
          const highR = d.world.sampleRadius(up0) + 4.15;
          d.player.physics.position.copy(up0.clone().multiplyScalar(highR));
          d.player.physics.previousPosition.copy(d.player.physics.position);
          d.startGlide();
          d.follow.reset(d.player, d.world);

          const startTime = window.__captureClock.now();
          let smoothPos = d.player.renderPosition.clone();
          let smoothFwd = d.player.renderForward.clone();
          tr.setCustomCamera(dt => {
            const sec = Math.max(0, (window.__captureClock.now() - startTime) / 1000);
            const pPos = d.player.renderPosition;
            const up = d.player.renderNormal;
            const pFwd = tr.tangent(up, d.player.renderForward);
            smoothPos.lerp(pPos, 1 - Math.exp(-dt * 9.0));
            smoothFwd = tr.tangent(up, smoothFwd.lerp(pFwd, 1 - Math.exp(-dt * 5.0)));
            const right = new tr.Vec3().crossVectors(smoothFwd, up).normalize();

            const p = Math.min(1, sec / 2.87);
            // Elevated high-angle heroic sweep looking slightly DOWN over glider + glowing rooftops + harbor bay!
            const sideShift = -1.60 + 2.85 * p;
            const backDist = 4.35;
            const lift = 2.65;
            const eye = smoothPos.clone()
              .addScaledVector(smoothFwd, -backDist)
              .addScaledVector(right, sideShift)
              .addScaledVector(up, lift);
            const eyeDir = eye.clone().normalize();
            const minEyeR = Math.max(17.44, d.world.sampleRadius(eyeDir)) + 5.20;
            if (eye.length() < minEyeR) eye.copy(eyeDir.multiplyScalar(minEyeR));

            const look = smoothPos.clone()
              .addScaledVector(smoothFwd, 3.10)
              .addScaledVector(up, -1.95);
            d.follow.forward.copy(smoothFwd);
            tr.placeCamera(eye, look, up, 54);
          });
        });
        await warmup(page, 6);
        await page.keyboard.down('KeyW');
      },
      async perFrameFn(i) {
        if (i > 0 && i % 2 === 0) {
          await page.evaluate(() => {
            const d = window.__debug;
            const p = d.player;
            if (!p.isGliding) d.startGlide();
            const n = p.physics.position.clone().normalize();
            const minAlt = Math.max(17.44, d.world.sampleRadius(n)) + 3.65;
            if (p.physics.position.length() < minAlt) {
              p.physics.position.copy(n.multiplyScalar(minAlt));
              p.physics.previousPosition.copy(p.physics.position);
            }
          });
        }
      },
    });

    // =========================================================================
    // SHOT 10: LIGHTHOUSE BEACON IGNITES! (18.45s -> 20.32s)
    // Headland Lighthouse shutters burst open, massive golden volumetric beam
    // sweeps dramatically across the shimmering bay & sailboat!
    // =========================================================================
    await captureShot({
      page, cdp, shot: SHOTS[9],
      async setupFn() {
        await resetCommonState(page);
        await page.evaluate(() => {
          const d = window.__debug;
          const tr = window.__tr2;
          d.fact('clock_freed', true);
          d.fact('beacon_opened', false);
          d.setMood(1.45);
          const a = d.world.anchors.interacts.lighthouse_shutter;
          d.player.restorePose(a.position.clone(), a.forward.clone());

          const startTime = window.__captureClock.now();
          const eyeDir1 = tr.dir(-15.5, -10.5);
          const eyeDir2 = tr.dir(-10.0, -3.5);
          const look1 = tr.dir(3.0, -25.8).multiplyScalar(21.6);
          const look2 = tr.dir(-1.0, -23.0).multiplyScalar(21.1);

          tr.setCustomCamera(() => {
            const sec = Math.max(0, (window.__captureClock.now() - startTime) / 1000);
            const p = Math.min(1, sec / 1.87);
            const e = p * p * (3 - 2 * p);
            const eDir = tr.slerpDir(eyeDir1, eyeDir2, e);
            const radius = 23.6 + 0.9 * e;
            tr.placeCamera(eDir.clone().multiplyScalar(radius), look1.clone().lerp(look2, e), eDir, 46);
          });
        });
        await warmup(page, 10);
      },
      async perFrameFn(i, localT) {
        if (i === 5) {
          await page.evaluate(() => window.__debug.fact('beacon_opened', true));
        }
        if (localT >= 0.16) {
          const mp = Math.min(1, (localT - 0.16) / 1.3);
          await page.evaluate(v => window.__debug.setMood(v), 1.45 + 0.85 * mp);
        }
      },
    });

    // =========================================================================
    // SHOT 11: ROPES SNAP FREE & SAILS BILLOW! (20.32s -> 21.78s)
    // Close pier-to-cove angle watching mooring ropes snap free one by one
    // while the sailboat's cream sails billow dramatically full!
    // =========================================================================
    await captureShot({
      page, cdp, shot: SHOTS[10],
      async setupFn() {
        await resetCommonState(page);
        await page.evaluate(() => {
          const d = window.__debug;
          const tr = window.__tr2;
          d.fact('clock_freed', true);
          d.fact('beacon_opened', true);
          d.fact('rope_1_untied', false);
          d.fact('rope_2_untied', false);
          d.fact('rope_3_untied', false);
          d.setMood(2.15);

          // Stand traveler beside middle mooring bollard (`rope_2`) facing the sailboat
          const r2 = d.world.anchors.interacts.rope_2;
          d.player.restorePose(r2.position.clone(), r2.forward.clone());

          const startTime = window.__captureClock.now();
          // Crisp pier-side hero framing showing bollards, mooring lines & billowing sailboat full-frame!
          const eyeDir1 = tr.dir(-4.0, -2.0);
          const eyeDir2 = tr.dir(-8.2, -0.5);
          const look1 = tr.dir(-12.2, -13.5).multiplyScalar(19.0);
          const look2 = tr.dir(-13.8, -16.8).multiplyScalar(19.2);

          tr.setCustomCamera(() => {
            const sec = Math.max(0, (window.__captureClock.now() - startTime) / 1000);
            const p = Math.min(1, sec / 1.46);
            const e = p * p * (3 - 2 * p);
            const eDir = tr.slerpDir(eyeDir1, eyeDir2, e);
            const radius = d.world.sampleRadius(eDir) + 2.35 + 0.25 * e;
            tr.placeCamera(eDir.clone().multiplyScalar(radius), look1.clone().lerp(look2, e), eDir, 46);
          });
        });
        await warmup(page, 10);
      },
      async perFrameFn(i) {
        if (i === 4) await page.evaluate(() => { window.__debug.fact('rope_1_untied', true); window.__debug.player.performWave(0.5); });
        if (i === 14) await page.evaluate(() => window.__debug.fact('rope_2_untied', true));
        if (i === 24) await page.evaluate(() => window.__debug.fact('rope_3_untied', true));
      },
    });

    // =========================================================================
    // SHOT 12: PLANET TRANSFORMS TIMELAPSE (2x SPEED!) (21.78s -> 23.23s)
    // Energetic 2x orbital glow-up (mood 0.15 -> 3.0) as golden Kongming
    // sky-lanterns rise all around the planet!
    // =========================================================================
    await captureShot({
      page, cdp, shot: SHOTS[11],
      stepScale: 2, // True 2x energetic simulation speed!
      async setupFn() {
        await resetCommonState(page);
        await page.evaluate(() => {
          const d = window.__debug;
          const tr = window.__tr2;
          tr.useFollowCamera();
          d.setOverview(true);
          d.setHudHidden(true);
          d.fact('clock_freed', true);
          d.fact('beacon_opened', true);
          d.fact('rope_1_untied', true);
          d.fact('rope_2_untied', true);
          d.fact('rope_3_untied', true);
          d.setMood(0.15);
          d.overview.aim(tr.dir(10.0, -34.0), new tr.Vec3(0, 1, 0), 54.0);
        });
        await warmup(page, 18, DT_MS);
      },
      async perFrameFn(i, _localT, total) {
        const p = i / Math.max(1, total - 1);
        const e = p * p * (3 - 2 * p);
        await page.evaluate(({ p, e }) => {
          const d = window.__debug;
          const tr = window.__tr2;
          const lat = 10.0 - 4.0 * e;
          const lon = -34.0 + 34.0 * e;
          const dist = 54.0 - 7.0 * e;
          d.overview.aim(tr.dir(lat, lon), new tr.Vec3(0, 1, 0), dist);
          d.setMood(0.15 + 2.85 * p);
        }, { p, e });
      },
    });

    // =========================================================================
    // SHOT 13: SAILING INTO STARLIGHT (23.23s -> 27.05s — GOLDEN CLIMAX + 1 VO!)
    // Sweeping hero finale of the full billowing sailboat gliding toward the
    // gigantic Ringed Ocean Moon surrounded by floating Kongming sky-lanterns!
    // =========================================================================
    await captureShot({
      page, cdp, shot: SHOTS[12],
      async setupFn() {
        await resetCommonState(page);
        await page.evaluate(() => {
          const d = window.__debug;
          const tr = window.__tr2;
          d.fact('clock_freed', true);
          d.fact('beacon_opened', true);
          d.fact('rope_1_untied', true);
          d.fact('rope_2_untied', true);
          d.fact('rope_3_untied', true);
          d.setMood(3.0);
          for (const id of ['archway', 'bluff', 'fountain', 'windmill', 'observatory']) {
            d.collectTicket(id);
          }
          const sp = d.world.anchors.spawn;
          d.player.restorePose(sp.position.clone(), sp.forward.clone());
          d.story.beginSailing();
          d.story.setSailProgress(0.06);

          const startTime = window.__captureClock.now();
          const camDir1 = tr.dir(-13.8, 3.6);
          const camDir2 = tr.dir(-17.8, -5.8);
          const look1 = tr.dir(-5.8, -21.8).multiplyScalar(20.1);
          const look2 = tr.dir(-10.8, -28.8).multiplyScalar(20.4);

          tr.setCustomCamera(() => {
            const sec = Math.max(0, (window.__captureClock.now() - startTime) / 1000);
            const p = Math.min(1, sec / 3.82);
            const e = p * p * (3 - 2 * p);
            const eDir = tr.slerpDir(camDir1, camDir2, e);
            const radius = 21.4 + 1.3 * e;
            tr.placeCamera(eDir.clone().multiplyScalar(radius), look1.clone().lerp(look2, e), eDir, 46);
          });
        });
        await warmup(page, 60);
      },
      async perFrameFn(_i, localT) {
        const p = Math.min(1, localT / 3.82);
        const eased = p * p * (3 - 2 * p);
        await page.evaluate(sp => window.__debug.story.setSailProgress(sp), 0.06 + 0.38 * eased);
      },
    });

    // =========================================================================
    // SHOT 14: PIER FAREWELL (27.05s -> 28.97s)
    // Warm golden silhouette of traveler (holding brass lantern) & ginger cat
    //「潮汐」watching the sailboat & Kongming lanterns drift toward the moon!
    // =========================================================================
    await captureShot({
      page, cdp, shot: SHOTS[13],
      async setupFn() {
        await resetCommonState(page);
        await page.evaluate(() => {
          const d = window.__debug;
          const tr = window.__tr2;
          d.fact('clock_freed', true);
          d.fact('beacon_opened', true);
          d.fact('rope_1_untied', true);
          d.fact('rope_2_untied', true);
          d.fact('rope_3_untied', true);
          d.setMood(3.0);
          d.story.beginSailing();
          d.story.setSailProgress(0.46);

          // Place traveler at the curved cedar pier facing seaward toward the departing sailboat & Ringed Moon!
          const sp = d.world.anchors.spawn;
          const up0 = sp.normal.clone();
          const seaFwd = tr.tangent(up0, tr.dir(-13.0, -24.0).sub(up0));
          d.player.restorePose(sp.position.clone().addScaledVector(up0, 0.04), seaFwd);
          d.catFollow(false);

          const startTime = window.__captureClock.now();
          tr.setCustomCamera(() => {
            const sec = Math.max(0, (window.__captureClock.now() - startTime) / 1000);
            const p = Math.min(1, sec / 1.92);
            const e = p * p * (3 - 2 * p);
            const pPos = d.player.renderPosition;
            const up = d.player.renderNormal;
            const fwd = tr.tangent(up, tr.dir(-11.5, -22.5).sub(up));
            const right = new tr.Vec3().crossVectors(fwd, up).normalize();
            const eye = pPos.clone()
              .addScaledVector(fwd, -2.55 - 0.35 * e)
              .addScaledVector(right, 0.55 - 0.25 * e)
              .addScaledVector(up, 1.38 + 0.18 * e);
            const look = pPos.clone()
              .addScaledVector(fwd, 5.20)
              .addScaledVector(right, -0.35)
              .addScaledVector(up, 1.05 + 0.12 * e);
            tr.placeCamera(eye, look, up, 48);
          });
        });
        await warmup(page, 40);
      },
      async perFrameFn(_i, localT) {
        const p = Math.min(1, localT / 1.92);
        await page.evaluate(sp => window.__debug.story.setSailProgress(sp), 0.46 + 0.16 * p);
      },
    });

    // =========================================================================
    // SHOT 15: STAMPED TICKET SHOWCASE (28.97s -> 30.89s)
    // Authentic「未盖日期的船票 · 等风港」(`今天，只和晚风一起` + `✦ 拾风人 · 5/5`)!
    // =========================================================================
    await captureShot({
      page, cdp, shot: SHOTS[14],
      async setupFn() {
        await resetCommonState(page);
        await page.evaluate(() => {
          const d = window.__debug;
          const tr = window.__tr2;
          d.fact('clock_freed', true);
          d.fact('beacon_opened', true);
          d.fact('rope_1_untied', true);
          d.fact('rope_2_untied', true);
          d.fact('rope_3_untied', true);
          d.setMood(3.0);
          for (const id of ['archway', 'bluff', 'fountain', 'windmill', 'observatory']) {
            d.collectTicket(id);
          }

          const snapCamDir = tr.dir(-15.8, -1.2);
          const snapLook = tr.dir(-8.2, -25.2).multiplyScalar(20.25);
          tr.setCustomCamera(() => {
            tr.placeCamera(snapCamDir.clone().multiplyScalar(22.1), snapLook, snapCamDir, 45);
          });
          d.story.beginSailing();
          d.story.setSailProgress(0.28);
          for (let k = 0; k < 45; k++) window.__captureClock.step(1000 / 30);

          d.triggerFinale();
          d.release();
          tr.placeCamera(snapCamDir.clone().multiplyScalar(22.1), snapLook, snapCamDir, 45);
          d.story.setSailProgress(0.28);
          window.__captureClock.step(1000 / 30);
        });
        await page.keyboard.press('Space');
        await page.evaluate(() => {
          window.__captureClock.step(1000 / 30);
          window.__debug.setPostcardNote('今天，只和晚风一起');
        });
        await page.evaluate(() => new Promise(r => setTimeout(r, 250)));
        await page.evaluate(() => {
          window.__debug.setPostcardNote('今天，只和晚风一起');
          window.__captureClock.step(1000 / 30);
        });
        await warmup(page, 6);
      },
    });

    // =========================================================================
    // SHOT 16: PUNCH-OUT END SLAM (30.89s -> 33.80s)
    // Radiant Kongming-lantern festival planet + giant ringed moon orbiting
    // cleanly behind bold gold/cream title & poetic tagline!
    // =========================================================================
    await captureShot({
      page, cdp, shot: SHOTS[15],
      async setupFn() {
        await resetCommonState(page);
        await page.evaluate(() => {
          const d = window.__debug;
          const tr = window.__tr2;
          tr.useFollowCamera();
          d.setOverview(true);
          d.setHudHidden(true);
          d.fact('clock_freed', true);
          d.fact('beacon_opened', true);
          d.fact('rope_1_untied', true);
          d.fact('rope_2_untied', true);
          d.fact('rope_3_untied', true);
          d.setMood(3.0);
          d.overview.aim(tr.dir(9.5, -16.0), new tr.Vec3(0, 1, 0), 62.0);
        });
        await warmup(page, 45);
      },
      async perFrameFn(i, _localT, total) {
        const p = i / Math.max(1, total - 1);
        const e = p * p * (3 - 2 * p);
        await page.evaluate(({ e }) => {
          const d = window.__debug;
          const tr = window.__tr2;
          d.overview.aim(tr.dir(9.5 - 2.0 * e, -16.0 + 12.0 * e), new tr.Vec3(0, 1, 0), 62.0 - 4.0 * e);
        }, { e });
      },
    });

    if (errors.length > 0) {
      console.warn('⚠ Console/Page errors:', errors);
    } else {
      console.log('\n✓ Zero console/page errors across all shots!');
    }
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
  }
}

/** Build a labeled 4x4 scout contact sheet (mid-frame of every single shot) for instant visual audit! */
async function buildScoutSheet() {
  const midImgs = [];
  for (const s of SHOTS) {
    const midF = Math.min(s.frames - 1, Math.max(0, Math.round(s.frames * 0.52)));
    const p = resolve(SCOUT_DIR, `${s.id}_f${String(midF).padStart(3, '0')}.png`);
    if (existsSync(p)) midImgs.push({ shot: s, path: p });
  }
  if (midImgs.length === 16) {
    const inputs = midImgs.flatMap(x => ['-i', x.path]);
    const scaled = midImgs.map((x, i) => `[${i}:v]scale=480:270[v${i}]`).join(';');
    const stack = `${midImgs.map((_, i) => `[v${i}]`).join('')}xstack=inputs=16:layout=0_0|480_0|960_0|1440_0|0_270|480_270|960_270|1440_270|0_540|480_540|960_540|1440_540|0_810|480_810|960_810|1440_810[out]`;
    await execFileAsync('ffmpeg', ['-y', '-v', 'error', ...inputs, '-filter_complex', `${scaled};${stack}`, '-map', '[out]', '-frames:v', '1', '-q:v', '2', resolve(SCOUT_DIR, 'scout-sheet-mid.jpg')]);
    console.log(`✓ Saved 16-shot mid-frame scout sheet: ${resolve(SCOUT_DIR, 'scout-sheet-mid.jpg')}`);
  }
}

/** Encode final 1920x1080 30fps beat-synced hard-cut MP4 with -15 LUFS loudnorm + crisp real SFX + 1 VO punchline! */
async function encodeTrailer() {
  console.log(`\n🎬 Encoding ${TOTAL_DURATION.toFixed(2)}s (${TOTAL_FRAMES}f @ ${FPS}fps) beat-synced trailer...`);
  const audioDir = resolve(ROOT, 'public/audio');
  const vo2Path = resolve(ROOT, 'release/audio/vo-02.wav');

  // 1. Write FFmpeg concat demuxer file listing every exact captured PNG frame in strict shot order
  const concatLines = [];
  const frameDur = (1 / FPS).toFixed(6);
  for (const s of SHOTS) {
    for (let i = 1; i <= s.frames; i++) {
      const p = resolve(FRAMES_DIR, `${s.id}_${String(i).padStart(4, '0')}.png`);
      if (!existsSync(p)) throw new Error(`Missing frame: ${p}`);
      concatLines.push(`file '${p}'`, `duration ${frameDur}`);
    }
  }
  const lastShot = SHOTS[SHOTS.length - 1];
  concatLines.push(`file '${resolve(FRAMES_DIR, `${lastShot.id}_${String(lastShot.frames).padStart(4, '0')}.png`)}'`);
  const concatPath = resolve(FRAMES_DIR, 'frames.txt');
  await writeFile(concatPath, concatLines.join('\n') + '\n', 'utf-8');

  // 2. Mix multi-track audio -> intermediate 48kHz WAV, measure exact integrated LUFS, then apply exact gain to -15.0 LUFS!
  const voStart = +(SHOTS[12].startSec + 0.32).toFixed(3); // ~23.55s right over Sailing Into Starlight climax!
  const voEnd = +(voStart + 3.22).toFixed(3);              // ~26.77s (trimmed vo-02 3.76..6.98s = "把一张未盖日期的船票，交给远方的海。")

  // Crisp real SFX hits locked to exact visual cut/action timestamps!
  const sfxSpec = [
    { file: 'sfx-windcall.mp3',   sec: SHOTS[1].startSec + 0.05,  vol: 0.95 }, // s02 wind-call cut!
    { file: 'sfx-cat.mp3',        sec: SHOTS[1].startSec + 0.70,  vol: 0.68 }, // s02 ginger cat hop!
    { file: 'sfx-boat.mp3',       sec: SHOTS[2].startSec + 0.06,  vol: 0.88 }, // s03 paper boat launch cut!
    { file: 'sfx-clock.mp3',      sec: SHOTS[4].startSec + 0.04,  vol: 0.95 }, // s05 clocktower drop-in!
    { file: 'sfx-glide.mp3',      sec: SHOTS[7].startSec + 0.45,  vol: 0.95 }, // s08 origami glider pop-open!
    { file: 'sfx-lighthouse.mp3', sec: SHOTS[9].startSec + 0.05,  vol: 0.92 }, // s10 lighthouse beacon ignites!
    { file: 'sfx-rope.mp3',       sec: SHOTS[10].startSec + 0.06, vol: 0.95 }, // s11 ropes snap free!
    { file: 'sfx-ticket.mp3',     sec: SHOTS[14].startSec + 0.05, vol: 0.80 }, // s15 ticket card pop!
  ];

  const aInputArgs = [
    '-i', BGM_PATH,                                       // 0: Seed Audio 1.0 124.7 BPM BGM
    '-stream_loop', '-1', '-i', resolve(audioDir, 'amb-sea.mp3'), // 1: ocean breeze bed
    '-i', vo2Path,                                        // 2: vo-02.wav (trimmed to 2nd sentence only!)
    ...sfxSpec.flatMap(x => ['-i', resolve(audioDir, x.file)]),
  ];

  // Dynamic smooth music ducking under the single 3.22s VO punchline (drops to 0.34 cleanly, restores smoothly!)
  const d0 = (voStart - 0.30).toFixed(3);
  const d1 = voStart.toFixed(3);
  const d2 = voEnd.toFixed(3);
  const d3 = (voEnd + 0.35).toFixed(3);
  const duckExpr =
    `1.0-0.66*if(between(t,${d0},${d1}),(t-${d0})/0.30,if(between(t,${d1},${d2}),1,if(between(t,${d2},${d3}),(${d3}-t)/0.35,0)))`;

  const aFilters = [
    // Energetic beat-locked BGM with crisp fade-out right at 33.40 -> 33.80s
    `[0:a]aformat=sample_rates=48000:channel_layouts=stereo,atrim=0:${TOTAL_DURATION.toFixed(3)},asetpts=PTS-STARTPTS,` +
      `volume='${duckExpr}':eval=frame,afade=t=out:st=${(TOTAL_DURATION - 0.55).toFixed(3)}:d=0.55,volume=0.88[bgm]`,
    // Whisper-light ocean bed for spatial life
    `[1:a]aformat=sample_rates=48000:channel_layouts=stereo,atrim=0:${TOTAL_DURATION.toFixed(3)},asetpts=PTS-STARTPTS,` +
      `afade=t=in:st=0:d=0.5,afade=t=out:st=${(TOTAL_DURATION - 1.0).toFixed(3)}:d=1.0,volume=0.09[amb]`,
    // Single crisp emotional VO punchline: "把一张未盖日期的船票，交给远方的海。" (3.76s -> 6.98s of vo-02.wav)
    `[2:a]aformat=sample_rates=48000:channel_layouts=stereo,atrim=start=3.76:end=6.98,asetpts=PTS-STARTPTS,` +
      `highpass=f=85,afade=t=in:st=0:d=0.04,afade=t=out:st=3.12:d=0.10,` +
      `adelay=${Math.round(voStart * 1000)}|${Math.round(voStart * 1000)},volume=1.18[vo]`,
  ];

  const mixInputs = ['[bgm]', '[amb]', '[vo]'];
  sfxSpec.forEach((sfx, idx) => {
    const inIdx = 3 + idx;
    const ms = Math.round(sfx.sec * 1000);
    aFilters.push(`[${inIdx}:a]aformat=sample_rates=48000:channel_layouts=stereo,adelay=${ms}|${ms},volume=${sfx.vol}[sfx${idx}]`);
    mixInputs.push(`[sfx${idx}]`);
  });

  aFilters.push(
    `${mixInputs.join('')}amix=inputs=${mixInputs.length}:duration=longest:normalize=0,` +
      `atrim=0:${TOTAL_DURATION.toFixed(3)},afade=t=out:st=${(TOTAL_DURATION - 0.40).toFixed(3)}:d=0.40[mix]`,
  );

  const rawMixWav = resolve(FRAMES_DIR, 'mix-raw.wav');
  await execFileAsync('ffmpeg', [
    '-y', '-v', 'error',
    ...aInputArgs,
    '-filter_complex', aFilters.join(';'),
    '-map', '[mix]',
    '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s16le',
    rawMixWav,
  ], { maxBuffer: 20 * 1024 * 1024 });

  // Measure exact integrated loudness & compute surgical linear gain to hit -15.0 LUFS with crisp alimiter!
  const { stderr: normProbe } = await execFileAsync('ffmpeg', [
    '-hide_banner', '-i', rawMixWav,
    '-af', 'loudnorm=I=-15:TP=-1.2:LRA=11:print_format=json',
    '-f', 'null', '-',
  ]);
  const jsonMatch = normProbe.match(/\{[\s\S]*\}/);
  const measuredI = jsonMatch ? parseFloat(JSON.parse(jsonMatch[0]).input_i) : -18.0;
  const gainDb = Number((-15.0 - measuredI).toFixed(2));
  console.log(`   Measured raw mix: ${measuredI.toFixed(2)} LUFS -> applying ${gainDb >= 0 ? '+' : ''}${gainDb} dB + alimiter (-1.0 dBTP ceiling)`);

  // 3. Final high-craft H.264 High@L4.1 yuv420p +faststart encode (compact ~12-18 MB)
  const t0 = Date.now();
  await execFileAsync('ffmpeg', [
    '-y', '-v', 'error',
    '-f', 'concat', '-safe', '0', '-i', concatPath,
    '-i', rawMixWav,
    '-map', '0:v', '-map', '1:a',
    '-vf', 'scale=out_range=tv,format=yuv420p',
    '-c:v', 'libx264',
    '-profile:v', 'high',
    '-level', '4.1',
    '-tune', 'animation',
    '-preset', 'slow',
    '-crf', '26',
    '-maxrate', '4800k',
    '-bufsize', '9600k',
    '-r', String(FPS),
    '-g', String(FPS * 2),
    '-af', `volume=${gainDb}dB,alimiter=limit=0.89:attack=3:release=60:level=false`,
    '-c:a', 'aac',
    '-b:a', '160k',
    '-ar', '48000',
    '-ac', '2',
    '-movflags', '+faststart',
    '-t', TOTAL_DURATION.toFixed(3),
    OUTPUT_MP4,
  ], { maxBuffer: 20 * 1024 * 1024 });

  const info = await stat(OUTPUT_MP4);
  const mb = info.size / (1024 * 1024);
  console.log(`✓ Encoded ${OUTPUT_MP4} (${mb.toFixed(2)} MB) in ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  // 4. Verify final LUFS + true peak + ffprobe + extract 16-shot contact sheet directly from FINAL MP4!
  const { stderr: ebuOut } = await execFileAsync('ffmpeg', [
    '-hide_banner', '-nostats', '-i', OUTPUT_MP4,
    '-af', 'ebur128=peak=true', '-f', 'null', '-',
  ]);
  const summaryIdx = ebuOut.lastIndexOf('Summary:');
  if (summaryIdx !== -1) console.log('\n=== EBU R128 Final Audio Summary ===\n' + ebuOut.slice(summaryIdx).trim());

  const { stdout: probeOut } = await execFileAsync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration,size,bit_rate',
    '-show_entries', 'stream=codec_type,codec_name,width,height,r_frame_rate,avg_frame_rate,sample_rate,channels,bit_rate',
    '-of', 'default=noprint_wrappers=1',
    OUTPUT_MP4,
  ]);
  console.log('\n=== ffprobe ===\n' + probeOut.trim());

  // Extract 16-shot verification contact sheet + per-shot keyframes directly from FINAL encoded MP4!
  await rm(QA_DIR, { recursive: true, force: true });
  await mkdir(QA_DIR, { recursive: true });
  const qaImgs = [];
  for (const s of SHOTS) {
    const midT = +(s.startSec + s.duration * 0.50).toFixed(3);
    const outPng = resolve(QA_DIR, `${s.id}_mid.png`);
    await execFileAsync('ffmpeg', [
      '-y', '-v', 'error', '-ss', String(midT), '-i', OUTPUT_MP4,
      '-frames:v', '1', outPng,
    ]);
    qaImgs.push(outPng);
  }
  const qaInputs = qaImgs.flatMap(p => ['-i', p]);
  const qaScaled = qaImgs.map((_, i) => `[${i}:v]scale=480:270[v${i}]`).join(';');
  const qaStack = `${qaImgs.map((_, i) => `[v${i}]`).join('')}xstack=inputs=16:layout=0_0|480_0|960_0|1440_0|0_270|480_270|960_270|1440_270|0_540|480_540|960_540|1440_540|0_810|480_810|960_810|1440_810[out]`;
  await execFileAsync('ffmpeg', [
    '-y', '-v', 'error', ...qaInputs,
    '-filter_complex', `${qaScaled};${qaStack}`,
    '-map', '[out]', '-frames:v', '1', '-q:v', '2',
    resolve(QA_DIR, 'final-16shot-contact-sheet.jpg'),
  ]);
  console.log(`✓ Extracted FINAL MP4 16-shot contact sheet: ${resolve(QA_DIR, 'final-16shot-contact-sheet.jpg')}`);

  if (!KEEP_FRAMES) {
    await rm(FRAMES_DIR, { recursive: true, force: true });
    console.log(`✓ Cleaned ${FRAMES_DIR}`);
  }
}

async function main() {
  console.log(`=== Waiting Harbor Trailer v2 (${TOTAL_DURATION.toFixed(2)}s, ${SHOTS.length} shots, avg ${(TOTAL_DURATION / SHOTS.length).toFixed(2)}s/shot, ${beatsJson.bpm} BPM) ===`);
  if (!ENCODE_ONLY) {
    await recordAllShots();
  }
  if (SCOUT) {
    await buildScoutSheet();
    console.log(`\n✓ Scout complete! Inspect ${SCOUT_DIR}/scout-sheet-mid.jpg & individual frames.`);
  } else {
    await encodeTrailer();
  }
}

main().catch(err => {
  console.error('❌ Trailer v2 failed:', err);
  process.exit(1);
});
