import './style.css';
import { Color, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import {
  dir, DISTRICTS, PLANET_RADIUS, SEA_RADIUS,
  type DistrictId, type FableFact, type InteractId, type NpcId,
} from './chapter/data';
import type { PointLightSpec } from './contracts';
import {
  getInteractLabel, getResidentDialogue, getRopeKeeperReaction, getWindCallReaction, RESIDENT_PROFILES,
} from './chapter/dialogues';
import { CollectiblesController } from './chapter/collectibles';
import { getDistrictClue, resolveDistrict, StoryController } from './chapter/story';
import { createWorld } from './world';
import { HARBOR_PALETTE } from './world/palette';
import { loadPeople } from './character/people';
import { getLanternWorldPosition, setSkinView } from './character';
import { Player } from './player';
import { FollowCamera } from './camera';
import { globeQuaternion, OverviewCamera, OVERVIEW_DISTANCE } from './overview/camera';
import { nearestStand, placeArrival, type StandProbe } from './overview/places';
import { CinematicCamera } from './cinematic';
import {
  CatCompanionController, createResidents, reactResident, syncResidentsStory, updateResidents,
} from './residents';
import { createEnvironmentFx } from './fx';
import { createPlanetSky } from './sky';
import { createPlanetLighting } from './lighting';
import { createPlanetShadows } from './shadows';
import { createInkRenderer } from './render';
import { AdaptiveQuality } from './performance';
import { revivalUniforms } from './art/revival';
import { syncPointLights, toonShared } from './art/toon';
import { GameUI, type GuideTarget } from './ui';
import { downloadPhotoPostcard } from './ui/postcard';
import { GameSound } from './audio';
import { advanceOnSphere, sphereTangent } from './sphere';

const TITLE_FRAMING_NORMAL = dir(8, -8);
const FINALE_DURATION_SECONDS = 11;

const ui = new GameUI(document.querySelector<HTMLElement>('#ui')!);
const sound = new GameSound();

async function boot() {
  ui.setLoadingProgress(15, '唤醒小星球……');
  await loadPeople();

  const scene = new Scene();
  scene.background = new Color(HARBOR_PALETTE.skyZenith);
  const renderer = new WebGLRenderer({
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
  });
  const lowMemory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const maximumDPR = Math.min(devicePixelRatio, lowMemory && lowMemory <= 4 ? 1.15 : 1.5);
  renderer.setPixelRatio(maximumDPR);
  renderer.setSize(innerWidth, innerHeight);
  renderer.outputColorSpace = 'srgb';
  const worldEl = document.querySelector<HTMLElement>('#world')!;
  worldEl.replaceChildren(renderer.domElement);

  const camera = new PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 200);
  scene.add(new HemisphereLight('#b8d6e6', '#22324c', 1.6));
  const sunlight = new DirectionalLight('#f5dfb8', 1.85);
  sunlight.position.copy(toonShared.uLightPosition.value);
  scene.add(sunlight);

  revivalUniforms.uForceAlive.value = 1;
  revivalUniforms.uGlobalLife.value = 1;

  ui.setLoadingProgress(40, '点亮港湾灯火……');
  const world = await createWorld();
  const sky = createPlanetSky();
  const fx = await createEnvironmentFx(world);
  scene.add(world.group, world.dynamicGroup, sky.mesh, fx.group);
  world.group.updateMatrixWorld(true);

  const player = new Player(world, world.anchors.spawn.normal.clone());
  const placeAtSpawn = () => {
    const pos = world.anchors.spawn.position.clone().addScaledVector(world.anchors.spawn.normal, 0.04);
    player.restorePose(pos, world.anchors.spawn.forward);
  };
  placeAtSpawn();
  scene.add(player.group);

  const standProbe: StandProbe = {
    collision: player.physics.collision,
    sampleRadius: n => world.sampleRadius(n),
    isWater: p => world.isWater(p),
  };

  const residents = createResidents(world);
  for (const r of residents) scene.add(r.group);

  const catCompanion = new CatCompanionController(
    residents.find(r => r.id === 'cat'),
    world,
    player.physics.collision,
  );

  // Ground all 5 hidden folded-paper-boat memory collectibles cleanly on terrain or terrace stone
  const collectibles = new CollectiblesController();
  const sampleTicketSurfaceRadius = (normal: Vector3): number => {
    const baseR = world.sampleRadius(normal);
    const probeOrigin = normal.clone().multiplyScalar(baseR + 1.6);
    const hit = player.physics.collision.supportAt(probeOrigin, normal, 2.2);
    if (hit && hit.normal.dot(normal) > 0.72) {
      const hr = hit.point.length();
      if (hr >= baseR - 0.1 && hr <= baseR + 1.15) return Math.max(baseR, hr);
    }
    return baseR;
  };
  fx.setTickets?.(collectibles.buildSpots(sampleTicketSurfaceRadius, 0.08));

  const follow = new FollowCamera(camera);
  follow.reset(player, world);
  const overview = new OverviewCamera();
  const titleOrbitDistance = () => {
    const aspectScale = Math.max(1, 0.95 / Math.max(0.45, innerWidth / innerHeight));
    return Math.min(OVERVIEW_DISTANCE.max, 73.5 * Math.min(1.04, aspectScale));
  };
  overview.aim(TITLE_FRAMING_NORMAL, new Vector3(0, 1, 0), titleOrbitDistance());
  const cinematic = new CinematicCamera();

  const story = new StoryController(world.handles);
  syncResidentsStory(residents, story.state.facts, story.state.talked);
  ui.setSavedJourneyAvailable(story.hasSavedJourney || collectibles.collectedCount > 0);
  sound.setStoryLayers(story.state.facts.clock_freed, story.state.facts.beacon_opened, story.state.facts.boat_sailed);
  if (story.state.facts.boat_sailed) {
    sky.setFinale?.(1);
  }

  ui.setLoadingProgress(75, '调校海风与潮汐……');
  const shadows = createPlanetShadows(renderer, scene, sunlight);
  const lighting = createPlanetLighting(scene, sunlight);
  lighting.reset(player.position, player.normal, player.forward);
  const ink = await createInkRenderer(renderer, scene, camera);
  const quality = new AdaptiveQuality(maximumDPR, maximumDPR);

  let phase: 'title' | 'arrival' | 'playing' = 'title';
  let inOverview = false;
  let seated = false;
  let revealActive = false;
  let revealDonePending = false;
  let talkingId: NpcId | undefined;
  let currentDistrict: DistrictId = resolveDistrict(player.normal, world.anchors);
  let inNorthShrine = (Math.asin(Math.max(-1, Math.min(1, player.normal.y))) * 180) / Math.PI > 52.0;
  let twilight = 0.85;
  let dayManualOverride = false;
  let moodOverride: number | null = null;
  let activeMoodLevel = 0;
  let elapsed = 0;
  let fps = 60;
  let lastWindCallTime = -10;
  let lastBoatLaunchTime = -10;
  let windCallSeq = 0;
  let boatsReleased = 0;
  let nearWaterForBoat = false;
  let waterProbeTimer = 0;

  // Finale voyage state
  let finaleRunning = false;
  let finaleElapsed = 0;
  let finalePendingTimer = -1;

  // Scratch vectors & preallocated combined point-light array (world lights + live paper boat lights)
  const lanternWorldPos = new Vector3();
  const worldUp = new Vector3(0, 1, 0);
  const combinedPointLights: PointLightSpec[] = [];

  const computeStoryMood = (): number => {
    const f = story.state.facts;
    if (f.boat_sailed) return 3;
    if (f.beacon_opened) return 2;
    if (f.clock_freed) return 1;
    return 0;
  };

  const syncAtmosphereMood = (instant = false) => {
    const level = Math.min(3, Math.max(0, moodOverride ?? computeStoryMood()));
    activeMoodLevel = Number.isInteger(level) ? level : Number(level.toFixed(2));
    sky.setMood(level, instant);
    if (level >= 3) {
      sky.setFinale(1);
    } else if (!finaleRunning && !story.state.facts.boat_sailed) {
      sky.setFinale(level >= 2 ? 0.25 : 0);
    }
    if (!dayManualOverride) {
      const m1 = Math.min(1, Math.max(0, level));
      const m2 = Math.min(1, Math.max(0, level - 1));
      const m3 = Math.min(1, Math.max(0, level - 2));
      // Keep iconic twilight golden-warm-vs-deep-indigo contrast crisp at every mood step:
      // Mood 0: gentle misty twilight; Mood 1: golden bloom; Mood 2: luminous turquoise; Mood 3: radiant starlit sky
      twilight = 0.88 - m1 * 0.06 - m2 * 0.08 + m3 * 0.04;
      toonShared.uDusk.value = twilight;
      toonShared.uNight.value = 0.22 - m1 * 0.08 - m2 * 0.08 - m3 * 0.02;
      world.setTime?.(0.84 + m1 * 0.08 + m2 * 0.08);
    }
  };
  syncAtmosphereMood(true);

  // Input state
  const keys = new Set<string>();
  let jumpQueued = false;
  let dragging = false;
  let titleUserDragged = false;
  let lastX = 0;
  let lastY = 0;

  const districtNameOf = (id: DistrictId) => DISTRICTS.find(d => d.id === id)?.name ?? id;

  const syncDistrictHud = () => {
    const clue = getDistrictClue(currentDistrict, story.state, player.normal);
    const label = inNorthShrine ? '北极观星台' : districtNameOf(currentDistrict);
    ui.setDistrictClue(label, clue);
    ui.syncProgress(story.state, collectibles.collectedCount, collectibles.totalCount);
  };
  syncDistrictHud();

  // Bulletproof water joy: shallow wade ripples + fail-safe deep-water wave rescue + paper-wing glider cues
  player.onWadeRipple = (pos, norm, withSplashSound) => {
    fx.emitRipple?.(pos, norm);
    if (withSplashSound) sound.cue('splash', pos);
  };
  player.onWaterRescue = (pos, norm) => {
    sound.cue('rescue', pos);
    fx.burst(pos, norm, '#a6e4f2');
    fx.emitRipple?.(pos, norm);
    ui.showToast('潮水轻轻把你送回了岸边', 3.4);
    follow.reset(player, world);
    catCompanion.teleportNear(player.position, player.normal, player.forward);
  };
  player.onGlideStart = (pos, norm) => {
    sound.cue('glide', pos);
    fx.burst(pos, norm, '#fff1c4');
    if (player.glideCount === 1) {
      ui.showToast('展开滑翔纸翼，乘着晚风掠过屋檐与海湾', 3.8);
    }
  };

  /** Locate the nearest open water surface ahead of (or close around) the traveler for releasing a paper boat. */
  const findNearbyWaterSpot = (
    maxDist = 5.6,
  ): { position: Vector3; normal: Vector3; forward: Vector3; dist: number } | null => {
    const baseN = player.normal.clone().normalize();
    const baseFwd = sphereTangent(baseN, player.forward);
    const right = new Vector3().crossVectors(baseN, baseFwd).normalize();

    const probeDir = (angle: number) =>
      baseFwd.clone().multiplyScalar(Math.cos(angle)).addScaledVector(right, Math.sin(angle)).normalize();

    let best: { normal: Vector3; dir: Vector3; dist: number; score: number } | null = null;

    // 1) Prioritize open unobstructed cove water right ahead of where the traveler is facing
    const forwardAngles = [0, 0.28, -0.28, 0.58, -0.58, 0.92, -0.92];
    const distSteps = [2.3, 3.1, 4.0, 4.9, maxDist];
    for (const ang of forwardAngles) {
      const dVec = probeDir(ang);
      for (const dist of distSteps) {
        if (dist > maxDist + 0.05) continue;
        const step = advanceOnSphere(baseN, dVec, dVec, dist, SEA_RADIUS);
        const h = world.sampleRadius(step.normal);
        if (h < SEA_RADIUS - 0.10) {
          // Prefer deeper open cove water directly in front so boats float clear of pier decking
          const depthBonus = Math.min(0.95, (SEA_RADIUS - h) * 0.75);
          const score = dist + Math.abs(ang) * 1.15 - depthBonus;
          if (!best || score < best.score) {
            best = { normal: step.normal, dir: step.forward, dist, score };
          }
          if (SEA_RADIUS - h > 0.24) break;
        }
      }
    }

    // 2) Fallback: check full 360° shore ring within maxDist (including gentle shallow pools)
    if (!best) {
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2;
        const dVec = probeDir(ang);
        for (const dist of [2.1, 3.2, 4.4, maxDist]) {
          const step = advanceOnSphere(baseN, dVec, dVec, dist, SEA_RADIUS);
          const h = world.sampleRadius(step.normal);
          if (h < SEA_RADIUS - 0.05) {
            const depthBonus = Math.min(0.65, (SEA_RADIUS - h) * 0.55);
            const score = dist + 1.5 - depthBonus;
            if (!best || score < best.score) {
              best = { normal: step.normal, dir: step.forward, dist, score };
            }
            break;
          }
        }
      }
    }

    if (!best) return null;

    // Refine outward drift direction toward deeper water so the paper boat sails gracefully into the bay
    const spotN = best.normal;
    let driftFwd = sphereTangent(spotN, best.dir);
    const spotRight = new Vector3().crossVectors(spotN, driftFwd).normalize();
    let bestDepth = SEA_RADIUS - world.sampleRadius(advanceOnSphere(spotN, driftFwd, driftFwd, 1.35, SEA_RADIUS).normal);
    for (const a of [0.45, -0.45, 0.95, -0.95]) {
      const cand = driftFwd.clone().multiplyScalar(Math.cos(a)).addScaledVector(spotRight, Math.sin(a)).normalize();
      const depth = SEA_RADIUS - world.sampleRadius(advanceOnSphere(spotN, cand, cand, 1.35, SEA_RADIUS).normal);
      if (depth > bestDepth + 0.08) {
        bestDepth = depth;
        driftFwd = cand;
      }
    }

    return {
      position: spotN.clone().multiplyScalar(SEA_RADIUS + 0.04),
      normal: spotN,
      forward: sphereTangent(spotN, driftFwd),
      dist: best.dist,
    };
  };

  const releasePaperBoat = (allowFallback = false, bypassCooldown = false): boolean => {
    sound.unlock();
    if (!allowFallback && (
      phase !== 'playing' || inOverview || ui.photoMode || ui.dialogueOpen
      || ui.postcardOpen || finaleRunning || revealActive
    )) {
      return false;
    }
    if (!bypassCooldown && elapsed - lastBoatLaunchTime < 0.35) return false;

    let spot = findNearbyWaterSpot(5.8);
    if (!spot && allowFallback) {
      const fallbackN = dir(-6.5, -9.8);
      const towardBay = sphereTangent(fallbackN, dir(-15.5, -18.5).sub(fallbackN));
      spot = {
        position: fallbackN.clone().multiplyScalar(SEA_RADIUS + 0.04),
        normal: fallbackN,
        forward: towardBay,
        dist: 0,
      };
    }
    if (!spot) {
      ui.showToast('靠近港湾水边或浅滩，就能放出一只小纸船', 3.0);
      return false;
    }

    lastBoatLaunchTime = elapsed;
    const ok = fx.launchPaperBoat?.(spot.position, spot.normal, spot.forward) ?? false;
    if (!ok) return false;
    boatsReleased += 1;
    player.performWave(0.72);
    ui.pulseBoatBtn();
    fx.burst(spot.position, spot.normal, '#ffe8a8');
    sound.cue('boat', spot.position);
    ui.showToast('放出一只小纸船，顺着晚风漂向港湾', 3.6);
    return true;
  };

  const captureCanvasSnapshot = (): string => {
    // Render one fresh frame synchronously before reading pixels (`preserveDrawingBuffer` is false)
    ink.render(0);
    return renderer.domElement.toDataURL('image/png');
  };

  const endRevealCutscene = () => {
    revealDonePending = false;
    if (!revealActive) return;
    revealActive = false;
    cinematic.release();
    ui.setBanner(null);
    follow.reset(player, world);
  };

  const playClockRevealCutscene = () => {
    standUpFromBench();
    endRevealCutscene();
    const u = dir(36.0, 6.0);
    const south = sphereTangent(u, dir(26.0, 6.0).sub(u));
    const east = new Vector3().crossVectors(south, u).normalize();
    const base = u.clone().multiplyScalar(world.sampleRadius(u));

    const eye1 = base.clone().addScaledVector(south, 4.9).addScaledVector(east, 1.35).addScaledVector(u, 1.45);
    const look1 = base.clone().addScaledVector(u, 3.8);

    const eye2 = base.clone().addScaledVector(south, 5.7).addScaledVector(east, -0.85).addScaledVector(u, 2.55);
    const look2 = base.clone().addScaledVector(u, 4.25);

    revealActive = true;
    revealDonePending = false;
    cinematic.play(
      camera,
      [
        { direction: eye1.clone().normalize(), radius: eye1.length(), look: look1, up: u.clone() },
        { direction: eye2.clone().normalize(), radius: eye2.length(), look: look2, up: u.clone() },
      ],
      [0.85, 0.95],
      () => { revealDonePending = true; },
    );
    ui.setBanner('天文钟齿轮咬合，山顶风标迎风转动', '跳过 (Esc)', endRevealCutscene);
  };

  const playLighthouseRevealCutscene = () => {
    standUpFromBench();
    endRevealCutscene();
    const u = dir(5.0, -28.0);
    const towardBay = sphereTangent(u, dir(-6.0, -14.0).sub(u));
    const side = new Vector3().crossVectors(u, towardBay).normalize();
    const base = u.clone().multiplyScalar(world.sampleRadius(u));

    const eye1 = base.clone().addScaledVector(towardBay, 4.6).addScaledVector(side, 1.65).addScaledVector(u, 2.25);
    const look1 = base.clone().addScaledVector(u, 4.35);

    const eye2 = base.clone().addScaledVector(towardBay, 6.8).addScaledVector(side, 2.55).addScaledVector(u, 3.35);
    const look2 = base.clone().addScaledVector(towardBay, 2.1).addScaledVector(u, 3.75);

    revealActive = true;
    revealDonePending = false;
    cinematic.play(
      camera,
      [
        { direction: eye1.clone().normalize(), radius: eye1.length(), look: look1, up: u.clone() },
        { direction: eye2.clone().normalize(), radius: eye2.length(), look: look2, up: u.clone() },
      ],
      [0.85, 0.95],
      () => { revealDonePending = true; },
    );
    ui.setBanner('灯塔百叶敞开，暖金光柱缓缓掠过海湾', '跳过 (Esc)', endRevealCutscene);
  };

  const standUpFromBench = () => {
    if (!seated) return;
    seated = false;
    player.presentation.gesture = undefined;
    cinematic.release();
    ui.setBanner(null);
    follow.reset(player, world);
  };

  const sitOnBluffBench = () => {
    endRevealCutscene();
    const anchor = world.anchors.interacts.bench_wait;
    if (!anchor) return;
    seated = true;
    player.restorePose(anchor.position, anchor.forward);
    player.presentation.gesture = 'sit';
    sound.cue('sit', anchor.position);

    // Frame a serene wide sunset/moonlight view past the seated traveler toward harbor, lighthouse & ringed moon
    const up = anchor.normal.clone().normalize();
    const fwd = sphereTangent(up, anchor.forward);
    const right = new Vector3().crossVectors(up, fwd).normalize();
    const eyePos = anchor.position
      .clone()
      .addScaledVector(fwd, -3.4)
      .addScaledVector(right, 1.35)
      .addScaledVector(up, 1.65);
    const lookTarget = anchor.position
      .clone()
      .addScaledVector(fwd, 5.5)
      .addScaledVector(up, 1.1);

    cinematic.play(
      camera,
      [{ direction: eyePos.clone().normalize(), radius: eyePos.length(), look: lookTarget, up }],
      [1.8],
    );
    ui.setBanner('正在星花岬坡吹晚风 · 移动或按 E 起身', '起身', standUpFromBench);
  };

  const activateCatCompanion = (silentIfAlreadyFollowing: boolean): boolean => {
    const cat = catCompanion.resident;
    if (!cat) return false;
    const newly = catCompanion.setFollowing(true, player.position, player.normal, player.forward, true);
    fx.burst(cat.position, cat.normal, '#ffd478');
    sound.cue('cat_meow', cat.position);
    ui.showNpcReaction('cat', '喵呜～', 3.4, 12.0);
    if (newly && !silentIfAlreadyFollowing) {
      ui.showToast('橘猫潮汐轻快地蹦了一下，摇着尾巴跟上了你。', 3.8);
    }
    return newly;
  };

  const collectPaperTicket = (id: string): boolean => {
    const entry = collectibles.collect(id);
    if (!entry) return false;
    sound.cue('ticket', entry.spot.position);
    fx.collectTicketFx?.(entry.def.id);
    fx.burst(entry.spot.position, entry.spot.normal, '#ffe8a8');
    if (collectibles.allCollected) {
      ui.showToast(`拾风人 · 5/5 集齐！「${entry.def.memory}」`, 5.6);
    } else {
      ui.showToast(`折纸船票 (${collectibles.collectedCount}/${collectibles.totalCount}) · 「${entry.def.memory}」`, 5.0);
    }
    syncDistrictHud();
    return true;
  };

  const nextTiedRopeAnchor = () => {
    const f = story.state.facts;
    if (!f.rope_1_untied) return world.anchors.interacts.rope_1;
    if (!f.rope_2_untied) return world.anchors.interacts.rope_2;
    if (!f.rope_3_untied) return world.anchors.interacts.rope_3;
    return null;
  };

  const resolveWindGuideTarget = (
    preferred?: GuideTarget,
  ): { normal: Vector3 | null; statusNote?: string } => {
    const f = story.state.facts;

    if (preferred === 'clock') {
      if (!f.clock_freed) return { normal: world.anchors.interacts.clock_brake.normal };
      return {
        normal: resolveWindGuideTarget(undefined).normal,
        statusNote: '天文钟已经重新走动了，晚风正引向下一处。',
      };
    }
    if (preferred === 'beacon') {
      if (!f.beacon_opened) return { normal: world.anchors.interacts.lighthouse_shutter.normal };
      return {
        normal: resolveWindGuideTarget(undefined).normal,
        statusNote: '岬角灯塔已经敞开了，晚风正引向下一处。',
      };
    }
    if (preferred === 'ropes') {
      const rope = nextTiedRopeAnchor();
      if (!f.boat_sailed && rope) return { normal: rope.normal };
      return {
        normal: resolveWindGuideTarget(undefined).normal,
        statusNote: '三根缆绳都已松手，帆船已经驶向星海。',
      };
    }
    if (preferred === 'tickets') {
      const ticket = collectibles.nearestUncollected(player.position);
      if (ticket) {
        return {
          normal: ticket.spot.normal,
          statusNote: `晚风正吹向一处散落的折纸船票（已集 ${collectibles.collectedCount}/${collectibles.totalCount}）。`,
        };
      }
      return {
        normal: world.anchors.interacts.bench_wait.normal,
        statusNote: '五只折纸船票都已集齐，晚风在身边轻轻打转。',
      };
    }

    // Canonical default guidance order: clock_brake -> lighthouse_shutter -> next tied rope -> uncollected ticket
    if (!f.clock_freed) return { normal: world.anchors.interacts.clock_brake.normal };
    if (!f.beacon_opened) return { normal: world.anchors.interacts.lighthouse_shutter.normal };
    if (!f.boat_sailed) {
      const rope = nextTiedRopeAnchor();
      if (rope) return { normal: rope.normal };
    }
    const ticket = collectibles.nearestUncollected(player.position);
    if (ticket) return { normal: ticket.spot.normal };
    return { normal: world.anchors.interacts.bench_wait.normal };
  };

  /** 「提灯呼风」Lantern Chime Toy + Organic Wind Guidance + Living World Reactions + Cat Companion Call. */
  const triggerWindCall = (preferred?: GuideTarget, bypassCooldown = false) => {
    sound.unlock();
    if (phase !== 'playing' || inOverview || ui.photoMode || ui.dialogueOpen || ui.postcardOpen || finaleRunning || revealActive) {
      return;
    }
    if (!bypassCooldown && elapsed - lastWindCallTime < 0.42) return;
    lastWindCallTime = elapsed;
    windCallSeq += 1;

    player.performLanternLift(0.88);
    ui.pulseWindCallBtn();

    const lanternPos = getLanternWorldPosition(player.character, lanternWorldPos)
      ?? player.renderPosition.clone().addScaledVector(player.renderNormal, 0.85);

    const resolved = resolveWindGuideTarget(preferred);
    sound.cue('wind_call', lanternPos);

    if (fx.triggerWindCall) {
      fx.triggerWindCall(lanternPos, player.renderNormal, resolved.normal);
    } else {
      fx.burst(lanternPos, player.renderNormal, '#ffe496');
    }

    // Living World Reactions: every resident within 9u turns toward player, waves/nods, and pops a warm bubble
    let catCalled = false;
    for (const r of residents) {
      if (!r.present) continue;
      const dist = r.position.distanceTo(player.position);
      if (dist <= 9.0) {
        const react = getWindCallReaction(r.id, story.state, windCallSeq);
        reactResident(r, react.gesture, 2.9);
        ui.showNpcReaction(r.id, react.text, 3.6, 11.5);
        if (r.id === 'cat' && dist <= 7.0) {
          catCalled = true;
        }
      }
    }

    if (catCalled) {
      const newlyFollowing = activateCatCompanion(!!resolved.statusNote);
      if (resolved.statusNote && !newlyFollowing) {
        ui.showToast(resolved.statusNote, 3.6);
      } else if (resolved.statusNote && newlyFollowing) {
        ui.showToast('橘猫潮汐听见提灯声跟了上来！晚风正替你引路。', 4.0);
      }
    } else if (resolved.statusNote) {
      ui.showToast(resolved.statusNote, 3.6);
    }
  };

  const finishSailboatFinale = () => {
    finaleRunning = false;
    finalePendingTimer = -1;
    story.setSailProgress(1);
    syncAtmosphereMood(false);
    sound.setStoryLayers(story.state.facts.clock_freed, story.state.facts.beacon_opened, true);
    syncResidentsStory(residents, story.state.facts, story.state.talked);
    syncDistrictHud();
    ui.setBanner(null);

    // Capture the luminous departing vista before snapping camera back to the traveler
    const snapshot = captureCanvasSnapshot();
    cinematic.release();
    follow.reset(player, world);
    keys.clear();

    ui.showPostcard({
      snapshotDataUrl: snapshot,
      story: story.state,
      ticketsCollected: collectibles.collectedCount,
      ticketsTotal: collectibles.totalCount,
      onContinue: () => {
        sound.ui('close');
        syncDistrictHud();
      },
    });
  };

  const startSailboatFinale = () => {
    if (finaleRunning) return;
    endRevealCutscene();
    standUpFromBench();
    if (inOverview) setOverview(false);
    if (ui.photoMode) ui.setPhotoMode(false);
    if (ui.dialogueOpen) ui.closeDialogue();

    // Ensure all 3 ropes reflect untied state when triggered via debug hook too
    if (!story.state.facts.rope_1_untied) story.setFact('rope_1_untied', true);
    if (!story.state.facts.rope_2_untied) story.setFact('rope_2_untied', true);
    if (!story.state.facts.rope_3_untied) story.setFact('rope_3_untied', true);
    story.state.facts.boat_sailed = false;

    finaleRunning = true;
    finaleElapsed = 0;
    story.beginSailing();
    story.setSailProgress(0);
    sound.cue('finale_sail');
    sky.setFinale?.(0.45);
    syncDistrictHud();

    // Oblique coastal harbor cinematic: departing sailboat foreground, glowing harbor town,
    // sweeping headland lighthouse golden beam & ringed pale-teal Ocean Moon in the twilight sky.
    const camDir1 = dir(-13.5, 4.5);
    const look1 = dir(-3.8, -21.2).multiplyScalar(PLANET_RADIUS + 1.55);
    const up1 = camDir1.clone();

    const camDir2 = dir(-15.5, -2.5);
    const look2 = dir(-6.8, -26.5).multiplyScalar(PLANET_RADIUS + 1.35);
    const up2 = camDir2.clone();

    cinematic.play(
      camera,
      [
        { direction: camDir1, radius: PLANET_RADIUS + 2.55, look: look1, up: up1 },
        { direction: camDir2, radius: PLANET_RADIUS + 3.45, look: look2, up: up2 },
      ],
      [4.5, FINALE_DURATION_SECONDS - 4.5],
    );
    ui.setBanner('帆船正乘着晚风驶向星海', '跳过镜头 (Esc)', finishSailboatFinale);
  };

  const setOverview = (next: boolean) => {
    if (phase !== 'playing' || ui.dialogueOpen || ui.postcardOpen || finaleRunning || revealActive) return;
    if (next === inOverview) return;
    standUpFromBench();
    if (next && ui.photoMode) ui.setPhotoMode(false);
    inOverview = next;
    sound.ui(inOverview ? 'open' : 'close');
    if (inOverview) {
      // Glide cleanly to upright north-up iconic Waiting Harbor view (`concept-overview.jpg`)
      const targetNormal = player.normal.dot(TITLE_FRAMING_NORMAL) > 0.15
        ? TITLE_FRAMING_NORMAL
        : player.normal;
      const dist = titleOrbitDistance();
      const targetPose = {
        position: targetNormal.clone().multiplyScalar(dist),
        quaternion: globeQuaternion(targetNormal, worldUp),
      };
      overview.fly(camera, () => targetPose, 0.72, () => {
        overview.aim(targetNormal, worldUp, dist);
      });
    } else {
      overview.cancel();
      follow.reset(player, world);
    }
    ui.setOverviewMode(inOverview, currentDistrict, story.state.visitedDistricts);
  };

  const travelToDistrict = (districtId: DistrictId) => {
    const def = DISTRICTS.find(d => d.id === districtId);
    if (!def) return;
    endRevealCutscene();
    standUpFromBench();
    const arrival = placeArrival(standProbe, world.anchors, districtId, world.radius);
    if (arrival) {
      player.restorePose(arrival.position, arrival.forward);
    } else {
      const n = dir(def.lat, def.lon);
      const stand = nearestStand(standProbe, n, world.radius, 2.2);
      if (stand) player.restorePose(stand, sphereTangent(stand.clone().normalize()));
      else player.reset(n);
    }
    catCompanion.teleportNear(player.position, player.normal, player.forward);
    currentDistrict = districtId;
    inNorthShrine = (Math.asin(Math.max(-1, Math.min(1, player.normal.y))) * 180) / Math.PI > 52.0;
    story.markDistrictVisited(districtId);
    inOverview = false;
    overview.cancel();
    ui.setOverviewMode(false);
    follow.reset(player, world);
    follow.arrive(0.75);
    syncDistrictHud();
    sound.ui('open');
  };

  const togglePhotoMode = () => {
    if (phase !== 'playing' || ui.dialogueOpen || ui.postcardOpen || finaleRunning || revealActive) return;
    if (inOverview) setOverview(false);
    const next = !ui.photoMode;
    ui.setPhotoMode(next);
    sound.ui(next ? 'open' : 'close');
  };

  const takePhoto = () => {
    if (!ui.photoMode) return;
    sound.cue('shutter');
    ui.flashPhotoShutter();
    const snapshot = captureCanvasSnapshot();
    const dName = inNorthShrine ? '北极观星台' : districtNameOf(currentDistrict);
    const clue = getDistrictClue(currentDistrict, story.state, player.normal);
    void downloadPhotoPostcard(snapshot, dName, clue);
    ui.showToast(`已保存「等风港 · ${dName}」明信片`, 3.2);
  };

  const findNearestTarget = ():
    | { kind: 'npc'; id: NpcId; label: string }
    | { kind: 'interact'; id: InteractId; label: string }
    | { kind: 'ticket'; id: string; label: string }
    | null => {
    let bestDist = Infinity;
    let best:
      | { kind: 'npc'; id: NpcId; label: string }
      | { kind: 'interact'; id: InteractId; label: string }
      | { kind: 'ticket'; id: string; label: string }
      | null = null;

    // Nearby uncollected paper-boat collectible (manual E within 2.45u; auto-pickup happens at 1.25u)
    const nearTicket = collectibles.findNear(player.position, 2.45);
    if (nearTicket) {
      bestDist = nearTicket.dist - 0.25;
      best = { kind: 'ticket', id: nearTicket.def.id, label: '拾起折纸船票' };
    }

    for (const r of residents) {
      if (!r.present || !r.talkEnabled) continue;
      const d = r.position.distanceTo(player.position);
      if (d >= r.talkDistance) continue;
      // A following cat stays pettable anytime in the open, but never steals `E` from landmarks, ropes, or other NPCs
      const isFollowingCat = r.id === 'cat' && catCompanion.following;
      const alreadyTalked = (story.state.talked[r.id] ?? 0) > 0;
      const score = isFollowingCat ? d + 3.2 : (d < 1.35 && !alreadyTalked ? d - 0.25 : d);
      if (score < bestDist) {
        bestDist = score;
        best = { kind: 'npc', id: r.id, label: RESIDENT_PROFILES[r.id].talkPrompt };
      }
    }

    for (const [id, anchor] of Object.entries(world.anchors.interacts) as [InteractId, typeof world.anchors.spawn][]) {
      const label = getInteractLabel(id, story.state);
      if (!label) continue;
      const d = anchor.position.distanceTo(player.position);
      const reach = id === 'bench_wait' ? 2.5 : 2.75;
      const score = d < 1.55 ? d - 0.45 : d - 0.15;
      if (d < reach && score < bestDist) {
        bestDist = score;
        best = { kind: 'interact', id, label };
      }
    }
    return best;
  };

  const triggerInteract = () => {
    sound.unlock();
    if (ui.postcardOpen) return;
    if (revealActive) {
      endRevealCutscene();
      return;
    }
    if (seated) {
      standUpFromBench();
      sound.ui('close');
      return;
    }
    if (ui.dialogueOpen) {
      sound.ui('click');
      ui.advanceDialogue();
      return;
    }
    if (inOverview || ui.photoMode || finaleRunning) return;

    const target = findNearestTarget();
    if (!target) return;
    player.stopGlide(false);

    if (target.kind === 'ticket') {
      collectPaperTicket(target.id);
      return;
    }

    if (target.kind === 'npc') {
      sound.ui('interact');
      const npc = residents.find(r => r.id === target.id);
      const script = getResidentDialogue(target.id, story.state);
      talkingId = target.id;
      story.markTalked(target.id);
      syncResidentsStory(residents, story.state.facts, story.state.talked);
      const isCat = target.id === 'cat';
      const catWasFollowing = catCompanion.following;
      if (isCat) {
        activateCatCompanion(true);
      }
      if (npc) {
        if (script.gesture) npc.perform(script.gesture, isCat ? 1.4 : 3.2);
        follow.converse(npc.position, npc.normal, npc.height);
      }
      ui.showDialogue(script.speaker, script.lines, () => {
        talkingId = undefined;
        follow.endConversation();
        if (isCat && !catWasFollowing) {
          ui.showToast('橘猫潮汐摇着尾巴跟上了你的脚步。', 3.6);
        }
        syncDistrictHud();
      }, script.role);
      return;
    }

    // World interactables
    const anchor = world.anchors.interacts[target.id];
    switch (target.id) {
      case 'clock_brake': {
        story.setFact('clock_freed', true);
        syncAtmosphereMood(false);
        fx.burst(anchor.position, anchor.normal, '#ffd478');
        sound.cue('clock_freed', anchor.position);
        sound.setStoryLayers(true, story.state.facts.beacon_opened, story.state.facts.boat_sailed);
        const clockmaker = residents.find(r => r.id === 'clockmaker');
        if (clockmaker) {
          reactResident(clockmaker, 'cheer', 3.6);
          ui.showNpcReaction('clockmaker', '它重新走动啦！', 4.2, 14.0);
        }
        ui.showToast('制动杆松开了。停滞许久的齿轮轻轻咬合，天文钟重新向前走了一格。');
        playClockRevealCutscene();
        break;
      }
      case 'lighthouse_shutter': {
        story.setFact('beacon_opened', true);
        syncAtmosphereMood(false);
        fx.burst(anchor.position, anchor.normal, '#ffe496');
        sound.cue('beacon_opened', anchor.position);
        sound.setStoryLayers(story.state.facts.clock_freed, true, story.state.facts.boat_sailed);
        const lightkeeper = residents.find(r => r.id === 'lightkeeper');
        if (lightkeeper) {
          reactResident(lightkeeper, 'nod', 3.6);
          ui.showNpcReaction('lightkeeper', '这束光，照得比想象中还暖。', 4.2, 14.0);
        }
        ui.showToast('百叶窗向两侧敞开，一束暖金灯光漫过防波堤，照亮了远方的海。');
        playLighthouseRevealCutscene();
        break;
      }
      case 'rope_1':
      case 'rope_2':
      case 'rope_3': {
        const factMap: Record<'rope_1' | 'rope_2' | 'rope_3', FableFact> = {
          rope_1: 'rope_1_untied',
          rope_2: 'rope_2_untied',
          rope_3: 'rope_3_untied',
        };
        story.setFact(factMap[target.id], true);
        fx.burst(anchor.position, anchor.normal, '#e8cfa0');
        fx.emitRipple?.(anchor.position, anchor.normal);
        sound.cue('rope_untied', anchor.position);
        const untied = story.untiedRopeCount();

        const keeper = residents.find(r => r.id === 'keeper');
        const reaction = getRopeKeeperReaction(untied);
        if (keeper) {
          reactResident(keeper, reaction.gesture, 3.8);
          ui.showNpcReaction('keeper', reaction.text, untied >= 3 ? 4.8 : 4.0, 18.0);
        }

        if (untied === 1) {
          ui.showToast('第一道缆结滑落水中。船身轻轻晃了一下，像试探着呼吸。');
        } else if (untied === 2) {
          ui.showToast('第二根缆绳松开了，帆布在晚风里鼓起一道柔和的弧。');
        } else if (untied >= 3 && !story.state.facts.boat_sailed) {
          ui.showToast('最后一根缆绳落进潮水。风没有迟到——它一直在等一只松开的手。', 5.2);
          finalePendingTimer = 0.9;
        }
        break;
      }
      case 'bench_wait':
        sitOnBluffBench();
        return;
    }
    syncResidentsStory(residents, story.state.facts, story.state.talked);
    syncDistrictHud();
  };

  ui.onStart = (fresh: boolean) => {
    sound.unlock();
    sound.ui('open');
    if (fresh) {
      story.reset();
      collectibles.reset();
      fx.setTickets?.(collectibles.spots);
      catCompanion.resetHome();
      sound.resetProgress();
      moodOverride = null;
      dayManualOverride = false;
      syncAtmosphereMood(true);
      ui.clearNpcReactions();
      placeAtSpawn();
      syncResidentsStory(residents, story.state.facts, story.state.talked);
      currentDistrict = resolveDistrict(player.normal, world.anchors);
      inNorthShrine = (Math.asin(Math.max(-1, Math.min(1, player.normal.y))) * 180) / Math.PI > 52.0;
      syncDistrictHud();
    } else {
      sound.setStoryLayers(story.state.facts.clock_freed, story.state.facts.beacon_opened, story.state.facts.boat_sailed);
    }
    phase = 'playing';
    inOverview = false;
    overview.cancel();
    follow.reset(player, world);
    follow.arrive(0.72);
    if (!story.state.facts.boat_sailed) {
      ui.showToast('等风港的帆船系着三道缆绳——按 R 摇响提灯，让晚风替你引路。', 5.2);
    } else if (!collectibles.allCollected) {
      ui.showToast('晚风正轻——按 R 摇响提灯，去找找散落在星球上的折纸船票吧。', 4.8);
    }
  };
  ui.onToggleOverview = () => setOverview(!inOverview);
  ui.onTravelDistrict = travelToDistrict;
  ui.onTogglePhotoMode = togglePhotoMode;
  ui.onTakePhoto = takePhoto;
  ui.onInteractClick = triggerInteract;
  ui.onWindCall = () => triggerWindCall();
  ui.onReleasePaperBoat = () => { releasePaperBoat(false); };
  ui.onGuideClick = target => triggerWindCall(target);
  ui.onToggleSound = () => {
    sound.setEnabled(!sound.isEnabled);
    ui.setSoundEnabled(sound.isEnabled);
    if (sound.isEnabled) sound.ui('click');
  };

  addEventListener('keydown', e => {
    const code = e.code;
    const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
    const typingInField = activeTag === 'INPUT' || activeTag === 'TEXTAREA';

    if (ui.postcardOpen) {
      if (code === 'Escape') {
        if (typingInField) (document.activeElement as HTMLElement).blur();
        else ui.closePostcard();
      }
      return;
    }
    if (typingInField) return;

    keys.add(code);
    if (code === 'Space' && !e.repeat) jumpQueued = true;
    sound.unlock();

    if (finaleRunning && (code === 'Escape' || code === 'Space')) {
      e.preventDefault();
      finishSailboatFinale();
      return;
    }
    if (revealActive && (
      code === 'Escape' || code === 'Space' || code === 'KeyW' || code === 'KeyA'
      || code === 'KeyS' || code === 'KeyD' || code === 'ArrowUp' || code === 'ArrowDown'
      || code === 'ArrowLeft' || code === 'ArrowRight'
    )) {
      endRevealCutscene();
      if (code === 'Escape') return;
    }
    if (ui.photoMode) {
      if (code === 'KeyF' || code === 'Escape') togglePhotoMode();
      else if (code === 'Space' || code === 'Enter') {
        e.preventDefault();
        takePhoto();
      }
      return;
    }
    if (phase === 'playing') {
      if (code === 'KeyE' || (ui.dialogueOpen && (code === 'Space' || code === 'Enter'))) {
        e.preventDefault();
        triggerInteract();
      } else if (code === 'KeyR') {
        e.preventDefault();
        triggerWindCall();
      } else if (code === 'KeyG') {
        e.preventDefault();
        releasePaperBoat(false);
      } else if (code === 'KeyM') {
        setOverview(!inOverview);
      } else if (code === 'KeyF') {
        togglePhotoMode();
      } else if (code === 'Escape') {
        if (ui.dialogueOpen) ui.closeDialogue();
        else if (inOverview) setOverview(false);
        else if (seated) standUpFromBench();
      }
    }
  });
  addEventListener('keyup', e => keys.delete(e.code));

  const dom = renderer.domElement;
  dom.addEventListener('pointerdown', e => {
    sound.unlock();
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
  });
  addEventListener('pointerup', () => { dragging = false; });
  addEventListener('pointermove', e => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    if (inOverview || phase === 'title') {
      if (phase === 'title') titleUserDragged = true;
      overview.drag(dx, dy, innerHeight);
    } else if (!cinematic.active) follow.orbit(dx, dy);
  });
  dom.addEventListener('wheel', e => {
    if (inOverview || phase === 'title') overview.zoom(Math.exp(e.deltaY * 0.001));
    else if (!cinematic.active) follow.zoom(e.deltaY);
  }, { passive: true });

  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    ink.resize(innerWidth, innerHeight);
  });

  // Clean Dev & QA hooks (`scripts/shot.mjs` & automated checks)
  (window as unknown as { __debug?: Record<string, unknown> }).__debug = {
    camera,
    world,
    player,
    follow,
    overview,
    story,
    collectibles,
    release() {
      revealActive = false;
      cinematic.release();
      standUpFromBench();
      inOverview = false;
      ui.setOverviewMode(false);
    },
    teleport(lat: number, lon: number, faceLat?: number, faceLon?: number) {
      endRevealCutscene();
      standUpFromBench();
      const n = dir(lat, lon);
      const fwd = faceLat !== undefined && faceLon !== undefined
        ? sphereTangent(n, dir(faceLat, faceLon).sub(n))
        : sphereTangent(n);
      player.reset(n, fwd);
      catCompanion.teleportNear(player.position, player.normal, player.forward);
      follow.reset(player, world);
      currentDistrict = resolveDistrict(player.normal, world.anchors);
      inNorthShrine = (Math.asin(Math.max(-1, Math.min(1, player.normal.y))) * 180) / Math.PI > 52.0;
      syncDistrictHud();
    },
    goto(districtId: string) {
      const def = DISTRICTS.find(item => item.id === districtId);
      if (!def) return;
      travelToDistrict(def.id);
    },
    setPhase(p: 'title' | 'arrival' | 'playing') {
      phase = p;
      if (p === 'title') {
        inOverview = false;
        titleUserDragged = false;
        overview.aim(TITLE_FRAMING_NORMAL, new Vector3(0, 1, 0), titleOrbitDistance());
        ui.enterTitleView();
      } else {
        ui.enterPlayingView();
        follow.reset(player, world);
        syncDistrictHud();
      }
    },
    setOverview(active: boolean) {
      if (phase !== 'playing') {
        phase = 'playing';
        ui.enterPlayingView();
      }
      if (active) {
        inOverview = true;
        overview.aim(TITLE_FRAMING_NORMAL, new Vector3(0, 1, 0), titleOrbitDistance());
        ui.setOverviewMode(true, currentDistrict, story.state.visitedDistricts);
      } else {
        inOverview = false;
        overview.cancel();
        follow.reset(player, world);
        ui.setOverviewMode(false);
      }
    },
    hideUi(hidden: boolean) {
      ui.setHidden(!!hidden);
    },
    setHudHidden(hidden: boolean) {
      ui.setHudHidden(!!hidden);
    },
    setMood(level: number | null) {
      moodOverride = level === null || level === undefined ? null : Math.min(3, Math.max(0, Number(level)));
      syncAtmosphereMood(true);
      return activeMoodLevel;
    },
    startGlide() {
      if (phase !== 'playing') {
        phase = 'playing';
        ui.enterPlayingView();
      }
      endRevealCutscene();
      standUpFromBench();
      if (inOverview) setOverview(false);
      player.startGlideNow();
      return { isGliding: player.isGliding, glideCount: player.glideCount };
    },
    releasePaperBoat() {
      if (phase !== 'playing') {
        phase = 'playing';
        ui.enterPlayingView();
      }
      const launched = releasePaperBoat(true, true);
      return { launched, boatsReleased };
    },
    setPostcardNote(text: string) {
      ui.setPostcardNote(String(text ?? ''));
    },
    triggerWindCall(target?: GuideTarget) {
      if (phase !== 'playing') {
        phase = 'playing';
        ui.enterPlayingView();
      }
      triggerWindCall(target, true);
    },
    collectTicket(id: string) {
      return collectPaperTicket(id);
    },
    catFollow(active: boolean) {
      if (active) {
        activateCatCompanion(true);
      } else {
        catCompanion.setFollowing(false);
      }
      return catCompanion.following;
    },
    triggerFinale() {
      if (phase !== 'playing') {
        phase = 'playing';
        ui.enterPlayingView();
      }
      startSailboatFinale();
    },
    renderStats() {
      return ink.stats();
    },
    fact(name: FableFact, value = true) {
      story.setFact(name, value);
      sound.setStoryLayers(story.state.facts.clock_freed, story.state.facts.beacon_opened, story.state.facts.boat_sailed);
      syncAtmosphereMood(false);
      syncResidentsStory(residents, story.state.facts, story.state.talked);
      syncDistrictHud();
    },
    day(value: number) {
      dayManualOverride = true;
      twilight = value;
      world.setTime?.(value);
      sky.setDusk(value);
    },
    orbit(dx: number, dy: number) { follow.orbit(dx, dy); },
    zoom(delta: number) { follow.zoom(delta); },
  };

  ui.markReady();

  let previous = performance.now();
  function frame(now: number) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, Math.max(0.001, (now - previous) / 1000));
    previous = now;
    elapsed += dt;
    fps += (1 / dt - fps) * 0.08;

    // Pending finale countdown after untying the 3rd rope
    if (finalePendingTimer > 0) {
      finalePendingTimer -= dt;
      if (finalePendingTimer <= 0 && !finaleRunning && !story.state.facts.boat_sailed) {
        startSailboatFinale();
      }
    }

    // Active 11-second sailboat departure voyage
    if (finaleRunning) {
      finaleElapsed += dt;
      const raw = Math.min(1, finaleElapsed / FINALE_DURATION_SECONDS);
      const eased = raw * raw * (3 - 2 * raw);
      story.setSailProgress(eased);
      sky.setFinale?.(0.45 + 0.55 * eased);
      if (moodOverride === null) {
        const baseMood = Math.max(computeStoryMood(), 2);
        sky.setMood(baseMood + (3 - baseMood) * eased, false);
      }
      if (raw >= 1) {
        finishSailboatFinale();
      }
    }

    const keyX = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const keyY = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const inputX = Math.abs(keyX) > 0.01 ? keyX : ui.touchInput.x;
    const inputY = Math.abs(keyY) > 0.01 ? keyY : ui.touchInput.y;
    const wantJump = keys.has('Space') || ui.touchInput.jump || jumpQueued;
    const jumpEdge = jumpQueued;
    jumpQueued = false;

    if (revealActive && (Math.hypot(inputX, inputY) > 0.25 || wantJump)) {
      endRevealCutscene();
    }
    if (seated && (Math.hypot(inputX, inputY) > 0.2 || wantJump)) {
      standUpFromBench();
    }

    const canMove = phase === 'playing' && !inOverview && !ui.dialogueOpen && !ui.postcardOpen && !ui.photoMode && !cinematic.active && !seated;

    player.update(dt, {
      x: canMove ? inputX : 0,
      y: canMove ? inputY : 0,
      sprint: keys.has('ShiftLeft') || keys.has('ShiftRight'),
      jump: canMove && wantJump,
      jumpEdge: canMove && jumpEdge,
    }, follow.forward);

    // Snappy auto-pickup when walking within 1.25u of an uncollected paper-boat memory
    if (canMove) {
      const autoTicket = collectibles.findNear(player.position, 1.25);
      if (autoTicket) collectPaperTicket(autoTicket.def.id);
    }

    // Track current district & North Observatory Shrine clue updates
    const nextDistrict = resolveDistrict(player.normal, world.anchors);
    const nextNorthShrine = (Math.asin(Math.max(-1, Math.min(1, player.normal.y))) * 180) / Math.PI > 52.0;
    if (nextDistrict !== currentDistrict || nextNorthShrine !== inNorthShrine) {
      currentDistrict = nextDistrict;
      inNorthShrine = nextNorthShrine;
      story.markDistrictVisited(nextDistrict);
      syncDistrictHud();
    }

    // Sync traveler's hand-held glowing brass lantern + nearest 11 world & paper-boat warm point lights
    toonShared.uFocus.value.copy(player.renderPosition).addScaledVector(player.renderNormal, 0.72);
    const lanternPos = player.isGliding
      ? lanternWorldPos.copy(player.renderPosition).addScaledVector(player.renderNormal, 0.72)
      : getLanternWorldPosition(player.character, lanternWorldPos);
    const boatLights = fx.getBoatLights?.() ?? [];
    combinedPointLights.length = 0;
    for (let i = 0; i < world.handles.pointLights.length; i++) combinedPointLights.push(world.handles.pointLights[i]);
    for (let i = 0; i < boatLights.length; i++) combinedPointLights.push(boatLights[i]);
    syncPointLights(combinedPointLights, player.renderPosition, lanternPos);

    if (cinematic.active) {
      cinematic.update(dt, camera);
      if (revealDonePending) endRevealCutscene();
    } else if (phase === 'title') {
      if (!dragging && !titleUserDragged) {
        // Gently sway around the iconic Waiting Harbor vista (`concept-overview.jpg`) unless user drags to spin
        const swayLat = 8 + Math.sin(elapsed * 0.16) * 2.0;
        const swayLon = -8 + Math.sin(elapsed * 0.11) * 8.5;
        overview.orientation.copy(globeQuaternion(dir(swayLat, swayLon), worldUp));
      }
      overview.update(dt, camera);
    } else if (inOverview) {
      overview.update(dt, camera);
    } else {
      follow.update(dt, player, world);
    }

    // Update companion ginger cat footprint-trail follower right before resident rigs tick
    catCompanion.update(dt, player.renderPosition, player.renderNormal, player.renderForward, player.grounded, seated);

    setSkinView(camera);
    updateResidents(residents, {
      time: elapsed,
      dt,
      playerPosition: player.renderPosition,
      talkingId,
      speaking: ui.dialogueOpen,
      twilight,
      farView: phase === 'title' || inOverview,
    });

    lighting.update(player.renderPosition, player.renderNormal, player.renderForward, dt);
    sky.update(elapsed, phase === 'title' || inOverview ? undefined : player.renderNormal, player.renderForward);
    world.update(elapsed, dt);
    fx.update({
      time: elapsed,
      dt,
      playerPosition: player.renderPosition,
      playerNormal: player.renderNormal,
      playerSpeed: player.speed,
      twilight,
    });
    sound.update(dt, player.renderPosition, canMove ? player.speed : 0, player.isWading);
    shadows.refresh();
    ink.render(dt);

    const nextRatio = quality.update(dt);
    if (nextRatio !== undefined) {
      renderer.setPixelRatio(nextRatio);
      ink.resize(innerWidth, innerHeight);
    }

    const nearest = canMove ? findNearestTarget() : null;
    ui.setPrompt(nearest ? nearest.label : null);
    waterProbeTimer -= dt;
    if (!canMove || player.isGliding) {
      nearWaterForBoat = false;
      waterProbeTimer = Math.min(waterProbeTimer, 0.04);
    } else if (waterProbeTimer <= 0) {
      nearWaterForBoat = findNearbyWaterSpot(5.5) !== null;
      waterProbeTimer = 0.16;
    }
    ui.setNearWater(nearWaterForBoat);
    ui.update(
      dt,
      residents,
      camera,
      player.renderPosition,
      story.state,
      elapsed,
      phase === 'playing' && !inOverview && !finaleRunning && !seated,
      talkingId,
    );

    worldEl.dataset.gameState = JSON.stringify({
      fps: Math.round(fps),
      phase,
      inOverview,
      overview: inOverview,
      district: currentDistrict,
      objective: story.state.activeObjective,
      action: nearest?.id ?? null,
      facts: story.state.facts,
      sailProgress: Number(story.state.sailProgress.toFixed(3)),
      ticketsCollected: collectibles.collectedCount,
      catFollowing: catCompanion.following,
      rescueCount: player.rescueCount,
      isGliding: player.isGliding,
      glideCount: player.glideCount,
      boatsReleased,
      moodLevel: activeMoodLevel,
      dialogueOpen: ui.dialogueOpen,
      postcardOpen: ui.postcardOpen,
      story: story.state.phase,
      renderStats: ink.stats(),
    });
  }
  requestAnimationFrame(frame);
}

boot().catch(err => console.error('Waiting Harbor boot failed:', err));
