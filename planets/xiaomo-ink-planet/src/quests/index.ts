import {
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { overlayBlending } from '../art/blend';
import { createToonMaterial } from '../art/toon';
import { CAT_PROFILES, DISTRICT_MAP, type CatId, type DistrictId } from '../chapter/data';
import type { CollectibleSpot, InkFx, InkPropHandle, InkSound, SurfaceAnchor, World } from '../contracts';
import type { InkCatCast } from '../character/cast';
import { markEffect } from '../fx/shared';
import { sphereOrientation, sphereTangent } from '../sphere';
import { INK_PALETTE } from '../world/palette';

export type QuestStatus = 'available' | 'active' | 'completed';

export interface CatQuestMeta {
  catId: CatId;
  title: string;
  district: DistrictId;
  goal: number;
  unit: string;
  shortObjective: string;
  introLine: string;
  hintLine: string;
  completeLine: string;
}

export interface TrackedObjective {
  kind: 'quest' | 'altar' | 'roam';
  catId?: CatId;
  title: string;
  objective: string;
  progressText: string;
  placeName: string;
  targetPosition: Vector3;
  targetNormal: Vector3;
  accentHex: string;
}

export interface QuestPromptInfo {
  subject: string;
  action: string;
  priority: number;
}

export interface QuestActionResult {
  handled: boolean;
  hitstop?: boolean;
  toast?: string;
  comboLabel?: string;
  recruitedCat?: CatId;
}

export const CAT_QUEST_DEFS: Record<CatId, CatQuestMeta> = {
  baixuan: {
    catId: 'baixuan',
    title: '白宣 · 捉三只墨蝶',
    district: 'bamboo',
    goal: 3,
    unit: '墨蝶',
    shortObjective: '二段跃或按 E 拍爪，捉住竹院飞舞的 3 只金墨蝶',
    introLine: '喵～竹院飞来了三只金墨蝶，帮我捉住它们，我就跟你去看大月亮！',
    hintLine: '金墨蝶就在竹亭屋脊上空飞着呢，二段跃或按 E 都能捉住！',
    completeLine: '哇～三只墨蝶全捉到啦！好呀，我跟着小墨去观月亭！',
  },
  qingdai: {
    catId: 'qingdai',
    title: '青黛 · 摇铃逗锦鲤',
    district: 'koipond',
    goal: 2,
    unit: '锦鲤跃',
    shortObjective: '拍响池边铜铃（E）或在浅墨池踏水，逗朱砂锦鲤跃过石桥',
    introLine: '小墨！拍响池边这盏铜铃，或者下浅池踩水，就能看锦鲤跃石桥啦！',
    hintLine: '再拍一次池边铜铃（E），或去浅墨池里踩踩水花吧！',
    completeLine: '太好看啦，朱砂锦鲤真的跃过石桥了！走吧，我排进屋顶猫队！',
  },
  zhusha: {
    catId: 'zhusha',
    title: '朱砂 · 飞檐三连拍',
    district: 'plumlane',
    goal: 3,
    unit: '捣蛋',
    shortObjective: '按 E 拍翻 3 件屋顶花盆、砚台、晾鱼架或纸灯笼',
    introLine: '嘿嘿小墨！敢不敢和我比比拍翻 3 件屋顶小物件？痛快我就跟你走！',
    hintLine: '梅枝鱼架这片花盆和鱼架多得很，按 E 痛快连拍 3 下吧！',
    completeLine: '哈哈哈哈太解气了！飞檐捣蛋王算我一个，冲鸭！',
  },
  jiaomo: {
    catId: 'jiaomo',
    title: '焦墨 · 踏笔收墨珠',
    district: 'brushridge',
    goal: 5,
    unit: '墨珠',
    shortObjective: '沿巨型竹节毛笔奔跑跳跃，收集笔身 5 颗流光墨珠',
    introLine: '哼，敢走上这管大毛笔的猫不多——把笔身上的 5 颗墨珠全收了再说！',
    hintLine: '顺着巨型毛笔笔杆往笔锋跑，碰一碰就能收齐 5 颗墨珠！',
    completeLine: '唔……居然真的全收齐了。哼，那我就勉为其难跟在你尾巴后头吧！',
  },
};

const CAT_ACCENTS: Record<CatId, string> = {
  baixuan: '#7b9da2',
  qingdai: '#4b6c88',
  zhusha: '#d86637',
  jiaomo: '#c43b2b',
};

const FALLBACK_PAGE_POEMS: { title: string; poem: string }[] = [
  { title: '飞檐残页·壹', poem: '一团浓墨落青瓦，半卷宣纸映月来。' },
  { title: '竹风残页·贰', poem: '风摇翠竹墨蝶舞，闲看雪猫卧凉亭。' },
  { title: '墨池残页·叁', poem: '浅池石桥朱鲤跃，一缕青黛入画屏。' },
  { title: '红梅残页·肆', poem: '老梅斜探飞檐角，橘影一爪落花香。' },
  { title: '巨笔残页·伍', poem: '巨毫横架苍山脊，敢踏笔锋几只猫。' },
];

interface ButterflyItem {
  anchor: SurfaceAnchor;
  group: Group;
  leftWing: Mesh;
  rightWing: Mesh;
  halo: Mesh;
  position: Vector3;
  normal: Vector3;
  caught: boolean;
  phase: number;
}

interface DewdropItem {
  anchor: SurfaceAnchor;
  group: Group;
  ring: Mesh;
  halo: Mesh;
  position: Vector3;
  normal: Vector3;
  collected: boolean;
  phase: number;
}

interface SecretPageItem {
  spot: CollectibleSpot;
  group: Group;
  scrollBody: Group;
  halo: Mesh;
  position: Vector3;
  normal: Vector3;
  collected: boolean;
  phase: number;
}

interface ChimeBeacon {
  anchor: SurfaceAnchor;
  group: Group;
  bellGroup: Group;
  ring: Mesh;
  halo: Mesh;
  position: Vector3;
  normal: Vector3;
  swingEnergy: number;
}

/** Create a soft MRT-safe additive glow halo disc (`overlayBlending(mat, true)` + `markEffect`). */
function createGlowDisc(radius: number, colorHex: number, opacity: number): Mesh {
  const geo = new RingGeometry(radius * 0.12, radius, 24);
  const mat = new MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity,
    side: DoubleSide,
    depthWrite: false,
  });
  overlayBlending(mat, true);
  mat.userData.noOutline = true;
  const mesh = new Mesh(geo, mat);
  markEffect(mesh);
  return mesh;
}

/** Build an animated 3D black-and-gold Chinese ink butterfly for Quest 1 (白宣). */
function buildInkButterflyMesh(): { group: Group; leftWing: Mesh; rightWing: Mesh; halo: Mesh } {
  const group = new Group();
  group.name = 'QuestInkButterfly';

  const wingShape = new Shape();
  wingShape.moveTo(0, 0);
  wingShape.bezierCurveTo(0.14, 0.24, 0.34, 0.20, 0.28, 0.04);
  wingShape.bezierCurveTo(0.24, -0.02, 0.14, -0.04, 0.18, -0.14);
  wingShape.bezierCurveTo(0.12, -0.22, 0.03, -0.14, 0, -0.05);
  wingShape.closePath();
  const wingGeo = new ShapeGeometry(wingShape, 14);

  const wingMat = new MeshBasicMaterial({
    color: '#1e2026',
    side: DoubleSide,
  });
  wingMat.userData.noOutline = true;

  const goldAccentShape = new Shape();
  goldAccentShape.absarc(0.15, 0.08, 0.055, 0, Math.PI * 2, false);
  const goldAccentGeo = new ShapeGeometry(goldAccentShape, 12);
  const goldMat = new MeshBasicMaterial({
    color: '#f7d87c',
    side: DoubleSide,
  });
  goldMat.userData.noOutline = true;

  const leftWing = new Mesh(wingGeo, wingMat);
  const leftSpot = new Mesh(goldAccentGeo, goldMat);
  leftSpot.position.z = 0.004;
  leftSpot.userData.noOutline = true;
  leftWing.add(leftSpot);
  leftWing.userData.noOutline = true;
  leftWing.rotation.x = Math.PI * 0.5;

  const rightWing = new Mesh(wingGeo, wingMat);
  const rightSpot = new Mesh(goldAccentGeo, goldMat);
  rightSpot.position.z = 0.004;
  rightSpot.userData.noOutline = true;
  rightWing.add(rightSpot);
  rightWing.scale.x = -1;
  rightWing.userData.noOutline = true;
  rightWing.rotation.x = Math.PI * 0.5;

  const torso = new Mesh(new CylinderGeometry(0.016, 0.014, 0.16, 8), goldMat);
  torso.rotation.x = Math.PI * 0.5;
  torso.userData.noOutline = true;

  const halo = createGlowDisc(0.42, 0xf6d578, 0.34);
  halo.rotation.x = -Math.PI * 0.5;

  group.add(torso, leftWing, rightWing, halo);
  group.scale.setScalar(1.18);
  return { group, leftWing, rightWing, halo };
}

/** Build a delicate jewel-like floating ink-dewdrop pearl for Quest 4 (焦墨). */
function buildDewdropMesh(): { group: Group; ring: Mesh; halo: Mesh } {
  const group = new Group();
  group.name = 'QuestInkDewdrop';

  const coreMat = createToonMaterial({
    color: '#1f2229',
    alwaysAlive: true,
    emissive: 0.25,
    hatch: 0,
    name: 'InkDewdropCore',
  });
  coreMat.userData.smoothInkNormal = true;
  const core = new Mesh(new SphereGeometry(0.125, 20, 16), coreMat);
  core.scale.set(0.92, 1.18, 0.92);
  group.add(core);

  const ringMat = new MeshBasicMaterial({
    color: '#f9df8b',
    side: DoubleSide,
  });
  ringMat.userData.noOutline = true;
  const ring = new Mesh(new TorusGeometry(0.20, 0.018, 10, 28), ringMat);
  ring.userData.noOutline = true;
  group.add(ring);

  const halo = createGlowDisc(0.32, 0xf8dc84, 0.30);
  halo.rotation.x = -Math.PI * 0.5;
  group.add(halo);

  return { group, ring, halo };
}

/** Build a glowing rolled Xuan-paper calligraphic seal scroll (`古画残页`). */
function buildSecretPageMesh(): { group: Group; scrollBody: Group; halo: Mesh } {
  const group = new Group();
  group.name = 'SecretCalligraphyPage';

  const scrollBody = new Group();
  const paperMat = createToonMaterial({
    color: '#f8f2e1',
    alwaysAlive: true,
    emissive: 0.36,
    hatch: 0,
    name: 'SecretScrollPaper',
  });
  paperMat.userData.smoothInkNormal = true;

  const woodMat = createToonMaterial({
    color: '#5a3d2b',
    alwaysAlive: true,
    emissive: 0.14,
    hatch: 0,
    name: 'SecretScrollRod',
  });
  woodMat.userData.smoothInkNormal = true;

  const tieMat = new MeshBasicMaterial({ color: INK_PALETTE.vermilion });
  tieMat.userData.noOutline = true;

  const roll = new Mesh(new CylinderGeometry(0.085, 0.085, 0.44, 16), paperMat);
  roll.rotation.z = Math.PI * 0.5;
  const rod = new Mesh(new CylinderGeometry(0.032, 0.032, 0.56, 12), woodMat);
  rod.rotation.z = Math.PI * 0.5;
  const ribbon = new Mesh(new TorusGeometry(0.092, 0.020, 10, 22), tieMat);
  ribbon.rotation.y = Math.PI * 0.5;

  scrollBody.add(roll, rod, ribbon);
  scrollBody.rotation.z = 0.28;
  group.add(scrollBody);

  const halo = createGlowDisc(0.54, 0xf6c968, 0.36);
  halo.rotation.x = -Math.PI * 0.5;
  halo.position.y = -0.18;
  group.add(halo);

  return { group, scrollBody, halo };
}

/** Build a subtle MRT-safe golden chime beacon ring around the world's pondside chime lantern (Quest 2 — 青黛). */
function buildChimeBeaconMesh(): { group: Group; bellGroup: Group; ring: Mesh; halo: Mesh } {
  const group = new Group();
  group.name = 'QuestKoiChimeBeacon';

  // Floating golden sparkle ring orbiting delicately around the world's celadon chime bell (ZERO duplicate bell!)
  const bellGroup = new Group();
  const sparkMat = new MeshBasicMaterial({
    color: '#fae08c',
    transparent: true,
    opacity: 0.72,
    side: DoubleSide,
    depthWrite: false,
  });
  overlayBlending(sparkMat, true);
  sparkMat.userData.noOutline = true;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const dot = new Mesh(new SphereGeometry(0.036, 10, 8), sparkMat);
    dot.position.set(Math.cos(a) * 0.34, 1.32 + (i % 2) * 0.14, Math.sin(a) * 0.34 - 0.56);
    markEffect(dot);
    bellGroup.add(dot);
  }
  group.add(bellGroup);

  const ringMat = new MeshBasicMaterial({
    color: '#f6d479',
    transparent: true,
    opacity: 0.54,
    side: DoubleSide,
    depthWrite: false,
  });
  overlayBlending(ringMat, true);
  ringMat.userData.noOutline = true;
  const ring = new Mesh(new RingGeometry(0.50, 0.68, 28), ringMat);
  ring.rotation.x = -Math.PI * 0.5;
  ring.position.y = 0.05;
  markEffect(ring);
  group.add(ring);

  const halo = createGlowDisc(0.46, 0xf6d479, 0.24);
  halo.rotation.x = -Math.PI * 0.5;
  halo.position.set(0, 1.25, -0.56);
  group.add(halo);

  return { group, bellGroup, ring, halo };
}

/** Build subtle golden-vermilion highlight rings around unknocked plumlane props while Quest 3 is active. */
function buildPropHighlightRing(): Mesh {
  const mat = new MeshBasicMaterial({
    color: '#f2b85c',
    transparent: true,
    opacity: 0.42,
    side: DoubleSide,
    depthWrite: false,
  });
  overlayBlending(mat, true);
  mat.userData.noOutline = true;
  const ring = new Mesh(new RingGeometry(0.36, 0.48, 22), mat);
  ring.rotation.x = -Math.PI * 0.5;
  markEffect(ring);
  return ring;
}

/**
 * Complete 4-Cat Playful Mini-Quest & 5 Secret Calligraphic Pages Runtime for 《小墨 · 水墨屋顶猫星球》:
 * - Quest 1 (白宣): 捉三只墨蝶 (3 animated 3D ink butterflies around bamboo courtyard roofs)
 * - Quest 2 (青黛): 摇铃逗锦鲤 (ring pondside chime lantern twice OR splash across shallow koi pond -> world.triggerKoiLeap())
 * - Quest 3 (朱砂): 飞檐捣蛋三连拍 (knock any 3 rooftop props with juicy combo stamps!)
 * - Quest 4 (焦墨): 踏笔锋收五颗墨珠 (run up colossal bamboo brush collecting 5 glowing ink dewdrops!)
 * - 5 Secret 「古画残页」 scrolls unlocking `画境藏家 · 5/5` on the finale handscroll!
 */
export class InkQuestSystem {
  readonly group = new Group();
  readonly butterflies: ButterflyItem[] = [];
  readonly dewdrops: DewdropItem[] = [];
  readonly secretPages: SecretPageItem[] = [];
  readonly chime: ChimeBeacon;

  private readonly propHighlights: { prop: InkPropHandle; ring: Mesh }[] = [];
  private readonly status: Record<CatId, QuestStatus> = {
    baixuan: 'available',
    qingdai: 'available',
    zhusha: 'available',
    jiaomo: 'available',
  };
  private readonly progress: Record<CatId, number> = {
    baixuan: 0,
    qingdai: 0,
    zhusha: 0,
    jiaomo: 0,
  };

  private trackedCat: CatId | null = 'baixuan';
  private wadingAccum = 0;
  private lastWadePos: Vector3 | null = null;
  private comboCount = 0;
  private comboTimer = 0;
  private readonly greetedCats = new Set<CatId>();

  constructor(
    private readonly world: World,
    private readonly cast: InkCatCast,
    private readonly fx: InkFx,
    private readonly sound: InkSound,
  ) {
    this.group.name = 'InkQuestSystem';

    // 1. Quest 1 (白宣): 3 animated 3D ink butterflies around bamboo roofs
    const rawButterflies = this.resolveButterflyAnchors();
    rawButterflies.forEach((anchor, idx) => {
      const mesh = buildInkButterflyMesh();
      const basePos = anchor.position.clone().addScaledVector(anchor.normal, 1.02);
      mesh.group.position.copy(basePos);
      mesh.group.quaternion.copy(sphereOrientation(anchor.normal, anchor.forward));
      this.group.add(mesh.group);
      this.butterflies.push({
        anchor,
        group: mesh.group,
        leftWing: mesh.leftWing,
        rightWing: mesh.rightWing,
        halo: mesh.halo,
        position: basePos.clone(),
        normal: anchor.normal.clone(),
        caught: false,
        phase: idx * 2.15,
      });
    });

    // 2. Quest 2 (青黛): pondside chime lantern beacon
    const chimeAnchor = this.resolveChimeAnchor();
    const chimeMesh = buildChimeBeaconMesh();
    chimeMesh.group.position.copy(chimeAnchor.position);
    chimeMesh.group.quaternion.copy(sphereOrientation(chimeAnchor.normal, chimeAnchor.forward));
    this.group.add(chimeMesh.group);
    this.chime = {
      anchor: chimeAnchor,
      group: chimeMesh.group,
      bellGroup: chimeMesh.bellGroup,
      ring: chimeMesh.ring,
      halo: chimeMesh.halo,
      position: chimeAnchor.position.clone(),
      normal: chimeAnchor.normal.clone(),
      swingEnergy: 0,
    };

    // 3. Quest 3 (朱砂): subtle highlight rings under plumlane (or nearby) knockable props
    const plumProps = this.world.props.filter(p => p.district === 'plumlane');
    const highlightSource = plumProps.length >= 3 ? plumProps : this.world.props.slice(0, 5);
    for (const prop of highlightSource) {
      const ring = buildPropHighlightRing();
      ring.position.copy(prop.position).addScaledVector(prop.normal, 0.05);
      ring.quaternion.copy(sphereOrientation(prop.normal, sphereTangent(prop.normal)));
      this.group.add(ring);
      this.propHighlights.push({ prop, ring });
    }

    // 4. Quest 4 (焦墨): 5 floating ink-dewdrop pearls along the colossal bamboo calligraphy brush
    const rawDewdrops = this.resolveDewdropAnchors();
    rawDewdrops.forEach((anchor, idx) => {
      const mesh = buildDewdropMesh();
      const pos = anchor.position.clone().addScaledVector(anchor.normal, 0.56);
      mesh.group.position.copy(pos);
      mesh.group.quaternion.copy(sphereOrientation(anchor.normal, anchor.forward));
      this.group.add(mesh.group);
      this.dewdrops.push({
        anchor,
        group: mesh.group,
        ring: mesh.ring,
        halo: mesh.halo,
        position: pos.clone(),
        normal: anchor.normal.clone(),
        collected: false,
        phase: idx * 1.25,
      });
    });

    // 5. 5 Secret 「古画残页」 calligraphic scrolls
    const rawPages = this.resolveSecretPages();
    rawPages.forEach((spot, idx) => {
      const mesh = buildSecretPageMesh();
      const pos = spot.position.clone().addScaledVector(spot.normal, 0.72);
      mesh.group.position.copy(pos);
      mesh.group.quaternion.copy(sphereOrientation(spot.normal, sphereTangent(spot.normal)));
      this.group.add(mesh.group);
      this.secretPages.push({
        spot,
        group: mesh.group,
        scrollBody: mesh.scrollBody,
        halo: mesh.halo,
        position: pos.clone(),
        normal: spot.normal.clone(),
        collected: false,
        phase: idx * 1.4,
      });
    });
  }

  get pagesCollected(): number {
    let n = 0;
    for (const p of this.secretPages) if (p.collected) n++;
    return n;
  }

  get pagesTotal(): number {
    return this.secretPages.length;
  }

  get completedQuests(): CatId[] {
    return (Object.keys(this.status) as CatId[]).filter(id => this.status[id] === 'completed');
  }

  getQuestProgress(catId: CatId): { status: QuestStatus; progress: number; goal: number } {
    return {
      status: this.status[catId],
      progress: this.progress[catId],
      goal: CAT_QUEST_DEFS[catId].goal,
    };
  }

  getQuestSnapshot(): Record<CatId, { status: QuestStatus; progress: number; goal: number }> {
    return {
      baixuan: this.getQuestProgress('baixuan'),
      qingdai: this.getQuestProgress('qingdai'),
      zhusha: this.getQuestProgress('zhusha'),
      jiaomo: this.getQuestProgress('jiaomo'),
    };
  }

  setTrackedCat(catId: CatId | null): void {
    this.trackedCat = catId;
    if (catId && this.status[catId] === 'available') {
      this.status[catId] = 'active';
    }
  }

  /** Called when player talks to (`E`) or approaches an unrecruited cat. */
  interactWithCat(catId: CatId): { text: string; started: boolean } {
    const def = CAT_QUEST_DEFS[catId];
    if (this.status[catId] === 'completed') {
      return { text: CAT_PROFILES[catId].followLine, started: false };
    }
    const firstMeet = !this.greetedCats.has(catId);
    this.greetedCats.add(catId);
    this.status[catId] = 'active';
    this.trackedCat = catId;
    const line = firstMeet ? def.introLine : def.hintLine;
    this.cast.say(catId, line, 4.8, true);
    return { text: line, started: firstMeet };
  }

  /**
   * Handle player `E` paw-swipe interaction against butterflies, koi chime lantern, dewdrops & secret pages.
   * Returns rich feedback (hitstop, toast, recruitment) so main loop feels super snappy!
   */
  handleSwipe(
    playerPos: Vector3,
    playerNormal: Vector3,
    playerForward: Vector3,
    onRecruitCat: (catId: CatId, line: string) => void,
  ): QuestActionResult {
    // 1. Check nearby ink butterflies (Quest 1 — 白宣)
    for (const b of this.butterflies) {
      if (b.caught) continue;
      if (b.position.distanceTo(playerPos) <= 2.95) {
        return this.catchButterfly(b, onRecruitCat);
      }
    }

    // 2. Check pondside koi chime lantern (Quest 2 — 青黛)
    if (this.chime.position.distanceTo(playerPos) <= 3.35) {
      return this.ringKoiChime(onRecruitCat);
    }

    // 3. Check brush ink dewdrops (Quest 4 — 焦墨)
    for (const d of this.dewdrops) {
      if (d.collected) continue;
      if (d.position.distanceTo(playerPos) <= 2.65) {
        return this.collectDewdrop(d, onRecruitCat);
      }
    }

    // 4. Check secret calligraphic pages
    for (const p of this.secretPages) {
      if (p.collected) continue;
      if (p.position.distanceTo(playerPos) <= 2.65) {
        return this.collectSecretPage(p);
      }
    }

    // Keep unused params cleanly referenced for future directional swipes
    void playerNormal;
    void playerForward;
    return { handled: false };
  }

  /** Called by `main.ts` whenever a world prop is knocked by Xiaomo's paw swipe! */
  onPropKnocked(
    prop: InkPropHandle,
    totalKnocked: number,
    onRecruitCat: (catId: CatId, line: string) => void,
  ): { comboLabel?: string; questToast?: string; completedZhusha: boolean } {
    this.comboCount = this.comboTimer > 0 ? this.comboCount + 1 : 1;
    this.comboTimer = 6.5;

    let comboLabel: string | undefined;
    if (this.comboCount === 2) comboLabel = '连拍 ×2！';
    else if (this.comboCount === 3) comboLabel = '三连拍 · 痛快！';
    else if (this.comboCount >= 4) comboLabel = `飞檐大闹 ×${this.comboCount}！`;

    let completedZhusha = false;
    let questToast: string | undefined;

    if (this.status.zhusha !== 'completed') {
      this.status.zhusha = 'active';
      this.progress.zhusha = Math.min(CAT_QUEST_DEFS.zhusha.goal, totalKnocked);
      if (prop.district === 'plumlane') this.trackedCat = 'zhusha';

      if (this.progress.zhusha >= CAT_QUEST_DEFS.zhusha.goal) {
        this.status.zhusha = 'completed';
        completedZhusha = true;
        onRecruitCat('zhusha', CAT_QUEST_DEFS.zhusha.completeLine);
        questToast = '朱砂：哈哈太解气了！飞檐捣蛋三连拍完成，加入屋顶猫队列！';
      } else {
        questToast = `朱砂捣蛋挑战 ${this.progress.zhusha}/${CAT_QUEST_DEFS.zhusha.goal}`;
      }
    }

    return { comboLabel, questToast, completedZhusha };
  }

  /** Programmatically complete a cat's quest cleanly (for `window.__debug.completeQuest(catId)` & verification). */
  completeQuest(
    catId: CatId,
    onRecruitCat: (catId: CatId, line: string) => void,
  ): void {
    const def = CAT_QUEST_DEFS[catId];
    if (catId === 'baixuan') {
      for (const b of this.butterflies) {
        if (!b.caught) {
          b.caught = true;
          b.group.visible = false;
          this.fx.burst(b.position, b.normal, 0xf6d578, 12);
        }
      }
    } else if (catId === 'qingdai') {
      this.chime.swingEnergy = 1.0;
      this.world.triggerKoiLeap?.();
      this.fx.burst(this.chime.position, this.chime.normal, 0xdf4d3a, 14);
    } else if (catId === 'zhusha') {
      let knocked = this.world.props.filter(p => p.knocked).length;
      for (const prop of this.world.props) {
        if (knocked >= def.goal) break;
        if (!prop.knocked) {
          prop.knock(sphereTangent(prop.normal));
          knocked++;
        }
      }
    } else if (catId === 'jiaomo') {
      for (const d of this.dewdrops) {
        if (!d.collected) {
          d.collected = true;
          d.group.visible = false;
          this.fx.burst(d.position, d.normal, 0xf9df8b, 10);
        }
      }
    }

    this.progress[catId] = def.goal;
    this.status[catId] = 'completed';
    onRecruitCat(catId, def.completeLine);
  }

  collectPageByIndex(index: number): string | null {
    const item = this.secretPages[index];
    if (!item || item.collected) return null;
    const res = this.collectSecretPage(item);
    return res.toast ?? null;
  }

  /** Per-frame update: animate butterflies, chime, ink dewdrops, scrolls + auto-pickup checks! */
  update(
    time: number,
    dt: number,
    playerPos: Vector3,
    playerNormal: Vector3,
    isWading: boolean,
    onRecruitCat: (catId: CatId, line: string) => void,
    onEventToast: (toast: string, hitstop?: boolean) => void,
  ): void {
    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer === 0) this.comboCount = 0;
    }

    // Auto-switch tracked quest & greet gently when Xiaomo walks up to an unrecruited cat
    for (const cat of this.cast.cats) {
      if (cat.recruited || this.status[cat.id] === 'completed') continue;
      if (cat.position.distanceTo(playerPos) < 5.4 && !this.greetedCats.has(cat.id)) {
        this.greetedCats.add(cat.id);
        this.status[cat.id] = 'active';
        this.trackedCat = cat.id;
        this.cast.say(cat.id, CAT_QUEST_DEFS[cat.id].introLine, 5.2, true);
      }
    }

    // 1. Animate & auto-catch 3D Ink Butterflies (Quest 1 — 白宣)
    for (const b of this.butterflies) {
      if (b.caught) continue;
      const t = time * 1.45 + b.phase;
      const up = b.anchor.normal;
      const fwd = sphereTangent(up, b.anchor.forward);
      const right = new Vector3().crossVectors(up, fwd).normalize();

      const dx = Math.sin(t) * 1.15;
      const dz = Math.sin(t * 2.0) * 0.52;
      const dy = 0.88 + Math.sin(t * 1.8 + 0.4) * 0.34;
      b.position
        .copy(b.anchor.position)
        .addScaledVector(right, dx)
        .addScaledVector(fwd, dz)
        .addScaledVector(up, dy);
      b.normal.copy(b.position).normalize();

      // Orient along flight tangent
      const vx = Math.cos(t) * 1.15;
      const vz = Math.cos(t * 2.0) * 1.04;
      const flyDir = right.clone().multiplyScalar(vx).addScaledVector(fwd, vz);
      const heading = flyDir.lengthSq() > 1e-4 ? sphereTangent(b.normal, flyDir) : fwd;
      b.group.position.copy(b.position);
      b.group.quaternion.copy(sphereOrientation(b.normal, heading));

      const flap = Math.sin(time * 17.5 + b.phase) * 0.78;
      b.leftWing.rotation.y = flap;
      b.rightWing.rotation.y = -flap;
      const haloScale = 0.88 + Math.sin(time * 3.8 + b.phase) * 0.14;
      b.halo.scale.setScalar(haloScale);

      // Jump/touch auto-catch (`<= 1.68u`)!
      if (b.position.distanceTo(playerPos) <= 1.68) {
        const res = this.catchButterfly(b, onRecruitCat);
        if (res.toast) onEventToast(res.toast, res.hitstop);
      }
    }

    // 2. Animate Pondside Koi Chime Beacon + shallow pond splash trigger (Quest 2 — 青黛)
    const chimeDone = this.status.qingdai === 'completed';
    this.chime.ring.visible = !chimeDone;
    this.chime.halo.visible = !chimeDone;
    if (this.chime.swingEnergy > 0) {
      this.chime.swingEnergy = Math.max(0, this.chime.swingEnergy - dt * 0.75);
    }
    const chimeSway = Math.sin(time * 8.5) * this.chime.swingEnergy * 0.42 + Math.sin(time * 2.1) * 0.06;
    this.chime.bellGroup.rotation.z = chimeSway;
    if (!chimeDone) {
      const pulse = 0.92 + Math.sin(time * 3.4) * 0.14;
      this.chime.ring.scale.setScalar(pulse);
      this.chime.halo.scale.setScalar(0.88 + Math.cos(time * 3.0) * 0.12);

      // Splashing playfully across the shallow ink koi pond also triggers leaping koi!
      if (isWading && playerPos.distanceTo(this.chime.position) < 9.5) {
        if (this.lastWadePos) {
          this.wadingAccum += playerPos.distanceTo(this.lastWadePos);
        }
        this.lastWadePos = playerPos.clone();
        if (this.wadingAccum >= 2.2) {
          this.wadingAccum = 0;
          const res = this.ringKoiChime(onRecruitCat, true);
          if (res.toast) onEventToast(res.toast, false);
        }
      } else {
        this.lastWadePos = null;
      }
    }

    // 3. Animate Plumlane Prop Highlights while Quest 3 (朱砂) is uncompleted
    const showPropHints = this.status.zhusha !== 'completed';
    for (let i = 0; i < this.propHighlights.length; i++) {
      const item = this.propHighlights[i];
      const visible = showPropHints && !item.prop.knocked;
      item.ring.visible = visible;
      if (visible) {
        item.ring.scale.setScalar(0.92 + Math.sin(time * 3.2 + i) * 0.12);
      }
    }

    // 4. Animate & Auto-Collect 5 Ink Dewdrop Pearls on Giant Bamboo Brush (Quest 4 — 焦墨)
    for (const d of this.dewdrops) {
      if (d.collected) continue;
      const bob = Math.sin(time * 2.8 + d.phase) * 0.12;
      d.position.copy(d.anchor.position).addScaledVector(d.anchor.normal, 0.56 + bob);
      d.group.position.copy(d.position);
      d.ring.rotation.x = time * 1.8 + d.phase;
      d.ring.rotation.y = time * 2.2 + d.phase;
      d.halo.scale.setScalar(0.9 + Math.sin(time * 3.6 + d.phase) * 0.14);

      if (d.position.distanceTo(playerPos) <= 1.58) {
        const res = this.collectDewdrop(d, onRecruitCat);
        if (res.toast) onEventToast(res.toast, res.hitstop);
      }
    }

    // 5. Animate & Auto-Collect 5 Secret 「古画残页」 Scrolls
    for (const p of this.secretPages) {
      if (p.collected) continue;
      const bob = Math.sin(time * 2.3 + p.phase) * 0.13;
      p.position.copy(p.spot.position).addScaledVector(p.spot.normal, 0.72 + bob);
      p.group.position.copy(p.position);
      p.scrollBody.rotation.y = time * 1.45 + p.phase;
      p.halo.scale.setScalar(0.92 + Math.sin(time * 3.0 + p.phase) * 0.14);

      if (p.position.distanceTo(playerPos) <= 1.65) {
        const res = this.collectSecretPage(p);
        if (res.toast) onEventToast(res.toast, res.hitstop);
      }
    }

    void playerNormal;
  }

  /** Compute crisp Messenger-style contextual `[E]` prompt for nearest quest target or cat. */
  getContextPrompt(playerPos: Vector3): QuestPromptInfo | null {
    for (const b of this.butterflies) {
      if (!b.caught && b.position.distanceTo(playerPos) <= 2.95) {
        return { subject: '金墨蝶', action: '捉住墨蝶', priority: 92 };
      }
    }
    if (this.chime.position.distanceTo(playerPos) <= 3.35) {
      return {
        subject: '石桥铜铃',
        action: this.status.qingdai === 'completed' ? '再摇铃赏锦鲤' : '摇铃逗锦鲤',
        priority: 90,
      };
    }
    return null;
  }

  /** Resolve the active tracked objective & exact world target for the top-right Postcard Compass + `R` Meow Call! */
  getTrackedObjective(playerPos: Vector3, finaleDone: boolean): TrackedObjective {
    // Pick active tracked cat if uncompleted; otherwise nearest uncompleted cat quest
    let activeId: CatId | null = this.trackedCat && this.status[this.trackedCat] !== 'completed' ? this.trackedCat : null;
    if (!activeId) {
      let bestDist = Infinity;
      for (const cat of this.cast.cats) {
        if (this.status[cat.id] === 'completed') continue;
        const d = cat.position.distanceTo(playerPos);
        if (d < bestDist) {
          bestDist = d;
          activeId = cat.id;
        }
      }
      this.trackedCat = activeId;
    }

    if (activeId) {
      const def = CAT_QUEST_DEFS[activeId];
      const cat = this.cast.getCat(activeId)!;
      const prog = this.progress[activeId];
      const placeName = DISTRICT_MAP[def.district].name;

      let targetPos = cat.position.clone();
      let targetNorm = cat.normal.clone();

      // Guide directly to nearest remaining quest sub-target once player is near the district or quest is active!
      if (activeId === 'baixuan') {
        const nextB = this.nearestButterfly(playerPos);
        if (nextB && (this.status.baixuan === 'active' || cat.position.distanceTo(playerPos) < 14)) {
          targetPos = nextB.position.clone();
          targetNorm = nextB.normal.clone();
        }
      } else if (activeId === 'qingdai') {
        if (this.status.qingdai === 'active' || cat.position.distanceTo(playerPos) < 14) {
          targetPos = this.chime.position.clone();
          targetNorm = this.chime.normal.clone();
        }
      } else if (activeId === 'zhusha') {
        const nextProp = this.nearestUnknockedProp(playerPos);
        if (nextProp && (this.status.zhusha === 'active' || cat.position.distanceTo(playerPos) < 14)) {
          targetPos = nextProp.position.clone();
          targetNorm = nextProp.normal.clone();
        }
      } else if (activeId === 'jiaomo') {
        const nextDew = this.nearestDewdrop(playerPos);
        if (nextDew && (this.status.jiaomo === 'active' || cat.position.distanceTo(playerPos) < 16)) {
          targetPos = nextDew.position.clone();
          targetNorm = nextDew.normal.clone();
        }
      }

      return {
        kind: 'quest',
        catId: activeId,
        title: def.title,
        objective: def.shortObjective,
        progressText: `${def.unit} ${prog}/${def.goal}`,
        placeName,
        targetPosition: targetPos,
        targetNormal: targetNorm,
        accentHex: CAT_ACCENTS[activeId],
      };
    }

    // All 4 cat quests complete -> Summit Moon-Viewing Pavilion Finale!
    const altar = this.world.anchors.altar;
    if (!finaleDone) {
      return {
        kind: 'altar',
        title: '观月飞檐亭 · 泼墨成月',
        objective: '带齐四只猫伙伴登上观月露台，按 E 盖下朱砂印共赏满月',
        progressText: '群猫 5/5',
        placeName: '观月飞檐亭',
        targetPosition: altar.position.clone(),
        targetNormal: altar.normal.clone(),
        accentHex: INK_PALETTE.vermilion,
      };
    }

    // Post-finale free roam: guide to nearest remaining secret page if any!
    const nextPage = this.nearestSecretPage(playerPos);
    if (nextPage) {
      return {
        kind: 'roam',
        title: '寻访古画残页',
        objective: `高檐深院还藏着 ${this.pagesTotal - this.pagesCollected} 卷宣纸残页，集齐可获金色「画境藏家」印`,
        progressText: `残页 ${this.pagesCollected}/${this.pagesTotal}`,
        placeName: nextPage.spot.title,
        targetPosition: nextPage.position.clone(),
        targetNormal: nextPage.normal.clone(),
        accentHex: '#b4812e',
      };
    }

    return {
      kind: 'roam',
      title: '画境藏家 · 满月漫游',
      objective: '五猫齐聚、残页满卷！随时按 M 俯瞰星球或重开宣纸长卷',
      progressText: `残页 ${this.pagesTotal}/${this.pagesTotal}`,
      placeName: '观月飞檐亭',
      targetPosition: altar.position.clone(),
      targetNormal: altar.normal.clone(),
      accentHex: '#b4812e',
    };
  }

  private catchButterfly(
    b: ButterflyItem,
    onRecruitCat: (catId: CatId, line: string) => void,
  ): QuestActionResult {
    b.caught = true;
    b.group.visible = false;
    const alreadyDone = this.status.baixuan === 'completed';
    if (!alreadyDone) this.status.baixuan = 'active';
    this.trackedCat = 'baixuan';
    this.progress.baixuan = this.butterflies.filter(x => x.caught).length;

    this.fx.burst(b.position, b.normal, 0xf7d87c, 16);
    this.fx.burst(b.position, b.normal, 0x242529, 10);
    this.sound.cue('butterfly');

    if (this.progress.baixuan >= CAT_QUEST_DEFS.baixuan.goal && !alreadyDone) {
      this.status.baixuan = 'completed';
      onRecruitCat('baixuan', CAT_QUEST_DEFS.baixuan.completeLine);
      return {
        handled: true,
        hitstop: true,
        recruitedCat: 'baixuan',
        toast: '捉齐 3 只金墨蝶！「白宣」欢喜地加入了屋顶猫队列',
      };
    }

    this.cast.say('baixuan', `好轻巧！已经捉住 ${this.progress.baixuan}/3 只金墨蝶啦～`, 3.2, true);
    return {
      handled: true,
      hitstop: true,
      toast: `捉住金墨蝶 (${this.progress.baixuan}/${CAT_QUEST_DEFS.baixuan.goal})！`,
    };
  }

  private ringKoiChime(
    onRecruitCat: (catId: CatId, line: string) => void,
    fromSplash = false,
  ): QuestActionResult {
    this.chime.swingEnergy = 1.0;
    this.world.triggerKoiLeap?.();
    this.fx.burst(this.chime.position, this.chime.normal, 0xdf4d3a, 14);
    this.fx.emitRipple(this.chime.position, this.chime.normal);
    this.sound.cue(fromSplash ? 'splash' : 'butterfly');

    if (this.status.qingdai === 'completed') {
      return {
        handled: true,
        hitstop: !fromSplash,
        toast: '铜铃清响，池中朱砂锦鲤又跃过石桥啦！',
      };
    }

    this.status.qingdai = 'active';
    this.trackedCat = 'qingdai';
    this.progress.qingdai = Math.min(CAT_QUEST_DEFS.qingdai.goal, this.progress.qingdai + 1);

    if (this.progress.qingdai >= CAT_QUEST_DEFS.qingdai.goal) {
      this.status.qingdai = 'completed';
      onRecruitCat('qingdai', CAT_QUEST_DEFS.qingdai.completeLine);
      return {
        handled: true,
        hitstop: !fromSplash,
        recruitedCat: 'qingdai',
        toast: '朱砂锦鲤跃过石拱桥！「青黛」拍爪欢呼，加入屋顶猫队列',
      };
    }

    this.cast.say('qingdai', '哇，锦鲤跳起来了！再摇一次铃或踩踩水花吧！', 3.6, true);
    return {
      handled: true,
      hitstop: !fromSplash,
      toast: `朱砂锦鲤跃水！(1/${CAT_QUEST_DEFS.qingdai.goal}) 再来一次即可让青黛入队`,
    };
  }

  private collectDewdrop(
    d: DewdropItem,
    onRecruitCat: (catId: CatId, line: string) => void,
  ): QuestActionResult {
    d.collected = true;
    d.group.visible = false;
    const alreadyDone = this.status.jiaomo === 'completed';
    if (!alreadyDone) this.status.jiaomo = 'active';
    this.trackedCat = 'jiaomo';
    this.progress.jiaomo = this.dewdrops.filter(x => x.collected).length;

    this.fx.burst(d.position, d.normal, 0xf9df8b, 14);
    this.fx.burst(d.position, d.normal, 0x222328, 8);
    this.sound.cue('butterfly');

    if (this.progress.jiaomo >= CAT_QUEST_DEFS.jiaomo.goal && !alreadyDone) {
      this.status.jiaomo = 'completed';
      onRecruitCat('jiaomo', CAT_QUEST_DEFS.jiaomo.completeLine);
      return {
        handled: true,
        hitstop: true,
        recruitedCat: 'jiaomo',
        toast: '踏过巨笔收齐 5 颗墨珠！「焦墨」别扭地跟进了屋顶猫队列',
      };
    }

    return {
      handled: true,
      hitstop: false,
      toast: `收得笔锋墨珠 (${this.progress.jiaomo}/${CAT_QUEST_DEFS.jiaomo.goal})`,
    };
  }

  private collectSecretPage(p: SecretPageItem): QuestActionResult {
    p.collected = true;
    p.group.visible = false;
    this.fx.burst(p.position, p.normal, 0xf6c968, 18);
    this.fx.splatterInk(p.position, p.normal, true);
    this.sound.cue('cat_join');

    const count = this.pagesCollected;
    const total = this.pagesTotal;
    const extra = count >= total ? ' · 已解锁金色「画境藏家」印！' : '';
    return {
      handled: true,
      hitstop: true,
      toast: `寻得古画残页 (${count}/${total}) · 「${p.spot.poem}」${extra}`,
    };
  }

  private nearestButterfly(from: Vector3): ButterflyItem | null {
    let best: ButterflyItem | null = null;
    let bestD = Infinity;
    for (const b of this.butterflies) {
      if (b.caught) continue;
      const d = b.position.distanceTo(from);
      if (d < bestD) { bestD = d; best = b; }
    }
    return best;
  }

  private nearestDewdrop(from: Vector3): DewdropItem | null {
    let best: DewdropItem | null = null;
    let bestD = Infinity;
    for (const d of this.dewdrops) {
      if (d.collected) continue;
      const dist = d.position.distanceTo(from);
      if (dist < bestD) { bestD = dist; best = d; }
    }
    return best;
  }

  private nearestSecretPage(from: Vector3): SecretPageItem | null {
    let best: SecretPageItem | null = null;
    let bestD = Infinity;
    for (const p of this.secretPages) {
      if (p.collected) continue;
      const dist = p.position.distanceTo(from);
      if (dist < bestD) { bestD = dist; best = p; }
    }
    return best;
  }

  private nearestUnknockedProp(from: Vector3): InkPropHandle | null {
    let best: InkPropHandle | null = null;
    let bestScore = Infinity;
    for (const prop of this.world.props) {
      if (prop.knocked) continue;
      const d = prop.position.distanceTo(from);
      // Slight preference for plumlane props when tracking 朱砂
      const score = d - (prop.district === 'plumlane' ? 4.0 : 0);
      if (score < bestScore) { bestScore = score; best = prop; }
    }
    return best;
  }

  private resolveButterflyAnchors(): SurfaceAnchor[] {
    const provided = this.world.anchors.questButterflies;
    if (Array.isArray(provided) && provided.length >= 3) {
      return provided.slice(0, 3);
    }
    // Safe fallback hovering around 白宣's bamboo courtyard
    const base = this.world.anchors.cats.baixuan;
    const up = base.normal.clone().normalize();
    const fwd = sphereTangent(up, base.forward);
    const right = new Vector3().crossVectors(up, fwd).normalize();
    const offsets: [number, number][] = [
      [1.8, 1.4],
      [-2.1, 1.8],
      [0.4, -2.2],
    ];
    return offsets.map(([rx, rz]) => {
      const p = base.position.clone().addScaledVector(right, rx).addScaledVector(fwd, rz);
      const n = p.clone().normalize();
      const r = Math.max(p.length(), this.world.sampleRadius(n) + 0.3);
      return { position: n.clone().multiplyScalar(r), normal: n, forward: sphereTangent(n, fwd) };
    });
  }

  private resolveChimeAnchor(): SurfaceAnchor {
    if (this.world.anchors.questKoiChime) return this.world.anchors.questKoiChime;
    const base = this.world.anchors.cats.qingdai;
    const up = base.normal.clone().normalize();
    const fwd = sphereTangent(up, base.forward);
    const right = new Vector3().crossVectors(up, fwd).normalize();
    const p = base.position.clone().addScaledVector(right, 1.9).addScaledVector(fwd, 0.8);
    const n = p.clone().normalize();
    const r = Math.max(p.length(), this.world.sampleRadius(n) + 0.05);
    return { position: n.clone().multiplyScalar(r), normal: n, forward: sphereTangent(n, fwd) };
  }

  private resolveDewdropAnchors(): SurfaceAnchor[] {
    const provided = this.world.anchors.questBrushDewdrops;
    if (Array.isArray(provided) && provided.length >= 5) {
      return provided.slice(0, 5);
    }
    const base = this.world.anchors.cats.jiaomo;
    const up = base.normal.clone().normalize();
    const fwd = sphereTangent(up, base.forward);
    const list: SurfaceAnchor[] = [];
    for (let i = 0; i < 5; i++) {
      const p = base.position.clone().addScaledVector(fwd, -1.6 - i * 1.45);
      const n = p.clone().normalize();
      const r = Math.max(base.position.length() - 0.1 * i, this.world.sampleRadius(n) + 0.25);
      list.push({ position: n.clone().multiplyScalar(r), normal: n, forward: sphereTangent(n, fwd) });
    }
    return list;
  }

  private resolveSecretPages(): CollectibleSpot[] {
    const provided = this.world.anchors.secretPages;
    if (Array.isArray(provided) && provided.length >= 5) {
      return provided.slice(0, 5);
    }
    const spots: SurfaceAnchor[] = [
      this.world.anchors.spawn,
      this.world.anchors.cats.baixuan,
      this.world.anchors.cats.qingdai,
      this.world.anchors.cats.zhusha,
      this.world.anchors.cats.jiaomo,
    ];
    return spots.map((a, idx) => {
      const up = a.normal.clone().normalize();
      const fwd = sphereTangent(up, a.forward);
      const right = new Vector3().crossVectors(up, fwd).normalize();
      const p = a.position.clone().addScaledVector(right, idx % 2 === 0 ? 3.2 : -3.2).addScaledVector(fwd, 2.2);
      const n = p.clone().normalize();
      const r = Math.max(p.length(), this.world.sampleRadius(n) + 0.25);
      const meta = FALLBACK_PAGE_POEMS[idx % FALLBACK_PAGE_POEMS.length];
      return {
        id: `page_${idx + 1}`,
        title: meta.title,
        poem: meta.poem,
        position: n.clone().multiplyScalar(r),
        normal: n,
      };
    });
  }
}
