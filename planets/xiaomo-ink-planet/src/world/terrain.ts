import { Vector3 } from 'three';
import { dir, PLANET_RADIUS, SEA_RADIUS } from '../chapter/data';

/** Deterministic zero-trap spherical height field for 《小墨 · 水墨屋顶猫星球》.
 * Every district sits on a sculpted Song-Ming courtyard terrace; the single shallow
 * Ink Koi Pond (`koipond`) dips smoothly to <= 0.25u below SEA_RADIUS with gentle
 * < 16° banks and ZERO traps or sea walls. */

export const WADE_DEPTH = 0.34;

// Primary district landform centers (locked to `src/chapter/data.ts`)
export const COURTYARD_DIR = dir(0, 0);
export const BAMBOO_DIR = dir(14, 46);
export const KOIPOND_DIR = dir(-18, 24);
export const PLUMLANE_DIR = dir(10, -46);
export const BRUSHRIDGE_DIR = dir(16, 148);
export const MOONPAVILION_DIR = dir(42, 6);

// Twin rocky sumi-e peaks framing the Colossal Bamboo Calligraphy Brush Sky-Bridge
export const BRUSH_PEAK_SE = dir(8.5, 132.5);
export const BRUSH_PEAK_NW = dir(23.5, 163.5);

// Layered circum-planet terraced ink-wash hilltops so the 360° town drapes naturally over hills
const HILL_EAST = dir(2, 92);
const HILL_WEST = dir(5, -96);
const HILL_NORTH_CAP = dir(70, 12);
const HILL_SOUTH_MIST = dir(-52, -20);
const HILL_FAR_SW = dir(-16, -142);
const HILL_NORTH_BACK = dir(48, 152);
const HILL_MID_EAST = dir(26, 26);
const HILL_MID_WEST = dir(24, -22);

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function arcDist(n: Vector3, center: Vector3): number {
  const d = n.x * center.x + n.y * center.y + n.z * center.z;
  return Math.acos(d > 1 ? 1 : d < -1 ? -1 : d) * PLANET_RADIUS;
}

function plateau(dist: number, flatRadius: number, outerRadius: number): number {
  return 1 - smoothstep(flatRadius, outerRadius, dist);
}

/** C1-smooth gentle ramp with constant-slope mid-section so Koi Pond banks stay < 16°. */
function gentlePlateau(dist: number, flatRadius: number, outerRadius: number): number {
  const t = Math.min(1, Math.max(0, (dist - flatRadius) / (outerRadius - flatRadius)));
  const s = 0.2;
  const m = 1 / (1 - s);
  let r: number;
  if (t < s) r = (0.5 * m * (t * t)) / s;
  else if (t <= 1 - s) r = 0.5 * m * s + m * (t - s);
  else {
    const u = 1 - t;
    r = 1 - (0.5 * m * (u * u)) / s;
  }
  return 1 - r;
}

/** Analytical terrain radius at unit direction `normal`. */
export function terrainHeight(normal: Vector3): number {
  const nx = normal.x, ny = normal.y, nz = normal.z;

  const dCourt = arcDist(normal, COURTYARD_DIR);
  const dBamboo = arcDist(normal, BAMBOO_DIR);
  const dPond = arcDist(normal, KOIPOND_DIR);
  const dPlum = arcDist(normal, PLUMLANE_DIR);
  const dMoon = arcDist(normal, MOONPAVILION_DIR);
  const dPeakSE = arcDist(normal, BRUSH_PEAK_SE);
  const dPeakNW = arcDist(normal, BRUSH_PEAK_NW);

  const dEast = arcDist(normal, HILL_EAST);
  const dWest = arcDist(normal, HILL_WEST);
  const dNorth = arcDist(normal, HILL_NORTH_CAP);
  const dSouth = arcDist(normal, HILL_SOUTH_MIST);
  const dFarSW = arcDist(normal, HILL_FAR_SW);
  const dNorthBack = arcDist(normal, HILL_NORTH_BACK);
  const dMidE = arcDist(normal, HILL_MID_EAST);
  const dMidW = arcDist(normal, HILL_MID_WEST);

  // Keep courtyard, pavilion terrace, bamboo/plum alleys & koi pond cleanly level
  const flatMask = Math.max(
    plateau(dCourt, 4.6, 6.8),
    plateau(dMoon, 4.8, 6.8),
    plateau(dBamboo, 3.8, 5.8),
    plateau(dPlum, 3.8, 5.8),
    plateau(dPond, 2.4, 6.4),
    plateau(dPeakSE, 2.2, 3.8),
    plateau(dPeakNW, 2.4, 4.0),
  );
  const undulWeight = Math.max(0.05, 1 - flatMask * 0.94);

  const undulation =
    (0.095 * Math.sin(nx * 4.4 + nz * 3.3) * Math.cos(ny * 3.9) +
      0.045 * Math.sin(nx * 9.5 - ny * 7.1 + nz * 5.7)) *
    undulWeight;

  // Solid base planet sits comfortably dry above SEA_RADIUS (17.44) everywhere outside Koi Pond
  let h = PLANET_RADIUS + 0.08 + undulation;

  // 1. Central Song-Ming Courtyard Terrace (`courtyard`, lat 0, lon 0)
  h += 0.24 * plateau(dCourt, 4.8, 8.8);

  // 2. Summit Moon-Viewing Pavilion & Wide Open Moon Terrace (`moonpavilion`, lat 42, lon 6)
  // Broad flat crown (`flatRadius = 4.9`) supports BOTH rear pavilion AND open north moon terrace!
  h += 2.10 * plateau(dMoon, 4.9, 11.4);

  // 3. Bamboo Grove Courtyard Terrace (`bamboo`, lat 14, lon 46)
  h += 0.66 * plateau(dBamboo, 3.8, 10.6);

  // 4. Plum Blossom Eaves & Alley Terrace (`plumlane`, lat 10, lon -46)
  h += 0.78 * plateau(dPlum, 4.0, 9.4);

  // 5. Twin Sumi-e Mountain Peaks flanking the Colossal Calligraphy Brush Sky-Bridge (`brushridge`)
  h += 1.56 * plateau(dPeakSE, 2.2, 6.4);
  h += 1.72 * plateau(dPeakNW, 2.5, 6.8);

  // 6. Terraced hillside shoulders framing the northern ascent & circum-planet water town
  h += 0.74 * plateau(dMidE, 2.2, 6.2);
  h += 0.78 * plateau(dMidW, 2.2, 6.2);
  h += 0.56 * plateau(dEast, 2.8, 8.6);
  h += 0.64 * plateau(dWest, 2.8, 8.6);
  h += 0.72 * plateau(dNorth, 3.4, 9.6);
  h += 0.48 * plateau(dSouth, 3.4, 9.8);
  h += 0.54 * plateau(dFarSW, 2.8, 9.0);
  h += 0.68 * plateau(dNorthBack, 3.0, 9.2);

  // 7. Shallow Wadeable Ink Koi Pond (`koipond`, lat -18, lon 24, radius ~5.2u)
  // Max depth <= 0.24u below SEA_RADIUS (17.44), bank slope < 15°, ZERO traps!
  const pondBlend = gentlePlateau(dPond, 0.90, 7.25);
  if (pondBlend > 0) {
    const pebbleRipple = 0.007 * Math.sin(nx * 14.0 + nz * 12.0);
    const targetFloor = SEA_RADIUS - 0.23 + pebbleRipple;
    if (h > targetFloor) {
      h = h * (1 - pondBlend) + targetFloor * pondBlend;
    }
  }

  return h;
}

/** World-space point resting on the analytical terrain at `normal`. */
export function groundPoint(normal: Vector3, lift = 0): Vector3 {
  const u = normal.clone().normalize();
  return u.multiplyScalar(terrainHeight(u) + lift);
}

/** Positive depth below `SEA_RADIUS` (0 on dry land). */
export function seaDepthField(normal: Vector3): number {
  return Math.max(0, SEA_RADIUS - terrainHeight(normal));
}

/** True when `normal` sits at or above pond water level. */
export function isLandDirection(normal: Vector3): boolean {
  return terrainHeight(normal) >= SEA_RADIUS;
}

/** True when `normal` lies within the shallow Ink Koi Pond. */
export function isCoveWater(normal: Vector3): boolean {
  return terrainHeight(normal) < SEA_RADIUS;
}
