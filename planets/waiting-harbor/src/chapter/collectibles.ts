import { Vector3 } from 'three';
import { dir, type DistrictId } from './data';
import type { TicketSpotFx } from '../contracts';

export const COLLECTIBLES_SAVE_KEY = 'little-planet-harbor:tickets:v1';

export const TICKET_IDS = ['archway', 'bluff', 'fountain', 'windmill', 'observatory'] as const;
export type TicketId = (typeof TICKET_IDS)[number];

export interface TicketDef {
  id: TicketId;
  title: string;
  district: DistrictId;
  lat: number;
  lon: number;
  memory: string;
}

/** 5 handcrafted exploration memories («旧船票微光 · 折纸小船») scattered cleanly across the planet. */
export const TICKET_DEFS: readonly TicketDef[] = [
  {
    id: 'archway',
    title: '老街拱门旧票',
    district: 'town',
    lat: 15.6,
    lon: 6.2,
    memory: '写着“等忙完这阵就去看海”，折痕已经磨白了。',
  },
  {
    id: 'bluff',
    title: '星花岬坡旧票',
    district: 'pines',
    lat: -11.5,
    lon: 17.5,
    memory: '风吹过来的时候，不需要提前填好日期。',
  },
  {
    id: 'fountain',
    title: '日晷广场旧票',
    district: 'backvillage',
    lat: 11.4,
    lon: 145.2,
    memory: '背海的巷子里，也能听见另一头的潮声。',
  },
  {
    id: 'windmill',
    title: '西崖风车旧票',
    district: 'lighthouse',
    lat: 18.8,
    lon: -88.0,
    memory: '风车从不怕逆风，只怕一直被锁着。',
  },
  {
    id: 'observatory',
    title: '北极星台旧票',
    district: 'backvillage',
    lat: 67.2,
    lon: 2.0,
    memory: '抬头看星的人，脚下的路其实早就亮着。',
  },
];

export interface ResolvedTicket {
  def: TicketDef;
  spot: TicketSpotFx;
}

export class CollectiblesController {
  private readonly collected = new Set<TicketId>();
  private entries: ResolvedTicket[] = [];

  constructor() {
    this.load();
  }

  /** Ground all 5 paper-boat collectibles cleanly onto the built world surface. */
  buildSpots(sampleSurfaceRadius: (normal: Vector3) => number, lift = 0.08): TicketSpotFx[] {
    this.entries = TICKET_DEFS.map(def => {
      const normal = dir(def.lat, def.lon);
      const radius = sampleSurfaceRadius(normal) + lift;
      const position = normal.clone().multiplyScalar(radius);
      const spot: TicketSpotFx = {
        id: def.id,
        position,
        normal,
        collected: this.collected.has(def.id),
      };
      return { def, spot };
    });
    return this.entries.map(e => e.spot);
  }

  get spots(): readonly TicketSpotFx[] {
    return this.entries.map(e => e.spot);
  }

  get totalCount(): number {
    return TICKET_DEFS.length;
  }

  get collectedCount(): number {
    return this.collected.size;
  }

  get allCollected(): boolean {
    return this.collected.size >= TICKET_DEFS.length;
  }

  get collectedIds(): TicketId[] {
    return TICKET_IDS.filter(id => this.collected.has(id));
  }

  isCollected(id: TicketId): boolean {
    return this.collected.has(id);
  }

  getEntry(id: string): ResolvedTicket | undefined {
    return this.entries.find(e => e.def.id === id);
  }

  collect(id: string): ResolvedTicket | null {
    const entry = this.entries.find(e => e.def.id === id);
    if (!entry) return null;
    if (this.collected.has(entry.def.id)) return null;
    this.collected.add(entry.def.id);
    entry.spot.collected = true;
    this.save();
    return entry;
  }

  /** Find closest uncollected paper-boat within `maxDist` of `playerPos`. */
  findNear(playerPos: Vector3, maxDist: number): (ResolvedTicket & { dist: number }) | null {
    let best: (ResolvedTicket & { dist: number }) | null = null;
    for (const entry of this.entries) {
      if (entry.spot.collected) continue;
      const dist = entry.spot.position.distanceTo(playerPos);
      if (dist <= maxDist && (!best || dist < best.dist)) {
        best = { ...entry, dist };
      }
    }
    return best;
  }

  /** Find nearest uncollected paper-boat anywhere on the planet (for Lantern Wind-Call guidance). */
  nearestUncollected(playerPos: Vector3): (ResolvedTicket & { dist: number }) | null {
    let best: (ResolvedTicket & { dist: number }) | null = null;
    for (const entry of this.entries) {
      if (entry.spot.collected) continue;
      const dist = entry.spot.position.distanceTo(playerPos);
      if (!best || dist < best.dist) {
        best = { ...entry, dist };
      }
    }
    return best;
  }

  reset(): void {
    this.collected.clear();
    for (const entry of this.entries) entry.spot.collected = false;
    try {
      localStorage.removeItem(COLLECTIBLES_SAVE_KEY);
    } catch { /* ignore */ }
  }

  private load(): void {
    try {
      const raw = localStorage.getItem(COLLECTIBLES_SAVE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return;
      const valid = new Set<string>(TICKET_IDS);
      for (const item of parsed) {
        if (typeof item === 'string' && valid.has(item)) {
          this.collected.add(item as TicketId);
        }
      }
    } catch { /* ignore */ }
  }

  private save(): void {
    try {
      localStorage.setItem(COLLECTIBLES_SAVE_KEY, JSON.stringify(this.collectedIds));
    } catch { /* ignore */ }
  }
}
