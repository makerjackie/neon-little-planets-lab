import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, PlaneGeometry,
  ShaderMaterial, Vector3,
} from 'three';
import { dir, PLANET_RADIUS, SEA_RADIUS } from '../chapter/data';
import { sphereOrientation, sphereTangent } from '../sphere';
import { type Ctx, Part } from './context';
import { makeFrame, toWorld, type Frame } from './frame';
import { addHalo } from './halos';
import { C } from './palette';
import { GLOW } from './materials';
import { mix, shade, toColor } from './kit';
import { sampleLine, slerp, smoothLine } from './layout';
import { terrainHeight } from './terrain';

const PIER_TOP_R = SEA_RADIUS + 0.62; // 18.06 — clean boardwalk clearance over cove water & shore
const PIER_HALF_W = 0.96;             // 1.92 units wide — graceful curved boardwalk proportions
const PLANK_COLORS = [C.pierWood, C.pierPlankLight, C.pierPlankDark, mix(C.pierWood, C.pierPlankLight, 0.45)];

/** Sweeping horseshoe cedar boardwalk hugging the north & east crescent of Waiting Harbor cove. */
const PIER_CTRL = [
  dir(-3.2, -18.5),  // West quay landing (meets lighthouse headland approach)
  dir(-3.4, -13.6),  // North-west bend (finger jetty branches seaward here!)
  dir(-4.0, -8.8),   // North-central curve
  dir(-6.6, -5.0),   // North-east crescent (ticket kiosk & suitcases inland!)
  dir(-10.4, -2.8),  // East arm (traveler spawn & boatwright!)
  dir(-13.8, -3.2),  // South-east pier head framing the open turquoise bay
];

/** Sailboat spherical exit path from moored center of the cove out past the headland lighthouse. */
const BOAT_SAIL_CTRL = [
  dir(-14.2, -16.8), // Moored cleanly in the open turquoise heart of the cove (wide water moat around hull!)
  dir(-16.4, -20.2), // Turning smoothly toward cove mouth
  dir(-19.2, -24.4), // Clearing outer bay
  dir(-22.2, -29.2), // Sweeping past Headland Lighthouse
  dir(-26.8, -34.2), // Entering open starlit ocean
  dir(-33.2, -39.5), // Gliding toward horizon
  dir(-40.5, -44.5), // Distant starlit voyage
];

function arcDist(a: Vector3, b: Vector3): number {
  return Math.acos(Math.min(1, Math.max(-1, a.dot(b)))) * PLANET_RADIUS;
}

/** Add a crooked wrought-iron harbor streetlamp at local `(x, y, z)` in `k` facing `yaw`. */
function pierStreetlamp(
  ctx: Ctx,
  k: ReturnType<Ctx['b']['kit']>,
  x: number,
  y: number,
  z: number,
  yaw: number,
  addLight = true,
): void {
  const l = k.at(x, y, z, yaw);
  l.s.cyl(0.105, 0.22, 0, 0, 0, C.iron, { seg: 8, rTop: 0.075, noFooting: true });
  l.s.cyl(0.052, 1.90, 0, 0.20, 0, C.iron, { seg: 6, rTop: 0.036, noFooting: true });
  l.s.cyl(0.072, 0.065, 0, 1.10, 0, C.ironLight, { seg: 6, noFooting: true });
  // Crooked swan-neck bracket arm reaching toward +Z
  l.s.rod(0, 2.04, 0, 0, 2.30, 0.14, 0.030, C.iron, { seg: 5, noFooting: true });
  l.s.rod(0, 2.30, 0.14, 0, 2.36, 0.42, 0.026, C.iron, { seg: 5, noFooting: true });
  l.s.rod(0, 2.36, 0.42, 0, 2.20, 0.54, 0.022, C.iron, { seg: 5, noFooting: true });
  l.s.rod(0, 1.78, 0.03, 0, 2.14, 0.27, 0.016, C.ironLight, { seg: 4, noFooting: true });
  // Hanging hexagonal glass lantern cage + brass finial
  l.s.cone(0.17, 0.12, 0, 2.11, 0.54, C.iron, { seg: 6 });
  l.d.cyl(0.11, 0.23, 0, 1.88, 0.54, C.amberCore, { seg: 6, rTop: 0.13, glow: GLOW.lanterns, noFooting: true });
  l.s.cyl(0.095, 0.048, 0, 1.83, 0.54, C.iron, { seg: 6, rTop: 0.115, noFooting: true });
  l.s.cone(0.048, 0.085, 0, 1.74, 0.54, C.brass, { rot: [Math.PI, 0, 0], seg: 5 });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const ox = Math.cos(a) * 0.12, oz = Math.sin(a) * 0.12;
    l.s.rod(ox, 1.87, 0.54 + oz, ox * 1.08, 2.11, 0.54 + oz * 1.08, 0.011, C.iron, { seg: 4, noFooting: true });
  }
  const lampPos = l.p(0, 1.99, 0.54);
  addHalo(lampPos, 0.86, GLOW.lanterns);
  if (addLight) ctx.b.addPointLight(lampPos, '#ffb652', 1.25, 6.5);
}

/** Add a coiled hemp rope sitting neatly on the timber pier planks. */
function ropeCoil(k: ReturnType<Ctx['b']['kit']>, x: number, y: number, z: number, scale = 1): void {
  const c = k.at(x, y, z);
  c.s.cyl(0.22 * scale, 0.052 * scale, 0, 0, 0, C.rope, { seg: 10, noFooting: true });
  c.s.cyl(0.16 * scale, 0.052 * scale, 0.018 * scale, 0.040 * scale, 0.01 * scale, shade(C.rope, -0.07), { seg: 10, noFooting: true });
  c.s.cyl(0.10 * scale, 0.048 * scale, -0.01 * scale, 0.074 * scale, -0.01 * scale, shade(C.rope, 0.05), { seg: 8, noFooting: true });
  c.s.rod(0.16 * scale, 0.025 * scale, 0.07 * scale, 0.38 * scale, 0.020 * scale, 0.22 * scale, 0.022 * scale, C.rope, { seg: 4, noFooting: true });
}

/** Build wooden crates & iron-banded harbor barrels. */
function harborCrateCluster(k: ReturnType<Ctx['b']['kit']>, x: number, y: number, z: number, yaw = 0): void {
  const p = k.at(x, y, z, yaw);
  p.s.box(0.50, 0.44, 0.46, 0, 0.22, 0, C.pierWood, { noFooting: true });
  p.s.box(0.53, 0.065, 0.49, 0, 0.045, 0, C.pierPost, { noFooting: true });
  p.s.box(0.53, 0.065, 0.49, 0, 0.40, 0, C.pierPost, { noFooting: true });
  p.c.box(0.52, 0.46, 0.48, 0, 0.23, 0);
  p.s.cyl(0.20, 0.52, 0.44, 0, 0.05, C.pierPlankDark, { seg: 9, rTop: 0.18, noFooting: true });
  p.s.cyl(0.212, 0.042, 0.44, 0.11, 0.05, C.iron, { seg: 9, noFooting: true });
  p.s.cyl(0.210, 0.042, 0.44, 0.39, 0.05, C.iron, { seg: 9, noFooting: true });
  p.c.cyl(0.22, 0.54, 0.44, 0, 0.05);
}

/** Build a vintage leather suitcase with brass corner clasps and top handle. */
function suitcase(
  k: ReturnType<Ctx['b']['kit']>,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  yaw: number,
  bodyColor: string,
  strapColor: string,
): void {
  const s = k.at(x, y, z, yaw);
  s.s.box(w, h, d, 0, h / 2, 0, bodyColor, { noFooting: true });
  s.s.box(0.052, h + 0.018, d + 0.022, -w * 0.26, h / 2, 0, strapColor, { noFooting: true });
  s.s.box(0.052, h + 0.018, d + 0.022, w * 0.26, h / 2, 0, strapColor, { noFooting: true });
  for (const sx of [-1, 1]) {
    s.s.box(0.055, 0.048, 0.03, sx * w * 0.26, h * 0.54, d / 2 + 0.012, C.brass, { noFooting: true });
    for (const sy of [0.03, h - 0.03]) {
      s.s.box(0.055, 0.055, 0.055, sx * (w / 2 - 0.01), sy, d / 2 - 0.01, C.brass, { noFooting: true });
    }
  }
  s.s.box(0.17, 0.034, 0.034, 0, h + 0.048, 0, strapColor, { noFooting: true });
  s.s.box(0.028, 0.048, 0.028, -0.072, h + 0.024, 0, C.brass, { noFooting: true });
  s.s.box(0.028, 0.048, 0.028, 0.072, h + 0.024, 0, C.brass, { noFooting: true });
}

interface DynamicRope {
  mesh: Mesh;
  update(start: Vector3, end: Vector3, sag: number, up: Vector3): void;
}

/** Pre-allocated 3D curved catenary rope tube rendered with world toon solid material. */
function createDynamicRope(ctx: Ctx, segments = 12, sides = 5, radius = 0.032): DynamicRope {
  const ringCount = segments + 1;
  const triCount = segments * sides * 2;
  const positions = new Float32Array(triCount * 9);
  const normals = new Float32Array(triCount * 9);
  const colors = new Float32Array(triCount * 9);
  const col = toColor(C.rope);
  for (let i = 0; i < triCount * 3; i++) {
    const shadeMul = 0.94 + 0.08 * ((i * 17) % 7) / 6;
    colors[i * 3] = col.r * shadeMul;
    colors[i * 3 + 1] = col.g * shadeMul;
    colors[i * 3 + 2] = col.b * shadeMul;
  }

  const geometry = new BufferGeometry();
  const posAttr = new BufferAttribute(positions, 3);
  const norAttr = new BufferAttribute(normals, 3);
  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('normal', norAttr);
  geometry.setAttribute('color', new BufferAttribute(colors, 3));

  const mesh = new Mesh(geometry, ctx.mats.solid);
  mesh.name = 'MooringRope';
  mesh.frustumCulled = false;
  ctx.dynamicGroup.add(mesh);

  const spine = Array.from({ length: ringCount }, () => new Vector3());
  const ringPts = Array.from({ length: ringCount }, () => Array.from({ length: sides }, () => new Vector3()));
  const ringNors = Array.from({ length: ringCount }, () => Array.from({ length: sides }, () => new Vector3()));
  const tangent = new Vector3();
  const sideA = new Vector3();
  const sideB = new Vector3();

  const update = (start: Vector3, end: Vector3, sag: number, up: Vector3) => {
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      spine[i].lerpVectors(start, end, t).addScaledVector(up, -sag * 4 * t * (1 - t));
    }
    for (let i = 0; i <= segments; i++) {
      const prev = spine[Math.max(0, i - 1)];
      const next = spine[Math.min(segments, i + 1)];
      tangent.subVectors(next, prev);
      if (tangent.lengthSq() < 1e-8) tangent.set(0, 1, 0);
      else tangent.normalize();
      sideA.crossVectors(tangent, up);
      if (sideA.lengthSq() < 1e-6) sideA.crossVectors(tangent, new Vector3(1, 0, 0));
      sideA.normalize();
      sideB.crossVectors(tangent, sideA).normalize();
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * Math.PI * 2;
        const c = Math.cos(a), sn = Math.sin(a);
        ringNors[i][s].copy(sideA).multiplyScalar(c).addScaledVector(sideB, sn);
        ringPts[i][s].copy(spine[i]).addScaledVector(ringNors[i][s], radius);
      }
    }

    let o = 0;
    const writeVert = (p: Vector3, n: Vector3) => {
      positions[o] = p.x; positions[o + 1] = p.y; positions[o + 2] = p.z;
      normals[o] = n.x; normals[o + 1] = n.y; normals[o + 2] = n.z;
      o += 3;
    };
    for (let i = 0; i < segments; i++) {
      for (let s = 0; s < sides; s++) {
        const sn = (s + 1) % sides;
        const a = ringPts[i][s], b = ringPts[i][sn], c = ringPts[i + 1][sn], d = ringPts[i + 1][s];
        const na = ringNors[i][s], nb = ringNors[i][sn], nc = ringNors[i + 1][sn], nd = ringNors[i + 1][s];
        writeVert(a, na); writeVert(c, nc); writeVert(b, nb);
        writeVert(a, na); writeVert(d, nd); writeVert(c, nc);
      }
    }
    posAttr.needsUpdate = true;
    norAttr.needsUpdate = true;
  };

  return { mesh, update };
}

/** Build a dynamic billboard glow sprite attached to moving objects (e.g. sailboat stern lantern). */
function createMovingGlowSprite(colorHex: string, radius: number): Mesh {
  const geo = new PlaneGeometry(2, 2);
  geo.deleteAttribute('normal');
  const col = new Color(colorHex);
  const mat = new ShaderMaterial({
    name: 'BoatLanternGlow',
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    userData: { noOutline: true, castShadow: false },
    uniforms: { uColor: { value: col }, uRadius: { value: radius } },
    vertexShader: /* glsl */ `
      uniform float uRadius;
      varying vec2 vUv;
      void main() {
        vUv = position.xy;
        vec4 center = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        center.xy += position.xy * uRadius;
        gl_Position = projectionMatrix * center;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float r = length(vUv);
        float a = smoothstep(1.0, 0.0, r);
        a = a * a * 0.62;
        gl_FragColor = vec4(uColor * a, a);
      }
    `,
  });
  const mesh = new Mesh(geo, mat);
  mesh.renderOrder = 5;
  mesh.userData.noOutline = true;
  mesh.userData.ignoreDepthPrepass = true;
  return mesh;
}

/** Append a double-vertex quad (2 outward-facing triangles) to a world-space solid Collector or ColliderStore. */
function pushQuadTris(out: number[], a: Vector3, b: Vector3, c: Vector3, d: Vector3): void {
  out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  out.push(a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
}

/** Add a waterproof curved guardrail collision wall between outer edge stations `a` and `b`. */
function addRailWallCollider(
  out: number[],
  aDir: Vector3,
  bDir: Vector3,
  bottomR: number,
  topR: number,
): void {
  const a0 = aDir.clone().multiplyScalar(bottomR);
  const b0 = bDir.clone().multiplyScalar(bottomR);
  const b1 = bDir.clone().multiplyScalar(topR);
  const a1 = aDir.clone().multiplyScalar(topR);
  // Two-sided thin barrier so capsule resolves cleanly from either approach direction
  pushQuadTris(out, a0, b0, b1, a1);
  pushQuadTris(out, b0, a0, a1, b1);
}

/** Harbor Curved Cedar Pier, Stone Quay, Ticket Kiosk, Suitcases, Finger Jetty & Dynamic Tethered Sailboat. */
export function buildHarbor(ctx: Ctx): void {
  const { b, ground } = ctx;

  // 1. Sample smooth curved horseshoe boardwalk polyline finely (0.40u step = silky curve, zero V-gaps!)
  const pierSmooth = smoothLine(PIER_CTRL, 8);
  const pierPts = sampleLine(pierSmooth, 0.40);
  if (pierPts[pierPts.length - 1].dot(PIER_CTRL[PIER_CTRL.length - 1]) < 0.99999) {
    pierPts.push(PIER_CTRL[PIER_CTRL.length - 1].clone());
  }

  const openingBoxes: { origin: Vector3; right: Vector3; forward: Vector3; halfW: number; halfL: number }[] = [];
  for (let i = 0; i < pierPts.length; i++) {
    ground.clear(pierPts[i], 1.85);
  }

  const pierFrames: Frame[] = [];
  const segLengths: number[] = [];
  for (let i = 0; i + 1 < pierPts.length; i++) {
    const a = pierPts[i];
    const d = pierPts[i + 1];
    const mid = a.clone().add(d).normalize();
    const fwd = sphereTangent(mid, d.clone().sub(a));
    const frame = makeFrame(mid.clone().multiplyScalar(PIER_TOP_R), fwd);
    pierFrames.push(frame);
    segLengths.push(arcDist(a, d));

    // Only open sea-blockers strictly inside the elevated pier deck footprint where deep water sits beneath!
    const centerDepth = SEA_RADIUS - terrainHeight(mid);
    const seaEdgeDepth = SEA_RADIUS - terrainHeight(toWorld(frame, -PIER_HALF_W, 0, 0).normalize());
    if (centerDepth > 0.16 || seaEdgeDepth > 0.16) {
      openingBoxes.push({
        origin: frame.origin.clone(),
        right: new Vector3(1, 0, 0).transformDirection(frame.matrix).normalize(),
        forward: frame.forward.clone(),
        halfW: PIER_HALF_W + 0.14,
        halfL: segLengths[i] * 0.5 + 0.18,
      });
    }
  }

  // Precompute continuous mitered inland (+X) and seaward (-X) edge unit directions at every vertex
  // so curved boardwalk planks, timber sub-deck & floor/railing colliders have ZERO V-shaped gaps!
  const inlandEdgeDirs: Vector3[] = [];
  const seawardEdgeDirs: Vector3[] = [];
  for (let i = 0; i < pierPts.length; i++) {
    const p = pierPts[i];
    const prev = pierPts[Math.max(0, i - 1)];
    const next = pierPts[Math.min(pierPts.length - 1, i + 1)];
    const fwd = sphereTangent(p, next.clone().sub(prev));
    const inland = new Vector3().crossVectors(p, fwd).normalize(); // +X in pier frame = inland
    const ang = PIER_HALF_W / PLANET_RADIUS;
    inlandEdgeDirs.push(p.clone().multiplyScalar(Math.cos(ang)).addScaledVector(inland, Math.sin(ang)).normalize());
    seawardEdgeDirs.push(p.clone().multiplyScalar(Math.cos(ang)).addScaledVector(inland, -Math.sin(ang)).normalize());
  }

  const segCount = pierFrames.length;
  const jettySegIdx = Math.min(segCount - 4, Math.max(2, Math.round(segCount * 0.22)));
  const rope1SegIdx = Math.min(segCount - 4, Math.max(3, Math.round(segCount * 0.34)));
  const kioskSegIdx = Math.min(segCount - 4, Math.max(4, Math.round(segCount * 0.50)));
  const rope2SegIdx = Math.min(segCount - 3, Math.max(5, Math.round(segCount * 0.58)));
  const spawnSegIdx = Math.min(segCount - 3, Math.max(6, Math.round(segCount * 0.72)));
  const rope3SegIdx = Math.min(segCount - 2, Math.max(7, Math.round(segCount * 0.84)));

  // 2. Build continuous curved cedar boardwalk planks (true fan-mitered trapezoids!), sub-deck, pilings, seawall & railings
  let prevPostWorld: Vector3 | null = null;
  const railZone = b.worldKit('pier');
  const pierZone = b.zoneOf(pierPts[spawnSegIdx]);
  const continuousColliders: number[] = [];

  for (let i = 0; i < segCount; i++) {
    const f = pierFrames[i];
    const len = segLengths[i];
    const k = b.kit(f, 'pier');

    // Continuous mitered cedar sub-deck + 3 fan-mitered trapezoidal cedar planks per segment (ZERO V-gaps on bends!)
    const in0 = inlandEdgeDirs[i], in1 = inlandEdgeDirs[i + 1];
    const sea0 = seawardEdgeDirs[i], sea1 = seawardEdgeDirs[i + 1];
    const subTop = PIER_TOP_R - 0.05;
    const subBot = PIER_TOP_R - 0.14;
    const stA = sea0.clone().multiplyScalar(subTop), stB = in0.clone().multiplyScalar(subTop);
    const stC = in1.clone().multiplyScalar(subTop), stD = sea1.clone().multiplyScalar(subTop);
    const sbA = sea0.clone().multiplyScalar(subBot), sbB = in0.clone().multiplyScalar(subBot);
    const sbC = in1.clone().multiplyScalar(subBot), sbD = sea1.clone().multiplyScalar(subBot);
    const subDeckTris: number[] = [];
    pushQuadTris(subDeckTris, stA, stD, stC, stB); // Top face (+up)
    pushQuadTris(subDeckTris, sbA, sbB, sbC, sbD); // Bottom face (-up)
    pushQuadTris(subDeckTris, sbA, stA, stD, sbD); // Seaward fascia
    pushQuadTris(subDeckTris, sbB, sbC, stC, stB); // Inland fascia
    pierZone.solid.addSoup(subDeckTris, C.pierPost);

    const planks = 3;
    for (let p = 0; p < planks; p++) {
      const t0 = p / planks + 0.02;
      const t1 = (p + 1) / planks - 0.02;
      const yTop = PIER_TOP_R + ((i + p) % 2 === 0 ? 0.003 : -0.002);
      const yBot = PIER_TOP_R - 0.065;
      const sA = slerp(sea0, sea1, t0), iA = slerp(in0, in1, t0);
      const sB = slerp(sea0, sea1, t1), iB = slerp(in0, in1, t1);
      const pTopA = sA.clone().multiplyScalar(yTop), pTopB = iA.clone().multiplyScalar(yTop);
      const pTopC = iB.clone().multiplyScalar(yTop), pTopD = sB.clone().multiplyScalar(yTop);
      const pBotA = sA.clone().multiplyScalar(yBot), pBotB = iA.clone().multiplyScalar(yBot);
      const pBotC = iB.clone().multiplyScalar(yBot), pBotD = sB.clone().multiplyScalar(yBot);
      const plankTris: number[] = [];
      pushQuadTris(plankTris, pTopA, pTopD, pTopC, pTopB); // Plank top
      pushQuadTris(plankTris, pBotA, pTopA, pTopD, pBotD); // Seaward edge
      pushQuadTris(plankTris, pBotB, pBotC, pTopC, pTopB); // Inland edge
      pushQuadTris(plankTris, pBotA, pBotB, pTopB, pTopA); // Front bevel
      pushQuadTris(plankTris, pBotD, pTopD, pTopC, pBotC); // Back bevel
      pierZone.solid.addSoup(plankTris, PLANK_COLORS[(i * 3 + p) % PLANK_COLORS.length]);
    }

    // Continuous seamless curved floor collider top + deep overlapping slab boxes (ZERO floor cracks!)
    const flA = sea0.clone().multiplyScalar(PIER_TOP_R), flB = in0.clone().multiplyScalar(PIER_TOP_R);
    const flC = in1.clone().multiplyScalar(PIER_TOP_R), flD = sea1.clone().multiplyScalar(PIER_TOP_R);
    pushQuadTris(continuousColliders, flA, flD, flC, flB);
    const colDepth = Math.abs(i - spawnSegIdx) <= 2 ? 1.05 : 0.34;
    k.c.box(PIER_HALF_W * 2 + 0.14, colDepth, len * 1.48, 0, -colDepth / 2, 0);

    // Continuous seaward guardrail collider (h = 1.55 above deck, open across finger jetty junction!)
    const isJettyGap = Math.abs(i - jettySegIdx) <= 2;
    if (!isJettyGap) {
      addRailWallCollider(continuousColliders, sea0, sea1, PIER_TOP_R - 0.35, PIER_TOP_R + 1.55);
    }

    // Timber side stringers & subtle seaward timber curb
    k.s.box(0.13, 0.16, len * 1.32, -PIER_HALF_W + 0.12, -0.15, 0, C.pierPost, { noFooting: true });
    k.s.box(0.13, 0.16, len * 1.32, PIER_HALF_W - 0.12, -0.15, 0, C.pierPost, { noFooting: true });
    k.s.box(0.11, 0.07, len * 1.30, -PIER_HALF_W + 0.055, 0.032, 0, C.pierPlankDark, { noFooting: true });

    // Sturdy timber pilings descending deep into cove water + cross-braces
    if (i % 3 === 0 || i === segCount - 1) {
      const pilingDrop = 1.95;
      k.s.cyl(0.082, pilingDrop, -PIER_HALF_W + 0.15, -pilingDrop - 0.04, 0, C.pierPost, { seg: 7, noFooting: true });
      k.s.cyl(0.078, pilingDrop, 0.0, -pilingDrop - 0.04, 0, C.pierPost, { seg: 7, noFooting: true });
      k.s.cyl(0.082, pilingDrop, PIER_HALF_W - 0.15, -pilingDrop - 0.04, 0, C.pierPost, { seg: 7, noFooting: true });
      k.s.box(PIER_HALF_W * 2 - 0.12, 0.12, 0.13, 0, -0.22, 0, C.pierPost, { noFooting: true });
      k.s.rod(-PIER_HALF_W + 0.15, -0.96, 0, 0.0, -0.24, 0, 0.040, C.pierPlankDark, { seg: 5, noFooting: true });
    }

    // Inland curved stone seawall embankment along land-hugging segments; open-water east arm gets a clean guardrail!
    const inlandTerrain = terrainHeight(toWorld(f, PIER_HALF_W + 0.42, 0, 0).normalize());
    const isLighthouseExit = i <= 3;
    const isTownExit = i >= 4 && i <= kioskSegIdx - 1;
    const isEastExit = i === Math.min(segCount - 4, kioskSegIdx + 3);
    if (inlandTerrain > SEA_RADIUS + 0.25 || isEastExit) {
      if (isLighthouseExit || isTownExit) {
        // Wide, smooth pier-to-town & pier-to-lighthouse quay steps + continuous inclined ramp collider (ZERO snag!)
        const farLocalY = k.groundY(PIER_HALF_W + 1.48, 0);
        const midLocalY = k.groundY(PIER_HALF_W + 0.72, 0);
        const targetY = Math.max(-0.22, Math.min(0.68, farLocalY));
        const step1Y = targetY * 0.46;
        const step2Y = Math.max(midLocalY, targetY * 0.90);
        // Deep stone backing + two welcoming dressed-stone quay landing treads
        k.s.box(0.62, 1.35, len + 0.14, PIER_HALF_W + 0.28, step1Y - 0.675, 0, C.cobble, { noFooting: true });
        k.s.box(0.76, 1.35, len + 0.14, PIER_HALF_W + 0.88, step2Y - 0.675, 0, C.stoneLight, { noFooting: true });
        // Continuous smooth sloped ramp collider bridging flush from boardwalk (x = PIER_HALF_W - 0.08, y = 0)
        // straight onto the cobblestone Quay Promenade / Lighthouse approach (x = PIER_HALF_W + 1.56, y = farLocalY - 0.03)
        const rampStartX = PIER_HALF_W - 0.08;
        const rampEndX = PIER_HALF_W + 1.56;
        const rampSpanX = rampEndX - rampStartX;
        const rampEndY = farLocalY - 0.03;
        const rampLen = Math.hypot(rampSpanX, rampEndY);
        const rampRoll = Math.atan2(rampEndY, rampSpanX);
        const rampKit = k.at((rampStartX + rampEndX) * 0.5, rampEndY * 0.5, 0, 0, 0, rampRoll);
        rampKit.c.box(rampLen + 0.16, 0.30, len + 0.26, 0, -0.15, 0);
      } else if (isEastExit) {
        // Gentle landward dressed-stone quay step-down ramp just past the cat quay block onto the East Cove shore
        const farLocalY = k.groundY(PIER_HALF_W + 1.45, 0);
        const stepY = farLocalY * 0.48;
        k.s.box(0.54, 1.20, len + 0.14, PIER_HALF_W + 0.25, stepY - 0.60, 0, C.stoneLight, { noFooting: true });
        k.s.box(0.62, 1.20, len + 0.14, PIER_HALF_W + 0.78, farLocalY - 0.60, 0, C.cobble, { noFooting: true });
        const rampStartX = PIER_HALF_W - 0.08;
        const rampEndX = PIER_HALF_W + 1.52;
        const rampSpanX = rampEndX - rampStartX;
        const rampEndY = farLocalY - 0.03;
        const rampLen = Math.hypot(rampSpanX, rampEndY);
        const rampRoll = Math.atan2(rampEndY, rampSpanX);
        const rampKit = k.at((rampStartX + rampEndX) * 0.5, rampEndY * 0.5, 0, 0, 0, rampRoll);
        rampKit.c.box(rampLen + 0.16, 0.30, len + 0.28, 0, -0.15, 0);
      } else {
        const wallTop = Math.max(0.06, Math.min(0.32, k.groundY(PIER_HALF_W + 0.42, 0) + 0.12));
        const wallBot = -1.45;
        k.s.box(0.58, wallTop - wallBot, len + 0.16, PIER_HALF_W + 0.28, (wallTop + wallBot) / 2, 0, i % 2 === 0 ? C.stoneBase : C.stoneLight, { noFooting: true });
        if (Math.abs(i - kioskSegIdx) > 1) {
          k.s.box(0.66, 0.09, len + 0.14, PIER_HALF_W + 0.28, wallTop + 0.04, 0, C.stoneLight, { noFooting: true });
        }
      }
    } else {
      // Open-water inland edge of SE pier arm: guard with collider + low timber curb so player never drops into cove!
      addRailWallCollider(continuousColliders, in0, in1, PIER_TOP_R - 0.35, PIER_TOP_R + 1.55);
      k.s.box(0.11, 0.07, len * 1.25, PIER_HALF_W - 0.055, 0.032, 0, C.pierPlankDark, { noFooting: true });
    }

    // Seaward wooden railing posts & drooping hemp rope railings (open at finger jetty mouth!)
    const isBollardSpot = i === rope1SegIdx || i === rope2SegIdx || i === rope3SegIdx;
    if (!isJettyGap && (i % 3 === 0 || isBollardSpot || i === segCount - 1)) {
      const postH = isBollardSpot ? 0.50 : 0.70;
      const postR = isBollardSpot ? 0.098 : 0.064;
      k.s.cyl(postR, postH, -PIER_HALF_W + 0.11, 0, 0, C.pierPost, { seg: 7, noFooting: true });
      k.s.cyl(postR * 1.12, 0.052, -PIER_HALF_W + 0.11, postH, 0, C.pierPlankLight, { seg: 7, noFooting: true });
      if (isBollardSpot) {
        k.s.barrelZ(0.035, 0.32, -PIER_HALF_W + 0.11, postH - 0.11, 0, C.pierWood, { seg: 6 });
        k.s.cyl(postR + 0.026, 0.12, -PIER_HALF_W + 0.11, 0.16, 0, C.rope, { seg: 8, noFooting: true });
      }
      const postTopWorld = k.p(-PIER_HALF_W + 0.11, 0.60, 0);
      if (prevPostWorld && !isBollardSpot) {
        railZone.s.cable(
          prevPostWorld.x, prevPostWorld.y, prevPostWorld.z,
          postTopWorld.x, postTopWorld.y, postTopWorld.z,
          0.11, 0.024, C.rope, 6,
        );
      }
      prevPostWorld = isBollardSpot ? null : postTopWorld;
    } else if (isJettyGap) {
      prevPostWorld = null;
    }
  }

  // Smooth west quay approach ramp (bridging seamlessly onto the Lighthouse headland trail!) & south-east pier head finish
  {
    const wf = pierFrames[0];
    const wk = b.kit(wf, 'pier');
    const zStart = -segLengths[0] / 2 + 0.05;
    const zEnd = -segLengths[0] / 2 - 1.25;
    const westGroundY = wk.groundY(0, zEnd);
    const zSpan = zStart - zEnd;
    const westLen = Math.hypot(zSpan, westGroundY);
    const westPitch = Math.atan2(westGroundY, zSpan);
    wk.s.box(PIER_HALF_W * 2, 0.22, 0.84, 0, westGroundY * 0.35 - 0.09, zStart - 0.42, C.pierPlankDark, { noFooting: true });
    wk.s.box(PIER_HALF_W * 2, 0.24, 0.62, 0, westGroundY * 0.82 - 0.10, zStart - 0.96, C.cobble, { noFooting: true });
    const wRamp = wk.at(0, westGroundY * 0.5, (zStart + zEnd) * 0.5, 0, westPitch, 0);
    wRamp.c.box(PIER_HALF_W * 2 + 0.18, 0.30, westLen + 0.16, 0, -0.15, 0);

    const ef = pierFrames[segCount - 1];
    const ek = b.kit(ef, 'pier');
    ek.s.cyl(0.105, 0.62, -PIER_HALF_W + 0.14, 0, segLengths[segCount - 1] / 2, C.pierPost, { seg: 8, noFooting: true });
    ek.s.cyl(0.105, 0.62, PIER_HALF_W - 0.14, 0, segLengths[segCount - 1] / 2, C.pierPost, { seg: 8, noFooting: true });
    // Close the south-east pier head water edge with a rope + guardrail collider so players never walk off the end!
    ek.s.cable(-PIER_HALF_W + 0.14, 0.56, segLengths[segCount - 1] / 2, PIER_HALF_W - 0.14, 0.56, segLengths[segCount - 1] / 2, 0.08, 0.024, C.rope, 5);
    addRailWallCollider(continuousColliders, seawardEdgeDirs[segCount], inlandEdgeDirs[segCount], PIER_TOP_R - 0.35, PIER_TOP_R + 1.55);
    harborCrateCluster(ek, -0.35, 0, segLengths[segCount - 1] / 2 - 0.10, 0.35);
    // Low knee-high harbor bollard lantern tucked neatly at the inner-SE pier corner (clear of spawn camera!)
    ek.s.cyl(0.08, 0.56, PIER_HALF_W - 0.14, 0.54, segLengths[segCount - 1] / 2, C.iron, { seg: 6, rTop: 0.055, noFooting: true });
    ek.s.cone(0.14, 0.10, PIER_HALF_W - 0.14, 1.30, segLengths[segCount - 1] / 2, C.iron, { seg: 6 });
    ek.d.cyl(0.09, 0.19, PIER_HALF_W - 0.14, 1.10, segLengths[segCount - 1] / 2, C.amberCore, { seg: 6, glow: GLOW.lanterns, noFooting: true });
    const endLanternPos = ek.p(PIER_HALF_W - 0.14, 1.20, segLengths[segCount - 1] / 2);
    addHalo(endLanternPos, 0.78, GLOW.lanterns);
    b.addPointLight(endLanternPos, '#ffb652', 1.15, 6.2);
  }

  // Commit continuous seamless curved floor + seaward guardrail colliders!
  if (continuousColliders.length) b.structures.addWorldTriangles(continuousColliders);

  // 3. Charming Wooden Finger Jetty extending seaward from the north-west pier bend (watertight sides + tip guardrails!)
  {
    const jf = pierFrames[jettySegIdx];
    const jettyOrigin = toWorld(jf, -PIER_HALF_W + 0.18, 0, 0).normalize().multiplyScalar(PIER_TOP_R);
    const seawardDir = new Vector3(-1, 0, 0).transformDirection(jf.matrix).normalize();
    const jettyW = 1.44;
    const jettyStep = 0.44;
    const steps = 4;
    for (let s = 0; s < steps; s++) {
      const dist = (s + 0.5) * jettyStep;
      const angle = dist / PLANET_RADIUS;
      const up = jettyOrigin.clone().normalize();
      const n = up.clone().multiplyScalar(Math.cos(angle)).addScaledVector(seawardDir, Math.sin(angle)).normalize();
      const fwd = sphereTangent(n, seawardDir);
      const sf = makeFrame(n.clone().multiplyScalar(PIER_TOP_R), fwd);
      const sk = b.kit(sf, 'pier');
      openingBoxes.push({
        origin: sf.origin.clone(),
        right: new Vector3(1, 0, 0).transformDirection(sf.matrix).normalize(),
        forward: sf.forward.clone(),
        halfW: jettyW * 0.5 + 0.14,
        halfL: jettyStep * 0.5 + 0.18,
      });
      ground.clear(n, 1.45);

      for (let p = 0; p < 2; p++) {
        const pz = (p - 0.5) * (jettyStep * 0.5);
        sk.s.box(jettyW, 0.085, jettyStep * 0.52, 0, -0.042, pz, PLANK_COLORS[(s * 2 + p) % PLANK_COLORS.length], { noFooting: true });
      }
      // Generously overlapping flat floor collider bridging seamlessly into the main pier deck (step * 1.5)
      sk.c.box(jettyW + 0.08, 0.34, jettyStep * 1.55, 0, -0.17, s === 0 ? -0.10 : 0);
      // Continuous waist-high side guardrails along both open-water edges of the finger jetty (leaving pier junction open!)
      sk.c.box(0.14, 1.85, jettyStep * 1.35, -jettyW / 2 - 0.06, 0.62, 0);
      sk.c.box(0.14, 1.85, jettyStep * 1.35, jettyW / 2 + 0.06, 0.62, 0);
      sk.s.box(0.11, 0.14, jettyStep + 0.08, -jettyW / 2 + 0.11, -0.14, 0, C.pierPost, { noFooting: true });
      sk.s.box(0.11, 0.14, jettyStep + 0.08, jettyW / 2 - 0.11, -0.14, 0, C.pierPost, { noFooting: true });
      sk.s.box(0.08, 0.06, jettyStep + 0.06, -jettyW / 2 + 0.05, 0.03, 0, C.pierPlankDark, { noFooting: true });
      sk.s.box(0.08, 0.06, jettyStep + 0.06, jettyW / 2 - 0.05, 0.03, 0, C.pierPlankDark, { noFooting: true });

      if (s === 1 || s === 3 || s === steps - 1) {
        const drop = 1.95;
        sk.s.cyl(0.080, drop, -jettyW / 2 + 0.13, -drop - 0.04, 0, C.pierPost, { seg: 7, noFooting: true });
        sk.s.cyl(0.080, drop, jettyW / 2 - 0.13, -drop - 0.04, 0, C.pierPost, { seg: 7, noFooting: true });
        sk.s.box(jettyW - 0.12, 0.12, 0.12, 0, -0.21, 0, C.pierPost, { noFooting: true });
      }
      if (s === steps - 1) {
        // End-cap tip guardrail collider + twin bollards + coiled rope + tip lantern
        sk.c.box(jettyW + 0.24, 1.85, 0.14, 0, 0.62, jettyStep * 0.52);
        sk.s.cyl(0.092, 0.46, -jettyW / 2 + 0.17, 0, jettyStep * 0.34, C.pierPost, { seg: 7, noFooting: true });
        sk.s.cyl(0.092, 0.46, jettyW / 2 - 0.17, 0, jettyStep * 0.34, C.pierPost, { seg: 7, noFooting: true });
        sk.s.cable(-jettyW / 2 + 0.17, 0.40, jettyStep * 0.34, jettyW / 2 - 0.17, 0.40, jettyStep * 0.34, 0.07, 0.022, C.rope, 4);
        ropeCoil(sk, -0.18, 0, 0.04, 0.82);
        sk.s.cyl(0.052, 1.30, jettyW / 2 - 0.17, 0.42, 0.10, C.iron, { seg: 6, noFooting: true });
        sk.s.cone(0.145, 0.11, jettyW / 2 - 0.17, 1.82, 0.10, C.iron, { seg: 6 });
        sk.d.cyl(0.095, 0.21, jettyW / 2 - 0.17, 1.61, 0.10, C.amberCore, { seg: 6, glow: GLOW.lanterns, noFooting: true });
        const tipLightPos = sk.p(jettyW / 2 - 0.17, 1.71, 0.10);
        addHalo(tipLightPos, 0.85, GLOW.lanterns);
        b.addPointLight(tipLightPos, '#ffb652', 1.2, 6.8);
      }
    }
    const jk = b.kit(jf, 'pier');
    pierStreetlamp(ctx, jk, PIER_HALF_W - 0.14, 0, -0.30, -Math.PI * 0.5, true);
  }

  // Register tightened sea-blocker opening predicate covering ONLY the elevated pier & finger jetty deck footprints
  const openDelta = new Vector3();
  b.open(pt => {
    for (const box of openingBoxes) {
      openDelta.subVectors(pt, box.origin);
      if (Math.abs(openDelta.dot(box.right)) <= box.halfW && Math.abs(openDelta.dot(box.forward)) <= box.halfL) {
        return true;
      }
    }
    return false;
  });

  // 4. Handcrafted Wooden Harbor Ticket Kiosk (4-sided detail!) + 4 Stacked Vintage Leather Suitcases
  let keeperAnchor = b.kit(pierFrames[kioskSegIdx], 'pier').anchor(0.28, 0, 0, -1, 0);
  {
    const kf = pierFrames[kioskSegIdx];
    const kk = b.kit(kf, 'pier');
    // Match the stone seawall step cleanly using exact local ground clearance (zero oversized pedestal!)
    const backGroundY = Math.max(kk.groundY(PIER_HALF_W + 1.15, 0), kk.groundY(PIER_HALF_W + 1.85, 0));
    const porchLift = Math.max(0.16, Math.min(0.26, backGroundY + 0.04));
    // Smooth wide cedar entry step + gentle ramp collider from boardwalk (y=0) to kiosk porch (y=porchLift)
    kk.s.box(0.34, porchLift * 0.55 + 0.08, 2.28, PIER_HALF_W + 0.14, porchLift * 0.28 - 0.04, 0, C.pierPlankLight, { noFooting: true });
    kk.c.box(0.38, porchLift * 0.55 + 0.08, 2.32, PIER_HALF_W + 0.14, porchLift * 0.28 - 0.04, 0);

    // Kiosk bay frame rotated so +Z faces seaward onto the boardwalk and -Z faces inland toward Town Stairs!
    const bay = kk.at(PIER_HALF_W + 1.08, porchLift, 0, -Math.PI / 2);
    // Low neat cedar timber deck with stone seawall coping foundation matching the adjacent seawall
    bay.s.box(2.74, 0.14, 1.98, 0, -0.07, -0.04, C.pierWood, { noFooting: true });
    bay.s.box(2.80, 0.07, 2.04, 0, -0.17, -0.04, C.stoneLight, { noFooting: true });
    bay.s.box(2.68, 1.30, 1.92, 0, -0.84, -0.04, C.stoneBase, { noFooting: true });
    bay.c.box(2.76, 0.22, 2.02, 0, -0.11, -0.04);
    ground.clear(bay.p(0, 0, 0).normalize(), 2.35);

    // Ticket booth cabin (warm cedar cabin handcrafted on ALL 4 sides!)
    const bw = 1.48, bh = 1.56, bd = 1.16;
    const cx = 0.22, cz = -0.22;
    bay.s.box(bw, bh, bd, cx, bh / 2, cz, C.pierWood, { noFooting: true });
    bay.c.box(bw + 0.08, bh + 0.1, bd + 0.08, cx, bh / 2, cz);

    // Corner timber posts + diagonal timber eave knee-braces on all 4 corners
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const px = cx + sx * (bw / 2 - 0.01);
        const pz = cz + sz * (bd / 2 - 0.01);
        bay.s.box(0.105, bh + 0.04, 0.105, px, bh / 2, pz, C.pierPost, { noFooting: true });
        // Angled timber bracket under eaves overhang
        bay.s.rod(px, bh - 0.24, pz, px + sx * 0.16, bh - 0.02, pz + sz * 0.16, 0.024, C.pierPost, { seg: 4, noFooting: true });
      }
    }

    // Recessed lower wainscoting skirt + projecting dado rail + vertical wainscoting battens on ALL 4 sides
    bay.s.box(bw + 0.04, 0.62, bd + 0.04, cx, 0.31, cz, C.pierPlankDark, { noFooting: true });
    bay.s.box(bw + 0.09, 0.055, bd + 0.09, cx, 0.635, cz, C.pierPost, { noFooting: true });
    bay.s.box(bw + 0.08, 0.05, bd + 0.08, cx, 0.045, cz, C.pierPost, { noFooting: true });
    // Horizontal clapboard timber framing courses across upper cabin walls (breaks up flat planes on all 4 faces!)
    for (const ry of [0.88, 1.14, 1.38]) {
      bay.s.box(bw + 0.035, 0.036, bd + 0.035, cx, ry, cz, shade(C.pierWood, -0.10), { noFooting: true });
    }
    // Vertical wainscoting battens along front (+Z), inland back (-Z), and both sides (+/-X)
    for (const bx of [-0.48, -0.16, 0.16, 0.48]) {
      bay.s.box(0.036, 0.56, 0.035, cx + bx, 0.32, cz - bd / 2 - 0.024, C.pierPost, { noFooting: true });
      bay.s.box(0.036, 0.56, 0.035, cx + bx, 0.32, cz + bd / 2 + 0.024, C.pierPost, { noFooting: true });
    }
    for (const bz of [-0.34, 0.0, 0.34]) {
      bay.s.box(0.035, 0.56, 0.036, cx - bw / 2 - 0.024, 0.32, cz + bz, C.pierPost, { noFooting: true });
      bay.s.box(0.035, 0.56, 0.036, cx + bw / 2 + 0.024, 0.32, cz + bz, C.pierPost, { noFooting: true });
    }

    // Terracotta gable roof, ridge beam, brass finial & exposed timber eaves rafters along both front & back!
    const roofW = bw + 0.42;
    const roofD = bd + 0.46;
    const roofH = 0.66;
    bay.s.gable(roofW, roofH, roofD, cx, bh - 0.02, cz, C.roofTerracottaDark);
    bay.s.box(0.095, 0.085, roofD + 0.05, cx, bh + roofH - 0.01, cz, C.pierPost, { noFooting: true });
    bay.s.ball(0.058, cx, bh + roofH + 0.05, cz + roofD / 2, C.brass, { detail: 0, noFooting: true });
    bay.s.ball(0.058, cx, bh + roofH + 0.05, cz - roofD / 2, C.brass, { detail: 0, noFooting: true });
    // Exposed projecting cedar eaves rafters under both +X and -X eaves + gable verge trim on front/back
    for (let rIdx = 0; rIdx < 6; rIdx++) {
      const rz = cz - roofD * 0.44 + (rIdx / 5) * (roofD * 0.88);
      bay.s.box(0.26, 0.048, 0.046, cx - bw / 2 - 0.08, bh - 0.04, rz, C.pierPost, { rot: [0, 0, 0.38], noFooting: true });
      bay.s.box(0.26, 0.048, 0.046, cx + bw / 2 + 0.08, bh - 0.04, rz, C.pierPost, { rot: [0, 0, -0.38], noFooting: true });
    }
    for (const gz of [cz + roofD / 2 - 0.01, cz - roofD / 2 + 0.01]) {
      bay.s.rod(cx - roofW / 2, bh - 0.02, gz, cx, bh + roofH - 0.02, gz, 0.032, C.pierPost, { seg: 4, noFooting: true });
      bay.s.rod(cx + roofW / 2, bh - 0.02, gz, cx, bh + roofH - 0.02, gz, 0.032, C.pierPost, { seg: 4, noFooting: true });
    }

    // 1) Front (+Z facing boardwalk): Glowing amber ticket window, mullions, counter ledge & brass plaque
    bay.s.frame(0.84, 0.64, 0.08, 0.055, cx, 1.08, cz + bd / 2 + 0.01, C.pierPost);
    bay.d.box(0.74, 0.54, 0.04, cx, 1.08, cz + bd / 2 + 0.015, C.amberCore, { glow: GLOW.harbor, noFooting: true });
    bay.s.box(0.032, 0.54, 0.06, cx, 1.08, cz + bd / 2 + 0.035, C.pierPost, { noFooting: true });
    bay.s.box(0.74, 0.032, 0.06, cx, 1.14, cz + bd / 2 + 0.035, C.pierPost, { noFooting: true });
    bay.s.box(0.98, 0.072, 0.28, cx, 0.74, cz + bd / 2 + 0.13, C.pierPlankLight, { noFooting: true });
    bay.s.box(0.66, 0.15, 0.05, cx, 1.48, cz + bd / 2 + 0.045, C.iron, { noFooting: true });
    bay.s.box(0.60, 0.095, 0.06, cx, 1.48, cz + bd / 2 + 0.055, C.brass, { noFooting: true });

    // 2) Inland Back (-Z facing Town Stairs!): Glowing arched window + mullions + sill + harbor timetable board!
    const backWinX = cx - 0.24;
    const backZ = cz - bd / 2;
    // Recessed dark-cedar arch surround & glowing arched panes
    bay.s.box(0.64, 0.44, 0.07, backWinX, 0.98, backZ - 0.02, C.pierPost, { noFooting: true });
    bay.s.cyl(0.32, 0.07, backWinX, 1.19, backZ - 0.055, C.pierPost, { rot: [Math.PI / 2, 0, 0], seg: 12, noFooting: true });
    bay.d.box(0.52, 0.36, 0.04, backWinX, 0.99, backZ - 0.045, C.amberCore, { glow: GLOW.harbor, noFooting: true });
    bay.d.cyl(0.26, 0.04, backWinX, 1.17, backZ - 0.065, C.amberCore, { rot: [Math.PI / 2, 0, 0], seg: 12, glow: GLOW.harbor, noFooting: true });
    // Crisp wooden mullions across the arched back window
    bay.s.box(0.030, 0.62, 0.05, backWinX, 1.10, backZ - 0.055, C.pierPost, { noFooting: true });
    bay.s.box(0.54, 0.030, 0.05, backWinX, 1.02, backZ - 0.055, C.pierPost, { noFooting: true });
    bay.s.box(0.52, 0.028, 0.05, backWinX, 1.18, backZ - 0.055, C.pierPost, { noFooting: true });
    // Projecting wooden sill + twin corbel brackets + cozy terracotta flower box on back window
    bay.s.box(0.76, 0.065, 0.16, backWinX, 0.74, backZ - 0.07, C.pierPlankLight, { noFooting: true });
    bay.s.box(0.06, 0.10, 0.11, backWinX - 0.26, 0.66, backZ - 0.05, C.pierPost, { noFooting: true });
    bay.s.box(0.06, 0.10, 0.11, backWinX + 0.26, 0.66, backZ - 0.05, C.pierPost, { noFooting: true });
    bay.s.box(0.46, 0.09, 0.11, backWinX, 0.81, backZ - 0.10, C.roofTerracotta, { noFooting: true });
    bay.s.box(0.42, 0.06, 0.09, backWinX, 0.87, backZ - 0.10, C.leafOlive, { noFooting: true });
    bay.d.box(0.055, 0.055, 0.055, backWinX - 0.12, 0.91, backZ - 0.11, C.starflower, { glow: GLOW.starflowers, noFooting: true });
    bay.d.box(0.055, 0.055, 0.055, backWinX + 0.10, 0.91, backZ - 0.11, C.wildflowerWhite, { glow: GLOW.starflowers, noFooting: true });

    // Tiny wooden Harbor Timetable Board mounted right beside the back arched window (facing Town Stairs!)
    const boardX = cx + 0.36;
    bay.s.box(0.44, 0.56, 0.05, boardX, 1.04, backZ - 0.025, C.pierPost, { noFooting: true });
    bay.s.box(0.36, 0.46, 0.04, boardX, 1.04, backZ - 0.045, C.paper, { noFooting: true });
    for (let line = 0; line < 4; line++) {
      bay.s.box(0.28 - (line % 2) * 0.05, 0.022, 0.025, boardX, 1.18 - line * 0.09, backZ - 0.062, C.iron, { noFooting: true });
    }
    // Miniature pitched cedar rain-hood protecting the timetable board
    bay.s.box(0.50, 0.055, 0.18, boardX, 1.35, backZ - 0.08, C.roofTerracottaDark, { rot: [-0.25, 0, 0], noFooting: true });
    addHalo(bay.p(backWinX, 1.08, backZ - 0.14), 0.72, GLOW.harbor);

    // 3) Side Windows (-X suitcase flank & +X west-quay flank) with wooden mullions & projecting sills
    const leftX = cx - bw / 2;
    bay.s.frame(0.56, 0.52, 0.07, 0.05, leftX - 0.01, 1.08, cz, C.pierPost, { rot: [0, Math.PI / 2, 0] });
    bay.d.box(0.04, 0.42, 0.46, leftX - 0.02, 1.08, cz, C.windowWarm, { glow: GLOW.harbor, noFooting: true });
    bay.s.box(0.05, 0.42, 0.028, leftX - 0.032, 1.08, cz, C.pierPost, { noFooting: true });
    bay.s.box(0.05, 0.028, 0.46, leftX - 0.032, 1.12, cz, C.pierPost, { noFooting: true });
    bay.s.box(0.14, 0.06, 0.64, leftX - 0.06, 0.80, cz, C.pierPlankLight, { noFooting: true });

    const rightX = cx + bw / 2;
    bay.s.box(0.07, 0.40, 0.56, rightX + 0.02, 0.99, cz, C.pierPost, { noFooting: true });
    bay.s.cyl(0.28, 0.07, rightX + 0.055, 1.18, cz, C.pierPost, { rot: [0, 0, Math.PI / 2], seg: 12, noFooting: true });
    bay.d.box(0.04, 0.32, 0.44, rightX + 0.045, 0.99, cz, C.amberCore, { glow: GLOW.harbor, noFooting: true });
    bay.d.cyl(0.22, 0.04, rightX + 0.065, 1.16, cz, C.amberCore, { rot: [0, 0, Math.PI / 2], seg: 12, glow: GLOW.harbor, noFooting: true });
    bay.s.box(0.05, 0.54, 0.028, rightX + 0.055, 1.09, cz, C.pierPost, { noFooting: true });
    bay.s.box(0.05, 0.028, 0.46, rightX + 0.055, 1.03, cz, C.pierPost, { noFooting: true });
    bay.s.box(0.14, 0.06, 0.64, rightX + 0.06, 0.77, cz, C.pierPlankLight, { noFooting: true });

    // 4) Hanging Brass Harbor Departure Bell on wrought-iron bracket at the corner eave (visible from Town & Pier!)
    const bellX = rightX + 0.16;
    const bellZ = cz + bd / 2 - 0.06;
    bay.s.rod(rightX + 0.01, 1.38, bellZ, bellX + 0.04, 1.38, bellZ, 0.022, C.iron, { seg: 4, noFooting: true });
    bay.s.rod(rightX + 0.01, 1.22, bellZ, bellX - 0.02, 1.38, bellZ, 0.016, C.ironLight, { seg: 4, noFooting: true });
    bay.s.rod(bellX, 1.38, bellZ, bellX, 1.28, bellZ, 0.014, C.iron, { seg: 4, noFooting: true });
    bay.s.cone(0.088, 0.13, bellX, 1.16, bellZ, C.brass, { seg: 10 });
    bay.s.cyl(0.098, 0.026, bellX, 1.14, bellZ, C.roofBrass, { seg: 10, rTop: 0.086, noFooting: true });
    bay.s.ball(0.024, bellX, 1.12, bellZ, C.iron, { detail: 0, noFooting: true });

    const kioskGlowPos = bay.p(cx, 1.08, cz + bd / 2 + 0.16);
    addHalo(kioskGlowPos, 1.05, GLOW.harbor);
    b.addPointLight(kioskGlowPos, '#ffb952', 1.35, 7.2);

    // 4 Stacked Vintage Leather Suitcases beside the kiosk (straight out of concept-gameplay.jpg!)
    suitcase(bay, 0.54, 0.21, 0.35, -0.88, 0, 0.06, 0.14, C.satchelLeather, C.pierPost);
    suitcase(bay, 0.46, 0.18, 0.31, -0.86, 0.21, 0.04, -0.18, C.scarfRust, C.pierPost);
    suitcase(bay, 0.36, 0.15, 0.25, -0.88, 0.39, 0.06, 0.32, C.pierPlankLight, C.satchelLeather);
    const upright = bay.at(-0.52, 0, 0.30, -0.35, 0, -0.12);
    suitcase(upright, 0.40, 0.32, 0.15, 0, 0, 0, 0, C.pierPlankDark, C.brass);
    bay.c.box(0.84, 0.56, 0.58, -0.78, 0.28, 0.12);

    // Iconic crooked wrought-iron streetlamp right at the corner of the ticket kiosk
    pierStreetlamp(ctx, bay, -0.82, 0, 0.66, 0.28, true);

    // Keeper stands cleanly on the main pier boardwalk right in front of the ticket counter (zero overlap!)
    keeperAnchor = kk.anchor(0.26, 0, -0.12, -1, 0.16);
  }

  // Additional crooked pier streetlamp on the west quay bend for warm rhythm
  pierStreetlamp(ctx, b.kit(pierFrames[1], 'pier'), PIER_HALF_W - 0.14, 0, 0, -Math.PI * 0.55, true);

  // Coiled ropes & cozy clutter along the pier deck
  ropeCoil(b.kit(pierFrames[rope1SegIdx], 'pier'), -0.44, 0, 0.26, 0.95);
  ropeCoil(b.kit(pierFrames[rope2SegIdx], 'pier'), -0.48, 0, -0.25, 0.92);
  ropeCoil(b.kit(pierFrames[rope3SegIdx], 'pier'), -0.44, 0, 0.28, 0.95);
  harborCrateCluster(b.kit(pierFrames[0], 'pier'), 0.38, 0, 0.08, 0.25);

  // Cozy low stone quay bollard ledge built in its OWN sphere-upright radial frame so the orange tabby cat sits
  // 100% level & firmly flush (0.0 air gap!) on the dressed cobble cap top!
  let catAnchor = b.kit(pierFrames[Math.min(segCount - 3, kioskSegIdx + 2)], 'pier').anchor(PIER_HALF_W + 0.14, 0.46, 0, -1, 0);
  {
    const cf = pierFrames[Math.min(segCount - 3, kioskSegIdx + 2)];
    const catBasePos = toWorld(cf, PIER_HALF_W + 0.14, 0, 0);
    const catUp = catBasePos.clone().normalize();
    const catOrigin = catUp.clone().multiplyScalar(PIER_TOP_R);
    const faceBoardwalk = sphereTangent(catUp, new Vector3(-1, 0, 0.2).transformDirection(cf.matrix));
    const catFrame = makeFrame(catOrigin, faceBoardwalk);
    const ck = b.kit(catFrame, 'pier');
    // Grounded stone quay pedestal extending cleanly down below deck level, top cap surface at exact y = 0.46!
    ck.s.box(0.80, 0.78, 0.72, 0, 0.01, 0, C.stoneLight, { noFooting: true });
    ck.s.box(0.86, 0.08, 0.78, 0, 0.42, 0, C.cobble, { noFooting: true });
    ck.c.box(0.84, 0.46, 0.76, 0, 0.23, 0);
    // Seat cat firmly flush on the exact stone cap top (y = 0.452 sinks ~8mm into cap so paws & haunches show ZERO air gap!)
    catAnchor = ck.anchor(0, 0.452, 0, 0, 1);
  }

  // 5. Three Mooring Bollards, Glowing Hint Rings & Interactive Anchors
  const ropeSegs = [rope1SegIdx, rope2SegIdx, rope3SegIdx] as const;
  const ropeIds = ['rope_1', 'rope_2', 'rope_3'] as const;
  const bollardWrapWorld: Vector3[] = [];
  const bollardSlackWorld: Vector3[] = [];
  const bollardUpWorld: Vector3[] = [];
  const bollardHintRings: Mesh[] = [];

  for (let idx = 0; idx < 3; idx++) {
    const f = pierFrames[ropeSegs[idx]];
    const k = b.kit(f, 'pier');
    const wrapPos = k.p(-PIER_HALF_W + 0.11, 0.32, 0);
    const slackPos = k.p(-PIER_HALF_W + 0.38, 0.04, 0.20);
    bollardWrapWorld.push(wrapPos);
    bollardSlackWorld.push(slackPos);
    bollardUpWorld.push(f.up.clone());

    b.interacts[ropeIds[idx]] = k.anchor(-0.34, 0, 0, -1, 0);

    const ringPivot = new Group();
    ringPivot.position.copy(wrapPos);
    ringPivot.quaternion.copy(sphereOrientation(f.up, f.forward));
    ctx.dynamicGroup.add(ringPivot);
    const ringPart = new Part(ctx, ringPivot, f, new Vector3(), 41 + idx);
    ringPart.kit.d.cyl(0.14, 0.075, 0, -0.02, 0, C.amberCore, { seg: 10, glow: GLOW.hint, noFooting: true });
    ringPart.mount();
    bollardHintRings.push(ringPart.meshes[0]);
  }

  // 6. Dynamic Tethered Sailboat floating center-stage inside the horseshoe turquoise cove
  const boatSailPath = sampleLine(smoothLine(BOAT_SAIL_CTRL, 8), 0.45);
  b.paths.boatSail = boatSailPath;

  const boatOriginDir = boatSailPath[0].clone();
  const boatStartFwd = sphereTangent(boatOriginDir, boatSailPath[2].clone().sub(boatOriginDir));
  const boatInitFrame = makeFrame(boatOriginDir.clone().multiplyScalar(SEA_RADIUS + 0.04), boatStartFwd);

  const boatRoot = new Group();
  boatRoot.name = 'HarborSailboat';
  boatRoot.position.copy(boatInitFrame.origin);
  boatRoot.quaternion.copy(sphereOrientation(boatInitFrame.up, boatInitFrame.forward));
  ctx.dynamicGroup.add(boatRoot);

  const boatHullPivot = new Group();
  boatRoot.add(boatHullPivot);

  const boatPart = new Part(ctx, boatHullPivot, boatInitFrame, new Vector3(), 77);
  const bk = boatPart.kit;
  // Multi-tier sculpted wooden sailboat hull (+Z = bow, -Z = stern)
  bk.s.box(0.54, 0.24, 2.25, 0, 0.02, 0.0, C.boatTrim, { noFooting: true });
  bk.s.box(0.96, 0.26, 2.38, 0, 0.16, 0.02, C.boatHull, { noFooting: true });
  bk.s.wedge(0.96, 0.34, 0.72, 0, 0.12, 1.48, C.boatHull, { rot: [Math.PI / 2, 0, 0] });
  bk.s.box(0.28, 0.38, 0.52, 0, 0.27, 1.38, C.boatHull, { rot: [-0.22, 0, 0], noFooting: true });
  bk.s.taper(0, 0.44, 1.35, 0, 0.62, 2.15, 0.048, 0.026, C.pierPost, { seg: 6, noFooting: true });
  for (const sx of [-1, 1]) {
    bk.s.box(0.11, 0.28, 2.52, sx * 0.50, 0.36, 0.04, C.boatHull, { rot: [0, 0, sx * -0.14], noFooting: true });
    bk.s.box(0.13, 0.07, 2.58, sx * 0.53, 0.50, 0.04, C.boatTrim, { noFooting: true });
    bk.s.rod(sx * 0.50, 0.48, 1.24, 0, 0.54, 1.66, 0.055, C.boatTrim, { seg: 5, noFooting: true });
  }
  bk.s.box(0.98, 0.40, 0.12, 0, 0.30, -1.20, C.boatHull, { rot: [0.16, 0, 0], noFooting: true });
  bk.s.box(1.04, 0.08, 0.15, 0, 0.50, -1.24, C.boatTrim, { noFooting: true });
  bk.s.box(0.90, 0.07, 2.28, 0, 0.24, 0.02, C.pierPlankLight, { noFooting: true });
  for (const bz of [-0.92, -0.12, 0.72]) {
    bk.s.box(0.94, 0.065, 0.24, 0, 0.36, bz, C.pierWood, { noFooting: true });
  }
  bk.s.box(0.62, 0.24, 0.54, 0, 0.36, 0.88, C.pierPlankDark, { noFooting: true });
  bk.s.box(0.66, 0.06, 0.58, 0, 0.49, 0.88, C.pierPlankLight, { noFooting: true });
  bk.s.box(0.06, 0.46, 0.26, 0, 0.12, -1.36, C.boatTrim, { noFooting: true });
  bk.s.rod(0, 0.46, -1.26, 0, 0.54, -0.78, 0.032, C.pierPlankLight, { seg: 5, noFooting: true });

  // Tapered cedar mast, spreaders & standing rigging
  bk.s.taper(0, 0.24, 0.18, 0, 3.42, 0.12, 0.075, 0.036, C.pierPost, { seg: 8, noFooting: true });
  bk.s.box(0.56, 0.04, 0.04, 0, 2.15, 0.14, C.pierWood, { noFooting: true });
  bk.s.cyl(0.05, 0.10, 0, 3.42, 0.12, C.brass, { seg: 6, noFooting: true });
  bk.s.rod(-0.52, 0.48, 0.15, 0, 3.18, 0.12, 0.013, C.rope, { seg: 4, noFooting: true });
  bk.s.rod(0.52, 0.48, 0.15, 0, 3.18, 0.12, 0.013, C.rope, { seg: 4, noFooting: true });
  bk.s.rod(0, 0.58, 2.02, 0, 3.22, 0.12, 0.014, C.rope, { seg: 4, noFooting: true });
  bk.s.rod(0, 0.50, -1.20, 0, 3.22, 0.12, 0.013, C.rope, { seg: 4, noFooting: true });

  // Glowing brass stern lantern
  bk.s.rod(-0.34, 0.48, -1.16, -0.34, 1.06, -1.24, 0.024, C.iron, { seg: 5, noFooting: true });
  bk.s.rod(-0.34, 1.06, -1.24, -0.34, 1.02, -1.36, 0.020, C.iron, { seg: 4, noFooting: true });
  bk.s.cone(0.11, 0.09, -0.34, 0.94, -1.36, C.brass, { seg: 6 });
  bk.d.cyl(0.08, 0.17, -0.34, 0.77, -1.36, C.amberCore, { seg: 6, glow: GLOW.boat, noFooting: true });
  bk.s.cyl(0.085, 0.04, -0.34, 0.74, -1.36, C.iron, { seg: 6, noFooting: true });

  // 3 Brass mooring cleats facing the curved pier (bow-starboard, midship-starboard, stern)
  const boatCleatLocals = [
    new Vector3(-0.22, 0.52, 1.46),
    new Vector3(-0.54, 0.50, 0.16),
    new Vector3(-0.50, 0.50, -1.04),
  ];
  for (const cl of boatCleatLocals) {
    bk.s.box(0.08, 0.06, 0.16, cl.x, cl.y, cl.z, C.brass, { noFooting: true });
  }
  boatPart.mount();

  const boatLanternHalo = createMovingGlowSprite(C.amberGlow, 0.72);
  boatLanternHalo.position.set(-0.34, 0.86, -1.36);
  boatHullPivot.add(boatLanternHalo);
  const boatLightSpec = {
    position: toWorld(boatInitFrame, -0.34, 0.88, -1.36),
    color: new Color('#ffb952'),
    intensity: 1.35,
    radius: 7.5,
  };
  b.pointLights.push(boatLightSpec);

  // Dynamic Cream Canvas Main Sail (boom + progressively unfurling cloth!), Fore Jib Sail & Masthead Wind Pennant
  const mainBoomPivot = new Group();
  mainBoomPivot.position.set(0, 0.78, 0.12);
  boatHullPivot.add(mainBoomPivot);
  const boomPart = new Part(ctx, mainBoomPivot, boatInitFrame, new Vector3(), 78);
  boomPart.kit.s.taper(0, 0, 0, 0, 0.08, -1.52, 0.044, 0.030, C.pierWood, { seg: 6, noFooting: true });
  boomPart.mount();

  const mainClothPivot = new Group();
  mainClothPivot.position.set(0, 0.05, 0);
  mainBoomPivot.add(mainClothPivot);
  const mainSailPart = new Part(ctx, mainClothPivot, boatInitFrame, new Vector3(), 80);
  const mk = mainSailPart.kit;
  mk.s.wedge(0.065, 2.38, 1.42, 0.08, 0.01, -0.74, C.sailCanvas, { rot: [0, Math.PI, 0] });
  mk.s.wedge(0.055, 1.52, 1.04, 0.15, 0.05, -0.58, shade(C.sailCanvas, 0.03), { rot: [0, Math.PI, 0] });
  mk.s.box(0.08, 0.028, 1.10, 0.10, 0.57, -0.60, shade(C.sailCanvas, -0.10), { noFooting: true });
  mk.s.box(0.08, 0.028, 0.74, 0.09, 1.25, -0.42, shade(C.sailCanvas, -0.10), { noFooting: true });
  mainSailPart.mount();

  const jibSailPivot = new Group();
  jibSailPivot.position.set(0, 0.62, 1.88);
  boatHullPivot.add(jibSailPivot);
  const jibSailPart = new Part(ctx, jibSailPivot, boatInitFrame, new Vector3(), 79);
  const jbk = jibSailPart.kit;
  jbk.s.wedge(0.055, 2.28, 1.54, 0.07, 0.02, -0.84, shade(C.sailCanvas, -0.02));
  jbk.s.box(0.07, 0.024, 0.96, 0.07, 0.62, -1.04, shade(C.sailCanvas, -0.10), { noFooting: true });
  jibSailPart.mount();

  // Fluttering rust-red masthead pennant that wakes up with each untied mooring rope!
  const pennantPivot = new Group();
  pennantPivot.position.set(0, 3.46, 0.12);
  boatHullPivot.add(pennantPivot);
  const pennantPart = new Part(ctx, pennantPivot, boatInitFrame, new Vector3(), 81);
  pennantPart.kit.s.wedge(0.024, 0.14, 0.52, 0, -0.04, -0.26, C.scarfRust, { rot: [0, Math.PI, 0] });
  pennantPart.mount();

  const dynamicRopes: DynamicRope[] = [
    createDynamicRope(ctx, 16, 5, 0.034),
    createDynamicRope(ctx, 16, 5, 0.034),
    createDynamicRope(ctx, 16, 5, 0.034),
  ];

  const ropeUntied = [false, false, false];
  const ropeAnim = [0, 0, 0];
  let sailProgress = 0;
  let prevUntiedCount = 0;
  let smoothDriftT = 0;
  let smoothUnfurl = 0;
  let releasePulse = 0;

  const DRIFT_STAGES = [0.0, 0.032, 0.068, 0.105] as const;
  const UNFURL_STAGES = [0.0, 0.35, 0.68, 1.0] as const;

  b.onRopeState((index, untied) => {
    ropeUntied[index] = untied;
    const count = (ropeUntied[0] ? 1 : 0) + (ropeUntied[1] ? 1 : 0) + (ropeUntied[2] ? 1 : 0);
    if (count > prevUntiedCount) {
      releasePulse = 1.0;
    }
    prevUntiedCount = count;
  });
  b.onBoatSailProgress(t => {
    sailProgress = Math.min(1, Math.max(0, t));
  });

  const sampleSailPath = (t: number, outPos: Vector3, outFwd: Vector3) => {
    const clamped = Math.min(1, Math.max(0, t));
    const maxIdx = boatSailPath.length - 1;
    const f = clamped * maxIdx;
    const i0 = Math.min(maxIdx - 1, Math.floor(f));
    const frac = f - i0;
    const n = slerp(boatSailPath[i0], boatSailPath[i0 + 1], frac);
    const nextN = boatSailPath[Math.min(maxIdx, i0 + 2)];
    const prevN = boatSailPath[Math.max(0, i0)];
    outPos.copy(n).multiplyScalar(SEA_RADIUS + 0.04);
    outFwd.copy(sphereTangent(n, nextN.clone().sub(prevN)));
  };

  const boatPos = new Vector3();
  const boatFwd = new Vector3();
  const boatUp = new Vector3();
  const cleatWorld = new Vector3();
  const slackTarget = new Vector3();

  const updateBoatAndRopes = (time: number, dt: number) => {
    const untiedCount = (ropeUntied[0] ? 1 : 0) + (ropeUntied[1] ? 1 : 0) + (ropeUntied[2] ? 1 : 0);
    const easedSail = sailProgress * sailProgress * (3 - 2 * sailProgress);

    // Progressive drift outward into the cove & dramatic sail unfurling (0 -> 35% -> 68% -> 100%) on EVERY rope!
    const targetDrift = DRIFT_STAGES[untiedCount];
    const targetUnfurl = easedSail > 0.01 ? 1.0 : UNFURL_STAGES[untiedCount];
    const easeRate = Math.min(1, dt * 2.2);
    smoothDriftT += (targetDrift - smoothDriftT) * easeRate;
    smoothUnfurl += (targetUnfurl - smoothUnfurl) * easeRate;
    if (releasePulse > 0) releasePulse = Math.max(0, releasePulse - dt * 0.85);

    // Seamless transition from moored progressive drift into the full sailing departure voyage (ZERO snap!)
    const pathT = smoothDriftT + (1 - smoothDriftT) * easedSail;
    sampleSailPath(pathT, boatPos, boatFwd);
    boatUp.copy(boatPos).normalize();

    const breezeEnergy = Math.min(1, smoothUnfurl * 0.72 + easedSail * 0.45);
    const bobAmp = 0.036 + 0.022 * breezeEnergy + 0.026 * easedSail + releasePulse * 0.028;
    const bob = Math.sin(time * (1.35 + 0.35 * breezeEnergy)) * bobAmp + Math.sin(time * 2.3 + 1.1) * 0.016;
    boatRoot.position.copy(boatPos).addScaledVector(boatUp, bob);
    boatRoot.quaternion.copy(sphereOrientation(boatUp, boatFwd));

    // Lively breeze rocking & eager heel as each mooring line releases!
    const swayYaw = Math.sin(time * (0.9 + 0.5 * breezeEnergy)) * (0.018 + 0.042 * smoothUnfurl * (1 - easedSail));
    const heel = Math.sin(time * (1.05 + 0.42 * breezeEnergy)) * (0.032 + 0.036 * breezeEnergy)
      + smoothUnfurl * 0.045 + easedSail * 0.095 + Math.sin(releasePulse * Math.PI) * 0.055;
    const pitch = Math.cos(time * 1.65) * (0.020 + 0.024 * breezeEnergy) - smoothUnfurl * 0.018 - easedSail * 0.032;
    boatHullPivot.rotation.set(pitch, swayYaw, heel);

    // Cream main & jib sails progressively hoist & billow: folded/slack (0) -> 35% (1) -> 68% (2) -> 100% full billow (3 + sail)
    const billow = Math.min(1, smoothUnfurl + easedSail * 0.15);
    const flutter = Math.sin(time * (2.2 + billow * 2.8)) * (0.025 + 0.055 * billow * (1 - easedSail * 0.4));
    mainBoomPivot.rotation.y = 0.14 + billow * 0.42 + flutter;
    mainClothPivot.scale.set(
      0.44 + billow * 0.92, // Breath-taking lateral wind billow!
      0.32 + billow * 0.74, // Hoists up the mast from folded bundle to full peak!
      0.84 + billow * 0.22,
    );
    jibSailPivot.rotation.y = -0.10 - billow * 0.30 - flutter * 0.85;
    jibSailPivot.scale.set(
      0.38 + billow * 0.88,
      0.26 + billow * 0.78,
      0.42 + billow * 0.62,
    );
    // Masthead pennant perks up & flutters briskly in the evening breeze
    pennantPivot.rotation.x = -0.52 * (1 - billow);
    pennantPivot.rotation.y = 0.18 + Math.sin(time * (3.6 + billow * 3.8)) * (0.14 + billow * 0.24);

    boatRoot.updateMatrixWorld(true);
    boatLightSpec.position.set(-0.34, 0.88, -1.36).applyMatrix4(boatHullPivot.matrixWorld);

    for (let i = 0; i < 3; i++) {
      const target = ropeUntied[i] ? 1 : 0;
      ropeAnim[i] += (target - ropeAnim[i]) * Math.min(1, dt * 4.5);
      if (Math.abs(target - ropeAnim[i]) < 0.002) ropeAnim[i] = target;

      cleatWorld.copy(boatCleatLocals[i]).applyMatrix4(boatHullPivot.matrixWorld);
      slackTarget.lerpVectors(cleatWorld, bollardSlackWorld[i], ropeAnim[i]);
      // Remaining tied lines pull slightly tauter as the boat drifts eagerly seaward!
      const tautFactor = Math.max(0.55, 1 - smoothDriftT * 4.2);
      const sag = (1 - ropeAnim[i]) * (0.36 * tautFactor + 0.040 * Math.sin(time * 1.45 + i)) + ropeAnim[i] * 0.04;
      dynamicRopes[i].update(bollardWrapWorld[i], slackTarget, sag, bollardUpWorld[i]);

      const ring = bollardHintRings[i];
      if (ring) {
        const s = Math.max(0.001, 1 - ropeAnim[i]);
        ring.visible = s > 0.02;
        ring.scale.setScalar(s);
      }
    }
  };

  updateBoatAndRopes(0, 0.016);
  b.onUpdate(updateBoatAndRopes);

  // 7. Exact Authored Walkable Anchors
  // Traveler Spawn on the clear east boardwalk aimed smoothly along the curved pier deck:
  // showcases sailboat + ringed moon ahead-left, curved cedar pier + keeper + cat + kiosk + lighthouse ahead, AND holding W walks straight along the planks!
  {
    const sf = pierFrames[spawnSegIdx];
    const sk = b.kit(sf, 'pier');
    const spawnPos = sk.p(0.12, 0, -0.04);
    const spawnUp = spawnPos.clone().normalize();
    // Sweet-spot heading: frames sailboat + ringed moon left, curved pier + keeper + cat + lighthouse center/right, and W glides smoothly down the pier!
    const lookTarget = dir(-5.4, -15.8);
    b.spawn = {
      position: spawnPos,
      normal: spawnUp,
      forward: sphereTangent(spawnUp, lookTarget.clone().sub(spawnUp)),
    };
  }

  b.npcs.keeper = keeperAnchor;
  // Boatwright stationed ~3.2u away near the north-west pier curve / jetty entrance tending the bow mooring line
  b.npcs.boatwright = b.kit(pierFrames[Math.max(1, jettySegIdx - 1)], 'pier').anchor(0.28, 0, -0.10, -1, 0.15);
  b.npcs.cat = catAnchor;
}
