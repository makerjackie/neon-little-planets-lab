import './style.css';
import { Color, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import {
  dir, DISTRICT_MAP, PLANET_RADIUS, resolveDistrict, SEA_RADIUS,
  type DistrictId, type StationId, type UpgradeId,
} from './chapter/data';
import type { ActiveBeaconSpec, OrderItem, SurfaceAnchor } from './contracts';
import { createWorld } from './world';
import { CITY_PALETTE } from './world/palette';
import { createSky } from './sky';
import { createDeliveryFx } from './fx';
import { createDeliverySound } from './audio';
import { createPedestrians } from './character/pedestrians';
import { createTraffic } from './character/traffic';
import { Player } from './player';
import { DeliveryOrderEngine, FOOT_CLIMB_BONUS } from './sim/orders';
import { FollowCamera } from './camera';
import { globeQuaternion, OverviewCamera, OVERVIEW_DISTANCE } from './overview/camera';
import { placeArrival, type StandProbe } from './overview/places';
import { createPlanetLighting } from './lighting';
import { createPlanetShadows } from './shadows';
import { createInkRenderer } from './render';
import { AdaptiveQuality } from './performance';
import { revivalUniforms } from './art/revival';
import { syncPointLights, toonShared } from './art/toon';
import { DeliveryUI, type ContextPromptSpec } from './ui';
import { advanceOnSphere, sphereTangent } from './sphere';

const TITLE_FRAMING_NORMAL = dir(6, 2);
const METERS_PER_UNIT = 2.2;

const DISTRICT_STATION_MAP: Record<DistrictId, StationId> = {
  nightmarket: 'shop_bbq',
  village: 'drop_village',
  cbd: 'drop_cbd',
  subway: 'shop_store',
  apartments: 'drop_apartments',
  coast: 'drop_coast',
};

const ui = new DeliveryUI(document.querySelector<HTMLElement>('#ui')!);
const sound = createDeliverySound();

async function boot() {
  ui.setLoadingProgress(18, '点亮深夜街区霓虹……');

  const worldCanvas = document.querySelector<HTMLCanvasElement>('#world')!;
  const scene = new Scene();
  scene.background = new Color(CITY_PALETTE.skyZenith);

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
  renderer.setSize(innerWidth, innerHeight);
  renderer.outputColorSpace = 'srgb';

  const camera = new PerspectiveCamera(46, innerWidth / innerHeight, 0.1, 220);
  scene.add(new HemisphereLight('#a8c4e8', '#1f2b48', 1.48));
  const sunlight = new DirectionalLight('#f8e4bc', 1.85);
  sunlight.position.copy(toonShared.uLightPosition.value);
  scene.add(sunlight);

  revivalUniforms.uForceAlive.value = 1;
  revivalUniforms.uGlobalLife.value = 1;

  ui.setLoadingProgress(45, '铺设环城柏油路与夜市摊位……');
  const world = await createWorld(renderer);
  const sky = createSky();
  const fx = createDeliveryFx();
  scene.add(world.group, world.dynamicGroup, sky.mesh, fx.group);
  world.group.updateMatrixWorld(true);

  ui.setLoadingProgress(72, '袋鼠骑手与环城车流就位……');
  const player = new Player(world, world.anchors.spawn.normal.clone());
  const standProbe: StandProbe = {
    collision: player.physics.collision,
    sampleRadius: n => world.sampleRadius(n),
    isWater: p => world.isWater(p),
  };
  const placeAtSpawn = () => {
    const pos = world.anchors.spawn.position.clone().addScaledVector(world.anchors.spawn.normal, 0.05);
    player.restorePose(pos, world.anchors.spawn.forward);
    player.riding = true;
    player.parkedScooter.hide();
  };
  placeAtSpawn();
  scene.add(player.group, player.parkedScooter.group);

  const pedestrians = createPedestrians(world, player.physics.collision);
  const traffic = createTraffic(world, player.physics.collision);
  scene.add(pedestrians.group, traffic.group);

  const orders = new DeliveryOrderEngine();
  player.setUpgrades(orders.stats.upgrades);

  const follow = new FollowCamera(camera);
  follow.reset(player, world);

  const overview = new OverviewCamera();
  const titleOrbitDistance = () => {
    const aspectScale = Math.max(1, 0.95 / Math.max(0.45, innerWidth / innerHeight));
    return Math.min(OVERVIEW_DISTANCE.max, 68.5 * Math.min(1.06, aspectScale));
  };
  overview.aim(TITLE_FRAMING_NORMAL, new Vector3(0, 1, 0), titleOrbitDistance());

  ui.setLoadingProgress(88, '校准街灯阴影与导航罗盘……');
  const shadows = createPlanetShadows(renderer, scene, sunlight);
  const lighting = createPlanetLighting(scene, sunlight);
  lighting.reset(player.position, player.normal, player.forward);
  const ink = await createInkRenderer(renderer, scene, camera);
  const quality = new AdaptiveQuality(maximumDPR, maximumDPR);

  let phase: 'title' | 'playing' = 'title';
  let inOverview = false;
  let currentDistrict: DistrictId = resolveDistrict(player.normal);
  let elapsed = 0;
  let fps = 60;
  let wasBoosting = false;
  let stepAudioTimer = 0;
  let honkCooldown = 0;

  const worldUp = new Vector3(0, 1, 0);
  const headlightPos = new Vector3();

  // Input state
  const keys = new Set<string>();
  let dragging = false;
  let titleUserDragged = false;
  let lastX = 0;
  let lastY = 0;

  const interactionRadius = () => (orders.stats.upgrades.radar ? 4.6 : 3.5);

  const surfaceMeters = (fromNorm: Vector3, toNorm: Vector3): number => {
    const dot = Math.max(-1, Math.min(1, fromNorm.dot(toNorm)));
    return Math.acos(dot) * PLANET_RADIUS * METERS_PER_UNIT;
  };

  const syncBeacons = () => {
    const beacons: ActiveBeaconSpec[] = [];
    for (const order of orders.activeOrders) {
      const isPickup = order.phase === 'to_pickup';
      const stationId = isPickup ? order.pickupStation : order.dropoffStation;
      const anchor = world.anchors.stations[stationId];
      if (!anchor) continue;
      beacons.push({
        id: `${order.id}:${order.phase}`,
        stationId,
        kind: isPickup ? 'pickup' : 'dropoff',
        position: anchor.position.clone(),
        normal: anchor.normal.clone(),
        label: isPickup ? order.pickupName : order.dropoffName,
      });
    }
    fx.setBeacons(beacons);
    player.setHasCargo(orders.carriedOrders.length > 0);
  };
  syncBeacons();

  /** Select the closest active order target for the floating 3D neon directional compass chevron. */
  const syncCompassTarget = () => {
    if (phase !== 'playing' || inOverview) {
      player.setGuideTarget(null, null);
      return;
    }
    let bestAnchor: SurfaceAnchor | null = null;
    let bestKind: 'pickup' | 'dropoff' | null = null;
    let bestDist = Infinity;
    for (const order of orders.activeOrders) {
      const kind = order.phase === 'to_pickup' ? 'pickup' : 'dropoff';
      const stationId = kind === 'pickup' ? order.pickupStation : order.dropoffStation;
      const anchor = world.anchors.stations[stationId];
      if (!anchor) continue;
      const d = anchor.position.distanceTo(player.renderPosition);
      if (d < bestDist) {
        bestDist = d;
        bestAnchor = anchor;
        bestKind = kind;
      }
    }
    if (bestAnchor && bestKind) {
      player.setGuideTarget(bestAnchor.position, bestKind);
    } else {
      player.setGuideTarget(null, null);
    }
  };

  const captureSnapshot = (): string => {
    ink.render(0);
    return worldCanvas.toDataURL('image/png');
  };

  const openSettlementCard = () => {
    const snapshot = captureSnapshot();
    ui.openReceipt({
      snapshotDataUrl: snapshot,
      stats: { ...orders.stats, upgrades: { ...orders.stats.upgrades } },
      riderTitle: orders.riderTitle(),
      onContinue: () => {
        ui.showToast('自由夜骑模式已开启！继续全城抢单冲高分！', 'gold', 2.8);
      },
    });
  };

  const triggerRouteGuide = (orderId?: string) => {
    const targetOrder: OrderItem | undefined = orderId
      ? orders.activeOrders.find(o => o.id === orderId)
      : orders.activeOrders[0];
    if (targetOrder) {
      const isPickup = targetOrder.phase === 'to_pickup';
      const stationId = isPickup ? targetOrder.pickupStation : targetOrder.dropoffStation;
      const anchor = world.anchors.stations[stationId];
      if (anchor) {
        fx.triggerRouteGuide(
          player.renderPosition,
          player.renderNormal,
          anchor.normal,
          isPickup ? 'pickup' : 'dropoff',
        );
        return true;
      }
    }
    const avail = orders.availableOrders[0];
    if (avail) {
      const anchor = world.anchors.stations[avail.pickupStation];
      if (anchor) {
        fx.triggerRouteGuide(player.renderPosition, player.renderNormal, anchor.normal, 'pickup');
        return true;
      }
    }
    return false;
  };

  const findNearestOrderAction = (): {
    order: OrderItem;
    kind: 'pickup' | 'dropoff';
    anchor: SurfaceAnchor;
    dist: number;
  } | null => {
    const radius = interactionRadius();
    let best: { order: OrderItem; kind: 'pickup' | 'dropoff'; anchor: SurfaceAnchor; dist: number } | null = null;
    for (const order of orders.activeOrders) {
      const kind = order.phase === 'to_pickup' ? 'pickup' : 'dropoff';
      const stationId = kind === 'pickup' ? order.pickupStation : order.dropoffStation;
      const anchor = world.anchors.stations[stationId];
      if (!anchor) continue;
      const d = anchor.position.distanceTo(player.position);
      if (d <= radius && (!best || d < best.dist)) {
        best = { order, kind, anchor, dist: d };
      }
    }
    return best;
  };

  const triggerHonk = () => {
    sound.unlock();
    if (phase !== 'playing' || inOverview || ui.isReceiptOpen) return;
    if (honkCooldown > 0) return;
    honkCooldown = 0.35;
    sound.cue('horn');
    player.triggerHonk();
    const waved = pedestrians.onHonk(player.position);
    const cars = traffic.onHonk(player.position);
    triggerRouteGuide();
    if (waved > 0 || cars > 0) {
      const msg = waved > 0
        ? `嘀嘀！${waved} 位市民招手致意，寻路光束已发射！`
        : `嘀嘀！前方车辆礼让，寻路光束已发射！`;
      ui.showToast(msg, 'info', 2.2);
    }
  };

  const triggerToggleRide = () => {
    sound.unlock();
    if (phase !== 'playing' || inOverview || ui.isReceiptOpen) return;
    const res = player.toggleRide();
    sound.cue('dismount');
    fx.burst(player.position, player.normal, res.riding ? 0xffc928 : 0x3ce3dd, 14);
    if (!res.riding) {
      ui.showToast('小黄车已支脚撑双闪停靠，快步上楼送单！', 'info', 2.4);
    } else if (res.summoned) {
      ui.showToast('小黄车闪现到位！继续冲单！', 'gold', 2.2);
    } else {
      ui.showToast('跨回袋鼠小黄车！拧把出发！', 'gold', 2.0);
    }
  };

  const triggerAcceptOrder = (orderId?: string): OrderItem | null => {
    sound.unlock();
    const id = orderId ?? orders.availableOrders[0]?.id;
    if (!id) return null;
    if (!orders.canAcceptMore()) {
      ui.showToast('餐箱最多同时装 2 单，先送完手头的吧！', 'warn', 2.4);
      return null;
    }
    const accepted = orders.acceptOrder(id);
    if (!accepted) return null;
    sound.cue('new_order');
    syncBeacons();
    triggerRouteGuide(accepted.id);
    ui.showToast(`抢单成功！${accepted.icon} ${accepted.dish} → 前往 ${accepted.pickupName}`, 'gold', 2.6);
    return accepted;
  };

  const triggerInteract = (): boolean => {
    sound.unlock();
    if (phase !== 'playing' || inOverview || ui.isReceiptOpen) return false;
    const target = findNearestOrderAction();
    if (!target) return false;

    if (target.kind === 'pickup') {
      const picked = orders.pickupOrder(target.order.id);
      if (!picked) return false;
      sound.cue('pickup');
      player.triggerPickupBounce();
      fx.burst(target.anchor.position, target.anchor.normal, 0xffca52, 24);
      // Pop lively merchant banter bubble right over the food stall!
      ui.spawnWorldBubble(
        `merchant_${picked.pickupStation}`,
        picked.pickupBanter,
        target.anchor.position,
        target.anchor.normal,
        3.6,
        'merchant',
        2.15,
      );
      syncBeacons();
      triggerRouteGuide(picked.id);
      const footHint = picked.requireFoot ? ' · 到楼下按 F 爬楼 +¥4' : '';
      ui.showToast(`已取餐 ${picked.icon} ${picked.dish} → 送往 ${picked.dropoffName}${footHint}`, 'gold', 2.8);
      return true;
    }

    const deliveredOnFoot = !player.riding;
    const outcome = orders.deliverOrder(target.order.id, deliveredOnFoot);
    if (!outcome) return false;
    sound.cue('deliver');
    if (outcome.stars === 5) {
      sound.cue('five_star');
      fx.burst(target.anchor.position, target.anchor.normal, 0xffd84d, 34);
    } else {
      fx.burst(target.anchor.position, target.anchor.normal, 0x37f08b, 22);
    }
    syncBeacons();

    if (outcome.footBonus > 0) {
      ui.spawnWorldBubble(
        `foot_${Date.now()}`,
        `🏃 爬楼辛苦费 +¥${outcome.footBonus}`,
        player.renderPosition,
        player.renderNormal,
        2.1,
        'bonus',
        1.75,
      );
    }

    if (outcome.rushHourJustStarted) {
      world.setRushHour?.(true);
      sound.cue('upgrade');
      ui.showToast('🌙 午夜爆单高峰开启！打赏翻倍 · 豪华深夜大单已解锁！', 'gold', 3.4);
    } else {
      ui.showToast(
        `+¥${outcome.totalEarned} · ${outcome.review}`,
        outcome.stars === 5 ? 'gold' : 'green',
        3.0,
      );
    }

    if (outcome.shiftJustCompleted) {
      sound.cue('shift_done');
      setTimeout(() => {
        if (!ui.isReceiptOpen) openSettlementCard();
      }, 650);
    } else if (orders.activeOrders.length > 0) {
      triggerRouteGuide();
    }
    return true;
  };

  const triggerBuyUpgrade = (id: UpgradeId): boolean => {
    sound.unlock();
    const spec = orders.buyUpgrade(id);
    if (!spec) {
      if (!orders.stats.upgrades[id]) {
        ui.showToast('余额还差一点点，连送好评赚打赏再来！', 'warn', 2.4);
      }
      return false;
    }
    player.setUpgrades(orders.stats.upgrades);
    sound.cue('upgrade');
    fx.burst(player.position, player.normal, 0x3ce3dd, 28);
    ui.showToast(`改装成功！${spec.icon} ${spec.name}：${spec.summary}`, 'gold', 2.8);
    return true;
  };

  const placeSafelyNearAnchor = (anchor: SurfaceAnchor, offsetDist = 1.6) => {
    const up = anchor.normal.clone().normalize();
    const fwd = sphereTangent(up, anchor.forward);
    const col = player.physics.collision;

    const angles = [0, Math.PI, Math.PI / 2, -Math.PI / 2, Math.PI / 4, -Math.PI / 4, (3 * Math.PI) / 4, -(3 * Math.PI) / 4];
    for (const dist of [offsetDist, 0.8, 2.4, 3.2]) {
      for (const ang of angles) {
        const moveDir = fwd.clone().applyAxisAngle(up, ang);
        const step = advanceOnSphere(up, moveDir, moveDir, dist, world.radius);
        const r = world.sampleRadius(step.normal);
        if (!Number.isFinite(r) || r < SEA_RADIUS + 0.14) continue;
        const hit = col.supportAt(step.normal.clone().multiplyScalar(r + 3.0), step.normal, 4.2);
        const pos = hit && hit.normal.dot(step.normal) > 0.78 && hit.point.length() <= r + 1.25
          ? hit.point.clone().addScaledVector(step.normal, 0.06)
          : step.normal.clone().multiplyScalar(r + 0.06);
        if (world.isWater(pos) || pos.length() < SEA_RADIUS + 0.1) continue;
        if (col.penetration(pos, step.normal, player.height, player.physics.radius) < 0.03) {
          const faceBeacon = sphereTangent(step.normal, anchor.position.clone().sub(pos));
          player.restorePose(pos, faceBeacon);
          return;
        }
      }
    }
    player.restorePose(anchor.position.clone().addScaledVector(up, 0.08), fwd);
  };

  const gotoStation = (stationId: StationId) => {
    const anchor = world.anchors.stations[stationId];
    if (!anchor) return false;
    placeSafelyNearAnchor(anchor, 1.5);
    currentDistrict = resolveDistrict(player.normal);
    inOverview = false;
    overview.cancel();
    ui.setOverviewMode(false);
    follow.reset(player, world);
    return true;
  };

  const gotoDistrict = (districtId: DistrictId) => {
    const meta = DISTRICT_MAP[districtId];
    if (!meta) return false;

    const arrival = placeArrival(standProbe, world.anchors, districtId, world.radius);
    if (arrival) {
      player.restorePose(arrival.position, arrival.forward);
    } else {
      const anchor = world.anchors.stations[DISTRICT_STATION_MAP[districtId]];
      if (anchor) {
        placeSafelyNearAnchor(anchor, 1.8);
      } else {
        const n = dir(meta.lat, meta.lon);
        player.reset(n);
      }
    }

    currentDistrict = districtId;
    inOverview = false;
    overview.cancel();
    ui.setOverviewMode(false);
    follow.reset(player, world);
    follow.arrive(0.55);
    ui.showToast(`已抵达 ${meta.name} · ${meta.tagline}`, 'info', 2.4);
    return true;
  };

  const setOverview = (next: boolean) => {
    if (phase !== 'playing' || ui.isReceiptOpen) return;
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
      overview.fly(camera, () => targetPose, 0.65, () => {
        overview.aim(targetNormal, worldUp, dist);
      });
    } else {
      overview.cancel();
      follow.reset(player, world);
    }
    ui.setOverviewMode(inOverview);
  };

  // Player physics callbacks
  player.onRampJump = (ramp, pos, norm) => {
    const bonus = orders.awardRampJump();
    sound.cue('jump');
    sound.cue('coin');
    fx.burst(pos, norm, 0xffc928, 24);
    const label = ramp.name ? ` · ${ramp.name}` : '';
    const shockNote = orders.stats.upgrades.shockbox ? '（云台稳如泰山）' : '';
    ui.showToast(`🚀 捷径飞跃${label} +¥${bonus}${shockNote}`, 'gold', 2.4);
    ui.spawnWorldBubble(`ramp_${Date.now()}`, `🚀 捷径飞跃 +¥${bonus}`, pos, norm, 1.9, 'bonus', 1.8);
  };

  player.onImpact = (severity, pos, norm, fromRampJump) => {
    const notice = orders.applyImpact(severity, fromRampJump);
    if (notice) {
      sound.cue('spill_warn');
      fx.burst(pos, norm, 0xff8a3d, 18);
      ui.showToast(notice.message, 'warn', 2.6);
    }
  };

  player.onWadeRipple = (pos, norm, withSplashSound) => {
    fx.emitRipple(pos, norm);
    if (withSplashSound) sound.cue('splash');
  };

  player.onWaterRescue = (pos, norm) => {
    sound.cue('splash');
    fx.emitRipple(pos, norm);
    fx.burst(pos, norm, 0x3ce3dd, 20);
    ui.showToast('海风轻轻把你和小黄车送回岸边啦！', 'info', 2.6);
    follow.reset(player, world);
  };

  // Wire UI actions
  ui.onStart = () => {
    sound.unlock();
    phase = 'playing';
    inOverview = false;
    overview.cancel();
    ui.enterPlayingView();
    follow.reset(player, world);
    follow.arrive(0.65);
    sound.cue('new_order');
    syncBeacons();
    triggerRouteGuide();
    ui.showToast('开工大吉！跟随悬浮箭头前往老张炭火烧烤按 E 取餐！', 'gold', 3.0);
  };
  ui.onAcceptOrder = id => { triggerAcceptOrder(id); };
  ui.onGuideOrder = id => {
    sound.unlock();
    sound.cue('horn');
    triggerRouteGuide(id);
    ui.showToast('导航光束已发射！顺着霓虹箭头全速冲刺！', 'info', 2.2);
  };
  ui.onInteract = () => { triggerInteract(); };
  ui.onHonk = () => { triggerHonk(); };
  ui.onToggleRide = () => { triggerToggleRide(); };
  ui.onToggleOverview = () => { setOverview(!inOverview); };
  ui.onTravelDistrict = d => { gotoDistrict(d); };
  ui.onBuyUpgrade = id => { triggerBuyUpgrade(id); };
  ui.onToggleMute = () => {
    sound.unlock();
    sound.setMuted(!sound.isMuted());
    ui.setMuted(sound.isMuted());
  };

  // Keyboard bindings
  addEventListener('keydown', e => {
    const code = e.code;
    keys.add(code);
    sound.unlock();

    if (ui.isReceiptOpen) {
      if (code === 'Escape') ui.closeReceipt();
      return;
    }

    if (phase === 'playing') {
      if (code === 'KeyE') {
        e.preventDefault();
        triggerInteract();
      } else if (code === 'KeyR' || code === 'KeyH') {
        e.preventDefault();
        triggerHonk();
      } else if (code === 'KeyF') {
        e.preventDefault();
        triggerToggleRide();
      } else if (code === 'KeyU') {
        e.preventDefault();
        if (!inOverview) ui.setUpgradeOpen(!ui.isUpgradeOpen);
      } else if (code === 'KeyM') {
        e.preventDefault();
        setOverview(!inOverview);
      } else if (code === 'Space' && !inOverview && player.grounded) {
        sound.cue('jump');
      } else if (code === 'Escape') {
        if (ui.isUpgradeOpen) ui.setUpgradeOpen(false);
        else if (inOverview) setOverview(false);
      }
    }
  });
  addEventListener('keyup', e => keys.delete(e.code));

  // Pointer orbit & zoom
  worldCanvas.addEventListener('pointerdown', e => {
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
    } else {
      follow.orbit(dx, dy);
    }
  });
  worldCanvas.addEventListener('wheel', e => {
    if (inOverview || phase === 'title') overview.zoom(Math.exp(e.deltaY * 0.001));
    else follow.zoom(e.deltaY);
  }, { passive: true });

  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    ink.resize(innerWidth, innerHeight);
  });

  const buildStateSnapshot = () => ({
    phase,
    inOverview,
    district: currentDistrict,
    riding: player.riding,
    boosting: player.boosting,
    speedKmh: player.speedKmh,
    money: orders.stats.money,
    tips: orders.stats.tips,
    delivered: orders.stats.delivered,
    goal: orders.stats.goal,
    fiveStars: orders.stats.fiveStars,
    streak: orders.stats.streak,
    bestStreak: orders.stats.bestStreak,
    nearMisses: orders.stats.nearMisses,
    rushHour: orders.stats.rushHour,
    spills: orders.stats.spills,
    trafficCount: traffic.vehicles.length,
    pedestrianCount: pedestrians.pedestrians.length,
    activeOrders: orders.activeOrders.map(o => ({
      id: o.id,
      dish: o.dish,
      phase: o.phase,
      requireFoot: !!o.requireFoot,
      quality: Math.round(o.quality),
      timeLeft: Math.round(o.timeLeft),
    })),
    availableOrders: orders.availableOrders.map(o => ({ id: o.id, dish: o.dish, pay: o.pay })),
    upgrades: { ...orders.stats.upgrades },
    receiptOpen: ui.isReceiptOpen,
    rescueCount: player.rescueCount,
    isWater: player.isWater,
    rampsJumped: orders.stats.rampsJumped,
    fps: Math.round(fps),
    renderStats: ink.stats(),
  });

  // Preserve full QA & Debug hooks (`window.__debug`)
  (window as unknown as { __debug?: Record<string, unknown> }).__debug = {
    camera,
    world,
    player,
    follow,
    overview,
    orders,
    traffic,
    pedestrians,
    state: buildStateSnapshot,
    goto(districtId: DistrictId) {
      if (phase !== 'playing') {
        phase = 'playing';
        ui.enterPlayingView();
      }
      return gotoDistrict(districtId);
    },
    gotoStation(stationId: StationId) {
      if (phase !== 'playing') {
        phase = 'playing';
        ui.enterPlayingView();
      }
      return gotoStation(stationId);
    },
    acceptOrder(id?: string) {
      if (phase !== 'playing') {
        phase = 'playing';
        ui.enterPlayingView();
      }
      return triggerAcceptOrder(id);
    },
    interact() {
      if (phase !== 'playing') {
        phase = 'playing';
        ui.enterPlayingView();
      }
      return triggerInteract();
    },
    honk() {
      if (phase !== 'playing') {
        phase = 'playing';
        ui.enterPlayingView();
      }
      honkCooldown = 0;
      triggerHonk();
    },
    toggleRide() {
      if (phase !== 'playing') {
        phase = 'playing';
        ui.enterPlayingView();
      }
      triggerToggleRide();
      return player.riding;
    },
    buyUpgrade(id: UpgradeId) {
      return triggerBuyUpgrade(id);
    },
    triggerRushHour() {
      orders.forceTriggerRushHour();
      world.setRushHour?.(true);
      ui.showToast('🌙 午夜爆单高峰开启！打赏翻倍 · 豪华深夜大单已解锁！', 'gold', 3.2);
      return buildStateSnapshot();
    },
    completeShift() {
      if (phase !== 'playing') {
        phase = 'playing';
        ui.enterPlayingView();
      }
      orders.forceCompleteShift();
      world.setRushHour?.(true);
      sound.cue('shift_done');
      openSettlementCard();
      return buildStateSnapshot();
    },
    setHudHidden(hidden: boolean) {
      ui.setHidden(!!hidden);
    },
    hideUi(hidden: boolean) {
      ui.setHidden(!!hidden);
    },
    setOverview(active: boolean) {
      if (phase !== 'playing') {
        phase = 'playing';
        ui.enterPlayingView();
      }
      if (active) {
        inOverview = true;
        overview.aim(TITLE_FRAMING_NORMAL, worldUp, titleOrbitDistance());
        ui.setOverviewMode(true);
      } else {
        inOverview = false;
        overview.cancel();
        follow.reset(player, world);
        ui.setOverviewMode(false);
      }
    },
    setPhase(p: 'title' | 'playing') {
      phase = p;
      if (p === 'title') {
        inOverview = false;
        titleUserDragged = false;
        overview.aim(TITLE_FRAMING_NORMAL, worldUp, titleOrbitDistance());
        ui.enterTitleView();
      } else {
        ui.enterPlayingView();
        follow.reset(player, world);
      }
    },
    teleport(lat: number, lon: number, faceLat?: number, faceLon?: number) {
      const n = dir(lat, lon);
      const fwd = faceLat !== undefined && faceLon !== undefined
        ? sphereTangent(n, dir(faceLat, faceLon).sub(n))
        : sphereTangent(n);
      player.reset(n, fwd);
      follow.reset(player, world);
      currentDistrict = resolveDistrict(player.normal);
    },
    orbit(dx: number, dy: number) { follow.orbit(dx, dy); },
    zoom(delta: number) { follow.zoom(delta); },
    release() {
      inOverview = false;
      ui.setOverviewMode(false);
    },
    renderStats() { return ink.stats(); },
  };

  ui.markReady();

  let previous = performance.now();
  function frame(now: number) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, Math.max(0.001, (now - previous) / 1000));
    previous = now;
    elapsed += dt;
    fps += (1 / dt - fps) * 0.08;
    if (honkCooldown > 0) honkCooldown = Math.max(0, honkCooldown - dt);

    const keyX = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const keyY = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const inputX = Math.abs(keyX) > 0.01 ? keyX : ui.touchInput.x;
    const inputY = Math.abs(keyY) > 0.01 ? keyY : ui.touchInput.y;
    const wantTurbo = keys.has('ShiftLeft') || keys.has('ShiftRight') || ui.touchInput.turbo;
    const wantJump = keys.has('Space') || ui.touchInput.jump;

    const canMove = phase === 'playing' && !inOverview && !ui.isReceiptOpen;

    syncCompassTarget();
    player.update(dt, {
      x: canMove ? inputX : 0,
      y: canMove ? inputY : 0,
      turbo: canMove && wantTurbo,
      jump: canMove && wantJump,
    }, follow.forward);

    if (canMove) {
      orders.tick(dt);
    }

    // Live moving city traffic + arcade near-miss reward (`⚡ 极限超车 +¥3`)!
    const trafficRes = traffic.update(
      dt,
      elapsed,
      player.renderPosition,
      player.renderForward,
      canMove ? player.speed : 0,
      player.riding && canMove,
    );
    if (canMove && trafficRes.bump) {
      player.applyTrafficBump(trafficRes.bump.pushDir);
      sound.cue('horn');
      fx.burst(trafficRes.bump.position, trafficRes.bump.normal, 0xff8a3d, 14);
      ui.showToast(`小心擦碰 ${trafficRes.bump.vehicleName}！`, 'warn', 2.0);
    } else if (canMove && trafficRes.nearMiss) {
      const bonus = orders.awardNearMiss();
      sound.cue('coin');
      fx.burst(trafficRes.nearMiss.position, trafficRes.nearMiss.normal, 0x3ce3dd, 18);
      ui.showToast(`⚡ 极限超车 +¥${bonus}`, 'gold', 2.2);
      ui.spawnWorldBubble(
        `nm_${Date.now()}`,
        `⚡ 极限超车 +¥${bonus}`,
        trafficRes.nearMiss.position,
        trafficRes.nearMiss.normal,
        1.7,
        'bonus',
        1.7,
      );
    }

    // Audio velocity & turbo/footstep cues
    const speedRatio = Math.min(1.4, player.speed / (player.riding ? 10.5 : 4.8));
    sound.setSpeed(canMove ? speedRatio : 0, player.riding && canMove, player.boosting && canMove);
    if (player.boosting && !wasBoosting) {
      sound.cue('turbo');
    }
    wasBoosting = player.boosting;

    if (canMove && !player.riding && player.grounded && player.speed > 0.85) {
      stepAudioTimer -= dt;
      if (stepAudioTimer <= 0) {
        sound.cue('step');
        stepAudioTimer = 0.28;
      }
    } else {
      stepAudioTimer = 0.08;
    }

    const nextDistrict = resolveDistrict(player.normal);
    if (nextDistrict !== currentDistrict) {
      currentDistrict = nextDistrict;
    }

    toonShared.uFocus.value.copy(player.renderPosition).addScaledVector(player.renderNormal, 0.78);
    player.getHeadlightWorldPosition(headlightPos);
    syncPointLights(world.pointLights, player.renderPosition, headlightPos);

    if (phase === 'title') {
      if (!dragging && !titleUserDragged) {
        const swayLat = 6 + Math.sin(elapsed * 0.16) * 2.5;
        const swayLon = 2 + Math.sin(elapsed * 0.11) * 10.5;
        overview.orientation.copy(globeQuaternion(dir(swayLat, swayLon), worldUp));
      }
      overview.update(dt, camera);
      camera.lookAt(0, -3.2, 0);
    } else if (inOverview) {
      overview.update(dt, camera);
    } else {
      follow.update(dt, player, world);
    }

    pedestrians.update(dt, elapsed, player.renderPosition, canMove ? player.speed : 0);
    lighting.update(player.renderPosition, player.renderNormal, player.renderForward, dt);
    sky.update(elapsed, phase === 'title' || inOverview ? undefined : player.renderNormal, player.renderForward);
    world.setView(camera.position);
    world.update(elapsed, dt);
    fx.update({
      time: elapsed,
      dt,
      playerPosition: player.renderPosition,
      playerNormal: player.renderNormal,
      playerForward: player.renderForward,
      playerSpeed: canMove ? player.speed : 0,
      riding: player.riding,
      boosting: player.boosting && canMove,
    });
    shadows.refresh();
    ink.render(dt);

    const nextRatio = quality.update(dt);
    if (nextRatio !== undefined) {
      renderer.setPixelRatio(nextRatio);
      ink.resize(innerWidth, innerHeight);
    }

    // Crisp Messenger-style bottom [E] action card when in range
    const nearest = canMove ? findNearestOrderAction() : null;
    let promptSpec: ContextPromptSpec | null = null;
    if (nearest) {
      if (nearest.kind === 'pickup') {
        promptSpec = {
          kind: 'pickup',
          badge: nearest.order.pickupName,
          label: `取餐：${nearest.order.dish}`,
          sublabel: `${nearest.order.trait}${nearest.order.requireFoot ? ' · 需步行上楼' : ''}`,
        };
      } else {
        promptSpec = {
          kind: 'dropoff',
          badge: nearest.order.dropoffName,
          label: `敲门送达：${nearest.order.dish}`,
          sublabel: nearest.order.requireFoot
            ? (player.riding
              ? `按 F 路边泊车步行上楼可多领 +¥${FOOT_CLIMB_BONUS} 爬楼辛苦费！`
              : `🏃 步行上楼达标！送达额外 +¥${FOOT_CLIMB_BONUS} 爬楼辛苦费`)
            : `基础酬劳 ¥${nearest.order.pay}${orders.stats.rushHour ? ' · 🌙 午夜双倍打赏' : ''}`,
        };
      }
    }
    ui.setPrompt(promptSpec);

    const orderDistances: Record<string, number> = {};
    for (const o of orders.activeOrders) {
      const sid = o.phase === 'to_pickup' ? o.pickupStation : o.dropoffStation;
      const anchor = world.anchors.stations[sid];
      if (anchor) {
        orderDistances[o.id] = surfaceMeters(player.renderNormal, anchor.normal);
      }
    }

    ui.syncHud({
      district: currentDistrict,
      riding: player.riding,
      boosting: player.boosting,
      speedKmh: player.speedKmh,
      turboBattery: player.turboBattery,
      stats: orders.stats,
      activeOrders: orders.activeOrders,
      availableOrders: orders.availableOrders,
      orderDistances,
      canAcceptMore: orders.canAcceptMore(),
      affordableUpgrade: orders.hasAffordableUpgrade(),
    });
    ui.updateFrame(dt, camera, pedestrians.pedestrians, currentDistrict);

    worldCanvas.dataset.gameState = JSON.stringify(buildStateSnapshot());
  }
  requestAnimationFrame(frame);
}

boot().catch(err => console.error('Delivery Planet boot failed:', err));
