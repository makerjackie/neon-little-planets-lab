import { Group, Vector3 } from 'three';
import { dir, INTERACT_HINTS, SEA_RADIUS } from '../chapter/data';
import { sphereOrientation } from '../sphere';
import { Part, type Ctx, type Kit } from './context';
import { addHalo } from './halos';
import { C, FLOWERS, PINES } from './palette';
import { GLOW } from './materials';
import { shade, type ColorLike } from './kit';
import { scatterDisc, scatterPlanet } from './scatter';
import { terrainHeight } from './terrain';

/** Sculpted multi-tiered low-poly coastal pine (4 overlapping flared bough tiers matching concept art!). */
function coastalPine(k: Kit, scale = 1, variant = 0): void {
  const s = scale;
  const dark = PINES[0];
  const mid = variant % 2 === 0 ? PINES[1] : shade(PINES[1], -0.05);
  const light = PINES[2];

  // Grounded tapered cedar-brown trunk extending slightly below ground
  k.s.cyl(0.12 * s, 0.95 * s, 0, -0.18 * s, 0, C.trunk, { seg: 6, rTop: 0.065 * s, noFooting: true });
  // Compact trunk collider so players never walk through solid trunks or get snagged by leaves
  k.c.cyl(0.16 * s, 1.0 * s, 0, 0, 0, '#fff', { seg: 6 });

  // 4 overlapping jagged flared pine cones with progressive wind sway toward the crown
  const tiers: [number, number, number, ColorLike, number, number][] = [
    [0.92 * s, 1.12 * s, 0.42 * s, dark, 0.16, 0.0],
    [0.76 * s, 1.05 * s, 1.06 * s, mid, 0.28, 0.45],
    [0.58 * s, 0.94 * s, 1.68 * s, mid, 0.40, 0.92],
    [0.39 * s, 0.78 * s, 2.24 * s, light, 0.54, 1.38],
  ];
  const maxH = 3.05 * s;
  for (const [r, h, y, col, sway, yaw] of tiers) {
    k.f.cone(r, h, 0, y, 0, col, { seg: 7, rot: [0, yaw, 0], sway, swayHeight: maxH });
  }
}

/** Tall slender Mediterranean cypress flanking the clocktower ridge & stone garden walls. */
function cypressTree(k: Kit, scale = 1): void {
  const s = scale;
  const maxH = 3.4 * s;
  k.s.cyl(0.085 * s, 0.58 * s, 0, -0.14 * s, 0, C.trunk, { seg: 6, rTop: 0.055 * s, noFooting: true });
  k.c.cyl(0.13 * s, 0.9 * s, 0, 0, 0, '#fff', { seg: 6 });
  k.f.cyl(0.32 * s, 1.15 * s, 0, 0.42 * s, 0, C.pineDark, { seg: 7, rTop: 0.36 * s, sway: 0.18, swayHeight: maxH, noFooting: true });
  k.f.cyl(0.35 * s, 1.05 * s, 0, 1.32 * s, 0, C.pineMid, { seg: 7, rTop: 0.24 * s, sway: 0.34, swayHeight: maxH, noFooting: true });
  k.f.cone(0.26 * s, 1.10 * s, 0, 2.24 * s, 0, C.pineLight, { seg: 7, sway: 0.52, swayHeight: maxH });
}

/** Gnarled rounded coastal olive / broadleaf tree (`SOFTBALL` canopy clusters on forked trunk). */
function oliveTree(k: Kit, scale = 1, variant = 0): void {
  const s = scale;
  const maxH = 2.6 * s;
  k.s.taper(0, -0.15 * s, 0, 0.06 * s, 0.95 * s, 0.03 * s, 0.13 * s, 0.08 * s, C.trunkLight, { seg: 6, noFooting: true });
  k.s.taper(0.05 * s, 0.78 * s, 0.02 * s, -0.34 * s, 1.38 * s, 0.14 * s, 0.068 * s, 0.04 * s, C.trunk, { seg: 5, noFooting: true });
  k.s.taper(0.05 * s, 0.82 * s, 0.02 * s, 0.36 * s, 1.42 * s, -0.14 * s, 0.065 * s, 0.038 * s, C.trunk, { seg: 5, noFooting: true });
  k.c.cyl(0.16 * s, 1.0 * s, 0, 0, 0, '#fff', { seg: 6 });

  const baseCol = variant % 2 === 0 ? C.leafOlive : shade(C.leafOlive, -0.06);
  const brightCol = C.leafBright;
  const puffs: [number, number, number, number, ColorLike, number][] = [
    [0.0, 1.72 * s, 0.0, 0.68 * s, baseCol, 0.36],
    [-0.44 * s, 1.48 * s, 0.18 * s, 0.52 * s, baseCol, 0.30],
    [0.46 * s, 1.54 * s, -0.16 * s, 0.54 * s, brightCol, 0.34],
    [0.10 * s, 1.98 * s, 0.24 * s, 0.46 * s, brightCol, 0.44],
    [-0.22 * s, 1.78 * s, -0.34 * s, 0.44 * s, baseCol, 0.38],
  ];
  for (const [px, py, pz, r, col, sway] of puffs) {
    k.f.ball(r, px, py, pz, col, { detail: 1, soft: true, scale: [1.14, 0.86, 1.08], sway, swayHeight: maxH });
  }
}

/** Craggy sculpted coastal slate boulders. */
function coastalRock(k: Kit, scale = 1, dark = false, collide = false): void {
  const s = scale;
  const mainCol = dark ? C.stoneDark : C.stoneBase;
  const accCol = dark ? C.stoneBase : C.stoneLight;
  k.s.ball(0.46 * s, 0, 0.14 * s, 0, mainCol, { detail: 1, scale: [1.28, 0.72, 1.04], rot: [0.15, 0.4, -0.1], noFooting: true });
  k.s.ball(0.28 * s, 0.34 * s, 0.08 * s, 0.22 * s, accCol, { detail: 0, scale: [1.15, 0.68, 0.95], rot: [-0.2, 1.1, 0.2], noFooting: true });
  if (collide && s > 0.75) k.c.cyl(0.45 * s, 0.42 * s, 0, 0, 0, '#fff', { seg: 6 });
}

/** Glowing golden starflower & white wildflower meadow tuft (`GLOW.starflowers`). */
function starflowerPatch(k: Kit, rng: () => number, dense = true): void {
  const blades = dense ? 7 : 4;
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + rng() * 0.6;
    const rad = 0.05 + rng() * 0.36;
    const bx = Math.cos(a) * rad, bz = Math.sin(a) * rad;
    const bh = 0.14 + rng() * 0.12;
    k.g.blade(0.10, bh, bx, -0.02, bz, i % 2 === 0 ? C.grassLight : C.pineLight, {
      rot: [0.24, a, 0],
      sway: 0.24,
      swayHeight: 0.32,
    });
  }
  const blooms = dense ? 4 : 2;
  for (let i = 0; i < blooms; i++) {
    const a = rng() * Math.PI * 2;
    const rad = 0.04 + rng() * 0.34;
    const fx = Math.cos(a) * rad, fz = Math.sin(a) * rad;
    const fh = 0.09 + rng() * 0.08; // Nestled gracefully right among the grass blades!
    const isStar = i < (dense ? 3 : 1);
    const col = isStar ? FLOWERS[0] : FLOWERS[1];
    if (isStar) {
      // Delicate twinkling golden starflower bud (two dainty crossed petal octahedrons)
      k.d.octa(0.042 + rng() * 0.012, fx, fh, fz, col, {
        glow: GLOW.starflowers,
        scale: [1.25, 0.55, 1.25],
        rot: [0, rng() * Math.PI, 0],
      });
    } else {
      k.g.octa(0.036, fx, fh, fz, col, {
        scale: [1.1, 0.55, 1.1],
        sway: 0.22,
        swayHeight: 0.25,
      });
    }
  }
}

/** Place a curated botanical specimen only if terrain is dry & `ground.isClear` passes. */
function placeCurated(
  ctx: Ctx,
  lat: number,
  lon: number,
  margin: number,
  build: (k: Kit) => void,
  zoneId?: string,
  ignoreClear = false,
): void {
  const n = dir(lat, lon);
  if (terrainHeight(n) < SEA_RADIUS + 0.22) return;
  if (!ignoreClear && !ctx.ground.isClear(n, margin)) return;
  const k = ctx.b.kit(ctx.b.placeAt(n, ctx.b.random() * Math.PI * 2), zoneId);
  build(k);
}

/** Coastal Pines, Mediterranean Cypresses, Olive Trees, Craggy Shoreline Rocks, Starflowers & Viewpoint Bench. */
export function buildFoliage(ctx: Ctx): void {
  const { b, ground } = ctx;
  const r = b.random;

  // 1. Starflower Pine Bluff Viewpoint Wooden Bench (`b.interacts.bench_wait`) + Warm Overlook Lantern
  {
    // Placed on the clear seaward bluff shoulder overlooking the glowing horseshoe harbor bay, sailboat & lighthouse!
    const benchLat = -13.6, benchLon = 18.4;
    const benchDir = dir(benchLat, benchLon);
    const f = b.place(benchLat, benchLon, 266);
    const k = b.kit(f, 'pines');
    ground.clear(benchDir, 2.2);
    ground.disc(benchDir, 1.55, 1.45, C.cobble, { style: { rough: 0.38, halo: 0.35, group: 'pines', layer: 1 } });

    // Low stone terrace base beneath the bench so legs sit 100% level on the bluff slope
    k.s.cyl(1.42, 0.75, 0, -0.68, 0, C.stoneBase, { seg: 10, noFooting: true });
    k.s.cyl(1.48, 0.08, 0, 0.05, 0, C.stoneLight, { seg: 10, noFooting: true });
    k.c.cyl(1.46, 0.19, 0, -0.06, 0, '#fff', { seg: 10 });

    // Sculpted weathered cedar & dark-iron harbor viewing bench (+Z = facing the bay!)
    k.s.box(1.38, 0.065, 0.42, 0, 0.42, 0, C.pierWood, { noFooting: true });
    // Vertical reclined backrest timber slats (height 0.14, thickness 0.055!)
    k.s.box(1.38, 0.14, 0.055, 0, 0.74, -0.20, C.pierPlankLight, { rot: [-0.20, 0, 0], noFooting: true });
    k.s.box(1.38, 0.13, 0.055, 0, 0.57, -0.17, C.pierWood, { rot: [-0.20, 0, 0], noFooting: true });
    for (const sx of [-0.54, 0.54]) {
      k.s.box(0.075, 0.40, 0.38, sx, 0.22, 0, C.iron, { noFooting: true });
      k.s.box(0.055, 0.44, 0.055, sx, 0.60, -0.18, C.iron, { rot: [-0.20, 0, 0], noFooting: true });
      k.s.box(0.06, 0.05, 0.36, sx, 0.52, 0.02, C.ironLight, { noFooting: true });
    }
    k.c.box(1.40, 0.80, 0.48, 0, 0.40, -0.02);
    void INTERACT_HINTS;

    // Warm crooked overlook lantern post right beside the bench + hanging brass wind-chime!
    const lp = k.at(0.95, 0.13, -0.18, -0.35);
    lp.s.cyl(0.08, 0.18, 0, 0, 0, C.iron, { seg: 7, noFooting: true });
    lp.s.cyl(0.045, 1.88, 0, 0.16, 0, C.iron, { seg: 6, rTop: 0.032, noFooting: true });
    lp.s.rod(0, 1.98, 0, 0, 2.22, 0.36, 0.025, C.iron, { seg: 4, noFooting: true });
    lp.s.rod(0, 1.72, 0, -0.26, 1.82, 0, 0.016, C.ironLight, { seg: 4, noFooting: true });
    lp.s.cone(0.15, 0.11, 0, 2.12, 0.36, C.iron, { seg: 6 });
    lp.d.cyl(0.10, 0.22, 0, 1.90, 0.36, C.amberCore, { seg: 6, glow: GLOW.lanterns, noFooting: true });
    const lampPos = lp.p(0, 2.02, 0.36);
    addHalo(lampPos, 0.92, GLOW.lanterns);
    b.addPointLight(lampPos, '#ffb952', 1.25, 7.2);

    // Animated brass wind-chime suspended from the overlook lantern arm
    const chimePivot = new Group();
    chimePivot.position.copy(lp.p(-0.25, 1.81, 0));
    chimePivot.quaternion.copy(sphereOrientation(f.up, f.forward));
    ctx.dynamicGroup.add(chimePivot);
    const chimeSway = new Group();
    chimePivot.add(chimeSway);
    const chimePart = new Part(ctx, chimeSway, f, new Vector3(), 152);
    const ck = chimePart.kit;
    ck.s.rod(0, 0, 0, 0, -0.09, 0, 0.007, C.iron, { seg: 4, noFooting: true });
    ck.s.cyl(0.078, 0.020, 0, -0.11, 0, C.brass, { seg: 8, noFooting: true });
    const cLens = [0.22, 0.28, 0.32, 0.25];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const cx = Math.cos(a) * 0.058, cz = Math.sin(a) * 0.058;
      ck.s.cyl(0.011, cLens[i], cx, -0.14 - cLens[i], cz, i % 2 === 0 ? C.brass : C.roofBrass, { seg: 5, noFooting: true });
    }
    ck.s.rod(0, -0.11, 0, 0, -0.48, 0, 0.005, C.rope, { seg: 3, noFooting: true });
    ck.s.box(0.064, 0.12, 0.011, 0, -0.53, 0, C.scarfRust, { noFooting: true });
    chimePart.mount();
    b.onUpdate(time => {
      chimeSway.rotation.z = Math.sin(time * 1.85 + 0.7) * 0.11;
      chimeSway.rotation.x = Math.cos(time * 1.42) * 0.07;
    });

    // Starflowers tucked right along the bluff terrace rim
    starflowerPatch(k.at(-1.05, 0.10, 0.55), r, true);
    starflowerPatch(k.at(0.85, 0.10, 0.68), r, true);
    starflowerPatch(k.at(-0.65, 0.10, -0.95), r, true);

    b.interacts.bench_wait = k.anchor(0, 0.13, 0.66, 0, 1);
  }

  // 2. Curated Hero Composition Trees (exact silhouettes from concept-overview.jpg & concept-gameplay.jpg!)

  // Foreground coastal pines framing the harbor pier flanks & coastal rocks
  const pierFramePines: [number, number, number][] = [
    [-11.8, 3.8, 1.05],
    [-10.2, 6.4, 0.92],
    [-13.5, 8.2, 1.12],
    [-6.2, 8.6, 0.88],
    [1.4, -19.5, 0.95],
    [4.2, -19.8, 0.84],
  ];
  for (let i = 0; i < pierFramePines.length; i++) {
    const [lat, lon, sc] = pierFramePines[i];
    placeCurated(ctx, lat, lon, 0.55, k => coastalPine(k, sc, i), 'pines');
  }

  // Lush coastal pines behind the Lighthouse Headland & west pine ridge (`concept-overview.jpg` top-left!)
  const lighthousePines: [number, number, number][] = [
    [12.5, -31.5, 1.14],
    [15.8, -35.5, 1.22],
    [13.2, -38.8, 1.02],
    [18.5, -42.0, 1.18],
    [11.0, -44.2, 0.96],
    [20.2, -26.5, 1.08],
    [23.0, -32.0, 1.12],
  ];
  for (let i = 0; i < lighthousePines.length; i++) {
    const [lat, lon, sc] = lighthousePines[i];
    placeCurated(ctx, lat, lon, 0.55, k => coastalPine(k, sc, i), 'lighthouse');
  }

  // Slender Mediterranean Cypresses & Rounded Olive Tree flanking Astronomical Clocktower Summit (`concept-overview.jpg`!)
  const summitCypresses: [number, number, number][] = [
    [35.2, 18.8, 1.12],
    [37.8, 21.0, 0.94],
    [32.5, 19.6, 0.86],
    [40.5, 15.8, 1.02],
    [29.5, 17.2, 0.90],
  ];
  for (const [lat, lon, sc] of summitCypresses) {
    placeCurated(ctx, lat, lon, 0.45, k => cypressTree(k, sc), 'clocktower');
  }
  placeCurated(ctx, 41.2, -4.5, 0.5, k => oliveTree(k, 1.08, 0), 'clocktower');
  placeCurated(ctx, 31.8, -10.5, 0.5, k => oliveTree(k, 0.95, 1), 'clocktower');
  placeCurated(ctx, 27.5, -15.0, 0.5, k => coastalPine(k, 1.02, 1), 'clocktower');
  placeCurated(ctx, 29.8, -19.2, 0.5, k => coastalPine(k, 0.92, 0), 'clocktower');

  // Upper-left overview meadow balance (`lat 26..42, lon -18..-34`): pines, cypresses, boulders & starflowers!
  const upperWestPines: [number, number, number][] = [
    [33.8, -22.5, 1.12],
    [37.2, -26.4, 1.18],
    [31.2, -29.8, 1.04],
    [40.6, -20.5, 0.96],
    [27.2, -33.2, 1.08],
  ];
  for (let i = 0; i < upperWestPines.length; i++) {
    const [lat, lon, sc] = upperWestPines[i];
    placeCurated(ctx, lat, lon, 0.65, k => coastalPine(k, sc, i), 'clocktower');
  }
  const upperWestCypress: [number, number, number][] = [
    [35.8, -18.4, 0.98],
    [38.5, -22.0, 1.06],
    [29.0, -24.8, 0.92],
  ];
  for (const [lat, lon, sc] of upperWestCypress) {
    placeCurated(ctx, lat, lon, 0.55, k => cypressTree(k, sc), 'clocktower');
  }
  placeCurated(ctx, 34.4, -31.5, 0.65, k => oliveTree(k, 0.98, 0), 'lighthouse');
  placeCurated(ctx, 26.2, -22.0, 0.65, k => oliveTree(k, 0.90, 1), 'lighthouse');
  for (const [lat, lon, sc] of [
    [32.0, -20.8, 0.85],
    [36.2, -29.2, 0.95],
    [28.5, -27.5, 0.78],
    [39.2, -25.4, 0.82],
  ] as [number, number, number][]) {
    placeCurated(ctx, lat, lon, 0.5, k => coastalRock(k, sc, true, true), 'clocktower');
  }
  scatterDisc(ctx, dir(33.5, -25.5), 6.0, 24, { margin: 0.3, minHeight: SEA_RADIUS + 0.35 }, k => {
    starflowerPatch(k, r, true);
  });

  // Charming olive trees tucked into harbor town hillside gardens (`concept-gameplay.jpg` mid-left!)
  const townOlives: [number, number, number][] = [
    [5.8, -11.5, 0.92],
    [8.2, -16.8, 0.88],
    [14.5, -13.5, 0.96],
    [18.8, 16.5, 0.92],
    [11.2, 18.8, 0.98],
    [2.5, 13.5, 0.88],
  ];
  for (let i = 0; i < townOlives.length; i++) {
    const [lat, lon, sc] = townOlives[i];
    placeCurated(ctx, lat, lon, 0.65, k => oliveTree(k, sc, i), 'town');
  }

  // Craggy shoreline boulders ringing the cove edges & shallow waters (`concept-gameplay.jpg`!)
  // (strictly kept off the widened Lighthouse eastern staircase and pier ramps!)
  const coveShoreRocks: [number, number, number, boolean][] = [
    [-12.8, -1.2, 0.95, true],
    [-15.2, 2.4, 1.15, true],
    [-11.4, 5.2, 0.82, false],
    [-4.6, -20.6, 1.05, true],
    [-5.4, -24.2, 1.15, true],
    [-4.8, -26.8, 1.25, true],
    [-7.2, -17.0, 0.72, false], // Small scenic sea rock peeking out in cove!
  ];
  for (const [lat, lon, sc, dark] of coveShoreRocks) {
    const n = dir(lat, lon);
    if (terrainHeight(n) < SEA_RADIUS - 0.55) continue;
    const k = b.kit(b.placeAt(n, r() * Math.PI * 2), 'pier');
    coastalRock(k, sc, dark, false);
  }

  // 3. Regional Lush Groves & Starflower Meadows (strictly respecting `ground.isClear`!)
  // Starflower Pine Bluff (`pines` district)
  scatterDisc(ctx, dir(-8, 20), 6.2, 13, { margin: 0.75, minHeight: SEA_RADIUS + 0.35 }, k => {
    coastalPine(k, 0.82 + r() * 0.42, Math.floor(r() * 3));
  });
  scatterDisc(ctx, dir(-7.5, 17.5), 5.8, 26, { margin: 0.25, minHeight: SEA_RADIUS + 0.25 }, k => {
    starflowerPatch(k, r, true);
  });

  // Summit & Town Wildflower / Starflower Slopes
  scatterDisc(ctx, dir(34, 12), 5.5, 18, { margin: 0.25, minHeight: SEA_RADIUS + 0.4 }, k => {
    starflowerPatch(k, r, true);
  });
  scatterDisc(ctx, dir(14, -18), 6.5, 18, { margin: 0.25, minHeight: SEA_RADIUS + 0.35 }, k => {
    starflowerPatch(k, r, false);
  });

  // East Slope & West Cliff Coastal Pines & Olives
  scatterDisc(ctx, dir(12, 65), 8.2, 14, { margin: 0.9, minHeight: SEA_RADIUS + 0.35 }, k => {
    if (r() < 0.65) coastalPine(k, 0.78 + r() * 0.44, Math.floor(r() * 3));
    else oliveTree(k, 0.82 + r() * 0.32, Math.floor(r() * 2));
  });
  scatterDisc(ctx, dir(18, -82), 8.5, 14, { margin: 0.9, minHeight: SEA_RADIUS + 0.35 }, k => {
    if (r() < 0.75) coastalPine(k, 0.82 + r() * 0.45, Math.floor(r() * 3));
    else cypressTree(k, 0.85 + r() * 0.35);
  });

  // Backside Starlit Village Groves (`backvillage`)
  scatterDisc(ctx, dir(10, 145), 9.5, 16, { margin: 0.95, minHeight: SEA_RADIUS + 0.35 }, k => {
    const roll = r();
    if (roll < 0.42) oliveTree(k, 0.85 + r() * 0.32, Math.floor(r() * 2));
    else if (roll < 0.74) cypressTree(k, 0.85 + r() * 0.35);
    else coastalPine(k, 0.80 + r() * 0.38, Math.floor(r() * 3));
  });
  scatterDisc(ctx, dir(6, 148), 8.0, 18, { margin: 0.3, minHeight: SEA_RADIUS + 0.3 }, k => {
    starflowerPatch(k, r, true);
  });

  // Northern Cap & Far-Back Rolling Hills so the entire sphere feels lush from 360°
  scatterDisc(ctx, dir(68, 0), 9.0, 14, { margin: 0.95, minHeight: SEA_RADIUS + 0.35 }, k => {
    if (r() < 0.75) coastalPine(k, 0.76 + r() * 0.42, Math.floor(r() * 3));
    else cypressTree(k, 0.82 + r() * 0.32);
  });
  scatterDisc(ctx, dir(-14, -138), 9.0, 14, { margin: 0.95, minHeight: SEA_RADIUS + 0.35 }, k => {
    if (r() < 0.6) coastalPine(k, 0.78 + r() * 0.40, Math.floor(r() * 3));
    else oliveTree(k, 0.82 + r() * 0.30, Math.floor(r() * 2));
  });
  scatterDisc(ctx, dir(-46, 38), 8.5, 11, { margin: 0.9, minHeight: SEA_RADIUS + 0.35 }, k => {
    coastalPine(k, 0.76 + r() * 0.42, Math.floor(r() * 3));
  });

  // 4. Whole-planet subtle rocks & glowing starflower tufts across all open dry turf
  scatterPlanet(ctx, 42, { margin: 0.75, minHeight: SEA_RADIUS + 0.28 }, k => {
    coastalRock(k, 0.52 + r() * 0.58, r() < 0.45, true);
  });
  scatterPlanet(ctx, 64, { margin: 0.35, minHeight: SEA_RADIUS + 0.32 }, k => {
    starflowerPatch(k, r, r() < 0.45);
  });
}
