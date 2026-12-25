import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { dir, DISTRICTS, PLANET_RADIUS, SEA_RADIUS } from '../src/chapter/data';
import { advanceOnSphere, parallelTransport, sphereOrientation, sphereTangent } from '../src/sphere';
import { terrainHeight } from '../src/world/terrain';

test('PLANET_RADIUS, SEA_RADIUS and dir() produce unit spherical directions', () => {
  assert.equal(PLANET_RADIUS, 19);
  assert.equal(SEA_RADIUS, 18.42);
  assert.ok(Math.abs(dir(90, 0).y - 1) < 1e-6);
  assert.ok(Math.abs(dir(0, 0).z - 1) < 1e-6);
  for (const d of DISTRICTS) {
    const v = dir(d.lat, d.lon);
    assert.ok(Math.abs(v.length() - 1) < 1e-6, `district ${d.id} dir should be unit length`);
  }
});

test('sphereTangent and parallelTransport preserve orthonormal frames', () => {
  for (const n of [new Vector3(0, 1, 0), new Vector3(0, -1, 0), dir(0, 0), dir(28, -42)]) {
    const t = sphereTangent(n);
    assert.ok(Math.abs(t.length() - 1) < 1e-6);
    assert.ok(Math.abs(t.dot(n)) < 1e-6);
  }
  const from = dir(0, 0);
  const to = dir(26, 44);
  const transported = parallelTransport(sphereTangent(from, new Vector3(1, 0, 0)), from, to);
  assert.ok(Math.abs(transported.length() - 1) < 1e-6);
  assert.ok(Math.abs(transported.dot(to)) < 1e-6);
});

test('advanceOnSphere and sphereOrientation preserve exact great-circle step', () => {
  const n = dir(0, 0);
  const fwd = sphereTangent(n);
  const step = advanceOnSphere(n, fwd, fwd, 3.0, PLANET_RADIUS);
  const angle = Math.acos(Math.min(1, Math.max(-1, n.dot(step.normal))));
  assert.ok(Math.abs(angle * PLANET_RADIUS - 3.0) < 1e-5);
  const q = sphereOrientation(step.normal, step.forward);
  assert.ok(new Vector3(0, 1, 0).applyQuaternion(q).distanceTo(step.normal) < 1e-5);
});

test('terrainHeight keeps inland city districts dry and coastal cove shallow/wadeable', () => {
  for (const d of DISTRICTS) {
    if (d.id === 'coast') continue;
    const h = terrainHeight(dir(d.lat, d.lon));
    assert.ok(Number.isFinite(h) && h > SEA_RADIUS, `district ${d.id} should be dry above sea (got ${h})`);
  }
  const cove = terrainHeight(dir(-36, -14));
  assert.ok(cove < SEA_RADIUS + 0.15 && cove >= SEA_RADIUS - 0.35, `coastal cove should be shallow & non-trapping (got ${cove})`);
});
