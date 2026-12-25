import type { Color, Group, Mesh, Vector3 } from 'three';
import type { DistrictId, StationId, UpgradeId } from './chapter/data';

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

export interface RampSpec {
  id: string;
  name: string;
  position: Vector3;
  normal: Vector3;
  forward: Vector3;
  radius: number;
  boost: number;
}

export interface WorldAnchors {
  spawn: SurfaceAnchor;
  stations: Record<StationId, SurfaceAnchor>;
  ramps: RampSpec[];
  /** Closed spherical polylines along the outer asphalt lane for moving miniature city traffic. */
  trafficLoop: Vector3[];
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
  pointLights: PointLightSpec[];
  /** Optional rush-hour intensity 0..1 brightening neon signboards & lanterns during midnight peak. */
  setRushHour?(active: boolean): void;
  sampleRadius(normal: Vector3): number;
  isWater(position: Vector3): boolean;
  setView(position?: Vector3): void;
  update(time: number, dt: number): void;
  stats(): Record<string, number>;
}

export type BeaconKind = 'pickup' | 'dropoff';

export interface ActiveBeaconSpec {
  id: string;
  stationId: StationId;
  kind: BeaconKind;
  position: Vector3;
  normal: Vector3;
  label: string;
}

export interface FxFrame {
  time: number;
  dt: number;
  playerPosition?: Vector3;
  playerNormal?: Vector3;
  playerForward?: Vector3;
  playerSpeed: number;
  riding: boolean;
  boosting: boolean;
}

export interface DeliveryFx {
  group: Group;
  setBeacons(beacons: ActiveBeaconSpec[]): void;
  triggerRouteGuide(origin: Vector3, originNormal: Vector3, targetNormal: Vector3, kind: BeaconKind): void;
  burst(position: Vector3, normal: Vector3, colorHex?: number, count?: number): void;
  emitRipple(position: Vector3, normal: Vector3): void;
  update(frame: FxFrame): void;
}

export type DeliveryCue =
  | 'new_order'
  | 'pickup'
  | 'deliver'
  | 'five_star'
  | 'spill_warn'
  | 'horn'
  | 'jump'
  | 'turbo'
  | 'coin'
  | 'upgrade'
  | 'dismount'
  | 'splash'
  | 'step'
  | 'shift_done';

export interface DeliverySound {
  unlock(): void;
  setMuted(muted: boolean): void;
  isMuted(): boolean;
  setSpeed(speedRatio: number, riding: boolean, boosting: boolean): void;
  cue(name: DeliveryCue): void;
}

export type OrderPhase = 'available' | 'to_pickup' | 'to_dropoff' | 'done';

export interface OrderItem {
  id: string;
  dish: string;
  icon: string;
  trait: '怕颠洒' | '怕凉' | '超怕摔' | '热销急单' | '深夜大单';
  pickupStation: StationId;
  pickupName: string;
  pickupDistrict: DistrictId;
  pickupBanter: string;
  dropoffStation: StationId;
  dropoffName: string;
  dropoffDistrict: DistrictId;
  requireFoot?: boolean;
  pay: number;
  maxTime: number;
  timeLeft: number;
  /** 0..100 stability / temperature quality. */
  quality: number;
  fragility: number;
  coolRate: number;
  phase: OrderPhase;
  customerNote: string;
}

export interface ShiftStats {
  delivered: number;
  goal: number;
  money: number;
  tips: number;
  fiveStars: number;
  streak: number;
  bestStreak: number;
  nearMisses: number;
  rushHour: boolean;
  spills: number;
  rampsJumped: number;
  upgrades: Record<UpgradeId, boolean>;
}
