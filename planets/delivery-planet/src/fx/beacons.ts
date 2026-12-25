import {
  BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, Group,
  Mesh, Points, RingGeometry, ShaderMaterial, Vector3,
} from 'three';
import { PLANET_RADIUS } from '../chapter/data';
import type { ActiveBeaconSpec, BeaconKind, FxFrame } from '../contracts';
import { sphereOrientation, sphereTangent } from '../sphere';
import { slerp } from '../world/layout';
import { terrainHeight } from '../world/terrain';
import { fxUniforms, markEffect, mulberry32, overlayBlending } from './shared';

const MAX_BEACONS = 6;
const PICKUP_COLOR = new Color('#ffca52');
const DROPOFF_COLOR = new Color('#37f08b');

const CHEVRON_COUNT = 14;
const ARC_SEGMENTS = 28;
const GUIDE_DURATION = 3.6;

const MAX_TURBO_SPARKS = 200;

/** Create a sleek flat V-shaped chevron (`>`) arrow in XZ plane pointing along +Z,
 * matching the golden street chevrons in `art/concepts/concept-gameplay.jpg`. */
function buildChevronGeometry(width = 1.02, length = 0.64, thickness = 0.19): BufferGeometry {
  const hw = width * 0.5;
  const tipZ = length * 0.5;
  const backZ = -length * 0.5;
  const innerTipZ = tipZ - thickness;
  const innerBackZ = backZ - thickness * 0.40;

  const positions = new Float32Array([
    // Left arm
    0, 0, tipZ,
    -hw, 0, backZ,
    -hw, 0, innerBackZ,
    0, 0, tipZ,
    -hw, 0, innerBackZ,
    0, 0, innerTipZ,
    // Right arm
    0, 0, tipZ,
    0, 0, innerTipZ,
    hw, 0, innerBackZ,
    0, 0, tipZ,
    hw, 0, innerBackZ,
    hw, 0, backZ,
  ]);
  const uvs = new Float32Array([
    0.5, 1, 0, 0, 0, 0.2,
    0.5, 1, 0, 0.2, 0.5, 0.8,
    0.5, 1, 0.5, 0.8, 1, 0.2,
    0.5, 1, 1, 0.2, 1, 0,
  ]);
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(positions, 3));
  geo.setAttribute('uv', new BufferAttribute(uvs, 2));
  return geo;
}

interface BeaconSlot {
  root: Group;
  pillar: Mesh;
  coreShaft: Mesh;
  groundRing: Mesh;
  upperRing: Mesh;
  pillarMat: ShaderMaterial;
  coreMat: ShaderMaterial;
  ringMat: ShaderMaterial;
  upperMat: ShaderMaterial;
  active: boolean;
  phase: number;
}

/** Architectural Delivery Beacons (crisp slender vertical light column + glowing floating halo ring
 * like `concept-gameplay.jpg`), Ground-Hugging Road Chevrons (`>>>`), Aerial Arc & Turbo Sparks.
 * ALL meshes strictly use additive `overlayBlending(mat, true)` + `markEffect()` so MRT
 * attachment 1 (`inkSurface`) stays 100% untouched (ZERO dark circular ring artifacts!). */
export function createBeaconsAndRouteFx() {
  const group = new Group();
  group.name = 'DeliveryBeaconsAndRouteFx';

  // =========================================================================
  // 1. ARCHITECTURAL DELIVERY BEACONS (Amber pickup / Emerald drop-off)
  // =========================================================================
  const pillarGeo = new CylinderGeometry(0.42, 0.68, 9.6, 28, 1, true);
  pillarGeo.translate(0, 4.8, 0);

  // Crisp inner needle shaft mirroring concept-gameplay.jpg's signature luminous center line
  const coreShaftGeo = new CylinderGeometry(0.055, 0.085, 8.8, 12, 1, true);
  coreShaftGeo.translate(0, 4.4, 0);

  const groundRingGeo = new RingGeometry(0.82, 1.24, 48, 1);
  groundRingGeo.rotateX(-Math.PI * 0.5);

  const upperRingGeo = new RingGeometry(0.84, 1.08, 48, 1);
  upperRingGeo.rotateX(-Math.PI * 0.5);

  const makePillarMat = (isCore: boolean) => {
    const mat = new ShaderMaterial({
      name: isCore ? 'DeliveryBeaconCoreShaft' : 'DeliveryBeaconPillar',
      side: DoubleSide,
      userData: { noOutline: true, castShadow: false },
      uniforms: {
        uTime: fxUniforms.uTime,
        uColor: { value: PICKUP_COLOR.clone() },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          float h = vUv.y;
          float vertFade = smoothstep(0.0, 0.06, h) * pow(1.0 - h, ${isCore ? '1.15' : '1.55'});
          float viewSoft = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), ${isCore ? '0.65' : '1.28'});
          float scan = 0.78 + 0.22 * sin(h * 16.0 - uTime * 4.2);
          float baseGlow = exp(-pow(h * 2.5, 2.0)) * ${isCore ? '0.52' : '0.32'};
          float a = (vertFade * (${isCore ? '0.56' : '0.26'} * viewSoft + ${isCore ? '0.18' : '0.09'}) * scan + baseGlow * viewSoft) * ${isCore ? '0.82' : '0.70'};
          if (a < 0.004) discard;
          vec3 col = mix(uColor, vec3(1.0, 0.99, 0.94), ${isCore ? '0.52' : 'baseGlow * 0.55'});
          gl_FragColor = vec4(col * ${isCore ? '1.50' : '1.30'}, clamp(a, 0.0, 0.88));
        }
      `,
    });
    overlayBlending(mat, true);
    return mat;
  };

  const makeRingMat = (dashed: boolean) => {
    const mat = new ShaderMaterial({
      name: dashed ? 'DeliveryBeaconGroundRing' : 'DeliveryBeaconUpperRing',
      side: DoubleSide,
      userData: { noOutline: true, castShadow: false },
      uniforms: {
        uTime: fxUniforms.uTime,
        uColor: { value: PICKUP_COLOR.clone() },
      },
      vertexShader: /* glsl */ `
        varying vec3 vLocal;
        void main() {
          vLocal = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uColor;
        varying vec3 vLocal;
        void main() {
          float r = length(vLocal.xz);
          float ang = atan(vLocal.z, vLocal.x);
          float pulse = 0.85 + 0.15 * sin(uTime * 3.8);
          float seg = ${dashed ? 'smoothstep(-0.18, 0.24, sin(ang * 4.0))' : '0.88 + 0.12 * sin(ang * 2.0)'};
          float rim = ${dashed
            ? 'exp(-pow((r - 1.03) / 0.14, 2.0))'
            : 'exp(-pow((r - 0.96) / 0.09, 2.0))'};
          float a = rim * (0.48 + 0.52 * seg) * pulse * ${dashed ? '0.84' : '0.94'};
          if (a < 0.005) discard;
          vec3 col = mix(uColor, vec3(1.0, 1.0, 0.95), rim * 0.52);
          gl_FragColor = vec4(col * 1.48, clamp(a, 0.0, 0.95));
        }
      `,
    });
    overlayBlending(mat, true);
    return mat;
  };

  const beaconSlots: BeaconSlot[] = [];
  for (let i = 0; i < MAX_BEACONS; i++) {
    const root = new Group();
    root.name = `DeliveryBeaconSlot:${i}`;
    root.visible = false;

    const pillarMat = makePillarMat(false);
    const pillar = new Mesh(pillarGeo, pillarMat);
    pillar.renderOrder = 7;
    markEffect(pillar);

    const coreMat = makePillarMat(true);
    const coreShaft = new Mesh(coreShaftGeo, coreMat);
    coreShaft.renderOrder = 7;
    markEffect(coreShaft);

    const ringMat = makeRingMat(true);
    const groundRing = new Mesh(groundRingGeo, ringMat);
    groundRing.position.y = 0.09;
    groundRing.renderOrder = 8;
    markEffect(groundRing);

    const upperMat = makeRingMat(false);
    const upperRing = new Mesh(upperRingGeo, upperMat);
    upperRing.position.y = 3.65;
    upperRing.renderOrder = 8;
    markEffect(upperRing);

    root.add(pillar, coreShaft, groundRing, upperRing);
    group.add(root);
    beaconSlots.push({
      root, pillar, coreShaft, groundRing, upperRing, pillarMat, coreMat, ringMat, upperMat,
      active: false, phase: i * 1.37,
    });
  }

  const tmpUp = new Vector3();
  const tmpFwd = new Vector3();

  const setBeacons = (beacons: ActiveBeaconSpec[]) => {
    for (let i = 0; i < MAX_BEACONS; i++) {
      const slot = beaconSlots[i];
      const spec = beacons[i];
      if (!spec) {
        slot.active = false;
        slot.root.visible = false;
        continue;
      }
      slot.active = true;
      slot.root.visible = true;
      tmpUp.copy(spec.normal).normalize();
      tmpFwd.copy(sphereTangent(tmpUp));
      slot.root.position.copy(spec.position);
      slot.root.quaternion.copy(sphereOrientation(tmpUp, tmpFwd));

      const tint = spec.kind === 'pickup' ? PICKUP_COLOR : DROPOFF_COLOR;
      slot.pillarMat.uniforms.uColor.value.copy(tint);
      slot.coreMat.uniforms.uColor.value.copy(tint);
      slot.ringMat.uniforms.uColor.value.copy(tint);
      slot.upperMat.uniforms.uColor.value.copy(tint);
    }
  };

  // =========================================================================
  // 2. ROUTE GUIDE — Subtle Ground-Hugging Neon Chevrons (`>>>`) + Aerial Arc
  // =========================================================================
  const guideGroup = new Group();
  guideGroup.name = 'DeliveryRouteGuide';
  guideGroup.visible = false;
  group.add(guideGroup);

  const chevronGeo = buildChevronGeometry(1.36, 0.78, 0.19);
  const chevronMeshes: Mesh[] = [];
  const chevronMats: ShaderMaterial[] = [];

  for (let i = 0; i < CHEVRON_COUNT; i++) {
    const mat = new ShaderMaterial({
      name: `RouteChevron:${i}`,
      side: DoubleSide,
      userData: { noOutline: true, castShadow: false },
      uniforms: {
        uColor: { value: PICKUP_COLOR.clone() },
        uAlpha: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uAlpha;
        varying vec2 vUv;
        void main() {
          if (uAlpha < 0.004) discard;
          float bright = 0.78 + 0.50 * vUv.y;
          vec3 col = mix(uColor, vec3(1.0, 0.99, 0.92), vUv.y * 0.45);
          gl_FragColor = vec4(col * 1.42 * bright, clamp(uAlpha, 0.0, 0.92));
        }
      `,
    });
    overlayBlending(mat, true);
    const mesh = new Mesh(chevronGeo, mat);
    mesh.renderOrder = 8;
    markEffect(mesh);
    guideGroup.add(mesh);
    chevronMeshes.push(mesh);
    chevronMats.push(mat);
  }

  const arcPositions = new Float32Array((ARC_SEGMENTS + 1) * 2 * 3);
  const arcUvs = new Float32Array((ARC_SEGMENTS + 1) * 2 * 2);
  const arcIndices: number[] = [];
  for (let i = 0; i <= ARC_SEGMENTS; i++) {
    const u = i / ARC_SEGMENTS;
    arcUvs[i * 4] = u;
    arcUvs[i * 4 + 1] = 0;
    arcUvs[i * 4 + 2] = u;
    arcUvs[i * 4 + 3] = 1;
    if (i < ARC_SEGMENTS) {
      const a = i * 2, b = i * 2 + 1, c = i * 2 + 2, d = i * 2 + 3;
      arcIndices.push(a, c, b, b, c, d);
    }
  }
  const arcGeo = new BufferGeometry();
  const arcPosAttr = new BufferAttribute(arcPositions, 3);
  arcGeo.setAttribute('position', arcPosAttr);
  arcGeo.setAttribute('uv', new BufferAttribute(arcUvs, 2));
  arcGeo.setIndex(arcIndices);

  const arcMat = new ShaderMaterial({
    name: 'DeliveryRouteArc',
    side: DoubleSide,
    userData: { noOutline: true, castShadow: false },
    uniforms: {
      uColor: { value: PICKUP_COLOR.clone() },
      uProgress: { value: 0 },
      uFade: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uProgress;
      uniform float uFade;
      varying vec2 vUv;
      void main() {
        if (uFade < 0.004) discard;
        float across = 1.0 - abs(vUv.y * 2.0 - 1.0);
        float core = pow(across, 1.7);
        float head = 1.0 - smoothstep(uProgress - 0.04, uProgress + 0.04, vUv.x);
        float trail = smoothstep(max(0.0, uProgress - 0.65), uProgress, vUv.x);
        float ends = smoothstep(0.0, 0.08, vUv.x) * (1.0 - smoothstep(0.88, 1.0, vUv.x));
        float a = core * (0.25 + 0.75 * trail) * head * ends * uFade * 0.72;
        if (a < 0.004) discard;
        vec3 col = mix(uColor, vec3(1.0, 0.98, 0.90), core * 0.45);
        gl_FragColor = vec4(col * 1.38, clamp(a, 0.0, 0.88));
      }
    `,
  });
  overlayBlending(arcMat, true);
  const arcMesh = new Mesh(arcGeo, arcMat);
  arcMesh.renderOrder = 9;
  markEffect(arcMesh);
  guideGroup.add(arcMesh);

  let guideStartTime = -100;
  let guideActiveCount = 0;

  const triggerRouteGuide = (
    origin: Vector3,
    originNormal: Vector3,
    targetNormal: Vector3,
    kind: BeaconKind,
  ) => {
    const startDir = (origin.lengthSq() > 1e-4 ? origin.clone() : originNormal.clone()).normalize();
    const endDir = targetNormal.clone().normalize();
    const dot = Math.max(-1, Math.min(1, startDir.dot(endDir)));
    const totalArc = Math.acos(dot) * PLANET_RADIUS;
    if (totalArc < 0.6) return;

    const tint = kind === 'pickup' ? PICKUP_COLOR : DROPOFF_COLOR;
    arcMat.uniforms.uColor.value.copy(tint);
    for (const m of chevronMats) m.uniforms.uColor.value.copy(tint);

    const maxSpan = Math.min(totalArc - 0.6, 20.5);
    const step = 1.36;
    const count = Math.max(2, Math.min(CHEVRON_COUNT, Math.floor(maxSpan / step)));
    guideActiveCount = count;

    for (let i = 0; i < CHEVRON_COUNT; i++) {
      const mesh = chevronMeshes[i];
      if (i >= count) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      const dist = 2.05 + i * step;
      const t = Math.min(0.98, dist / Math.max(totalArc, 1e-4));
      const tNext = Math.min(1.0, (dist + 0.45) / Math.max(totalArc, 1e-4));
      const d0 = slerp(startDir, endDir, t);
      const d1 = slerp(startDir, endDir, tNext);
      const fwd = sphereTangent(d0, d1.clone().sub(d0));
      const rad = terrainHeight(d0) + 0.13;
      mesh.position.copy(d0).multiplyScalar(rad);
      mesh.quaternion.copy(sphereOrientation(d0, fwd));
      const scale = 0.84 + 0.20 * (1 - i / Math.max(1, count));
      mesh.scale.setScalar(scale);
    }

    const arcSpan = Math.min(totalArc, 28.0);
    const arcFrac = arcSpan / Math.max(totalArc, 1e-4);
    const sideVec = new Vector3();
    for (let i = 0; i <= ARC_SEGMENTS; i++) {
      const u = i / ARC_SEGMENTS;
      const t = u * arcFrac;
      const d0 = slerp(startDir, endDir, t);
      const dNext = slerp(startDir, endDir, Math.min(1, t + 0.03));
      const fwd = sphereTangent(d0, dNext.clone().sub(d0));
      sideVec.crossVectors(d0, fwd).normalize();

      const lift = 1.10 + Math.sin(u * Math.PI) * 2.35;
      const centerR = Math.max(terrainHeight(d0), PLANET_RADIUS + 0.2) + lift;
      const halfW = 0.15 * (0.6 + 0.4 * Math.sin(u * Math.PI));
      const cx = d0.x * centerR, cy = d0.y * centerR, cz = d0.z * centerR;
      const o = i * 6;
      arcPositions[o] = cx - sideVec.x * halfW;
      arcPositions[o + 1] = cy - sideVec.y * halfW;
      arcPositions[o + 2] = cz - sideVec.z * halfW;
      arcPositions[o + 3] = cx + sideVec.x * halfW;
      arcPositions[o + 4] = cy + sideVec.y * halfW;
      arcPositions[o + 5] = cz + sideVec.z * halfW;
    }
    arcPosAttr.needsUpdate = true;
    arcGeo.computeBoundingSphere();

    guideStartTime = fxUniforms.uTime.value;
    guideGroup.visible = true;
  };

  // =========================================================================
  // 3. REAR-WHEEL TURBO SPARKS (Fiery Golden-Orange Exhaust Trail!)
  // =========================================================================
  const rand = mulberry32(99317);
  const spPos = new Float32Array(MAX_TURBO_SPARKS * 3);
  const spVel = new Float32Array(MAX_TURBO_SPARKS * 3);
  const spNorm = new Float32Array(MAX_TURBO_SPARKS * 3);
  const spLife = new Float32Array(MAX_TURBO_SPARKS * 4);
  const spPosAttr = new BufferAttribute(spPos, 3);
  const spVelAttr = new BufferAttribute(spVel, 3);
  const spNormAttr = new BufferAttribute(spNorm, 3);
  const spLifeAttr = new BufferAttribute(spLife, 4);

  const sparkGeo = new BufferGeometry();
  sparkGeo.setAttribute('position', spPosAttr);
  sparkGeo.setAttribute('aVelocity', spVelAttr);
  sparkGeo.setAttribute('aNormal', spNormAttr);
  sparkGeo.setAttribute('aLife', spLifeAttr);

  const sparkMat = new ShaderMaterial({
    name: 'DeliveryTurboSparks',
    userData: { noOutline: true, castShadow: false },
    uniforms: {
      uTime: fxUniforms.uTime,
      uPixelHeight: fxUniforms.uPixelHeight,
    },
    vertexShader: /* glsl */ `
      attribute vec3 aVelocity;
      attribute vec3 aNormal;
      attribute vec4 aLife;
      uniform float uTime;
      uniform float uPixelHeight;
      varying float vAlpha;
      varying float vHeat;
      void main() {
        float age = uTime - aLife.x;
        float dur = aLife.y;
        if (dur <= 0.001 || age < 0.0 || age > dur) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          vAlpha = 0.0;
          vHeat = 0.0;
          return;
        }
        float t = age / dur;
        vec3 world = position + aVelocity * age - aNormal * (1.85 * age * age);
        vec4 mv = viewMatrix * vec4(world, 1.0);
        vAlpha = smoothstep(0.0, 0.06, t) * pow(1.0 - t, 1.45);
        vHeat = clamp(aLife.w * (1.0 - t * 0.55), 0.0, 1.0);
        float depth = max(-mv.z, 0.8);
        gl_PointSize = clamp(aLife.z * (1.0 - t * 0.5) * (uPixelHeight * 0.42) / depth, 2.2, 26.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying float vHeat;
      void main() {
        if (vAlpha < 0.005) discard;
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float core = exp(-r * r * 11.0);
        float glow = exp(-r * r * 2.6) * 0.55;
        vec3 orange = vec3(1.0, 0.42, 0.14);
        vec3 gold = vec3(1.0, 0.82, 0.28);
        vec3 whiteHot = vec3(1.0, 0.98, 0.86);
        vec3 col = mix(orange, gold, vHeat);
        col = mix(col, whiteHot, core * 0.72);
        gl_FragColor = vec4(col * 1.5, clamp((core + glow) * vAlpha, 0.0, 0.96));
      }
    `,
  });
  overlayBlending(sparkMat, true);

  const sparkPoints = new Points(sparkGeo, sparkMat);
  sparkPoints.name = 'DeliveryTurboSparks';
  sparkPoints.renderOrder = 10;
  markEffect(sparkPoints);
  group.add(sparkPoints);

  let sparkCursor = 0;
  let sparkCarry = 0;
  const spRight = new Vector3();
  const spOrigin = new Vector3();
  const spDir = new Vector3();

  const emitTurboSpark = (origin: Vector3, normal: Vector3, forward: Vector3, intense: boolean, now: number) => {
    const idx = sparkCursor;
    sparkCursor = (sparkCursor + 1) % MAX_TURBO_SPARKS;

    spRight.crossVectors(normal, forward).normalize();
    const sideJitter = (rand() - 0.5) * (intense ? 1.85 : 0.95);
    const backSpeed = (intense ? 3.8 : 2.1) + rand() * (intense ? 3.2 : 1.4);
    const upSpeed = (intense ? 1.15 : 0.55) + rand() * (intense ? 1.6 : 0.75);

    spOrigin.copy(origin)
      .addScaledVector(forward, -0.58 - rand() * 0.16)
      .addScaledVector(normal, 0.12 + rand() * 0.08)
      .addScaledVector(spRight, (rand() - 0.5) * 0.24);

    spDir.copy(forward).multiplyScalar(-backSpeed)
      .addScaledVector(spRight, sideJitter)
      .addScaledVector(normal, upSpeed);

    spPos[idx * 3] = spOrigin.x;
    spPos[idx * 3 + 1] = spOrigin.y;
    spPos[idx * 3 + 2] = spOrigin.z;

    spVel[idx * 3] = spDir.x;
    spVel[idx * 3 + 1] = spDir.y;
    spVel[idx * 3 + 2] = spDir.z;

    spNorm[idx * 3] = normal.x;
    spNorm[idx * 3 + 1] = normal.y;
    spNorm[idx * 3 + 2] = normal.z;

    spLife[idx * 4] = now;
    spLife[idx * 4 + 1] = (intense ? 0.34 : 0.22) + rand() * 0.22;
    spLife[idx * 4 + 2] = (intense ? 0.16 : 0.10) + rand() * 0.14;
    spLife[idx * 4 + 3] = 0.45 + rand() * 0.55;
  };

  // =========================================================================
  // 4. PER-FRAME UPDATE
  // =========================================================================
  const update = (frame: FxFrame) => {
    const time = frame.time;
    const dt = Math.min(0.1, Math.max(0, frame.dt));

    for (const slot of beaconSlots) {
      if (!slot.active) continue;
      slot.groundRing.rotation.y = time * 1.25 + slot.phase;
      slot.upperRing.rotation.y = -time * 1.65 - slot.phase;
      slot.upperRing.position.y = 3.65 + Math.sin(time * 2.5 + slot.phase) * 0.22;
      const pulse = 1 + 0.05 * Math.sin(time * 3.4 + slot.phase);
      slot.groundRing.scale.set(pulse, 1, pulse);
    }

    const guideAge = time - guideStartTime;
    if (guideGroup.visible) {
      if (guideAge < 0 || guideAge > GUIDE_DURATION) {
        guideGroup.visible = false;
      } else {
        const t = guideAge / GUIDE_DURATION;
        const globalFade = Math.min(1, t / 0.10) * Math.pow(1 - Math.max(0, (t - 0.62) / 0.38), 1.4);
        const waveHead = (guideAge * 1.48) % 1.35;
        for (let i = 0; i < guideActiveCount; i++) {
          const frac = i / Math.max(1, guideActiveCount - 1);
          const wave = Math.exp(-Math.pow((frac - waveHead) / 0.26, 2));
          const base = 0.32 + 0.68 * wave;
          chevronMats[i].uniforms.uAlpha.value = base * globalFade;
        }
        arcMat.uniforms.uProgress.value = Math.min(1.08, guideAge * 0.92);
        arcMat.uniforms.uFade.value = globalFade;
      }
    }

    if (frame.riding && frame.playerPosition && frame.playerNormal && frame.playerForward) {
      const rate = frame.boosting ? 125 : (frame.playerSpeed > 7.6 ? 24 : 0);
      if (rate > 0) {
        sparkCarry += dt * rate;
        let emitted = 0;
        while (sparkCarry >= 1 && emitted < 12) {
          sparkCarry -= 1;
          emitTurboSpark(frame.playerPosition, frame.playerNormal, frame.playerForward, frame.boosting, time);
          emitted++;
        }
        if (emitted > 0) {
          spPosAttr.needsUpdate = true;
          spVelAttr.needsUpdate = true;
          spNormAttr.needsUpdate = true;
          spLifeAttr.needsUpdate = true;
        }
      }
    }
  };

  return { group, setBeacons, triggerRouteGuide, update };
}
