import { Vector3 } from 'three';
import { dir, PLANET_RADIUS } from '../chapter/data';
import { sphereTangent } from '../sphere';
import type { Ctx } from './context';
import { makeFrame, type Frame } from './frame';
import { addHalo } from './halos';
import { mix, shade } from './kit';
import { groundAt, lineLength, sampleLine, slerp, smoothLine, walk } from './layout';
import { GLOW } from './materials';
import { C } from './palette';
import { terrainHeight } from './terrain';

/** Emit a single outward-facing world-space triangle with guaranteed radial-up winding
 * so `CollisionWorld.resolve` always treats walkable ramps & decks as smooth floors. */
function pushUpwardTri(out: number[], a: Vector3, b: Vector3, c: Vector3): void {
  const ab = b.clone().sub(a);
  const ac = c.clone().sub(a);
  const n = ab.cross(ac);
  const up = a.clone().add(b).add(c).normalize();
  if (n.dot(up) >= 0) {
    out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  } else {
    out.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z);
  }
}

/** Add a smooth welded walkable ramp/deck collision strip (`b.structures.addWorldTriangles`)
 * given an ordered array of cross-sections `[leftWorldPos, rightWorldPos]`. */
export function addWeldedWalkableStrip(
  ctx: Ctx,
  slices: [Vector3, Vector3][],
  visual?: { color: string; zoneId?: string; topGlow?: number; thickness?: number; sideColor?: string },
): void {
  if (slices.length < 2) return;
  const tris: number[] = [];
  const visTop: number[] = [];
  const visSide: number[] = [];

  for (let i = 0; i + 1 < slices.length; i++) {
    const [l0, r0] = slices[i];
    const [l1, r1] = slices[i + 1];
    pushUpwardTri(tris, l0, r0, r1);
    pushUpwardTri(tris, l0, r1, l1);
    if (visual) {
      pushUpwardTri(visTop, l0, r0, r1);
      pushUpwardTri(visTop, l0, r1, l1);
      if (visual.thickness && visual.thickness > 0) {
        const drop = (p: Vector3) => p.clone().addScaledVector(p.clone().normalize(), -visual.thickness!);
        const dl0 = drop(l0), dr0 = drop(r0), dl1 = drop(l1), dr1 = drop(r1);
        visSide.push(l0.x, l0.y, l0.z, l1.x, l1.y, l1.z, dl1.x, dl1.y, dl1.z);
        visSide.push(l0.x, l0.y, l0.z, dl1.x, dl1.y, dl1.z, dl0.x, dl0.y, dl0.z);
        visSide.push(r0.x, r0.y, r0.z, dr1.x, dr1.y, dr1.z, r1.x, r1.y, r1.z);
        visSide.push(r0.x, r0.y, r0.z, dr0.x, dr0.y, dr0.z, dr1.x, dr1.y, dr1.z);
      }
    }
  }
  ctx.b.structures.addWorldTriangles(tris);

  if (visual) {
    const mid = slices[Math.floor(slices.length / 2)][0];
    const zone = visual.zoneId ? ctx.b.zones.find(z => z.id === visual.zoneId)! : ctx.b.zoneOf(mid);
    if (visual.topGlow !== undefined) {
      zone.detail.addSoup(visTop, visual.color, visual.topGlow);
    } else {
      zone.solid.addSoup(visTop, visual.color);
    }
    if (visSide.length) {
      zone.solid.addSoup(visSide, visual.sideColor ?? shade(visual.color, -0.25));
    }
  }
}

/** Build a smooth closed spherical spline from (lat, lon) control points. */
function closedLoop(coords: [number, number][], perSeg = 7): Vector3[] {
  const pts = coords.map(([lat, lon]) => dir(lat, lon));
  const n = pts.length;
  const out: Vector3[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let s = 0; s < perSeg; s++) {
      const t = s / perSeg, t2 = t * t, t3 = t2 * t;
      const v = new Vector3()
        .addScaledVector(p0, -0.5 * t3 + t2 - 0.5 * t)
        .addScaledVector(p1, 1.5 * t3 - 2.5 * t2 + 1)
        .addScaledVector(p2, -1.5 * t3 + 2 * t2 + 0.5 * t)
        .addScaledVector(p3, 0.5 * t3 - 0.5 * t2)
        .normalize();
      out.push(v);
    }
  }
  out.push(out[0].clone());
  return out;
}

function openCurve(coords: [number, number][], perSeg = 6): Vector3[] {
  return smoothLine(coords.map(([lat, lon]) => dir(lat, lon)), perSeg);
}

/** Resample a closed spherical unit-normal loop into exactly `count` evenly-spaced
 * world-space road-surface points offset laterally onto the outer right-hand driving lane. */
function buildOuterLaneTrafficLoop(closedNormals: Vector3[], count: number, rightOffset: number): Vector3[] {
  const totalLen = lineLength(closedNormals);
  const step = totalLen / count;
  const ringNormals: Vector3[] = [];
  let accum = 0;
  let segIdx = 0;

  for (let k = 0; k < count; k++) {
    const target = k * step;
    while (segIdx + 1 < closedNormals.length - 1) {
      const a = closedNormals[segIdx];
      const b = closedNormals[segIdx + 1];
      const segLen = Math.acos(Math.max(-1, Math.min(1, a.dot(b)))) * PLANET_RADIUS;
      if (accum + segLen >= target) break;
      accum += segLen;
      segIdx++;
    }
    const a = closedNormals[segIdx];
    const b = closedNormals[Math.min(closedNormals.length - 1, segIdx + 1)];
    const segLen = Math.max(1e-5, Math.acos(Math.max(-1, Math.min(1, a.dot(b)))) * PLANET_RADIUS);
    const t = Math.max(0, Math.min(1, (target - accum) / segLen));
    ringNormals.push(slerp(a, b, t));
  }

  // Offset cleanly onto the right-hand outer asphalt lane (`right = cross(tangent, up)`)
  const out: Vector3[] = [];
  for (let i = 0; i < count; i++) {
    const prev = ringNormals[(i - 1 + count) % count];
    const curr = ringNormals[i];
    const next = ringNormals[(i + 1) % count];
    const tang = next.clone().sub(prev).projectOnPlane(curr).normalize();
    const right = new Vector3().crossVectors(tang, curr).normalize();
    const laneNormal = walk(curr, right, rightOffset);
    out.push(groundAt(laneNormal, 0));
  }
  return out;
}

/** Paint a crisp asphalt road with continuous stone sidewalks, subtle curb edging,
 * golden dashed centerline & pale lane shoulders (`halo: 0` so ZERO green paint bleed!).
 * Automatically suppresses curb lines & dashes inside intersections with other roads. */
function paintAsphaltRoad(
  ctx: Ctx,
  line: Vector3[],
  roadWidth: number,
  options: {
    sidewalkExtra?: number;
    dashStep?: number;
    dashLen?: number;
    lampSpacing?: number;
    lampSide?: -1 | 1 | 0;
    lightEvery?: number;
    closed?: boolean;
  } = {},
): void {
  const swExtra = options.sidewalkExtra ?? 1.2;
  const halfRoad = roadWidth * 0.5;
  const sidewalkWidth = roadWidth + swExtra * 2;

  // 1) Continuous stone sidewalk band underneath (layer 1, ZERO green halo!)
  ctx.ground.ribbon(line, sidewalkWidth, C.sidewalk, {
    register: false,
    style: { rough: 0.04, halo: 0.0, mottle: 0.22, layer: 1, joints: 1.05 },
  });

  // 2) Sleek dark urban asphalt roadway on top (layer 2, crisp curb edge)
  ctx.ground.ribbon(line, roadWidth, C.asphalt, {
    register: false,
    style: { rough: 0.02, halo: 0.0, mottle: 0.20, layer: 2 },
  });

  // 3) Crisp golden center dashes + clean sidewalk curb edge strips (suppressed inside junctions!)
  const sampled = sampleLine(line, 0.68);
  const total = sampled.length;
  const dashEvery = options.dashStep ?? 3;
  const dashLen = options.dashLen ?? 0.72;

  for (let i = 0; i + 1 < total; i++) {
    const a = sampled[i];
    const b = sampled[i + 1];
    const tang = b.clone().sub(a).projectOnPlane(a);
    if (tang.lengthSq() < 1e-8) continue;
    tang.normalize();
    const side = new Vector3().crossVectors(a, tang).normalize();
    const zone = ctx.b.zoneOf(a);
    const mid = a.clone().lerp(b, 0.5).normalize();

    // Subtle crisp concrete sidewalk curb line right outside the asphalt shoulder (skip inside other roads!)
    const curbOff = halfRoad + 0.05;
    for (const sgn of [-1, 1]) {
      const curbMid = walk(mid, side, sgn * curbOff);
      if (isInsideOtherRoad(ctx, curbMid, line, 0.25)) continue;
      const p0 = groundAt(walk(a, side, sgn * (curbOff - 0.07)), 0.032);
      const p1 = groundAt(walk(a, side, sgn * (curbOff + 0.07)), 0.032);
      const p2 = groundAt(walk(b, side, sgn * (curbOff + 0.07)), 0.032);
      const p3 = groundAt(walk(b, side, sgn * (curbOff - 0.07)), 0.032);
      const tri: number[] = [];
      pushUpwardTri(tri, p0, p1, p2);
      pushUpwardTri(tri, p0, p2, p3);
      zone.solid.addSoup(tri, C.sidewalkLight);
    }

    // Warm yellow dashed road centerline matching concept-overview.jpg & concept-gameplay.jpg
    if (i % dashEvery === 0 && !isInsideOtherRoad(ctx, mid, line, 0.35)) {
      const dA = walk(mid, tang, -dashLen * 0.5);
      const dB = walk(mid, tang, dashLen * 0.5);
      const hw = 0.08;
      const q0 = groundAt(walk(dA, side, -hw), 0.034);
      const q1 = groundAt(walk(dA, side, hw), 0.034);
      const q2 = groundAt(walk(dB, side, hw), 0.034);
      const q3 = groundAt(walk(dB, side, -hw), 0.034);
      const tri: number[] = [];
      pushUpwardTri(tri, q0, q1, q2);
      pushUpwardTri(tri, q0, q2, q3);
      zone.detail.addSoup(tri, C.roadYellow, GLOW.hearth);
    }
  }

  // 4) Warm curved sodium streetlamps placed safely OUTSIDE driving lanes on sidewalk curbs!
  if (options.lampSpacing && options.lampSpacing > 0) {
    const lampPts = sampleLine(line, options.lampSpacing);
    const lightEvery = options.lightEvery ?? 2;
    const lampOffset = halfRoad + 0.88;
    for (let i = 1; i < lampPts.length - 1; i++) {
      const p = lampPts[i];
      const next = lampPts[(i + 1) % lampPts.length];
      const tang = next.clone().sub(p).projectOnPlane(p);
      if (tang.lengthSq() < 1e-8) continue;
      tang.normalize();
      const left = new Vector3().crossVectors(p, tang).normalize();
      const sideSign = options.lampSide === 0 ? (i % 2 === 0 ? 1 : -1) : (options.lampSide ?? 1);
      const poleDir = walk(p, left, sideSign * lampOffset);

      if (terrainHeight(poleDir) < PLANET_RADIUS - 0.12) continue;
      if (isInsideOtherRoad(ctx, poleDir, line, 1.05)) continue;
      if (isNearRamp(poleDir, 4.2)) continue;

      const inward = left.clone().multiplyScalar(-sideSign);
      placeSodiumStreetlamp(ctx, poleDir, inward, i % lightEvery === 0);
    }
  }
}

const RAMP_KEEP_CLEAR: [number, number][] = [
  [6.4, 20.2],
  [15.2, 74.8],
  [-16.8, 21.5],
];

function isNearRamp(candidate: Vector3, minDist = 3.8): boolean {
  for (const [lat, lon] of RAMP_KEEP_CLEAR) {
    const rd = dir(lat, lon);
    const arc = Math.acos(Math.min(1, Math.max(-1, candidate.dot(rd)))) * PLANET_RADIUS;
    if (arc < minDist) return true;
  }
  return false;
}
function isInsideOtherRoad(ctx: Ctx, candidate: Vector3, ownLine: Vector3[], margin = 0.2): boolean {
  for (const road of ctx.ground.lines) {
    if (road.points === ownLine) continue;
    const limit = road.width * 0.5 + margin;
    for (let i = 0; i < road.points.length; i++) {
      const pt = road.points[i];
      const arc = Math.acos(Math.min(1, Math.max(-1, candidate.dot(pt)))) * PLANET_RADIUS;
      if (arc < limit) return true;
    }
  }
  return false;
}

/** Classic curved Chinese city sodium streetlamp with warm glowing head & soft halo.
 * Pole sits strictly outside road lanes so neither scooters nor traffic ever snag! */
export function placeSodiumStreetlamp(ctx: Ctx, normal: Vector3, towardRoad: Vector3, withPointLight = false): void {
  const frame = makeFrame(groundAt(normal), sphereTangent(normal, towardRoad));
  const k = ctx.b.kit(frame);

  k.s.cyl(0.10, 0.24, 0, 0, 0, C.iron, { seg: 6 });
  k.s.taper(0, 0.2, 0, 0, 3.10, 0, 0.056, 0.038, C.iron, { seg: 6 });
  // Curved goose-neck arm reaching gently over the sidewalk curb
  k.s.rod(0, 2.98, 0, 0, 3.24, 0.72, 0.03, C.iron, { seg: 5 });
  k.s.box(0.22, 0.075, 0.38, 0, 3.25, 0.78, C.roofDark, { noFooting: true, jitter: 0 });
  k.d.box(0.16, 0.055, 0.28, 0, 3.19, 0.78, C.neonAmber, { glow: GLOW.lanterns, noFooting: true, jitter: 0 });

  const bulbWorld = k.p(0, 3.04, 0.78);
  addHalo(bulbWorld, 1.32, GLOW.lanterns);
  if (withPointLight) {
    ctx.b.addPointLight(bulbWorld, '#ffbc58', 1.35, 8.4);
  }
}

/** Crisp white zebra crosswalk bars painted cleanly across an asphalt street. */
export function addZebraCrosswalk(ctx: Ctx, lat: number, lon: number, bearingDeg: number, roadWidth = 3.4): void {
  const frame = ctx.b.place(lat, lon, bearingDeg);
  const k = ctx.b.kit(frame);
  const stripes = 6;
  const span = roadWidth - 0.42;
  const step = span / stripes;
  for (let i = 0; i < stripes; i++) {
    const x = -span * 0.5 + (i + 0.5) * step;
    const y = k.groundY(x, 0) + 0.035;
    k.d.box(step * 0.52, 0.018, 1.02, x, y, 0, C.roadWhite, { noFooting: true, glow: GLOW.none, jitter: 0 });
  }
}

/** Build a sleek, realistically proportioned architectural city shortcut ramp (timber alley ramp,
 * concrete plaza jump lip, or coastal timber promenade ramp — ZERO giant garish Lego slabs!)
 * with smooth welded upward collision triangles (`addWeldedWalkableStrip`). */
function buildArchitecturalShortcutRamp(
  ctx: Ctx,
  options: {
    id: string;
    name: string;
    lat: number;
    lon: number;
    bearingDeg: number;
    style: 'timber_alley' | 'concrete_plaza' | 'coast_timber';
    width?: number;
    length?: number;
    height?: number;
    boost?: number;
  },
): void {
  const width = options.width ?? 1.48;
  const length = options.length ?? 3.15;
  const height = options.height ?? 0.76;
  const boost = options.boost ?? 7.5;
  const halfW = width * 0.5;

  const frame: Frame = ctx.b.place(options.lat, options.lon, options.bearingDeg);
  const k = ctx.b.kit(frame);
  const slices: [Vector3, Vector3][] = [];
  const steps = 6;

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const z = -0.25 + t * (length + 0.25);
    const lift = t === 0 ? -0.05 : Math.pow(t, 1.18) * height;
    const leftP = k.p(-halfW, k.groundY(-halfW, z) + lift, z);
    const rightP = k.p(halfW, k.groundY(halfW, z) + lift, z);
    slices.push([leftP, rightP]);
  }

  const deckColor =
    options.style === 'concrete_plaza'
      ? C.sidewalkLight
      : options.style === 'coast_timber'
        ? C.wood
        : C.woodLight;
  const sideColor =
    options.style === 'concrete_plaza' ? C.stoneDark : C.woodDark;

  // Welded smooth floor collision strip + architectural deck body
  addWeldedWalkableStrip(ctx, slices, {
    color: deckColor,
    thickness: 0.13,
    sideColor,
  });

  // Tasteful low-profile architectural trim & plank/slab seams + subtle glowing launch lip strip
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps;
    const t1 = (i + 1) / steps;
    const tMid = (t0 + t1) * 0.5;
    const zMid = -0.25 + tMid * (length + 0.25);
    const yMid = Math.pow(tMid, 1.18) * height + k.groundY(0, zMid);
    const slope = Math.atan2(height * 1.18 * Math.pow(Math.max(0.05, tMid), 0.18), length);
    const segLen = (length + 0.25) / steps;

    // Slim side coping / wooden kerb stringers (low 0.08u visual detail — never snags wheels!)
    for (const sgn of [-1, 1]) {
      k.s.box(0.08, 0.09, segLen + 0.02, sgn * (halfW + 0.02), yMid + 0.02, zMid,
        options.style === 'concrete_plaza' ? C.stone : C.woodDark, {
          rot: [-slope, 0, 0],
          noFooting: true,
          jitter: 0,
        });
    }
    // Subtle cross-plank / expansion joint line across ramp deck
    if (i > 0 && i < steps) {
      k.s.box(width - 0.08, 0.022, 0.045, 0, yMid + 0.015, zMid - segLen * 0.5, sideColor, {
        rot: [-slope, 0, 0],
        noFooting: true,
        jitter: 0,
      });
    }
  }

  // Subtle recessed golden architectural LED accent strip right along the launch lip
  const lipZ = length - 0.08;
  const lipY = k.groundY(0, lipZ) + height;
  k.d.box(width - 0.14, 0.045, 0.12, 0, lipY + 0.01, lipZ, C.neonAmber, {
    glow: GLOW.hint,
    noFooting: true,
    jitter: 0,
  });

  // Clean structural support under the elevated launch end
  const backZ = length - 0.16;
  const backTopY = k.groundY(0, backZ) + height;
  if (options.style === 'concrete_plaza') {
    k.s.box(width, height + 0.28, 0.28, 0, backTopY - (height + 0.28) * 0.5, backZ, C.stoneDark, { jitter: 0 });
  } else {
    for (const sgn of [-1, 1]) {
      k.s.box(0.16, height + 0.30, 0.18, sgn * (halfW - 0.14), backTopY - (height + 0.30) * 0.5, backZ, C.woodDark, { jitter: 0 });
    }
    k.s.box(width - 0.12, 0.14, 0.14, 0, backTopY - 0.22, backZ, C.iron, { noFooting: true, jitter: 0 });
  }

  // Pair of small warm low guide bollards flanking the outer launch corners
  for (const sgn of [-1, 1]) {
    k.s.cyl(0.055, 0.28, sgn * (halfW + 0.10), backTopY - 0.02, backZ, C.iron, { seg: 6, noFooting: true });
    k.d.ball(0.065, sgn * (halfW + 0.10), backTopY + 0.28, backZ, C.neonAmber, { glow: GLOW.lanterns, detail: 0 });
  }
  addHalo(k.p(0, backTopY + 0.26, backZ), 0.72, GLOW.hint);
  ctx.b.addPointLight(k.p(0, backTopY + 0.62, backZ), '#ffc45e', 0.95, 5.2);

  // Register RampSpec cleanly with `id` and `name`
  const launchAnchor = k.anchor(0, backTopY, length * 0.78, 0, 1);
  ctx.b.addRamp({
    id: options.id,
    name: options.name,
    position: launchAnchor.position,
    normal: launchAnchor.normal,
    forward: launchAnchor.forward,
    radius: 1.55,
    boost,
  });
}

/** Build the continuous looping Asphalt Ring Road, cross-city avenues, 64-point outer-lane
 * `trafficLoop`, crosswalks, sodium streetlamps & 3 sleek city-integrated shortcut ramps. */
export function buildRoads(ctx: Ctx): void {
  // 1) Continuous Wide Looping Asphalt Ring Road encircling all 6 bustling city districts
  const mainRing = closedLoop([
    [0, -14],
    [0, 0],
    [0, 14],
    [9, 28],
    [19, 44],
    [18, 62],
    [7, 79],
    [-4, 94],
    [-6, 114],
    [1, 142],
    [8, 166],
    [18, -166],
    [28, -132],
    [30, -94],
    [24, -62],
    [19, -42],
    [10, -26],
  ], 7);
  ctx.b.paths.ring_main = mainRing;

  // 64-point smooth closed spherical polyline hugging the RIGHT/OUTER asphalt lane (`+0.84u`)
  // for live moving city traffic (100% obstacle-free & elevation-exact!).
  ctx.b.trafficLoop = buildOuterLaneTrafficLoop(mainRing, 64, 0.84);

  // 2) Northern Cross-City Express Avenue connecting Urban Village <-> CBD
  const northAve = openCurve([
    [19, -42],
    [31, -24],
    [36, -2],
    [33, 22],
    [19, 44],
  ], 6);
  ctx.b.paths.ave_north = northAve;

  // 3) Southern Coastal Boulevard connecting Night Market <-> Coast Embankment <-> Subway
  const coastAve = openCurve([
    [0, -14],
    [-11, -16],
    [-21, -14],
    [-20, 7],
    [-14, 34],
    [-10, 64],
    [-4, 94],
  ], 6);
  ctx.b.paths.ave_coast = coastAve;

  // 4) Back-Side Southern Avenue connecting Subway <-> South Block <-> Old Apartments
  const southAve = openCurve([
    [-6, 114],
    [-22, 136],
    [-16, 168],
    [-4, 172],
    [8, 166],
  ], 6);
  ctx.b.paths.ave_south = southAve;

  // 5) Western Urban Connector Lane keeping the West/Back hemisphere lively & drivable
  const westAve = openCurve([
    [0, -14],
    [-6, -42],
    [-12, -78],
    [-8, -118],
    [4, -156],
    [18, -166],
  ], 6);
  ctx.b.paths.ave_west = westAve;

  // Pre-register all 5 road lines first so curb/dash junction trimming works symmetrically!
  ctx.ground.lines.push(
    { points: mainRing, width: 3.50 },
    { points: northAve, width: 2.85 },
    { points: coastAve, width: 2.75 },
    { points: southAve, width: 2.60 },
    { points: westAve, width: 2.55 },
  );

  // Paint all roads (`halo: 0`, wide continuous stone sidewalks, crisp junction-trimmed curbs & golden dashes)
  paintAsphaltRoad(ctx, mainRing, 3.50, {
    sidewalkExtra: 1.25,
    dashStep: 3,
    dashLen: 0.72,
    lampSpacing: 8.6,
    lampSide: 0,
    lightEvery: 2,
    closed: true,
  });

  paintAsphaltRoad(ctx, northAve, 2.85, {
    sidewalkExtra: 1.0,
    dashStep: 3,
    dashLen: 0.64,
    lampSpacing: 9.8,
    lampSide: 1,
    lightEvery: 2,
  });

  paintAsphaltRoad(ctx, coastAve, 2.75, {
    sidewalkExtra: 0.95,
    dashStep: 3,
    dashLen: 0.64,
    lampSpacing: 9.8,
    lampSide: -1,
    lightEvery: 2,
  });

  paintAsphaltRoad(ctx, southAve, 2.60, {
    sidewalkExtra: 0.90,
    dashStep: 3,
    dashLen: 0.62,
    lampSpacing: 11.5,
    lampSide: 1,
    lightEvery: 3,
  });

  paintAsphaltRoad(ctx, westAve, 2.55, {
    sidewalkExtra: 0.85,
    dashStep: 3,
    dashLen: 0.62,
    lampSpacing: 11.8,
    lampSide: -1,
    lightEvery: 3,
  });

  // Crisp white zebra crosswalks at bustling district entrances (NOTE: Coast crosswalk moved
  // cleanly WEST of the boardwalk steps at `-20.4, -17.8` so ZERO boardwalk overlap occurs!)
  addZebraCrosswalk(ctx, 0, -10.4, 90, 3.4);
  addZebraCrosswalk(ctx, 0, 11.6, 90, 3.4);
  addZebraCrosswalk(ctx, 19.0, 44.0, 88, 3.4);
  addZebraCrosswalk(ctx, -4.0, 94.0, 102, 3.4);
  addZebraCrosswalk(ctx, 8.2, 166.5, 76, 3.4);
  addZebraCrosswalk(ctx, 19.0, -42.0, 128, 3.4);
  addZebraCrosswalk(ctx, -20.4, -18.2, 102, 2.7);

  // Clean paved transit intersections (`halo: 0`)
  for (const [lat, lon, r] of [
    [0, -14, 2.5],
    [19, 44, 2.4],
    [-4, 94, 2.6],
    [19, -42, 2.4],
    [8, 166, 2.3],
    [18, -166, 2.2],
  ] as [number, number, number][]) {
    ctx.ground.disc(dir(lat, lon), r, r, mix(C.asphalt, C.asphaltLight, 0.16), {
      style: { rough: 0.03, halo: 0.0, mottle: 0.14, layer: 2 },
    });
  }

  // 3 Tasteful, City-Integrated Architectural Shortcut Ramps (`anchors.ramps`)!
  // All 3 sit cleanly on INNER sidewalks/aprons — NEVER blocking the outer `trafficLoop` lane!
  // Ramp 1: Narrow weathered timber alley ramp tucked beside the Night Market -> CBD shoulder
  buildArchitecturalShortcutRamp(ctx, {
    id: 'ramp_alley',
    name: '夜市木坡捷径',
    lat: 6.4,
    lon: 20.2,
    bearingDeg: 46,
    style: 'timber_alley',
    width: 1.46,
    length: 3.10,
    height: 0.74,
    boost: 7.4,
  });

  // Ramp 2: Sleek poured-concrete metro plaza jump lip along the inner CBD -> Subway terrace
  buildArchitecturalShortcutRamp(ctx, {
    id: 'ramp_plaza',
    name: '地铁广场飞坡',
    lat: 15.2,
    lon: 74.8,
    bearingDeg: 132,
    style: 'concrete_plaza',
    width: 1.50,
    length: 3.20,
    height: 0.78,
    boost: 7.6,
  });

  // Ramp 3: Subtle coastal timber ramp along the south bay promenade heading west toward the cove
  buildArchitecturalShortcutRamp(ctx, {
    id: 'ramp_coast',
    name: '海风木栈飞跃',
    lat: -16.8,
    lon: 21.5,
    bearingDeg: -102,
    style: 'coast_timber',
    width: 1.46,
    length: 3.15,
    height: 0.76,
    boost: 7.6,
  });
}
