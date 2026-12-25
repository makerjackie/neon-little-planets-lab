import type { Color, Group, Mesh, Vector3 } from 'three';
import type { CatId, InkToyKind } from './chapter/data';

export interface SurfaceAnchor {
  position: Vector3;
  normal: Vector3;
  forward: Vector3;
}

export interface PointLightSpec {
  position: Vector3;
  color: Color;
  intensity: number;
  radius: number;
}

export interface InkPropHandle {
  id: string;
  kind: InkToyKind;
  district: string;
  position: Vector3;
  normal: Vector3;
  knocked: boolean;
  knock(impulseDir: Vector3): void;
}

export interface CollectibleSpot {
  id: string;
  title: string;
  poem: string;
  position: Vector3;
  normal: Vector3;
}

export interface WorldAnchors {
  spawn: SurfaceAnchor;
  cats: Record<CatId, SurfaceAnchor>;
  altar: SurfaceAnchor;
  /** Open unobstructed camera position facing all 5 cats + full moon for the finale. */
  finaleCamPos: Vector3;
  finaleLookAt: Vector3;
  /** Quest 1 (白宣): 3 fluttering ink butterflies across bamboo courtyard roofs. */
  questButterflies: SurfaceAnchor[];
  /** Quest 2 (青黛): pondside stone chime lantern to trigger leaping vermilion koi. */
  questKoiChime: SurfaceAnchor;
  /** Quest 3 (朱砂): rooftop mischief zone anchor in plumlane. */
  questPlumZone: SurfaceAnchor;
  /** Quest 4 (焦墨): 5 glowing ink-dewdrops running along the colossal bamboo brush bridge. */
  questBrushDewdrops: SurfaceAnchor[];
  /** 5 secret hidden calligraphic seal pages tucked across high eaves & moon gates. */
  secretPages: CollectibleSpot[];
  paths: Record<string, Vector3[]>;
}

export interface World {
  group: Group;
  dynamicGroup: Group;
  radius: number;
  groundMeshes: Mesh[];
  obstacleMeshes: Mesh[];
  colliderMeshes: Mesh[];
  spawnNormal: Vector3;
  anchors: WorldAnchors;
  props: InkPropHandle[];
  pointLights: PointLightSpec[];
  setMoonSealLit(lit: boolean): void;
  /** Trigger celebratory leaping koi arc over the stone bridge (0 = idle, >0 = leaping). */
  triggerKoiLeap(): void;
  sampleRadius(normal: Vector3): number;
  isWater(position: Vector3): boolean;
  setView(position?: Vector3): void;
  update(time: number, dt: number): void;
  stats(): Record<string, number>;
}

export type XiaomoMood = 'idle' | 'blink' | 'startled' | 'smug' | 'purr';

export interface XiaomoPose {
  elapsed: number;
  dt: number;
  moving: number;
  airborne: boolean;
  verticalSpeed: number;
  swiping: number;
  calling: number;
  mood: XiaomoMood;
  turnTilt: number;
  /** Squash & stretch factor (-0.25 land squash .. +0.25 jump stretch). */
  squash?: number;
}

export interface FxFrame {
  time: number;
  dt: number;
  playerPosition?: Vector3;
  playerNormal?: Vector3;
  playerSpeed: number;
}

export interface InkFx {
  group: Group;
  stampPawPrint(position: Vector3, normal: Vector3, forward: Vector3, left: boolean): void;
  triggerMeowCall(origin: Vector3, originNormal: Vector3, targetNormal: Vector3): void;
  splatterInk(position: Vector3, normal: Vector3, vermilion?: boolean): void;
  burst(position: Vector3, normal: Vector3, colorHex?: number, count?: number): void;
  emitRipple(position: Vector3, normal: Vector3): void;
  setFinaleBloom(active: boolean): void;
  update(frame: FxFrame): void;
}

export type InkCue =
  | 'meow'
  | 'purr'
  | 'jump'
  | 'pounce'
  | 'swipe'
  | 'pot_break'
  | 'butterfly'
  | 'cat_join'
  | 'splash'
  | 'step'
  | 'finale_seal';

export interface InkSound {
  unlock(): void;
  setMuted(muted: boolean): void;
  isMuted(): boolean;
  setProgress(recruited: number, finale: boolean): void;
  cue(name: InkCue): void;
}
