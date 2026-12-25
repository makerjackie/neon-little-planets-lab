import { Color, Euler, Matrix4, Object3D, Sphere, Vector3 } from 'three';
import { buildBody, type BodyDims } from './body';
import { buildModelBody } from './modelBody';
import type { Outfit } from './outfit';
import { PALETTE } from '../art/toon';
import * as P from './parts';
import type { AnimContext, GestureFn, HumanoidAnimator, LayerName } from './animator';
import type { Stance } from '../contracts';
import type { NpcId } from '../chapter/data';
import { Rig, SkinBuilder, type Bone, type Pose, type EulerOrder, type Place, type Raw, type SkinMesh } from './skin';
import type { CharacterMaterials } from './materials';

export const DIM = {
  hipY: 0.30, thigh: 0.115, shin: 0.11, hipX: 0.085,
  waist: 0.33, neck: 0.30, shoulderX: 0.185, shoulderY: 0.235,
  upperArm: 0.115, foreArm: 0.10, headY: 0.19,
} as const;

export type Build = 'child' | 'adult' | 'elder';

function proportions(spec: HumanoidSpec): BodyDims & { headUnit: number } {
  const build = spec.build ?? 'child';
  const adult = build !== 'child';
  const legLong = spec.legLength ?? 1;
  const thigh = (adult ? 0.238 : 0.212) * legLong, shin = (adult ? 0.228 : 0.205) * legLong;
  const ankle = adult ? 0.066 : 0.062;
  const torsoH = (adult ? 1.14 : 1.0) * (spec.torsoLength ?? 1);
  const w = spec.torso?.w ?? 1, d = spec.torso?.d ?? 1;
  const shoulders = (adult ? 1.12 : 1.0) * (spec.shoulders ?? 1);
  return {
    ankle, shin, thigh, hipX: (adult ? 0.068 : 0.062) * (0.7 + 0.3 * w), hipY: ankle + shin + thigh,
    waistUp: (adult ? 0.085 : 0.075) * torsoH, crotch: -0.12 * torsoH,
    shoulderY: 0.196 * torsoH, shoulderX: (0.112 * w + 0.016) * (0.55 + 0.45 * shoulders), neckY: 0.252 * torsoH,
    upperArm: (adult ? 0.168 : 0.148) * (spec.armLength ?? 1), foreArm: (adult ? 0.15 : 0.13) * (spec.armLength ?? 1),
    torsoH, w, d, belly: (spec.torso?.belly ?? 0) * 0.7, shoulders, chest: spec.chest ?? 0,
    arm: (spec.arm ?? 1) * (adult ? 1.12 : 1), leg: (spec.leg ?? 1) * (adult ? 1.1 : 1), neck: adult ? 1.2 : 1,
    foot: (adult ? 1.12 : 1) * (spec.footSize ?? 1), hand: adult ? 1.12 : 1,
    headUnit: (adult ? 0.32 : 0.33) * (spec.headUnit ?? 1),
  };
}

export type HumanoidId = 'player' | Exclude<NpcId, 'cat'>;

export interface Gait {
  freq: number;
  swing: number;
  bob: number;
}

export interface HeadSpec { rx: number; ry: number; rz: number; cy: number; cz?: number }

export interface HumanoidSpec {
  id: HumanoidId;
  scale: number;
  build?: Build;
  outfit?: Outfit;
  legLength?: number;
  armLength?: number;
  torsoLength?: number;
  shoulders?: number;
  chest?: number;
  footSize?: number;
  headUnit?: number;
  skin: string;
  skinShade?: string;
  blush?: string | null;
  shirt: string;
  pants: string;
  shoes: string;
  sleeve?: string;
  forearm?: 'sleeve' | 'skin';
  hem?: number;
  torso?: { w?: number; d?: number; belly?: number };
  arm?: number;
  leg?: number;
  headScale?: number;
  gait?: Partial<Gait>;
  reach?: number;
  alive?: boolean;
  noNose?: boolean;
  noCatchlight?: boolean;
  noseScale?: number;
  eye?: number;
  eyeGap?: number;
  shinColor?: string;
  browColor?: string;
  browSize?: number;
  seat?: number;
  decorate?: (ctx: Ctx) => void;
  gestures?: Partial<Record<LayerName, GestureFn>>;
  stances?: Partial<Record<Exclude<Stance, 'default'>, GestureFn>>;
  animate?: (final: Pose, a: AnimContext, animator: HumanoidAnimator) => void;
}

export interface Ctx {
  rig: Rig;
  skin: SkinBuilder;
  spec: HumanoidSpec;
  head: HeadSpec;
  state: Record<string, number>;
  part(bone: string | Bone, raw: Raw, color: string | number | Color, place?: Place): void;
  ink(bone: string | Bone, raw: Raw, place?: Place): void;
  glow(bone: string | Bone, raw: Raw, color: string | number | Color, place?: Place): void;
  bone(name: string, parent: string | Bone, rest: readonly [number, number, number], order?: EulerOrder): Bone;
  headPoint(x: number, y: number, lift?: number): { at: [number, number, number]; rot: [number, number, number] };
  attachments: Record<string, { bone: Bone; offset: Matrix4; object: Object3D }>;
  attach(name: string, bone: string | Bone, at: readonly [number, number, number]): Object3D;
}

export const INK = PALETTE.ink;

const TORSO_POINTS = (belly: number): [number, number][] => [
  [0, 0.325], [0.075, 0.318], [0.12, 0.295], [0.152, 0.25], [0.163, 0.18], [0.166 + belly * 0.5, 0.10], [0.166 + belly, 0.02],
  [0.158 + belly * 0.6, -0.04], [0.135, -0.085], [0.06, -0.10], [0, -0.103],
];

export function torsoSection(spec: HumanoidSpec, y: number): [number, number] {
  const points = TORSO_POINTS(spec.torso?.belly ?? 0);
  const w = spec.torso?.w ?? 1, d = (spec.torso?.d ?? 1) * 0.82;
  let r = 0;
  for (let k = 1; k < points.length; k++) {
    const [r1, y1] = points[k - 1], [r2, y2] = points[k];
    if (y <= y1 && y >= y2) { r = r1 + (r2 - r1) * ((y1 - y) / (y1 - y2 || 1)); break; }
  }
  return [r * w, r * d];
}

export function torsoRing(c: Ctx, y: number, thickness: number, color: string | number | Color, lift = 0.006, bone: string | Bone = 'torso'): void {
  const [rx, rz] = torsoSection(c.spec, y);
  const h = thickness / 2;
  c.part(bone, P.lathe([{ r: 1, y: h }, { r: 1, y: -h }], 18, rx + lift, rz + lift), color, { at: [0, y, 0] });
}

function clamp01(x: number): number { return Math.min(1, Math.max(0, x)); }

export function skullShell(c: Ctx, colorOf: (y: number, a: number) => string | number | Color, options: { grow?: number; cutY?: number; seg?: number; rings?: number; arc?: readonly [number, number]; bone?: string | Bone; tilt?: number } = {}): void {
  const { head } = c;
  const g = options.grow ?? 0.02;
  const rings = options.rings ?? 7;
  const cut = Math.acos(clamp01((options.cutY ?? 0.1) / (head.ry + g)));
  const profile: P.ProfilePoint[] = [];
  for (let k = 0; k <= rings; k++) {
    const a = (k / rings) * cut;
    const y = Math.cos(a) * (head.ry + g);
    profile.push({ r: Math.sin(a), y, color: colorOf(y, a) });
  }
  c.part(options.bone ?? 'head', P.lathe(profile, options.seg ?? 16, head.rx + g, head.rz + g, options.arc), '#ffffff', { at: [0, head.cy, 0], rot: [options.tilt ?? 0, 0, 0] });
}

export function shade(color: string | number | Color, factor: number): Color {
  return new Color(color as Color).multiplyScalar(factor);
}
export function tint(color: string | number | Color, toward: string | number | Color, amount: number): Color {
  return new Color(color as Color).lerp(new Color(toward as Color), amount);
}

export interface HumanoidBuild {
  dims: BodyDims & { headUnit: number };
  rig: Rig;
  meshes: SkinMesh[];
  spec: HumanoidSpec;
  attachments: Ctx['attachments'];
  height: number;
  head: HeadSpec;
  state: Record<string, number>;
}

export function legacyOutfit(spec: HumanoidSpec): Outfit {
  const bare = (c?: string) => !c || c === spec.skin;
  const singlet = spec.sleeve !== undefined && bare(spec.sleeve);
  const long = !singlet && spec.forearm !== 'skin';
  const shorts = spec.shinColor !== undefined && spec.shinColor !== spec.pants;
  const socks = shorts && !bare(spec.shinColor) ? spec.shinColor : null;
  return {
    top: { kind: singlet ? 'singlet' : long ? 'longsleeve' : 'tee', color: spec.shirt, sleeve: singlet ? 'none' : long ? 'long' : 'short' },
    bottom: bare(spec.pants) ? { kind: 'none', color: spec.pants } : { kind: shorts ? 'shorts' : 'trousers', color: spec.pants },
    shoes: { kind: 'leather', color: spec.shoes },
    socks, sockHeight: socks ? 0.12 : undefined,
  };
}

export function buildHumanoid(spec: HumanoidSpec, materials: CharacterMaterials): HumanoidBuild {
  const rig = new Rig();
  const skin = new SkinBuilder(rig);
  const D = proportions(spec);
  const hs = spec.headScale ?? 1;
  const head: HeadSpec = { rx: 0.245 * hs, ry: 0.225 * hs, rz: 0.235 * hs, cy: DIM.headY * hs };
  const attachments: Ctx['attachments'] = {};
  const boneOf = (b: string | Bone) => (typeof b === 'string' ? rig.bone(b) : b);
  const unit = new Map<Bone, number>();
  const designPoint = (bone: Bone, at: readonly [number, number, number]): [number, number, number] => {
    const v = new Vector3(...at);
    if (bone.design) v.applyMatrix4(bone.design);
    return [v.x, v.y, v.z];
  };

  const state: Record<string, number> = {};
  const ctx: Ctx = {
    rig, skin, spec, head, attachments, state,
    part: (bone, raw, color, place) => skin.add('body', boneOf(bone), raw, color, place, true),
    ink: (bone, raw, place) => skin.add('ink', boneOf(bone), raw, INK, place, true),
    glow: (bone, raw, color, place) => skin.add('glow', boneOf(bone), raw, color, place, true),
    bone: (name, parent, rest, order = 'XZY') => {
      const p = boneOf(parent);
      const child = rig.add(name, p, designPoint(p, rest), order);
      const u = unit.get(p) ?? 1;
      unit.set(child, u);
      if (u !== 1) child.design = new Matrix4().makeScale(u, u, u);
      return child;
    },
    headPoint(x, y, lift = 0) {
      const dy = y - head.cy;
      const q = 1 - (x / head.rx) ** 2 - (dy / head.ry) ** 2;
      const z = head.rz * Math.sqrt(Math.max(0.02, q));
      const nx = x / head.rx ** 2, ny = dy / head.ry ** 2, nz = z / head.rz ** 2;
      const length = Math.hypot(nx, ny, nz);
      return {
        at: [x + (nx / length) * lift, y + (ny / length) * lift, (head.cz ?? 0) + z + (nz / length) * lift],
        rot: [-Math.asin(ny / length), Math.atan2(nx, nz), 0],
      };
    },
    attach(name, bone, at) {
      const object = new Object3D();
      object.name = name;
      const b = boneOf(bone);
      const [x, y, z] = designPoint(b, at);
      attachments[name] = { bone: b, offset: new Matrix4().makeTranslation(x, y, z), object };
      return object;
    },
  };

  const root = rig.add('root', null, [0, 0, 0], 'YXZ');
  const body = rig.add('body', root, [0, 0, 0], 'YXZ');
  const hips = rig.add('hips', body, [0, D.hipY, 0], 'YXZ');
  const torso = rig.add('torso', body, [0, D.hipY + D.waistUp, 0], 'YXZ');
  const headBone = rig.add('head', torso, [0, D.neckY, 0], 'YXZ');
  const pair = (name: string, parent: { L: Bone; R: Bone } | Bone, fallback: [number, number, number]) => {
    const p = (k: 'L' | 'R') => ('L' in parent ? parent[k] : parent);
    return {
      L: rig.add(`${name}L`, p('L'), fallback),
      R: rig.add(`${name}R`, p('R'), [-fallback[0], fallback[1], fallback[2]]),
    };
  };
  const thigh = pair('thigh', hips, [D.hipX, 0, 0]);
  const shin = pair('shin', thigh, [0, -D.thigh, 0]);
  const foot = pair('foot', shin, [0, -D.shin, 0]);
  const arm = pair('arm', torso, [D.shoulderX, D.shoulderY, 0]);
  const fore = pair('fore', arm, [0, -D.upperArm, 0]);
  const hand = pair('hand', fore, [0, -D.foreArm, 0]);

  const torsoSy = D.torsoH * (0.262 + 0.12) / 0.428;
  const lift = -0.12 * D.torsoH + 0.103 * torsoSy;
  const torsoDesign = new Matrix4().makeScale(0.675 * D.shoulders ** 0.5, torsoSy, 0.63).premultiply(new Matrix4().makeTranslation(0, lift, 0));
  torso.design = torsoDesign;
  hips.design = new Matrix4().makeTranslation(0, D.waistUp, 0).multiply(torsoDesign).multiply(new Matrix4().makeTranslation(0, -0.03, 0));
  const limbDesign = (r: number, len: number) => new Matrix4().makeScale(r, len, r);
  for (const k of ['L', 'R'] as const) {
    thigh[k].design = limbDesign(0.8, D.thigh / DIM.thigh);
    shin[k].design = limbDesign(0.68, D.shin / DIM.shin);
    foot[k].design = new Matrix4().makeScale(0.64 * D.foot, D.ankle / 0.072, 0.85 * D.foot);
    arm[k].design = limbDesign(0.68 * D.arm, D.upperArm / DIM.upperArm);
    fore[k].design = limbDesign(0.62 * D.arm, D.foreArm / DIM.foreArm);
    hand[k].design = new Matrix4().makeScale(0.62 * D.hand, 0.62 * D.hand, 0.62 * D.hand);
  }
  headBone.design = new Matrix4().makeScale(D.headUnit, D.headUnit, D.headUnit);
  unit.set(headBone, D.headUnit);
  state.headUnit = D.headUnit;
  state.hipY = D.hipY;
  state.legLength = D.thigh + D.shin;
  state.ankle = D.ankle;

  const eyeX = (spec.eyeGap ?? 0.095) * hs;
  const eyeY = head.cy + 0.015 * hs;
  const eyePoint = ctx.headPoint(eyeX, eyeY, -0.012);
  const mouthPoint = ctx.headPoint(0, head.cy - 0.095 * hs, 0.002);
  const browY = head.cy + 0.075 * hs;
  const browPoint = ctx.headPoint(eyeX, browY, 0.0);
  ctx.bone('eyeL', headBone, eyePoint.at, 'XZY');
  ctx.bone('eyeR', headBone, [-eyePoint.at[0], eyePoint.at[1], eyePoint.at[2]], 'XZY');
  ctx.bone('mouth', headBone, mouthPoint.at, 'XZY');
  ctx.bone('browL', headBone, browPoint.at, 'XZY');
  ctx.bone('browR', headBone, [-browPoint.at[0], browPoint.at[1], browPoint.at[2]], 'XZY');

  const outfit = spec.outfit ?? legacyOutfit(spec);
  const modelled = buildModelBody({
    rig, skin, dims: D,
    build: spec.build === 'elder' || spec.build === 'adult' ? 'adult' : 'child',
    skinColor: spec.skin, outfit, channel: 'body',
    heavy: Math.min(1, (spec.torso?.belly ?? 0) / 0.05),
    female: 0,
  });
  if (!modelled) buildBody({ rig, skin, dims: D, skinColor: spec.skin, outfit, channel: 'body' });

  // Head + facial features
  const skinShade = spec.skinShade ?? tint(spec.skin, '#d87a6a', 0.22);
  ctx.part(headBone, P.ellipsoid(head.rx, head.ry, head.rz, 16, 10), spec.skin, { at: [0, head.cy, 0] });
  for (const sign of [1, -1]) ctx.part(headBone, P.ellipsoid(0.04 * hs, 0.052 * hs, 0.026 * hs, 6, 4), skinShade, { at: [sign * (head.rx - 0.01 * hs), head.cy - 0.005, -0.01], rot: [0, sign * 0.15, 0] });
  if (!spec.noNose) {
    const nose = ctx.headPoint(0, head.cy - 0.035 * hs, 0.004);
    const ns = spec.noseScale ?? 1;
    ctx.part(headBone, P.ellipsoid(0.03 * hs * ns, 0.027 * hs * ns, 0.03 * hs * ns, 7, 5), skinShade, { at: nose.at });
  }
  if (spec.blush !== null) {
    const cheek = spec.blush ?? '#e8958e';
    for (const sign of [1, -1]) {
      const point = ctx.headPoint(sign * 0.15 * hs, head.cy - 0.06 * hs, 0.002);
      ctx.part(headBone, P.disc(0.036 * hs, 10), cheek, { at: point.at, rot: point.rot, scale: [1, 0.7, 1] });
    }
  }
  const ink = spec.eye ?? 1;
  for (const [name, sign] of [['eyeL', 1], ['eyeR', -1]] as const) {
    const rot: [number, number, number] = [eyePoint.rot[0], sign * eyePoint.rot[1], 0];
    ctx.ink(name, P.ellipsoid(0.026 * ink * hs, 0.034 * ink * hs, 0.02 * hs, 8, 5), { rot });
    if (!spec.noCatchlight) {
      const offset = new Vector3(sign * 0.008 * ink * hs, 0.012 * ink * hs, 0.0205 * hs).applyEuler(new Euler(rot[0], rot[1], 0, 'YXZ'));
      ctx.part(name, P.disc(0.0085 * ink * hs, 7), '#fbfaf4', { at: [offset.x, offset.y, offset.z], rot });
    }
  }
  ctx.ink('mouth', P.halfDisc(10), { rot: mouthPoint.rot, scale: [0.036 * hs, 0.034 * hs, 1] });
  for (const [name, sign] of [['browL', 1], ['browR', -1]] as const) {
    const bs = spec.browSize ?? 1;
    if (spec.browColor) ctx.part(name, P.ellipsoid(0.044 * hs * bs, 0.02 * hs * bs, 0.022 * hs * bs, 8, 5), spec.browColor, { rot: [browPoint.rot[0], sign * browPoint.rot[1], 0] });
    else ctx.ink(name, P.box(0.062 * hs, 0.013 * hs, 0.012 * hs), { rot: [browPoint.rot[0], sign * browPoint.rot[1], 0] });
  }

  ctx.attach('head', headBone, [0, head.cy, 0]);
  ctx.attach('hand', hand.R, [0, -0.05, 0.02]);
  spec.decorate?.(ctx);

  const top = headBone.bind.y + head.cy * D.headUnit + (head.ry + 0.03) * D.headUnit;
  const reach = spec.reach ?? 0;
  const radius = (top * 0.8 + 0.25) * spec.scale + reach;
  const bounds = new Sphere(new Vector3(0, top * 0.5 * spec.scale + reach * 0.5, 0), radius + reach * 0.5);
  const meshes = skin.build({
    body: spec.alive ? materials.player : materials.body,
    ink: materials.ink,
    glow: materials.glow,
  }, bounds);
  return { dims: D, rig, meshes, spec, attachments, height: top * spec.scale, head, state };
}
