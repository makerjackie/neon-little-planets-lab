import { Color, CubeTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, SRGBColorSpace, UnsignedByteType, Vector3 } from 'three';
import { PLANET_RADIUS } from '../chapter/data';
import { northAt } from './frame';
import type { Frame } from './frame';

const R = PLANET_RADIUS;
/** Default runtime cube-face resolution (fast live bake; 256 -> ~7 cm/texel on R=18). */
export const PAINT_SIZE = 256;
const TILE = 32;
const STEP = 4;

export interface PaintStyle {
  rough?: number;
  halo?: number;
  mottle?: number;
  opacity?: number;
  group?: string;
  layer?: number;
}

interface Shape extends Required<Omit<PaintStyle, 'group'>> {
  color: Color;
  capDir: Vector3;
  capCos: number;
  sd(n: Vector3): number;
  near?(dir: Vector3, angle: number): ((n: Vector3) => number) | null;
  pattern?: (n: Vector3) => Color;
}

export const CAST: PaintStyle = { rough: 0.12, halo: 0.22, mottle: 0.5 };

const tA = new Vector3(), tB = new Vector3(), tC = new Vector3();

function local(n: Vector3, up: Vector3, ax: Vector3, az: Vector3, out: [number, number]): [number, number] {
  const c = n.dot(up);
  tA.copy(n).addScaledVector(up, -c);
  const s = tA.length();
  if (s < 1e-9) { out[0] = 0; out[1] = 0; return out; }
  const arc = (Math.atan2(s, c) * R) / s;
  out[0] = tA.dot(ax) * arc; out[1] = tA.dot(az) * arc;
  return out;
}

function capFor(points: Vector3[], margin: number): { dir: Vector3; cos: number } {
  const dir = new Vector3();
  for (const p of points) dir.add(p);
  dir.normalize();
  let angle = 0;
  for (const p of points) angle = Math.max(angle, Math.acos(Math.min(1, Math.max(-1, p.dot(dir)))));
  return { dir, cos: Math.cos(Math.min(Math.PI, angle + margin / R)) };
}

function hash3(x: number, y: number, z: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

export function noise3(x: number, y: number, z: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let fx = x - ix, fy = y - iy, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const a = hash3(ix, iy, iz), b = hash3(ix + 1, iy, iz), c = hash3(ix, iy + 1, iz), d = hash3(ix + 1, iy + 1, iz);
  const e = hash3(ix, iy, iz + 1), f = hash3(ix + 1, iy, iz + 1), g = hash3(ix, iy + 1, iz + 1), h = hash3(ix + 1, iy + 1, iz + 1);
  const x1 = a + (b - a) * fx, x2 = c + (d - c) * fx, x3 = e + (f - e) * fx, x4 = g + (h - g) * fx;
  const y1 = x1 + (x2 - x1) * fy, y2 = x3 + (x4 - x3) * fy;
  return y1 + (y2 - y1) * fz;
}

export class GroundPaint {
  readonly shapes: Shape[] = [];
  private readonly groups = new Map<string, Shape & { parts: Shape[]; points: Vector3[] }>();

  private style(color: Color, style: PaintStyle, capDir: Vector3, capCos: number, sd: (n: Vector3) => number): Shape {
    return {
      color, capDir, capCos, sd,
      rough: style.rough ?? 1, halo: style.halo ?? 0.6, mottle: style.mottle ?? 1, opacity: style.opacity ?? 1, layer: style.layer ?? 1,
    };
  }

  private add(shape: Shape, style: PaintStyle, points: Vector3[], margin: number): void {
    if (!style.group) { this.shapes.push(shape); return; }
    let group = this.groups.get(style.group);
    if (!group) {
      const parts: Shape[] = [];
      group = Object.assign({ ...shape }, {
        parts, points: [] as Vector3[], pattern: undefined,
        sd: (n: Vector3) => { let best = Infinity; for (const part of parts) best = Math.min(best, part.sd(n)); return best; },
        near: (dir: Vector3, angle: number) => {
          const fns = parts.map(part => nearOf(part, dir, angle)).filter((f): f is (n: Vector3) => number => !!f);
          if (!fns.length) return null;
          if (fns.length === 1) return fns[0];
          return (n: Vector3) => { let best = Infinity; for (const f of fns) best = Math.min(best, f(n)); return best; };
        },
      });
      this.groups.set(style.group, group);
      this.shapes.push(group);
    }
    if (shape.pattern && !group.pattern) {
      const parts = group.parts, fallback = group.color;
      group.pattern = (n: Vector3) => {
        let best = Infinity, pick: Shape | null = null;
        for (const part of parts) { const d = part.sd(n); if (d < best) { best = d; pick = part; } }
        return pick?.pattern ? pick.pattern(n) : fallback;
      };
    }
    group.parts.push(shape);
    group.points.push(...points);
    const cap = capFor(group.points, margin);
    group.capDir = cap.dir; group.capCos = cap.cos;
  }

  disc(center: Vector3, rx: number, rz: number, color: Color, yaw = 0, style: PaintStyle = {}): void {
    const up = center.clone().normalize();
    const north = northAt(up), east = new Vector3().crossVectors(north, up).normalize();
    const ax = east.clone().multiplyScalar(Math.cos(yaw)).addScaledVector(north, Math.sin(yaw));
    const az = east.clone().multiplyScalar(-Math.sin(yaw)).addScaledVector(north, Math.cos(yaw));
    const q: [number, number] = [0, 0];
    const sd = (n: Vector3) => {
      local(n, up, ax, az, q);
      const k = Math.hypot(q[0] / rx, q[1] / rz);
      if (k < 1e-6) return -Math.min(rx, rz);
      return k < 1 ? (k - 1) * Math.min(rx, rz) : ((k - 1) * Math.hypot(q[0], q[1])) / k;
    };
    const margin = Math.max(rx, rz) + 1;
    this.add(this.style(color, style, up, Math.cos(margin / R), sd), style, [up], 1);
  }

  ribbon(line: Vector3[], width: number, color: Color, style: PaintStyle & { joints?: number } = {}): void {
    type Seg = { a: Vector3; b: Vector3; m: Vector3 | null; mid: Vector3; reach: number; start: number; len: number };
    const segs: Seg[] = [];
    const half = width / 2;
    let run = 0;
    for (let i = 0; i + 1 < line.length; i++) {
      const a = line[i].clone().normalize(), b = line[i + 1].clone().normalize();
      const m = new Vector3().crossVectors(a, b);
      const mid = a.clone().add(b).normalize();
      const len = Math.acos(Math.min(1, a.dot(b))) * R;
      segs.push({ a, b, m: m.lengthSq() > 1e-18 ? m.normalize() : null, mid, reach: Math.acos(Math.min(1, a.dot(mid))) + (half + 1) / R, start: run, len });
      run += len;
    }
    const p = new Vector3(), c = new Vector3();
    const sdOf = (list: Seg[]) => (n: Vector3) => {
      let best = Infinity;
      for (const s of list) {
        let d: number;
        if (s.m) {
          const off = n.dot(s.m);
          if (Math.abs(off) * R >= best) continue;
          p.copy(n).addScaledVector(s.m, -off);
          if (c.crossVectors(s.a, p).dot(s.m) >= 0 && c.crossVectors(p, s.b).dot(s.m) >= 0) d = Math.abs(off) * R;
          else d = Math.sqrt(Math.min(n.distanceToSquared(s.a), n.distanceToSquared(s.b))) * R;
        } else d = n.distanceTo(s.a) * R;
        if (d < best) best = d;
      }
      return best - half;
    };
    const sd = sdOf(segs);
    const cap = capFor(line.map(v => v.clone().normalize()), half + 1);
    const shape = this.style(color, style, cap.dir, cap.cos, sd);
    if (style.joints) {
      const step = style.joints, out = new Color(), edge = color.clone().multiplyScalar(0.86);
      let last = 0;
      const nearest = (n: Vector3, from: number, to: number): number => {
        let best = Infinity, pick = from;
        for (let i = Math.max(0, from); i <= Math.min(segs.length - 1, to); i++) {
          const d = n.distanceToSquared(segs[i].a) + n.distanceToSquared(segs[i].b);
          if (d < best) { best = d; pick = i; }
        }
        return pick;
      };
      shape.pattern = n => {
        let i = nearest(n, last - 3, last + 3);
        const reach = (segs[i].len + width) / R;
        if (n.distanceToSquared(segs[i].a) > reach * reach) i = nearest(n, 0, segs.length - 1);
        last = i;
        const seg = segs[i];
        tB.subVectors(seg.b, seg.a);
        const t = Math.min(1, Math.max(0, tC.subVectors(n, seg.a).dot(tB) / Math.max(1e-12, tB.lengthSq())));
        const along = seg.start + t * seg.len;
        const off = seg.m ? Math.abs(n.dot(seg.m)) * R : n.distanceTo(seg.a) * R;
        const across = Math.max(0, half - off) / half;
        const slab = Math.floor(along / step), f = along / step - slab;
        const cut = Math.min(f, 1 - f) * step;
        out.copy(color).multiplyScalar(0.97 + 0.06 * hash3(slab, 3, 17));
        out.lerp(edge, 1 - Math.min(1, across / 0.25));
        return out.multiplyScalar(cut < 0.018 ? 0.78 : 1);
      };
    }
    shape.near = (dir, angle) => {
      const list = segs.filter(s => Math.acos(Math.min(1, Math.max(-1, s.mid.dot(dir)))) < s.reach + angle);
      return list.length ? sdOf(list) : null;
    };
    this.add(shape, style, line.map(v => v.clone().normalize()), half + 1);
  }

  rect(frame: Frame, x0: number, x1: number, z0: number, z1: number, colors: Color[], o: { cell?: number; stagger?: boolean; seed?: number } & PaintStyle = {}): void {
    const up = frame.up.clone();
    const ax = new Vector3(1, 0, 0).transformDirection(frame.matrix), az = frame.forward.clone();
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hw = Math.abs(x1 - x0) / 2, hd = Math.abs(z1 - z0) / 2;
    const q: [number, number] = [0, 0];
    const sd = (n: Vector3) => {
      local(n, up, ax, az, q);
      const dx = Math.abs(q[0] - cx) - hw, dz = Math.abs(q[1] - cz) - hd;
      return dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz);
    };
    const average = new Color(0, 0, 0);
    for (const color of colors) average.add(color);
    average.multiplyScalar(1 / colors.length);
    const tones = colors.map(color => color.clone().lerp(average, 0.5));
    const shape = this.style(average, { rough: 0.25, halo: 0.35, mottle: 0.6, ...o }, up, Math.cos((Math.hypot(Math.abs(cx) + hw, Math.abs(cz) + hd) + 1) / R), sd);
    if (o.cell) {
      const cell = o.cell, row = o.stagger ? cell * 0.5 : cell, seed = o.seed ?? 1;
      const out = new Color();
      shape.pattern = n => {
        local(n, up, ax, az, q);
        const v = (q[1] - z0) / row, jv = Math.floor(v);
        const u = (q[0] - x0) / cell + (o.stagger && jv & 1 ? 0.5 : 0), ju = Math.floor(u);
        const fu = u - ju, fv = v - jv;
        const joint = Math.min(Math.min(fu, 1 - fu) * cell, Math.min(fv, 1 - fv) * row);
        const pick = hash3(ju, jv, seed);
        out.copy(tones[Math.floor(pick * tones.length) % tones.length]).multiplyScalar(0.96 + 0.08 * hash3(ju, jv, seed + 7));
        const mortar = 1 - Math.min(1, Math.max(0, (joint - 0.008) / 0.012));
        return out.multiplyScalar(1 - 0.3 * mortar);
      };
    }
    this.shapes.push(shape);
  }

  bake(size = PAINT_SIZE): CubeTexture {
    const faces: DataTexture[] = [];
    const n = new Vector3(), tileDir = new Vector3();
    const halo = new Color('#7e9061');
    const tiles = size / TILE;
    const shapes = this.shapes.map((shape, index) => ({ shape, index })).sort((a, b) => a.shape.layer - b.shape.layer || a.index - b.index).map(entry => entry.shape);
    const texel = (2 / size) * R;
    let sds = new Float64Array(64), grid = new Float64Array(4096);
    const slow = new Float64Array((TILE / STEP + 1) ** 2 * 2);
    for (let face = 0; face < 6; face++) {
      const data = new Uint8Array(size * size * 4);
      if (shapes.length > 0) {
        for (let ty = 0; ty < tiles; ty++) for (let tx = 0; tx < tiles; tx++) {
          faceDir(face, ((tx + 0.5) * TILE) / size * 2 - 1, ((ty + 0.5) * TILE) / size * 2 - 1, tileDir);
          const tileAngle = (TILE / size) * 1.5;
          const list: Shape[] = [], fns: ((n: Vector3) => number)[] = [];
          for (const s of shapes) {
            const f = nearOf(s, tileDir, tileAngle);
            if (f) { list.push(s); fns.push(f); }
          }
          if (!list.length) continue;
          let centre = Infinity;
          for (const f of fns) centre = Math.min(centre, f(tileDir));
          if (centre - tileAngle * R > 0.62) continue;
          const G = TILE / STEP + 1;
          if (grid.length < list.length * G * G) grid = new Float64Array(list.length * G * G * 2);
          const keep: number[] = [];
          for (let k = 0; k < list.length; k++) {
            let low = Infinity;
            for (let gy = 0; gy < G; gy++) for (let gx = 0; gx < G; gx++) {
              faceDir(face, (tx * TILE + gx * STEP) / size * 2 - 1, (ty * TILE + gy * STEP) / size * 2 - 1, n);
              const d = fns[k](n);
              grid[(k * G + gy) * G + gx] = d;
              if (d < low) low = d;
            }
            if (low < 0.62) keep.push(k);
          }
          if (!keep.length) continue;
          for (let gy = 0; gy < G; gy++) for (let gx = 0; gx < G; gx++) {
            faceDir(face, (tx * TILE + gx * STEP) / size * 2 - 1, (ty * TILE + gy * STEP) / size * 2 - 1, n);
            const wx = n.x * R, wy = n.y * R, wz = n.z * R;
            slow[(gy * G + gx) * 2] = (noise3(wx * 1.7, wy * 1.7, wz * 1.7) - 0.5) * 0.34;
            slow[(gy * G + gx) * 2 + 1] = noise3(wx * 2.1 + 9, wy * 2.1, wz * 2.1) - 0.5;
          }
          if (sds.length < list.length) sds = new Float64Array(list.length * 2);
          for (let py = ty * TILE; py < (ty + 1) * TILE; py++) for (let px = tx * TILE; px < (tx + 1) * TILE; px++) {
            const fx = (px - tx * TILE + 0.5) / STEP, fy = (py - ty * TILE + 0.5) / STEP;
            const ix = Math.min(G - 2, Math.floor(fx)), iy = Math.min(G - 2, Math.floor(fy)), ux = fx - ix, uy = fy - iy;
            let nearest = Infinity;
            for (const k of keep) {
              const o = (k * G + iy) * G + ix;
              const d = (grid[o] * (1 - ux) + grid[o + 1] * ux) * (1 - uy) + (grid[o + G] * (1 - ux) + grid[o + G + 1] * ux) * uy;
              sds[k] = d;
              if (d < nearest) nearest = d;
            }
            if (nearest > 0.62) continue;
            faceDir(face, (px + 0.5) / size * 2 - 1, (py + 0.5) / size * 2 - 1, n);
            const wx = n.x * R, wy = n.y * R, wz = n.z * R;
            const so = (iy * G + ix) * 2;
            const w00 = (1 - ux) * (1 - uy), w10 = ux * (1 - uy), w01 = (1 - ux) * uy, w11 = ux * uy;
            const wobble = slow[so] * w00 + slow[so + 2] * w10 + slow[so + G * 2] * w01 + slow[so + G * 2 + 2] * w11
              + (noise3(wx * 6.3 + 3, wy * 6.3, wz * 6.3) - 0.5) * 0.12;
            const grain = slow[so + 1] * w00 + slow[so + 3] * w10 + slow[so + G * 2 + 1] * w01 + slow[so + G * 2 + 3] * w11;
            const fine = hash3(px, py, face) - 0.5;
            let r = 0, g = 0, b = 0, a = 0;
            for (const k of keep) {
              const s = list[k];
              if (s.halo <= 0) continue;
              const e = sds[k] + wobble * 0.8;
              const cover = (1 - smooth(0.02, 0.42, e)) * s.halo * 0.42;
              if (cover <= 0) continue;
              r = r * (1 - cover) + halo.r * cover; g = g * (1 - cover) + halo.g * cover; b = b * (1 - cover) + halo.b * cover; a = a * (1 - cover) + cover;
            }
            for (const k of keep) {
              const s = list[k];
              const e = sds[k] + wobble * s.rough;
              const cover = (1 - smooth(-texel * 0.6, texel * 0.6, e)) * s.opacity;
              if (cover <= 0) continue;
              const base = s.pattern ? s.pattern(n) : s.color;
              const rim = 1 - 0.07 * (1 - smooth(-0.1, -0.01, e));
              const m = (1 + (grain * 0.16 + fine * 0.05) * s.mottle) * rim;
              r = r * (1 - cover) + base.r * m * cover; g = g * (1 - cover) + base.g * m * cover; b = b * (1 - cover) + base.b * m * cover; a = a * (1 - cover) + cover;
            }
            if (a <= 0) continue;
            const o = (py * size + px) * 4;
            data[o] = encode(r); data[o + 1] = encode(g); data[o + 2] = encode(b); data[o + 3] = Math.round(Math.min(1, a) * 255);
          }
        }
      }
      const texture = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
      texture.needsUpdate = true;
      faces.push(texture);
    }
    const cube = new CubeTexture(faces as unknown as HTMLImageElement[]);
    cube.format = RGBAFormat;
    cube.type = UnsignedByteType;
    cube.colorSpace = SRGBColorSpace;
    cube.generateMipmaps = true;
    cube.minFilter = LinearMipmapLinearFilter;
    cube.magFilter = LinearFilter;
    cube.flipY = false;
    cube.needsUpdate = true;
    return cube;
  }
}

function nearOf(s: Shape, dir: Vector3, angle: number): ((n: Vector3) => number) | null {
  if (Math.acos(Math.min(1, Math.max(-1, dir.dot(s.capDir)))) - angle >= Math.acos(Math.min(1, Math.max(-1, s.capCos)))) return null;
  return s.near ? s.near(dir, angle) : s.sd;
}

function smooth(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
const SRGB = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) {
  const c = i / 4095;
  SRGB[i] = Math.round((c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055) * 255);
}
function encode(linear: number): number {
  return SRGB[Math.round(Math.min(1, Math.max(0, linear)) * 4095)];
}

export function faceDir(face: number, sc: number, tc: number, out: Vector3): Vector3 {
  switch (face) {
    case 0: out.set(1, -tc, -sc); break;
    case 1: out.set(-1, -tc, sc); break;
    case 2: out.set(sc, 1, tc); break;
    case 3: out.set(sc, -1, -tc); break;
    case 4: out.set(sc, -tc, 1); break;
    default: out.set(-sc, -tc, -1); break;
  }
  return out.normalize();
}
