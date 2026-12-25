import {
  BoxGeometry, CanvasTexture, CapsuleGeometry, Color, ConeGeometry, CylinderGeometry,
  DoubleSide, ExtrudeGeometry, Group, Mesh, PlaneGeometry, ShaderMaterial, Shape,
  SphereGeometry, SRGBColorSpace, TorusGeometry, Vector3,
} from 'three';
import type { UpgradeId } from '../chapter/data';
import { overlayBlending } from '../art/blend';
import { createToonMaterial } from '../art/toon';
import { CITY_PALETTE } from '../world/palette';

export interface RiderAnimState {
  elapsed: number;
  dt: number;
  speed: number;
  speedRatio: number;
  steer: number;
  riding: boolean;
  boosting: boolean;
  airborne: boolean;
  verticalSpeed: number;
  honkTimer: number;
  bumpJolt: number;
  hasCargo: boolean;
  /** Optional local-space yaw angle (radians, 0 = +Z forward) toward active order target. */
  guideYaw?: number | null;
  /** Active beacon color kind for the 3D directional compass chevron. */
  guideKind?: 'pickup' | 'dropoff' | null;
  /** World distance in units to active beacon for subtle pulse scaling. */
  guideDist?: number;
}

export interface RiderRig {
  group: Group;
  update(state: RiderAnimState): void;
  setUpgrades(upgrades: Record<UpgradeId, boolean>): void;
  triggerPickupBounce(): void;
  getHeadlightWorldPosition(out: Vector3): Vector3;
  getScooterLocalSpec(): { upgrades: Record<UpgradeId, boolean> };
}

export interface ParkedScooterRig {
  group: Group;
  active: boolean;
  position: Vector3;
  normal: Vector3;
  forward: Vector3;
  place(position: Vector3, normal: Vector3, forward: Vector3, upgrades: Record<UpgradeId, boolean>): void;
  hide(): void;
  setUpgrades(upgrades: Record<UpgradeId, boolean>): void;
  update(elapsed: number): void;
}

/** Build a smooth beveled rounded-box geometry with EXACT final outer dimensions (zero bloated bevels!). */
export function createRoundedBoxGeometry(
  width: number,
  height: number,
  depth: number,
  radius = 0.04,
  bevelSegs = 3,
): ExtrudeGeometry {
  const maxR = Math.min(width, height, depth) * 0.44;
  const r = Math.min(radius, maxR);
  const bs = Math.min(r * 0.55, maxR * 0.65);
  const cr = Math.max(0.001, r - bs);
  const hx = Math.max(0.001, width * 0.5 - bs - cr);
  const hy = Math.max(0.001, height * 0.5 - bs - cr);
  const d = Math.max(0.002, depth - bs * 2);

  const shape = new Shape();
  shape.moveTo(-hx, -hy - cr);
  shape.lineTo(hx, -hy - cr);
  shape.quadraticCurveTo(hx + cr, -hy - cr, hx + cr, -hy);
  shape.lineTo(hx + cr, hy);
  shape.quadraticCurveTo(hx + cr, hy + cr, hx, hy + cr);
  shape.lineTo(-hx, hy + cr);
  shape.quadraticCurveTo(-hx - cr, hy + cr, -hx - cr, hy);
  shape.lineTo(-hx - cr, -hy);
  shape.quadraticCurveTo(-hx - cr, -hy - cr, -hx, -hy - cr);

  const geo = new ExtrudeGeometry(shape, {
    depth: d,
    bevelEnabled: true,
    bevelThickness: bs,
    bevelSize: bs,
    bevelSegments: bevelSegs,
    curveSegments: 6,
  });
  geo.center();
  return geo;
}

/** Paint the signature Kangaroo Express emblem for the yellow delivery box & jacket back. */
function createKangarooEmblemTexture(withLabel = true): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = CITY_PALETTE.boxGold;
  ctx.fillRect(0, 0, 256, 256);

  // Clean stitched seam border
  ctx.strokeStyle = '#cf860e';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.roundRect(12, 12, 232, 232, 24);
  ctx.stroke();

  // Dark rounded emblem crest
  ctx.fillStyle = '#1e2536';
  ctx.beginPath();
  ctx.roundRect(30, 26, 196, withLabel ? 148 : 204, 26);
  ctx.fill();

  // Golden stylized leaping kangaroo silhouette
  ctx.save();
  ctx.fillStyle = '#ffd845';
  ctx.translate(128, withLabel ? 104 : 132);
  ctx.scale(1.06, 1.06);
  ctx.beginPath();
  ctx.moveTo(-64, 34);
  ctx.quadraticCurveTo(-34, 36, -14, 18);
  ctx.lineTo(-22, 42);
  ctx.lineTo(-4, 42);
  ctx.lineTo(4, 20);
  ctx.quadraticCurveTo(22, 14, 32, -2);
  ctx.lineTo(48, 4);
  ctx.lineTo(46, -6);
  ctx.lineTo(30, -14);
  ctx.lineTo(38, -28);
  ctx.lineTo(54, -26);
  ctx.lineTo(54, -36);
  ctx.lineTo(36, -42);
  ctx.lineTo(42, -62);
  ctx.lineTo(30, -48);
  ctx.lineTo(24, -64);
  ctx.lineTo(20, -42);
  ctx.quadraticCurveTo(-8, -32, -26, -6);
  ctx.quadraticCurveTo(-46, 16, -64, 34);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  if (withLabel) {
    ctx.fillStyle = '#1a2030';
    ctx.font = '900 36px "PingFang SC", "Noto Sans SC", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('袋鼠快送', 128, 212);
  }

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Paint a crisp miniature Chinese e-scooter plate for the rear fender. */
function createPlateTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#22c97a';
  ctx.fillRect(0, 0, 128, 64);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 120, 56);
  ctx.fillStyle = '#11221b';
  ctx.font = '800 24px ui-monospace, "PingFang SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('星·8888', 64, 34);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

function makeToon(color: string, opts: {
  smooth?: boolean;
  emissive?: number;
  noOutline?: boolean;
  castShadow?: boolean;
  map?: CanvasTexture;
  name?: string;
} = {}): ShaderMaterial {
  const mat = createToonMaterial({
    color,
    alwaysAlive: true,
    emissive: opts.emissive ?? 0,
    noOutline: opts.noOutline ?? false,
    castShadow: opts.castShadow ?? true,
    map: opts.map,
    name: opts.name ?? 'RiderToon',
  });
  if (opts.smooth) mat.userData.smoothInkNormal = true;
  return mat;
}

/** Soft MRT-safe translucent headlight cone + warm flare + asphalt pool. */
function createHeadlightBeam(): Group {
  const beamGroup = new Group();
  beamGroup.name = 'HeadlightBeam';

  const coneGeo = new ConeGeometry(0.68, 2.95, 18, 1, true);
  coneGeo.translate(0, -1.475, 0);
  coneGeo.rotateX(-Math.PI / 2);

  const coneMat = new ShaderMaterial({
    name: 'HeadlightCone',
    uniforms: {
      uColor: { value: new Color('#ffe8a6') },
      uIntensity: { value: 0.36 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vViewNormal;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        vViewNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec2 vUv;
      varying vec3 vViewNormal;
      varying vec3 vViewPos;
      void main() {
        float along = pow(smoothstep(0.0, 0.92, vUv.y), 1.45) * smoothstep(1.0, 0.88, vUv.y);
        float edge = pow(abs(dot(normalize(vViewNormal), normalize(vViewPos))), 1.15);
        float a = along * (0.28 + 0.72 * edge) * uIntensity;
        gl_FragColor = vec4(uColor, a);
      }
    `,
    side: DoubleSide,
    userData: { noOutline: true, castShadow: false },
  });
  overlayBlending(coneMat, true);

  const cone = new Mesh(coneGeo, coneMat);
  cone.rotation.x = 0.14;
  cone.userData.noOutline = true;
  cone.userData.ignoreDepthPrepass = true;
  cone.renderOrder = 6;
  beamGroup.add(cone);

  const poolGeo = new PlaneGeometry(1.85, 2.85);
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = new ShaderMaterial({
    name: 'HeadlightPool',
    uniforms: {
      uColor: { value: new Color('#ffdf8a') },
      uIntensity: { value: 0.34 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        float d = length(vec2(vUv.x * 1.1, vUv.y));
        float a = pow(smoothstep(1.0, 0.0, d), 2.1) * uIntensity;
        gl_FragColor = vec4(uColor, a);
      }
    `,
    userData: { noOutline: true, castShadow: false },
  });
  overlayBlending(poolMat, true);

  const pool = new Mesh(poolGeo, poolMat);
  pool.position.set(0, -0.52, 1.62);
  pool.userData.noOutline = true;
  pool.userData.ignoreDepthPrepass = true;
  pool.renderOrder = 5;
  beamGroup.add(pool);

  // Soft warm circular lens-flare halo around the circular headlamp
  const flareGeo = new PlaneGeometry(0.42, 0.42);
  const flareMat = new ShaderMaterial({
    name: 'HeadlightFlare',
    uniforms: {
      uColor: { value: new Color('#fff3bf') },
      uIntensity: { value: 0.48 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        float d = length(vUv);
        float a = pow(smoothstep(1.0, 0.0, d), 2.4) * uIntensity;
        gl_FragColor = vec4(uColor, a);
      }
    `,
    side: DoubleSide,
    userData: { noOutline: true, castShadow: false },
  });
  overlayBlending(flareMat, true);
  const flare = new Mesh(flareGeo, flareMat);
  flare.position.set(0, 0, 0.02);
  flare.userData.noOutline = true;
  flare.userData.ignoreDepthPrepass = true;
  flare.renderOrder = 7;
  beamGroup.add(flare);

  beamGroup.userData.coneMat = coneMat;
  beamGroup.userData.poolMat = poolMat;
  beamGroup.userData.flareMat = flareMat;
  return beamGroup;
}

/** Soft MRT-safe contact shadow disc beneath rider/scooter. */
function createContactShadow(radiusX: number, radiusZ: number): Mesh {
  const geo = new PlaneGeometry(radiusX * 2, radiusZ * 2);
  geo.rotateX(-Math.PI / 2);
  const mat = new ShaderMaterial({
    name: 'RiderContactShadow',
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        float d = length(vUv);
        float a = smoothstep(1.0, 0.15, d) * 0.42;
        gl_FragColor = vec4(0.05, 0.07, 0.13, a);
      }
    `,
    userData: { noOutline: true, castShadow: false },
  });
  overlayBlending(mat, false);
  const mesh = new Mesh(geo, mat);
  mesh.position.y = 0.015;
  mesh.userData.noOutline = true;
  mesh.userData.ignoreDepthPrepass = true;
  mesh.renderOrder = 3;
  return mesh;
}

/** Sleek floating 3D neon directional arrow hovering cleanly above/ahead of the rider toward active target. */
function createCompassChevron(): {
  pivot: Group;
  arrow: Group;
  fillMat: ShaderMaterial;
  haloMat: ShaderMaterial;
} {
  const pivot = new Group();
  pivot.name = 'OrderCompassPivot';
  pivot.visible = false;

  const arrow = new Group();
  arrow.position.set(0, 1.66, 0.82);
  pivot.add(arrow);

  // Crisp unmistakable 3D pointer arrow silhouette pointing along +Z (reads clearly from behind & side!)
  const arrowShape = new Shape();
  arrowShape.moveTo(0, 0.24);        // sharp front tip (+Z)
  arrowShape.lineTo(0.16, 0.00);     // right wing
  arrowShape.lineTo(0.068, 0.02);    // right barb notch
  arrowShape.lineTo(0.052, -0.17);   // right shaft tail
  arrowShape.lineTo(-0.052, -0.17);  // left shaft tail
  arrowShape.lineTo(-0.068, 0.02);   // left barb notch
  arrowShape.lineTo(-0.16, 0.00);    // left wing
  arrowShape.closePath();

  const arrowGeo = new ExtrudeGeometry(arrowShape, {
    depth: 0.042,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.010,
    bevelSegments: 2,
  });
  arrowGeo.center();
  arrowGeo.rotateX(Math.PI / 2);

  const fillMat = makeToon('#ffca3a', {
    smooth: true,
    emissive: 1.35,
    castShadow: false,
    name: 'CompassChevronFill',
  });
  const mesh = new Mesh(arrowGeo, fillMat);
  // Subtle forward pitch so the crisp arrow silhouette reads unmistakably from trailing follow-camera!
  mesh.rotation.x = 0.26;
  mesh.userData.ignoreDepthPrepass = true;
  arrow.add(mesh);

  // Subtle MRT-safe additive neon halo under the pointer
  const haloGeo = new PlaneGeometry(0.58, 0.58);
  haloGeo.rotateX(-Math.PI / 2);
  const haloMat = new ShaderMaterial({
    name: 'CompassChevronHalo',
    uniforms: {
      uColor: { value: new Color('#ffca3a') },
      uAlpha: { value: 0.36 },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uAlpha;
      varying vec2 vUv;
      void main() {
        float d = length(vUv);
        float a = pow(smoothstep(1.0, 0.0, d), 2.2) * uAlpha;
        gl_FragColor = vec4(uColor, a);
      }
    `,
    side: DoubleSide,
    userData: { noOutline: true, castShadow: false },
  });
  overlayBlending(haloMat, true);
  const halo = new Mesh(haloGeo, haloMat);
  halo.position.y = -0.03;
  halo.userData.noOutline = true;
  halo.userData.ignoreDepthPrepass = true;
  halo.renderOrder = 6;
  arrow.add(halo);

  return { pivot, arrow, fillMat, haloMat };
}

interface ScooterVisualHandles {
  root: Group;
  handlebarPivot: Group;
  frontWheel: Group;
  rearWheel: Group;
  deliveryBox: Group;
  boxLidPivot: Group;
  foodBagBounce: Group;
  headlightAnchor: Group;
  headlightBeam: Group;
  taillightMat: ShaderMaterial;
  hazardMat: ShaderMaterial;
  turboGroup: Group;
  shockGroup: Group;
  radarGroup: Group;
  radarDish: Group;
  cargoGlowMat: ShaderMaterial;
  boostStreaks: Group;
  kickstand: Group;
}

interface SharedMaterials {
  yellow: ShaderMaterial;
  yellowWarm: ShaderMaterial;
  yellowDark: ShaderMaterial;
  dark: ShaderMaterial;
  charcoal: ShaderMaterial;
  chrome: ShaderMaterial;
  mirrorGlass: ShaderMaterial;
  shockRed: ShaderMaterial;
  tire: ShaderMaterial;
  rim: ShaderMaterial;
  visor: ShaderMaterial;
  skin: ShaderMaterial;
  white: ShaderMaterial;
  shoeAccent: ShaderMaterial;
  headlight: ShaderMaterial;
  phoneScreen: ShaderMaterial;
  gyroCyan: ShaderMaterial;
  turboOrange: ShaderMaterial;
  bagWarm: ShaderMaterial;
  emblemBox: ShaderMaterial;
  emblemBack: ShaderMaterial;
  plate: ShaderMaterial;
}

let cachedMats: SharedMaterials | null = null;
function getSharedMaterials(): SharedMaterials {
  if (cachedMats) return cachedMats;
  const boxTex = createKangarooEmblemTexture(true);
  const backTex = createKangarooEmblemTexture(false);
  const plateTex = createPlateTexture();
  cachedMats = {
    yellow: makeToon(CITY_PALETTE.riderYellow, { smooth: true, name: 'RiderYellow' }),
    yellowWarm: makeToon(CITY_PALETTE.boxGold, { smooth: true, name: 'RiderBoxGold' }),
    yellowDark: makeToon(CITY_PALETTE.riderYellowDark, { smooth: true, name: 'RiderYellowDark' }),
    dark: makeToon(CITY_PALETTE.riderStripe, { smooth: true, name: 'RiderDark' }),
    charcoal: makeToon('#303a4f', { smooth: true, name: 'RiderPants' }),
    chrome: makeToon('#cfd8e6', { smooth: true, name: 'ScooterChrome' }),
    mirrorGlass: makeToon('#9ee8f5', { smooth: true, emissive: 0.25, name: 'MirrorGlass' }),
    shockRed: makeToon('#eb5246', { smooth: true, name: 'ShockSpringRed' }),
    tire: makeToon('#1a202c', { smooth: true, name: 'ScooterTire' }),
    rim: makeToon('#b4c1d4', { smooth: true, name: 'ScooterRim' }),
    visor: makeToon(CITY_PALETTE.helmetVisor, { smooth: true, name: 'HelmetVisor' }),
    skin: makeToon('#f5c8a4', { smooth: true, name: 'RiderSkin' }),
    white: makeToon('#f4f1e8', { smooth: true, name: 'RiderWhite' }),
    shoeAccent: makeToon('#ff932b', { smooth: true, name: 'RiderShoeAccent' }),
    headlight: makeToon('#fff8d6', { smooth: true, emissive: 1.65, noOutline: true, castShadow: false, name: 'HeadlightLens' }),
    phoneScreen: makeToon('#4ff5cf', { emissive: 1.05, noOutline: true, castShadow: false, name: 'PhoneScreen' }),
    gyroCyan: makeToon('#44f0ea', { smooth: true, emissive: 0.78, name: 'GyroCyan' }),
    turboOrange: makeToon('#ff8830', { smooth: true, emissive: 0.88, name: 'TurboOrange' }),
    bagWarm: makeToon('#f5cf87', { smooth: true, emissive: 0.52, name: 'FoodBagWarm' }),
    emblemBox: makeToon('#ffffff', { map: boxTex, name: 'BoxEmblem' }),
    emblemBack: makeToon('#ffffff', { map: backTex, name: 'JacketEmblem' }),
    plate: makeToon('#ffffff', { map: plateTex, name: 'ScooterPlate' }),
  };
  return cachedMats;
}

function buildWheel(mats: SharedMaterials, radius: number, tube: number): Group {
  const wheel = new Group();
  const tire = new Mesh(new TorusGeometry(radius - tube * 0.5, tube, 12, 20), mats.tire);
  tire.rotation.y = Math.PI / 2;
  wheel.add(tire);

  const rimRing = new Mesh(new TorusGeometry(radius - tube * 0.92, tube * 0.34, 8, 16), mats.rim);
  rimRing.rotation.y = Math.PI / 2;
  wheel.add(rimRing);

  const hub = new Mesh(new CylinderGeometry(radius * 0.36, radius * 0.36, tube * 1.4, 12), mats.chrome);
  hub.rotation.z = Math.PI / 2;
  wheel.add(hub);

  // 3 clean spokes so wheel spin reads vividly while cruising
  for (let i = 0; i < 3; i++) {
    const spoke = new Mesh(new CapsuleGeometry(0.015, (radius - tube * 0.85) * 1.5, 4, 6), mats.dark);
    spoke.rotation.x = (i * Math.PI) / 3;
    wheel.add(spoke);
  }
  return wheel;
}

/** Build the sleek, sculpted, rounded bright-yellow Chinese delivery e-scooter matching `concept-gameplay.jpg`. */
function buildScooterAssembly(mats: SharedMaterials, includeBeam: boolean): ScooterVisualHandles {
  const root = new Group();
  root.name = 'YellowScooter';

  const taillightMat = makeToon('#ff3b3b', { smooth: true, emissive: 1.25, noOutline: true, castShadow: false, name: 'ScooterTaillight' });
  const hazardMat = makeToon('#ffaa22', { smooth: true, emissive: 0.0, noOutline: true, castShadow: false, name: 'ScooterHazard' });
  const cargoGlowMat = makeToon('#ffe382', { smooth: true, emissive: 0.55, noOutline: true, castShadow: false, name: 'CargoIndicator' });

  // Chunky rounded scooter wheels (contact at y = 0)
  const wheelR = 0.195;
  const frontWheel = buildWheel(mats, wheelR, 0.068);
  frontWheel.position.set(0, wheelR, 0.50);
  root.add(frontWheel);

  const rearWheel = buildWheel(mats, wheelR, 0.078);
  rearWheel.position.set(0, wheelR, -0.44);
  root.add(rearWheel);

  // Chrome twin front fork tubes & rear swingarm + red coil shock springs!
  for (const s of [-1, 1]) {
    const fork = new Mesh(new CylinderGeometry(0.018, 0.016, 0.36, 8), mats.chrome);
    fork.position.set(s * 0.085, 0.33, 0.45);
    fork.rotation.x = -0.28;
    root.add(fork);

    const swingArm = new Mesh(new CapsuleGeometry(0.022, 0.32, 4, 6), mats.dark);
    swingArm.rotation.x = Math.PI / 2 - 0.1;
    swingArm.position.set(s * 0.105, 0.22, -0.28);
    root.add(swingArm);

    const shock = new Mesh(new CylinderGeometry(0.020, 0.020, 0.22, 8), mats.shockRed);
    shock.position.set(s * 0.115, 0.31, -0.40);
    shock.rotation.x = 0.22;
    root.add(shock);
  }

  // Smooth curved front mudguard hugging front wheel
  const frontFender = new Mesh(
    new CylinderGeometry(0.225, 0.225, 0.16, 18, 1, true, -0.62, 1.72),
    mats.yellow,
  );
  frontFender.rotation.z = Math.PI / 2;
  frontFender.position.set(0, 0.215, 0.50);
  root.add(frontFender);

  // Rear mudguard hugging rear tire
  const rearFender = new Mesh(
    new CylinderGeometry(0.225, 0.225, 0.17, 16, 1, true, Math.PI - 0.9, 1.5),
    mats.dark,
  );
  rearFender.rotation.z = Math.PI / 2;
  rearFender.position.set(0, 0.215, -0.44);
  root.add(rearFender);

  // Rounded step-through floorboard deck + sculpted yellow side rocker panels
  const deck = new Mesh(createRoundedBoxGeometry(0.34, 0.075, 0.62, 0.032), mats.dark);
  deck.position.set(0, 0.215, 0.05);
  root.add(deck);

  for (const s of [-1, 1]) {
    const skirt = new Mesh(createRoundedBoxGeometry(0.068, 0.105, 0.66, 0.03), mats.yellow);
    skirt.position.set(s * 0.175, 0.21, 0.03);
    root.add(skirt);
  }

  // Sculpted curved aerodynamic yellow front leg shield / fairing (NO square boxes!)
  const apronCore = new Mesh(createRoundedBoxGeometry(0.36, 0.50, 0.19, 0.075), mats.yellow);
  apronCore.position.set(0, 0.49, 0.36);
  apronCore.rotation.x = -0.25;
  root.add(apronCore);

  const apronNose = new Mesh(new SphereGeometry(0.205, 16, 14), mats.yellow);
  apronNose.scale.set(0.92, 1.24, 0.78);
  apronNose.position.set(0, 0.48, 0.43);
  root.add(apronNose);

  // Inner dark curved knee-guard & cute glove hook
  const innerApron = new Mesh(createRoundedBoxGeometry(0.29, 0.43, 0.06, 0.025), mats.dark);
  innerApron.position.set(0, 0.47, 0.265);
  innerApron.rotation.x = -0.25;
  root.add(innerApron);

  // Chrome-ringed circular glowing headlamp on curved front shield
  const headlightBezel = new Mesh(new TorusGeometry(0.084, 0.018, 10, 18), mats.chrome);
  headlightBezel.position.set(0, 0.545, 0.56);
  headlightBezel.rotation.x = -0.10;
  root.add(headlightBezel);

  const headlightBacking = new Mesh(new CylinderGeometry(0.088, 0.092, 0.05, 14), mats.dark);
  headlightBacking.rotation.x = Math.PI / 2 - 0.10;
  headlightBacking.position.set(0, 0.545, 0.538);
  root.add(headlightBacking);

  const headlightLens = new Mesh(new SphereGeometry(0.075, 14, 12), mats.headlight);
  headlightLens.scale.set(1, 1.04, 0.45);
  headlightLens.position.set(0, 0.545, 0.562);
  root.add(headlightLens);

  const headlightAnchor = new Group();
  headlightAnchor.position.set(0, 0.545, 0.61);
  root.add(headlightAnchor);

  const headlightBeam = createHeadlightBeam();
  headlightBeam.visible = includeBeam;
  headlightAnchor.add(headlightBeam);

  // Cute teardrop front amber blinkers (flash warmly when parked!)
  for (const s of [-1, 1]) {
    const blinker = new Mesh(new SphereGeometry(0.032, 10, 8), hazardMat);
    blinker.scale.set(1.15, 0.85, 0.85);
    blinker.position.set(s * 0.155, 0.615, 0.475);
    root.add(blinker);
  }

  // Sleek steering head + chrome handlebars + twin oval mirrors + GPS phone!
  const handlebarPivot = new Group();
  handlebarPivot.position.set(0, 0.74, 0.30);
  root.add(handlebarPivot);

  const stemCowl = new Mesh(createRoundedBoxGeometry(0.20, 0.12, 0.17, 0.048), mats.yellow);
  stemCowl.position.set(0, 0.03, 0.03);
  handlebarPivot.add(stemCowl);

  // Tiny dark dashboard speedo gauge inset into cowl
  const dash = new Mesh(createRoundedBoxGeometry(0.11, 0.045, 0.07, 0.015), mats.dark);
  dash.position.set(0, 0.085, 0.01);
  dash.rotation.x = -0.35;
  handlebarPivot.add(dash);

  // Chrome handlebar tube
  const bar = new Mesh(new CylinderGeometry(0.018, 0.018, 0.58, 10), mats.chrome);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, 0.055, -0.02);
  handlebarPivot.add(bar);

  for (const s of [-1, 1]) {
    // Contoured rubber grip
    const grip = new Mesh(new CapsuleGeometry(0.026, 0.095, 5, 8), mats.tire);
    grip.rotation.z = Math.PI / 2;
    grip.position.set(s * 0.275, 0.055, -0.02);
    handlebarPivot.add(grip);

    // Chrome brake lever
    const lever = new Mesh(new CapsuleGeometry(0.008, 0.085, 4, 6), mats.chrome);
    lever.rotation.z = Math.PI / 2;
    lever.rotation.y = s * 0.25;
    lever.position.set(s * 0.22, 0.04, 0.03);
    handlebarPivot.add(lever);

    // Chrome mirror stalk + sleek oval mirror housing + light-blue glass
    const mirrorStem = new Mesh(new CylinderGeometry(0.007, 0.007, 0.145, 6), mats.chrome);
    mirrorStem.position.set(s * 0.175, 0.125, 0.0);
    mirrorStem.rotation.z = -s * 0.34;
    handlebarPivot.add(mirrorStem);

    const mirrorHousing = new Mesh(new SphereGeometry(0.046, 12, 10), mats.dark);
    mirrorHousing.scale.set(1.22, 0.82, 0.42);
    mirrorHousing.position.set(s * 0.22, 0.19, 0.005);
    handlebarPivot.add(mirrorHousing);

    const mirrorFace = new Mesh(new SphereGeometry(0.038, 10, 8), mats.mirrorGlass);
    mirrorFace.scale.set(1.16, 0.74, 0.18);
    mirrorFace.position.set(s * 0.22, 0.19, -0.011);
    handlebarPivot.add(mirrorFace);
  }

  // Handlebar-mounted rider GPS phone
  const phoneHolder = new Mesh(createRoundedBoxGeometry(0.076, 0.122, 0.022, 0.009), mats.dark);
  phoneHolder.position.set(-0.075, 0.115, -0.032);
  phoneHolder.rotation.x = -0.45;
  handlebarPivot.add(phoneHolder);

  const phoneScreen = new Mesh(new PlaneGeometry(0.058, 0.098), mats.phoneScreen);
  phoneScreen.position.set(-0.075, 0.117, -0.044);
  phoneScreen.rotation.y = Math.PI;
  phoneScreen.rotation.x = 0.45;
  handlebarPivot.add(phoneScreen);

  // Sculpted rounded rear fairing body (curved Vespa-like side pods, ZERO sharp cube!)
  const rearCore = new Mesh(createRoundedBoxGeometry(0.36, 0.24, 0.56, 0.095), mats.yellow);
  rearCore.position.set(0, 0.415, -0.28);
  root.add(rearCore);

  for (const s of [-1, 1]) {
    const flankPod = new Mesh(new SphereGeometry(0.16, 14, 12), mats.yellow);
    flankPod.scale.set(0.55, 0.72, 1.85);
    flankPod.position.set(s * 0.155, 0.40, -0.28);
    root.add(flankPod);
  }

  // Tapered curved tail cowl
  const tailCap = new Mesh(new SphereGeometry(0.175, 14, 12), mats.yellow);
  tailCap.scale.set(0.98, 0.68, 1.15);
  tailCap.position.set(0, 0.42, -0.50);
  root.add(tailCap);

  // Plush contoured dark leather seat cushion (rounded pill silhouette)
  const seatBase = new Mesh(createRoundedBoxGeometry(0.31, 0.105, 0.48, 0.048), mats.dark);
  seatBase.position.set(0, 0.555, -0.21);
  root.add(seatBase);

  const seatNose = new Mesh(new SphereGeometry(0.135, 12, 10), mats.dark);
  seatNose.scale.set(1.02, 0.39, 0.92);
  seatNose.position.set(0, 0.555, 0.02);
  root.add(seatNose);

  // Sleek rounded glowing red taillight bar + rear blinkers + plate
  const tailLight = new Mesh(createRoundedBoxGeometry(0.22, 0.056, 0.055, 0.022), taillightMat);
  tailLight.position.set(0, 0.44, -0.635);
  root.add(tailLight);

  // Twin glowing red-gold taillight speed streaks during Shift turbo
  const boostStreaks = new Group();
  boostStreaks.visible = false;
  const streakGeoH = new PlaneGeometry(0.14, 1.55);
  streakGeoH.rotateX(Math.PI / 2);
  const streakGeoV = new PlaneGeometry(0.14, 1.55);
  streakGeoV.rotateX(Math.PI / 2);
  streakGeoV.rotateZ(Math.PI / 2);
  const streakMat = new ShaderMaterial({
    name: 'TurboTaillightStreak',
    uniforms: { uTime: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float along = smoothstep(0.0, 0.88, vUv.y) * smoothstep(1.0, 0.90, vUv.y);
        float across = 1.0 - smoothstep(0.0, 0.5, abs(vUv.x - 0.5));
        float pulse = 0.80 + 0.20 * sin(uTime * 36.0 + vUv.y * 9.0);
        vec3 col = mix(vec3(1.0, 0.24, 0.14), vec3(1.0, 0.82, 0.30), vUv.y);
        gl_FragColor = vec4(col, along * across * 0.84 * pulse);
      }
    `,
    side: DoubleSide,
    userData: { noOutline: true, castShadow: false },
  });
  overlayBlending(streakMat, true);
  for (const s of [-1, 1]) {
    for (const geo of [streakGeoH, streakGeoV]) {
      const sMesh = new Mesh(geo, streakMat);
      sMesh.position.set(s * 0.08, 0.43, -1.40);
      sMesh.userData.noOutline = true;
      sMesh.userData.ignoreDepthPrepass = true;
      sMesh.renderOrder = 6;
      boostStreaks.add(sMesh);
    }
  }
  boostStreaks.userData.mat = streakMat;
  root.add(boostStreaks);

  for (const s of [-1, 1]) {
    const rearBlinker = new Mesh(new SphereGeometry(0.028, 8, 8), hazardMat);
    rearBlinker.position.set(s * 0.14, 0.44, -0.625);
    root.add(rearBlinker);
  }

  const mudFlap = new Mesh(createRoundedBoxGeometry(0.16, 0.16, 0.026, 0.008), mats.dark);
  mudFlap.position.set(0, 0.30, -0.62);
  mudFlap.rotation.x = 0.26;
  root.add(mudFlap);

  const plate = new Mesh(new PlaneGeometry(0.14, 0.072), mats.plate);
  plate.position.set(0, 0.30, -0.635);
  plate.rotation.y = Math.PI;
  plate.rotation.x = -0.26;
  root.add(plate);

  // Chrome tubular rear luggage rack supporting the insulated box
  const rackFrame = new Mesh(createRoundedBoxGeometry(0.34, 0.036, 0.34, 0.015), mats.chrome);
  rackFrame.position.set(0, 0.565, -0.62);
  root.add(rackFrame);

  // Crisp Rounded-Bevel Tapered `袋鼠快送` Rear Insulated Delivery Box (compact & sleek, NOT a giant Lego block!)
  const deliveryBox = new Group();
  deliveryBox.position.set(0, 0.585, -0.63);
  root.add(deliveryBox);

  // Slightly tapered rounded body
  const boxMain = new Mesh(createRoundedBoxGeometry(0.41, 0.35, 0.39, 0.052), mats.yellow);
  boxMain.position.y = 0.175;
  deliveryBox.add(boxMain);

  // Twin black nylon buckle straps wrapping cleanly around box corners, framing the kangaroo crest
  for (const s of [-1, 1]) {
    const strap = new Mesh(createRoundedBoxGeometry(0.028, 0.362, 0.402, 0.009), mats.dark);
    strap.position.set(s * 0.156, 0.18, 0);
    deliveryBox.add(strap);
    const buckle = new Mesh(createRoundedBoxGeometry(0.038, 0.040, 0.028, 0.007), mats.chrome);
    buckle.position.set(s * 0.156, 0.275, -0.20);
    deliveryBox.add(buckle);
  }

  // Dark zipper seam & hinged rounded lid (opens playfully when food bag bounces in!)
  const boxSeam = new Mesh(createRoundedBoxGeometry(0.425, 0.028, 0.405, 0.012), mats.dark);
  boxSeam.position.y = 0.325;
  deliveryBox.add(boxSeam);

  const boxLidPivot = new Group();
  boxLidPivot.position.set(0, 0.34, 0.19);
  deliveryBox.add(boxLidPivot);

  const boxLid = new Mesh(createRoundedBoxGeometry(0.435, 0.072, 0.415, 0.03), mats.yellowWarm);
  boxLid.position.set(0, 0.028, -0.19);
  boxLidPivot.add(boxLid);

  // Subtle glowing warm cargo status strip on lid back edge
  const cargoStrip = new Mesh(createRoundedBoxGeometry(0.24, 0.024, 0.024, 0.008), cargoGlowMat);
  cargoStrip.position.set(0, 0.052, -0.39);
  boxLidPivot.add(cargoStrip);

  // Visible glowing kraft takeaway food-bag that arcs joyfully into the insulated box on pickup!
  const foodBagBounce = new Group();
  foodBagBounce.visible = false;
  const bagBody = new Mesh(createRoundedBoxGeometry(0.15, 0.17, 0.12, 0.028), mats.bagWarm);
  foodBagBounce.add(bagBody);
  const bagSeal = new Mesh(createRoundedBoxGeometry(0.08, 0.045, 0.126, 0.01), mats.shockRed);
  bagSeal.position.y = 0.035;
  foodBagBounce.add(bagSeal);
  const bagHandle = new Mesh(new TorusGeometry(0.044, 0.010, 6, 12, Math.PI), mats.yellowDark);
  bagHandle.position.y = 0.088;
  foodBagBounce.add(bagHandle);
  deliveryBox.add(foodBagBounce);

  // Kangaroo Express emblem panels cleanly seated between the straps on BACK + LEFT + RIGHT faces
  const emblemBack = new Mesh(new PlaneGeometry(0.26, 0.23), mats.emblemBox);
  emblemBack.position.set(0, 0.162, -0.199);
  emblemBack.rotation.y = Math.PI;
  deliveryBox.add(emblemBack);

  for (const s of [-1, 1]) {
    const emblemSide = new Mesh(new PlaneGeometry(0.26, 0.23), mats.emblemBox);
    emblemSide.position.set(s * 0.208, 0.162, 0);
    emblemSide.rotation.y = s * (Math.PI / 2);
    deliveryBox.add(emblemSide);
  }

  // Retractable metallic side kickstand (deploys cleanly when parked!)
  const kickstand = new Group();
  kickstand.position.set(0.15, 0.18, -0.16);
  const standLeg = new Mesh(new CapsuleGeometry(0.012, 0.22, 4, 6), mats.chrome);
  standLeg.position.set(0.06, -0.10, -0.02);
  standLeg.rotation.z = 0.42;
  standLeg.rotation.x = 0.12;
  kickstand.add(standLeg);
  const standFoot = new Mesh(new CylinderGeometry(0.026, 0.030, 0.014, 8), mats.dark);
  standFoot.position.set(0.11, -0.19, -0.035);
  kickstand.add(standFoot);
  kickstand.visible = false;
  root.add(kickstand);

  // --- Tangible Visible Upgrade Kits ---
  // 1. Turbo Upgrade: twin glowing sculpted lithium boost pods
  const turboGroup = new Group();
  turboGroup.visible = false;
  for (const s of [-1, 1]) {
    const pod = new Mesh(new CapsuleGeometry(0.048, 0.22, 6, 10), mats.dark);
    pod.rotation.x = Math.PI / 2 - 0.12;
    pod.position.set(s * 0.22, 0.36, -0.44);
    turboGroup.add(pod);
    const ring = new Mesh(new TorusGeometry(0.044, 0.014, 8, 14), mats.turboOrange);
    ring.position.set(s * 0.22, 0.345, -0.58);
    turboGroup.add(ring);
  }
  root.add(turboGroup);

  // 2. Shockbox Upgrade: cyan glowing gimbal ring + rounded corner stabilizers
  const shockGroup = new Group();
  shockGroup.visible = false;
  const gyroRing = new Mesh(new TorusGeometry(0.265, 0.018, 8, 22), mats.gyroCyan);
  gyroRing.rotation.x = Math.PI / 2;
  gyroRing.position.y = 0.04;
  shockGroup.add(gyroRing);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const bumper = new Mesh(new CapsuleGeometry(0.028, 0.07, 4, 8), mats.gyroCyan);
      bumper.position.set(sx * 0.205, 0.34, sz * 0.195);
      shockGroup.add(bumper);
    }
  }
  deliveryBox.add(shockGroup);

  // 3. Radar Upgrade: spinning golden dispatch dish atop the box
  const radarGroup = new Group();
  radarGroup.visible = false;
  radarGroup.position.set(0.14, 0.068, -0.28);
  const radarMast = new Mesh(new CylinderGeometry(0.014, 0.020, 0.13, 8), mats.chrome);
  radarMast.position.y = 0.065;
  radarGroup.add(radarMast);
  const radarDish = new Group();
  radarDish.position.y = 0.14;
  const dishArc = new Mesh(new CylinderGeometry(0.072, 0.018, 0.044, 12), mats.yellowWarm);
  dishArc.rotation.x = Math.PI / 2.6;
  radarDish.add(dishArc);
  const dishTip = new Mesh(new SphereGeometry(0.024, 8, 8), mats.gyroCyan);
  dishTip.position.set(0, 0.02, 0.04);
  radarDish.add(dishTip);
  radarGroup.add(radarDish);
  boxLidPivot.add(radarGroup);

  return {
    root,
    handlebarPivot,
    frontWheel,
    rearWheel,
    deliveryBox,
    boxLidPivot,
    foodBagBounce,
    headlightAnchor,
    headlightBeam,
    taillightMat,
    hazardMat,
    turboGroup,
    shockGroup,
    radarGroup,
    radarDish,
    cargoGlowMat,
    boostStreaks,
    kickstand,
  };
}

/** Build the playable sculpted Kangaroo-Ear Yellow Delivery Rider + E-Scooter + 3D Directional Compass! */
export function createRider(): RiderRig {
  const mats = getSharedMaterials();
  const group = new Group();
  group.name = 'DeliveryRider';

  const shadow = createContactShadow(0.46, 0.78);
  group.add(shadow);
  group.userData.shadow = shadow;

  // Floating sleek 3D directional compass chevron pointing cleanly toward active pickup/drop-off!
  const compass = createCompassChevron();
  group.add(compass.pivot);

  const rigRoot = new Group();
  group.add(rigRoot);

  const scooter = buildScooterAssembly(mats, true);
  rigRoot.add(scooter.root);

  // Smooth rounded Rider Body assembly
  const bodyRoot = new Group();
  rigRoot.add(bodyRoot);

  const torso = new Group();
  bodyRoot.add(torso);

  // Smooth sculpted yellow hoodie torso (rounded pill profile)
  const jacketCore = new Mesh(new CapsuleGeometry(0.172, 0.22, 8, 14), mats.yellow);
  jacketCore.scale.set(1.06, 1.0, 0.86);
  jacketCore.position.y = 0.23;
  torso.add(jacketCore);

  const hem = new Mesh(new TorusGeometry(0.172, 0.032, 8, 16), mats.dark);
  hem.rotation.x = Math.PI / 2;
  hem.scale.set(1.05, 0.86, 1.0);
  hem.position.y = 0.055;
  torso.add(hem);

  const zipper = new Mesh(new CapsuleGeometry(0.015, 0.34, 4, 6), mats.dark);
  zipper.position.set(0, 0.23, 0.145);
  torso.add(zipper);

  // Cozy folded hoodie collar & soft hood resting behind neck
  const hoodCollar = new Mesh(new TorusGeometry(0.145, 0.052, 10, 16), mats.yellowWarm);
  hoodCollar.rotation.x = Math.PI / 2 + 0.22;
  hoodCollar.position.set(0, 0.425, -0.035);
  torso.add(hoodCollar);

  const hoodFlap = new Mesh(new SphereGeometry(0.125, 12, 10), mats.yellowDark);
  hoodFlap.scale.set(1.12, 0.56, 0.78);
  hoodFlap.position.set(0, 0.375, -0.14);
  torso.add(hoodFlap);

  const jacketEmblem = new Mesh(new PlaneGeometry(0.18, 0.18), mats.emblemBack);
  jacketEmblem.position.set(0, 0.22, -0.155);
  jacketEmblem.rotation.y = Math.PI;
  torso.add(jacketEmblem);

  for (const s of [-1, 1]) {
    const strap = new Mesh(new TorusGeometry(0.15, 0.016, 6, 14), mats.dark);
    strap.rotation.y = Math.PI / 2;
    strap.scale.set(0.92, 1.15, 1.0);
    strap.position.set(s * 0.11, 0.25, 0.0);
    torso.add(strap);
  }

  // Sleek rounded insulated delivery backpack worn when dismounted on foot!
  const footBackpack = new Group();
  footBackpack.position.set(0, 0.22, -0.225);
  footBackpack.visible = false;
  const packBody = new Mesh(createRoundedBoxGeometry(0.27, 0.29, 0.18, 0.042), mats.yellowWarm);
  footBackpack.add(packBody);
  const packEmblem = new Mesh(new PlaneGeometry(0.20, 0.20), mats.emblemBox);
  packEmblem.position.set(0, 0, -0.093);
  packEmblem.rotation.y = Math.PI;
  footBackpack.add(packEmblem);
  torso.add(footBackpack);

  // Head + Smooth Glossy Yellow Kangaroo-Ear Helmet!
  const headPivot = new Group();
  headPivot.position.set(0, 0.47, 0.01);
  torso.add(headPivot);

  const face = new Mesh(new SphereGeometry(0.154, 14, 12), mats.skin);
  face.position.set(0, 0.14, 0.03);
  headPivot.add(face);

  for (const s of [-1, 1]) {
    const eye = new Mesh(new SphereGeometry(0.022, 8, 8), mats.dark);
    eye.position.set(s * 0.054, 0.148, 0.168);
    headPivot.add(eye);
    const sparkle = new Mesh(new SphereGeometry(0.007, 6, 6), mats.white);
    sparkle.position.set(s * 0.048, 0.156, 0.186);
    headPivot.add(sparkle);
  }

  const helmetDome = new Mesh(new SphereGeometry(0.194, 18, 16, 0, Math.PI * 2, 0, Math.PI * 0.68), mats.yellow);
  helmetDome.position.set(0, 0.155, -0.005);
  helmetDome.rotation.x = -0.18;
  headPivot.add(helmetDome);

  const helmetBack = new Mesh(new SphereGeometry(0.188, 16, 14), mats.yellow);
  helmetBack.scale.set(0.98, 0.94, 0.96);
  helmetBack.position.set(0, 0.14, -0.032);
  headPivot.add(helmetBack);

  const visorShield = new Mesh(new CylinderGeometry(0.188, 0.182, 0.095, 18, 1, true, -0.88, 1.76), mats.visor);
  visorShield.position.set(0, 0.165, 0.015);
  visorShield.rotation.x = -0.10;
  headPivot.add(visorShield);

  const visorBrow = new Mesh(new CylinderGeometry(0.192, 0.192, 0.022, 18, 1, true, -0.92, 1.84), mats.dark);
  visorBrow.position.set(0, 0.212, 0.014);
  visorBrow.rotation.x = -0.10;
  headPivot.add(visorBrow);

  // Two iconic plush rounded kangaroo ears on helmet
  const ears: Group[] = [];
  for (const s of [-1, 1]) {
    const earPivot = new Group();
    earPivot.position.set(s * 0.105, 0.30, -0.005);
    earPivot.rotation.z = -s * 0.40;
    earPivot.rotation.x = -0.14;

    const earMain = new Mesh(new SphereGeometry(0.068, 14, 12), mats.yellow);
    earMain.scale.set(0.84, 1.80, 0.50);
    earMain.position.y = 0.095;
    earPivot.add(earMain);

    const earInner = new Mesh(new SphereGeometry(0.044, 10, 8), mats.yellowDark);
    earInner.scale.set(0.75, 1.48, 0.32);
    earInner.position.set(0, 0.088, 0.024);
    earPivot.add(earInner);

    headPivot.add(earPivot);
    ears.push(earPivot);
  }

  // Smooth capsule arms + cuffed gloves
  const makeArm = (side: -1 | 1): Group => {
    const arm = new Group();
    arm.position.set(side * 0.205, 0.365, 0.0);
    const sleeve = new Mesh(new CapsuleGeometry(0.052, 0.24, 6, 10), mats.yellow);
    sleeve.position.y = -0.15;
    arm.add(sleeve);
    const cuff = new Mesh(new TorusGeometry(0.048, 0.016, 6, 10), mats.dark);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = -0.30;
    arm.add(cuff);
    const glove = new Mesh(new SphereGeometry(0.049, 10, 8), mats.dark);
    glove.position.y = -0.35;
    arm.add(glove);
    return arm;
  };
  const leftArm = makeArm(1);
  const rightArm = makeArm(-1);
  torso.add(leftArm, rightArm);

  // Smooth capsule legs + rounded boots/sneakers (kick down naturally on stop!)
  const makeLeg = (side: -1 | 1): Group => {
    const leg = new Group();
    leg.position.set(side * 0.105, 0.02, 0.0);
    const pant = new Mesh(new CapsuleGeometry(0.062, 0.26, 6, 10), mats.charcoal);
    pant.position.y = -0.19;
    leg.add(pant);

    // Rounded sneaker boot (NO square BoxGeometry shoes!)
    const boot = new Mesh(new CapsuleGeometry(0.052, 0.09, 6, 10), mats.dark);
    boot.rotation.x = Math.PI / 2;
    boot.scale.set(1.06, 1.0, 0.82);
    boot.position.set(0, -0.39, 0.035);
    leg.add(boot);

    const sole = new Mesh(new CapsuleGeometry(0.054, 0.095, 5, 8), mats.white);
    sole.rotation.x = Math.PI / 2;
    sole.scale.set(1.08, 1.0, 0.32);
    sole.position.set(0, -0.425, 0.035);
    leg.add(sole);

    const stripe = new Mesh(new SphereGeometry(0.036, 8, 6), mats.shoeAccent);
    stripe.scale.set(1.45, 0.52, 0.92);
    stripe.position.set(0, -0.382, 0.042);
    leg.add(stripe);
    return leg;
  };
  const leftLeg = makeLeg(1);
  const rightLeg = makeLeg(-1);
  bodyRoot.add(leftLeg, rightLeg);

  let currentUpgrades: Record<UpgradeId, boolean> = { turbo: false, shockbox: false, radar: false };
  let wheelAngle = 0;
  let smoothLean = 0;
  let smoothPitch = 0;
  let smoothSteer = 0;
  let smoothStopKick = 0;
  let boxBounce = 0;
  let walkPhase = 0;
  let pickupAnim = 0;
  const pickupColor = new Color('#ffca3a');
  const dropoffColor = new Color('#37f08b');

  const setUpgrades = (upgrades: Record<UpgradeId, boolean>) => {
    currentUpgrades = { ...upgrades };
    scooter.turboGroup.visible = upgrades.turbo;
    scooter.shockGroup.visible = upgrades.shockbox;
    scooter.radarGroup.visible = upgrades.radar;
  };

  const triggerPickupBounce = () => {
    pickupAnim = 0.85;
  };

  const update = (state: RiderAnimState) => {
    const dt = Math.min(0.1, Math.max(0.001, state.dt));
    const t = state.elapsed;

    scooter.root.visible = state.riding;
    footBackpack.visible = !state.riding;

    // Spin upgrade radar dish smoothly
    if (scooter.radarGroup.visible) {
      scooter.radarDish.rotation.y = t * 2.8;
    }

    // Glowing food-bag bounce animation into the yellow insulated box on pickup!
    if (pickupAnim > 0) {
      pickupAnim = Math.max(0, pickupAnim - dt);
      const p = 1 - pickupAnim / 0.85; // 0..1
      scooter.foodBagBounce.visible = state.riding && p < 0.78;
      if (p < 0.78) {
        const arc = p / 0.78;
        const height = 0.45 + Math.sin(arc * Math.PI) * 0.62 - arc * 0.25;
        const z = 0.46 * (1 - arc);
        scooter.foodBagBounce.position.set(0, height, z);
        scooter.foodBagBounce.rotation.set(arc * Math.PI * 1.4, arc * 2.2, 0);
        const s = 1 - Math.max(0, (arc - 0.65) / 0.35) * 0.72;
        scooter.foodBagBounce.scale.setScalar(Math.max(0.2, s));
      }
      // Lid pops open to receive the bag then snaps shut with a joyful jolt!
      const lidOpen = p < 0.75 ? Math.sin((p / 0.75) * Math.PI) * 0.78 : 0;
      scooter.boxLidPivot.rotation.x = lidOpen;
    } else {
      scooter.foodBagBounce.visible = false;
      scooter.boxLidPivot.rotation.x = 0;
    }

    // Floating sleek 3D neon directional compass chevron pointing toward active station!
    if (state.guideYaw !== undefined && state.guideYaw !== null && state.guideKind) {
      compass.pivot.visible = true;
      compass.pivot.rotation.y = state.guideYaw;
      const col = state.guideKind === 'pickup' ? pickupColor : dropoffColor;
      compass.fillMat.uniforms.uColor.value.copy(col);
      compass.haloMat.uniforms.uColor.value.copy(col);
      const bob = Math.sin(t * 4.6) * 0.055;
      const nearBoost = state.guideDist !== undefined && state.guideDist < 8 ? 1.12 : 0.92;
      compass.arrow.position.set(0, (state.riding ? 1.68 : 1.56) + bob, state.riding ? 0.90 : 0.72);
      compass.arrow.scale.setScalar(nearBoost * (0.94 + 0.07 * Math.sin(t * 6.0)));
    } else {
      compass.pivot.visible = false;
    }

    // Cargo indicator strip glows warm when carrying food
    scooter.cargoGlowMat.uniforms.uEmissive.value = state.hasCargo ? 0.92 + 0.25 * Math.sin(t * 4.5) : 0.06;

    // Headlight beam & flare intensify on turbo
    const coneMat = scooter.headlightBeam.userData.coneMat as ShaderMaterial | undefined;
    const poolMat = scooter.headlightBeam.userData.poolMat as ShaderMaterial | undefined;
    const flareMat = scooter.headlightBeam.userData.flareMat as ShaderMaterial | undefined;
    if (coneMat && poolMat && flareMat) {
      const boostLift = state.boosting ? 1.35 : 1.0;
      coneMat.uniforms.uIntensity.value = state.riding ? 0.34 * boostLift : 0;
      poolMat.uniforms.uIntensity.value = state.riding ? 0.34 * boostLift : 0;
      flareMat.uniforms.uIntensity.value = state.riding ? 0.45 * boostLift : 0;
    }

    // Taillight flares brighter & ignites twin speed streaks when turbo-boosting
    scooter.taillightMat.uniforms.uEmissive.value = state.boosting
      ? 2.2 + 0.3 * Math.sin(t * 26)
      : state.speed < 0.4 ? 1.7 : 1.12;
    scooter.boostStreaks.visible = state.riding && state.boosting && state.speed > 2.0;
    if (scooter.boostStreaks.visible) {
      const sMat = scooter.boostStreaks.userData.mat as ShaderMaterial | undefined;
      if (sMat) sMat.uniforms.uTime.value = t;
    }

    const steerTarget = Math.max(-1, Math.min(1, state.steer));
    smoothSteer += (steerTarget - smoothSteer) * (1 - Math.exp(-dt * 12));

    if (state.riding) {
      // Smooth stop-foot kickdown: when scooter slows near a stop, rider plants left boot down on asphalt!
      const stopTarget = state.speed < 0.55 && !state.airborne ? 1 : 0;
      smoothStopKick += (stopTarget - smoothStopKick) * (1 - Math.exp(-dt * 9));

      const leanTarget = -smoothSteer * Math.min(1, state.speedRatio * 0.92 + 0.15) * 0.36 + smoothStopKick * 0.06;
      smoothLean += (leanTarget - smoothLean) * (1 - Math.exp(-dt * 10));

      const jumpPitch = state.airborne ? Math.max(-0.24, Math.min(0.32, -state.verticalSpeed * 0.042)) : 0;
      const boostPitch = state.boosting && !state.airborne ? -0.08 : 0;
      const pitchTarget = jumpPitch + boostPitch;
      smoothPitch += (pitchTarget - smoothPitch) * (1 - Math.exp(-dt * 11));

      const vib = state.boosting ? Math.sin(t * 54) * 0.012 : Math.sin(t * 14) * 0.003 * Math.min(1, state.speedRatio);
      rigRoot.position.set(0, vib, 0);
      rigRoot.rotation.set(smoothPitch, 0, smoothLean);

      wheelAngle += (state.speed / 0.195) * dt;
      scooter.frontWheel.rotation.x = wheelAngle;
      scooter.rearWheel.rotation.x = wheelAngle;
      scooter.handlebarPivot.rotation.y = smoothSteer * 0.44;
      scooter.frontWheel.rotation.y = smoothSteer * 0.36;

      // Secondary bounce on delivery box (bumps, jumps, pickup snap!)
      const pickupSnap = pickupAnim > 0 && pickupAnim < 0.25 ? Math.sin((pickupAnim / 0.25) * Math.PI) * 0.16 : 0;
      boxBounce += ((state.bumpJolt * 0.14 + pickupSnap) - boxBounce) * (1 - Math.exp(-dt * 14));
      const boxSway = Math.sin(t * (state.boosting ? 28 : 9)) * (state.boosting ? 0.032 : 0.01 * state.speedRatio);
      scooter.deliveryBox.rotation.z = -smoothLean * 0.28 + boxSway;
      scooter.deliveryBox.rotation.x = boxBounce + (state.boosting ? -0.05 : 0);

      // Seated rider posture
      bodyRoot.position.set(0, 0.565 + vib * 0.6, -0.16);
      torso.rotation.set(0.24 + (state.boosting ? 0.12 : 0), 0, smoothLean * 0.15);
      headPivot.rotation.set(-0.18, smoothSteer * 0.25, -smoothLean * 0.22);

      // Hands gripping curved handlebars naturally
      leftArm.rotation.set(-1.12, -0.12, -0.18 - smoothSteer * 0.14);
      rightArm.rotation.set(-1.12, 0.12, 0.18 - smoothSteer * 0.14);

      // Left boot kicks down smoothly toward asphalt when stopped; both knees plant on deck while riding!
      leftLeg.position.set(0.132 + smoothStopKick * 0.062, 0.03 - smoothStopKick * 0.085, 0.06 - smoothStopKick * 0.07);
      leftLeg.rotation.set(-0.88 + smoothStopKick * 0.76, 0.12 + smoothStopKick * 0.14, 0.08 + smoothStopKick * 0.18);

      rightLeg.position.set(-0.135, 0.03, 0.06);
      rightLeg.rotation.set(-0.88, -0.12, -0.08);

      // Kangaroo ears flutter in the night breeze & perk up on honk!
      const earFlutter = 0.08 + state.speedRatio * 0.38 + (state.boosting ? 0.18 : 0);
      const honkPerk = state.honkTimer > 0 ? Math.sin(t * 28) * 0.24 : 0;
      ears[0].rotation.x = -earFlutter + Math.sin(t * 16) * 0.06 * state.speedRatio + honkPerk;
      ears[1].rotation.x = -earFlutter + Math.cos(t * 16) * 0.06 * state.speedRatio - honkPerk;

      shadow.scale.set(1.0, 1.0, 1.0);
    } else {
      // Dismounted agile on-foot sprint mode!
      smoothLean += (0 - smoothLean) * (1 - Math.exp(-dt * 14));
      smoothPitch += (0 - smoothPitch) * (1 - Math.exp(-dt * 14));
      smoothStopKick = 0;
      rigRoot.position.set(0, 0, 0);
      rigRoot.rotation.set(0, 0, smoothLean * 0.3);

      const moveAmt = Math.min(1.4, state.speed / 3.2);
      if (moveAmt > 0.05) walkPhase += dt * (7.5 + moveAmt * 5.2);
      const stride = Math.sin(walkPhase) * Math.min(1, moveAmt);
      const bounce = Math.abs(Math.sin(walkPhase)) * 0.065 * Math.min(1, moveAmt);

      bodyRoot.position.set(0, 0.44 + bounce, 0);
      torso.rotation.set(0.08 + 0.14 * Math.min(1, moveAmt), stride * 0.09, -stride * 0.04);
      headPivot.rotation.set(-0.06, -stride * 0.06, 0);

      leftLeg.position.set(0.105, 0.02, 0);
      rightLeg.position.set(-0.105, 0.02, 0);
      leftLeg.rotation.set(stride * 0.78, 0, 0);
      rightLeg.rotation.set(-stride * 0.78, 0, 0);

      leftArm.rotation.set(-stride * 0.72, 0, -0.14);
      rightArm.rotation.set(stride * 0.72, 0, 0.14);

      if (state.honkTimer > 0) {
        rightArm.rotation.set(-2.2, 0, 0.45 + Math.sin(t * 22) * 0.35);
      }

      const earBob = Math.sin(walkPhase * 2) * 0.14 * Math.min(1, moveAmt);
      ears[0].rotation.x = -0.12 + earBob;
      ears[1].rotation.x = -0.12 - earBob;

      shadow.scale.set(0.72, 1.0, 0.56);
    }
  };

  const getHeadlightWorldPosition = (out: Vector3): Vector3 => {
    scooter.headlightAnchor.getWorldPosition(out);
    return out;
  };

  return {
    group,
    update,
    setUpgrades,
    triggerPickupBounce,
    getHeadlightWorldPosition,
    getScooterLocalSpec: () => ({ upgrades: { ...currentUpgrades } }),
  };
}

/** Build the sleek parked yellow e-scooter with deployed kickstand & blinking amber hazard lights! */
export function createParkedScooter(): ParkedScooterRig {
  const mats = getSharedMaterials();
  const group = new Group();
  group.name = 'ParkedYellowScooter';
  group.visible = false;

  const shadow = createContactShadow(0.45, 0.74);
  group.add(shadow);

  // Subtle MRT-safe pulsing amber curb ring so the parked scooter looks cleanly grounded & easy to spot
  const curbRingGeo = new PlaneGeometry(1.45, 1.75);
  curbRingGeo.rotateX(-Math.PI / 2);
  const curbRingMat = new ShaderMaterial({
    name: 'ParkedCurbGlow',
    uniforms: { uPulse: { value: 0.4 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uPulse;
      varying vec2 vUv;
      void main() {
        float d = length(vUv);
        float ring = smoothstep(0.95, 0.78, d) * smoothstep(0.60, 0.76, d);
        gl_FragColor = vec4(1.0, 0.78, 0.24, ring * uPulse);
      }
    `,
    side: DoubleSide,
    userData: { noOutline: true, castShadow: false },
  });
  overlayBlending(curbRingMat, true);
  const curbRing = new Mesh(curbRingGeo, curbRingMat);
  curbRing.position.y = 0.02;
  curbRing.userData.noOutline = true;
  curbRing.userData.ignoreDepthPrepass = true;
  curbRing.renderOrder = 4;
  group.add(curbRing);

  // Authentic kickstand curb tilt (leaning gently onto left kickstand!)
  const tiltWrap = new Group();
  tiltWrap.rotation.z = -0.14;
  group.add(tiltWrap);

  const scooter = buildScooterAssembly(mats, false);
  scooter.kickstand.visible = true;
  scooter.handlebarPivot.rotation.y = 0.36;
  scooter.frontWheel.rotation.y = 0.32;
  scooter.taillightMat.uniforms.uEmissive.value = 0.58;
  tiltWrap.add(scooter.root);

  const position = new Vector3();
  const normal = new Vector3(0, 1, 0);
  const forward = new Vector3(0, 0, 1);

  const setUpgrades = (upgrades: Record<UpgradeId, boolean>) => {
    scooter.turboGroup.visible = upgrades.turbo;
    scooter.shockGroup.visible = upgrades.shockbox;
    scooter.radarGroup.visible = upgrades.radar;
  };

  return {
    group,
    active: false,
    position,
    normal,
    forward,
    setUpgrades,
    place(pos, norm, fwd, upgrades) {
      this.active = true;
      position.copy(pos);
      normal.copy(norm).normalize();
      forward.copy(fwd).normalize();
      setUpgrades(upgrades);
      group.position.copy(position);
      group.up.copy(normal);
      group.visible = true;
    },
    hide() {
      this.active = false;
      group.visible = false;
    },
    update(elapsed) {
      if (!this.active) return;
      const blinkOn = Math.sin(elapsed * Math.PI * 3.8) > 0;
      scooter.hazardMat.uniforms.uEmissive.value = blinkOn ? 1.95 : 0.08;
      curbRingMat.uniforms.uPulse.value = blinkOn ? 0.36 : 0.14;
      if (scooter.radarGroup.visible) {
        scooter.radarDish.rotation.y = elapsed * 1.6;
      }
    },
  };
}
