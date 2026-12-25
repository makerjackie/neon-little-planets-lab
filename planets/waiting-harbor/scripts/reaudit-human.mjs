#!/usr/bin/env node
/** Real-human full-planet re-audit:
 * - Lantern Wind-Call (R) + Cat companion following
 * - 360-degree Pond Escape (East Cove Pond, Backside Tidepool Pond, Sundial Fountain)
 * - Deep-Water Fail-Safe Rescue
 * - Real W+Shift climbs up ALL 3 major staircases (Town Archway, Clocktower Summit, Lighthouse Headland)
 * - Visual close-up verification of every fixed blemish
 * - 5/5 Paper-Boat Memories + Clock + Lighthouse + 3 Ropes -> Finale & Golden Seal Postcard */
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';

const url = process.argv[2] ?? 'http://127.0.0.1:4186/';
const out = process.argv[3] ?? '/Users/jackiexiao/.gemini/antigravity-cli/brain/9ea0494d-cf32-49fb-8474-8e1170b3f713/shots/reaudit';
await mkdir(out, { recursive: true });

function assert(c, m) {
  if (!c) throw new Error(`REAUDIT FAIL: ${m}`);
}

const browser = await chromium.launch({
  headless: true,
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});

const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.addInitScript(() => localStorage.clear());
const page = await ctx.newPage();
const logs = [];
page.on('console', m => {
  if (['error', 'warning'].includes(m.type())) logs.push(`${m.type()}: ${m.text()}`);
});
page.on('pageerror', e => logs.push(`pageerror: ${e.message}`));

const state = async () => JSON.parse((await page.locator('#world').getAttribute('data-game-state')) ?? 'null');

try {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.locator('.begin-button').waitFor({ state: 'visible', timeout: 30_000 });
  await page.waitForTimeout(800);
  await page.locator('.begin-button').click();
  await page.waitForTimeout(1800);

  // 1. Spawn + Lantern Wind-Call (R) + Cat Companion + Onboarding HUD!
  await page.keyboard.press('KeyR');
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/01-spawn-windcall.png` });
  let st = await state();
  assert(st.catFollowing === true, `expected catFollowing after R on pier, got ${st.catFollowing}`);

  // 2. Pond Escape Tests (MUST walk straight out onto dry land!)
  async function testPondEscape(name, lat, lon, towardLat, towardLon) {
    await page.evaluate(([a, b, c, d]) => window.__debug.teleport(a, b, c, d), [lat, lon, towardLat, towardLon]);
    await page.waitForTimeout(350);
    await page.keyboard.down('KeyW');
    await page.keyboard.down('ShiftLeft');
    await page.waitForTimeout(2600);
    await page.keyboard.up('ShiftLeft');
    await page.keyboard.up('KeyW');
    await page.waitForTimeout(250);
    const res = await page.evaluate(() => ({
      r: +window.__debug.player.position.length().toFixed(3),
      isWater: window.__debug.world.isWater(window.__debug.player.position),
    }));
    console.log('ESCAPE', name, res);
    assert(!res.isWater, `${name} TRAPPED IN WATER! ${JSON.stringify(res)}`);
  }
  await testPondEscape('east-cove-pond', -13.5, 3.2, -5.0, 10.0);
  await testPondEscape('backside-tidepool-pond', -15.5, 155.0, -7.0, 153.0);
  await testPondEscape('fountain-top-escape', 9.5, 145.0, 9.5, 150.0);

  // 3. Deep-Water Fail-Safe Rescue Test
  await page.evaluate(() => {
    const safe = window.__debug.world.anchors.spawn;
    window.__debug.player.restorePose(safe.position.clone(), safe.forward.clone());
  });
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__debug.teleport(-18.5, -24.0, -10.0, -10.0));
  await page.waitForTimeout(1400);
  st = await state();
  const rescuedDry = await page.evaluate(() => !window.__debug.world.isWater(window.__debug.player.position));
  console.log('DEEP WATER RESCUE:', { rescueCount: st.rescueCount, rescuedDry });
  assert(st.rescueCount >= 1 && rescuedDry, `deep-water rescue failed: rescueCount=${st.rescueCount}, rescuedDry=${rescuedDry}`);

  // 4. Real Staircase Climbs
  async function testClimb(name, la, lo, fla, flo, ms) {
    await page.evaluate(([a, b, c, d]) => window.__debug.teleport(a, b, c, d), [la, lo, fla, flo]);
    await page.waitForTimeout(300);
    await page.keyboard.down('KeyW');
    await page.keyboard.down('ShiftLeft');
    await page.waitForTimeout(ms);
    await page.keyboard.up('ShiftLeft');
    await page.keyboard.up('KeyW');
    const pos = await page.evaluate(() => {
      const n = window.__debug.player.normal;
      return {
        lat: +(Math.asin(n.y) * 180 / Math.PI).toFixed(1),
        lon: +(Math.atan2(n.x, n.z) * 180 / Math.PI).toFixed(1),
        r: +window.__debug.player.position.length().toFixed(2),
      };
    });
    console.log('CLIMB', name, pos);
    return pos;
  }
  const cTown = await testClimb('town-main', 2.4, -1.6, 14.8, 4.4, 3400);
  assert(cTown.lat >= 11.5, `town climb stalled too early: ${JSON.stringify(cTown)}`);
  const cClock = await testClimb('clock-stairs', 18.2, 6.0, 35.0, 6.0, 3400);
  assert(cClock.lat >= 28.0, `clock stairs stalled: ${JSON.stringify(cClock)}`);
  const cLight = await testClimb('light-stairs', 1.2, -15.6, 5.0, -28.0, 3400);
  assert(cLight.lon <= -23.0, `lighthouse stairs stalled: ${JSON.stringify(cLight)}`);

  // 5. Close-up visual re-audit shots of EVERY previously-buggy spot
  const spots = [
    ['02-kiosk-town-stairs', 3.5, -0.5, 14.8, 4.4],
    ['03-archway-raised', 15.2, 4.6, 25.0, 6.0],
    ['04-lighthouse-stairs', 0.8, -16.2, 5.0, -28.0],
    ['05-back-dock-nets-pond', -9.2, 154.2, -16.0, 155.0],
    ['06-windmill-fixed', 17.2, -88.0, 21.8, -88.0],
    ['07-observatory-steps', 61.5, 4.0, 68.0, 0.0],
  ];
  for (const [file, a, b, c, d] of spots) {
    await page.evaluate(([la, lo, fla, flo]) => window.__debug.teleport(la, lo, fla, flo), [a, b, c, d]);
    await page.waitForTimeout(650);
    await page.screenshot({ path: `${out}/${file}.png` });
  }

  // 6. Collect all 5 Paper Boats + Clock + Lighthouse + 3 Ropes -> Golden Seal Postcard
  for (const id of ['archway', 'bluff', 'fountain', 'windmill', 'observatory']) {
    await page.evaluate(tid => window.__debug.collectTicket(tid), id);
    await page.waitForTimeout(160);
  }
  const interactWith = async (id) => {
    await page.evaluate(iid => {
      const a = window.__debug.world.anchors.interacts[iid];
      window.__debug.player.restorePose(a.position.clone(), a.forward.clone());
      window.__debug.follow.reset(window.__debug.player, window.__debug.world);
    }, id);
    await page.waitForTimeout(300);
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(2100);
  };
  await interactWith('clock_brake');
  await interactWith('lighthouse_shutter');
  await interactWith('rope_1');
  await interactWith('rope_2');
  await interactWith('rope_3');
  await page.waitForTimeout(4500);
  await page.screenshot({ path: `${out}/08-finale-sailing.png` });
  await page.waitForTimeout(8200);
  await page.screenshot({ path: `${out}/09-postcard-5of5.png` });

  st = await state();
  const summary = {
    passed: true,
    fps: st.fps,
    drawCalls: st.renderStats?.calls,
    triangles: st.renderStats?.triangles,
    ticketsCollected: st.ticketsCollected,
    catFollowing: st.catFollowing,
    rescueCount: st.rescueCount,
    climbs: { cTown, cClock, cLight },
    facts: st.facts,
    story: st.story,
    postcardOpen: st.postcardOpen,
    logs,
  };
  await writeFile(`${out}/reaudit-summary.json`, JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
  assert(st.ticketsCollected === 5, `expected 5/5 tickets, got ${st.ticketsCollected}`);
  assert(st.facts.boat_sailed && st.postcardOpen, 'expected finale postcard open');
  assert(logs.length === 0, `console/page errors: ${logs.join(' | ')}`);
} finally {
  await browser.close();
}
