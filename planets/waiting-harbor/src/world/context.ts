import { Color, Group, Matrix4, Mesh, Vector3, type Object3D, type ShaderMaterial } from 'three';
import { dir, PLANET_RADIUS, type InteractId, type NpcId } from '../chapter/data';
import type { PointLightSpec, SurfaceAnchor } from '../contracts';
import { sphereTangent } from '../sphere';
import {
  Collector, CollectorSink, ColliderSink, ColliderStore, Layer, mulberry32, BENT, type ColorLike, type PartOptions,
} from './kit';
import { DEG, frameAtBearing, makeFrame, type Frame } from './frame';
import { groundPoint, terrainHeight } from './terrain';
import { subDir } from './layout';
import type { Ground } from './ground';
import type { WorldMaterials } from './materials';
import type { PaintHook } from './terrainMesh';

export interface ZoneDef { id: string; lat: number; lon: number }
export const ZONES: ZoneDef[] = [
  { id: 'pier', lat: -3, lon: -6 },
  { id: 'lighthouse', lat: 5, lon: -28 },
  { id: 'town', lat: 15, lon: 4 },
  { id: 'clocktower', lat: 36, lon: 6 },
  { id: 'pines', lat: -8, lon: 20 },
  { id: 'backvillage', lat: 10, lon: 145 },
  { id: 'cove', lat: -16, lon: -16 },
  { id: 'west-cliff', lat: 15, lon: -75 },
  { id: 'east-slope', lat: 12, lon: 65 },
  { id: 'north-cap', lat: 68, lon: 0 },
  { id: 'south-sea', lat: -58, lon: -10 },
  { id: 'far-back', lat: -15, lon: -145 },
];

export interface Zone {
  id: string;
  dir: Vector3;
  solid: Collector;
  detail: Collector;
  foliage: Collector;
  small: Collector;
}

export class Kit {
  constructor(readonly frame: Frame, readonly s: Layer, readonly d: Layer, readonly f: Layer, readonly g: Layer, readonly c: Layer) {}
  at(x: number, y: number, z: number, yaw = 0, pitch = 0, roll = 0): Kit {
    return new Kit(
      this.frame,
      this.s.at(x, y, z, yaw, pitch, roll),
      this.d.at(x, y, z, yaw, pitch, roll),
      this.f.at(x, y, z, yaw, pitch, roll),
      this.g.at(x, y, z, yaw, pitch, roll),
      this.c.at(x, y, z, yaw, pitch, roll),
    );
  }
  bent(): this { BENT.add(this.s.root); return this; }
  p(x: number, y: number, z: number): Vector3 { return this.s.toWorld(x, y, z, new Vector3()); }
  groundY(x: number, z: number): number {
    const p = this.p(x, 0, z);
    const r = p.length();
    return terrainHeight(p.divideScalar(r)) - r;
  }
  down(x: number, z: number, yaw = 0): Kit { return this.at(x, this.groundY(x, z), z, yaw); }
  level(hx: number, hz: number): Kit {
    const g0 = this.groundY(0, 0);
    const roll = hx > 0 ? Math.atan2(this.groundY(hx, 0) - this.groundY(-hx, 0), 2 * hx) : 0;
    const pitch = hz > 0 ? -Math.atan2(this.groundY(0, hz) - this.groundY(0, -hz), 2 * hz) : 0;
    return this.at(0, g0, 0, 0, pitch, roll);
  }
  anchor(x: number, y: number, z: number, fx = 0, fz = 1): SurfaceAnchor {
    const position = this.p(x, y, z);
    const normal = position.clone().normalize();
    const forward = sphereTangent(normal, new Vector3(fx, 0, fz).transformDirection(this.s.worldMatrix()));
    return { position, normal, forward };
  }
}

export interface Hooks {
  updaters: ((time: number, dt: number, view?: Vector3) => void)[];
  time: ((twilight: number) => void)[];
  rope: ((index: 0 | 1 | 2, untied: boolean) => void)[];
  boatSail: ((t: number) => void)[];
  clockFreed: ((freed: boolean) => void)[];
  beaconOpen: ((open: boolean) => void)[];
}

export class Builder {
  readonly zones: Zone[];
  readonly structures = new ColliderStore();
  readonly interacts: Partial<Record<InteractId, SurfaceAnchor>> = {};
  readonly npcs: Partial<Record<NpcId, SurfaceAnchor>> = {};
  readonly paths: Record<string, Vector3[]> = {};
  readonly pointLights: PointLightSpec[] = [];
  spawn?: SurfaceAnchor;
  readonly hooks: Hooks = { updaters: [], time: [], rope: [], boatSail: [], clockFreed: [], beaconOpen: [] };
  readonly towns: { dir: Vector3; radius: number }[] = [];
  readonly openings: ((p: Vector3) => boolean)[] = [];
  readonly random: () => number;
  triangles = 0;

  constructor(seed = 17) {
    this.random = mulberry32(seed);
    this.zones = ZONES.map((z, i) => ({
      id: z.id,
      dir: dir(z.lat, z.lon),
      solid: new Collector('plain', mulberry32(100 + i)),
      detail: new Collector('glow', mulberry32(200 + i)),
      foliage: new Collector('sway', mulberry32(300 + i)),
      small: new Collector('sway', mulberry32(400 + i)),
    }));
  }

  zoneOf(position: Vector3): Zone {
    const n = position.clone().normalize();
    let best = this.zones[0], score = -2;
    for (const zone of this.zones) {
      const d = zone.dir.dot(n);
      if (d > score) { score = d; best = zone; }
    }
    return best;
  }

  place(lat: number, lon: number, bearingDeg = 0, lift = 0): Frame {
    const n = dir(lat, lon);
    const origin = groundPoint(n).addScaledVector(n, lift);
    return frameAtBearing(origin, bearingDeg * DEG);
  }
  placeRadius(normal: Vector3, bearingRad: number, radius: number): Frame {
    const n = normal.clone().normalize();
    return frameAtBearing(n.clone().multiplyScalar(radius), bearingRad);
  }
  placeAt(normal: Vector3, bearingRad = 0, lift = 0): Frame {
    const n = normal.clone().normalize();
    return frameAtBearing(groundPoint(n).addScaledVector(n, lift), bearingRad);
  }

  kit(frame: Frame, zoneId?: string): Kit {
    const zone = zoneId ? this.zones.find(z => z.id === zoneId)! : this.zoneOf(frame.origin);
    const root = frame.matrix;
    return new Kit(
      frame,
      new Layer(new CollectorSink(zone.solid), root),
      new Layer(new CollectorSink(zone.detail), root),
      new Layer(new CollectorSink(zone.foliage), root),
      new Layer(new CollectorSink(zone.small), root),
      new Layer(new ColliderSink(this.structures), root),
    );
  }

  worldKit(zoneId: string): Kit {
    const zone = this.zones.find(z => z.id === zoneId)!;
    const identity = new Matrix4();
    return new Kit(
      makeFrame(new Vector3(0, PLANET_RADIUS, 0), new Vector3(0, 0, 1)),
      new Layer(new CollectorSink(zone.solid), identity),
      new Layer(new CollectorSink(zone.detail), identity),
      new Layer(new CollectorSink(zone.foliage), identity),
      new Layer(new CollectorSink(zone.small), identity),
      new Layer(new ColliderSink(this.structures), identity),
    );
  }

  on(frame: Frame, x: number, z: number, yaw = 0, lift = 0, zoneId?: string): Kit {
    return this.kit(this.frameOn(frame, x, z, yaw, lift), zoneId);
  }
  frameOn(frame: Frame, x: number, z: number, yaw = 0, lift = 0): Frame {
    const n = subDir(frame, x, z);
    const right = new Vector3(1, 0, 0).transformDirection(frame.matrix);
    const heading = frame.forward.clone().multiplyScalar(Math.cos(yaw)).addScaledVector(right, Math.sin(yaw));
    return makeFrame(groundPoint(n).addScaledVector(n, lift), sphereTangent(n, heading));
  }
  kitAtPoint(point: Vector3, forward: Vector3): Kit {
    return this.kit(makeFrame(point, forward));
  }

  addPointLight(position: Vector3, color: Color | string, intensity = 1, radius = 6): void {
    this.pointLights.push({ position: position.clone(), color: color instanceof Color ? color.clone() : new Color(color), intensity, radius });
  }

  onUpdate(run: (time: number, dt: number, view?: Vector3) => void): void { this.hooks.updaters.push(run); }
  onTime(run: (twilight: number) => void): void { this.hooks.time.push(run); }
  onRopeState(run: (index: 0 | 1 | 2, untied: boolean) => void): void { this.hooks.rope.push(run); }
  onBoatSailProgress(run: (t: number) => void): void { this.hooks.boatSail.push(run); }
  onClockFreed(run: (freed: boolean) => void): void { this.hooks.clockFreed.push(run); }
  onBeaconOpen(run: (open: boolean) => void): void { this.hooks.beaconOpen.push(run); }
  open(test: (p: Vector3) => boolean): void { this.openings.push(test); }
}

export type Colors = { [key: string]: ColorLike };
export type { PartOptions };

export interface Ctx {
  b: Builder;
  ground: Ground;
  mats: WorldMaterials;
  group: Group;
  dynamicGroup: Group;
  paint: PaintHook[];
}

export class Part {
  readonly group = new Group();
  readonly kit: Kit;
  private readonly solid: Collector;
  private readonly detail: Collector;
  private readonly foliage: Collector;
  readonly meshes: Mesh[] = [];
  constructor(private readonly ctx: Ctx, parent: Object3D, readonly frame: Frame, position = new Vector3(), seed = 1) {
    const identity = new Matrix4();
    this.solid = new Collector('plain', mulberry32(900 + seed));
    this.detail = new Collector('glow', mulberry32(950 + seed));
    this.foliage = new Collector('sway', mulberry32(970 + seed));
    this.kit = new Kit(
      frame,
      new Layer(new CollectorSink(this.solid), identity),
      new Layer(new CollectorSink(this.detail), identity),
      new Layer(new CollectorSink(this.foliage), identity),
      new Layer(new CollectorSink(this.foliage), identity),
      new Layer(new ColliderSink(ctx.b.structures), frame.matrix.clone()),
    );
    this.group.position.copy(position);
    parent.add(this.group);
  }
  mount(): this {
    const make = (collector: Collector, material: ShaderMaterial, name: string) => {
      const geometry = collector.build();
      if (!geometry) return;
      const mesh = new Mesh(geometry, material);
      mesh.name = name;
      this.group.add(mesh);
      this.meshes.push(mesh);
    };
    make(this.solid, this.ctx.mats.solid, 'PartSolid');
    make(this.detail, this.ctx.mats.detail, 'PartDetail');
    make(this.foliage, this.ctx.mats.foliage, 'PartFoliage');
    return this;
  }
}

export function frameRoot(ctx: Ctx, frame: Frame): Group {
  const root = new Group();
  root.matrixAutoUpdate = false;
  root.matrix.copy(frame.matrix);
  root.matrixWorldNeedsUpdate = true;
  ctx.group.add(root);
  return root;
}
