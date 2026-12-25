import {
  AdditiveBlending, CylinderGeometry, DoubleSide, Group, Mesh, ShaderMaterial, Vector3,
} from 'three';
import { dir } from '../chapter/data';
import { sphereOrientation, sphereTangent } from '../sphere';
import { type Ctx, Part } from './context';
import { makeFrame } from './frame';
import { addHalo } from './halos';
import { C } from './palette';
import { GLOW } from './materials';
import { shade } from './kit';
import { slerp } from './layout';
import { terrainHeight } from './terrain';

/** Create a hanging animated brass harbor wind-chime swaying gently in the sea breeze. */
function createOverlookWindChime(
  ctx: Ctx,
  f: ReturnType<Ctx['b']['place']>,
  worldPos: Vector3,
  seed: number,
): Group {
  const pivot = new Group();
  pivot.position.copy(worldPos);
  pivot.quaternion.copy(sphereOrientation(f.up, f.forward));
  ctx.dynamicGroup.add(pivot);

  const sway = new Group();
  pivot.add(sway);

  const part = new Part(ctx, sway, f, new Vector3(), seed);
  const ck = part.kit;
  ck.s.rod(0, 0, 0, 0, -0.10, 0, 0.008, C.iron, { seg: 4, noFooting: true });
  ck.s.cyl(0.092, 0.022, 0, -0.12, 0, C.brass, { seg: 10, noFooting: true });
  const lens = [0.27, 0.34, 0.39, 0.31, 0.25];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const tx = Math.cos(a) * 0.070;
    const tz = Math.sin(a) * 0.070;
    const len = lens[i];
    ck.s.rod(tx, -0.12, tz, tx, -0.17, tz, 0.005, C.rope, { seg: 3, noFooting: true });
    ck.s.cyl(0.013, len, tx, -0.17 - len, tz, i % 2 === 0 ? C.brass : C.roofBrass, { seg: 6, noFooting: true });
  }
  ck.s.rod(0, -0.12, 0, 0, -0.60, 0, 0.006, C.rope, { seg: 3, noFooting: true });
  ck.s.cyl(0.036, 0.020, 0, -0.35, 0, C.pierPlankLight, { seg: 8, noFooting: true });
  ck.s.box(0.078, 0.145, 0.012, 0, -0.66, 0, C.scarfRust, { noFooting: true });
  ck.s.box(0.054, 0.096, 0.015, 0, -0.66, 0, C.paper, { noFooting: true });
  part.mount();
  return sway;
}

/** Create dual opposing translucent volumetric golden lighthouse light beams.
 * Shuttered state forms a soft ~8u romantic golden fan visible even from orbital overview;
 * opened state blooms into a radiant ~12.8u sweeping harbor beacon. */
function createVolumetricBeaconBeams(): { group: Group; material: ShaderMaterial } {
  const group = new Group();
  group.name = 'LighthouseVolumetricBeams';

  // Primary outer atmospheric cone (12.5u base length) + bright inner shaft cone
  const length = 12.6;
  const outerGeo = new CylinderGeometry(3.45, 0.38, length, 28, 1, true);
  outerGeo.translate(0, length / 2 + 0.30, 0);
  const innerGeo = new CylinderGeometry(1.65, 0.24, length * 0.88, 20, 1, true);
  innerGeo.translate(0, (length * 0.88) / 2 + 0.30, 0);

  const material = new ShaderMaterial({
    name: 'LighthouseBeamShader',
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    userData: { noOutline: true, castShadow: false },
    uniforms: {
      uColorCore: { value: new Vector3(1.0, 0.94, 0.68) },
      uColorEdge: { value: new Vector3(0.98, 0.78, 0.38) },
      uOpacity: { value: 0.44 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColorCore;
      uniform vec3 uColorEdge;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;
      void main() {
        // vUv.y = 0 at lantern lens, 1 at far tip
        float along = smoothstep(0.0, 0.05, vUv.y) * pow(1.0 - vUv.y, 1.25);
        // Creamy Fresnel edge feathering so silhouette is soft from both gameplay & orbital overview
        float ndv = abs(dot(normalize(vViewNormal), normalize(vViewDir)));
        float radial = pow(smoothstep(0.02, 0.86, ndv), 1.12);
        float shimmer = 0.94 + 0.06 * sin(vUv.y * 11.0 - uTime * 1.4);
        float alpha = along * radial * uOpacity * shimmer;
        vec3 col = mix(uColorEdge, uColorCore, smoothstep(0.15, 0.80, radial) * (1.0 - vUv.y * 0.38));
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
  });

  const makeCone = (geo: CylinderGeometry, rx: number) => {
    const m = new Mesh(geo, material);
    m.rotation.x = rx;
    m.renderOrder = 6;
    m.userData.noOutline = true;
    m.userData.ignoreDepthPrepass = true;
    m.frustumCulled = false;
    return m;
  };

  // Gently lifted (-0.04) so the golden fan clears the headland silhouette cleanly in orbital overview & gameplay!
  group.add(
    makeCone(outerGeo, Math.PI / 2 - 0.04),
    makeCone(innerGeo, Math.PI / 2 - 0.04),
    makeCone(outerGeo, -(Math.PI / 2 - 0.04)),
    makeCone(innerGeo, -(Math.PI / 2 - 0.04)),
  );
  return { group, material };
}

/** Headland Lighthouse, Keeper Cottage, Craggy Cliff Terrace & Volumetric Rotating Golden Beacon. */
export function buildLighthouse(ctx: Ctx): void {
  const { b, ground, mats } = ctx;
  const centerDir = dir(5.0, -28.0);
  // Face southeast (bearing 125°) overlooking the harbor cove & wooden pier
  const f = b.place(5.0, -28.0, 125);
  const k = b.kit(f, 'lighthouse');
  ground.clear(centerDir, 3.8);

  // 1. Sphere-conforming dressed-stone octagonal headland terrace (`bent()` keeps rim radius level at r0 + 0.14!)
  const terraceTopY = 0.14;
  const terraceR = f.origin.length() + terraceTopY;
  const tk = b.kit(f, 'lighthouse').bent();
  ground.disc(centerDir, 3.0, 2.8, C.cobble, { style: { rough: 0.35, halo: 0.3, group: 'lighthouse', layer: 1 } });
  tk.s.cyl(2.65, 1.35, 0, -1.25, 0, C.stoneBase, { seg: 10, noFooting: true });
  tk.s.cyl(2.74, 0.12, 0, terraceTopY - 0.12, 0, C.stoneLight, { seg: 10, noFooting: true });
  // Core terrace collider covers the central plaza (r = 1.96) + seaward cliff shoulders outside the eastern ramp cutout,
  // so ZERO vertical terrace rim protrudes across the smooth eastern approach ramp!
  tk.c.cyl(1.96, 0.24, 0, terraceTopY - 0.24, 0, '#fff', { seg: 12 });
  for (let i = 0; i < 8; i++) {
    // Cover cliff perimeter outside the open eastern ramp sector (ang in [-0.30*PI, +0.44*PI])
    const ang = -Math.PI * 0.34 - (i / 7) * Math.PI * 1.18;
    const wx = Math.sin(ang) * 2.24;
    const wz = Math.cos(ang) * 2.24;
    tk.c.cyl(0.68, 0.24, wx, terraceTopY - 0.24, wz, '#fff', { seg: 6 });
  }

  // Wide, smooth eastern headland approach ramp + grounded stone stairs welding (-0.4, -18.3)
  // seamlessly all the way up onto the lighthouse stone terrace (5.0, -26.8) with ZERO vertical lip or snag!
  {
    const rampWaypoints: { dir: Vector3; r: number }[] = [
      { dir: dir(0.2, -17.3), r: terrainHeight(dir(0.2, -17.3)) - 0.04 }, // Buried cleanly below Road C for zero entry lip!
      { dir: dir(-0.4, -18.3), r: terrainHeight(dir(-0.4, -18.3)) + 0.06 },
      { dir: dir(0.5, -20.0), r: Math.max(terrainHeight(dir(0.5, -20.0)) + 0.06, 18.80) },
      { dir: dir(1.4, -21.6), r: Math.max(terrainHeight(dir(1.4, -21.6)) + 0.06, 19.14) },
      { dir: dir(2.3, -23.2), r: terraceR },
      { dir: dir(3.6, -25.1), r: terraceR },
      { dir: dir(5.0, -26.8), r: terraceR },
    ];
    const rampW = 2.15;
    const rampTris: number[] = [];
    const pushQuad = (a: Vector3, bPt: Vector3, c: Vector3, dPt: Vector3) => {
      rampTris.push(a.x, a.y, a.z, bPt.x, bPt.y, bPt.z, c.x, c.y, c.z);
      rampTris.push(a.x, a.y, a.z, c.x, c.y, c.z, dPt.x, dPt.y, dPt.z);
    };

    // Sample finely along the waypoints to generate a silky continuous curved ramp surface + grounded stone treads
    const samples: { p: Vector3; up: Vector3; fwd: Vector3; right: Vector3; r: number }[] = [];
    for (let seg = 0; seg + 1 < rampWaypoints.length; seg++) {
      const a = rampWaypoints[seg];
      const d = rampWaypoints[seg + 1];
      const sub = seg < 4 ? 3 : 2;
      for (let j = 0; j < sub; j++) {
        const t = j / sub;
        const n = slerp(a.dir, d.dir, t);
        const r = a.r + (d.r - a.r) * t;
        const nextN = slerp(a.dir, d.dir, Math.min(1, t + 0.1));
        const fwd = sphereTangent(n, nextN.clone().sub(n));
        const right = new Vector3().crossVectors(n, fwd).normalize();
        samples.push({ p: n.clone().multiplyScalar(r), up: n, fwd, right, r });
      }
    }
    const lastW = rampWaypoints[rampWaypoints.length - 1];
    const prevW = rampWaypoints[rampWaypoints.length - 2];
    const lastFwd = sphereTangent(lastW.dir, lastW.dir.clone().sub(prevW.dir));
    samples.push({
      p: lastW.dir.clone().multiplyScalar(lastW.r),
      up: lastW.dir.clone(),
      fwd: lastFwd,
      right: new Vector3().crossVectors(lastW.dir, lastFwd).normalize(),
      r: lastW.r,
    });

    for (let i = 0; i + 1 < samples.length; i++) {
      const s0 = samples[i];
      const s1 = samples[i + 1];
      const hw = rampW * 0.5;
      const l0 = s0.p.clone().addScaledVector(s0.right, -hw);
      const r0 = s0.p.clone().addScaledVector(s0.right, hw);
      const r1 = s1.p.clone().addScaledVector(s1.right, hw);
      const l1 = s1.p.clone().addScaledVector(s1.right, -hw);
      pushQuad(l0, r0, r1, l1);
      // Thick underside box backing for capsule stability
      const mid = s0.p.clone().add(s1.p).multiplyScalar(0.5);
      const up = mid.clone().normalize();
      const chord = s1.p.clone().sub(s0.p);
      const chordLen = chord.length();
      if (chordLen > 1e-4) {
        const fwd = sphereTangent(up, chord);
        const rise = chord.dot(up);
        const run = Math.max(1e-4, chord.dot(fwd));
        const slope = Math.atan2(rise, run);
        const sf = makeFrame(mid, fwd);
        const sk = b.kit(sf, 'lighthouse');
        sk.at(0, 0, 0, 0, -slope, 0).c.box(rampW + 0.08, 0.32, chordLen + 0.10, 0, -0.16, 0);
        // Visual grounded dressed-stone treads along the ascending slope (before reaching flat terrace!)
        if (i >= 1 && i < samples.length - 4) {
          sk.s.box(rampW - 0.10, 1.05, Math.max(0.32, run + 0.10), 0, -0.525, 0, i % 2 === 0 ? C.stoneLight : C.cobble, { noFooting: true });
          // Low stepped stone side curbs outside the walkway (x = ±(rampW/2 + 0.06))
          for (const side of [-1, 1] as const) {
            sk.s.box(0.20, 1.18, Math.max(0.34, run + 0.12), side * (rampW * 0.5 + 0.06), -0.42, 0, C.stoneBase, { noFooting: true });
            sk.s.box(0.24, 0.055, Math.max(0.36, run + 0.12), side * (rampW * 0.5 + 0.06), 0.18, 0, C.stoneLight, { noFooting: true });
          }
        }
      }
    }
    if (rampTris.length) b.structures.addWorldTriangles(rampTris);
  }

  // Timber headland cliff guardrail posts & hemp ropes wrapping ONLY the seaward cliff rim
  // (from south-west -0.32*PI around -X / -Z to behind cottage -1.48*PI — leaving eastern approach +Z 100% OPEN!)
  const railPosts = 9;
  const railR = 2.48;
  let prevX = 0, prevZ = 0, hasPrev = false;
  for (let i = 0; i < railPosts; i++) {
    const ang = -Math.PI * 0.32 - (i / (railPosts - 1)) * Math.PI * 1.16;
    const px = Math.sin(ang) * railR;
    const pz = Math.cos(ang) * railR;
    tk.s.cyl(0.062, 0.70, px, terraceTopY - 0.02, pz, C.pierPost, { seg: 6, noFooting: true });
    tk.s.cyl(0.072, 0.045, px, terraceTopY + 0.66, pz, C.pierPlankLight, { seg: 6, noFooting: true });
    if (hasPrev) {
      tk.s.cable(prevX, terraceTopY + 0.56, prevZ, px, terraceTopY + 0.56, pz, 0.09, 0.024, C.rope, 5);
    }
    prevX = px; prevZ = pz; hasPrev = true;
  }

  // Charming Lighthouse Overlook Brass Wind-Chime Post perched at the seaward-south cliff corner (well clear of walkway!)
  let overlookWindChime: Group;
  {
    const wc = tk.at(-1.88, terraceTopY, 1.48, 0.48);
    wc.s.cyl(0.052, 1.68, 0, 0, 0, C.pierPost, { seg: 6, rTop: 0.038, noFooting: true });
    wc.s.rod(0, 1.54, 0, 0, 1.74, 0.40, 0.024, C.iron, { seg: 4, noFooting: true });
    wc.s.rod(0, 1.32, 0.02, 0, 1.62, 0.24, 0.014, C.ironLight, { seg: 4, noFooting: true });
    wc.s.ball(0.045, 0, 1.70, 0, C.brass, { detail: 0, noFooting: true });
    overlookWindChime = createOverlookWindChime(ctx, f, wc.p(0, 1.72, 0.38), 96);
  }

  // Craggy coastal boulders framing the rocky cliff base around the seaward overhang
  const rockSpots: [number, number, number, number, number][] = [
    [-2.55, -0.65, 0.95, 0.85, 0.68],
    [-2.25, -0.78, -1.15, 0.95, 0.74],
    [-1.45, -0.72, -2.35, 0.88, 0.66],
    [-0.25, -0.82, -2.65, 1.05, 0.78],
    [-1.85, -0.58, 2.05, 0.76, 0.60],
    [1.15, -0.80, -2.40, 0.82, 0.62],
  ];
  for (let i = 0; i < rockSpots.length; i++) {
    const [rx, ry, rz, rad, sy] = rockSpots[i];
    k.s.ball(rad, rx, ry, rz, i % 2 === 0 ? C.stoneDark : C.stoneBase, {
      detail: 1,
      scale: [1.18, sy, 0.96],
      rot: [0.2 * i, i * 1.1, -0.15 * i],
      noFooting: true,
    });
  }

  // 2. Tapered Cream-Stone Lighthouse Tower (total height ~5.35 units)
  const tx = -0.35, tz = -0.15;
  // Octagonal masonry plinth + cornice collar
  k.s.cyl(1.12, 0.78, tx, -0.12, tz, C.stoneBase, { seg: 8, rTop: 1.02, noFooting: true });
  k.s.cyl(1.06, 0.11, tx, 0.64, tz, C.stoneLight, { seg: 8, noFooting: true });
  // Tapered cream-stone cylindrical shaft
  k.s.cyl(0.94, 3.12, tx, 0.72, tz, C.plasterCream, { seg: 14, rTop: 0.63, noFooting: true });
  // Smooth collision cylinder covering plinth + shaft
  k.c.cyl(1.14, 3.95, tx, 0.0, tz, '#fff', { seg: 10, rTop: 0.76 });

  // Subtle horizontal stone stringcourse masonry bands
  k.s.cyl(0.86, 0.08, tx, 1.78, tz, C.stoneLight, { seg: 14, rTop: 0.84, noFooting: true });
  k.s.cyl(0.75, 0.08, tx, 2.84, tz, C.stoneLight, { seg: 14, rTop: 0.73, noFooting: true });

  // Arched timber entrance door facing terrace (+Z) + warm threshold step
  const door = k.at(tx, 0.14, tz + 0.98, 0);
  door.s.box(0.68, 0.14, 0.36, 0, 0.04, 0.12, C.stoneLight, { noFooting: true });
  door.s.box(0.58, 0.86, 0.16, 0, 0.50, 0, C.stoneBase, { noFooting: true });
  door.s.cyl(0.29, 0.16, 0, 0.92, -0.08, C.stoneBase, { rot: [Math.PI / 2, 0, 0], seg: 10, noFooting: true });
  door.s.box(0.44, 0.78, 0.10, 0, 0.48, 0.05, C.pierWood, { noFooting: true });
  door.s.cyl(0.22, 0.10, 0, 0.86, 0.00, C.pierWood, { rot: [Math.PI / 2, 0, 0], seg: 10, noFooting: true });
  door.s.box(0.06, 0.06, 0.08, 0.13, 0.50, 0.10, C.brass, { noFooting: true });
  // Small glowing lantern beside door arch
  door.d.box(0.11, 0.16, 0.11, -0.38, 0.86, 0.12, C.amberCore, { glow: GLOW.lanterns, noFooting: true });
  addHalo(door.p(-0.38, 0.86, 0.14), 0.55, GLOW.lanterns);

  // Two recessed glowing vertical amber windows along the tapered tower shaft
  const winSpecs: [number, number, number][] = [
    [1.92, 0.82, 0.25],  // Mid-lower window facing harbor
    [3.02, 0.70, -0.85], // Upper window facing west-southwest sea
  ];
  for (const [wy, wr, wang] of winSpecs) {
    const wl = k.at(tx + Math.sin(wang) * wr, wy, tz + Math.cos(wang) * wr, wang);
    wl.s.box(0.32, 0.48, 0.12, 0, 0, 0, C.stoneDark, { noFooting: true });
    wl.s.box(0.38, 0.07, 0.18, 0, -0.25, 0.03, C.stoneLight, { noFooting: true });
    wl.d.box(0.21, 0.36, 0.06, 0, 0, 0.05, C.windowWarm, { glow: GLOW.windows, noFooting: true });
    wl.s.box(0.03, 0.36, 0.08, 0, 0, 0.06, C.iron, { noFooting: true });
  }

  // Cantilevered stone corbel flare + dark-iron gallery walkway & balustrade railing
  k.s.cyl(0.64, 0.28, tx, 3.68, tz, C.stoneLight, { seg: 14, rTop: 0.92, noFooting: true });
  k.s.cyl(0.95, 0.11, tx, 3.94, tz, C.stoneDark, { seg: 14, noFooting: true });
  // Gallery railing posts + top rail ring
  const galPosts = 12;
  const galR = 0.88;
  for (let i = 0; i < galPosts; i++) {
    const a0 = (i / galPosts) * Math.PI * 2;
    const a1 = ((i + 1) / galPosts) * Math.PI * 2;
    const x0 = tx + Math.cos(a0) * galR, z0 = tz + Math.sin(a0) * galR;
    const x1 = tx + Math.cos(a1) * galR, z1 = tz + Math.sin(a1) * galR;
    k.s.rod(x0, 4.04, z0, x0, 4.38, z0, 0.022, C.iron, { seg: 4, noFooting: true });
    k.s.rod(x0, 4.37, z0, x1, 4.37, z1, 0.024, C.iron, { seg: 4, noFooting: true });
    k.s.rod(x0, 4.21, z0, x1, 4.21, z1, 0.014, C.ironLight, { seg: 4, noFooting: true });
  }

  // Brass Lantern Chamber & Fresnel Glow Core
  k.s.cyl(0.60, 0.22, tx, 4.02, tz, C.iron, { seg: 12, noFooting: true });
  k.d.cyl(0.50, 0.66, tx, 4.22, tz, C.amberCore, { seg: 12, glow: GLOW.beacon, noFooting: true });
  // Brass lantern mullions
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const mx = tx + Math.cos(a) * 0.54, mz = tz + Math.sin(a) * 0.54;
    k.s.rod(mx, 4.20, mz, mx, 4.90, mz, 0.024, C.brass, { seg: 4, noFooting: true });
  }

  // Tarnished-brass / copper cupola roof, eaves collar & spire finial
  k.s.cyl(0.66, 0.09, tx, 4.86, tz, C.iron, { seg: 12, rTop: 0.62, noFooting: true });
  k.s.cone(0.62, 0.52, tx, 4.94, tz, C.roofBrass, { seg: 12 });
  k.s.ball(0.11, tx, 5.46, tz, C.brass, { detail: 1, noFooting: true });
  k.s.cyl(0.022, 0.34, tx, 5.52, tz, C.brass, { seg: 5, noFooting: true });

  const lanternWorldPos = k.p(tx, 4.54, tz);
  addHalo(lanternWorldPos, 2.05, GLOW.beacon);
  b.addPointLight(lanternWorldPos, C.beaconBeam, 1.65, 13.5);

  // 3. Cozy Lighthouse Keeper's Cottage tucked snugly against the tower base
  {
    const cot = k.at(tx + 1.48, 0.14, tz - 0.12, 0.14);
    const cw = 1.68, ch = 1.28, cd = 1.44;
    // Deep stone plinth foundation
    cot.s.box(cw + 0.12, 1.25, cd + 0.12, 0, -0.58, 0, C.stoneBase, { noFooting: true });
    // Cream plaster cottage body
    cot.s.box(cw, ch, cd, 0, ch / 2, 0, C.plasterCream, { noFooting: true });
    cot.c.box(cw + 0.08, ch + 0.1, cd + 0.08, 0, ch / 2, 0);
    // Warm terracotta pitched gable roof with timber eaves
    cot.s.gable(cw + 0.28, 0.74, cd + 0.28, 0, ch - 0.02, 0, C.roofTerracotta);
    cot.s.box(0.09, 0.08, cd + 0.32, 0, ch + 0.72, 0, C.roofTerracottaDark, { noFooting: true });
    // Brick chimney with clay pot
    cot.s.box(0.28, 0.72, 0.28, 0.42, ch + 0.38, -0.26, C.roofTerracottaDark, { noFooting: true });
    cot.s.cyl(0.09, 0.18, 0.42, ch + 0.72, -0.26, C.plasterPeach, { seg: 6, noFooting: true });
    // Cottage doorway facing terrace (+Z) + glowing amber windows
    cot.s.box(0.42, 0.76, 0.09, -0.32, 0.38, cd / 2 + 0.02, C.pierWood, { noFooting: true });
    cot.s.box(0.54, 0.08, 0.26, -0.32, 0.80, cd / 2 + 0.10, C.roofTerracottaDark, { noFooting: true });
    // Front warm window + wooden shutters
    cot.s.frame(0.46, 0.44, 0.07, 0.05, 0.36, 0.64, cd / 2 + 0.02, C.pierPost);
    cot.d.box(0.36, 0.34, 0.04, 0.36, 0.64, cd / 2 + 0.03, C.windowWarm, { glow: GLOW.windows, noFooting: true });
    cot.s.box(0.14, 0.42, 0.05, 0.10, 0.64, cd / 2 + 0.03, C.roofSlate, { noFooting: true });
    cot.s.box(0.14, 0.42, 0.05, 0.62, 0.64, cd / 2 + 0.03, C.roofSlate, { noFooting: true });
    // Harbor-side window (+X)
    cot.d.box(0.05, 0.34, 0.36, cw / 2 + 0.02, 0.66, 0.06, C.windowWarm, { glow: GLOW.windows, noFooting: true });
    cot.s.box(0.08, 0.06, 0.44, cw / 2 + 0.04, 0.46, 0.06, C.stoneLight, { noFooting: true });
    // Warm cottage porch lamp
    cot.d.box(0.11, 0.16, 0.11, -0.02, 0.90, cd / 2 + 0.12, C.amberCore, { glow: GLOW.lanterns, noFooting: true });
    const cotLampPos = cot.p(-0.02, 0.90, cd / 2 + 0.14);
    addHalo(cotLampPos, 0.72, GLOW.lanterns);
    b.addPointLight(cotLampPos, '#ffb652', 1.1, 6.2);
  }

  // Headland entrance streetlamp tucked cleanly to the south-west of the approach steps (zero lane obstruction!)
  {
    const lp = tk.at(-1.42, terraceTopY, 1.96, 0.45);
    lp.s.cyl(0.05, 1.85, 0, 0, 0, C.iron, { seg: 6, rTop: 0.035, noFooting: true });
    lp.s.rod(0, 1.80, 0, 0, 2.02, 0.36, 0.025, C.iron, { seg: 4, noFooting: true });
    lp.s.cone(0.15, 0.11, 0, 1.92, 0.36, C.iron, { seg: 6 });
    lp.d.cyl(0.10, 0.21, 0, 1.71, 0.36, C.amberCore, { seg: 6, glow: GLOW.lanterns, noFooting: true });
    const lpPos = lp.p(0, 1.82, 0.36);
    addHalo(lpPos, 0.78, GLOW.lanterns);
    b.addPointLight(lpPos, '#ffb652', 1.15, 6.5);
  }

  // 4. Interactive Brass Shutter Crank Pedestal (`b.interacts.lighthouse_shutter`) beside tower entrance
  // (placed neatly left of the straight approach lane so walking W+Shift straight up onto the terrace never snags!)
  const crankX = -0.68, crankZ = 1.48;
  tk.s.cyl(0.18, 0.14, crankX, terraceTopY - 0.02, crankZ, C.stoneDark, { seg: 8, noFooting: true });
  tk.s.cyl(0.08, 0.74, crankX, terraceTopY + 0.10, crankZ, C.iron, { seg: 8, rTop: 0.065, noFooting: true });
  tk.s.box(0.24, 0.18, 0.20, crankX, terraceTopY + 0.84, crankZ, C.brass, { noFooting: true });
  tk.c.cyl(0.20, 1.05, crankX, terraceTopY - 0.02, crankZ);

  // Dynamic rotating brass crank wheel + glowing hint gem
  const crankPivot = new Group();
  crankPivot.position.copy(tk.p(crankX, terraceTopY + 0.84, crankZ + 0.13));
  crankPivot.quaternion.copy(sphereOrientation(f.up, f.forward));
  ctx.dynamicGroup.add(crankPivot);
  const crankWheel = new Group();
  crankPivot.add(crankWheel);
  const crankPart = new Part(ctx, crankWheel, f, new Vector3(), 85);
  crankPart.kit.s.cyl(0.16, 0.04, 0, 0, -0.02, C.brass, { rot: [Math.PI / 2, 0, 0], seg: 10, noFooting: true });
  crankPart.kit.s.rod(0, -0.15, 0.02, 0, 0.15, 0.02, 0.018, C.iron, { seg: 4, noFooting: true });
  crankPart.kit.s.rod(-0.15, 0, 0.02, 0.15, 0, 0.02, 0.018, C.iron, { seg: 4, noFooting: true });
  crankPart.kit.s.cyl(0.024, 0.12, 0.14, 0, 0.02, C.pierWood, { rot: [Math.PI / 2, 0, 0], seg: 5, noFooting: true });
  crankPart.kit.d.ball(0.045, 0, 0, 0.05, C.amberCore, { glow: GLOW.hint, detail: 0 });
  crankPart.mount();

  // 5. Dynamic Lantern Shutters + Rotating Volumetric Golden Beacon Beam
  const beaconPivot = new Group();
  beaconPivot.name = 'LighthouseBeaconPivot';
  beaconPivot.position.copy(lanternWorldPos);
  beaconPivot.quaternion.copy(sphereOrientation(f.up, f.forward));
  ctx.dynamicGroup.add(beaconPivot);

  // Rotating beam rig inside beaconPivot
  const beamRotor = new Group();
  beaconPivot.add(beamRotor);
  const { group: beamGroup, material: beamMat } = createVolumetricBeaconBeams();
  beamRotor.add(beamGroup);

  // Four dynamic curved dark-iron/brass shutter panels around the lantern glass
  const shutterLeaves: Group[] = [];
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + Math.PI / 8;
    const hinge = new Group();
    hinge.position.set(Math.cos(ang) * 0.56, 0, Math.sin(ang) * 0.56);
    hinge.rotation.y = -ang;
    beaconPivot.add(hinge);
    const leafPart = new Part(ctx, hinge, f, new Vector3(), 90 + i);
    leafPart.kit.s.box(0.04, 0.62, 0.44, 0.02, 0, 0.20, shade(C.iron, 0.08), { noFooting: true });
    leafPart.kit.s.box(0.05, 0.05, 0.46, 0.02, 0.28, 0.20, C.brass, { noFooting: true });
    leafPart.kit.s.box(0.05, 0.05, 0.46, 0.02, -0.28, 0.20, C.brass, { noFooting: true });
    leafPart.mount();
    shutterLeaves.push(hinge);
  }

  let beaconOpen = false;
  let openBlend = 0;
  // Initial angle fans one warm golden cone WNW toward the Ringed Ocean Moon in overview & the opposing cone across the harbor bay!
  let beamAngle = 0.22;

  b.onBeaconOpen(open => {
    beaconOpen = open;
  });

  // Initialize glow immediately so first frame looks warm even before opening
  mats.setGlow(GLOW.beacon, [1.5, 1.24, 0.66], 0.72);

  b.onUpdate((time, dt) => {
    const target = beaconOpen ? 1 : 0;
    openBlend += (target - openBlend) * Math.min(1, dt * 2.6);
    if (Math.abs(target - openBlend) < 0.002) openBlend = target;

    // Rotate golden volumetric beam steadily across the twilight sky & harbor bay
    beamAngle += dt * (0.18 + 0.16 * openBlend);
    beamRotor.rotation.y = beamAngle;

    // Swing shutters from veiled (0) to wide-open (folded neatly to the side)
    for (let i = 0; i < 4; i++) {
      const baseAng = -((i / 4) * Math.PI * 2 + Math.PI / 8);
      shutterLeaves[i].rotation.y = baseAng - openBlend * 1.18;
      shutterLeaves[i].scale.y = 1 - openBlend * 0.55;
    }

    // Turn hand-crank wheel visibly when opened & sway overlook brass wind-chime in the sea breeze
    crankWheel.rotation.z = openBlend * Math.PI * 1.5;
    const chimeAmp = 0.09 + 0.11 * openBlend;
    const chimeFreq = 1.75 + 0.65 * openBlend;
    overlookWindChime.rotation.z = Math.sin(time * chimeFreq) * chimeAmp;
    overlookWindChime.rotation.x = Math.cos(time * (chimeFreq * 0.82) + 0.6) * (chimeAmp * 0.65);

    // Shuttered = soft ~8.0u golden fan (visible in orbital overview!), opened = radiant ~13.0u sweeping beacon!
    const pulse = 0.94 + 0.06 * Math.sin(time * 2.2);
    beamMat.uniforms.uOpacity.value = (0.42 + 0.42 * openBlend) * pulse;
    beamMat.uniforms.uTime.value = time;
    const widthScale = 0.72 + 0.34 * openBlend;
    const reachScale = 0.64 + 0.40 * openBlend; // 12.6 * 0.64 ≈ 8.1u closed -> 12.6 * 1.04 ≈ 13.1u open!
    beamGroup.scale.set(widthScale, widthScale, reachScale);

    const glowLevel = (0.68 + 0.98 * openBlend) * pulse;
    mats.setGlow(GLOW.beacon, [1.54, 1.28, 0.70], glowLevel);
  });

  // 6. Exact Walkable Anchors (flush with bent stone terrace top y = terraceTopY)
  b.interacts.lighthouse_shutter = tk.anchor(crankX + 0.56, terraceTopY, crankZ + 0.40, -0.75, -0.65);
  b.npcs.lightkeeper = tk.anchor(tx + 1.42, terraceTopY, tz + 1.28, -0.35, 0.92);
}
