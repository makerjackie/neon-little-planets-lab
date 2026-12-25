import {
  BufferAttribute, BufferGeometry, DoubleSide, InstancedBufferAttribute,
  InstancedMesh, Matrix4, ShaderMaterial, Vector3,
} from 'three';
import { SEA_RADIUS } from '../chapter/data';
import { fxUniforms, markEffect, mulberry32, overlayBlending, tangentFrame } from './shared';

const MAX_RIPPLES = 18;
const RIPPLE_DURATION = 0.9;

/** Subdivided unit radial disc so concentric shallow-water ripples conform smoothly to
 * the curved ocean sphere without lifting at the outer edges. */
function buildRadialDiscGeometry(angularSegments = 36, radialRings = 4): BufferGeometry {
  const positions: number[] = [0, 0, 0];
  const indices: number[] = [];

  for (let r = 1; r <= radialRings; r++) {
    const frac = r / radialRings;
    for (let s = 0; s < angularSegments; s++) {
      const a = (s / angularSegments) * Math.PI * 2;
      positions.push(Math.cos(a) * frac, Math.sin(a) * frac, 0);
    }
  }

  // Center fan
  for (let s = 0; s < angularSegments; s++) {
    const next = (s + 1) % angularSegments;
    indices.push(0, 1 + s, 1 + next);
  }
  // Concentric quad bands
  for (let r = 1; r < radialRings; r++) {
    const innerStart = 1 + (r - 1) * angularSegments;
    const outerStart = 1 + r * angularSegments;
    for (let s = 0; s < angularSegments; s++) {
      const next = (s + 1) % angularSegments;
      const a = innerStart + s;
      const b = innerStart + next;
      const c = outerStart + s;
      const d = outerStart + next;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(indices);
  return geometry;
}

const vertexShader = /* glsl */ `
  attribute vec3 aCenter;
  attribute vec3 aAxisA;
  attribute vec3 aAxisB;
  attribute vec4 aLife; // x = startTime, y = duration, z = maxRadius, w = seed
  uniform float uTime;
  uniform float uSeaRadius;
  varying vec2 vLocal;
  varying float vT;
  varying float vSeed;

  void main() {
    float age = uTime - aLife.x;
    float dur = aLife.y;
    if (dur <= 0.001 || age < 0.0 || age > dur) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      vLocal = vec2(0.0);
      vT = 0.0;
      vSeed = 0.0;
      return;
    }
    float t = age / dur;
    float ease = 1.0 - pow(1.0 - t, 2.05);
    float maxR = mix(0.16, aLife.z, ease);
    vec2 local = position.xy;
    float rUnit = length(local);
    float dist = rUnit * maxR;
    vec3 dir = aCenter;
    if (dist > 1e-4) {
      float arcAng = dist / uSeaRadius;
      vec2 radial2 = local / max(rUnit, 1e-5);
      vec3 tang = aAxisA * radial2.x + aAxisB * radial2.y;
      dir = normalize(aCenter * cos(arcAng) + tang * sin(arcAng));
    }

    // Ride cleanly right at sea level (SEA_RADIUS + 0.03), matching ocean wave crest lift
    vec3 surfP = dir * uSeaRadius;
    float wave = sin(dot(surfP, vec3(1.3, 0.9, 1.1)) + uTime * 1.15) * 0.019
      + sin(dot(surfP, vec3(-0.75, 1.55, 0.45)) * 1.65 - uTime * 0.88) * 0.013;
    vec3 world = dir * (uSeaRadius + 0.03 + max(wave, 0.0) * 0.55);

    vLocal = local;
    vT = t;
    vSeed = aLife.w;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  varying vec2 vLocal;
  varying float vT;
  varying float vSeed;

  void main() {
    if (vT <= 0.0 || vT >= 1.0) discard;
    float r = length(vLocal);
    if (r > 1.0) discard;
    float ang = atan(vLocal.y, vLocal.x);
    float wobble = sin(ang * 5.0 + vSeed * 21.0 + vT * 4.5) * 0.022
      + sin(ang * 3.0 - vSeed * 13.0) * 0.016;
    float rw = r + wobble;

    // Concentric foam-white leading ring + secondary luminous turquoise trailing ring
    float ring1 = exp(-pow((rw - 0.86) / 0.068, 2.0));
    float ring2 = exp(-pow((rw - 0.54) / 0.078, 2.0)) * smoothstep(0.08, 0.34, vT) * 0.72;
    float ring3 = exp(-pow((rw - 0.28) / 0.085, 2.0)) * (1.0 - smoothstep(0.18, 0.52, vT)) * 0.42;

    float shimmer = 0.80 + 0.20 * sin(ang * 6.0 - vT * 5.0 + vSeed * 17.0);
    float fadeIn = smoothstep(0.0, 0.08, vT);
    float fadeOut = pow(1.0 - vT, 1.5);
    float strength = (ring1 + ring2 + ring3) * shimmer * fadeIn * fadeOut;
    if (strength < 0.005) discard;

    vec3 turquoise = vec3(0.46, 0.88, 0.90);
    vec3 foamWhite = vec3(0.92, 0.99, 0.97);
    vec3 col = mix(turquoise, foamWhite, clamp(ring1 * 0.85 + ring3 * 0.45, 0.0, 1.0));
    gl_FragColor = vec4(col * 1.15, clamp(strength * 0.72, 0.0, 0.88));
  }
`;

export interface WaterRipplesFx {
  mesh: InstancedMesh;
  emit(position: Vector3, normal: Vector3): void;
  activeCount(time: number): number;
}

export function createWaterRipples(): WaterRipplesFx {
  const rand = mulberry32(28319);
  const geometry = buildRadialDiscGeometry(36, 4);

  const centerArr = new Float32Array(MAX_RIPPLES * 3);
  const axisAArr = new Float32Array(MAX_RIPPLES * 3);
  const axisBArr = new Float32Array(MAX_RIPPLES * 3);
  const lifeArr = new Float32Array(MAX_RIPPLES * 4);

  const centerAttr = new InstancedBufferAttribute(centerArr, 3);
  const axisAAttr = new InstancedBufferAttribute(axisAArr, 3);
  const axisBAttr = new InstancedBufferAttribute(axisBArr, 3);
  const lifeAttr = new InstancedBufferAttribute(lifeArr, 4);

  geometry.setAttribute('aCenter', centerAttr);
  geometry.setAttribute('aAxisA', axisAAttr);
  geometry.setAttribute('aAxisB', axisBAttr);
  geometry.setAttribute('aLife', lifeAttr);

  const material = new ShaderMaterial({
    name: 'HarborWadeRipples',
    uniforms: {
      uTime: fxUniforms.uTime,
      uSeaRadius: { value: SEA_RADIUS },
    },
    vertexShader,
    fragmentShader,
    side: DoubleSide,
  });
  overlayBlending(material, true);

  const mesh = new InstancedMesh(geometry, material, MAX_RIPPLES);
  mesh.name = 'HarborWadeRipples';
  mesh.renderOrder = 6;
  markEffect(mesh);

  const identity = new Matrix4().identity();
  for (let i = 0; i < MAX_RIPPLES; i++) mesh.setMatrixAt(i, identity);
  mesh.instanceMatrix.needsUpdate = true;

  const unitN = new Vector3();
  const t1 = new Vector3();
  const t2 = new Vector3();
  let cursor = 0;

  const emit = (position: Vector3, normal: Vector3) => {
    const slot = cursor;
    cursor = (cursor + 1) % MAX_RIPPLES;
    const now = fxUniforms.uTime.value;

    unitN.copy(position.lengthSq() > 1e-6 ? position : normal).normalize();
    tangentFrame(unitN, t1, t2);

    centerArr[slot * 3] = unitN.x;
    centerArr[slot * 3 + 1] = unitN.y;
    centerArr[slot * 3 + 2] = unitN.z;

    axisAArr[slot * 3] = t1.x;
    axisAArr[slot * 3 + 1] = t1.y;
    axisAArr[slot * 3 + 2] = t1.z;

    axisBArr[slot * 3] = t2.x;
    axisBArr[slot * 3 + 1] = t2.y;
    axisBArr[slot * 3 + 2] = t2.z;

    lifeArr[slot * 4] = now;
    lifeArr[slot * 4 + 1] = RIPPLE_DURATION;
    lifeArr[slot * 4 + 2] = 1.32 + rand() * 0.38;
    lifeArr[slot * 4 + 3] = rand();

    centerAttr.needsUpdate = true;
    axisAAttr.needsUpdate = true;
    axisBAttr.needsUpdate = true;
    lifeAttr.needsUpdate = true;
  };

  const activeCount = (time: number) => {
    let active = 0;
    for (let i = 0; i < MAX_RIPPLES; i++) {
      const start = lifeArr[i * 4];
      const dur = lifeArr[i * 4 + 1];
      if (dur > 0 && time >= start && time <= start + dur) active++;
    }
    return active;
  };

  return { mesh, emit, activeCount };
}
