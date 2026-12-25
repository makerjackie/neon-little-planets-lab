import type { Color, Group, Mesh, Object3D, Vector3 } from 'three';
import type { DistrictId, FableFact, InteractId, NpcId } from './chapter/data';

/** Stable Wave 2 contracts for 《给大人的小星球 · 等风港》 (Little Planet: Waiting Harbor).
 * Extend interfaces additively so atmosphere, world-harbor, world-town and gameplay-ui
 * can develop in parallel without breaking each other. */

export interface SurfaceAnchor {
  /** World-space point on the walkable/standing surface. */
  position: Vector3;
  /** Local outward planet normal (unit vector). */
  normal: Vector3;
  /** Unit tangent the object faces. */
  forward: Vector3;
}

export interface PointLightSpec {
  position: Vector3;
  color: Color;
  intensity: number;
  radius: number;
}

/** Dynamic handles exposed by the built world for story progression, lighting & FX. */
export interface WorldDynamicHandles {
  /** Update one of the three mooring ropes (0, 1, 2) between tied (false) and untied (true). */
  setRopeState(index: 0 | 1 | 2, untied: boolean): void;
  /** Drive the sailboat departure along its harbor-to-open-sea arc (0 = moored, 1 = sailed away). */
  setBoatSailProgress(t: number): void;
  /** Toggle the Astronomical Clock Tower mechanism (false = stalled, true = ticking & lit). */
  setClockFreed(freed: boolean): void;
  /** Toggle the Headland Lighthouse shutter & sweeping golden beacon beam. */
  setBeaconOpen(open: boolean): void;
  /** Warm lantern / window / beacon point-light specs registered by world builders. */
  pointLights: PointLightSpec[];
  /** Exact authored anchors for every interactable spot. */
  interactAnchors: Record<InteractId, SurfaceAnchor>;
  /** Exact authored anchors for every resident NPC. */
  npcAnchors: Record<NpcId, SurfaceAnchor>;
}

export interface WorldAnchors {
  spawn: SurfaceAnchor;
  interacts: Record<InteractId, SurfaceAnchor>;
  npcs: Record<NpcId, SurfaceAnchor>;
  /** Optional named spherical polylines (sailboat exit path, lantern lanes, etc.). */
  paths: Record<string, Vector3[]>;
}

export interface World {
  group: Group;
  dynamicGroup: Group;
  /** Nominal land radius used for distances and overview camera scaling. */
  radius: number;
  groundMeshes: Mesh[];
  obstacleMeshes: Mesh[];
  /** Complete BVH collision set: terrain + piers + buildings + props. */
  colliderMeshes: Mesh[];
  spawnNormal: Vector3;
  anchors: WorldAnchors;
  handles: WorldDynamicHandles;
  sampleRadius(normal: Vector3): number;
  isWater(position: Vector3): boolean;
  setView(position?: Vector3): void;
  update(time: number, dt: number): void;
  /** 0..1 ambient dusk/twilight level driving glow channels (default ~0.85 twilight harbor). */
  setTime?(twilight: number): void;
  stats(): Record<string, number>;
}

export type Gesture =
  | 'none' | 'wave' | 'cheer' | 'talk' | 'nod' | 'shrug' | 'work' | 'sit' | 'lean'
  | 'shout' | 'cry' | 'hide' | 'cover' | 'carry' | 'slap' | 'hop' | 'sleep';

export type Stance = 'default' | 'fold' | 'hips' | 'clasp' | 'sill';

export interface CharacterPose {
  elapsed: number;
  dt: number;
  /** 0 idle, ~1.0 walk, ~1.8 run (retained horizontal speed / 2.4). */
  moving: number;
  airborne: boolean;
  verticalSpeed: number;
  talking?: boolean;
  gesture?: Gesture;
  /** Mood -1 (glum) .. 0 neutral .. +1 (happy). */
  mood?: number;
  stance?: Stance;
  seated?: boolean;
  /** World-space point to turn the head toward, if any. */
  lookAt?: Vector3 | null;
  holding?: boolean;
  carrying?: 'lantern' | null;
  /** True while soaring with the Summit Origami Paper-Wing Glider. */
  gliding?: boolean;
  /** Signed banking roll (-1 left .. +1 right) while gliding. */
  glideBank?: number;
}

export interface Character {
  group: Group;
  /** Feet-to-top height in world units. */
  height: number;
  update(pose: CharacterPose): void;
  attachments?: { hand?: Object3D; head?: Object3D };
}

export type ResidentMode = 'home' | 'follow' | 'walk' | 'hidden' | 'away' | 'pose';

export interface Resident {
  id: NpcId;
  group: Group;
  character: Character;
  position: Vector3;
  normal: Vector3;
  forward: Vector3;
  height: number;
  /** Head-height point used for line of sight and dialogue camera framing. */
  focusPosition: Vector3;
  talkDistance: number;
  present: boolean;
  talkEnabled: boolean;
  marker: Object3D;
  mode: ResidentMode;
  drive(position: Vector3, normal: Vector3, forward: Vector3, speed: number): void;
  walkTo(target: Vector3, speed: number, onArrive?: () => void): void;
  place(anchor: SurfaceAnchor, mode: ResidentMode): void;
  appear(instant: boolean): void;
  vanish(): void;
  perform(gesture: Gesture, seconds?: number): void;
}

export interface ResidentsContext {
  time: number;
  dt: number;
  playerPosition: Vector3;
  talkingId?: NpcId;
  speaking: boolean;
  twilight: number;
  farView?: boolean;
}

export interface FxFrame {
  time: number;
  dt: number;
  playerPosition?: Vector3;
  playerNormal?: Vector3;
  playerSpeed: number;
  twilight: number;
}

export interface TicketSpotFx {
  id: string;
  position: Vector3;
  normal: Vector3;
  collected: boolean;
}

export interface EnvironmentFx {
  group: Group;
  update(frame: FxFrame): void;
  burst(position: Vector3, normal: Vector3, color: string): void;
  setDusk(amount: number): void;
  triggerWindCall?(origin: Vector3, normal: Vector3, targetNormal?: Vector3 | null): void;
  emitRipple?(position: Vector3, normal: Vector3): void;
  launchPaperBoat?(position: Vector3, normal: Vector3, forward: Vector3): boolean;
  getBoatLights?(): readonly PointLightSpec[];
  setTickets?(spots: readonly TicketSpotFx[]): void;
  collectTicketFx?(id: string): void;
  stats(): Record<string, number>;
}

export type StoryPhase = 'arrive' | 'explore' | 'ready_to_sail' | 'sailing' | 'epilogue';

export interface StoryState {
  phase: StoryPhase;
  facts: Record<FableFact, boolean>;
  talked: Partial<Record<NpcId, number>>;
  visitedDistricts: DistrictId[];
  sailProgress: number;
  activeObjective: string;
}
