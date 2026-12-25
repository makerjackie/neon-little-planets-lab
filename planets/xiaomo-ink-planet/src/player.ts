import { Group, Mesh, Vector3 } from 'three';
import { SEA_RADIUS } from './chapter/data';
import { createXiaomo, type XiaomoRig } from './character/xiaomo';
import type { XiaomoMood } from './contracts';
import { CollisionWorld, CourierPhysics } from './physics';
import { parallelTransport, sphereOrientation, sphereTangent, turnHeading } from './sphere';

const SAFE_WATER_MARGIN = 0.08;
const DEEP_RESCUE_DEPTH = 0.45;
const DEEP_RESCUE_SECONDS = 0.55;
const PAW_PRINT_STRIDE = 0.64;

export interface PlayerWorld {
  radius: number;
  sampleRadius(normal: Vector3): number;
  isWater(position: Vector3): boolean;
  obstacleMeshes: Mesh[];
  colliderMeshes?: Mesh[];
}

export interface PlayerInput {
  x: number;
  /** Positive means toward the camera's screen-forward tangent (W / ArrowUp). */
  y: number;
  sprint: boolean;
  jump: boolean;
}

export class Player {
  readonly group: Group;
  readonly xiaomo: XiaomoRig;
  readonly normal = new Vector3(0, 1, 0);
  readonly forward = new Vector3(0, 0, -1);
  readonly position = new Vector3();
  readonly renderPosition = new Vector3();
  readonly renderNormal = new Vector3(0, 1, 0);
  readonly renderForward = new Vector3(0, 0, -1);
  readonly lastSafePos = new Vector3();
  readonly lastSafeFwd = new Vector3(0, 0, -1);

  grounded = false;
  moving = 0;
  speed = 0;
  jumpHeight = 0;
  isWading = false;
  rescueCount = 0;
  finalePose = false;

  /** Compact cat capsule height so Xiaomo steps effortlessly up stairs and passes Moon Gates cleanly. */
  readonly height = 0.84;
  readonly physics: CourierPhysics;

  private readonly movementDirection = new Vector3();
  private elapsed = 0;
  private ungrounded = 0;
  private jumpWasDown = false;
  private airJumpsRemaining = 1;
  private swipeTimer = 0;
  private callTimer = 0;
  private pounceTimer = 0;
  private celebrateTimer = 0;
  private purrTimer = 0;
  private turnTilt = 0;
  private squash = 0;
  private prevVerticalSpeed = 0;

  private pawPrintAccum = 0;
  private leftPawNext = true;
  private stepCount = 0;

  private deepWaterTimer = 0;
  private wadeRippleTimer = 0;
  private wasInWater = false;
  private wasAirborne = false;

  onPawPrint?: (position: Vector3, normal: Vector3, forward: Vector3, left: boolean, withStepSound: boolean) => void;
  onJump?: (position: Vector3, normal: Vector3, isPounce: boolean) => void;
  onLand?: (position: Vector3, normal: Vector3, impactSpeed: number) => void;
  onWadeRipple?: (position: Vector3, normal: Vector3, withSplashSound: boolean) => void;
  onWaterRescue?: (position: Vector3, normal: Vector3) => void;

  constructor(private readonly world: PlayerWorld, spawnNormal: Vector3) {
    this.xiaomo = createXiaomo();
    this.group = this.xiaomo.group;
    this.physics = new CourierPhysics(new CollisionWorld(world.colliderMeshes ?? world.obstacleMeshes), this.height);
    this.reset(spawnNormal);
  }

  performSwipe(): void {
    this.swipeTimer = 0.34;
    this.squash = Math.max(this.squash, 0.12);
    // Playful tiny forward cat-pounce nudge on swipe
    const fwd = sphereTangent(this.normal, this.forward);
    this.physics.velocity.addScaledVector(fwd, 1.45);
  }

  performMeowCall(): void {
    this.callTimer = 0.72;
    this.squash = Math.max(this.squash, 0.08);
  }

  celebrate(seconds = 1.6): void {
    this.celebrateTimer = Math.max(this.celebrateTimer, seconds);
    this.squash = 0.16;
  }

  purr(seconds = 1.4): void {
    this.purrTimer = Math.max(this.purrTimer, seconds);
  }

  reset(normal: Vector3, forward?: Vector3): void {
    this.normal.copy(normal).normalize();
    this.forward.copy(sphereTangent(this.normal, forward));
    const sampled = this.world.sampleRadius(this.normal);
    const radius = Number.isFinite(sampled) && sampled > 0 ? sampled : this.world.radius;
    this.physics.reset(this.normal.clone().multiplyScalar(radius + 0.03));
    this.movementDirection.copy(this.forward);
    this.jumpWasDown = false;
    this.airJumpsRemaining = 1;
    this.swipeTimer = 0;
    this.callTimer = 0;
    this.pounceTimer = 0;
    this.celebrateTimer = 0;
    this.purrTimer = 0;
    this.squash = 0;
    this.prevVerticalSpeed = 0;
    this.deepWaterTimer = 0;
    this.wadeRippleTimer = 0;
    this.wasInWater = false;
    this.wasAirborne = false;
    this.isWading = false;
    this.speed = 0;
    this.moving = 0;
    this.pawPrintAccum = 0;
    this.syncTransform();
    if (!this.world.isWater(this.position) && this.position.length() > SEA_RADIUS + SAFE_WATER_MARGIN) {
      this.lastSafePos.copy(this.position);
      this.lastSafeFwd.copy(this.forward);
    }
  }

  restorePose(position: Vector3, heading: Vector3): void {
    this.physics.reset(position);
    this.normal.copy(position).normalize();
    this.forward.copy(sphereTangent(this.normal, heading));
    this.movementDirection.copy(this.forward);
    this.speed = 0;
    this.moving = 0;
    this.squash = 0;
    this.prevVerticalSpeed = 0;
    this.jumpWasDown = false;
    this.airJumpsRemaining = 1;
    this.deepWaterTimer = 0;
    this.wasAirborne = false;
    this.pawPrintAccum = 0;
    this.syncTransform();
    if (!this.world.isWater(this.position) && this.position.length() > SEA_RADIUS + SAFE_WATER_MARGIN) {
      this.lastSafePos.copy(this.position);
      this.lastSafeFwd.copy(this.forward);
    }
  }

  update(dt: number, input: PlayerInput, cameraForward?: Vector3): void {
    const delta = Math.min(0.15, Math.max(0, dt));
    if (!delta) return;
    this.elapsed += delta;

    if (this.swipeTimer > 0) this.swipeTimer = Math.max(0, this.swipeTimer - delta);
    if (this.callTimer > 0) this.callTimer = Math.max(0, this.callTimer - delta);
    if (this.pounceTimer > 0) this.pounceTimer = Math.max(0, this.pounceTimer - delta);
    if (this.celebrateTimer > 0) this.celebrateTimer = Math.max(0, this.celebrateTimer - delta);
    if (this.purrTimer > 0) this.purrTimer = Math.max(0, this.purrTimer - delta);
    this.squash += (0 - this.squash) * (1 - Math.exp(-delta * 13));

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

    const jumpEdge = input.jump && !this.jumpWasDown;
    this.jumpWasDown = input.jump;

    const wasGroundedBeforeTick = this.grounded;
    let didGroundJump = false;
    let didMidAirPounce = false;

    if (jumpEdge) {
      if (this.grounded || this.ungrounded < 0.09) {
        didGroundJump = true;
      } else if (this.airJumpsRemaining > 0) {
        didMidAirPounce = true;
        this.airJumpsRemaining = 0;
        this.pounceTimer = 0.42;
        this.squash = 0.24;
        const radial = this.physics.velocity.dot(this.physics.up);
        this.physics.velocity.addScaledVector(this.physics.up, 7.8 - radial);
        const burstDir = magnitude > 0.05 ? this.movementDirection : this.forward;
        this.physics.velocity.addScaledVector(sphereTangent(this.physics.up, burstDir), 2.95);
      }
    }

    const oldNormal = this.normal.clone();
    const prevForward = this.forward.clone();

    // Agile rooftop cat trot/dash acceleration assist so movement feels crisp & zippy
    if (magnitude > 0.05) {
      const extraAccel = input.sprint ? 6.0 : 3.4;
      this.physics.velocity.addScaledVector(
        sphereTangent(this.physics.up, this.movementDirection),
        extraAccel * magnitude * delta,
      );
    }

    this.physics.update(delta, {
      direction: this.movementDirection,
      amount: magnitude,
      sprint: input.sprint,
      jump: didGroundJump,
    });

    if (didGroundJump && !this.physics.grounded) {
      this.squash = 0.20;
      this.physics.velocity.addScaledVector(this.physics.up, 1.45);
      this.onJump?.(this.physics.position, this.physics.up, false);
    } else if (didMidAirPounce) {
      this.onJump?.(this.physics.position, this.physics.up, true);
    }

    this.normal.copy(this.physics.up);
    this.forward.copy(parallelTransport(this.forward, oldNormal, this.normal));
    this.movementDirection.copy(parallelTransport(this.movementDirection, oldNormal, this.normal));

    this.speed = this.physics.velocity
      .clone()
      .addScaledVector(this.normal, -this.physics.velocity.dot(this.normal))
      .length();
    this.moving = Math.min(2.2, this.speed / 2.6);

    if (magnitude > 0.01 && this.speed > 0.02) {
      this.forward.copy(turnHeading(this.forward, this.movementDirection, this.normal, 1 - Math.exp(-delta * 16)));
    }

    const cross = new Vector3().crossVectors(prevForward, this.forward);
    const turnRate = cross.dot(this.normal) / Math.max(delta, 1e-3);
    const targetTilt = Math.max(-1, Math.min(1, turnRate * 0.14));
    this.turnTilt += (targetTilt - this.turnTilt) * (1 - Math.exp(-delta * 12));

    this.syncTransform();

    // Juicy mochi landing squish when touching back down from a rooftop leap
    if (this.grounded) {
      if (this.wasAirborne && this.prevVerticalSpeed < -1.8) {
        const impact = Math.min(1, (-this.prevVerticalSpeed - 1.5) / 8.0);
        this.squash = -0.14 - impact * 0.11;
        this.onLand?.(this.renderPosition, this.renderNormal, -this.prevVerticalSpeed);
      }
      this.airJumpsRemaining = 1;
      this.ungrounded = 0;
    } else {
      this.ungrounded += delta;
    }

    // Water safety memory, shallow koi-pond wading ripples & fail-safe rescue
    const r = this.position.length();
    const inWater = this.world.isWater(this.position) || r <= SEA_RADIUS + 0.04;
    if (this.grounded && !inWater && r > SEA_RADIUS + SAFE_WATER_MARGIN) {
      this.lastSafePos.copy(this.position);
      this.lastSafeFwd.copy(this.forward);
    }

    const touchingWater = inWater && (this.grounded || this.jumpHeight < 0.26) && r >= SEA_RADIUS - DEEP_RESCUE_DEPTH;
    this.isWading = touchingWater;

    if (touchingWater) {
      const landedSplash = (this.wasAirborne && this.grounded) || !this.wasInWater;
      this.wadeRippleTimer -= delta;
      if (landedSplash) {
        this.onWadeRipple?.(this.renderPosition, this.renderNormal, true);
        this.wadeRippleTimer = 0.34;
      } else if (this.wadeRippleTimer <= 0) {
        const isMoving = this.speed > 0.35;
        this.onWadeRipple?.(this.renderPosition, this.renderNormal, isMoving);
        this.wadeRippleTimer = this.speed > 2.4 ? 0.24 : isMoving ? 0.38 : 1.1;
      }
    } else {
      this.wadeRippleTimer = Math.min(this.wadeRippleTimer, 0.08);
    }
    this.wasInWater = touchingWater;

    // Black-ink plum-blossom paw-prints on dry roofs, stairs, bridges & giant brush!
    if (this.grounded && !touchingWater && this.physics.traveled > 0) {
      this.pawPrintAccum += this.physics.traveled;
      if (this.pawPrintAccum >= PAW_PRINT_STRIDE) {
        this.pawPrintAccum = 0;
        this.leftPawNext = !this.leftPawNext;
        this.stepCount += 1;
        this.onPawPrint?.(
          this.renderPosition,
          this.renderNormal,
          this.renderForward,
          this.leftPawNext,
          this.stepCount % 2 === 0,
        );
      }
    }

    // Fail-safe deep water rescue (`< SEA_RADIUS - 0.45` for `> 0.55s`)
    if (r < SEA_RADIUS - DEEP_RESCUE_DEPTH) {
      this.deepWaterTimer += delta;
      if (this.deepWaterTimer > DEEP_RESCUE_SECONDS) {
        this.deepWaterTimer = 0;
        this.rescueCount += 1;
        const safePos = this.lastSafePos.lengthSq() > 1
          ? this.lastSafePos.clone().addScaledVector(this.lastSafePos.clone().normalize(), 0.08)
          : this.normal.clone().multiplyScalar(this.world.radius + 0.2);
        this.restorePose(safePos, this.lastSafeFwd);
        this.isWading = false;
        this.wasInWater = false;
        this.onWaterRescue?.(this.position, this.normal);
      }
    } else {
      this.deepWaterTimer = Math.max(0, this.deepWaterTimer - delta * 2.5);
    }

    const verticalSpeed = this.physics.velocity.dot(this.normal);
    const airborne = !this.grounded && (verticalSpeed > 0.9 || this.ungrounded > 0.1 || this.jumpHeight > 0.08);
    this.wasAirborne = airborne;
    this.prevVerticalSpeed = verticalSpeed;

    let mood: XiaomoMood = 'idle';
    if (this.finalePose) {
      mood = 'smug';
    } else if (this.swipeTimer > 0.02 || this.pounceTimer > 0.04 || (airborne && verticalSpeed > 1.8)) {
      mood = 'startled';
    } else if (this.celebrateTimer > 0.02) {
      mood = 'smug';
    } else if (this.purrTimer > 0.02) {
      mood = 'purr';
    }

    this.xiaomo.update({
      elapsed: this.elapsed,
      dt: delta,
      moving: wasGroundedBeforeTick || this.grounded ? this.moving : this.moving * 0.35,
      airborne,
      verticalSpeed,
      swiping: this.swipeTimer / 0.34,
      calling: this.callTimer / 0.72,
      mood,
      turnTilt: this.turnTilt,
      squash: this.squash,
    });

    if (this.pounceTimer > 0) {
      const p = 1 - this.pounceTimer / 0.42;
      this.xiaomo.bodyRoot.rotation.x += Math.sin(p * Math.PI) * 0.48;
      this.xiaomo.bodyRoot.position.y += Math.sin(p * Math.PI) * 0.08;
    }

    const shadow = this.group.userData.shadow as Mesh | undefined;
    if (shadow) {
      shadow.position.y = -this.jumpHeight + 0.014;
      shadow.scale.setScalar(Math.max(0.42, 1 - this.jumpHeight * 0.22));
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
