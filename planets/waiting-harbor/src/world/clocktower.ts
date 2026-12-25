import { Group, Vector3 } from 'three';
import { dir } from '../chapter/data';
import { sphereOrientation } from '../sphere';
import { type Ctx, Part } from './context';
import { addHalo } from './halos';
import { C } from './palette';
import { GLOW } from './materials';
import { shade } from './kit';

/** Create a delicate hanging animated brass harbor wind-chime mounted in `ctx.dynamicGroup`. */
function createBrassWindChime(
  ctx: Ctx,
  f: ReturnType<Ctx['b']['place']>,
  worldPos: Vector3,
  seed: number,
  scale = 1,
): Group {
  const pivot = new Group();
  pivot.position.copy(worldPos);
  pivot.quaternion.copy(sphereOrientation(f.up, f.forward));
  ctx.dynamicGroup.add(pivot);

  const swayGroup = new Group();
  pivot.add(swayGroup);

  const part = new Part(ctx, swayGroup, f, new Vector3(), seed);
  const ck = part.kit;
  const s = scale;
  // Iron suspension cord + ornate brass crown ring
  ck.s.rod(0, 0, 0, 0, -0.10 * s, 0, 0.008 * s, C.iron, { seg: 4, noFooting: true });
  ck.s.cyl(0.088 * s, 0.022 * s, 0, -0.12 * s, 0, C.brass, { seg: 10, noFooting: true });
  // 5 staggered gleaming brass chime tubes hanging around the crown ring
  const tubeLens = [0.26, 0.32, 0.37, 0.30, 0.24];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const tx = Math.cos(a) * 0.068 * s;
    const tz = Math.sin(a) * 0.068 * s;
    const len = tubeLens[i] * s;
    ck.s.rod(tx, -0.12 * s, tz, tx, -0.17 * s, tz, 0.005 * s, C.rope, { seg: 3, noFooting: true });
    ck.s.cyl(0.013 * s, len, tx, -0.17 * s - len, tz, i % 2 === 0 ? C.brass : C.roofBrass, { seg: 6, noFooting: true });
  }
  // Central wooden striker bead + rust/parchment wind-catcher pennant tag
  ck.s.rod(0, -0.12 * s, 0, 0, -0.58 * s, 0, 0.006 * s, C.rope, { seg: 3, noFooting: true });
  ck.s.cyl(0.036 * s, 0.020 * s, 0, -0.34 * s, 0, C.pierPlankLight, { seg: 8, noFooting: true });
  ck.s.box(0.075 * s, 0.14 * s, 0.012 * s, 0, -0.64 * s, 0, C.scarfRust, { noFooting: true });
  ck.s.box(0.052 * s, 0.095 * s, 0.015 * s, 0, -0.64 * s, 0, C.paper, { noFooting: true });
  part.mount();
  return swayGroup;
}

/** Add a charming carved wooden & iron viewing bench inside the clocktower summit plaza. */
function plazaBench(k: ReturnType<Ctx['b']['kit']>, x: number, y: number, z: number, yaw: number): void {
  const b = k.at(x, y, z, yaw);
  // Horizontal seat plank
  b.s.box(1.18, 0.06, 0.38, 0, 0.36, 0, C.pierWood, { noFooting: true });
  // Vertical slightly-reclined timber backrest slats (height 0.13, depth 0.05!)
  b.s.box(1.18, 0.13, 0.05, 0, 0.68, -0.19, C.pierPlankLight, { rot: [-0.20, 0, 0], noFooting: true });
  b.s.box(1.18, 0.12, 0.05, 0, 0.52, -0.16, C.pierWood, { rot: [-0.20, 0, 0], noFooting: true });
  for (const sx of [-0.46, 0.46]) {
    b.s.box(0.07, 0.36, 0.34, sx, 0.18, 0, C.iron, { noFooting: true });
    b.s.box(0.055, 0.42, 0.055, sx, 0.56, -0.17, C.iron, { rot: [-0.20, 0, 0], noFooting: true });
  }
  b.c.box(1.20, 0.74, 0.44, 0, 0.37, -0.02);
}

/** Add a summit wrought-iron corner lamp. */
function summitLamp(ctx: Ctx, k: ReturnType<Ctx['b']['kit']>, x: number, y: number, z: number, addLight = true): void {
  const l = k.at(x, y, z);
  l.s.cyl(0.09, 0.20, 0, 0, 0, C.iron, { seg: 8, noFooting: true });
  l.s.cyl(0.045, 1.78, 0, 0.18, 0, C.iron, { seg: 6, rTop: 0.032, noFooting: true });
  l.s.cone(0.16, 0.12, 0, 2.18, 0, C.iron, { seg: 6 });
  l.d.cyl(0.11, 0.24, 0, 1.94, 0, C.amberCore, { seg: 6, rTop: 0.13, glow: GLOW.lanterns, noFooting: true });
  l.s.cyl(0.10, 0.05, 0, 1.90, 0, C.iron, { seg: 6, noFooting: true });
  const pos = l.p(0, 2.06, 0);
  addHalo(pos, 0.82, GLOW.lanterns);
  if (addLight) ctx.b.addPointLight(pos, '#ffb952', 1.15, 6.8);
}

/** Summit Astronomical Brass Clocktower, Circular Stone Terrace, Hexagonal Pavilion & 3 Wind Vanes. */
export function buildClocktower(ctx: Ctx): void {
  const { b, ground, mats } = ctx;
  const centerDir = dir(36.0, 6.0);
  // Facing South (bearing 180°): +Z = South (down grand stairway toward harbor town), -X = West, +X = East!
  const f = b.place(36.0, 6.0, 180);
  const k = b.kit(f, 'clocktower');
  ground.clear(centerDir, 4.9);

  // 1. Circular Dressed-Stone Summit Plaza Terrace & Low Stone Parapet Ring
  ground.disc(centerDir, 4.2, 4.2, C.cobble, { style: { rough: 0.25, halo: 0.35, group: 'clocktower', layer: 1 } });
  // Deep circular masonry terrace base extending 1.0 unit below ground so ZERO floating rim edges
  k.s.cyl(3.85, 1.12, 0, -1.0, 0, C.stoneBase, { seg: 20, noFooting: true });
  k.s.cyl(3.92, 0.10, 0, 0.08, 0, C.stoneLight, { seg: 20, noFooting: true });
  k.c.cyl(3.90, 0.24, 0, -0.06, 0, '#fff', { seg: 18 });

  // Grand south entrance stone apron + continuous smooth sloped ramp collider bridging seamlessly
  // from lat 21.0..22.4 (z = 5.32, y = -0.82) right onto the flat summit plaza (z = 3.92 -> 1.60, lat 31.4)
  // with ZERO vertical step snag!
  {
    const rampW = 2.66;
    const zTop = 3.92;
    const yTop = 0.18;
    const zBot = 5.32;
    const yBot = -0.82;
    const dz = zBot - zTop;
    const dy = yTop - yBot;
    const rampLen = Math.hypot(dz, dy);
    const rampPitch = Math.atan2(dy, dz); // +pitch lifts -Z (north toward summit) and lowers +Z (south toward stairs)

    // Continuous smooth inclined ramp collider (real spherical slope ~22°, zero lip at bottom or top!)
    const rampKit = k.at(0, (yTop + yBot) * 0.5, (zTop + zBot) * 0.5, 0, rampPitch, 0);
    rampKit.c.box(rampW, 0.34, rampLen + 0.18, 0, -0.17, 0);
    // Flush flat summit plaza bridge slab overlapping cleanly from rim (z = 3.94) to lat 31.4 (z = 1.60)
    k.c.box(rampW, 0.28, 2.38, 0, yTop - 0.14, 2.77);

    // 6 grounded dressed-stone visual steps descending cleanly beneath the ramp collider + flanking cheek curbs
    const visualSteps = 6;
    for (let s = 0; s < visualSteps; s++) {
      const t = (s + 0.5) / visualSteps;
      const sz = zTop + t * (dz - 0.06);
      const sy = yTop - t * (dy - 0.04);
      const stepDepth = dz / visualSteps + 0.10;
      k.s.box(2.58, 1.08, stepDepth, 0, sy - 0.54, sz, s % 2 === 0 ? C.stoneLight : C.cobble, { noFooting: true });
      // Subtle bright step nosing lip for crisp storybook readability
      k.s.box(2.60, 0.05, 0.07, 0, sy - 0.02, sz + stepDepth * 0.45, shade(C.stoneLight, 0.06), { noFooting: true });
      // Low dressed-stone side curbs strictly OUTSIDE the 2.66u walkway (x = ±1.46)
      for (const side of [-1, 1] as const) {
        k.s.box(0.24, 1.24, stepDepth + 0.04, side * 1.46, sy - 0.44, sz, C.stoneBase, { noFooting: true });
        k.s.box(0.28, 0.06, stepDepth + 0.06, side * 1.46, sy + 0.20, sz, C.stoneLight, { noFooting: true });
      }
    }
  }

  // Segmented low stone parapet around circular plaza (generous >= 2.8u front opening at +Z, west path at -X)
  const parapetSegs = 18;
  const paraR = 3.68;
  for (let i = 0; i < parapetSegs; i++) {
    const a = (i / parapetSegs) * Math.PI * 2;
    const x = Math.sin(a) * paraR;
    const z = Math.cos(a) * paraR;
    // Leave wide >= 2.8u opening facing South (+Z -> a near 0 / 2PI) for grand stairs
    if (z > 2.45 && Math.abs(x) < 2.02) continue;
    // Leave narrow path opening on far west-south flank
    if (x < -2.95 && z > 0.6 && z < 2.2) continue;
    const p = k.at(x, 0.16, z, a);
    p.s.box(1.18, 0.46, 0.26, 0, 0.23, 0, i % 2 === 0 ? C.stoneBase : C.stoneLight, { noFooting: true });
    p.s.box(1.24, 0.09, 0.34, 0, 0.48, 0, C.stoneLight, { noFooting: true });
    p.c.box(1.20, 0.55, 0.32, 0, 0.28, 0);
  }
  // Twin stone gateway piers framing the widened south stairway entrance (2.88u clear opening!)
  for (const sx of [-1.68, 1.68]) {
    k.s.box(0.46, 0.78, 0.46, sx, 0.52, 3.38, C.stoneLight, { noFooting: true });
    k.s.box(0.54, 0.10, 0.54, sx, 0.92, 3.38, C.cobble, { noFooting: true });
    k.c.box(0.48, 0.92, 0.48, sx, 0.52, 3.38);
  }

  // Three wooden viewing benches & warm wrought-iron summit corner lamps (clear of the wide south entrance!)
  plazaBench(k, -2.08, 0.16, 2.38, -0.52);
  plazaBench(k, 2.14, 0.16, 2.32, 0.55);
  plazaBench(k, 2.85, 0.16, 0.35, 1.45);

  summitLamp(ctx, k, -1.68, 0.96, 3.38, true);
  summitLamp(ctx, k, 1.68, 0.96, 3.38, true);
  summitLamp(ctx, k, -3.12, 0.16, 1.38, false);

  // 2. Charming Hexagonal Wooden Pavilion on the west side of the plaza (-X) with Hanging Brass Wind-Chimes!
  const windChimes: Group[] = [];
  {
    const pv = k.at(-2.15, 0.16, 0.55, 0.25);
    pv.s.cyl(0.84, 0.14, 0, 0, 0, C.stoneLight, { seg: 6, noFooting: true });
    pv.s.cyl(0.72, 0.56, 0, 0.14, 0, C.pierWood, { seg: 6, noFooting: true });
    pv.c.cyl(0.80, 1.65, 0, 0, 0, '#fff', { seg: 6 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      pv.s.cyl(0.048, 1.46, Math.cos(a) * 0.66, 0.14, Math.sin(a) * 0.66, C.pierPost, { seg: 5, noFooting: true });
    }
    // Refined hanging warm brass lantern suspended beneath the pavilion apex
    pv.s.rod(0, 1.56, 0, 0, 1.32, 0, 0.014, C.iron, { seg: 4, noFooting: true });
    pv.s.cone(0.16, 0.10, 0, 1.24, 0, C.iron, { seg: 6 });
    pv.d.cyl(0.11, 0.22, 0, 1.02, 0, C.amberCore, { seg: 6, rTop: 0.13, glow: GLOW.harbor, noFooting: true });
    pv.s.cyl(0.10, 0.04, 0, 0.98, 0, C.iron, { seg: 6, noFooting: true });
    addHalo(pv.p(0, 1.12, 0), 0.72, GLOW.harbor);
    // Hexagonal terracotta shingle roof + brass spire finial
    pv.s.cone(0.96, 0.68, 0, 1.56, 0, C.roofTerracotta, { seg: 6 });
    pv.s.cyl(0.032, 0.26, 0, 2.22, 0, C.brass, { seg: 5, noFooting: true });
    // Two charming gleaming brass harbor wind-chimes hanging beneath the pavilion eaves facing the plaza!
    windChimes.push(
      createBrassWindChime(ctx, f, pv.p(0.76, 1.56, 0.28), 140, 1.0),
      createBrassWindChime(ctx, f, pv.p(0.32, 1.56, 0.74), 141, 0.92),
    );
  }

  // 3. Three Tall Spinning Brass Wind-Vane Anemometer Masts (west-north flank, matching concept-overview.jpg!)
  const vaneSpecs: [number, number, number, number][] = [
    [-2.75, -1.25, 2.65, 0.25],
    [-2.05, -2.25, 3.15, -0.35],
    [-3.15, -0.25, 2.28, 0.65],
  ];
  const vaneRotors: { group: Group; phase: number; speedMul: number }[] = [];
  for (let i = 0; i < vaneSpecs.length; i++) {
    const [vx, vz, vh, vyaw] = vaneSpecs[i];
    k.s.cyl(0.11, 0.18, vx, 0.16, vz, C.stoneDark, { seg: 6, noFooting: true });
    k.s.taper(vx, 0.30, vz, vx, 0.30 + vh, vz, 0.048, 0.026, C.iron, { seg: 6, noFooting: true });
    k.s.box(0.04, 0.10, 0.42, vx, 0.30 + vh - 0.06, vz, C.brass, { rot: [0, vyaw, 0], noFooting: true });
    k.c.cyl(0.12, 1.6, vx, 0.16, vz);

    // Dynamic 3-blade brass wind-vane rotor in ctx.dynamicGroup
    const rotorHub = new Group();
    rotorHub.position.copy(k.p(vx, 0.30 + vh, vz));
    rotorHub.quaternion.copy(sphereOrientation(f.up, f.forward));
    ctx.dynamicGroup.add(rotorHub);

    const rotorSpin = new Group();
    rotorSpin.rotation.y = vyaw;
    rotorHub.add(rotorSpin);
    const bladeSpin = new Group();
    bladeSpin.position.set(0, 0, 0.18);
    rotorSpin.add(bladeSpin);

    const vp = new Part(ctx, bladeSpin, f, new Vector3(), 110 + i);
    vp.kit.s.cyl(0.065, 0.08, 0, 0, -0.04, C.brass, { rot: [Math.PI / 2, 0, 0], seg: 8, noFooting: true });
    for (let bIdx = 0; bIdx < 3; bIdx++) {
      const ba = (bIdx / 3) * Math.PI * 2;
      const bl = vp.kit.at(0, 0, 0, 0, 0, ba);
      bl.s.rod(0, 0, 0, 0, 0.46, 0, 0.016, C.ironLight, { seg: 4, noFooting: true });
      bl.s.box(0.14, 0.24, 0.022, 0.04, 0.34, 0.01, C.brass, { rot: [0, 0.25, 0], noFooting: true });
    }
    vp.mount();
    vaneRotors.push({ group: bladeSpin, phase: i * 1.7, speedMul: 0.9 + i * 0.16 });
  }

  // 4. Grand Astronomical Brass Clocktower (center-north of plaza, total height ~5.75 units!)
  const cx = 0.28, cz = -0.95;
  // Deep dressed-stone square plinth
  k.s.box(2.38, 1.25, 2.38, cx, -0.10, cz, C.stoneBase, { noFooting: true });
  k.s.box(2.48, 0.12, 2.48, cx, 0.56, cz, C.stoneLight, { noFooting: true });

  // Tier 1 shaft (ochre/cream plaster + dark-stone corner pilasters)
  k.s.box(2.04, 2.05, 2.04, cx, 1.60, cz, C.plasterOchre, { noFooting: true });
  // Tier 2 clock belfry chamber (slightly stepped inward, cream stone)
  k.s.box(2.18, 0.14, 2.18, cx, 2.66, cz, C.stoneLight, { noFooting: true });
  k.s.box(1.88, 1.78, 1.88, cx, 3.60, cz, C.plasterCream, { noFooting: true });
  k.s.box(2.06, 0.16, 2.06, cx, 4.52, cz, C.stoneLight, { noFooting: true });
  // Smooth tower collider
  k.c.box(2.42, 4.65, 2.42, cx, 2.32, cz);

  // Corner pilasters & ornamental brass gear-scroll buttresses at base
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      k.s.box(0.24, 2.10, 0.24, cx + sx * 0.98, 1.62, cz + sz * 0.98, C.stoneBase, { noFooting: true });
      k.s.box(0.20, 1.82, 0.20, cx + sx * 0.90, 3.60, cz + sz * 0.90, C.stoneLight, { noFooting: true });
      // Brass corner finial orbs at belfry cornice
      k.s.ball(0.11, cx + sx * 0.96, 4.68, cz + sz * 0.96, C.brass, { detail: 0, noFooting: true });
    }
  }
  // Ornate brass gear-wheel emblem beside lower east/west walls (matching concept-overview.jpg!)
  k.s.cyl(0.36, 0.10, cx + 1.10, 0.95, cz + 0.12, C.brass, { rot: [0, 0, Math.PI / 2], seg: 10, noFooting: true });
  k.s.cyl(0.22, 0.12, cx + 1.11, 0.95, cz + 0.12, C.iron, { rot: [0, 0, Math.PI / 2], seg: 8, noFooting: true });

  // Arched timber-and-brass entrance doorway (+Z facing plaza & harbor)
  const arch = k.at(cx, 0.16, cz + 1.06, 0);
  arch.s.box(1.26, 0.14, 0.48, 0, 0.06, 0.16, C.stoneLight, { noFooting: true });
  arch.s.box(0.96, 1.18, 0.24, 0, 0.68, 0, C.stoneBase, { noFooting: true });
  arch.s.cyl(0.48, 0.24, 0, 1.24, -0.12, C.stoneBase, { rot: [Math.PI / 2, 0, 0], seg: 12, noFooting: true });
  arch.s.box(0.72, 1.04, 0.12, 0, 0.62, 0.07, C.pierWood, { noFooting: true });
  arch.s.box(0.04, 1.04, 0.14, 0, 0.62, 0.08, C.pierPost, { noFooting: true });
  // Glowing golden arched fanlight transom above doorway
  arch.d.cyl(0.36, 0.10, 0, 1.20, 0.03, C.windowWarm, { rot: [Math.PI / 2, 0, 0], seg: 10, glow: GLOW.windows, noFooting: true });
  // Brass door handles
  arch.s.ball(0.045, -0.10, 0.62, 0.15, C.brass, { detail: 0, noFooting: true });
  arch.s.ball(0.045, 0.10, 0.62, 0.15, C.brass, { detail: 0, noFooting: true });

  // Copper-teal octagonal dome cupola, golden ribs & rotating astronomical weathervane finial
  k.s.cyl(0.86, 0.34, cx, 4.60, cz, C.roofCopper, { seg: 8, rTop: 0.72, noFooting: true });
  k.s.cone(0.76, 0.78, cx, 4.92, cz, shade(C.roofCopper, -0.06), { seg: 8 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    k.s.rod(
      cx + Math.cos(a) * 0.74, 4.92, cz + Math.sin(a) * 0.74,
      cx, 5.70, cz,
      0.022, C.brass, { seg: 4, noFooting: true },
    );
  }
  k.s.cyl(0.035, 0.56, cx, 5.66, cz, C.brass, { seg: 6, noFooting: true });
  k.s.ball(0.11, cx, 5.74, cz, C.brass, { detail: 1, noFooting: true });

  // Dynamic weathervane arrow at very top of cupola
  const weathervanePivot = new Group();
  weathervanePivot.position.copy(k.p(cx, 6.14, cz));
  weathervanePivot.quaternion.copy(sphereOrientation(f.up, f.forward));
  ctx.dynamicGroup.add(weathervanePivot);
  const wvSpin = new Group();
  weathervanePivot.add(wvSpin);
  const wvPart = new Part(ctx, wvSpin, f, new Vector3(), 118);
  wvPart.kit.s.rod(0, 0, -0.44, 0, 0, 0.44, 0.02, C.brass, { seg: 4, noFooting: true });
  wvPart.kit.s.cone(0.08, 0.18, 0, 0, 0.46, C.brass, { rot: [Math.PI / 2, 0, 0], seg: 4 });
  wvPart.kit.s.box(0.025, 0.18, 0.22, 0, 0, -0.36, C.brass, { noFooting: true });
  wvPart.mount();

  // 5. Four Luminous Golden Astronomical Clock Dials (+Z, -Z, +X, -X) with Dynamic 3D Brass Hands!
  const dialY = 3.60;
  const dialFaces: { ox: number; oz: number; yaw: number }[] = [
    { ox: 0, oz: 0.96, yaw: 0 },
    { ox: 0, oz: -0.96, yaw: Math.PI },
    { ox: 0.96, oz: 0, yaw: Math.PI / 2 },
    { ox: -0.96, oz: 0, yaw: -Math.PI / 2 },
  ];

  const hourHands: Group[] = [];
  const minuteHands: Group[] = [];

  for (let i = 0; i < dialFaces.length; i++) {
    const df = dialFaces[i];
    const dl = k.at(cx + df.ox, dialY, cz + df.oz, df.yaw);
    // Ornate circular brass bezel + luminous golden clock face
    dl.s.cyl(0.66, 0.10, 0, 0, -0.02, C.brass, { rot: [Math.PI / 2, 0, 0], seg: 16, noFooting: true });
    dl.d.cyl(0.56, 0.06, 0, 0, 0.03, C.amberCore, { rot: [Math.PI / 2, 0, 0], seg: 16, glow: GLOW.clockface, noFooting: true });
    // 12 crisp radial dark-iron hour tick marks
    for (let t = 0; t < 12; t++) {
      const ta = (t / 12) * Math.PI * 2;
      const major = t % 3 === 0;
      dl.s.box(major ? 0.045 : 0.025, major ? 0.12 : 0.08, 0.04, Math.sin(ta) * 0.45, Math.cos(ta) * 0.45, 0.08, C.iron, {
        rot: [0, 0, -ta],
        noFooting: true,
      });
    }

    // Dynamic 3D Brass Clock Hands (hour + minute) mounted in ctx.dynamicGroup
    const dialPivot = new Group();
    dialPivot.position.copy(dl.p(0, 0, 0.10));
    dialPivot.quaternion.copy(sphereOrientation(f.up, f.forward));
    ctx.dynamicGroup.add(dialPivot);

    const faceOrient = new Group();
    faceOrient.rotation.y = df.yaw;
    dialPivot.add(faceOrient);

    const hourPivot = new Group();
    const minPivot = new Group();
    minPivot.position.z = 0.025;
    faceOrient.add(hourPivot, minPivot);

    const hp = new Part(ctx, hourPivot, f, new Vector3(), 120 + i * 2);
    hp.kit.s.box(0.055, 0.30, 0.024, 0, 0.13, 0, C.iron, { noFooting: true });
    hp.kit.s.ball(0.055, 0, 0, 0.01, C.brass, { detail: 0, noFooting: true });
    hp.mount();

    const mp = new Part(ctx, minPivot, f, new Vector3(), 121 + i * 2);
    mp.kit.s.box(0.038, 0.44, 0.022, 0, 0.20, 0, C.iron, { noFooting: true });
    mp.kit.s.cone(0.052, 0.09, 0, 0.41, 0, C.brass, { seg: 4 });
    mp.mount();

    hourHands.push(hourPivot);
    minuteHands.push(minPivot);
  }

  // Warm halos & point lights for clock dials (front + side so summit glows like concept-overview.jpg!)
  addHalo(k.p(cx, dialY, cz + 1.08), 1.45, GLOW.clockface);
  addHalo(k.p(cx - 1.08, dialY, cz), 1.15, GLOW.clockface);
  b.addPointLight(k.p(cx, dialY, cz + 1.25), '#ffd26e', 1.4, 10.5);

  // 6. Interactive Brass Brake Lever Console (`b.interacts.clock_brake`) right in front of entrance
  const levX = cx, levZ = cz + 2.02;
  k.s.box(0.42, 0.14, 0.34, levX, 0.22, levZ, C.stoneDark, { noFooting: true });
  k.s.box(0.28, 0.56, 0.22, levX, 0.54, levZ, C.iron, { noFooting: true });
  k.s.box(0.32, 0.10, 0.26, levX, 0.84, levZ, C.brass, { noFooting: true });
  k.c.box(0.44, 0.88, 0.36, levX, 0.44, levZ);

  // Dynamic pivoting brass brake lever arm
  const leverPivot = new Group();
  leverPivot.position.copy(k.p(levX, 0.88, levZ));
  leverPivot.quaternion.copy(sphereOrientation(f.up, f.forward));
  ctx.dynamicGroup.add(leverPivot);
  const leverArm = new Group();
  leverPivot.add(leverArm);
  const leverPart = new Part(ctx, leverArm, f, new Vector3(), 135);
  leverPart.kit.s.rod(0, 0, 0, 0, 0.50, 0, 0.026, C.brass, { seg: 6, noFooting: true });
  leverPart.kit.s.ball(0.075, 0, 0.52, 0, C.scarfRust, { detail: 1, noFooting: true });
  leverPart.kit.d.ball(0.052, 0, 0.52, 0.06, C.amberCore, { glow: GLOW.hint, detail: 0 });
  leverPart.mount();

  // 7. Dynamic Hooks & Animation
  let clockFreed = false;
  let freedBlend = 0;
  let clockMinAngle = -0.35; // Starts near "five minutes before the hour"
  let clockHourAngle = -0.95;
  let chimeFlash = 0;

  b.onClockFreed(freed => {
    if (freed && !clockFreed) chimeFlash = 1.0;
    clockFreed = freed;
  });

  mats.setGlow(GLOW.clockface, [1.38, 1.14, 0.62], 0.54);

  b.onUpdate((time, dt) => {
    const target = clockFreed ? 1 : 0;
    freedBlend += (target - freedBlend) * Math.min(1, dt * 3.0);
    if (Math.abs(target - freedBlend) < 0.002) freedBlend = target;
    if (chimeFlash > 0) chimeFlash = Math.max(0, chimeFlash - dt * 0.7);

    // Pull brass brake lever from locked-back (-0.52 rad) to released-forward (+0.52 rad)
    leverArm.rotation.x = -0.52 + freedBlend * 1.04;

    // Clock hands: stutter backwards slightly ("拨回五分钟") while stalled, tick smoothly forward once freed!
    if (clockFreed) {
      clockMinAngle -= dt * 0.65;
      clockHourAngle -= dt * 0.055;
    } else {
      // Subtle stalled back-tick shudder loop
      const cycle = (time * 0.45) % 1;
      const backStep = cycle < 0.72 ? -cycle * 0.14 : -(0.72 * 0.14) * (1 - (cycle - 0.72) / 0.28);
      clockMinAngle = 0.52 + backStep;
      clockHourAngle = -0.82;
    }
    for (let i = 0; i < hourHands.length; i++) {
      hourHands[i].rotation.z = clockHourAngle;
      minuteHands[i].rotation.z = clockMinAngle;
    }

    // Wind-vane rotors spin lazily before clock_freed and whirl joyfully after!
    const vaneSpeed = 0.42 + 3.45 * freedBlend;
    for (const vr of vaneRotors) {
      vr.group.rotation.z += dt * vaneSpeed * vr.speedMul;
    }

    // Summit weathervane & pergola brass wind-chimes dance softly in the evening breeze
    wvSpin.rotation.y = Math.sin(time * (0.45 + 0.45 * freedBlend)) * (0.28 + 0.22 * freedBlend) + 0.4;
    for (let i = 0; i < windChimes.length; i++) {
      const chimeAmp = 0.08 + 0.12 * freedBlend;
      const chimeFreq = 1.65 + 0.85 * freedBlend;
      windChimes[i].rotation.z = Math.sin(time * chimeFreq + i * 1.4) * chimeAmp;
      windChimes[i].rotation.x = Math.cos(time * (chimeFreq * 0.78) + i * 0.9) * (chimeAmp * 0.65);
    }

    // Luminous golden clock dial glow + celebratory chime flare
    const pulse = 0.94 + 0.06 * Math.sin(time * 2.5);
    const level = (0.54 + 0.74 * freedBlend) * pulse + chimeFlash * 0.65;
    mats.setGlow(GLOW.clockface, [1.42, 1.18, 0.64], level);
  });

  // 8. Exact Walkable Anchors (flush with circular terrace top y = 0.18)
  b.interacts.clock_brake = k.anchor(levX, 0.18, levZ + 0.68, 0, -1);
  b.npcs.clockmaker = k.anchor(cx + 1.25, 0.18, cz + 1.95, -0.45, 0.88);
}
