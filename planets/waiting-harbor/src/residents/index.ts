import { Group, Mesh, OctahedronGeometry, Vector3 } from 'three';
import { NPC_IDS, SEA_RADIUS, type FableFact, type NpcId } from '../chapter/data';
import type { Gesture, Resident, ResidentMode, ResidentsContext, Stance, SurfaceAnchor, World } from '../contracts';
import type { CollisionWorld } from '../physics';
import { createCharacter } from '../character';
import { createToonMaterial } from '../art/toon';
import { advanceOnSphere, sphereOrientation, sphereTangent, turnHeading } from '../sphere';

interface ResidentStoryView {
  facts: Partial<Record<FableFact, boolean>>;
  talked: Partial<Record<NpcId, number>>;
}

interface ResidentMeta {
  story: ResidentStoryView;
  homeForward: Vector3;
  turnToPlayerUntil: number;
}

const tmpDir = new Vector3();
const tmpLook = new Vector3();

/** Compute natural idle stance, periodic daily-loop gesture & mood per harbor resident. */
function dailyRoutine(
  id: NpcId,
  time: number,
  distToPlayer: number,
  story: ResidentStoryView,
): { stance: Stance; gesture: Gesture; mood: number; turnSweep: number } {
  const f = story.facts;
  const sailed = !!f.boat_sailed;
  const ropesDone = !!f.rope_1_untied && !!f.rope_2_untied && !!f.rope_3_untied;

  switch (id) {
    case 'keeper': {
      // Harbor master paces gaze gently between his pocket watch & the tethered sailboat
      const mood = sailed ? 0.85 : f.clock_freed ? 0.5 : 0.15;
      const waveNear = sailed && distToPlayer < 4.2 && Math.sin(time * 0.6) > 0.4;
      return {
        stance: sailed ? 'default' : 'clasp',
        gesture: waveNear ? 'nod' : 'none',
        mood,
        turnSweep: Math.sin(time * 0.34) * 0.24,
      };
    }
    case 'clockmaker': {
      if (f.clock_freed) {
        return {
          stance: 'clasp',
          gesture: distToPlayer < 4.5 && Math.sin(time * 0.7) > 0.35 ? 'wave' : 'none',
          mood: 0.88,
          turnSweep: Math.sin(time * 0.28 + 1.1) * 0.18,
        };
      }
      // Gestures toward the stalled clockwork on a calm cadence
      const phase = time % 11;
      const working = phase < 4.5;
      return {
        stance: working ? 'default' : 'hips',
        gesture: working ? 'work' : 'none',
        mood: 0.12,
        turnSweep: Math.sin(time * 0.25) * 0.14,
      };
    }
    case 'lightkeeper': {
      if (f.beacon_opened) {
        return {
          stance: 'default',
          gesture: distToPlayer < 4.6 && Math.sin(time * 0.65) > 0.45 ? 'nod' : 'none',
          mood: 0.78,
          turnSweep: Math.sin(time * 0.22 + 2.0) * 0.16,
        };
      }
      // Watches the dark sea quietly with arms folded
      return {
        stance: 'fold',
        gesture: 'none',
        mood: 0.05,
        turnSweep: Math.sin(time * 0.19) * 0.12,
      };
    }
    case 'passenger': {
      if (sailed) {
        return {
          stance: 'default',
          gesture: distToPlayer < 5.0 && Math.sin(time * 0.75) > 0.25 ? 'wave' : 'none',
          mood: 0.92,
          turnSweep: Math.sin(time * 0.3 + 0.6) * 0.2,
        };
      }
      return {
        stance: ropesDone ? 'default' : 'clasp',
        gesture: 'none',
        mood: ropesDone ? 0.68 : 0.22,
        turnSweep: Math.sin(time * 0.24 + 3.1) * 0.15,
      };
    }
    case 'boatwright': {
      if (sailed || ropesDone) {
        return {
          stance: 'hips',
          gesture: distToPlayer < 4.4 && Math.sin(time * 0.68) > 0.4 ? 'nod' : 'none',
          mood: 0.85,
          turnSweep: Math.sin(time * 0.26 + 4.0) * 0.18,
        };
      }
      const phase = (time + 3.2) % 10;
      return {
        stance: phase < 5.2 ? 'default' : 'hips',
        gesture: phase < 5.2 ? 'work' : 'none',
        mood: 0.25,
        turnSweep: Math.sin(time * 0.32) * 0.15,
      };
    }
    case 'cat': {
      // Lazy ginger tabby lounging, stretching slowly every ~15s, or grooming paw
      const cycle = time % 16;
      let gesture: Gesture = 'sit';
      if (cycle > 12.2 && cycle < 15.2) gesture = 'lean';
      else if (cycle > 6.5 && cycle < 8.4) gesture = 'work';
      return {
        stance: 'default',
        gesture,
        mood: sailed ? 0.85 : 0.55,
        turnSweep: 0,
      };
    }
  }
}

/** Whether this resident has a fresh / story-relevant reflection worth signaling subtly. */
function wantsAttentionMarker(id: NpcId, story: ResidentStoryView): boolean {
  const count = story.talked[id] ?? 0;
  if (count === 0) return id === 'keeper' || id === 'clockmaker' || id === 'lightkeeper' || id === 'boatwright' || id === 'passenger';
  if (story.facts.boat_sailed && count < 2) return id === 'keeper' || id === 'passenger';
  return false;
}

/** Make a resident turn warmly toward the traveler and play a cheerful gesture (e.g. Lantern Wind-Call). */
export function reactResident(resident: Resident, gesture: Gesture, seconds = 2.8): void {
  const meta = resident.group.userData.residentMeta as ResidentMeta | undefined;
  if (meta) {
    meta.turnToPlayerUntil = performance.now() / 1000 + Math.max(seconds, 2.4);
  }
  resident.perform(gesture, seconds);
}

/** Spawner & expressive daily-loop updater for all six Waiting Harbor residents. */
export function createResidents(world: World): Resident[] {
  const markerGeo = new OctahedronGeometry(0.044, 0);
  const markerMat = createToonMaterial({
    color: '#e8c170',
    alwaysAlive: true,
    emissive: 0.58,
    castShadow: false,
    noOutline: true,
    name: 'NpcMarker',
  });

  return NPC_IDS.map((id: NpcId) => {
    const anchor = world.anchors.npcs[id];
    const character = createCharacter(id);
    const group = new Group();
    group.name = `Resident:${id}`;
    group.add(character.group);

    const markerBaseY = character.height + (id === 'keeper' || id === 'lightkeeper' ? 0.62 : 0.52);
    const marker = new Mesh(markerGeo, markerMat);
    marker.name = `Marker:${id}`;
    marker.position.set(0, markerBaseY, 0);
    marker.visible = false;
    group.add(marker);

    const position = anchor.position.clone();
    const normal = anchor.normal.clone().normalize();
    const forward = sphereTangent(normal, anchor.forward);
    const homeForward = forward.clone();
    const focusPosition = position.clone().addScaledVector(normal, character.height * 0.78);

    const meta: ResidentMeta = {
      story: { facts: {}, talked: {} },
      homeForward,
      turnToPlayerUntil: 0,
    };

    let mode: ResidentMode = 'home';
    let manualGesture: Gesture = 'none';
    let gestureUntil = 0;
    let walkGoal: { target: Vector3; speed: number; onArrive?: () => void } | null = null;
    let speed = 0;

    const sync = () => {
      group.position.copy(position);
      group.quaternion.copy(sphereOrientation(normal, forward));
      group.up.copy(normal);
      focusPosition.copy(position).addScaledVector(normal, character.height * 0.78);
    };
    sync();

    const resident: Resident = {
      id,
      group,
      character,
      position,
      normal,
      forward,
      height: character.height,
      focusPosition,
      talkDistance: id === 'cat' ? 2.5 : 3.0,
      present: true,
      talkEnabled: true,
      marker,
      get mode() { return mode; },
      set mode(next: ResidentMode) { mode = next; },
      drive(pos, norm, fwd, moveSpeed) {
        position.copy(pos);
        normal.copy(norm).normalize();
        forward.copy(sphereTangent(normal, fwd));
        speed = moveSpeed;
        sync();
      },
      walkTo(target, moveSpeed, onArrive) {
        walkGoal = { target: target.clone(), speed: moveSpeed, onArrive };
        mode = 'walk';
      },
      place(a: SurfaceAnchor, nextMode: ResidentMode) {
        position.copy(a.position);
        normal.copy(a.normal).normalize();
        forward.copy(sphereTangent(normal, a.forward));
        homeForward.copy(forward);
        mode = nextMode;
        walkGoal = null;
        speed = 0;
        sync();
      },
      appear() {
        resident.present = true;
        group.visible = true;
      },
      vanish() {
        resident.present = false;
        group.visible = false;
      },
      perform(nextGesture: Gesture, seconds = 2.6) {
        manualGesture = nextGesture;
        gestureUntil = Number.isFinite(seconds) ? performance.now() / 1000 + seconds : Infinity;
      },
    };

    group.userData.residentMeta = meta;
    group.userData.tickResident = (ctx: ResidentsContext) => {
      if (!resident.present) {
        group.visible = false;
        return;
      }
      const distToPlayer = position.distanceTo(ctx.playerPosition);
      group.visible = !ctx.farView || distToPlayer < 26;

      const routine = dailyRoutine(id, ctx.time, distToPlayer, meta.story);
      const nowSec = performance.now() / 1000;

      if (walkGoal) {
        const to = tmpDir.copy(walkGoal.target).sub(position).projectOnPlane(normal);
        const dist = to.length();
        if (dist < 0.18) {
          const cb = walkGoal.onArrive;
          walkGoal = null;
          speed = 0;
          mode = 'home';
          cb?.();
        } else {
          const step = advanceOnSphere(normal, forward, to.normalize(), Math.min(dist, walkGoal.speed * ctx.dt), world.radius);
          normal.copy(step.normal);
          forward.copy(turnHeading(step.forward, step.direction, normal, 1 - Math.exp(-ctx.dt * 10)));
          const r = world.sampleRadius(normal);
          position.copy(normal).multiplyScalar(r);
          speed = walkGoal.speed;
          sync();
        }
      } else if (mode !== 'follow') {
        speed = 0;
      }

      const talking = ctx.talkingId === id;
      const reacting = meta.turnToPlayerUntil > nowSec;
      if (talking || (reacting && mode !== 'follow')) {
        const towardPlayer = tmpDir.copy(ctx.playerPosition).sub(position).projectOnPlane(normal);
        if (towardPlayer.lengthSq() > 0.01) {
          forward.copy(turnHeading(forward, towardPlayer.normalize(), normal, 1 - Math.exp(-ctx.dt * 7.5)));
          sync();
        }
      } else if (!walkGoal && mode !== 'follow' && Math.abs(routine.turnSweep) > 0.001) {
        const desired = tmpDir.copy(meta.homeForward).applyAxisAngle(normal, routine.turnSweep);
        forward.copy(turnHeading(forward, desired, normal, 1 - Math.exp(-ctx.dt * 2.2)));
        sync();
      }

      if (manualGesture !== 'none' && Number.isFinite(gestureUntil) && nowSec > gestureUntil) {
        manualGesture = 'none';
      }

      const showMarker = !ctx.farView && !talking && ctx.talkingId !== id && distToPlayer < 13 && wantsAttentionMarker(id, meta.story);
      marker.visible = showMarker;
      if (showMarker) {
        marker.position.y = markerBaseY + Math.sin(ctx.time * 2.8 + position.x) * 0.045;
        marker.rotation.y = ctx.time * 1.25;
        const pulse = 0.88 + 0.14 * Math.sin(ctx.time * 3.2);
        marker.scale.setScalar(pulse);
      }

      const followingCat = id === 'cat' && mode === 'follow';
      const defaultGesture: Gesture = followingCat
        ? (speed > 0.16 ? 'none' : 'sit')
        : routine.gesture;
      const activeGesture: Gesture = manualGesture !== 'none' ? manualGesture : defaultGesture;
      const lookAt = distToPlayer < 6.4
        ? tmpLook.copy(ctx.playerPosition).addScaledVector(normal, id === 'cat' ? 0.65 : 0.96)
        : null;

      character.update({
        elapsed: ctx.time,
        dt: ctx.dt,
        moving: followingCat ? speed / 2.1 : speed / 2.4,
        airborne: false,
        verticalSpeed: 0,
        talking: talking && ctx.speaking,
        gesture: activeGesture,
        stance: talking ? 'default' : routine.stance,
        mood: followingCat ? 0.9 : routine.mood,
        lookAt,
      });
    };

    return resident;
  });
}

/** Keep resident idle routines, moods & markers synced with the unfolding fable. */
export function syncResidentsStory(
  list: readonly Resident[],
  facts: Partial<Record<FableFact, boolean>>,
  talked: Partial<Record<NpcId, number>>,
): void {
  for (const resident of list) {
    const meta = resident.group.userData.residentMeta as ResidentMeta | undefined;
    if (!meta) continue;
    meta.story.facts = { ...facts };
    meta.story.talked = { ...talked };
  }
}

export function updateResidents(list: Resident[], ctx: ResidentsContext): void {
  for (const resident of list) {
    const fn = resident.group.userData.tickResident as ((c: ResidentsContext) => void) | undefined;
    fn?.(ctx);
  }
}

interface TrailCrumb {
  pos: Vector3;
  normal: Vector3;
  forward: Vector3;
}

const catProbeOrigin = new Vector3();
const catToTarget = new Vector3();
const catDesired = new Vector3();
const catSide = new Vector3();
const catPos = new Vector3();
const catNormal = new Vector3();
const catForward = new Vector3();

/** Footprint-trail companion follower for Harbor Cat 「潮汐」:
 * Zero pathfinding needed; glides smoothly across piers, stairs, archway & grass slopes,
 * trots briskly behind the traveler, and curls up neatly whenever the traveler stops or sits on the bench. */
export class CatCompanionController {
  private readonly trail: TrailCrumb[] = [];
  private active = false;
  private smoothSpeed = 0;

  constructor(
    private readonly cat: Resident | undefined,
    private readonly world: World,
    private readonly collision: CollisionWorld,
  ) {}

  get following(): boolean {
    return this.active;
  }

  get resident(): Resident | undefined {
    return this.cat;
  }

  /** Enable or disable cat companion follow mode. Returns true when transitioning into following. */
  setFollowing(
    next: boolean,
    playerPos?: Vector3,
    playerNormal?: Vector3,
    playerForward?: Vector3,
    playHop = true,
  ): boolean {
    if (!this.cat) return false;
    const newlyActivated = next && !this.active;
    this.active = next;
    if (next) {
      this.cat.mode = 'follow';
      if (playHop) this.cat.perform('cheer', 0.95);
      if (playerPos && playerNormal && playerForward && this.trail.length === 0) {
        this.seedTrail(playerPos, playerNormal, playerForward);
      }
    } else {
      this.cat.mode = 'home';
      this.smoothSpeed = 0;
      this.cat.drive(this.cat.position, this.cat.normal, this.cat.forward, 0);
    }
    return newlyActivated;
  }

  /** Return 「潮汐」 cleanly to its authored harbor home perch (used on fresh restart). */
  resetHome(): void {
    this.active = false;
    this.smoothSpeed = 0;
    this.trail.length = 0;
    if (this.cat) {
      this.cat.place(this.world.anchors.npcs.cat, 'home');
    }
  }

  /** Keep 「潮汐」 smoothly near the traveler after district fast-travel, teleport, or wave rescue. */
  teleportNear(playerPos: Vector3, playerNormal: Vector3, playerForward: Vector3): void {
    if (!this.cat || !this.active) return;
    this.trail.length = 0;
    this.seedTrail(playerPos, playerNormal, playerForward);

    catSide.crossVectors(playerNormal, playerForward).normalize();
    catDesired
      .copy(playerPos)
      .addScaledVector(playerForward, -1.15)
      .addScaledVector(catSide, 0.45);
    const n = catDesired.clone().normalize();
    const r = this.sampleWalkableRadius(n, playerPos.length());
    catPos.copy(n).multiplyScalar(r);
    this.smoothSpeed = 0;
    this.cat.drive(catPos, n, playerForward, 0);
  }

  update(
    dt: number,
    playerPos: Vector3,
    playerNormal: Vector3,
    playerForward: Vector3,
    playerGrounded: boolean,
    playerSeated: boolean,
  ): void {
    if (!this.cat || !this.active) return;

    // Record safe player footprints so the cat effortlessly follows over piers, stairs & terraces
    const pr = playerPos.length();
    if (pr > SEA_RADIUS - 0.36 && (playerGrounded || this.trail.length === 0)) {
      const last = this.trail[this.trail.length - 1];
      if (!last || last.pos.distanceToSquared(playerPos) >= 0.24 * 0.24) {
        this.trail.push({
          pos: playerPos.clone(),
          normal: playerNormal.clone().normalize(),
          forward: sphereTangent(playerNormal, playerForward),
        });
        if (this.trail.length > 48) this.trail.shift();
      }
    }

    // Choose cozy resting target beside the bench when seated, or ~1.18u along the footprint trail
    if (playerSeated) {
      catSide.crossVectors(playerNormal, playerForward).normalize();
      catDesired
        .copy(playerPos)
        .addScaledVector(catSide, 0.88)
        .addScaledVector(playerForward, 0.32);
    } else {
      this.resolveTrailTarget(playerPos, playerNormal, playerForward, 1.18, catDesired);
    }

    const dist = this.cat.position.distanceTo(catDesired);

    // Failsafe catch-up if player dropped off a steep terrace or got far ahead
    if (dist > 11.5) {
      this.teleportNear(playerPos, playerNormal, playerForward);
      this.cat.perform('cheer', 0.7);
      return;
    }

    const stopRadius = playerSeated ? 0.26 : 0.44;
    if (dist <= stopRadius) {
      this.smoothSpeed += (0 - this.smoothSpeed) * (1 - Math.exp(-dt * 12));
      if (this.smoothSpeed < 0.04) this.smoothSpeed = 0;

      // Gently turn toward the traveler (or outward to view the sea when seated on bench)
      if (playerSeated) {
        catForward.copy(turnHeading(this.cat.forward, playerForward, this.cat.normal, 1 - Math.exp(-dt * 5)));
      } else {
        catToTarget.copy(playerPos).sub(this.cat.position).projectOnPlane(this.cat.normal);
        if (catToTarget.lengthSq() > 0.04) {
          catForward.copy(turnHeading(this.cat.forward, catToTarget.normalize(), this.cat.normal, 1 - Math.exp(-dt * 5.5)));
        } else {
          catForward.copy(this.cat.forward);
        }
      }
      this.cat.drive(this.cat.position, this.cat.normal, catForward, this.smoothSpeed);
      return;
    }

    catToTarget.copy(catDesired).sub(this.cat.position).projectOnPlane(this.cat.normal);
    if (catToTarget.lengthSq() < 1e-6) return;
    catToTarget.normalize();

    const targetSpeed = Math.min(5.2, Math.max(1.25, (dist - stopRadius * 0.5) * 2.55));
    this.smoothSpeed += (targetSpeed - this.smoothSpeed) * (1 - Math.exp(-dt * 9.5));

    const moveDist = Math.min(dist - stopRadius * 0.45, this.smoothSpeed * dt);
    const step = advanceOnSphere(this.cat.normal, this.cat.forward, catToTarget, Math.max(0, moveDist), this.world.radius);
    catNormal.copy(step.normal);
    catForward.copy(turnHeading(step.forward, step.direction, catNormal, 1 - Math.exp(-dt * 12)));

    const currentR = this.cat.position.length();
    const targetR = this.sampleWalkableRadius(catNormal, currentR);
    const blendedR = currentR + (targetR - currentR) * (1 - Math.exp(-dt * 16));
    catPos.copy(catNormal).multiplyScalar(blendedR);
    this.cat.drive(catPos, catNormal, catForward, this.smoothSpeed);
  }

  private seedTrail(playerPos: Vector3, playerNormal: Vector3, playerForward: Vector3): void {
    this.trail.push({
      pos: playerPos.clone(),
      normal: playerNormal.clone().normalize(),
      forward: sphereTangent(playerNormal, playerForward),
    });
  }

  private resolveTrailTarget(
    playerPos: Vector3,
    playerNormal: Vector3,
    playerForward: Vector3,
    lagDist: number,
    out: Vector3,
  ): void {
    if (this.trail.length >= 2) {
      let accum = 0;
      for (let i = this.trail.length - 1; i > 0; i--) {
        const a = this.trail[i].pos;
        const b = this.trail[i - 1].pos;
        const seg = a.distanceTo(b);
        if (accum + seg >= lagDist) {
          const t = seg > 1e-4 ? (lagDist - accum) / seg : 0;
          out.lerpVectors(a, b, t);
          return;
        }
        accum += seg;
      }
      const oldest = this.trail[0];
      out.copy(oldest.pos);
      if (out.distanceTo(playerPos) >= lagDist * 0.75) return;
    }

    // Fallback when trail is very short: stand nicely behind-right of traveler
    catSide.crossVectors(playerNormal, playerForward).normalize();
    out.copy(playerPos).addScaledVector(playerForward, -lagDist).addScaledVector(catSide, 0.32);
  }

  private sampleWalkableRadius(normal: Vector3, hintR: number): number {
    // Probe downward from just 0.82u above hint height so archway/pavilion roofs overhead are never hit
    catProbeOrigin.copy(normal).multiplyScalar(hintR + 0.82);
    const hit = this.collision.supportAt(catProbeOrigin, normal, 2.05);
    if (hit && hit.normal.dot(normal) > 0.65) {
      const hr = hit.point.length();
      if (hr > SEA_RADIUS - 0.38) return hr;
    }
    const groundR = this.world.sampleRadius(normal);
    return Math.max(groundR, SEA_RADIUS - 0.32);
  }
}
