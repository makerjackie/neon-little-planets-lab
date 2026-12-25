import { Group, Mesh, Vector3 } from 'three';
import { dir, PLANET_RADIUS, SEA_RADIUS } from './chapter/data';
import { createCharacter, playerSpec } from './character';
import { DEFAULT_WARDROBE, type WardrobeState } from './character/outfit';
import type { Character, CharacterPose } from './contracts';
import { CollisionWorld, CourierPhysics } from './physics';
import { parallelTransport, sphereOrientation, sphereTangent, turnHeading } from './sphere';

const SAFE_WATER_MARGIN = 0.08;
const SHALLOW_WADE_MIN_DEPTH = 0.42;
const SHALLOW_WADE_MAX_ABOVE = 0.05;
const DEEP_RESCUE_DEPTH = 0.46;
const DEEP_RESCUE_SECONDS = 0.55;

// Summit Origami Paper-Wing Glider physics constants
const PHYSICS_FIXED_DT = 1 / 60;
const PHYSICS_GRAVITY = 24.7212;
const PHYSICS_AIR_DRAG = 0.92;
const GLIDE_MIN_AIR_TIME = 0.10;
const GLIDE_HOLD_APEX_TIME = 0.20;
const GLIDE_FORWARD_SPEED = 6.2;
const GLIDE_SPRINT_SPEED = 6.65;
const GLIDE_MIN_DESCENT = -1.65;
const GLIDE_BASE_SINK = -1.32;
const GLIDE_THERMAL_LIFT = 0.85;
const GLIDE_MAX_ALTITUDE = PLANET_RADIUS + 5.2;

const CLOCKTOWER_THERMAL = dir(36.0, 6.0);
const LIGHTHOUSE_THERMAL = dir(5.0, -28.0);
const PINE_BLUFF_THERMAL = dir(-8.0, 20.0);

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function arcDistOnPlanet(a: Vector3, b: Vector3): number {
  return Math.acos(clamp(a.dot(b), -1, 1)) * PLANET_RADIUS;
}

export interface PlayerWorld {
  radius: number;
  sampleRadius(normal: Vector3): number;
  obstacleMeshes: Mesh[];
  colliderMeshes?: Mesh[];
}

export interface PlayerInput {
  x: number;
  /** Positive means toward the camera's screen-forward tangent (W / ArrowUp). */
  y: number;
  sprint: boolean;
  jump: boolean;
  /** Optional edge-queued Space press so fast sub-frame taps are never dropped. */
  jumpEdge?: boolean;
}

export class Player {
  group: Group;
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
  isGliding = false;
  glideCount = 0;
  glideBank = 0;
  rescueCount = 0;
  readonly height = 1.155;
  readonly physics: CourierPhysics;
  character: Character;
  private readonly movementDirection = new Vector3();
  private elapsed = 0;
  private ungrounded = 0;
  private airTime = 0;
  private jumpWasDown = false;
  private spaceHeldFromJump = false;
  private manualFoldThisAir = false;
  private glideElapsed = 0;
  private glideCooldown = 0;
  private glideRadialVel = 0;
  private glideForwardSpeed = GLIDE_FORWARD_SPEED;
  private deepWaterTimer = 0;
  private wadeRippleTimer = 0;
  private wasInShallow = false;
  private wasAirborne = false;
  private lanternLiftTimer = 0;
  private waveGestureTimer = 0;
  movementLimiter: (direction: Vector3) => number = () => 1;
  onWadeRipple?: (position: Vector3, normal: Vector3, withSplashSound: boolean) => void;
  onWaterRescue?: (position: Vector3, normal: Vector3) => void;
  onGlideStart?: (position: Vector3, normal: Vector3) => void;
  onGlideEnd?: (position: Vector3, normal: Vector3) => void;
  readonly presentation: Pick<CharacterPose, 'carrying' | 'gesture' | 'lookAt' | 'talking'> = { carrying: 'lantern' };

  constructor(private readonly world: PlayerWorld, spawnNormal: Vector3, look: WardrobeState = DEFAULT_WARDROBE) {
    this.character = createCharacter('player', playerSpec(look));
    this.group = this.character.group;
    this.physics = new CourierPhysics(new CollisionWorld(world.colliderMeshes ?? world.obstacleMeshes), this.height);
    this.reset(spawnNormal);
  }

  setLook(look: WardrobeState): void {
    const previous = this.character;
    const next = createCharacter('player', playerSpec(look));
    next.group.position.copy(previous.group.position);
    next.group.quaternion.copy(previous.group.quaternion);
    next.group.scale.copy(previous.group.scale);
    next.group.visible = previous.group.visible;
    Object.assign(next.group.userData, previous.group.userData);
    previous.group.parent?.add(next.group);
    previous.group.removeFromParent();
    previous.group.traverse(object => { const mesh = object as Mesh; if (mesh.isMesh) mesh.geometry.dispose(); });
    this.character = next;
    this.group = next.group;
  }

  /** Raise the glowing brass lantern briefly during 「提灯呼风」 wind-call. */
  performLanternLift(seconds = 0.88): void {
    this.lanternLiftTimer = Math.max(this.lanternLiftTimer, seconds);
  }

  /** Gentle wave gesture (e.g. when releasing an origami paper boat onto harbor water). */
  performWave(seconds = 0.72): void {
    this.waveGestureTimer = Math.max(this.waveGestureTimer, seconds);
  }

  /** Cleanly launch into a Summit Origami Paper-Wing glide from current spot (for QA & trailer filming). */
  startGlideNow(): boolean {
    if (this.isGliding) return true;
    const up = this.normal.clone().normalize();
    if (this.grounded || this.jumpHeight < 0.75) {
      // Generous buoyant hop so the paper glider immediately unfurls cleanly in clear view above ground/roofs
      const lift = Math.max(0.25, 0.92 - this.jumpHeight);
      this.physics.position.addScaledVector(up, lift);
      this.physics.previousPosition.copy(this.physics.position);
      this.physics.grounded = false;
      this.physics.jumpHeight = Math.max(this.physics.jumpHeight + lift, 0.92);
      this.grounded = false;
      this.airTime = 0.25;
      this.ungrounded = 0.25;
      this.glideRadialVel = 2.15;
    } else {
      const currentRadial = this.physics.velocity.dot(up);
      this.glideRadialVel = Math.max(0.15, Math.min(1.6, currentRadial + 0.65));
    }
    this.glideForwardSpeed = GLIDE_FORWARD_SPEED;
    this.physics.velocity.copy(this.forward).multiplyScalar(this.glideForwardSpeed).addScaledVector(up, this.glideRadialVel);
    this.enterGlide(true);
    this.syncTransform();
    return true;
  }

  /** Fold paper wings immediately (e.g. when teleporting, sitting, or entering dialogue). */
  stopGlide(notify = false): void {
    if (!this.isGliding) return;
    this.isGliding = false;
    this.glideElapsed = 0;
    this.glideBank = 0;
    if (notify) this.onGlideEnd?.(this.renderPosition, this.renderNormal);
  }

  reset(normal: Vector3, forward?: Vector3): void {
    this.normal.copy(normal).normalize();
    this.forward.copy(sphereTangent(this.normal, forward));
    const sampled = this.world.sampleRadius(this.normal);
    const radius = Number.isFinite(sampled) && sampled > 0 ? sampled : this.world.radius;
    this.physics.reset(this.normal.clone().multiplyScalar(radius + 0.025));
    this.movementDirection.copy(this.forward);
    this.jumpWasDown = false;
    this.spaceHeldFromJump = false;
    this.manualFoldThisAir = false;
    this.airTime = 0;
    this.isGliding = false;
    this.glideElapsed = 0;
    this.glideCooldown = 0;
    this.glideBank = 0;
    this.deepWaterTimer = 0;
    this.wadeRippleTimer = 0;
    this.wasInShallow = false;
    this.wasAirborne = false;
    this.isWading = false;
    this.speed = 0;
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
    this.movementDirection.copy(this.forward);
    this.speed = 0;
    this.moving = 0;
    this.jumpWasDown = false;
    this.spaceHeldFromJump = false;
    this.manualFoldThisAir = false;
    this.airTime = 0;
    this.isGliding = false;
    this.glideElapsed = 0;
    this.glideBank = 0;
    this.deepWaterTimer = 0;
    this.wasAirborne = false;
    this.syncTransform();
    if (this.position.length() > SEA_RADIUS + SAFE_WATER_MARGIN) {
      this.lastSafePos.copy(this.position);
      this.lastSafeFwd.copy(this.forward);
    }
  }

  private enterGlide(fromDebug = false): void {
    this.isGliding = true;
    this.glideCount += 1;
    this.glideElapsed = 0;
    this.glideCooldown = 0.18;
    this.manualFoldThisAir = false;
    if (!fromDebug) {
      const radial = this.physics.velocity.dot(this.normal);
      // Soft buoyant unfurl catch so opening the paper glider feels airy & forgiving
      this.glideRadialVel = clamp(Math.max(radial * 0.5, 0.15) + 0.55, GLIDE_MIN_DESCENT, 1.55);
      const curTang = this.physics.velocity.clone().addScaledVector(this.normal, -radial).length();
      this.glideForwardSpeed = Math.max(GLIDE_FORWARD_SPEED * 0.94, Math.min(GLIDE_SPRINT_SPEED, curTang + 1.8));
    }
    this.onGlideStart?.(this.renderPosition, this.renderNormal);
  }

  private sampleThermalUpdraft(): number {
    const r = this.position.length();
    // High-altitude ridge updraft + Clocktower Summit, Lighthouse Bluff & Pine Bluff thermals
    const altFactor = smoothstep(PLANET_RADIUS + 0.55, PLANET_RADIUS + 2.15, r);
    const clockFactor = 1 - smoothstep(3.2, 10.5, arcDistOnPlanet(this.normal, CLOCKTOWER_THERMAL));
    const lightFactor = 1 - smoothstep(2.6, 8.8, arcDistOnPlanet(this.normal, LIGHTHOUSE_THERMAL));
    const bluffFactor = (1 - smoothstep(2.2, 7.2, arcDistOnPlanet(this.normal, PINE_BLUFF_THERMAL))) * 0.65;
    const highDropBonus = smoothstep(1.1, 2.8, this.jumpHeight) * 0.45;
    const thermalStrength = clamp(Math.max(altFactor, clockFactor, lightFactor, bluffFactor, highDropBonus), 0, 1);
    const altitudeCap = 1 - smoothstep(GLIDE_MAX_ALTITUDE - 1.2, GLIDE_MAX_ALTITUDE, r);
    const windWave = 0.88 + 0.12 * Math.sin(this.elapsed * 2.5);
    return GLIDE_THERMAL_LIFT * thermalStrength * altitudeCap * windWave;
  }

  update(dt: number, input: PlayerInput, cameraForward?: Vector3): void {
    const delta = Math.min(0.25, Math.max(0, dt));
    if (!delta) return;
    this.elapsed += delta;
    if (this.lanternLiftTimer > 0) this.lanternLiftTimer = Math.max(0, this.lanternLiftTimer - delta);
    if (this.waveGestureTimer > 0) this.waveGestureTimer = Math.max(0, this.waveGestureTimer - delta);
    if (this.glideCooldown > 0) this.glideCooldown = Math.max(0, this.glideCooldown - delta);

    const jumpPressed = !!input.jumpEdge || (input.jump && !this.jumpWasDown);
    let magnitude = Math.min(1, Math.hypot(input.x, input.y));
    if (magnitude > 0.01) {
      const screenForward = sphereTangent(this.normal, cameraForward ?? this.forward);
      const screenRight = new Vector3().crossVectors(screenForward, this.normal).normalize();
      this.movementDirection.copy(screenForward).multiplyScalar(input.y).addScaledVector(screenRight, input.x).normalize();
      magnitude *= Math.min(1, Math.max(0, this.movementLimiter(this.movementDirection)));
    }

    if (this.grounded) {
      this.airTime = 0;
      this.manualFoldThisAir = false;
      if (jumpPressed) {
        this.spaceHeldFromJump = true;
      } else if (!input.jump) {
        this.spaceHeldFromJump = false;
      }
      if (this.isGliding) this.stopGlide(true);
    } else {
      this.airTime += delta;
      if (!input.jump) this.spaceHeldFromJump = false;
      const radialNow = this.physics.velocity.dot(this.normal);

      if (this.isGliding) {
        this.glideElapsed += delta;
        // Pressing Space again mid-air cleanly folds the paper wings
        if (jumpPressed && this.glideElapsed > 0.16) {
          this.stopGlide(true);
          this.manualFoldThisAir = true;
          this.glideCooldown = 0.22;
        }
      } else if (this.glideCooldown <= 0) {
        const readyToTap = jumpPressed && (this.airTime > GLIDE_MIN_AIR_TIME || radialNow < 0.8);
        const readyToHoldApex = input.jump && this.spaceHeldFromJump && !this.manualFoldThisAir
          && this.airTime > GLIDE_HOLD_APEX_TIME && radialNow <= 0.35;
        if (readyToTap || readyToHoldApex) {
          this.enterGlide(false);
        }
      }
    }

    const oldNormal = this.normal.clone();

    if (this.isGliding) {
      // Smooth responsive curved banking turn while soaring
      let targetBank = 0;
      if (magnitude > 0.01) {
        const rightAxis = new Vector3().crossVectors(this.normal, this.forward).normalize();
        const turnSin = this.movementDirection.dot(rightAxis);
        const turnCos = clamp(this.movementDirection.dot(this.forward), -1, 1);
        const signedAngle = Math.atan2(turnSin, turnCos);
        const maxTurnStep = 3.15 * delta;
        const turnStep = clamp(signedAngle, -maxTurnStep, maxTurnStep);
        if (Math.abs(turnStep) > 1e-5) {
          const cs = Math.cos(turnStep);
          const sn = Math.sin(turnStep);
          this.forward.multiplyScalar(cs).addScaledVector(rightAxis, sn).normalize();
          this.forward.copy(sphereTangent(this.normal, this.forward));
        }
        targetBank = clamp(-signedAngle * 1.15, -1, 1);
      }
      this.glideBank += (targetBank - this.glideBank) * (1 - Math.exp(-delta * 8.5));

      const targetForwardSpeed = input.sprint ? GLIDE_SPRINT_SPEED : GLIDE_FORWARD_SPEED;
      this.glideForwardSpeed += (targetForwardSpeed - this.glideForwardSpeed) * (1 - Math.exp(-delta * 5.0));

      const thermalLift = this.sampleThermalUpdraft();
      const targetRadial = clamp(GLIDE_BASE_SINK + thermalLift, GLIDE_MIN_DESCENT, 0.55);
      const radialDamp = this.glideRadialVel > targetRadial ? 2.6 : 4.6;
      this.glideRadialVel += (targetRadial - this.glideRadialVel) * (1 - Math.exp(-delta * radialDamp));
      this.glideRadialVel = Math.max(GLIDE_MIN_DESCENT, this.glideRadialVel);

      // Step spherical BVH physics cleanly in <= FIXED_DT slices so glide speed & capped descent
      // remain exact across 30/60/120Hz displays while respecting every roof, cliff & wall collider!
      let remaining = delta;
      while (remaining > 1e-6) {
        const step = Math.min(remaining, PHYSICS_FIXED_DT);
        remaining -= step;
        const prePos = this.physics.position.clone();
        const upNow = this.physics.up.clone();
        const glideDir = sphereTangent(upNow, this.forward);

        // Pre-compensate for CourierPhysics single-tick gravity & 0.92 air drag
        this.physics.velocity
          .copy(glideDir)
          .multiplyScalar(this.glideForwardSpeed / PHYSICS_AIR_DRAG)
          .addScaledVector(upNow, this.glideRadialVel / PHYSICS_AIR_DRAG + PHYSICS_GRAVITY * PHYSICS_FIXED_DT);

        this.physics.update(step, {
          direction: glideDir,
          amount: 0,
          sprint: false,
          jump: false,
        });

        const stepUp = this.physics.up;
        this.forward.copy(parallelTransport(this.forward, upNow, stepUp));

        if (this.physics.grounded) {
          this.stopGlide(true);
          break;
        }
        if (this.physics.position.distanceToSquared(prePos) < 1e-12) {
          // Sub-frame without a fixed physics tick (e.g. 120Hz): restore un-inflated glide velocity
          this.physics.velocity
            .copy(sphereTangent(stepUp, this.forward))
            .multiplyScalar(this.glideForwardSpeed)
            .addScaledVector(stepUp, this.glideRadialVel);
        } else {
          // Respect any wall deflection while keeping radial descent softly capped
          const postRadial = this.physics.velocity.dot(stepUp);
          if (postRadial < GLIDE_MIN_DESCENT) {
            this.physics.velocity.addScaledVector(stepUp, GLIDE_MIN_DESCENT - postRadial);
          }
          this.glideRadialVel = Math.max(GLIDE_MIN_DESCENT, Math.min(1.6, this.physics.velocity.dot(stepUp)));
        }
      }
    } else {
      this.glideBank += (0 - this.glideBank) * (1 - Math.exp(-delta * 10));
      this.physics.update(delta, {
        direction: this.movementDirection,
        amount: magnitude,
        sprint: input.sprint,
        jump: jumpPressed,
      });
    }

    this.jumpWasDown = input.jump;
    this.normal.copy(this.physics.up);
    this.forward.copy(parallelTransport(this.forward, oldNormal, this.normal));
    this.movementDirection.copy(parallelTransport(this.movementDirection, oldNormal, this.normal));
    this.speed = this.physics.velocity.clone().addScaledVector(this.normal, -this.physics.velocity.dot(this.normal)).length();
    this.moving = Math.min(2.3, this.speed / 2.4);
    if (!this.isGliding && magnitude > 0.01 && this.speed > 0.001) {
      this.forward.copy(turnHeading(this.forward, this.movementDirection, this.normal, 1 - Math.exp(-delta * 15)));
    }
    this.syncTransform();

    // Water safety memory, shallow wading joy & deep-water wave rescue
    const r = this.position.length();
    if (this.grounded && r > SEA_RADIUS + SAFE_WATER_MARGIN) {
      this.lastSafePos.copy(this.position);
      this.lastSafeFwd.copy(this.forward);
    }

    const inShallow = r >= SEA_RADIUS - SHALLOW_WADE_MIN_DEPTH && r <= SEA_RADIUS + SHALLOW_WADE_MAX_ABOVE;
    const touchingWater = inShallow && (this.grounded || this.jumpHeight < 0.24);
    if (this.isGliding && touchingWater) {
      this.stopGlide(true);
    }
    this.isWading = touchingWater;

    if (touchingWater) {
      const landedSplash = (this.wasAirborne && this.grounded) || !this.wasInShallow;
      this.wadeRippleTimer -= delta;
      if (landedSplash) {
        this.onWadeRipple?.(this.renderPosition, this.renderNormal, true);
        this.wadeRippleTimer = 0.34;
      } else if (this.wadeRippleTimer <= 0) {
        const isMoving = this.speed > 0.32;
        this.onWadeRipple?.(this.renderPosition, this.renderNormal, isMoving);
        this.wadeRippleTimer = this.speed > 2.2 ? 0.24 : isMoving ? 0.38 : 1.15;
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
        this.stopGlide(false);
        const safePos = this.lastSafePos.lengthSq() > 1
          ? this.lastSafePos.clone().addScaledVector(this.lastSafePos.clone().normalize(), 0.06)
          : this.normal.clone().multiplyScalar(this.world.radius + 0.15);
        this.restorePose(safePos, this.lastSafeFwd);
        this.isWading = false;
        this.wasInShallow = false;
        this.onWaterRescue?.(this.position, this.normal);
      }
    } else {
      this.deepWaterTimer = Math.max(0, this.deepWaterTimer - delta * 2.5);
    }

    this.ungrounded = this.grounded ? 0 : this.ungrounded + delta;
    const verticalSpeed = this.physics.velocity.dot(this.normal);
    const airborne = !this.grounded && (this.isGliding || verticalSpeed > 1 || this.ungrounded > 0.1 || this.jumpHeight > 0.08);
    this.wasAirborne = airborne;

    // During Lantern Wind-Call or Paper-Boat release (when not sitting or gliding), trigger wave gesture
    const gesturingWave = !this.isGliding && (this.lanternLiftTimer > 0 || this.waveGestureTimer > 0)
      && this.presentation.gesture !== 'sit';
    this.character.update({
      elapsed: this.elapsed,
      dt: delta,
      moving: this.moving,
      airborne,
      verticalSpeed,
      ...this.presentation,
      gesture: gesturingWave ? 'wave' : this.presentation.gesture,
      carrying: gesturingWave ? undefined : this.presentation.carrying,
      gliding: this.isGliding,
      glideBank: this.glideBank,
    });
    const shadow = this.group.userData.shadow as Mesh | undefined;
    if (shadow) {
      shadow.position.y = -this.jumpHeight + 0.012;
      shadow.scale.setScalar(Math.max(0.45, 1 - this.jumpHeight * 0.15));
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
