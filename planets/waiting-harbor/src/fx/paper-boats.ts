import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, Group,
  InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry,
  ShaderMaterial, Vector3,
} from 'three';
import { SEA_RADIUS } from '../chapter/data';
import { createToonMaterial } from '../art/toon';
import type { PointLightSpec, World } from '../contracts';
import { advanceOnSphere, parallelTransport, sphereTangent } from '../sphere';
import { fxUniforms, markEffect, mulberry32, overlayBlending } from './shared';

const MAX_BOATS = 12;
const BOAT_LIFETIME = 48.0;
const BOAT_FADE_SECONDS = 1.6;
const BOAT_POP_SECONDS = 0.36;
const BOAT_SURFACE_OFFSET = 0.04;
const BOAT_DRIFT_SPEED = 0.72;
const BOAT_LIGHT_COLOR = new Color('#ffc86b');

/** Sculpted cream-and-gold origami paper boat with a glowing warm lantern-candle heart
 * tucked inside its folded paper peak. Local axes: +Y = up, +Z = bow, +X = starboard. */
function buildFloatingPaperBoatGeometry(): BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];

  const cream = new Color('#fff6de');
  const parchment = new Color('#ebd19e');
  const warmCrease = new Color('#d9b678');
  const goldTrim = new Color('#ffd466');
  const candleGlow = new Color('#fff3b0');

  const tri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    ca: Color,
    cb = ca,
    cc = ca,
  ) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    colors.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
  };

  // Classic crisp folded paper boat proportions scaled for graceful visibility on the cove
  const KB: [number, number, number] = [0, -0.025, 0.25];
  const KS: [number, number, number] = [0, -0.025, -0.25];
  const KR: [number, number, number] = [0.095, -0.045, 0];
  const KL: [number, number, number] = [-0.095, -0.045, 0];

  const PB: [number, number, number] = [0, 0.135, 0.38];
  const PS: [number, number, number] = [0, 0.135, -0.38];
  const GR: [number, number, number] = [0.185, 0.082, 0];
  const GL: [number, number, number] = [-0.185, 0.082, 0];

  const IR: [number, number, number] = [0.125, 0.028, 0];
  const IL: [number, number, number] = [-0.125, 0.028, 0];

  const APEX: [number, number, number] = [0, 0.325, 0];
  const PF: [number, number, number] = [0, 0.042, 0.175];
  const PA: [number, number, number] = [0, 0.042, -0.175];
  const PR: [number, number, number] = [0.086, 0.052, 0];
  const PL: [number, number, number] = [-0.086, 0.052, 0];

  // Outer folded paper hull
  tri(KB, PB, GR, parchment, cream, cream);
  tri(KB, GR, KR, parchment, cream, warmCrease);
  tri(KS, GR, PS, parchment, cream, cream);
  tri(KS, KR, GR, parchment, warmCrease, cream);

  tri(KB, GL, PB, parchment, cream, cream);
  tri(KB, KL, GL, parchment, warmCrease, cream);
  tri(KS, PS, GL, parchment, cream, cream);
  tri(KS, GL, KL, parchment, cream, warmCrease);

  // Flat diamond keel underside
  tri(KB, KR, KL, warmCrease);
  tri(KS, KL, KR, warmCrease);

  // Inner gunwale fold
  tri(PB, IR, GR, cream, warmCrease, parchment);
  tri(PS, GR, IR, cream, parchment, warmCrease);
  tri(PB, GL, IL, cream, parchment, warmCrease);
  tri(PS, IL, GL, cream, warmCrease, parchment);

  // Central cream-and-gold triangular origami sail peak
  tri(PF, APEX, PR, cream, goldTrim, cream);
  tri(PR, APEX, PA, cream, goldTrim, parchment);
  tri(PF, PL, APEX, cream, cream, goldTrim);
  tri(PL, PA, APEX, parchment, cream, goldTrim);

  // Warm glowing candle-lantern heart nestled inside the paper folds
  const CT: [number, number, number] = [0, 0.215, 0];
  const CB: [number, number, number] = [0, 0.085, 0];
  const C1: [number, number, number] = [0.045, 0.145, 0.045];
  const C2: [number, number, number] = [-0.045, 0.145, 0.045];
  const C3: [number, number, number] = [-0.045, 0.145, -0.045];
  const C4: [number, number, number] = [0.045, 0.145, -0.045];
  tri(CT, C1, C2, candleGlow, goldTrim, goldTrim);
  tri(CT, C2, C3, candleGlow, goldTrim, goldTrim);
  tri(CT, C3, C4, candleGlow, goldTrim, goldTrim);
  tri(CT, C4, C1, candleGlow, goldTrim, goldTrim);
  tri(CB, C2, C1, goldTrim);
  tri(CB, C3, C2, goldTrim);
  tri(CB, C4, C3, goldTrim);
  tri(CB, C1, C4, goldTrim);

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.computeVertexNormals();
  return geometry;
}

const haloVertexShader = /* glsl */ `
  attribute vec4 aHaloData; // xyz = worldPos, w = radius
  attribute float aHaloAlpha;
  varying vec2 vUv;
  varying float vAlpha;

  void main() {
    if (aHaloAlpha < 0.004 || aHaloData.w <= 0.001) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      vUv = vec2(0.0);
      vAlpha = 0.0;
      return;
    }
    vUv = position.xy;
    vAlpha = aHaloAlpha;
    vec4 center = modelViewMatrix * vec4(aHaloData.xyz, 1.0);
    center.xy += position.xy * aHaloData.w;
    center.z += 0.12;
    gl_Position = projectionMatrix * center;
  }
`;

const haloFragmentShader = /* glsl */ `
  varying vec2 vUv;
  varying float vAlpha;

  void main() {
    if (vAlpha < 0.004) discard;
    float r = length(vUv);
    if (r >= 1.0) discard;
    float soft = pow(smoothstep(1.0, 0.0, r), 2.1);
    float core = smoothstep(0.55, 0.0, r);
    float a = (soft * 0.42 + core * core * 0.24) * vAlpha;
    vec3 outer = vec3(1.0, 0.72, 0.30);
    vec3 inner = vec3(1.0, 0.96, 0.78);
    vec3 col = mix(outer, inner, core);
    gl_FragColor = vec4(col * 1.28, a);
  }
`;

/** Exact wave surface lift matching `src/art/water.ts` so boats ride every swell naturally. */
function sampleOceanWaveLift(worldPos: Vector3, time: number): number {
  const pa = worldPos.x * 1.3 + worldPos.y * 0.9 + worldPos.z * 1.1 + time * 1.15;
  const pb = (worldPos.x * -0.75 + worldPos.y * 1.55 + worldPos.z * 0.45) * 1.65 - time * 0.88;
  return Math.sin(pa) * 0.019 + Math.sin(pb) * 0.013;
}

interface BoatSlot {
  active: boolean;
  normal: Vector3;
  forward: Vector3;
  position: Vector3;
  age: number;
  retiring: boolean;
  retireAge: number;
  phase: number;
  speed: number;
  rippleTimer: number;
  spawnOrder: number;
  light: PointLightSpec;
}

export interface PaperBoatsFx {
  group: Group;
  launch(position: Vector3, normal: Vector3, forward: Vector3): boolean;
  update(time: number, dt: number): void;
  activeCount(): number;
  getLights(): readonly PointLightSpec[];
}

export function createPaperBoats(
  world: World,
  onRipple?: (position: Vector3, normal: Vector3) => void,
): PaperBoatsFx {
  const rand = mulberry32(84211);
  const group = new Group();
  group.name = 'HarborPaperBoats';

  // 1) Sculpted cream-and-gold origami paper boats (crisp ink outlines, warm candle glow)
  const boatGeo = buildFloatingPaperBoatGeometry();
  const boatMat = createToonMaterial({
    color: '#fff4d6',
    vertexColors: true,
    alwaysAlive: true,
    emissive: 0.48,
    side: DoubleSide,
    name: 'ReleasedPaperBoat',
    castShadow: false,
  });
  const boatMesh = new InstancedMesh(boatGeo, boatMat, MAX_BOATS);
  boatMesh.name = 'ReleasedPaperBoats';
  markEffect(boatMesh, { outline: true });
  group.add(boatMesh);

  // 2) Warm golden light shimmer halos floating right above each paper boat
  const haloGeo = new PlaneGeometry(2, 2);
  haloGeo.deleteAttribute('normal');
  const haloDataArr = new Float32Array(MAX_BOATS * 4);
  const haloAlphaArr = new Float32Array(MAX_BOATS);
  const haloDataAttr = new InstancedBufferAttribute(haloDataArr, 4);
  const haloAlphaAttr = new InstancedBufferAttribute(haloAlphaArr, 1);
  haloGeo.setAttribute('aHaloData', haloDataAttr);
  haloGeo.setAttribute('aHaloAlpha', haloAlphaAttr);

  const haloMat = new ShaderMaterial({
    name: 'ReleasedPaperBoatHalos',
    vertexShader: haloVertexShader,
    fragmentShader: haloFragmentShader,
  });
  overlayBlending(haloMat, true);

  const haloMesh = new InstancedMesh(haloGeo, haloMat, MAX_BOATS);
  haloMesh.name = 'ReleasedPaperBoatHalos';
  haloMesh.renderOrder = 7;
  markEffect(haloMesh);
  group.add(haloMesh);

  const zeroMat = new Matrix4().makeScale(0, 0, 0);
  const identityMat = new Matrix4().identity();
  for (let i = 0; i < MAX_BOATS; i++) {
    boatMesh.setMatrixAt(i, zeroMat);
    haloMesh.setMatrixAt(i, identityMat);
  }
  boatMesh.instanceMatrix.needsUpdate = true;
  haloMesh.instanceMatrix.needsUpdate = true;

  const slots: BoatSlot[] = Array.from({ length: MAX_BOATS }, () => ({
    active: false,
    normal: new Vector3(0, 1, 0),
    forward: new Vector3(0, 0, 1),
    position: new Vector3(),
    age: 0,
    retiring: false,
    retireAge: 0,
    phase: 0,
    speed: BOAT_DRIFT_SPEED,
    rippleTimer: 0,
    spawnOrder: 0,
    light: {
      position: new Vector3(),
      color: BOAT_LIGHT_COLOR.clone(),
      intensity: 0,
      radius: 0,
    },
  }));

  const activeLights: PointLightSpec[] = [];
  let spawnCounter = 0;

  // Preallocated scratch vectors
  const tmpRight = new Vector3();
  const tmpUp = new Vector3();
  const tmpFwd = new Vector3();
  const tmpTiltX = new Vector3();
  const tmpTiltY = new Vector3();
  const tmpTiltZ = new Vector3();
  const tmpMat = new Matrix4();
  const probeNormal = new Vector3();
  const steerDir = new Vector3();

  const pickSlot = (): BoatSlot => {
    const free = slots.find(s => !s.active);
    if (free) return free;
    // If all 12 slots are busy, check if any is already nearly faded out; otherwise retire oldest live boat
    // and reuse the most-faded retiring slot (or oldest if none retiring yet)
    const retiringSlots = slots.filter(s => s.retiring).sort((a, b) => b.retireAge - a.retireAge);
    if (retiringSlots.length > 0 && retiringSlots[0].retireAge > BOAT_FADE_SECONDS * 0.45) {
      return retiringSlots[0];
    }
    const oldest = [...slots].sort((a, b) => a.spawnOrder - b.spawnOrder)[0];
    // Mark next oldest live boat to start gently fading out if we're full
    const liveOldest = slots
      .filter(s => s.active && !s.retiring && s !== oldest)
      .sort((a, b) => a.spawnOrder - b.spawnOrder)[0];
    if (liveOldest && retiringSlots.length === 0) {
      liveOldest.retiring = true;
      liveOldest.retireAge = 0;
    }
    return oldest;
  };

  const launch = (position: Vector3, normal: Vector3, forward: Vector3): boolean => {
    const slot = pickSlot();
    const u = (position.lengthSq() > 1e-6 ? position.clone() : normal.clone()).normalize();
    const fwd = sphereTangent(u, forward);

    slot.active = true;
    slot.normal.copy(u);
    slot.forward.copy(fwd);
    slot.position.copy(u).multiplyScalar(SEA_RADIUS + BOAT_SURFACE_OFFSET);
    slot.age = 0;
    slot.retiring = false;
    slot.retireAge = 0;
    slot.phase = rand() * Math.PI * 2;
    slot.speed = BOAT_DRIFT_SPEED * (0.86 + rand() * 0.28);
    slot.rippleTimer = 0.22;
    slot.spawnOrder = ++spawnCounter;

    // Immediate launch water ripple right where the paper boat kisses the sea
    onRipple?.(slot.position, slot.normal);
    return true;
  };

  const update = (time: number, dt: number) => {
    const delta = Math.min(0.1, Math.max(0, dt));
    activeLights.length = 0;

    for (let i = 0; i < MAX_BOATS; i++) {
      const slot = slots[i];
      if (!slot.active) {
        boatMesh.setMatrixAt(i, zeroMat);
        haloAlphaArr[i] = 0;
        slot.light.intensity = 0;
        slot.light.radius = 0;
        continue;
      }

      slot.age += delta;
      if (!slot.retiring && slot.age >= BOAT_LIFETIME) {
        slot.retiring = true;
        slot.retireAge = 0;
      }
      if (slot.retiring) {
        slot.retireAge += delta;
        if (slot.retireAge >= BOAT_FADE_SECONDS) {
          slot.active = false;
          boatMesh.setMatrixAt(i, zeroMat);
          haloAlphaArr[i] = 0;
          slot.light.intensity = 0;
          slot.light.radius = 0;
          continue;
        }
      }

      // Gentle breeze-swayed tangent drift across the curved sea sphere
      const swayAng = Math.sin(time * 0.42 + slot.phase) * 0.22 * delta;
      if (Math.abs(swayAng) > 1e-6) {
        tmpRight.crossVectors(slot.normal, slot.forward).normalize();
        slot.forward.addScaledVector(tmpRight, swayAng).normalize();
        slot.forward.copy(sphereTangent(slot.normal, slot.forward));
      }

      // Soft shore avoidance: look slightly ahead; if approaching land, turn gracefully toward deeper water
      const stepDist = slot.speed * delta;
      const lookStep = advanceOnSphere(slot.normal, slot.forward, slot.forward, 0.85, SEA_RADIUS);
      const aheadTerrain = world.sampleRadius(lookStep.normal);
      if (aheadTerrain > SEA_RADIUS - 0.08) {
        tmpRight.crossVectors(slot.normal, slot.forward).normalize();
        let bestDepth = -Infinity;
        steerDir.copy(slot.forward);
        for (const ang of [0.7, -0.7, 1.4, -1.4, Math.PI]) {
          const cand = slot.forward.clone().multiplyScalar(Math.cos(ang)).addScaledVector(tmpRight, Math.sin(ang)).normalize();
          probeNormal.copy(advanceOnSphere(slot.normal, cand, cand, 1.2, SEA_RADIUS).normal);
          const depth = SEA_RADIUS - world.sampleRadius(probeNormal);
          if (depth > bestDepth) {
            bestDepth = depth;
            steerDir.copy(cand);
          }
        }
        slot.forward.lerp(steerDir, 1 - Math.exp(-delta * 3.8));
        slot.forward.copy(sphereTangent(slot.normal, slot.forward));
      }

      const prevNormal = slot.normal.clone();
      const next = advanceOnSphere(slot.normal, slot.forward, slot.forward, stepDist, SEA_RADIUS);
      // Only step if target stays on water; otherwise stay bobbing softly as it turns
      if (world.sampleRadius(next.normal) < SEA_RADIUS - 0.01 || slot.age < 0.8) {
        slot.normal.copy(next.normal);
        slot.forward.copy(parallelTransport(slot.forward, prevNormal, slot.normal));
      }

      // Smooth pop-in & graceful fade-out envelope
      const popT = Math.min(1, slot.age / BOAT_POP_SECONDS);
      const popEase = popT < 1 ? 1 - Math.pow(1 - popT, 3) * (1 - 0.25 * Math.sin(popT * Math.PI)) : 1;
      const fadeOut = slot.retiring ? Math.max(0, 1 - slot.retireAge / BOAT_FADE_SECONDS) : 1;
      const fadeEase = fadeOut * fadeOut * (3 - 2 * fadeOut);
      const scale = popEase * fadeEase * 0.96;

      // Wave bobbing right at SEA_RADIUS + 0.04
      slot.position.copy(slot.normal).multiplyScalar(SEA_RADIUS + BOAT_SURFACE_OFFSET);
      const waveLift = sampleOceanWaveLift(slot.position, time);
      const gentleBob = Math.sin(time * 2.35 + slot.phase) * 0.018;
      const sinkOffset = slot.retiring ? -0.06 * (1 - fadeEase) : 0;
      slot.position.copy(slot.normal).multiplyScalar(SEA_RADIUS + BOAT_SURFACE_OFFSET + waveLift + gentleBob + sinkOffset);

      // Periodic calm water ripples trailing behind the drifting paper boat
      slot.rippleTimer -= delta;
      if (slot.rippleTimer <= 0 && !slot.retiring) {
        onRipple?.(slot.position, slot.normal);
        slot.rippleTimer = 2.25 + rand() * 0.85;
      }

      // Build wave-rocking tangent orientation on the sphere
      tmpUp.copy(slot.normal);
      tmpFwd.copy(slot.forward);
      tmpRight.crossVectors(tmpUp, tmpFwd).normalize();

      const roll = Math.sin(time * 2.05 + slot.phase) * 0.12;
      const pitch = Math.cos(time * 1.65 + slot.phase * 1.3) * 0.08;
      const cr = Math.cos(roll), sr = Math.sin(roll);
      const cp = Math.cos(pitch), sp = Math.sin(pitch);

      tmpTiltX.copy(tmpRight).multiplyScalar(cr).addScaledVector(tmpUp, sr).normalize();
      tmpTiltY.copy(tmpUp).multiplyScalar(cr).addScaledVector(tmpRight, -sr).normalize();
      tmpTiltZ.copy(tmpFwd).multiplyScalar(cp).addScaledVector(tmpTiltY, sp).normalize();
      tmpTiltY.crossVectors(tmpTiltZ, tmpTiltX).normalize();

      if (scale < 0.005) {
        boatMesh.setMatrixAt(i, zeroMat);
      } else {
        tmpMat.makeBasis(
          tmpTiltX.multiplyScalar(scale),
          tmpTiltY.multiplyScalar(scale),
          tmpTiltZ.multiplyScalar(scale),
        );
        tmpMat.setPosition(slot.position);
        boatMesh.setMatrixAt(i, tmpMat);
      }

      // Warm golden candle shimmer halo above the paper boat
      const pulse = 0.86 + 0.14 * Math.sin(time * 3.4 + slot.phase * 2.1);
      const hx = slot.position.x + slot.normal.x * 0.24;
      const hy = slot.position.y + slot.normal.y * 0.24;
      const hz = slot.position.z + slot.normal.z * 0.24;
      haloDataArr[i * 4] = hx;
      haloDataArr[i * 4 + 1] = hy;
      haloDataArr[i * 4 + 2] = hz;
      haloDataArr[i * 4 + 3] = 0.68 * popEase * (0.94 + 0.06 * pulse);
      haloAlphaArr[i] = 0.88 * fadeEase * pulse;

      // Subtle warm water reflection light spec for `water.ts` & nearby shoreline
      slot.light.position.set(hx, hy, hz);
      slot.light.intensity = 0.58 * fadeEase * pulse;
      slot.light.radius = 2.85;
      if (slot.light.intensity > 0.02) activeLights.push(slot.light);
    }

    boatMesh.instanceMatrix.needsUpdate = true;
    haloDataAttr.needsUpdate = true;
    haloAlphaAttr.needsUpdate = true;
  };

  const activeCount = () => slots.filter(s => s.active).length;

  return {
    group,
    launch,
    update,
    activeCount,
    getLights: () => activeLights,
  };
}
