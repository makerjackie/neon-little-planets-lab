import {
  BufferAttribute, BufferGeometry, Color, DataTexture, Euler, FloatType, Matrix3, Matrix4, Mesh, MeshDepthMaterial, Quaternion,
  RGBADepthPacking, RGBAFormat, Sphere, Vector3, type ShaderMaterial,
} from 'three';
import { GPU_SKIN_DECLARATIONS, GPU_SKIN_POSITION } from '../art/gpu-skin';

export type EulerOrder = 'XZY' | 'YXZ' | 'XYZ' | 'ZXY';

export class Bone {
  readonly children: Bone[] = [];
  readonly pos = new Vector3();
  rx = 0; ry = 0; rz = 0;
  sx = 1; sy = 1; sz = 1;
  readonly local = new Matrix4();
  readonly world = new Matrix4();
  solve?: (rig: Rig) => void;
  readonly bind = new Vector3();
  design?: Matrix4;
  private readonly euler = new Euler();
  private readonly quaternion = new Quaternion();
  private readonly scaleVector = new Vector3();
  constructor(
    readonly name: string,
    readonly index: number,
    readonly parent: Bone | null,
    readonly rest: Vector3,
    readonly order: EulerOrder,
  ) {
    this.pos.copy(rest);
  }
  update(): void {
    this.euler.set(this.rx, this.ry, this.rz, this.order);
    this.quaternion.setFromEuler(this.euler);
    this.scaleVector.set(this.sx, this.sy, this.sz);
    this.local.compose(this.pos, this.quaternion, this.scaleVector);
    if (this.parent) this.world.multiplyMatrices(this.parent.world, this.local);
    else this.world.copy(this.local);
  }
}

export const POSE_STRIDE = 9;

export class Pose {
  readonly d: Float32Array;
  constructor(readonly count: number) {
    this.d = new Float32Array(count * POSE_STRIDE);
    this.reset();
  }
  reset(): this {
    this.d.fill(0);
    for (let i = 0; i < this.count; i++) { const o = i * POSE_STRIDE; this.d[o + 6] = this.d[o + 7] = this.d[o + 8] = 1; }
    return this;
  }
  copy(other: Pose): this { this.d.set(other.d); return this; }
  rot(bone: number, x: number, y: number, z: number): this { const o = bone * POSE_STRIDE; this.d[o + 3] = x; this.d[o + 4] = y; this.d[o + 5] = z; return this; }
  rotX(bone: number, x: number): this { this.d[bone * POSE_STRIDE + 3] = x; return this; }
  rotY(bone: number, y: number): this { this.d[bone * POSE_STRIDE + 4] = y; return this; }
  rotZ(bone: number, z: number): this { this.d[bone * POSE_STRIDE + 5] = z; return this; }
  mixRot(bone: number, x: number, y: number, z: number, weight: number): this {
    const o = bone * POSE_STRIDE + 3;
    this.d[o] += (x - this.d[o]) * weight; this.d[o + 1] += (y - this.d[o + 1]) * weight; this.d[o + 2] += (z - this.d[o + 2]) * weight;
    return this;
  }
  addRot(bone: number, x: number, y: number, z: number): this { const o = bone * POSE_STRIDE; this.d[o + 3] += x; this.d[o + 4] += y; this.d[o + 5] += z; return this; }
  pos(bone: number, x: number, y: number, z: number): this { const o = bone * POSE_STRIDE; this.d[o] = x; this.d[o + 1] = y; this.d[o + 2] = z; return this; }
  addPos(bone: number, x: number, y: number, z: number): this { const o = bone * POSE_STRIDE; this.d[o] += x; this.d[o + 1] += y; this.d[o + 2] += z; return this; }
  scale(bone: number, x: number, y: number, z: number): this { const o = bone * POSE_STRIDE; this.d[o + 6] = x; this.d[o + 7] = y; this.d[o + 8] = z; return this; }
  getRotX(bone: number): number { return this.d[bone * POSE_STRIDE + 3]; }
  getRotZ(bone: number): number { return this.d[bone * POSE_STRIDE + 5]; }
  blendDelta(target: Pose, base: Pose, weight: number): this {
    if (weight <= 1e-4) return this;
    const d = this.d, t = target.d, b = base.d;
    for (let i = 0; i < d.length; i++) d[i] += weight * (t[i] - b[i]);
    return this;
  }
}

export class Rig {
  readonly bones: Bone[] = [];
  readonly ix: Record<string, number> = {};
  add(name: string, parent: Bone | null, rest: readonly [number, number, number] = [0, 0, 0], order: EulerOrder = 'XZY'): Bone {
    if (this.ix[name] !== undefined) throw new Error(`Duplicate bone ${name}`);
    const bone = new Bone(name, this.bones.length, parent, new Vector3(...rest), order);
    bone.bind.copy(bone.rest);
    if (parent) bone.bind.add(parent.bind);
    this.bones.push(bone);
    this.ix[name] = bone.index;
    parent?.children.push(bone);
    return bone;
  }
  bone(name: string): Bone {
    const index = this.ix[name];
    if (index === undefined) throw new Error(`Unknown bone ${name}`);
    return this.bones[index];
  }
  makePose(): Pose { return new Pose(this.bones.length); }
  apply(pose: Pose): void {
    const d = pose.d;
    for (const bone of this.bones) {
      const o = bone.index * POSE_STRIDE;
      bone.pos.set(bone.rest.x + d[o], bone.rest.y + d[o + 1], bone.rest.z + d[o + 2]);
      bone.rx = d[o + 3]; bone.ry = d[o + 4]; bone.rz = d[o + 5];
      bone.sx = d[o + 6]; bone.sy = d[o + 7]; bone.sz = d[o + 8];
      bone.update();
      bone.solve?.(this);
    }
  }
}

export interface Raw {
  p: number[];
  n: number[];
  i: number[];
  c?: number[];
}

export type ChannelName = 'body' | 'ink' | 'glow';

class Channel {
  readonly p: number[] = [];
  readonly n: number[] = [];
  readonly c: number[] = [];
  readonly b: number[] = [];
  readonly b2: number[] = [];
  readonly p2: number[] = [];
  readonly w: number[] = [];
  readonly i: number[] = [];
}

export interface Binding { a: Bone; b?: Bone; w?: number }

const tmpPosition = new Vector3();
const tmpNormal = new Vector3();
const tmpMatrix = new Matrix4();
const tmpNormalMatrix = new Matrix3();
const tmpColor = new Color();

export interface Place {
  at?: readonly [number, number, number];
  rot?: readonly [number, number, number];
  scale?: readonly [number, number, number] | number;
}

export function placeMatrix(place: Place = {}, out = new Matrix4()): Matrix4 {
  const euler = new Euler(...(place.rot ?? [0, 0, 0]), 'YXZ');
  const scale = typeof place.scale === 'number' ? new Vector3(place.scale, place.scale, place.scale) : new Vector3(...(place.scale ?? [1, 1, 1]));
  return out.compose(new Vector3(...(place.at ?? [0, 0, 0])), new Quaternion().setFromEuler(euler), scale);
}

export class SkinBuilder {
  private readonly channels = new Map<ChannelName, Channel>();
  constructor(readonly rig: Rig) {}

  private channel(name: ChannelName): Channel {
    let channel = this.channels.get(name);
    if (!channel) { channel = new Channel(); this.channels.set(name, channel); }
    return channel;
  }

  add(channel: ChannelName, bone: Bone | string, raw: Raw, color: string | number | Color, place?: Place, design = false): void {
    const target = this.channel(channel);
    const boneIndex = typeof bone === 'string' ? this.rig.ix[bone] : bone.index;
    if (boneIndex === undefined) throw new Error(`Unknown bone ${String(bone)}`);
    const matrix = placeMatrix(place, tmpMatrix);
    const mapping = design ? this.rig.bones[boneIndex].design : undefined;
    if (mapping) matrix.premultiply(mapping);
    tmpNormalMatrix.getNormalMatrix(matrix);
    const base = target.p.length / 3;
    tmpColor.set(color as Color);
    for (let v = 0; v < raw.p.length; v += 3) {
      tmpPosition.set(raw.p[v], raw.p[v + 1], raw.p[v + 2]).applyMatrix4(matrix);
      target.p.push(tmpPosition.x, tmpPosition.y, tmpPosition.z);
      tmpNormal.set(raw.n[v], raw.n[v + 1], raw.n[v + 2]).applyMatrix3(tmpNormalMatrix).normalize();
      target.n.push(tmpNormal.x, tmpNormal.y, tmpNormal.z);
      if (raw.c) target.c.push(tmpColor.r * raw.c[v], tmpColor.g * raw.c[v + 1], tmpColor.b * raw.c[v + 2]);
      else target.c.push(tmpColor.r, tmpColor.g, tmpColor.b);
      target.b.push(boneIndex);
      target.b2.push(-1); target.p2.push(0, 0, 0); target.w.push(1);
    }
    for (const index of raw.i) target.i.push(base + index);
  }

  addSmooth(channel: ChannelName, raw: Raw, color: string | number | Color, bind: (x: number, y: number, z: number) => Binding, place?: Place): void {
    const target = this.channel(channel);
    const matrix = placeMatrix(place, tmpMatrix);
    tmpNormalMatrix.getNormalMatrix(matrix);
    const base = target.p.length / 3;
    tmpColor.set(color as Color);
    for (let v = 0; v < raw.p.length; v += 3) {
      tmpPosition.set(raw.p[v], raw.p[v + 1], raw.p[v + 2]).applyMatrix4(matrix);
      tmpNormal.set(raw.n[v], raw.n[v + 1], raw.n[v + 2]).applyMatrix3(tmpNormalMatrix).normalize();
      const binding = bind(tmpPosition.x, tmpPosition.y, tmpPosition.z);
      const w = binding.b ? Math.min(1, Math.max(0, binding.w ?? 1)) : 1;
      const [a, b, weight] = !binding.b || w > 0.995 ? [binding.a, null, 1] : w < 0.005 ? [binding.b, null, 1] : [binding.a, binding.b, w];
      target.p.push(tmpPosition.x - a.bind.x, tmpPosition.y - a.bind.y, tmpPosition.z - a.bind.z);
      target.n.push(tmpNormal.x, tmpNormal.y, tmpNormal.z);
      if (raw.c) target.c.push(tmpColor.r * raw.c[v], tmpColor.g * raw.c[v + 1], tmpColor.b * raw.c[v + 2]);
      else target.c.push(tmpColor.r, tmpColor.g, tmpColor.b);
      target.b.push(a.index);
      if (b) { target.b2.push(b.index); target.p2.push(tmpPosition.x - b.bind.x, tmpPosition.y - b.bind.y, tmpPosition.z - b.bind.z); }
      else { target.b2.push(-1); target.p2.push(0, 0, 0); }
      target.w.push(weight);
    }
    for (const index of raw.i) target.i.push(base + index);
  }

  addBound(channel: ChannelName, v: { p: ArrayLike<number>; n: ArrayLike<number>; c: ArrayLike<number>; a: ArrayLike<number>; b: ArrayLike<number>; w: ArrayLike<number>; i: ArrayLike<number> }): void {
    const target = this.channel(channel);
    const bones = this.rig.bones;
    const base = target.p.length / 3;
    for (let k = 0; k < v.a.length; k++) {
      const x = v.p[k * 3], y = v.p[k * 3 + 1], z = v.p[k * 3 + 2];
      let a = bones[v.a[k]], b: Bone | null = v.b[k] >= 0 && v.b[k] !== v.a[k] ? bones[v.b[k]] : null, w = v.w[k];
      if (b && w < 0.005) { a = b; b = null; }
      if (!b || w > 0.995) { b = null; w = 1; }
      target.p.push(x - a.bind.x, y - a.bind.y, z - a.bind.z);
      target.n.push(v.n[k * 3], v.n[k * 3 + 1], v.n[k * 3 + 2]);
      target.c.push(v.c[k * 3], v.c[k * 3 + 1], v.c[k * 3 + 2]);
      target.b.push(a.index);
      if (b) { target.b2.push(b.index); target.p2.push(x - b.bind.x, y - b.bind.y, z - b.bind.z); }
      else { target.b2.push(-1); target.p2.push(0, 0, 0); }
      target.w.push(w);
    }
    for (let k = 0; k < v.i.length; k++) target.i.push(base + v.i[k]);
  }

  build(materials: Partial<Record<ChannelName, ShaderMaterial>>, bounds: Sphere): SkinMesh[] {
    const meshes: SkinMesh[] = [];
    for (const [name, channel] of this.channels) {
      const material = materials[name];
      if (!material || !channel.p.length) continue;
      meshes.push(new SkinMesh(name, channel, material, this.rig, bounds));
    }
    return meshes;
  }
}

export const GPU_SKINNED = new Set<Mesh>();

const atlas = {
  bones: 48, rows: 32, used: 0,
  data: new Float32Array(48 * 4 * 32 * 4),
  free: [] as number[],
  owners: new WeakMap<Rig, { row: number; users: number }>(),
  dirty: false,
  uniform: { value: null as DataTexture | null },
};
function atlasTexture(): DataTexture {
  if (!atlas.uniform.value) {
    atlas.uniform.value = new DataTexture(atlas.data, atlas.bones * 4, atlas.rows, RGBAFormat, FloatType);
    atlas.uniform.value.needsUpdate = true;
  }
  return atlas.uniform.value;
}
function growAtlas(bones: number, rows: number): void {
  if (bones <= atlas.bones && rows <= atlas.rows) return;
  const nb = Math.max(atlas.bones, bones), nr = Math.max(atlas.rows, rows);
  const data = new Float32Array(nb * 4 * nr * 4);
  for (let r = 0; r < atlas.rows; r++) data.set(atlas.data.subarray(r * atlas.bones * 16, (r + 1) * atlas.bones * 16), r * nb * 16);
  atlas.bones = nb; atlas.rows = nr; atlas.data = data;
  atlas.uniform.value?.dispose();
  atlas.uniform.value = null;
  atlasTexture();
}
function rowOf(rig: Rig): number {
  let owner = atlas.owners.get(rig);
  if (!owner) {
    const row = atlas.free.pop() ?? atlas.used++;
    growAtlas(rig.bones.length, atlas.used > atlas.rows ? atlas.rows * 2 : atlas.rows);
    atlasTexture();
    owner = { row, users: 0 };
    atlas.owners.set(rig, owner);
  }
  owner.users++;
  return owner.row;
}
function releaseRow(rig: Rig): void {
  const owner = atlas.owners.get(rig);
  if (!owner || --owner.users > 0) return;
  atlas.owners.delete(rig);
  atlas.free.push(owner.row);
}
function uploadBones(): void {
  if (!atlas.dirty) return;
  atlas.dirty = false;
  atlasTexture().needsUpdate = true;
}

let skinDepth: MeshDepthMaterial | undefined;
function skinnedDepth(): MeshDepthMaterial {
  if (!skinDepth) {
    skinDepth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
    skinDepth.onBeforeCompile = shader => {
      shader.uniforms.uBones = atlas.uniform;
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', `${GPU_SKIN_DECLARATIONS}\nvoid main() {`)
        .replace('#include <begin_vertex>', `${GPU_SKIN_POSITION}\nvec3 transformed = gpuSkinned;`);
    };
    skinDepth.customProgramCacheKey = () => 'gpu-skin-depth';
  }
  return skinDepth;
}

const twins = new WeakMap<ShaderMaterial, ShaderMaterial>();
function skinnedTwin(material: ShaderMaterial): ShaderMaterial {
  let twin = twins.get(material);
  if (!twin) {
    twin = material.clone();
    twin.name = `${material.name}Skinned`;
    for (const key of Object.keys(material.uniforms)) twin.uniforms[key] = material.uniforms[key];
    twin.uniforms.uBones = atlas.uniform;
    twin.defines = { ...material.defines, USE_GPUSKIN: '' };
    twin.userData = { ...material.userData };
    twins.set(material, twin);
  }
  return twin;
}

export class SkinMesh {
  readonly mesh: Mesh;
  private readonly row: number;
  private readonly previous: Float32Array;
  private first = true;
  readonly vertexCount: number;
  readonly triangleCount: number;

  constructor(readonly channel: ChannelName, source: Channel, material: ShaderMaterial, private readonly rig: Rig, bounds: Sphere) {
    const count = source.p.length / 3;
    this.vertexCount = count;
    this.triangleCount = source.i.length / 3;
    const boneCount = rig.bones.length;
    this.row = rowOf(rig);
    const skin = new Float32Array(count * 3);
    const restB = new Float32Array(count * 3);
    for (let v = 0; v < count; v++) {
      const blended = source.b2[v] >= 0;
      skin[v * 3] = source.b[v];
      skin[v * 3 + 1] = blended ? source.b2[v] : source.b[v];
      skin[v * 3 + 2] = blended ? source.w[v] : 1;
      const from = blended ? source.p2 : source.p;
      restB[v * 3] = from[v * 3]; restB[v * 3 + 1] = from[v * 3 + 1]; restB[v * 3 + 2] = from[v * 3 + 2];
    }
    const IndexArray = count > 65535 ? Uint32Array : Uint16Array;
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(Float32Array.from(source.p), 3));
    geometry.setAttribute('normal', new BufferAttribute(Float32Array.from(source.n), 3));
    geometry.setAttribute('color', new BufferAttribute(Float32Array.from(source.c), 3));
    geometry.setAttribute('aSkin', new BufferAttribute(skin, 3));
    geometry.setAttribute('aSkinRest', new BufferAttribute(restB, 3));
    geometry.setAttribute('aSkinRow', new BufferAttribute(new Float32Array(count).fill(this.row), 1));
    geometry.setIndex(new BufferAttribute(IndexArray.from(source.i), 1));
    geometry.boundingSphere = bounds.clone();
    geometry.boundingBox = null;
    this.previous = new Float32Array(boneCount * 16).fill(Number.NaN);
    this.mesh = new Mesh(geometry, skinnedTwin(material));
    this.mesh.name = `Skin:${channel}`;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.onBeforeRender = uploadBones;
    this.mesh.customDepthMaterial = skinnedDepth();
    this.mesh.userData.posed = () => this.posed();
    GPU_SKINNED.add(this.mesh);
  }

  update(): void {
    const { previous } = this;
    const list = this.rig.bones, data = atlas.data, base = this.row * atlas.bones * 16;
    let changed = this.first;
    for (let b = 0; b < list.length; b++) {
      const m = list[b].world.elements, o = b * 16;
      for (let k = 0; k < 16; k++) {
        const v = m[k];
        if (changed || previous[o + k] !== v) { previous[o + k] = v; data[base + o + k] = v; changed = true; }
      }
    }
    this.first = false;
    if (changed) atlas.dirty = true;
  }

  posed(): Float32Array {
    const g = this.mesh.geometry, p = g.attributes.position.array as Float32Array;
    const skin = g.attributes.aSkin.array as Float32Array, restB = g.attributes.aSkinRest.array as Float32Array;
    const out = new Float32Array(p.length), m = atlas.data.subarray(this.row * atlas.bones * 16);
    for (let v = 0; v < p.length / 3; v++) {
      const i = v * 3, a = skin[i] * 16, b = skin[i + 1] * 16, w = skin[i + 2], u = 1 - w;
      for (let k = 0; k < 3; k++) {
        out[i + k] = w * (m[a + k] * p[i] + m[a + 4 + k] * p[i + 1] + m[a + 8 + k] * p[i + 2] + m[a + 12 + k])
          + u * (m[b + k] * restB[i] + m[b + 4 + k] * restB[i + 1] + m[b + 8 + k] * restB[i + 2] + m[b + 12 + k]);
      }
    }
    return out;
  }

  invalidate(): void { this.first = true; }

  dispose(): void { this.mesh.geometry.dispose(); releaseRow(this.rig); GPU_SKINNED.delete(this.mesh); }
}
