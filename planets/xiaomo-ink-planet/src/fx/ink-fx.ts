import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, DataTexture, DoubleSide, Group,
  InstancedBufferAttribute, InstancedMesh, LinearFilter, Matrix4, Mesh, PlaneGeometry,
  Points, RGBAFormat, ShaderMaterial, SRGBColorSpace, Texture, UnsignedByteType, Vector3,
} from 'three';
import { dir, PLANET_RADIUS, SEA_RADIUS } from '../chapter/data';
import type { FxFrame, InkFx } from '../contracts';
import { INK_PALETTE } from '../world/palette';
import { fxUniforms, markEffect, mulberry32, overlayBlending, tangentFrame } from './shared';

/** Build a soft wet-ink plum-blossom cat paw print texture (central pad + 4 toe beans
 * + delicate sumi-e ink stipple). Falls back cleanly to a DataTexture in headless Node tests. */
function createPawPrintTexture(): Texture {
  if (typeof document === 'undefined') {
    const data = new Uint8Array(4 * 4 * 4);
    for (let i = 0; i < 16; i++) {
      data[i * 4] = 28; data[i * 4 + 1] = 30; data[i * 4 + 2] = 34; data[i * 4 + 3] = 220;
    }
    const fallback = new DataTexture(data, 4, 4, RGBAFormat, UnsignedByteType);
    fallback.needsUpdate = true;
    return fallback;
  }

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const tex = new CanvasTexture(canvas);
    return tex;
  }

  ctx.clearRect(0, 0, size, size);
  const drawInkBlob = (cx: number, cy: number, rx: number, ry: number, rot = 0, alpha = 0.92) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    // Soft wet-ink bleed halo
    const halo = ctx.createRadialGradient(0, 0, Math.min(rx, ry) * 0.25, 0, 0, Math.max(rx, ry) * 1.28);
    halo.addColorStop(0, `rgba(26, 28, 32, ${alpha})`);
    halo.addColorStop(0.72, `rgba(34, 37, 43, ${alpha * 0.84})`);
    halo.addColorStop(1, 'rgba(34, 37, 43, 0)');
    ctx.fillStyle = halo;
    ctx.scale(rx, ry);
    ctx.beginPath();
    ctx.arc(0, 0, 1.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  // Central plum-blossom cushion pad (slightly trilobed)
  drawInkBlob(64, 78, 22, 17, 0, 0.94);
  drawInkBlob(52, 83, 12, 11, -0.25, 0.86);
  drawInkBlob(76, 83, 12, 11, 0.25, 0.86);

  // 4 cute oval toe beans fanning forward (+Y in texture = forward along paw)
  drawInkBlob(32, 52, 10, 13, -0.45, 0.92);
  drawInkBlob(52, 36, 10.5, 14, -0.14, 0.95);
  drawInkBlob(76, 36, 10.5, 14, 0.14, 0.95);
  drawInkBlob(96, 52, 10, 13, 0.45, 0.92);

  // Subtle organic sumi-e ink-speckle droplets
  const rand = mulberry32(8088);
  for (let i = 0; i < 18; i++) {
    const a = rand() * Math.PI * 2;
    const r = 34 + rand() * 24;
    const px = 64 + Math.cos(a) * r;
    const py = 62 + Math.sin(a) * r;
    const dr = 1.2 + rand() * 2.4;
    ctx.fillStyle = `rgba(30, 32, 36, ${0.28 + rand() * 0.35})`;
    ctx.beginPath();
    ctx.arc(px, py, dr, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// =============================================================================
// 1. POOLED 3D WET-INK PLUM-BLOSSOM PAW PRINTS (`stampPawPrint`)
// =============================================================================
const MAX_PAW_PRINTS = 56;
const PAW_LIFETIME = 9.2;

function createPawPrintSystem() {
  const pawTex = createPawPrintTexture();
  const geo = new PlaneGeometry(0.32, 0.32);
  const lifeArr = new Float32Array(MAX_PAW_PRINTS * 3); // x=start, y=dur, z=seed
  const lifeAttr = new InstancedBufferAttribute(lifeArr, 3);
  geo.setAttribute('aPawLife', lifeAttr);

  const mat = new ShaderMaterial({
    name: 'InkPawPrints',
    side: DoubleSide,
    userData: { noOutline: true, castShadow: false },
    uniforms: {
      uTime: fxUniforms.uTime,
      uMap: { value: pawTex },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aPawLife;
      uniform float uTime;
      varying vec2 vUv;
      varying float vAlpha;
      varying float vGrow;
      void main() {
        vUv = uv;
        float age = uTime - aPawLife.x;
        float dur = aPawLife.y;
        if (dur <= 0.01 || age < 0.0 || age > dur) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          vAlpha = 0.0;
          vGrow = 0.0;
          return;
        }
        float t = age / dur;
        // Quick wet-ink blot bloom in first 0.14s, crisp hold, gentle rice-paper fade over ~9.2s
        vGrow = mix(0.62, 1.05, smoothstep(0.0, 0.025, t));
        float fadeOut = 1.0 - smoothstep(0.58, 1.0, t);
        vAlpha = smoothstep(0.0, 0.015, t) * fadeOut * fadeOut * 0.86;
        vec3 pos = position * vGrow;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        if (vAlpha < 0.004) discard;
        vec4 s = texture2D(uMap, vUv);
        float a = s.a * vAlpha;
        if (a < 0.01) discard;
        gl_FragColor = vec4(s.rgb, a);
      }
    `,
  });
  overlayBlending(mat, false);

  const mesh = new InstancedMesh(geo, mat, MAX_PAW_PRINTS);
  mesh.name = 'InkPawPrints';
  mesh.renderOrder = 4;
  markEffect(mesh);

  const m = new Matrix4();
  for (let i = 0; i < MAX_PAW_PRINTS; i++) {
    m.identity();
    mesh.setMatrixAt(i, m);
  }
  mesh.instanceMatrix.needsUpdate = true;

  const up = new Vector3();
  const fwd = new Vector3();
  const right = new Vector3();
  const pos = new Vector3();
  let cursor = 0;

  return {
    mesh,
    stamp(position: Vector3, normal: Vector3, forward: Vector3, left: boolean) {
      const slot = cursor;
      cursor = (cursor + 1) % MAX_PAW_PRINTS;
      up.copy(normal).normalize();
      fwd.copy(forward).addScaledVector(up, -forward.dot(up));
      if (fwd.lengthSq() < 1e-6) tangentFrame(up, fwd, right);
      else fwd.normalize();
      right.crossVectors(fwd, up).normalize();

      // Offset subtly for left/right paw stride & lift cleanly 0.025u above roof/path surface
      pos.copy(position)
        .addScaledVector(right, left ? -0.085 : 0.085)
        .addScaledVector(up, 0.025);

      // PlaneGeometry has +Y up in UV (toes point toward +Y in canvas), +Z face normal
      m.makeBasis(right, fwd, up);
      m.setPosition(pos);
      mesh.setMatrixAt(slot, m);
      mesh.instanceMatrix.needsUpdate = true;

      lifeArr[slot * 3] = fxUniforms.uTime.value;
      lifeArr[slot * 3 + 1] = PAW_LIFETIME;
      lifeArr[slot * 3 + 2] = (slot * 0.37) % 1;
      lifeAttr.needsUpdate = true;
    },
  };
}

// =============================================================================
// 2. CALLIGRAPHIC MEOW CALL RING + VERMILION STAMP + FLOWING INK RIBBON
// =============================================================================
const MAX_MEOW_RINGS = 4;
const RIBBON_SEGMENTS = 44;

function createMeowCallSystem() {
  const group = new Group();
  group.name = 'InkMeowCallFx';

  // (A) Expanding calligraphic black-ink ring + vermilion seal pulse
  const ringGeo = new PlaneGeometry(2, 2);
  const ringLifeArr = new Float32Array(MAX_MEOW_RINGS * 3); // start, dur, seed
  const ringLifeAttr = new InstancedBufferAttribute(ringLifeArr, 3);
  ringGeo.setAttribute('aRingLife', ringLifeAttr);

  const ringMat = new ShaderMaterial({
    name: 'InkMeowRings',
    side: DoubleSide,
    userData: { noOutline: true, castShadow: false },
    uniforms: {
      uTime: fxUniforms.uTime,
      uInk: { value: new Color(INK_PALETTE.inkDeep) },
      uVermilion: { value: new Color(INK_PALETTE.vermilionBright) },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aRingLife;
      uniform float uTime;
      varying vec2 vLocal;
      varying float vT;
      varying float vSeed;
      void main() {
        float age = uTime - aRingLife.x;
        float dur = aRingLife.y;
        if (dur <= 0.01 || age < 0.0 || age > dur) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          vLocal = vec2(0.0);
          vT = 1.0;
          vSeed = 0.0;
          return;
        }
        float t = age / dur;
        float radius = mix(0.28, 4.4, 1.0 - pow(1.0 - t, 2.4));
        vLocal = position.xy;
        vT = t;
        vSeed = aRingLife.z;
        vec3 local = vec3(position.xy * radius, 0.12 + t * 0.28);
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(local, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uInk, uVermilion;
      varying vec2 vLocal;
      varying float vT;
      varying float vSeed;
      void main() {
        if (vT >= 1.0) discard;
        float r = length(vLocal);
        if (r > 1.0) discard;
        float ang = atan(vLocal.y, vLocal.x);
        // Organic dry-brush calligraphy stroke thickness modulation
        float brushVar = 0.055 + 0.028 * sin(ang * 3.0 + vSeed * 12.0) + 0.014 * cos(ang * 7.0 - vT * 4.0);
        float bristle = 0.72 + 0.28 * sin(ang * 19.0 + vSeed * 31.0);
        float inkRing = exp(-pow((r - 0.86) / brushVar, 2.0)) * bristle;
        // Inner glowing vermilion stamp ring fading slightly earlier
        float vermRing = exp(-pow((r - 0.56) / 0.048, 2.0)) * (1.0 - smoothstep(0.35, 0.85, vT));
        float fade = smoothstep(0.0, 0.08, vT) * pow(1.0 - vT, 1.45);
        float a = clamp((inkRing * 0.88 + vermRing * 0.92) * fade, 0.0, 0.92);
        if (a < 0.005) discard;
        vec3 col = mix(uInk, uVermilion, clamp(vermRing / max(inkRing + vermRing, 1e-4), 0.0, 1.0));
        gl_FragColor = vec4(col, a);
      }
    `,
  });
  overlayBlending(ringMat, false);

  const ringMesh = new InstancedMesh(ringGeo, ringMat, MAX_MEOW_RINGS);
  ringMesh.name = 'InkMeowRings';
  ringMesh.renderOrder = 7;
  markEffect(ringMesh);
  const idMat = new Matrix4();
  for (let i = 0; i < MAX_MEOW_RINGS; i++) ringMesh.setMatrixAt(i, idMat);
  ringMesh.instanceMatrix.needsUpdate = true;
  group.add(ringMesh);

  // (B) Flowing calligraphic ink-brush ribbon curving over the sphere toward targetNormal!
  const vCount = (RIBBON_SEGMENTS + 1) * 2;
  const ribbonPos = new Float32Array(vCount * 3);
  const ribbonUv = new Float32Array(vCount * 2);
  const ribbonIndices: number[] = [];
  for (let i = 0; i <= RIBBON_SEGMENTS; i++) {
    const u = i / RIBBON_SEGMENTS;
    ribbonUv[i * 4] = u; ribbonUv[i * 4 + 1] = 0;
    ribbonUv[i * 4 + 2] = u; ribbonUv[i * 4 + 3] = 1;
    if (i < RIBBON_SEGMENTS) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      ribbonIndices.push(a, c, b, b, c, d);
    }
  }
  const ribbonGeo = new BufferGeometry();
  const ribbonPosAttr = new BufferAttribute(ribbonPos, 3);
  ribbonGeo.setAttribute('position', ribbonPosAttr);
  ribbonGeo.setAttribute('uv', new BufferAttribute(ribbonUv, 2));
  ribbonGeo.setIndex(ribbonIndices);

  const ribbonMat = new ShaderMaterial({
    name: 'InkMeowRibbon',
    side: DoubleSide,
    userData: { noOutline: true, castShadow: false },
    uniforms: {
      uTime: fxUniforms.uTime,
      uStartTime: { value: -100 },
      uDuration: { value: 2.35 },
      uInk: { value: new Color(INK_PALETTE.inkDeep) },
      uVermilion: { value: new Color(INK_PALETTE.vermilionBright) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uStartTime, uDuration;
      uniform vec3 uInk, uVermilion;
      varying vec2 vUv;
      void main() {
        float age = uTime - uStartTime;
        if (age < 0.0 || age > uDuration) discard;
        float t = age / uDuration;
        // Travelling brushstroke head racing cleanly from Xiaomo toward targetNormal
        float head = smoothstep(0.0, 0.72, t) * 1.15;
        float tail = smoothstep(0.28, 1.0, t) * 1.15;
        float alongMask = smoothstep(tail - 0.16, tail + 0.06, vUv.x)
          * (1.0 - smoothstep(head - 0.12, head + 0.04, vUv.x));
        if (alongMask < 0.01) discard;

        // Tapered calligraphic ink stroke cross-section with dry-brush bristle streak
        float across = abs(vUv.y - 0.5) * 2.0;
        float taper = sin(clamp(vUv.x, 0.0, 1.0) * 3.14159);
        float bristle = 0.78 + 0.22 * sin(vUv.y * 22.0 + vUv.x * 16.0 - uTime * 5.0);
        float core = (1.0 - smoothstep(0.25, 0.92 * max(0.35, taper), across)) * bristle;

        // Vermilion leading tip + bold sumi-e ink body
        float leadTip = smoothstep(head - 0.24, head - 0.02, vUv.x);
        vec3 col = mix(uInk, uVermilion, clamp(leadTip * 0.92 + smoothstep(0.45, 0.85, across) * 0.35, 0.0, 1.0));
        float alpha = alongMask * core * (1.0 - smoothstep(0.72, 1.0, t)) * 0.90;
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  overlayBlending(ribbonMat, false);

  const ribbonMesh = new Mesh(ribbonGeo, ribbonMat);
  ribbonMesh.name = 'InkMeowRibbon';
  ribbonMesh.renderOrder = 8;
  markEffect(ribbonMesh);
  group.add(ribbonMesh);

  let ringCursor = 0;
  const uN = new Vector3(), t1 = new Vector3(), t2 = new Vector3(), mat = new Matrix4();
  const aDir = new Vector3(), bDir = new Vector3(), stepDir = new Vector3(), side = new Vector3(), centerP = new Vector3();

  return {
    group,
    trigger(origin: Vector3, originNormal: Vector3, targetNormal: Vector3) {
      const now = fxUniforms.uTime.value;
      const slot = ringCursor;
      ringCursor = (ringCursor + 1) % MAX_MEOW_RINGS;

      uN.copy(originNormal).normalize();
      tangentFrame(uN, t1, t2);
      mat.makeBasis(t1, t2, uN);
      mat.setPosition(origin);
      ringMesh.setMatrixAt(slot, mat);
      ringMesh.instanceMatrix.needsUpdate = true;

      ringLifeArr[slot * 3] = now;
      ringLifeArr[slot * 3 + 1] = 1.45;
      ringLifeArr[slot * 3 + 2] = (slot * 0.29 + now * 0.13) % 1;
      ringLifeAttr.needsUpdate = true;

      // Rebuild curved spherical ribbon geometry arching smoothly toward targetNormal
      aDir.copy(originNormal).normalize();
      bDir.copy(targetNormal).normalize();
      const dot = Math.max(-1, Math.min(1, aDir.dot(bDir)));
      const totalAngle = Math.acos(dot);
      // Clamp ribbon span to ~17u arc so it stays legible even for opposite-side cats!
      const maxArcAngle = 17.5 / PLANET_RADIUS;
      const arcAngle = Math.min(Math.max(totalAngle, 0.08), maxArcAngle);
      const axis = new Vector3().crossVectors(aDir, bDir);
      if (axis.lengthSq() < 1e-8) {
        tangentFrame(aDir, t1, t2);
        axis.copy(t1);
      } else {
        axis.normalize();
      }
      const startR = Math.max(origin.length(), PLANET_RADIUS);

      for (let i = 0; i <= RIBBON_SEGMENTS; i++) {
        const u = i / RIBBON_SEGMENTS;
        const ang = u * arcAngle;
        stepDir.copy(aDir).applyAxisAngle(axis, ang).normalize();
        const wave = Math.sin(u * Math.PI * 3.0) * 0.22 * Math.sin(u * Math.PI);
        const lift = 0.65 + Math.sin(u * Math.PI) * 2.15;
        side.copy(axis).multiplyScalar(1).normalize();
        centerP.copy(stepDir).multiplyScalar(startR + lift).addScaledVector(side, wave);

        const halfW = (0.22 + 0.34 * Math.sin(u * Math.PI)) * (1.0 - u * 0.22);
        // Slightly tilt ribbon cross-section 35° upward along stepDir so it reads boldly even from low behind-cat angles!
        const rSide = side.clone().multiplyScalar(0.82).addScaledVector(stepDir, 0.57).normalize();
        const o0 = i * 6;
        ribbonPos[o0] = centerP.x - rSide.x * halfW;
        ribbonPos[o0 + 1] = centerP.y - rSide.y * halfW;
        ribbonPos[o0 + 2] = centerP.z - rSide.z * halfW;
        ribbonPos[o0 + 3] = centerP.x + rSide.x * halfW;
        ribbonPos[o0 + 4] = centerP.y + rSide.y * halfW;
        ribbonPos[o0 + 5] = centerP.z + rSide.z * halfW;
      }
      ribbonPosAttr.needsUpdate = true;
      ribbonMat.uniforms.uStartTime.value = now;
    },
  };
}

// =============================================================================
// 3. INK DROPLET SPLATTER + FLUTTERING 3D INK BUTTERFLIES (`splatterInk`)
// =============================================================================
const MAX_SPLATTERS = 5;
const DROPS_PER_SPLATTER = 28;
const TOTAL_DROPS = MAX_SPLATTERS * DROPS_PER_SPLATTER;
const MAX_BUTTERFLIES = 24;

function buildButterflyGeometry(): BufferGeometry {
  // 2 double-sided angled wings (left wing x < 0, right wing x > 0) with UV for ink wing pattern
  // Left wing (2 triangles: upper forewing + lower hindwing) & Right wing mirror
  const pos = new Float32Array([
    // Left forewing
    0, 0, 0.04,   -0.22, 0.02, 0.14,   -0.16, 0.01, -0.02,
    // Left hindwing
    0, 0, -0.02,  -0.16, 0.01, -0.02,  -0.11, 0.0, -0.14,
    // Right forewing
    0, 0, 0.04,    0.16, 0.01, -0.02,   0.22, 0.02, 0.14,
    // Right hindwing
    0, 0, -0.02,   0.11, 0.0, -0.14,    0.16, 0.01, -0.02,
  ]);
  const uv = new Float32Array([
    0, 0.6,   1, 1.0,   0.8, 0.45,
    0, 0.45,  0.8, 0.45, 0.65, 0.0,
    0, 0.6,   0.8, 0.45, 1, 1.0,
    0, 0.45,  0.65, 0.0, 0.8, 0.45,
  ]);
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('uv', new BufferAttribute(uv, 2));
  return geo;
}

function createSplatterAndButterflies() {
  const rand = mulberry32(41731);
  const group = new Group();
  group.name = 'InkSplatterAndButterflies';

  // (A) Ink droplet splash Points
  const posArr = new Float32Array(TOTAL_DROPS * 3);
  const velArr = new Float32Array(TOTAL_DROPS * 3);
  const norArr = new Float32Array(TOTAL_DROPS * 3);
  const colArr = new Float32Array(TOTAL_DROPS * 3);
  const lifeArr = new Float32Array(TOTAL_DROPS * 4);

  const posAttr = new BufferAttribute(posArr, 3);
  const velAttr = new BufferAttribute(velArr, 3);
  const norAttr = new BufferAttribute(norArr, 3);
  const colAttr = new BufferAttribute(colArr, 3);
  const lifeAttr = new BufferAttribute(lifeArr, 4);

  const dropGeo = new BufferGeometry();
  dropGeo.setAttribute('position', posAttr);
  dropGeo.setAttribute('aVelocity', velAttr);
  dropGeo.setAttribute('aNormal', norAttr);
  dropGeo.setAttribute('aTint', colAttr);
  dropGeo.setAttribute('aLife', lifeAttr);

  const dropMat = new ShaderMaterial({
    name: 'InkSplatterDrops',
    userData: { noOutline: true, castShadow: false },
    uniforms: {
      uTime: fxUniforms.uTime,
      uPixelHeight: fxUniforms.uPixelHeight,
    },
    vertexShader: /* glsl */ `
      attribute vec3 aVelocity, aNormal, aTint;
      attribute vec4 aLife; // start, dur, size, seed
      uniform float uTime, uPixelHeight;
      varying float vAlpha;
      varying vec3 vTint;
      void main() {
        float age = uTime - aLife.x;
        float dur = aLife.y;
        if (dur <= 0.001 || age < 0.0 || age > dur) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          vAlpha = 0.0;
          vTint = vec3(0.0);
          return;
        }
        float t = age / dur;
        // Parabolic wet-ink arc splash under local radial gravity
        vec3 world = position + aVelocity * age - aNormal * (4.4 * age * age);
        vec4 mv = viewMatrix * vec4(world, 1.0);
        vAlpha = smoothstep(0.0, 0.06, t) * (1.0 - smoothstep(0.55, 1.0, t));
        vTint = aTint;
        float depth = max(-mv.z, 1.0);
        gl_PointSize = clamp(aLife.z * (1.0 - t * 0.35) * (uPixelHeight * 0.44) / depth, 3.0, 28.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying vec3 vTint;
      void main() {
        if (vAlpha < 0.005) discard;
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float drop = 1.0 - smoothstep(0.55, 0.98, r);
        gl_FragColor = vec4(vTint, drop * vAlpha * 0.92);
      }
    `,
  });
  overlayBlending(dropMat, false);

  const dropMesh = new Points(dropGeo, dropMat);
  dropMesh.name = 'InkSplatterDrops';
  dropMesh.renderOrder = 9;
  markEffect(dropMesh);
  group.add(dropMesh);

  // (B) Pooled 3D Fluttering Ink Butterflies (`水墨蝴蝶`, spiraling gracefully upward!)
  const bfGeo = buildButterflyGeometry();
  const bfOriginArr = new Float32Array(MAX_BUTTERFLIES * 3);
  const bfNormalArr = new Float32Array(MAX_BUTTERFLIES * 3);
  const bfAxisAArr = new Float32Array(MAX_BUTTERFLIES * 3);
  const bfLifeArr = new Float32Array(MAX_BUTTERFLIES * 4); // start, dur, speed, seed
  const bfTintArr = new Float32Array(MAX_BUTTERFLIES * 3);

  const bfOriginAttr = new InstancedBufferAttribute(bfOriginArr, 3);
  const bfNormalAttr = new InstancedBufferAttribute(bfNormalArr, 3);
  const bfAxisAAttr = new InstancedBufferAttribute(bfAxisAArr, 3);
  const bfLifeAttr = new InstancedBufferAttribute(bfLifeArr, 4);
  const bfTintAttr = new InstancedBufferAttribute(bfTintArr, 3);

  bfGeo.setAttribute('aOrigin', bfOriginAttr);
  bfGeo.setAttribute('aUp', bfNormalAttr);
  bfGeo.setAttribute('aAxisA', bfAxisAAttr);
  bfGeo.setAttribute('aLife', bfLifeAttr);
  bfGeo.setAttribute('aAccent', bfTintAttr);

  const bfMat = new ShaderMaterial({
    name: 'InkButterflies',
    side: DoubleSide,
    userData: { noOutline: true, castShadow: false },
    uniforms: {
      uTime: fxUniforms.uTime,
      uInk: { value: new Color(INK_PALETTE.inkDeep) },
      uPaper: { value: new Color(INK_PALETTE.paperLight) },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aOrigin, aUp, aAxisA, aAccent;
      attribute vec4 aLife; // start, dur, radiusScale, seed
      uniform float uTime;
      varying vec2 vUv;
      varying float vAlpha;
      varying vec3 vAccent;

      void main() {
        vUv = uv;
        vAccent = aAccent;
        float age = uTime - aLife.x;
        float dur = aLife.y;
        if (dur <= 0.01 || age < 0.0 || age > dur) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          vAlpha = 0.0;
          return;
        }
        float t = age / dur;
        float seed = aLife.w;

        // Expressive rapid wing flap (17 Hz) hinged along butterfly centerline (x = 0)
        float flap = sin(age * (16.0 + seed * 6.0) + seed * 19.0) * 0.92;
        float sideSign = position.x >= 0.0 ? 1.0 : -1.0;
        float absX = abs(position.x);
        vec3 wing = vec3(
          sideSign * absX * cos(flap),
          position.y + absX * sin(flap),
          position.z
        );

        // Graceful upward helical spiral along local normal
        vec3 up = normalize(aUp);
        vec3 axA = normalize(aAxisA);
        vec3 axB = normalize(cross(up, axA));
        float theta = seed * 6.28318 + age * (2.2 + seed * 0.9);
        float spiralR = (0.28 + t * 1.45) * aLife.z;
        float rise = 0.25 + age * (0.95 + seed * 0.35);

        vec3 center = aOrigin
          + up * rise
          + (axA * cos(theta) + axB * sin(theta)) * spiralR;

        // Orient butterfly forward along tangent of its spiral flight!
        vec3 fwd = normalize(-axA * sin(theta) + axB * cos(theta) + up * 0.28);
        vec3 right = normalize(cross(fwd, up));
        vec3 bUp = normalize(cross(right, fwd));

        float scale = mix(0.65, 1.25, smoothstep(0.0, 0.14, t)) * (1.0 - smoothstep(0.75, 1.0, t) * 0.4);
        vec3 world = center + (right * wing.x + bUp * wing.y + fwd * wing.z) * scale;
        vAlpha = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.68, 1.0, t));
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uInk, uPaper;
      varying vec2 vUv;
      varying float vAlpha;
      varying vec3 vAccent;
      void main() {
        if (vAlpha < 0.005) discard;
        // Sumi-e ink butterfly wing: dark charcoal border, translucent Xuan-paper center, tiny accent dot
        float wingOuter = smoothstep(0.35, 0.92, vUv.x);
        vec3 col = mix(uPaper, uInk, 0.35 + wingOuter * 0.65);
        float spot = 1.0 - smoothstep(0.08, 0.24, length(vUv - vec2(0.58, 0.64)));
        col = mix(col, vAccent, spot * 0.85);
        gl_FragColor = vec4(col, vAlpha * 0.92);
      }
    `,
  });
  overlayBlending(bfMat, false);

  const bfMesh = new InstancedMesh(bfGeo, bfMat, MAX_BUTTERFLIES);
  bfMesh.name = 'InkButterflies';
  bfMesh.renderOrder = 10;
  markEffect(bfMesh);
  const idMat = new Matrix4();
  for (let i = 0; i < MAX_BUTTERFLIES; i++) bfMesh.setMatrixAt(i, idMat);
  bfMesh.instanceMatrix.needsUpdate = true;
  group.add(bfMesh);

  let dropCursor = 0;
  let bfCursor = 0;
  const inkCol = new Color(INK_PALETTE.inkDeep);
  const vermCol = new Color(INK_PALETTE.vermilionBright);
  const paperGold = new Color('#e8c98a');
  const uN = new Vector3(), t1 = new Vector3(), t2 = new Vector3(), vel = new Vector3();

  return {
    group,
    splatter(position: Vector3, normal: Vector3, vermilion = false) {
      const now = fxUniforms.uTime.value;
      uN.copy(normal).normalize();
      tangentFrame(uN, t1, t2);

      // 1) 28 ink splash droplets
      const slot = dropCursor;
      dropCursor = (dropCursor + 1) % MAX_SPLATTERS;
      const base = slot * DROPS_PER_SPLATTER;
      for (let i = 0; i < DROPS_PER_SPLATTER; i++) {
        const idx = base + i;
        const a = (i / DROPS_PER_SPLATTER) * Math.PI * 2 + (rand() - 0.5) * 0.35;
        const spd = 1.1 + rand() * 2.5;
        const upSpd = 1.8 + rand() * 2.6;
        vel.copy(uN).multiplyScalar(upSpd)
          .addScaledVector(t1, Math.cos(a) * spd)
          .addScaledVector(t2, Math.sin(a) * spd);

        posArr[idx * 3] = position.x + uN.x * 0.16;
        posArr[idx * 3 + 1] = position.y + uN.y * 0.16;
        posArr[idx * 3 + 2] = position.z + uN.z * 0.16;
        velArr[idx * 3] = vel.x; velArr[idx * 3 + 1] = vel.y; velArr[idx * 3 + 2] = vel.z;
        norArr[idx * 3] = uN.x; norArr[idx * 3 + 1] = uN.y; norArr[idx * 3 + 2] = uN.z;

        const useRed = vermilion && i % 3 === 0;
        const c = useRed ? vermCol : inkCol;
        colArr[idx * 3] = c.r; colArr[idx * 3 + 1] = c.g; colArr[idx * 3 + 2] = c.b;

        lifeArr[idx * 4] = now + rand() * 0.04;
        lifeArr[idx * 4 + 1] = 0.72 + rand() * 0.45;
        lifeArr[idx * 4 + 2] = 0.11 + rand() * 0.14;
        lifeArr[idx * 4 + 3] = rand();
      }
      posAttr.needsUpdate = true;
      velAttr.needsUpdate = true;
      norAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
      lifeAttr.needsUpdate = true;

      // 2) 4 fluttering 3D ink butterflies spiraling gracefully upward (`concept-gameplay.png`!)
      for (let b = 0; b < 4; b++) {
        const bSlot = bfCursor;
        bfCursor = (bfCursor + 1) % MAX_BUTTERFLIES;
        bfOriginArr[bSlot * 3] = position.x + uN.x * 0.24;
        bfOriginArr[bSlot * 3 + 1] = position.y + uN.y * 0.24;
        bfOriginArr[bSlot * 3 + 2] = position.z + uN.z * 0.24;
        bfNormalArr[bSlot * 3] = uN.x; bfNormalArr[bSlot * 3 + 1] = uN.y; bfNormalArr[bSlot * 3 + 2] = uN.z;
        bfAxisAArr[bSlot * 3] = t1.x; bfAxisAArr[bSlot * 3 + 1] = t1.y; bfAxisAArr[bSlot * 3 + 2] = t1.z;
        bfLifeArr[bSlot * 4] = now + b * 0.06;
        bfLifeArr[bSlot * 4 + 1] = 3.2 + rand() * 0.9;
        bfLifeArr[bSlot * 4 + 2] = 0.85 + rand() * 0.45;
        bfLifeArr[bSlot * 4 + 3] = rand();

        const accent = (vermilion || b === 0) ? vermCol : paperGold;
        bfTintArr[bSlot * 3] = accent.r; bfTintArr[bSlot * 3 + 1] = accent.g; bfTintArr[bSlot * 3 + 2] = accent.b;
      }
      bfOriginAttr.needsUpdate = true;
      bfNormalAttr.needsUpdate = true;
      bfAxisAAttr.needsUpdate = true;
      bfLifeAttr.needsUpdate = true;
      bfTintAttr.needsUpdate = true;
    },
  };
}

// =============================================================================
// 4. RICE-INK KOI POND RIPPLES (`emitRipple`)
// =============================================================================
const MAX_INK_RIPPLES = 16;

function createInkPondRipples() {
  const rand = mulberry32(99123);
  const geo = new PlaneGeometry(2, 2, 4, 4);
  const centerArr = new Float32Array(MAX_INK_RIPPLES * 3);
  const axisAArr = new Float32Array(MAX_INK_RIPPLES * 3);
  const axisBArr = new Float32Array(MAX_INK_RIPPLES * 3);
  const lifeArr = new Float32Array(MAX_INK_RIPPLES * 4);

  const centerAttr = new InstancedBufferAttribute(centerArr, 3);
  const axisAAttr = new InstancedBufferAttribute(axisAArr, 3);
  const axisBAttr = new InstancedBufferAttribute(axisBArr, 3);
  const lifeAttr = new InstancedBufferAttribute(lifeArr, 4);

  geo.setAttribute('aCenter', centerAttr);
  geo.setAttribute('aAxisA', axisAAttr);
  geo.setAttribute('aAxisB', axisBAttr);
  geo.setAttribute('aLife', lifeAttr);

  const mat = new ShaderMaterial({
    name: 'InkPondRipples',
    side: DoubleSide,
    userData: { noOutline: true, castShadow: false },
    uniforms: {
      uTime: fxUniforms.uTime,
      uSeaRadius: { value: SEA_RADIUS },
      uFoam: { value: new Color(INK_PALETTE.waterFoam) },
      uInkTint: { value: new Color(INK_PALETTE.waterMid) },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aCenter, aAxisA, aAxisB;
      attribute vec4 aLife;
      uniform float uTime, uSeaRadius;
      varying vec2 vLocal;
      varying float vT;
      void main() {
        float age = uTime - aLife.x;
        float dur = aLife.y;
        if (dur <= 0.01 || age < 0.0 || age > dur) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          vLocal = vec2(0.0);
          vT = 1.0;
          return;
        }
        float t = age / dur;
        float maxR = mix(0.14, aLife.z, 1.0 - pow(1.0 - t, 2.1));
        vec2 local = position.xy;
        float rUnit = length(local);
        vec3 dirN = aCenter;
        if (rUnit > 1e-4) {
          float arcAng = (rUnit * maxR) / uSeaRadius;
          vec2 rad = local / rUnit;
          vec3 tang = aAxisA * rad.x + aAxisB * rad.y;
          dirN = normalize(aCenter * cos(arcAng) + tang * sin(arcAng));
        }
        vec3 world = dirN * (uSeaRadius + 0.028);
        vLocal = local;
        vT = t;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uFoam, uInkTint;
      varying vec2 vLocal;
      varying float vT;
      void main() {
        if (vT >= 1.0) discard;
        float r = length(vLocal);
        if (r > 1.0) discard;
        float ring1 = exp(-pow((r - 0.86) / 0.068, 2.0));
        float ring2 = exp(-pow((r - 0.52) / 0.075, 2.0)) * smoothstep(0.08, 0.34, vT) * 0.65;
        float fade = smoothstep(0.0, 0.08, vT) * pow(1.0 - vT, 1.45);
        float a = (ring1 + ring2) * fade * 0.78;
        if (a < 0.005) discard;
        vec3 col = mix(uInkTint, uFoam, clamp(ring1 * 0.85, 0.0, 1.0));
        gl_FragColor = vec4(col, a);
      }
    `,
  });
  overlayBlending(mat, false);

  const mesh = new InstancedMesh(geo, mat, MAX_INK_RIPPLES);
  mesh.name = 'InkPondRipples';
  mesh.renderOrder = 6;
  markEffect(mesh);
  const idMat = new Matrix4();
  for (let i = 0; i < MAX_INK_RIPPLES; i++) mesh.setMatrixAt(i, idMat);
  mesh.instanceMatrix.needsUpdate = true;

  const uN = new Vector3(), t1 = new Vector3(), t2 = new Vector3();
  let cursor = 0;

  return {
    mesh,
    emit(position: Vector3, normal: Vector3) {
      const slot = cursor;
      cursor = (cursor + 1) % MAX_INK_RIPPLES;
      uN.copy(position.lengthSq() > 1e-6 ? position : normal).normalize();
      tangentFrame(uN, t1, t2);
      centerArr[slot * 3] = uN.x; centerArr[slot * 3 + 1] = uN.y; centerArr[slot * 3 + 2] = uN.z;
      axisAArr[slot * 3] = t1.x; axisAArr[slot * 3 + 1] = t1.y; axisAArr[slot * 3 + 2] = t1.z;
      axisBArr[slot * 3] = t2.x; axisBArr[slot * 3 + 1] = t2.y; axisBArr[slot * 3 + 2] = t2.z;
      lifeArr[slot * 4] = fxUniforms.uTime.value;
      lifeArr[slot * 4 + 1] = 0.95;
      lifeArr[slot * 4 + 2] = 1.25 + rand() * 0.35;
      lifeArr[slot * 4 + 3] = rand();
      centerAttr.needsUpdate = true;
      axisAAttr.needsUpdate = true;
      axisBAttr.needsUpdate = true;
      lifeAttr.needsUpdate = true;
    },
  };
}

// =============================================================================
// 5. CELEBRATION PETAL & SPARKLE BURST (`burst`)
// =============================================================================
const MAX_BURSTS = 6;
const PARTS_PER_BURST = 36;
const TOTAL_BURST_PARTS = MAX_BURSTS * PARTS_PER_BURST;

function createInkBursts() {
  const rand = mulberry32(61907);
  const posArr = new Float32Array(TOTAL_BURST_PARTS * 3);
  const velArr = new Float32Array(TOTAL_BURST_PARTS * 3);
  const norArr = new Float32Array(TOTAL_BURST_PARTS * 3);
  const colArr = new Float32Array(TOTAL_BURST_PARTS * 3);
  const lifeArr = new Float32Array(TOTAL_BURST_PARTS * 4);

  const posAttr = new BufferAttribute(posArr, 3);
  const velAttr = new BufferAttribute(velArr, 3);
  const norAttr = new BufferAttribute(norArr, 3);
  const colAttr = new BufferAttribute(colArr, 3);
  const lifeAttr = new BufferAttribute(lifeArr, 4);

  const geo = new BufferGeometry();
  geo.setAttribute('position', posAttr);
  geo.setAttribute('aVelocity', velAttr);
  geo.setAttribute('aNormal', norAttr);
  geo.setAttribute('aTint', colAttr);
  geo.setAttribute('aLife', lifeAttr);

  const mat = new ShaderMaterial({
    name: 'InkCelebrationBurst',
    userData: { noOutline: true, castShadow: false },
    uniforms: {
      uTime: fxUniforms.uTime,
      uPixelHeight: fxUniforms.uPixelHeight,
    },
    vertexShader: /* glsl */ `
      attribute vec3 aVelocity, aNormal, aTint;
      attribute vec4 aLife;
      uniform float uTime, uPixelHeight;
      varying float vAlpha;
      varying vec3 vTint;
      void main() {
        float age = uTime - aLife.x;
        float dur = aLife.y;
        if (dur <= 0.001 || age < 0.0 || age > dur) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          vAlpha = 0.0;
          vTint = vec3(0.0);
          return;
        }
        float t = age / dur;
        float drag = (1.0 - exp(-age * 2.4)) / 2.4;
        vec3 swirl = cross(aNormal, aVelocity) * (0.26 * t * sin(age * 4.5 + aLife.w * 12.0));
        vec3 world = position + aVelocity * drag + swirl - aNormal * (0.16 * age * age);
        vec4 mv = viewMatrix * vec4(world, 1.0);
        vAlpha = smoothstep(0.0, 0.08, t) * pow(1.0 - smoothstep(0.32, 1.0, t), 1.4);
        vTint = aTint;
        float depth = max(-mv.z, 1.0);
        gl_PointSize = clamp(aLife.z * (1.0 - t * 0.4) * (uPixelHeight * 0.46) / depth, 3.0, 30.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying vec3 vTint;
      void main() {
        if (vAlpha < 0.004) discard;
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        // Soft plum-petal / star-ink spark silhouette
        float petal = 1.0 - smoothstep(0.35, 0.96, r);
        float glow = exp(-r * r * 5.0) * 0.55;
        gl_FragColor = vec4(vTint, clamp((petal * 0.8 + glow) * vAlpha, 0.0, 0.95));
      }
    `,
  });
  overlayBlending(mat, false);

  const mesh = new Points(geo, mat);
  mesh.name = 'InkCelebrationBurst';
  mesh.renderOrder = 10;
  markEffect(mesh);

  let cursor = 0;
  const baseCol = new Color();
  const paperWarm = new Color(INK_PALETTE.paperLight);
  const uN = new Vector3(), t1 = new Vector3(), t2 = new Vector3(), vel = new Vector3();

  return {
    mesh,
    burst(position: Vector3, normal: Vector3, colorHex = 0xdf4d3a, count = 28) {
      const now = fxUniforms.uTime.value;
      const slot = cursor;
      cursor = (cursor + 1) % MAX_BURSTS;
      const n = Math.min(PARTS_PER_BURST, Math.max(4, count));

      uN.copy(normal).normalize();
      tangentFrame(uN, t1, t2);
      baseCol.setHex(colorHex);

      const baseIdx = slot * PARTS_PER_BURST;
      for (let i = 0; i < PARTS_PER_BURST; i++) {
        const idx = baseIdx + i;
        if (i >= n) {
          lifeArr[idx * 4 + 1] = 0;
          continue;
        }
        const a = (i / n) * Math.PI * 2 + (rand() - 0.5) * 0.25;
        const spd = 0.8 + rand() * 2.1;
        const upSpd = 1.0 + rand() * 2.1;
        vel.copy(uN).multiplyScalar(upSpd)
          .addScaledVector(t1, Math.cos(a) * spd)
          .addScaledVector(t2, Math.sin(a) * spd);

        posArr[idx * 3] = position.x + uN.x * 0.25;
        posArr[idx * 3 + 1] = position.y + uN.y * 0.25;
        posArr[idx * 3 + 2] = position.z + uN.z * 0.25;
        velArr[idx * 3] = vel.x; velArr[idx * 3 + 1] = vel.y; velArr[idx * 3 + 2] = vel.z;
        norArr[idx * 3] = uN.x; norArr[idx * 3 + 1] = uN.y; norArr[idx * 3 + 2] = uN.z;

        const tint = baseCol.clone().lerp(paperWarm, rand() * 0.32);
        colArr[idx * 3] = tint.r; colArr[idx * 3 + 1] = tint.g; colArr[idx * 3 + 2] = tint.b;

        lifeArr[idx * 4] = now + rand() * 0.06;
        lifeArr[idx * 4 + 1] = 1.35 + rand() * 0.65;
        lifeArr[idx * 4 + 2] = 0.14 + rand() * 0.16;
        lifeArr[idx * 4 + 3] = rand();
      }
      posAttr.needsUpdate = true;
      velAttr.needsUpdate = true;
      norAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
      lifeAttr.needsUpdate = true;
    },
  };
}

// =============================================================================
// 6. AMBIENT VERMILION PLUM PETALS + FINALE SUMMIT MOON BLOOM (`setFinaleBloom`)
// =============================================================================
const PETAL_COUNT = 180;
const SUMMIT_DIR = dir(42, 6);

function createPetalAndFinaleBloom() {
  const rand = mulberry32(77319);
  const posArr = new Float32Array(PETAL_COUNT * 3);
  const seedArr = new Float32Array(PETAL_COUNT * 4); // phase, speed, size, tier (0=ambient, 1=finale)
  const colArr = new Float32Array(PETAL_COUNT * 3);

  const vermA = new Color(INK_PALETTE.vermilionBright);
  const vermB = new Color(INK_PALETTE.vermilion);
  const goldSpark = new Color('#ffe6a4');
  const p = new Vector3(), t1 = new Vector3(), t2 = new Vector3();
  tangentFrame(SUMMIT_DIR, t1, t2);

  for (let i = 0; i < PETAL_COUNT; i++) {
    const isAmbient = i < 48;
    if (isAmbient) {
      // Gentle sparse vermilion plum petals floating across Courtyard, Plum Lane & Rooftops
      const u = rand() * 2 - 1;
      const lon = rand() * Math.PI * 2;
      const rLat = Math.sqrt(Math.max(0, 1 - u * u));
      p.set(rLat * Math.sin(lon), u, rLat * Math.cos(lon)).normalize();
      const rad = PLANET_RADIUS + 1.6 + rand() * 3.8;
      p.multiplyScalar(rad);
    } else {
      // Rich swirling vermilion plum petals & luminous ink-gold sparkles crowning the Moon Pavilion summit!
      const ang = rand() * Math.PI * 2;
      const spread = 0.05 + rand() * 0.42;
      p.copy(SUMMIT_DIR)
        .multiplyScalar(Math.cos(spread))
        .addScaledVector(t1, Math.cos(ang) * Math.sin(spread))
        .addScaledVector(t2, Math.sin(ang) * Math.sin(spread))
        .normalize()
        .multiplyScalar(PLANET_RADIUS + 2.3 + rand() * 5.2);
    }
    posArr[i * 3] = p.x; posArr[i * 3 + 1] = p.y; posArr[i * 3 + 2] = p.z;
    seedArr[i * 4] = rand() * 6.283;
    seedArr[i * 4 + 1] = 0.45 + rand() * 0.85;
    seedArr[i * 4 + 2] = isAmbient ? (0.12 + rand() * 0.09) : (0.15 + rand() * 0.14);
    seedArr[i * 4 + 3] = isAmbient ? 0.0 : 1.0;

    const c = !isAmbient && i % 3 === 0 ? goldSpark : (i % 2 === 0 ? vermA : vermB);
    colArr[i * 3] = c.r; colArr[i * 3 + 1] = c.g; colArr[i * 3 + 2] = c.b;
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(posArr, 3));
  geo.setAttribute('aSeed', new BufferAttribute(seedArr, 4));
  geo.setAttribute('aColor', new BufferAttribute(colArr, 3));

  const mat = new ShaderMaterial({
    name: 'InkPlumPetalsBloom',
    userData: { noOutline: true, castShadow: false },
    uniforms: {
      uTime: fxUniforms.uTime,
      uPixelHeight: fxUniforms.uPixelHeight,
      uFinaleBloom: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed; // phase, speed, size, tier
      attribute vec3 aColor;
      uniform float uTime, uPixelHeight, uFinaleBloom;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vIsGold;
      void main() {
        float tier = aSeed.w;
        float vis = tier < 0.5 ? 1.0 : uFinaleBloom;
        if (vis < 0.01) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          vAlpha = 0.0;
          vColor = aColor;
          vIsGold = 0.0;
          return;
        }
        vec3 up = normalize(position);
        vec3 sideA = normalize(cross(up, vec3(0.27, 0.91, 0.31)));
        vec3 sideB = normalize(cross(up, sideA));
        float ph = uTime * aSeed.y + aSeed.x;
        float drift = tier < 0.5 ? 0.9 : 1.35;
        vec3 world = position
          + sideA * sin(ph * 0.7) * drift
          + sideB * cos(ph * 0.55) * drift
          + up * sin(ph * 0.9) * 0.45;
        vec4 mv = viewMatrix * vec4(world, 1.0);
        float depth = max(-mv.z, 1.0);
        gl_PointSize = clamp(aSeed.z * (uPixelHeight * 0.42) / depth, 3.0, 22.0);
        vColor = aColor;
        vAlpha = vis * (0.58 + 0.36 * sin(ph * 1.4));
        vIsGold = step(0.85, aColor.g);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      varying float vIsGold;
      void main() {
        if (vAlpha < 0.008) discard;
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        // Elongated plum petal vs crisp 4-point moon sparkle
        float petal = 1.0 - smoothstep(0.45, 0.95, length(vec2(p.x * 1.35, p.y)));
        float star = (exp(-abs(p.x) * 12.0) * exp(-abs(p.y) * 2.8) + exp(-abs(p.y) * 12.0) * exp(-abs(p.x) * 2.8)) * 0.9;
        float shape = mix(petal, max(petal * 0.55, star), vIsGold);
        if (shape < 0.04) discard;
        gl_FragColor = vec4(vColor, clamp(shape * vAlpha, 0.0, 0.92));
      }
    `,
  });
  overlayBlending(mat, false);

  const mesh = new Points(geo, mat);
  mesh.name = 'InkPlumPetalsBloom';
  mesh.renderOrder = 11;
  markEffect(mesh);

  let bloomTarget = 0;
  let bloomCurrent = 0;

  return {
    mesh,
    setFinaleBloom(active: boolean) {
      bloomTarget = active ? 1 : 0;
    },
    update(dt: number) {
      bloomCurrent += (bloomTarget - bloomCurrent) * (1 - Math.exp(-Math.max(0, dt) * 2.2));
      if (Math.abs(bloomCurrent - bloomTarget) < 0.002) bloomCurrent = bloomTarget;
      mat.uniforms.uFinaleBloom.value = bloomCurrent;
    },
  };
}

/** Complete Chinese ink-wash FX suite matching `InkFx` in `src/contracts.ts`.
 * Every overlay uses MRT-safe `overlayBlending` + `userData.noOutline = true` (zero dark ring artifacts!). */
export function createInkFx(): InkFx {
  const group = new Group();
  group.name = 'XiaomoInkFx';

  const pawPrints = createPawPrintSystem();
  const meowCall = createMeowCallSystem();
  const splatter = createSplatterAndButterflies();
  const ripples = createInkPondRipples();
  const bursts = createInkBursts();
  const petals = createPetalAndFinaleBloom();

  group.add(pawPrints.mesh, meowCall.group, splatter.group, ripples.mesh, bursts.mesh, petals.mesh);

  return {
    group,
    stampPawPrint(position, normal, forward, left) {
      pawPrints.stamp(position, normal, forward, left);
    },
    triggerMeowCall(origin, originNormal, targetNormal) {
      meowCall.trigger(origin, originNormal, targetNormal);
    },
    splatterInk(position, normal, vermilion = false) {
      splatter.splatter(position, normal, vermilion);
    },
    burst(position, normal, colorHex, count) {
      bursts.burst(position, normal, colorHex, count);
    },
    emitRipple(position, normal) {
      ripples.emit(position, normal);
    },
    setFinaleBloom(active) {
      petals.setFinaleBloom(active);
    },
    update(frame: FxFrame) {
      fxUniforms.uTime.value = frame.time;
      if (frame.playerPosition) fxUniforms.uPlayer.value.copy(frame.playerPosition);
      if (frame.playerNormal) fxUniforms.uPlayerUp.value.copy(frame.playerNormal);
      if (typeof window !== 'undefined' && window.innerHeight > 0) {
        fxUniforms.uPixelHeight.value = window.innerHeight;
      }
      petals.update(frame.dt);
    },
  };
}
