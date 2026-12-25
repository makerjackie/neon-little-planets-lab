/** Locked twilight-harbor color bible derived from
 * `art/concepts/concept-overview.jpg` and `art/concepts/concept-gameplay.jpg`.
 * Keep every material and world builder inside this palette for visual unity. */

export const HARBOR_PALETTE = {
  // Ink & paper-grade base
  ink: '#1a2333',
  paper: '#e9dfc9',
  shadowTint: '#4b5a84',

  // Deep twilight sky & ringed moon
  skyZenith: '#161e34',
  skyMid: '#243754',
  skyHorizon: '#3c687c',
  moonDisc: '#dcf4f2',
  moonGlow: '#b7e5e6',
  moonCrater: '#8ebec4',
  orbitRing: '#7c96ae',
  starWarm: '#fff4d4',
  starCool: '#cde8f6',

  // Cove ocean water
  waterDeep: '#1d495e',
  waterMid: '#2f7286',
  waterShallow: '#4ea4af',
  waterTurquoise: '#64babf',
  waterFoam: '#d8eee7',

  // Plaster walls & masonry
  plasterCream: '#e4d5b7',
  plasterOchre: '#d8b67e',
  plasterPeach: '#c99374',
  plasterSlate: '#adb4ba',
  plasterSage: '#bac4b3',
  stoneBase: '#7c828b',
  stoneLight: '#a8a59b',
  stoneDark: '#555d69',
  cobble: '#9e9788',
  cobbleDark: '#7a756b',

  // Roofs & architectural accents
  roofSlate: '#475f74',
  roofSlateDark: '#334658',
  roofTerracotta: '#a85a43',
  roofTerracottaDark: '#864332',
  roofCopper: '#4f7b7e',
  roofBrass: '#cfa65c',
  awningStripe: '#b95c46',
  awningCream: '#ebe0c8',

  // Weathered cedar pier & sailboat
  pierWood: '#987251',
  pierPlankLight: '#ae8661',
  pierPlankDark: '#745339',
  pierPost: '#573d2b',
  boatHull: '#9e704c',
  boatTrim: '#63432d',
  sailCanvas: '#ede0c2',
  rope: '#ccb387',

  // Warm amber lanterns, windows & lighthouse beacon
  amberCore: '#ffe69a',
  amberGlow: '#ffb952',
  windowWarm: '#f5be62',
  windowSoft: '#e4a652',
  beaconBeam: '#f7d584',
  iron: '#3a424f',
  ironLight: '#5a6475',
  brass: '#d9b162',

  // Coastal pines, hillside trees, mossy turf & starflowers
  pineDark: '#23423a',
  pineMid: '#315a4b',
  pineLight: '#46745c',
  leafOlive: '#57764f',
  leafBright: '#728f5a',
  trunk: '#694b38',
  trunkLight: '#856149',
  grassDark: '#3f5a43',
  grassMid: '#5b7b4e',
  grassLight: '#77955d',
  sand: '#b9ab8d',
  sandWet: '#7e7d71',
  path: '#b4a58b',
  starflower: '#f4df86',
  wildflowerWhite: '#f0ece0',

  // Traveler & cast accents
  coatBlue: '#3c687e',
  scarfRust: '#c86240',
  satchelLeather: '#795033',
  navyCoat: '#2e415c',
} as const;

/** Convenient alias matching the world kit (`C.*`). */
export const C = {
  ...HARBOR_PALETTE,
  // Back-compatible short aliases used by shared helpers (ground.ts, terrainMesh.ts, etc.)
  grass: HARBOR_PALETTE.grassMid,
  rock: HARBOR_PALETTE.stoneBase,
  water: HARBOR_PALETTE.waterShallow,
  wood: HARBOR_PALETTE.pierWood,
  woodDark: HARBOR_PALETTE.pierPost,
  woodLight: HARBOR_PALETTE.pierPlankLight,
  plank: HARBOR_PALETTE.pierWood,
  stone: HARBOR_PALETTE.stoneLight,
  wallCream: HARBOR_PALETTE.plasterCream,
  wallBlue: HARBOR_PALETTE.plasterSlate,
  wallOchre: HARBOR_PALETTE.plasterOchre,
  wallPeach: HARBOR_PALETTE.plasterPeach,
  leaf: HARBOR_PALETTE.leafOlive,
  leafLight: HARBOR_PALETTE.leafBright,
  lantern: HARBOR_PALETTE.amberGlow,
  glass: '#4b667c',
  glassWarm: HARBOR_PALETTE.windowWarm,
  cloth: HARBOR_PALETTE.sailCanvas,
  white: '#f4ecd8',
} as const;

export const WALLS = [
  C.plasterCream,
  C.plasterOchre,
  C.plasterPeach,
  C.plasterSlate,
  C.plasterSage,
] as const;

export const ROOFS = [
  C.roofSlate,
  C.roofTerracotta,
  C.roofSlateDark,
  C.roofTerracottaDark,
  C.roofCopper,
] as const;

export const PINES = [C.pineDark, C.pineMid, C.pineLight] as const;

export const FLOWERS = [C.starflower, C.wildflowerWhite, C.amberGlow] as const;
