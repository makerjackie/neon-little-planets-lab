import {
  CapsuleGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, Group, Mesh,
  PlaneGeometry, ShaderMaterial, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector3,
} from 'three';
import { PLANET_RADIUS, SEA_RADIUS } from '../chapter/data';
import type { World } from '../contracts';
import type { CollisionWorld } from '../physics';
import { overlayBlending } from '../art/blend';
import { createToonMaterial } from '../art/toon';
import { sphereOrientation, sphereTangent } from '../sphere';
import { createRoundedBoxGeometry } from './rider';

export interface TrafficNearMissEvent {
  vehicleId: string;
  vehicleName: string;
  position: Vector3;
  normal: Vector3;
}

export interface TrafficBumpEvent {
  vehicleId: string;
  vehicleName: string;
  pushDir: Vector3;
  position: Vector3;
  normal: Vector3;
}

export interface TrafficUpdateResult {
  nearMiss: TrafficNearMissEvent | null;
  bump: TrafficBumpEvent | null;
}

export interface TrafficVehicleSummary {
  id: string;
  name: string;
  kind: 'taxi' | 'ev' | 'bus' | 'scooter';
  position: Vector3;
}

export interface TrafficManager {
  group: Group;
  vehicles: TrafficVehicleSummary[];
  onHonk(origin: Vector3): number;
  update(
    dt: number,
    elapsed: number,
    riderPos: Vector3,
    riderForward: Vector3,
    riderSpeed: number,
    riding: boolean,
  ): TrafficUpdateResult;
}

interface VehicleSpec {
  id: string;
  name: string;
  kind: 'taxi' | 'ev' | 'bus' | 'scooter';
  startFrac: number;
  cruiseSpeed: number;
  laneOffset: number;
  hitRadius: number;
  nearMissRadius: number;
  bodyColor: string;
  accentColor: string;
}

const VEHICLE_SPECS: VehicleSpec[] = [
  {
    id: 'veh_taxi',
    name: '夜班出租车',
    kind: 'taxi',
    startFrac: 0.04,
    cruiseSpeed: 3.15,
    laneOffset: -0.78,
    hitRadius: 0.94,
    nearMissRadius: 2.38,
    bodyColor: '#2fb8a6',
    accentColor: '#ffc928',
  },
  {
    id: 'veh_ev',
    name: '迷你薄荷电车',
    kind: 'ev',
    startFrac: 0.24,
    cruiseSpeed: 2.85,
    laneOffset: 0.78,
    hitRadius: 0.86,
    nearMissRadius: 2.32,
    bodyColor: '#8ee0c6',
    accentColor: '#f6f2e6',
  },
  {
    id: 'veh_bus',
    name: '深夜环城微巴',
    kind: 'bus',
    startFrac: 0.47,
    cruiseSpeed: 2.55,
    laneOffset: -0.82,
    hitRadius: 1.06,
    nearMissRadius: 2.45,
    bodyColor: '#f3ead6',
    accentColor: '#eb6c4e',
  },
  {
    id: 'veh_scooter_1',
    name: '夜归通勤电驴',
    kind: 'scooter',
    startFrac: 0.68,
    cruiseSpeed: 3.45,
    laneOffset: 0.86,
    hitRadius: 0.72,
    nearMissRadius: 2.24,
    bodyColor: '#69b3e8',
    accentColor: '#f7f3e8',
  },
  {
    id: 'veh_scooter_2',
    name: '买宵夜小电驴',
    kind: 'scooter',
    startFrac: 0.86,
    cruiseSpeed: 3.25,
    laneOffset: -0.86,
    hitRadius: 0.72,
    nearMissRadius: 2.24,
    bodyColor: '#f07b6b',
    accentColor: '#ffd97a',
  },
];

function makeMat(color: string, opts: { emissive?: number; noOutline?: boolean; map?: CanvasTexture; name?: string } = {}): ShaderMaterial {
  const mat = createToonMaterial({
    color,
    alwaysAlive: true,
    emissive: opts.emissive ?? 0,
    noOutline: opts.noOutline ?? false,
    castShadow: !(opts.noOutline ?? false),
    name: opts.name ?? `Traffic_${color}`,
    map: opts.map,
  });
  mat.userData.smoothInkNormal = true;
  return mat;
}

function createTaxiRoofSignTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffd447';
  ctx.fillRect(0, 0, 128, 64);
  ctx.strokeStyle = '#1b2434';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 122, 58);
  ctx.fillStyle = '#1b2434';
  ctx.font = '900 32px "PingFang SC", "Noto Sans SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TAXI', 64, 34);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

function createBusDestTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#141a26';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#ffb838';
  ctx.font = '900 30px "PingFang SC", "Noto Sans SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('夜班环线 · 01', 128, 34);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

function createHeadlightPool(width: number, length: number, zOff: number): Mesh {
  const geo = new PlaneGeometry(width, length);
  geo.rotateX(-Math.PI / 2);
  const mat = new ShaderMaterial({
    name: 'TrafficHeadlightPool',
    uniforms: { uColor: { value: new Color('#ffe6a4') }, uIntensity: { value: 0.28 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        float d = length(vec2(vUv.x * 1.15, vUv.y));
        float a = pow(smoothstep(1.0, 0.0, d), 2.2) * uIntensity;
        gl_FragColor = vec4(uColor, a);
      }
    `,
    side: DoubleSide,
    userData: { noOutline: true, castShadow: false },
  });
  overlayBlending(mat, true);
  const mesh = new Mesh(geo, mat);
  mesh.position.set(0, 0.028, zOff);
  mesh.userData.noOutline = true;
  mesh.userData.ignoreDepthPrepass = true;
  mesh.renderOrder = 4;
  return mesh;
}

function createVehicleShadow(rx: number, rz: number): Mesh {
  const geo = new PlaneGeometry(rx * 2, rz * 2);
  geo.rotateX(-Math.PI / 2);
  const mat = new ShaderMaterial({
    name: 'TrafficShadow',
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec2 vUv; void main(){ float a = smoothstep(1.0, 0.15, length(vUv)) * 0.38; gl_FragColor = vec4(0.05, 0.08, 0.15, a); }`,
    userData: { noOutline: true, castShadow: false },
  });
  overlayBlending(mat, false);
  const mesh = new Mesh(geo, mat);
  mesh.position.y = 0.014;
  mesh.userData.noOutline = true;
  mesh.userData.ignoreDepthPrepass = true;
  mesh.renderOrder = 3;
  return mesh;
}

interface VehicleVisual {
  group: Group;
  bodyPivot: Group;
  wheels: Group[];
  headlightMat: ShaderMaterial;
  taillightMat: ShaderMaterial;
}

function buildTinyWheel(tireMat: ShaderMaterial, rimMat: ShaderMaterial, r: number, tube: number): Group {
  const w = new Group();
  const tire = new Mesh(new TorusGeometry(r - tube * 0.5, tube, 8, 14), tireMat);
  tire.rotation.y = Math.PI / 2;
  w.add(tire);
  const hub = new Mesh(new CylinderGeometry(r * 0.45, r * 0.45, tube * 1.4, 10), rimMat);
  hub.rotation.z = Math.PI / 2;
  w.add(hub);
  return w;
}

function buildVehicleMesh(spec: VehicleSpec): VehicleVisual {
  const group = new Group();
  group.name = `Traffic_${spec.id}`;
  const bodyPivot = new Group();
  group.add(bodyPivot);

  const bodyMat = makeMat(spec.bodyColor);
  const accentMat = makeMat(spec.accentColor);
  const darkMat = makeMat('#222a3a');
  const glassMat = makeMat('#3a546d', { emissive: 0.25 });
  const warmWindowMat = makeMat('#ffd784', { emissive: 0.85, noOutline: true });
  const tireMat = makeMat('#1a202c');
  const rimMat = makeMat('#c4d0e0');
  const headlightMat = makeMat('#fff7d6', { emissive: 1.55, noOutline: true });
  const taillightMat = makeMat('#ff3b42', { emissive: 1.15, noOutline: true });
  const wheels: Group[] = [];

  if (spec.kind === 'taxi') {
    group.add(createVehicleShadow(0.54, 0.96));
    bodyPivot.add(createHeadlightPool(1.32, 2.05, 1.48));

    // Classic Chinese teal-yellow city taxi with crisp chrome grille, warm cabin glass & glowing TAXI roof sign!
    const chassis = new Mesh(createRoundedBoxGeometry(0.84, 0.34, 1.56, 0.08), bodyMat);
    chassis.position.set(0, 0.33, 0);
    bodyPivot.add(chassis);

    // Signature bright yellow lower beltline stripe wrapping cleanly around taxi
    const stripe = new Mesh(createRoundedBoxGeometry(0.87, 0.095, 1.50, 0.025), accentMat);
    stripe.position.set(0, 0.255, 0);
    bodyPivot.add(stripe);

    // Front & rear dark bumpers + chrome grille bar
    for (const sz of [0.78, -0.78]) {
      const bumper = new Mesh(createRoundedBoxGeometry(0.82, 0.09, 0.08, 0.03), darkMat);
      bumper.position.set(0, 0.20, sz);
      bodyPivot.add(bumper);
    }
    const grille = new Mesh(createRoundedBoxGeometry(0.32, 0.085, 0.04, 0.015), rimMat);
    grille.position.set(0, 0.30, 0.785);
    bodyPivot.add(grille);

    const cabin = new Mesh(createRoundedBoxGeometry(0.74, 0.32, 0.88, 0.08), bodyMat);
    cabin.position.set(0, 0.62, -0.06);
    bodyPivot.add(cabin);

    const frontGlass = new Mesh(createRoundedBoxGeometry(0.64, 0.21, 0.06, 0.02), glassMat);
    frontGlass.position.set(0, 0.61, 0.385);
    frontGlass.rotation.x = -0.22;
    bodyPivot.add(frontGlass);

    const rearGlass = new Mesh(createRoundedBoxGeometry(0.62, 0.19, 0.06, 0.02), glassMat);
    rearGlass.position.set(0, 0.61, -0.50);
    rearGlass.rotation.x = 0.20;
    bodyPivot.add(rearGlass);

    const sideGlass = new Mesh(createRoundedBoxGeometry(0.77, 0.19, 0.66, 0.025), glassMat);
    sideGlass.position.set(0, 0.62, -0.06);
    bodyPivot.add(sideGlass);

    // Glowing yellow TAXI rooftop lightbox with crisp front & back TAXI signage!
    const roofSignBox = new Mesh(createRoundedBoxGeometry(0.34, 0.13, 0.14, 0.025), accentMat);
    roofSignBox.position.set(0, 0.84, 0.02);
    bodyPivot.add(roofSignBox);

    const signMat = makeMat('#ffffff', { map: createTaxiRoofSignTexture(), emissive: 1.05, noOutline: true });
    const signFront = new Mesh(new PlaneGeometry(0.28, 0.105), signMat);
    signFront.position.set(0, 0.84, 0.092);
    bodyPivot.add(signFront);
    const signBack = new Mesh(new PlaneGeometry(0.28, 0.105), signMat);
    signBack.position.set(0, 0.84, -0.052);
    signBack.rotation.y = Math.PI;
    bodyPivot.add(signBack);

    for (const sx of [-1, 1]) {
      const hl = new Mesh(new SphereGeometry(0.072, 10, 8), headlightMat);
      hl.scale.set(1.15, 0.85, 0.45);
      hl.position.set(sx * 0.28, 0.34, 0.785);
      bodyPivot.add(hl);
      const tl = new Mesh(createRoundedBoxGeometry(0.17, 0.075, 0.04, 0.015), taillightMat);
      tl.position.set(sx * 0.28, 0.35, -0.785);
      bodyPivot.add(tl);
    }

    for (const sx of [-1, 1]) {
      for (const sz of [0.49, -0.49]) {
        const w = buildTinyWheel(tireMat, rimMat, 0.175, 0.062);
        w.position.set(sx * 0.43, 0.175, sz);
        bodyPivot.add(w);
        wheels.push(w);
      }
    }
  } else if (spec.kind === 'ev') {
    group.add(createVehicleShadow(0.48, 0.76));
    bodyPivot.add(createHeadlightPool(1.15, 1.8, 1.25));

    // Adorable Wuling-Mini-inspired rounded mint EV hatchback with crisp cream roof & cute round eyes!
    const body = new Mesh(createRoundedBoxGeometry(0.78, 0.36, 1.20, 0.09), bodyMat);
    body.position.set(0, 0.34, 0);
    bodyPivot.add(body);

    const roof = new Mesh(createRoundedBoxGeometry(0.72, 0.32, 0.90, 0.09), accentMat);
    roof.position.set(0, 0.64, -0.05);
    bodyPivot.add(roof);

    const frontBumper = new Mesh(createRoundedBoxGeometry(0.74, 0.08, 0.07, 0.025), darkMat);
    frontBumper.position.set(0, 0.20, 0.60);
    bodyPivot.add(frontBumper);

    const wind = new Mesh(createRoundedBoxGeometry(0.62, 0.22, 0.06, 0.02), glassMat);
    wind.position.set(0, 0.62, 0.405);
    wind.rotation.x = -0.18;
    bodyPivot.add(wind);

    const rearWin = new Mesh(createRoundedBoxGeometry(0.58, 0.20, 0.06, 0.02), glassMat);
    rearWin.position.set(0, 0.62, -0.50);
    bodyPivot.add(rearWin);

    const sideWin = new Mesh(createRoundedBoxGeometry(0.75, 0.20, 0.64, 0.025), glassMat);
    sideWin.position.set(0, 0.63, -0.05);
    bodyPivot.add(sideWin);

    for (const sx of [-1, 1]) {
      const hl = new Mesh(new SphereGeometry(0.072, 10, 8), headlightMat);
      hl.scale.set(1, 1, 0.45);
      hl.position.set(sx * 0.24, 0.37, 0.605);
      bodyPivot.add(hl);
      const tl = new Mesh(createRoundedBoxGeometry(0.14, 0.07, 0.04, 0.015), taillightMat);
      tl.position.set(sx * 0.25, 0.37, -0.605);
      bodyPivot.add(tl);
    }

    for (const sx of [-1, 1]) {
      for (const sz of [0.38, -0.38]) {
        const w = buildTinyWheel(tireMat, rimMat, 0.16, 0.055);
        w.position.set(sx * 0.40, 0.16, sz);
        bodyPivot.add(w);
        wheels.push(w);
      }
    }
  } else if (spec.kind === 'bus') {
    group.add(createVehicleShadow(0.56, 1.15));
    bodyPivot.add(createHeadlightPool(1.42, 2.2, 1.75));

    // Cozy rounded miniature Chinese neighborhood night-bus with warm glowing windows & crisp route header!
    const lower = new Mesh(createRoundedBoxGeometry(0.88, 0.36, 1.98, 0.09), accentMat);
    lower.position.set(0, 0.35, 0);
    bodyPivot.add(lower);

    const upper = new Mesh(createRoundedBoxGeometry(0.85, 0.50, 1.92, 0.09), bodyMat);
    upper.position.set(0, 0.74, -0.02);
    bodyPivot.add(upper);

    // Warm lit passenger windows along both flanks
    for (const z of [-0.55, 0.0, 0.55]) {
      const win = new Mesh(createRoundedBoxGeometry(0.88, 0.25, 0.38, 0.025), warmWindowMat);
      win.position.set(0, 0.73, z);
      bodyPivot.add(win);
    }

    // Panoramic front windshield cleanly below the glowing LED route bar!
    const frontWin = new Mesh(createRoundedBoxGeometry(0.72, 0.26, 0.05, 0.02), glassMat);
    frontWin.position.set(0, 0.65, 0.945);
    bodyPivot.add(frontWin);

    const destBezel = new Mesh(createRoundedBoxGeometry(0.68, 0.14, 0.05, 0.015), darkMat);
    destBezel.position.set(0, 0.88, 0.945);
    bodyPivot.add(destBezel);

    const destMat = makeMat('#ffffff', { map: createBusDestTexture(), emissive: 1.0, noOutline: true });
    const destBar = new Mesh(new PlaneGeometry(0.62, 0.115), destMat);
    destBar.position.set(0, 0.88, 0.973);
    bodyPivot.add(destBar);

    for (const sx of [-1, 1]) {
      const hl = new Mesh(new SphereGeometry(0.075, 10, 8), headlightMat);
      hl.scale.set(1.1, 0.85, 0.45);
      hl.position.set(sx * 0.29, 0.32, 0.995);
      bodyPivot.add(hl);
      const tl = new Mesh(createRoundedBoxGeometry(0.16, 0.08, 0.04, 0.015), taillightMat);
      tl.position.set(sx * 0.30, 0.34, -0.995);
      bodyPivot.add(tl);
    }

    for (const sx of [-1, 1]) {
      for (const sz of [0.60, -0.60]) {
        const w = buildTinyWheel(tireMat, rimMat, 0.185, 0.064);
        w.position.set(sx * 0.45, 0.185, sz);
        bodyPivot.add(w);
        wheels.push(w);
      }
    }
  } else {
    // Cute miniature local commuter e-scooter with tiny helmeted citizen rider!
    group.add(createVehicleShadow(0.38, 0.62));
    bodyPivot.add(createHeadlightPool(1.05, 1.65, 1.12));

    const deck = new Mesh(createRoundedBoxGeometry(0.28, 0.07, 0.54, 0.03), darkMat);
    deck.position.set(0, 0.20, 0.04);
    bodyPivot.add(deck);

    const shield = new Mesh(createRoundedBoxGeometry(0.30, 0.44, 0.16, 0.06), bodyMat);
    shield.position.set(0, 0.45, 0.32);
    shield.rotation.x = -0.22;
    bodyPivot.add(shield);

    const rear = new Mesh(createRoundedBoxGeometry(0.31, 0.22, 0.46, 0.08), bodyMat);
    rear.position.set(0, 0.38, -0.22);
    bodyPivot.add(rear);

    const seat = new Mesh(createRoundedBoxGeometry(0.25, 0.08, 0.36, 0.03), darkMat);
    seat.position.set(0, 0.50, -0.18);
    bodyPivot.add(seat);

    const bar = new Mesh(new CylinderGeometry(0.015, 0.015, 0.46, 8), rimMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 0.72, 0.24);
    bodyPivot.add(bar);

    const hl = new Mesh(new SphereGeometry(0.065, 10, 8), headlightMat);
    hl.scale.set(1, 1, 0.48);
    hl.position.set(0, 0.52, 0.43);
    bodyPivot.add(hl);

    const tl = new Mesh(createRoundedBoxGeometry(0.14, 0.05, 0.04, 0.015), taillightMat);
    tl.position.set(0, 0.40, -0.47);
    bodyPivot.add(tl);

    // Cute miniature seated citizen rider
    const torso = new Mesh(new CapsuleGeometry(0.135, 0.18, 6, 10), accentMat);
    torso.position.set(0, 0.70, -0.14);
    torso.rotation.x = 0.22;
    bodyPivot.add(torso);

    const helmet = new Mesh(new SphereGeometry(0.148, 12, 10), bodyMat);
    helmet.position.set(0, 0.99, -0.09);
    bodyPivot.add(helmet);

    const visor = new Mesh(new SphereGeometry(0.125, 10, 8), glassMat);
    visor.scale.set(0.95, 0.55, 0.7);
    visor.position.set(0, 0.98, 0.01);
    bodyPivot.add(visor);

    for (const sz of [0.40, -0.36]) {
      const w = buildTinyWheel(tireMat, rimMat, 0.17, 0.056);
      w.position.set(0, 0.17, sz);
      bodyPivot.add(w);
      wheels.push(w);
    }
  }

  return { group, bodyPivot, wheels, headlightMat, taillightMat };
}

interface InternalVehicle {
  spec: VehicleSpec;
  visual: VehicleVisual;
  s: number;
  speed: number;
  wheelAngle: number;
  position: Vector3;
  normal: Vector3;
  forward: Vector3;
  nearMissCooldown: number;
  bumpCooldown: number;
  honkFlashTimer: number;
  summary: TrafficVehicleSummary;
}

/** Build arc-length parameterized closed spherical traffic loop with automatic building-clearance nudging! */
function buildArcLoop(world: World, collision?: CollisionWorld): {
  points: Vector3[];
  cumLen: number[];
  totalLen: number;
  preOffsetLane: boolean;
} {
  const hasTrafficLoop = !!(world.anchors.trafficLoop && world.anchors.trafficLoop.length >= 3);
  const raw = hasTrafficLoop
    ? world.anchors.trafficLoop
    : (world.anchors.paths.ring_main ?? []);

  const dirs: Vector3[] = [];
  for (const p of raw) {
    if (!p || p.lengthSq() < 1e-6) continue;
    const n = p.clone().normalize();
    if (!dirs.length || dirs[dirs.length - 1].distanceToSquared(n) > 1e-5) {
      dirs.push(n);
    }
  }

  if (dirs.length < 3) {
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      dirs.push(new Vector3(Math.sin(a), 0.14 * Math.sin(a * 2), Math.cos(a)).normalize());
    }
  }

  // Ensure every single loop waypoint clears every building wall/pillar across 360°!
  if (collision) {
    const count = dirs.length;
    const adjusted = dirs.map(d => d.clone());
    for (let i = 0; i < count; i++) {
      const prev = dirs[(i - 1 + count) % count];
      const curr = dirs[i];
      const next = dirs[(i + 1) % count];
      const fwd = sphereTangent(curr, next.clone().sub(prev));
      const left = new Vector3().crossVectors(curr, fwd).normalize();

      // Test offsets starting at exact trafficLoop (0), then nudging gently toward road center (+left) or opposite (-left)
      const offsets = [0, 0.25, 0.5, 0.75, 1.0, 1.35, -0.25, -0.5, -0.85, -1.25, 1.75, -1.65];
      for (const off of offsets) {
        const candNorm = curr.clone().addScaledVector(left, off / PLANET_RADIUS).normalize();
        const r = world.sampleRadius(candNorm);
        if (!Number.isFinite(r) || r < SEA_RADIUS + 0.1) continue;
        const candPos = candNorm.clone().multiplyScalar(r + 0.06);
        if (collision.penetration(candPos, candNorm, 1.05, 0.58) < 0.01) {
          adjusted[i].copy(candNorm);
          break;
        }
      }
    }
    for (let i = 0; i < count; i++) dirs[i].copy(adjusted[i]);
  }

  // Close seamlessly
  if (dirs[0].distanceToSquared(dirs[dirs.length - 1]) > 1e-5) {
    dirs.push(dirs[0].clone());
  }

  const cumLen = [0];
  let total = 0;
  for (let i = 1; i < dirs.length; i++) {
    const dot = Math.max(-1, Math.min(1, dirs[i - 1].dot(dirs[i])));
    const arc = Math.acos(dot) * PLANET_RADIUS;
    total += arc;
    cumLen.push(total);
  }
  return { points: dirs, cumLen, totalLen: Math.max(1, total), preOffsetLane: hasTrafficLoop };
}

/** Populate 5 adorable miniature stylized Chinese city vehicles cruising `world.anchors.trafficLoop`. */
export function createTraffic(world: World, collision?: CollisionWorld): TrafficManager {
  const group = new Group();
  group.name = 'NightCityTraffic';

  const loop = buildArcLoop(world, collision);
  const internal: InternalVehicle[] = [];
  const tmpDir = new Vector3();
  const tmpNext = new Vector3();
  const tmpSide = new Vector3();
  const tmpToRider = new Vector3();

  const sampleLoopPose = (sRaw: number, laneOffset: number, outPos: Vector3, outNorm: Vector3, outFwd: Vector3) => {
    const s = ((sRaw % loop.totalLen) + loop.totalLen) % loop.totalLen;
    let lo = 0;
    let hi = loop.cumLen.length - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (loop.cumLen[mid] <= s) lo = mid;
      else hi = mid - 1;
    }
    const segLen = Math.max(1e-5, loop.cumLen[lo + 1] - loop.cumLen[lo]);
    const t = (s - loop.cumLen[lo]) / segLen;
    tmpDir.copy(loop.points[lo]).lerp(loop.points[lo + 1], t).normalize();

    // Stable full-segment tangent (never shrinks to zero as t -> 1!)
    tmpNext.copy(loop.points[lo + 1]).sub(loop.points[lo]);
    outFwd.copy(sphereTangent(tmpDir, tmpNext));
    tmpSide.crossVectors(tmpDir, outFwd).normalize();

    // Each point in `loop` has already been collision-cleared on the asphalt lane!
    const effectiveOffset = loop.preOffsetLane ? 0 : laneOffset;
    const laneAngle = effectiveOffset / PLANET_RADIUS;
    outNorm.copy(tmpDir).addScaledVector(tmpSide, laneAngle).normalize();
    outFwd.copy(sphereTangent(outNorm, outFwd));

    const r = world.sampleRadius(outNorm);
    const safeR = Number.isFinite(r) && r >= SEA_RADIUS + 0.08 ? r : PLANET_RADIUS;
    outPos.copy(outNorm).multiplyScalar(safeR + 0.02);
  };

  for (const spec of VEHICLE_SPECS) {
    const visual = buildVehicleMesh(spec);
    const pos = new Vector3();
    const norm = new Vector3(0, 1, 0);
    const fwd = new Vector3(0, 0, 1);
    const startS = spec.startFrac * loop.totalLen;
    sampleLoopPose(startS, spec.laneOffset, pos, norm, fwd);

    visual.group.position.copy(pos);
    visual.group.quaternion.copy(sphereOrientation(norm, fwd));
    visual.group.up.copy(norm);
    group.add(visual.group);

    const summary: TrafficVehicleSummary = {
      id: spec.id,
      name: spec.name,
      kind: spec.kind,
      position: pos.clone(),
    };
    internal.push({
      spec,
      visual,
      s: startS,
      speed: spec.cruiseSpeed,
      wheelAngle: 0,
      position: pos,
      normal: norm,
      forward: fwd,
      nearMissCooldown: 0,
      bumpCooldown: 0,
      honkFlashTimer: 0,
      summary,
    });
  }

  return {
    group,
    vehicles: internal.map(v => v.summary),

    onHonk(origin: Vector3): number {
      let honked = 0;
      for (const v of internal) {
        if (v.position.distanceTo(origin) <= 10.5) {
          v.honkFlashTimer = 1.1;
          honked += 1;
        }
      }
      return honked;
    },

    update(
      dt: number,
      elapsed: number,
      riderPos: Vector3,
      _riderForward: Vector3,
      riderSpeed: number,
      riding: boolean,
    ): TrafficUpdateResult {
      const delta = Math.min(0.1, Math.max(0, dt));
      let nearMiss: TrafficNearMissEvent | null = null;
      let bump: TrafficBumpEvent | null = null;

      for (const v of internal) {
        if (v.nearMissCooldown > 0) v.nearMissCooldown = Math.max(0, v.nearMissCooldown - delta);
        if (v.bumpCooldown > 0) v.bumpCooldown = Math.max(0, v.bumpCooldown - delta);
        if (v.honkFlashTimer > 0) v.honkFlashTimer = Math.max(0, v.honkFlashTimer - delta);

        tmpToRider.subVectors(riderPos, v.position);
        const dist = tmpToRider.length();
        const aheadDot = dist > 0.05 ? tmpToRider.dot(v.forward) / dist : 0;

        // Polite automatic braking when rider is right ahead or honking nearby!
        const shouldBrake = (dist < 3.8 && aheadDot > 0.32) || (v.honkFlashTimer > 0 && dist < 5.5);
        const targetSpeed = shouldBrake ? v.spec.cruiseSpeed * 0.16 : v.spec.cruiseSpeed;
        v.speed += (targetSpeed - v.speed) * (1 - Math.exp(-delta * (shouldBrake ? 7.5 : 3.2)));

        v.s = (v.s + v.speed * delta) % loop.totalLen;
        sampleLoopPose(v.s, v.spec.laneOffset, v.position, v.normal, v.forward);
        v.summary.position.copy(v.position);

        // Animate wheel spin & cozy suspension hum + friendly honk hop
        v.wheelAngle += (v.speed / 0.18) * delta;
        for (const w of v.visual.wheels) w.rotation.x = v.wheelAngle;
        const hum = Math.sin(elapsed * 16 + v.s) * 0.006;
        const honkHop = v.honkFlashTimer > 0.7 ? Math.sin(((v.honkFlashTimer - 0.7) / 0.4) * Math.PI) * 0.08 : 0;
        v.visual.bodyPivot.position.y = hum + honkHop;

        // Brake lights flare bright red when slowing down; headlights flash warmly on honk
        v.visual.taillightMat.uniforms.uEmissive.value = shouldBrake ? 2.25 : 1.1;
        v.visual.headlightMat.uniforms.uEmissive.value = v.honkFlashTimer > 0
          ? 1.55 + (Math.sin(elapsed * 28) > 0 ? 1.1 : 0)
          : 1.55;

        v.visual.group.position.copy(v.position);
        v.visual.group.quaternion.copy(sphereOrientation(v.normal, v.forward));
        v.visual.group.up.copy(v.normal);

        // Check soft collision bump vs exhilarating arcade near-miss reward!
        if (dist < v.spec.hitRadius && v.bumpCooldown <= 0) {
          v.bumpCooldown = 1.25;
          v.nearMissCooldown = 2.5;
          const pushDir = sphereTangent(v.normal, tmpToRider.lengthSq() > 1e-4 ? tmpToRider : v.forward);
          bump = {
            vehicleId: v.spec.id,
            vehicleName: v.spec.name,
            pushDir,
            position: v.position.clone(),
            normal: v.normal.clone(),
          };
        } else if (
          !nearMiss &&
          riding &&
          riderSpeed >= 4.4 &&
          dist >= v.spec.hitRadius + 0.08 &&
          dist <= v.spec.nearMissRadius &&
          v.nearMissCooldown <= 0
        ) {
          v.nearMissCooldown = 5.5;
          nearMiss = {
            vehicleId: v.spec.id,
            vehicleName: v.spec.name,
            position: riderPos.clone(),
            normal: v.normal.clone(),
          };
        }
      }

      return { nearMiss, bump };
    },
  };
}
