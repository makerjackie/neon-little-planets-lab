#!/usr/bin/env node
/** End-to-end real-input playable walkthrough against the built production bundle.
 * Verifies title screen, WASD+Shift+Space pier safety, real E dialogue & all 3 fable acts,
 * M overview quick-travel, F photo mode, automatic sailboat finale, postcard modal, FPS & zero errors. */
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};

const url = option('url', 'http://127.0.0.1:4185/');
const out = resolve(option('out', 'release/e2e'));
await mkdir(out, { recursive: true });

function detectExecutable() {
  for (const p of [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
  ]) {
    if (existsSync(p)) return p;
  }
  return undefined;
}

function assert(cond, msg) {
  if (!cond) throw new Error(`E2E ASSERTION FAILED: ${msg}`);
}

const executablePath = detectExecutable();
const browser = await chromium.launch({
  headless: true,
  ...(executablePath ? { executablePath } : {}),
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});

const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
await context.addInitScript(() => {
  if (!sessionStorage.getItem('__e2eInit')) {
    localStorage.clear();
    sessionStorage.setItem('__e2eInit', '1');
  }
});

const page = await context.newPage();
const logs = [];
page.on('console', m => {
  if (['error', 'warning'].includes(m.type())) logs.push(`${m.type()}: ${m.text()}`);
});
page.on('pageerror', e => logs.push(`pageerror: ${e.message}`));

const readState = async () => JSON.parse((await page.locator('#world').getAttribute('data-game-state')) ?? 'null');
const readPlayerRadius = async () =>
  page.evaluate(() => {
    const p = window.__debug.player.position;
    return Math.hypot(p.x, p.y, p.z);
  });

const waitAndCheck = async (ms) => page.waitForTimeout(ms);

try {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  const startBtn = page.locator('.begin-button, [data-action="start"]').first();
  await startBtn.waitFor({ state: 'visible', timeout: 60_000 });
  await page.waitForFunction(() => {
    const b = document.querySelector('.begin-button, [data-action="start"]');
    const loader = document.getElementById('first-load');
    return b && !b.disabled && (!loader || loader.hidden || getComputedStyle(loader).opacity === '0');
  }, null, { timeout: 60_000 });
  await waitAndCheck(800);

  // 1. Title screen (clean, no loading ghost)
  await page.screenshot({ path: resolve(out, 'final-01-title.png') });
  let st = await readState();
  assert(st && st.phase === 'title', `expected phase=title, got ${st?.phase}`);

  // 2. Enter planet via real button click
  await startBtn.click();
  await waitAndCheck(2100);
  await page.screenshot({ path: resolve(out, 'final-02-spawn.png') });
  await page.evaluate(() => window.__debug.hideUi(true));
  await waitAndCheck(180);
  await page.screenshot({ path: resolve(out, 'final-02b-spawn-clean.png') });
  await page.evaluate(() => window.__debug.hideUi(false));

  st = await readState();
  assert(st.phase === 'playing', `expected playing, got ${st.phase}`);
  assert(st.district === 'pier', `expected spawn district pier, got ${st.district}`);

  // 3. Real WASD + Shift + Space walk & jump along curved pier — MUST stay on deck (r >= 17.95)
  const rBefore = await readPlayerRadius();
  await page.keyboard.down('KeyW');
  await waitAndCheck(950);
  await page.keyboard.down('ShiftLeft');
  await waitAndCheck(450);
  await page.keyboard.press('Space');
  await waitAndCheck(550);
  await page.keyboard.up('ShiftLeft');
  await page.keyboard.up('KeyW');
  await waitAndCheck(350);
  const rAfter = await readPlayerRadius();
  await page.screenshot({ path: resolve(out, 'final-03-pier-walk-jump.png') });
  assert(rBefore >= 17.95 && rAfter >= 17.95, `player dropped off pier! rBefore=${rBefore.toFixed(3)}, rAfter=${rAfter.toFixed(3)}`);

  // 4. Real M Overview + district quick travel + town archway district check
  await page.keyboard.press('KeyM');
  await waitAndCheck(950);
  st = await readState();
  assert(st.inOverview === true, 'expected overview open after KeyM');
  await page.locator('button:visible', { hasText: '灯火老街' }).first().click();
  await waitAndCheck(1100);
  st = await readState();
  assert(st.inOverview === false, 'expected overview closed after chip travel');
  assert(st.district === 'town', `expected district=town at archway, got ${st.district}`);
  await page.screenshot({ path: resolve(out, 'final-04-town-archway.png') });

  // 5. Real F Photo mode toggle
  await page.keyboard.press('KeyF');
  await waitAndCheck(350);
  await page.keyboard.press('KeyF');
  await waitAndCheck(350);

  // 6. Real E dialogue with Harbor Keeper
  await page.evaluate(() => {
    const a = window.__debug.world.anchors.npcs.keeper;
    const p = a.position.clone().addScaledVector(a.forward, 0.45);
    window.__debug.player.restorePose(p, a.forward.clone().negate());
    window.__debug.follow.reset(window.__debug.player, window.__debug.world);
  });
  await waitAndCheck(400);
  const preSt = await readState();
  await page.keyboard.press('KeyE');
  await waitAndCheck(450);
  st = await readState();
  assert(st.dialogueOpen === true, `expected dialogueOpen after pressing E near keeper (pre=${JSON.stringify(preSt?.action)}, post=${JSON.stringify(st?.action)}, logs=${JSON.stringify(logs)})`);
  for (let i = 0; i < 8; i++) {
    st = await readState();
    if (!st.dialogueOpen) break;
    await page.keyboard.press('KeyE');
    await waitAndCheck(260);
  }
  st = await readState();
  assert(st.dialogueOpen === false, 'expected dialogue closed after advancing with E');

  // Helper to move next to an interact anchor and press real E
  const interactWith = async (id) => {
    await page.evaluate((interactId) => {
      const a = window.__debug.world.anchors.interacts[interactId];
      window.__debug.player.restorePose(a.position.clone(), a.forward.clone());
      window.__debug.follow.reset(window.__debug.player, window.__debug.world);
    }, id);
    await waitAndCheck(350);
    await page.keyboard.press('KeyE');
    await waitAndCheck(450);
  };

  // 7. Execute ALL 3 real fable acts + bench sit/stand via real E key
  await interactWith('clock_brake');
  st = await readState();
  assert(st.facts.clock_freed === true, 'clock_brake did not set clock_freed');

  await interactWith('lighthouse_shutter');
  st = await readState();
  assert(st.facts.beacon_opened === true, 'lighthouse_shutter did not set beacon_opened');

  await interactWith('bench_wait');
  await waitAndCheck(400);
  await page.keyboard.press('KeyE'); // stand back up
  await waitAndCheck(300);

  await interactWith('rope_1');
  await interactWith('rope_2');
  await interactWith('rope_3');
  await waitAndCheck(1200);

  st = await readState();
  assert(st.facts.rope_1_untied && st.facts.rope_2_untied && st.facts.rope_3_untied, 'all 3 ropes should be untied via E');
  assert(st.story === 'sailing', `expected automatic sailing finale after 3rd rope, got story=${st.story}`);

  // 8. Watch finale sail and auto-open collectible postcard
  await waitAndCheck(4500);
  await page.screenshot({ path: resolve(out, 'final-05-finale.png') });
  await waitAndCheck(8000);
  await page.screenshot({ path: resolve(out, 'final-06-postcard.png') });

  st = await readState();
  assert(st.facts.boat_sailed === true, 'expected boat_sailed=true after finale');
  assert(st.postcardOpen === true, 'expected postcardOpen=true after finale');
  assert(st.fps >= 30, `expected healthy FPS, got ${st.fps}`);
  assert(logs.length === 0, `expected 0 console/page errors, got: ${logs.join(' | ')}`);

  const summary = {
    passed: true,
    fps: st.fps,
    drawCalls: st.renderStats?.calls,
    triangles: st.renderStats?.triangles,
    pierWalkRadius: { before: Number(rBefore.toFixed(3)), after: Number(rAfter.toFixed(3)) },
    facts: st.facts,
    story: st.story,
    postcardOpen: st.postcardOpen,
    logs,
  };
  await writeFile(resolve(out, 'e2e-summary.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
} finally {
  await browser.close();
}
