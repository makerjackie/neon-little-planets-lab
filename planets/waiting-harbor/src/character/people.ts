/** Blender-modelled canonical child & adult bodies, garments and hair (`public/models/people.bin.gz`). */

export interface PeoplePart {
  name: string;
  build: 'child' | 'adult';
  covers: string[];
  hidden: number[];
  vertices: number;
  position: Float32Array;
  normal: Int8Array;
  bone0: Uint8Array;
  bone1: Uint8Array;
  weight: Uint8Array;
  region: Uint8Array;
  slot: Uint8Array;
  index: Uint16Array;
  deltas: Record<string, Float32Array>;
}

export interface PeopleData {
  bones: string[];
  slots: string[];
  regions: string[];
  rigs: Record<string, Record<string, [number, number, number]>>;
  parts: Map<string, PeoplePart>;
}

interface Header {
  version: number;
  quant: number;
  bones: string[];
  slots: string[];
  regions: string[];
  rigs: PeopleData['rigs'];
  parts: (Omit<PeoplePart, 'position' | 'normal' | 'bone0' | 'bone1' | 'weight' | 'region' | 'slot' | 'index' | 'deltas'> & {
    indices: number;
    position: number; normal: number; bone0: number; bone1: number; weight: number; region: number; slot: number; index: number;
    deltas: Record<string, number>;
  })[];
}

export function parsePeople(buffer: ArrayBuffer): PeopleData {
  const view = new DataView(buffer);
  const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  if (magic !== 'PPL1') throw new Error('people.bin: bad magic');
  const headerLength = view.getUint32(4, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, headerLength))) as Header;
  const base = 8 + headerLength;
  const parts = new Map<string, PeoplePart>();
  for (const p of header.parts) {
    const n = p.vertices;
    const deltas: Record<string, Float32Array> = {};
    const q = header.quant;
    const unpack = (offset: number) => Float32Array.from(new Int16Array(buffer, base + offset, n * 3), x => x * q);
    for (const [key, offset] of Object.entries(p.deltas)) deltas[key] = unpack(offset);
    parts.set(`${p.build}|${p.name}`, {
      name: p.name, build: p.build, covers: p.covers, hidden: p.hidden ?? [], vertices: n,
      position: unpack(p.position),
      normal: new Int8Array(buffer, base + p.normal, n * 3),
      bone0: new Uint8Array(buffer, base + p.bone0, n),
      bone1: new Uint8Array(buffer, base + p.bone1, n),
      weight: new Uint8Array(buffer, base + p.weight, n),
      region: new Uint8Array(buffer, base + p.region, n),
      slot: new Uint8Array(buffer, base + p.slot, n),
      index: new Uint16Array(buffer, base + p.index, p.indices),
      deltas,
    });
  }
  return { bones: header.bones, slots: header.slots, regions: header.regions, rigs: header.rigs, parts };
}

let loaded: PeopleData | null = null;

export function setPeople(data: PeopleData | null): void { loaded = data; }
export function people(): PeopleData | null { return loaded; }

async function fetchPeople(url: string): Promise<PeopleData> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status}`);
  let buffer = await response.arrayBuffer();
  const head = new Uint8Array(buffer, 0, 2);
  if (head[0] === 0x1f && head[1] === 0x8b) {
    buffer = await new Response(new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }
  return parsePeople(buffer);
}

/** Load the clean shared `people.bin.gz` rig; falls back to procedural bodies if unavailable. */
export async function loadPeople(url = '/models/people.bin.gz'): Promise<PeopleData | null> {
  if (typeof fetch === 'undefined') return null;
  try {
    loaded = await fetchPeople(url);
    return loaded;
  } catch (error) {
    console.warn('people.bin.gz not loaded; using procedural bodies', error);
    loaded = null;
    return null;
  }
}

export function mergePeople(into: PeopleData, from: PeopleData): void {
  if (!into.bones.length) { into.bones = from.bones; into.slots = from.slots; into.regions = from.regions; }
  for (const [key, part] of from.parts) into.parts.set(key, part);
  Object.assign(into.rigs, from.rigs);
}
