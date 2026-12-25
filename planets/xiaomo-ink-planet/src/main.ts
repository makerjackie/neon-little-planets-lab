import './style.css';
import {
  Color,
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import {
  CAT_PROFILES,
  dir,
  DISTRICT_MAP,
  resolveDistrict,
  type CatId,
  type DistrictId,
  type InkToyKind,
} from './chapter/data';
import { createWorld } from './world';
import { INK_PALETTE } from './world/palette';
import { createSky } from './sky';
import { createInkFx } from './fx';
import { createInkSound } from './audio';
import { InkCatCast, CAT_IDS } from './character/cast';
import { InkQuestSystem } from './quests';
import { Player } from './player';
import { FollowCamera } from './camera';
import { globeQuaternion, OverviewCamera, OVERVIEW_DISTANCE } from './overview/camera';
import { placeArrival, type StandProbe } from './overview/places';
import { CinematicCamera } from './cinematic';
import { createPlanetLighting } from './lighting';
import { createPlanetShadows } from './shadows';
import { createInkRenderer } from './render';
import { AdaptiveQuality } from './performance';
import { revivalUniforms } from './art/revival';
import { syncPointLights, toonShared } from './art/toon';
import { InkGameUI, type ContextPromptDisplay } from './ui';
import { sphereTangent } from './sphere';

const TITLE_FRAMING_NORMAL = dir(26, 8);
const FINALE_DURATION_SECONDS = 6.2;
const MICRO_HITSTOP_SECONDS = 0.045;

const PROP_NAMES: Record<InkToyKind, string> = {
  pot: '青瓷花盆',
  inkstone: '圆墨砚台',
  fishrack: '屋顶晾鱼架',
  lantern: '朱砂纸灯笼',
};

const ui = new InkGameUI(document.querySelector<HTMLElement>('#ui')!);
const sound = createInkSound();

async function boot() {
  ui.setLoadingProgress(16, '铺开宣纸，研墨醒瓦……');

  const worldCanvas = document.querySelector<HTMLCanvasElement>('#world')!;
  const scene = new Scene();
  scene.background = new Color(INK_PALETTE.skyZenith);

  const renderer = new WebGLRenderer({
    canvas: worldCanvas,
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
  });
  const lowMemory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const maximumDPR = Math.min(devicePixelRatio, lowMemory && lowMemory <= 4 ? 1.15 : 1.5);
  renderer.setPixelRatio(maximumDPR);
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.outputColorSpace = 'srgb';

  const camera = new PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 200);
  scene.add(new HemisphereLight('#f6f0e2', '#7a838e', 1.45));
  const sunlight = new DirectionalLight('#fbf4e4', 1.75);
  sunlight.position.copy(toonShared.uLightPosition.value);
  scene.add(sunlight);

  revivalUniforms.uForceAlive.value = 1;
  revivalUniforms.uGlobalLife.value = 1;

  ui.setLoadingProgress(40, '搭建黛瓦飞檐与巨笔长桥……');
  const world = await createWorld(renderer);
  const sky = createSky();
  const fx = createInkFx();
  scene.add(world.group, world.dynamicGroup, sky.mesh, fx.group);
  world.group.updateMatrixWorld(true);

  ui.setLoadingProgress(65, '唤醒小墨、猫伙伴与屋顶奇遇……');
  const player = new Player(world, world.spawnNormal.clone());
  const placeAtSpawn = () => {
    const spawn = world.anchors.spawn;
    const pos = spawn.position.clone().addScaledVector(spawn.normal, 0.05);
    player.restorePose(pos, spawn.forward);
  };
  placeAtSpawn();

  const cast = new InkCatCast(world, player.physics.collision);
  const quests = new InkQuestSystem(world, cast, fx, sound);
  scene.add(player.group, cast.group, quests.group);

  const standProbe: StandProbe = {
    collision: player.physics.collision,
    sampleRadius: n => world.sampleRadius(n),
    isWater: p => world.isWater(p),
  };

  const follow = new FollowCamera(camera);
  follow.reset(player, world);

  const overview = new OverviewCamera();
  const titleOrbitDistance = () => {
    const aspectScale = Math.max(1, 0.94 / Math.max(0.45, innerWidth / innerHeight));
    return Math.min(OVERVIEW_DISTANCE.max, 52 * Math.min(1.06, aspectScale));
  };
  overview.aim(TITLE_FRAMING_NORMAL, new Vector3(0, 1, 0), titleOrbitDistance());
  const cinematic = new CinematicCamera();

  ui.setLoadingProgress(86, '点亮月光、阴影与水墨描边……');
  const shadows = createPlanetShadows(renderer, scene, sunlight);
  const lighting = createPlanetLighting(scene, sunlight);
  lighting.reset(player.position, player.normal, player.forward);
  const ink = await createInkRenderer(renderer, scene, camera);
  const quality = new AdaptiveQuality(maximumDPR, maximumDPR);

  let phase: 'title' | 'playing' = 'title';
  let inOverview = false;
  let currentDistrict: DistrictId = resolveDistrict(player.normal);
  let propsKnocked = 0;
  let finaleDone = false;
  let finaleRunning = false;
  let finaleElapsed = 0;
  let elapsed = 0;
  let fps = 60;
  let lastMeowTime = -10;
  let lastSwipeTime = -10;
  let hitstopRemaining = 0;
  let jumpTapPending = false;

  const worldUp = new Vector3(0, 1, 0);
  const keys = new Set<string>();
  let dragging = false;
  let dragMoved = 0;
  let titleUserDragged = false;
  let lastX = 0;
  let lastY = 0;

  const syncHud = () => {
    const meta = DISTRICT_MAP[currentDistrict];
    ui.setDistrict(meta.name);
    const tracked = quests.getTrackedObjective(player.position, finaleDone);
    ui.syncProgress(
      cast.recruitedIds,
      tracked.catId,
      propsKnocked,
      Math.max(12, world.props.length),
      quests.pagesCollected,
      quests.pagesTotal,
      finaleDone,
    );
    ui.updateObjectiveCard(tracked, player.renderPosition, player.renderNormal, follow.forward);
  };
  syncHud();

  const triggerHitstop = () => {
    hitstopRemaining = Math.max(hitstopRemaining, MICRO_HITSTOP_SECONDS);
  };

  // Wire Xiaomo agile movement, squash-and-stretch landing, and water callbacks
  player.onPawPrint = (pos, norm, fwd, left, withStepSound) => {
    fx.stampPawPrint(pos, norm, fwd, left);
    if (withStepSound) sound.cue('step');
  };
  player.onJump = (pos, norm, isPounce) => {
    sound.cue(isPounce ? 'pounce' : 'jump');
    fx.burst(pos, norm, 0x242529, isPounce ? 11 : 6);
  };
  player.onLand = (pos, norm, impactSpeed) => {
    if (impactSpeed > 4.2) {
      fx.burst(pos, norm, 0x8e939a, 5);
    }
  };
  player.onWadeRipple = (pos, norm, withSplash) => {
    fx.emitRipple(pos, norm);
    if (withSplash) sound.cue('splash');
  };
  player.onWaterRescue = (pos, norm) => {
    sound.cue('splash');
    fx.emitRipple(pos, norm);
    fx.burst(pos, norm, 0xb7c2c4, 12);
    ui.showToast('墨池水波轻轻把小墨送回瓦岸啦！', 3.0);
    follow.reset(player, world);
    cast.teleportParadeNear(player.position, player.normal, player.forward);
  };

  const safeStandAt = (rawPos: Vector3, normalHint: Vector3): Vector3 => {
    const up = normalHint.clone().normalize();
    const baseR = world.sampleRadius(up);
    const probeOrigin = up.clone().multiplyScalar(Math.max(rawPos.length(), baseR) + 3.2);
    const hit = player.physics.collision.supportAt(probeOrigin, up, 7.2);
    if (hit && hit.normal.dot(up) > 0.68) {
      return hit.point.clone().addScaledVector(up, 0.06);
    }
    return up.clone().multiplyScalar(baseR + 0.08);
  };

  const placeNearAnchor = (pos: Vector3, normal: Vector3, forward: Vector3, offsetDist = 0) => {
    const up = normal.clone().normalize();
    const fwd = sphereTangent(up, forward);
    const raw = offsetDist !== 0 ? pos.clone().addScaledVector(fwd, offsetDist) : pos.clone();
    const targetUp = raw.clone().normalize();
    const stand = safeStandAt(raw, targetUp);
    const faceDir = offsetDist !== 0 ? sphereTangent(targetUp, pos.clone().sub(stand)) : fwd;
    player.restorePose(stand, faceDir);
    cast.teleportParadeNear(player.position, player.normal, player.forward);
    currentDistrict = resolveDistrict(player.normal);
    inOverview = false;
    overview.cancel();
    ui.setOverviewMode(false);
    follow.reset(player, world);
    syncHud();
  };

  const gotoDistrict = (districtId: DistrictId) => {
    if (finaleRunning) finishFinale();
    const meta = DISTRICT_MAP[districtId];
    if (!meta) return;

    const arrival = placeArrival(standProbe, world.anchors, districtId, world.radius);
    if (arrival) {
      player.restorePose(arrival.position, arrival.forward);
      cast.teleportParadeNear(player.position, player.normal, player.forward);
      currentDistrict = districtId;
      inOverview = false;
      overview.cancel();
      ui.setOverviewMode(false);
      follow.reset(player, world);
      follow.arrive(0.65);
      syncHud();
      return;
    }

    const n = dir(meta.lat, meta.lon);
    const stand = safeStandAt(n.clone().multiplyScalar(world.sampleRadius(n)), n);
    placeNearAnchor(stand, n, sphereTangent(n), 0);
    follow.arrive(0.65);
  };

  const gotoCat = (catId: CatId) => {
    if (finaleRunning) finishFinale();
    const cat = cast.getCat(catId);
    if (!cat) return;
    quests.setTrackedCat(catId);
    placeNearAnchor(cat.position, cat.normal, cat.forward, 2.0);
  };

  const gotoAltar = () => {
    if (finaleRunning) finishFinale();
    const a = world.anchors.altar;
    placeNearAnchor(a.position, a.normal, a.forward, -1.8);
  };

  const recruitCat = (catId: CatId, customLine?: string, silent = false): boolean => {
    const cat = cast.getCat(catId);
    if (!cat) return false;
    const newly = cast.recruit(catId, player.position, player.normal, player.forward, silent, customLine);
    if (newly) {
      fx.burst(cat.position, cat.normal, 0xc43b2b, 16);
      fx.splatterInk(cat.position, cat.normal, false);
      sound.cue('cat_join');
      sound.setProgress(cast.recruitedCount, finaleDone);
      player.celebrate(1.6);

      if (!silent) {
        if (cast.allRecruited) {
          ui.showToast(`「${cat.name}」入队！五猫齐聚，快登观月飞檐亭按 E 泼墨成月！`, 4.6);
        }
      }
      syncHud();
    } else if (!silent) {
      sound.cue('purr');
      player.purr(1.2);
      fx.burst(cat.position, cat.normal, 0xfdfde5, 6);
    }
    return newly;
  };

  const callMeow = (preferredCatId?: CatId, bypassCooldown = false) => {
    sound.unlock();
    if (phase !== 'playing' || ui.scrollOpen || finaleRunning) return;
    if (inOverview) setOverview(false);
    if (!bypassCooldown && elapsed - lastMeowTime < 0.35) return;
    lastMeowTime = elapsed;

    player.performMeowCall();
    sound.cue('meow');
    ui.pulseMeowButton();

    if (preferredCatId) {
      const c = cast.getCat(preferredCatId);
      if (c && !c.recruited) {
        quests.setTrackedCat(preferredCatId);
      }
    }

    const tracked = quests.getTrackedObjective(player.position, finaleDone);
    fx.triggerMeowCall(player.renderPosition, player.renderNormal, tracked.targetNormal);
    cast.reactToCall(player.position, 10.5);

    if (preferredCatId) {
      const c = cast.getCat(preferredCatId);
      if (c && !c.recruited) {
        ui.showToast(`喵呜～墨迹正引向「${tracked.title}」（${tracked.placeName}）`, 3.0);
      } else {
        ui.showToast(`墨迹已引向「${tracked.title}」`, 2.8);
      }
    }
    syncHud();
  };

  const captureSnapshot = (): string => {
    ink.render(0);
    return worldCanvas.toDataURL('image/png');
  };

  const openScrollKeepsake = () => {
    const snap = captureSnapshot();
    ui.openScrollModal({
      recruitedCount: cast.recruitedCount,
      propsKnocked,
      propsTotal: Math.max(12, world.props.length),
      pagesCollected: quests.pagesCollected,
      pagesTotal: quests.pagesTotal,
      snapshotDataUrl: snap,
      onContinue: () => {
        player.finalePose = false;
        cast.exitFinaleLineup();
        cast.teleportParadeNear(player.position, player.normal, player.forward);
        follow.reset(player, world);
        syncHud();
      },
    });
  };

  const finishFinale = () => {
    if (!finaleRunning) return;
    finaleRunning = false;
    cinematic.release();
    ui.setBanner(null);
    openScrollKeepsake();
  };

  const startFinale = () => {
    if (finaleRunning) return;
    sound.unlock();
    if (phase !== 'playing') {
      phase = 'playing';
      ui.enterPlayingView();
    }
    if (inOverview) {
      inOverview = false;
      overview.cancel();
      ui.setOverviewMode(false);
    }

    // Ensure all 4 companions are part of the Moon-Viewing Terrace celebration
    for (const id of CAT_IDS) {
      if (!cast.getCat(id)?.recruited) {
        quests.completeQuest(id, (cid, line) => recruitCat(cid, line, true));
      }
    }

    const altar = world.anchors.altar;
    const up = altar.normal.clone().normalize();
    const fwd = sphereTangent(up, altar.forward);
    const right = new Vector3().crossVectors(up, fwd).normalize();

    // Use world-authored unobstructed open-terrace `finaleCamPos` -> `finaleLookAt` (ZERO pillar occlusion!)
    const hasCustomCam =
      world.anchors.finaleCamPos &&
      world.anchors.finaleLookAt &&
      world.anchors.finaleCamPos.lengthSq() > 1 &&
      world.anchors.finaleLookAt.lengthSq() > 1;

    const baseCamPos = hasCustomCam
      ? world.anchors.finaleCamPos.clone()
      : altar.position
          .clone()
          .addScaledVector(fwd, -4.3)
          .addScaledVector(right, 1.45)
          .addScaledVector(up, 1.55);
    const baseLookAt = hasCustomCam
      ? world.anchors.finaleLookAt.clone()
      : altar.position
          .clone()
          .addScaledVector(up, 1.05)
          .addScaledVector(fwd, 2.0);

    // Position Xiaomo centered cleanly IN FRONT of the altar seal halo plane (`z = -0.24`) so Xiaomo's
    // pure velvet charcoal ears & body NEVER get washed by the backlit red seal billboard!
    const xiaomoRaw = altar.position.clone().addScaledVector(fwd, -0.24);
    const centerStand = safeStandAt(xiaomoRaw, xiaomoRaw.clone().normalize()).addScaledVector(up, 0.02);
    const toCam = sphereTangent(up, baseCamPos.clone().sub(centerStand));
    const xiaomoHeroFace = toCam.clone().multiplyScalar(0.82).addScaledVector(right, 0.28).addScaledVector(fwd, 0.10);
    player.restorePose(centerStand, sphereTangent(up, xiaomoHeroFace));
    player.finalePose = true;
    cast.arrangeFinaleLineup(altar, baseCamPos);

    finaleDone = true;
    finaleRunning = true;
    finaleElapsed = 0;

    world.setMoonSealLit(true);
    fx.setFinaleBloom(true);
    sky.setFinale(1);
    sound.setProgress(4, true);
    sound.cue('finale_seal');
    fx.splatterInk(altar.position, up, true);
    fx.burst(altar.position, up, 0xc43b2b, 22);
    syncHud();

    // Clean wide open-terrace framing centered across all 5 cats + colossal pale full moon (ZERO cropped cats, ZERO pillars!)
    const viewDir = baseLookAt.clone().sub(baseCamPos).normalize();
    const camRight = new Vector3().crossVectors(viewDir, up).normalize();
    // Stay strictly in front of rear pavilion pillars while giving generous 16:9 framing for all 5 cats + giant moon!
    const centerCam = baseCamPos
      .clone()
      .addScaledVector(camRight, 0.46)
      .addScaledVector(up, 0.26)
      .addScaledVector(viewDir, -0.34);
    const centerLook = centerStand
      .clone()
      .addScaledVector(up, 0.56)
      .addScaledVector(fwd, 0.72);

    const eye1 = centerCam.clone().addScaledVector(camRight, -0.22);
    const eye2 = centerCam.clone().addScaledVector(camRight, 0.22).addScaledVector(up, 0.16);
    const look1 = centerLook.clone();
    const look2 = centerLook.clone().addScaledVector(up, 0.24);

    camera.position.copy(eye1);
    camera.up.copy(up);
    camera.lookAt(look1);

    cinematic.play(
      camera,
      [
        { direction: eye1.clone().normalize(), radius: eye1.length(), look: look1, up: up.clone() },
        { direction: eye2.clone().normalize(), radius: eye2.length(), look: look2, up: up.clone() },
      ],
      [1.2, FINALE_DURATION_SECONDS - 1.2],
    );
    ui.setBanner('泼墨成月 · 五猫齐聚观月露台', '跳过镜头 (Esc)', finishFinale);
  };

  const performSwipeOrInteract = (bypassCooldown = false) => {
    sound.unlock();
    if (phase !== 'playing' || inOverview || ui.scrollOpen || finaleRunning) return;
    if (!bypassCooldown && elapsed - lastSwipeTime < 0.24) return;
    lastSwipeTime = elapsed;

    // 1. Grand Finale check when all 4 cats are gathered at Moon-Viewing Terrace altar
    const altarDist = world.anchors.altar.position.distanceTo(player.position);
    if (cast.allRecruited && altarDist <= 4.1) {
      startFinale();
      return;
    }

    // Always perform snappy forward cat paw-swipe + calligraphic ink arc FX!
    player.performSwipe();
    sound.cue('swipe');

    // 2. Check interactive quest targets (Butterflies, Pond Chime Lantern, Brush Dewdrops, Secret Pages)
    const questRes = quests.handleSwipe(
      player.position,
      player.normal,
      player.forward,
      (catId, line) => recruitCat(catId, line),
    );
    if (questRes.handled) {
      if (questRes.hitstop) triggerHitstop();
      if (questRes.toast) ui.showToast(questRes.toast, 3.6);
      syncHud();
      return;
    }

    // 3. Knock any nearby world props (`<= 2.75u`) flying with ink splatter, combo stamp & 45ms micro-hitstop!
    let hitProp = false;
    for (const prop of world.props) {
      const dist = prop.position.distanceTo(player.position);
      if (dist <= 2.75) {
        const impulse = prop.position.clone().sub(player.position);
        if (impulse.lengthSq() < 1e-4) impulse.copy(player.forward);
        impulse.normalize().addScaledVector(prop.normal, 0.55).normalize();

        const wasKnocked = prop.knocked;
        prop.knock(impulse);
        fx.splatterInk(prop.position, prop.normal, prop.kind === 'lantern');
        sound.cue('pot_break');
        sound.cue('butterfly');
        triggerHitstop();
        hitProp = true;

        if (!wasKnocked) {
          propsKnocked = world.props.filter(p => p.knocked).length;
          player.celebrate(0.95);
          const zhushaUpdate = quests.onPropKnocked(
            prop,
            propsKnocked,
            (catId, line) => recruitCat(catId, line),
          );
          if (zhushaUpdate.comboLabel) ui.showComboStamp(zhushaUpdate.comboLabel);
          ui.showToast(
            zhushaUpdate.questToast ?? `拍翻了${PROP_NAMES[prop.kind]}！（捣蛋 ${propsKnocked}/${Math.max(12, world.props.length)}）`,
            2.8,
          );
          syncHud();
        }
      }
    }

    // 4. Greet / start quest / chat with nearby companion cat (`<= 3.65u`)
    let targetUnrecruited = null as ReturnType<typeof cast.getCat> | null;
    let bestUnrecruitedDist = 3.65;
    let targetRecruited = null as ReturnType<typeof cast.getCat> | null;
    let bestRecruitedDist = 3.25;
    for (const c of cast.cats) {
      const d = c.position.distanceTo(player.position);
      if (!c.recruited && d < bestUnrecruitedDist) {
        bestUnrecruitedDist = d;
        targetUnrecruited = c;
      } else if (c.recruited && d < bestRecruitedDist) {
        bestRecruitedDist = d;
        targetRecruited = c;
      }
    }

    if (targetUnrecruited) {
      const qState = quests.getQuestProgress(targetUnrecruited.id);
      if (qState.status === 'completed') {
        recruitCat(targetUnrecruited.id);
      } else {
        const res = quests.interactWithCat(targetUnrecruited.id);
        sound.cue('meow');
        player.purr(0.8);
        if (res.started) {
          const tracked = quests.getTrackedObjective(player.position, finaleDone);
          fx.triggerMeowCall(player.renderPosition, player.renderNormal, tracked.targetNormal);
        }
        syncHud();
      }
    } else if (targetRecruited && !hitProp) {
      sound.cue('purr');
      player.purr(1.1);
      cast.say(targetRecruited.id, CAT_PROFILES[targetRecruited.id].followLine, 3.0, true);
      fx.burst(targetRecruited.position, targetRecruited.normal, 0xfdfde5, 6);
    } else if (!hitProp) {
      const pawSpot = player.renderPosition
        .clone()
        .addScaledVector(player.renderForward, 0.72)
        .addScaledVector(player.renderNormal, 0.25);
      fx.burst(pawSpot, player.renderNormal, 0x242529, 5);
    }
  };

  const setOverview = (next: boolean) => {
    if (phase !== 'playing' || ui.scrollOpen || finaleRunning) return;
    if (next === inOverview) return;
    inOverview = next;
    if (inOverview) {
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
    ui.setOverviewMode(inOverview, currentDistrict);
  };

  const computeContextPrompt = (): ContextPromptDisplay | null => {
    if (phase !== 'playing' || inOverview || ui.scrollOpen || finaleRunning) return null;

    if (cast.allRecruited && world.anchors.altar.position.distanceTo(player.position) <= 4.1) {
      return {
        subject: '观月露台',
        action: finaleDone ? '再次赏月 · 泼墨成月' : '泼墨成月 · 盖下朱砂印',
      };
    }

    const qPrompt = quests.getContextPrompt(player.position);
    if (qPrompt) {
      return { subject: qPrompt.subject, action: qPrompt.action };
    }

    for (const prop of world.props) {
      if (!prop.knocked && prop.position.distanceTo(player.position) <= 2.75) {
        return { subject: PROP_NAMES[prop.kind], action: '拍一爪捣蛋' };
      }
    }

    for (const c of cast.cats) {
      if (!c.recruited && c.position.distanceTo(player.position) <= 3.5) {
        return { subject: `${c.name} · ${c.title}`, action: '聊一聊' };
      }
    }

    if (world.anchors.altar.position.distanceTo(player.position) <= 3.8 && !cast.allRecruited) {
      const left = CAT_IDS.length - cast.recruitedCount;
      return { subject: '观月露台', action: `还差 ${left} 只猫伙伴即可盖印` };
    }

    return null;
  };

  // Wire UI Events
  ui.onStart = () => {
    sound.unlock();
    sound.cue('meow');
    phase = 'playing';
    inOverview = false;
    overview.cancel();
    ui.enterPlayingView();
    follow.reset(player, world);
    follow.arrive(0.85);
    syncHud();
    ui.showToast('跟随右上角宣纸明信片与指南针，帮四只猫伙伴完成趣事吧！', 4.2);
  };
  ui.onMedallionClick = catId => callMeow(catId, true);
  ui.onPostcardClick = () => callMeow(undefined, true);
  ui.onMeowClick = () => callMeow();
  ui.onSwipeClick = () => performSwipeOrInteract();
  ui.onJumpTap = () => { jumpTapPending = true; };
  ui.onToggleOverview = () => setOverview(!inOverview);
  ui.onTravelDistrict = districtId => gotoDistrict(districtId);
  ui.onReopenScroll = () => openScrollKeepsake();
  ui.onToggleMute = () => {
    sound.unlock();
    sound.setMuted(!sound.isMuted());
    ui.setMuted(sound.isMuted());
  };

  // Keyboard & Pointer Input
  addEventListener('keydown', e => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const code = e.code;
    keys.add(code);
    sound.unlock();

    if (finaleRunning && (code === 'Escape' || code === 'Space')) {
      e.preventDefault();
      finishFinale();
      return;
    }
    if (ui.scrollOpen) {
      if (code === 'Escape') {
        ui.closeScrollModal();
        player.finalePose = false;
        cast.exitFinaleLineup();
        follow.reset(player, world);
      }
      return;
    }
    if (phase === 'playing') {
      if (code === 'KeyE') {
        e.preventDefault();
        performSwipeOrInteract();
      } else if (code === 'KeyR') {
        e.preventDefault();
        callMeow();
      } else if (code === 'KeyM') {
        e.preventDefault();
        setOverview(!inOverview);
      } else if (code === 'Escape' && inOverview) {
        setOverview(false);
      }
    }
  });
  addEventListener('keyup', e => keys.delete(e.code));

  worldCanvas.addEventListener('pointerdown', e => {
    sound.unlock();
    dragging = true;
    dragMoved = 0;
    lastX = e.clientX;
    lastY = e.clientY;
  });
  addEventListener('pointermove', e => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    dragMoved += Math.hypot(dx, dy);
    lastX = e.clientX;
    lastY = e.clientY;
    if (inOverview || phase === 'title') {
      if (phase === 'title') titleUserDragged = true;
      overview.drag(dx, dy, innerHeight);
    } else if (!cinematic.active && !ui.scrollOpen) {
      follow.orbit(dx, dy);
    }
  });
  addEventListener('pointerup', e => {
    if (!dragging) return;
    const wasQuickClick = dragMoved < 6 && e.target === worldCanvas && e.button === 0;
    dragging = false;
    if (wasQuickClick && phase === 'playing' && !inOverview && !ui.scrollOpen && !finaleRunning) {
      performSwipeOrInteract();
    }
  });
  worldCanvas.addEventListener(
    'wheel',
    e => {
      if (inOverview || phase === 'title') overview.zoom(Math.exp(e.deltaY * 0.001));
      else if (!cinematic.active && !ui.scrollOpen) follow.zoom(e.deltaY);
    },
    { passive: true },
  );

  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight, false);
    ink.resize(innerWidth, innerHeight);
  });

  const buildGameState = () => ({
    district: currentDistrict,
    recruited: cast.recruitedIds,
    recruitedCount: cast.recruitedCount,
    quests: quests.getQuestSnapshot(),
    pagesCollected: quests.pagesCollected,
    pagesTotal: quests.pagesTotal,
    propsKnocked,
    propsTotal: Math.max(12, world.props.length),
    finaleDone,
    scrollOpen: ui.scrollOpen,
    rescueCount: player.rescueCount,
    isWater: player.isWading || world.isWater(player.position),
    grounded: player.grounded,
    cameraOcclusion: follow.occlusionState,
    fps: Math.round(fps),
    phase,
    inOverview,
    finaleRunning,
  });

  // Verification & Debug Hooks (`window.__debug`)
  (window as unknown as { __debug?: Record<string, unknown> }).__debug = {
    world,
    player,
    cast,
    quests,
    camera,
    follow,
    overview,
    state: () => buildGameState(),
    goto(districtId: DistrictId) {
      if (phase !== 'playing') {
        phase = 'playing';
        ui.enterPlayingView();
      }
      gotoDistrict(districtId);
      return buildGameState();
    },
    gotoCat(catId: CatId) {
      if (phase !== 'playing') {
        phase = 'playing';
        ui.enterPlayingView();
      }
      gotoCat(catId);
      return buildGameState();
    },
    gotoAltar() {
      if (phase !== 'playing') {
        phase = 'playing';
        ui.enterPlayingView();
      }
      gotoAltar();
      return buildGameState();
    },
    callMeow(catId?: CatId) {
      if (phase !== 'playing') {
        phase = 'playing';
        ui.enterPlayingView();
      }
      callMeow(catId, true);
      return buildGameState();
    },
    swipe() {
      if (phase !== 'playing') {
        phase = 'playing';
        ui.enterPlayingView();
      }
      performSwipeOrInteract(true);
      return buildGameState();
    },
    completeQuest(catId: CatId) {
      if (phase !== 'playing') {
        phase = 'playing';
        ui.enterPlayingView();
      }
      quests.completeQuest(catId, (cid, line) => recruitCat(cid, line));
      propsKnocked = world.props.filter(p => p.knocked).length;
      syncHud();
      return buildGameState();
    },
    collectPage(index: number) {
      if (phase !== 'playing') {
        phase = 'playing';
        ui.enterPlayingView();
      }
      const msg = quests.collectPageByIndex(index);
      if (msg) ui.showToast(msg, 3.2);
      syncHud();
      return buildGameState();
    },
    recruitAll() {
      if (phase !== 'playing') {
        phase = 'playing';
        ui.enterPlayingView();
      }
      for (const id of CAT_IDS) {
        quests.completeQuest(id, (cid, line) => recruitCat(cid, line, true));
      }
      propsKnocked = world.props.filter(p => p.knocked).length;
      cast.teleportParadeNear(player.position, player.normal, player.forward);
      syncHud();
      return buildGameState();
    },
    triggerFinale() {
      startFinale();
      return buildGameState();
    },
    openScroll() {
      if (finaleRunning) finishFinale();
      else openScrollKeepsake();
      return buildGameState();
    },
    setHudHidden(hidden: boolean) {
      ui.setHudHidden(!!hidden);
    },
    setScrollNote(text: string) {
      ui.setScrollNote(text);
    },
    setPhase(next: 'title' | 'playing') {
      phase = next;
      if (next === 'title') {
        inOverview = false;
        titleUserDragged = false;
        overview.aim(TITLE_FRAMING_NORMAL, worldUp, titleOrbitDistance());
        ui.enterTitleView();
      } else {
        ui.enterPlayingView();
        follow.reset(player, world);
        syncHud();
      }
    },
    setOverview(active: boolean) {
      if (phase !== 'playing') {
        phase = 'playing';
        ui.enterPlayingView();
      }
      setOverview(!!active);
    },
    orbit(dx: number, dy: number) {
      follow.orbit(dx, dy);
    },
    zoom(delta: number) {
      follow.zoom(delta);
    },
  };

  ui.markReady();

  let previous = performance.now();
  function frame(now: number) {
    requestAnimationFrame(frame);
    const rawDt = Math.min(0.1, Math.max(0.001, (now - previous) / 1000));
    previous = now;
    fps += (1 / rawDt - fps) * 0.08;

    // Tactile 45ms micro-hitstop freeze-frame on juicy swipes / catches!
    let simDt = rawDt;
    if (hitstopRemaining > 0) {
      hitstopRemaining = Math.max(0, hitstopRemaining - rawDt);
      simDt = rawDt * 0.08;
    }
    elapsed += simDt;

    if (finaleRunning) {
      finaleElapsed += rawDt;
      if (finaleElapsed >= FINALE_DURATION_SECONDS) {
        finishFinale();
      }
    }

    const keyX = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const keyY = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const inputX = Math.abs(keyX) > 0.01 ? keyX : ui.touchInput.x;
    const inputY = Math.abs(keyY) > 0.01 ? keyY : ui.touchInput.y;
    const wantJump = keys.has('Space') || ui.touchInput.jump || jumpTapPending;
    jumpTapPending = false;

    const canMove = phase === 'playing' && !inOverview && !ui.scrollOpen && !cinematic.active && !finaleRunning;

    player.update(
      simDt,
      {
        x: canMove ? inputX : 0,
        y: canMove ? inputY : 0,
        sprint: keys.has('ShiftLeft') || keys.has('ShiftRight'),
        jump: canMove && wantJump,
      },
      follow.forward,
    );

    const nextDistrict = resolveDistrict(player.normal);
    if (nextDistrict !== currentDistrict) {
      currentDistrict = nextDistrict;
      syncHud();
    }

    if (phase === 'playing' && !inOverview && !ui.scrollOpen && !finaleRunning) {
      quests.update(
        elapsed,
        simDt,
        player.renderPosition,
        player.renderNormal,
        player.isWading,
        (catId, line) => recruitCat(catId, line),
        (toast, useHitstop) => {
          if (useHitstop) triggerHitstop();
          ui.showToast(toast, 3.6);
          syncHud();
        },
      );
    }

    toonShared.uFocus.value.copy(player.renderPosition).addScaledVector(player.renderNormal, 0.52);
    syncPointLights(world.pointLights, player.renderPosition);

    if (cinematic.active) {
      cinematic.update(rawDt, camera);
    } else if (phase === 'title') {
      if (!dragging && !titleUserDragged) {
        const swayLat = 20 + Math.sin(elapsed * 0.16) * 2.5;
        const swayLon = 12 + elapsed * 4.5;
        overview.orientation.copy(globeQuaternion(dir(swayLat, swayLon), worldUp));
      }
      overview.update(rawDt, camera);
    } else if (inOverview) {
      overview.update(rawDt, camera);
    } else {
      follow.update(rawDt, player, world);
    }

    cast.update(
      elapsed,
      simDt,
      player.renderPosition,
      player.renderNormal,
      player.renderForward,
      player.grounded,
    );

    lighting.update(player.renderPosition, player.renderNormal, player.renderForward, rawDt);
    sky.update(elapsed, phase === 'title' || inOverview ? undefined : player.renderNormal, player.renderForward);
    world.setView(camera.position);
    world.update(elapsed, simDt);
    fx.update({
      time: elapsed,
      dt: simDt,
      playerPosition: player.renderPosition,
      playerNormal: player.renderNormal,
      playerSpeed: player.speed,
    });
    shadows.refresh();
    ink.render(rawDt);

    const nextRatio = quality.update(rawDt);
    if (nextRatio !== undefined) {
      renderer.setPixelRatio(nextRatio);
      ink.resize(innerWidth, innerHeight);
    }

    if (phase === 'playing' && !inOverview && !ui.scrollOpen && !finaleRunning) {
      const tracked = quests.getTrackedObjective(player.position, finaleDone);
      ui.updateObjectiveCard(tracked, player.renderPosition, player.renderNormal, follow.forward);
    }

    ui.setPrompt(computeContextPrompt());
    ui.update(
      rawDt,
      cast.cats,
      camera,
      player.renderPosition,
      phase === 'playing' && !inOverview && !ui.scrollOpen,
    );

    worldCanvas.dataset.gameState = JSON.stringify(buildGameState());
  }
  requestAnimationFrame(frame);
}

boot().catch(err => console.error('Xiaomo Ink Planet boot failed:', err));
