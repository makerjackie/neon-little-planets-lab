import { Vector3 } from 'three';

/** Canonical ids, constants and spherical coordinates for
 * 《给大人的小星球 · 等风港》 (Little Planet: Waiting Harbor).
 * Every Wave 2 workstream (atmosphere, world-harbor, world-town, gameplay-ui)
 * imports its shared constants and ids from here. */

export const PLANET_RADIUS = 18;
export const SEA_RADIUS = 17.44;

/** Unit direction on the planet from latitude/longitude in degrees.
 * +lat = north (+Y), +lon = east (+X at lon=0), lon=0 faces +Z. */
export function dir(lat: number, lon: number): Vector3 {
  const a = (lat * Math.PI) / 180;
  const b = (lon * Math.PI) / 180;
  return new Vector3(Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b));
}

export const DISTRICT_IDS = ['pier', 'lighthouse', 'town', 'clocktower', 'pines', 'backvillage'] as const;
export type DistrictId = (typeof DISTRICT_IDS)[number];

export interface DistrictDef {
  id: DistrictId;
  name: string;
  en: string;
  lat: number;
  lon: number;
  /** Angular radius in degrees. */
  extent: number;
}

export const DISTRICTS: readonly DistrictDef[] = [
  { id: 'pier', name: '港湾栈桥', en: 'Harbor Pier', lat: -3, lon: -6, extent: 18 },
  { id: 'lighthouse', name: '岬角灯塔', en: 'Headland Lighthouse', lat: 5, lon: -28, extent: 16 },
  { id: 'town', name: '灯火老街', en: 'Lantern Old Town', lat: 15, lon: 4, extent: 22 },
  { id: 'clocktower', name: '天文钟楼', en: 'Astronomical Clock Tower', lat: 36, lon: 6, extent: 18 },
  { id: 'pines', name: '星花岬坡', en: 'Starflower Pine Slope', lat: -8, lon: 20, extent: 18 },
  { id: 'backvillage', name: '背海星村', en: 'Starlit Back Village', lat: 10, lon: 145, extent: 30 },
];

export const SPAWN = {
  lat: -2.5,
  lon: -7.5,
  faceLat: -10,
  faceLon: -10,
} as const;

export const NPC_IDS = ['keeper', 'clockmaker', 'lightkeeper', 'passenger', 'boatwright', 'cat'] as const;
export type NpcId = (typeof NPC_IDS)[number];

export const INTERACT_IDS = [
  'clock_brake',
  'lighthouse_shutter',
  'rope_1',
  'rope_2',
  'rope_3',
  'bench_wait',
] as const;
export type InteractId = (typeof INTERACT_IDS)[number];

export const FABLE_FACTS = [
  'clock_freed',
  'beacon_opened',
  'rope_1_untied',
  'rope_2_untied',
  'rope_3_untied',
  'boat_sailed',
] as const;
export type FableFact = (typeof FABLE_FACTS)[number];

export interface NpcPlacement {
  id: NpcId;
  name: string;
  district: DistrictId;
  lat: number;
  lon: number;
  faceLat: number;
  faceLon: number;
  note: string;
}

/** Canonical default placements; world modules can author exact SurfaceAnchors via `b.npcs[id]`. */
export const NPC_PLACEMENTS: readonly NpcPlacement[] = [
  {
    id: 'keeper',
    name: '售票老港长',
    district: 'pier',
    lat: -1.2,
    lon: -5.0,
    faceLat: -4.5,
    faceLon: -8.5,
    note: 'Harbor ticket keeper standing beside the wooden booth on the curved pier with a pocket watch.',
  },
  {
    id: 'clockmaker',
    name: '钟表匠',
    district: 'clocktower',
    lat: 33.2,
    lon: 5.5,
    faceLat: 29.0,
    faceLon: 5.5,
    note: 'Clockmaker tending the stalled astronomical clock tower on the summit plaza.',
  },
  {
    id: 'lightkeeper',
    name: '守塔人',
    district: 'lighthouse',
    lat: 4.2,
    lon: -25.2,
    faceLat: 1.0,
    faceLon: -20.0,
    note: 'Lighthouse keeper outside the stone headland cottage.',
  },
  {
    id: 'passenger',
    name: '候船旅人',
    district: 'town',
    lat: 12.2,
    lon: 2.2,
    faceLat: 5.0,
    faceLon: -4.0,
    note: 'Quiet traveler waiting along the lantern-lit stepped lane overlooking the harbor.',
  },
  {
    id: 'boatwright',
    name: '老造船匠',
    district: 'pier',
    lat: -6.2,
    lon: -1.4,
    faceLat: -9.5,
    faceLon: -8.0,
    note: 'Boatwright checking the mooring lines along the lower timber pier.',
  },
  {
    id: 'cat',
    name: '港湾橘猫',
    district: 'pines',
    lat: -5.5,
    lon: 14.5,
    faceLat: -7.5,
    faceLon: 6.0,
    note: 'Warm tabby cat perched on the mossy coastal wall above the starflower slope.',
  },
];

export interface InteractHint {
  id: InteractId;
  name: string;
  district: DistrictId;
  lat: number;
  lon: number;
  faceLat: number;
  faceLon: number;
  note: string;
}

/** Canonical default interactable locations; world modules author exact SurfaceAnchors via `b.interacts[id]`. */
export const INTERACT_HINTS: Record<InteractId, InteractHint> = {
  clock_brake: {
    id: 'clock_brake',
    name: '天文钟制动杆',
    district: 'clocktower',
    lat: 34.8,
    lon: 6.0,
    faceLat: 30.0,
    faceLon: 6.0,
    note: 'Brass brake lever at the base of the Astronomical Clock Tower.',
  },
  lighthouse_shutter: {
    id: 'lighthouse_shutter',
    name: '灯塔百叶闸',
    district: 'lighthouse',
    lat: 5.0,
    lon: -26.8,
    faceLat: 2.0,
    faceLon: -22.0,
    note: 'Shutter crank opening the warm rotating lighthouse beacon.',
  },
  rope_1: {
    id: 'rope_1',
    name: '北端系缆桩',
    district: 'pier',
    lat: -2.8,
    lon: -10.2,
    faceLat: -8.0,
    faceLon: -10.0,
    note: 'First mooring bollard on the western curve of the wooden pier.',
  },
  rope_2: {
    id: 'rope_2',
    name: '中段系缆桩',
    district: 'pier',
    lat: -5.2,
    lon: -6.2,
    faceLat: -9.5,
    faceLon: -9.0,
    note: 'Second mooring bollard near the middle of the wooden pier.',
  },
  rope_3: {
    id: 'rope_3',
    name: '南端系缆桩',
    district: 'pier',
    lat: -7.8,
    lon: -3.2,
    faceLat: -10.5,
    faceLon: -9.5,
    note: 'Third mooring bollard toward the southern tip of the wooden pier.',
  },
  bench_wait: {
    id: 'bench_wait',
    name: '观海长椅',
    district: 'pines',
    lat: -6.8,
    lon: 17.5,
    faceLat: -8.0,
    faceLon: -4.0,
    note: 'Wooden harbor bench among starflowers and coastal pines to sit and watch the wind.',
  },
};
