import { HARBOR_PALETTE } from '../world/palette';

export type TopKind = 'tee' | 'singlet' | 'shirt' | 'polo' | 'longsleeve' | 'jacket' | 'dress';
export type SleeveKind = 'none' | 'short' | 'elbow' | 'long' | 'rolled';
export type BottomKind = 'shorts' | 'knee' | 'trousers' | 'rolled' | 'skirt' | 'none';
export type ShoeKind = 'sneaker' | 'cloth' | 'sandal' | 'flipflop' | 'leather' | 'boot' | 'canvas' | 'barefoot';

export interface Stripes {
  color: string;
  every?: number;
  width?: number;
}

export interface Top {
  kind: TopKind;
  color: string;
  sleeve?: SleeveKind;
  stripes?: Stripes;
  bands?: readonly (readonly [number, number, string])[];
  trim?: string;
  collar?: 'none' | 'round' | 'shirt' | 'mandarin';
  buttons?: string;
  pocket?: boolean;
  open?: string;
  hem?: number;
  tucked?: boolean;
  skirt?: { color?: string; length?: number; flare?: number; trim?: string };
  flowers?: { petal: string; center: string };
}

export interface Bottom {
  kind: BottomKind;
  color: string;
  belt?: string;
  cuff?: string;
  suspenders?: string;
  length?: number;
  flare?: number;
  pleats?: string;
}

export interface Shoes {
  kind: ShoeKind;
  color: string;
  sole?: string;
  accent?: string;
}

export interface Vest {
  color: string;
  sleeve?: SleeveKind;
  open?: boolean;
  buttons?: string;
  hem?: number;
  trim?: string;
}

export interface Apron {
  color: string;
  bib?: boolean;
  tie?: string;
  length?: number;
  pocket?: string;
  flowers?: { petal: string; center: string };
}

export interface Outfit {
  top: Top;
  vest?: Vest;
  apron?: Apron;
  oversleeves?: string;
  bottom: Bottom;
  shoes: Shoes;
  socks?: string | null;
  sockHeight?: number;
}

export const WARDROBE_CATEGORIES = ['hair', 'top', 'bottom', 'shoes'] as const;
export type WardrobeCategory = (typeof WARDROBE_CATEGORIES)[number];

export const HAIR_STYLES = ['part', 'bowl', 'bob', 'ponytail', 'braids', 'flat', 'buzz'] as const;
export type HairStyle = (typeof HAIR_STYLES)[number];

/** Traveler wardrobe anchored to `art/concepts/concept-gameplay.jpg`:
 * matte teal-indigo hooded coat, dark charcoal-brown trousers, sturdy brown boots. */
export const TOPS = {
  harborCoat: {
    kind: 'jacket',
    color: HARBOR_PALETTE.coatBlue,
    sleeve: 'long',
    collar: 'mandarin',
    trim: '#2c4f63',
    open: '#cfc2a8',
    buttons: '#8c6d49',
    hem: -0.056,
  },
  ochreCoat: {
    kind: 'jacket',
    color: '#9c7850',
    sleeve: 'long',
    collar: 'mandarin',
    trim: '#735638',
    open: '#efe4cc',
    hem: -0.054,
  },
  sailorKnit: {
    kind: 'longsleeve',
    color: '#e6decb',
    sleeve: 'long',
    collar: 'round',
    trim: '#35536e',
  },
} as const satisfies Record<string, Top>;
export type TopStyle = keyof typeof TOPS;

export const BOTTOMS = {
  charcoalTrousers: { kind: 'trousers', color: '#342d2a', belt: '#5a3d27' },
  slateTrousers: { kind: 'trousers', color: '#334252', belt: '#5c3f28' },
  navyTrousers: { kind: 'trousers', color: '#2b394e', belt: '#553a26' },
  rolledKhaki: { kind: 'rolled', color: '#7d6c55', cuff: '#968268' },
} as const satisfies Record<string, Bottom>;
export type BottomStyle = keyof typeof BOTTOMS;

export const SHOES = {
  travelBoots: { kind: 'boot', color: '#734b30', sole: '#3d2718', accent: '#8d5f3e' },
  deckLeather: { kind: 'leather', color: '#5b402c', sole: '#3a271a' },
  harborCanvas: { kind: 'canvas', color: '#3a4c5e', sole: '#d8ceb9' },
} as const satisfies Record<string, Shoes>;
export type ShoeStyle = keyof typeof SHOES;

export interface WardrobeState {
  hair: HairStyle;
  top: TopStyle;
  bottom: BottomStyle;
  shoes: ShoeStyle;
}

export const WARDROBE_OPTIONS: { [K in WardrobeCategory]: readonly WardrobeState[K][] } = {
  hair: HAIR_STYLES,
  top: Object.keys(TOPS) as TopStyle[],
  bottom: Object.keys(BOTTOMS) as BottomStyle[],
  shoes: Object.keys(SHOES) as ShoeStyle[],
};

export const DEFAULT_WARDROBE: Readonly<WardrobeState> = Object.freeze({
  hair: 'part',
  top: 'harborCoat',
  bottom: 'charcoalTrousers',
  shoes: 'travelBoots',
});

export function isWardrobeState(value: unknown): value is WardrobeState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const state = value as Record<string, unknown>;
  return WARDROBE_CATEGORIES.every(
    category => typeof state[category] === 'string' && (WARDROBE_OPTIONS[category] as readonly string[]).includes(state[category] as string),
  );
}

export function sameWardrobe(a: WardrobeState, b: WardrobeState): boolean {
  return WARDROBE_CATEGORIES.every(category => a[category] === b[category]);
}

export function wardrobeOutfit(state: WardrobeState): Outfit {
  return {
    top: TOPS[state.top],
    bottom: BOTTOMS[state.bottom],
    shoes: SHOES[state.shoes],
    socks: null,
  };
}

export const WARDROBE_SAVE_KEY = 'little-planet-harbor:wardrobe:v1';

export function parseWardrobeSave(raw: string | null): WardrobeState | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    if (value?.version !== 1 || !isWardrobeState(value.look)) return null;
    const { hair, top, bottom, shoes } = value.look;
    return { hair, top, bottom, shoes };
  } catch {
    return null;
  }
}

export function serializeWardrobe(state: WardrobeState): string {
  return JSON.stringify({ version: 1, look: { hair: state.hair, top: state.top, bottom: state.bottom, shoes: state.shoes } });
}
