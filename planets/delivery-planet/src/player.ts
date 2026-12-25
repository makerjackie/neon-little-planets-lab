import { Group, Mesh, Vector3 } from 'three';
import { SEA_RADIUS, type UpgradeId } from './chapter/data';
import type { BeaconKind, RampSpec, World } from './contracts';
import { createParkedScooter, createRider, type ParkedScooterRig, type RiderRig } from './character/rider';
import { CollisionWorld, CourierPhysics } from './physics';
import { parallelTransport, sphereOrientation, sphereTangent, turnHeading } from './sphere';

const FIXED_DT = 1 / 60;
const BASE_PHYSICS_ACCEL = 12.6 * 1.12;
const STEADY_ACCEL_PER_SPEED = (0.08 / 0.92) * 60;

const FOOT_SPEED = 4.9;
const SCOOTER_SPEED = 7.9;
const TURBO_SPEED = 11.8;

const SAFE_WATER_MARGIN = 0.08;
const SHALLOW_WADE_MIN_DEPTH = 0.42;
const SHALLOW_WADE_MAX_ABOVE = 0.05;
const DEEP_RESCUE_DEPTH = 0.46;
const DEEP_RESCUE_SECONDS = 0.55;

export interface PlayerInput {
  x: number;
  y: number;
  turbo: boolean;
  jump: boolean;
}

export class Player {
  readonly group: Group;
  readonly rider: RiderRig;
  readonly parkedScooter: ParkedScooterRig;
  readonly physics: CourierPhysics;

  readonly normal = new Vector3(0, 1, 0);
  readonly forward = new Vector3(0, 0, -1);
  readonly position = new Vector3();
  readonly renderPosition = new Vector3();
  readonly renderNormal = new Vector3(0, 1, 0);
  readonly renderForward = new Vector3(0, 0, -1);
  readonly lastSafePos = new Vector3();
  readonly lastSafeFwd = new Vector3(0, 0, -1);

  readonly height = 1.26;
  grounded = false;
  moving = 0;
  speed = 0;
  speedKmh = 0;
  jumpHeight = 0;
  riding = true;
  boosting = false;
  turboBattery = 1;
  isWading = false;
  isWater = false;
  rescueCount = 0;
  rampsJumped = 0;

  onWadeRipple?: (position: Vector3, normal: Vector3, withSplashSound: boolean) => void;
  onWaterRescue?: (position: Vector3, normal: Vector3) => void;
  onImpact?: (severity: number, position: Vector3, normal: Vector3, fromRampJump: boolean) => void;
  onRampJump?: (ramp: RampSpec, position: Vector3, normal: Vector3) => void;

  private readonly movementDirection = new Vector3();
  private readonly prevForward = new Vector3(0, 0, -1);
  private readonly guideTargetPos = new Vector3();
  private readonly tmpToTarget = new Vector3();
  private readonly tmpBasisX = new Vector3();
  private hasGuideTarget = false;
  private guideKind: BeaconKind | null = null;
  private upgrades: Record<UpgradeId, boolean> = { turbo: false, shockbox: false, radar: false };
  private elapsed = 0;
  private ungrounded = 0;
  private jumpWasDown = false;
  private deepWaterTimer = 0;
  private wadeRippleTimer = 0;
  private wasInShallow = false;
  private wasAirborne = false;
  private peakFallSpeed = 0;
  private prevSpeed = 0;
  private honkTimer = 0;
  private bumpJolt = 0;
  private rampCooldown = 0;
  private rampGraceTimer = 0;
  private turboExhausted = false;
  private hasCargo = false;

  constructor(private readonly world: World, spawnNormal: Vector3) {
    this.rider = createRider();
    this.parkedScooter = createParkedScooter();
    this.group = this.rider.group;
    this.physics = new CourierPhysics(
      new CollisionWorld(world.colliderMeshes.length ? world.colliderMeshes : world.obstacleMeshes),
      this.height,
    );
    this.reset(spawnNormal);
  }

  setUpgrades(upgrades: Record<UpgradeId, boolean>): void {
    this.upgrades = { ...upgrades };
    this.rider.setUpgrades(this.upgrades);
    this.parkedScooter.setUpgrades(this.upgrades);
  }

  setHasCargo(hasCargo: boolean): void {
    this.hasCargo = hasCargo;
  }

  /** Point the 3D floating directional compass chevron cleanly toward the active station! */
  setGuideTarget(position: Vector3 | null, kind: BeaconKind | null): void {
    if (position && kind) {
      this.guideTargetPos.copy(position);
      this.guideKind = kind;
      this.hasGuideTarget = true;
    } else {
      this.hasGuideTarget = false;
      this.guideKind = null;
    }
  }

  triggerHonk(): void {
    this.honkTimer = 0.75;
  }

  triggerPickupBounce(): void {
    this.rider.triggerPickupBounce();
  }

  /** Gentle elastic bounce when brushing a moving city car — never traps the rider! */
  applyTrafficBump(pushDir: Vector3): void {
    const tang = sphereTangent(this.normal, pushDir);
    this.physics.velocity.addScaledVector(tang, 3.8);
    this.bumpJolt = Math.max(this.bumpJolt, 0.78);
    this.onImpact?.(0.58, this.position.clone(), this.normal.clone(), false);
  }

  getHeadlightWorldPosition(out: Vector3): Vector3 {
    if (this.riding) {
      return this.rider.getHeadlightWorldPosition(out);
    }
    return out.copy(this.renderPosition).addScaledVector(this.renderNormal, 0.92);
  }

  reset(normal: Vector3, forward?: Vector3): void {
    this.normal.copy(normal).normalize();
    this.forward.copy(sphereTangent(this.normal, forward));
    this.prevForward.copy(this.forward);
    const sampled = this.world.sampleRadius(this.normal);
    const radius = Number.isFinite(sampled) && sampled > 0 ? sampled : this.world.radius;
    this.physics.reset(this.normal.clone().multiplyScalar(radius + 0.04));
    this.movementDirection.copy(this.forward);
    this.riding = true;
    this.parkedScooter.hide();
    this.boosting = false;
    this.turboBattery = 1;
    this.turboExhausted = false;
    this.jumpWasDown = false;
    this.deepWaterTimer = 0;
    this.wadeRippleTimer = 0;
    this.wasInShallow = false;
    this.wasAirborne = false;
    this.peakFallSpeed = 0;
    this.prevSpeed = 0;
    this.rampGraceTimer = 0;
    this.isWading = false;
    this.isWater = false;
    this.speed = 0;
    this.speedKmh = 0;
    this.moving = 0;
    this.syncTransform();
    if (this.position.length() > SEA_RADIUS + SAFE_WATER_MARGIN) {
      this.lastSafePos.copy(this.position);
      this.lastSafeFwd.copy(this.forward);
    }
  }

  restorePose(position: Vector3, heading: Vector3): void {
    this.physics.reset(position);
    this.normal.copy(position).normalize();
    this.forward.copy(sphereTangent(this.normal, heading));
    this.prevForward.copy(this.forward);
    this.movementDirection.copy(this.forward);
    this.speed = 0;
    this.speedKmh = 0;
    this.moving = 0;
    this.jumpWasDown = false;
    this.deepWaterTimer = 0;
    this.wasAirborne = false;
    this.peakFallSpeed = 0;
    this.prevSpeed = 0;
    this.rampGraceTimer = 0;
    this.syncTransform();
    if (this.position.length() > SEA_RADIUS + SAFE_WATER_MARGIN) {
      this.lastSafePos.copy(this.position);
      this.lastSafeFwd.copy(this.forward);
    }
  }

  /** Toggle seamlessly between riding the yellow e-scooter and sprinting on foot (`F`). */
  toggleRide(): { riding: boolean; summoned: boolean } {
    if (this.riding) {
      const scooterPos = this.position.clone();
      const scooterNorm = this.normal.clone();
      const scooterFwd = this.forward.clone();
      this.parkedScooter.place(scooterPos, scooterNorm, scooterFwd, this.upgrades);
      this.parkedScooter.group.quaternion.copy(sphereOrientation(scooterNorm, scooterFwd));

      const side = new Vector3().crossVectors(scooterNorm, scooterFwd).normalize();
      for (const s of [1, -1]) {
        const cand = scooterPos.clone().addScaledVector(side, s * 0.65).addScaledVector(scooterNorm, 0.05);
        if (
          !this.world.isWater(cand) &&
          this.physics.collision.penetration(cand, scooterNorm, this.height, this.physics.radius) < 0.03
        ) {
          this.physics.reset(cand);
          break;
        }
      }

      this.riding = false;
      this.boosting = false;
      this.syncTransform();
      return { riding: false, summoned: false };
    }

    const nearParked = this.parkedScooter.active &&
      this.parkedScooter.position.distanceTo(this.position) <= 5.5;
    if (nearParked) {
      const pos = this.parkedScooter.position.clone().addScaledVector(this.parkedScooter.normal, 0.03);
      this.restorePose(pos, this.parkedScooter.forward);
    }
    this.parkedScooter.hide();
    this.riding = true;
    this.syncTransform();
    return { riding: true, summoned: !nearParked };
  }

  update(dt: number, input: PlayerInput, cameraForward?: Vector3): void {
    const delta = Math.min(0.1, Math.max(0, dt));
    if (!delta) return;
    this.elapsed += delta;
    if (this.honkTimer > 0) this.honkTimer = Math.max(0, this.honkTimer - delta);
    if (this.bumpJolt > 0) this.bumpJolt = Math.max(0, this.bumpJolt - delta * 4.5);
    if (this.rampCooldown > 0) this.rampCooldown = Math.max(0, this.rampCooldown - delta);
    if (this.rampGraceTimer > 0) this.rampGraceTimer = Math.max(0, this.rampGraceTimer - delta);

    const magnitude = Math.min(1, Math.hypot(input.x, input.y));
    if (magnitude > 0.01) {
      const screenForward = sphereTangent(this.normal, cameraForward ?? this.forward);
      const screenRight = new Vector3().crossVectors(screenForward, this.normal).normalize();
      this.movementDirection
        .copy(screenForward)
        .multiplyScalar(input.y)
        .addScaledVector(screenRight, input.x)
        .normalize();
    }

    const wantsTurbo = this.riding && input.turbo && magnitude > 0.1;
    if (this.turboExhausted && this.turboBattery >= 0.22) {
      this.turboExhausted = false;
    }
    if (wantsTurbo && !this.turboExhausted && this.turboBattery > 0.02) {
      this.boosting = true;
      const drainRate = this.upgrades.turbo ? 0.24 : 0.34;
      this.turboBattery = Math.max(0, this.turboBattery - drainRate * delta);
      if (this.turboBattery <= 0.01) {
        this.turboExhausted = true;
        this.boosting = false;
      }
    } else {
      this.boosting = false;
      const rechargeRate = this.upgrades.turbo ? 0.34 : 0.21;
      this.turboBattery = Math.min(1, this.turboBattery + rechargeRate * delta);
    }

    const turboMult = this.upgrades.turbo ? 1.22 : 1.0;
    const wadeSlow = this.isWading ? 0.72 : 1.0;
    const targetSpeed = (
      this.riding
        ? (this.boosting ? TURBO_SPEED : SCOOTER_SPEED) * turboMult
        : FOOT_SPEED
    ) * wadeSlow;

    const totalAccel = targetSpeed * STEADY_ACCEL_PER_SPEED;
    const extraAccel = Math.max(0, totalAccel - BASE_PHYSICS_ACCEL);

    const oldNormal = this.normal.clone();
    this.prevForward.copy(this.forward);
    let jumpEdge = input.jump && !this.jumpWasDown;
    this.jumpWasDown = input.jump;

    let remaining = delta;
    while (remaining > 1e-6) {
      const step = Math.min(remaining, FIXED_DT);
      if (magnitude > 0.01 && extraAccel > 0) {
        const dirTang = sphereTangent(this.physics.up, this.movementDirection);
        this.physics.velocity.addScaledVector(dirTang, extraAccel * step * magnitude);
      }
      this.physics.update(step, {
        direction: this.movementDirection,
        amount: magnitude,
        sprint: false,
        jump: jumpEdge,
      });
      jumpEdge = false;
      remaining -= step;
    }

    this.normal.copy(this.physics.up);
    this.forward.copy(parallelTransport(this.forward, oldNormal, this.normal));
    this.movementDirection.copy(parallelTransport(this.movementDirection, oldNormal, this.normal));

    const radialVel = this.physics.velocity.dot(this.normal);
    const tangentVel = this.physics.velocity.clone().addScaledVector(this.normal, -radialVel);
    this.speed = tangentVel.length();
    this.speedKmh = Math.round(this.speed * (this.riding ? 4.4 : 3.2));
    this.moving = Math.min(2.6, this.speed / 3.0);

    if (magnitude > 0.01 && this.speed > 0.02) {
      const turnRate = this.riding ? 10.5 : 16.0;
      this.forward.copy(turnHeading(this.forward, this.movementDirection, this.normal, 1 - Math.exp(-delta * turnRate)));
    }

    const transportedPrev = parallelTransport(this.prevForward, oldNormal, this.normal);
    const crossTurn = new Vector3().crossVectors(transportedPrev, this.forward).dot(this.normal);
    const steerRate = Math.max(-1, Math.min(1, (crossTurn / Math.max(delta, 0.008)) * 0.32));

    // Shortcut jump ramps (`world.anchors.ramps`)!
    if (this.riding && this.rampCooldown <= 0 && this.speed > 3.1 && (this.physics.grounded || this.physics.jumpHeight < 0.28)) {
      for (const ramp of this.world.anchors.ramps) {
        if (this.physics.position.distanceTo(ramp.position) <= ramp.radius + 0.2) {
          const alignment = this.forward.dot(ramp.forward);
          if (alignment > 0.22) {
            const launchUp = Math.max(6.2, ramp.boost);
            const currentUp = this.physics.velocity.dot(this.normal);
            this.physics.velocity.addScaledVector(this.normal, Math.max(0, launchUp - currentUp));
            this.physics.velocity.addScaledVector(sphereTangent(this.normal, ramp.forward), 3.6);
            this.physics.grounded = false;
            this.rampCooldown = 1.25;
            this.rampGraceTimer = 2.0;
            this.rampsJumped += 1;
            this.bumpJolt = 0.65;
            this.onRampJump?.(ramp, this.physics.position.clone(), this.normal.clone());
            break;
          }
        }
      }
    }

    // Track hard landing & sudden curb-bump impacts for realistic fragile-order physics!
    const nowGrounded = this.physics.grounded;
    if (!nowGrounded && radialVel < 0) {
      this.peakFallSpeed = Math.max(this.peakFallSpeed, -radialVel);
    }
    if (this.wasAirborne && nowGrounded) {
      const fromRamp = this.rampGraceTimer > 0;
      if (this.peakFallSpeed > 4.6) {
        const sev = Math.min(1.6, (this.peakFallSpeed - 4.2) / 3.4);
        this.bumpJolt = Math.min(1.3, sev);
        this.onImpact?.(sev, this.physics.position.clone(), this.normal.clone(), fromRamp);
      }
      this.peakFallSpeed = 0;
      if (fromRamp) this.rampGraceTimer = 0;
    } else if (this.riding && nowGrounded && this.prevSpeed - this.speed > 4.2 && magnitude > 0.3) {
      const sev = Math.min(1.2, (this.prevSpeed - this.speed - 3.6) / 4.2);
      this.bumpJolt = Math.min(1.1, sev);
      this.onImpact?.(sev, this.physics.position.clone(), this.normal.clone(), false);
    }
    this.prevSpeed = this.speed;

    this.syncTransform();

    // Water safety memory, shallow cove wading joy & deep-water rescue
    const r = this.position.length();
    this.isWater = this.world.isWater(this.position) || r < SEA_RADIUS;
    if (this.grounded && !this.isWater && r > SEA_RADIUS + SAFE_WATER_MARGIN) {
      this.lastSafePos.copy(this.position);
      this.lastSafeFwd.copy(this.forward);
    }

    const inShallow = r >= SEA_RADIUS - SHALLOW_WADE_MIN_DEPTH && r <= SEA_RADIUS + SHALLOW_WADE_MAX_ABOVE;
    const touchingWater = inShallow && (this.grounded || this.jumpHeight < 0.24);
    this.isWading = touchingWater;

    if (touchingWater) {
      const landedSplash = (this.wasAirborne && this.grounded) || !this.wasInShallow;
      this.wadeRippleTimer -= delta;
      if (landedSplash) {
        this.onWadeRipple?.(this.renderPosition, this.renderNormal, true);
        this.wadeRippleTimer = 0.34;
      } else if (this.wadeRippleTimer <= 0) {
        const isMoving = this.speed > 0.35;
        this.onWadeRipple?.(this.renderPosition, this.renderNormal, isMoving);
        this.wadeRippleTimer = this.speed > 3.5 ? 0.22 : isMoving ? 0.36 : 1.1;
      }
    } else {
      this.wadeRippleTimer = Math.min(this.wadeRippleTimer, 0.08);
    }
    this.wasInShallow = touchingWater;

    if (r < SEA_RADIUS - DEEP_RESCUE_DEPTH) {
      this.deepWaterTimer += delta;
      if (this.deepWaterTimer > DEEP_RESCUE_SECONDS) {
        this.deepWaterTimer = 0;
        this.rescueCount += 1;
        const safePos = this.lastSafePos.lengthSq() > 1
          ? this.lastSafePos.clone().addScaledVector(this.lastSafePos.clone().normalize(), 0.08)
          : this.world.anchors.spawn.position.clone().addScaledVector(this.world.anchors.spawn.normal, 0.08);
        this.restorePose(safePos, this.lastSafeFwd);
        this.isWading = false;
        this.wasInShallow = false;
        this.onWaterRescue?.(this.position, this.normal);
      }
    } else {
      this.deepWaterTimer = Math.max(0, this.deepWaterTimer - delta * 2.5);
    }

    this.ungrounded = this.grounded ? 0 : this.ungrounded + delta;
    const airborne = !this.grounded && (radialVel > 1.0 || this.ungrounded > 0.09 || this.jumpHeight > 0.09);
    this.wasAirborne = airborne;

    // Compute exact local-space yaw toward active order beacon for the 3D directional compass chevron!
    let guideYaw: number | null = null;
    let guideDist = 0;
    if (this.hasGuideTarget && this.guideKind) {
      this.tmpToTarget.subVectors(this.guideTargetPos, this.renderPosition);
      guideDist = this.tmpToTarget.length();
      if (guideDist > 1.35) {
        const targetTang = sphereTangent(this.renderNormal, this.tmpToTarget);
        this.tmpBasisX.crossVectors(this.renderNormal, this.renderForward).normalize();
        guideYaw = Math.atan2(targetTang.dot(this.tmpBasisX), targetTang.dot(this.renderForward));
      }
    }

    const speedRatio = Math.min(1.4, this.speed / Math.max(1, targetSpeed));
    this.rider.update({
      elapsed: this.elapsed,
      dt: delta,
      speed: this.speed,
      speedRatio,
      steer: steerRate,
      riding: this.riding,
      boosting: this.boosting,
      airborne,
      verticalSpeed: radialVel,
      honkTimer: this.honkTimer,
      bumpJolt: this.bumpJolt,
      hasCargo: this.hasCargo,
      guideYaw,
      guideKind: this.guideKind,
      guideDist,
    });
    this.parkedScooter.update(this.elapsed);

    const shadow = this.group.userData.shadow as Mesh | undefined;
    if (shadow) {
      shadow.position.y = -this.jumpHeight + 0.015;
      const shrink = Math.max(0.45, 1 - this.jumpHeight * 0.16);
      shadow.scale.set(
        (this.riding ? 1.0 : 0.72) * shrink,
        1,
        (this.riding ? 1.0 : 0.56) * shrink,
      );
    }
  }

  private syncTransform(): void {
    this.position.copy(this.physics.position);
    this.normal.copy(this.physics.up);
    this.grounded = this.physics.grounded;
    this.jumpHeight = this.physics.jumpHeight;
    this.renderPosition.lerpVectors(this.physics.previousPosition, this.position, this.physics.interpolationAlpha);
    this.renderNormal.copy(this.renderPosition).normalize();
    this.renderForward.copy(parallelTransport(this.forward, this.normal, this.renderNormal));
    this.group.position.copy(this.renderPosition);
    this.group.quaternion.copy(sphereOrientation(this.renderNormal, this.renderForward));
    this.group.up.copy(this.renderNormal);
  }
}
