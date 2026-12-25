import { Vector3 } from 'three';
import { dir, SEA_RADIUS } from '../chapter/data';
import { sphereTangent } from '../sphere';
import type { Ctx } from './context';
import { bearingTo, makeFrame } from './frame';
import { addHalo } from './halos';
import { groundAt, slerp } from './layout';
import { mix, shade, type ColorLike } from './kit';
import { GLOW } from './materials';
import { C } from './palette';
import { terrainHeight } from './terrain';

const PENNANT_COLORS = ['#c85447', '#e2b655', '#4c7ca0', '#efe5ce'] as const;

/** Signature crooked wrought-iron harbor streetlamp matching concept-gameplay.jpg & concept-overview.jpg. */
function harborStreetlamp(
  ctx: Ctx,
  lat: number,
  lon: number,
  bearingDeg: number,
  opts: { light?: boolean; zoneId?: string; height?: number } = {},
): void {
  const { b } = ctx;
  const n = dir(lat, lon);
  if (terrainHeight(n) < SEA_RADIUS + 0.14) return;
  const f = b.place(lat, lon, bearingDeg);
  const k = b.kit(f, opts.zoneId);
  const h = opts.height ?? 1.98;

  // Grounded stone base collar + tapered dark-iron shaft
  k.s.cyl(0.11, 0.56, 0, -0.25, 0, C.stoneDark, { seg: 6, rTop: 0.08 });
  k.s.cyl(0.045, h - 0.25, 0, 0.28, 0, C.iron, { seg: 6, rTop: 0.032, noFooting: true });
  k.s.cyl(0.072, 0.06, 0, 0.78, 0, C.ironLight, { seg: 6, noFooting: true });

  // Curved swan-neck bracket leaning gracefully out along +Z
  k.s.rod(0, h, 0, 0, h + 0.22, 0.16, 0.024, C.iron, { noFooting: true });
  k.s.rod(0, h + 0.22, 0.16, 0, h + 0.14, 0.4, 0.022, C.iron, { noFooting: true });
  // Small diagonal iron scroll brace
  k.s.rod(0, h - 0.18, 0.02, 0, h + 0.1, 0.22, 0.015, C.ironLight, { noFooting: true });

  // Hanging lantern hood & warm glowing amber glass cage
  k.s.cone(0.135, 0.1, 0, h + 0.07, 0.4, C.iron, { seg: 6, noFooting: true });
  k.d.cyl(0.085, 0.19, 0, h - 0.11, 0.4, C.amberCore, { seg: 6, glow: GLOW.lanterns, noFooting: true });
  k.s.cyl(0.092, 0.035, 0, h - 0.13, 0.4, C.iron, { seg: 6, noFooting: true });

  // Slender shaft collider only
  k.c.cyl(0.09, h, 0, 0, 0, '#fff', { seg: 6, noFooting: true });

  const bulbPos = k.p(0, h - 0.01, 0.4);
  addHalo(bulbPos, 0.76, GLOW.lanterns);
  if (opts.light) {
    b.addPointLight(bulbPos, C.amberGlow, 1.05, 6.2);
  }
}

/** Overhead maritime signal pennant string (timber poles + catenary rope + alternating triangular cloth flags).
 * Directly mirrors the festive bunting strings in concept-overview.jpg & concept-gameplay.jpg! */
function buildPennantString(
  ctx: Ctx,
  latA: number,
  lonA: number,
  latB: number,
  lonB: number,
  opts: { heightA?: number; heightB?: number; sag?: number; poles?: boolean; zoneId?: string; seedOffset?: number } = {},
): void {
  const { b } = ctx;
  const nA = dir(latA, lonA);
  const nB = dir(latB, lonB);
  if (terrainHeight(nA) < SEA_RADIUS + 0.12 || terrainHeight(nB) < SEA_RADIUS + 0.12) return;

  const hA = opts.heightA ?? 2.85;
  const hB = opts.heightB ?? 2.85;
  const sag = opts.sag ?? 0.34;
  const pA = groundAt(nA, hA);
  const pB = groundAt(nB, hB);
  const midN = slerp(nA, nB, 0.5);
  const span = pA.distanceTo(pB);
  if (span < 0.8 || span > 9.0) return;

  const zoneId = opts.zoneId ?? b.zoneOf(midN.clone().multiplyScalar(18)).id;

  // Optional slim weathered bunting masts at endpoints
  if (opts.poles !== false) {
    for (const [n, h] of [[nA, hA], [nB, hB]] as const) {
      const pf = b.placeAt(n, 0);
      const pk = b.kit(pf, zoneId);
      pk.s.cyl(0.042, h + 0.45, 0, -0.35, 0, C.pierPost, { seg: 5, rTop: 0.026 });
      pk.s.ball(0.052, 0, h + 0.12, 0, C.brass, { detail: 0, noFooting: true });
    }
  }

  // World-space kit so cable & flags follow exact catenary over spherical curvature
  const wk = b.worldKit(zoneId);
  const segments = Math.max(8, Math.min(18, Math.round(span / 0.28)));
  const flagSpacing = Math.max(6, Math.min(14, Math.round(span / 0.32)));

  const ptAt = (t: number): Vector3 => {
    const base = new Vector3().lerpVectors(pA, pB, t);
    const up = base.clone().normalize();
    return base.addScaledVector(up, -sag * 4 * t * (1 - t));
  };

  let prev = ptAt(0);
  for (let i = 1; i <= segments; i++) {
    const cur = ptAt(i / segments);
    wk.s.rod(prev.x, prev.y, prev.z, cur.x, cur.y, cur.z, 0.012, C.iron, { seg: 3, noFooting: true, jitter: 0 });
    prev = cur;
  }

  // Hang alternating colorful maritime flags cleanly beneath the cable
  const offset = opts.seedOffset ?? 0;
  for (let i = 1; i < flagSpacing; i++) {
    const t = i / flagSpacing;
    const p = ptAt(t);
    const pNext = ptAt(Math.min(1, t + 0.04));
    const up = p.clone().normalize();
    const tangent = sphereTangent(up, pNext.clone().sub(p));
    const flagFrame = makeFrame(p, tangent);
    const fk = b.kit(flagFrame, zoneId);
    const color = PENNANT_COLORS[(i + offset) % PENNANT_COLORS.length];
    fk.s.blade(0.18, 0.25, 0, -0.01, 0, color, { rot: [Math.PI, Math.PI / 2, 0], noFooting: true, jitter: 0.02 });
    fk.s.blade(0.18, 0.25, 0.008, -0.01, 0, color, { rot: [Math.PI, -Math.PI / 2, 0], noFooting: true, jitter: 0.02 });
  }
}

/** Cluster of banded oak wine/fish barrels + optional wooden cargo crate tucked neatly beside stoops. */
function barrelCrateCluster(ctx: Ctx, lat: number, lon: number, bearingDeg: number, variant: 'barrels' | 'crates' | 'mixed', zoneId?: string): void {
  const { b } = ctx;
  const n = dir(lat, lon);
  if (terrainHeight(n) < SEA_RADIUS + 0.14) return;
  const k = b.kit(b.place(lat, lon, bearingDeg), zoneId);

  const barrel = (x: number, z: number, r = 0.2, h = 0.48) => {
    k.s.cyl(r, h, x, -0.06, z, C.pierWood, { seg: 8, rTop: r * 0.94, noFooting: true, jitter: 0.03 });
    k.s.cyl(r * 1.03, 0.035, x, h * 0.22, z, C.iron, { seg: 8, noFooting: true });
    k.s.cyl(r * 1.03, 0.035, x, h * 0.68, z, C.iron, { seg: 8, noFooting: true });
  };
  const crate = (x: number, y: number, z: number, sz = 0.42, yaw = 0) => {
    const ck = k.at(x, y, z, yaw);
    ck.s.box(sz, sz, sz, 0, sz / 2 - 0.04, 0, C.pierPlankLight, { noFooting: true, jitter: 0.03 });
    ck.s.box(sz + 0.03, 0.055, sz + 0.03, 0, sz - 0.06, 0, C.pierPost, { noFooting: true });
    ck.s.box(sz + 0.03, 0.055, sz + 0.03, 0, 0.02, 0, C.pierPost, { noFooting: true });
  };

  if (variant === 'barrels') {
    barrel(-0.18, 0, 0.19, 0.48);
    barrel(0.22, 0.08, 0.18, 0.45);
    k.s.barrelX(0.16, 0.42, 0.02, 0.14, 0.34, C.pierPlankDark, { seg: 8, noFooting: true });
  } else if (variant === 'crates') {
    crate(-0.14, 0, 0, 0.44, 0.12);
    crate(0.32, 0, 0.06, 0.36, -0.22);
    crate(-0.08, 0.4, 0.02, 0.32, 0.38);
  } else {
    crate(-0.22, 0, 0, 0.42, 0.15);
    barrel(0.24, 0.06, 0.19, 0.48);
    barrel(0.05, 0.36, 0.16, 0.42);
  }
}

/** Coiled nautical hemp rope resting at quay rim or dockside. */
function ropeCoil(ctx: Ctx, lat: number, lon: number, zoneId?: string): void {
  const { b } = ctx;
  const n = dir(lat, lon);
  if (terrainHeight(n) < SEA_RADIUS + 0.12) return;
  const k = b.kit(b.place(lat, lon, 0), zoneId);
  k.s.cyl(0.26, 0.055, 0, 0, 0, C.rope, { seg: 10, noFooting: true, jitter: 0.03 });
  k.s.cyl(0.19, 0.055, 0, 0.045, 0, mix(C.rope, C.pierPlankLight, 0.25), { seg: 10, noFooting: true });
  k.s.cyl(0.12, 0.045, 0, 0.09, 0, C.rope, { seg: 8, noFooting: true });
}

/** Stacked vintage leather suitcases with brass clasps resting beside benches & harbor stoops. */
function suitcaseStack(ctx: Ctx, lat: number, lon: number, bearingDeg: number, zoneId?: string): void {
  const { b } = ctx;
  const n = dir(lat, lon);
  if (terrainHeight(n) < SEA_RADIUS + 0.14) return;
  const k = b.kit(b.place(lat, lon, bearingDeg), zoneId);
  k.s.box(0.48, 0.22, 0.32, 0, 0.09, 0, C.satchelLeather, { noFooting: true });
  k.s.box(0.5, 0.04, 0.05, 0, 0.09, 0.15, C.brass, { noFooting: true });
  k.s.box(0.38, 0.18, 0.25, 0.02, 0.29, -0.02, C.roofTerracottaDark, { rot: [0, 0.28, 0], noFooting: true });
  k.s.box(0.4, 0.035, 0.045, 0.02, 0.29, 0.1, C.brass, { rot: [0, 0.28, 0], noFooting: true });
  k.s.box(0.15, 0.05, 0.04, 0.02, 0.4, -0.02, C.pierPost, { rot: [0, 0.28, 0], noFooting: true });
}

/** Dressed-stone flower planter box overflowing with coastal foliage & luminous starflowers. */
function stonePlanter(ctx: Ctx, lat: number, lon: number, bearingDeg: number, zoneId?: string): void {
  const { b } = ctx;
  const n = dir(lat, lon);
  if (terrainHeight(n) < SEA_RADIUS + 0.14) return;
  const k = b.kit(b.place(lat, lon, bearingDeg), zoneId);
  k.s.box(0.76, 0.48, 0.42, 0, 0.12, 0, C.stoneBase, { jitter: 0.03 });
  k.s.box(0.84, 0.06, 0.48, 0, 0.38, 0, C.stoneLight, { noFooting: true });
  k.f.ball(0.2, -0.18, 0.48, 0, C.leafOlive, { scale: [1.1, 0.78, 1.0], sway: 0.14, swayHeight: 0.8, noFooting: true });
  k.f.ball(0.22, 0.12, 0.5, 0.02, C.leafBright, { scale: [1.15, 0.82, 1.0], sway: 0.16, swayHeight: 0.8, noFooting: true });
  k.d.box(0.07, 0.07, 0.07, -0.22, 0.62, 0.06, C.starflower, { glow: GLOW.starflowers, noFooting: true });
  k.d.box(0.065, 0.065, 0.065, 0.05, 0.65, -0.05, C.wildflowerWhite, { glow: GLOW.starflowers, noFooting: true });
  k.s.box(0.065, 0.065, 0.065, 0.22, 0.61, 0.07, C.scarfRust, { noFooting: true });
}

/** Coastal slatted cedar wooden bench with wrought-iron legs & armrests. */
function coastalBench(ctx: Ctx, lat: number, lon: number, bearingDeg: number, zoneId?: string): void {
  const { b } = ctx;
  const n = dir(lat, lon);
  if (terrainHeight(n) < SEA_RADIUS + 0.16) return;
  const k = b.kit(b.place(lat, lon, bearingDeg), zoneId);
  k.s.box(1.12, 0.07, 0.36, 0, 0.36, 0, C.pierWood, { noFooting: true });
  k.s.box(1.12, 0.07, 0.06, 0, 0.6, -0.15, C.pierPlankLight, { noFooting: true });
  k.s.box(1.12, 0.07, 0.06, 0, 0.72, -0.17, C.pierWood, { noFooting: true });
  for (const sx of [-0.46, 0.46]) {
    k.s.box(0.07, 0.42, 0.34, sx, 0.18, 0, C.iron, { noFooting: true });
    k.s.box(0.06, 0.42, 0.06, sx, 0.56, -0.15, C.iron, { rot: [-0.12, 0, 0], noFooting: true });
  }
  k.c.box(1.14, 0.76, 0.4, 0, 0.38, 0, '#fff', { noFooting: true });
}

interface SignTarget {
  /** Target spherical coordinates so each fingerpost points with true geographic accuracy! */
  lat: number;
  lon: number;
  tipColor: ColorLike;
  boardColor?: ColorLike;
}

/** Storybook Harbor Wayfinding Fingerpost with glowing brass lantern topper and color-coded arrow boards
 * computed from true spherical bearings toward 天文钟楼 / 岬角灯塔 / 港湾栈桥 / 背海星村! */
function woodenSignpost(
  ctx: Ctx,
  lat: number,
  lon: number,
  targets: SignTarget[],
  zoneId?: string,
  addLight = false,
): void {
  const { b } = ctx;
  const n = dir(lat, lon);
  if (terrainHeight(n) < SEA_RADIUS + 0.14) return;
  // Bearing 0 => +Z = North, +X = West; yaw around +Y by -bearingRad aligns +Z with exact target bearing!
  const f = b.place(lat, lon, 0);
  const k = b.kit(f, zoneId);

  // Grounded stone collar + carved cedar post + brass collar rings
  k.s.cyl(0.095, 0.46, 0, -0.2, 0, C.stoneDark, { seg: 6, rTop: 0.078 });
  k.s.cyl(0.056, 1.76, 0, 0.24, 0, C.pierPost, { seg: 6, rTop: 0.046, noFooting: true });
  k.s.cyl(0.064, 0.05, 0, 1.02, 0, C.brass, { seg: 6, noFooting: true });

  // Warm glowing miniature brass harbor lantern topper so players spot junctions instantly in twilight!
  k.s.cyl(0.075, 0.05, 0, 1.98, 0, C.iron, { seg: 6, noFooting: true });
  k.d.cyl(0.072, 0.17, 0, 2.02, 0, C.amberCore, { seg: 6, rTop: 0.085, glow: GLOW.lanterns, noFooting: true });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    k.s.rod(Math.cos(a) * 0.082, 2.02, Math.sin(a) * 0.082, Math.cos(a) * 0.092, 2.2, Math.sin(a) * 0.092, 0.01, C.iron, { noFooting: true });
  }
  k.s.cone(0.135, 0.11, 0, 2.19, 0, C.roofCopper, { seg: 6, noFooting: true });
  k.s.ball(0.036, 0, 2.31, 0, C.brass, { detail: 0, noFooting: true });
  const lp = k.p(0, 2.1, 0);
  addHalo(lp, 0.68, GLOW.lanterns);
  if (addLight) {
    b.addPointLight(lp, C.amberGlow, 0.9, 5.4);
  }

  // Color-coded crisp wooden fingerpost boards pointing accurately along true geographic bearings
  targets.forEach((t, idx) => {
    const ay = 1.78 - idx * 0.25;
    // Frame has +Z = North, +X = West (right = up × north = west), so rotating +Z toward East (+bearing) is yaw = -bearing!
    const bearing = bearingTo(n, dir(t.lat, t.lon));
    const ak = k.at(0, ay, 0, -bearing);
    const boardCol = t.boardColor ?? (idx % 2 === 0 ? C.plasterCream : C.pierPlankLight);
    // Main wooden fingerboard + dark iron mounting bracket
    ak.s.box(0.075, 0.165, 0.09, 0, 0, 0.03, C.iron, { noFooting: true });
    ak.s.box(0.044, 0.155, 0.56, 0, 0, 0.31, boardCol, { noFooting: true, jitter: 0.02 });
    // Painted dark-ink "lettering" bars on both sides for crisp close-up detail
    ak.s.box(0.05, 0.028, 0.3, 0, 0.022, 0.3, C.ink, { noFooting: true });
    ak.s.box(0.05, 0.02, 0.2, 0, -0.028, 0.27, shade(C.pierPost, -0.1), { noFooting: true });
    // Contrasting painted arrow tip chevron pointing along +Z
    ak.s.wedge(0.048, 0.155, 0.15, 0, -0.0775, 0.665, t.tipColor, {
      rot: [0, Math.PI, 0],
      noFooting: true,
    });
  });
  k.c.cyl(0.1, 1.95, 0, 0, 0, '#fff', { seg: 6, noFooting: true });
}

/** Authentic handcrafted drying fishing-net rack: angled cedar A-frame poles, overhanging top cross-beam,
 * open diamond crisscrossed rope-mesh strands (`rod` grid — zero flat beige slab!) + hanging cork floats & sinkers! */
function fishingNetRack(ctx: Ctx, lat: number, lon: number, bearingDeg: number, zoneId?: string): void {
  const { b } = ctx;
  const n = dir(lat, lon);
  if (terrainHeight(n) < SEA_RADIUS + 0.14) return;
  const k = b.kit(b.place(lat, lon, bearingDeg), zoneId);
  const w = 1.42;
  const topY = 1.24;
  const halfW = w * 0.5;
  const legSpread = 0.36;

  // 1. Angled weathered-cedar A-frame end poles, horizontal cross-ties & apex rope lashings
  for (const sx of [-halfW, halfW]) {
    k.s.rod(sx, -0.24, -legSpread, sx, topY, 0, 0.042, C.pierPost, { seg: 5, noFooting: true });
    k.s.rod(sx, -0.24, legSpread, sx, topY, 0, 0.042, C.pierPost, { seg: 5, noFooting: true });
    // Horizontal cross-tie bracing the A-frame legs
    k.s.rod(sx, 0.34, -legSpread * 0.64, sx, 0.34, legSpread * 0.64, 0.026, C.pierWood, { seg: 5, noFooting: true });
    // Hemp lashing band wrapping the apex joint
    k.s.cyl(0.062, 0.1, sx, topY - 0.07, 0, C.rope, { seg: 6, noFooting: true });
  }
  // Overhanging weathered ridge cross-beam + diagonal corner wind-braces
  k.s.barrelX(0.04, w + 0.38, 0, topY - 0.02, 0, C.pierWood, { seg: 6, noFooting: true });
  k.s.rod(-halfW, 0.94, 0, -halfW + 0.28, topY - 0.02, 0, 0.024, C.pierPost, { seg: 4, noFooting: true });
  k.s.rod(halfW, 0.94, 0, halfW - 0.28, topY - 0.02, 0, 0.024, C.pierPost, { seg: 4, noFooting: true });

  // 2. Open diamond crisscrossed rope-mesh netting draped over BOTH sides of the ridge beam!
  const netHalfW = halfW - 0.1; // 0.61 -> 1.22u wide open mesh
  const netTopY = topY - 0.02;
  const netBotY = 0.38;
  const meshColA = mix(C.rope, C.roofCopper, 0.24);
  const meshColB = mix(C.rope, C.stoneBase, 0.2);

  for (const side of [-1, 1] as const) {
    const topZ = side * 0.035;
    const botZ = side * 0.22;

    // Gentle catenary bottom footrope & middle cross-strand
    k.s.cable(-netHalfW, netBotY + 0.04, botZ, netHalfW, netBotY + 0.04, botZ, 0.08, 0.016, C.rope, 8);
    k.s.cable(-netHalfW, (netTopY + netBotY) * 0.5, (topZ + botZ) * 0.5, netHalfW, (netTopY + netBotY) * 0.5, (topZ + botZ) * 0.5, 0.045, 0.011, meshColA, 6);

    // Side vertical border ropes
    k.s.rod(-netHalfW, netTopY, topZ, -netHalfW, netBotY + 0.04, botZ, 0.015, C.rope, { seg: 3, noFooting: true });
    k.s.rod(netHalfW, netTopY, topZ, netHalfW, netBotY + 0.04, botZ, 0.015, C.rope, { seg: 3, noFooting: true });

    // Crisscrossed diagonal diamond rope-mesh strands (open see-through lattice!)
    const diagCount = 7;
    const spanW = netHalfW * 2;
    const diagShift = 0.32;
    for (let i = 0; i <= diagCount; i++) {
      const u = i / diagCount;
      const xTop = -netHalfW + u * spanW;

      // Forward-slanting diagonal strand (\) clipped cleanly inside [-netHalfW, +netHalfW]
      const xBotR = xTop + diagShift;
      const tClipR = xBotR > netHalfW ? (netHalfW - xTop) / diagShift : 1;
      if (tClipR > 0.14) {
        const xEnd = xTop + diagShift * tClipR;
        const yEnd = netTopY + (netBotY - netTopY) * tClipR;
        const zEnd = topZ + (botZ - topZ) * tClipR;
        k.s.rod(xTop, netTopY, topZ, xEnd, yEnd, zEnd, 0.011, i % 2 === 0 ? meshColA : C.rope, { seg: 3, noFooting: true });
      }

      // Backward-slanting diagonal strand (/) clipped cleanly inside [-netHalfW, +netHalfW]
      const xBotL = xTop - diagShift;
      const tClipL = xBotL < -netHalfW ? (xTop + netHalfW) / diagShift : 1;
      if (tClipL > 0.14) {
        const xEnd = xTop - diagShift * tClipL;
        const yEnd = netTopY + (netBotY - netTopY) * tClipL;
        const zEnd = topZ + (botZ - topZ) * tClipL;
        k.s.rod(xTop, netTopY, topZ, xEnd, yEnd, zEnd, 0.011, i % 2 === 0 ? meshColB : meshColA, { seg: 3, noFooting: true });
      }
    }

    // Hanging weathered cork & terracotta bobber floats along the sagging footrope!
    for (let fIdx = -2; fIdx <= 2; fIdx++) {
      const fx = fIdx * 0.25;
      const norm = fIdx / 2;
      const sagDrop = 0.08 * (1 - norm * norm);
      const fy = netBotY + 0.04 - sagDrop;
      const floatCol = fIdx % 2 === 0 ? C.roofTerracotta : C.plasterOchre;
      k.s.barrelX(0.036, 0.088, fx, fy - 0.01, botZ + side * 0.015, floatCol, { seg: 6, noFooting: true });
    }
  }

  // Casually gathered rope coil draped over one end of the ridge beam for lived-in harbor craft
  for (let r = 0; r < 3; r++) {
    const rx = halfW + 0.08 + r * 0.032;
    k.s.cyl(0.055, 0.022, rx, topY - 0.02, 0, C.rope, { rot: [0, 0, Math.PI / 2], seg: 7, noFooting: true });
  }
  k.s.rod(halfW + 0.11, topY - 0.05, 0.02, halfW + 0.14, 0.56, 0.06, 0.016, C.rope, { seg: 4, noFooting: true });

  k.c.box(w + 0.08, 1.24, 0.62, 0, 0.62, 0, '#fff', { noFooting: true });
}

/** Low dry-stone cobblestone garden wall framing coastal lanes & terraced corners. */
function gardenWallSegment(ctx: Ctx, lat: number, lon: number, bearingDeg: number, length = 1.85, zoneId?: string): void {
  const { b } = ctx;
  const n = dir(lat, lon);
  if (terrainHeight(n) < SEA_RADIUS + 0.16) return;
  const k = b.kit(b.place(lat, lon, bearingDeg), zoneId);
  k.s.box(length, 0.92, 0.3, 0, -0.02, 0, C.stoneBase, { jitter: 0.035 });
  k.s.box(length + 0.08, 0.08, 0.36, 0, 0.46, 0, C.stoneLight, { noFooting: true, jitter: 0.02 });
  // End stone pillars
  for (const sx of [-length / 2, length / 2]) {
    k.s.box(0.36, 1.06, 0.36, sx, 0.04, 0, C.stoneDark, { noFooting: true });
    k.s.box(0.42, 0.07, 0.42, sx, 0.58, 0, C.stoneLight, { noFooting: true });
  }
}

/** Populate the entire Waiting Harbor planet with storytelling props:
 * crooked wrought-iron streetlamps, maritime signal pennant strings, barrels,
 * cargo crates, coiled ropes, vintage suitcases, flower planters, benches,
 * glowing harbor wayfinding signposts, authentic rope-mesh fishing-net racks & garden walls.
 * Every single lamp & solid prop is verified cleanly OUTSIDE every road & staircase! */
export function buildProps(ctx: Ctx): void {
  // =========================================================================
  // 1. CROOKED WROUGHT-IRON HARBOR STREETLAMPS (verified ZERO road/stair intersections!)
  // =========================================================================
  const lamps: [number, number, number, boolean, string?][] = [
    // Harbor Quay Promenade & Waterfront (standing cleanly along landward curb outside 2.05u promenade!)
    [5.8, -14.0, 185, true, 'town'],
    [6.6, -8.4, 185, false, 'town'],
    [2.8, 6.8, 228, true, 'town'],

    // Town Archway Street, Terraces & Stair Landings (flanking cleanly outside >=2.2u corridor & curbs!)
    [6.8, -3.2, 115, false, 'town'],
    [9.4, 7.6, 280, false, 'town'],
    [14.4, 9.6, 205, false, 'town'],
    [13.6, -7.4, 185, false, 'town'],
    [17.4, -13.4, 185, false, 'town'],

    // Grand Clocktower Stairway Flanks & Upper-West Hillside Bridge (cleanly outside 2.1u corridor!)
    [22.4, 1.0, 90, true, 'clocktower'],
    [21.6, 10.8, 270, false, 'clocktower'],
    [28.8, -21.6, 170, true, 'clocktower'],

    // Lighthouse Headland Trail (relocated cleanly inland/north of climb — ZERO lamp in lighthouse stairs!)
    [6.4, -22.6, 165, true, 'lighthouse'],

    // East Cove Curved Staircase & Starflower Pine Trail (single clean lamps, twin-lamp clutter removed!)
    [14.4, 20.6, 245, false, 'town'],
    [8.2, 20.8, 260, true, 'town'],
    [1.4, 19.2, 255, false, 'town'],
    [-0.8, 25.2, 195, false, 'pines'],

    // East-Slope Cliffside Lantern Hamlet (flanking north side of road!)
    [4.0, 36.8, 175, false, 'east-slope'],
    [12.2, 54.5, 175, false, 'east-slope'],
    [14.2, 74.5, 180, true, 'east-slope'],
    [12.0, 108.0, 180, false, 'east-slope'],

    // Starlit Back Village & Tidepool Path (flanking plaza & spur cleanly outside curbs!)
    [12.6, 138.2, 165, false, 'backvillage'],
    [14.4, 152.4, 220, false, 'backvillage'],
    [2.4, 144.2, 95, true, 'backvillage'],
    [-5.2, 157.0, 270, false, 'backvillage'],

    // West Cliff & Windmill Lantern Road (flanking north side of west ring road!)
    [17.8, -67.0, 180, false, 'west-cliff'],
    [20.2, -104.0, 180, true, 'west-cliff'],
    [19.8, -138.0, 180, false, 'far-back'],
  ];
  for (const [lat, lon, bearing, light, zoneId] of lamps) {
    harborStreetlamp(ctx, lat, lon, bearing, { light, zoneId });
  }

  // =========================================================================
  // 2. MARITIME SIGNAL PENNANT STRINGS (exact concept-overview & concept-gameplay signature!)
  // =========================================================================
  const pennants: [number, number, number, number, number, number, boolean, string?][] = [
    // Across West Waterfront Town roofline (concept-gameplay.jpg upper-left!)
    [8.0, -16.8, 7.8, -11.2, 3.35, 3.25, true, 'town'],
    [7.8, -10.6, 7.6, -4.6, 3.2, 3.1, true, 'town'],
    // Across Waterfront Main Street right over the cobble stairs (poles cleanly outside curbs!)
    [6.6, -3.0, 5.8, 6.8, 3.05, 3.05, true, 'town'],
    // Sloping down from West Town toward the Lighthouse Trail (concept-overview.jpg left!)
    [7.4, -16.8, 3.6, -20.2, 2.8, 2.55, true, 'lighthouse'],
    // Across Archway Terrace Alley
    [14.2, -2.6, 12.2, 9.6, 3.35, 3.25, true, 'town'],
    // Across East Cove Curved Stairway (concept-overview.jpg bottom-right!)
    [4.6, 12.2, 4.8, 19.6, 2.9, 2.95, true, 'town'],
    [-1.4, 10.8, -2.4, 16.4, 2.75, 2.8, true, 'town'],
    // Across Starlit Back Village North Perimeter (keeping Sundial Square arrival pocket wide open!)
    [15.2, 139.0, 14.6, 151.2, 3.25, 3.25, true, 'backvillage'],
    // Across East-Slope Cliffside Hamlet
    [13.4, 59.5, 9.6, 67.2, 2.8, 2.75, true, 'east-slope'],
  ];
  pennants.forEach(([la, loA, lb, loB, hA, hB, poles, zoneId], idx) => {
    buildPennantString(ctx, la, loA, lb, loB, { heightA: hA, heightB: hB, sag: 0.36, poles, zoneId, seedOffset: idx });
  });

  // =========================================================================
  // 3. LIVED-IN HARBOR CLUTTER: BARRELS, CRATES, ROPES, SUITCASES & PLANTERS
  //    (East Cove alley decluttered, Staircase A clear, Back Dock ramp clear!)
  // =========================================================================
  barrelCrateCluster(ctx, 6.0, -14.2, 185, 'barrels', 'town');
  barrelCrateCluster(ctx, 6.2, -8.8, 175, 'mixed', 'town');
  barrelCrateCluster(ctx, 6.4, -5.8, 195, 'crates', 'town');
  barrelCrateCluster(ctx, 5.2, 7.6, 220, 'barrels', 'town');
  barrelCrateCluster(ctx, 16.6, -0.4, 170, 'barrels', 'town');
  barrelCrateCluster(ctx, 13.8, 139.2, 160, 'mixed', 'backvillage');
  // Tucked back on the grassy bank clear of the Back Dock entry ramp!
  barrelCrateCluster(ctx, -6.6, 149.4, 175, 'barrels', 'backvillage');
  barrelCrateCluster(ctx, 19.2, -84.2, 200, 'crates', 'west-cliff');

  // Coiled hemp ropes tucked neatly along quay rims & dockside (clear of road centers)
  ropeCoil(ctx, 5.2, -11.4, 'town');
  ropeCoil(ctx, 5.4, -4.6, 'town');
  ropeCoil(ctx, -8.4, 150.6, 'backvillage');

  // Vintage stacked leather suitcases tucked neatly beside benches & shopfronts (off Staircase A!)
  suitcaseStack(ctx, 6.8, -5.0, 205, 'town');
  suitcaseStack(ctx, 14.0, 8.6, 195, 'town');
  suitcaseStack(ctx, 13.8, 142.2, 150, 'backvillage');

  // Stone flower planters framing doorways, archway flanks & squares (every corridor 100% open!)
  stonePlanter(ctx, 6.6, -12.0, 185, 'town');
  stonePlanter(ctx, 6.6, -6.8, 185, 'town');
  stonePlanter(ctx, 12.8, -0.6, 198, 'town');
  stonePlanter(ctx, 11.8, 8.2, 198, 'town');
  stonePlanter(ctx, 16.8, 0.2, 185, 'town');
  stonePlanter(ctx, 14.4, 9.2, 185, 'town');
  stonePlanter(ctx, 14.2, 148.6, 180, 'backvillage');
  stonePlanter(ctx, 5.2, 150.6, 20, 'backvillage');
  stonePlanter(ctx, 13.4, 63.0, 190, 'east-slope');

  // =========================================================================
  // 4. COASTAL WOODEN BENCHES, GLOWING WAYFINDING SIGNPOSTS, ROPE NET RACKS & WALLS
  // =========================================================================
  // Scenic coastal benches (cleanly off every road & clear of `bench_wait` at [-6.73, 15.6]!)
  coastalBench(ctx, 6.0, -12.6, 185, 'town');
  coastalBench(ctx, 15.8, -0.6, 190, 'town');
  coastalBench(ctx, 5.8, -16.4, 185, 'lighthouse');
  coastalBench(ctx, 5.4, 138.2, 42, 'backvillage');
  coastalBench(ctx, 18.6, -93.4, 195, 'west-cliff');
  coastalBench(ctx, 8.0, 66.2, 10, 'east-slope');

  // 3 Key Junction Harbor Wayfinding Signposts with warm lantern toppers & true geographic arrows:
  // Color code: Brass = 天文钟楼 (36, 6), Terracotta = 岬角灯塔 (5, -28), Ocean Blue = 港湾栈桥 (-6.6, -5), Copper = 背海星村 (9.5, 145)
  // 1) Quay Landing Junction (cleanly on landward corner overlooking Pier <-> Town Stairs <-> Lighthouse Fork)
  woodenSignpost(ctx, 6.4, -4.8, [
    { lat: 36.0, lon: 6.0, tipColor: C.brass },             // 天文钟楼
    { lat: 5.0, lon: -28.0, tipColor: C.roofTerracotta },   // 岬角灯塔
    { lat: -6.6, lon: -5.0, tipColor: C.coatBlue },         // 港湾栈桥
  ], 'town', true);

  // 2) Archway Terrace Junction (upper terrace where Archway meets Clocktower Stairs & East Cove Road)
  woodenSignpost(ctx, 15.0, 8.8, [
    { lat: 36.0, lon: 6.0, tipColor: C.brass },             // 天文钟楼
    { lat: -6.6, lon: -5.0, tipColor: C.coatBlue },         // 港湾栈桥
    { lat: 9.5, lon: 145.0, tipColor: C.roofCopper },       // 背海星村
  ], 'town', false);

  // 3) Back Village Gate Junction (entering Starlit Back Village square & Tidepool Dock)
  woodenSignpost(ctx, 12.8, 136.4, [
    { lat: 9.5, lon: 145.0, tipColor: C.roofCopper },       // 背海星村
    { lat: 21.8, lon: -88.0, tipColor: C.roofTerracotta },  // 岬角灯塔 / 西崖风车
    { lat: 36.0, lon: 6.0, tipColor: C.brass },             // 天文钟楼 / 港湾栈桥
  ], 'backvillage', true);

  // Authentic open rope-mesh drying fishing-net racks along coastal shores (cleanly off walkways!)
  fishingNetRack(ctx, -8.4, 13.2, 225, 'town');
  fishingNetRack(ctx, -7.8, 147.8, 125, 'backvillage');
  fishingNetRack(ctx, 7.4, -78.5, 210, 'west-cliff');

  // Low cobblestone garden walls framing winding trails & terraces
  gardenWallSegment(ctx, 6.2, -16.8, 172, 1.6, 'town');
  gardenWallSegment(ctx, 17.6, -11.4, 186, 1.8, 'town');
  gardenWallSegment(ctx, -8.2, 24.4, 165, 1.8, 'pines');
  gardenWallSegment(ctx, 12.6, 52.0, 160, 1.8, 'east-slope');
  gardenWallSegment(ctx, 14.0, 151.6, 210, 1.7, 'backvillage');
  gardenWallSegment(ctx, 18.8, -77.0, 172, 1.8, 'west-cliff');
}
