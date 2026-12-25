import { Vector3 } from 'three';

/** Planet scale for 《深夜外卖模拟小星球 · 袋鼠快送》. */
export const PLANET_RADIUS = 19;
export const SEA_RADIUS = 18.42;

export type DistrictId = 'nightmarket' | 'village' | 'cbd' | 'subway' | 'apartments' | 'coast';

/** Pickup merchant & drop-off customer anchor IDs authored by the world builder. */
export type StationId =
  | 'shop_bbq'
  | 'shop_coffee'
  | 'shop_noodle'
  | 'shop_store'
  | 'drop_village'
  | 'drop_cbd'
  | 'drop_subway'
  | 'drop_apartments'
  | 'drop_coast'
  | 'drop_market_roof';

export type UpgradeId = 'turbo' | 'shockbox' | 'radar';

export interface DistrictMeta {
  id: DistrictId;
  name: string;
  tagline: string;
  lat: number;
  lon: number;
}

export const DISTRICTS: DistrictMeta[] = [
  { id: 'nightmarket', name: '夜市烧烤街', tagline: '烟火最旺的接单大本营，烤串螺蛳粉刚出锅', lat: 0, lon: 0 },
  { id: 'village', name: '城中村握手楼', tagline: '楼距窄、楼梯多，下车跑两步更快送到', lat: 28, lon: -42 },
  { id: 'cbd', name: 'CBD 写字楼', tagline: '加班白领的冰美式续命区，注意别颠洒', lat: 26, lon: 44 },
  { id: 'subway', name: '地铁口便利店', tagline: '24H 急单高发区，十字路口行人多记得按喇叭', lat: -4, lon: 94 },
  { id: 'apartments', name: '老小区楼梯房', tagline: '巷口有飞跃斜坡捷径，稳住餐箱冲一波', lat: 14, lon: 168 },
  { id: 'coast', name: '海边观景灯塔', tagline: '海风栈道配夜景，深夜大单常有惊喜打赏', lat: -30, lon: -14 },
];

export const DISTRICT_MAP: Record<DistrictId, DistrictMeta> = Object.fromEntries(
  DISTRICTS.map(d => [d.id, d]),
) as Record<DistrictId, DistrictMeta>;

/** Convert latitude & longitude in degrees to a unit sphere normal (+Z = 0,0; +Y = north pole). */
export function dir(latDeg: number, lonDeg: number): Vector3 {
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  const cos = Math.cos(lat);
  return new Vector3(cos * Math.sin(lon), Math.sin(lat), cos * Math.cos(lon)).normalize();
}

export function resolveDistrict(normal: Vector3): DistrictId {
  let best: DistrictId = 'nightmarket';
  let bestDot = -2;
  for (const d of DISTRICTS) {
    const dot = dir(d.lat, d.lon).dot(normal);
    if (dot > bestDot) {
      bestDot = dot;
      best = d.id;
    }
  }
  return best;
}
