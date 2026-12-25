import { Vector3 } from 'three';
import { dir, PLANET_RADIUS, SEA_RADIUS } from '../chapter/data';
import { sphereTangent } from '../sphere';
import {
  arcadeShop, brickTreePlanter, buildTieredLighthouse, cbdTower, diningSet, drinkCrates,
  foodCart, handshakeBuilding, lanternString, mix, NeonSignBatch, parkedBike, pottedPlants,
  powerWireSpan, shade, streetBench, trafficSignal, trashBin, utilityPole, vendingMachine,
  type NeonSignKey,
} from './citykit';
import { frameRoot, Part, type Ctx, type Kit } from './context';
import { DEG, makeFrame } from './frame';
import { addHalo } from './halos';
import { groundAt, slerp, subDir, walk } from './layout';
import { GLOW } from './materials';
import { C, WALLS } from './palette';
import { addWeldedWalkableStrip } from './roads';
import { terrainHeight } from './terrain';

/* ============================================================================
 * 1. NIGHT MARKET (`nightmarket`, lat 0, lon 0) — 夜市烧烤街 (SPAWN HUB!)
 *    Stations: `shop_bbq`, `shop_noodle`, `shop_coffee`, `drop_market_roof`
 * ========================================================================== */
function buildNightMarket(ctx: Ctx, signs: NeonSignBatch): void {
  // Frame aligned along equatorial boulevard: +Z = East (+lon), +X = North (+lat)
  const frame = ctx.b.place(0, 0, 90);
  const k = ctx.b.kit(frame, 'nightmarket').bent();

  // Wide continuous granite-tiled dining & arcade plazas covering BOTH sides (`halo: 0`!)
  ctx.ground.paved(frame, 1.9, 9.8, -8.8, 9.6, [C.sidewalk, C.sidewalkLight, mix(C.sidewalk, C.stoneDark, 0.22)], {
    cell: 0.72,
    seed: 11,
    style: { rough: 0.04, halo: 0.0, layer: 1 },
  });
  ctx.ground.paved(frame, -9.8, -1.9, -8.8, 9.6, [C.sidewalk, C.sidewalkLight, mix(C.sidewalk, C.stoneDark, 0.22)], {
    cell: 0.72,
    seed: 19,
    style: { rough: 0.04, halo: 0.0, layer: 1 },
  });

  // Rider spawns in the NORTH/INNER lane (`x = +0.52, z = -3.4`) facing East into the neon arch
  // so oncoming city traffic cruising the SOUTH/OUTER lane (`x = -0.84`) glides past cleanly!
  const spawnPos = k.p(0.52, k.groundY(0.52, -3.4) + 0.03, -3.4);
  ctx.b.spawn = {
    position: spawnPos,
    normal: spawnPos.clone().normalize(),
    forward: sphereTangent(spawnPos.clone().normalize(), frame.forward),
  };

  // Grand refined `深夜大排档` Chinese night-market overhead steel archway at z = -1.0 (6.4u clear span!)
  const archZ = -1.0;
  for (const sgn of [-1, 1]) {
    const px = sgn * 3.15;
    const py = k.groundY(px, archZ);
    k.s.box(0.36, 0.34, 0.36, px, py + 0.17, archZ, C.stoneDark, { jitter: 0 });
    k.s.cyl(0.12, 3.55, px, py + 0.2, archZ, C.lanternRed, { seg: 8 });
    k.s.box(0.28, 0.08, 0.28, px, py + 3.68, archZ, C.roadYellow, { noFooting: true, jitter: 0 });
    k.c.cyl(0.18, 3.6, px, py, archZ);
  }
  const archTopY = Math.max(k.groundY(-3.15, archZ), k.groundY(3.15, archZ)) + 3.58;
  k.s.box(6.65, 0.18, 0.18, 0, archTopY, archZ, C.lanternRed, { noFooting: true, jitter: 0 });
  k.s.box(6.45, 0.06, 0.22, 0, archTopY + 0.14, archZ, C.roadYellow, { noFooting: true, jitter: 0 });
  signs.add(ctx, k, 'nightMarketArch', {
    x: 0,
    y: archTopY + 0.50,
    z: archZ,
    w: 2.85,
    h: 0.86,
    yaw: Math.PI,
    haloChannel: GLOW.lanterns,
    pointLightColor: '#ffae42',
    lightRadius: 8.6,
  });

  // Authentic Chinese street utility poles + sagging overhead power wires & criss-crossing red lanterns!
  const poleZs = [-5.4, 2.5, 6.2];
  for (let pi = 0; pi < poleZs.length; pi++) {
    const pz = poleZs[pi];
    for (const px of [-3.15, 3.15]) {
      utilityPole(k, px, pz, px > 0 ? -Math.PI * 0.5 : Math.PI * 0.5, pi === 0 && px < 0);
    }
    const yL = k.groundY(-3.15, pz) + 4.45;
    const yR = k.groundY(3.15, pz) + 4.45;
    lanternString(k, -3.15, yL, pz, 3.15, yR, pz, 0.34, 5, 'red');
    if (pi + 1 < poleZs.length) {
      const nextZ = poleZs[pi + 1];
      for (const px of [-3.15, 3.15]) {
        powerWireSpan(k, px, k.groundY(px, pz) + 4.55, pz, px, k.groundY(px, nextZ) + 4.55, nextZ, 0.30);
      }
      // Diagonal warm bulb festoon strings crisscrossing cleanly ABOVE the follow camera!
      lanternString(k,
        pi % 2 === 0 ? -3.15 : 3.15,
        k.groundY(pi % 2 === 0 ? -3.15 : 3.15, pz) + 4.48,
        pz,
        pi % 2 === 0 ? 3.15 : -3.15,
        k.groundY(pi % 2 === 0 ? 3.15 : -3.15, nextZ) + 4.48,
        nextZ,
        0.38,
        6,
        'bulbs',
      );
    }
  }

  // --- NORTH ROW (+X): Shoulder-to-shoulder Chinese Arcade Shops (`骑楼夜市商铺`) + Backing Walk-ups! ---
  // 1) `老张炭火烧烤` (`shop_bbq`)
  arcadeShop(ctx, k, {
    x: 4.95,
    z: 0.75,
    yaw: -Math.PI * 0.5,
    w: 3.1,
    d: 2.35,
    wallColor: C.wallOchre,
    awningA: C.lanternRed,
    awningB: C.roadWhite,
    fasciaSign: 'bbq',
    bladeSign: 'bbq',
    bladeSide: -1,
    signs,
    haloChannel: GLOW.skyLantern,
    lightColor: '#ff7d38',
    seed: 101,
  });

  // 2) `阿婆螺蛳粉` (`shop_noodle`)
  arcadeShop(ctx, k, {
    x: 4.95,
    z: 4.65,
    yaw: -Math.PI * 0.5,
    w: 3.1,
    d: 2.35,
    wallColor: C.wallPeach,
    awningA: C.neonPink,
    awningB: C.wallCream,
    fasciaSign: 'noodle',
    bladeSign: 'crayfish',
    bladeSide: -1,
    signs,
    haloChannel: GLOW.starflowers,
    lightColor: '#ff5d96',
    seed: 102,
  });

  // 3) West flank shop (`深夜糖水`) & East flank shop (`潮汕牛肉`) framing the street edge tightly!
  arcadeShop(ctx, k, {
    x: 5.05,
    z: -3.25,
    yaw: -Math.PI * 0.5,
    w: 3.0,
    d: 2.3,
    wallColor: C.wallCream,
    awningA: C.neonAmber,
    awningB: C.roadWhite,
    fasciaSign: 'dessert',
    bladeSign: 'shaxian',
    bladeSide: 1,
    signs,
    haloChannel: GLOW.lanterns,
    seed: 103,
  });

  handshakeBuilding(ctx, k, {
    x: 5.25,
    z: 8.35,
    yaw: -Math.PI * 0.5,
    w: 3.0,
    d: 2.4,
    h: 4.2,
    wallColor: C.wallTileBlue,
    groundMode: 'shop',
    awningA: C.lanternRed,
    bladeSign: 'beefHotpot',
    bladeSide: -1,
    signs,
    haloChannel: GLOW.skyLantern,
    seed: 104,
  });

  // Second-row urban backdrop walk-ups right behind North arcade shops (dense Chinese street canyon!)
  handshakeBuilding(ctx, k, {
    x: 8.1,
    z: -1.4,
    yaw: -Math.PI * 0.5,
    w: 3.4,
    d: 2.4,
    h: 4.7,
    wallColor: C.wallTileMint,
    groundMode: 'shutter',
    lite: true,
    seed: 105,
  });
  handshakeBuilding(ctx, k, {
    x: 8.1,
    z: 2.6,
    yaw: -Math.PI * 0.5,
    w: 3.5,
    d: 2.4,
    h: 5.1,
    wallColor: C.wallOchre,
    groundMode: 'door',
    lite: true,
    seed: 106,
  });
  handshakeBuilding(ctx, k, {
    x: 8.1,
    z: 6.4,
    yaw: -Math.PI * 0.5,
    w: 3.1,
    d: 2.3,
    h: 4.3,
    wallColor: C.wallPeach,
    groundMode: 'shutter',
    lite: true,
    seed: 107,
  });

  // Rich sidewalk street life along the North strip (strictly OFF the asphalt road!)
  foodCart(ctx, k, 3.45, -1.35, -Math.PI * 0.5, {
    awningA: C.lanternRed,
    signKey: 'crayfish',
    signs,
    haloChannel: GLOW.skyLantern,
  });
  diningSet(k, 3.65, 2.75, 0.12, true);
  diningSet(k, 3.65, -5.55, -0.18, true);
  parkedBike(k, 3.35, 6.45, 0.25, 'ebike', C.lanternRed);
  pottedPlants(k, 3.65, 0.10);
  trashBin(k, 3.35, -3.9, -Math.PI * 0.5);

  // --- SOUTH ROW (-X): `手冲冰美式` (`shop_coffee`) + `霸气奶茶` + Accessible Low Rooftop Terrace (`drop_market_roof`) ---
  arcadeShop(ctx, k, {
    x: -4.95,
    z: -1.35,
    yaw: Math.PI * 0.5,
    w: 3.0,
    d: 2.35,
    wallColor: C.wallTileBlue,
    awningA: C.cbdGlassLit,
    awningB: C.roadWhite,
    fasciaSign: 'coffee',
    bladeSign: 'coffee',
    bladeSide: 1,
    signs,
    haloChannel: GLOW.clockface,
    lightColor: '#48e6df',
    seed: 111,
  });

  arcadeShop(ctx, k, {
    x: -4.95,
    z: -4.85,
    yaw: Math.PI * 0.5,
    w: 2.95,
    d: 2.3,
    wallColor: C.wallCream,
    awningA: C.neonAmber,
    awningB: C.roadWhite,
    fasciaSign: 'milktea',
    bladeSign: 'milktea',
    bladeSide: -1,
    signs,
    haloChannel: GLOW.lanterns,
    lightColor: '#ffca52',
    seed: 112,
  });

  // Second-row south-west backdrop building for tight street framing
  handshakeBuilding(ctx, k, {
    x: -8.1,
    z: -3.2,
    yaw: Math.PI * 0.5,
    w: 3.5,
    d: 2.4,
    h: 4.5,
    wallColor: C.wallPeach,
    groundMode: 'door',
    lite: true,
    seed: 113,
  });
  handshakeBuilding(ctx, k, {
    x: -8.2,
    z: 1.4,
    yaw: Math.PI * 0.5,
    w: 3.2,
    d: 2.3,
    h: 4.0,
    wallColor: C.wallOchre,
    groundMode: 'shutter',
    lite: true,
    seed: 114,
  });

  // Street-life details on South sidewalk
  foodCart(ctx, k, -3.45, 0.72, Math.PI * 0.5, {
    awningA: C.cbdGlassLit,
    signKey: 'shaxian',
    signs,
    haloChannel: GLOW.clockface,
  });
  vendingMachine(ctx, k, -3.55, -3.15, Math.PI * 0.5);
  parkedBike(k, -3.30, -6.55, -0.3, 'shared', C.riderYellow);
  drinkCrates(k, -3.70, -0.1, 0.2, 2);

  // Accessible Low Rooftop Terrace (`drop_market_roof`) in its own plumb radial frame at (-5.2, +5.6)!
  const terraceH = 1.48;
  const tKit = ctx.b.on(frame, -5.2, 5.6, 0, 0, 'nightmarket').bent();
  ctx.b.buildings++;
  tKit.s.box(3.35, terraceH, 3.25, 0, terraceH * 0.5, 0, C.wallTileMint);
  tKit.s.box(3.52, 0.14, 3.42, 0, terraceH - 0.04, 0, C.sidewalkLight, { noFooting: true, jitter: 0 });
  tKit.c.box(3.26, terraceH - 0.14, 3.16, 0, (terraceH - 0.14) * 0.5, 0);
  // Warm illuminated ground-floor tea-lounge windows facing the road (+X)
  tKit.s.frame(0.10, 0.80, 2.25, 0.06, 1.68, 0.78, 0, C.iron, { noFooting: true, jitter: 0 });
  tKit.d.box(0.08, 0.72, 2.12, 1.69, 0.78, 0, C.windowWarm, { glow: GLOW.windows, noFooting: true, jitter: 0 });

  // Wide smooth welded timber access ramp climbing straight from local z = -4.95 up to terrace lip z = -1.60!
  const rampSlices: [Vector3, Vector3][] = [];
  const rSteps = 7;
  const rampHalfW = 0.96;
  for (let i = 0; i <= rSteps; i++) {
    const t = i / rSteps;
    const rz = -4.95 + t * 3.35;
    const lift = t === 0 ? -0.05 : t * terraceH;
    const lP = tKit.p(-rampHalfW, tKit.groundY(-rampHalfW, rz) + lift, rz);
    const rP = tKit.p(rampHalfW, tKit.groundY(rampHalfW, rz) + lift, rz);
    rampSlices.push([lP, rP]);
  }
  addWeldedWalkableStrip(ctx, rampSlices, {
    color: C.woodLight,
    zoneId: 'nightmarket',
    thickness: 0.14,
    sideColor: C.woodDark,
  });
  const deckSlices: [Vector3, Vector3][] = [];
  for (let i = 0; i <= 4; i++) {
    const dz = -1.62 + (i / 4) * 3.24;
    deckSlices.push([tKit.p(-1.68, terraceH, dz), tKit.p(1.68, terraceH, dz)]);
  }
  addWeldedWalkableStrip(ctx, deckSlices, {
    color: C.sidewalkLight,
    zoneId: 'nightmarket',
  });
  // Terrace perimeter iron railings + warm glowing string corner lanterns (West -Z entry wide open!)
  tKit.s.box(0.08, 0.44, 3.28, -1.64, terraceH + 0.22, 0, C.iron, { noFooting: true, jitter: 0 });
  tKit.s.box(0.08, 0.44, 3.28, 1.64, terraceH + 0.22, 0, C.iron, { noFooting: true, jitter: 0 });
  tKit.s.box(3.36, 0.44, 0.08, 0, terraceH + 0.22, 1.60, C.iron, { noFooting: true, jitter: 0 });
  tKit.s.cyl(0.05, 0.75, -1.52, terraceH, 1.50, C.iron, { seg: 5, noFooting: true });
  tKit.s.cyl(0.05, 0.75, 1.52, terraceH, 1.50, C.iron, { seg: 5, noFooting: true });
  tKit.d.ball(0.14, -1.52, terraceH + 0.80, 1.50, C.neonAmber, { glow: GLOW.lanterns, detail: 0 });
  tKit.d.ball(0.14, 1.52, terraceH + 0.80, 1.50, C.neonAmber, { glow: GLOW.lanterns, detail: 0 });
  lanternString(tKit, -1.52, terraceH + 0.76, 1.50, 1.52, terraceH + 0.76, 1.50, 0.22, 4, 'bulbs');
  ctx.b.addPointLight(tKit.p(0, terraceH + 1.25, 0), '#ffca52', 1.25, 7.0);

  // Brick tree planters at outer corners of Night Market plaza
  brickTreePlanter(k, 5.2, -7.1, 0.96, true);
  brickTreePlanter(k, -5.2, -7.4, 0.94, true);
  brickTreePlanter(k, 5.2, 10.6, 0.94, true);

  // --- Register Night Market Stations (`shop_bbq`, `shop_noodle`, `shop_coffee`, `drop_market_roof`) ---
  const anchorAt = (x: number, z: number, fx: number, fz: number, yLift = 0.02) => {
    const pos = k.p(x, k.groundY(x, z) + yLift, z);
    const n = pos.clone().normalize();
    const fwd = sphereTangent(n, new Vector3(fx, 0, fz).transformDirection(frame.matrix));
    return { position: pos, normal: n, forward: fwd };
  };

  ctx.b.stations.shop_bbq = anchorAt(2.45, 0.75, -1, 0);
  ctx.b.stations.shop_noodle = anchorAt(2.45, 4.65, -1, 0);
  ctx.b.stations.shop_coffee = anchorAt(-2.45, -1.35, 1, 0);
  const roofPos = tKit.p(0, terraceH + 0.03, 0.25);
  ctx.b.stations.drop_market_roof = {
    position: roofPos,
    normal: roofPos.clone().normalize(),
    forward: sphereTangent(roofPos.clone().normalize(), new Vector3(0, 0, -1).transformDirection(tKit.frame.matrix)),
  };
}

/* ============================================================================
 * 2. URBAN VILLAGE (`village`, lat 28, lon -42) — 城中村握手楼
 *    Station: `drop_village` (accessible via wide welded exterior walk-up stairs!)
 * ========================================================================== */
function buildVillage(ctx: Ctx, signs: NeonSignBatch): void {
  // Aligned parallel to mainRing `(24, -62) -> (19, -42)` (`bearing = 202°`) so the entire
  // 9-building handshake courtyard sits cleanly NORTH of the boulevard with ZERO road intrusion!
  const frame = ctx.b.place(30.8, -39.5, 202);
  const k = ctx.b.kit(frame, 'village').bent();

  // Dense concrete & stone alleyway paving covering the entire urban village block (`halo: 0`)
  ctx.ground.paved(frame, -7.2, 7.2, -7.2, 4.4, [C.sidewalk, shade(C.sidewalk, -0.09), C.stoneLight], {
    cell: 0.62,
    seed: 23,
    style: { rough: 0.05, halo: 0.0, layer: 1 },
  });

  // 9 Tightly-packed Chinese "handshake buildings" (`握手楼`) with balconies, AC units, tanks & neon blades!
  handshakeBuilding(ctx, k, {
    x: -3.45,
    z: -1.85,
    yaw: Math.PI * 0.49,
    w: 2.95,
    d: 2.30,
    h: 4.8,
    wallColor: C.wallTileBlue,
    groundMode: 'shop',
    awningA: C.lanternRed,
    bladeSign: 'pharmacy',
    bladeSide: 1,
    signs,
    haloChannel: GLOW.harbor,
    seed: 201,
  });
  handshakeBuilding(ctx, k, {
    x: 3.55,
    z: -1.65,
    yaw: -Math.PI * 0.49,
    w: 3.00,
    d: 2.30,
    h: 5.2,
    wallColor: C.wallPeach,
    groundMode: 'shop',
    awningA: C.cbdGlass,
    bladeSign: 'barber',
    bladeSide: -1,
    signs,
    haloChannel: GLOW.starflowers,
    seed: 202,
  });
  handshakeBuilding(ctx, k, {
    x: -3.35,
    z: 1.25,
    yaw: Math.PI * 0.47,
    w: 2.75,
    d: 2.15,
    h: 4.0,
    wallColor: C.wallCream,
    groundMode: 'shop',
    awningA: C.neonAmber,
    fasciaSign: 'changfen',
    bladeSign: 'changfen',
    bladeSide: 1,
    signs,
    haloChannel: GLOW.lanterns,
    lightColor: '#ffbb56',
    seed: 203,
  });
  handshakeBuilding(ctx, k, {
    x: 3.45,
    z: 1.35,
    yaw: -Math.PI * 0.47,
    w: 2.75,
    d: 2.15,
    h: 4.3,
    wallColor: C.wallTileMint,
    groundMode: 'shutter',
    bladeSign: 'hardware',
    bladeSide: -1,
    signs,
    haloChannel: GLOW.clockface,
    seed: 204,
  });

  // Outer-shoulder dense handshake blocks tucked safely NORTH of the ring road curve!
  handshakeBuilding(ctx, k, {
    x: -6.2,
    z: -1.4,
    yaw: Math.PI * 0.5,
    w: 3.0,
    d: 2.25,
    h: 4.4,
    wallColor: C.wallOchre,
    groundMode: 'door',
    lite: true,
    seed: 205,
  });
  handshakeBuilding(ctx, k, {
    x: 6.1,
    z: -2.4,
    yaw: -Math.PI * 0.5,
    w: 3.0,
    d: 2.25,
    h: 4.6,
    wallColor: C.wallTileBlue,
    groundMode: 'shutter',
    lite: true,
    seed: 206,
  });
  handshakeBuilding(ctx, k, {
    x: -4.1,
    z: -5.2,
    yaw: 0.08,
    w: 3.1,
    d: 2.4,
    h: 5.5,
    wallColor: C.wallPeach,
    groundMode: 'door',
    lite: true,
    seed: 207,
  });
  handshakeBuilding(ctx, k, {
    x: 4.1,
    z: -5.1,
    yaw: -0.08,
    w: 3.1,
    d: 2.4,
    h: 5.0,
    wallColor: C.wallCream,
    groundMode: 'shutter',
    lite: true,
    seed: 208,
  });

  // Hero North Walk-up Apartment (`z = -4.25`) with glowing 2nd-floor customer doorway!
  const hero = handshakeBuilding(ctx, k, {
    x: 0.0,
    z: -4.25,
    yaw: 0,
    w: 4.1,
    d: 2.5,
    h: 5.4,
    wallColor: C.wallOchre,
    groundMode: 'door',
    seed: 209,
  });

  // Crisscrossing overhead power wires & colorful laundry lines between handshake facades!
  for (const [lh, lz] of [[3.85, -0.85], [4.35, 1.05]] as [number, number][]) {
    k.s.cable(-2.25, lh, lz, 2.35, lh + 0.08, lz + 0.25, 0.34, 0.015, C.iron, 6);
    const cloths = [C.roadWhite, C.cbdGlassLit, C.neonPink, C.riderYellow, C.wallTileMint];
    for (let i = 0; i < 4; i++) {
      const t = (i + 1) / 5;
      const lx = -2.25 + 4.6 * t;
      const ly = lh - 0.34 * 4 * t * (1 - t);
      k.f.box(0.28, 0.38, 0.03, lx, ly - 0.20, lz + 0.25 * t, cloths[(i + Math.round(lh)) % cloths.length], {
        sway: 0.45,
        swayHeight: 0.38,
        noFooting: true,
        jitter: 0,
      });
    }
  }
  lanternString(k, -2.15, 3.15, 2.7, 2.25, 3.15, 2.7, 0.36, 5, 'bulbs');

  // Authentic village alley street life tucked cleanly inside courtyard (clear of ring road & stairs!)
  parkedBike(k, -2.05, 2.95, 0.4, 'ebike', C.lanternRed);
  parkedBike(k, 2.05, 2.85, -0.5, 'ebike', C.cbdGlassLit);
  drinkCrates(k, -2.10, 0.45, 0.1, 3);
  pottedPlants(k, 2.00, 0.30);
  trashBin(k, 2.05, 3.55, -Math.PI * 0.5);
  brickTreePlanter(k, -4.4, 2.9, 0.88, true);
  brickTreePlanter(k, 4.1, 2.8, 0.88, true);

  // --- WIDE WELDED WALKABLE EXTERIOR STAIR RAMP up to 2nd-floor balcony (`drop_village`) ---
  const landH = 1.74;
  const landZ = -1.75;
  const landY = k.groundY(0, landZ) + landH;

  const landSlices: [Vector3, Vector3][] = [];
  for (let i = 0; i <= 4; i++) {
    const lz = -2.95 + (i / 4) * 2.40;
    landSlices.push([k.p(-1.38, landY, lz), k.p(1.38, landY, lz)]);
  }
  addWeldedWalkableStrip(ctx, landSlices, {
    color: C.sidewalkLight,
    zoneId: 'village',
    thickness: 0.16,
    sideColor: C.iron,
  });
  for (const sx of [-1.22, 1.22]) {
    k.s.cyl(0.085, landH + 0.1, sx, k.groundY(sx, -0.7), -0.7, C.iron, { seg: 6 });
  }
  // Glowing customer apartment door right on the hero wall facing the 2nd-floor landing!
  hero.s.box(0.96, 1.44, 0.10, 0, landH + 0.72, 1.26, C.woodDark, { noFooting: true, jitter: 0 });
  hero.d.box(0.56, 0.46, 0.08, 0, landH + 1.06, 1.32, C.windowWarm, { glow: GLOW.windows, noFooting: true, jitter: 0 });
  hero.d.ball(0.11, 0, landH + 1.62, 1.38, C.neonAmber, { glow: GLOW.lanterns, detail: 0 });
  addHalo(k.p(0, landY + 1.62, -2.8), 0.92, GLOW.lanterns);

  const stairSlices: [Vector3, Vector3][] = [];
  const sSteps = 8;
  const stairHalfW = 0.92;
  for (let i = 0; i <= sSteps; i++) {
    const t = i / sSteps;
    const sz = 3.40 - t * 3.95;
    const lift = t === 0 ? -0.05 : t * landH;
    stairSlices.push([
      k.p(-stairHalfW, k.groundY(-stairHalfW, sz) + lift, sz),
      k.p(stairHalfW, k.groundY(stairHalfW, sz) + lift, sz),
    ]);
  }
  addWeldedWalkableStrip(ctx, stairSlices, {
    color: C.stoneLight,
    zoneId: 'village',
    thickness: 0.14,
    sideColor: C.iron,
  });

  // Visual step treads & slim steel handrails (purely visual — never snag!)
  for (let i = 1; i < sSteps; i++) {
    const t = i / sSteps;
    const sz = 3.40 - t * 3.95;
    const sy = k.groundY(0, sz) + t * landH;
    k.s.box(stairHalfW * 1.94, 0.045, 0.13, 0, sy + 0.02, sz, C.iron, { noFooting: true, jitter: 0 });
  }
  const railSlope = Math.atan2(landH, 3.95);
  for (const sgn of [-1, 1]) {
    k.s.rod(sgn * (stairHalfW + 0.04), k.groundY(sgn * stairHalfW, 3.25) + 0.72, 3.25,
      sgn * (stairHalfW + 0.04), landY + 0.72, -0.55, 0.03, C.iron, { seg: 5 });
    k.s.box(0.06, 0.62, 2.2, sgn * 1.34, landY + 0.34, -1.75, C.iron, { noFooting: true, jitter: 0 });
    k.d.box(0.10, 0.12, 0.10, sgn * (stairHalfW + 0.05), k.groundY(0, 1.42) + landH * 0.5 + 0.78, 1.42, C.neonAmber, {
      glow: GLOW.lanterns,
      rot: [railSlope, 0, 0],
      noFooting: true,
    });
  }

  ctx.b.addPointLight(k.p(0, landY + 1.5, landZ), '#ffc462', 1.4, 8.2);
  ctx.b.addPointLight(k.p(0, 2.8, 2.8), '#ffaa4a', 1.25, 7.8);

  const dropPos = k.p(0, landY + 0.03, landZ);
  ctx.b.stations.drop_village = {
    position: dropPos,
    normal: dropPos.clone().normalize(),
    forward: sphereTangent(dropPos.clone().normalize(), frame.forward),
  };
}

/* ============================================================================
 * 3. CBD GLASS SKYSCRAPERS (`cbd`, lat 26, lon 44) — CBD 写字楼
 *    Station: `drop_cbd` (sleek corporate granite plaza!)
 * ========================================================================== */
function buildCBD(ctx: Ctx, signs: NeonSignBatch): void {
  const frame = ctx.b.place(26, 44, 180); // +Z points South toward the ring road at lat 19, lon 44!
  const k = ctx.b.kit(frame, 'cbd').bent();

  // Expansive sleek granite corporate plaza (`halo: 0`!)
  ctx.ground.paved(frame, -8.4, 8.4, -7.6, 5.2, [C.sidewalkLight, C.sidewalk, mix(C.cbdFrame, C.sidewalkLight, 0.66)], {
    cell: 0.88,
    seed: 31,
    style: { rough: 0.04, halo: 0.0, layer: 1 },
  });

  // 8 Staggered Dramatic Glass Curtain-Wall Skyscrapers forming an unforgettable skyline!
  cbdTower(ctx, k, { x: -0.2, z: -4.2, w: 3.1, d: 2.6, h: 8.1, yaw: 0.04, crown: 'step', seed: 301 });
  cbdTower(ctx, k, { x: -3.9, z: -2.6, w: 2.5, d: 2.3, h: 6.5, yaw: 0.20, crown: 'slant', seed: 302 });
  cbdTower(ctx, k, { x: 3.7, z: -2.7, w: 2.6, d: 2.3, h: 7.0, yaw: -0.16, crown: 'spire', seed: 303 });
  cbdTower(ctx, k, { x: -5.0, z: 0.8, w: 2.3, d: 2.1, h: 5.0, yaw: 0.34, crown: 'twin', seed: 304 });
  cbdTower(ctx, k, { x: 4.9, z: 1.0, w: 2.3, d: 2.1, h: 5.3, yaw: -0.30, crown: 'slant', seed: 305 });
  // Second-tier skyline towers behind the plaza so the CBD looks genuinely metropolitan!
  cbdTower(ctx, k, { x: -4.6, z: -6.2, w: 2.6, d: 2.3, h: 7.4, yaw: 0.12, crown: 'spire', lite: true, seed: 306 });
  cbdTower(ctx, k, { x: 4.4, z: -6.1, w: 2.7, d: 2.4, h: 6.8, yaw: -0.10, crown: 'step', lite: true, seed: 307 });
  cbdTower(ctx, k, { x: 7.4, z: -1.6, w: 2.3, d: 2.1, h: 4.8, yaw: -0.42, crown: 'twin', lite: true, seed: 308 });

  // Crisp glowing rooftop `CBD 中心` neon signboard facing South over the plaza & road!
  signs.add(ctx, k, 'cbdCenter', {
    x: -0.2,
    y: 7.92,
    z: -2.75,
    w: 2.55,
    h: 0.90,
    haloChannel: GLOW.clockface,
    pointLightColor: '#56d8e8',
    lightRadius: 9.2,
  });

  // Corporate plaza drop-off circle (`H` landing pad) right in the wide open center (`z = +1.0`)!
  const padY = k.groundY(0, 1.0) + 0.032;
  ctx.ground.disc(subDir(frame, 0, 1.0), 1.80, 1.80, C.cbdFrame, {
    style: { rough: 0.03, halo: 0.0, mottle: 0.10, layer: 2 },
  });
  k.d.box(0.24, 0.025, 1.25, -0.45, padY, 1.0, C.roadYellow, { glow: GLOW.hearth, noFooting: true, jitter: 0 });
  k.d.box(0.24, 0.025, 1.25, 0.45, padY, 1.0, C.roadYellow, { glow: GLOW.hearth, noFooting: true, jitter: 0 });
  k.d.box(0.92, 0.025, 0.24, 0, padY, 1.0, C.roadYellow, { glow: GLOW.hearth, noFooting: true, jitter: 0 });

  // Refined corporate plaza street furniture (tucked cleanly inside plaza NORTH of mainRing!)
  brickTreePlanter(k, -2.95, 1.55, 0.94, false);
  brickTreePlanter(k, 2.95, 1.55, 0.94, false);
  streetBench(k, -2.45, 0.05, Math.PI * 0.5, true);
  streetBench(k, 2.45, 0.05, -Math.PI * 0.5, true);
  vendingMachine(ctx, k, -2.6, -1.55, Math.PI * 0.35);
  parkedBike(k, 2.95, -1.35, -0.4, 'shared', C.riderYellow);
  parkedBike(k, 3.35, -0.75, -0.3, 'shared', C.cbdGlassLit);
  trashBin(k, -3.5, 1.85, 0);

  ctx.b.addPointLight(k.p(0, 3.4, 0.8), '#78e4f0', 1.35, 9.6);
  ctx.b.addPointLight(k.p(-2.5, 4.6, -2.2), '#ffd26b', 1.25, 9.0);

  const dropPos = k.p(0, k.groundY(0, 1.0) + 0.03, 1.0);
  ctx.b.stations.drop_cbd = {
    position: dropPos,
    normal: dropPos.clone().normalize(),
    forward: sphereTangent(dropPos.clone().normalize(), frame.forward),
  };
}

/* ============================================================================
 * 4. SUBWAY & 24H CONVENIENCE STORE (`subway`, lat -4, lon 94) — 地铁口便利店
 *    Stations: `shop_store`, `drop_subway`
 * ========================================================================== */
function buildSubway(ctx: Ctx, signs: NeonSignBatch): void {
  const frame = ctx.b.place(-4, 94, 104); // +Z = ESE, +X = NNE
  const k = ctx.b.kit(frame, 'subway').bent();

  // Bright continuous tiled transit plazas on BOTH sides of the ring road (`halo: 0`)
  ctx.ground.paved(frame, 1.9, 8.6, -7.2, 7.2, [C.sidewalkLight, C.sidewalk], {
    cell: 0.72,
    seed: 41,
    style: { rough: 0.04, halo: 0.0, layer: 1 },
  });
  ctx.ground.paved(frame, -8.6, -1.9, -7.2, 7.2, [C.sidewalkLight, C.sidewalk], {
    cell: 0.72,
    seed: 43,
    style: { rough: 0.04, halo: 0.0, layer: 1 },
  });

  // --- NORTH SIDE (+X): Iconic `24H 便利店` Illuminated Glass Storefront (`shop_store`) ---
  const store = k.down(4.65, -0.5, -Math.PI * 0.5);
  ctx.b.buildings++;
  const sw = 3.55;
  const sd = 2.45;
  const sh = 2.40;
  store.s.box(sw, sh, sd, 0, sh * 0.5, 0, C.white);
  store.s.box(sw + 0.14, 0.14, sd + 0.18, 0, 0.07, 0.05, C.sidewalkLight, { jitter: 0 });
  store.c.box(sw + 0.12, sh + 0.2, sd + 0.12, 0, sh * 0.5, 0);

  // Signature horizontal tricolor convenience-store neon fascia band
  store.d.box(sw + 0.20, 0.13, sd + 0.20, 0, sh - 0.10, 0, C.neonGreen, { glow: GLOW.harbor, noFooting: true, jitter: 0 });
  store.d.box(sw + 0.22, 0.13, sd + 0.22, 0, sh - 0.25, 0, C.neonOrange, { glow: GLOW.skyLantern, noFooting: true, jitter: 0 });
  store.d.box(sw + 0.20, 0.13, sd + 0.20, 0, sh - 0.40, 0, C.neonCyan, { glow: GLOW.clockface, noFooting: true, jitter: 0 });
  store.s.box(sw + 0.28, 0.16, sd + 0.28, 0, sh + 0.06, 0, C.cbdFrame, { noFooting: true, jitter: 0 });

  // Huge glowing glass storefront + sliding door mullions + warm snack shelves inside
  store.d.box(sw * 0.86, 1.50, 0.08, 0, 0.84, sd * 0.5 + 0.03, C.windowWarm, { glow: GLOW.windows, noFooting: true, jitter: 0 });
  for (const mx of [-0.62, 0, 0.62]) {
    store.s.box(0.06, 1.52, 0.12, mx, 0.84, sd * 0.5 + 0.06, C.iron, { noFooting: true, jitter: 0 });
  }
  store.s.box(0.62, 0.34, 0.45, -0.82, sh + 0.30, -0.2, C.acWhite, { noFooting: true });
  store.s.box(0.55, 0.34, 0.45, 0.72, sh + 0.30, 0.1, C.acWhite, { noFooting: true });

  signs.add(ctx, store, 'store24h', {
    x: 0,
    y: sh + 0.62,
    z: sd * 0.5 + 0.10,
    w: 2.55,
    h: 0.82,
    haloChannel: GLOW.harbor,
    pointLightColor: '#62f2d8',
    lightRadius: 8.6,
  });

  // Flanking commercial arcade shops & walk-ups wrapping the Subway transit square shoulder-to-shoulder!
  arcadeShop(ctx, k, {
    x: 5.05,
    z: -4.45,
    yaw: -Math.PI * 0.5,
    w: 3.1,
    d: 2.35,
    wallColor: C.wallOchre,
    awningA: C.lanternRed,
    fasciaSign: 'oldNoodle',
    bladeSign: 'oldNoodle',
    bladeSide: 1,
    signs,
    haloChannel: GLOW.lanterns,
    seed: 401,
  });
  handshakeBuilding(ctx, k, {
    x: 5.15,
    z: 4.35,
    yaw: -Math.PI * 0.5,
    w: 3.2,
    d: 2.35,
    h: 4.4,
    wallColor: C.wallTileBlue,
    groundMode: 'shop',
    awningA: C.neonGreen,
    bladeSign: 'netcafe',
    bladeSide: -1,
    signs,
    haloChannel: GLOW.clockface,
    seed: 402,
  });
  handshakeBuilding(ctx, k, {
    x: 7.9,
    z: -0.4,
    yaw: -Math.PI * 0.5,
    w: 3.8,
    d: 2.4,
    h: 5.1,
    wallColor: C.wallCream,
    groundMode: 'door',
    lite: true,
    seed: 403,
  });

  // --- SOUTH SIDE (-X): Sleek Arched Glass Metro Canopy (`地铁 A口`, `drop_subway`) ---
  const metro = k.down(-4.55, 0.8, Math.PI * 0.5);
  ctx.b.buildings++;
  metro.s.box(2.75, 2.18, 2.40, 0, 1.09, -0.2, C.cbdFrame);
  metro.c.box(2.85, 2.28, 2.50, 0, 1.14, -0.2);
  metro.s.box(3.05, 0.16, 2.90, 0, 2.24, -0.05, C.cbdGlassLit, { rot: [-0.08, 0, 0], noFooting: true, jitter: 0 });
  metro.d.box(2.96, 0.12, 0.14, 0, 2.14, 1.34, C.neonGreen, { glow: GLOW.harbor, noFooting: true, jitter: 0 });
  metro.d.box(1.98, 1.50, 0.08, 0, 0.82, 1.01, C.windowCyan, { glow: GLOW.clockface, noFooting: true, jitter: 0 });
  metro.s.box(0.08, 0.92, 0.36, -0.76, 0.46, 1.14, C.iron);
  metro.s.box(0.08, 0.92, 0.36, 0.76, 0.46, 1.14, C.iron);

  signs.add(ctx, metro, 'subwayA', {
    x: 0,
    y: 2.82,
    z: 1.18,
    w: 2.10,
    h: 0.78,
    haloChannel: GLOW.harbor,
    pointLightColor: '#40f2a2',
    lightRadius: 8.6,
  });

  // Flanking South transit buildings (`鲜果茶` + `足浴推拿`!)
  arcadeShop(ctx, k, {
    x: -5.05,
    z: -3.55,
    yaw: Math.PI * 0.5,
    w: 3.0,
    d: 2.35,
    wallColor: C.wallTileMint,
    awningA: C.neonGreen,
    fasciaSign: 'fruitTea',
    bladeSign: 'fruitTea',
    bladeSide: -1,
    signs,
    haloChannel: GLOW.harbor,
    seed: 404,
  });
  handshakeBuilding(ctx, k, {
    x: -5.15,
    z: 4.55,
    yaw: Math.PI * 0.5,
    w: 3.1,
    d: 2.35,
    h: 4.3,
    wallColor: C.wallPeach,
    groundMode: 'shop',
    awningA: C.neonPink,
    bladeSign: 'footSpa',
    bladeSide: 1,
    signs,
    haloChannel: GLOW.starflowers,
    seed: 405,
  });

  // Transit square street life: traffic signal, vending machine, shared bike dock, trash bin & brick tree planters!
  trafficSignal(k, 2.55, 2.75, -Math.PI * 0.5);
  vendingMachine(ctx, k, 3.25, 1.85, -Math.PI * 0.5);
  parkedBike(k, 3.25, -2.55, -0.2, 'shared', C.riderYellow);
  parkedBike(k, 3.65, -2.25, -0.25, 'shared', C.cbdGlassLit);
  parkedBike(k, -3.25, 2.75, 0.3, 'shared', C.riderYellow);
  trashBin(k, -3.15, -1.25, Math.PI * 0.5);
  brickTreePlanter(k, 4.4, -6.5, 0.94, false);
  brickTreePlanter(k, -4.4, -6.2, 0.94, false);

  const storePos = k.p(2.45, k.groundY(2.45, -0.5) + 0.03, -0.5);
  ctx.b.stations.shop_store = {
    position: storePos,
    normal: storePos.clone().normalize(),
    forward: sphereTangent(storePos.clone().normalize(), new Vector3(-1, 0, 0).transformDirection(frame.matrix)),
  };

  const subPos = k.p(-2.45, k.groundY(-2.45, 0.8) + 0.03, 0.8);
  ctx.b.stations.drop_subway = {
    position: subPos,
    normal: subPos.clone().normalize(),
    forward: sphereTangent(subPos.clone().normalize(), new Vector3(1, 0, 0).transformDirection(frame.matrix)),
  };
}

/* ============================================================================
 * 5. OLD APARTMENTS (`apartments`, lat 14, lon 168) — 老小区楼梯房
 *    Station: `drop_apartments` (courtyard + miniature basketball court!)
 * ========================================================================== */
function buildApartments(ctx: Ctx, signs: NeonSignBatch): void {
  // Aligned parallel to mainRing `(1, 142) -> (8, 166) -> (18, -166)` (`bearing = 156°`) so
  // the `幸福小区` gate meets the north sidewalk cleanly with 100% obstacle-free road & traffic!
  const frame = ctx.b.place(19.6, 161.8, 156);
  const k = ctx.b.kit(frame, 'apartments').bent();

  // Expansive continuous neighborhood courtyard pavement (`halo: 0`)
  ctx.ground.paved(frame, -6.8, 6.8, -6.6, 4.4, [C.sidewalk, shade(C.sidewalk, -0.06), C.wallCream], {
    cell: 0.76,
    seed: 57,
    style: { rough: 0.05, halo: 0.0, layer: 1 },
  });

  // Miniature terracotta-red neighborhood basketball half-court on the West half!
  ctx.ground.paved(frame, -4.1, -0.5, -1.8, 2.1, [C.roofRust, shade(C.roofRust, 0.08)], {
    cell: 1.5,
    seed: 61,
    style: { rough: 0.02, halo: 0.0, mottle: 0.12, layer: 2 },
  });
  const courtY = k.groundY(-2.3, 0.15) + 0.035;
  k.s.box(3.45, 0.018, 0.08, -2.3, courtY, -1.65, C.roadWhite, { noFooting: true, jitter: 0 });
  k.s.box(3.45, 0.018, 0.08, -2.3, courtY, 1.95, C.roadWhite, { noFooting: true, jitter: 0 });
  k.s.box(3.45, 0.018, 0.08, -2.3, courtY, 0.15, C.roadWhite, { noFooting: true, jitter: 0 });
  for (const [hz, dirSign] of [[-1.55, 1], [1.85, -1]] as [number, number][]) {
    const hy = k.groundY(-2.3, hz);
    k.s.taper(-2.3, hy, hz, -2.3, hy + 1.85, hz, 0.06, 0.05, C.iron, { seg: 6 });
    k.s.box(0.82, 0.56, 0.06, -2.3, hy + 1.88, hz + dirSign * 0.14, C.roadWhite, { noFooting: true, jitter: 0 });
    k.s.box(0.38, 0.26, 0.08, -2.3, hy + 1.80, hz + dirSign * 0.16, C.lanternRed, { noFooting: true, jitter: 0 });
    k.d.box(0.28, 0.05, 0.26, -2.3, hy + 1.66, hz + dirSign * 0.30, C.neonOrange, { glow: GLOW.skyLantern, noFooting: true });
  }

  // 7 Warm nostalgic sloped-terracotta-roof Chinese walk-up apartment blocks framing the courtyard!
  const aptBlocks: {
    x: number; z: number; yaw: number; w: number; h: number; col: string; lite?: boolean; sign?: NeonSignKey;
  }[] = [
    { x: -0.3, z: -4.4, yaw: 0, w: 4.5, h: 4.1, col: C.wallOchre },
    { x: 4.2, z: -1.8, yaw: -Math.PI * 0.5, w: 3.6, h: 3.9, col: C.wallPeach },
    { x: 4.0, z: 1.5, yaw: -Math.PI * 0.5, w: 2.9, h: 3.6, col: C.wallOchre, sign: 'pharmacy' },
    { x: -5.0, z: -0.4, yaw: Math.PI * 0.5, w: 3.4, h: 3.8, col: C.wallCream },
    { x: -4.8, z: -4.1, yaw: Math.PI * 0.5, w: 3.1, h: 4.2, col: C.wallTileBlue, lite: true },
    { x: 4.4, z: -5.2, yaw: -0.25, w: 3.2, h: 4.4, col: C.wallTileMint, lite: true },
    { x: -0.2, z: -7.4, yaw: 0, w: 3.6, h: 3.9, col: C.wallPeach, lite: true },
  ];
  aptBlocks.forEach((ab, idx) => {
    handshakeBuilding(ctx, k, {
      x: ab.x,
      z: ab.z,
      yaw: ab.yaw,
      w: ab.w,
      d: 2.30,
      h: ab.h,
      wallColor: ab.col,
      roofColor: C.roofRust,
      slopedRoof: true,
      groundMode: idx === 2 ? 'shop' : 'door',
      bladeSign: ab.sign,
      bladeSide: -1,
      signs,
      haloChannel: GLOW.harbor,
      lite: ab.lite,
      seed: 500 + idx,
    });
  });

  // Welcoming `幸福小区` masonry entrance gate arch at South side (`z = +2.85`, cleanly north of ring road!)
  const gateZ = 2.85;
  for (const gx of [-2.35, 2.35]) {
    const gy = k.groundY(gx, gateZ);
    k.s.box(0.42, 3.45, 0.42, gx, gy + 1.72, gateZ, C.wallOchre);
    k.s.box(0.52, 0.22, 0.52, gx, gy + 3.50, gateZ, C.roofRust, { noFooting: true, jitter: 0 });
    k.c.box(0.46, 3.45, 0.46, gx, gy + 1.72, gateZ);
  }
  const gateTopY = Math.max(k.groundY(-2.35, gateZ), k.groundY(2.35, gateZ)) + 3.54;
  k.s.box(5.15, 0.22, 0.34, 0, gateTopY, gateZ, C.roofRust, { noFooting: true, jitter: 0 });
  signs.add(ctx, k, 'xingfuGate', {
    x: 0,
    y: gateTopY + 0.44,
    z: gateZ,
    w: 2.40,
    h: 0.80,
    haloChannel: GLOW.lanterns,
    pointLightColor: '#ffbf58',
    lightRadius: 8.6,
  });

  // Courtyard residential life: brick planter trees, bench, parked bikes & potted plants!
  brickTreePlanter(k, 2.15, -2.35, 0.94, true);
  brickTreePlanter(k, -3.25, -2.85, 0.90, true);
  streetBench(k, 2.45, -0.55, -Math.PI * 0.5, true);
  parkedBike(k, 2.35, 1.35, -0.45, 'ebike', C.riderYellow);
  parkedBike(k, 2.75, 1.85, -0.35, 'shared', C.cbdGlassLit);
  pottedPlants(k, -0.3, -2.9);
  ctx.b.addPointLight(k.p(1.0, 3.1, 0.3), '#ffc35e', 1.35, 8.8);

  const dropPos = k.p(1.35, k.groundY(1.35, 0.25) + 0.03, 0.25);
  ctx.b.stations.drop_apartments = {
    position: dropPos,
    normal: dropPos.clone().normalize(),
    forward: sphereTangent(dropPos.clone().normalize(), frame.forward),
  };
}

/* ============================================================================
 * 6. COASTAL BOARDWALK & TIERED LIGHTHOUSE (`coast`, lat -30, lon -14) — 海边观景灯塔
 *    Station: `drop_coast` (FLUSH boardwalk + stone embankment + tiered lighthouse!)
 * ========================================================================== */
function buildCoast(ctx: Ctx, signs: NeonSignBatch): void {
  const deckR = SEA_RADIUS + 0.36; // comfortably above shallow turquoise cove (`18.78u`)!

  // 1) Continuous Paved Stone Waterfront Promenade Terrace between Coastal Blvd & Embankment (`halo: 0`)
  const promFrame = ctx.b.place(-23.6, -14.0, 90);
  ctx.ground.paved(promFrame, -3.6, 2.2, -8.5, 8.8, [C.sidewalkLight, C.sidewalk, C.stone], {
    cell: 0.72,
    seed: 71,
    style: { rough: 0.04, halo: 0.0, layer: 1 },
  });

  // 2) Curved Coastal Wooden Boardwalk hugging the cove rim FLUSH against a dressed stone embankment!
  const bwPts = [
    dir(-29.2, -23.5),
    dir(-30.0, -19.0),
    dir(-30.2, -14.0),
    dir(-30.8, -9.2),
    dir(-32.0, -5.4),
  ];
  const bwArc: Vector3[] = [];
  for (let i = 0; i + 1 < bwPts.length; i++) {
    for (let s = 0; s < 5; s++) {
      bwArc.push(slerp(bwPts[i], bwPts[i + 1], s / 5));
    }
  }
  bwArc.push(bwPts[bwPts.length - 1].clone());

  const bwHalfW = 1.28;
  const bwSlices: [Vector3, Vector3][] = [];

  for (let i = 0; i < bwArc.length; i++) {
    const n = bwArc[i];
    const prev = bwArc[Math.max(0, i - 1)];
    const next = bwArc[Math.min(bwArc.length - 1, i + 1)];
    const tang = next.clone().sub(prev).projectOnPlane(n).normalize();
    const outToSea = new Vector3().crossVectors(tang, n).normalize();

    const nIn = walk(n, outToSea, -bwHalfW);
    const nOut = walk(n, outToSea, bwHalfW);
    const pIn = nIn.clone().multiplyScalar(deckR);
    const pOut = nOut.clone().multiplyScalar(deckR);
    bwSlices.push([pIn, pOut]);

    // Crisp dressed-stone embankment retaining coping flush along the landward boardwalk edge!
    if (i < bwArc.length - 1) {
      const fIn = makeFrame(pIn, tang);
      const ek = ctx.b.kit(fIn, 'coast');
      ek.s.box(0.32, 0.56, 0.92, -0.18, -0.22, 0.38, C.stone, { noFooting: true, jitter: 0 });
      ek.s.box(0.38, 0.08, 0.94, -0.18, 0.06, 0.38, C.sidewalkLight, { noFooting: true, jitter: 0 });
    }

    // Timber pilings, seaward railing posts & warm amber globe lamps
    if (i % 3 === 0) {
      const fPost = makeFrame(pOut, tang);
      const pk = ctx.b.kit(fPost, 'coast');
      pk.s.cyl(0.09, 1.32, 0, -1.24, 0, C.woodDark, { seg: 6 });
      pk.s.box(0.11, 0.74, 0.11, 0, 0.37, 0, C.woodDark, { noFooting: true, jitter: 0 });
      if (i % 6 === 0) {
        pk.s.cyl(0.052, 1.52, 0, 0, 0, C.iron, { seg: 6, noFooting: true });
        pk.d.ball(0.14, 0, 1.60, 0, C.neonAmber, { glow: GLOW.boat, detail: 1 });
        addHalo(pk.p(0, 1.60, 0), 1.08, GLOW.boat);
        ctx.b.addPointLight(pk.p(0, 1.68, 0), '#ffc258', 1.3, 7.8);
      }
      const fInPost = makeFrame(pIn, tang);
      ctx.b.kit(fInPost, 'coast').s.cyl(0.085, 1.15, 0, -1.12, 0, C.woodDark, { seg: 6 });
    }
  }

  addWeldedWalkableStrip(ctx, bwSlices, {
    color: C.wood,
    zoneId: 'coast',
    thickness: 0.16,
    sideColor: C.woodDark,
  });

  // Crisp seaward double wooden guardrail & timber fascia trim
  for (let i = 0; i + 1 < bwSlices.length; i++) {
    const a = bwSlices[i][1].clone().multiplyScalar((deckR + 0.68) / deckR);
    const b = bwSlices[i + 1][1].clone().multiplyScalar((deckR + 0.68) / deckR);
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const dirAB = b.clone().sub(a);
    const len = dirAB.length();
    const rf = makeFrame(mid, dirAB);
    const rk = ctx.b.kit(rf, 'coast');
    rk.s.box(0.08, 0.07, len + 0.04, 0, 0, 0, C.woodLight, { noFooting: true, jitter: 0 });
    rk.s.box(0.05, 0.05, len + 0.04, 0, -0.30, 0, C.woodDark, { noFooting: true, jitter: 0 });
  }

  // 3) FLUSH Stone & Timber Coastal Steps/Ramp joining Coastal Blvd SOUTH Sidewalk (-24.5, -14.0)
  //    smoothly down to the boardwalk inner coping (-27.6, -14.0) — ZERO asphalt or crosswalk overlap!
  const stepTop = dir(-24.4, -14.0);
  const stepBot = dir(-27.6, -14.0);
  const entrySlices: [Vector3, Vector3][] = [];
  const eSteps = 6;
  const eHalfW = 1.18;
  for (let i = 0; i <= eSteps; i++) {
    const t = i / eSteps;
    const n = slerp(stepTop, stepBot, t);
    const tang = stepBot.clone().sub(stepTop).projectOnPlane(n).normalize();
    const side = new Vector3().crossVectors(n, tang).normalize();
    const r0 = groundAt(stepTop).length() - 0.02;
    const rad = r0 * (1 - t) + (deckR - 0.01) * t;
    entrySlices.push([
      walk(n, side, -eHalfW).multiplyScalar(rad),
      walk(n, side, eHalfW).multiplyScalar(rad),
    ]);
  }
  addWeldedWalkableStrip(ctx, entrySlices, {
    color: C.sidewalkLight,
    zoneId: 'coast',
    thickness: 0.14,
    sideColor: C.stoneDark,
  });

  // Low dressed-stone wing-walls + subtle visual timber stair treads & warm top bollards flanking the entry!
  for (let i = 0; i < eSteps; i++) {
    const [l0, r0] = entrySlices[i];
    const [l1, r1] = entrySlices[i + 1];
    const mid = l0.clone().add(r0).add(l1).add(r1).multiplyScalar(0.25);
    const tang = l1.clone().sub(l0).normalize();
    const sf = makeFrame(mid, tang);
    const sk = ctx.b.kit(sf, 'coast');
    // Low stone side coping framing the flush ramp cleanly (purely visual — never snags!)
    sk.s.box(0.18, 0.24, 0.56, -(eHalfW + 0.08), 0.10, 0, C.stone, { noFooting: true, jitter: 0 });
    sk.s.box(0.18, 0.24, 0.56, eHalfW + 0.08, 0.10, 0, C.stone, { noFooting: true, jitter: 0 });
    // Flush timber inset step-tread accent
    if (i > 0) {
      sk.s.box(eHalfW * 1.88, 0.024, 0.14, 0, 0.014, 0, C.woodLight, { noFooting: true, jitter: 0 });
    }
  }
  // Warm stone lantern bollards marking the flush sidewalk entry
  const topFrame = makeFrame(groundAt(stepTop), stepBot.clone().sub(stepTop));
  const topK = ctx.b.kit(topFrame, 'coast');
  for (const sgn of [-1, 1]) {
    topK.s.box(0.26, 0.72, 0.26, sgn * (eHalfW + 0.18), 0.36, 0.05, C.stoneDark, { jitter: 0 });
    topK.d.ball(0.12, sgn * (eHalfW + 0.18), 0.80, 0.05, C.neonAmber, { glow: GLOW.lanterns, detail: 0 });
    addHalo(topK.p(sgn * (eHalfW + 0.18), 0.80, 0.05), 0.72, GLOW.lanterns);
  }

  // 4) Detailed Tiered Red-and-White Coastal Lighthouse on East Cove Jetty (`lat -33.6, lon -2.4`)!
  buildTieredLighthouse(ctx, -33.6, -2.4, 228);

  // 5) Two Charming Bobbing Wooden Cove Boats with Stern Lanterns!
  const boatConfigs: { lat: number; lon: number; bearing: number; hull: string; phase: number }[] = [
    { lat: -36.5, lon: -16.8, bearing: 42, hull: C.woodLight, phase: 0.4 },
    { lat: -37.2, lon: -10.2, bearing: -35, hull: C.wallCream, phase: 2.1 },
  ];
  for (let bi = 0; bi < boatConfigs.length; bi++) {
    const bc = boatConfigs[bi];
    const bDir = dir(bc.lat, bc.lon);
    const baseFrame = makeFrame(
      bDir.clone().multiplyScalar(SEA_RADIUS + 0.04),
      sphereTangent(bDir, dir(-30, -14).sub(bDir)),
    );
    const boatRoot = frameRoot(ctx, baseFrame);
    const boatPart = new Part(ctx, boatRoot, baseFrame, new Vector3(), 40 + bi);
    const bk = boatPart.kit;
    bk.s.box(0.76, 0.28, 1.55, 0, 0.14, 0, bc.hull, { rot: [0, bc.bearing * DEG, 0], noFooting: true });
    bk.s.box(0.58, 0.14, 1.15, 0, 0.26, 0, C.woodDark, { rot: [0, bc.bearing * DEG, 0], noFooting: true });
    bk.s.box(0.62, 0.08, 0.22, 0, 0.30, 0.12, C.wood, { rot: [0, bc.bearing * DEG, 0], noFooting: true });
    bk.d.ball(0.11, 0, 0.56, -0.58, C.neonAmber, { glow: GLOW.boat, rot: [0, bc.bearing * DEG, 0] });
    boatPart.mount();
    addHalo(bDir.clone().multiplyScalar(SEA_RADIUS + 0.60), 0.72, GLOW.boat);
    ctx.b.onUpdate(time => {
      boatPart.group.position.y = Math.sin(time * 1.45 + bc.phase) * 0.05;
      boatPart.group.rotation.z = Math.sin(time * 1.15 + bc.phase * 1.3) * 0.055;
      boatPart.group.rotation.x = Math.cos(time * 0.95 + bc.phase) * 0.035;
    });
  }

  // 6) Cozy Waterfront Cafes & Late-Night Shops along the North side of Coastal Blvd overlooking the Cove
  //    (positioned cleanly southeast at `-15.2, 6.2` so ZERO overlap occurs with Night Market!)
  const bayRow = ctx.b.place(-15.2, 6.2, 174); // faces South toward bay & lighthouse
  const bk = ctx.b.kit(bayRow, 'coast').bent();
  ctx.ground.paved(bayRow, -5.6, 5.6, -2.6, 2.2, [C.sidewalkLight, C.sidewalk], {
    cell: 0.75,
    seed: 75,
    style: { rough: 0.04, halo: 0.0, layer: 1 },
  });
  arcadeShop(ctx, bk, {
    x: -2.0,
    z: -0.9,
    yaw: 0,
    w: 3.0,
    d: 2.25,
    wallColor: C.wallCream,
    awningA: C.cbdGlassLit,
    fasciaSign: 'seaCafe',
    bladeSign: 'seaCafe',
    bladeSide: -1,
    signs,
    haloChannel: GLOW.clockface,
    lightColor: '#66e2ea',
    seed: 601,
  });
  arcadeShop(ctx, bk, {
    x: 1.5,
    z: -0.9,
    yaw: 0,
    w: 2.95,
    d: 2.25,
    wallColor: C.wallOchre,
    awningA: C.lanternRed,
    fasciaSign: 'midnightDiner',
    bladeSign: 'midnightDiner',
    bladeSide: 1,
    signs,
    haloChannel: GLOW.skyLantern,
    lightColor: '#ff8a42',
    seed: 602,
  });
  diningSet(bk, -2.0, 1.15, 0.15, false);
  diningSet(bk, 1.4, 1.15, -0.1, true);
  brickTreePlanter(bk, -4.4, 0.85, 0.90, true);

  // Register `drop_coast` cleanly on the wide scenic boardwalk viewing deck (`lat -30.2, lon -14.0`)!
  const coastDir = dir(-30.2, -14.0);
  const coastPos = coastDir.clone().multiplyScalar(deckR + 0.03);
  ctx.b.stations.drop_coast = {
    position: coastPos,
    normal: coastDir,
    forward: sphereTangent(coastDir, dir(-33.6, -2.4).sub(coastDir)),
  };
}

/* ============================================================================
 * 7. CONTINUOUS URBAN FABRIC BLOCKS (26+ Shoulder-to-Shoulder City Blocks!)
 *    Eliminates ALL empty voids across all 12 zones so the ENTIRE sphere feels
 *    like a bustling miniature Chinese night city from EVERY camera angle!
 * ========================================================================== */
function buildContinuousCityFabric(ctx: Ctx, signs: NeonSignBatch): void {
  const isSafeBuildingSpot = (n: Vector3, minRoadDist = 3.05): boolean => {
    if (terrainHeight(n) < SEA_RADIUS + 0.36) return false;
    if (ctx.ground.pathDistance(n) < minRoadDist) return false;
    // Keep strict buffer around all 10 stations, spawn & 3 shortcut ramps!
    const anchors = [
      ...Object.values(ctx.b.stations),
      ...(ctx.b.spawn ? [ctx.b.spawn] : []),
    ];
    for (const a of anchors) {
      if (!a) continue;
      if (Math.acos(Math.min(1, Math.max(-1, n.dot(a.normal)))) * PLANET_RADIUS < 3.6) return false;
    }
    for (const r of ctx.b.ramps) {
      if (Math.acos(Math.min(1, Math.max(-1, n.dot(r.normal)))) * PLANET_RADIUS < 4.2) return false;
    }
    // Keep outer trafficLoop completely clear!
    for (let i = 0; i < ctx.b.trafficLoop.length; i++) {
      const tp = ctx.b.trafficLoop[i];
      const arc = Math.acos(Math.min(1, Math.max(-1, n.dot(tp.clone().normalize())))) * PLANET_RADIUS;
      if (arc < 3.45) return false;
    }
    return true;
  };

  // Cohesive urban block definitions carpeting ALL interstitial districts across the 360° globe!
  interface CityBlockSpec {
    lat: number;
    lon: number;
    bearing: number;
    kind: 'walkup' | 'tower' | 'arcade';
    w: number;
    d: number;
    h: number;
    color: string;
    sign?: NeonSignKey;
    lite?: boolean;
  }

  const cityBlocks: CityBlockSpec[] = [
    // --- Central-North Plaza Corridor (between Night Market, Village & CBD — visible on Title & Overview!) ---
    { lat: 14.5, lon: -16.5, bearing: 170, kind: 'walkup', w: 3.1, d: 2.3, h: 4.3, color: WALLS[0], sign: 'shaxian' },
    { lat: 15.8, lon: -6.5,  bearing: 180, kind: 'arcade', w: 3.0, d: 2.3, h: 3.1, color: WALLS[1], sign: 'beefHotpot' },
    { lat: 16.0, lon: 4.5,   bearing: 180, kind: 'walkup', w: 3.2, d: 2.3, h: 4.6, color: WALLS[2], sign: 'dessert' },
    { lat: 15.5, lon: 15.5,  bearing: 192, kind: 'walkup', w: 3.0, d: 2.3, h: 4.4, color: WALLS[3], sign: 'oldNoodle' },
    { lat: 24.5, lon: -12.0, bearing: 185, kind: 'walkup', w: 3.2, d: 2.4, h: 4.9, color: WALLS[4], lite: true },
    { lat: 25.0, lon: 12.0,  bearing: 175, kind: 'tower',  w: 2.5, d: 2.2, h: 5.8, color: C.cbdGlass, lite: true },
    { lat: 25.5, lon: 0.0,   bearing: 180, kind: 'walkup', w: 3.3, d: 2.4, h: 4.6, color: WALLS[1], lite: true },

    // --- East Corridor (between Night Market, CBD, Coast & Subway) ---
    { lat: -6.5,  lon: 24.5, bearing: 35,  kind: 'walkup', w: 3.0, d: 2.3, h: 3.9, color: WALLS[0], sign: 'midnightDiner' },
    { lat: -5.5,  lon: 36.5, bearing: 12,  kind: 'walkup', w: 3.1, d: 2.3, h: 4.2, color: WALLS[2], lite: true },
    { lat: 4.5,   lon: 48.0, bearing: -25, kind: 'tower',  w: 2.4, d: 2.2, h: 5.5, color: C.cbdGlass, lite: true },
    { lat: 3.5,   lon: 60.5, bearing: -18, kind: 'walkup', w: 3.1, d: 2.3, h: 4.4, color: WALLS[3], sign: 'netcafe' },
    { lat: -22.5, lon: 34.0, bearing: 8,   kind: 'walkup', w: 3.0, d: 2.3, h: 3.8, color: WALLS[1], lite: true },
    { lat: -20.5, lon: 58.0, bearing: 0,   kind: 'walkup', w: 3.2, d: 2.3, h: 4.0, color: WALLS[4], lite: true },
    { lat: -20.0, lon: 80.0, bearing: -15, kind: 'walkup', w: 3.0, d: 2.3, h: 4.1, color: WALLS[0], lite: true },

    // --- West & South-West Urban Blocks (filling the left globe flank on Title & Overview!) ---
    { lat: 4.0,   lon: -38.0, bearing: 70,  kind: 'walkup', w: 3.0, d: 2.3, h: 4.1, color: WALLS[2], sign: 'changfen' },
    { lat: -10.5, lon: -32.0, bearing: 45,  kind: 'walkup', w: 3.1, d: 2.3, h: 3.8, color: WALLS[0], lite: true },
    { lat: 9.5,   lon: -64.0, bearing: 30,  kind: 'walkup', w: 3.2, d: 2.3, h: 4.5, color: WALLS[3], lite: true },
    { lat: 11.0,  lon: -86.0, bearing: 18,  kind: 'walkup', w: 3.1, d: 2.3, h: 4.2, color: WALLS[1], lite: true },
    { lat: 14.0,  lon: -112.0, bearing: 5,  kind: 'walkup', w: 3.2, d: 2.4, h: 4.6, color: WALLS[4], lite: true },
    { lat: -20.0, lon: -56.0, bearing: 35,  kind: 'walkup', w: 3.1, d: 2.3, h: 3.9, color: WALLS[2], lite: true },
    { lat: -22.0, lon: -92.0, bearing: 20,  kind: 'walkup', w: 3.2, d: 2.3, h: 4.0, color: WALLS[0], lite: true },
    { lat: -18.0, lon: -130.0, bearing: -15, kind: 'walkup', w: 3.1, d: 2.3, h: 4.2, color: WALLS[3], lite: true },

    // --- Back Hemisphere, South-Back, South-West & Far-West Dense Urban Blocks (360° Packed City!) ---
    { lat: 12.0,  lon: 118.0, bearing: 165, kind: 'walkup', w: 3.2, d: 2.4, h: 4.5, color: WALLS[1], lite: true },
    { lat: 16.0,  lon: 138.0, bearing: 172, kind: 'walkup', w: 3.1, d: 2.3, h: 4.3, color: WALLS[0], lite: true },
    { lat: 24.0,  lon: 106.0, bearing: 175, kind: 'walkup', w: 3.2, d: 2.3, h: 4.6, color: WALLS[3], lite: true },
    { lat: 28.0,  lon: 128.0, bearing: 180, kind: 'walkup', w: 3.1, d: 2.3, h: 4.4, color: WALLS[2], lite: true },
    { lat: -24.0, lon: 110.0, bearing: 15,  kind: 'walkup', w: 3.1, d: 2.3, h: 4.0, color: WALLS[4], lite: true },
    { lat: -34.0, lon: 132.0, bearing: -15, kind: 'walkup', w: 3.2, d: 2.3, h: 4.1, color: WALLS[2], lite: true },
    { lat: -36.0, lon: 156.0, bearing: -10, kind: 'walkup', w: 3.2, d: 2.3, h: 3.9, color: WALLS[1], lite: true },
    { lat: -36.0, lon: 92.0,  bearing: 0,   kind: 'walkup', w: 3.1, d: 2.3, h: 3.9, color: WALLS[3], lite: true },
    { lat: -28.0, lon: 62.0,  bearing: 12,  kind: 'walkup', w: 3.1, d: 2.3, h: 4.0, color: WALLS[0], lite: true },
    { lat: -34.0, lon: 34.0,  bearing: 18,  kind: 'walkup', w: 3.2, d: 2.3, h: 4.1, color: WALLS[2], lite: true },
    { lat: -32.0, lon: -42.0, bearing: 32,  kind: 'walkup', w: 3.1, d: 2.3, h: 3.9, color: WALLS[4], lite: true },
    { lat: -24.0, lon: -34.0, bearing: 40,  kind: 'walkup', w: 3.0, d: 2.3, h: 4.0, color: WALLS[1], lite: true },
    { lat: -22.0, lon: -74.0, bearing: 25,  kind: 'walkup', w: 3.1, d: 2.3, h: 4.2, color: WALLS[3], lite: true },
    { lat: -26.0, lon: -124.0, bearing: 10, kind: 'walkup', w: 3.2, d: 2.3, h: 4.2, color: WALLS[0], lite: true },
    { lat: -26.0, lon: -152.0, bearing: 20, kind: 'walkup', w: 3.1, d: 2.3, h: 4.0, color: WALLS[4], lite: true },
    { lat: -14.0, lon: -158.0, bearing: -10, kind: 'walkup', w: 3.1, d: 2.3, h: 4.2, color: WALLS[1], lite: true },
    { lat: -32.0, lon: -175.0, bearing: 0,  kind: 'walkup', w: 3.2, d: 2.3, h: 3.9, color: WALLS[2], lite: true },
    { lat: -48.0, lon: -120.0, bearing: 0,  kind: 'walkup', w: 3.2, d: 2.3, h: 3.8, color: WALLS[2], lite: true },
    { lat: -50.0, lon: 40.0,  bearing: 15,  kind: 'walkup', w: 3.1, d: 2.3, h: 3.9, color: WALLS[1], lite: true },
    { lat: -52.0, lon: 115.0, bearing: -20, kind: 'walkup', w: 3.1, d: 2.3, h: 3.8, color: WALLS[3], lite: true },
    { lat: -52.0, lon: -55.0, bearing: 10,  kind: 'walkup', w: 3.1, d: 2.3, h: 3.8, color: WALLS[0], lite: true },
    { lat: -62.0, lon: 165.0, bearing: 0,   kind: 'walkup', w: 3.0, d: 2.3, h: 3.7, color: WALLS[4], lite: true },
    { lat: -18.0, lon: 128.0, bearing: -18, kind: 'walkup', w: 3.1, d: 2.3, h: 4.2, color: WALLS[0], lite: true },
    { lat: -2.0,  lon: 126.0, bearing: 160, kind: 'walkup', w: 3.0, d: 2.3, h: 4.3, color: WALLS[2], lite: true },
    { lat: 28.0,  lon: 76.0,  bearing: 170, kind: 'tower',  w: 2.5, d: 2.2, h: 5.5, color: C.cbdGlass, lite: true },
    { lat: 30.0,  lon: 92.0,  bearing: 175, kind: 'walkup', w: 3.1, d: 2.3, h: 4.5, color: WALLS[1], lite: true },

    // --- Northern Ridges & Cap Ring (visible across top skyline on Title & Overview!) ---
    { lat: 46.5,  lon: -28.0, bearing: 165, kind: 'walkup', w: 3.0, d: 2.3, h: 4.4, color: WALLS[0], lite: true },
    { lat: 46.5,  lon: 24.0,  bearing: 190, kind: 'tower',  w: 2.4, d: 2.2, h: 5.4, color: C.cbdGlass, lite: true },
    { lat: 44.0,  lon: 82.0,  bearing: 175, kind: 'walkup', w: 3.1, d: 2.3, h: 4.3, color: WALLS[2], lite: true },
    { lat: 44.0,  lon: 144.0, bearing: 185, kind: 'walkup', w: 3.2, d: 2.3, h: 4.4, color: WALLS[4], lite: true },
    { lat: 45.0,  lon: -106.0, bearing: 170, kind: 'walkup', w: 3.1, d: 2.3, h: 4.5, color: WALLS[1], lite: true },
    { lat: 45.0,  lon: -158.0, bearing: 180, kind: 'walkup', w: 3.1, d: 2.3, h: 4.2, color: WALLS[3], lite: true },
  ];

  cityBlocks.forEach((blk, idx) => {
    const n = dir(blk.lat, blk.lon);
    if (!isSafeBuildingSpot(n, 3.05)) return;
    const f = ctx.b.place(blk.lat, blk.lon, blk.bearing);
    const k = ctx.b.kit(f).bent();

    // Crisp tiled granite block pad underneath each cluster (`halo: 0`!)
    ctx.ground.paved(f, -2.5, 2.5, -2.1, 2.1, [C.sidewalk, shade(C.sidewalk, -0.07), C.stoneLight], {
      cell: 0.72,
      seed: 80 + idx,
      style: { rough: 0.04, halo: 0.0, layer: 1 },
    });

    if (blk.kind === 'tower') {
      cbdTower(ctx, k, {
        x: 0,
        z: 0,
        w: blk.w,
        d: blk.d,
        h: blk.h,
        crown: idx % 2 === 0 ? 'step' : 'slant',
        lite: blk.lite ?? true,
        seed: 700 + idx,
      });
    } else if (blk.kind === 'arcade' && blk.sign) {
      arcadeShop(ctx, k, {
        x: 0,
        z: 0,
        w: blk.w,
        d: blk.d,
        wallColor: blk.color,
        awningA: idx % 2 === 0 ? C.lanternRed : C.cbdGlassLit,
        fasciaSign: blk.sign,
        bladeSign: blk.sign,
        bladeSide: idx % 2 === 0 ? -1 : 1,
        signs,
        haloChannel: GLOW.lanterns,
        lite: blk.lite ?? false,
        seed: 700 + idx,
      });
    } else {
      handshakeBuilding(ctx, k, {
        x: 0,
        z: 0,
        w: blk.w,
        d: blk.d,
        h: blk.h,
        wallColor: blk.color,
        groundMode: idx % 3 === 0 ? 'shop' : idx % 3 === 1 ? 'shutter' : 'door',
        bladeSign: blk.sign,
        bladeSide: idx % 2 === 0 ? -1 : 1,
        signs,
        haloChannel: GLOW.lanterns,
        lite: blk.lite ?? false,
        seed: 700 + idx,
      });
    }
  });

  // Crisp brick/granite street tree planters tucked at urban corners (ONLY tiny curated pockets of greenery!)
  const planterSpots: [number, number, number][] = [
    [11.5, -22.0, 0.90], [11.0, 22.0, 0.92], [32.0, -10.0, 0.96], [32.0, 12.0, 0.94],
    [8.0, 56.0, 0.90], [-14.0, 18.0, 0.92], [-15.0, 48.0, 0.96], [-15.0, 76.0, 0.90],
    [10.0, 126.0, 0.94], [-14.0, 126.0, 0.92], [-22.0, 152.0, 0.94], [26.0, -148.0, 0.94],
    [32.0, -110.0, 0.94], [28.0, -76.0, 0.94], [-10.0, -48.0, 0.92], [-16.0, -76.0, 0.92],
    [54.0, -16.0, 0.92], [54.0, 48.0, 0.92], [54.0, -78.0, 0.92], [-38.0, 62.0, 0.90],
  ];
  for (let i = 0; i < planterSpots.length; i++) {
    const [lat, lon, sc] = planterSpots[i];
    const n = dir(lat, lon);
    if (!isSafeBuildingSpot(n, 2.55)) continue;
    const f = ctx.b.place(lat, lon, (lat * 7 + lon) % 360);
    brickTreePlanter(ctx.b.kit(f), 0, 0, sc, i % 2 === 0);
  }

  // North-cap Urban Pocket Park Pavilion (`lat 66, lon 12`) surrounded by stone paving & brick planters!
  const northF = ctx.b.place(66, 12, 0);
  const nk = ctx.b.kit(northF, 'north-cap');
  ctx.ground.disc(dir(66, 12), 3.6, 3.6, C.sidewalkLight, { style: { rough: 0.04, halo: 0.0, layer: 1 } });
  nk.s.cyl(1.55, 0.24, 0, 0, 0, C.stone, { seg: 8 });
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI * 0.25;
    nk.s.cyl(0.08, 2.0, Math.cos(a) * 1.12, 0.22, Math.sin(a) * 1.12, C.lanternRed, { seg: 6 });
  }
  nk.s.cone(1.92, 0.94, 0, 2.20, 0, C.roofRust, { seg: 8 });
  nk.d.ball(0.22, 0, 1.80, 0, C.neonAmber, { glow: GLOW.lanterns });
  addHalo(nk.p(0, 1.80, 0), 1.45, GLOW.lanterns);
  ctx.b.addPointLight(nk.p(0, 1.90, 0), '#ffbe55', 1.25, 8.2);
  brickTreePlanter(nk, -2.4, 1.6, 0.88, true);
  brickTreePlanter(nk, 2.4, 1.6, 0.88, true);

  // Iconic glowing `袋鼠快送` rooftop/avenue neon billboard perched cleanly above North Express Avenue!
  const aveF = ctx.b.place(41.2, -1.5, 180);
  const ak = ctx.b.kit(aveF, 'north-cap');
  ak.s.cyl(0.08, 2.45, -0.82, 0, 0, C.iron, { seg: 5 });
  ak.s.cyl(0.08, 2.45, 0.82, 0, 0, C.iron, { seg: 5 });
  signs.add(ctx, ak, 'kangarooExpress', {
    x: 0,
    y: 2.75,
    z: 0,
    w: 2.35,
    h: 0.86,
    haloChannel: GLOW.lanterns,
    pointLightColor: '#ffc928',
    lightRadius: 8.6,
  });
}

/** Assemble all 6 high-craft Chinese night-city districts, 55+ cohesive buildings,
 * single-draw-call neon sign atlas & all 10 StationId anchors. */
export function buildDistricts(ctx: Ctx): NeonSignBatch {
  const signs = new NeonSignBatch();
  buildNightMarket(ctx, signs);
  buildVillage(ctx, signs);
  buildCBD(ctx, signs);
  buildSubway(ctx, signs);
  buildApartments(ctx, signs);
  buildCoast(ctx, signs);
  buildContinuousCityFabric(ctx, signs);
  return signs;
}
