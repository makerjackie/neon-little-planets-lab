import { Vector3 } from 'three';
import { dir, SEA_RADIUS } from '../chapter/data';
import { Part, frameRoot, type Ctx } from './context';
import { addHalo } from './halos';
import { mix, shade } from './kit';
import { GLOW } from './materials';
import { C } from './palette';
import { buildStoneStaircase } from './roads';
import { terrainHeight } from './terrain';
import { archWallPrim, harborCottage, type CottageOptions } from './town';

interface VillageHouseSpec extends CottageOptions {
  lat: number;
  lon: number;
  bearing: number;
  zoneId: string;
  light?: boolean;
}

function placeVillageHouse(ctx: Ctx, h: VillageHouseSpec): void {
  const { b, ground } = ctx;
  const n = dir(h.lat, h.lon);
  if (terrainHeight(n) < SEA_RADIUS + 0.2) return;
  const f = b.place(h.lat, h.lon, h.bearing);
  const k = b.kit(f, h.zoneId);
  harborCottage(k, { detailLevel: 'standard', ...h });
  ground.clear(n, Math.hypot(h.w, h.d) * 0.58 + 0.35);

  if (h.light) {
    const lp = k.p(0, 1.35, h.d / 2 + 0.45);
    addHalo(lp, 0.72, GLOW.lanterns);
    b.addPointLight(lp, C.amberGlow, 1.0, 6.4);
  }
}

/** Miniature stone sundial / tide-fountain anchoring Starlit Back Village Square.
 * Uses a low beveled solid basin collider (`r=0.86, h=0.44`) + narrow central obelisk collider (`r=0.22`)
 * so players can step/hop cleanly off or glide effortlessly around without ever getting trapped! */
function buildBackVillageFountain(ctx: Ctx): void {
  const { b, ground } = ctx;
  const n = dir(9.5, 145.0);
  if (terrainHeight(n) < SEA_RADIUS + 0.2) return;
  const f = b.place(9.5, 145.0, 180);
  const k = b.kit(f, 'backvillage');
  ground.clear(n, 1.5);

  // Low stepped & beveled octagonal stone basin (top flush with 0.44u collider!)
  k.s.cyl(0.92, 0.72, 0, -0.5, 0, C.stoneBase, { seg: 10 });
  k.s.cyl(0.86, 0.22, 0, 0.22, 0, C.stoneLight, { seg: 10, rTop: 0.79, noFooting: true });
  k.s.cyl(0.68, 0.04, 0, 0.41, 0, C.waterShallow, { seg: 10, noFooting: true });

  // Central sundial obelisk + brass gnomon + warm crown lantern finial
  k.s.cyl(0.2, 0.86, 0, 0.38, 0, C.stoneDark, { seg: 8, rTop: 0.15, noFooting: true });
  k.s.cyl(0.25, 0.08, 0, 1.24, 0, C.stoneLight, { seg: 8, noFooting: true });
  k.s.wedge(0.05, 0.32, 0.24, 0, 1.32, 0, C.brass, { noFooting: true });
  k.d.ball(0.11, 0, 1.68, 0, C.amberCore, { glow: GLOW.lanterns, detail: 1, noFooting: true });

  // Smooth low beveled solid cylinder + smooth narrow central obelisk collider (zero trap!)
  k.c.cyl(0.86, 0.44, 0, 0, 0, '#fff', { seg: 12, rTop: 0.78, noFooting: true });
  k.c.cyl(0.22, 1.36, 0, 0.4, 0, '#fff', { seg: 8, rTop: 0.17, noFooting: true });

  const lp = k.p(0, 1.68, 0);
  addHalo(lp, 0.95, GLOW.lanterns);
  b.addPointLight(lp, C.amberGlow, 1.2, 7.2);
}

/** Stone arch gate straddling the Circum-Planet Lantern Road entering Starlit Back Village.
 * Raised & widened (`2.20u` clear width x `2.80u` clear crown height) so FollowCamera glides right through! */
function buildBackVillageArchGate(ctx: Ctx): void {
  const { b, ground } = ctx;
  const n = dir(9.2, 132.0);
  if (terrainHeight(n) < SEA_RADIUS + 0.2) return;
  // Road runs roughly east-west (bearing ~95 deg)
  const f = b.place(9.2, 132.0, 95);
  const k = b.kit(f, 'backvillage');
  ground.clear(n, 2.5);

  const totalW = 3.6;
  const archH = 3.4;
  const depth = 1.15;
  const pierW = 0.7;
  const halfOpen = totalW / 2 - pierW; // 1.10 -> clear 2.20 opening!
  const crownY = archH * (0.52 + 0.305); // 2.805 clear height!

  for (const side of [-1, 1] as const) {
    const px = side * (halfOpen + pierW / 2);
    k.s.box(pierW + 0.14, 1.25, depth + 0.14, px, -0.32, 0, C.stoneDark, { jitter: 0.03 });
    k.s.box(pierW + 0.1, 0.09, depth + 0.14, px, archH * 0.52, 0, C.stoneLight, { noFooting: true });
    k.c.box(pierW, archH + 0.8, depth + 0.04, px, archH / 2, 0, '#fff', { noFooting: true });
  }
  k.s.shape(archWallPrim(), totalW, archH, depth, 0, 0, -depth / 2, C.stoneBase, { noFooting: true, jitter: 0.03 });
  k.s.box(totalW + 0.24, 0.11, depth + 0.22, 0, archH + 0.04, 0, C.stoneLight, { noFooting: true });
  k.s.gable(depth + 0.36, 0.56, totalW + 0.26, 0, archH + 0.1, 0, C.roofCopper, { rot: [0, Math.PI / 2, 0], noFooting: true });

  // Compact lantern tucked neatly near the high arch crown (clear of FollowCamera!)
  const ly = crownY - 0.18;
  k.s.rod(0, crownY - 0.02, 0, 0, ly + 0.07, 0, 0.02, C.iron, { noFooting: true });
  k.s.cone(0.12, 0.08, 0, ly + 0.04, 0, C.iron, { seg: 6, noFooting: true });
  k.d.cyl(0.08, 0.13, 0, ly - 0.08, 0, C.amberCore, { seg: 6, glow: GLOW.lanterns, noFooting: true });
  const lp = k.p(0, ly, 0);
  addHalo(lp, 0.9, GLOW.lanterns);
  b.addPointLight(lp, C.amberGlow, 1.15, 6.8);
}

/** Backside seaside wooden fishing dock & moored wooden rowboat overlooking the shallow wadeable tidepool cove (`lat -16, lon 155`).
 * Features a smooth sloped stone/cedar landward entry ramp, cozy shore boulders + swaying cattail reeds framing the bank,
 * and open playful dock edges so players can wade into the pond and walk right back onto the grass! */
function buildBacksideDockAndRowboat(ctx: Ctx): void {
  const { b, ground } = ctx;
  const dockLat = -11.4;
  const dockLon = 154.6;
  const dockN = dir(dockLat, dockLon);
  // Bearing 175 deg extends southward out over the backside tidepool cove (`lat -16, lon 155`)
  const dockR = Math.max(terrainHeight(dockN), SEA_RADIUS + 0.34);
  const f = b.placeRadius(dockN, (175 * Math.PI) / 180, dockR);
  const k = b.kit(f, 'backvillage');
  ground.clear(dockN, 2.5);

  const deckW = 1.68;
  const deckL = 3.4;
  // Open sea-wall collider tightly around the jetty so player can walk out & splash freely
  const dockCenter = k.p(0, 0, 0.85);
  b.open(p => p.distanceTo(dockCenter) < 2.3);

  // Cedar planks with subtle wood variation
  const plankCount = 12;
  const stepZ = deckL / plankCount;
  const woodTones = [C.pierWood, C.pierPlankLight, C.pierPlankDark, mix(C.pierWood, C.pierPlankLight, 0.5)];
  for (let i = 0; i < plankCount; i++) {
    const pz = -0.6 + (i + 0.5) * stepZ;
    k.s.box(deckW, 0.1, stepZ - 0.025, 0, 0.05, pz, woodTones[i % woodTones.length], { noFooting: true, jitter: 0.03 });
  }
  // Longitudinal side beams
  for (const sx of [-deckW * 0.44, deckW * 0.44]) {
    k.s.box(0.12, 0.14, deckL + 0.1, sx, -0.05, 1.1, C.pierPost, { noFooting: true });
  }
  // Smooth walkable collider on dock surface (open & playful on all water sides!)
  k.c.box(deckW, 0.18, deckL + 0.12, 0, 0.01, 1.1, '#fff', { noFooting: true });

  // Smooth sloped stone/cedar landward entry ramp mating seamlessly into the Back Village trail!
  {
    const z0 = -1.78;
    const z1 = -0.56;
    const y0 = Math.min(-0.04, k.groundY(0, z0) - 0.04);
    const y1 = 0.095;
    const dz = z1 - z0;
    const dy = y1 - y0;
    const rampLen = Math.hypot(dz, dy);
    // Going along +Z climbs upward from y0 -> y1, so pitch around +X is -atan2(dy, dz)
    const pitch = -Math.atan2(dy, dz);
    const midY = (y0 + y1) * 0.5;
    const midZ = (z0 + z1) * 0.5;

    // Grounded stone ramp abutment underneath (zero hollow gap against sloped grass!)
    k.s.box(deckW + 0.22, 0.62, dz + 0.12, 0, y0 - 0.18, midZ, C.stoneBase, { noFooting: true, jitter: 0.03 });
    k.s.box(deckW + 0.28, 0.07, 0.24, 0, y0 + 0.02, z0 + 0.04, C.stoneLight, { noFooting: true });
    // Sloped cedar ramp planks & curb rails
    const rk = k.at(0, midY, midZ, 0, pitch, 0);
    const rampPlanks = 5;
    const rpStep = rampLen / rampPlanks;
    for (let i = 0; i < rampPlanks; i++) {
      const rz = -rampLen / 2 + (i + 0.5) * rpStep;
      rk.s.box(deckW + 0.04, 0.09, rpStep - 0.02, 0, -0.045, rz, woodTones[i % woodTones.length], { noFooting: true, jitter: 0.025 });
    }
    for (const sx of [-deckW * 0.48, deckW * 0.48]) {
      rk.s.box(0.11, 0.12, rampLen + 0.04, sx, -0.02, 0, C.pierPost, { noFooting: true });
    }
    // Smooth pitched ramp collider extending slightly into trail & deck for butter-smooth entry/exit
    rk.c.box(deckW + 0.1, 0.22, rampLen + 0.18, 0, -0.11, 0, '#fff', { noFooting: true });
  }

  // Cozy shore boulders & swaying cattail reeds framing the shallow tidepool edges cleanly beside the dock
  const shoreStones: [number, number, number, number, number][] = [
    [-1.42, -0.72, 0.44, 0.56, 0.2],
    [-1.85, -0.12, 0.52, 0.52, -0.35],
    [-2.28, 0.72, 0.46, 0.5, 0.55],
    [-1.62, 1.48, 0.36, 0.48, 0.1],
    [1.46, -0.68, 0.46, 0.55, -0.25],
    [1.92, 0.05, 0.5, 0.52, 0.4],
    [2.32, 0.88, 0.42, 0.48, -0.6],
    [1.72, -1.25, 0.36, 0.52, 0.3],
  ];
  for (let i = 0; i < shoreStones.length; i++) {
    const [bx, bz, rad, sy, rotY] = shoreStones[i];
    const gy = k.groundY(bx, bz);
    k.s.ball(rad, bx, gy + rad * sy * 0.32, bz, i % 2 === 0 ? C.stoneBase : C.stoneLight, {
      detail: 1,
      scale: [1.18, sy, 0.96],
      rot: [0.12, rotY, -0.08],
      noFooting: true,
    });
  }

  const reedClusters: [number, number, number][] = [
    [-1.78, -0.45, 5],
    [-2.18, 0.35, 6],
    [-1.95, 1.18, 4],
    [1.82, -0.35, 5],
    [2.2, 0.48, 6],
  ];
  for (let c = 0; c < reedClusters.length; c++) {
    const [rx, rz, stems] = reedClusters[c];
    const gy = k.groundY(rx, rz);
    for (let s = 0; s < stems; s++) {
      const a = (s / stems) * Math.PI * 2 + c * 0.7;
      const dist = 0.08 + (s % 3) * 0.09;
      const sx = rx + Math.cos(a) * dist;
      const sz = rz + Math.sin(a) * dist;
      const h = 0.56 + ((s * 17 + c * 11) % 5) * 0.09;
      const leanX = Math.cos(a) * 0.09;
      const leanZ = Math.sin(a) * 0.09;
      const col = s % 2 === 0 ? C.leafOlive : C.pineLight;
      k.f.rod(sx, gy - 0.06, sz, sx + leanX, gy + h, sz + leanZ, 0.015, col, {
        seg: 3,
        sway: 0.28,
        swayHeight: 0.85,
        noFooting: true,
      });
      // Velvety dark-brown cattail seed head on tall stalks
      if (s % 2 === 0) {
        k.f.cyl(0.028, 0.14, sx + leanX * 0.82, gy + h - 0.18, sz + leanZ * 0.82, C.satchelLeather, {
          seg: 5,
          sway: 0.28,
          swayHeight: 0.85,
          noFooting: true,
        });
      }
    }
  }

  // Sturdy timber pilings descending deep into tidepool water + mooring bollards
  const pilingZs = [-0.35, 0.65, 1.65, 2.65];
  for (const pz of pilingZs) {
    for (const sx of [-deckW * 0.46, deckW * 0.46]) {
      k.s.cyl(0.085, 2.25, sx, -1.65, pz, C.pierPost, { seg: 6, noFooting: true });
      k.s.cyl(0.095, 0.06, sx, 0.58, pz, C.pierPlankLight, { seg: 6, noFooting: true });
    }
  }
  // Rope rail on left side of jetty (purely visual — dock stays open & playful!)
  for (let i = 0; i + 1 < pilingZs.length; i++) {
    k.s.cable(-deckW * 0.46, 0.52, pilingZs[i], -deckW * 0.46, 0.52, pilingZs[i + 1], 0.09, 0.02, C.rope, 5);
  }

  // Warm jetty tip lantern
  const lx = deckW * 0.46;
  const lz = 2.65;
  k.s.cyl(0.04, 1.25, lx, 0.56, lz, C.iron, { seg: 6, noFooting: true });
  k.s.rod(lx, 1.78, lz, lx - 0.24, 1.86, lz + 0.14, 0.02, C.iron, { noFooting: true });
  k.s.cone(0.11, 0.09, lx - 0.24, 1.82, lz + 0.14, C.iron, { seg: 6, noFooting: true });
  k.d.cyl(0.075, 0.16, lx - 0.24, 1.66, lz + 0.14, C.amberCore, { seg: 6, glow: GLOW.lanterns, noFooting: true });
  const lp = k.p(lx - 0.24, 1.74, lz + 0.14);
  addHalo(lp, 0.85, GLOW.lanterns);
  b.addPointLight(lp, C.amberGlow, 1.1, 6.5);

  // Charming wooden rowboat moored beside the backside jetty at water level
  const boatN = dir(-15.2, 156.2);
  const boatF = b.placeRadius(boatN, (125 * Math.PI) / 180, SEA_RADIUS + 0.02);
  const bk = b.kit(boatF, 'backvillage');
  // Hull strakes & curved bow/stern
  bk.s.box(0.84, 0.28, 1.56, 0, 0.12, 0, C.boatHull, { noFooting: true, jitter: 0.03 });
  bk.s.wedge(0.76, 0.28, 0.44, 0, -0.02, 0.98, C.boatHull, { rot: [0, Math.PI, 0], noFooting: true });
  bk.s.wedge(0.76, 0.28, 0.4, 0, -0.02, -0.96, C.boatHull, { noFooting: true });
  // Gunwale trim & wooden thwarts
  bk.s.box(0.88, 0.06, 1.62, 0, 0.28, 0, C.boatTrim, { noFooting: true });
  bk.s.box(0.74, 0.05, 0.22, 0, 0.2, 0.25, C.pierPlankLight, { noFooting: true });
  bk.s.box(0.74, 0.05, 0.22, 0, 0.2, -0.25, C.pierPlankLight, { noFooting: true });
  // Resting wooden oars + tiny glowing stern lantern
  bk.s.rod(-0.22, 0.28, -0.58, -0.14, 0.29, 0.65, 0.024, C.pierPlankLight, { noFooting: true });
  bk.s.rod(0.22, 0.28, -0.58, 0.14, 0.29, 0.65, 0.024, C.pierPlankLight, { noFooting: true });
  bk.d.cyl(0.055, 0.11, 0, 0.34, -0.78, C.amberCore, { seg: 6, glow: GLOW.boat, noFooting: true });
  addHalo(bk.p(0, 0.4, -0.78), 0.48, GLOW.boat);
}

/** Hero Landmark on the West Cliff (`lat 21.8, lon -88`): Old Coastal Stone Windmill with extended heavy timber hub
 * (`z = 1.24`) and crisp 1.56u canvas-lattice sails clearing the tapered tower & doorway at every angle! */
function buildWestCliffWindmill(ctx: Ctx): void {
  const { b, ground } = ctx;
  const lat = 21.8;
  const lon = -88.0;
  const n = dir(lat, lon);
  if (terrainHeight(n) < SEA_RADIUS + 0.2) return;
  const f = b.place(lat, lon, 200);
  const k = b.kit(f, 'west-cliff');
  ground.clear(n, 2.6);

  // Deep masonry plinth + tapered cream-stone cylindrical mill tower
  k.s.cyl(1.36, 1.35, 0, -0.95, 0, C.stoneBase, { seg: 10, rTop: 1.24 });
  k.s.cyl(1.26, 0.1, 0, 0.38, 0, C.stoneLight, { seg: 10, noFooting: true });
  k.s.cyl(1.16, 3.25, 0, 0.46, 0, C.plasterCream, { seg: 10, rTop: 0.8, noFooting: true, jitter: 0.025 });
  // Decorative stone collar & copper turret dome
  k.s.cyl(0.86, 0.12, 0, 3.65, 0, C.stoneLight, { seg: 10, noFooting: true });
  k.s.cyl(0.84, 0.48, 0, 3.74, 0, C.roofCopper, { seg: 10, rTop: 0.72, noFooting: true });
  k.s.cone(0.82, 0.92, 0, 4.18, 0, shade(C.roofCopper, -0.14), { seg: 10, noFooting: true });
  k.s.cyl(0.05, 0.38, 0, 5.05, 0, C.brass, { seg: 6, noFooting: true });

  // Heavy timber windshaft housing & copper weather-hood projecting cleanly from the turret cap
  k.s.box(0.46, 0.44, 0.6, 0, 3.85, 0.76, C.pierPost, { noFooting: true });
  k.s.gable(0.56, 0.22, 0.66, 0, 4.07, 0.76, shade(C.roofCopper, -0.1), { noFooting: true });
  k.s.cyl(0.18, 0.1, 0, 3.85, 1.04, C.iron, { rot: [Math.PI / 2, 0, 0], seg: 8, noFooting: true });

  // Solid cylinder collider for tower body
  k.c.cyl(1.25, 4.2, 0, 0, 0, '#fff', { seg: 8, rTop: 0.85, noFooting: true });

  // Arched wooden doorway + deeply grounded stone stoop + glowing amber slit windows around tower
  k.s.box(0.68, 1.12, 0.18, 0, 0.96, 1.12, C.stoneLight, { noFooting: true });
  k.s.box(0.54, 1.02, 0.14, 0, 0.92, 1.18, C.pierPost, { noFooting: true });
  k.s.box(0.92, 0.98, 0.42, 0, -0.1, 1.26, C.stoneBase, { noFooting: true });
  k.s.box(0.98, 0.08, 0.48, 0, 0.38, 1.26, C.stoneLight, { noFooting: true });
  for (const ang of [0, Math.PI * 0.5, Math.PI, -Math.PI * 0.5]) {
    const wx = Math.sin(ang) * 0.95;
    const wz = Math.cos(ang) * 0.95;
    const wk = k.at(wx, 2.35, wz, ang);
    wk.d.box(0.28, 0.42, 0.06, 0, 0, 0.04, C.windowWarm, { glow: GLOW.windows, noFooting: true });
    wk.s.frame(0.35, 0.49, 0.07, 0.04, 0, 0, 0.03, C.pierPost, { noFooting: true });
  }

  // Warm porch lantern beside windmill entrance
  k.s.box(0.05, 0.04, 0.22, 0.45, 1.48, 1.18, C.iron, { noFooting: true });
  k.d.box(0.1, 0.15, 0.1, 0.45, 1.38, 1.26, C.amberCore, { glow: GLOW.lanterns, noFooting: true });
  const lp = k.p(0.45, 1.4, 1.28);
  addHalo(lp, 0.88, GLOW.lanterns);
  b.addPointLight(lp, C.amberGlow, 1.2, 7.2);

  // Dynamic rotating 4-blade timber-and-canvas windmill sail hub extended to z = 1.24 (ZERO tower clipping!)
  const root = frameRoot(ctx, f);
  root.parent?.remove(root);
  ctx.dynamicGroup.add(root);
  const hub = new Part(ctx, root, f, new Vector3(0, 3.85, 1.24), 77);
  const hk = hub.kit;
  // Heavy timber windshaft reaching cleanly back into turret bearing + brass hub cap
  hk.s.barrelZ(0.145, 0.62, 0, 0, -0.24, C.pierPost, { seg: 8, noFooting: true });
  hk.s.cyl(0.175, 0.09, 0, 0, 0.14, C.brass, { rot: [Math.PI / 2, 0, 0], seg: 8, noFooting: true });
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const bk = hk.at(0, 0, 0.06, 0, 0, a);
    // Refined 1.56u blade spar (lowest tip y = 3.85 - 1.60 = 2.25, z = 1.30 -> +0.31u crisp wall clearance!)
    bk.s.box(0.075, 1.56, 0.055, 0, 0.82, 0, C.pierPost, { noFooting: true });
    // Crisp canvas sail cloth & timber lattice ribs + outer edge rail
    bk.s.box(0.36, 1.18, 0.028, 0.19, 0.96, 0.018, C.sailCanvas, { noFooting: true, jitter: 0.02 });
    bk.s.box(0.032, 1.18, 0.038, 0.37, 0.96, 0.024, C.pierWood, { noFooting: true });
    for (let r = 0; r < 5; r++) {
      bk.s.box(0.4, 0.032, 0.042, 0.19, 0.42 + r * 0.27, 0.028, C.pierWood, { noFooting: true });
    }
  }
  hub.mount();
  b.onUpdate(time => {
    hub.group.rotation.z = time * 0.42;
  });
}

/** Northern Star-Gazing Observatory Shrine at `lat 68, lon 0` with copper dome, glowing golden astrolabe,
 * and 2 wide dressed-stone south entry steps + smooth ramp collider so players walk right inside! */
function buildNorthObservatoryShrine(ctx: Ctx): void {
  const { b, ground } = ctx;
  const n = dir(68.0, 0.0);
  if (terrainHeight(n) < SEA_RADIUS + 0.2) return;
  const f = b.place(68.0, 0.0, 180);
  const k = b.kit(f, 'north-cap');
  ground.clear(n, 3.1);

  // Two-tier circular dressed-stone observatory plinth (terrace floor flush at y = 0.50)
  k.s.cyl(1.85, 1.15, 0, -0.85, 0, C.stoneBase, { seg: 12 });
  k.s.cyl(1.62, 0.22, 0, 0.28, 0, C.stoneLight, { seg: 12, noFooting: true });
  k.c.cyl(1.62, 0.5, 0, 0, 0, '#fff', { seg: 12, noFooting: true });

  // Welcoming 2-step dressed-stone south entrance (z = +1.7) + smooth sloped ramp collider
  // Upper step (y top = 0.34)
  k.s.box(1.48, 0.8, 0.48, 0, -0.06, 1.66, C.stoneBase, { noFooting: true, jitter: 0.025 });
  k.s.box(1.52, 0.06, 0.52, 0, 0.34, 1.66, C.stoneLight, { noFooting: true });
  // Lower step (y top = 0.17)
  k.s.box(1.62, 0.68, 0.48, 0, -0.17, 2.1, C.stoneBase, { noFooting: true, jitter: 0.025 });
  k.s.box(1.66, 0.06, 0.52, 0, 0.17, 2.1, C.stoneLight, { noFooting: true });
  // Flanking low dressed-stone cheek blocks framing the entry steps
  for (const sx of [-0.88, 0.88]) {
    k.s.box(0.22, 0.82, 0.92, sx, 0.04, 1.88, C.stoneDark, { noFooting: true });
    k.s.box(0.28, 0.06, 0.98, sx, 0.46, 1.88, C.stoneLight, { noFooting: true });
  }
  // Smooth continuous ramp collider climbing from (z = 2.52, y = -0.04) up onto terrace (z = 1.38, y = 0.50)
  {
    const zBot = 2.52;
    const zTop = 1.38;
    const yBot = -0.04;
    const yTop = 0.5;
    const dz = zBot - zTop; // 1.14
    const dy = yTop - yBot; // 0.54
    const rampLen = Math.hypot(dz, dy);
    // Going along +Z descends from yTop -> yBot, so positive pitch around +X tilts +Z downward
    const pitch = Math.atan2(dy, dz);
    k.at(0, (yBot + yTop) * 0.5, (zBot + zTop) * 0.5, 0, pitch, 0)
      .c.box(1.56, 0.24, rampLen + 0.18, 0, -0.12, 0, '#fff', { noFooting: true });
  }

  // 6 slender stone columns around the perimeter (`r = 1.34`, natural wide south entry between 60° & 120°!)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const cx = Math.cos(a) * 1.34;
    const cz = Math.sin(a) * 1.34;
    k.s.cyl(0.11, 2.05, cx, 0.48, cz, C.plasterCream, { seg: 6, rTop: 0.095, noFooting: true });
    k.s.box(0.26, 0.1, 0.26, cx, 2.52, cz, C.stoneLight, { noFooting: true });
  }
  // Copper observatory ring & slatted dome with brass finial
  k.s.cyl(1.5, 0.24, 0, 2.56, 0, C.stoneBase, { seg: 12, noFooting: true });
  k.s.cone(1.54, 1.28, 0, 2.78, 0, C.roofCopper, { seg: 12, noFooting: true });
  k.s.cyl(0.05, 0.55, 0, 3.95, 0, C.brass, { seg: 6, noFooting: true });
  k.d.ball(0.12, 0, 4.5, 0, C.amberCore, { glow: GLOW.skyLantern, detail: 1, noFooting: true });

  // Central glowing golden brass astrolabe brazier (sleek pedestal so players walk freely around it!)
  k.s.cyl(0.28, 0.72, 0, 0.48, 0, C.stoneDark, { seg: 8, rTop: 0.22, noFooting: true });
  k.s.cyl(0.32, 0.06, 0, 1.18, 0, C.brass, { seg: 8, noFooting: true });
  k.d.ball(0.24, 0, 1.44, 0, C.amberCore, { glow: GLOW.skyLantern, detail: 1, noFooting: true });
  k.c.cyl(0.28, 1.38, 0, 0.48, 0, '#fff', { seg: 8, noFooting: true });
  const lp = k.p(0, 1.45, 0);
  addHalo(lp, 1.2, GLOW.skyLantern);
  b.addPointLight(lp, C.amberGlow, 1.25, 7.6);
}

/** Compact coastal stone lantern shrine / weather-post cairn for high latitudes & scenic headlands. */
function buildLanternShrine(ctx: Ctx, lat: number, lon: number, zoneId: string, addLight = false): void {
  const { b, ground } = ctx;
  const n = dir(lat, lon);
  if (terrainHeight(n) < SEA_RADIUS + 0.2) return;
  const f = b.place(lat, lon, 180);
  const k = b.kit(f, zoneId);
  ground.clear(n, 1.25);

  k.s.box(0.84, 0.85, 0.84, 0, -0.22, 0, C.stoneBase, { jitter: 0.03 });
  k.s.box(0.92, 0.08, 0.92, 0, 0.22, 0, C.stoneLight, { noFooting: true });
  k.s.box(0.46, 0.82, 0.46, 0, 0.66, 0, C.stoneDark, { noFooting: true });
  k.s.box(0.58, 0.08, 0.58, 0, 1.08, 0, C.stoneLight, { noFooting: true });
  // Glowing lantern chamber + pitched copper cap
  k.d.box(0.34, 0.36, 0.34, 0, 1.28, 0, C.amberCore, { glow: GLOW.lanterns, noFooting: true });
  for (const sx of [-0.19, 0.19]) {
    for (const sz of [-0.19, 0.19]) {
      k.s.box(0.055, 0.38, 0.055, sx, 1.28, sz, C.iron, { noFooting: true });
    }
  }
  k.s.cone(0.44, 0.42, 0, 1.48, 0, C.roofCopper, { seg: 4, rot: [0, Math.PI / 4, 0], noFooting: true });
  k.c.box(0.84, 1.6, 0.84, 0, 0.8, 0, '#fff', { noFooting: true });

  const lp = k.p(0, 1.3, 0);
  addHalo(lp, 0.85, GLOW.lanterns);
  if (addLight) {
    b.addPointLight(lp, C.amberGlow, 1.05, 6.8);
  }
}

/** Wrap the entire rest of the planet (`east-slope`, `backvillage`, `west-cliff`,
 * `north-cap`, `south-sea`, `far-back`) with charming coastal architecture so
 * orbiting the globe in Overview mode looks lush and complete from every 360° angle! */
export function buildBackVillage(ctx: Ctx): void {
  const { b } = ctx;
  b.towns.push({ dir: dir(10, 145), radius: 7.2 });
  b.towns.push({ dir: dir(11, 64), radius: 5.5 });
  b.towns.push({ dir: dir(18, -88), radius: 5.5 });

  // =========================================================================
  // 1. CLIFFSIDE LANTERN HAMLET (`east-slope`, wrapping right/bottom silhouette!)
  // =========================================================================
  const eastSlopeHouses: VillageHouseSpec[] = [
    {
      lat: 4.8, lon: 34.5, bearing: 170, w: 1.75, d: 1.45, stories: 2,
      wall: C.plasterOchre, roof: C.roofTerracotta, roofStyle: 'gableSide', dormers: 1,
      chimney: 'right', shutters: C.roofSlate, zoneId: 'east-slope', light: true,
    },
    {
      lat: 11.4, lon: 42.5, bearing: 162, w: 1.85, d: 1.5, stories: 2,
      wall: C.plasterCream, roof: C.roofSlate, roofStyle: 'gableFront', dormers: 0,
      chimney: 'left', flowerBox: true, zoneId: 'east-slope',
    },
    {
      lat: 15.2, lon: 50.8, bearing: 172, w: 1.8, d: 1.48, stories: 2,
      wall: C.plasterPeach, roof: C.roofTerracottaDark, roofStyle: 'gableSide', dormers: 1,
      chimney: 'right', zoneId: 'east-slope',
    },
    {
      lat: 16.4, lon: 60.5, bearing: 192, w: 1.9, d: 1.52, stories: 3,
      wall: C.plasterCream, roof: C.roofSlateDark, roofStyle: 'gableSide', dormers: 2,
      chimney: 'left', awning: 'ochre', doorSide: 'right', zoneId: 'east-slope', light: true,
    },
    {
      lat: 4.8, lon: 65.5, bearing: 10, w: 1.8, d: 1.46, stories: 2,
      wall: C.plasterSage, roof: C.roofTerracotta, roofStyle: 'hip', dormers: 0,
      chimney: 'right', shutters: C.roofSlate, zoneId: 'east-slope',
    },
    {
      lat: 16.4, lon: 73.0, bearing: 185, w: 1.82, d: 1.48, stories: 2,
      wall: C.plasterOchre, roof: C.roofCopper, roofStyle: 'gableSide', dormers: 1,
      chimney: 'right', flowerBox: true, zoneId: 'east-slope', light: true,
    },
    {
      lat: 15.8, lon: 84.5, bearing: 176, w: 1.78, d: 1.46, stories: 2,
      wall: C.plasterSlate, roof: C.roofSlate, roofStyle: 'gableFront', dormers: 0,
      chimney: 'left', zoneId: 'east-slope',
    },
  ];
  for (const h of eastSlopeHouses) placeVillageHouse(ctx, h);

  // Short stone stair stepping along the Cliffside Lantern Hamlet terrace
  buildStoneStaircase(ctx, [
    dir(6.8, 49.0),
    dir(8.8, 55.2),
    dir(10.4, 60.8),
  ], { width: 1.45, stepSpacing: 0.29, lift: 0.065, curbHeight: 0.18, zoneId: 'east-slope' });

  // =========================================================================
  // 2. STARLIT BACK VILLAGE (`backvillage`, lat -5..22, lon 125..170)
  // =========================================================================
  buildBackVillageFountain(ctx);
  buildBackVillageArchGate(ctx);
  buildBacksideDockAndRowboat(ctx);

  const backVillageHouses: VillageHouseSpec[] = [
    {
      lat: 16.8, lon: 137.5, bearing: 158, w: 1.9, d: 1.54, stories: 2,
      wall: C.plasterCream, roof: C.roofSlate, roofStyle: 'gableSide', dormers: 2,
      chimney: 'left', awning: 'blue', doorSide: 'left', flowerBox: true, zoneId: 'backvillage', light: true,
    },
    {
      lat: 17.6, lon: 152.2, bearing: 196, w: 1.92, d: 1.54, stories: 3,
      wall: C.plasterOchre, roof: C.roofTerracotta, roofStyle: 'gableFront', dormers: 0,
      chimney: 'right', shutters: C.roofCopper, zoneId: 'backvillage',
    },
    {
      lat: 17.8, lon: 160.2, bearing: 205, w: 1.85, d: 1.5, stories: 2,
      wall: C.plasterSage, roof: C.roofCopper, roofStyle: 'gableSide', dormers: 1,
      chimney: 'left', flowerBox: true, zoneId: 'backvillage', light: true,
    },
    {
      lat: 5.6, lon: 158.2, bearing: 262, w: 1.82, d: 1.48, stories: 2,
      wall: C.plasterPeach, roof: C.roofSlateDark, roofStyle: 'gableSide', dormers: 1,
      chimney: 'right', awning: 'rust', doorSide: 'right', zoneId: 'backvillage',
    },
    {
      lat: 0.8, lon: 139.0, bearing: 28, w: 1.82, d: 1.48, stories: 2,
      wall: C.plasterSlate, roof: C.roofTerracotta, roofStyle: 'gableSide', dormers: 1,
      chimney: 'left', shutters: C.plasterCream, zoneId: 'backvillage',
    },
    {
      lat: -1.4, lon: 160.2, bearing: 285, w: 1.78, d: 1.46, stories: 2,
      wall: C.plasterCream, roof: C.roofSlate, roofStyle: 'hip', dormers: 0,
      chimney: 'right', zoneId: 'backvillage',
    },
    {
      lat: 15.4, lon: 126.5, bearing: 162, w: 1.8, d: 1.48, stories: 2,
      wall: C.plasterPeach, roof: C.roofSlateDark, roofStyle: 'gableFront', dormers: 0,
      chimney: 'left', zoneId: 'backvillage',
    },
    {
      lat: 20.0, lon: 168.5, bearing: 192, w: 1.85, d: 1.5, stories: 2,
      wall: C.plasterCream, roof: C.roofTerracottaDark, roofStyle: 'gableSide', dormers: 1,
      chimney: 'right', flowerBox: true, zoneId: 'backvillage',
    },
    {
      lat: -5.4, lon: 141.5, bearing: 96, w: 1.68, d: 1.42, stories: 1,
      wall: C.plasterOchre, roof: C.roofSlate, roofStyle: 'gableSide', dormers: 1,
      chimney: 'left', zoneId: 'backvillage',
    },
  ];
  for (const h of backVillageHouses) placeVillageHouse(ctx, h);

  // =========================================================================
  // 3. WEST CLIFF COTTAGES & OLD COASTAL WINDMILL (`west-cliff`, lon -62..-118)
  // =========================================================================
  buildWestCliffWindmill(ctx);

  const westCliffHouses: VillageHouseSpec[] = [
    {
      lat: 19.5, lon: -65.0, bearing: 175, w: 1.85, d: 1.5, stories: 2,
      wall: C.plasterCream, roof: C.roofSlate, roofStyle: 'gableSide', dormers: 1,
      chimney: 'left', shutters: C.roofCopper, zoneId: 'west-cliff', light: true,
    },
    {
      lat: 10.5, lon: -72.5, bearing: 15, w: 1.8, d: 1.48, stories: 2,
      wall: C.plasterPeach, roof: C.roofTerracotta, roofStyle: 'gableFront', dormers: 0,
      chimney: 'right', flowerBox: true, zoneId: 'west-cliff',
    },
    {
      lat: 12.0, lon: -84.0, bearing: 350, w: 1.82, d: 1.48, stories: 2,
      wall: C.plasterOchre, roof: C.roofSlateDark, roofStyle: 'gableSide', dormers: 1,
      chimney: 'left', zoneId: 'west-cliff',
    },
    {
      lat: 23.0, lon: -99.5, bearing: 168, w: 1.86, d: 1.5, stories: 2,
      wall: C.plasterSlate, roof: C.roofTerracottaDark, roofStyle: 'gableSide', dormers: 2,
      chimney: 'right', shutters: C.plasterCream, zoneId: 'west-cliff', light: true,
    },
    {
      lat: 13.0, lon: -108.5, bearing: 10, w: 1.78, d: 1.46, stories: 2,
      wall: C.plasterSage, roof: C.roofCopper, roofStyle: 'hip', dormers: 0,
      chimney: 'center', zoneId: 'west-cliff',
    },
    {
      lat: 22.8, lon: -116.5, bearing: 172, w: 1.8, d: 1.46, stories: 2,
      wall: C.plasterCream, roof: C.roofSlate, roofStyle: 'gableSide', dormers: 1,
      chimney: 'left', zoneId: 'west-cliff',
    },
  ];
  for (const h of westCliffHouses) placeVillageHouse(ctx, h);

  // =========================================================================
  // 4. NORTHERN OBSERVATORY OUTPOST (`north-cap`) & FAR-BACK / SOUTHERN TERRACES
  // =========================================================================
  buildNorthObservatoryShrine(ctx);

  const highLatAndSouthHouses: VillageHouseSpec[] = [
    // North-slope watch cottages framing the northern horizon
    {
      lat: 50.0, lon: 38.0, bearing: 195, w: 1.75, d: 1.45, stories: 2,
      wall: C.plasterCream, roof: C.roofSlate, roofStyle: 'gableSide', dormers: 1,
      chimney: 'right', zoneId: 'north-cap',
    },
    {
      lat: 48.0, lon: -48.0, bearing: 170, w: 1.75, d: 1.45, stories: 2,
      wall: C.plasterOchre, roof: C.roofTerracotta, roofStyle: 'gableFront', dormers: 0,
      chimney: 'left', zoneId: 'north-cap',
    },
    // Far-back fisherman's nook bridging backvillage <-> west-cliff
    {
      lat: 10.5, lon: -148.0, bearing: 20, w: 1.8, d: 1.46, stories: 2,
      wall: C.plasterPeach, roof: C.roofSlateDark, roofStyle: 'gableSide', dormers: 1,
      chimney: 'right', flowerBox: true, zoneId: 'far-back', light: true,
    },
    {
      lat: 22.0, lon: -162.0, bearing: 175, w: 1.76, d: 1.44, stories: 2,
      wall: C.plasterCream, roof: C.roofCopper, roofStyle: 'hip', dormers: 0,
      chimney: 'left', zoneId: 'far-back',
    },
    // Southern sea-watch coastal cottages (strictly clear of harbor cove, backside tidepool & trails!)
    {
      lat: -26.8, lon: 53.5, bearing: 290, w: 1.75, d: 1.44, stories: 2,
      wall: C.plasterCream, roof: C.roofTerracotta, roofStyle: 'gableSide', dormers: 1,
      chimney: 'left', zoneId: 'south-sea', light: true,
    },
    {
      lat: -38.0, lon: 112.0, bearing: 15, w: 1.76, d: 1.44, stories: 2,
      wall: C.plasterSlate, roof: C.roofSlateDark, roofStyle: 'gableSide', dormers: 1,
      chimney: 'right', zoneId: 'south-sea',
    },
    {
      lat: -30.5, lon: -134.0, bearing: 40, w: 1.78, d: 1.46, stories: 2,
      wall: C.plasterOchre, roof: C.roofTerracottaDark, roofStyle: 'gableFront', dormers: 0,
      chimney: 'left', zoneId: 'far-back',
    },
    {
      lat: -16.0, lon: -82.0, bearing: 55, w: 1.72, d: 1.42, stories: 1,
      wall: C.plasterSage, roof: C.roofSlate, roofStyle: 'gableSide', dormers: 1,
      chimney: 'right', zoneId: 'west-cliff',
    },
  ];
  for (const h of highLatAndSouthHouses) placeVillageHouse(ctx, h);

  // Stone lantern shrines & weather cairns dotting the high latitudes & southern rim
  buildLanternShrine(ctx, 58.0, 118.0, 'north-cap', false);
  buildLanternShrine(ctx, 60.0, -118.0, 'north-cap', false);
  buildLanternShrine(ctx, 42.0, 165.0, 'north-cap', false);
  buildLanternShrine(ctx, -46.0, 88.0, 'south-sea', true);
  buildLanternShrine(ctx, -48.0, -138.0, 'south-sea', false);
  buildLanternShrine(ctx, -42.0, 26.0, 'south-sea', false);
}
