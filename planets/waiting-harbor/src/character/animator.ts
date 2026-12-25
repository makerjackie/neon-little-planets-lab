import type { Vector3 } from 'three';
import type { CharacterPose, Gesture, Stance } from '../contracts';
import type { Pose, Rig } from './skin';
import type { HumanoidBuild, HumanoidSpec } from './humanoid';

export const TAU = Math.PI * 2;
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const damp = (current: number, target: number, rate: number, dt: number) => current + (target - current) * (1 - Math.exp(-rate * dt));
export const smoothstep = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const SOLE_Z = [0.03, 0.105, -0.045];
const FEET = ['footL', 'footR'] as const;

function cyc(keys: readonly number[], p: number): number {
  const n = keys.length;
  const x = (((p % 1) + 1) % 1) * n;
  const i = Math.floor(x), t = x - i;
  const k0 = keys[(i - 1 + n) % n], k1 = keys[i % n], k2 = keys[(i + 1) % n], k3 = keys[(i + 2) % n];
  return 0.5 * ((2 * k1) + (-k0 + k2) * t + (2 * k0 - 5 * k1 + 4 * k2 - k3) * t * t + (-k0 + 3 * k1 - 3 * k2 + k3) * t * t * t);
}

const WALK = {
  thigh: [0.36, 0.27, 0.14, 0.01, -0.12, -0.26, -0.28, -0.05, 0.25, 0.42],
  knee: [0.08, 0.24, 0.13, 0.06, 0.08, 0.2, 0.58, 0.88, 0.55, 0.15],
  foot: [-0.22, 0, 0, 0, 0.04, 0.25, 0.48, 0.16, -0.1, -0.22],
};
const RUN = {
  thigh: [0.42, 0.28, 0.08, -0.14, -0.32, -0.28, -0.02, 0.34, 0.6, 0.6],
  knee: [0.28, 0.48, 0.42, 0.34, 0.62, 1.3, 1.72, 1.55, 0.95, 0.42],
  foot: [-0.06, 0, 0.05, 0.3, 0.6, 0.62, 0.42, 0.15, -0.05, -0.12],
};

export type LayerName = Exclude<Gesture, 'none'>;
const GESTURES: LayerName[] = ['wave', 'cheer', 'talk', 'nod', 'shrug', 'work', 'sit', 'lean', 'shout', 'cry', 'hide', 'cover', 'carry', 'slap', 'hop', 'sleep'];
const STANCES: Exclude<Stance, 'default'>[] = ['fold', 'hips', 'clasp', 'sill'];
const ARM_GESTURES: LayerName[] = ['wave', 'cheer', 'shrug', 'work', 'lean', 'sit', 'shout', 'cry', 'hide', 'cover', 'carry', 'slap', 'hop'];

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967295;
}

export class Random {
  private state: number;
  constructor(seed: number) { this.state = Math.floor(seed * 4294967295) >>> 0 || 1; }
  next(): number {
    this.state = (this.state + 0x6D2B79F5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number): number { return a + (b - a) * this.next(); }
}

export interface AnimContext {
  rig: Rig;
  ix: Record<string, number>;
  spec: HumanoidSpec;
  input: CharacterPose;
  t: number;
  dt: number;
  phase: number;
  move: number;
  walkW: number;
  runW: number;
  air: number;
  mood: number;
  w: Record<LayerName, number>;
  stance: Record<Exclude<Stance, 'default'>, number>;
  state: Record<string, number>;
  has(bone: string): boolean;
  arm(g: Pose, side: 'L' | 'R', fwd: number, out: number, twist: number, elbow: number, foreOut?: number, foreTwist?: number): void;
  leg(g: Pose, side: 'L' | 'R', thigh: number, knee: number, foot?: number): void;
  spring(key: string, target: number, k?: number, c?: number): number;
  springV(key: string): number;
  ease(key: string, target: number, rate?: number): number;
  accel: number;
  bobVel: number;
}

export type GestureFn = (g: Pose, a: AnimContext) => void;

export interface Frame {
  dt: number;
  input: CharacterPose;
  look: Vector3 | null;
}

export class HumanoidAnimator {
  readonly rig: Rig;
  readonly spec: HumanoidSpec;
  private readonly ix: Record<string, number>;
  private readonly base: Pose;
  private readonly final: Pose;
  private readonly scratch: Pose;
  private readonly ctx: AnimContext;
  private readonly random: Random;
  private readonly seed: number;
  private readonly springs = new Map<string, [number, number]>();
  private readonly eases = new Map<string, number>();
  private readonly gestureFns: Record<LayerName, GestureFn>;
  private readonly stanceFns: Record<Exclude<Stance, 'default'>, GestureFn>;
  private readonly gait: { freq: number; swing: number; bob: number };
  private t = 0;
  private phase = 0;
  private move = 0;
  private air = 0;
  private wasAirborne = false;
  private lastVerticalSpeed = 0;
  private mood = 0.45;
  private lookW = 0;
  private lookYaw = 0;
  private lookPitch = 0;
  private glanceYaw = 0;
  private glancePitch = 0;
  private glanceAt = 0;
  private blinkAt: number;
  private blinkT = -1;
  private talkEnv = 0;
  private mouth = 0;
  private prevMove = 0;
  private prevBodyY = 0;
  private sitW = 0;
  private plantShift = 0;

  constructor(build: HumanoidBuild) {
    this.rig = build.rig;
    this.spec = build.spec;
    this.gait = { freq: 1, swing: 1, bob: 1, ...build.spec.gait };
    this.ix = this.rig.ix;
    this.base = this.rig.makePose();
    this.final = this.rig.makePose();
    this.scratch = this.rig.makePose();
    this.seed = hash(this.spec.id);
    this.random = new Random(this.seed);
    this.blinkAt = 1 + this.random.range(0, 3);
    this.glanceAt = this.random.range(1, 3);
    this.gestureFns = { ...DEFAULT_GESTURES, ...(this.spec.gestures ?? {}) } as Record<LayerName, GestureFn>;
    this.stanceFns = { ...DEFAULT_STANCES, ...(this.spec.stances ?? {}) } as Record<Exclude<Stance, 'default'>, GestureFn>;
    const w = {} as Record<LayerName, number>;
    for (const name of GESTURES) w[name] = 0;
    const stance = {} as Record<Exclude<Stance, 'default'>, number>;
    for (const name of STANCES) stance[name] = 0;
    const self = this;
    this.ctx = {
      rig: this.rig, ix: this.ix, spec: this.spec, input: {} as CharacterPose, t: 0, dt: 0, phase: 0, move: 0, walkW: 0, runW: 0, air: 0, mood: 0.2,
      w, stance, state: build.state, accel: 0, bobVel: 0,
      has: name => this.ix[name] !== undefined,
      arm(g, side, fwd, out, twist, elbow, foreOut = 0, foreTwist = 0) {
        const sign = side === 'L' ? 1 : -1;
        g.rot(self.ix[`arm${side}`], -fwd, sign * twist, sign * out);
        g.rot(self.ix[`fore${side}`], -elbow, sign * foreTwist, sign * foreOut);
      },
      leg(g, side, thigh, knee, foot = 0) {
        g.rot(self.ix[`thigh${side}`], -thigh, 0, 0);
        g.rot(self.ix[`shin${side}`], knee, 0, 0);
        g.rot(self.ix[`foot${side}`], foot, 0, 0);
      },
      spring: (key, target, k = 120, c = 11) => self.stepSpring(key, target, k, c),
      springV: key => self.springs.get(key)?.[1] ?? 0,
      ease: (key, target, rate = 8) => {
        const next = damp(self.eases.get(key) ?? 0, target, rate, self.ctx.dt);
        self.eases.set(key, next);
        return next;
      },
    };
  }

  private stepSpring(key: string, target: number, k: number, c: number): number {
    let s = this.springs.get(key);
    if (!s) { s = [target, 0]; this.springs.set(key, s); }
    const dt = this.ctx.dt;
    const steps = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      s[1] += (k * (target - s[0]) - c * s[1]) * h;
      s[0] += s[1] * h;
    }
    return s[0];
  }

  impulse(key: string, amount: number): void {
    let s = this.springs.get(key);
    if (!s) { s = [0, 0]; this.springs.set(key, s); }
    s[1] += amount;
  }

  update(frame: Frame): void {
    const input = frame.input;
    const dt = clamp(frame.dt, 0, 0.1);
    this.t += dt;
    const a = this.ctx;
    a.input = input; a.dt = dt; a.t = this.t;
    const spec = this.spec;
    const ix = this.ix;
    const S = spec.scale;
    const t = this.t;
    const seed = this.seed * 17;

    this.move = damp(this.move, clamp(input.moving, 0, 2.3), 12, dt);
    const m = this.move;
    const walkW = smoothstep(0.04, 0.3, m);
    const runW = smoothstep(1.15, 1.45, m);
    const sprintW = smoothstep(1.7, 2.2, m);
    const airborne = !!input.airborne;
    this.air = damp(this.air, airborne ? 1 : 0, airborne ? 22 : 16, dt);
    if (airborne && !this.wasAirborne) this.impulse('squash', -3.2);
    if (!airborne && this.wasAirborne) this.impulse('squash', clamp(-this.lastVerticalSpeed * 0.9, 1.2, 6.5));
    this.wasAirborne = airborne;
    this.lastVerticalSpeed = input.verticalSpeed;
    const build = this.ctx.state;
    const gait = this.gait;
    const legWorld = (build.legLength ?? 0.42) * S;
    const step = legWorld * (0.62 + 0.95 * clamp(m, 0, 1.4)) / Math.sqrt(gait.freq);
    const cycles = m > 0.02 ? (m * 2.4) / (2 * step) : 0.9 * gait.freq;
    this.phase += dt * TAU * cycles;
    const phase = this.phase;
    a.phase = phase; a.move = m; a.walkW = walkW; a.runW = runW; a.air = this.air;
    const moodTarget = clamp(input.mood ?? 0.45, -1, 1);
    this.mood = damp(this.mood, moodTarget, 3.2, dt);
    a.mood = this.mood;
    const mood = this.mood;

    const want = input.gesture ?? 'none';
    let sum = 0;
    for (const name of GESTURES) {
      const target = name === want || (name === 'talk' && (input.talking && want === 'none')) ? 1 : 0;
      const slow = target ? 7 : 5;
      a.w[name] = damp(a.w[name], target, slow, dt);
      sum += a.w[name];
    }
    const norm = sum > 1 ? 1 / sum : 1;
    const stanceWant = input.stance ?? 'default';
    for (const name of STANCES) a.stance[name] = damp(a.stance[name], stanceWant === name ? 1 : 0, 4, dt);
    const talking = !!input.talking || want === 'talk';
    this.talkEnv = damp(this.talkEnv, talking ? 1 : 0, talking ? 10 : 6, dt);

    const B = this.base.reset();
    B.scale(ix.root, S, S, S);

    const idleW = 1 - walkW;
    const breath = Math.sin(t * 1.95 + seed);
    const breathSlow = 1 + 0.5 * mood;
    B.scale(ix.torso, 1 - 0.006 * breath, 1 + 0.014 * breath * breathSlow, 1 - 0.006 * breath);
    B.addPos(ix.torso, 0, 0.003 * breath, 0);
    B.addRot(ix.armL, 0, 0, 0.115 + 0.018 * breath * idleW);
    B.addRot(ix.armR, 0, 0, -0.115 - 0.018 * breath * idleW);
    B.addRot(ix.foreL, -0.14, 0, 0); B.addRot(ix.foreR, -0.14, 0, 0);
    const shift = Math.sin(t * 0.43 + seed * 2.1) * (0.6 + 0.4 * Math.sin(t * 0.17 + seed));
    B.addPos(ix.hips, 0.011 * shift * idleW, 0, 0);
    B.addRot(ix.hips, 0, 0, 0.028 * shift * idleW);
    B.addRot(ix.torso, 0, 0, -0.04 * shift * idleW);
    B.addRot(ix.head, 0, 0, 0.02 * shift * idleW);
    B.addRot(ix.thighL, -0.05 * Math.max(0, shift) * idleW, 0, 0);
    B.addRot(ix.shinL, 0.09 * Math.max(0, shift) * idleW, 0, 0);
    B.addRot(ix.thighR, -0.05 * Math.max(0, -shift) * idleW, 0, 0);
    B.addRot(ix.shinR, 0.09 * Math.max(0, -shift) * idleW, 0, 0);
    if (spec.build === 'elder') {
      B.addRot(ix.torso, 0.14, 0, 0); B.addRot(ix.head, -0.1, 0, 0);
      B.addRot(ix.thighL, -0.06, 0, 0); B.addRot(ix.thighR, -0.06, 0, 0);
      B.addRot(ix.shinL, 0.1, 0, 0); B.addRot(ix.shinR, 0.1, 0, 0);
    }
    const slump = clamp(-mood, 0, 1);
    B.addRot(ix.torso, (0.16 * slump) * idleW, 0, 0);
    B.addRot(ix.head, (0.2 * slump - 0.03 * clamp(mood, 0, 1)) * idleW, 0, 0);
    B.addRot(ix.armL, 0, 0, 0.03 * slump);
    B.addRot(ix.armR, 0, 0, -0.03 * slump);
    B.addPos(ix.armL, 0, -0.012 * slump, 0);
    B.addPos(ix.armR, 0, -0.012 * slump, 0);

    if (walkW > 0.002) {
      const p = phase / TAU;
      const swing = gait.swing;
      const drive = 1 + 0.18 * sprintW;
      for (const [side, off, sign] of [['L', 0, 1], ['R', 0.5, -1]] as const) {
        const q = p + off;
        const thighF = lerp(cyc(WALK.thigh, q), cyc(RUN.thigh, q) * (cyc(RUN.thigh, q) > 0 ? drive : 1), runW) * swing * lerp(0.75 + 0.25 * clamp(m / 0.4, 0, 1), 1, runW);
        const knee = lerp(cyc(WALK.knee, q), cyc(RUN.knee, q) * (1 + 0.1 * sprintW), runW);
        const footAbs = lerp(cyc(WALK.foot, q), cyc(RUN.foot, q), runW);
        B.addRot(ix[`thigh${side}`], -thighF * walkW, 0, sign * 0.02 * runW * walkW);
        B.addRot(ix[`shin${side}`], knee * walkW, 0, 0);
        B.addRot(ix[`foot${side}`], (footAbs + thighF - knee) * walkW, 0, 0);
        const c = Math.cos(TAU * q);
        const armAmp = lerp(0.42, 0.36 + 0.3 * sprintW, runW) * swing;
        const fwd = -armAmp * c - 0.06 * runW;
        const elbow = lerp(0.22 + 0.22 * Math.max(0, fwd), 1.5 + 0.35 * Math.max(0, fwd) + 0.12 * sprintW, runW);
        B.addRot(ix[`arm${side}`], -fwd * walkW, -sign * 0.1 * runW * walkW, sign * (0.02 + 0.07 * runW) * walkW);
        B.addRot(ix[`fore${side}`], -(elbow - 0.14) * walkW, sign * 0.25 * runW * walkW, -sign * 0.12 * runW * walkW);
      }
      const c = Math.cos(TAU * p), s2 = Math.sin(TAU * p);
      const lean = lerp(0.04, 0.11 + 0.14 * sprintW, runW) * walkW;
      const hipYaw = lerp(0.12, 0.16, runW) * walkW;
      B.addRot(ix.hips, 0.05 * runW * walkW, -hipYaw * c, lerp(0.05, 0.035, runW) * walkW * s2);
      B.addRot(ix.torso, lean, hipYaw * 0.85 * c, -0.03 * walkW * s2);
      B.addRot(ix.head, -lean * 0.65, -hipYaw * 0.6 * c, 0.02 * walkW * s2);
      B.addPos(ix.body, lerp(0.012, 0.005, runW) * walkW * s2, 0, 0);
      const bob = gait.bob * lerp(0, 0.016 + 0.01 * sprintW, runW) * walkW;
      B.addPos(ix.body, 0, bob * 0.5 * (1 - Math.cos(TAU * 2 * (p - 0.12))) - 0.012 * runW * walkW, 0);
    }

    const squash = this.stepSpring('squash', 0, 240, 17);
    if (this.air > 0.003) {
      const vy = input.verticalSpeed;
      const rise = clamp(vy / 6.3, -1.2, 1);
      const up = Math.max(0, rise), down = Math.max(0, -rise);
      const apex = 1 - clamp(Math.abs(rise) / 0.6);
      const w = this.air;
      const leap = walkW;
      const tuck = apex * (0.7 + 0.3 * (1 - leap));
      const legL = lerp(0.2 + tuck * 0.7 - up * 0.35 + down * 0.1, 0.75 + tuck * 0.2 - up * 0.1, leap);
      const legR = lerp(0.2 + tuck * 0.7 - up * 0.35 + down * 0.1, -0.35 + tuck * 0.2, leap);
      const kneeL = lerp(0.3 + tuck * 1.0 + up * 0.35, 0.35 + tuck * 0.6, leap);
      const kneeR = lerp(0.3 + tuck * 1.0 + up * 0.35, 1.0 + tuck * 0.5, leap);
      const footDown = 0.35 + up * 0.5 - down * 0.2;
      B.mixRot(ix.thighL, -legL, 0, 0, w);
      B.mixRot(ix.thighR, -legR, 0, 0, w);
      B.mixRot(ix.shinL, kneeL, 0, 0, w);
      B.mixRot(ix.shinR, kneeR, 0, 0, w);
      B.mixRot(ix.footL, footDown, 0, 0, w);
      B.mixRot(ix.footR, footDown, 0, 0, w);
      const out = 0.9 + up * 0.7 + apex * 0.1 + down * 0.9;
      const fwd = lerp(0.25 - up * 0.15, -0.25, leap);
      for (const side of ['L', 'R'] as const) {
        const sign = side === 'L' ? 1 : -1;
        const swingBack = side === 'L' ? leap * 0.5 : -leap * 0.5;
        B.mixRot(ix[`arm${side}`], -(fwd + swingBack), 0, sign * out, w);
        B.mixRot(ix[`fore${side}`], -0.35, 0, 0, w);
      }
      B.addRot(ix.torso, w * (0.1 * up - 0.06 * down), 0, 0);
      B.addRot(ix.head, w * (-0.12 * up + 0.04 * down), 0, 0);
    }

    this.sitW = damp(this.sitW, input.seated ? 1 : 0, 5, dt);
    if (this.sitW > 0.002) {
      const w = this.sitW, seat = spec.seat ?? 0.14;
      B.addPos(ix.body, 0, (seat + 0.055 - (build.hipY ?? 0.3)) * w, 0);
      for (const [side, off] of [['L', 0], ['R', 1.7]] as const) {
        B.mixRot(ix[`thigh${side}`], -1.5, 0, side === 'L' ? 0.1 : -0.1, w);
        B.mixRot(ix[`shin${side}`], 1.45 + 0.08 * Math.sin(t * 1.3 + off) * clamp(mood + 0.2, 0, 1), 0, 0, w);
        B.mixRot(ix[`foot${side}`], 0.15, 0, 0, w);
      }
      B.addRot(ix.torso, 0.06 * w, 0, 0);
    }

    const stretch = this.air * (clamp(input.verticalSpeed / 6.3, 0, 1) * 0.1 - clamp(-input.verticalSpeed / 6.3, 0, 1) * 0.02);
    const q = squash;
    const sy = clamp(1 - q + stretch, 0.62, 1.2);
    const sxz = 1 / Math.sqrt(sy);
    B.scale(ix.body, sxz, sy, sxz);
    if (q > 0) {
      const crouch = clamp(q * 2.2, 0, 0.6) * (1 - this.air);
      B.addRot(ix.thighL, -crouch * 0.9, 0, 0); B.addRot(ix.thighR, -crouch * 0.9, 0, 0);
      B.addRot(ix.shinL, crouch * 1.5, 0, 0); B.addRot(ix.shinR, crouch * 1.5, 0, 0);
      B.addRot(ix.footL, -crouch * 0.6, 0, 0); B.addRot(ix.footR, -crouch * 0.6, 0, 0);
      B.addRot(ix.torso, crouch * 0.25, 0, 0);
      B.addPos(ix.body, 0, -crouch * 0.1, 0);
    }

    const F = this.final.copy(B);
    let busy = 0;
    for (const name of GESTURES) {
      const weight = a.w[name] * norm;
      if (ARM_GESTURES.includes(name)) busy = Math.max(busy, weight);
      if (name === 'talk') continue;
      this.layer(this.gestureFns[name], weight);
    }
    this.layer(this.gestureFns.talk, a.w.talk * norm * (1 - busy * 0.85));
    const stanceFree = (1 - walkW) * (1 - busy) * (1 - this.air);
    for (const name of STANCES) this.layer(this.stanceFns[name], a.stance[name] * stanceFree);

    this.updateLook(frame, dt);
    const lookYawTotal = this.lookYaw, lookPitchTotal = this.lookPitch;
    const headYaw = clamp(lookYawTotal, -1.2, 1.2);
    F.addRot(ix.head, lookPitchTotal * 0.8, headYaw * 0.72, 0);
    F.addRot(ix.torso, lookPitchTotal * 0.1, headYaw * 0.22, 0);
    const hu = build.headUnit ?? 1;
    const eyeX = clamp(headYaw * 0.012, -0.012, 0.012) * hu, eyeY = clamp(-lookPitchTotal * 0.01, -0.01, 0.01) * hu;
    F.addPos(ix.eyeL, eyeX, eyeY, 0); F.addPos(ix.eyeR, eyeX, eyeY, 0);

    this.updateFace(dt, mood);

    const bodyY = F.d[ix.body * 9 + 1];
    a.accel = dt > 0 ? clamp((m - this.prevMove) / dt, -9, 9) : 0;
    a.bobVel = dt > 0 ? clamp((bodyY - this.prevBodyY) / dt, -3, 3) : 0;
    this.prevMove = m; this.prevBodyY = bodyY;
    spec.animate?.(F, a, this);

    this.rig.apply(F);
    const plant = (1 - this.air) * (1 - clamp(a.w.sit * norm * 1.5)) * (1 - this.sitW) * (1 - 0.2 * runW * walkW);
    const target = plant > 0.01 ? clamp(-this.lowestSole(), -0.3 * S, 0.3 * S) / S * plant : 0;
    this.plantShift = target > this.plantShift ? target : damp(this.plantShift, target, 40, dt);
    if (Math.abs(this.plantShift) > 1e-5) { F.addPos(ix.body, 0, this.plantShift, 0); this.rig.apply(F); }
  }

  private lowestSole(): number {
    let lowest = Infinity;
    const y = -(this.ctx.state.ankle ?? 0.062);
    for (const name of FEET) {
      const m = this.rig.bones[this.ix[name]].world;
      for (const z of SOLE_Z) {
        const worldY = m.elements[5] * y + m.elements[9] * z + m.elements[13];
        if (worldY < lowest) lowest = worldY;
      }
    }
    return lowest;
  }

  private layer(fn: GestureFn, weight: number): void {
    if (weight < 0.002) return;
    this.scratch.copy(this.base);
    fn(this.scratch, this.ctx);
    this.final.blendDelta(this.scratch, this.base, weight);
  }

  private updateLook(frame: Frame, dt: number): void {
    const a = this.ctx;
    let targetYaw = 0, targetPitch = 0, wantLook = 0;
    if (frame.look) {
      const head = this.spec.scale * 0.82;
      const dx = frame.look.x, dy = frame.look.y - head, dz = frame.look.z;
      const horizontal = Math.hypot(dx, dz);
      if (horizontal > 0.05) {
        const yaw = Math.atan2(dx, dz);
        targetYaw = clamp(yaw, -1.5, 1.5);
        targetPitch = clamp(-Math.atan2(dy, horizontal), -0.45, 0.5);
        wantLook = 1 - smoothstep(1.7, 2.4, Math.abs(yaw));
      }
    }
    this.lookW = damp(this.lookW, wantLook, 5, dt);
    if (this.t >= this.glanceAt) {
      const r = this.random;
      const settle = r.next() < 0.35;
      this.glanceYaw = settle ? 0 : r.range(-0.55, 0.55);
      this.glancePitch = settle ? 0 : r.range(-0.12, 0.14);
      this.glanceAt = this.t + r.range(1.6, 5.5);
    }
    const glanceStrength = (1 - this.lookW) * (1 - a.walkW * 0.8) * (1 - this.talkEnv * 0.5);
    const yaw = this.lookW * targetYaw + glanceStrength * this.glanceYaw;
    const pitch = this.lookW * targetPitch + glanceStrength * this.glancePitch;
    this.lookYaw = damp(this.lookYaw, yaw, 7, dt);
    this.lookPitch = damp(this.lookPitch, pitch, 7, dt);
  }

  private updateFace(dt: number, mood: number): void {
    const F = this.final, ix = this.ix, a = this.ctx;
    if (this.blinkT < 0 && this.t >= this.blinkAt) this.blinkT = 0;
    let lid = 0;
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      const d = 0.15;
      lid = Math.sin(clamp(this.blinkT / d) * Math.PI);
      if (this.blinkT >= d) {
        this.blinkT = -1;
        this.blinkAt = this.t + (this.random.next() < 0.22 ? 0.12 : this.random.range(1.8, 5));
      }
    }
    const sleepy = clamp(-mood, 0, 1) * 0.28;
    const shut = Math.max(a.w.sleep, a.w.cover, a.w.cry * 0.85);
    const eyeScale = clamp(1 - sleepy - 0.92 * lid - 0.94 * shut, 0.06, 1);
    F.scale(ix.eyeL, 1, eyeScale, 1); F.scale(ix.eyeR, 1, eyeScale, 1);
    const sad = clamp(-mood, 0, 1);
    const happy = clamp(mood, 0, 1);
    const talkLift = this.talkEnv * 0.5 * (0.5 + 0.5 * Math.sin(this.t * 3.1));
    F.rot(ix.browL, 0, 0, -0.32 * sad);
    F.rot(ix.browR, 0, 0, 0.32 * sad);
    const browUp = 0.012 * happy + 0.012 * talkLift + (a.w.cheer * 0.016) - 0.006 * sad;
    F.addPos(ix.browL, 0, browUp, 0); F.addPos(ix.browR, 0, browUp, 0);
    let open = 0;
    if (this.talkEnv > 0.01) {
      const syllable = 0.5 + 0.5 * Math.sin(this.t * 12.5 + 1.8 * Math.sin(this.t * 4.3));
      const phrase = smoothstep(-0.2, 0.35, Math.sin(this.t * 2.7 + this.seed * 9) + 0.25 * Math.sin(this.t * 6.1));
      open = this.talkEnv * (0.25 + 0.75 * Math.pow(syllable, 1.4)) * phrase;
    }
    const cheerOpen = a.w.cheer * 0.9 + a.air * 0.35 * happy;
    this.mouth = damp(this.mouth, Math.max(open, cheerOpen), 28, dt);
    const smile = clamp(mood, -1, 1);
    const closedHeight = lerp(0.2, 0.95, clamp(smile, 0, 1)) * (smile < -0.05 ? lerp(0.2, 0.7, -smile) : 1);
    const widthBase = lerp(0.75, 1.25, clamp(smile * 0.5 + 0.5, 0, 1));
    const height = Math.max(closedHeight, 0.25 + this.mouth * 1.35 * (smile < 0 ? 0.7 : 1));
    const frown = smile < -0.12 && this.mouth < 0.25;
    F.scale(ix.mouth, widthBase * (1 - this.mouth * 0.2), height, 1);
    F.rot(ix.mouth, 0, 0, frown ? Math.PI : 0);
    F.addPos(ix.mouth, 0, (frown ? -0.003 : this.mouth * -0.006) * (this.ctx.state.headUnit ?? 1), 0);
  }
}

function headTilt(g: Pose, a: AnimContext, pitch: number, yaw: number, roll: number): void {
  g.addRot(a.ix.head, pitch, yaw, roll);
}

export const DEFAULT_GESTURES: Record<LayerName, GestureFn> = {
  wave(g, a) {
    const t = a.t;
    a.arm(g, 'R', 0.2, 2.45, 0.1, 0.25, 0.42 * Math.sin(t * 10.5), 0);
    g.addRot(a.ix.torso, 0, -0.06, 0.04);
    headTilt(g, a, -0.02, 0.1, -0.1);
  },
  cheer(g, a) {
    const t = a.t;
    const hop = Math.abs(Math.sin(t * 7.2));
    const pump = Math.sin(t * 14.4);
    a.arm(g, 'L', 0.15, 2.6 + 0.22 * pump, 0, 0.3);
    a.arm(g, 'R', 0.15, 2.6 - 0.22 * pump, 0, 0.3);
    g.addPos(a.ix.body, 0, 0.1 * hop, 0);
    for (const side of ['L', 'R'] as const) a.leg(g, side, 0.25 * hop, 0.65 * hop + 0.05, 0.3 * hop);
    const s = 1 + 0.07 * (hop - 0.5);
    g.scale(a.ix.body, 1 / Math.sqrt(s), s, 1 / Math.sqrt(s));
    g.addRot(a.ix.torso, -0.08 * hop, 0, 0.05 * Math.sin(t * 7.2));
    headTilt(g, a, -0.15 * hop, 0, 0.1 * Math.sin(t * 7.2));
  },
  talk(g, a) {
    const t = a.t;
    const gate = smoothstep(-0.1, 0.5, Math.sin(t * 1.3 + 1));
    const gateL = smoothstep(0.2, 0.7, Math.sin(t * 0.9 + 3.7));
    a.arm(g, 'R', 0.75 + 0.3 * Math.sin(t * 3.1), 0.35, 0, 1.0 + 0.35 * Math.sin(t * 4.3 + 1), 0, 0);
    g.addRot(a.ix.armR, 0.55 * (1 - gate), 0, 0);
    g.addRot(a.ix.foreR, 0.65 * (1 - gate), 0, 0);
    a.arm(g, 'L', 0.55 + 0.25 * Math.sin(t * 2.3 + 2), 0.3, 0, 0.9 + 0.3 * Math.sin(t * 3.7), 0, 0);
    g.addRot(a.ix.armL, 0.45 * (1 - gateL), 0, 0);
    g.addRot(a.ix.foreL, 0.55 * (1 - gateL), 0, 0);
    headTilt(g, a, 0.05 * Math.sin(t * 5.1), 0.05 * Math.sin(t * 2.2), 0.05 * Math.sin(t * 1.7));
    g.addRot(a.ix.torso, 0.02 * Math.sin(t * 3.3), 0.05 * Math.sin(t * 1.9), 0);
  },
  nod(g, a) {
    const n = Math.max(0, Math.sin(a.t * 10.5));
    headTilt(g, a, 0.3 * n, 0, 0);
    g.addRot(a.ix.torso, 0.05 * n, 0, 0);
  },
  shrug(g, a) {
    const pulse = 0.9 + 0.1 * Math.sin(a.t * 5);
    a.arm(g, 'L', 0.25, 0.55, 0.2, 1.15 * pulse, 0.1, 0.2);
    a.arm(g, 'R', 0.25, 0.55, 0.2, 1.15 * pulse, 0.1, 0.2);
    g.addPos(a.ix.armL, 0, 0.028 * pulse, 0); g.addPos(a.ix.armR, 0, 0.028 * pulse, 0);
    headTilt(g, a, 0.04, 0, 0.14);
    g.addRot(a.ix.torso, 0, 0, -0.03);
  },
  work(g, a) {
    const t = a.t;
    a.arm(g, 'R', 0.8 + 0.25 * Math.sin(t * 5), 0.25, 0, 0.9);
    a.arm(g, 'L', 0.5, 0.3, 0, 0.7);
    g.addRot(a.ix.torso, 0.1 + 0.04 * Math.sin(t * 5), 0, 0);
    headTilt(g, a, 0.18, 0, 0);
  },
  sit(g, a) {
    const t = a.t;
    const seat = a.spec.seat ?? 0.14;
    g.addPos(a.ix.body, 0, seat + 0.055 - (a.state.hipY ?? 0.3), 0);
    const mood = clamp(a.mood, -1, 1);
    const swingy = clamp(mood + 0.2, 0, 1);
    for (const [side, off] of [['L', 0], ['R', 1.7]] as const) {
      a.leg(g, side, 1.5, 1.5 + swingy * 0.2 * Math.sin(t * 2.4 + off), 0.15);
      g.rot(a.ix[`thigh${side}`], -1.5, 0, side === 'L' ? 0.1 : -0.1);
    }
    a.arm(g, 'L', 0.65, 0.12, 0, 1.0);
    a.arm(g, 'R', 0.65, 0.12, 0, 1.0);
    g.addRot(a.ix.torso, 0.08 + 0.2 * clamp(-mood, 0, 1), 0, 0);
    headTilt(g, a, 0.04 + 0.12 * clamp(-mood, 0, 1), 0, 0);
  },
  lean(g, a) {
    g.addRot(a.ix.torso, 0.42, 0, 0);
    a.arm(g, 'L', 1.3, 0.2, 0, 1.0);
    a.arm(g, 'R', 1.3, 0.2, 0, 1.0);
    headTilt(g, a, -0.25, 0, 0.1);
  },
  shout(g, a) {
    const t = a.t;
    const pulse = 0.5 + 0.5 * Math.sin(t * 6.5);
    a.arm(g, 'L', 1.5, 0.42, -0.35, 2.05, -0.25, 0);
    a.arm(g, 'R', 1.5, 0.42, -0.35, 2.05, -0.25, 0);
    g.addRot(a.ix.torso, -0.16 - 0.04 * pulse, 0, 0);
    headTilt(g, a, -0.4 - 0.05 * pulse, 0, 0);
    g.addPos(a.ix.body, 0, 0.012 * pulse, 0);
  },
  cry(g, a) {
    const t = a.t;
    const sob = Math.max(0, Math.sin(t * 7.5)) ** 2;
    a.arm(g, 'L', 1.25, 0.25, -0.45, 2.35 + 0.08 * Math.sin(t * 9), -0.2, 0);
    a.arm(g, 'R', 1.25, 0.25, -0.45, 2.35 + 0.08 * Math.sin(t * 9 + 1), -0.2, 0);
    g.addRot(a.ix.torso, 0.12, 0, 0.04 * Math.sin(t * 3.1));
    g.addPos(a.ix.armL, 0, 0.012 * sob, 0); g.addPos(a.ix.armR, 0, 0.012 * sob, 0);
    headTilt(g, a, 0.28, 0, 0.05 * Math.sin(t * 2.3));
  },
  cover(g, a) {
    a.arm(g, 'L', 1.35, 0.2, -0.5, 2.3, -0.15, 0);
    a.arm(g, 'R', 1.35, 0.2, -0.5, 2.3, -0.15, 0);
    g.addRot(a.ix.torso, 0.3, 0, 0);
    headTilt(g, a, 0.18 + 0.03 * Math.sin(a.t * 4), 0, 0);
  },
  hide(g, a) {
    g.addPos(a.ix.body, 0, -0.17, 0.02);
    for (const side of ['L', 'R'] as const) a.leg(g, side, 1.75, 2.35, -0.55);
    a.arm(g, 'L', 1.2, 0.15, 0, 1.6);
    a.arm(g, 'R', 1.2, 0.15, 0, 1.6);
    g.addRot(a.ix.torso, 0.45, 0, 0);
    headTilt(g, a, -0.35 + 0.08 * Math.sin(a.t * 1.3), 0.15 * Math.sin(a.t * 0.7), 0);
  },
  carry(g, a) {
    const bob = Math.sin(a.phase * 2) * a.walkW;
    a.arm(g, 'L', 0.95 + 0.05 * bob, 0.12, -0.2, 1.25);
    a.arm(g, 'R', 0.95 + 0.05 * bob, 0.12, -0.2, 1.25);
    g.addRot(a.ix.torso, -0.06, 0, 0);
  },
  slap(g, a) {
    const t = a.t * 1.6;
    const cycle = t % 1;
    const up = cycle < 0.7 ? cycle / 0.7 : 1 - (cycle - 0.7) / 0.3;
    const lift = up * up;
    g.addPos(a.ix.body, 0, -0.12, 0);
    for (const side of ['L', 'R'] as const) a.leg(g, side, 1.2, 1.7, -0.4);
    a.arm(g, 'R', 0.6 + 2.0 * lift, 0.25, 0, 0.3 + 0.6 * lift);
    a.arm(g, 'L', 0.9, 0.35, 0, 1.2);
    g.addRot(a.ix.torso, 0.45 - 0.25 * lift, 0.1 * lift, 0);
    headTilt(g, a, 0.25, 0, 0);
  },
  hop(g, a) {
    const t = a.t * 2.2;
    const hop = Math.abs(Math.sin(t * Math.PI));
    const side = Math.sin(t * Math.PI * 0.5) > 0 ? 1 : -1;
    g.addPos(a.ix.body, 0, 0.12 * hop, 0);
    a.leg(g, 'L', 0.2 + (side > 0 ? 0.5 : 0.1) * hop, 0.3 + 0.9 * hop, 0.3 * hop);
    a.leg(g, 'R', 0.2 + (side < 0 ? 0.5 : 0.1) * hop, 0.3 + 0.9 * hop, 0.3 * hop);
    a.arm(g, 'L', 0.2, 0.55 + 0.2 * hop, 0, 0.5);
    a.arm(g, 'R', 0.2, 0.55 + 0.2 * hop, 0, 0.5);
    headTilt(g, a, 0.15, 0, 0.06 * side);
  },
  sleep(g, a) {
    const breath = Math.sin(a.t * 1.6);
    g.addRot(a.ix.torso, 0.06 + 0.02 * breath, 0, 0);
    headTilt(g, a, 0.45, 0.1, 0.25);
  },
};

export const DEFAULT_STANCES: Record<Exclude<Stance, 'default'>, GestureFn> = {
  fold(g, a) {
    a.arm(g, 'L', 1.3, 0, -1.05, 1.65);
    a.arm(g, 'R', 1.18, 0, -1.15, 1.7);
    g.addRot(a.ix.torso, 0.03, 0, 0);
  },
  hips(g, a) {
    a.arm(g, 'L', 0.05, 0.6, 0, 0.3, -1.15, 0);
    a.arm(g, 'R', 0.05, 0.6, 0, 0.3, -1.15, 0);
    g.addRot(a.ix.torso, -0.03, 0, 0);
  },
  clasp(g, a) {
    a.arm(g, 'L', -0.75, 0.2, 0, 0.5, -0.8, 0);
    a.arm(g, 'R', -0.75, 0.2, 0, 0.5, -0.8, 0);
    g.addRot(a.ix.torso, 0.05, 0, 0);
    g.addRot(a.ix.head, -0.03, 0, 0);
  },
  sill(g, a) {
    g.addRot(a.ix.torso, 0.3, 0, 0);
    a.arm(g, 'L', 1.15, 0.2, 0, 0.7);
    a.arm(g, 'R', 1.15, 0.2, 0, 0.7);
    g.addRot(a.ix.head, -0.18, 0, 0);
  },
};
