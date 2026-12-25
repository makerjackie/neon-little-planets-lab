/** Vibrant late-night Chinese mini-city palette derived from
 * `art/concepts/concept-overview.jpg` and `art/concepts/concept-gameplay.jpg`. */

export const CITY_PALETTE = {
  // Ink & paper-grade base
  ink: '#171f33',
  paper: '#efe7d6',
  shadowTint: '#3e4d7a',

  // Starry twilight-indigo sky
  skyZenith: '#0f1830',
  skyMid: '#1d2d4e',
  skyHorizon: '#2e496d',
  moonDisc: '#ebf6f5',
  moonGlow: '#b8d7ea',

  // Asphalt ring road & street markings
  asphalt: '#2c3446',
  asphaltLight: '#3c465c',
  sidewalk: '#8e9096',
  sidewalkLight: '#adb0b4',
  roadYellow: '#f7c548',
  roadWhite: '#ede7d7',

  // Rider signature kangaroo-yellow
  riderYellow: '#ffc928',
  riderYellowDark: '#e29e12',
  riderStripe: '#222836',
  helmetVisor: '#28364f',
  boxGold: '#ffd33d',

  // Neon signboards & beacons
  neonOrange: '#ff7b3b',
  neonPink: '#ff5286',
  neonCyan: '#3ce3dd',
  neonGreen: '#37f08b',
  neonAmber: '#ffca52',
  lanternRed: '#e8483c',

  // Urban village & residential walls
  wallOchre: '#d8b07b',
  wallPeach: '#cb8d70',
  wallCream: '#e3d6bc',
  wallTileBlue: '#93a9b8',
  wallTileMint: '#9ab6a8',
  wallSlate: '#788496',
  roofDark: '#3f495c',
  roofRust: '#a1533f',
  acWhite: '#d4d8dc',

  // CBD glass towers
  cbdGlass: '#3b738c',
  cbdGlassLit: '#6cc0cf',
  cbdFrame: '#293b52',
  windowWarm: '#ffd26b',
  windowCyan: '#8be8ec',

  // Coastal harbor & grass strips
  waterDeep: '#19455e',
  waterMid: '#2b738c',
  waterShallow: '#4aa5b4',
  waterFoam: '#d9f2ee',
  grassDark: '#365642',
  grassMid: '#4c7552',
  grassLight: '#689364',
  wood: '#946b48',
  woodDark: '#5b3e28',
  woodLight: '#b38862',
  stone: '#8c9096',
  stoneDark: '#59606d',
  iron: '#2f3848',
} as const;

export const C = {
  ...CITY_PALETTE,
  grass: CITY_PALETTE.grassMid,
  rock: CITY_PALETTE.stoneDark,
  water: CITY_PALETTE.waterShallow,
  plank: CITY_PALETTE.wood,
  wallBlue: CITY_PALETTE.wallTileBlue,
  leaf: CITY_PALETTE.grassMid,
  leafLight: CITY_PALETTE.grassLight,
  lantern: CITY_PALETTE.neonAmber,
  glass: CITY_PALETTE.cbdGlass,
  glassWarm: CITY_PALETTE.windowWarm,
  cloth: CITY_PALETTE.roadWhite,
  white: '#f4efe2',
  cobble: CITY_PALETTE.sidewalk,
  cobbleDark: CITY_PALETTE.stoneDark,
  sand: '#b9aa8c',
  sandWet: '#7e7d71',
  path: CITY_PALETTE.asphaltLight,
  starflower: CITY_PALETTE.neonAmber,
  amberGlow: CITY_PALETTE.neonAmber,
  amberCore: '#ffeb99',
  pierWood: CITY_PALETTE.wood,
  pierPlankLight: CITY_PALETTE.woodLight,
  pierPlankDark: CITY_PALETTE.woodDark,
  pierPost: CITY_PALETTE.woodDark,
  stoneLight: CITY_PALETTE.sidewalkLight,
  stoneBase: CITY_PALETTE.stone,
} as const;

export const WALLS = [
  C.wallCream,
  C.wallOchre,
  C.wallPeach,
  C.wallTileBlue,
  C.wallTileMint,
] as const;
