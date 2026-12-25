import { Matrix4, Vector3 } from 'three';
import { dir, PLANET_RADIUS } from '../chapter/data';
import { sphereOrientation, sphereTangent } from '../sphere';

export const DEG = Math.PI / 180;
export const UNIT_PER_DEG = PLANET_RADIUS * DEG;

const POLE = new Vector3(0, 1, 0);

export function northAt(normal: Vector3): Vector3 {
  return sphereTangent(normal, POLE);
}
export function eastAt(normal: Vector3): Vector3 {
  return new Vector3().crossVectors(northAt(normal), normal).normalize();
}

export function latLon(position: Vector3): { lat: number; lon: number } {
  const n = position.clone().normalize();
  return { lat: Math.asin(Math.max(-1, Math.min(1, n.y))) / DEG, lon: Math.atan2(n.x, n.z) / DEG };
}

export function offsetDir(center: Vector3, east: number, north: number): Vector3 {
  const e = eastAt(center), n = northAt(center);
  const angle = Math.hypot(east, north) / PLANET_RADIUS;
  if (angle < 1e-9) return center.clone();
  const tangent = e.multiplyScalar(east / (angle * PLANET_RADIUS)).addScaledVector(n, north / (angle * PLANET_RADIUS));
  return center.clone().multiplyScalar(Math.cos(angle)).addScaledVector(tangent, Math.sin(angle)).normalize();
}

export function headingFromBearing(normal: Vector3, bearing: number): Vector3 {
  return northAt(normal).multiplyScalar(Math.cos(bearing)).addScaledVector(eastAt(normal), Math.sin(bearing)).normalize();
}

export function bearingTo(from: Vector3, to: Vector3): number {
  const f = from.clone().normalize();
  const d = sphereTangent(f, to.clone().sub(f.clone().multiplyScalar(to.dot(f))));
  return Math.atan2(d.dot(eastAt(f)), d.dot(northAt(f)));
}

export function arcDistance(a: Vector3, b: Vector3): number {
  return Math.acos(Math.max(-1, Math.min(1, a.clone().normalize().dot(b.clone().normalize())))) * PLANET_RADIUS;
}

export interface Frame {
  origin: Vector3;
  up: Vector3;
  forward: Vector3;
  matrix: Matrix4;
}

export function makeFrame(origin: Vector3, forward: Vector3): Frame {
  const up = origin.clone().normalize();
  const f = sphereTangent(up, forward);
  const matrix = new Matrix4().makeRotationFromQuaternion(sphereOrientation(up, f)).setPosition(origin);
  return { origin: origin.clone(), up, forward: f, matrix };
}

export function frameAtBearing(origin: Vector3, bearing: number): Frame {
  const up = origin.clone().normalize();
  return makeFrame(origin, headingFromBearing(up, bearing));
}

export function toWorld(frame: Frame, x: number, y: number, z: number): Vector3 {
  return new Vector3(x, y, z).applyMatrix4(frame.matrix);
}

export function at(lat: number, lon: number): Vector3 { return dir(lat, lon); }
