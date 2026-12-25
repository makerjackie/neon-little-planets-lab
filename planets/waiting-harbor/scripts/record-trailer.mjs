#!/usr/bin/env node
/** Cinematic 1080p real-gameplay trailer recorder & audio/video mixer for
 * 《给大人的小星球 · 等风港》 (Little Planet: Waiting Harbor).
 *
 * Usage:
 *   node scripts/record-trailer.mjs --scout     # Fast 15-frame visual calibration scout -> /tmp/harbor-trailer-scout/
 *   node scripts/record-trailer.mjs             # Full 40.5s 1920x1080 30fps capture + FFmpeg mix -> release/waiting-harbor-trailer.mp4
 *   node scripts/record-trailer.mjs --keep-frames  # Retain /tmp/harbor-trailer-frames/ after encode for debugging
 */
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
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
const SKIP_CAPTURE = args.includes('--encode-only');

const PORT = 4187;
const BASE_URL = `http://127.0.0.1:${PORT}/`;
const WIDTH = 1920;
const HEIGHT = 1080;
const FPS = 30;
const DT_MS = 1000 / FPS;
const XFADE_SEC = 0.40;

const FRAMES_DIR = '/tmp/harbor-trailer-frames';
const SCOUT_DIR = '/tmp/harbor-trailer-scout';
const OUTPUT_MP4 = resolve(ROOT, 'release/waiting-harbor-trailer.mp4');

// Exact 7-Beat Storyboard Timeline (Total = 40.50s after 6 x 0.40s smooth xfade dissolves)
const SHOTS = [
  { id: 'shot1', name: 'Planet Reveal',           globalStart: 0.00,  duration: 5.70, scoutTimes: [1.8, 3.8, 5.1] },
  { id: 'shot2', name: 'Pier Wind-Call & Boat',   globalStart: 5.30,  duration: 6.40, scoutTimes: [1.4, 3.6, 5.4] },
  { id: 'shot3', name: 'Clocktower Awakens',      globalStart: 11.30, duration: 6.40, scoutTimes: [0.8, 2.8, 5.2] },
  { id: 'shot4', name: 'Summit Paper-Wing Glide', globalStart: 17.30, duration: 6.90, scoutTimes: [1.6, 3.4, 5.4] },
  { id: 'shot5', name: 'Lighthouse Beacon Bay',   globalStart: 23.80, duration: 5.90, scoutTimes: [1.6, 3.5, 5.0] },
  { id: 'shot6', name: 'Sailboat & Sky-Lanterns', globalStart: 29.30, duration: 6.40, scoutTimes: [1.5, 3.8, 5.6] },
  { id: 'shot7', name: 'Ticket Postcard EndCard', globalStart: 35.30, duration: 5.20, scoutTimes: [1.2, 3.2] },
];

// VO timing anchored to actual Seed TTS 3.0 SRT captions:
// vo-01.wav (7.31s) placed at 4.50s -> 11.81s
// vo-02.wav (7.33s) placed at 23.00s -> 30.33s
const VO1_START = 4.50;
const VO2_START = 23.00;
const SUBTITLES = [
  { start: VO1_START + 0.00, end: VO1_START + 1.48, text: '大人的世界总在赶时间。' },
  { start: VO1_START + 1.72, end: VO1_START + 6.95, text: '在等风港，你可以慢下来，去拨动停摆的钟楼，点亮海角的灯塔。' },
  { start: VO2_START + 0.00, end: VO2_START + 3.38, text: '松开三道缆绳，乘着晚风滑过屋顶，' },
  { start: VO2_START + 3.78, end: VO2_START + 6.96, text: '把一张未盖日期的船票，交给远方的海。' },
];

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
  for (let i = 0; i < 50; i++) {
    try {
      const res = await fetch(BASE_URL);
      if (res.ok) return child;
    } catch { /* retry */ }
    await new Promise(r => setTimeout(r, 150));
  }
  child.kill('SIGTERM');
  throw new Error(`vite preview failed to start on ${PORT}: ${stderr}`);
}

/** Smooth cubic Hermite interpolation in [0,1]. */
function smoothstep(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Deterministic overlay state computed solely from global movie timestamp (seconds). */
function computeOverlayState(globalT) {
  // Title card gracefully fades in on Shot 1 (0.55s -> 4.35s), completely clear before VO-1 at 4.50s
  const titleIn = smoothstep(0.55, 1.45, globalT);
  const titleOut = 1 - smoothstep(3.55, 4.40, globalT);
  const titleOpacity = Math.min(titleIn, titleOut);

  // Subtle opening fade-in from deep twilight (0.0 -> 0.65s) & closing fade-out (39.35 -> 40.50s)
  const openBlack = 1 - smoothstep(0.0, 0.65, globalT);
  const closeBlack = smoothstep(39.35, 40.48, globalT);
  const blackOpacity = Math.max(openBlack, closeBlack);

  // Minimalist bottom subtitle matching VO-1 and VO-2 with smooth 0.20s envelope
  let subText = '';
  let subOpacity = 0;
  for (const s of SUBTITLES) {
    if (globalT >= s.start - 0.05 && globalT <= s.end + 0.22) {
      const fin = smoothstep(s.start - 0.05, s.start + 0.18, globalT);
      const fout = 1 - smoothstep(s.end - 0.10, s.end + 0.22, globalT);
      const op = Math.min(fin, fout);
      if (op > subOpacity) {
        subOpacity = op;
        subText = s.text;
      }
    }
  }

  // Shot 7 postcard end-card gentle scale-in & subtle signature footer
  const isEndCard = globalT >= 35.30;
  const endCardT = Math.max(0, globalT - 35.30);
  const cardScale = 0.962 + 0.038 * smoothstep(0.0, 2.2, endCardT);
  const endFooterOpacity = isEndCard ? smoothstep(0.55, 1.45, endCardT) : 0;

  return { titleOpacity, blackOpacity, subText, subOpacity, isEndCard, cardScale, endFooterOpacity };
}

/** Inject deterministic virtual clock + trailer typography overlay helpers into browser context. */
const INIT_SCRIPT = () => {
  localStorage.clear();

  // Ensure Chromium compositor never reads a cleared WebGL backbuffer during deterministic frame capture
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
    disable() {
      enabled = false;
    },
    now() {
      return virtualNow;
    },
    step(dtMs) {
      virtualNow += dtMs;
      const batch = Array.from(queue.values());
      queue.clear();
      for (const cb of batch) {
        cb(virtualNow);
      }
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
      if (customCamUpdater) {
        customCamUpdater(dt, player, world);
      } else {
        origFollowUpdate(dt, player, world);
      }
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

    window.__trailer = {
      Vec3,
      dir,
      tangent,
      slerpDir,
      useFollowCamera() {
        customCamUpdater = null;
      },
      setCustomCamera(fn) {
        customCamUpdater = fn;
      },
      placeCamera(eyePos, lookAtPos, upVec) {
        const cam = d.camera;
        cam.position.copy(eyePos);
        cam.up.copy(upVec).normalize();
        cam.lookAt(lookAtPos);
        cam.updateMatrixWorld(true);
      },
      // Place camera relative to a spherical anchor point (lat, lon) with local South/East/Up offsets
      anchorFrame(lat, lon) {
        const u = dir(lat, lon);
        const r = d.world.sampleRadius(u);
        const base = u.clone().multiplyScalar(r);
        const north = tangent(u, new Vec3(0, 1, 0));
        const east = new Vec3().crossVectors(north, u).normalize();
        return { u, r, base, north, east };
      },
    };

    // Inject crisp cinema overlay DOM (Songti SC serif title card, minimalist subtitles, clean postcard showcase, fade veil)
    const style = document.createElement('style');
    style.id = 'trailer-cinema-style';
    style.textContent = `
      #trailer-overlay {
        position: fixed;
        inset: 0;
        z-index: 60;
        pointer-events: none;
        font-family: "Songti SC", "STSong", "Noto Serif SC", Georgia, serif;
      }
      .tr-title-card {
        position: fixed;
        top: 28px;
        left: 0;
        right: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        text-align: center;
        opacity: 0;
        will-change: opacity, transform;
      }
      .tr-title-main {
        margin: 0;
        font-size: 40px;
        font-weight: 600;
        letter-spacing: 0.24em;
        padding-left: 0.24em;
        color: #fbf4e3;
        text-shadow: 0 4px 28px rgba(8, 13, 28, 0.88), 0 0 26px rgba(242, 196, 109, 0.26);
      }
      .tr-title-rule {
        width: 108px;
        height: 1px;
        margin: 10px 0 8px;
        background: linear-gradient(90deg, rgba(242,196,109,0), rgba(242,196,109,0.72), rgba(242,196,109,0));
      }
      .tr-title-en {
        font: 500 13px/1.3 ui-monospace, SFMono-Regular, Menlo, monospace;
        letter-spacing: 0.42em;
        padding-left: 0.42em;
        color: rgba(212, 232, 238, 0.82);
        text-shadow: 0 2px 12px rgba(8, 13, 28, 0.85);
      }
      .tr-sub-band {
        position: fixed;
        left: 0;
        right: 0;
        bottom: 0;
        height: 146px;
        display: flex;
        align-items: flex-end;
        justify-content: center;
        padding-bottom: 48px;
        background: linear-gradient(180deg, rgba(12,18,32,0) 0%, rgba(12,18,32,0.44) 68%, rgba(10,15,28,0.68) 100%);
        opacity: 0;
      }
      .tr-sub-text {
        max-width: 1440px;
        padding: 0 48px;
        font-size: 32px;
        font-weight: 500;
        line-height: 1.5;
        letter-spacing: 0.10em;
        color: #fcf5e6;
        text-align: center;
        text-shadow:
          0 2px 12px rgba(6, 10, 22, 0.96),
          0 0 24px rgba(6, 10, 22, 0.85),
          0 1px 2px rgba(0, 0, 0, 0.95);
      }
      .tr-end-footer {
        position: fixed;
        left: 0;
        right: 0;
        bottom: 42px;
        text-align: center;
        opacity: 0;
        color: rgba(245, 235, 213, 0.84);
        font-size: 20px;
        letter-spacing: 0.28em;
        padding-left: 0.28em;
        text-shadow: 0 2px 16px rgba(6, 10, 22, 0.85);
      }
      .tr-end-footer small {
        display: block;
        margin-top: 6px;
        font: 500 11px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace;
        letter-spacing: 0.38em;
        color: rgba(242, 196, 109, 0.72);
      }
      .tr-black-veil {
        position: fixed;
        inset: 0;
        background: #0d1322;
        opacity: 0;
      }
      /* Cinema presentation of the authentic TicketPostcardModal for Shot 7 End Card */
      body.trailer-endcard .postcard-modal {
        background: rgba(11, 16, 29, 0.62) !important;
        backdrop-filter: blur(8px) !important;
        -webkit-backdrop-filter: blur(8px) !important;
        padding-bottom: 92px !important;
      }
      body.trailer-endcard .postcard-sheet {
        width: 1120px !important;
        max-height: none !important;
        padding: 16px !important;
        border-radius: 22px !important;
        background: linear-gradient(180deg, rgba(22, 33, 56, 0.90) 0%, rgba(15, 23, 40, 0.94) 100%) !important;
        border: 1px solid rgba(240, 211, 148, 0.42) !important;
        box-shadow: 0 32px 90px rgba(3, 7, 16, 0.78), 0 0 42px rgba(242, 196, 109, 0.10) !important;
        transform: scale(var(--tr-card-scale, 1));
        transform-origin: center center;
      }
      body.trailer-endcard .postcard-note-row,
      body.trailer-endcard .postcard-actions {
        display: none !important;
      }
      /* Hide title-screen UI buttons cleanly during cinematic Shot 1 Planet Reveal */
      body.trailer-hide-title .title-screen {
        opacity: 0 !important;
        visibility: hidden !important;
      }
    `;
    document.head.appendChild(style);

    const overlay = document.createElement('div');
    overlay.id = 'trailer-overlay';
    overlay.innerHTML = `
      <div class="tr-title-card" id="tr-title-card">
        <h1 class="tr-title-main">给大人的小星球 · 等风港</h1>
        <div class="tr-title-rule"></div>
        <div class="tr-title-en">WAITING HARBOR</div>
      </div>
      <div class="tr-sub-band" id="tr-sub-band">
        <div class="tr-sub-text" id="tr-sub-text"></div>
      </div>
      <div class="tr-end-footer" id="tr-end-footer">
        给大人的小星球 · 等风港
        <small>LITTLE PLANET · WAITING HARBOR</small>
      </div>
      <div class="tr-black-veil" id="tr-black-veil"></div>
    `;
    document.body.appendChild(overlay);

    window.__trailer.applyOverlay = st => {
      const titleEl = document.getElementById('tr-title-card');
      const subBand = document.getElementById('tr-sub-band');
      const subText = document.getElementById('tr-sub-text');
      const endFooter = document.getElementById('tr-end-footer');
      const veil = document.getElementById('tr-black-veil');

      titleEl.style.opacity = st.titleOpacity.toFixed(4);
      titleEl.style.transform = `translate3d(0, ${((1 - st.titleOpacity) * 10).toFixed(2)}px, 0)`;

      subBand.style.opacity = st.subOpacity.toFixed(4);
      if (st.subText && subText.textContent !== st.subText) subText.textContent = st.subText;

      endFooter.style.opacity = st.endFooterOpacity.toFixed(4);
      veil.style.opacity = st.blackOpacity.toFixed(4);
      document.body.classList.toggle('trailer-endcard', !!st.isEndCard);
      document.documentElement.style.setProperty('--tr-card-scale', st.cardScale.toFixed(4));
    };
  });
}

/** Step N deterministic 30fps frames without saving (for scene settle / warmup). */
async function warmup(page, frames) {
  await page.evaluate(({ n, dt }) => {
    for (let i = 0; i < n; i++) window.__captureClock.step(dt);
  }, { n: frames, dt: DT_MS });
  await page.evaluate(() => window.__captureClock.waitPaint());
}

/** Run a single shot cleanly, capturing every frame (full mode) or selected scout frames (--scout mode). */
async function captureShot({ page, cdp, shot, setupFn, perFrameFn }) {
  const totalFrames = Math.round(shot.duration * FPS);
  const scoutFrameSet = new Set(shot.scoutTimes.map(sec => Math.min(totalFrames - 1, Math.max(0, Math.round(sec * FPS)))));
  const outDir = SCOUT ? SCOUT_DIR : FRAMES_DIR;

  console.log(`\n▶ [${shot.id}] ${shot.name} (${shot.duration.toFixed(2)}s / ${totalFrames} frames @ ${FPS}fps)`);
  await setupFn();

  const t0 = Date.now();
  let captured = 0;
  for (let i = 0; i < totalFrames; i++) {
    const localT = i / FPS;
    const globalT = shot.globalStart + localT;

    if (perFrameFn) {
      await perFrameFn(i, localT, globalT, totalFrames);
    }

    const overlayState = computeOverlayState(globalT);
    await page.evaluate(({ dt, ov }) => {
      window.__trailer.applyOverlay(ov);
      window.__captureClock.step(dt);
    }, { dt: DT_MS, ov: overlayState });

    const shouldSave = !SCOUT || scoutFrameSet.has(i);
    if (shouldSave) {
      await page.evaluate(() => window.__captureClock.waitPaint());
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      const buf = Buffer.from(data, 'base64');
      const filename = SCOUT
        ? `${shot.id}_t${localT.toFixed(1).replace('.', 'p')}s.png`
        : `${shot.id}_${String(i + 1).padStart(4, '0')}.png`;
      await writeFile(resolve(outDir, filename), buf);
      captured++;
    }

    if (!SCOUT && ((i + 1) % 60 === 0 || i === totalFrames - 1)) {
      const elapsedSec = ((Date.now() - t0) / 1000).toFixed(1);
      console.log(`   ${shot.id}: ${i + 1}/${totalFrames} frames (${elapsedSec}s)`);
    }
  }
  console.log(`   ✓ ${shot.id} complete (${captured} pngs saved in ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
}

async function recordAllShots() {
  const server = await startPreviewServer();
  let browser;
  try {
    if (SCOUT) {
      await rm(SCOUT_DIR, { recursive: true, force: true });
      await mkdir(SCOUT_DIR, { recursive: true });
    } else {
      await rm(FRAMES_DIR, { recursive: true, force: true });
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
    await page.waitForTimeout(400);

    await setupBrowserHelpers(page);
    await page.evaluate(() => {
      document.body.classList.add('trailer-hide-title');
      window.__debug.setHudHidden(true);
      window.__captureClock.enable();
    });

    // =========================================================================
    // SHOT 1 (0.00s – 5.70s): Planet Reveal — orbital overview, mood 0 -> 1
    // =========================================================================
    await captureShot({
      page,
      cdp,
      shot: SHOTS[0],
      async setupFn() {
        await page.evaluate(() => {
          const d = window.__debug;
          const tr = window.__trailer;
          tr.useFollowCamera();
          d.setOverview(true);
          d.setHudHidden(true);
          d.setMood(0);
          // Spacious orbital framing (dist 72 -> 61) so title card breathes in pure starry sky above the planet!
          d.overview.aim(tr.dir(11.5, -20.5), new tr.Vec3(0, 1, 0), 72.0);
        });
        // Warm up 45 frames so sky title dome, golden orbital arcs & ringed Ocean Moon settle crisply
        await warmup(page, 45);
      },
      async perFrameFn(_i, localT, _globalT) {
        const p = Math.min(1, localT / 5.70);
        const ease = p * p * (3 - 2 * p);
        await page.evaluate(({ e, rawP }) => {
          const d = window.__debug;
          const tr = window.__trailer;
          const lat = 11.5 - 4.8 * e;
          const lon = -20.5 + 15.5 * e;
          const dist = 72.0 - 11.0 * e;
          d.overview.aim(tr.dir(lat, lon), new tr.Vec3(0, 1, 0), dist);
          d.setMood(Math.min(1.0, rawP * 1.05));
        }, { e: ease, rawP: p });
      },
    });

    // =========================================================================
    // SHOT 2 (5.30s – 11.70s): Pier Dawn, Lantern Wind-Call, Ginger Cat & Paper Boat
    // =========================================================================
    await captureShot({
      page,
      cdp,
      shot: SHOTS[1],
      async setupFn() {
        await page.evaluate(() => {
          const d = window.__debug;
          const tr = window.__trailer;
          d.setOverview(false);
          d.setPhase('playing');
          d.setHudHidden(true);
          d.setMood(0.65);

          // Place traveler at the curved cedar pier spawn looking toward cove, cat, sailboat & lighthouse
          const sp = d.world.anchors.spawn;
          d.player.restorePose(sp.position.clone().addScaledVector(sp.normal, 0.04), sp.forward.clone());
          d.catFollow(false);
          d.follow.reset(d.player, d.world);

          // Two-phase graceful crane:
          // Phase A (0..2.7s): Frames traveler + brass lantern wind-call + golden wind-ribbon + ginger cat「潮汐」+ keeper + ringed moon
          // Phase B (2.7..6.4s): Cranes smoothly out & slightly elevated over the seaward edge of the pier,
          // revealing open turquoise cove water right beside the pier as glowing origami paper boats drift out!
          const startTime = window.__captureClock.now();
          tr.setCustomCamera(() => {
            const sec = Math.max(0, (window.__captureClock.now() - startTime) / 1000);
            const pPos = d.player.renderPosition;
            const up = d.player.renderNormal;
            const fwd = tr.tangent(up, tr.dir(-9.5, -14.8).sub(up));
            const right = new tr.Vec3().crossVectors(fwd, up).normalize();

            const phaseB = Math.min(1, Math.max(0, (sec - 2.35) / 2.25));
            const eB = phaseB * phaseB * (3 - 2 * phaseB);
            const gentleDrift = Math.min(1, sec / 6.4);

            // Phase A stays cleanly inside the warm cedar boardwalk (zero bottom-right kiosk roof corner!),
            // framing traveler + brass lantern wind-call + golden ribbon + ginger cat「潮汐」+ keeper + moon;
            // Phase B glides seaward (-right) revealing open turquoise cove water & glowing drifting origami paper boats!
            const backDist = 2.72 - 0.92 * eB - 0.18 * gentleDrift;
            const sideShift = -0.25 - 1.95 * eB;
            const lift = 1.56 + 1.25 * eB;

            const eye = pPos.clone()
              .addScaledVector(fwd, -backDist)
              .addScaledVector(right, sideShift)
              .addScaledVector(up, lift);
            const look = pPos.clone()
              .addScaledVector(fwd, 2.35 - 0.15 * eB)
              .addScaledVector(right, -0.10 - 1.45 * eB)
              .addScaledVector(up, 0.72 - 0.85 * eB);
            tr.placeCamera(eye, look, up);
          });
        });
        await warmup(page, 18);
      },
      async perFrameFn(i) {
        // Trigger Lantern Wind-Call at localT = 0.85s (global 6.15s) -> golden ribbon + ginger cat hops up!
        if (i === Math.round(0.85 * FPS)) {
          await page.evaluate(() => {
            window.__debug.triggerWindCall('clock');
          });
        }
        // Release glowing origami paper boats directly onto the open turquoise cove water beside the pier!
        if (i === Math.round(2.85 * FPS)) {
          await page.evaluate(() => {
            const d = window.__debug;
            const tr = window.__trailer;
            const up = d.player.normal.clone();
            // Aim squarely seaward into the deep turquoise cove right next to the boardwalk
            const towardWater = tr.tangent(up, tr.dir(-13.8, -11.5).sub(up));
            d.player.forward.copy(towardWater);
            d.releasePaperBoat();
          });
        }
        if (i === Math.round(3.75 * FPS)) {
          await page.evaluate(() => {
            const d = window.__debug;
            const tr = window.__trailer;
            const up = d.player.normal.clone();
            const towardWater = tr.tangent(up, tr.dir(-11.2, -13.8).sub(up));
            d.player.forward.copy(towardWater);
            d.releasePaperBoat();
          });
        }
      },
    });

    // =========================================================================
    // SHOT 3 (11.30s – 17.70s): Clocktower Awakens — golden dials & spinning vanes
    // =========================================================================
    await captureShot({
      page,
      cdp,
      shot: SHOTS[2],
      async setupFn() {
        await page.evaluate(() => {
          const d = window.__debug;
          const tr = window.__trailer;
          d.setHudHidden(true);
          d.fact('clock_freed', false);
          d.setMood(0.32);

          // Place traveler right in front of the brass brake lever on the circular summit plaza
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
            const p = Math.min(1, sec / 6.4);
            const e = p * p * (3 - 2 * p);
            // Clean interior-rim architectural crane arc (in front of the stairway bunting cable -> ZERO wire across lens!)
            // framing BOTH traveler & clockmaker at the lever AND the full glowing astronomical clock & spinning brass wind-vanes!
            const ang = -0.30 + 0.60 * e;
            const dist = 6.15 + 0.55 * e;
            const elev = 1.85 + 0.95 * e;
            const radial = south.clone().multiplyScalar(Math.cos(ang)).addScaledVector(east, Math.sin(ang)).normalize();
            const eye = base.clone().addScaledVector(radial, dist).addScaledVector(up, elev);
            const look = base.clone().addScaledVector(up, 2.48 + 0.48 * e);
            tr.placeCamera(eye, look, up);
          });
        });
        await warmup(page, 12);
      },
      async perFrameFn(i, localT) {
        if (i === Math.round(1.15 * FPS)) {
          await page.evaluate(() => {
            const d = window.__debug;
            d.fact('clock_freed', true);
            d.player.performWave(0.8);
          });
        }
        // Smooth mood ramp from 0.32 -> 1.15 as the clocktower awakens and amber motes bloom
        if (localT >= 1.15) {
          const mp = Math.min(1, (localT - 1.15) / 3.8);
          await page.evaluate(v => window.__debug.setMood(v), 0.32 + 0.83 * mp);
        }
      },
    });

    // =========================================================================
    // SHOT 4 (17.30s – 24.20s): Summit Paper-Wing Gliding! (Signature Joy Moment)
    // =========================================================================
    await captureShot({
      page,
      cdp,
      shot: SHOTS[3],
      async setupFn() {
        await page.evaluate(() => {
          const d = window.__debug;
          const tr = window.__trailer;
          d.setHudHidden(true);
          d.fact('clock_freed', true);
          d.setMood(1.25);

          // Position traveler on the open western-south Clocktower Summit ridge overlooking the glowing
          // Lantern Old Town rooftops -> turquoise Harbor Cove -> glowing Headland Lighthouse & Ringed Moon!
          const startN = tr.dir(31.8, 3.6);
          const aimN = tr.dir(-10.0, -11.5);
          const fwd = tr.tangent(startN, aimN.clone().sub(startN));
          d.player.reset(startN, fwd);
          d.follow.reset(d.player, d.world);

          // Hero chase camera showcasing wide cream-and-brass origami paper-wing glider,
          // lantern-lit town rooftops below, and shimmering turquoise harbor cove ahead!
          const startTime = window.__captureClock.now();
          let smoothPos = d.player.renderPosition.clone();
          let smoothFwd = d.player.renderForward.clone();
          tr.setCustomCamera(dt => {
            const sec = Math.max(0, (window.__captureClock.now() - startTime) / 1000);
            const pPos = d.player.renderPosition;
            const up = d.player.renderNormal;
            const pFwd = tr.tangent(up, d.player.renderForward);
            const blend = 1 - Math.exp(-dt * 8.0);
            smoothPos.lerp(pPos, blend);
            smoothFwd = tr.tangent(up, smoothFwd.lerp(pFwd, 1 - Math.exp(-dt * 4.5)));
            const right = new tr.Vec3().crossVectors(smoothFwd, up).normalize();

            const glideBlend = Math.min(1, Math.max(0, (sec - 0.60) / 1.0));
            const ge = glideBlend * glideBlend * (3 - 2 * glideBlend);
            // Sweeping heroic 3/4 side-rear angle so origami wing silhouette + town roofs + harbor cove are ALL crystal clear!
            const sideAngle = 0.88 * ge * Math.cos((sec - 1.0) * 0.36);
            const backDist = 4.35 + 1.15 * ge;
            const lift = 1.65 + 0.80 * ge;

            const eye = smoothPos.clone()
              .addScaledVector(smoothFwd, -backDist)
              .addScaledVector(right, sideAngle)
              .addScaledVector(up, lift);
            const look = smoothPos.clone()
              .addScaledVector(smoothFwd, 2.90 + 1.50 * ge)
              .addScaledVector(up, 0.25 - 0.55 * ge);
            d.follow.forward.copy(smoothFwd);
            tr.placeCamera(eye, look, up);
          });
        });
        await warmup(page, 10);
        // Start sprinting off the summit terrace!
        await page.keyboard.down('KeyW');
        await page.keyboard.down('ShiftLeft');
      },
      async perFrameFn(i, localT) {
        // Leap & unfurl origami paper-wing glider cleanly above rooftops at localT = 0.65s (global 17.95s)
        if (i === Math.round(0.65 * FPS)) {
          await page.keyboard.up('ShiftLeft');
          await page.evaluate(() => {
            const d = window.__debug;
            const up = d.player.normal.clone();
            // Generous ridge takeoff boost (+1.55u) along the unobstructed west-town lane into the open Harbor Cove!
            d.player.physics.position.addScaledVector(up, 1.55);
            d.player.physics.previousPosition.copy(d.player.physics.position);
            d.startGlide();
          });
        }
        // Graceful eastward/seaward banking curve once clearing town so the glider swoops right across the turquoise Harbor Cove!
        if (i === Math.round(3.05 * FPS)) {
          await page.keyboard.down('KeyA');
        }
        if (i === Math.round(3.75 * FPS)) {
          await page.keyboard.up('KeyA');
        }
        if (SCOUT && i % 15 === 0) {
          const telemetry = await page.evaluate(() => {
            const p = window.__debug.player;
            const n = p.normal;
            return {
              lat: +(Math.asin(n.y) * 180 / Math.PI).toFixed(1),
              lon: +(Math.atan2(n.x, n.z) * 180 / Math.PI).toFixed(1),
              r: +p.position.length().toFixed(2),
              jh: +p.jumpHeight.toFixed(2),
              gliding: p.isGliding,
            };
          });
          console.log(`   [shot4 t=${localT.toFixed(1)}s]`, telemetry);
        }
      },
    });
    await page.keyboard.up('KeyW');
    await page.keyboard.up('KeyA');
    await page.keyboard.up('KeyD');
    await page.keyboard.up('ShiftLeft');

    // =========================================================================
    // SHOT 5 (23.80s – 29.70s): Lighthouse Beacon Sweeps Bay
    // =========================================================================
    await captureShot({
      page,
      cdp,
      shot: SHOTS[4],
      async setupFn() {
        await page.evaluate(() => {
          const d = window.__debug;
          const tr = window.__trailer;
          d.setHudHidden(true);
          d.fact('clock_freed', true);
          d.fact('beacon_opened', false);
          d.setMood(1.20);

          // Stand traveler beside the lighthouse crank on the headland cliff terrace
          const a = d.world.anchors.interacts.lighthouse_shutter;
          d.player.restorePose(a.position.clone(), a.forward.clone());

          // Wide majestic bay-side coastal sweep framing:
          // FULL Headland Lighthouse tower from cliff base to blazing dome + swinging shutters +
          // 13u volumetric golden beam sweeping across the shimmering turquoise cove & moored sailboat!
          const startTime = window.__captureClock.now();
          const eyeDir1 = tr.dir(-16.5, -9.5);
          const eyeDir2 = tr.dir(-10.5, -2.5);
          const look1 = tr.dir(3.0, -25.8).multiplyScalar(21.6);
          const look2 = tr.dir(-1.5, -23.0).multiplyScalar(21.1);

          tr.setCustomCamera(() => {
            const sec = Math.max(0, (window.__captureClock.now() - startTime) / 1000);
            const p = Math.min(1, sec / 5.9);
            const e = p * p * (3 - 2 * p);
            const eDir = tr.slerpDir(eyeDir1, eyeDir2, e);
            const radius = 23.8 + 1.0 * e;
            const eye = eDir.clone().multiplyScalar(radius);
            const look = look1.clone().lerp(look2, e);
            tr.placeCamera(eye, look, eDir);
          });
        });
        await warmup(page, 14);
      },
      async perFrameFn(i, localT) {
        // Open lighthouse shutters at localT = 1.00s (global 24.80s) -> volumetric beam blooms to 13u!
        if (i === Math.round(1.00 * FPS)) {
          await page.evaluate(() => {
            window.__debug.fact('beacon_opened', true);
          });
        }
        if (localT >= 1.00) {
          const mp = Math.min(1, (localT - 1.00) / 3.2);
          await page.evaluate(v => window.__debug.setMood(v), 1.20 + 0.95 * mp);
        }
      },
    });

    // =========================================================================
    // SHOT 6 (29.30s – 35.70s): Sailboat Departs into Starlight & Kongming Sky-Lanterns
    // =========================================================================
    await captureShot({
      page,
      cdp,
      shot: SHOTS[5],
      async setupFn() {
        await page.evaluate(() => {
          const d = window.__debug;
          const tr = window.__trailer;
          d.setHudHidden(true);
          d.fact('clock_freed', true);
          d.fact('beacon_opened', true);
          d.fact('rope_1_untied', true);
          d.fact('rope_2_untied', true);
          d.fact('rope_3_untied', true);
          d.setMood(3.0);

          // Collect all 5 folded paper-boat tickets ahead of finale so Postcard gets golden `✦ 拾风人 · 5/5` seal!
          for (const id of ['archway', 'bluff', 'fountain', 'windmill', 'observatory']) {
            d.collectTicket(id);
          }

          // Place traveler on the pier watching the sailboat depart
          const sp = d.world.anchors.spawn;
          d.player.restorePose(sp.position.clone(), sp.forward.clone());
          d.story.beginSailing();
          d.story.setSailProgress(0.03);

          // Wide cinematic coastal harbor vista (inspired by main.ts finale framing!):
          // Full billowing sailboat gliding cleanly across turquoise bay in foreground-midground,
          // glowing Headland Lighthouse & golden beam + Ringed Ocean Moon + rising Kongming sky-lanterns in deep twilight sky!
          const startTime = window.__captureClock.now();
          const camDir1 = tr.dir(-13.8, 3.8);
          const camDir2 = tr.dir(-17.8, -5.2);
          const look1 = tr.dir(-5.8, -21.8).multiplyScalar(20.1);
          const look2 = tr.dir(-10.5, -28.5).multiplyScalar(20.4);

          tr.setCustomCamera(() => {
            const sec = Math.max(0, (window.__captureClock.now() - startTime) / 1000);
            const p = Math.min(1, sec / 6.4);
            const e = p * p * (3 - 2 * p);
            const eDir = tr.slerpDir(camDir1, camDir2, e);
            const radius = 21.4 + 1.3 * e;
            const eye = eDir.clone().multiplyScalar(radius);
            const look = look1.clone().lerp(look2, e);
            tr.placeCamera(eye, look, eDir);
          });
        });
        // Warm up 60 frames so sails billow 100% full AND glowing Kongming sky-lanterns rise abundantly across the twilight sky!
        await warmup(page, 60);
      },
      async perFrameFn(_i, localT) {
        const p = Math.min(1, localT / 6.4);
        const eased = p * p * (3 - 2 * p);
        const sailProg = 0.03 + 0.44 * eased;
        await page.evaluate(sp => {
          window.__debug.story.setSailProgress(sp);
        }, sailProg);
      },
    });

    // =========================================================================
    // SHOT 7 (35.30s – 40.50s): Personalized Ticket Postcard & End Card
    // =========================================================================
    await captureShot({
      page,
      cdp,
      shot: SHOTS[6],
      async setupFn() {
        await page.evaluate(() => {
          const d = window.__debug;
          const tr = window.__trailer;
          d.setHudHidden(true);
          d.setMood(3.0);

          // Hold our heroic wide sailboat + glowing lighthouse + Ringed Moon + Kongming sky-lanterns vista
          // for the live embedded postcard snapshot!
          const snapCamDir = tr.dir(-15.8, -1.2);
          const snapLook = tr.dir(-8.2, -25.2).multiplyScalar(20.25);
          tr.setCustomCamera(() => {
            tr.placeCamera(snapCamDir.clone().multiplyScalar(22.1), snapLook, snapCamDir);
          });
          d.story.setSailProgress(0.28);
          window.__captureClock.step(1000 / 30);
          window.__captureClock.step(1000 / 30);

          // Trigger authentic finale -> snap camera cleanly -> press Space to complete & open authentic TicketPostcardModal!
          d.triggerFinale();
          d.release();
          tr.placeCamera(snapCamDir.clone().multiplyScalar(22.1), snapLook, snapCamDir);
          d.story.setSailProgress(0.28);
          window.__captureClock.step(1000 / 30);
        });
        // Press Space to trigger `finishSailboatFinale()` -> captures canvas snapshot & opens authentic TicketPostcardModal!
        await page.keyboard.press('Space');
        await page.evaluate(() => {
          window.__captureClock.step(1000 / 30);
          window.__debug.setPostcardNote('今天，只和晚风一起');
        });
        // Wait briefly for the embedded PNG dataURL image inside TicketPostcardModal to decode and repaint!
        await page.evaluate(() => new Promise(r => setTimeout(r, 250)));
        await page.evaluate(() => {
          window.__debug.setPostcardNote('今天，只和晚风一起');
          window.__captureClock.step(1000 / 30);
        });
        await warmup(page, 6);
      },
      async perFrameFn() {
        // Gentle background starlight & Kongming lanterns continue drifting softly behind the frosted glass postcard
      },
    });

    if (errors.length > 0) {
      console.warn('⚠ Console/Page errors detected during capture:', errors);
    } else {
      console.log('\n✓ Zero console/page errors during entire 7-shot capture!');
    }
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
  }
}

/** Build the complete FFmpeg command:
 *  - 7 image sequences stitched via smooth 0.40s xfade dissolves (total exact 40.50s)
 *  - Real audio mix: bgm-harbor -> 2.5s crossfade -> bgm-finale + gentle VO ducking
 *    + looped amb-sea + 8 synced real SFX hits + vo-01.wav (4.50s) + vo-02.wav (23.00s) + alimiter
 *  - Compressed archival H.264 1080p30 (-crf 21, yuv420p, +faststart) + AAC 160k stereo. */
async function encodeTrailer() {
  console.log('\n🎬 Mixing 1080p video + multi-track real game audio with FFmpeg...');
  const totalDur = 40.50;
  const audioDir = resolve(ROOT, 'public/audio');
  const voDir = resolve(ROOT, 'release/audio');

  const inputArgs = [];
  // Inputs 0..6: 7 shot PNG sequences
  for (const s of SHOTS) {
    inputArgs.push('-framerate', String(FPS), '-i', resolve(FRAMES_DIR, `${s.id}_%04d.png`));
  }
  // Input 7: bgm-harbor.mp3
  inputArgs.push('-i', resolve(audioDir, 'bgm-harbor.mp3'));
  // Input 8: bgm-finale.mp3
  inputArgs.push('-i', resolve(audioDir, 'bgm-finale.mp3'));
  // Input 9: amb-sea.mp3 (stream_loop for seamless 40.5s ocean bed)
  inputArgs.push('-stream_loop', '-1', '-i', resolve(audioDir, 'amb-sea.mp3'));
  // Input 10: vo-01.wav
  inputArgs.push('-i', resolve(voDir, 'vo-01.wav'));
  // Input 11: vo-02.wav
  inputArgs.push('-i', resolve(voDir, 'vo-02.wav'));
  // Inputs 12..19: Synced real SFX hits
  const sfxSpec = [
    { file: 'sfx-windcall.mp3',   ms: 6200,  vol: 0.78 },
    { file: 'sfx-cat.mp3',        ms: 6850,  vol: 0.56 },
    { file: 'sfx-boat.mp3',       ms: 8200,  vol: 0.72 },
    { file: 'sfx-clock.mp3',      ms: 12500, vol: 0.84 },
    { file: 'sfx-glide.mp3',      ms: 18150, vol: 0.82 },
    { file: 'sfx-lighthouse.mp3', ms: 24800, vol: 0.80 },
    { file: 'sfx-rope.mp3',       ms: 29650, vol: 0.78 },
    { file: 'sfx-ticket.mp3',     ms: 35650, vol: 0.58 },
  ];
  for (const sfx of sfxSpec) {
    inputArgs.push('-i', resolve(audioDir, sfx.file));
  }

  // Video xfade graph (exact cumulative offsets matching SHOTS[].globalStart)
  const vFilters = [
    `[0:v]format=rgba,setpts=PTS-STARTPTS[v0]`,
    `[1:v]format=rgba,setpts=PTS-STARTPTS[v1]`,
    `[2:v]format=rgba,setpts=PTS-STARTPTS[v2]`,
    `[3:v]format=rgba,setpts=PTS-STARTPTS[v3]`,
    `[4:v]format=rgba,setpts=PTS-STARTPTS[v4]`,
    `[5:v]format=rgba,setpts=PTS-STARTPTS[v5]`,
    `[6:v]format=rgba,setpts=PTS-STARTPTS[v6]`,
    `[v0][v1]xfade=transition=fade:duration=${XFADE_SEC}:offset=5.30[vx1]`,
    `[vx1][v2]xfade=transition=fade:duration=${XFADE_SEC}:offset=11.30[vx2]`,
    `[vx2][v3]xfade=transition=fade:duration=${XFADE_SEC}:offset=17.30[vx3]`,
    `[vx3][v4]xfade=transition=fade:duration=${XFADE_SEC}:offset=23.80[vx4]`,
    `[vx4][v5]xfade=transition=fade:duration=${XFADE_SEC}:offset=29.30[vx5]`,
    `[vx5][v6]xfade=transition=fade:duration=${XFADE_SEC}:offset=35.30,format=yuv420p[vout]`,
  ];

  // Smooth BGM ducking envelope during VO-1 (4.3s..12.0s) and VO-2 (22.8s..30.5s):
  // Drops gently to 0.56 during speech with 0.4s ramps, recovers cleanly to 1.0 between lines!
  const duckExpr =
    `1.0` +
    `-0.44*if(between(t,4.1,4.5),(t-4.1)/0.4,if(between(t,4.5,11.8),1,if(between(t,11.8,12.3),(12.3-t)/0.5,0)))` +
    `-0.44*if(between(t,22.6,23.0),(t-22.6)/0.4,if(between(t,23.0,30.3),1,if(between(t,30.3,30.8),(30.8-t)/0.5,0)))`;

  // Audio mix graph (48kHz stereo throughout)
  const aFilters = [
    // Harbor BGM (0 -> 24.5s) crossfading 2.5s into Finale BGM (22.0 -> 40.5s)
    `[7:a]aformat=sample_rates=48000:channel_layouts=stereo,atrim=0:24.5,asetpts=PTS-STARTPTS,afade=t=in:st=0:d=1.2,afade=t=out:st=22.0:d=2.5,volume=0.58[bgm1]`,
    `[8:a]aformat=sample_rates=48000:channel_layouts=stereo,atrim=0:18.5,asetpts=PTS-STARTPTS,afade=t=in:st=0:d=2.5,afade=t=out:st=16.3:d=2.2,adelay=22000|22000,volume=0.64[bgm2]`,
    `[bgm1][bgm2]amix=inputs=2:duration=longest:normalize=0,volume='${duckExpr}':eval=frame[bgm]`,

    // Gentle ocean ambience underneath
    `[9:a]aformat=sample_rates=48000:channel_layouts=stereo,atrim=0:${totalDur},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=1.0,afade=t=out:st=${(totalDur - 2.4).toFixed(2)}:d=2.4,volume=0.17[amb]`,

    // Poetic VO-1 (4.50s) & VO-2 (23.00s): mono->stereo centered, crisp subtle highpass, warm balanced level
    `[10:a]aformat=sample_rates=48000:channel_layouts=stereo,highpass=f=85,adelay=${Math.round(VO1_START * 1000)}|${Math.round(VO1_START * 1000)},volume=0.92[vo1]`,
    `[11:a]aformat=sample_rates=48000:channel_layouts=stereo,highpass=f=85,adelay=${Math.round(VO2_START * 1000)}|${Math.round(VO2_START * 1000)},volume=0.92[vo2]`,
  ];

  const mixInputs = ['[bgm]', '[amb]', '[vo1]', '[vo2]'];
  sfxSpec.forEach((sfx, idx) => {
    const inIdx = 12 + idx;
    const tag = `sfx${idx}`;
    aFilters.push(
      `[${inIdx}:a]aformat=sample_rates=48000:channel_layouts=stereo,adelay=${sfx.ms}|${sfx.ms},volume=${sfx.vol}[${tag}]`,
    );
    mixInputs.push(`[${tag}]`);
  });

  aFilters.push(
    `${mixInputs.join('')}amix=inputs=${mixInputs.length}:duration=longest:normalize=0,` +
    `atrim=0:${totalDur},afade=t=out:st=${(totalDur - 0.8).toFixed(2)}:d=0.8,` +
    `alimiter=limit=0.92:attack=5:release=60[aout]`,
  );

  const filterComplex = [...vFilters, ...aFilters].join(';\n');

  const ffmpegArgs = [
    '-y',
    ...inputArgs,
    '-filter_complex', filterComplex,
    '-map', '[vout]',
    '-map', '[aout]',
    '-c:v', 'libx264',
    '-profile:v', 'high',
    '-level', '4.1',
    '-tune', 'animation',
    '-pix_fmt', 'yuv420p',
    '-crf', '24',
    '-preset', 'slow',
    '-r', String(FPS),
    '-c:a', 'aac',
    '-b:a', '160k',
    '-ar', '48000',
    '-ac', '2',
    '-movflags', '+faststart',
    '-t', String(totalDur),
    OUTPUT_MP4,
  ];

  const t0 = Date.now();
  await execFileAsync('ffmpeg', ffmpegArgs, { maxBuffer: 20 * 1024 * 1024 });
  const info = await stat(OUTPUT_MP4);
  console.log(`✓ Encoded ${OUTPUT_MP4} (${(info.size / (1024 * 1024)).toFixed(2)} MB) in ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  const { stdout: probeOut } = await execFileAsync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration,size,bit_rate',
    '-show_entries', 'stream=codec_type,codec_name,width,height,r_frame_rate,avg_frame_rate,sample_rate,channels,bit_rate',
    '-of', 'default=noprint_wrappers=1',
    OUTPUT_MP4,
  ]);
  console.log('\n=== ffprobe ===\n' + probeOut.trim());

  if (!KEEP_FRAMES) {
    await rm(FRAMES_DIR, { recursive: true, force: true });
    console.log(`✓ Cleaned temporary frames directory: ${FRAMES_DIR}`);
  }
}

async function main() {
  if (!SKIP_CAPTURE) {
    await recordAllShots();
  }
  if (!SCOUT) {
    await encodeTrailer();
  } else {
    console.log(`\n✓ Scout complete! Inspect frames in ${SCOUT_DIR}`);
  }
}

main().catch(err => {
  console.error('❌ Trailer recording failed:', err);
  process.exit(1);
});
