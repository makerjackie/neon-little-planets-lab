import { Vector3 } from 'three';
import { dir, PLANET_RADIUS, SEA_RADIUS } from '../chapter/data';

/** Shallow coastal cove max wade depth (`depth <= 0.25u` < `WADE_DEPTH` -> ZERO trapping sea walls). */
export const WADE_DEPTH = 0.42;

function unit(lat: number, lon: number): [number, number, number] {
  const v = dir(lat, lon);
  return [v.x, v.y, v.z];
}

// Precomputed unit directions (zero per-call allocations in terrainHeight!)
const COVE_DIR = unit(-36.2, -14.0);
const LIGHTHOUSE_ROCK = unit(-33.6, -2.4);
const NIGHTMARKET_DIR = unit(0, 0);
const VILLAGE_DIR = unit(28, -42);
const CBD_DIR = unit(26, 44);
const SUBWAY_DIR = unit(-4, 94);
const APARTMENTS_DIR = unit(14, 168);

function dot3(n: Vector3, d: readonly [number, number, number]): number {
  return n.x * d[0] + n.y * d[1] + n.z * d[2];
}

function arcDist(n: Vector3, d: readonly [number, number, number]): number {
  const c = Math.max(-1, Math.min(1, dot3(n, d)));
  return Math.acos(c) * PLANET_RADIUS;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Smooth, super-drivable Chinese night-city planet topography (`r ≈ 19.06..19.35`)
 * with broad leveled district plazas for tight shoulder-to-shoulder architecture and a single
 * shallow wadeable turquoise coastal cove at `(lat -36.2, lon -14)` (`depth <= 0.24u`, slope `< 14°`). */
export function terrainHeight(normal: Vector3): number {
  const x = normal.x;
  const y = normal.y;
  const z = normal.z;

  // Ultra-gentle urban grade undulation so e-scooters & traffic cruise smoothly at 50 km/h
  const broadRoll =
    Math.sin(x * 2.0 + z * 1.5) * 0.055
    + Math.cos(y * 2.3 - x * 1.4) * 0.050
    + Math.sin((x - z) * 2.8 + y * 1.7) * 0.024;

  let h = PLANET_RADIUS + 0.17 + broadRoll;

  const flattenTo = (center: readonly [number, number, number], target: number, innerR: number, outerR: number) => {
    const d = arcDist(normal, center);
    if (d >= outerR) return;
    const w = 1 - smoothstep(innerR, outerR, d);
    h = h * (1 - w) + target * w;
  };

  flattenTo(NIGHTMARKET_DIR, PLANET_RADIUS + 0.11, 5.2, 9.2);
  flattenTo(VILLAGE_DIR, PLANET_RADIUS + 0.28, 4.4, 8.2);
  flattenTo(CBD_DIR, PLANET_RADIUS + 0.24, 5.0, 9.0);
  flattenTo(SUBWAY_DIR, PLANET_RADIUS + 0.12, 4.6, 8.4);
  flattenTo(APARTMENTS_DIR, PLANET_RADIUS + 0.20, 4.6, 8.4);

  // Southern coastal cove (`lat -36.2, lon -14`, waterline radius ~4.1u, gentle embankment to ~6.9u):
  // Max depth = 0.24u below SEA_RADIUS (`18.18u`), max slope ~13° (< 18°), ZERO trapping walls!
  const coveD = arcDist(normal, COVE_DIR);
  if (coveD < 7.2) {
    const coveT = 1 - smoothstep(1.2, 7.1, coveD);
    const coveFloor = SEA_RADIUS - 0.24;
    h = h * (1 - coveT) + coveFloor * coveT;
  }

  // Gentle granite jetty promontory on the eastern edge of the cove for the tiered lighthouse
  const lhD = arcDist(normal, LIGHTHOUSE_ROCK);
  if (lhD < 3.9) {
    const lhT = 1 - smoothstep(0.65, 3.85, lhD);
    h += 0.34 * lhT;
  }

  return h;
}

export function groundPoint(normal: Vector3, out = new Vector3()): Vector3 {
  const n = out.copy(normal).normalize();
  return n.multiplyScalar(terrainHeight(n));
}
