import {
  BufferAttribute, BufferGeometry, DoubleSide, Group,
  InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, PlaneGeometry,
  Points, ShaderMaterial, Vector3,
} from 'three';
import { PLANET_RADIUS, SEA_RADIUS } from '../chapter/data';
import type { World } from '../contracts';
import { sphereTangent } from '../sphere';
import { fxUniforms, markEffect, mulberry32, overlayBlending, tangentFrame } from './shared';

const MAX_WAVES = 3;
const WAVE_DURATION = 1.3;
const WAVE_SPARKS_PER_CALL = 28;
const TOTAL_WAVE_SPARKS = MAX_WAVES * WAVE_SPARKS_PER_CALL;

const GUIDE_DURATION = 3.85;
const GUIDE_MOTE_COUNT = 26;
const RIBBON_SEGMENTS = 34;

/** Curved-sphere annulus storing (angle, radial01) in `aRingUv` so the vertex shader
 * projects the expanding lantern chime ring cleanly onto the curved planet surface. */
function buildCurvedRingGeometry(angularSegments = 84, radialSteps = 3): BufferGeometry {
  const cols = angularSegments + 1;
  const rows = radialSteps + 1;
  const vertCount = cols * rows;
  const positions = new Float32Array(vertCount * 3);
  const ringUvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  let p = 0;
  let u = 0;
  for (let r = 0; r < rows; r++) {
    const radial = r / radialSteps;
    for (let c = 0; c < cols; c++) {
      const angle = (c / angularSegments) * Math.PI * 2;
      positions[p++] = Math.cos(angle) * (0.2 + 0.8 * radial);
      positions[p++] = Math.sin(angle) * (0.2 + 0.8 * radial);
      positions[p++] = 0;
      ringUvs[u++] = angle;
      ringUvs[u++] = radial;
    }
  }

  for (let r = 0; r < radialSteps; r++) {
    for (let c = 0; c < angularSegments; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = (r + 1) * cols + c;
      const e = d + 1;
      indices.push(a, b, d, b, e, d);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('aRingUv', new BufferAttribute(ringUvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

/** Sleek miniature folded-paper origami guide bird (~12 triangles) with `aWing` flex weight. */
function buildGuideBirdGeometry(): BufferGeometry {
  const positions: number[] = [];
  const wings: number[] = [];

  const tri = (
    ax: number, ay: number, az: number, aw: number,
    bx: number, by: number, bz: number, bw: number,
    cx: number, cy: number, cz: number, cw: number,
  ) => {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    wings.push(aw, bw, cw);
  };

  // Forward +Z, Up +Y, Right +X
  // Sharp folded origami beak/prow & keel
  tri(0, 0.015, 0.28, 0, -0.052, 0.032, 0.02, 0.1, 0, -0.036, 0.02, 0);
  tri(0, 0.015, 0.28, 0, 0, -0.036, 0.02, 0, 0.052, 0.032, 0.02, 0.1);
  // Swept body taper to swallow-tail
  tri(-0.052, 0.032, 0.02, 0.1, 0, 0.024, -0.22, 0, 0, -0.036, 0.02, 0);
  tri(0.052, 0.032, 0.02, 0.1, 0, -0.036, 0.02, 0, 0, 0.024, -0.22, 0);
  // Delicate forked origami tail ribbons
  tri(0, 0.02, -0.10, 0, -0.11, 0.048, -0.30, 0.22, 0, 0.014, -0.20, 0);
  tri(0, 0.02, -0.10, 0, 0, 0.014, -0.20, 0, 0.11, 0.048, -0.30, 0.22);
  // Left swept paper wing
  tri(-0.042, 0.028, 0.11, 0.08, -0.24, 0.09, 0.02, 0.55, -0.042, 0.022, -0.06, 0.08);
  tri(-0.24, 0.09, 0.02, 0.55, -0.19, 0.068, -0.10, 0.52, -0.042, 0.022, -0.06, 0.08);
  tri(-0.24, 0.09, 0.02, 0.55, -0.45, 0.05, -0.09, 1.0, -0.19, 0.068, -0.10, 0.52);
  // Right swept paper wing
  tri(0.042, 0.028, 0.11, 0.08, 0.042, 0.022, -0.06, 0.08, 0.24, 0.09, 0.02, 0.55);
  tri(0.24, 0.09, 0.02, 0.55, 0.042, 0.022, -0.06, 0.08, 0.19, 0.068, -0.10, 0.52);
  tri(0.24, 0.09, 0.02, 0.55, 0.19, 0.068, -0.10, 0.52, 0.45, 0.05, -0.09, 1.0);

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('aWing', new BufferAttribute(new Float32Array(wings), 1));
  geometry.computeVertexNormals();
  return geometry;
}

const pulseRingVertexShader = /* glsl */ `
  attribute vec2 aRingUv;
  attribute vec3 aOrigin;
  attribute vec3 aNormal;
  attribute vec3 aAxisA;
  attribute vec3 aAxisB;
  attribute vec3 aLife; // x = startTime, y = duration, z = seed
  uniform float uTime;
  uniform float uPlanetRadius;
  varying float vRadial;
  varying float vAngle;
  varying float vT;
  varying float vSeed;

  void main() {
    float age = uTime - aLife.x;
    float dur = aLife.y;
    if (dur <= 0.001 || age < 0.0 || age > dur) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      vRadial = 0.0;
      vAngle = 0.0;
      vT = 0.0;
      vSeed = 0.0;
      return;
    }
    float t = age / dur;
    float ease = 1.0 - pow(1.0 - t, 2.3);
    float outerR = mix(0.4, 7.5, ease);
    float bandW = mix(0.34, 1.48, ease);
    float localDist = max(0.06, outerR - (1.0 - aRingUv.y) * bandW);

    float theta = aRingUv.x;
    float arcAng = localDist / uPlanetRadius;
    vec3 tangDir = aAxisA * cos(theta) + aAxisB * sin(theta);
    vec3 sphereDir = normalize(aNormal * cos(arcAng) + tangDir * sin(arcAng));

    float baseR = max(length(aOrigin), uPlanetRadius + 0.35);
    float breezeWave = sin(theta * 3.0 + uTime * 2.6 + aLife.z * 6.28318) * 0.08 * t;
    float rSurf = mix(baseR, max(baseR + 0.35, uPlanetRadius + 0.92), smoothstep(0.0, 0.55, t)) + breezeWave;
    vec3 world = sphereDir * rSurf;

    vRadial = aRingUv.y;
    vAngle = theta;
    vT = t;
    vSeed = aLife.z;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

const pulseRingFragmentShader = /* glsl */ `
  uniform float uTime;
  varying float vRadial;
  varying float vAngle;
  varying float vT;
  varying float vSeed;

  void main() {
    if (vT <= 0.0 || vT >= 1.0) discard;
    float leadCrest = exp(-pow((vRadial - 0.80) / 0.13, 2.0));
    float echoCrest = exp(-pow((vRadial - 0.42) / 0.16, 2.0)) * 0.46;
    float veil = smoothstep(0.0, 0.72, vRadial) * (1.0 - smoothstep(0.84, 1.0, vRadial)) * 0.26;
    float shimmer = 0.76 + 0.24 * sin(vAngle * 6.0 - uTime * 3.4 + vSeed * 19.0);
    float fadeIn = smoothstep(0.0, 0.08, vT);
    float fadeOut = pow(1.0 - vT, 1.65);
    float alpha = (leadCrest + echoCrest + veil) * shimmer * fadeIn * fadeOut * 0.78;
    if (alpha < 0.004) discard;
    vec3 amber = vec3(1.0, 0.72, 0.30);
    vec3 cream = vec3(1.0, 0.96, 0.78);
    vec3 col = mix(amber, cream, clamp(leadCrest * 0.85, 0.0, 1.0));
    gl_FragColor = vec4(col * 1.25, clamp(alpha, 0.0, 0.95));
  }
`;

const waveSparkVertexShader = /* glsl */ `
  attribute vec3 aNormal;
  attribute vec3 aAxisA;
  attribute vec3 aAxisB;
  attribute vec4 aSpark; // x = baseAngle, y = radialFactor, z = swirlSpeed, w = liftHeight
  attribute vec4 aLife;  // x = startTime, y = duration, z = size, w = seed
  uniform float uTime;
  uniform float uPlanetRadius;
  uniform float uPixelHeight;
  varying float vAlpha;
  varying float vTwinkle;
  varying float vWarmth;

  void main() {
    float age = uTime - aLife.x;
    float dur = aLife.y;
    if (dur <= 0.001 || age < 0.0 || age > dur) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vAlpha = 0.0;
      vTwinkle = 0.0;
      vWarmth = 0.0;
      return;
    }
    float t = age / dur;
    float ease = 1.0 - pow(1.0 - t, 2.25);
    float dist = mix(0.4, 7.5 * aSpark.y, ease);
    float theta = aSpark.x + aSpark.z * t;
    float arcAng = dist / uPlanetRadius;
    vec3 tangDir = aAxisA * cos(theta) + aAxisB * sin(theta);
    vec3 sphereDir = normalize(aNormal * cos(arcAng) + tangDir * sin(arcAng));

    float baseR = max(length(position), uPlanetRadius + 0.35);
    float lift = sin(t * 2.65) * aSpark.w + t * 0.45;
    vec3 world = sphereDir * (baseR + lift);

    vec4 mv = viewMatrix * vec4(world, 1.0);
    float fadeIn = smoothstep(0.0, 0.09, t);
    float fadeOut = pow(1.0 - smoothstep(0.32, 1.0, t), 1.5);
    vAlpha = fadeIn * fadeOut;
    vTwinkle = 0.62 + 0.38 * sin(uTime * 13.5 + aLife.w * 37.0);
    vWarmth = aLife.w;

    float depth = max(-mv.z, 1.0);
    float sizeScale = mix(0.7, 1.25, smoothstep(0.0, 0.22, t)) * (1.0 - t * 0.35);
    gl_PointSize = clamp(aLife.z * sizeScale * (uPixelHeight * 0.45) / depth, 2.5, 30.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const waveSparkFragmentShader = /* glsl */ `
  varying float vAlpha;
  varying float vTwinkle;
  varying float vWarmth;

  void main() {
    if (vAlpha < 0.004) discard;
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    float core = exp(-r * r * 11.0);
    float halo = exp(-r * r * 2.6) * 0.52;
    float star = (exp(-abs(p.x) * 15.0) * exp(-abs(p.y) * 3.2) + exp(-abs(p.y) * 15.0) * exp(-abs(p.x) * 3.2)) * 0.58;
    float intensity = (core + halo + star) * vAlpha * vTwinkle;
    vec3 baseCol = mix(vec3(1.0, 0.72, 0.28), vec3(1.0, 0.88, 0.50), vWarmth);
    vec3 col = mix(baseCol, vec3(1.0, 0.98, 0.88), clamp(core + star * 0.4, 0.0, 1.0));
    gl_FragColor = vec4(col * 1.4, clamp(intensity, 0.0, 1.0));
  }
`;

const guideMoteVertexShader = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute float aSeed;
  uniform float uTime;
  uniform float uPixelHeight;
  varying float vAlpha;
  varying float vTwinkle;
  varying float vSeed;

  void main() {
    if (aAlpha < 0.004) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vAlpha = 0.0;
      vTwinkle = 0.0;
      vSeed = 0.0;
      return;
    }
    vec4 mv = viewMatrix * vec4(position, 1.0);
    vAlpha = aAlpha;
    vTwinkle = 0.68 + 0.32 * sin(uTime * 11.0 + aSeed * 41.0);
    vSeed = aSeed;
    float depth = max(-mv.z, 1.0);
    gl_PointSize = clamp(aSize * (uPixelHeight * 0.46) / depth, 3.0, 34.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const guideMoteFragmentShader = /* glsl */ `
  varying float vAlpha;
  varying float vTwinkle;
  varying float vSeed;

  void main() {
    if (vAlpha < 0.004) discard;
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    float core = exp(-r * r * 10.5);
    float halo = exp(-r * r * 2.5) * 0.56;
    float star = (exp(-abs(p.x) * 14.0) * exp(-abs(p.y) * 3.4) + exp(-abs(p.y) * 14.0) * exp(-abs(p.x) * 3.4)) * 0.52;
    float intensity = (core + halo + star) * vAlpha * vTwinkle;
    vec3 gold = mix(vec3(1.0, 0.76, 0.34), vec3(1.0, 0.92, 0.62), vSeed);
    vec3 col = mix(gold, vec3(1.0, 0.99, 0.90), clamp(core + star * 0.35, 0.0, 1.0));
    gl_FragColor = vec4(col * 1.45, clamp(intensity, 0.0, 1.0));
  }
`;

const ribbonVertexShader = /* glsl */ `
  attribute vec2 aRibbonUv;
  varying vec2 vUv;
  void main() {
    vUv = aRibbonUv;
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  }
`;

const ribbonFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    if (uOpacity < 0.004) discard;
    float across = sin(vUv.y * 3.14159265);
    float core = pow(max(across, 0.0), 1.35);
    float thread = pow(max(across, 0.0), 4.0) * 0.65;
    float headTail = smoothstep(0.0, 0.22, vUv.x) * (1.0 - smoothstep(0.86, 1.0, vUv.x));
    float flow = 0.72 + 0.28 * sin(vUv.x * 18.0 - uTime * 7.8);
    float alpha = (core * 0.78 + thread) * headTail * flow * uOpacity;
    if (alpha < 0.004) discard;
    vec3 col = mix(vec3(1.0, 0.74, 0.28), vec3(1.0, 0.98, 0.86), clamp(thread + vUv.x * 0.35, 0.0, 1.0));
    gl_FragColor = vec4(col * 1.45, clamp(alpha, 0.0, 0.95));
  }
`;

const guideBirdVertexShader = /* glsl */ `
  attribute float aWing;
  uniform float uTime;
  uniform float uFlapSpeed;
  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying float vWing;

  void main() {
    vec3 pos = position;
    float beat = sin(uTime * uFlapSpeed);
    float dy = (beat * 0.26 + 0.05) * aWing;
    pos.y += dy;
    pos.x *= 1.0 - abs(dy) * 0.16;

    vec4 world = modelMatrix * vec4(pos, 1.0);
    vWorldPos = world.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    vWing = aWing;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const guideBirdFragmentShader = /* glsl */ `
  uniform float uGlow;
  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying float vWing;

  void main() {
    vec3 n = normalize(vNormal);
    if (!gl_FrontFacing) n = -n;
    vec3 radial = normalize(vWorldPos);
    float top = 0.5 + 0.5 * dot(n, radial);
    vec3 ivory = vec3(1.0, 0.97, 0.88);
    vec3 gold = vec3(1.0, 0.80, 0.38);
    vec3 col = mix(gold, ivory, 0.45 + 0.45 * top);
    col += vec3(0.32, 0.24, 0.08) * (0.45 + 0.55 * vWing) * uGlow;
    gl_FragColor = vec4(col * (1.05 + 0.28 * uGlow), 1.0);
  }
`;

const birdHaloVertexShader = /* glsl */ `
  uniform float uRadius;
  varying vec2 vUv;
  void main() {
    vUv = position.xy;
    vec4 center = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    center.xy += position.xy * uRadius;
    center.z += 0.10;
    gl_Position = projectionMatrix * center;
  }
`;

const birdHaloFragmentShader = /* glsl */ `
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    float r = length(vUv);
    if (r >= 1.0 || uOpacity < 0.004) discard;
    float a = pow(smoothstep(1.0, 0.0, r), 2.1) * 0.56 * uOpacity;
    vec3 col = mix(vec3(1.0, 0.74, 0.32), vec3(1.0, 0.96, 0.82), smoothstep(0.6, 0.0, r));
    gl_FragColor = vec4(col * 1.25, a);
  }
`;

export interface WindGuideFx {
  group: Group;
  trigger(origin: Vector3, normal: Vector3, targetNormal?: Vector3 | null): void;
  update(time: number, dt: number): void;
  activeCount(time: number): number;
}

export function createWindGuide(world: World): WindGuideFx {
  const rand = mulberry32(64811);
  const group = new Group();
  group.name = 'HarborWindGuide';

  // 1) Pooled curved-sphere expanding golden lantern pulse ring
  const ringGeo = buildCurvedRingGeometry(84, 3);
  const ringOriginArr = new Float32Array(MAX_WAVES * 3);
  const ringNormalArr = new Float32Array(MAX_WAVES * 3);
  const ringAxisAArr = new Float32Array(MAX_WAVES * 3);
  const ringAxisBArr = new Float32Array(MAX_WAVES * 3);
  const ringLifeArr = new Float32Array(MAX_WAVES * 3);

  const ringOriginAttr = new InstancedBufferAttribute(ringOriginArr, 3);
  const ringNormalAttr = new InstancedBufferAttribute(ringNormalArr, 3);
  const ringAxisAAttr = new InstancedBufferAttribute(ringAxisAArr, 3);
  const ringAxisBAttr = new InstancedBufferAttribute(ringAxisBArr, 3);
  const ringLifeAttr = new InstancedBufferAttribute(ringLifeArr, 3);

  ringGeo.setAttribute('aOrigin', ringOriginAttr);
  ringGeo.setAttribute('aNormal', ringNormalAttr);
  ringGeo.setAttribute('aAxisA', ringAxisAAttr);
  ringGeo.setAttribute('aAxisB', ringAxisBAttr);
  ringGeo.setAttribute('aLife', ringLifeAttr);

  const ringMat = new ShaderMaterial({
    name: 'WindCallPulseRing',
    uniforms: {
      uTime: fxUniforms.uTime,
      uPlanetRadius: { value: PLANET_RADIUS },
    },
    vertexShader: pulseRingVertexShader,
    fragmentShader: pulseRingFragmentShader,
    side: DoubleSide,
  });
  overlayBlending(ringMat, true);

  const ringMesh = new InstancedMesh(ringGeo, ringMat, MAX_WAVES);
  ringMesh.name = 'WindCallPulseRing';
  ringMesh.renderOrder = 8;
  markEffect(ringMesh);
  const identityMat = new Matrix4().identity();
  for (let i = 0; i < MAX_WAVES; i++) ringMesh.setMatrixAt(i, identityMat);
  ringMesh.instanceMatrix.needsUpdate = true;
  group.add(ringMesh);

  // 2) Pooled 28 swirling warm amber sparkles expanding along each lantern wave
  const wsPosArr = new Float32Array(TOTAL_WAVE_SPARKS * 3);
  const wsNorArr = new Float32Array(TOTAL_WAVE_SPARKS * 3);
  const wsAxisAArr = new Float32Array(TOTAL_WAVE_SPARKS * 3);
  const wsAxisBArr = new Float32Array(TOTAL_WAVE_SPARKS * 3);
  const wsSparkArr = new Float32Array(TOTAL_WAVE_SPARKS * 4);
  const wsLifeArr = new Float32Array(TOTAL_WAVE_SPARKS * 4);

  const wsPosAttr = new BufferAttribute(wsPosArr, 3);
  const wsNorAttr = new BufferAttribute(wsNorArr, 3);
  const wsAxisAAttr = new BufferAttribute(wsAxisAArr, 3);
  const wsAxisBAttr = new BufferAttribute(wsAxisBArr, 3);
  const wsSparkAttr = new BufferAttribute(wsSparkArr, 4);
  const wsLifeAttr = new BufferAttribute(wsLifeArr, 4);

  const wsGeo = new BufferGeometry();
  wsGeo.setAttribute('position', wsPosAttr);
  wsGeo.setAttribute('aNormal', wsNorAttr);
  wsGeo.setAttribute('aAxisA', wsAxisAAttr);
  wsGeo.setAttribute('aAxisB', wsAxisBAttr);
  wsGeo.setAttribute('aSpark', wsSparkAttr);
  wsGeo.setAttribute('aLife', wsLifeAttr);

  const wsMat = new ShaderMaterial({
    name: 'WindCallWaveSparkles',
    uniforms: {
      uTime: fxUniforms.uTime,
      uPlanetRadius: { value: PLANET_RADIUS },
      uPixelHeight: fxUniforms.uPixelHeight,
    },
    vertexShader: waveSparkVertexShader,
    fragmentShader: waveSparkFragmentShader,
  });
  overlayBlending(wsMat, true);

  const wsPoints = new Points(wsGeo, wsMat);
  wsPoints.name = 'WindCallWaveSparkles';
  wsPoints.renderOrder = 10;
  markEffect(wsPoints);
  group.add(wsPoints);

  // 3) Organic Guiding Wind-Stream: 26 streaming firefly motes
  const motePosArr = new Float32Array(GUIDE_MOTE_COUNT * 3);
  const moteSizeArr = new Float32Array(GUIDE_MOTE_COUNT);
  const moteAlphaArr = new Float32Array(GUIDE_MOTE_COUNT);
  const moteSeedArr = new Float32Array(GUIDE_MOTE_COUNT);
  const motePhases = new Float32Array(GUIDE_MOTE_COUNT);
  const moteRadii = new Float32Array(GUIDE_MOTE_COUNT);

  for (let i = 0; i < GUIDE_MOTE_COUNT; i++) {
    moteSeedArr[i] = rand();
    motePhases[i] = rand() * Math.PI * 2;
    moteRadii[i] = 0.11 + rand() * 0.22;
    moteSizeArr[i] = 0.22 + rand() * 0.16;
    moteAlphaArr[i] = 0;
  }

  const motePosAttr = new BufferAttribute(motePosArr, 3);
  const moteSizeAttr = new BufferAttribute(moteSizeArr, 1);
  const moteAlphaAttr = new BufferAttribute(moteAlphaArr, 1);
  const moteSeedAttr = new BufferAttribute(moteSeedArr, 1);

  const moteGeo = new BufferGeometry();
  moteGeo.setAttribute('position', motePosAttr);
  moteGeo.setAttribute('aSize', moteSizeAttr);
  moteGeo.setAttribute('aAlpha', moteAlphaAttr);
  moteGeo.setAttribute('aSeed', moteSeedAttr);

  const moteMat = new ShaderMaterial({
    name: 'WindGuideStreamMotes',
    uniforms: {
      uTime: fxUniforms.uTime,
      uPixelHeight: fxUniforms.uPixelHeight,
    },
    vertexShader: guideMoteVertexShader,
    fragmentShader: guideMoteFragmentShader,
  });
  overlayBlending(moteMat, true);

  const motePoints = new Points(moteGeo, moteMat);
  motePoints.name = 'WindGuideStreamMotes';
  motePoints.renderOrder = 10;
  motePoints.visible = false;
  markEffect(motePoints);
  group.add(motePoints);

  // 4) Silky translucent golden guiding wind-ribbon behind the bird
  const ribbonVertCount = (RIBBON_SEGMENTS + 1) * 2;
  const ribbonPosArr = new Float32Array(ribbonVertCount * 3);
  const ribbonUvArr = new Float32Array(ribbonVertCount * 2);
  const ribbonIdx: number[] = [];
  for (let i = 0; i <= RIBBON_SEGMENTS; i++) {
    const u = i / RIBBON_SEGMENTS;
    ribbonUvArr[i * 4] = u;
    ribbonUvArr[i * 4 + 1] = 0;
    ribbonUvArr[i * 4 + 2] = u;
    ribbonUvArr[i * 4 + 3] = 1;
    if (i < RIBBON_SEGMENTS) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      ribbonIdx.push(a, b, c, b, d, c);
    }
  }
  const ribbonPosAttr = new BufferAttribute(ribbonPosArr, 3);
  const ribbonGeo = new BufferGeometry();
  ribbonGeo.setAttribute('position', ribbonPosAttr);
  ribbonGeo.setAttribute('aRibbonUv', new BufferAttribute(ribbonUvArr, 2));
  ribbonGeo.setIndex(ribbonIdx);

  const ribbonMat = new ShaderMaterial({
    name: 'WindGuideGoldenRibbon',
    uniforms: {
      uTime: fxUniforms.uTime,
      uOpacity: { value: 0 },
    },
    vertexShader: ribbonVertexShader,
    fragmentShader: ribbonFragmentShader,
    side: DoubleSide,
  });
  overlayBlending(ribbonMat, true);

  const ribbonMesh = new Mesh(ribbonGeo, ribbonMat);
  ribbonMesh.name = 'WindGuideGoldenRibbon';
  ribbonMesh.renderOrder = 9;
  ribbonMesh.visible = false;
  markEffect(ribbonMesh);
  group.add(ribbonMesh);

  // 5) Glowing miniature white-gold origami guide bird + warm golden halo
  const birdGeo = buildGuideBirdGeometry();
  const birdMat = new ShaderMaterial({
    name: 'WindGuideOrigamiBird',
    uniforms: {
      uTime: fxUniforms.uTime,
      uFlapSpeed: { value: 11.5 },
      uGlow: { value: 1.0 },
    },
    vertexShader: guideBirdVertexShader,
    fragmentShader: guideBirdFragmentShader,
    side: DoubleSide,
  });
  const birdMesh = new Mesh(birdGeo, birdMat);
  birdMesh.name = 'WindGuideOrigamiBird';
  birdMesh.visible = false;
  markEffect(birdMesh, { outline: true });
  group.add(birdMesh);

  const birdHaloGeo = new PlaneGeometry(2, 2);
  birdHaloGeo.deleteAttribute('normal');
  const birdHaloMat = new ShaderMaterial({
    name: 'WindGuideBirdHalo',
    uniforms: {
      uRadius: { value: 0.68 },
      uOpacity: { value: 0 },
    },
    vertexShader: birdHaloVertexShader,
    fragmentShader: birdHaloFragmentShader,
  });
  overlayBlending(birdHaloMat, true);
  const birdHaloMesh = new Mesh(birdHaloGeo, birdHaloMat);
  birdHaloMesh.name = 'WindGuideBirdHalo';
  birdHaloMesh.renderOrder = 9;
  birdHaloMesh.visible = false;
  markEffect(birdHaloMesh);
  group.add(birdHaloMesh);

  // Active state & scratch vectors (zero per-frame allocations)
  let waveCursor = 0;
  let guideActive = false;
  let guideStart = -100;
  let guideRawAngle = 0;
  let guideFlyAngle = 0;
  let guideNearTarget = false;
  let guideReachesTarget = false;
  let guideSwaySign = 1;
  let guidePhase = 0;
  let guideStartR = PLANET_RADIUS + 1.0;
  const guideStartN = new Vector3(0, 1, 0);
  const guideTargetN = new Vector3(0, 1, 0);
  const guideUAxis = new Vector3(1, 0, 0);
  const guideSideAxis = new Vector3(0, 0, 1);

  const unitN = new Vector3();
  const t1 = new Vector3();
  const t2 = new Vector3();
  const tmpN = new Vector3();
  const tmpP0 = new Vector3();
  const tmpP1 = new Vector3();
  const tmpUp = new Vector3();
  const tmpFwd = new Vector3();
  const tmpRight = new Vector3();
  const tmpBankUp = new Vector3();
  const tmpBasis = new Matrix4();
  const tmpMotePos = new Vector3();
  const tmpRibPos = new Vector3();
  const tmpRibNext = new Vector3();
  const tmpRibSide = new Vector3();
  const tmpRibUp = new Vector3();

  const smoothstep = (e0: number, e1: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };

  /** Evaluate the graceful curved great-circle path above rooftops at normalized progress s in [0, 1]. */
  const sampleGuideCurve = (s: number, time: number, outPos: Vector3, outUp: Vector3) => {
    const u = Math.min(1, Math.max(0, s));
    if (guideNearTarget) {
      // Celebratory upward circling flourish right above the nearby landmark
      const spiralAng = u * Math.PI * 3.0 + guidePhase;
      const orbitDist = 0.45 + 0.95 * Math.sin(u * Math.PI);
      const arcAng = orbitDist / PLANET_RADIUS;
      tmpN.copy(guideTargetN)
        .multiplyScalar(Math.cos(arcAng))
        .addScaledVector(guideUAxis, Math.cos(spiralAng) * Math.sin(arcAng))
        .addScaledVector(guideSideAxis, Math.sin(spiralAng) * Math.sin(arcAng))
        .normalize();
      const surfR = Math.max(world.sampleRadius(tmpN), SEA_RADIUS);
      const lift = smoothstep(0, 0.22, u);
      const r = guideStartR * (1 - lift) + (surfR + 2.4 + u * 1.9) * lift;
      outUp.copy(tmpN);
      outPos.copy(tmpN).multiplyScalar(r);
      return;
    }

    const flightSplit = guideReachesTarget ? 0.80 : 1.0;
    const uFlight = Math.min(1, u / flightSplit);
    const uOrbit = guideReachesTarget ? Math.max(0, (u - flightSplit) / (1 - flightSplit)) : 0;

    // Gentle ease-in-out flight progress along the great circle
    const ang = uFlight * guideFlyAngle;
    tmpN.copy(guideStartN)
      .multiplyScalar(Math.cos(ang))
      .addScaledVector(guideUAxis, Math.sin(ang))
      .normalize();

    // Organic wind sine-sway perpendicular to great circle (starts at 0 at launch so
    // the bird rises cleanly toward the landmark before weaving gently on the breeze)
    const swayEnv = Math.pow(Math.sin(uFlight * Math.PI), 1.4);
    const swayCycles = guideFlyAngle < 0.36 ? 1.25 : 1.75;
    const swayAmp = Math.min(1.18, Math.max(0.32, guideFlyAngle * PLANET_RADIUS * 0.085));
    const lateral = guideSwaySign * Math.sin(uFlight * Math.PI * swayCycles) * swayAmp * swayEnv;
    const latAng = lateral / PLANET_RADIUS;
    if (Math.abs(latAng) > 1e-5) {
      tmpN.multiplyScalar(Math.cos(latAng))
        .addScaledVector(guideSideAxis, Math.sin(latAng))
        .normalize();
    }

    // Upon arriving over the target landmark, sweep into a gentle glowing halo arc around it
    if (uOrbit > 0.0001) {
      const orbitR = 1.05 * Math.sin(uOrbit * Math.PI);
      const orbitArc = orbitR / PLANET_RADIUS;
      const orbitTheta = uOrbit * Math.PI * 2.15 + guidePhase;
      tmpN.copy(guideTargetN)
        .multiplyScalar(Math.cos(orbitArc))
        .addScaledVector(guideUAxis, Math.cos(orbitTheta) * Math.sin(orbitArc))
        .addScaledVector(guideSideAxis, Math.sin(orbitTheta) * Math.sin(orbitArc))
        .normalize();
    }

    const surfR = Math.max(world.sampleRadius(tmpN), SEA_RADIUS);
    const archBoost = Math.min(1.55, 0.55 + guideFlyAngle * 0.95) * Math.sin(uFlight * Math.PI);
    const windBreath = Math.sin(uFlight * 8.0 - time * 2.6 + guidePhase) * 0.15 * swayEnv;
    const arrivalLift = guideReachesTarget ? smoothstep(0.68, 1.0, uFlight) * 1.1 + uOrbit * 0.65 : 0;
    const cruiseR = surfR + 2.05 + archBoost + windBreath + arrivalLift;
    const launchBlend = Math.pow(smoothstep(0.0, 0.22, uFlight), 0.65);
    const r = guideStartR * (1 - launchBlend) + cruiseR * launchBlend;

    outUp.copy(tmpN);
    outPos.copy(tmpN).multiplyScalar(r);
  };

  const trigger = (origin: Vector3, normal: Vector3, targetNormal?: Vector3 | null) => {
    const now = fxUniforms.uTime.value;

    // 1) Launch curved-sphere expanding golden lantern pulse ring + 28 swirling sparkles
    const slot = waveCursor;
    waveCursor = (waveCursor + 1) % MAX_WAVES;

    unitN.copy(normal.lengthSq() > 1e-6 ? normal : origin).normalize();
    tangentFrame(unitN, t1, t2);

    ringOriginArr[slot * 3] = origin.x;
    ringOriginArr[slot * 3 + 1] = origin.y;
    ringOriginArr[slot * 3 + 2] = origin.z;
    ringNormalArr[slot * 3] = unitN.x;
    ringNormalArr[slot * 3 + 1] = unitN.y;
    ringNormalArr[slot * 3 + 2] = unitN.z;
    ringAxisAArr[slot * 3] = t1.x;
    ringAxisAArr[slot * 3 + 1] = t1.y;
    ringAxisAArr[slot * 3 + 2] = t1.z;
    ringAxisBArr[slot * 3] = t2.x;
    ringAxisBArr[slot * 3 + 1] = t2.y;
    ringAxisBArr[slot * 3 + 2] = t2.z;
    ringLifeArr[slot * 3] = now;
    ringLifeArr[slot * 3 + 1] = WAVE_DURATION;
    ringLifeArr[slot * 3 + 2] = rand();

    ringOriginAttr.needsUpdate = true;
    ringNormalAttr.needsUpdate = true;
    ringAxisAAttr.needsUpdate = true;
    ringAxisBAttr.needsUpdate = true;
    ringLifeAttr.needsUpdate = true;

    const baseSpark = slot * WAVE_SPARKS_PER_CALL;
    for (let i = 0; i < WAVE_SPARKS_PER_CALL; i++) {
      const idx = baseSpark + i;
      const baseAngle = (i / WAVE_SPARKS_PER_CALL) * Math.PI * 2 + (rand() - 0.5) * 0.24;
      const radialFactor = 0.68 + rand() * 0.42;
      const swirlSpeed = (i % 2 === 0 ? 1 : -1) * (0.65 + rand() * 1.15);
      const liftHeight = 0.42 + rand() * 1.15;

      wsPosArr[idx * 3] = origin.x;
      wsPosArr[idx * 3 + 1] = origin.y;
      wsPosArr[idx * 3 + 2] = origin.z;
      wsNorArr[idx * 3] = unitN.x;
      wsNorArr[idx * 3 + 1] = unitN.y;
      wsNorArr[idx * 3 + 2] = unitN.z;
      wsAxisAArr[idx * 3] = t1.x;
      wsAxisAArr[idx * 3 + 1] = t1.y;
      wsAxisAArr[idx * 3 + 2] = t1.z;
      wsAxisBArr[idx * 3] = t2.x;
      wsAxisBArr[idx * 3 + 1] = t2.y;
      wsAxisBArr[idx * 3 + 2] = t2.z;

      wsSparkArr[idx * 4] = baseAngle;
      wsSparkArr[idx * 4 + 1] = radialFactor;
      wsSparkArr[idx * 4 + 2] = swirlSpeed;
      wsSparkArr[idx * 4 + 3] = liftHeight;

      wsLifeArr[idx * 4] = now + rand() * 0.08;
      wsLifeArr[idx * 4 + 1] = WAVE_DURATION * (0.86 + rand() * 0.24);
      wsLifeArr[idx * 4 + 2] = 0.16 + rand() * 0.16;
      wsLifeArr[idx * 4 + 3] = rand();
    }
    wsPosAttr.needsUpdate = true;
    wsNorAttr.needsUpdate = true;
    wsAxisAAttr.needsUpdate = true;
    wsAxisBAttr.needsUpdate = true;
    wsSparkAttr.needsUpdate = true;
    wsLifeAttr.needsUpdate = true;

    // 2) Launch organic guiding golden wind-stream + miniature white-gold origami bird when targetNormal is given
    if (!targetNormal || targetNormal.lengthSq() < 1e-6) return;

    guideStartN.copy(origin.lengthSq() > 1e-6 ? origin : unitN).normalize();
    guideTargetN.copy(targetNormal).normalize();
    guideStartR = Math.max(origin.length(), PLANET_RADIUS + 0.35) + 0.12;

    const dot = Math.min(1, Math.max(-1, guideStartN.dot(guideTargetN)));
    guideRawAngle = Math.acos(dot);
    guideNearTarget = guideRawAngle < 0.045;

    if (guideNearTarget || guideRawAngle > Math.PI - 0.03) {
      guideUAxis.copy(sphereTangent(guideStartN));
    } else {
      guideUAxis.copy(guideTargetN).addScaledVector(guideStartN, -dot).normalize();
    }
    guideSideAxis.crossVectors(guideStartN, guideUAxis).normalize();

    const maxFlightAngle = 1.65;
    guideReachesTarget = !guideNearTarget && guideRawAngle <= maxFlightAngle;
    guideFlyAngle = Math.min(guideRawAngle, maxFlightAngle);
    guideSwaySign = rand() > 0.5 ? 1 : -1;
    guidePhase = rand() * Math.PI * 2;
    guideStart = now;
    guideActive = true;

    motePoints.visible = true;
    ribbonMesh.visible = true;
    birdMesh.visible = true;
    birdHaloMesh.visible = true;
  };

  const update = (time: number, _dt: number) => {
    if (!guideActive) return;
    const age = time - guideStart;
    if (age < 0 || age > GUIDE_DURATION) {
      guideActive = false;
      motePoints.visible = false;
      ribbonMesh.visible = false;
      birdMesh.visible = false;
      birdHaloMesh.visible = false;
      return;
    }

    const t = age / GUIDE_DURATION;
    // Leisurely graceful launch from the traveler's lantern, then sweeping cruise across rooftops
    const headS = Math.min(1, Math.pow(t, 1.18));
    const fadeIn = smoothstep(0.0, 0.08, t);
    const fadeOut = 1 - smoothstep(0.84, 1.0, t);
    const masterVis = fadeIn * fadeOut;

    // Update glowing miniature origami bird at stream head
    const eps = 0.012;
    const s0 = Math.min(0.988, headS);
    const s1 = Math.min(1.0, s0 + eps);
    sampleGuideCurve(s0, time, tmpP0, tmpUp);
    sampleGuideCurve(s1, time, tmpP1, tmpBankUp);

    tmpFwd.subVectors(tmpP1, tmpP0);
    if (tmpFwd.lengthSq() < 1e-8) tmpFwd.copy(guideUAxis);
    else tmpFwd.normalize();

    tmpRight.crossVectors(tmpUp, tmpFwd);
    if (tmpRight.lengthSq() < 1e-8) tangentFrame(tmpUp, tmpRight, tmpFwd);
    else tmpRight.normalize();
    tmpBankUp.crossVectors(tmpFwd, tmpRight).normalize();

    // Bank playfully with the wind sway
    const bank = Math.sin(headS * Math.PI * 3.0 + guidePhase) * 0.32 * guideSwaySign;
    const cb = Math.cos(bank);
    const sb = Math.sin(bank);
    tmpUp.copy(tmpBankUp).multiplyScalar(cb).addScaledVector(tmpRight, sb).normalize();
    tmpRight.crossVectors(tmpUp, tmpFwd).normalize();

    const birdScale = 0.96 * smoothstep(0.0, 0.08, t) * (1 - smoothstep(0.86, 1.0, t));
    tmpBasis.makeBasis(tmpRight, tmpUp, tmpFwd);
    birdMesh.position.copy(tmpP0);
    birdMesh.quaternion.setFromRotationMatrix(tmpBasis);
    birdMesh.scale.setScalar(Math.max(0.001, birdScale));
    birdMat.uniforms.uFlapSpeed.value = t < 0.22 ? 15.0 : 10.5;
    birdMat.uniforms.uGlow.value = 0.95 + 0.35 * Math.sin(time * 7.0);

    birdHaloMesh.position.copy(tmpP0);
    birdHaloMat.uniforms.uRadius.value = 0.82;
    birdHaloMat.uniforms.uOpacity.value = masterVis * (0.90 + 0.10 * Math.sin(time * 6.0));

    // Update silky golden wind-ribbon trailing behind the bird
    const tailLen = 0.56;
    const segStartS = Math.max(0, headS - tailLen);
    const segSpan = Math.max(0.001, headS - segStartS);
    for (let i = 0; i <= RIBBON_SEGMENTS; i++) {
      const frac = i / RIBBON_SEGMENTS; // 0 = tail, 1 = head (bird)
      const s = segStartS + frac * segSpan;
      const sNext = Math.min(1, s + 0.008);
      sampleGuideCurve(s, time, tmpRibPos, tmpRibUp);
      sampleGuideCurve(sNext, time, tmpRibNext, tmpBankUp);
      tmpFwd.subVectors(tmpRibNext, tmpRibPos);
      if (tmpFwd.lengthSq() < 1e-8) tmpFwd.copy(guideUAxis);
      else tmpFwd.normalize();
      tmpRibSide.crossVectors(tmpRibUp, tmpFwd);
      if (tmpRibSide.lengthSq() < 1e-8) tmpRibSide.copy(guideSideAxis);
      else tmpRibSide.normalize();

      // Gentle silk-like twist along the trailing golden ribbon
      const twist = frac * 3.4 - time * 2.2;
      const hw = (0.06 + 0.19 * Math.sin(frac * Math.PI)) * smoothstep(0, 0.10, t);
      const sx = tmpRibSide.x * Math.cos(twist) + tmpRibUp.x * Math.sin(twist) * 0.55;
      const sy = tmpRibSide.y * Math.cos(twist) + tmpRibUp.y * Math.sin(twist) * 0.55;
      const sz = tmpRibSide.z * Math.cos(twist) + tmpRibUp.z * Math.sin(twist) * 0.55;

      const vIdx = i * 6;
      ribbonPosArr[vIdx] = tmpRibPos.x - sx * hw;
      ribbonPosArr[vIdx + 1] = tmpRibPos.y - sy * hw;
      ribbonPosArr[vIdx + 2] = tmpRibPos.z - sz * hw;
      ribbonPosArr[vIdx + 3] = tmpRibPos.x + sx * hw;
      ribbonPosArr[vIdx + 4] = tmpRibPos.y + sy * hw;
      ribbonPosArr[vIdx + 5] = tmpRibPos.z + sz * hw;
    }
    ribbonPosAttr.needsUpdate = true;
    ribbonMat.uniforms.uOpacity.value = masterVis;

    // Update 26 streaming firefly motes dancing in a braided breeze wake behind the bird
    for (let i = 0; i < GUIDE_MOTE_COUNT; i++) {
      const lag = (i + 0.45) / GUIDE_MOTE_COUNT;
      const moteS = headS - lag * 0.60;
      if (moteS <= 0.001 || moteS >= 1.0) {
        moteAlphaArr[i] = 0;
        continue;
      }
      sampleGuideCurve(moteS, time, tmpMotePos, tmpRibUp);
      const swirlAngle = time * 4.2 + motePhases[i] + i * 0.9;
      const spread = moteRadii[i] * (0.45 + 0.85 * lag);
      const sNext = Math.min(1, moteS + 0.008);
      sampleGuideCurve(sNext, time, tmpRibNext, tmpBankUp);
      tmpFwd.subVectors(tmpRibNext, tmpMotePos);
      if (tmpFwd.lengthSq() < 1e-8) tmpFwd.copy(guideUAxis);
      else tmpFwd.normalize();
      tmpRibSide.crossVectors(tmpRibUp, tmpFwd);
      if (tmpRibSide.lengthSq() < 1e-8) tmpRibSide.copy(guideSideAxis);
      else tmpRibSide.normalize();

      tmpMotePos
        .addScaledVector(tmpRibSide, Math.cos(swirlAngle) * spread)
        .addScaledVector(tmpRibUp, Math.sin(swirlAngle) * spread * 0.72);

      motePosArr[i * 3] = tmpMotePos.x;
      motePosArr[i * 3 + 1] = tmpMotePos.y;
      motePosArr[i * 3 + 2] = tmpMotePos.z;

      const trailFade = (1 - lag * 0.68) * smoothstep(0.0, 0.06, moteS);
      moteAlphaArr[i] = masterVis * trailFade;
    }
    motePosAttr.needsUpdate = true;
    moteAlphaAttr.needsUpdate = true;
  };

  const activeCount = (time: number) => {
    let n = guideActive ? 1 : 0;
    for (let i = 0; i < MAX_WAVES; i++) {
      const start = ringLifeArr[i * 3];
      const dur = ringLifeArr[i * 3 + 1];
      if (dur > 0 && time >= start && time <= start + dur) n++;
    }
    return n;
  };

  return { group, trigger, update, activeCount };
}
