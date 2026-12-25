import { Vector3 } from 'three';
import { dir, DISTRICTS, FABLE_FACTS, PLANET_RADIUS, type DistrictId, type FableFact, type NpcId } from './data';
import type { StoryPhase, StoryState, WorldAnchors, WorldDynamicHandles } from '../contracts';

export const STORY_SAVE_KEY = 'little-planet-harbor:save:v1';
const LEGACY_SHOT_SAVE_KEY = 'waiting-harbor:story:v1';

const DISTRICT_VECTORS: readonly { id: DistrictId; dir: Vector3; cosExtent: number }[] = DISTRICTS.map(d => ({
  id: d.id,
  dir: dir(d.lat, d.lon),
  cosExtent: Math.cos((d.extent * Math.PI) / 180),
}));

export function createInitialStoryState(): StoryState {
  const facts = {} as Record<FableFact, boolean>;
  for (const fact of FABLE_FACTS) facts[fact] = false;
  return {
    phase: 'arrive',
    facts,
    talked: {},
    visitedDistricts: ['pier'],
    sailProgress: 0,
    activeObjective: '三根缆绳把小船系得很紧',
  };
}

const tmpPos = new Vector3();

/** Determine which named district the player is currently standing in.
 * Anchored landmark checks & town/summit altitude bounds ensure pier, town archway,
 * bluff bench, lighthouse, and clocktower summit all label accurately. */
export function resolveDistrict(normal: Vector3, anchors?: WorldAnchors): DistrictId {
  const latDeg = (Math.asin(Math.max(-1, Math.min(1, normal.y))) * 180) / Math.PI;
  const lonDeg = (Math.atan2(normal.x, normal.z) * 180) / Math.PI;

  if (anchors) {
    tmpPos.copy(normal).multiplyScalar(PLANET_RADIUS);
    // Exact landmark anchors first so adjacent bluff/headland/summit spots never mislabel
    if (tmpPos.distanceToSquared(anchors.interacts.bench_wait.position) < 4.5 * 4.5) return 'pines';
    if (tmpPos.distanceToSquared(anchors.interacts.lighthouse_shutter.position) < 5.2 * 5.2) return 'lighthouse';
    if (tmpPos.distanceToSquared(anchors.npcs.lightkeeper.position) < 4.8 * 4.8) return 'lighthouse';
    if (tmpPos.distanceToSquared(anchors.interacts.clock_brake.position) < 3.6 * 3.6) return 'clocktower';
    if (tmpPos.distanceToSquared(anchors.npcs.clockmaker.position) < 3.6 * 3.6) return 'clocktower';
    // Anywhere along the curved harbor boardwalk, finger jetty or quay belongs to `pier`
    const pierPts = [
      anchors.spawn.position,
      anchors.interacts.rope_1.position,
      anchors.interacts.rope_2.position,
      anchors.interacts.rope_3.position,
      anchors.npcs.keeper.position,
      anchors.npcs.boatwright.position,
    ];
    for (const p of pierPts) {
      if (tmpPos.distanceToSquared(p) < 4.2 * 4.2) return 'pier';
    }
    if (tmpPos.distanceToSquared(anchors.npcs.passenger.position) < 5.4 * 5.4) return 'town';
  }

  // Northern Observatory Shrine & polar star terrace (lat > 52) cleanly resolve as backvillage instead of clocktower
  if (latDeg > 52.0) {
    return 'backvillage';
  }

  // Harbor Town, Stone Archway & stairs cleanly resolve `town` below the clocktower summit plateau
  if (latDeg >= 7.0 && latDeg < 30.0 && lonDeg >= -16.0 && lonDeg <= 22.0) {
    return 'town';
  }

  let bestId: DistrictId = 'pier';
  let bestScore = -Infinity;
  for (const item of DISTRICT_VECTORS) {
    // Require summit altitude before resolving Astronomical Clocktower
    if (item.id === 'clocktower' && latDeg < 30.0) continue;
    const dot = normal.dot(item.dir);
    const score = dot - (1 - item.cosExtent) * 0.15;
    if (score > bestScore) {
      bestScore = score;
      bestId = item.id;
    }
  }
  return bestId;
}

/** Return a subtle, observable one-line environmental clue (never spoiling the solution). */
export function getDistrictClue(district: DistrictId, state: StoryState, playerNormal?: Vector3): string {
  const f = state.facts;
  const ropesLeft = (f.rope_1_untied ? 0 : 1) + (f.rope_2_untied ? 0 : 1) + (f.rope_3_untied ? 0 : 1);
  const nearNorthShrine = playerNormal ? (Math.asin(Math.max(-1, Math.min(1, playerNormal.y))) * 180) / Math.PI > 52.0 : false;

  if (nearNorthShrine) {
    return f.boat_sailed
      ? '北极观星台的星盘映着晴朗星海'
      : '北极观星台的黄铜星盘正对着环月低语';
  }

  if (f.boat_sailed) {
    switch (district) {
      case 'pier': return '泊位空了出来，水面倒映着暖灯';
      case 'lighthouse': return '金色光柱缓缓掠过辽阔的海面';
      case 'town': return '老街的窗火比先前更安静了';
      case 'clocktower': return f.clock_freed ? '天文钟和风标正随着晚风转动' : '山顶风标在夜空下轻轻颤动';
      case 'pines': return '星花坡的长椅正对着环月与海湾';
      case 'backvillage': return '背海星村听得见另一头的潮声';
    }
  }

  switch (district) {
    case 'pier':
      if (ropesLeft === 3) return '三根缆绳把小船系得很紧';
      if (ropesLeft === 2) return '还有两根缆绳牵着船身';
      if (ropesLeft === 1) return '只剩最后一根缆绳拉着船头';
      return '缆绳都松开了，帆布正兜住晚风';
    case 'clocktower':
      return f.clock_freed ? '停摆的齿轮已经重新走动' : '钟摆停在起航前五分钟';
    case 'lighthouse':
      return f.beacon_opened ? '暖金光柱正缓缓照亮海湾' : '灯室的百叶只留了半条缝';
    case 'town':
      return '有人在灯火台阶上攥着未写日期的船票';
    case 'pines':
      return '星花与松影间有一张面向海湾的木长椅';
    case 'backvillage':
      return '星光落在背海的小屋屋檐上';
  }
}

export class StoryController {
  readonly state: StoryState;
  private hadStoredSave = false;

  constructor(private readonly handles?: WorldDynamicHandles) {
    const loaded = this.load();
    this.hadStoredSave = loaded !== null && this.isMeaningfulSave(loaded);
    this.state = loaded ?? createInitialStoryState();
    this.recomputePhase();
    this.syncWorld();
  }

  get hasSavedJourney(): boolean {
    return this.hadStoredSave;
  }

  untiedRopeCount(): number {
    const f = this.state.facts;
    return (f.rope_1_untied ? 1 : 0) + (f.rope_2_untied ? 1 : 0) + (f.rope_3_untied ? 1 : 0);
  }

  allRopesUntied(): boolean {
    const f = this.state.facts;
    return f.rope_1_untied && f.rope_2_untied && f.rope_3_untied;
  }

  setFact(fact: FableFact, value = true): void {
    this.state.facts[fact] = value;
    this.recomputePhase();
    this.syncWorld();
    this.save();
  }

  markTalked(id: NpcId): number {
    const count = (this.state.talked[id] ?? 0) + 1;
    this.state.talked[id] = count;
    if (this.state.phase === 'arrive') this.state.phase = 'explore';
    this.recomputePhase();
    this.save();
    return count;
  }

  markDistrictVisited(id: DistrictId): void {
    if (!this.state.visitedDistricts.includes(id)) {
      this.state.visitedDistricts.push(id);
      this.save();
    }
  }

  beginSailing(): void {
    if (this.state.facts.boat_sailed) return;
    this.state.phase = 'sailing';
    this.state.activeObjective = '帆船正乘着晚风驶离港湾';
  }

  setSailProgress(t: number): void {
    this.state.sailProgress = Math.min(1, Math.max(0, t));
    this.handles?.setBoatSailProgress(this.state.sailProgress);
    if (this.state.sailProgress >= 1 && !this.state.facts.boat_sailed) {
      this.state.facts.boat_sailed = true;
      this.state.phase = 'epilogue';
      this.state.activeObjective = '泊位空了出来，星光和晚风正落满小星球';
      this.save();
    }
  }

  reset(): void {
    const fresh = createInitialStoryState();
    Object.assign(this.state, fresh);
    this.hadStoredSave = false;
    this.syncWorld();
    try {
      localStorage.removeItem(STORY_SAVE_KEY);
      localStorage.removeItem(LEGACY_SHOT_SAVE_KEY);
    } catch { /* ignore */ }
  }

  private isMeaningfulSave(s: StoryState): boolean {
    if (Object.values(s.facts).some(Boolean)) return true;
    if (Object.keys(s.talked).length > 0) return true;
    if (s.visitedDistricts.length > 1) return true;
    return false;
  }

  private recomputePhase(): void {
    const f = this.state.facts;
    if (f.boat_sailed) {
      this.state.phase = 'epilogue';
      this.state.activeObjective = '泊位空了出来，星光和晚风正落满小星球';
      return;
    }
    const ropesLeft = 3 - this.untiedRopeCount();
    if (ropesLeft === 0) {
      this.state.phase = this.state.sailProgress > 0 ? 'sailing' : 'ready_to_sail';
      this.state.activeObjective = '缆绳已全部松开，晚风正推着白帆离港';
      return;
    }
    if (this.state.phase === 'arrive' && (Object.keys(this.state.talked).length > 0 || f.clock_freed || f.beacon_opened || ropesLeft < 3)) {
      this.state.phase = 'explore';
    }
    if (ropesLeft < 3) {
      this.state.activeObjective = ropesLeft === 2 ? '栈桥上还剩两根缆绳牵着帆船' : '只剩最后一根缆绳拉着船头';
    } else if (!f.clock_freed && !f.beacon_opened) {
      this.state.activeObjective = '山顶钟楼停着，岬角灯塔半掩，三根缆绳系得很紧';
    } else if (!f.clock_freed) {
      this.state.activeObjective = '岬角灯塔亮起来了，山顶的钟依然静着';
    } else if (!f.beacon_opened) {
      this.state.activeObjective = '天文钟重新走动了，西侧岬角的灯室还半闭着';
    } else {
      this.state.activeObjective = '钟声与灯光都醒了，只剩栈桥上的三根缆绳';
    }
  }

  private syncWorld(): void {
    if (!this.handles) return;
    const f = this.state.facts;
    this.handles.setClockFreed(f.clock_freed);
    this.handles.setBeaconOpen(f.beacon_opened);
    this.handles.setRopeState(0, f.rope_1_untied);
    this.handles.setRopeState(1, f.rope_2_untied);
    this.handles.setRopeState(2, f.rope_3_untied);
    this.handles.setBoatSailProgress(f.boat_sailed ? 1 : this.state.sailProgress);
  }

  private load(): StoryState | null {
    try {
      const raw = localStorage.getItem(STORY_SAVE_KEY) ?? localStorage.getItem(LEGACY_SHOT_SAVE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<StoryState>;
      const base = createInitialStoryState();
      if (parsed.facts) {
        for (const key of FABLE_FACTS) base.facts[key] = !!parsed.facts[key];
      }
      if (parsed.talked && typeof parsed.talked === 'object') base.talked = { ...parsed.talked };
      if (Array.isArray(parsed.visitedDistricts)) base.visitedDistricts = parsed.visitedDistricts;
      if (typeof parsed.sailProgress === 'number') base.sailProgress = parsed.sailProgress;
      if (typeof parsed.phase === 'string') base.phase = parsed.phase as StoryPhase;
      if (typeof parsed.activeObjective === 'string') base.activeObjective = parsed.activeObjective;
      return base;
    } catch {
      return null;
    }
  }

  private save(): void {
    this.hadStoredSave = this.isMeaningfulSave(this.state);
    try { localStorage.setItem(STORY_SAVE_KEY, JSON.stringify(this.state)); } catch { /* ignore */ }
  }
}
