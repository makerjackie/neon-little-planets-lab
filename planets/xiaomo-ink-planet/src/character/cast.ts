import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from 'three';
import { overlayBlending } from '../art/blend';
import { createToonMaterial } from '../art/toon';
import { CAT_PROFILES, type CatId } from '../chapter/data';
import type { SurfaceAnchor, World } from '../contracts';
import type { CollisionWorld } from '../physics';
import { parallelTransport, sphereOrientation, sphereTangent, turnHeading } from '../sphere';
import { INK_PALETTE } from '../world/palette';
import { createVelvetCharcoalMaterial } from './xiaomo';

export const CAT_IDS: readonly CatId[] = ['baixuan', 'qingdai', 'zhusha', 'jiaomo'];

export interface CompanionCat {
  id: CatId;
  name: string;
  title: string;
  group: Group;
  bodyRoot: Group;
  headGroup: Group;
  tailGroup: Group;
  bandanaTails: Group[];
  legs: Group[];
  position: Vector3;
  normal: Vector3;
  forward: Vector3;
  homePosition: Vector3;
  homeNormal: Vector3;
  homeForward: Vector3;
  recruited: boolean;
  paradeIndex: number;
  moving: number;
  hopTimer: number;
  waveTimer: number;
  bubbleText: string | null;
  bubbleTimer: number;
  height: number;
}

interface TrailCrumb {
  position: Vector3;
  normal: Vector3;
  forward: Vector3;
  distFromStart: number;
}

/** Procedural dry-brush cinnabar tabby texture for 朱砂 (`zhusha.jpg`) with creamy belly & chest bib! */
function createZhushaTabbyTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = INK_PALETTE.zhushaFur;
  ctx.fillRect(0, 0, 256, 256);

  // Soft warm cream belly & lower chest wash
  const belly = ctx.createLinearGradient(0, 168, 0, 256);
  belly.addColorStop(0, 'rgba(246, 220, 188, 0)');
  belly.addColorStop(1, 'rgba(246, 220, 188, 0.92)');
  ctx.fillStyle = belly;
  ctx.fillRect(0, 168, 256, 88);

  // Bold dark-vermilion `#9c361e` dry-brush tabby stripes
  ctx.fillStyle = INK_PALETTE.zhushaStripe;
  for (let i = 0; i < 9; i++) {
    const x = 14 + i * 28;
    ctx.save();
    ctx.translate(x, 0);
    ctx.rotate((i % 2 === 0 ? 1 : -1) * 0.06);
    ctx.beginPath();
    ctx.moveTo(-6, 12);
    ctx.quadraticCurveTo(4, 92, -5, 184);
    ctx.quadraticCurveTo(8, 174, 10, 104);
    ctx.quadraticCurveTo(9, 44, 6, 12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.strokeStyle = 'rgba(130, 38, 20, 0.40)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 30; i++) {
    const x = (i * 37) % 256;
    const y = (i * 53) % 180;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 3, y + 22);
    ctx.stroke();
  }

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Procedural soft blue-grey & snowy-white two-tone coat texture for 青黛 (`qingdai.jpg`) — ZERO seam rings! */
function createQingdaiCoatTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = INK_PALETTE.qingdaiFur;
  ctx.fillRect(0, 0, 256, 256);

  // Snowy-cream soft chest, chin, and belly wash blended seamlessly into misty blue-grey back
  const grad = ctx.createLinearGradient(0, 120, 0, 256);
  grad.addColorStop(0, 'rgba(243, 240, 232, 0)');
  grad.addColorStop(0.42, 'rgba(243, 240, 232, 0.85)');
  grad.addColorStop(1, 'rgba(243, 240, 232, 1.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 120, 256, 136);

  // Subtle ink-wash fur dapple along upper coat
  ctx.fillStyle = 'rgba(84, 98, 112, 0.25)';
  for (let i = 0; i < 18; i++) {
    const x = (i * 41 + 17) % 256;
    const y = 24 + ((i * 29) % 86);
    ctx.beginPath();
    ctx.ellipse(x, y, 16, 8, (i % 3 - 1) * 0.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Ringed tabby tail texture for 朱砂's smooth curved spline-lofted tail! */
function createZhushaTailTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = INK_PALETTE.zhushaFur;
  ctx.fillRect(0, 0, 128, 256);

  ctx.fillStyle = INK_PALETTE.zhushaStripe;
  for (let y = 26; y < 236; y += 36) {
    ctx.beginPath();
    ctx.roundRect(0, y, 128, 15, 4);
    ctx.fill();
  }
  ctx.fillStyle = '#f3d4b4';
  ctx.fillRect(0, 232, 128, 24);

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Procedural blue-and-white indigo floral calico bandana texture for 青黛 (`qingdai.jpg`). */
function createQingdaiBandanaTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#3f607d';
  ctx.fillRect(0, 0, 128, 128);

  ctx.fillStyle = '#f5f0e3';
  for (let y = 12; y < 128; y += 26) {
    for (let x = 12; x < 128; x += 26) {
      const ox = y % 52 === 12 ? 0 : 12;
      const cx = (x + ox) % 128;
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * 3.5, y + Math.sin(a) * 3.5, 1.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** MRT-safe soft ink contact shadow disc under companion cats. */
function createCatShadow(scale = 0.88): Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 6, 32, 32, 30);
  grad.addColorStop(0, 'rgba(30, 32, 36, 0.28)');
  grad.addColorStop(0.7, 'rgba(30, 32, 36, 0.12)');
  grad.addColorStop(1, 'rgba(30, 32, 36, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  const mat = new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
  overlayBlending(mat, false);
  mat.userData.noOutline = true;
  const mesh = new Mesh(new PlaneGeometry(scale, scale * 1.15), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.015;
  mesh.userData.noOutline = true;
  mesh.userData.ignoreDepthPrepass = true;
  return mesh;
}

/**
 * ONE unified smooth sculpted organic cat torso (torso + plush chest + soft haunches in ONE seamless mesh!).
 * Eliminates all overlapping-sphere crease rings on 白宣, 青黛, 朱砂, and 焦墨!
 */
function buildOrganicCatTorsoGeometry(opts: {
  width: number;
  height: number;
  length: number;
  chestFullness: number;
  fluffiness: number;
}): BufferGeometry {
  const geo = new SphereGeometry(1, 36, 28);
  const pos = geo.getAttribute('position') as BufferAttribute;
  const v = new Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const sx = v.x;
    const sy = v.y;
    const sz = v.z;

    // Gentle pear/cat-body contour: plush chest forward (+Z), rounded haunches rear (-Z), soft flat belly
    const chestBoost = sz > 0 ? 1.0 + opts.chestFullness * sz * (0.65 - 0.35 * Math.abs(sy)) : 1.0;
    const flankPlush = 1.0 + opts.fluffiness * Math.max(0, 1 - sy * sy) * (1 - 0.3 * Math.abs(sz));
    const haunch = sz < -0.15 ? 1.0 + 0.08 * (-sz - 0.15) : 1.0;

    const x = sx * opts.width * flankPlush * haunch;
    let y = sy * opts.height * (sz > 0.25 ? 1.0 + 0.08 * (sz - 0.25) : 1.0);
    // Gently soften bottom belly curve
    if (sy < -0.55) {
      y += (-sy - 0.55) * opts.height * 0.18;
    }
    const z = sz * opts.length * chestBoost;

    pos.setXYZ(i, x, y, z);
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * ONE unified smooth sculpted organic cat head (head dome + soft rounded cheeks + gentle snout in ONE mesh!).
 * ZERO separate cheek/muzzle ball seam circles!
 */
function buildOrganicCatHeadGeometry(radius: number, cheekWidth: number, snoutDepth: number): BufferGeometry {
  const geo = new SphereGeometry(1, 32, 24);
  const pos = geo.getAttribute('position') as BufferAttribute;
  const v = new Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const sx = v.x;
    const sy = v.y;
    const sz = v.z;

    // Soft cute low cat cheeks (`sy` around `-0.25`)
    const cheekMask = Math.exp(-Math.pow((sy + 0.22) / 0.48, 2));
    const widthScale = 1.12 + cheekWidth * cheekMask;
    let x = sx * radius * widthScale;
    const y = sy * radius * 0.95;
    let z = sz * radius * 1.02;

    // Subtle sculpted lower snout contour (`sz > 0.45`, `sy < 0.05`) — organic curve, ZERO dark ring seam!
    if (sz > 0.35) {
      const muzzleMask = Math.exp(-Math.pow(sx / 0.52, 2) - Math.pow((sy + 0.26) / 0.44, 2));
      z += muzzleMask * snoutDepth * Math.max(0, sz - 0.35);
    }

    pos.setXYZ(i, x, y, z);
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Smooth closed spline-lofted tapered organic 3D cat tail (24 rings × 20 radial segments).
 * Ends taper smoothly to `0.0015` (ZERO pinhole dots, ZERO polygonal spikes, clean tabby UV mapping!).
 */
function buildSmoothTaperedTail(
  points: Vector3[],
  radiusFn: (t: number) => [number, number],
  rings = 24,
  radial = 20,
): BufferGeometry {
  const curve = new CatmullRomCurve3(points);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const upRef = new Vector3(1, 0, 0);
  const tangent = new Vector3();
  const prevTangent = new Vector3();
  const normal = new Vector3();
  const binormal = new Vector3();
  const pt = new Vector3();
  const vert = new Vector3();

  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    curve.getPointAt(t, pt);
    curve.getTangentAt(t, tangent).normalize();

    if (i === 0) {
      normal.crossVectors(tangent, upRef);
      if (normal.lengthSq() < 1e-4) normal.set(0, 0, 1);
      normal.normalize();
    } else {
      const axis = new Vector3().crossVectors(prevTangent, tangent);
      const sinA = axis.length();
      if (sinA > 1e-5) {
        axis.divideScalar(sinA);
        normal.applyAxisAngle(axis, Math.asin(Math.min(1, sinA))).normalize();
      }
    }
    prevTangent.copy(tangent);
    binormal.crossVectors(tangent, normal).normalize();

    const [rx, rz] = i === rings ? [0.0015, 0.0015] : i === 0 ? [0.002, 0.002] : radiusFn(t);
    for (let j = 0; j <= radial; j++) {
      const u = j / radial;
      const theta = u * Math.PI * 2;
      vert
        .copy(pt)
        .addScaledVector(normal, Math.cos(theta) * rx)
        .addScaledVector(binormal, Math.sin(theta) * rz);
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

/** Smooth sculpted organic cat ear (rounded soft silhouette, optional crisp battle-notch for 焦墨). */
function buildSculptedEarGeometry(width = 0.088, height = 0.20, depth = 0.068, notched = false): BufferGeometry {
  const geo = new SphereGeometry(1, 20, 16);
  const pos = geo.getAttribute('position') as BufferAttribute;
  const v = new Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const t = Math.max(0, Math.min(1, (v.y + 1) * 0.5));
    const taper = Math.pow(1 - t * 0.86, 0.72);
    let x = v.x * width * taper;
    const y = t * height;
    let z = v.z * depth * (0.55 + 0.45 * (1 - t)) - t * t * 0.022;
    if (v.z > 0 && t > 0.15 && t < 0.85) z *= 0.65;

    if (notched && x > 0.01 && t > 0.48 && t < 0.78) {
      const mid = 1 - Math.abs((t - 0.63) / 0.15);
      x -= Math.max(0, mid) * width * 0.56;
    }

    pos.setXYZ(i, x, y, z);
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/** Smooth curved ribbon cloth mesh for 青黛's fluttering calico bandana tails! */
function buildBandanaRibbonGeometry(length = 0.26, width = 0.072, curl = 0.055): BufferGeometry {
  const segs = 12;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const w = width * (0.45 + 0.65 * Math.sin(t * Math.PI * 0.75)) * (1 - t * 0.25);
    const x = t * length;
    const y = -t * t * 0.065 + Math.sin(t * Math.PI) * 0.018;
    const z = Math.sin(t * Math.PI * 1.15) * curl;

    positions.push(x, y + w * 0.5, z);
    uvs.push(t, 0);
    positions.push(x, y - w * 0.5, z + 0.008);
    uvs.push(t, 1);
  }

  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c);
    indices.push(b, d, c);
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Smooth curved organic fur-wisp tuft for 焦墨 (`jiaomo.jpg`) — ZERO spiky polygonal cones! */
function buildSmoothFurTuftGeometry(length = 0.19, radius = 0.048): BufferGeometry {
  return buildSmoothTaperedTail(
    [
      new Vector3(0, 0, 0),
      new Vector3(0.014, length * 0.45, -0.012),
      new Vector3(0.032, length, -0.028),
    ],
    t => {
      const r = radius * (t < 0.2 ? 0.55 + t * 2.25 : Math.pow(Math.max(0, 1 - (t - 0.2) / 0.8), 0.82));
      return [r * 0.9, r * 1.05];
    },
    10,
    12,
  );
}

/** Build a smooth, adorable, sculpted organic 3D companion cat matching its official reference photo. */
function buildCompanionMesh(id: CatId): {
  group: Group;
  bodyRoot: Group;
  headGroup: Group;
  tailGroup: Group;
  bandanaTails: Group[];
  legs: Group[];
  height: number;
} {
  const group = new Group();
  group.name = `Cat_${id}`;
  const bodyRoot = new Group();
  group.add(bodyRoot);

  const headGroup = new Group();
  const tailGroup = new Group();
  const bandanaTails: Group[] = [];
  const legs: Group[] = [];

  const isBaixuan = id === 'baixuan';
  const isQingdai = id === 'qingdai';
  const isZhusha = id === 'zhusha';
  const isJiaomo = id === 'jiaomo';

  const scaleAll = isJiaomo ? 0.88 : isZhusha ? 0.97 : 1.0;
  bodyRoot.scale.setScalar(scaleAll);

  // Materials — ALL set `smoothInkNormal = true` for silky outer outlines with ZERO polygon creases!
  const bodyMat = isJiaomo
    ? createVelvetCharcoalMaterial('#202227', 'CatBody_jiaomo')
    : createToonMaterial({
        color: isZhusha || isQingdai ? '#ffffff' : INK_PALETTE.baixuanFur,
        map: isZhusha ? createZhushaTabbyTexture() : isQingdai ? createQingdaiCoatTexture() : undefined,
        alwaysAlive: true,
        emissive: 0.08,
        hatch: 0,
        castShadow: true,
        name: `CatBody_${id}`,
      });
  bodyMat.userData.smoothInkNormal = true;

  const secondaryColor = isBaixuan
    ? '#c3c8cd'
    : isQingdai
      ? '#f3f0e8'
      : isZhusha
        ? '#f4d6b6'
        : '#2b2d34';
  const accentMat = createToonMaterial({
    color: secondaryColor,
    alwaysAlive: true,
    emissive: 0.06,
    hatch: 0,
    castShadow: true,
    name: `CatAccent_${id}`,
  });
  accentMat.userData.smoothInkNormal = true;

  const eyeColor = isBaixuan
    ? '#6c9ea2'
    : isQingdai
      ? '#27303a'
      : isZhusha
        ? '#f2ae3b'
        : INK_PALETTE.jiaomoEye;
  const eyeMat = new MeshBasicMaterial({ color: eyeColor, side: DoubleSide });
  eyeMat.userData.noOutline = true;

  const pupilMat = new MeshBasicMaterial({ color: '#1b1d22', side: DoubleSide });
  pupilMat.userData.noOutline = true;

  // 1. Unified Smooth Sculpted Organic Torso (ZERO intersecting flank/chest sphere circles!)
  const torsoGeo = buildOrganicCatTorsoGeometry({
    width: isZhusha ? 0.25 : isJiaomo ? 0.285 : 0.305,
    height: isZhusha ? 0.235 : isJiaomo ? 0.265 : 0.28,
    length: isZhusha ? 0.44 : isJiaomo ? 0.37 : 0.43,
    chestFullness: isZhusha ? 0.14 : 0.24,
    fluffiness: isBaixuan || isQingdai ? 0.14 : 0.04,
  });
  const torso = new Mesh(torsoGeo, bodyMat);
  torso.position.set(0, isJiaomo ? 0.32 : 0.35, 0.01);
  torso.castShadow = true;
  bodyRoot.add(torso);

  // Smooth sculpted ink-fur wisps for 焦墨 (`jiaomo.jpg`)
  if (isJiaomo) {
    const tuftGeo = buildSmoothFurTuftGeometry(0.19, 0.046);
    const tuftConfigs: [number, number, number, number, number, number, number][] = [
      [0, 0.49, -0.08, -0.65, 0, 0, 1.0],
      [0, 0.46, -0.22, -0.92, 0, 0, 0.90],
      [0.21, 0.38, 0.06, -0.15, 0, -0.82, 0.85],
      [-0.21, 0.38, 0.06, -0.15, 0, 0.82, 0.85],
    ];
    for (const [x, y, z, rx, ry, rz, sc] of tuftConfigs) {
      const tuft = new Mesh(tuftGeo, bodyMat);
      tuft.position.set(x, y, z);
      tuft.rotation.set(rx, ry, rz);
      tuft.scale.setScalar(sc);
      tuft.castShadow = true;
      bodyRoot.add(tuft);
    }
  }

  // Refined indigo floral calico bandana (`#3f607d`) sitting cleanly around 青黛's neck BELOW her face!
  if (isQingdai) {
    const bandanaMat = createToonMaterial({
      color: '#ffffff',
      map: createQingdaiBandanaTexture(),
      alwaysAlive: true,
      emissive: 0.14,
      hatch: 0,
      side: DoubleSide,
      name: 'QingdaiBandana',
    });
    bandanaMat.userData.smoothInkNormal = true;

    const collar = new Mesh(new TorusGeometry(0.225, 0.042, 16, 32), bandanaMat);
    collar.position.set(0, 0.445, 0.255);
    collar.rotation.x = Math.PI * 0.46;
    collar.castShadow = true;
    bodyRoot.add(collar);

    const bibShape = new Shape();
    bibShape.moveTo(-0.14, 0.03);
    bibShape.quadraticCurveTo(0, 0.05, 0.14, 0.03);
    bibShape.quadraticCurveTo(0.075, -0.09, 0, -0.175);
    bibShape.quadraticCurveTo(-0.075, -0.09, -0.14, 0.03);
    const bibGeo = new ShapeGeometry(bibShape, 16);
    const bPos = bibGeo.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < bPos.count; i++) {
      const bx = bPos.getX(i);
      const by = bPos.getY(i);
      bPos.setZ(i, -(bx * bx * 1.35) + Math.max(0, -by) * 0.11);
    }
    bPos.needsUpdate = true;
    bibGeo.computeVertexNormals();
    const frontBib = new Mesh(bibGeo, bandanaMat);
    frontBib.position.set(0, 0.395, 0.462);
    frontBib.rotation.x = -0.18;
    bodyRoot.add(frontBib);

    const knot = new Mesh(new SphereGeometry(0.046, 14, 12), bandanaMat);
    knot.position.set(0.21, 0.435, 0.295);
    bodyRoot.add(knot);

    const ribbonPivot1 = new Group();
    ribbonPivot1.position.set(0.215, 0.44, 0.295);
    ribbonPivot1.rotation.set(0.18, -0.55, -0.22);
    ribbonPivot1.add(new Mesh(buildBandanaRibbonGeometry(0.27, 0.072, 0.052), bandanaMat));
    bodyRoot.add(ribbonPivot1);
    bandanaTails.push(ribbonPivot1);

    const ribbonPivot2 = new Group();
    ribbonPivot2.position.set(0.205, 0.40, 0.285);
    ribbonPivot2.rotation.set(0.26, -0.35, -0.68);
    ribbonPivot2.add(new Mesh(buildBandanaRibbonGeometry(0.22, 0.058, -0.042), bandanaMat));
    bodyRoot.add(ribbonPivot2);
    bandanaTails.push(ribbonPivot2);
  }

  // 2. Unified Smooth Sculpted Organic Head (ZERO cheek-ball or muzzle-oval seam rings!)
  headGroup.position.set(0, isJiaomo ? 0.56 : 0.60, isZhusha ? 0.34 : 0.30);
  bodyRoot.add(headGroup);

  const headR = isJiaomo ? 0.245 : isZhusha ? 0.218 : 0.242;
  const headGeo = buildOrganicCatHeadGeometry(
    headR,
    isBaixuan || isQingdai ? 0.18 : 0.08,
    isZhusha ? 0.055 : 0.042,
  );
  const head = new Mesh(headGeo, bodyMat);
  head.castShadow = true;
  headGroup.add(head);

  // Subtle curved cheek ink wisps for 焦墨 (`jiaomo.jpg`)
  if (isJiaomo) {
    const cheekWispGeo = buildSmoothFurTuftGeometry(0.17, 0.044);
    for (const side of [-1, 1]) {
      const w1 = new Mesh(cheekWispGeo, bodyMat);
      w1.position.set(side * (headR * 0.86), -0.02, 0.02);
      w1.rotation.set(0.05, side * 0.18, -side * 1.24);
      headGroup.add(w1);

      const w2 = new Mesh(cheekWispGeo, bodyMat);
      w2.position.set(side * (headR * 0.78), 0.07, -0.02);
      w2.rotation.set(-0.08, side * 0.12, -side * 0.92);
      w2.scale.setScalar(0.84);
      headGroup.add(w2);
    }
  }

  // Smooth Sculpted Cat Ears (with true 3D battle-notch on 焦墨's left ear!)
  const normalEarGeo = buildSculptedEarGeometry(isZhusha ? 0.084 : 0.092, isZhusha ? 0.22 : 0.20, 0.068, false);
  const notchedEarGeo = isJiaomo ? buildSculptedEarGeometry(0.095, 0.215, 0.068, true) : null;

  for (const side of [-1, 1]) {
    const useNotch = isJiaomo && side === 1 && notchedEarGeo;
    const ear = new Mesh(useNotch ? notchedEarGeo : normalEarGeo, bodyMat);
    ear.position.set(side * 0.135, headR * 0.64, 0.01);
    ear.rotation.set(0.08, side * 0.12, -side * 0.24);
    ear.castShadow = true;
    headGroup.add(ear);

    if (isBaixuan) {
      const tip = new Mesh(buildSculptedEarGeometry(0.054, 0.105, 0.042, false), accentMat);
      tip.position.set(0, 0.102, 0.002);
      ear.add(tip);
    }
  }

  // Expressive Eyes tailored per official reference photo
  for (const side of [-1, 1]) {
    const eyeGroup = new Group();
    eyeGroup.position.set(side * (headR * 0.44), 0.018, headR * 0.95);
    eyeGroup.rotation.y = side * 0.24;

    if (isBaixuan || isQingdai) {
      const slit = new Mesh(new SphereGeometry(0.036, 16, 12), eyeMat);
      slit.scale.set(1.58, isBaixuan ? 0.44 : 0.56, 0.25);
      slit.rotation.z = side * (isBaixuan ? 0.12 : -0.08);
      slit.userData.noOutline = true;
      eyeGroup.add(slit);
    } else if (isZhusha) {
      const amber = new Mesh(new SphereGeometry(0.046, 16, 12), eyeMat);
      amber.scale.set(1.28, 0.84, 0.28);
      amber.rotation.z = side * 0.22;
      amber.userData.noOutline = true;
      const pupil = new Mesh(new SphereGeometry(0.022, 12, 10), pupilMat);
      pupil.scale.set(0.45, 1.25, 0.35);
      pupil.position.z = 0.010;
      pupil.userData.noOutline = true;
      eyeGroup.add(amber, pupil);
    } else {
      const shape = new Shape();
      shape.moveTo(-0.072, 0.010);
      shape.quadraticCurveTo(0, 0.028, 0.072, -0.014);
      shape.quadraticCurveTo(0, -0.026, -0.072, 0.010);
      const slit = new Mesh(new ShapeGeometry(shape, 16), eyeMat);
      slit.rotation.z = side * 0.26;
      slit.userData.noOutline = true;
      eyeGroup.add(slit);
    }
    headGroup.add(eyeGroup);
  }

  // 3. Four Smooth Sculpted Legs & Rounded Paws
  const legPositions: [number, number, number][] = [
    [-0.132, 0.20, 0.22],
    [0.132, 0.20, 0.22],
    [-0.142, 0.20, -0.22],
    [0.142, 0.20, -0.22],
  ];
  const legMat = isQingdai ? accentMat : bodyMat;
  for (const [lx, ly, lz] of legPositions) {
    const legPivot = new Group();
    legPivot.position.set(lx, ly, lz);
    const legH = isZhusha ? 0.225 : 0.20;
    const legR = isZhusha ? 0.050 : 0.064;
    const limb = new Mesh(new CylinderGeometry(legR * 0.88, legR * 0.96, legH, 16), legMat);
    limb.position.y = -legH * 0.45;
    limb.castShadow = true;
    const paw = new Mesh(new SphereGeometry(legR * 1.15, 16, 12), isBaixuan || isQingdai || isZhusha ? accentMat : bodyMat);
    paw.scale.set(1.0, 0.62, 1.22);
    paw.position.set(0, -legH * 0.88, 0.026);
    paw.castShadow = true;
    legPivot.add(limb, paw);
    bodyRoot.add(legPivot);
    legs.push(legPivot);
  }

  // 4. Smooth Closed Tapered Organic Tails (`buildSmoothTaperedTail` — ZERO pinhole dots or seam circles!)
  tailGroup.position.set(0, 0.39, -0.35);
  bodyRoot.add(tailGroup);

  if (isZhusha) {
    const zhushaTailMat = createToonMaterial({
      color: '#ffffff',
      map: createZhushaTailTexture(),
      alwaysAlive: true,
      emissive: 0.08,
      hatch: 0,
      castShadow: true,
      name: 'CatTail_zhusha',
    });
    zhushaTailMat.userData.smoothInkNormal = true;

    const tailGeo = buildSmoothTaperedTail(
      [
        new Vector3(0, 0, 0),
        new Vector3(0.02, 0.14, -0.14),
        new Vector3(0.05, 0.36, -0.22),
        new Vector3(0.04, 0.56, -0.14),
        new Vector3(0.0, 0.68, -0.02),
      ],
      t => {
        const r = 0.052 * (1 - t * 0.45) * (t > 0.88 ? Math.max(0.12, (1 - t) / 0.12) : 1);
        return [r, r];
      },
      24,
      18,
    );
    const tailMesh = new Mesh(tailGeo, zhushaTailMat);
    tailMesh.castShadow = true;
    tailGroup.add(tailMesh);
  } else if (isBaixuan) {
    const tailGeo = buildSmoothTaperedTail(
      [
        new Vector3(0, 0, 0),
        new Vector3(0.08, 0.15, -0.14),
        new Vector3(0.18, 0.38, -0.26),
        new Vector3(0.22, 0.58, -0.24),
        new Vector3(0.16, 0.72, -0.12),
      ],
      t => {
        const env =
          t < 0.12
            ? 0.044 + (t / 0.12) * 0.040
            : t < 0.72
              ? 0.084 + Math.sin(((t - 0.12) / 0.6) * Math.PI * 0.84) * 0.066
              : Math.max(0.002, 0.126 * Math.pow(Math.max(0, (1 - t) / 0.28), 0.85));
        return [env * 0.92, env * 1.10];
      },
      24,
      20,
    );
    const tailMesh = new Mesh(tailGeo, accentMat);
    tailMesh.castShadow = true;
    tailGroup.add(tailMesh);
  } else if (isQingdai) {
    const tailGeo = buildSmoothTaperedTail(
      [
        new Vector3(0, 0, 0),
        new Vector3(-0.07, 0.16, -0.14),
        new Vector3(-0.16, 0.38, -0.24),
        new Vector3(-0.18, 0.56, -0.20),
        new Vector3(-0.10, 0.68, -0.08),
      ],
      t => {
        const env =
          t < 0.12
            ? 0.044 + (t / 0.12) * 0.038
            : t < 0.70
              ? 0.082 + Math.sin(((t - 0.12) / 0.58) * Math.PI * 0.84) * 0.064
              : Math.max(0.002, 0.120 * Math.pow(Math.max(0, (1 - t) / 0.30), 0.85));
        return [env * 0.94, env * 1.10];
      },
      24,
      20,
    );
    const tailMesh = new Mesh(tailGeo, bodyMat);
    tailMesh.castShadow = true;
    tailGroup.add(tailMesh);
  } else {
    const tailGeo = buildSmoothTaperedTail(
      [
        new Vector3(0, 0, 0),
        new Vector3(0.05, 0.15, -0.13),
        new Vector3(0.11, 0.36, -0.21),
        new Vector3(0.13, 0.54, -0.17),
        new Vector3(0.08, 0.65, -0.07),
      ],
      t => {
        const env =
          t < 0.14
            ? 0.040 + (t / 0.14) * 0.036
            : t < 0.72
              ? 0.076 + Math.sin(((t - 0.14) / 0.58) * Math.PI * 0.84) * 0.050
              : Math.max(0.002, 0.104 * Math.pow(Math.max(0, (1 - t) / 0.28), 0.85));
        return [env * 0.94, env * 1.08];
      },
      22,
      18,
    );
    const tailMesh = new Mesh(tailGeo, bodyMat);
    tailMesh.castShadow = true;
    tailGroup.add(tailMesh);
  }

  group.add(createCatShadow(isJiaomo ? 0.78 : 0.92));

  return {
    group,
    bodyRoot,
    headGroup,
    tailGroup,
    bandanaTails,
    legs,
    height: isJiaomo ? 0.80 : 0.92,
  };
}

/** Controller managing all 4 official ink-cat companions + rooftop cat-parade trail following. */
export class InkCatCast {
  readonly group = new Group();
  readonly cats: CompanionCat[] = [];
  private readonly trail: TrailCrumb[] = [];
  private trailTotalDist = 0;
  private finaleMode = false;

  constructor(
    private readonly world: World,
    private readonly collision: CollisionWorld,
  ) {
    this.group.name = 'InkCatCast';
    for (const id of CAT_IDS) {
      const anchor = world.anchors.cats[id];
      const profile = CAT_PROFILES[id];
      const mesh = buildCompanionMesh(id);
      const pos = this.snapToSurface(anchor.position, anchor.normal);
      const norm = pos.clone().normalize();
      const fwd = sphereTangent(norm, anchor.forward);

      const cat: CompanionCat = {
        id,
        name: profile.name,
        title: profile.title,
        group: mesh.group,
        bodyRoot: mesh.bodyRoot,
        headGroup: mesh.headGroup,
        tailGroup: mesh.tailGroup,
        bandanaTails: mesh.bandanaTails,
        legs: mesh.legs,
        position: pos.clone(),
        normal: norm.clone(),
        forward: fwd.clone(),
        homePosition: pos.clone(),
        homeNormal: norm.clone(),
        homeForward: fwd.clone(),
        recruited: false,
        paradeIndex: -1,
        moving: 0,
        hopTimer: 0,
        waveTimer: 0,
        bubbleText: null,
        bubbleTimer: 0,
        height: mesh.height,
      };
      this.syncCatTransform(cat, 0);
      this.group.add(cat.group);
      this.cats.push(cat);
    }
  }

  get recruitedCount(): number {
    let n = 0;
    for (const c of this.cats) if (c.recruited) n++;
    return n;
  }

  get recruitedIds(): CatId[] {
    return this.cats.filter(c => c.recruited).map(c => c.id);
  }

  get allRecruited(): boolean {
    return this.recruitedCount === this.cats.length;
  }

  getCat(id: CatId): CompanionCat | undefined {
    return this.cats.find(c => c.id === id);
  }

  nextUnrecruited(fromPos: Vector3): CompanionCat | null {
    let best: CompanionCat | null = null;
    let bestDist = Infinity;
    for (const c of this.cats) {
      if (c.recruited) continue;
      const d = c.position.distanceTo(fromPos);
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    }
    return best;
  }

  /** Clean single-speaker bubble discipline: clears stale bubbles on other cats so bubbles NEVER stack! */
  clearOtherBubbles(exceptId?: CatId): void {
    for (const c of this.cats) {
      if (c.id !== exceptId) {
        c.bubbleText = null;
        c.bubbleTimer = 0;
      }
    }
  }

  say(id: CatId, line: string, duration = 4.2, hop = true): void {
    const cat = this.getCat(id);
    if (!cat) return;
    this.clearOtherBubbles(id);
    cat.bubbleText = line;
    cat.bubbleTimer = duration;
    cat.waveTimer = Math.max(cat.waveTimer, Math.min(2.6, duration));
    if (hop) cat.hopTimer = Math.max(cat.hopTimer, 0.52);
  }

  resetAll(): void {
    this.trail.length = 0;
    this.trailTotalDist = 0;
    this.finaleMode = false;
    for (const c of this.cats) {
      c.recruited = false;
      c.paradeIndex = -1;
      c.moving = 0;
      c.hopTimer = 0;
      c.waveTimer = 0;
      c.bubbleText = null;
      c.bubbleTimer = 0;
      c.position.copy(c.homePosition);
      c.normal.copy(c.homeNormal);
      c.forward.copy(c.homeForward);
      this.syncCatTransform(c, 0);
    }
  }

  /** Recruit a companion into the rooftop cat parade. Returns true if newly recruited. */
  recruit(
    id: CatId,
    playerPos: Vector3,
    playerNormal: Vector3,
    playerForward: Vector3,
    silentBubble = false,
    customLine?: string,
  ): boolean {
    const cat = this.getCat(id);
    if (!cat) return false;
    const profile = CAT_PROFILES[id];
    if (!cat.recruited) {
      cat.recruited = true;
      cat.paradeIndex = this.recruitedCount - 1;
      cat.hopTimer = 0.76;
      cat.waveTimer = 2.6;
      if (!silentBubble) {
        this.clearOtherBubbles(id);
        cat.bubbleText = customLine ?? profile.greetLine;
        cat.bubbleTimer = 4.2;
      }
      if (this.trail.length === 0) {
        this.seedTrailBehind(playerPos, playerNormal, playerForward);
      }
      return true;
    }
    cat.hopTimer = Math.max(cat.hopTimer, 0.42);
    cat.waveTimer = 1.6;
    if (!silentBubble) {
      this.clearOtherBubbles(id);
      cat.bubbleText = customLine ?? profile.followLine;
      cat.bubbleTimer = 3.0;
    }
    return false;
  }

  /** Make nearby cats wave & meow back when Xiaomo calls `R` (only closest speaker pops a bubble!). */
  reactToCall(playerPos: Vector3, radius = 10.5): CompanionCat[] {
    const reacted: CompanionCat[] = [];
    let closest: CompanionCat | null = null;
    let closestDist = Infinity;
    for (const c of this.cats) {
      const dist = c.position.distanceTo(playerPos);
      if (dist <= radius) {
        c.hopTimer = Math.max(c.hopTimer, 0.48);
        c.waveTimer = 2.2;
        reacted.push(c);
        if (dist < closestDist) {
          closestDist = dist;
          closest = c;
        }
      }
    }
    if (closest && (!closest.bubbleText || closest.bubbleTimer < 1.2)) {
      this.say(closest.id, closest.recruited ? '喵呜～紧跟着你呢！' : '喵～我在这边等你！', 2.8, false);
    }
    return reacted;
  }

  /** Seed a clean trail behind Xiaomo (e.g. after teleport / fast travel / rescue). */
  teleportParadeNear(playerPos: Vector3, playerNormal: Vector3, playerForward: Vector3): void {
    this.finaleMode = false;
    this.seedTrailBehind(playerPos, playerNormal, playerForward);
    for (const c of this.cats) {
      if (!c.recruited) continue;
      const distBack = (c.paradeIndex + 1) * 1.45;
      const target = this.sampleTrail(distBack, playerPos, playerNormal, playerForward);
      const right = new Vector3().crossVectors(target.normal, target.forward).normalize();
      const lateral = (c.paradeIndex % 2 === 0 ? 1 : -1) * 0.24;
      const raw = target.position.clone().addScaledVector(right, lateral);
      c.position.copy(this.snapToSurface(raw, raw.clone().normalize()));
      c.normal.copy(c.position).normalize();
      c.forward.copy(sphereTangent(c.normal, target.forward));
      c.moving = 0;
      this.syncCatTransform(c, 0);
    }
  }

  /**
   * Line up all 4 companions flanking Xiaomo in a crisp, cozy open-terrace 3/4 semicircle
   * so ALL 5 cats (every ear & tail tip!) sit comfortably inside the 16:9 frame against the giant full moon!
   */
  arrangeFinaleLineup(altar: SurfaceAnchor, finaleCamPos?: Vector3): void {
    this.finaleMode = true;
    const up = altar.normal.clone().normalize();
    const moonFwd = sphereTangent(up, altar.forward);

    let camDir = moonFwd.clone().negate();
    if (finaleCamPos && finaleCamPos.distanceToSquared(altar.position) > 0.25) {
      camDir = sphereTangent(up, finaleCamPos.clone().sub(altar.position));
    }
    const right = new Vector3().crossVectors(up, moonFwd).normalize();

    // Cozy open-terrace arc cleanly IN FRONT of the altar glow plane (`z < 0`) with crisp breathing space around Xiaomo's ears!
    const slots: Record<CatId, { x: number; z: number; turnToCam: number }> = {
      baixuan: { x: -1.36, z: -0.02, turnToCam: 0.78 },
      qingdai: { x: -0.76, z: -0.16, turnToCam: 0.70 },
      zhusha: { x: 0.76, z: -0.16, turnToCam: 0.70 },
      jiaomo: { x: 1.36, z: -0.02, turnToCam: 0.78 },
    };

    for (const c of this.cats) {
      c.recruited = true;
      const s = slots[c.id];
      const raw = altar.position
        .clone()
        .addScaledVector(right, s.x)
        .addScaledVector(moonFwd, s.z);
      c.position.copy(this.snapToSurface(raw, raw.clone().normalize()));
      c.normal.copy(c.position).normalize();

      const toCenter = sphereTangent(c.normal, altar.position.clone().sub(c.position));
      const heroFace = camDir
        .clone()
        .multiplyScalar(s.turnToCam)
        .addScaledVector(moonFwd, 0.34)
        .addScaledVector(toCenter, 0.22);
      c.forward.copy(sphereTangent(c.normal, heroFace));

      c.moving = 0;
      c.hopTimer = 0.85;
      c.waveTimer = 6.0;
      c.bubbleText = null;
      c.bubbleTimer = 0;
      this.syncCatTransform(c, 0);
    }
  }

  exitFinaleLineup(): void {
    this.finaleMode = false;
  }

  update(
    time: number,
    dt: number,
    playerPos: Vector3,
    playerNormal: Vector3,
    playerForward: Vector3,
    playerGrounded: boolean,
  ): void {
    const delta = Math.min(0.1, Math.max(0.001, dt));

    if (!this.finaleMode && playerGrounded) {
      const last = this.trail[this.trail.length - 1];
      if (!last) {
        this.trail.push({
          position: playerPos.clone(),
          normal: playerNormal.clone(),
          forward: playerForward.clone(),
          distFromStart: 0,
        });
      } else {
        const step = last.position.distanceTo(playerPos);
        if (step >= 0.26) {
          this.trailTotalDist += step;
          this.trail.push({
            position: playerPos.clone(),
            normal: playerNormal.clone(),
            forward: playerForward.clone(),
            distFromStart: this.trailTotalDist,
          });
          if (this.trail.length > 180) this.trail.shift();
        }
      }
    }

    for (let i = 0; i < this.cats.length; i++) {
      const cat = this.cats[i];
      if (cat.hopTimer > 0) cat.hopTimer = Math.max(0, cat.hopTimer - delta);
      if (cat.waveTimer > 0) cat.waveTimer = Math.max(0, cat.waveTimer - delta);
      if (cat.bubbleTimer > 0) {
        cat.bubbleTimer = Math.max(0, cat.bubbleTimer - delta);
        if (cat.bubbleTimer === 0) cat.bubbleText = null;
      }

      if (this.finaleMode) {
        cat.moving = 0;
        const hopY = cat.hopTimer > 0 ? Math.sin((cat.hopTimer / 0.85) * Math.PI) * 0.24 : 0;
        this.syncCatTransform(cat, hopY);
        this.animateCatRig(cat, time + i * 0.9, hopY, true);
        continue;
      }

      if (!cat.recruited) {
        const toPlayer = playerPos.clone().sub(cat.position);
        const dist = toPlayer.length();
        if (dist < 7.8 && dist > 0.25) {
          const desired = sphereTangent(cat.normal, toPlayer);
          cat.forward.copy(turnHeading(cat.forward, desired, cat.normal, 1 - Math.exp(-delta * 4.5)));
        }
        cat.moving = 0;
        const hopY = cat.hopTimer > 0 ? Math.sin((cat.hopTimer / 0.52) * Math.PI) * 0.28 : 0;
        this.syncCatTransform(cat, hopY);
        this.animatePreRecruitIdle(cat, time + i * 1.15, hopY, dist < 7.5);
        continue;
      }

      const slot = Math.max(0, cat.paradeIndex);
      const targetDistBack = (slot + 1) * 1.42;
      const crumb = this.sampleTrail(targetDistBack, playerPos, playerNormal, playerForward);
      const right = new Vector3().crossVectors(crumb.normal, crumb.forward).normalize();
      const lateral = (slot % 2 === 0 ? 1 : -1) * 0.24;
      const desiredRaw = crumb.position.clone().addScaledVector(right, lateral);

      const gap = desiredRaw.distanceTo(cat.position);
      if (gap > 11.5) {
        cat.position.copy(this.snapToSurface(desiredRaw, desiredRaw.clone().normalize()));
        cat.normal.copy(cat.position).normalize();
        cat.forward.copy(sphereTangent(cat.normal, crumb.forward));
        cat.hopTimer = 0.35;
        cat.moving = 0;
      } else if (gap > 0.20) {
        const oldNormal = cat.normal.clone();
        const prevR = cat.position.length();
        const maxSpeed = Math.min(8.2, 3.4 + gap * 1.65);
        const moveDist = Math.min(gap, maxSpeed * delta);
        const stepPos = cat.position.clone().lerp(desiredRaw, moveDist / Math.max(gap, 1e-4));
        const nextNorm = stepPos.clone().normalize();
        const snapped = this.snapToSurface(stepPos, nextNorm);

        const nextR = snapped.length();
        if (Math.abs(nextR - prevR) > 0.16 && cat.hopTimer <= 0.05) {
          cat.hopTimer = 0.34;
        }

        const dirMove = snapped.clone().sub(cat.position);
        cat.position.copy(snapped);
        cat.normal.copy(cat.position).normalize();
        cat.forward.copy(parallelTransport(cat.forward, oldNormal, cat.normal));
        if (dirMove.lengthSq() > 1e-6) {
          const tang = sphereTangent(cat.normal, dirMove);
          cat.forward.copy(turnHeading(cat.forward, tang, cat.normal, 1 - Math.exp(-delta * 10)));
        }
        cat.moving = Math.min(1.5, (moveDist / delta) / 3.4);
      } else {
        const desiredFwd = sphereTangent(cat.normal, playerForward);
        cat.forward.copy(turnHeading(cat.forward, desiredFwd, cat.normal, 1 - Math.exp(-delta * 4)));
        cat.moving += (0 - cat.moving) * (1 - Math.exp(-delta * 10));
      }

      const hopY = cat.hopTimer > 0 ? Math.sin(Math.min(1, cat.hopTimer / 0.45) * Math.PI) * 0.32 : 0;
      this.syncCatTransform(cat, hopY);
      this.animateCatRig(cat, time + i * 1.35, hopY, false);
    }
  }

  private animatePreRecruitIdle(cat: CompanionCat, t: number, hopY: number, nearPlayer: boolean): void {
    const [fl, fr, bl, br] = cat.legs;
    const breath = Math.sin(t * 2.2) * 0.012;
    cat.bodyRoot.position.y = breath;
    cat.bodyRoot.rotation.z = 0;

    if (cat.id === 'baixuan') {
      cat.headGroup.rotation.x = nearPlayer ? -0.14 : -0.34 + Math.sin(t * 1.6) * 0.07;
      cat.headGroup.rotation.y = Math.sin(t * 1.15) * 0.32;
      cat.headGroup.rotation.z = Math.sin(t * 1.4) * 0.09;
      cat.tailGroup.rotation.y = Math.sin(t * 2.4) * 0.24;
      cat.tailGroup.rotation.z = Math.cos(t * 1.9) * 0.14;
      cat.tailGroup.rotation.x = -0.06;
      if (fl && fr && bl && br) {
        const bat = Math.max(0, Math.sin(t * 2.6 - 0.8)) * 0.36;
        fl.rotation.x = -bat;
        fr.rotation.x = 0;
        bl.rotation.x = 0;
        br.rotation.x = 0;
      }
    } else if (cat.id === 'qingdai') {
      cat.headGroup.rotation.x = nearPlayer ? 0.06 : 0.28 + Math.sin(t * 1.8) * 0.06;
      cat.headGroup.rotation.y = Math.sin(t * 1.3) * 0.26;
      cat.headGroup.rotation.z = Math.cos(t * 1.6) * 0.08;
      cat.tailGroup.rotation.y = Math.sin(t * 2.8) * 0.22;
      cat.tailGroup.rotation.z = Math.sin(t * 2.1) * 0.14;
      cat.tailGroup.rotation.x = -0.08;
      if (fl && fr && bl && br) {
        fl.rotation.x = fr.rotation.x = bl.rotation.x = br.rotation.x = 0;
      }
    } else if (cat.id === 'zhusha') {
      const pounceBob = Math.max(0, Math.sin(t * 4.4)) * 0.032;
      cat.bodyRoot.position.y = pounceBob;
      cat.bodyRoot.rotation.z = Math.sin(t * 2.2) * 0.06;
      cat.headGroup.rotation.x = -0.06 + Math.sin(t * 4.4) * 0.05;
      cat.headGroup.rotation.y = Math.sin(t * 2.0) * 0.24;
      cat.headGroup.rotation.z = Math.sin(t * 4.4) * 0.10;
      cat.tailGroup.rotation.y = Math.sin(t * 5.8) * 0.34;
      cat.tailGroup.rotation.z = Math.cos(t * 4.6) * 0.20;
      cat.tailGroup.rotation.x = -0.14;
      if (fl && fr && bl && br) {
        const tap = Math.sin(t * 4.4) * 0.20;
        fl.rotation.x = tap;
        fr.rotation.x = -tap;
        bl.rotation.x = 0;
        br.rotation.x = 0;
      }
    } else {
      cat.headGroup.rotation.x = -0.10 + Math.sin(t * 1.5) * 0.04;
      cat.headGroup.rotation.y = Math.sin(t * 0.95) * 0.36;
      cat.headGroup.rotation.z = Math.sin(t * 1.9) * 0.07;
      cat.tailGroup.rotation.y = Math.sin(t * 3.8) * 0.28;
      cat.tailGroup.rotation.z = Math.cos(t * 3.2) * 0.16;
      cat.tailGroup.rotation.x = hopY > 0.04 ? -0.30 : -0.16;
      if (fl && fr && bl && br) {
        fl.rotation.x = fr.rotation.x = bl.rotation.x = br.rotation.x = 0;
      }
    }

    this.animateBandana(cat, t, 0.25);
  }

  private animateBandana(cat: CompanionCat, t: number, speedFactor: number): void {
    if (!cat.bandanaTails.length) return;
    const freq = 4.2 + speedFactor * 4.0;
    const amp = 0.16 + speedFactor * 0.14;
    cat.bandanaTails[0].rotation.z = -0.22 + Math.sin(t * freq) * amp;
    cat.bandanaTails[0].rotation.y = -0.55 + Math.cos(t * freq * 0.8) * amp * 0.7;
    if (cat.bandanaTails[1]) {
      cat.bandanaTails[1].rotation.z = -0.68 + Math.sin(t * freq + 1.1) * amp * 1.1;
      cat.bandanaTails[1].rotation.y = -0.35 + Math.cos(t * freq * 0.9 + 0.7) * amp * 0.8;
    }
  }

  private seedTrailBehind(playerPos: Vector3, playerNormal: Vector3, playerForward: Vector3): void {
    this.trail.length = 0;
    this.trailTotalDist = 0;
    const totalPoints = 24;
    const stepLen = 0.32;
    const back = playerForward.clone().negate();
    for (let i = totalPoints; i >= 0; i--) {
      const raw = playerPos.clone().addScaledVector(back, i * stepLen);
      const n = raw.clone().normalize();
      const pos = this.snapToSurface(raw, n);
      const d = (totalPoints - i) * stepLen;
      this.trail.push({
        position: pos,
        normal: pos.clone().normalize(),
        forward: sphereTangent(pos.clone().normalize(), playerForward),
        distFromStart: d,
      });
      this.trailTotalDist = d;
    }
  }

  private sampleTrail(
    distBack: number,
    fallbackPos: Vector3,
    fallbackNormal: Vector3,
    fallbackForward: Vector3,
  ): { position: Vector3; normal: Vector3; forward: Vector3 } {
    if (this.trail.length === 0) {
      return {
        position: fallbackPos.clone().addScaledVector(fallbackForward, -distBack),
        normal: fallbackNormal.clone(),
        forward: fallbackForward.clone(),
      };
    }
    const targetDist = Math.max(0, this.trailTotalDist - distBack);
    for (let i = this.trail.length - 1; i > 0; i--) {
      const hi = this.trail[i];
      const lo = this.trail[i - 1];
      if (targetDist >= lo.distFromStart && targetDist <= hi.distFromStart) {
        const span = Math.max(1e-4, hi.distFromStart - lo.distFromStart);
        const t = (targetDist - lo.distFromStart) / span;
        const pos = lo.position.clone().lerp(hi.position, t);
        const norm = pos.clone().normalize();
        const fwd = sphereTangent(norm, lo.forward.clone().lerp(hi.forward, t));
        return { position: pos, normal: norm, forward: fwd };
      }
    }
    const oldest = this.trail[0];
    return { position: oldest.position.clone(), normal: oldest.normal.clone(), forward: oldest.forward.clone() };
  }

  private snapToSurface(rawPos: Vector3, normal: Vector3): Vector3 {
    const baseR = this.world.sampleRadius(normal);
    const probeR = Math.max(rawPos.length(), baseR) + 1.85;
    const hit = this.collision.supportAt(normal.clone().multiplyScalar(probeR), normal, 4.2);
    if (hit && hit.normal.dot(normal) > 0.62) {
      const hr = hit.point.length();
      if (hr >= baseR - 0.35 && hr <= baseR + 6.5) {
        return hit.point.clone().addScaledVector(normal, 0.015);
      }
    }
    return normal.clone().multiplyScalar(baseR + 0.02);
  }

  private syncCatTransform(cat: CompanionCat, hopY: number): void {
    cat.group.position.copy(cat.position).addScaledVector(cat.normal, hopY);
    cat.group.quaternion.copy(sphereOrientation(cat.normal, cat.forward));
    cat.group.up.copy(cat.normal);
  }

  private animateCatRig(cat: CompanionCat, t: number, hopY: number, finale: boolean): void {
    const move = cat.moving;
    const cycle = t * (4.4 + move * 8.0);
    const bob = move > 0.08 ? Math.abs(Math.sin(cycle)) * 0.048 * Math.min(1, move) : Math.sin(t * 2.2) * 0.012;
    cat.bodyRoot.position.y = bob;
    cat.bodyRoot.rotation.z = move > 0.08 ? Math.sin(cycle) * 0.055 * Math.min(1, move) : 0;

    cat.headGroup.rotation.x = finale
      ? -0.14 + Math.sin(t * 2.0) * 0.045
      : Math.sin(t * 2.4) * 0.04 - (cat.waveTimer > 0 ? 0.09 : 0);
    cat.headGroup.rotation.y = finale ? Math.sin(t * 1.1) * 0.08 : 0;
    cat.headGroup.rotation.z = cat.waveTimer > 0 ? Math.sin(t * 6.5) * 0.12 : Math.sin(t * 1.4) * 0.04;

    const wagFreq = cat.waveTimer > 0 || finale ? 5.6 : 2.8 + move * 2.5;
    const wagAmp = cat.waveTimer > 0 || finale ? 0.28 : 0.20 + move * 0.12;
    cat.tailGroup.rotation.y = Math.sin(t * wagFreq) * wagAmp;
    cat.tailGroup.rotation.z = Math.cos(t * wagFreq * 0.8) * wagAmp * 0.55;
    cat.tailGroup.rotation.x = hopY > 0.05 ? -0.32 : -0.08 + move * 0.10;

    const stride = move > 0.06 ? Math.min(0.68, move * 0.56) : 0;
    const [fl, fr, bl, br] = cat.legs;
    if (fl && fr && bl && br) {
      fl.rotation.x = Math.sin(cycle) * stride;
      br.rotation.x = Math.sin(cycle) * stride;
      fr.rotation.x = Math.sin(cycle + Math.PI) * stride;
      bl.rotation.x = Math.sin(cycle + Math.PI) * stride;
    }

    this.animateBandana(cat, t, Math.min(1.5, move + (finale ? 0.3 : 0)));
  }
}
