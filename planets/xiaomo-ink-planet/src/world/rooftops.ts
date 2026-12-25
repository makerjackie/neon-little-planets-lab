import { Vector3 } from 'three';
import { dir, PLANET_RADIUS, SEA_RADIUS } from '../chapter/data';
import type { Ctx } from './context';
import { mix, mulberry32, shade, type ColorLike } from './kit';
import { smoothLine } from './layout';
import { INK_PALETTE } from './palette';
import {
  addStoneStairway,
  addWalkableQuad,
  horseHeadWall,
  SONG,
  songBambooCluster,
  songCourtyardCompound,
  songFishRack,
  songGardenWall,
  songHall,
  songInkCrag,
  songLanternString,
  songMoonGate,
  songPaperLantern,
  songPlumTree,
  songRoof,
  songScholarTable,
  songSkyCatwalk,
  songStoneLantern,
  songTownhouse,
  songWaterVat,
} from './songkit';
import { KOIPOND_DIR, terrainHeight } from './terrain';

// Re-export helpers for `landmarks.ts`
export {
  addSphericalStairway,
  addStoneStairway,
  addWalkableQuad,
  addWalkableTri,
  songBambooCluster as addBambooCluster,
  songFishRack as addFishRack,
  songInkCrag as addInkRock,
  songPaperLantern as addPaperLantern,
  songPlumTree as addPlumTree,
  songRoof as addCurvedTileRoof,
  songStoneLantern,
  songWaterVat,
} from './songkit';

const FLAGSTONE_TILES: ColorLike[] = [
  '#eae4d6',
  '#dfd9cb',
  '#d2cdc1',
  '#c7c3b8',
];

const PLASTER_TONES: ColorLike[] = [
  SONG.plaster,
  SONG.plasterWarm,
  '#eee8da',
  SONG.plasterShade,
];

/** Paint crisp Xuan-paper flagstone alleys connecting all 6 districts across the planet.
 * Uses `halo: 0` so ZERO greenish halo ever bleeds around flagstone courtyards or paths! */
function buildPaths(ctx: Ctx): void {
  const flagstone = mix('#eae4d6', SONG.granite, 0.36);
  const paintRoute = (name: string, waypoints: [number, number][], width = 1.65) => {
    const pts = smoothLine(waypoints.map(([lat, lon]) => dir(lat, lon)), 8);
    ctx.b.paths[name] = pts;
    ctx.ground.ribbon(pts, width, flagstone, {
      style: { rough: 0.16, halo: 0, mottle: 0.42, joints: 0.68 },
    });
  };

  // Courtyard -> Moon-Viewing Pavilion grand north stone avenue
  paintRoute('courtyard_moon', [[0, 0], [11, 2], [23, 4], [33, 5], [42, 6]], 2.05);
  // Courtyard -> Koi Pond south-east garden alley
  paintRoute('courtyard_pond', [[-1, 2], [-7, 10], [-13, 18]], 1.70);
  // Courtyard -> Bamboo Grove east courtyard alley
  paintRoute('courtyard_bamboo', [[1, 4], [6, 18], [10, 32], [14, 46]], 1.65);
  // Koi Pond -> Bamboo Grove garden path
  paintRoute('pond_bamboo', [[-12, 31], [-2, 39], [7, 44], [14, 46]], 1.50);
  // Courtyard -> Plum Lane west rooftop alley
  paintRoute('courtyard_plum', [[1, -4], [4, -18], [8, -32], [10, -46]], 1.65);
  // Plum Lane -> Moon-Viewing Pavilion western hillside lane
  paintRoute('plum_moon', [[14, -42], [24, -28], [34, -12], [42, 6]], 1.50);
  // Bamboo Grove -> Brush Ridge eastern mountain path
  paintRoute('bamboo_brush', [[14, 52], [11, 78], [8, 106], [8.5, 132.5]], 1.60);
  // Brush Ridge NW Peak -> Moon-Viewing Pavilion northern skyline ridge
  paintRoute('brush_moon', [[23.5, 163.5], [38, 152], [52, 118], [54, 62], [42, 6]], 1.55);
  // Plum Lane -> Brush Ridge western wrap-around
  paintRoute('plum_brush', [[10, -52], [8, -94], [14, -142], [22, 168]], 1.50);
}

/** Build the dense 360° Song-Ming interlocking roofscape:
 * - Hero Courtyard (`courtyard`) with grand Moon Gate framing the summit Moon-Viewing Pavilion
 * - Lush Bamboo Grove Courtyard (`bamboo`, 48+ culms + Quest 1 butterfly perches)
 * - Plum Blossom Eaves & Fish Market Alley (`plumlane`, connected sky-catwalks + Quest 3 zone)
 * - 36+ interlocking shoulder-to-shoulder courtyard compounds, stepped horse-head walls & water-town
 *   alleys wrapping the ENTIRE planet with ZERO bald patches! */
export function buildRooftops(ctx: Ctx): void {
  const { b, ground } = ctx;

  buildPaths(ctx);

  // =========================================================================
  // 1. HERO COURTYARD (`黛瓦院落`, lat 0, lon 0) — Enclosed Song Courtyard + Moon Gate
  // =========================================================================
  const courtF = b.place(0, 0, 0);
  const courtK = b.kit(courtF, 'courtyard');
  ground.paved(courtF, -6.2, 6.2, -5.8, 6.2, FLAGSTONE_TILES, {
    cell: 0.68,
    stagger: true,
    seed: 11,
    style: { rough: 0.14, halo: 0, mottle: 0.35 },
  });

  // Welcoming spawn facing North (+Z) right through the grand circular Moon Gate toward Summit & Moon!
  b.spawn = courtK.anchor(0.0, 0.04, -1.75, 0, 1);

  // Grand Northern Circular Moon Gate (`月洞门`, clear diameter 3.32u!) framing the Moon Pavilion ascent!
  const northGateK = b.on(courtF, -0.25, 4.75, -0.06, 0, 'courtyard');
  songMoonGate(ctx, northGateK, 7.6);
  songPaperLantern(ctx, northGateK, -2.35, 2.75, -0.45, { scale: 0.92, light: true });
  songPaperLantern(ctx, northGateK, 2.35, 2.75, -0.45, { scale: 0.92, light: false });

  // Main Song-Ming Hall on West side (`+X`) with horse-head walls, low jumpable porch & sleek side timber stairs
  const mainHallK = b.on(courtF, 4.95, 0.85, -Math.PI * 0.46, 0, 'courtyard');
  songHall(ctx, mainHallK, 4.4, 2.75, 1.85, { porch: true, lanterns: true, stepsSide: -1, horseHead: true });

  // East Rooftop Gallery Hall (`-X`) with horse-head walls, low jumpable porch & sleek side timber stairs
  const eastWingK = b.on(courtF, -5.05, 1.25, Math.PI * 0.46, 0, 'courtyard');
  songHall(ctx, eastWingK, 4.0, 2.55, 1.72, { porch: true, lanterns: true, stepsSide: 1, horseHead: true });

  // South-West Courtyard Townhouse (`+X, -Z`) framing the southern edge with stepping horse-head wall
  const swHouseK = b.on(courtF, 3.85, -4.25, -Math.PI * 0.18, 0, 'courtyard');
  songTownhouse(ctx, swHouseK, 2.65, 3.2, 2.0, { wallColor: SONG.plasterWarm, lantern: true, lite: false, walkable: true });

  // South-East Garden Moon Gate (`月洞门`, opening 3.32u) opening seamlessly toward the Koi Pond!
  const seGateK = b.on(courtF, -3.55, -3.65, Math.PI * 0.24, 0, 'courtyard');
  songMoonGate(ctx, seGateK, 6.4);
  songPaperLantern(ctx, seGateK, 2.1, 2.62, 0.42, { scale: 0.88, light: false });

  // Low tile-capped garden wall on the southern flank connecting SW house & courtyard rim (walkable perch!)
  const southWallK = b.on(courtF, 0.95, -4.85, 0.08, 0, 'courtyard');
  songGardenWall(ctx, southWallK, 3.4, 1.06, { window: true, walkable: true });

  // Walkable wooden rooftop catwalk linking West Hall porch roof across to the Northern Moon Gate wall!
  songSkyCatwalk(ctx, mainHallK.p(-1.55, 2.92, 0.35), northGateK.p(2.65, 3.72, -0.15), 0.98, 'courtyard');

  // Festive overhead red-lantern & cloth string slung gracefully across the courtyard sky!
  songLanternString(ctx, mainHallK.p(0.6, 2.75, 1.85), eastWingK.p(-0.4, 2.65, 1.75), 5, {
    sag: 0.48,
    cloth: true,
    zoneId: 'courtyard',
  });

  // Lived-in courtyard details right within first-5-second reach (wide open center aisle to Moon Gate!)
  songScholarTable(b.on(courtF, 2.15, -0.75, 0.14, 0, 'courtyard'), true);
  songFishRack(b.on(courtF, -2.55, 2.65, 0.28, 0, 'courtyard'), 5);
  songWaterVat(b.on(courtF, 2.85, 2.65, 0, 0, 'courtyard'), 1.05);
  songWaterVat(b.on(courtF, -2.65, -1.65, 0, 0, 'courtyard'), 0.92);
  songStoneLantern(ctx, b.on(courtF, 2.35, 3.85, 0, 0, 'courtyard'), 0.95, true);
  songStoneLantern(ctx, b.on(courtF, -2.35, 3.85, 0, 0, 'courtyard'), 0.95, false);
  songPlumTree(b.on(courtF, 5.45, -2.65, 0.45, 0, 'courtyard'), 101, 1.18);
  songPlumTree(b.on(courtF, -5.55, 3.85, -0.6, 0, 'courtyard'), 104, 1.06);
  songBambooCluster(b.on(courtF, 5.55, 3.65, 0.2, 0, 'courtyard'), 102, 5, 3.8);
  songInkCrag(b.on(courtF, -1.75, -4.65, 0.5, 0, 'courtyard'), 0.92, 103);

  // Secret Calligraphic Seal Page #1: perched cleanly above the Northern Moon Gate western coping ledge!
  const pg1Pos = northGateK.p(2.55, 4.32, 0.0);
  b.secretPages.push({
    id: 'page-moongate',
    title: '月门残墨',
    poem: '月洞门前竹影斜，一痕墨爪印苍苔',
    position: pg1Pos,
    normal: pg1Pos.clone().normalize(),
  });

  // =========================================================================
  // 2. BAMBOO GROVE COURTYARD (`竹影幽亭`, lat 14, lon 46) — Quest 1 白宣 (48+ Bamboo Culms!)
  // =========================================================================
  const bamF = b.place(14, 46, -20);
  const bamK = b.kit(bamF, 'bamboo');
  ground.paved(bamF, -5.4, 5.4, -5.2, 5.4, FLAGSTONE_TILES, {
    cell: 0.66,
    stagger: true,
    seed: 22,
    style: { rough: 0.16, halo: 0, mottle: 0.36 },
  });

  // Elegant Open Timber Bamboo Tea Kiosk (`竹影幽亭`) on grounded stone terrace
  const teaK = b.on(bamF, 0.0, 1.05, 0, 0, 'bamboo');
  teaK.s.box(3.85, 1.05, 3.85, 0, -0.14, 0, SONG.graniteMid, { noFooting: true });
  teaK.s.box(3.55, 0.10, 3.55, 0, 0.38, 0, SONG.plasterWarm, { noFooting: true });
  addStoneStairway(ctx, teaK, 2.2, -2.55, 0.0, -1.82, 0.42, 3, false);
  addStoneStairway(ctx, teaK.at(0, 0, 0, Math.PI * 0.5), 1.8, -2.45, 0.0, -1.82, 0.42, 3, false);
  addWalkableQuad(ctx, teaK.p(-1.85, 0.43, 1.85), teaK.p(1.85, 0.43, 1.85), teaK.p(1.85, 0.43, -1.85), teaK.p(-1.85, 0.43, -1.85));

  // 4 slender dark-lacquered timber pillars + decorative eaves brackets
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      teaK.s.cyl(0.14, 0.18, sx * 1.48, 0.40, sz * 1.48, SONG.granite, { seg: 8, noFooting: true });
      teaK.s.cyl(0.092, 2.28, sx * 1.48, 0.52, sz * 1.48, SONG.timberDark, { seg: 7, noFooting: true });
      teaK.c.cyl(0.11, 2.32, sx * 1.48, 0.42, sz * 1.48, '#fff', { seg: 6, noFooting: true });
    }
  }
  teaK.s.box(3.25, 0.15, 0.13, 0, 2.74, -1.48, SONG.timberDark, { noFooting: true });
  teaK.s.box(3.25, 0.15, 0.13, 0, 2.74, 1.48, SONG.timberDark, { noFooting: true });
  teaK.s.box(0.13, 0.15, 3.25, -1.48, 2.74, 0, SONG.timberDark, { noFooting: true });
  teaK.s.box(0.13, 0.15, 3.25, 1.48, 2.74, 0, SONG.timberDark, { noFooting: true });
  // Curved ribbed walkable pavilion roof!
  songRoof(ctx, teaK, 3.9, 3.9, 2.82, 1.15, { walkable: true, lite: false, finials: true, flyingCorners: true });
  // Low stone tea table + celadon tea set inside pavilion
  teaK.s.cyl(0.42, 0.42, 0, 0.42, 0.16, SONG.graniteMid, { seg: 10, noFooting: true });
  teaK.s.cyl(0.56, 0.08, 0, 0.84, 0.16, SONG.granite, { seg: 10, noFooting: true });
  teaK.s.ball(0.12, -0.05, 1.00, 0.16, SONG.celadon, { scale: [1.1, 0.85, 1.1], noFooting: true });
  songPaperLantern(ctx, teaK, 0, 2.66, -1.12, { scale: 0.94, light: true });

  // Flanking Bamboo Courtyard Study Hall & Stepped Garden Walls (creates rich enclosed bamboo courtyard!)
  const bamWestHallK = b.on(bamF, 4.45, 0.85, -Math.PI * 0.45, 0, 'bamboo');
  songHall(ctx, bamWestHallK, 3.8, 2.35, 1.66, { porch: true, lanterns: true, stepsSide: -1, horseHead: true, lite: false });

  const bamEastWallK = b.on(bamF, -4.15, 0.25, Math.PI * 0.48, 0, 'bamboo');
  horseHeadWall(ctx, bamEastWallK, 5.2, 1.55, 0.82, 0.28, { tiers: 5, walkable: true });
  // Easy jump-up stone stair onto the East Bamboo Horse-Head Wall for butterfly hunting!
  addStoneStairway(ctx, bamEastWallK.at(-2.85, 0, 0.65, 0), 0.90, 1.15, 0.0, -0.55, 1.65, 4, false);

  const bamNorthWallK = b.on(bamF, 0.15, 4.65, 0.04, 0, 'bamboo');
  songGardenWall(ctx, bamNorthWallK, 5.8, 1.38, { window: true, walkable: true });

  // Walkable wooden catwalk bridging West Study Hall roof straight toward Tea Kiosk eaves!
  songSkyCatwalk(ctx, bamWestHallK.p(-1.25, 2.65, 1.25), teaK.p(1.95, 2.92, -0.25), 0.92, 'bamboo');

  // Lush 48+ Segmented Ink Bamboo Forest encircling the courtyard & eaves!
  const bambooSpots: [number, number, number, number][] = [
    [-3.5, 3.2, 6, 4.8], [-4.6, 1.4, 6, 4.3], [-3.4, -2.5, 5, 4.0],
    [3.4, 3.4, 6, 4.9], [4.9, -1.8, 5, 4.2], [2.9, -3.5, 5, 3.9],
    [-1.6, 5.2, 6, 5.1], [1.8, 5.0, 6, 4.7], [-5.2, -1.2, 5, 4.1],
  ];
  bambooSpots.forEach(([bx, bz, cnt, ht], idx) => {
    songBambooCluster(b.on(bamF, bx, bz, idx * 0.7, 0, 'bamboo'), 200 + idx * 13, cnt, ht);
  });
  songInkCrag(b.on(bamF, -2.65, -2.25, 0.4, 0, 'bamboo'), 0.95, 250);
  songInkCrag(b.on(bamF, 2.85, -2.45, 1.2, 0, 'bamboo'), 0.90, 251);
  songStoneLantern(ctx, b.on(bamF, -1.95, -2.35, 0, 0, 'bamboo'), 0.90, false);
  songWaterVat(b.on(bamF, 2.55, 2.35, 0, 0, 'bamboo'), 0.95);

  // Cat Anchor: 白宣 (`baixuan`) resting serenely on the courtyard stone terrace
  b.cats.baixuan = bamK.anchor(1.15, 0.04, -1.85, -0.35, -0.92);

  // Quest 1 (`白宣 · 捉三只墨蝶`): 3 elevated rooftop/courtyard butterfly perches!
  b.questButterflies.push(
    bamWestHallK.anchor(0.15, 1.98, 1.85, 0, 1),   // Above West Study Hall veranda awning
    bamEastWallK.anchor(0.0, 3.25, 0.0, 1, 0),     // Dancing above the East stepping horse-head wall
    teaK.anchor(-1.55, 1.58, -1.85, 0.6, 0.8),     // Fluttering beside the Bamboo Tea Kiosk entrance eave
  );

  // Secret Calligraphic Seal Page #2: hovering cleanly above the Bamboo Tea Kiosk's curved tiled roof!
  const pg2Pos = teaK.p(0.0, 4.55, 0.0);
  b.secretPages.push({
    id: 'page-bamboo',
    title: '竹露诗笺',
    poem: '清风摇翠千竿竹，白雪团团卧浅阴',
    position: pg2Pos,
    normal: pg2Pos.clone().normalize(),
  });

  // =========================================================================
  // 3. PLUM BLOSSOM EAVES & FISH MARKET ALLEY (`梅枝鱼架`, lat 10, lon -46) — Quest 3 朱砂
  // =========================================================================
  const plumF = b.place(10, -46, 22);
  const plumK = b.kit(plumF, 'plumlane');
  ground.paved(plumF, -5.6, 5.6, -5.2, 5.4, FLAGSTONE_TILES, {
    cell: 0.64,
    stagger: true,
    seed: 33,
    style: { rough: 0.14, halo: 0, mottle: 0.36 },
  });

  // Shoulder-to-shoulder Song-Ming courtyard houses framing the lively Fish Market Alley!
  const plumWestK = b.on(plumF, 3.65, 0.75, -Math.PI * 0.42, 0, 'plumlane');
  songHall(ctx, plumWestK, 4.1, 2.55, 1.74, { porch: true, lanterns: true, stepsSide: -1, horseHead: true });

  const plumEastK = b.on(plumF, -3.75, 1.45, Math.PI * 0.42, 0, 'plumlane');
  songHall(ctx, plumEastK, 3.85, 2.45, 1.68, { porch: true, lanterns: true, stepsSide: 1, horseHead: true });

  // Flanking narrow Jiangnan townhouses closing the alley into an authentic ancient streetscape!
  const plumSouthWestK = b.on(plumF, 3.45, -3.55, -Math.PI * 0.30, 0, 'plumlane');
  songTownhouse(ctx, plumSouthWestK, 2.45, 3.05, 1.95, { wallColor: SONG.plaster, lantern: true, lite: false, walkable: true });

  const plumNorthEastK = b.on(plumF, -3.15, 4.45, Math.PI * 0.25, 0, 'plumlane');
  songTownhouse(ctx, plumNorthEastK, 2.55, 3.05, 2.05, { wallColor: SONG.plasterWarm, lantern: false, lite: false, walkable: true });

  // Twin walkable wooden sky-catwalks spanning roof-to-roof across Plum Lane!
  const cwLowA = plumWestK.p(0.45, 1.48, 1.82);
  const cwLowB = plumEastK.p(-0.35, 1.48, 1.76);
  songSkyCatwalk(ctx, cwLowA, cwLowB, 1.02, 'plumlane');

  const cwHighA = plumWestK.p(-0.35, 3.02, 0.25);
  const cwHighB = plumEastK.p(0.35, 2.92, 0.35);
  songSkyCatwalk(ctx, cwHighA, cwHighB, 0.96, 'plumlane');

  // Overhead vermilion lantern & cloth festoon crossing the alley
  songLanternString(ctx, plumWestK.p(1.4, 2.65, 1.65), plumEastK.p(-1.4, 2.60, 1.65), 5, {
    sag: 0.42,
    cloth: true,
    zoneId: 'plumlane',
  });

  // 5 Dramatic Gnarled Charcoal-Ink Plum Trees exploding with vermilion `#c43b2b` blossoms!
  songPlumTree(b.on(plumF, 1.65, -2.75, 0.6, 0, 'plumlane'), 301, 1.24);
  songPlumTree(b.on(plumF, -2.75, -2.45, -0.8, 0, 'plumlane'), 302, 1.16);
  songPlumTree(b.on(plumF, 0.25, 4.55, 2.2, 0, 'plumlane'), 303, 1.28);
  songPlumTree(b.on(plumF, 5.25, 3.35, 1.1, 0, 'plumlane'), 304, 1.12);
  songPlumTree(b.on(plumF, -5.35, -0.85, -1.4, 0, 'plumlane'), 305, 1.10);

  // Dried-fish market racks & scholar stool right in the alley!
  songFishRack(b.on(plumF, -1.45, -1.85, 0.35, 0, 'plumlane'), 5);
  songFishRack(b.on(plumF, 1.95, 3.35, -0.55, 0, 'plumlane'), 4);
  songWaterVat(b.on(plumF, -1.95, 2.95, 0, 0, 'plumlane'), 0.96);
  songStoneLantern(ctx, b.on(plumF, 1.55, -0.15, 0, 0, 'plumlane'), 0.92, true);

  // Cat Anchor: 朱砂 (`zhusha`) watching the plum blossoms & dried-fish alley!
  b.cats.zhusha = plumK.anchor(0.25, 0.04, -1.45, -0.42, -0.90);
  // Quest 3 (`朱砂 · 飞檐捣蛋三连拍`): open rooftop mischief zone right amidst 4 clustered props!
  b.questPlumZone = plumK.anchor(0.0, 0.04, -0.35, 0, 1);

  // Secret Calligraphic Seal Page #4: perched on the high wooden sky-catwalk between plum eaves!
  const pg4Pos = cwHighA.clone().add(cwHighB).multiplyScalar(0.5);
  pg4Pos.addScaledVector(pg4Pos.clone().normalize(), 0.45);
  b.secretPages.push({
    id: 'page-plum',
    title: '暗香飞檐',
    poem: '朱砂几点枝头雪，踏遍黛瓦听春风',
    position: pg4Pos,
    normal: pg4Pos.clone().normalize(),
  });

  // =========================================================================
  // 4. DENSE 360° INTERLOCKING SONG-MING TOWN FABRIC (ZERO BALD PATCHES!)
  // =========================================================================
  // Collect hero protection zones so background courtyard blocks NEVER clip landmarks, pond, or paths!
  const heroKeepouts: { dir: Vector3; r: number }[] = [
    { dir: dir(0, 0), r: 6.4 },            // Courtyard
    { dir: dir(14, 46), r: 6.2 },          // Bamboo Courtyard
    { dir: KOIPOND_DIR, r: 7.4 },          // Koi Pond & Arched Bridge
    { dir: dir(10, -46), r: 6.2 },         // Plum Lane
    { dir: dir(42, 6), r: 6.8 },           // Summit Moon Pavilion & Open Terrace
    { dir: dir(8.5, 132.5), r: 4.5 },      // Brush Peak SE
    { dir: dir(23.5, 163.5), r: 4.8 },     // Brush Peak NW
    { dir: dir(16, 148), r: 4.2 },         // Brush Saddle Valley
    { dir: dir(21, 3.5), r: 3.2 },         // Grand North Mountain Stairway corridor
  ];

  interface TownBlock {
    lat: number;
    lon: number;
    bearing: number;
    kind: 'compound' | 'hall' | 'townhouse' | 'doubleTown';
    seed: number;
    zone?: string;
    tree?: 'plum' | 'bamboo' | 'rock';
  }

  // 34 shoulder-to-shoulder courtyard blocks wrapping EVERY hemisphere & hillside terrace!
  const townBlocks: TownBlock[] = [
    // --- Front-North Hillside Terraces flanking the Courtyard -> Moon Pavilion ascent! ---
    { lat: 18, lon: 22, bearing: 195, kind: 'compound', seed: 501, tree: 'plum' },
    { lat: 28, lon: 28, bearing: 210, kind: 'hall', seed: 502, tree: 'bamboo' },
    { lat: 34, lon: 42, bearing: 225, kind: 'doubleTown', seed: 503, tree: 'plum' },
    { lat: 19, lon: -20, bearing: 165, kind: 'compound', seed: 504, tree: 'plum' },
    { lat: 30, lon: -28, bearing: 150, kind: 'hall', seed: 505, tree: 'bamboo' },
    { lat: 35, lon: -14, bearing: 170, kind: 'townhouse', seed: 506, tree: 'plum' },

    // --- Courtyard Southern & Diagonal Town Ring (frames Courtyard & Koi Pond!) ---
    { lat: -16, lon: -9, bearing: 18, kind: 'compound', seed: 507, tree: 'plum' },
    { lat: -15, lon: -30, bearing: 32, kind: 'doubleTown', seed: 508, tree: 'bamboo' },
    { lat: -3, lon: 26, bearing: -78, kind: 'hall', seed: 509, tree: 'bamboo' },
    { lat: -5, lon: -25, bearing: 82, kind: 'hall', seed: 510, tree: 'plum' },

    // --- Koi Pond Surrounding Water-Town Quarters ---
    { lat: -35, lon: 14, bearing: 12, kind: 'compound', seed: 511, tree: 'bamboo' },
    { lat: -32, lon: 44, bearing: -35, kind: 'compound', seed: 512, tree: 'plum' },
    { lat: -14, lon: 58, bearing: -60, kind: 'doubleTown', seed: 513, tree: 'bamboo' },
    { lat: -34, lon: -18, bearing: 28, kind: 'hall', seed: 514, tree: 'plum' },

    // --- East Ridge Roofscape Belt (`lon 66..126`) ---
    { lat: 28, lon: 70, bearing: 200, kind: 'compound', seed: 515, tree: 'bamboo' },
    { lat: 4, lon: 74, bearing: 175, kind: 'compound', seed: 516, tree: 'plum' },
    { lat: -16, lon: 84, bearing: 10, kind: 'doubleTown', seed: 517, tree: 'bamboo' },
    { lat: 14, lon: 96, bearing: 185, kind: 'compound', seed: 518, tree: 'plum' },
    { lat: -4, lon: 108, bearing: 15, kind: 'hall', seed: 519, tree: 'bamboo' },
    { lat: 34, lon: 106, bearing: 215, kind: 'doubleTown', seed: 520, tree: 'rock' },
    { lat: -30, lon: 96, bearing: 35, kind: 'compound', seed: 521, tree: 'bamboo' },

    // --- West Ridge Roofscape Belt (`lon -66..-130`) ---
    { lat: 27, lon: -66, bearing: 160, kind: 'compound', seed: 522, tree: 'plum' },
    { lat: -7, lon: -68, bearing: 12, kind: 'compound', seed: 523, tree: 'bamboo' },
    { lat: 12, lon: -90, bearing: 175, kind: 'compound', seed: 524, tree: 'plum' },
    { lat: -18, lon: -96, bearing: -15, kind: 'doubleTown', seed: 525, tree: 'bamboo' },
    { lat: 30, lon: -110, bearing: 150, kind: 'hall', seed: 526, tree: 'rock' },
    { lat: -6, lon: -124, bearing: 20, kind: 'compound', seed: 527, tree: 'plum' },
    { lat: -32, lon: -64, bearing: -25, kind: 'compound', seed: 528, tree: 'bamboo' },

    // --- North Cap & Back Hemisphere (`lat 48..74`, `lon 130..-130` & `±180°` meridian!) ---
    { lat: 64, lon: 14, bearing: 180, kind: 'compound', seed: 529, tree: 'plum' },
    { lat: 60, lon: -38, bearing: 145, kind: 'doubleTown', seed: 530, tree: 'bamboo' },
    { lat: 56, lon: 74, bearing: 220, kind: 'compound', seed: 531, tree: 'plum' },
    { lat: 48, lon: 136, bearing: 205, kind: 'compound', seed: 532, tree: 'bamboo' },
    { lat: 46, lon: -144, bearing: 155, kind: 'compound', seed: 533, tree: 'plum' },
    { lat: 22, lon: -156, bearing: 170, kind: 'doubleTown', seed: 534, tree: 'rock' },
    { lat: -14, lon: 142, bearing: 25, kind: 'compound', seed: 535, tree: 'bamboo' },
    { lat: -22, lon: -148, bearing: -18, kind: 'compound', seed: 536, tree: 'plum' },
    { lat: -52, lon: 22, bearing: 0, kind: 'compound', seed: 537, tree: 'bamboo' },
    { lat: -52, lon: -38, bearing: 25, kind: 'compound', seed: 538, tree: 'plum' },
    { lat: -48, lon: 138, bearing: -35, kind: 'hall', seed: 539, tree: 'rock' },
    { lat: -48, lon: -122, bearing: 42, kind: 'hall', seed: 540, tree: 'bamboo' },
    // Meridian & high-latitude water-town hamlets eliminating ALL remaining back-side gaps!
    { lat: -58, lon: 176, bearing: 12, kind: 'compound', seed: 541, tree: 'bamboo' },
    { lat: -36, lon: -176, bearing: -14, kind: 'compound', seed: 542, tree: 'plum' },
    { lat: -14, lon: -174, bearing: 22, kind: 'doubleTown', seed: 543, tree: 'bamboo' },
    { lat: 4, lon: -148, bearing: 165, kind: 'hall', seed: 544, tree: 'plum' },
    { lat: 52, lon: 168, bearing: 190, kind: 'compound', seed: 545, tree: 'bamboo' },
    { lat: 72, lon: -165, bearing: 175, kind: 'compound', seed: 546, tree: 'plum' },
    { lat: 72, lon: 118, bearing: 215, kind: 'hall', seed: 547, tree: 'rock' },
    { lat: 70, lon: -95, bearing: 145, kind: 'hall', seed: 548, tree: 'bamboo' },
    { lat: 44, lon: 68, bearing: 225, kind: 'hall', seed: 549, tree: 'plum' },
  ];

  const placedDirs: Vector3[] = [];
  for (const blk of townBlocks) {
    // Allow tiny ±4° nudge if primary center lands too close to a flagstone path
    const candidates: [number, number][] = [
      [blk.lat, blk.lon],
      [blk.lat + 4, blk.lon + 4],
      [blk.lat - 4, blk.lon - 4],
      [blk.lat + 4, blk.lon - 4],
      [blk.lat - 4, blk.lon + 4],
    ];
    let chosenLat = blk.lat, chosenLon = blk.lon;
    let n: Vector3 | null = null;
    for (const [clat, clon] of candidates) {
      if (clat > 82 || clat < -82) continue;
      const cand = dir(clat, clon);
      if (terrainHeight(cand) < SEA_RADIUS + 0.24) continue;
      let hitKeepout = false;
      for (const k of heroKeepouts) {
        if (Math.acos(Math.min(1, Math.max(-1, cand.dot(k.dir)))) * PLANET_RADIUS < k.r) {
          hitKeepout = true;
          break;
        }
      }
      if (hitKeepout) continue;
      if (ground.pathDistance(cand) < 1.25) continue;
      if (placedDirs.some(p => Math.acos(Math.min(1, Math.max(-1, cand.dot(p)))) * PLANET_RADIUS < 4.2)) continue;
      chosenLat = clat;
      chosenLon = clon;
      n = cand;
      break;
    }
    if (!n) continue;

    const r = mulberry32(blk.seed);
    const frame = b.place(chosenLat, chosenLon, blk.bearing);
    const zoneId = blk.zone ?? b.zoneOf(frame.origin).id;
    const k = b.kit(frame, zoneId);
    const wallColor = PLASTER_TONES[Math.floor(r() * PLASTER_TONES.length)];

    // Crisp flagstone courtyard apron under every town block (`halo: 0`)
    ground.paved(frame, -3.4, 3.4, -3.1, 3.1, FLAGSTONE_TILES, {
      cell: 0.72,
      stagger: true,
      seed: blk.seed,
      style: { rough: 0.16, halo: 0, mottle: 0.32, layer: -1 },
    });

    if (blk.kind === 'compound') {
      songCourtyardCompound(ctx, k, 5.2, 4.6, {
        wallColor,
        lite: true,
        walkable: true,
        lantern: r() > 0.45,
      });
    } else if (blk.kind === 'hall') {
      songHall(ctx, k, 4.3, 2.7, 1.78, {
        porch: false,
        lanterns: r() > 0.55,
        horseHead: true,
        wallColor,
        walkable: true,
        lite: true,
      });
      // Connecting low garden wall beside the hall to tie the roofscape together
      songGardenWall(ctx, b.on(frame, 3.25, 0.25, 0.12, 0, zoneId), 2.4, 1.12, { window: true, walkable: true });
    } else if (blk.kind === 'doubleTown') {
      songTownhouse(ctx, b.on(frame, -1.42, 0, 0.04, 0, zoneId), 2.45, 3.15, 2.08, {
        wallColor,
        lantern: r() > 0.5,
        lite: true,
        walkable: true,
      });
      songTownhouse(ctx, b.on(frame, 1.42, 0.25, -0.04, 0, zoneId), 2.35, 2.95, 1.78, {
        wallColor: PLASTER_TONES[(blk.seed + 1) % PLASTER_TONES.length],
        lantern: false,
        lite: true,
        walkable: true,
      });
    } else {
      songTownhouse(ctx, k, 2.65, 3.25, 2.05, { wallColor, lantern: true, lite: true, walkable: true });
    }

    // Companion botanical / ink rock beside each courtyard compound for living scroll rhythm
    if (blk.tree === 'plum') {
      songPlumTree(b.on(frame, 3.15, -1.85, r() * 6, 0, zoneId), blk.seed + 70, 0.96);
    } else if (blk.tree === 'bamboo') {
      songBambooCluster(b.on(frame, -3.15, 1.65, r() * 6, 0, zoneId), blk.seed + 80, 4, 3.7);
    } else if (blk.tree === 'rock') {
      songInkCrag(b.on(frame, 3.05, 1.45, r() * 6, 0, zoneId), 1.12, blk.seed + 90);
    }

    placedDirs.push(n);
    b.towns.push({ dir: n, radius: 4.0 });
  }

  // Scenic Hillside Sumi-e Waypoints (layered ink crags, plum trees & stone lanterns framing ridges)
  const scenicAccents: { lat: number; lon: number; kind: 'bamboo' | 'plum' | 'rock' | 'wall'; seed: number }[] = [
    { lat: 24, lon: 14, kind: 'wall', seed: 601 },
    { lat: 24, lon: -10, kind: 'wall', seed: 602 },
    { lat: 8, lon: 118, kind: 'rock', seed: 603 },
    { lat: 28, lon: 144, kind: 'rock', seed: 604 },
    { lat: 14, lon: 172, kind: 'plum', seed: 605 },
    { lat: 52, lon: 34, kind: 'plum', seed: 606 },
    { lat: 54, lon: -14, kind: 'bamboo', seed: 607 },
    { lat: -28, lon: -42, kind: 'rock', seed: 608 },
    { lat: -66, lon: 8, kind: 'bamboo', seed: 609 },
    { lat: 74, lon: 65, kind: 'rock', seed: 610 },
  ];
  for (const item of scenicAccents) {
    const n = dir(item.lat, item.lon);
    if (terrainHeight(n) < SEA_RADIUS + 0.24 || ground.pathDistance(n) < 0.75) continue;
    const f = b.place(item.lat, item.lon, (item.seed * 37) % 360);
    const zoneId = b.zoneOf(f.origin).id;
    const k = b.kit(f, zoneId);
    if (item.kind === 'wall') {
      songGardenWall(ctx, k, 3.1, 1.08, { window: true, walkable: true });
      songStoneLantern(ctx, b.on(f, -1.75, 0.35, 0, 0, zoneId), 0.90, false);
      songPlumTree(b.on(f, 1.85, -0.45, 0.4, 0, zoneId), item.seed + 7, 0.96);
    } else if (item.kind === 'bamboo') {
      songBambooCluster(k, item.seed, 5, 4.0);
      songInkCrag(b.on(f, 1.2, 0.5, 0.3, 0, zoneId), 0.85, item.seed + 50);
    } else if (item.kind === 'plum') {
      songPlumTree(k, item.seed, 1.08);
      songInkCrag(b.on(f, -1.0, 0.7, 1.1, 0, zoneId), 0.80, item.seed + 50);
    } else {
      songInkCrag(k, 1.35, item.seed, false);
      songInkCrag(b.on(f, 1.3, -0.65, 1.5, 0, zoneId), 0.90, item.seed + 21, false);
    }
  }
}
