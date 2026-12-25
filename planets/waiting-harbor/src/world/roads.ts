import { Vector3 } from 'three';
import { dir, PLANET_RADIUS, SEA_RADIUS } from '../chapter/data';
import { sphereTangent } from '../sphere';
import type { Ctx } from './context';
import { makeFrame } from './frame';
import { cobbleColors, dirtColor } from './ground';
import { groundAt, sampleLine, smoothLine, walk } from './layout';
import { mix, shade } from './kit';
import { C } from './palette';
import { terrainHeight } from './terrain';

export interface StairOptions {
  width?: number;
  stepSpacing?: number;
  lift?: number;
  curbHeight?: number;
  zoneId?: string;
}

/** Append an upward-facing quad `(l0, l1, r1, r0)` (CCW viewed from +up -> normal = +up) to a triangle soup. */
function pushFloorQuad(out: number[], l0: Vector3, r0: Vector3, l1: Vector3, r1: Vector3): void {
  out.push(
    l0.x, l0.y, l0.z, l1.x, l1.y, l1.z, r1.x, r1.y, r1.z,
    l0.x, l0.y, l0.z, r1.x, r1.y, r1.z, r0.x, r0.y, r0.z,
  );
}

/** Walkable tiered stone staircase conforming to curved spherical terrain.
 * Uses visual dressed-stone treads + stepped side curbs outside the walking lane,
 * tapered entry/exit stone aprons at both ends, and a SINGLE continuous welded
 * floor triangle strip collider so capsules glide up & down with zero seam or curb snags. */
export function buildStoneStaircase(ctx: Ctx, waypoints: Vector3[], opts: StairOptions = {}): void {
  const { b, ground } = ctx;
  const width = opts.width ?? 1.65;
  const spacing = opts.stepSpacing ?? 0.27;
  const maxLift = opts.lift ?? 0.065;
  const curbH = opts.curbHeight ?? 0.2;

  const smooth = smoothLine(waypoints, 5);
  const rawPts = sampleLine(smooth, spacing);
  // Keep only dry-land stations
  const pts = rawPts.filter(n => terrainHeight(n) >= SEA_RADIUS + 0.05);
  if (pts.length < 2) return;

  // Keep trees/rocks generously clear of the entire staircase & entry/exit landings
  for (let i = 0; i < pts.length; i += 2) {
    ground.clear(pts[i], width * 0.72);
  }
  ground.clear(pts[0], width * 0.95);
  ground.clear(pts[pts.length - 1], width * 0.95);

  const count = pts.length - 1;
  const treadColors = [
    C.stoneLight,
    mix(C.stoneLight, C.cobble, 0.42),
    C.cobble,
    shade(C.stoneLight, -0.07),
  ];

  // Smooth S-curve lift tapering cleanly to ~0 at both ends (zero abrupt vertical lip!)
  const liftAt = (idx: number): number => {
    const edge = Math.min(idx, count - idx);
    const u = Math.min(1, edge / 2.6);
    const blend = u * u * (3 - 2 * u);
    return 0.004 + (maxLift - 0.004) * blend;
  };

  // Precompute station frames along the full staircase + tapered entry/exit stone aprons
  const stationDirs: Vector3[] = [];
  const stationPositions: Vector3[] = [];
  const stationFwds: Vector3[] = [];

  const fwdStart = sphereTangent(pts[0], pts[1].clone().sub(pts[0]));
  const fwdEnd = sphereTangent(pts[count], pts[count].clone().sub(pts[count - 1]));

  // Entry apron station (-0.42u before i=0, tucked smoothly into ground)
  const entryDir = walk(pts[0], fwdStart.clone().negate(), 0.42);
  if (terrainHeight(entryDir) >= SEA_RADIUS + 0.02) {
    stationDirs.push(entryDir);
    stationPositions.push(groundAt(entryDir, -0.045));
    stationFwds.push(sphereTangent(entryDir, pts[0].clone().sub(entryDir)));
  }

  for (let i = 0; i <= count; i++) {
    const n = pts[i];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(count, i + 1)];
    stationDirs.push(n);
    stationPositions.push(groundAt(n, liftAt(i)));
    stationFwds.push(sphereTangent(n, next.clone().sub(prev)));
  }

  // Exit apron station (+0.42u past i=count, tucked smoothly into ground/landing)
  const exitDir = walk(pts[count], fwdEnd, 0.42);
  if (terrainHeight(exitDir) >= SEA_RADIUS + 0.02) {
    stationDirs.push(exitDir);
    stationPositions.push(groundAt(exitDir, -0.045));
    stationFwds.push(sphereTangent(exitDir, exitDir.clone().sub(pts[count])));
  }

  // 1. Visual dressed-stone treads + low stepped side curbs cleanly OUTSIDE the walking lane
  for (let i = 0; i < count; i++) {
    const nA = pts[i];
    const nB = pts[i + 1];
    const pA = groundAt(nA, liftAt(i));
    const pB = groundAt(nB, liftAt(i + 1));
    const mid = pA.clone().add(pB).multiplyScalar(0.5);
    const up = mid.clone().normalize();
    const chord = pB.clone().sub(pA);
    const chordLen = chord.length();
    if (chordLen < 1e-4) continue;

    const fwd = sphereTangent(up, chord);
    const rise = chord.dot(up);
    const run = Math.max(1e-4, chord.dot(fwd));

    const frame = makeFrame(mid, fwd);
    const k = b.kit(frame, opts.zoneId);

    // Taper visual lip down smoothly at i = 0 and i = count - 1 for flush stone apron transitions
    const isEdge = i === 0 || i === count - 1;
    const treadDepth = Math.max(0.28, run + 0.09);
    const treadH = 0.62;
    const treadColor = treadColors[i % treadColors.length];
    const topBias = isEdge ? 0.004 : 0.014;
    k.s.box(width, treadH, treadDepth, 0, -treadH / 2 + topBias, 0, treadColor, { noFooting: true, jitter: 0.025 });

    // Subtle bright nosing bevel on interior step lips
    if (!isEdge) {
      const lipZ = rise >= 0 ? -treadDepth * 0.46 : treadDepth * 0.46;
      k.s.box(width + 0.02, 0.048, 0.072, 0, 0.004, lipZ, shade(C.stoneLight, 0.07), { noFooting: true, jitter: 0.02 });
    }

    // Visual-only stepped side curbs positioned cleanly OUTSIDE the full walking lane (zero curb collider snag!)
    const curbW = 0.18;
    const curbX = width / 2 + curbW / 2 + 0.03;
    const curbDepth = Math.max(0.3, run + 0.08);
    const curbScale = isEdge ? 0.52 : 1.0;
    const localCurbH = curbH * curbScale;
    const curbBodyH = 0.62 + localCurbH;
    for (const side of [-1, 1] as const) {
      const cx = side * curbX;
      k.s.box(curbW, curbBodyH, curbDepth, cx, localCurbH - curbBodyH / 2, 0, C.stoneBase, { noFooting: true, jitter: 0.03 });
      k.s.box(curbW + 0.04, 0.055, curbDepth + 0.02, cx, localCurbH + 0.02, 0, C.stoneLight, { noFooting: true, jitter: 0.02 });
    }
  }

  // Tapered visual stone entry/exit apron slabs blending smoothly into the road cobbles
  for (const end of ['start', 'end'] as const) {
    const isStart = end === 'start';
    const nEdge = isStart ? pts[0] : pts[count];
    const dirOut = isStart ? fwdStart.clone().negate() : fwdEnd.clone();
    const nOut = walk(nEdge, dirOut, 0.34);
    if (terrainHeight(nOut) < SEA_RADIUS + 0.02) continue;
    const pIn = groundAt(nEdge, 0.005);
    const pOut = groundAt(nOut, -0.04);
    const mid = pIn.clone().add(pOut).multiplyScalar(0.5);
    const up = mid.clone().normalize();
    const chord = pOut.clone().sub(pIn);
    const len = chord.length();
    if (len < 1e-4) continue;
    const fwd = sphereTangent(up, chord);
    const pitch = -Math.atan2(chord.dot(up), Math.max(1e-4, chord.dot(fwd)));
    const ak = b.kit(makeFrame(mid, fwd), opts.zoneId).at(0, 0, 0, 0, pitch, 0);
    ak.s.box(width + 0.06, 0.22, len + 0.08, 0, -0.11, 0, C.cobble, { noFooting: true, jitter: 0.02 });
  }

  // 2. Single continuous welded floor triangle strip collider (ZERO vertical faces, ZERO seams!)
  const rampHalfW = width * 0.5 + 0.04;
  const leftEdge: Vector3[] = [];
  const rightEdge: Vector3[] = [];
  for (let i = 0; i < stationPositions.length; i++) {
    const pos = stationPositions[i];
    const up = pos.clone().normalize();
    const right = new Vector3().crossVectors(up, stationFwds[i]).normalize();
    leftEdge.push(pos.clone().addScaledVector(right, -rampHalfW));
    rightEdge.push(pos.clone().addScaledVector(right, rampHalfW));
  }
  const rampTris: number[] = [];
  for (let i = 0; i + 1 < stationPositions.length; i++) {
    pushFloorQuad(rampTris, leftEdge[i], rightEdge[i], leftEdge[i + 1], rightEdge[i + 1]);
  }
  if (rampTris.length) {
    b.structures.addWorldTriangles(rampTris);
  }

  // 3. Visual stone end-posts framing bottom & top generously OUTSIDE the curbs
  for (const idx of [0, pts.length - 1]) {
    const n = pts[idx];
    const nextN = idx === 0 ? pts[1] : pts[pts.length - 2];
    const tangent = nextN.clone().sub(n).multiplyScalar(idx === 0 ? 1 : -1);
    const f = makeFrame(groundAt(n, 0.01), sphereTangent(n, tangent));
    const k = b.kit(f, opts.zoneId);
    const px = width / 2 + 0.24;
    for (const side of [-1, 1] as const) {
      k.s.box(0.26, 0.68, 0.26, side * px, 0.1, 0, C.stoneDark, { noFooting: true });
      k.s.box(0.32, 0.075, 0.32, side * px, 0.46, 0, C.stoneLight, { noFooting: true });
    }
  }
}

/** Paint all cobblestone plazas, coastal promenades, winding hillside lanes,
 * circum-planet lantern ring road, and build physical walkable stone staircases.
 * Runs FIRST in `createWorld()` so later buildings & foliage respect every walkway. */
export function buildRoads(ctx: Ctx): void {
  const { b, ground } = ctx;
  const cobbleMain = '#958d7f';
  const cobbleWarm = '#a39a88';
  const trailStone = '#aba08b';

  // 1. Harbor Quay Promenade hugging the landward curve of the curved timber pier
  const quayPromenade = smoothLine([
    dir(1.6, -15.4),
    dir(2.2, -11.5),
    dir(2.6, -6.8),
    dir(2.4, -2.0),
    dir(0.6, 2.8),
    dir(-2.2, 6.2),
    dir(-5.8, 8.2),
    dir(-8.4, 9.0),
  ], 5);
  ground.ribbon(quayPromenade, 2.05, cobbleMain, {
    style: { rough: 0.22, halo: 0.3, group: 'cobble-roads', layer: 1, joints: 0.42 },
  });

  // 2. Town Archway Main Lane: Waterfront Quay -> Overlook Terrace -> Stone Archway -> Clocktower Stair Base
  // Generous 2.20u corridor width so Waterfront -> Archway is completely unobstructed!
  const townMainLane = smoothLine([
    dir(2.2, -1.8),
    dir(4.8, 0.4),
    dir(8.2, 2.2),
    dir(11.4, 3.6),
    dir(14.8, 4.4),
    dir(17.8, 5.4),
    dir(19.2, 6.0),
  ], 5);
  ground.ribbon(townMainLane, 2.2, cobbleWarm, {
    style: { rough: 0.2, halo: 0.28, group: 'cobble-roads', layer: 1, joints: 0.36 },
  });

  // 3. Grand Clocktower Stairway Corridor (Archway Terrace -> Clocktower Summit Plaza entrance)
  const clockStairLine = smoothLine([
    dir(18.4, 6.0),
    dir(21.0, 6.0),
    dir(24.0, 6.0),
    dir(28.5, 6.0),
  ], 5);
  ground.ribbon(clockStairLine, 2.1, cobbleWarm, {
    style: { rough: 0.18, halo: 0.26, group: 'cobble-roads', layer: 1, joints: 0.34 },
  });

  // 4. West Harbor Outer Loop Lane (wraps cleanly outside the western cottages to Upper Terrace)
  const westTownLane = smoothLine([
    dir(2.2, -17.6),
    dir(8.4, -20.2),
    dir(15.8, -20.8),
    dir(20.2, -15.6),
    dir(19.6, -7.2),
    dir(19.2, 0.8),
    dir(18.8, 5.4),
  ], 5);
  ground.ribbon(westTownLane, 1.3, cobbleMain, {
    style: { rough: 0.26, halo: 0.32, group: 'cobble-roads', layer: 1, joints: 0.4 },
  });

  // 5. East Cove Curved Terrace Alley (mirroring concept-overview right-hand stepped lane)
  const eastTerraceAlley = smoothLine([
    dir(18.0, 6.2),
    dir(17.2, 12.2),
    dir(13.8, 16.4),
    dir(8.4, 16.6),
    dir(3.4, 15.4),
    dir(-1.2, 13.2),
    dir(-5.6, 8.8),
  ], 5);
  ground.ribbon(eastTerraceAlley, 1.55, cobbleWarm, {
    style: { rough: 0.22, halo: 0.3, group: 'cobble-roads', layer: 1, joints: 0.36 },
  });

  // 6. Lighthouse Headland Trail (Waterfront Quay -> full ascent right up onto Lighthouse Terrace!)
  const lighthouseTrail = smoothLine([
    dir(1.6, -15.2),
    dir(0.6, -16.8),
    dir(-0.4, -18.5),
    dir(1.2, -21.2),
    dir(3.2, -24.4),
    dir(4.6, -26.4),
  ], 5);
  ground.ribbon(lighthouseTrail, 1.75, trailStone, {
    style: { rough: 0.32, halo: 0.38, group: 'trails', layer: 0, joints: 0.44 },
  });

  // 7. Starflower Pine Bluff Trail (East Quay -> passes cleanly in front of bench_wait [-6.73, 15.6] -> East Coast)
  const pineBluffTrail = smoothLine([
    dir(-5.4, 8.6),
    dir(-5.0, 12.6),
    dir(-4.4, 16.2),
    dir(-5.2, 21.8),
    dir(-3.8, 28.0),
  ], 5);
  ground.ribbon(pineBluffTrail, 1.32, dirtColor, {
    style: { rough: 0.42, halo: 0.44, group: 'trails', layer: 0 },
  });

  // 8. Scenic Circum-Planet Lantern Ring Road wrapping East-Slope -> Back Village Square rim
  const eastSlopeRoad = smoothLine([
    dir(-3.8, 28.0),
    dir(0.8, 37.5),
    dir(6.4, 48.0),
    dir(10.6, 62.0),
    dir(10.8, 79.0),
    dir(8.6, 98.0),
    dir(8.6, 116.0),
    dir(9.2, 132.0),
    dir(9.5, 139.5),
  ], 5);
  ground.ribbon(eastSlopeRoad, 1.35, trailStone, {
    style: { rough: 0.34, halo: 0.4, group: 'ring-road', layer: 0, joints: 0.52 },
  });

  // Back Village Westward Spur -> West Cliff (passing cleanly south of Windmill at lat 21.8) -> West Loop
  const westRingRoad = smoothLine([
    dir(10.2, 150.5),
    dir(12.8, 164.0),
    dir(15.2, -176.0),
    dir(16.6, -152.0),
    dir(17.2, -128.0),
    dir(17.0, -104.0),
    dir(15.8, -88.0),
    dir(14.6, -66.0),
    dir(12.2, -46.0),
    dir(12.2, -32.0),
    dir(10.0, -21.0),
  ], 5);
  ground.ribbon(westRingRoad, 1.32, trailStone, {
    style: { rough: 0.36, halo: 0.4, group: 'ring-road', layer: 0, joints: 0.52 },
  });

  // Back Village Tidepool Dock Spur (starts cleanly at south edge of Sundial Square -> meets dock landward ramp!)
  const tidepoolSpur = smoothLine([
    dir(5.6, 146.5),
    dir(1.2, 149.8),
    dir(-4.4, 152.6),
    dir(-10.8, 154.5),
  ], 5);
  ground.ribbon(tidepoolSpur, 1.42, cobbleMain, {
    style: { rough: 0.28, halo: 0.34, group: 'cobble-roads', layer: 1, joints: 0.44 },
  });

  // Northern Observatory Ridge Trail (Clocktower west opening -> sweeps cleanly around Observatory -> Back Village North Gate)
  const northRidgeTrail = smoothLine([
    dir(31.2, -8.0),
    dir(40.5, -10.5),
    dir(50.5, 4.0),
    dir(59.0, 14.0),
    dir(68.0, 22.0),
    dir(60.5, 164.0),
    dir(40.0, 152.0),
    dir(22.0, 145.6),
    dir(13.8, 145.2),
  ], 5);
  ground.ribbon(northRidgeTrail, 1.2, dirtColor, {
    style: { rough: 0.44, halo: 0.42, group: 'trails', layer: 0 },
  });

  // Welcoming South Approach Spur straight into the North Observatory Shrine stone entry steps
  const observatoryEntrySpur = smoothLine([
    dir(53.5, 5.5),
    dir(59.5, 1.8),
    dir(65.0, 0.0),
  ], 5);
  ground.ribbon(observatoryEntrySpur, 1.35, trailStone, {
    style: { rough: 0.36, halo: 0.38, group: 'trails', layer: 0, joints: 0.48 },
  });

  // Southern Sea-Watch Trail (connecting East-Slope southern bluffs -> Far-Back -> West-Cliff)
  const southWatchTrail = smoothLine([
    dir(-3.8, 28.0),
    dir(-15.5, 44.0),
    dir(-24.5, 72.0),
    dir(-31.5, 112.0),
    dir(-28.0, 168.0),
    dir(-23.5, -142.0),
    dir(-18.0, -104.0),
    dir(-4.5, -75.0),
    dir(13.2, -66.0),
  ], 5);
  ground.ribbon(southWatchTrail, 1.15, dirtColor, {
    style: { rough: 0.46, halo: 0.44, group: 'trails', layer: 0 },
  });

  // 9. Painted Cobble Plazas (staggered stone masonry joints!)
  const cobbles = cobbleColors();

  // Harbor Quay Landing Apron
  const quayPlazaF = b.place(2.4, -2.4, 186);
  ground.paved(quayPlazaF, -2.5, 2.5, -1.3, 1.3, cobbles, { cell: 0.36, stagger: true, seed: 11, style: { layer: 2 } });
  ground.clear(dir(2.4, -2.4), 2.1);

  // Town Overlook & Archway Forecourt Plaza (where passenger overlooks harbor)
  const overlookF = b.place(11.4, 3.6, 200);
  ground.paved(overlookF, -2.0, 2.0, -1.7, 1.7, cobbles, { cell: 0.34, stagger: true, seed: 23, style: { layer: 2 } });
  ground.clear(dir(11.4, 3.6), 2.0);

  // Upper Archway Terrace (north side of stone archway leading to Clocktower stairs)
  const upperTerraceF = b.place(18.0, 5.4, 186);
  ground.paved(upperTerraceF, -2.1, 2.1, -1.3, 1.3, cobbles, { cell: 0.36, stagger: true, seed: 37, style: { layer: 2 } });
  ground.clear(dir(18.0, 5.4), 2.0);

  // Back Village Sundial Square
  const backSquareF = b.place(9.5, 145.0, 180);
  ground.disc(dir(9.5, 145.0), 3.3, 2.9, C.cobble, { yaw: 0.15, style: { rough: 0.22, halo: 0.32, layer: 1 } });
  ground.paved(backSquareF, -2.2, 2.2, -1.8, 1.8, cobbles, { cell: 0.38, stagger: true, seed: 53, style: { layer: 2 } });
  ground.clear(dir(9.5, 145.0), 3.4);

  // Cliffside Hamlet Terrace Square (east-slope)
  const eastSquareF = b.place(10.8, 63.0, 200);
  ground.paved(eastSquareF, -1.8, 1.8, -1.2, 1.2, cobbles, { cell: 0.36, stagger: true, seed: 71, style: { layer: 2 } });
  ground.clear(dir(10.8, 63.0), 2.0);

  // West Cliff Windmill Forecourt
  ground.disc(dir(17.5, -88.0), 2.3, 2.1, C.cobble, { yaw: 0, style: { rough: 0.28, halo: 0.35, layer: 1 } });
  ground.clear(dir(17.5, -88.0), 2.4);

  // North Cap Observatory Terrace
  ground.disc(dir(68.0, 0.0), 3.1, 3.1, C.cobble, { yaw: 0, style: { rough: 0.25, halo: 0.34, layer: 1 } });
  ground.clear(dir(68.0, 0.0), 3.2);

  // 10. Physical Walkable Tiered Stone Staircases with Continuous Welded Ramp Colliders
  // A. Waterfront Quay -> Town Archway Overlook Staircase (wide & butter-smooth!)
  buildStoneStaircase(ctx, [
    dir(3.6, -0.4),
    dir(6.3, 1.2),
    dir(9.2, 2.7),
  ], { width: 1.9, stepSpacing: 0.27, lift: 0.06, curbHeight: 0.18, zoneId: 'town' });

  // B. Grand Clocktower Stairway (Archway Terrace -> meets Clocktower summit approach cleanly!)
  buildStoneStaircase(ctx, [
    dir(18.5, 6.0),
    dir(20.9, 6.0),
    dir(23.2, 6.0),
  ], { width: 1.95, stepSpacing: 0.27, lift: 0.065, curbHeight: 0.2, zoneId: 'clocktower' });

  // C. Waterfront Quay -> Lighthouse Headland Staircase (widened & extended cleanly to meet headland ramp!)
  buildStoneStaircase(ctx, [
    dir(1.5, -15.3),
    dir(0.5, -16.9),
    dir(-0.4, -18.5),
  ], { width: 1.72, stepSpacing: 0.26, lift: 0.06, curbHeight: 0.16, zoneId: 'lighthouse' });

  // D. East Cove Curved Terrace Staircase (descending the eastern side of harbor town)
  buildStoneStaircase(ctx, [
    dir(16.2, 14.0),
    dir(13.2, 16.5),
    dir(8.4, 16.6),
    dir(3.4, 15.4),
    dir(-1.2, 13.0),
  ], { width: 1.5, stepSpacing: 0.28, lift: 0.065, curbHeight: 0.19, zoneId: 'town' });

  // Store canonical road paths for navigation/debug inspection
  b.paths.townSpine = townMainLane.map(n => n.clone().multiplyScalar(PLANET_RADIUS + 0.2));
  b.paths.ringRoad = [...eastSlopeRoad, ...westRingRoad].map(n => n.clone().multiplyScalar(PLANET_RADIUS + 0.2));

  // Keep generous curb margin along the main town street so foliage frames cleanly
  for (let i = 0; i < townMainLane.length; i += 2) {
    ground.clear(townMainLane[i], 1.3);
  }
}
