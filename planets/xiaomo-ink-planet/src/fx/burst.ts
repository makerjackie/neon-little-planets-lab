import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, Group, InstancedBufferAttribute,
  InstancedMesh, Matrix4, Points, RingGeometry, ShaderMaterial, Vector3,
} from 'three';
import { fxUniforms, markEffect, mulberry32, overlayBlending, tangentFrame } from './shared';

const MAX_BURSTS = 6;
const SPARKS_PER_BURST = 44;
const TOTAL_SPARKS = MAX_BURSTS * SPARKS_PER_BURST;
const BURST_DURATION = 1.95;

const sparkVertexShader = /* glsl */ `
  attribute vec3 aVelocity;
  attribute vec3 aNormal;
  attribute vec3 aTint;
  attribute vec4 aLife; // x = startTime, y = duration, z = size, w = seed
  uniform float uTime;
  uniform float uPixelHeight;
  varying float vAlpha;
  varying vec3 vTint;
  varying float vTwinkle;

  void main() {
    float age = uTime - aLife.x;
    float dur = aLife.y;
    if (dur <= 0.001 || age < 0.0 || age > dur) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vAlpha = 0.0;
      vTint = vec3(0.0);
      vTwinkle = 0.0;
      return;
    }
    float t = age / dur;
    // Smooth exponential drag fountain rising gently along local planet normal
    float drag = (1.0 - exp(-age * 2.2)) / 2.2;
    vec3 swirl = cross(aNormal, aVelocity) * (0.28 * t * sin(age * 4.5 + aLife.w * 12.0));
    vec3 world = position + aVelocity * drag + swirl - aNormal * (0.32 * age * age * 0.45);

    vec4 mv = viewMatrix * vec4(world, 1.0);
    float fadeIn = smoothstep(0.0, 0.08, t);
    float fadeOut = pow(1.0 - smoothstep(0.28, 1.0, t), 1.45);
    vTwinkle = 0.65 + 0.35 * sin(uTime * 15.0 + aLife.w * 43.0);
    vAlpha = fadeIn * fadeOut;
    vTint = aTint;

    float sizeScale = mix(0.65, 1.25, smoothstep(0.0, 0.18, t)) * (1.0 - t * 0.45);
    float depth = max(-mv.z, 1.0);
    gl_PointSize = clamp(aLife.z * sizeScale * (uPixelHeight * 0.45) / depth, 2.5, 34.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const sparkFragmentShader = /* glsl */ `
  varying float vAlpha;
  varying vec3 vTint;
  varying float vTwinkle;

  void main() {
    if (vAlpha < 0.004) discard;
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    float core = exp(-r * r * 12.0);
    float halo = exp(-r * r * 2.8) * 0.48;
    // Crisp 4-point golden celebration star glint
    float star = (exp(-abs(p.x) * 16.0) * exp(-abs(p.y) * 3.0) + exp(-abs(p.y) * 16.0) * exp(-abs(p.x) * 3.0)) * 0.72;
    float intensity = (core + halo + star) * vAlpha * vTwinkle;
    vec3 col = mix(vTint, vec3(1.0, 0.98, 0.88), clamp(core + star * 0.5, 0.0, 1.0));
    gl_FragColor = vec4(col * 1.45, clamp(intensity, 0.0, 1.0));
  }
`;

const ringVertexShader = /* glsl */ `
  attribute vec3 aRingTint;
  attribute vec2 aRingLife; // x = startTime, y = duration
  uniform float uTime;
  varying float vAlpha;
  varying vec3 vTint;
  varying vec2 vLocal;

  void main() {
    float age = uTime - aRingLife.x;
    float dur = aRingLife.y;
    if (dur <= 0.001 || age < 0.0 || age > dur) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      vAlpha = 0.0;
      vTint = vec3(0.0);
      vLocal = vec2(0.0);
      return;
    }
    float t = age / dur;
    float expand = 0.25 + 2.35 * (1.0 - pow(1.0 - t, 2.6));
    vec3 pos = vec3(position.xy * expand, position.z + 0.14 + t * 0.55);
    vec4 world = modelMatrix * instanceMatrix * vec4(pos, 1.0);
    vAlpha = smoothstep(0.0, 0.12, t) * pow(1.0 - t, 1.8) * 0.72;
    vTint = aRingTint;
    vLocal = position.xy;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const ringFragmentShader = /* glsl */ `
  varying float vAlpha;
  varying vec3 vTint;
  varying vec2 vLocal;

  void main() {
    if (vAlpha < 0.004) discard;
    float ang = atan(vLocal.y, vLocal.x);
    float shimmer = 0.75 + 0.25 * sin(ang * 6.0);
    gl_FragColor = vec4(vTint * 1.35, vAlpha * shimmer);
  }
`;

export interface SparkleBursts {
  group: Group;
  trigger(position: Vector3, normal: Vector3, color: string): void;
  activeCount(time: number): number;
}

export function createSparkleBursts(): SparkleBursts {
  const rand = mulberry32(55219);
  const group = new Group();
  group.name = 'HarborSparkleBursts';

  // 1) Pooled golden starlight sparkle particles
  const posArr = new Float32Array(TOTAL_SPARKS * 3);
  const velArr = new Float32Array(TOTAL_SPARKS * 3);
  const norArr = new Float32Array(TOTAL_SPARKS * 3);
  const colArr = new Float32Array(TOTAL_SPARKS * 3);
  const lifeArr = new Float32Array(TOTAL_SPARKS * 4);

  const posAttr = new BufferAttribute(posArr, 3);
  const velAttr = new BufferAttribute(velArr, 3);
  const norAttr = new BufferAttribute(norArr, 3);
  const colAttr = new BufferAttribute(colArr, 3);
  const lifeAttr = new BufferAttribute(lifeArr, 4);

  const sparkGeo = new BufferGeometry();
  sparkGeo.setAttribute('position', posAttr);
  sparkGeo.setAttribute('aVelocity', velAttr);
  sparkGeo.setAttribute('aNormal', norAttr);
  sparkGeo.setAttribute('aTint', colAttr);
  sparkGeo.setAttribute('aLife', lifeAttr);

  const sparkMat = new ShaderMaterial({
    name: 'HarborSparkleBurstPoints',
    uniforms: {
      uTime: fxUniforms.uTime,
      uPixelHeight: fxUniforms.uPixelHeight,
    },
    vertexShader: sparkVertexShader,
    fragmentShader: sparkFragmentShader,
  });
  overlayBlending(sparkMat, true);

  const sparkMesh = new Points(sparkGeo, sparkMat);
  sparkMesh.name = 'HarborSparkleBurstPoints';
  sparkMesh.renderOrder = 10;
  markEffect(sparkMesh);
  group.add(sparkMesh);

  // 2) Pooled delicate expanding golden starlight rings
  const ringGeo = new RingGeometry(0.86, 1.0, 48, 1);
  const ringTintArr = new Float32Array(MAX_BURSTS * 3);
  const ringLifeArr = new Float32Array(MAX_BURSTS * 2);
  const ringTintAttr = new InstancedBufferAttribute(ringTintArr, 3);
  const ringLifeAttr = new InstancedBufferAttribute(ringLifeArr, 2);
  ringGeo.setAttribute('aRingTint', ringTintAttr);
  ringGeo.setAttribute('aRingLife', ringLifeAttr);

  const ringMat = new ShaderMaterial({
    name: 'HarborSparkleBurstRings',
    uniforms: { uTime: fxUniforms.uTime },
    vertexShader: ringVertexShader,
    fragmentShader: ringFragmentShader,
    side: DoubleSide,
  });
  overlayBlending(ringMat, true);

  const ringMesh = new InstancedMesh(ringGeo, ringMat, MAX_BURSTS);
  ringMesh.name = 'HarborSparkleBurstRings';
  ringMesh.renderOrder = 9;
  markEffect(ringMesh);
  group.add(ringMesh);

  const goldBase = new Color('#ffe394');
  const scratchColor = new Color();
  const unitN = new Vector3();
  const t1 = new Vector3();
  const t2 = new Vector3();
  const vel = new Vector3();
  const mat = new Matrix4();
  let cursor = 0;

  // Initialize ring matrices cleanly so unallocated slots don't produce NaN
  for (let i = 0; i < MAX_BURSTS; i++) {
    mat.identity();
    ringMesh.setMatrixAt(i, mat);
  }
  ringMesh.instanceMatrix.needsUpdate = true;

  const trigger = (position: Vector3, normal: Vector3, color: string) => {
    const slot = cursor;
    cursor = (cursor + 1) % MAX_BURSTS;
    const now = fxUniforms.uTime.value;

    unitN.copy(normal).normalize();
    tangentFrame(unitN, t1, t2);
    scratchColor.set(color || '#ffcf6b').lerp(goldBase, 0.38);

    const baseIdx = slot * SPARKS_PER_BURST;
    for (let i = 0; i < SPARKS_PER_BURST; i++) {
      const idx = baseIdx + i;
      const theta = (i / SPARKS_PER_BURST) * Math.PI * 2 + (rand() - 0.5) * 0.25;
      const spread = 0.75 + rand() * 2.15;
      const upSpeed = 1.05 + rand() * 2.1;
      vel.copy(unitN).multiplyScalar(upSpeed)
        .addScaledVector(t1, Math.cos(theta) * spread)
        .addScaledVector(t2, Math.sin(theta) * spread);

      posArr[idx * 3] = position.x + unitN.x * 0.28 + (rand() - 0.5) * 0.16;
      posArr[idx * 3 + 1] = position.y + unitN.y * 0.28 + (rand() - 0.5) * 0.16;
      posArr[idx * 3 + 2] = position.z + unitN.z * 0.28 + (rand() - 0.5) * 0.16;

      velArr[idx * 3] = vel.x;
      velArr[idx * 3 + 1] = vel.y;
      velArr[idx * 3 + 2] = vel.z;

      norArr[idx * 3] = unitN.x;
      norArr[idx * 3 + 1] = unitN.y;
      norArr[idx * 3 + 2] = unitN.z;

      const warmShift = 0.85 + rand() * 0.28;
      colArr[idx * 3] = Math.min(1, scratchColor.r * warmShift);
      colArr[idx * 3 + 1] = Math.min(1, scratchColor.g * warmShift);
      colArr[idx * 3 + 2] = Math.min(1, scratchColor.b * (0.85 + rand() * 0.2));

      const dur = BURST_DURATION * (0.68 + rand() * 0.42);
      const size = 0.16 + rand() * 0.22;
      lifeArr[idx * 4] = now + rand() * 0.07;
      lifeArr[idx * 4 + 1] = dur;
      lifeArr[idx * 4 + 2] = size;
      lifeArr[idx * 4 + 3] = rand();
    }
    posAttr.needsUpdate = true;
    velAttr.needsUpdate = true;
    norAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    lifeAttr.needsUpdate = true;

    // Orient expanding ring tangent to planet surface (RingGeometry lies in XY with +Z normal)
    mat.makeBasis(t1, t2, unitN);
    mat.setPosition(position);
    ringMesh.setMatrixAt(slot, mat);
    ringMesh.instanceMatrix.needsUpdate = true;

    ringTintArr[slot * 3] = scratchColor.r;
    ringTintArr[slot * 3 + 1] = scratchColor.g;
    ringTintArr[slot * 3 + 2] = scratchColor.b;
    ringLifeArr[slot * 2] = now;
    ringLifeArr[slot * 2 + 1] = 1.15;
    ringTintAttr.needsUpdate = true;
    ringLifeAttr.needsUpdate = true;
  };

  const activeCount = (time: number) => {
    let active = 0;
    for (let i = 0; i < MAX_BURSTS; i++) {
      const start = ringLifeArr[i * 2];
      const dur = ringLifeArr[i * 2 + 1];
      if (dur > 0 && time >= start && time <= start + BURST_DURATION) active++;
    }
    return active;
  };

  return { group, trigger, activeCount };
}
