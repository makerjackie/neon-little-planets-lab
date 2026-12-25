import { BufferAttribute, BufferGeometry, Color, IcosahedronGeometry, Vector3 } from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { dir, PLANET_RADIUS, SEA_RADIUS } from '../chapter/data';
import { C } from './palette';
import { shade, toColor } from './kit';
import { terrainHeight, WADE_DEPTH } from './terrain';
import { noise3 } from './groundPaint';

export type PaintHook = (n: Vector3, height: number, color: Color) => void;

export interface TerrainBuild {
  geometry: BufferGeometry;
  chunks: BufferGeometry[];
}

const HEADLAND_DIR = dir(5, -28);
const PINE_BLUFF_DIR = dir(-8, 20);
const CLOCK_DIR = dir(36, 6);

export function buildTerrain(detail: number, hooks: PaintHook[]): TerrainBuild {
  let source = new IcosahedronGeometry(1, detail) as BufferGeometry;
  source.deleteAttribute('uv');
  source.deleteAttribute('normal');
  source = mergeVertices(source, 1e-5);
  const position = source.getAttribute('position') as BufferAttribute;
  const v = new Vector3();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i).normalize();
    v.multiplyScalar(terrainHeight(v));
    position.setXYZ(i, v.x, v.y, v.z);
  }
  source.computeVertexNormals();
  const vnor = source.getAttribute('normal') as BufferAttribute;
  const colors = new Float32Array(position.count * 3);

  const grassMid = toColor(C.grassMid);
  const grassLight = toColor(C.grassLight);
  const grassDark = toColor(C.grassDark);
  const sand = toColor(C.sand);
  const wet = toColor(C.sandWet);
  const rock = toColor(C.stoneBase);
  const cliff = toColor(C.stoneDark);
  const pebble = toColor(C.stoneLight);
  const seabedDeep = shade(C.waterDeep, -0.22);
  const seabedMid = shade(C.waterMid, -0.18);

  const face = new Vector3();
  const up = new Vector3();
  const color = new Color();

  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i);
    face.fromBufferAttribute(vnor, i);
    const height = v.length();
    up.copy(v).normalize();
    const slope = face.dot(up);

    const w = up.x * PLANET_RADIUS;
    const y = up.y * PLANET_RADIUS;
    const z = up.z * PLANET_RADIUS;
    const coarse = noise3(w * 0.24, y * 0.24, z * 0.24);
    const fine = noise3(w * 0.62 + 11.3, y * 0.62 - 4.7, z * 0.62 + 8.1);
    const waveMod = Math.sin(up.x * 19 + up.y * 7) * Math.sin(up.z * 16 - up.y * 10);

    // 1. Elevation-driven coastal seabed -> wet shore -> pebble sand -> mossy meadow
    if (height < SEA_RADIUS - WADE_DEPTH - 0.35) {
      color.copy(seabedDeep);
    } else if (height < SEA_RADIUS - WADE_DEPTH) {
      const t = (height - (SEA_RADIUS - WADE_DEPTH - 0.35)) / 0.35;
      color.copy(seabedDeep).lerp(seabedMid, t);
    } else if (height < SEA_RADIUS + 0.03) {
      const t = (height - (SEA_RADIUS - WADE_DEPTH)) / (WADE_DEPTH + 0.03);
      color.copy(seabedMid).lerp(wet, 0.42 + 0.58 * t);
      if (t > 0.35) color.lerp(sand, (t - 0.35) * 0.32);
      if (fine > 0.60) color.lerp(pebble, (fine - 0.60) * 0.45);
    } else if (height < SEA_RADIUS + 0.16) {
      const t = (height - (SEA_RADIUS + 0.03)) / 0.13;
      color.copy(wet).lerp(sand, t * 0.88);
      if (fine > 0.62) color.lerp(pebble, (fine - 0.62) * 0.55);
    } else if (height < SEA_RADIUS + 0.32) {
      const t = (height - (SEA_RADIUS + 0.16)) / 0.16;
      color.copy(sand).lerp(grassMid, t * 0.92);
    } else {
      // Lush mossy coastal turf with painterly value patches
      const sunMix = Math.min(1, Math.max(0, 0.38 + 0.42 * coarse + 0.2 * waveMod));
      color.copy(grassMid).lerp(grassLight, sunMix * 0.72);
      const mossDepth = Math.min(0.62, Math.max(0, (0.52 - fine) * 1.65));
      color.lerp(grassDark, mossDepth);
    }

    // 2. Subtle regional meadow character (golden-tinted turf on pine bluff & summit)
    if (height >= SEA_RADIUS + 0.32) {
      const pineAffinity = Math.max(0, (up.dot(PINE_BLUFF_DIR) - 0.92) / 0.08);
      if (pineAffinity > 0) color.lerp(grassLight, pineAffinity * 0.22);
      const clockAffinity = Math.max(0, (up.dot(CLOCK_DIR) - 0.94) / 0.06);
      if (clockAffinity > 0) color.lerp(grassLight, clockAffinity * 0.18);
    }

    // 3. Dark slate coastal cliffs on steep slopes & rocky lighthouse headland crags
    const headlandProx = Math.max(0, (up.dot(HEADLAND_DIR) - 0.955) / 0.045);
    const cliffSlopeThreshold = 0.875 + headlandProx * 0.06;
    if (slope < cliffSlopeThreshold && height > SEA_RADIUS + 0.06) {
      const rockT = Math.min(1, (cliffSlopeThreshold - slope) * 5.6);
      color.lerp(rock, rockT * 0.82).lerp(cliff, rockT * (0.42 + 0.25 * (1 - fine)));
    } else if (headlandProx > 0.25 && height > SEA_RADIUS + 0.15 && height < SEA_RADIUS + 1.55) {
      // Exposed craggy slate shoulders along the headland cliff rim
      color.lerp(rock, headlandProx * 0.42 * (1 - coarse * 0.5));
    }

    for (const hook of hooks) hook(up, height, color);
    colors.set([color.r, color.g, color.b], i * 3);
  }

  source.setAttribute('color', new BufferAttribute(colors, 3));
  const geometry = source.toNonIndexed();
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  return { geometry, chunks: splitOctants(geometry) };
}

function splitOctants(geometry: BufferGeometry): BufferGeometry[] {
  const pos = geometry.getAttribute('position') as BufferAttribute;
  const nor = geometry.getAttribute('normal') as BufferAttribute;
  const col = geometry.getAttribute('color') as BufferAttribute;
  const buckets: number[][] = Array.from({ length: 8 }, () => []);
  for (let i = 0; i < pos.count; i += 3) {
    let cx = 0, cy = 0, cz = 0;
    for (let k = 0; k < 3; k++) { cx += pos.getX(i + k); cy += pos.getY(i + k); cz += pos.getZ(i + k); }
    buckets[(cx > 0 ? 1 : 0) | (cy > 0 ? 2 : 0) | (cz > 0 ? 4 : 0)].push(i);
  }
  return buckets.filter(b => b.length).map(faces => {
    const p = new Float32Array(faces.length * 9);
    const n = new Float32Array(faces.length * 9);
    const c = new Float32Array(faces.length * 9);
    faces.forEach((start, f) => {
      for (let k = 0; k < 3; k++) {
        const o = f * 9 + k * 3;
        p[o] = pos.getX(start + k); p[o + 1] = pos.getY(start + k); p[o + 2] = pos.getZ(start + k);
        n[o] = nor.getX(start + k); n[o + 1] = nor.getY(start + k); n[o + 2] = nor.getZ(start + k);
        c[o] = col.getX(start + k); c[o + 1] = col.getY(start + k); c[o + 2] = col.getZ(start + k);
      }
    });
    const chunk = new BufferGeometry();
    chunk.setAttribute('position', new BufferAttribute(p, 3));
    chunk.setAttribute('normal', new BufferAttribute(n, 3));
    chunk.setAttribute('color', new BufferAttribute(c, 3));
    chunk.computeBoundingSphere();
    return chunk;
  });
}

export type OpenTest = (point: Vector3) => boolean;

const WALL_TOP = SEA_RADIUS + 1.75;
const WALL_BOTTOM = SEA_RADIUS - WADE_DEPTH - 1.1;

export function buildSeaBlockers(terrain: BufferGeometry, open: OpenTest): Float32Array {
  const pos = terrain.getAttribute('position') as BufferAttribute;
  const threshold = SEA_RADIUS - WADE_DEPTH;
  const out: number[] = [];
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  const pts: Vector3[] = [];
  const deepDir = new Vector3(), shallowDir = new Vector3();
  const push = (p: Vector3, radius: number) => {
    const q = p.clone().normalize().multiplyScalar(radius);
    out.push(q.x, q.y, q.z);
  };
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
    const vs = [a.clone(), b.clone(), c.clone()];
    const below = vs.map(vertex => vertex.length() < threshold);
    const count = below.filter(Boolean).length;
    if (count === 0 || count === 3) continue;
    pts.length = 0;
    deepDir.set(0, 0, 0); shallowDir.set(0, 0, 0);
    for (let k = 0; k < 3; k++) (below[k] ? deepDir : shallowDir).add(vs[k]);
    for (let k = 0; k < 3; k++) {
      const j = (k + 1) % 3;
      if (below[k] === below[j]) continue;
      const rk = vs[k].length(), rj = vs[j].length();
      const t = (threshold - rk) / (rj - rk);
      pts.push(vs[k].clone().lerp(vs[j], t));
    }
    if (pts.length !== 2) continue;
    const mid = pts[0].clone().add(pts[1]).multiplyScalar(0.5);
    if (open(mid)) continue;
    const upMid = mid.clone().normalize();
    const toDeep = deepDir.divideScalar(count).sub(shallowDir.divideScalar(3 - count)).projectOnPlane(upMid).normalize();
    const along = pts[1].clone().sub(pts[0]);
    const normal = new Vector3().crossVectors(along, upMid);
    const [p0, p1] = normal.dot(toDeep) > 0 ? [pts[0], pts[1]] : [pts[1], pts[0]];
    push(p0, WALL_BOTTOM); push(p1, WALL_BOTTOM); push(p1, WALL_TOP);
    push(p0, WALL_BOTTOM); push(p1, WALL_TOP); push(p0, WALL_TOP);
  }
  return new Float32Array(out);
}
