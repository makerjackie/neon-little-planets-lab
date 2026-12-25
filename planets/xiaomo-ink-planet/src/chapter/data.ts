import { Vector3 } from 'three';

/** Planet scale for 《小墨 · 水墨屋顶猫星球》. */
export const PLANET_RADIUS = 18;
export const SEA_RADIUS = 17.44;

export type DistrictId = 'courtyard' | 'bamboo' | 'koipond' | 'plumlane' | 'brushridge' | 'moonpavilion';
export type CatId = 'baixuan' | 'qingdai' | 'zhusha' | 'jiaomo';
export type InkToyKind = 'pot' | 'inkstone' | 'fishrack' | 'lantern';

export interface DistrictMeta {
  id: DistrictId;
  name: string;
  poem: string;
  lat: number;
  lon: number;
}

export const DISTRICTS: DistrictMeta[] = [
  { id: 'courtyard', name: '黛瓦院落', poem: '踩过青灰瓦脊，脚下生出几朵淡开的梅花墨印', lat: 0, lon: 0 },
  { id: 'bamboo', name: '竹影幽亭', poem: '风过竹叶簌簌响，白宣正窝在竹亭边打盹', lat: 14, lon: 46 },
  { id: 'koipond', name: '石桥墨池', poem: '浅浅墨池游着朱砂锦鲤，青黛在石拱桥头等风来', lat: -18, lon: 24 },
  { id: 'plumlane', name: '梅枝鱼架', poem: '朱砂红梅探过飞檐，调皮的朱砂正盯着晾鱼干', lat: 10, lon: -46 },
  { id: 'brushridge', name: '巨笔长桥', poem: '一管巨型竹节毛笔横架屋脊，炸毛小焦墨守在笔锋边', lat: 16, lon: 148 },
  { id: 'moonpavilion', name: '观月飞檐亭', poem: '登顶望见一轮淡墨满月，盖下朱砂印章便算圆满', lat: 42, lon: 6 },
];

export const DISTRICT_MAP: Record<DistrictId, DistrictMeta> = Object.fromEntries(
  DISTRICTS.map(d => [d.id, d]),
) as Record<DistrictId, DistrictMeta>;

export interface CatProfile {
  id: CatId;
  name: string;
  title: string;
  district: DistrictId;
  greetLine: string;
  followLine: string;
}

export const CAT_PROFILES: Record<CatId, CatProfile> = {
  baixuan: {
    id: 'baixuan',
    name: '白宣',
    title: '宣纸雪团',
    district: 'bamboo',
    greetLine: '喵～竹影凉快得很，小墨你踩出来的墨脚印真好看。',
    followLine: '好呀，我跟着你去观月亭看大月亮。',
  },
  qingdai: {
    id: 'qingdai',
    name: '青黛',
    title: '青花小巾',
    district: 'koipond',
    greetLine: '石桥下面的墨池浅得很，踩水也不会湿爪子呢！',
    followLine: '走吧走吧，咱们排成一队踩屋顶去！',
  },
  zhusha: {
    id: 'zhusha',
    name: '朱砂',
    title: '飞白橘侠',
    district: 'plumlane',
    greetLine: '嘿！小墨，方才那一爪拍花盆也太痛快了，算我一个！',
    followLine: '冲呀！今天非得把这片飞檐全踩一遍！',
  },
  jiaomo: {
    id: 'jiaomo',
    name: '焦墨',
    title: '炸毛小墨团',
    district: 'brushridge',
    greetLine: '哈！敢走上这管大毛笔的猫不多，小墨算你厉害！',
    followLine: '哼，那就勉为其难跟在你尾巴后头巡山吧！',
  },
};

export function dir(latDeg: number, lonDeg: number): Vector3 {
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  const cos = Math.cos(lat);
  return new Vector3(cos * Math.sin(lon), Math.sin(lat), cos * Math.cos(lon)).normalize();
}

export function resolveDistrict(normal: Vector3): DistrictId {
  let best: DistrictId = 'courtyard';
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
