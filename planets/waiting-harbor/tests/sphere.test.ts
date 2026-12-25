import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { dir, DISTRICTS, PLANET_RADIUS, SEA_RADIUS, SPAWN } from '../src/chapter/data';
import { advanceOnSphere, parallelTransport, sphereOrientation, sphereTangent } from '../src/sphere';
import { terrainHeight } from '../src/world/terrain';

test('PLANET_RADIUS, SEA_RADIUS and dir() produce unit spherical directions', () => {
  assert.equal(PLANET_RADIUS, 18);
  assert.equal(SEA_RADIUS, 17.44);
  const northPole = dir(90, 0);
  assert.ok(Math.abs(northPole.y - 1) < 1e-6);
  const eq = dir(0, 0);
  assert.ok(Math.abs(eq.z - 1) < 1e-6);
  const east = dir(0, 90);
  assert.ok(Math.abs(east.x - 1) < 1e-6);
  for (const d of DISTRICTS) {
    const v = dir(d.lat, d.lon);
    assert.ok(Math.abs(v.length() - 1) < 1e-6, `district ${d.id} dir should be unit length`);
  }
});

test('sphereTangent is orthogonal to normal even at geographic poles', () => {
  for (const n of [new Vector3(0, 1, 0), new Vector3(0, -1, 0), dir(SPAWN.lat, SPAWN.lon), dir(36, 6)]) {
    const t = sphereTangent(n);
    assert.ok(Math.abs(t.length() - 1) < 1e-6);
    assert.ok(Math.abs(t.dot(n)) < 1e-6);
  }
});

test('parallelTransport preserves unit tangent length and orthogonality across great circles', () => {
  const from = dir(-2.5, -7.5);
  const to = dir(36, 6);
  const heading = sphereTangent(from, new Vector3(1, 0, 0));
  const transported = parallelTransport(heading, from, to);
  assert.ok(Math.abs(transported.length() - 1) < 1e-6);
  assert.ok(Math.abs(transported.dot(to)) < 1e-6);

  // Antipodal fallback should also return a valid unit tangent
  const anti = parallelTransport(heading, from, from.clone().negate());
  assert.ok(Math.abs(anti.length() - 1) < 1e-6);
  assert.ok(Math.abs(anti.dot(from.clone().negate())) < 1e-6);
});

test('advanceOnSphere and sphereOrientation preserve orthonormal frame', () => {
  const n = dir(15, 4);
  const fwd = sphereTangent(n);
  const step = advanceOnSphere(n, fwd, fwd, 3.0, PLANET_RADIUS);
  assert.ok(Math.abs(step.normal.length() - 1) < 1e-6);
  assert.ok(Math.abs(step.normal.dot(step.forward)) < 1e-6);
  const angle = Math.acos(Math.min(1, Math.max(-1, n.dot(step.normal))));
  assert.ok(Math.abs(angle * PLANET_RADIUS - 3.0) < 1e-5);

  const q = sphereOrientation(step.normal, step.forward);
  const up = new Vector3(0, 1, 0).applyQuaternion(q);
  const face = new Vector3(0, 0, 1).applyQuaternion(q);
  assert.ok(up.distanceTo(step.normal) < 1e-5);
  assert.ok(face.distanceTo(step.forward) < 1e-5);
});

test('terrainHeight carves harbor cove below sea level while keeping spawn and districts dry', () => {
  const coveDepth = terrainHeight(dir(-16, -16));
  assert.ok(coveDepth < SEA_RADIUS, `expected cove water below SEA_RADIUS (${SEA_RADIUS}), got ${coveDepth}`);

  const spawnH = terrainHeight(dir(SPAWN.lat, SPAWN.lon));
  assert.ok(spawnH > SEA_RADIUS + 0.1, `expected spawn dry above sea level, got ${spawnH}`);

  const clockH = terrainHeight(dir(36, 6));
  assert.ok(clockH > PLANET_RADIUS + 0.7, `expected clocktower summit elevated, got ${clockH}`);

  for (const d of DISTRICTS) {
    const h = terrainHeight(dir(d.lat, d.lon));
    assert.ok(Number.isFinite(h) && h > SEA_RADIUS, `district ${d.id} should be finite and above sea level (got ${h})`);
  }
});
