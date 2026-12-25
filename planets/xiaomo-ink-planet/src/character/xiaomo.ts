import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  ShaderMaterial,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from 'three';
import { overlayBlending } from '../art/blend';
import { toonShared } from '../art/toon';
import type { XiaomoMood, XiaomoPose } from '../contracts';
import { INK_PALETTE } from '../world/palette';

export interface XiaomoRig {
  group: Group;
  bodyRoot: Group;
  tailBase: Group;
  tailMid: Group;
  tailTip: Group;
  update(pose: XiaomoPose): void;
  setMoodOverride(mood: XiaomoMood | null): void;
}

/**
 * Bespoke velvety matte charcoal ink material (`#262626` per `规则.md`):
 * - Stays deep, rich charcoal ink from every angle (NEVER turns muddy brown under warm lanterns
 *   or splits into harsh grey shadow blotches across Xiaomo's back!).
 * - Subtle cool velvet crown sheen + delicate Xuan-paper backlit Fresnel rim so the rounded
 *   mound body, integrated ears, and curved brush tail always read cleanly.
 * - Declares world-space `varying vec3 vNormal` + `smoothInkNormal = true` for silky MRT outlines.
 */
export function createVelvetCharcoalMaterial(baseHex = '#232428', name = 'XiaomoVelvetInk'): ShaderMaterial {
  const mat = new ShaderMaterial({
    name,
    uniforms: {
      uBaseColor: { value: new Color(baseHex) },
      uLightPosition: toonShared.uLightPosition,
      uPaper: toonShared.uPaper,
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vWorldPosition;
      varying float vLocalUp;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorldPosition = world.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        vLocalUp = clamp(normal.y * 0.5 + 0.5, 0.0, 1.0);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uBaseColor;
      uniform vec3 uLightPosition;
      uniform vec3 uPaper;
      varying vec3 vNormal;
      varying vec3 vWorldPosition;
      varying float vLocalUp;
      void main() {
        vec3 n = normalize(vNormal);
        if (!gl_FrontFacing) n = -n;
        vec3 viewDir = normalize(cameraPosition - vWorldPosition);
        vec3 toLight = normalize(uLightPosition - vWorldPosition);
        vec3 radial = normalize(vWorldPosition);

        // Soft velvet charcoal modeling — zero muddy brown shift, zero harsh shadow crease
        float dome = clamp(dot(n, radial) * 0.5 + 0.5, 0.0, 1.0);
        float sunWrap = clamp(dot(n, toLight) * 0.5 + 0.5, 0.0, 1.0);
        vec3 inkDeep = uBaseColor * 0.86;
        vec3 inkVelvet = uBaseColor * vec3(1.10, 1.12, 1.17);
        vec3 color = mix(inkDeep, inkVelvet, dome * 0.65 + sunWrap * 0.35);

        // Delicate cool-charcoal crown highlight & crisp Xuan-paper rim edge so silhouette pops
        float fresnel = pow(1.0 - clamp(dot(n, viewDir), 0.0, 1.0), 3.4);
        float rimMask = smoothstep(0.18, 0.82, dome * 0.6 + sunWrap * 0.4);
        color += mix(vec3(0.16, 0.17, 0.20), uPaper * 0.32, 0.55) * fresnel * (0.28 + 0.45 * rimMask);

        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
  mat.userData.smoothInkNormal = true;
  mat.userData.planetShadowReceiver = false;
  mat.userData.castShadow = true;
  return mat;
}

/**
 * Smooth high-segment sculpted unified ink-mound body (`一团墨`) obeying `定妆照.png` & `规则.md`:
 * - Seamless head + body + triangular cat ears (ZERO neck, nose, whiskers, or blotchy noise!)
 * - Width ~1.65x height, plump low cheeks, crisp flat grounded mochi bottom, ears clearly higher than back.
 */
function buildXiaomoBodyGeometry(): BufferGeometry {
  const geo = new SphereGeometry(1, 64, 48);
  const pos = geo.getAttribute('position') as BufferAttribute;
  const v = new Vector3();

  const halfW = 0.485;
  const halfD = 0.465;
  const backHeight = 0.51;
  const baseY = 0.026;

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const sx = v.x;
    const sy = v.y;
    const sz = v.z;

    // Plump low cheeks (`equator near y=0.16`) & flat mochi base (`底边平`)
    let y: number;
    if (sy >= 0) {
      y = baseY + 0.138 + (backHeight - baseY - 0.138) * Math.pow(sy, 0.86);
    } else {
      const below = Math.min(1, -sy);
      y = baseY + 0.138 * Math.pow(1 - below, 0.42);
    }

    const heightFrac = Math.max(0, Math.min(1, (y - baseY) / (backHeight - baseY)));
    const widthProfile = 1.0 + 0.125 * (1 - heightFrac) * (1 - heightFrac) - 0.095 * heightFrac * heightFrac;
    const backBulge = sz < 0 ? 1.0 + 0.055 * (-sz) : 1.0 - 0.025 * sz;
    let x = sx * halfW * widthProfile;
    let z = sz * halfD * backBulge;

    // Soft smooth loaf back slope matching `侧面` in `定妆照.png`
    if (sy > 0.24 && sz < 0.08) {
      const backMask = Math.min(1, (-sz + 0.08) / 0.62) * Math.min(1, (sy - 0.24) / 0.55);
      const smoothMask = backMask * backMask * (3 - 2 * backMask);
      y -= smoothMask * 0.052;
    }

    // Smooth integrated triangular cat ears rising seamlessly above the back (`x = ±0.215, z = +0.135`)
    if (sy > 0.12) {
      const earZ = 0.138;
      const earX = 0.218;
      let earLift = 0;
      let earTiltZ = 0;
      let earTiltX = 0;
      for (const side of [-1, 1]) {
        const dx = (x - side * earX) / 0.195;
        const dz = (z - earZ) / 0.155;
        const r = Math.hypot(dx, dz);
        if (r < 1.0) {
          // Smooth C2 rounded triangular dome so ears look soft, organic, and ink-brushed
          const t = 1.0 - r;
          const dome = t * t * (3 - 2 * t);
          const peak = Math.pow(dome, 0.88) * 0.268;
          if (peak > earLift) {
            earLift = peak;
            earTiltZ = -peak * 0.14;
            earTiltX = side * peak * 0.055;
          }
        }
      }
      const midValley = Math.exp(-Math.pow(x / 0.11, 2) - Math.pow((z - earZ) / 0.19, 2));
      y += earLift - midValley * 0.022 * Math.max(0, sy);
      z += earTiltZ;
      x += earTiltX;
    }

    pos.setXYZ(i, x, y, z);
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Smooth 20-ring × 24-radial curved calligraphic brush tail (`一笔蓬松的飞白`) matching `定妆照.png`:
 * - Built by smooth parallel-transport lofting along a sweeping S-curve (ZERO chunky cone spikes or facet seams!)
 * - Sweeps gracefully up, back, and slightly toward `+X` (right in front view, left in rear view — exact `定妆照.png`!)
 * - Slim stem at the rump paper-gap -> lush plump ink-brush belly -> soft tapered calligraphic tip.
 */
function buildCalligraphicTailGeometry(): BufferGeometry {
  const curve = new CatmullRomCurve3([
    new Vector3(0.0, 0.0, 0.0),
    new Vector3(0.10, 0.16, -0.09),
    new Vector3(0.22, 0.42, -0.19),
    new Vector3(0.30, 0.68, -0.26),
    new Vector3(0.36, 0.85, -0.30),
  ]);

  const rings = 24;
  const radial = 24;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const upRef = new Vector3(0, 0, 1);
  const tangent = new Vector3();
  const prevTangent = new Vector3();
  const normal = new Vector3();
  const binormal = new Vector3();
  const point = new Vector3();
  const vert = new Vector3();

  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    curve.getPointAt(t, point);
    curve.getTangentAt(t, tangent).normalize();

    if (i === 0) {
      normal.crossVectors(tangent, upRef);
      if (normal.lengthSq() < 1e-4) normal.set(1, 0, 0);
      normal.normalize();
    } else {
      const axis = new Vector3().crossVectors(prevTangent, tangent);
      const sinA = axis.length();
      if (sinA > 1e-5) {
        axis.divideScalar(sinA);
        const angle = Math.asin(Math.min(1, sinA));
        normal.applyAxisAngle(axis, angle).normalize();
      }
    }
    prevTangent.copy(tangent);
    binormal.crossVectors(tangent, normal).normalize();

    // Smooth closed calligraphic brush profile (clean rounded base cap -> plump belly -> sleek closed tip)
    let env: number;
    if (i === 0 || i === rings) {
      env = 0.0015;
    } else if (t < 0.10) {
      const u = t / 0.10;
      env = 0.014 + 0.052 * Math.sin(u * Math.PI * 0.5);
    } else if (t < 0.70) {
      const u = (t - 0.10) / 0.60;
      env = 0.066 + 0.112 * Math.sin(u * Math.PI * 0.80);
    } else {
      const u = (t - 0.70) / 0.30;
      env = Math.max(0.002, 0.156 * Math.pow(Math.max(0, 1 - u), 0.88));
    }

    const rx = env * 0.88;
    const rz = env * 1.12;

    for (let j = 0; j <= radial; j++) {
      const u = j / radial;
      const theta = u * Math.PI * 2;
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);

      vert
        .copy(point)
        .addScaledVector(normal, cos * rx)
        .addScaledVector(binormal, sin * rz);

      positions.push(vert.x, vert.y, vert.z);
      uvs.push(u, t);
    }
  }

  const stride = radial + 1;
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Gently curve 2D eye vertices along -Z so wide solid cream eyes hug Xiaomo's cheek cleanly. */
function curveEyeToCheek(geo: BufferGeometry): BufferGeometry {
  const pos = geo.getAttribute('position') as BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    pos.setZ(i, -(x * x * 0.85 + y * y * 0.45));
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/** Build the 4 authentic `规则.md` solid cream eye shapes (`#FDFDE5`, ZERO pupils!). */
function createEyeGeometries(): Record<'halfMoon' | 'crescent' | 'round' | 'smug', BufferGeometry> {
  // 1. Signature `半月眼` (flat top, round bottom, wide & calm)
  const halfMoonShape = new Shape();
  const hw = 0.088;
  const hh = 0.050;
  halfMoonShape.moveTo(-hw, 0);
  halfMoonShape.lineTo(hw, 0);
  halfMoonShape.bezierCurveTo(hw * 0.85, -hh * 1.15, -hw * 0.85, -hh * 1.15, -hw, 0);
  const halfMoon = curveEyeToCheek(new ShapeGeometry(halfMoonShape, 20));

  // 2. Closed / blink / purr `月牙弯` (solid upward-curving crescent, never a thin line)
  const crescentShape = new Shape();
  const cw = 0.080;
  const ch = 0.028;
  crescentShape.moveTo(-cw, ch * 0.55);
  crescentShape.quadraticCurveTo(0, -ch * 1.08, cw, ch * 0.55);
  crescentShape.quadraticCurveTo(0, -ch * 0.22, -cw, ch * 0.55);
  const crescent = curveEyeToCheek(new ShapeGeometry(crescentShape, 20));

  // 3. Startled / jump / swipe `大圆眼` (big bright solid cream discs)
  const roundShape = new Shape();
  roundShape.absarc(0, -0.010, 0.064, 0, Math.PI * 2, false);
  const round = curveEyeToCheek(new ShapeGeometry(roundShape, 26));

  // 4. Smug / victory / finale `得意拱眼` (solid upward-dome half-circle!)
  const smugShape = new Shape();
  const sw = 0.082;
  const sh = 0.054;
  smugShape.moveTo(-sw, -0.018);
  smugShape.lineTo(sw, -0.018);
  smugShape.bezierCurveTo(sw * 0.86, sh * 1.08, -sw * 0.86, sh * 1.08, -sw, -0.018);
  const smug = curveEyeToCheek(new ShapeGeometry(smugShape, 20));

  return { halfMoon, crescent, round, smug };
}

/** Soft MRT-safe ink-wash contact shadow disc tucked right under Xiaomo's flat base. */
function createContactShadowMesh(): Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 14, 64, 64, 60);
  grad.addColorStop(0, 'rgba(28, 30, 34, 0.34)');
  grad.addColorStop(0.65, 'rgba(28, 30, 34, 0.14)');
  grad.addColorStop(1, 'rgba(28, 30, 34, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  const mat = new MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    opacity: 0.88,
  });
  overlayBlending(mat, false);
  mat.userData.noOutline = true;
  const mesh = new Mesh(new PlaneGeometry(1.18, 1.14), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.014;
  mesh.userData.noOutline = true;
  mesh.userData.ignoreDepthPrepass = true;
  return mesh;
}

/** Sweeping MRT-safe calligraphic ink-arc paw swipe FX (`E` / canvas click). */
function createSwipeSlashMesh(): { outer: Mesh; inner: Mesh } {
  const outerShape = new Shape();
  outerShape.moveTo(-0.46, 0.0);
  outerShape.quadraticCurveTo(0.05, 0.32, 0.48, -0.06);
  outerShape.quadraticCurveTo(0.06, 0.14, -0.46, 0.0);
  const outerGeo = new ShapeGeometry(outerShape, 24);
  const outerMat = new MeshBasicMaterial({
    color: INK_PALETTE.ink,
    transparent: true,
    opacity: 0,
    side: DoubleSide,
    depthWrite: false,
  });
  overlayBlending(outerMat, false);
  outerMat.userData.noOutline = true;
  const outer = new Mesh(outerGeo, outerMat);
  outer.rotation.x = -Math.PI * 0.40;
  outer.position.set(0.06, 0.25, 0.66);
  outer.userData.noOutline = true;
  outer.userData.ignoreDepthPrepass = true;

  const innerShape = new Shape();
  innerShape.moveTo(-0.32, 0.04);
  innerShape.quadraticCurveTo(0.04, 0.22, 0.36, -0.02);
  innerShape.quadraticCurveTo(0.04, 0.14, -0.32, 0.04);
  const innerGeo = new ShapeGeometry(innerShape, 20);
  const innerMat = new MeshBasicMaterial({
    color: '#fdfde5',
    transparent: true,
    opacity: 0,
    side: DoubleSide,
    depthWrite: false,
  });
  overlayBlending(innerMat, true);
  innerMat.userData.noOutline = true;
  const inner = new Mesh(innerGeo, innerMat);
  inner.rotation.x = -Math.PI * 0.40;
  inner.position.set(0.06, 0.27, 0.68);
  inner.userData.noOutline = true;
  inner.userData.ignoreDepthPrepass = true;

  return { outer, inner };
}

/**
 * Create playable 3D 小墨 (`Xiaomo`) strictly obeying `定妆照.png` & `规则.md`:
 * - Unified velvety charcoal `#232428` mound + seamless triangular ears (ZERO neck, nose, whiskers, pupils)
 * - Two rounded charcoal nub paws + subtle hind nubs with crisp `#FAF6EB` cream rim arcs
 * - Bright unlit `#FDFDE5` solid eyes (`halfMoon` / `crescent` / `round` / `smug`)
 * - Smooth 20-ring spline-lofted calligraphic dry-brush tail with authentic paper-air gap behind rump
 * - Volume-preserving squash-and-stretch physics + sweeping calligraphic paw-swipe FX
 */
export function createXiaomo(): XiaomoRig {
  const group = new Group();
  group.name = 'Xiaomo';

  const bodyRoot = new Group();
  group.add(bodyRoot);

  const charcoalMat = createVelvetCharcoalMaterial('#242529', 'XiaomoCharcoalVelvet');

  const rimMat = new MeshBasicMaterial({
    color: INK_PALETTE.xiaomoRimWhite,
    side: DoubleSide,
  });
  rimMat.userData.noOutline = true;

  const eyeMat = new MeshBasicMaterial({
    color: INK_PALETTE.xiaomoEyeCream,
    side: DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  eyeMat.userData.noOutline = true;

  const mouthCreamMat = new MeshBasicMaterial({
    color: INK_PALETTE.xiaomoEyeCream,
    side: DoubleSide,
  });
  mouthCreamMat.userData.noOutline = true;

  const tongueMat = new MeshBasicMaterial({
    color: '#e0a08a',
    side: DoubleSide,
  });
  tongueMat.userData.noOutline = true;

  // 1. Unified sculpted charcoal ink-mound body + seamless ears
  const bodyMesh = new Mesh(buildXiaomoBodyGeometry(), charcoalMat);
  bodyMesh.name = 'XiaomoBody';
  bodyMesh.castShadow = true;
  bodyRoot.add(bodyMesh);

  // 2. Rounded charcoal nub paws (`两只圆爪`) + crisp `#FAF6EB` rim arcs
  const buildPaw = (rx: number, ry: number, rz: number, rimRadius: number): Group => {
    const pawGroup = new Group();
    const nub = new Mesh(new SphereGeometry(1, 22, 16), charcoalMat);
    nub.scale.set(rx, ry, rz);
    nub.castShadow = true;
    pawGroup.add(nub);

    const rimArc = new Mesh(new TorusGeometry(rimRadius, 0.0085, 10, 22, Math.PI * 0.74), rimMat);
    rimArc.rotation.z = Math.PI * 0.13;
    rimArc.rotation.x = -0.14;
    rimArc.position.set(0, 0.003, rz * 0.30);
    rimArc.userData.noOutline = true;
    pawGroup.add(rimArc);
    return pawGroup;
  };

  const frontLeftPaw = buildPaw(0.090, 0.052, 0.084, 0.088);
  frontLeftPaw.position.set(-0.170, 0.044, 0.340);
  const frontRightPaw = buildPaw(0.090, 0.052, 0.084, 0.088);
  frontRightPaw.position.set(0.170, 0.044, 0.340);

  const backLeftPaw = buildPaw(0.078, 0.046, 0.078, 0.078);
  backLeftPaw.position.set(-0.220, 0.042, -0.252);
  const backRightPaw = buildPaw(0.078, 0.046, 0.078, 0.078);
  backRightPaw.position.set(0.220, 0.042, -0.252);

  bodyRoot.add(frontLeftPaw, frontRightPaw, backLeftPaw, backRightPaw);

  // 3. Extendable pure-charcoal paw-swipe mitten arm (`规则.md` #4: zero claws/pads!) + ink arc FX
  const swipeArmPivot = new Group();
  swipeArmPivot.position.set(0.20, 0.16, 0.28);
  swipeArmPivot.visible = false;
  const swipeArmMesh = new Mesh(new SphereGeometry(1, 20, 16), charcoalMat);
  swipeArmMesh.scale.set(0.082, 0.066, 0.25);
  swipeArmMesh.position.set(0, 0, 0.22);
  swipeArmMesh.castShadow = true;
  swipeArmPivot.add(swipeArmMesh);
  bodyRoot.add(swipeArmPivot);

  const swipeSlash = createSwipeSlashMesh();
  bodyRoot.add(swipeSlash.outer, swipeSlash.inner);

  // 4. Solid cream `#FDFDE5` eyes (`半月 / 月牙 / 大圆 / 得意拱眼`) hugging the curved charcoal face
  const eyeGeos = createEyeGeometries();
  const buildEyePair = (geo: BufferGeometry): Group => {
    const pair = new Group();
    for (const side of [-1, 1]) {
      const eye = new Mesh(geo, eyeMat);
      eye.position.set(side * 0.165, 0.204, 0.456);
      eye.rotation.y = side * 0.28;
      eye.rotation.x = -0.05;
      eye.userData.noOutline = true;
      pair.add(eye);
    }
    return pair;
  };

  const eyesHalfMoon = buildEyePair(eyeGeos.halfMoon);
  const eyesCrescent = buildEyePair(eyeGeos.crescent);
  const eyesRound = buildEyePair(eyeGeos.round);
  const eyesSmug = buildEyePair(eyeGeos.smug);
  eyesCrescent.visible = false;
  eyesRound.visible = false;
  eyesSmug.visible = false;

  const faceGroup = new Group();
  faceGroup.add(eyesHalfMoon, eyesCrescent, eyesRound, eyesSmug);
  bodyRoot.add(faceGroup);

  // 5. Meow open mouth (STRICTLY hidden in idle; solid cream oval + `#E0A08A` tongue ONLY on `R` Meow Call!)
  const meowMouth = new Group();
  meowMouth.position.set(0, 0.136, 0.428);
  meowMouth.visible = false;
  const mouthOuter = new Mesh(new SphereGeometry(0.036, 16, 12), mouthCreamMat);
  mouthOuter.scale.set(1.05, 0.85, 0.25);
  mouthOuter.userData.noOutline = true;
  const tongue = new Mesh(new SphereGeometry(0.022, 14, 10), tongueMat);
  tongue.scale.set(1.05, 0.65, 0.28);
  tongue.position.set(0, -0.014, 0.008);
  tongue.userData.noOutline = true;
  meowMouth.add(mouthOuter, tongue);
  bodyRoot.add(meowMouth);

  // 6. Smooth curved calligraphic brush tail with crisp paper-air gap behind rump (`留一道细纸缝`)
  const tailBase = new Group();
  tailBase.position.set(0.12, 0.12, -0.505);
  const tailMid = new Group();
  const tailTip = new Group();
  const tailPlume = new Mesh(buildCalligraphicTailGeometry(), charcoalMat);
  tailPlume.name = 'XiaomoTail';
  tailPlume.castShadow = true;
  tailMid.add(tailPlume, tailTip);
  tailBase.add(tailMid);
  bodyRoot.add(tailBase);

  // 7. Grounded ink contact shadow
  const shadow = createContactShadowMesh();
  group.add(shadow);
  group.userData.shadow = shadow;

  let blinkTimer = 3.2;
  let blinkRemaining = 0;
  let trotPhase = 0;
  let smoothVelTilt = 0;
  let moodOverride: XiaomoMood | null = null;
  let activeVisualMood: XiaomoMood = 'idle';

  const setEyeVisual = (mood: XiaomoMood) => {
    eyesHalfMoon.visible = mood === 'idle';
    eyesCrescent.visible = mood === 'blink' || mood === 'purr';
    eyesRound.visible = mood === 'startled';
    eyesSmug.visible = mood === 'smug';
    activeVisualMood = mood;
  };

  return {
    group,
    bodyRoot,
    tailBase,
    tailMid,
    tailTip,
    setMoodOverride(mood) {
      moodOverride = mood;
    },
    update(pose: XiaomoPose) {
      const { elapsed, dt, moving, airborne, verticalSpeed, swiping, calling, mood, turnTilt, squash = 0 } = pose;
      const moveAmt = Math.min(1.8, Math.max(0, moving));

      blinkTimer -= dt;
      if (blinkRemaining > 0) {
        blinkRemaining = Math.max(0, blinkRemaining - dt);
      } else if (blinkTimer <= 0) {
        blinkRemaining = 0.14;
        blinkTimer = 3.0 + ((Math.sin(elapsed * 1.7) * 0.5 + 0.5) * 2.5);
      }

      let targetMood: XiaomoMood = moodOverride ?? mood;
      if (!moodOverride) {
        if (swiping > 0.05 || (airborne && verticalSpeed > 1.2)) {
          targetMood = 'startled';
        } else if (targetMood === 'idle' && blinkRemaining > 0) {
          targetMood = 'blink';
        }
      }
      if (targetMood !== activeVisualMood) setEyeVisual(targetMood);

      const showMouth = calling > 0.12;
      meowMouth.visible = showMouth;
      if (showMouth) {
        const mouthPulse = 0.72 + 0.35 * Math.sin(calling * Math.PI * 3.0);
        meowMouth.scale.set(mouthPulse, mouthPulse * 1.1, 1);
      }

      trotPhase += dt * (4.5 + moveAmt * 8.4);
      const breath = Math.sin(elapsed * 2.5) * 0.016;
      const sq = Math.max(-0.26, Math.min(0.28, squash));
      const sySq = 1.0 + sq;
      const xzSq = 1.0 / Math.sqrt(Math.max(0.68, sySq));

      let sx = (1.0 + breath) * xzSq;
      let sy = (1.0 - breath * 1.1) * sySq;
      let sz = (1.0 + breath * 0.6) * xzSq;
      let hopY = 0;
      let pitchX = 0;
      let rollZ = -turnTilt * 0.24;

      if (airborne) {
        const vClamped = Math.max(-6, Math.min(8, verticalSpeed));
        sy *= 1.0 + Math.abs(vClamped) * 0.020;
        sz *= 1.0 + Math.max(0, vClamped) * 0.022;
        sx *= 1.0 - Math.abs(vClamped) * 0.012;
        pitchX = -vClamped * 0.038;
      } else if (moveAmt > 0.06) {
        const stride = Math.sin(trotPhase * 2);
        hopY = Math.max(0, stride) * 0.055 * Math.min(1.2, moveAmt);
        sy *= 1.0 + stride * 0.050 * Math.min(1, moveAmt);
        sz *= 1.0 - stride * 0.034 * Math.min(1, moveAmt);
        sx *= 1.0 - stride * 0.020 * Math.min(1, moveAmt);
        pitchX = Math.cos(trotPhase * 2) * 0.044 * Math.min(1, moveAmt);
        rollZ += Math.sin(trotPhase) * 0.054 * Math.min(1, moveAmt);
      }

      if (calling > 0.05) {
        const lift = Math.sin(Math.min(1, calling) * Math.PI);
        pitchX -= lift * 0.16;
        sy += lift * 0.06;
      }

      if (swiping > 0.02) {
        const s = Math.sin(swiping * Math.PI);
        pitchX += s * 0.14;
        rollZ -= s * 0.18;
        sz += s * 0.08;
      }

      bodyRoot.position.set(0, hopY, 0);
      bodyRoot.scale.set(sx, sy, sz);
      bodyRoot.rotation.set(pitchX, 0, rollZ);

      const pawAmp = airborne ? 0.02 : Math.min(1, moveAmt) * 0.042;
      const flCycle = Math.sin(trotPhase);
      const frCycle = Math.sin(trotPhase + Math.PI);
      const blCycle = Math.sin(trotPhase + Math.PI * 0.65);
      const brCycle = Math.sin(trotPhase + Math.PI * 1.65);

      frontLeftPaw.position.set(-0.170, 0.044 + Math.max(0, flCycle) * pawAmp, 0.340 + flCycle * pawAmp * 0.85);
      frontRightPaw.position.set(0.170, 0.044 + Math.max(0, frCycle) * pawAmp, 0.340 + frCycle * pawAmp * 0.85);
      backLeftPaw.position.set(-0.220, 0.042 + Math.max(0, blCycle) * pawAmp * 0.8, -0.252 + blCycle * pawAmp * 0.7);
      backRightPaw.position.set(0.220, 0.042 + Math.max(0, brCycle) * pawAmp * 0.8, -0.252 + brCycle * pawAmp * 0.7);

      if (swiping > 0.02) {
        const p = 1 - swiping;
        const reach = Math.sin(p * Math.PI);
        swipeArmPivot.visible = true;
        frontRightPaw.visible = false;
        swipeArmPivot.rotation.set(-0.18 * reach, 0.85 - p * 1.65, -0.15 * reach);
        swipeArmPivot.scale.set(1.0, 1.0, 0.72 + reach * 0.68);

        (swipeSlash.outer.material as MeshBasicMaterial).opacity = reach * 0.84;
        (swipeSlash.inner.material as MeshBasicMaterial).opacity = reach * 0.58;
        swipeSlash.outer.visible = true;
        swipeSlash.inner.visible = true;
        const arcZ = 0.62 - p * 1.24;
        swipeSlash.outer.rotation.z = arcZ;
        swipeSlash.inner.rotation.z = arcZ;
        swipeSlash.outer.scale.setScalar(0.86 + reach * 0.48);
        swipeSlash.inner.scale.setScalar(0.84 + reach * 0.46);
      } else {
        swipeArmPivot.visible = false;
        frontRightPaw.visible = true;
        swipeSlash.outer.visible = false;
        swipeSlash.inner.visible = false;
      }

      // Expressive smooth calligraphic brush tail sway responding naturally to velocity & turns
      smoothVelTilt += (turnTilt - smoothVelTilt) * (1 - Math.exp(-dt * 9));
      const puff = airborne || swiping > 0.1 || calling > 0.15 ? 1.15 : 1.0;
      const wagSpeed = 2.6 + moveAmt * 4.0 + (calling > 0.1 ? 5.2 : 0);
      const wagAmp = 0.24 + Math.min(1, moveAmt) * 0.15 + (calling > 0.1 ? 0.18 : 0);
      const wag = Math.sin(elapsed * wagSpeed) * wagAmp;

      tailBase.scale.set(puff, puff, puff);
      tailBase.rotation.set(
        -0.10 + (airborne ? -0.18 : moveAmt * 0.14) - (calling > 0.1 ? 0.18 : 0),
        wag * 0.55 - smoothVelTilt * 0.35,
        0.06 + wag * 0.44 - smoothVelTilt * 0.28,
      );
    },
  };
}
