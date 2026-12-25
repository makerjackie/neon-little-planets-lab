import { Vector3 } from 'three';
import { dir, PLANET_RADIUS, SEA_RADIUS } from '../chapter/data';

/** Deterministic spherical height field for 《给大人的小星球 · 等风港》 (Waiting Harbor).
 * Carves the dramatic horseshoe harbor cove, outer bay mouth, backside tidepool cove,
 * and sculpts the rocky lighthouse headland, astronomical clocktower summit plateau,
 * terraced town amphitheater, starflower pine bluffs, and circum-planet coastal hills. */

export const WADE_DEPTH = 0.38;

// Primary hero landforms
const COVE_MAIN = dir(-13.0, -11.8);
const COVE_WEST_MOUTH = dir(-18.5, -26.0);
const COVE_SOUTH_BAY = dir(-32.0, -30.0);
const COVE_EAST_INNER = dir(-14.2, 3.2);
const COVE_BACK_TIDEPOOL = dir(-16.0, 155.0);

const LIGHTHOUSE_HEADLAND = dir(5.0, -28.0);
const CLOCK_SUMMIT = dir(36.0, 6.0);
const TOWN_TERRACE = dir(14.0, 4.0);
const PINE_BLUFF_EAST = dir(-8.0, 20.0);
const PINE_BLUFF_WEST = dir(16.0, -42.0);

// Circum-planet rolling coastal relief so the whole globe has organic silhouette
const BACK_VILLAGE_PLATEAU = dir(10.0, 145.0);
const EAST_SLOPE_RIDGE = dir(12.0, 65.0);
const WEST_CLIFF_RIDGE = dir(18.0, -82.0);
const NORTH_CAP_DOME = dir(68.0, 0.0);
const FAR_BACK_HILLS = dir(-12.0, -138.0);
const SOUTH_WATCH_RIDGE = dir(-48.0, 38.0);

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

/** C1-smooth gentle ramp with constant-slope mid-section (max slope ~1.22x vs 1.5x for smoothstep)
 * so wadeable pond beaches rise evenly onto dry grass with < 20° bank angles. */
function gentlePlateau(dist: number, flatRadius: number, outerRadius: number): number {
  const t = Math.min(1, Math.max(0, (dist - flatRadius) / (outerRadius - flatRadius)));
  const s = 0.2;
  const m = 1 / (1 - s);
  let r: number;
  if (t < s) r = 0.5 * m * (t * t) / s;
  else if (t <= 1 - s) r = 0.5 * m * s + m * (t - s);
  else {
    const u = 1 - t;
    r = 1 - 0.5 * m * (u * u) / s;
  }
  return 1 - r;
}

/** Analytical terrain radius at unit direction `normal`. */
export function terrainHeight(normal: Vector3): number {
  const nx = normal.x, ny = normal.y, nz = normal.z;

  // Distances to key sculpted features
  const dClock = arcDist(normal, CLOCK_SUMMIT);
  const dLight = arcDist(normal, LIGHTHOUSE_HEADLAND);
  const dTown = arcDist(normal, TOWN_TERRACE);
  const dPineE = arcDist(normal, PINE_BLUFF_EAST);
  const dPineW = arcDist(normal, PINE_BLUFF_WEST);
  const dBack = arcDist(normal, BACK_VILLAGE_PLATEAU);
  const dEast = arcDist(normal, EAST_SLOPE_RIDGE);
  const dWest = arcDist(normal, WEST_CLIFF_RIDGE);
  const dNorth = arcDist(normal, NORTH_CAP_DOME);
  const dFarBack = arcDist(normal, FAR_BACK_HILLS);
  const dSouth = arcDist(normal, SOUTH_WATCH_RIDGE);

  const dCoveMain = arcDist(normal, COVE_MAIN);
  const dCoveWest = arcDist(normal, COVE_WEST_MOUTH);
  const dCoveSouth = arcDist(normal, COVE_SOUTH_BAY);
  const dCoveEast = arcDist(normal, COVE_EAST_INNER);
  const dCoveBack = arcDist(normal, COVE_BACK_TIDEPOOL);

  // Damp micro-undulation on architectural summit plateaus & shallow wadeable pool rims
  const clockFlat = plateau(dClock, 3.2, 4.8);
  const lightFlat = plateau(dLight, 1.4, 2.8);
  const poolQuiet = Math.max(plateau(dCoveEast, 1.6, 5.2), plateau(dCoveBack, 1.6, 5.5));
  const undulWeight = Math.max(0.08, (1 - clockFlat * 0.92) * (1 - lightFlat * 0.85) * (1 - poolQuiet * 0.78));

  const undulation =
    (0.14 * Math.sin(nx * 4.4 + nz * 3.3) * Math.cos(ny * 3.9) +
      0.065 * Math.sin(nx * 9.8 - ny * 7.1 + nz * 6.2) +
      0.035 * Math.cos(nx * 15.2 + ny * 12.6 - nz * 11.4)) *
    undulWeight;

  let h = PLANET_RADIUS + undulation;

  // Grand Astronomical Clocktower Summit Plateau (+2.15, flat top r0 = 3.4)
  // Blended cleanly over Harbor Town Amphitheater (+0.70) so the summit crown stays level & highest
  const clockLift = 2.15 * plateau(dClock, 3.4, 8.8);
  const townLift = 0.72 * plateau(dTown, 2.5, 7.6) * (1 - plateau(dClock, 3.3, 6.2));
  h += clockLift + townLift;

  // Dramatic Rocky Lighthouse Headland (+1.25 overlooking the cove mouth)
  h += 1.25 * plateau(dLight, 1.55, 4.25);

  // Starflower Pine Bluffs (east & west framing silhouettes)
  h += 0.78 * plateau(dPineE, 1.5, 6.2);
  h += 1.10 * plateau(dPineW, 1.7, 6.2);

  // Circum-planet rolling coastal hills & plateaus
  h += 0.56 * plateau(dBack, 3.4, 9.8);
  h += 0.78 * plateau(dEast, 2.2, 8.2);
  h += 0.92 * plateau(dWest, 2.0, 7.8);
  h += 0.74 * plateau(dNorth, 3.2, 9.6);
  h += 0.54 * plateau(dFarBack, 2.6, 8.8);
  h += 0.44 * plateau(dSouth, 2.8, 9.2);

  // Carve the luminous horseshoe harbor cove & open southwest bay mouth
  // (keep main central/western cove deep under moored sailboat & bay mouth, while
  //  shaping the East Cove Pocket & Backside Tidepool into gentle crystal-shallow wadeable pools!)
  const mainCut = 1.92 * plateau(dCoveMain, 1.38, 3.75);
  const westMouthCut = 2.05 * plateau(dCoveWest, 1.75, 4.65);
  const southOpenCut = 1.88 * plateau(dCoveSouth, 3.2, 7.8);
  const harborCut = Math.max(mainCut, westMouthCut, southOpenCut);

  // Softly protect the immediate headland cliff foot from being undercut too far inward
  const headlandGuard = 1 - 0.35 * plateau(dLight, 1.4, 3.0);
  h -= harborCut * headlandGuard;

  // Gently reshape East Cove Pocket (lat -14.2, lon 3.2) into a crystal-shallow wadeable turquoise pool
  // (max depth <= 0.32u below SEA_RADIUS, smooth rim slopes < 22° around the entire shore!)
  const eastPoolBlend = gentlePlateau(dCoveEast, 0.55, 6.15);
  if (eastPoolBlend > 0) {
    const ripple = 0.015 * Math.sin(nx * 14.0 + nz * 11.0);
    const targetEast = SEA_RADIUS - 0.24 + ripple;
    if (h > targetEast) {
      h = h * (1 - eastPoolBlend) + targetEast * eastPoolBlend;
    }
  }

  // Gently reshape Backside Tidepool Pond (lat -16, lon 155) into a crystal-shallow wadeable pool
  // (max depth <= 0.32u below SEA_RADIUS, smooth rim slopes < 21° so walking out is effortless from 360°!)
  const backPoolBlend = gentlePlateau(dCoveBack, 0.55, 5.95);
  if (backPoolBlend > 0) {
    const ripple = 0.016 * Math.cos(nx * 13.0 - nz * 12.0);
    const targetBack = SEA_RADIUS - 0.26 + ripple;
    if (h > targetBack) {
      h = h * (1 - backPoolBlend) + targetBack * backPoolBlend;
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

/** True when `normal` sits at or above sea level. */
export function isLandDirection(normal: Vector3): boolean {
  return terrainHeight(normal) >= SEA_RADIUS;
}

/** True when `normal` falls below sea level inside the harbor cove / open sea. */
export function isCoveWater(normal: Vector3): boolean {
  return terrainHeight(normal) < SEA_RADIUS;
}
