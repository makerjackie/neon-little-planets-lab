/** Strict Chinese ink-wash (`水墨宣纸`) color bible derived from
 * `定妆照.png`, `毛笔定妆照.png`, `规则.md`, and `art/concepts/concept-*.png`.
 * 90% warm rice-paper, charcoal ink & misty blue-grey wash;
 * ONLY 10% vivid vermilion (`#c43b2b`) reserved for plum blossoms, red seals, lanterns & ZhuSha. */

export const INK_PALETTE = {
  // Core ink & rice paper
  ink: '#202226',
  inkDeep: '#1a1b1f',
  xiaomoCharcoal: '#262626',
  xiaomoEyeCream: '#fdfde5',
  xiaomoRimWhite: '#faf6eb',

  paperLight: '#f6f0e2',
  paperMid: '#ebe2cf',
  paperWarm: '#dfd3bc',
  paperShadow: '#c7bba5',
  shadowTint: '#7a838e',

  // Sky & giant ink moon
  skyZenith: '#e8e0cf',
  skyMid: '#efe7d6',
  skyHorizon: '#f6f0e2',
  moonDisc: '#fcf8ec',
  moonWash: '#d9d3c3',
  mistWash: '#d2d5d6',

  // Song/Ming curved roof tiles & plaster courtyard walls
  tileDark: '#363b42',
  tileMid: '#4c545e',
  tileLight: '#69737e',
  tileRidge: '#2c3037',
  plasterWall: '#f1eadb',
  plasterShade: '#dcd3c0',
  stoneLight: '#b9b4a8',
  stoneMid: '#8a8b89',
  stoneDark: '#595d62',

  // Ink-wash bamboo & subtle pine-mist foliage (muted celadon-ink, NEVER neon grass!)
  bambooLight: '#7b8d82',
  bambooMid: '#586a62',
  bambooDark: '#3c4a45',
  mossWash: '#969c8e',
  celadonPot: '#9db5a7',

  // Giant calligraphy brush (`毛笔定妆照.png`)
  brushBamboo: '#e9dcc0',
  brushBambooShade: '#c9b68e',
  brushFerrule: '#262626',
  brushBand: '#faf6eb',
  brushTipBase: '#d8cbb0',
  brushTipInk: '#25262a',

  // Ink-wash koi pond water
  waterShallow: '#b7c2c4',
  waterMid: '#89999f',
  waterDeep: '#5d6e76',
  waterFoam: '#f5efe2',

  // Wood racks, pavilion beams, warm lanterns
  wood: '#6b533f',
  woodDark: '#473629',
  woodLight: '#8e7157',
  lanternWarm: '#f6d590',

  // STRICT 10% Vermilion red discipline (plum blossoms, seals, lanterns, ZhuSha!)
  vermilion: '#c43b2b',
  vermilionBright: '#df4d3a',
  vermilionSoft: '#d8705e',

  // Cast companion signature hues
  baixuanFur: '#f5f1e6',
  baixuanTip: '#9ea5ab',
  qingdaiFur: '#7f8c96',
  qingdaiScarf: '#4b6c88',
  zhushaFur: '#d86637',
  zhushaStripe: '#9c361e',
  jiaomoFur: '#222328',
  jiaomoEye: '#f3d879',
} as const;

export const C = {
  ...INK_PALETTE,
  grass: INK_PALETTE.mossWash,
  grassDark: INK_PALETTE.bambooDark,
  grassMid: INK_PALETTE.bambooMid,
  grassLight: INK_PALETTE.mossWash,
  rock: INK_PALETTE.stoneMid,
  water: INK_PALETTE.waterShallow,
  plank: INK_PALETTE.wood,
  wallCream: INK_PALETTE.plasterWall,
  wallOchre: INK_PALETTE.paperWarm,
  wallPeach: INK_PALETTE.plasterShade,
  wallBlue: INK_PALETTE.tileLight,
  leaf: INK_PALETTE.bambooMid,
  leafLight: INK_PALETTE.bambooLight,
  lantern: INK_PALETTE.vermilionBright,
  glass: INK_PALETTE.tileMid,
  glassWarm: INK_PALETTE.lanternWarm,
  cloth: INK_PALETTE.paperLight,
  white: INK_PALETTE.paperLight,
  cobble: INK_PALETTE.stoneLight,
  cobbleDark: INK_PALETTE.stoneDark,
  sand: INK_PALETTE.paperWarm,
  sandWet: INK_PALETTE.stoneMid,
  path: INK_PALETTE.paperMid,
  starflower: INK_PALETTE.vermilion,
  amberGlow: INK_PALETTE.lanternWarm,
  amberCore: '#fff3cb',
  pierWood: INK_PALETTE.wood,
  pierPlankLight: INK_PALETTE.woodLight,
  pierPlankDark: INK_PALETTE.woodDark,
  pierPost: INK_PALETTE.woodDark,
  stone: INK_PALETTE.stoneLight,
  stoneBase: INK_PALETTE.stoneMid,
} as const;

export const WALLS = [
  C.plasterWall,
  C.paperMid,
  C.plasterShade,
] as const;
