import { BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, Group, Mesh, type ShaderMaterial } from 'three';
import { createToonMaterial } from '../art/toon';
import { HARBOR_PALETTE } from '../world/palette';
import * as P from './parts';
import type { Bone, ChannelName, Rig, SkinBuilder } from './skin';
import type { Outfit, Top } from './outfit';

export interface BodyDims {
  ankle: number;
  shin: number;
  thigh: number;
  hipX: number;
  hipY: number;
  waistUp: number;
  crotch: number;
  shoulderY: number;
  shoulderX: number;
  neckY: number;
  upperArm: number;
  foreArm: number;
  torsoH: number;
  w: number;
  d: number;
  belly: number;
  shoulders: number;
  chest: number;
  arm: number;
  leg: number;
  neck: number;
  foot: number;
  hand: number;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

interface Sample { y: number; r: number }
interface Layer {
  from: number;
  to: number;
  thick: number;
  color: string | ((y: number) => string);
  flare?: number;
  breaks?: readonly number[];
  z: number;
}

function radiusAt(samples: readonly Sample[], y: number): number {
  if (y >= samples[0].y) return samples[0].r;
  for (let k = 1; k < samples.length; k++) {
    const a = samples[k - 1], b = samples[k];
    if (y <= a.y && y >= b.y) {
      const t = (a.y - y) / (a.y - b.y || 1);
      const s = t * t * (3 - 2 * t) * 0.35 + t * 0.65;
      return a.r + (b.r - a.r) * s;
    }
  }
  return samples[samples.length - 1].r;
}

function dress(samples: readonly Sample[], skin: string, layers: readonly Layer[], step = 0.03): P.ProfilePoint[] {
  const top = samples[0].y, bottom = samples[samples.length - 1].y;
  const ys = new Set<number>();
  for (const s of samples) ys.add(s.y);
  for (let y = top; y > bottom; y -= step) ys.add(y);
  for (const layer of layers) {
    for (const y of [layer.from, layer.to, ...(layer.breaks ?? [])]) if (y < top && y > bottom) ys.add(y);
    if (layer.flare && layer.to > bottom) ys.add(Math.min(layer.from, layer.to + 0.025));
  }
  const sorted = [...ys].sort((a, b) => b - a);
  const state = (y: number, probe: number): { r: number; color: string } => {
    const base = radiusAt(samples, y);
    let best: Layer | null = null;
    for (const layer of layers) {
      if (probe <= layer.to || probe > layer.from) continue;
      if (!best || layer.z > best.z) best = layer;
    }
    if (!best || base < 1e-5) return { r: base, color: skin };
    let r = base + best.thick;
    if (best.flare) r += best.flare * (1 - smooth(best.to, best.to + 0.025, y));
    for (const layer of layers) if (layer !== best && probe > layer.to && probe <= layer.from && layer.z < best.z) r = Math.max(r, base + layer.thick + 0.004);
    return { r, color: typeof best.color === 'function' ? best.color(probe) : best.color };
  };
  const out: P.ProfilePoint[] = [];
  const eps = 1e-4;
  for (const y of sorted) {
    const above = state(y, y + eps), below = state(y, y - eps);
    if (Math.abs(above.r - below.r) > 1e-5 || above.color !== below.color) {
      out.push({ r: above.r, y, color: above.color }, { r: below.r, y, color: below.color });
    } else out.push({ r: above.r, y, color: above.color });
  }
  return out;
}

function striped(base: string, stripe: string | undefined, from: number, to: number, every: number, width: number): { color: string | ((y: number) => string); breaks: number[] } {
  if (!stripe) return { color: base, breaks: [] };
  const breaks: number[] = [];
  for (let y = from - every * 0.5; y > to; y -= every) breaks.push(y, y - width);
  const color = (y: number) => {
    const k = ((from - every * 0.5 - y) % every + every) % every;
    return k >= 0 && k < width ? stripe : base;
  };
  return { color, breaks };
}

function bands(base: string | ((y: number) => string), list: readonly (readonly [number, number, string])[] | undefined): { color: string | ((y: number) => string); breaks: number[] } {
  if (!list?.length) return { color: base, breaks: [] };
  const breaks = list.flatMap(([y, h]) => [y + h / 2, y - h / 2]);
  const color = (y: number) => {
    for (const [cy, h, c] of list) if (y <= cy + h / 2 && y > cy - h / 2) return c;
    return typeof base === 'function' ? base(y) : base;
  };
  return { color, breaks };
}

export interface BodyBuild {
  rig: Rig;
  skin: SkinBuilder;
  dims: BodyDims;
  skinColor: string;
  outfit: Outfit;
  channel: ChannelName;
}

const SLEEVE_HEM: Record<string, (upper: number, fore: number) => number> = {
  none: () => -1,
  short: upper => upper * 0.42,
  elbow: upper => upper - 0.006,
  long: (upper, fore) => upper + fore - 0.012,
  rolled: (upper, fore) => upper + fore * 0.4,
};

function sleeveOf(top: Top): string {
  if (top.sleeve) return top.sleeve;
  if (top.kind === 'singlet') return 'none';
  if (top.kind === 'longsleeve' || top.kind === 'jacket') return 'long';
  return 'short';
}

export function buildBody(b: BodyBuild): void {
  const { rig, skin, dims: D, skinColor, outfit, channel } = b;
  const top = outfit.top, bottom = outfit.bottom;
  const bone = (name: string) => rig.bone(name);
  const hips = bone('hips'), torso = bone('torso'), head = bone('head');
  const tb = torso.bind;

  const H = D.torsoH, W = D.w, sh = D.shoulders;
  const torsoSamples: Sample[] = [
    [0.262, 0], [0.258, 0.03], [0.252, 0.05], [0.242, 0.074 * sh], [0.228, 0.097 * sh], [0.208, 0.111 * sh], [0.175, 0.114 * sh], [0.14, 0.11 * (0.5 + 0.5 * sh)],
    [0.115, 0.106], [0.06, 0.098], [0.01, 0.094], [-0.035, 0.098], [-0.07, 0.103], [-0.092, 0.095], [-0.108, 0.07], [-0.117, 0.035], [-0.12, 0],
  ].map(([y, r]) => {
    const yy = y * H;
    const belly = D.belly * Math.max(0, 1 - Math.abs(yy - 0.03 * H) / (0.09 * H));
    return { y: yy, r: (r + belly) * W };
  });
  const waistLine = 0.012 * H;
  const layers: Layer[] = [];
  const topHem = top.hem ?? (top.kind === 'dress' ? -0.02 * H : -0.038 * H);
  const neckline = top.kind === 'singlet' ? 0.2 * H : top.kind === 'shirt' || top.kind === 'polo' || top.kind === 'jacket' ? 0.246 * H : 0.234 * H;
  const topColor0 = striped(top.color, top.stripes?.color, neckline, topHem, top.stripes?.every ?? 0.034, top.stripes?.width ?? 0.014);
  const topColor = bands(topColor0.color, top.bands);
  const tucked = !!top.tucked;
  layers.push({ from: neckline, to: topHem, thick: tucked ? 0.008 : 0.012, color: topColor.color, breaks: [...topColor0.breaks, ...topColor.breaks], flare: tucked ? 0 : 0.004, z: tucked ? 1 : 3 });
  if (top.trim && !tucked && top.kind !== 'dress') layers.push({ from: topHem + 0.012, to: topHem, thick: 0.0125, color: top.trim, z: tucked ? 1.5 : 3.5 });
  if (bottom.kind !== 'none') {
    layers.push({ from: waistLine, to: -1, thick: tucked ? 0.011 : 0.008, color: bottom.color, z: tucked ? 2 : 1 });
    if (bottom.belt) layers.push({ from: waistLine + 0.004, to: waistLine - 0.014, thick: tucked ? 0.0125 : 0.0085, color: bottom.belt, z: tucked ? 2.5 : 1.5 });
  }
  const vest = outfit.vest;
  const vestHem = vest?.hem ?? Math.min(topHem, -0.03 * H) - 0.012;
  if (vest) {
    layers.push({ from: 0.226 * H, to: vestHem, thick: 0.019, flare: 0.004, color: vest.color, z: 5 });
    if (vest.trim) layers.push({ from: vestHem + 0.012, to: vestHem, thick: 0.0205, flare: 0.004, color: vest.trim, z: 5.5 });
  }
  const torsoProfile = dress(torsoSamples, skinColor, layers, 0.06);
  skin.addSmooth(channel, P.lathe(torsoProfile, 16, 1, 0.76 * D.d), '#ffffff', (_x, y) => {
    const local = y - tb.y;
    if (local > 0.03) return { a: torso };
    if (local < -0.035) return { a: hips };
    return { a: torso, b: hips, w: smooth(-0.035, 0.03, local) };
  }, { at: [tb.x, tb.y, tb.z] });

  const neckBottom = tb.y + 0.2 * H, neckTop = head.bind.y + 0.035;
  const neckR = 0.032 * D.neck;
  const neckProfile: P.ProfilePoint[] = [
    { r: 0, y: neckTop + neckR * 0.6 }, { r: neckR * 0.8, y: neckTop + neckR * 0.3 }, { r: neckR, y: neckTop },
    { r: neckR * 1.04, y: (neckTop + neckBottom) / 2 }, { r: neckR * 1.15, y: neckBottom },
  ];
  skin.addSmooth(channel, P.lathe(neckProfile.map(p => ({ ...p, y: p.y - head.bind.y })), 9, 1, 0.95), skinColor, (_x, y) => {
    if (y > head.bind.y + 0.004) return { a: head };
    if (y < head.bind.y - 0.03) return { a: torso };
    return { a: head, b: torso, w: smooth(head.bind.y - 0.03, head.bind.y + 0.004, y) };
  }, { at: [0, head.bind.y, 0] });

  const front = (y: number) => 0.76 * D.d * radiusAt(torsoSamples, y);
  const trim = top.trim ?? new Color(top.color).multiplyScalar(0.88).getStyle();
  const collar = top.collar ?? (top.kind === 'shirt' || top.kind === 'polo' ? 'shirt' : top.kind === 'jacket' ? 'mandarin' : 'round');
  if (collar === 'shirt') {
    for (const sign of [1, -1]) skin.add(channel, torso, P.box(0.05 * W, 0.008, 0.042), top.kind === 'polo' ? trim : top.color, { at: [sign * 0.026 * W, 0.237 * H, front(0.237 * H) - 0.012], rot: [0.9, sign * 0.45, sign * 0.55] });
  } else if (collar === 'mandarin') {
    skin.add(channel, torso, P.lathe([{ r: neckR * 1.32, y: 0.022 }, { r: neckR * 1.42, y: 0 }], 12, 1, 0.95), trim, { at: [0, 0.24 * H, 0] });
  } else if (collar === 'round' && top.kind !== 'singlet' && top.kind !== 'dress') {
    skin.add(channel, torso, P.torus(neckR * 1.25, 0.006, 14, 4), trim, { at: [0, 0.236 * H, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 0.9, 1] });
  }
  if (top.buttons || top.kind === 'shirt' || top.kind === 'polo') {
    const count = top.kind === 'polo' ? 2 : 4;
    for (let k = 0; k < count; k++) {
      const y = (0.21 - k * 0.055) * H;
      if (y < topHem + 0.02) break;
      skin.add(channel, torso, P.ellipsoid(0.007, 0.007, 0.004, 6, 3), top.buttons ?? trim, { at: [0, y, front(y) + 0.011] });
    }
  }
  if (top.open) {
    for (let k = 0; k < 6; k++) {
      const y0 = 0.225 * H - k * 0.045 * H;
      if (y0 < topHem) break;
      skin.add(channel, torso, P.box(0.026, 0.046 * H, 0.004), top.open, { at: [0, y0 - 0.022 * H, front(y0 - 0.022 * H) + 0.012] });
    }
  }

  const apron = outfit.apron;
  if (apron) {
    const L = apron.length ?? 0.22;
    const yw = waistLine;
    const rw = radiusAt(torsoSamples, yw) + 0.024;
    const rh = radiusAt(torsoSamples, -0.07 * H) + 0.03;
    const color = apron.color;
    const lower: P.ProfilePoint[] = [
      { r: rw, y: yw, color }, { r: rh, y: yw - L * 0.4, color }, { r: rh + 0.03, y: yw - L, color },
    ];
    skin.add(channel, hips, P.lathe(lower, 10, 1, 0.8 * D.d, [-1.15, 2.3]), '#ffffff', { at: [0, tb.y - hips.bind.y, 0] });
    if (apron.bib) {
      const yb = 0.19 * H;
      const bib: P.ProfilePoint[] = [{ r: radiusAt(torsoSamples, yb) + 0.02, y: yb, color }, { r: radiusAt(torsoSamples, 0.1 * H) + 0.022, y: 0.1 * H, color }, { r: rw - 0.002, y: yw, color }];
      skin.add(channel, torso, P.lathe(bib, 8, 1, 0.78 * D.d, [-0.62, 1.24]), '#ffffff');
    }
    const tie = apron.tie ?? new Color(color).multiplyScalar(0.85).getStyle();
    skin.add(channel, torso, P.lathe([{ r: rw + 0.003, y: 0.008 }, { r: rw + 0.003, y: -0.008 }], 14, 1, 0.8 * D.d), tie, { at: [0, yw, 0] });
  }

  // Legs
  const legLen = D.thigh + D.shin;
  const LR = D.leg;
  const legSamples: Sample[] = [
    [-0.045, 0], [-0.03, 0.042], [0, 0.057], [0.1, 0.051], [D.thigh, 0.04], [D.thigh + 0.07, 0.043],
    [D.thigh + D.shin * 0.7, 0.034], [legLen, 0.028], [legLen + 0.012, 0],
  ].map(([s, r]) => ({ y: -s, r: r * LR }));
  const sleeveLegLayers: Layer[] = [];
  const shoes = outfit.shoes;
  if (bottom.kind !== 'none' && bottom.kind !== 'skirt') {
    const hem = bottom.kind === 'shorts' ? D.thigh * 0.42 : bottom.kind === 'knee' ? D.thigh + 0.012 : bottom.kind === 'rolled' ? D.thigh + D.shin * 0.62 : legLen - 0.004;
    const loose = bottom.kind === 'shorts' ? 0.016 : bottom.kind === 'knee' ? 0.015 : 0.012;
    sleeveLegLayers.push({ from: 0.1, to: -hem, thick: loose, flare: bottom.kind === 'shorts' || bottom.kind === 'knee' ? 0.01 : 0.004, color: bottom.color, z: 2 });
    if (bottom.kind === 'rolled') sleeveLegLayers.push({ from: -hem + 0.032, to: -hem, thick: 0.02, color: bottom.cuff ?? new Color(bottom.color).multiplyScalar(1.15).getStyle(), z: 3 });
  }
  if (outfit.socks) sleeveLegLayers.push({ from: -(legLen - (outfit.sockHeight ?? 0.035)), to: -legLen - 0.02, thick: 0.004, color: outfit.socks, z: 1 });
  if (shoes.kind === 'boot') sleeveLegLayers.push({ from: -(D.thigh + 0.07), to: -legLen - 0.02, thick: 0.016, flare: 0.004, color: shoes.color, z: 4 });
  for (const [side, sign] of [['L', 1], ['R', -1]] as const) {
    const thigh = bone(`thigh${side}`), shin = bone(`shin${side}`);
    const kneeY = thigh.bind.y - D.thigh;
    const profile = dress(legSamples, skinColor, sleeveLegLayers, 0.08);
    skin.addSmooth(channel, P.lathe(profile, 11, 1, 1), '#ffffff', (_x, y) => {
      if (y > kneeY + 0.028) return { a: thigh };
      if (y < kneeY - 0.026) return { a: shin };
      return { a: thigh, b: shin, w: smooth(kneeY - 0.026, kneeY + 0.028, y) };
    }, { at: [sign * D.hipX, thigh.bind.y, 0] });
  }

  // Arms
  const sleeve = sleeveOf(top);
  const armLen = D.upperArm + D.foreArm;
  const AR = D.arm;
  const armSamples: Sample[] = [
    [-0.03, 0], [-0.018, 0.029], [0, 0.036], [0.06, 0.034], [D.upperArm, 0.028], [D.upperArm + 0.035, 0.03],
    [armLen - 0.01, 0.022], [armLen, 0.021], [armLen + 0.009, 0],
  ].map(([s, r]) => ({ y: -s, r: r * AR }));
  const armLayers: Layer[] = [];
  const hemS = SLEEVE_HEM[sleeve](D.upperArm, D.foreArm);
  if (hemS > 0) {
    const sleeveColor = striped(top.color, top.stripes?.color, 0.02, -hemS, top.stripes?.every ?? 0.034, top.stripes?.width ?? 0.014);
    armLayers.push({ from: 0.05, to: -hemS, thick: sleeve === 'short' ? 0.009 : 0.008, flare: sleeve === 'short' ? 0.007 : 0.002, color: sleeveColor.color, breaks: sleeveColor.breaks, z: 2 });
    if (top.trim && (sleeve === 'short' || sleeve === 'long')) armLayers.push({ from: -hemS + 0.012, to: -hemS, thick: 0.0125, flare: sleeve === 'short' ? 0.009 : 0.002, color: top.trim, z: 3 });
  }
  for (const side of ['L', 'R'] as const) {
    const arm = bone(`arm${side}`), fore = bone(`fore${side}`);
    const elbowY = arm.bind.y - D.upperArm;
    const profile = dress(armSamples, skinColor, armLayers, 0.08);
    skin.addSmooth(channel, P.lathe(profile, 9, 1, 1), '#ffffff', (_x, y) => {
      if (y > elbowY + 0.024) return { a: arm };
      if (y < elbowY - 0.022) return { a: fore };
      return { a: arm, b: fore, w: smooth(elbowY - 0.022, elbowY + 0.024, y) };
    }, { at: [arm.bind.x, arm.bind.y, 0] });
    const hand = bone(`hand${side}`);
    const sign = side === 'L' ? 1 : -1;
    const k = D.hand;
    skin.add(channel, hand, P.ellipsoid(0.016 * k, 0.026 * k, 0.026 * k, 7, 4), skinColor, { at: [0, -0.02 * k, 0] });
    skin.add(channel, hand, P.ellipsoid(0.0145 * k, 0.026 * k, 0.023 * k, 7, 4), skinColor, { at: [-sign * 0.002, -0.044 * k, 0.004 * k], rot: [0.25, 0, 0] });
    skin.add(channel, hand, P.ellipsoid(0.009 * k, 0.019 * k, 0.009 * k, 5, 3), skinColor, { at: [-sign * 0.009 * k, -0.025 * k, 0.022 * k], rot: [0.5, 0, sign * 0.4] });
  }

  buildShoes(b, bone);
}

function buildShoes(b: BodyBuild, bone: (name: string) => Bone): void {
  const { skin, dims: D, skinColor, outfit, channel } = b;
  const s = outfit.shoes;
  const k = D.foot;
  const sole = -D.ankle;
  const darker = (c: string, f: number) => new Color(c).multiplyScalar(f).getStyle();
  for (const side of ['L', 'R'] as const) {
    const foot = bone(`foot${side}`);
    const add = (raw: ReturnType<typeof P.ellipsoid>, color: string, at: [number, number, number], rot?: [number, number, number]) => skin.add(channel, foot, raw, color, { at, rot });
    const bareFoot = () => {
      add(P.ellipsoid(0.031 * k, 0.026, 0.074 * k, 8, 5), skinColor, [0, sole + 0.024, 0.03 * k]);
      add(P.ellipsoid(0.03 * k, 0.018, 0.03 * k, 6, 3), skinColor, [0, sole + 0.017, 0.082 * k]);
    };
    switch (s.kind) {
      case 'sneaker':
      case 'canvas':
      case 'leather': {
        const soleColor = s.sole ?? (s.kind === 'leather' ? darker(s.color, 0.55) : '#e9e4d6');
        add(P.ellipsoid(0.038 * k, 0.034, 0.083 * k, 9, 5), s.color, [0, sole + 0.03, 0.03 * k]);
        add(P.lathe([{ r: 0, y: 0.008 }, { r: 0.96, y: 0.008 }, { r: 1, y: 0 }, { r: 0.98, y: -0.008 }, { r: 0, y: -0.008 }], 10, 0.041 * k, 0.09 * k), soleColor, [0, sole + 0.009, 0.03 * k]);
        if (s.kind !== 'leather') add(P.ellipsoid(0.03 * k, 0.018, 0.03 * k, 8, 4), soleColor, [0, sole + 0.018, 0.093 * k]);
        add(P.ellipsoid(0.02 * k, 0.01, 0.03 * k, 6, 3), s.kind === 'leather' ? darker(s.color, 0.8) : '#f6f3ea', [0, sole + 0.056, 0.045 * k], [0.45, 0, 0]);
        break;
      }
      case 'cloth': {
        add(P.ellipsoid(0.034 * k, 0.026, 0.079 * k, 10, 6), s.color, [0, sole + 0.022, 0.03 * k]);
        add(P.lathe([{ r: 0, y: 0.005 }, { r: 1, y: 0.005 }, { r: 1, y: -0.005 }, { r: 0, y: -0.005 }], 10, 0.037 * k, 0.086 * k), s.sole ?? '#efebe0', [0, sole + 0.005, 0.03 * k]);
        break;
      }
      case 'sandal':
      case 'flipflop': {
        bareFoot();
        add(P.lathe([{ r: 0, y: 0.005 }, { r: 1, y: 0.005 }, { r: 1, y: -0.005 }, { r: 0, y: -0.005 }], 10, 0.037 * k, 0.088 * k), s.color, [0, sole + 0.005, 0.03 * k]);
        break;
      }
      case 'boot':
        add(P.ellipsoid(0.04 * k, 0.036, 0.084 * k, 10, 6), s.color, [0, sole + 0.032, 0.028 * k]);
        add(P.lathe([{ r: 0, y: 0.008 }, { r: 1, y: 0.008 }, { r: 1, y: -0.008 }, { r: 0, y: -0.008 }], 10, 0.042 * k, 0.09 * k), s.sole ?? darker(s.color, 0.6), [0, sole + 0.008, 0.028 * k]);
        break;
      case 'barefoot':
        bareFoot();
        break;
    }
  }
}

export interface OrigamiGliderRig {
  gliderGroup: Group;
  update(elapsed: number, dt: number, gliding: boolean, bank: number, verticalSpeed: number): void;
}

let gliderMats: {
  paper: ShaderMaterial;
  brass: ShaderMaterial;
  brassDark: ShaderMaterial;
  streamer: ShaderMaterial;
} | undefined;

function getGliderMaterials() {
  if (!gliderMats) {
    gliderMats = {
      paper: createToonMaterial({
        color: '#ffffff',
        vertexColors: true,
        alwaysAlive: true,
        emissive: 0.24,
        side: DoubleSide,
        name: 'OrigamiGliderPaper',
        castShadow: false,
      }),
      brass: createToonMaterial({
        color: HARBOR_PALETTE.brass,
        alwaysAlive: true,
        emissive: 0.16,
        name: 'OrigamiGliderBrass',
        castShadow: false,
      }),
      brassDark: createToonMaterial({
        color: '#6b4e2e',
        alwaysAlive: true,
        name: 'OrigamiGliderBrassDark',
        castShadow: false,
      }),
      streamer: createToonMaterial({
        color: HARBOR_PALETTE.scarfRust,
        alwaysAlive: true,
        emissive: 0.12,
        side: DoubleSide,
        name: 'OrigamiGliderStreamer',
        castShadow: false,
      }),
    };
  }
  return gliderMats;
}

/** Build one faceted origami paper half-wing (`side = +1` left / `-1` right) with
 * cream parchment folds, warm terracotta-gold trailing accent, and upward folded winglet. */
function buildOrigamiWingGeometry(side: 1 | -1): BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];

  const creamTop = new Color('#faf1dc');
  const creamInner = new Color('#efe0be');
  const foldShadow = new Color('#dec69a');
  const goldAccent = new Color('#f2c76e');
  const rustAccent = new Color('#d16b46');

  const pt = (x: number, y: number, z: number): [number, number, number] => [x * side, y, z];
  const tri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    ca: Color,
    cb = ca,
    cc = ca,
  ) => {
    if (side > 0) {
      positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      colors.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
    } else {
      positions.push(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2]);
      colors.push(ca.r, ca.g, ca.b, cc.r, cc.g, cc.b, cb.r, cb.g, cb.b);
    }
  };

  // Faceted swallowtail origami paper-wing control points (local +Z forward, +Y up)
  const nose = pt(0.0, 0.025, 0.44);
  const rootMid = pt(0.0, 0.048, 0.02);
  const rootTail = pt(0.0, 0.012, -0.24);

  const innerRidgeF = pt(0.28, 0.088, 0.22);
  const innerRidgeB = pt(0.32, 0.052, -0.28);

  const midLead = pt(0.62, 0.135, 0.02);
  const midTrail = pt(0.58, 0.092, -0.34);

  const tipLead = pt(0.88, 0.175, -0.18);
  const tipTrail = pt(0.84, 0.145, -0.37);
  const wingletTop = pt(0.92, 0.265, -0.31);

  // Inner parchment panel (nose -> inner origami crease -> tail notch)
  tri(nose, innerRidgeF, rootMid, creamTop, creamTop, creamInner);
  tri(rootMid, innerRidgeF, innerRidgeB, creamInner, creamTop, foldShadow);
  tri(rootMid, innerRidgeB, rootTail, foldShadow, creamInner, foldShadow);

  // Outer swept origami wing panel
  tri(innerRidgeF, midLead, innerRidgeB, creamTop, creamTop, creamInner);
  tri(innerRidgeB, midLead, midTrail, creamInner, creamTop, goldAccent);

  // Outer wingtip sweep with warm golden-terracotta craft stripe
  tri(midLead, tipLead, midTrail, creamTop, goldAccent, goldAccent);
  tri(midTrail, tipLead, tipTrail, goldAccent, rustAccent, rustAccent);

  // Crisp folded upward origami winglet tip
  tri(tipLead, wingletTop, tipTrail, goldAccent, creamTop, rustAccent);

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.computeVertexNormals();
  return geometry;
}

function makeBrassRod(
  p0: [number, number, number],
  p1: [number, number, number],
  radius: number,
  mat: ShaderMaterial,
): Mesh {
  const dx = p1[0] - p0[0];
  const dy = p1[1] - p0[1];
  const dz = p1[2] - p0[2];
  const len = Math.hypot(dx, dy, dz);
  const mesh = new Mesh(new CylinderGeometry(radius, radius, Math.max(0.01, len), 6), mat);
  mesh.position.set((p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5, (p0[2] + p1[2]) * 0.5);
  // Align cylinder +Y axis to segment vector
  const ny = dy / Math.max(len, 1e-5);
  const horiz = Math.hypot(dx, dz);
  mesh.rotation.order = 'YXZ';
  mesh.rotation.y = Math.atan2(dx, dz);
  mesh.rotation.x = Math.atan2(horiz, ny);
  mesh.castShadow = false;
  return mesh;
}

/** Build the charming cream-paper & warm-brass-rib Summit Origami Paper-Wing Glider (`滑翔纸翼`).
 * Folded neatly / hidden when grounded; smoothly pops open above the traveler's raised hands
 * with delicate paper flutter and smooth turn banking while gliding. */
export function createOrigamiGliderRig(): OrigamiGliderRig {
  const mats = getGliderMaterials();
  const gliderGroup = new Group();
  gliderGroup.name = 'OrigamiPaperGlider';
  gliderGroup.position.set(0, 1.24, 0.04);
  gliderGroup.visible = false;

  const wingPivot = new Group();
  wingPivot.name = 'GliderWingPivot';
  gliderGroup.add(wingPivot);

  // Central brass spine & nose finial
  wingPivot.add(makeBrassRod([0, 0.022, 0.45], [0, 0.01, -0.25], 0.012, mats.brass));
  wingPivot.add(makeBrassRod([0, 0.036, 0.06], [0, -0.05, 0.06], 0.011, mats.brassDark));

  // Overhead brass trapeze handlebar & V-frame struts descending right into the traveler's raised hands
  wingPivot.add(makeBrassRod([0, 0.025, 0.08], [0.22, -0.23, 0.06], 0.0085, mats.brassDark));
  wingPivot.add(makeBrassRod([0, 0.025, 0.08], [-0.22, -0.23, 0.06], 0.0085, mats.brassDark));
  wingPivot.add(makeBrassRod([-0.25, -0.23, 0.06], [0.25, -0.23, 0.06], 0.011, mats.brass));

  // Left (+X) and right (-X) articulated paper wings with brass ribs & trailing breeze streamers
  const wings: { group: Group; streamer: Mesh; side: 1 | -1 }[] = [];
  for (const side of [1, -1] as const) {
    const wg = new Group();
    wg.name = side > 0 ? 'GliderWingL' : 'GliderWingR';

    const paperMesh = new Mesh(buildOrigamiWingGeometry(side), mats.paper);
    paperMesh.castShadow = false;
    wg.add(paperMesh);

    // Swept warm-brass leading-edge & inner crease ribs
    wg.add(makeBrassRod([0, 0.026, 0.43], [side * 0.62, 0.132, 0.02], 0.009, mats.brass));
    wg.add(makeBrassRod([side * 0.62, 0.132, 0.02], [side * 0.88, 0.172, -0.18], 0.0075, mats.brass));
    wg.add(makeBrassRod([0, 0.044, 0.02], [side * 0.57, 0.088, -0.33], 0.007, mats.brassDark));
    wg.add(makeBrassRod([side * 0.28, 0.085, 0.21], [side * 0.32, 0.05, -0.27], 0.0065, mats.brass));

    // Delicate trailing rust-terracotta paper ribbon streamer at each wingtip
    const ribbonGeo = new BufferGeometry();
    ribbonGeo.setAttribute('position', new BufferAttribute(new Float32Array([
      -0.018, 0, 0, 0.018, 0, 0, 0, 0.006, -0.30,
    ]), 3));
    ribbonGeo.computeVertexNormals();
    const streamer = new Mesh(ribbonGeo, mats.streamer);
    streamer.position.set(side * 0.83, 0.146, -0.36);
    streamer.userData.noOutline = true;
    streamer.castShadow = false;
    wg.add(streamer);

    wingPivot.add(wg);
    wings.push({ group: wg, streamer, side });
  }

  let openAmount = 0;
  let bankSmooth = 0;
  let pitchSmooth = 0;

  return {
    gliderGroup,
    update(elapsed: number, dt: number, gliding: boolean, bank: number, verticalSpeed: number) {
      const target = gliding ? 1 : 0;
      const rate = gliding ? 13.5 : 17.5;
      openAmount += (target - openAmount) * (1 - Math.exp(-Math.max(0, dt) * rate));
      if (Math.abs(openAmount - target) < 0.003) openAmount = target;

      gliderGroup.visible = openAmount > 0.015;
      if (!gliderGroup.visible) return;

      // Crisp pop-open elastic feel with slight overshoot
      const pop = openAmount < 0.85
        ? openAmount / 0.85
        : 1 + Math.sin(((openAmount - 0.85) / 0.15) * Math.PI) * 0.045;
      const s = Math.max(0.02, pop);
      gliderGroup.scale.set(s, 0.55 + 0.45 * s, s);
      gliderGroup.position.set(0, 1.18 + 0.08 * openAmount, 0.04);

      bankSmooth += (bank - bankSmooth) * (1 - Math.exp(-Math.max(0, dt) * 10));
      const targetPitch = 0.07 + Math.max(-0.08, Math.min(0.14, -verticalSpeed * 0.05));
      pitchSmooth += (targetPitch - pitchSmooth) * (1 - Math.exp(-Math.max(0, dt) * 8));

      // Bank into turns + subtle buoyant wind sway
      const breezeRoll = Math.sin(elapsed * 2.6) * 0.032;
      wingPivot.rotation.set(
        pitchSmooth + Math.sin(elapsed * 3.4) * 0.02,
        0,
        -bankSmooth * 0.34 + breezeRoll,
      );

      // Unfold wings cleanly from swept-back folded posture + delicate wingtip paper flutter
      const fold = 1 - openAmount;
      const flutter = Math.sin(elapsed * 14.5) * 0.028 * openAmount;
      for (const w of wings) {
        w.group.rotation.y = -w.side * fold * 0.95;
        w.group.rotation.z = w.side * (fold * 0.55 + flutter);
        w.streamer.rotation.x = 0.08 + Math.sin(elapsed * 16.0 + w.side) * 0.16;
        w.streamer.rotation.y = Math.cos(elapsed * 11.5 + w.side * 1.4) * 0.18 - bankSmooth * 0.25;
      }
    },
  };
}
