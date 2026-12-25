import { Color, Vector3 } from 'three';
import type { BodyDims } from './body';
import type { Outfit, Top } from './outfit';
import type { Bone, ChannelName, Place, Raw, Rig, SkinBuilder } from './skin';
import type { Ctx } from './humanoid';
import { people, type PeopleData, type PeoplePart } from './people';

export interface ModelBodyBuild {
  rig: Rig;
  skin: SkinBuilder;
  dims: BodyDims & { headUnit: number };
  build: 'child' | 'adult';
  skinColor: string;
  outfit: Outfit;
  channel: ChannelName;
  heavy: number;
  female: number;
}

const CANON = {
  child: { H: 1, sh: 1, arm: 1, leg: 1, foot: 1, hand: 1, headUnit: 0.33 },
  adult: { H: 1.14, sh: 1.12, arm: 1.12, leg: 1.1, foot: 1.12, hand: 1.12, headUnit: 0.32 },
} as const;

function sleeveOf(top: Top): string {
  if (top.sleeve) return top.sleeve;
  if (top.kind === 'singlet') return 'none';
  if (top.kind === 'longsleeve' || top.kind === 'jacket') return 'long';
  return 'short';
}

export function outfitPartNames(outfit: Outfit): { top: string; bottom: string | null; shoes: string | null; extras: string[] } {
  const top = outfit.top;
  const pattern = top.stripes ? ':stripes' : top.bands?.length ? ':bands' : '';
  const extras: string[] = [];
  if (outfit.vest) extras.push(`vest:${outfit.vest.sleeve ?? 'none'}`);
  if (outfit.apron) extras.push(`apron:${outfit.apron.bib ? 'bib' : 'plain'}`);
  if (outfit.oversleeves) extras.push('oversleeves');
  if (outfit.socks) extras.push(`socks:${(outfit.sockHeight ?? 0.035) > 0.07 ? 'high' : 'low'}`);
  return {
    top: `top:${top.kind}:${sleeveOf(top)}${pattern}`,
    bottom: outfit.bottom.kind === 'none' ? null : `bottom:${outfit.bottom.kind}`,
    shoes: outfit.shoes.kind === 'barefoot' ? null : `shoes:${outfit.shoes.kind}`,
    extras,
  };
}

type Placed = { part: PeoplePart; colors: Record<string, string> };

export function outfitParts(data: PeopleData, build: string, outfit: Outfit): Placed[] | null {
  const names = outfitPartNames(outfit);
  const out: Placed[] = [];
  let missing = false;
  const add = (name: string | null, colors: Record<string, string>) => {
    if (!name) return;
    const part = data.parts.get(`${build}|${name}`);
    if (!part) { missing = true; return; }
    out.push({ part, colors });
  };
  const hex = (c: string, f: number) => `#${new Color(c).multiplyScalar(f).getHexString()}`;
  const { top, bottom, shoes } = outfit;
  const band = top.bands ?? [];
  add(names.top, {
    main: top.color, trim: top.trim ?? hex(top.color, 0.88), stripe: top.stripes?.color ?? band[0]?.[2] ?? top.color,
    accent: band[1]?.[2] ?? top.color, second: top.open ?? top.color, button: top.buttons ?? hex(top.color, 0.8),
    petal: top.flowers?.petal ?? top.color, center: top.flowers?.center ?? top.color, inner: hex(top.color, 0.72),
    sole: top.skirt?.color ?? top.color,
  });
  add(names.bottom, { main: bottom.color, second: bottom.cuff ?? hex(bottom.color, 1.15), trim: bottom.belt ?? bottom.suspenders ?? bottom.color, stripe: bottom.pleats ?? hex(bottom.color, 0.85), inner: hex(bottom.color, 0.72) });
  const sole = shoes.sole ?? (shoes.kind === 'leather' || shoes.kind === 'boot' ? hex(shoes.color, 0.55) : shoes.kind === 'sandal' || shoes.kind === 'flipflop' ? hex(shoes.color, 0.85) : '#e9e4d6');
  add(names.shoes, { main: shoes.color, sole, accent: shoes.accent ?? shoes.color, inner: hex(shoes.color, 0.6) });
  for (const extra of names.extras) {
    const kind = extra.split(':')[0];
    if (kind === 'vest' && outfit.vest) add(extra, { main: outfit.vest.color, trim: outfit.vest.trim ?? hex(outfit.vest.color, 0.88), button: outfit.vest.buttons ?? hex(outfit.vest.color, 0.7), inner: hex(outfit.vest.color, 0.72) });
    if (kind === 'apron' && outfit.apron) add(extra, { main: outfit.apron.color, trim: outfit.apron.tie ?? hex(outfit.apron.color, 0.85), second: outfit.apron.pocket ?? outfit.apron.color, petal: outfit.apron.flowers?.petal ?? outfit.apron.color, center: outfit.apron.flowers?.center ?? outfit.apron.color, inner: hex(outfit.apron.color, 0.72) });
    if (kind === 'oversleeves' && outfit.oversleeves) add(extra, { main: outfit.oversleeves, trim: hex(outfit.oversleeves, 0.82), inner: hex(outfit.oversleeves, 0.72) });
    if (kind === 'socks' && outfit.socks) add(extra, { main: outfit.socks, inner: hex(outfit.socks, 0.8) });
  }
  return missing ? null : out;
}

const tmp = new Vector3();
const tmpN = new Vector3();

export function buildModelBody(b: ModelBodyBuild): boolean {
  const data = people();
  if (!data) return false;
  const body = data.parts.get(`${b.build}|body`);
  const garments = body ? outfitParts(data, b.build, b.outfit) : null;
  if (!body || !garments) return false;
  const canon = data.rigs[b.build];
  const C = CANON[b.build];
  const D = b.dims;
  const rig = b.rig;
  const len = (a: string, c: string) => Math.abs(canon[a][1] - canon[c][1]);
  const map = data.bones.map(name => {
    const bone = rig.bone(name);
    const side = name.endsWith('L') || name.endsWith('R') ? name.slice(-1) : '';
    const kind = side ? name.slice(0, -1) : name;
    let s: [number, number, number] = [1, 1, 1];
    const legR = D.leg / C.leg, armR = D.arm / C.arm;
    switch (kind) {
      case 'hips': s = [D.w, D.torsoH / C.H, D.d]; break;
      case 'torso': s = [D.w * Math.sqrt(D.shoulders / C.sh), D.torsoH / C.H, D.d]; break;
      case 'head': { const u = D.headUnit / C.headUnit; s = [u, u, u]; break; }
      case 'thigh': s = [legR, D.thigh / len(`thigh${side}`, `shin${side}`), legR]; break;
      case 'shin': s = [legR, D.shin / len(`shin${side}`, `foot${side}`), legR]; break;
      case 'foot': s = [D.foot / C.foot, D.ankle / canon[`foot${side}`][1], D.foot / C.foot]; break;
      case 'arm': s = [armR, D.upperArm / len(`arm${side}`, `fore${side}`), armR]; break;
      case 'fore': s = [armR, D.foreArm / len(`fore${side}`, `hand${side}`), armR]; break;
      case 'hand': { const h = D.hand / C.hand; s = [h, h, h]; break; }
    }
    return { index: bone.index, bind: bone.bind, canon: canon[name], s };
  });

  const hidden = new Uint8Array(body.vertices);
  for (const g of garments) for (let k = 0; k < g.part.hidden.length; k += 2) hidden.fill(1, g.part.hidden[k], g.part.hidden[k] + g.part.hidden[k + 1]);

  const place = (part: PeoplePart, colors: Record<string, string>, dropCovered: boolean) => {
    const n = part.vertices;
    const p = new Float32Array(n * 3), nn = new Float32Array(n * 3), c = new Float32Array(n * 3);
    const a = new Int32Array(n), bb = new Int32Array(n), w = new Float32Array(n);
    const heavy = part.deltas.heavy, female = part.deltas.female;
    const slotColor = data.slots.map(slot => new Color(slot === 'skin' ? b.skinColor : colors[slot] ?? colors.main ?? b.skinColor));
    for (let v = 0; v < n; v++) {
      let x = part.position[v * 3], y = part.position[v * 3 + 1], z = part.position[v * 3 + 2];
      if (heavy && b.heavy) { x += heavy[v * 3] * b.heavy; y += heavy[v * 3 + 1] * b.heavy; z += heavy[v * 3 + 2] * b.heavy; }
      if (female && b.female) { x += female[v * 3] * b.female; y += female[v * 3 + 1] * b.female; z += female[v * 3 + 2] * b.female; }
      const wa = part.weight[v] / 255;
      const A = map[part.bone0[v]], Bm = map[part.bone1[v]];
      const nx = part.normal[v * 3] / 127, ny = part.normal[v * 3 + 1] / 127, nz = part.normal[v * 3 + 2] / 127;
      tmp.set(0, 0, 0); tmpN.set(0, 0, 0);
      for (const [M, weight] of [[A, wa], [Bm, 1 - wa]] as const) {
        if (weight <= 0) continue;
        tmp.x += (M.bind.x + (x - M.canon[0]) * M.s[0]) * weight;
        tmp.y += (M.bind.y + (y - M.canon[1]) * M.s[1]) * weight;
        tmp.z += (M.bind.z + (z - M.canon[2]) * M.s[2]) * weight;
        tmpN.x += (nx / M.s[0]) * weight; tmpN.y += (ny / M.s[1]) * weight; tmpN.z += (nz / M.s[2]) * weight;
      }
      tmpN.normalize();
      p[v * 3] = tmp.x; p[v * 3 + 1] = tmp.y; p[v * 3 + 2] = tmp.z;
      nn[v * 3] = tmpN.x; nn[v * 3 + 1] = tmpN.y; nn[v * 3 + 2] = tmpN.z;
      const col = slotColor[part.slot[v]];
      c[v * 3] = col.r; c[v * 3 + 1] = col.g; c[v * 3 + 2] = col.b;
      a[v] = A.index; bb[v] = Bm.index; w[v] = wa;
    }
    let index: ArrayLike<number> = part.index;
    if (dropCovered) {
      const keep: number[] = [];
      for (let t = 0; t < part.index.length; t += 3) {
        const i0 = part.index[t], i1 = part.index[t + 1], i2 = part.index[t + 2];
        if (hidden[i0] && hidden[i1] && hidden[i2]) continue;
        keep.push(i0, i1, i2);
      }
      index = keep;
    }
    b.skin.addBound(b.channel, { p, n: nn, c, a, b: bb, w, i: index });
  };
  place(body, {}, true);
  for (const g of garments) place(g.part, g.colors, false);
  return true;
}

export function modelHair(c: Ctx, name: string, colors: { main: string; accent?: string }, bone: string | Bone = 'head', place?: Place, mirror = false): boolean {
  const data = people();
  const part = data?.parts.get(`hair|hair:${name}`);
  if (!data || !part) return false;
  const accent = data.slots.indexOf('accent');
  for (const [wantAccent, color] of [[false, colors.main], [true, colors.accent ?? colors.main]] as const) {
    const raw: Raw = { p: [], n: [], i: [] };
    const remap = new Map<number, number>();
    for (let t = 0; t < part.index.length; t += 3) {
      const tri = [part.index[t], part.index[t + 1], part.index[t + 2]];
      if ((part.slot[tri[0]] === accent) !== wantAccent) continue;
      const order = mirror ? [tri[0], tri[2], tri[1]] : tri;
      for (const v of order) {
        let k = remap.get(v);
        if (k === undefined) {
          k = raw.p.length / 3;
          remap.set(v, k);
          const sx = mirror ? -1 : 1;
          raw.p.push(part.position[v * 3] * sx, part.position[v * 3 + 1], part.position[v * 3 + 2]);
          raw.n.push((part.normal[v * 3] / 127) * sx, part.normal[v * 3 + 1] / 127, part.normal[v * 3 + 2] / 127);
        }
        raw.i.push(k);
      }
    }
    if (raw.i.length) c.part(bone, raw, color, place);
  }
  return true;
}
