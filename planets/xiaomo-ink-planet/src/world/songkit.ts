import { Vector3 } from 'three';
import type { Ctx, Kit } from './context';
import { addHalo } from './halos';
import { mix, mulberry32, shade, type ColorLike } from './kit';
import { GLOW } from './materials';
import { INK_PALETTE } from './palette';

/** Song-Ming Jiangnan Xuan-Paper Ink-Wash architectural palette (`黛瓦白墙、马头墙、飞檐翘角`). */
export const SONG = {
  tileDark: '#2c323a',
  tileMid: '#39424d',
  tileLight: '#505b68',
  tileRib: '#454f5b',
  tileRidge: '#21262d',
  limeEdge: '#e6dfd0',
  plaster: '#f3ede0',
  plasterWarm: '#eae1cf',
  plasterShade: '#dfd6c4',
  granite: '#b8b3a7',
  graniteMid: '#949490',
  graniteDark: '#5b6067',
  timber: '#5a4332',
  timberDark: '#3b2b20',
  timberLight: '#7d6048',
  windowGlow: '#f7d894',
  celadon: '#8fa99c',
  vermilion: INK_PALETTE.vermilion,
  vermilionBright: INK_PALETTE.vermilionBright,
  vermilionSoft: INK_PALETTE.vermilionSoft,
  lanternGold: '#e7bd62',
  inkRockDeep: '#2c3138',
  inkRockMid: '#586069',
  inkRockLight: '#8a9198',
} as const;

// =============================================================================
// WELDED WALKABLE COLLIDERS & TERRAIN-HUGGING SPHERICAL STAIRS
// =============================================================================

/** Push a single walkable triangle into `ctx.b.structures` with verified outward/upward winding. */
export function addWalkableTri(
  ctx: Ctx,
  a: Vector3,
  b: Vector3,
  c: Vector3,
  upHint?: Vector3,
): void {
  const up = upHint ?? a.clone().add(b).add(c).normalize();
  const ab = b.clone().sub(a);
  const ac = c.clone().sub(a);
  if (ab.cross(ac).dot(up) >= 0) {
    ctx.b.structures.addWorldTriangles([a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z]);
  } else {
    ctx.b.structures.addWorldTriangles([a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z]);
  }
}

/** Push a walkable quad (2 welded triangles) with outward/upward winding so `CourierPhysics`
 * (`faceNormal.dot(up) > 0.7`) always grounds smoothly with zero step snags. */
export function addWalkableQuad(
  ctx: Ctx,
  a: Vector3,
  b: Vector3,
  c: Vector3,
  d: Vector3,
  upHint?: Vector3,
): void {
  const up = upHint ?? a.clone().add(b).add(c).add(d).normalize();
  const ab = b.clone().sub(a);
  const ac = c.clone().sub(a);
  const normal = ab.cross(ac);
  if (normal.dot(up) >= 0) {
    ctx.b.structures.addWorldTriangles([
      a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z,
      a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z,
    ]);
  } else {
    ctx.b.structures.addWorldTriangles([
      a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z,
      a.x, a.y, a.z, d.x, d.y, d.z, c.x, c.y, c.z,
    ]);
  }
}

/** Refined short stone stairway (`<= 2.6u` run) in local `kit` space.
 * Grounds every step foundation deep into terrain (`kit.groundY - 0.65`) with dark-slate edge treads
 * and sleek low stone curbs (NEVER ugly hovering white boxes!). */
export function addStoneStairway(
  ctx: Ctx,
  kit: Kit,
  width: number,
  z0: number,
  y0: number,
  z1: number,
  y1: number,
  steps: number,
  withCheeks = true,
): void {
  const dz = (z1 - z0) / steps;
  const dy = (y1 - y0) / steps;
  for (let i = 0; i < steps; i++) {
    const za = z0 + dz * i;
    const zb = z0 + dz * (i + 1);
    const zm = (za + zb) * 0.5;
    const topY = y0 + dy * (i + 1);
    const localG = kit.groundY(0, zm);
    const botY = Math.min(y0, y1, localG) - 0.72;
    const h = Math.max(0.14, topY - botY);
    const treadCol = i % 2 === 0 ? SONG.granite : shade(SONG.granite, -0.06);
    kit.s.box(width, h, Math.abs(dz) + 0.06, 0, botY + h * 0.5, zm, treadCol, { noFooting: true, jitter: 0.01 });
    // Thin crisp granite nosing slab on top of each step
    kit.s.box(width + 0.04, 0.055, Math.abs(dz) + 0.08, 0, topY - 0.02, zm, SONG.limeEdge, { noFooting: true, jitter: 0 });
  }
  if (withCheeks) {
    const len = Math.hypot(z1 - z0, y1 - y0);
    const pitch = Math.atan2(y1 - y0, z1 - z0);
    const midZ = (z0 + z1) * 0.5;
    const midY = (y0 + y1) * 0.5 + 0.14;
    for (const side of [-1, 1]) {
      const cx = side * (width * 0.5 + 0.14);
      kit.s.box(0.24, 0.42, len + 0.14, cx, midY, midZ, SONG.graniteMid, { rot: [-pitch, 0, 0], noFooting: true });
      kit.s.box(0.28, 0.08, len + 0.18, cx, midY + 0.22, midZ, SONG.tileDark, { rot: [-pitch, 0, 0], noFooting: true });
    }
  }
  const hw = width * 0.52;
  addWalkableQuad(ctx, kit.p(-hw, y0, z0), kit.p(hw, y0, z0), kit.p(hw, y1, z1), kit.p(-hw, y1, z1));
}

/** Long terrain-hugging spherical stone stairway (`concept-overview.png` mountain steps!).
 * Samples `b.frameOn(frame, x, z)` at every single step so even a 7-unit hillside staircase hugs the
 * R=18 planet curvature with ZERO floating slabs, complete with carved balustrades & smooth welded ramp collider! */
export function addSphericalStairway(
  ctx: Ctx,
  baseFrame: import('./frame').Frame,
  xOffset: number,
  zStart: number,
  zEnd: number,
  width: number,
  steps: number,
  endLift = 0.42,
  zoneId?: string,
  withCheeks = true,
): void {
  const { b } = ctx;
  const hw = width * 0.5;
  const leftPts: Vector3[] = [];
  const rightPts: Vector3[] = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const z = zStart + (zEnd - zStart) * t;
    // Smoothly lift from 0.04u flush with ground at start to `endLift` at summit terrace
    const lift = 0.03 + endLift * (t * t * (3 - 2 * t));
    const sf = b.frameOn(baseFrame, xOffset, z, 0, lift);
    const sk = b.kit(sf, zoneId);
    leftPts.push(sk.p(-hw, 0, 0));
    rightPts.push(sk.p(hw, 0, 0));

    if (i < steps) {
      const zNext = zStart + (zEnd - zStart) * ((i + 1) / steps);
      const stepRun = Math.abs(zNext - z) + 0.16;
      const treadCol = i % 2 === 0 ? SONG.granite : shade(SONG.granite, -0.06);
      // Grounded stone masonry riser extending 1.0u deep into the hillside
      sk.s.box(width, 1.05, stepRun, 0, -0.52, stepRun * 0.32, treadCol, { noFooting: true, jitter: 0.01 });
      sk.s.box(width + 0.06, 0.06, stepRun + 0.04, 0, 0.0, stepRun * 0.32, SONG.plasterWarm, { noFooting: true, jitter: 0 });
      if (withCheeks) {
        for (const side of [-1, 1]) {
          const cx = side * (hw + 0.15);
          sk.s.box(0.24, 1.35, stepRun + 0.04, cx, -0.40, stepRun * 0.32, SONG.graniteMid, { noFooting: true, jitter: 0 });
          sk.s.box(0.29, 0.09, stepRun + 0.08, cx, 0.29, stepRun * 0.32, SONG.tileDark, { noFooting: true, jitter: 0 });
          if (i % 3 === 0) {
            sk.s.box(0.24, 0.44, 0.24, cx, 0.38, 0, SONG.granite, { noFooting: true, jitter: 0 });
            sk.s.ball(0.10, cx, 0.64, 0, SONG.plaster, { detail: 1, noFooting: true, jitter: 0 });
          }
        }
      }
    }
  }

  for (let i = 0; i < steps; i++) {
    addWalkableQuad(ctx, leftPts[i], rightPts[i], rightPts[i + 1], leftPts[i + 1]);
  }
}

// =============================================================================
// SONG-MING ARCHITECTURAL ELEMENTS (`黛瓦飞檐`, `马头墙`, `合院`, `月洞门`)
// =============================================================================

export interface SongRoofOptions {
  ridge?: 'x' | 'z';
  overhang?: number;
  walkable?: boolean;
  lite?: boolean;
  finials?: boolean;
  flyingCorners?: boolean;
  tileColor?: ColorLike;
}

/** Authentic curved double-pitched Song-Ming ribbed blue-grey clay tile roof (`黛瓦飞檐`).
 * Features Chaoshan-grade round barrel cover tiles (`筒瓦` via `kit.s.rib`), subtle concave
 * lower-skirt flare, upturned flying eave horns (`飞檐翘角`), white-lime drip line, sculpted
 * ridge beasts (`吻兽`), and optional smooth walkable roof collider! */
export function songRoof(
  ctx: Ctx,
  kit: Kit,
  w: number,
  d: number,
  baseY: number,
  rise: number,
  o: SongRoofOptions = {},
): void {
  const along = o.ridge ?? 'x';
  const over = o.overhang ?? (o.lite ? 0.26 : 0.34);
  const len = (along === 'x' ? w : d) + over * 2;
  const half = (along === 'x' ? d : w) / 2 + over;
  const kk = along === 'x' ? kit.at(0, baseY, 0) : kit.at(0, baseY, 0, Math.PI * 0.5);
  const baseTile = o.tileColor ?? SONG.tileMid;
  const ribStep = o.lite ? 0.40 : 0.24;

  // Exposed dark-timber eaves purlin fascia underneath
  kk.s.box(len - 0.16, 0.10, half * 2 - 0.16, 0, -0.04, 0, SONG.timberDark, { noFooting: true, jitter: 0 });

  // Double-pitched concave curve: gentler flared lower eaves skirt (40%) + steeper upper slope (60%)
  const kneeZ = half * 0.56;
  const kneeY = rise * 0.30;
  const lowRun = half - kneeZ;
  const lowAngle = Math.atan2(kneeY, lowRun);
  const lowLen = Math.hypot(lowRun, kneeY);
  const hiAngle = Math.atan2(rise - kneeY, kneeZ);
  const hiLen = Math.hypot(kneeZ, rise - kneeY);

  // Full chord for cover tile ribs
  const fullAngle = Math.atan2(rise, half);
  const fullLen = Math.hypot(half, rise);
  const ribCount = Math.max(4, Math.floor(len / ribStep));

  for (const side of [-1, 1]) {
    // Upper steeper tile slope
    const hiCz = side * (kneeZ * 0.5);
    const hiCy = (rise + kneeY) * 0.5;
    kk.s.box(len, 0.08, hiLen + 0.04, 0, hiCy, hiCz, side < 0 ? baseTile : shade(baseTile, -0.06), {
      rot: [side * hiAngle, 0, 0],
      noFooting: true,
      jitter: 0,
    });
    // Lower flared eaves skirt (gives unmistakable Song concave swoop!)
    const lowCz = side * (kneeZ + lowRun * 0.5);
    const lowCy = kneeY * 0.5;
    kk.s.box(len + 0.06, 0.075, lowLen + 0.06, 0, lowCy, lowCz, shade(baseTile, -0.09), {
      rot: [side * lowAngle, 0, 0],
      noFooting: true,
      jitter: 0,
    });

    // Crisp round clay barrel cover tiles (`筒瓦`) running down the slope
    for (let i = 0; i < ribCount; i++) {
      const rx = -len * 0.5 + ((i + 0.5) * len) / ribCount;
      const ribCol = i % 2 === 0 ? SONG.tileRib : SONG.tileMid;
      kk.s.rib(0.062, 0.042, fullLen * 0.96, rx, rise * 0.52 + 0.036, side * (half * 0.50), ribCol, {
        rot: [side * fullAngle, side > 0 ? Math.PI : 0, 0],
        noFooting: true,
        jitter: 0,
      });
    }

    // Crisp dark eave fascia board + traditional white lime drip strip along tile ends
    kk.s.box(len + 0.04, 0.075, 0.07, 0, -0.01, side * (half - 0.02), SONG.tileDark, { noFooting: true, jitter: 0 });
    kk.s.box(len + 0.06, 0.032, 0.08, 0, 0.045, side * (half - 0.02), SONG.limeEdge, {
      rot: [side * lowAngle, 0, 0],
      noFooting: true,
      jitter: 0,
    });
  }

  // Gable filler triangles tucked neatly under the double pitch so no light leaks at gable ends
  kk.s.gable(half * 2 - 0.24, rise, len - 0.28, 0, 0, 0, SONG.plasterShade, {
    rot: [0, Math.PI * 0.5, 0],
    noFooting: true,
    jitter: 0,
  });

  // Raised dark-ink main ridge (`正脊`) with crisp lime highlight strip
  kk.s.box(len + 0.10, 0.16, 0.18, 0, rise + 0.07, 0, SONG.tileRidge, { noFooting: true, jitter: 0 });
  kk.s.box(len + 0.12, 0.045, 0.20, 0, rise + 0.13, 0, SONG.limeEdge, { noFooting: true, jitter: 0 });

  // Sculpted upturned ridge finials (`吻兽 / 鸱吻`)
  if (o.finials !== false) {
    for (const s of [-1, 1]) {
      kk.s.box(0.16, 0.26, 0.16, s * (len * 0.5 + 0.04), rise + 0.16, 0, SONG.tileRidge, {
        rot: [0, 0, -s * 0.28],
        noFooting: true,
        jitter: 0,
      });
      if (!o.lite) {
        kk.s.box(0.24, 0.08, 0.12, s * (len * 0.5 + 0.15), rise + 0.29, 0, SONG.tileDark, {
          rot: [0, 0, s * 0.55],
          noFooting: true,
          jitter: 0,
        });
      }
    }
  }

  // Turned flying-eave corner horns (`飞檐翘角`) at all 4 eaves corners
  if (o.flyingCorners !== false && !o.lite) {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cx = sx * (len * 0.5 + 0.04);
        const cz = sz * (half + 0.02);
        const yaw = Math.atan2(sx, sz);
        kk.s.box(0.18, 0.075, 0.42, cx, 0.09, cz, SONG.tileRidge, {
          rot: [-0.36, yaw, 0],
          noFooting: true,
          jitter: 0,
        });
      }
    }
  }

  // Smooth walkable roof slopes + ridge walkway collider
  if (o.walkable) {
    const rw = len * 0.49;
    const rd = half * 0.96;
    const yEave = 0.09;
    const yTop = rise + 0.15;
    addWalkableQuad(ctx, kk.p(-rw, yEave, rd), kk.p(rw, yEave, rd), kk.p(rw, yTop, 0.16), kk.p(-rw, yTop, 0.16));
    addWalkableQuad(ctx, kk.p(rw, yEave, -rd), kk.p(-rw, yEave, -rd), kk.p(-rw, yTop, -0.16), kk.p(rw, yTop, -0.16));
    addWalkableQuad(ctx, kk.p(-rw, yTop, 0.16), kk.p(rw, yTop, 0.16), kk.p(rw, yTop, -0.16), kk.p(-rw, yTop, -0.16));
  }
}

/** Iconic stepping white-plaster Horse-Head Wall (`马头墙` — Huizhou / Song-Ming signature!).
 * Spans local X `[-len/2, +len/2]`, `thick` along Z, stepping up symmetrically toward the center
 * in `tiers` (3 or 5) crisp tiers, each crowned with overhanging dark clay tiles & tiny upturned ears! */
export function horseHeadWall(
  ctx: Ctx,
  kit: Kit,
  len: number,
  baseHeight: number,
  peakRise: number,
  thick = 0.24,
  o: { tiers?: 3 | 5; wallColor?: ColorLike; walkable?: boolean; collide?: boolean; lite?: boolean } = {},
): void {
  const tiers = o.tiers ?? 3;
  const wallCol = o.wallColor ?? SONG.plaster;
  const segW = len / tiers;
  const midIdx = (tiers - 1) * 0.5;

  for (let i = 0; i < tiers; i++) {
    const dist = Math.abs(i - midIdx);
    const stepFrac = midIdx > 0 ? 1 - dist / midIdx : 1;
    const h = baseHeight + peakRise * stepFrac;
    const cx = -len * 0.5 + (i + 0.5) * segW;
    const w = segW + 0.03;

    // Grounded granite damp-skirt + white-plaster wall tier extending -0.65 below y=0
    kit.s.box(w, 0.92, thick + 0.04, cx, -0.18, 0, SONG.graniteMid, { noFooting: true, jitter: 0.01 });
    kit.s.box(w, h - 0.24, thick, cx, 0.24 + (h - 0.24) * 0.5, 0, wallCol, { noFooting: true, jitter: 0.008 });

    // Overhanging dark-tile pitched coping cap (`马头压顶`) + crisp white lime fascia
    const capW = segW + 0.22;
    const capD = thick + 0.34;
    kit.s.box(capW, 0.06, thick + 0.10, cx, h + 0.02, 0, SONG.limeEdge, { noFooting: true, jitter: 0 });
    kit.s.box(capW + 0.04, 0.11, capD, cx, h + 0.09, 0, SONG.tileDark, { noFooting: true, jitter: 0 });
    kit.s.box(capW, 0.075, 0.14, cx, h + 0.17, 0, SONG.tileRidge, { noFooting: true, jitter: 0 });

    // Iconic tiny upturned tile horn (`马头翘角`) on outer & peak corners
    if (!o.lite) {
      for (const s of [-1, 1]) {
        kit.s.box(0.11, 0.14, 0.11, cx + s * (capW * 0.5 - 0.02), h + 0.16, 0, SONG.tileRidge, {
          rot: [0, 0, -s * 0.38],
          noFooting: true,
          jitter: 0,
        });
      }
    }

    if (o.collide !== false) {
      kit.c.box(w, h + 0.14, thick, cx, (h + 0.14) * 0.5, 0, '#fff', { noFooting: true });
    }
    if (o.walkable) {
      const yTop = h + 0.19;
      addWalkableQuad(
        ctx,
        kit.p(cx - segW * 0.5, yTop, capD * 0.45),
        kit.p(cx + segW * 0.5, yTop, capD * 0.45),
        kit.p(cx + segW * 0.5, yTop, -capD * 0.45),
        kit.p(cx - segW * 0.5, yTop, -capD * 0.45),
      );
    }
  }
}

export interface SongHallOptions {
  porch?: boolean;
  lanterns?: boolean;
  stepsSide?: -1 | 1 | 0;
  horseHead?: boolean;
  wallColor?: ColorLike;
  walkable?: boolean;
  lite?: boolean;
}

/** Complete Song-Ming courtyard hall on grounded granite plinth with stepping horse-head gable
 * walls (`马头墙`), carved dark-timber veranda framing, glowing lattice windows, curved ribbed
 * flying-eave roof, optional low jumpable porch (`y ≈ 1.15u`), and hanging vermilion lanterns. */
export function songHall(
  ctx: Ctx,
  kit: Kit,
  width: number,
  depth: number,
  wallHeight: number,
  o: SongHallOptions = {},
): void {
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const wallCol = o.wallColor ?? SONG.plaster;
  const plinthH = 0.28;

  // Grounded granite stone plinth extending -0.85 deep into hillside (ZERO floating!)
  kit.s.box(width + 0.42, plinthH + 0.85, depth + 0.42, 0, plinthH - (plinthH + 0.85) * 0.5, 0, SONG.graniteMid, { noFooting: true, jitter: 0.01 });
  kit.s.box(width + 0.46, 0.08, depth + 0.46, 0, plinthH - 0.02, 0, SONG.granite, { noFooting: true, jitter: 0 });
  kit.c.box(width + 0.28, plinthH + 0.5, depth + 0.28, 0, plinthH * 0.5 - 0.15, 0, '#fff', { noFooting: true });

  // Whitewashed rice-paper plaster walls + granite damp-skirt + solid collider
  const bodyY = plinthH + wallHeight * 0.5;
  kit.s.box(width, wallHeight, depth, 0, bodyY, 0, wallCol, { noFooting: true, jitter: 0.008 });
  kit.s.box(width + 0.03, 0.34, depth + 0.03, 0, plinthH + 0.17, 0, SONG.granite, { noFooting: true, jitter: 0 });
  kit.c.box(width, wallHeight, depth, 0, bodyY, 0, '#fff', { noFooting: true });

  // Dark-timber columns & bracket beam frieze (`梁柱斗拱`)
  const colXs = width >= 3.6 ? [-hw, -hw * 0.36, hw * 0.36, hw] : [-hw, hw];
  for (const cx of colXs) {
    for (const sz of [-1, 1]) {
      kit.s.box(0.13, wallHeight + 0.06, 0.13, cx, bodyY, sz * (hd + 0.02), SONG.timberDark, { noFooting: true, jitter: 0 });
    }
  }
  kit.s.box(width + 0.16, 0.14, depth + 0.16, 0, plinthH + wallHeight - 0.06, 0, SONG.timberDark, { noFooting: true, jitter: 0 });

  // Carved latticed wooden doorway & warm glowing paper lattice windows on front (+Z)
  const doorH = Math.min(1.40, wallHeight - 0.26);
  const doorW = Math.min(1.12, width * 0.32);
  kit.s.box(doorW + 0.16, doorH + 0.08, 0.09, 0, plinthH + (doorH + 0.08) * 0.5, hd + 0.02, SONG.timberDark, { noFooting: true, jitter: 0 });
  kit.s.box(doorW, doorH, 0.07, 0, plinthH + doorH * 0.5, hd + 0.04, SONG.timber, { noFooting: true, jitter: 0 });
  kit.d.box(doorW * 0.80, doorH * 0.56, 0.05, 0, plinthH + doorH * 0.64, hd + 0.06, SONG.windowGlow, { glow: GLOW.windows, noFooting: true, jitter: 0 });
  kit.s.box(0.045, doorH, 0.09, 0, plinthH + doorH * 0.5, hd + 0.07, SONG.timberDark, { noFooting: true, jitter: 0 });
  kit.s.box(doorW, 0.045, 0.09, 0, plinthH + doorH * 0.42, hd + 0.07, SONG.timberDark, { noFooting: true, jitter: 0 });

  if (width >= 3.0) {
    for (const sx of [-1, 1]) {
      const wx = sx * (hw * 0.62);
      const wy = plinthH + wallHeight * 0.58;
      kit.s.box(0.70, 0.60, 0.08, wx, wy, hd + 0.02, SONG.timberDark, { noFooting: true, jitter: 0 });
      kit.d.box(0.56, 0.46, 0.06, wx, wy, hd + 0.05, SONG.windowGlow, { glow: GLOW.windows, noFooting: true, jitter: 0 });
      if (!o.lite) {
        kit.s.box(0.035, 0.48, 0.08, wx, wy, hd + 0.06, SONG.timberDark, { noFooting: true, jitter: 0 });
        kit.s.box(0.58, 0.035, 0.08, wx, wy, hd + 0.06, SONG.timberDark, { noFooting: true, jitter: 0 });
      }
    }
  }

  // Subtle back lattice windows so the building looks lived-in from every 360° camera angle
  if (!o.lite && width >= 3.0) {
    for (const sx of [-1, 1]) {
      const wx = sx * (hw * 0.52);
      const wy = plinthH + wallHeight * 0.64;
      kit.s.box(0.48, 0.44, 0.06, wx, wy, -hd - 0.02, SONG.timberDark, { noFooting: true, jitter: 0 });
      kit.d.box(0.36, 0.32, 0.05, wx, wy, -hd - 0.04, SONG.windowGlow, { glow: GLOW.windows, noFooting: true, jitter: 0 });
    }
  }

  // Curved ribbed double-pitched Song-Ming tile roof
  const roofRise = Math.min(1.18, Math.max(0.74, depth * 0.40));
  songRoof(ctx, kit, width + 0.16, depth + 0.16, plinthH + wallHeight, roofRise, {
    walkable: o.walkable !== false,
    lite: o.lite,
    finials: true,
    flyingCorners: !o.lite,
  });

  // Iconic stepping white-plaster Horse-Head Walls (`马头墙`) framing both gable ends!
  if (o.horseHead !== false) {
    for (const sx of [-1, 1]) {
      const gk = kit.at(sx * (hw + 0.16), plinthH, 0, sx * Math.PI * 0.5);
      horseHeadWall(ctx, gk, depth + 0.68, wallHeight + 0.24, roofRise + 0.18, 0.22, {
        tiers: 3,
        wallColor: wallCol,
        walkable: false,
        collide: false,
        lite: o.lite,
      });
    }
  }

  // Low jumpable veranda porch awning (`y ≈ 1.15u`) + neat grounded stone stair for rooftop parkour!
  if (o.porch) {
    const pw = width * 0.90;
    const pd = 1.24;
    const pz = hd + pd * 0.5;
    const py = 1.16;
    for (const sx of [-1, 1]) {
      // Grounded stone drum column base + dark timber porch post
      kit.s.cyl(0.11, 0.28, sx * (pw * 0.45), -0.04, hd + pd - 0.12, SONG.granite, { seg: 8 });
      kit.s.cyl(0.068, py + 0.04, sx * (pw * 0.45), 0.18, hd + pd - 0.12, SONG.timberDark, { seg: 6, noFooting: true });
    }
    kit.s.box(pw + 0.28, 0.10, pd + 0.28, 0, py, pz, SONG.tileMid, { rot: [0.18, 0, 0], noFooting: true, jitter: 0 });
    kit.s.box(pw + 0.34, 0.08, 0.10, 0, py - 0.10, hd + pd + 0.14, SONG.tileDark, { noFooting: true, jitter: 0 });
    kit.s.box(pw + 0.34, 0.03, 0.08, 0, py - 0.06, hd + pd + 0.15, SONG.limeEdge, { noFooting: true, jitter: 0 });
    if (!o.lite) {
      const ribs = Math.max(5, Math.floor(pw / 0.30));
      for (let i = 0; i < ribs; i++) {
        const rx = -pw * 0.46 + (pw * 0.92 * i) / (ribs - 1);
        kit.s.rib(0.055, 0.04, pd + 0.22, rx, py + 0.05, pz, i % 2 ? SONG.tileRib : SONG.tileDark, {
          rot: [0.18, Math.PI, 0],
          noFooting: true,
          jitter: 0,
        });
      }
    }
    addWalkableQuad(
      ctx,
      kit.p(-pw * 0.52, py - 0.06, hd + pd + 0.12),
      kit.p(pw * 0.52, py - 0.06, hd + pd + 0.12),
      kit.p(pw * 0.52, py + 0.16, hd - 0.04),
      kit.p(-pw * 0.52, py + 0.16, hd - 0.04),
    );
    if (o.stepsSide) {
      // Sleek dark-timber parkour steps tucked neatly ALONG the side end of the porch
      // (parallel to the facade so it NEVER protrudes awkwardly into the courtyard center!)
      const sideX = o.stepsSide * (pw * 0.5 + 0.42);
      const stairK = kit.at(sideX, 0, hd + pd * 0.52, 0);
      const steps = 4;
      const z0 = -0.82, z1 = 0.48;
      const dz = (z1 - z0) / steps;
      const dy = (py - 0.04) / steps;
      for (let i = 0; i < steps; i++) {
        const zm = z0 + dz * (i + 0.5);
        const topY = dy * (i + 1);
        stairK.s.box(0.76, 0.075, Math.abs(dz) + 0.04, 0, topY - 0.03, zm, SONG.timberLight, { noFooting: true });
        if (i === 0 || i === steps - 1) {
          stairK.s.cyl(0.04, topY + 0.35, -0.32, -0.35, zm, SONG.timberDark, { seg: 5, noFooting: true });
          stairK.s.cyl(0.04, topY + 0.35, 0.32, -0.35, zm, SONG.timberDark, { seg: 5, noFooting: true });
        }
      }
      // Twin slanted dark-wood stringer beams supporting the garden steps
      const runLen = Math.hypot(z1 - z0, py - 0.04);
      const pitch = Math.atan2(py - 0.04, z1 - z0);
      for (const sx of [-0.36, 0.36]) {
        stairK.s.box(0.07, 0.14, runLen + 0.10, sx, (py - 0.04) * 0.5 - 0.04, (z0 + z1) * 0.5, SONG.timberDark, {
          rot: [-pitch, 0, 0],
          noFooting: true,
        });
      }
      addWalkableQuad(
        ctx,
        stairK.p(-0.42, 0.0, z0),
        stairK.p(0.42, 0.0, z0),
        stairK.p(0.42, py - 0.02, z1),
        stairK.p(-0.42, py - 0.02, z1),
      );
      // Small landing bridge onto porch roof edge
      addWalkableQuad(
        ctx,
        kit.p(o.stepsSide * (pw * 0.44), py - 0.02, hd + pd * 0.52 + z1 - 0.25),
        kit.p(o.stepsSide * (pw * 0.5 + 0.78), py - 0.02, hd + pd * 0.52 + z1 - 0.25),
        kit.p(o.stepsSide * (pw * 0.5 + 0.78), py - 0.02, hd + pd * 0.52 + z1 + 0.25),
        kit.p(o.stepsSide * (pw * 0.44), py - 0.02, hd + pd * 0.52 + z1 + 0.25),
      );
    }
  }

  // Hanging glowing vermilion lanterns under front eaves
  if (o.lanterns) {
    const lz = o.porch ? hd + 1.16 : hd + 0.36;
    const ly = o.porch ? 1.08 : plinthH + wallHeight - 0.02;
    songPaperLantern(ctx, kit, -hw * 0.68, ly, lz, { scale: 0.90, light: true });
    songPaperLantern(ctx, kit, hw * 0.68, ly, lz, { scale: 0.90, light: false });
  }
}

/** Narrow two-tier Jiangnan water-town townhouse (`民居阁楼`): ridge running along Z, stepping
 * horse-head wall facade on the front, overhanging wooden upper lattice veranda & warm glow. */
export function songTownhouse(
  ctx: Ctx,
  kit: Kit,
  w = 2.45,
  d = 3.25,
  h = 2.15,
  o: { wallColor?: ColorLike; lantern?: boolean; lite?: boolean; walkable?: boolean } = {},
): void {
  const wallCol = o.wallColor ?? SONG.plasterWarm;
  const plinthH = 0.22;
  kit.s.box(w + 0.24, plinthH + 0.85, d + 0.24, 0, plinthH - (plinthH + 0.85) * 0.5, 0, SONG.graniteMid, { noFooting: true });
  kit.s.box(w, h, d, 0, plinthH + h * 0.5, 0, wallCol, { noFooting: true, jitter: 0.01 });
  kit.s.box(w + 0.02, 0.34, d + 0.02, 0, plinthH + 0.17, 0, SONG.granite, { noFooting: true, jitter: 0 });
  kit.c.box(w + 0.1, plinthH + h + 0.7, d + 0.1, 0, (plinthH + h + 0.7) * 0.5, 0, '#fff', { noFooting: true });

  // Ground-floor dark wooden shop/courtyard door + overhanging upper carved timber balcony
  const hd = d * 0.5;
  kit.s.box(0.88, 1.15, 0.07, 0, plinthH + 0.58, hd + 0.02, SONG.timberDark, { noFooting: true });
  kit.s.box(w * 0.84, 0.74, 0.34, 0, plinthH + h * 0.72, hd + 0.14, SONG.timber, { noFooting: true });
  kit.d.box(w * 0.68, 0.44, 0.06, 0, plinthH + h * 0.74, hd + 0.30, SONG.windowGlow, { glow: GLOW.windows, noFooting: true });

  const rise = 0.78;
  songRoof(ctx, kit, w + 0.12, d + 0.12, plinthH + h, rise, {
    ridge: 'z',
    walkable: o.walkable ?? false,
    lite: o.lite ?? true,
    finials: true,
    flyingCorners: !o.lite,
  });

  // Dramatic front & rear stepping horse-head gable facades
  horseHeadWall(ctx, kit.at(0, plinthH, hd + 0.12), w + 0.46, h + 0.18, rise + 0.16, 0.20, {
    tiers: 3,
    wallColor: wallCol,
    collide: false,
    lite: o.lite,
  });
  if (!o.lite) {
    horseHeadWall(ctx, kit.at(0, plinthH, -hd - 0.12), w + 0.46, h + 0.18, rise + 0.16, 0.20, {
      tiers: 3,
      wallColor: wallCol,
      collide: false,
      lite: true,
    });
  }
  if (o.lantern) {
    songPaperLantern(ctx, kit, w * 0.34, plinthH + h * 0.62, hd + 0.36, { scale: 0.80, light: false });
  }
}

/** Cohesive Song-Ming U-shaped Courtyard Compound (`三合院 / 黛瓦合院`, inspired by `chaoshan` `xiashanhu`!).
 * Wraps a back main hall + twin lower side wing halls + stepping horse-head walls + front courtyard
 * enclosure wall with tile coping & mini timber gatehouse into a single rich architectural block! */
export function songCourtyardCompound(
  ctx: Ctx,
  kit: Kit,
  w = 5.4,
  d = 4.8,
  o: { wallColor?: ColorLike; lite?: boolean; walkable?: boolean; lantern?: boolean } = {},
): void {
  const lite = o.lite ?? true;
  const wallCol = o.wallColor ?? SONG.plaster;
  const hallD = d * 0.42;
  const wingW = w * 0.26;
  const wingD = d - hallD;
  const hw = w * 0.5;
  const hd = d * 0.5;

  // Grounded courtyard terrace stone base extending -0.95 deep into sloped hills
  kit.s.box(w + 0.45, 1.15, d + 0.45, 0, -0.38, 0, SONG.graniteMid, { noFooting: true, jitter: 0.01 });

  // 1. Rear Main Hall (taller ridge along X)
  songHall(ctx, kit.at(0, 0.14, -hd + hallD * 0.5), w, hallD, 1.78, {
    porch: false,
    lanterns: false,
    horseHead: true,
    wallColor: wallCol,
    walkable: o.walkable ?? !lite,
    lite,
  });

  // 2. Left & Right Lower Wing Halls reaching forward (ridges along Z)
  for (const sx of [-1, 1]) {
    const wx = sx * (hw - wingW * 0.5);
    const wz = hd - wingD * 0.5;
    const wk = kit.at(wx, 0.14, wz);
    const wh = 1.46;
    wk.s.box(wingW, wh, wingD, 0, wh * 0.5, 0, shade(wallCol, -0.02), { noFooting: true, jitter: 0.008 });
    wk.c.box(wingW, wh + 0.55, wingD, 0, (wh + 0.55) * 0.5, 0, '#fff', { noFooting: true });
    songRoof(ctx, wk, wingW + 0.08, wingD + 0.08, wh, 0.56, {
      ridge: 'z',
      walkable: o.walkable ?? !lite,
      lite,
      finials: false,
      flyingCorners: false,
    });
    // Front horse-head gable end capping each wing
    horseHeadWall(ctx, wk.at(0, 0, wingD * 0.5 + 0.08), wingW + 0.28, wh + 0.14, 0.52, 0.18, {
      tiers: 3,
      wallColor: wallCol,
      collide: false,
      lite: true,
    });
  }

  // 3. Front White-Plaster Courtyard Screen Wall & Mini Tiled Gatehouse (`门楼`)
  const innerW = w - wingW * 2;
  const fz = hd - 0.14;
  kit.s.box(innerW + 0.2, 1.56, 0.26, 0, 0.14 + 0.78, fz, wallCol, { noFooting: true });
  kit.c.box(innerW + 0.2, 1.68, 0.30, 0, 0.90, fz, '#fff', { noFooting: true });
  // Tile coping along screen wall + mini raised central gatehouse rooflet
  kit.s.box(innerW + 0.32, 0.12, 0.48, 0, 1.74, fz, SONG.tileDark, { noFooting: true });
  kit.s.box(0.88, 1.24, 0.10, 0, 0.78, fz + 0.12, SONG.timberDark, { noFooting: true });
  songRoof(ctx, kit.at(0, 0.14, fz + 0.06), 1.48, 0.72, 1.62, 0.36, {
    ridge: 'x',
    overhang: 0.16,
    walkable: false,
    lite: true,
    finials: false,
    flyingCorners: false,
  });
  if (o.lantern) {
    songPaperLantern(ctx, kit, 0.62, 1.62, fz + 0.36, { scale: 0.78, light: false });
  }
}

/** White-plaster Song garden enclosure wall with dark blue-grey pitched tile coping, optional
 * circular lattice leak-window (`漏窗`), and walkable cat-walk top ledge! */
export function songGardenWall(
  ctx: Ctx,
  kit: Kit,
  len: number,
  height = 1.18,
  o: { thick?: number; walkable?: boolean; window?: boolean; collide?: boolean } = {},
): void {
  const thick = o.thick ?? 0.34;
  // Grounded granite foundation extending -0.65 deep
  kit.s.box(len, 0.85, thick + 0.06, 0, -0.22, 0, SONG.graniteMid, { noFooting: true });
  kit.s.box(len, height, thick, 0, height * 0.5, 0, SONG.plaster, { noFooting: true, jitter: 0.008 });
  // Dark clay tile wall coping + crisp white lime fascia + raised ridge
  kit.s.box(len + 0.18, 0.05, thick + 0.14, 0, height + 0.02, 0, SONG.limeEdge, { noFooting: true });
  kit.s.box(len + 0.24, 0.13, thick + 0.34, 0, height + 0.10, 0, SONG.tileDark, { noFooting: true });
  kit.s.box(len + 0.18, 0.07, 0.14, 0, height + 0.19, 0, SONG.tileRidge, { noFooting: true });

  // End piers
  for (const sx of [-1, 1]) {
    kit.s.box(0.32, height + 0.24, thick + 0.12, sx * (len * 0.5), (height + 0.24) * 0.5, 0, SONG.granite, { noFooting: true });
  }
  // Optional ornamental circular Song lattice leak-window (`漏窗`)
  if (o.window && len >= 2.6) {
    kit.s.cyl(0.36, thick + 0.05, 0, height * 0.56, -thick * 0.5 - 0.025, SONG.timberDark, {
      seg: 12,
      rot: [Math.PI * 0.5, 0, 0],
      caps: 'both',
      noFooting: true,
    });
    kit.s.cyl(0.28, thick + 0.07, 0, height * 0.56, -thick * 0.5 - 0.035, SONG.tileLight, {
      seg: 12,
      rot: [Math.PI * 0.5, 0, 0],
      caps: 'both',
      noFooting: true,
    });
  }
  if (o.collide !== false) {
    kit.c.box(len + 0.1, height + 0.16, thick + 0.08, 0, (height + 0.16) * 0.5, 0, '#fff', { noFooting: true });
  }
  if (o.walkable !== false) {
    const yTop = height + 0.22;
    addWalkableQuad(
      ctx,
      kit.p(-len * 0.5, yTop, thick * 0.5 + 0.14),
      kit.p(len * 0.5, yTop, thick * 0.5 + 0.14),
      kit.p(len * 0.5, yTop, -thick * 0.5 - 0.14),
      kit.p(-len * 0.5, yTop, -thick * 0.5 - 0.14),
    );
  }
}

/** Authentic Song courtyard circular Moon Gate (`月洞门`): wide 3.32u clear circular opening
 * (`>= 3.2u`) so neither Xiaomo nor the third-person camera ever clips passing through! */
export function songMoonGate(ctx: Ctx, kit: Kit, wallWidth = 7.6): void {
  const holeR = 1.66; // 3.32u clear diameter!
  const wallH = 3.65;
  const thick = 0.44;
  const hw = wallWidth * 0.5;
  const sideW = Math.max(1.3, hw - holeR - 0.16);

  // Solid left & right white-plaster wing walls grounded -0.75 deep + stepping tile tops
  for (const sx of [-1, 1]) {
    const cx = sx * (holeR + 0.16 + sideW * 0.5);
    kit.s.box(sideW, 0.90, thick + 0.08, cx, -0.22, 0, SONG.graniteMid, { noFooting: true });
    kit.s.box(sideW, wallH, thick, cx, wallH * 0.5, 0, SONG.plaster, { noFooting: true });
    kit.c.box(sideW, wallH, thick, cx, wallH * 0.5, 0, '#fff', { noFooting: true });
    // Dark clay tile wall coping on top of wing walls (walkable rooftop ledge!)
    kit.s.box(sideW + 0.24, 0.06, thick + 0.14, cx, wallH + 0.02, 0, SONG.limeEdge, { noFooting: true });
    kit.s.box(sideW + 0.28, 0.16, thick + 0.38, cx, wallH + 0.11, 0, SONG.tileDark, { noFooting: true });
    kit.s.box(sideW + 0.18, 0.09, 0.16, cx, wallH + 0.22, 0, SONG.tileRidge, { noFooting: true });
    addWalkableQuad(
      ctx,
      kit.p(cx - sideW * 0.5, wallH + 0.22, thick * 0.5 + 0.16),
      kit.p(cx + sideW * 0.5, wallH + 0.22, thick * 0.5 + 0.16),
      kit.p(cx + sideW * 0.5, wallH + 0.22, -thick * 0.5 - 0.16),
      kit.p(cx - sideW * 0.5, wallH + 0.22, -thick * 0.5 - 0.16),
    );
  }

  // Smooth 20-segment sculpted circular Moon Gate arch ring framing the 3.32u opening
  const centerY = holeR + 0.04;
  const segs = 20;
  for (let i = 0; i < segs; i++) {
    const a0 = -Math.PI * 0.16 + ((Math.PI * 1.32) * i) / segs;
    const a1 = -Math.PI * 0.16 + ((Math.PI * 1.32) * (i + 1)) / segs;
    const am = (a0 + a1) * 0.5;
    const ringR = holeR + 0.24;
    const ax = Math.cos(am) * ringR;
    const ay = centerY + Math.sin(am) * ringR;
    const arcLen = ringR * (a1 - a0) + 0.11;
    kit.s.box(arcLen, 0.48, thick + 0.04, ax, ay, 0, SONG.plaster, {
      rot: [0, 0, am - Math.PI * 0.5],
      noFooting: true,
      jitter: 0,
    });
    const innerR = holeR + 0.04;
    kit.s.box(arcLen * 0.94, 0.09, thick + 0.12, Math.cos(am) * innerR, centerY + Math.sin(am) * innerR, 0, SONG.graniteDark, {
      rot: [0, 0, am - Math.PI * 0.5],
      noFooting: true,
      jitter: 0,
    });
  }

  // Graceful arched dark-tile coping crowning the top of the Moon Gate (`concept-overview.png`)
  for (let i = 0; i < 11; i++) {
    const t = i / 10;
    const ang = Math.PI * (0.14 + t * 0.72);
    const rx = Math.cos(ang) * (holeR + 0.58);
    const ry = centerY + Math.sin(ang) * (holeR + 0.58);
    kit.s.box(0.52, 0.16, thick + 0.44, rx, ry, 0, SONG.tileDark, {
      rot: [0, 0, ang - Math.PI * 0.5],
      noFooting: true,
      jitter: 0,
    });
  }

  // High overhead arch collider (`y >= 3.45`) leaving 3.32u wide × 3.40u tall clear opening!
  kit.c.box(holeR * 2.2, 0.52, thick, 0, centerY + holeR + 0.28, 0, '#fff', { noFooting: true });

  // Flush granite threshold sill (0.04u high — zero snag!)
  kit.s.box(holeR * 2.15, 0.16, thick + 0.36, 0, -0.04, 0, SONG.granite, { noFooting: true });
}

// =============================================================================
// LIVED-IN COURTYARD PROPS, LANTERNS, BOTANICALS & SUMI-E CRAGS
// =============================================================================

/** Glowing vermilion Chinese paper lantern with wood hanger, gold caps, tassel & MRT-safe halo. */
export function songPaperLantern(
  ctx: Ctx,
  kit: Kit,
  x: number,
  y: number,
  z: number,
  o: { scale?: number; light?: boolean; postHeight?: number } = {},
): void {
  const sc = o.scale ?? 1.0;
  if (o.postHeight) {
    const h = o.postHeight;
    kit.s.cyl(0.055 * sc, h + 0.5, x, y - h - 0.38, z, SONG.timberDark, { seg: 6, noFooting: true });
    kit.s.box(0.42 * sc, 0.06 * sc, 0.07 * sc, x + 0.16 * sc, y + 0.08 * sc, z, SONG.timberDark, { noFooting: true });
    x += 0.30 * sc;
  }
  kit.s.cyl(0.012 * sc, 0.18 * sc, x, y - 0.14 * sc, z, INK_PALETTE.ink, { seg: 4, noFooting: true });
  const cy = y - 0.30 * sc;
  kit.d.ball(0.17 * sc, x, cy, z, SONG.vermilionBright, {
    scale: [0.94, 1.24, 0.94],
    detail: 1,
    glow: GLOW.lanterns,
    noFooting: true,
    jitter: 0,
  });
  kit.s.cyl(0.095 * sc, 0.04 * sc, x, cy + 0.18 * sc, z, SONG.lanternGold, { seg: 8, noFooting: true });
  kit.s.cyl(0.095 * sc, 0.04 * sc, x, cy - 0.21 * sc, z, SONG.lanternGold, { seg: 8, noFooting: true });
  kit.s.cyl(0.022 * sc, 0.18 * sc, x, cy - 0.38 * sc, z, SONG.vermilion, { seg: 5, rTop: 0.01 * sc, noFooting: true });

  const worldPos = kit.p(x, cy, z);
  addHalo(worldPos, 0.62 * sc, GLOW.lanterns);
  if (o.light) {
    ctx.b.addPointLight(worldPos, '#ff8d56', 0.92, 5.8);
  }
}

/** Traditional carved stone courtyard garden lantern (`石灯笼`) with warm glowing paper chamber. */
export function songStoneLantern(ctx: Ctx, kit: Kit, scale = 1.0, light = false): void {
  const s = scale;
  kit.s.cyl(0.28 * s, 0.65 * s, 0, -0.45 * s, 0, SONG.graniteDark, { seg: 6, noFooting: true });
  kit.s.cyl(0.11 * s, 0.62 * s, 0, 0.18 * s, 0, SONG.granite, { seg: 6, noFooting: true });
  kit.s.cyl(0.24 * s, 0.09 * s, 0, 0.78 * s, 0, SONG.graniteMid, { seg: 6, noFooting: true });
  // Glowing lantern paper chamber
  kit.d.cyl(0.14 * s, 0.24 * s, 0, 0.87 * s, 0, SONG.windowGlow, { seg: 6, glow: GLOW.lanterns, noFooting: true });
  // Sculpted stone pagoda cap rooflet
  kit.s.cyl(0.32 * s, 0.18 * s, 0, 1.10 * s, 0, SONG.tileMid, { seg: 6, rTop: 0.06 * s, caps: 'both', noFooting: true });
  kit.s.ball(0.06 * s, 0, 1.30 * s, 0, SONG.granite, { detail: 1, noFooting: true });
  const wp = kit.p(0, 0.98 * s, 0);
  addHalo(wp, 0.50 * s, GLOW.lanterns);
  if (light) ctx.b.addPointLight(wp, '#ffb872', 0.75, 4.6);
}

/** Glazed celadon ceramic courtyard water vat (`水缸`) with subtle ink-water mirror & lotus leaf. */
export function songWaterVat(kit: Kit, scale = 1.0): void {
  const s = scale;
  kit.s.cyl(0.30 * s, 0.56 * s, 0, -0.08 * s, 0, SONG.celadon, { seg: 10, rTop: 0.36 * s, noFooting: true });
  kit.s.cyl(0.38 * s, 0.07 * s, 0, 0.46 * s, 0, shade(SONG.celadon, 0.10), { seg: 10, noFooting: true });
  kit.s.cyl(0.31 * s, 0.03 * s, 0, 0.48 * s, 0, INK_PALETTE.waterMid, { seg: 10, noFooting: true });
  kit.s.cyl(0.11 * s, 0.02 * s, 0.08 * s, 0.51 * s, -0.05 * s, INK_PALETTE.bambooMid, { seg: 7, noFooting: true });
}

/** Carved stone courtyard scholar's inkstone & tea table with twin low stone stools. */
export function songScholarTable(kit: Kit, withStools = true): void {
  kit.s.box(1.18, 0.11, 0.70, 0, 0.54, 0, SONG.granite, { noFooting: true });
  kit.s.box(0.22, 0.74, 0.52, -0.36, 0.16, 0, SONG.graniteMid, { noFooting: true });
  kit.s.box(0.22, 0.74, 0.52, 0.36, 0.16, 0, SONG.graniteMid, { noFooting: true });
  kit.c.box(1.18, 0.58, 0.70, 0, 0.29, 0, '#fff', { noFooting: true });
  if (withStools) {
    for (const sz of [-0.66, 0.66]) {
      kit.s.cyl(0.18, 0.42, 0, -0.08, sz, SONG.granite, { seg: 8, noFooting: true });
    }
  }
}

/** Wooden A-frame dried-fish rack (`晾鱼架`) with hanging silver-ink dried fish (`concept-gameplay.png`). */
export function songFishRack(kit: Kit, fishCount = 4): void {
  const span = 1.48;
  const h = 1.26;
  for (const sx of [-1, 1]) {
    const x = sx * (span * 0.5);
    kit.s.rod(x, -0.18, -0.32, x, h + 0.08, 0, 0.034, SONG.timber, { seg: 5, noFooting: true });
    kit.s.rod(x, -0.18, 0.32, x, h + 0.08, 0, 0.034, SONG.timber, { seg: 5, noFooting: true });
  }
  kit.s.rod(-span * 0.58, h, 0, span * 0.58, h, 0, 0.036, SONG.timberLight, { seg: 6, noFooting: true });
  kit.s.rod(-span * 0.52, h * 0.56, 0, span * 0.52, h * 0.56, 0, 0.026, SONG.timber, { seg: 5, noFooting: true });

  for (let i = 0; i < fishCount; i++) {
    const fx = -span * 0.38 + (span * 0.76 * i) / Math.max(1, fishCount - 1);
    const fy = h - 0.25 - (i % 2) * 0.06;
    kit.f.cyl(0.008, 0.14, fx, fy + 0.14, 0, SONG.graniteDark, { seg: 4, sway: 0.32, swayHeight: 1.2, noFooting: true });
    kit.f.ball(0.105, fx, fy, 0, SONG.granite, {
      scale: [0.40, 1.55, 0.26],
      detail: 1,
      sway: 0.50,
      swayHeight: 1.2,
      noFooting: true,
    });
    kit.f.cone(0.072, 0.13, fx, fy - 0.16, 0, SONG.tileMid, {
      seg: 4,
      sway: 0.60,
      swayHeight: 1.2,
      noFooting: true,
    });
  }
}

/** Catenary clothesline / red-lantern festoon slung gracefully between two eaves (`world` positions). */
export function songLanternString(
  ctx: Ctx,
  a: Vector3,
  b: Vector3,
  count = 4,
  o: { sag?: number; cloth?: boolean; zoneId?: string } = {},
): void {
  const sag = o.sag ?? 0.38;
  const mid = a.clone().add(b).multiplyScalar(0.5);
  const up = mid.clone().normalize();
  const zone = o.zoneId ?? ctx.b.zoneOf(mid).id;
  const wk = ctx.b.worldKit(zone);
  const segs = Math.max(6, count * 2);
  let prev = a.clone();
  for (let i = 1; i <= segs; i++) {
    const t = i / segs;
    const p = a.clone().lerp(b, t).addScaledVector(up, -sag * 4 * t * (1 - t));
    wk.s.rod(prev.x, prev.y, prev.z, p.x, p.y, p.z, 0.012, SONG.timberDark, { seg: 3, noFooting: true, jitter: 0 });
    prev = p;
  }
  const clothCols: ColorLike[] = [SONG.plaster, '#6e8395', SONG.vermilionSoft, SONG.plasterWarm];
  for (let i = 1; i <= count; i++) {
    const t = i / (count + 1);
    const p = a.clone().lerp(b, t).addScaledVector(up, -sag * 4 * t * (1 - t));
    const localUp = p.clone().normalize();
    const fwd = b.clone().sub(a).normalize();
    const k = ctx.b.kitAtPoint(p, fwd);
    if (o.cloth && i % 2 === 0) {
      // Fluttering Song linen cloth banner on line
      k.f.box(0.03, 0.44, 0.30, 0, -0.24, 0, clothCols[i % clothCols.length], {
        sway: 0.75,
        swayHeight: 1.0,
        noFooting: true,
      });
    } else {
      // Mini glowing vermilion lantern
      k.d.ball(0.115, 0, -0.18, 0, SONG.vermilionBright, {
        scale: [0.95, 1.22, 0.95],
        detail: 1,
        glow: GLOW.lanterns,
        noFooting: true,
        jitter: 0,
      });
      k.s.cyl(0.06, 0.03, 0, -0.06, 0, SONG.lanternGold, { seg: 6, noFooting: true });
      addHalo(p.clone().addScaledVector(localUp, -0.18), 0.42, GLOW.lanterns);
    }
  }
}

/** Gnarled charcoal-ink plum tree (`墨梅`) bursting with rich multi-petal vermilion blossoms! */
export function songPlumTree(kit: Kit, seed: number, scale = 1.0): void {
  const rand = mulberry32(seed);
  const h = (2.35 + rand() * 0.55) * scale;
  const leanX = (rand() - 0.5) * 0.90 * scale;
  const leanZ = (0.38 + rand() * 0.45) * scale;
  const inkTrunk = INK_PALETTE.inkDeep;
  const inkBranch = SONG.tileDark;

  // Sweeping gnarled charcoal-ink trunk (grounded -0.35 deep)
  const midX = leanX * 0.45;
  const midY = h * 0.48;
  const midZ = leanZ * 0.38;
  kit.s.taper(0, -0.35, 0, midX, midY, midZ, 0.18 * scale, 0.11 * scale, inkTrunk, { seg: 7, noFooting: true });
  kit.s.taper(midX, midY, midZ, leanX, h, leanZ, 0.11 * scale, 0.062 * scale, inkTrunk, { seg: 6, noFooting: true });
  kit.c.cyl(0.16 * scale, h * 0.55, midX * 0.4, 0, midZ * 0.4, '#fff', { seg: 5 });

  // 5 dramatic calligraphic ink boughs laden with multi-petal vermilion `#c43b2b` blossoms
  const branchCount = 5;
  for (let b = 0; b < branchCount; b++) {
    const ang = (b / branchCount) * Math.PI * 2 + rand() * 0.48;
    const reach = (1.25 + rand() * 0.65) * scale;
    const startY = h * (0.58 + (b % 2) * 0.24);
    const sx = leanX * (startY / h);
    const sz = leanZ * (startY / h);
    const bx = sx + Math.cos(ang) * reach;
    const by = startY + (0.26 + rand() * 0.44) * scale;
    const bz = sz + Math.sin(ang) * reach;

    kit.s.taper(sx, startY, sz, bx, by, bz, 0.062 * scale, 0.026 * scale, inkBranch, { seg: 5, noFooting: true });
    const tx = bx + Math.cos(ang + 0.48) * 0.60 * scale;
    const ty = by + 0.18 * scale;
    const tz = bz + Math.sin(ang + 0.48) * 0.60 * scale;
    kit.s.taper(bx, by, bz, tx, ty, tz, 0.028 * scale, 0.014 * scale, inkBranch, { seg: 4, noFooting: true });

    const blossomPts: [number, number, number][] = [
      [(sx + bx) * 0.52, (startY + by) * 0.52 + 0.05 * scale, (sz + bz) * 0.52],
      [bx, by + 0.05 * scale, bz],
      [tx, ty + 0.05 * scale, tz],
      [bx + Math.cos(ang - 0.55) * 0.28 * scale, by + 0.10 * scale, bz + Math.sin(ang - 0.55) * 0.28 * scale],
      [(bx + tx) * 0.5, (by + ty) * 0.5 + 0.08 * scale, (bz + tz) * 0.5],
    ];
    for (let k = 0; k < blossomPts.length; k++) {
      const [px, py, pz] = blossomPts[k];
      for (let m = 0; m < 3; m++) {
        const ox = (rand() - 0.5) * 0.22 * scale;
        const oy = (rand() - 0.3) * 0.13 * scale;
        const oz = (rand() - 0.5) * 0.22 * scale;
        const col: ColorLike = (k + m) % 3 === 0 ? SONG.vermilionBright : (k + m) % 3 === 1 ? SONG.vermilion : SONG.vermilionSoft;
        kit.f.ball((0.085 + rand() * 0.055) * scale, px + ox, py + oy, pz + oz, col, {
          scale: [1.18, 0.68, 1.12],
          detail: 0,
          sway: 0.65,
          swayHeight: h + 0.8,
          noFooting: true,
        });
      }
    }
  }
}

/** Graceful segmented celadon-ink bamboo cluster (`水墨修竹`): slender swaying culms with crisp
 * node rings & airy drooping upper leaf sprays (clean calligraphy look, ZERO jagged clutter!). */
export function songBambooCluster(kit: Kit, seed: number, stalks = 5, baseHeight = 4.1): void {
  const rand = mulberry32(seed);
  for (let i = 0; i < stalks; i++) {
    const a = (i / stalks) * Math.PI * 2 + rand() * 0.55;
    const rad = stalks === 1 ? 0 : 0.16 + rand() * 0.44;
    const x0 = Math.cos(a) * rad;
    const z0 = Math.sin(a) * rad;
    const h = baseHeight * (0.78 + rand() * 0.38);
    const leanX = Math.cos(a + 0.25) * (0.14 + rand() * 0.26);
    const leanZ = Math.sin(a + 0.25) * (0.14 + rand() * 0.26);
    const stalkCol = i % 2 === 0 ? INK_PALETTE.bambooMid : INK_PALETTE.bambooLight;

    const segs = 4;
    let px = x0, py = -0.35, pz = z0;
    for (let k = 1; k <= segs; k++) {
      const t = k / segs;
      const nx = x0 + leanX * t * t;
      const ny = h * t;
      const nz = z0 + leanZ * t * t;
      const r0 = 0.052 * (1 - (t - 0.25) * 0.35);
      const r1 = 0.052 * (1 - t * 0.40);
      kit.f.taper(px, py, pz, nx, ny, nz, r0, r1, stalkCol, {
        seg: 6,
        sway: 0.55,
        swayHeight: h,
        noFooting: true,
      });
      // Delicate dark bamboo node collar
      kit.f.cyl(r1 * 1.24, 0.032, nx, ny - 0.016, nz, INK_PALETTE.bambooDark, {
        seg: 6,
        sway: 0.55,
        swayHeight: h,
        noFooting: true,
      });

      // Refined airy ink-bamboo leaf sprays ONLY on top two nodes (graceful drooping silhouette!)
      if (k >= 3) {
        const fans = k === segs ? 4 : 2;
        for (let lf = 0; lf < fans; lf++) {
          const la = a + lf * 1.65 + k * 0.9 + rand() * 0.4;
          const leafCol = (lf + k) % 2 === 0 ? INK_PALETTE.bambooDark : INK_PALETTE.bambooMid;
          kit.f.ball(0.16 + rand() * 0.06, nx + Math.cos(la) * 0.24, ny - 0.02, nz + Math.sin(la) * 0.24, leafCol, {
            scale: [1.65, 0.26, 0.62],
            rot: [0.22, la, 0.14],
            detail: 0,
            sway: 0.85,
            swayHeight: h,
            noFooting: true,
          });
        }
      }
      px = nx; py = ny; pz = nz;
    }
  }
}

/** Layered sculpted sumi-e mountain crag (`太湖石 / 斧劈皴山石`) — sharp ink-wash angular strata
 * with dark charcoal base & pale mist shoulder highlights (replaces v1 round balls!). */
export function songInkCrag(kit: Kit, scale = 1.0, seed = 1, collide = false): void {
  const rand = mulberry32(seed);
  const s = scale;
  const yaw = rand() * Math.PI * 2;
  const k = kit.at(0, 0, 0, yaw);
  // Steep layered chisel-cut sumi-e rock spire (`斧劈皴`)
  k.s.cyl(0.68 * s, 1.05 * s, 0, -0.35 * s, 0, SONG.inkRockDeep, { seg: 6, rTop: 0.34 * s, noFooting: true });
  k.s.cyl(0.46 * s, 0.95 * s, 0.36 * s, -0.30 * s, 0.16 * s, SONG.inkRockMid, {
    seg: 5,
    rTop: 0.16 * s,
    rot: [0.12, 0.4, -0.18],
    noFooting: true,
  });
  k.s.cyl(0.38 * s, 0.62 * s, -0.34 * s, -0.25 * s, -0.18 * s, SONG.inkRockLight, {
    seg: 5,
    rTop: 0.20 * s,
    rot: [-0.10, -0.3, 0.15],
    noFooting: true,
  });
  // Crisp pale-mist top highlight cap
  k.s.box(0.44 * s, 0.10 * s, 0.36 * s, 0.06 * s, 0.72 * s, 0.04 * s, mix(SONG.inkRockLight, SONG.plaster, 0.45), {
    rot: [0.08, 0.25, -0.12],
    noFooting: true,
  });
  if (collide) {
    kit.c.cyl(0.55 * s, 0.85 * s, 0, 0, 0, '#fff', { seg: 6 });
  }
}

/** Walkable timber rooftop sky-catwalk linking two world points `(posA -> posB)` with side curbs! */
export function songSkyCatwalk(ctx: Ctx, posA: Vector3, posB: Vector3, width = 1.02, zoneId?: string): void {
  const mid = posA.clone().add(posB).multiplyScalar(0.5);
  const fwd = posB.clone().sub(posA).normalize();
  const len = posA.distanceTo(posB) + 0.45;
  const zone = zoneId ?? ctx.b.zoneOf(mid).id;
  const k = ctx.b.kit(ctx.b.kitAtPoint(mid, fwd).frame, zone);
  k.s.box(width, 0.11, len, 0, 0, 0, SONG.timberLight, { noFooting: true });
  for (const sx of [-width * 0.44, width * 0.44]) {
    k.s.box(0.08, 0.15, len, sx, 0.08, 0, SONG.timberDark, { noFooting: true });
  }
  // Subtle wooden cross planks
  const planks = Math.max(4, Math.floor(len / 0.42));
  for (let i = 0; i < planks; i++) {
    const pz = -len * 0.46 + (len * 0.92 * i) / (planks - 1);
    k.s.box(width - 0.06, 0.03, 0.18, 0, 0.065, pz, i % 2 ? SONG.timber : SONG.timberLight, { noFooting: true });
  }
  const hw = width * 0.52;
  addWalkableQuad(ctx, k.p(-hw, 0.08, -len * 0.5), k.p(hw, 0.08, -len * 0.5), k.p(hw, 0.08, len * 0.5), k.p(-hw, 0.08, len * 0.5));
}
