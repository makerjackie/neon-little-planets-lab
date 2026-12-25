import { Vector3 } from 'three';
import { DISTRICTS, PLANET_RADIUS, SEA_RADIUS, dir, type DistrictId, type InteractId, type NpcId } from '../chapter/data';
import type { SurfaceAnchor, WorldAnchors } from '../contracts';
import type { CollisionWorld } from '../physics';
import { sphereTangent } from '../sphere';

/** Planet overview helpers: district focus targets, label placement & safe landing probes. */

export type PlaceFocusSpec =
  | { kind: 'spawn' }
  | { kind: 'interact'; id: InteractId }
  | { kind: 'npc'; id: NpcId }
  | { kind: 'point'; lat: number; lon: number; faceLat: number; faceLon: number };

export const PLACE_FOCUS: Record<DistrictId, PlaceFocusSpec> = {
  pier: { kind: 'spawn' },
  lighthouse: { kind: 'interact', id: 'lighthouse_shutter' },
  town: { kind: 'npc', id: 'passenger' },
  clocktower: { kind: 'interact', id: 'clock_brake' },
  pines: { kind: 'interact', id: 'bench_wait' },
  backvillage: { kind: 'point', lat: 9.5, lon: 145.0, faceLat: -4.0, faceLon: 151.0 },
};

export function focusAnchor(anchors: WorldAnchors, district: DistrictId, probe?: StandProbe): SurfaceAnchor {
  const focus = PLACE_FOCUS[district];
  if (focus.kind === 'spawn') return anchors.spawn;
  if (focus.kind === 'interact') return anchors.interacts[focus.id];
  if (focus.kind === 'npc') return anchors.npcs[focus.id];
  const normal = dir(focus.lat, focus.lon);
  const radius = probe ? probe.sampleRadius(normal) : PLANET_RADIUS;
  const position = normal.clone().multiplyScalar(Number.isFinite(radius) && radius > 0 ? radius : PLANET_RADIUS);
  const forward = sphereTangent(normal, dir(focus.faceLat, focus.faceLon).sub(normal));
  return { position, normal, forward };
}

export function labelNormal(anchors: WorldAnchors, district: DistrictId): Vector3 {
  const def = DISTRICTS.find(item => item.id === district)!;
  return dir(def.lat, def.lon).lerp(focusAnchor(anchors, district).normal, 0.5).normalize();
}

export function labelFade(normal: Vector3, cameraPosition: Vector3): number {
  const facing = normal.dot(cameraPosition.clone().normalize());
  const t = Math.min(1, Math.max(0, (facing - 0.18) / 0.22));
  return t * t * (3 - 2 * t);
}

export interface StandProbe {
  collision: CollisionWorld;
  sampleRadius(normal: Vector3): number;
  isWater(point: Vector3): boolean;
}

const PLAYER_HEIGHT = 1.155;
const PLAYER_RADIUS = PLAYER_HEIGHT * 0.2;

export function standAt(probe: StandProbe, normal: Vector3): Vector3 | null {
  const up = normal.clone().normalize();
  const ground = probe.sampleRadius(up);
  if (!Number.isFinite(ground) || ground <= 0) return null;
  const support = probe.collision.supportAt(up.clone().multiplyScalar(Math.max(ground, SEA_RADIUS) + 8), up, 14);
  if (!support) return null;
  if (Math.abs(support.normal.dot(up)) < 0.82) return null;
  // Allow elevated wooden piers / harbor terraces above sea level while strictly rejecting building roofs
  if (support.point.length() > Math.max(ground, SEA_RADIUS) + 1.15) return null;
  const at = support.point.clone().addScaledVector(up, 0.025);
  if (probe.isWater(at.clone().addScaledVector(up, 0.05))) return null;
  if (probe.collision.penetration(at, up, PLAYER_HEIGHT, PLAYER_RADIUS) > 0.025) return null;
  return at;
}

export function clearance(probe: StandProbe, at: Vector3): number {
  const up = at.clone().normalize();
  let best = 0;
  for (const radius of [0.3, 0.45, 0.65, 0.9]) {
    if (probe.collision.penetration(at.clone().addScaledVector(up, 0.06), up, PLAYER_HEIGHT, radius) > 0.005) break;
    best = radius;
  }
  return best;
}

export function stepAcross(normal: Vector3, direction: Vector3, distance: number, radius: number): Vector3 {
  const axis = new Vector3().crossVectors(normal, direction).normalize();
  if (axis.lengthSq() < 1e-8) return normal.clone();
  return normal.clone().applyAxisAngle(axis, distance / radius).normalize();
}

export interface Arrival { position: Vector3; forward: Vector3 }

export function nearestStand(probe: StandProbe, normal: Vector3, radius: number, search = 2.4): Vector3 | null {
  const up = normal.clone().normalize();
  const here = standAt(probe, up);
  if (here && clearance(probe, here) >= 0.3) return here;
  const tangent = sphereTangent(up);
  for (let distance = 0.4; distance <= search + 1e-6; distance += 0.4) {
    for (let k = 0; k < 12; k++) {
      const direction = tangent.clone().applyAxisAngle(up, (k / 12) * Math.PI * 2);
      const at = standAt(probe, stepAcross(up, direction, distance, radius));
      if (at && clearance(probe, at) >= 0.3) return at;
    }
  }
  return null;
}

function cameraClearAt(probe: StandProbe, at: Vector3, normal: Vector3, forward: Vector3): boolean {
  const head = at.clone().addScaledVector(normal, 0.95);
  const eye = at.clone().addScaledVector(forward, -4.3).addScaledVector(normal, 2.0);
  return probe.collision.hasLineOfSight(head, eye, 0.14)
    && probe.collision.penetration(eye.clone().addScaledVector(normal, -0.55), normal, 1.1, 0.7) < 1e-2;
}

export function placeArrival(probe: StandProbe, anchors: WorldAnchors, district: DistrictId, radius: number): Arrival | null {
  if (district === 'pier') {
    const pos = anchors.spawn.position.clone().addScaledVector(anchors.spawn.normal, 0.04);
    return { position: pos, forward: sphereTangent(anchors.spawn.normal, anchors.spawn.forward) };
  }

  const focus = focusAnchor(anchors, district, probe);
  const up = focus.normal.clone().normalize();
  const facing = sphereTangent(up, focus.forward);
  const look = focus.position.clone().addScaledVector(up, 0.8);
  const order = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6];
  const distances = district === 'backvillage'
    ? [1.8, 2.4, 3.1, 3.8, 4.6, 1.2]
    : [1.9, 2.5, 3.2, 4.0, 5.0, 6.2];

  let seesFeature: Arrival | null = null;
  let fallback: Arrival | null = null;

  for (const distance of distances) {
    for (const step of order) {
      const direction = facing.clone().applyAxisAngle(up, (step * Math.PI) / 6);
      const at = standAt(probe, stepAcross(up, direction, distance, radius));
      if (!at || clearance(probe, at) < 0.4) continue;
      const normal = at.clone().normalize();
      const forward = district === 'backvillage'
        ? sphereTangent(normal, facing)
        : sphereTangent(normal, focus.position.clone().sub(at));
      const arrival = { position: at, forward };
      fallback ??= arrival;
      const head = at.clone().addScaledVector(normal, 1.0);
      if (district !== 'backvillage' && !probe.collision.hasLineOfSight(head, look, 0.25)) continue;
      seesFeature ??= arrival;
      if (cameraClearAt(probe, at, normal, forward)) return arrival;
    }
  }

  if (seesFeature) return seesFeature;
  if (fallback) return fallback;

  // Guaranteed safe fallback near the district focus so arrival NEVER drops back to pier
  const safe = nearestStand(probe, up, radius, 3.6);
  if (safe) {
    const n = safe.clone().normalize();
    return { position: safe, forward: sphereTangent(n, facing) };
  }
  return {
    position: focus.position.clone().addScaledVector(up, 0.04),
    forward: facing,
  };
}

export interface OverviewGate {
  phase: 'title' | 'arrival' | 'playing';
  storyPhase: string;
  blocked: boolean;
  cinematic: boolean;
  busy: boolean;
  ending: boolean;
}
export type OverviewRefusal = 'notYet' | 'busy' | 'ending';

export function overviewRefusal(gate: OverviewGate): OverviewRefusal | null {
  if (gate.phase !== 'playing') return 'notYet';
  if (gate.ending) return 'ending';
  if (gate.blocked || gate.cinematic || gate.busy) return 'busy';
  return null;
}
