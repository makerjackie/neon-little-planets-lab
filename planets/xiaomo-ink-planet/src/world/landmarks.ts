import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide,
  Group, IcosahedronGeometry, Matrix4, Mesh, Quaternion, RingGeometry, ShaderMaterial,
  SphereGeometry, Vector3,
} from 'three';
import { dir, SEA_RADIUS, type InkToyKind } from '../chapter/data';
import type { InkPropHandle } from '../contracts';
import { overlayBlending } from '../art/blend';
import { createToonMaterial } from '../art/toon';
import { sphereOrientation, sphereTangent } from '../sphere';
import type { Ctx } from './context';
import { DEG } from './frame';
import { addHalo } from './halos';
import { shade } from './kit';
import { GLOW } from './materials';
import { INK_PALETTE } from './palette';
import {
  addSphericalStairway,
  addStoneStairway,
  addWalkableQuad,
  addWalkableTri,
  SONG,
  songBambooCluster,
  songGardenWall,
  songInkCrag,
  songPaperLantern,
  songPlumTree,
  songRoof,
  songStoneLantern,
  songWaterVat,
} from './songkit';
import { BRUSH_PEAK_NW, BRUSH_PEAK_SE, groundPoint, KOIPOND_DIR, MOONPAVILION_DIR } from './terrain';

// =============================================================================
// 1. ARCHED STONE BRIDGE, SHALLOW KOI POND & 8 LEAPING KOI (`koipond`, Quest 2 — 青黛)
// =============================================================================
function buildKoiPondLandmark(ctx: Ctx): void {
  const { b, ground, dynamicGroup } = ctx;
  const bridgeFrame = b.placeRadius(KOIPOND_DIR, 26 * DEG, SEA_RADIUS);
  const k = b.kit(bridgeFrame, 'koipond');

  const span = 8.4;
  const width = 2.24;
  const archRise = 1.38;
  const segs = 16;
  const deckY = (z: number) => {
    const u = Math.min(1, Math.abs(z) / (span * 0.5));
    return 0.14 + archRise * Math.cos(u * Math.PI * 0.5);
  };

  // Grounded carved stone bridge abutments on both banks
  for (const sz of [-1, 1]) {
    const az = sz * (span * 0.5 + 0.36);
    k.s.box(width + 0.56, 1.25, 1.42, 0, -0.34, az, SONG.graniteMid, { noFooting: true });
    k.s.box(width + 0.66, 0.16, 1.50, 0, 0.30, az, SONG.granite, { noFooting: true });
  }

  // Graceful Song arched stone bridge with dark voussoir arch band, paneled stone balustrades & smooth lotus finials
  for (let i = 0; i < segs; i++) {
    const z0 = -span * 0.5 + (span * i) / segs;
    const z1 = -span * 0.5 + (span * (i + 1)) / segs;
    const zm = (z0 + z1) * 0.5;
    const y0 = deckY(z0);
    const y1 = deckY(z1);
    const ym = (y0 + y1) * 0.5;
    const segLen = Math.hypot(z1 - z0, y1 - y0);
    const pitch = Math.atan2(y1 - y0, z1 - z0);
    const slabCol = i % 2 === 0 ? SONG.granite : shade(SONG.granite, -0.06);

    k.s.box(width, 0.30, segLen + 0.08, 0, ym - 0.15, zm, slabCol, { rot: [-pitch, 0, 0], noFooting: true });
    for (const sx of [-1, 1]) {
      // Carved stone arch voussoir ring underneath deck edge
      k.s.box(0.14, 0.38, segLen + 0.08, sx * (width * 0.5 + 0.02), ym - 0.18, zm, SONG.graniteDark, {
        rot: [-pitch, 0, 0],
        noFooting: true,
      });
      // Refined paneled Song stone balustrade (low & airy so pond & leaping koi stay visible!)
      k.s.box(0.13, 0.34, segLen + 0.05, sx * (width * 0.5 - 0.06), ym + 0.17, zm, SONG.plasterWarm, {
        rot: [-pitch, 0, 0],
        noFooting: true,
      });
      k.s.box(0.19, 0.075, segLen + 0.07, sx * (width * 0.5 - 0.06), ym + 0.36, zm, SONG.granite, {
        rot: [-pitch, 0, 0],
        noFooting: true,
      });
    }

    // Smooth carved lotus-bud balustrade posts (detail: 1 — zero pointy octahedrons!)
    if (i % 4 === 0 || i === segs - 1) {
      const pz = i === segs - 1 ? z1 : z0;
      const py = i === segs - 1 ? y1 : y0;
      for (const sx of [-1, 1]) {
        const px = sx * (width * 0.5 - 0.06);
        k.s.box(0.20, 0.48, 0.20, px, py + 0.24, pz, SONG.granite, { noFooting: true });
        k.s.cyl(0.11, 0.06, px, py + 0.48, pz, SONG.graniteMid, { seg: 10, noFooting: true });
        k.s.ball(0.085, px, py + 0.58, pz, SONG.plaster, { detail: 1, scale: [1.0, 1.18, 1.0], noFooting: true });
      }
    }

    const hw = width * 0.46;
    addWalkableQuad(ctx, k.p(-hw, y0 + 0.01, z0), k.p(hw, y0 + 0.01, z0), k.p(hw, y1 + 0.01, z1), k.p(-hw, y1 + 0.01, z1));
  }

  // Smooth grounded approaches at both bridgeheads
  addStoneStairway(ctx, k, width * 0.96, -span * 0.5 - 1.38, -0.02, -span * 0.5, deckY(-span * 0.5) + 0.01, 4, false);
  addStoneStairway(ctx, k, width * 0.96, span * 0.5 + 1.38, -0.02, span * 0.5, deckY(span * 0.5) + 0.01, 4, false);

  // Curved Song white-plaster garden enclosure wall segments hugging the Eastern/Southern pond banks
  // (`concept-overview.png`!) — leaves wide open wadeable access on Courtyard & SW banks (ZERO traps!)
  const rimAngles = [-0.45, 0.05, 0.55, 2.35, 2.85];
  for (const ang of rimAngles) {
    const rx = Math.cos(ang) * 5.65;
    const rz = Math.sin(ang) * 5.65;
    const wk = b.on(bridgeFrame, rx, rz, Math.atan2(rx, rz), 0, 'koipond');
    songGardenWall(ctx, wk, 2.65, 1.02, { window: true, walkable: true });
  }

  // Waterside Viewing Kiosk (`临水小亭`, concept-overview.png!) on the Eastern bank overlooking the bridge
  const kioskK = b.on(bridgeFrame, -4.45, -1.95, 0.45, 0, 'koipond');
  kioskK.s.box(2.75, 1.05, 2.75, 0, -0.22, 0, SONG.graniteMid, { noFooting: true });
  kioskK.s.box(2.55, 0.09, 2.55, 0, 0.31, 0, SONG.plasterWarm, { noFooting: true });
  addWalkableQuad(ctx, kioskK.p(-1.3, 0.36, 1.3), kioskK.p(1.3, 0.36, 1.3), kioskK.p(1.3, 0.36, -1.3), kioskK.p(-1.3, 0.36, -1.3));
  addStoneStairway(ctx, kioskK, 1.5, 1.85, 0.0, 1.25, 0.35, 3, false);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      kioskK.s.cyl(0.08, 2.05, sx * 1.02, 0.34, sz * 1.02, SONG.timberDark, { seg: 6, noFooting: true });
      kioskK.c.cyl(0.09, 2.05, sx * 1.02, 0.34, sz * 1.02, '#fff', { seg: 5, noFooting: true });
    }
  }
  songRoof(ctx, kioskK, 2.75, 2.75, 2.38, 0.92, { walkable: true, lite: false, finials: true, flyingCorners: true });
  songPaperLantern(ctx, kioskK, 0, 2.22, 0.72, { scale: 0.85, light: true });

  // Secret Calligraphic Seal Page #3: on the Waterside Viewing Kiosk terrace overlooking the koi pond!
  const pg3Pos = kioskK.p(0.0, 0.78, -0.25);
  b.secretPages.push({
    id: 'page-koipond',
    title: '墨池游锦',
    poem: '浅池半亩浮新月，朱鲤翻波跃石桥',
    position: pg3Pos,
    normal: pg3Pos.clone().normalize(),
  });

  // Pondside Jade/Bronze Chime Lantern (`anchors.questKoiChime` — Quest 2 target!)
  const chimeK = b.on(bridgeFrame, -1.85, span * 0.5 + 0.55, -0.35, 0, 'koipond');
  chimeK.s.cyl(0.24, 0.48, 0, -0.18, 0, SONG.granite, { seg: 8, noFooting: true });
  chimeK.s.cyl(0.06, 1.82, -0.32, 0.25, 0, SONG.timberDark, { seg: 6, noFooting: true });
  chimeK.s.cyl(0.06, 1.82, 0.32, 0.25, 0, SONG.timberDark, { seg: 6, noFooting: true });
  chimeK.s.box(0.86, 0.10, 0.12, 0, 2.06, 0, SONG.timberDark, { noFooting: true });
  songRoof(ctx, chimeK, 0.92, 0.55, 2.10, 0.30, { overhang: 0.12, walkable: false, lite: true, finials: false, flyingCorners: false });
  // Gleaming celadon-jade & bronze chime bell glowing gently on GLOW.hint channel!
  chimeK.s.cyl(0.015, 0.26, 0, 1.72, 0, SONG.lanternGold, { seg: 5, noFooting: true });
  chimeK.d.cyl(0.18, 0.36, 0, 1.38, 0, SONG.celadon, { seg: 10, rTop: 0.11, glow: GLOW.lanterns, noFooting: true });
  chimeK.d.cyl(0.20, 0.05, 0, 1.36, 0, SONG.lanternGold, { seg: 10, glow: GLOW.lanterns, noFooting: true });
  chimeK.s.box(0.10, 0.30, 0.025, 0, 1.06, 0, SONG.vermilionBright, { noFooting: true });
  const chimeWorld = chimeK.p(0, 1.48, 0);
  addHalo(chimeWorld, 0.85, GLOW.lanterns);
  b.addPointLight(chimeWorld, '#9ce8d6', 0.82, 5.0);
  const chimeStandY = chimeK.groundY(0, 0.62) + 0.05;
  b.questKoiChime = chimeK.anchor(0, chimeStandY, 0.62, 0, 1);

  // Decorative bamboo, plum & ink crags framing the pond rim
  songPaperLantern(ctx, k, 1.45, 1.78, span * 0.5 + 0.65, { scale: 0.94, light: true, postHeight: 1.74 });
  songBambooCluster(b.on(bridgeFrame, -3.2, span * 0.5 + 1.1, 0.3, 0, 'koipond'), 501, 6, 4.1);
  songPlumTree(b.on(bridgeFrame, 3.25, -span * 0.5 - 0.85, -0.4, 0, 'koipond'), 502, 1.12);
  songInkCrag(b.on(bridgeFrame, -2.8, -span * 0.5 + 0.5, 0.8, 0, 'koipond'), 1.12, 503);
  songInkCrag(b.on(bridgeFrame, 3.65, 1.85, 1.9, 0, 'koipond'), 0.96, 504);
  songStoneLantern(ctx, b.on(bridgeFrame, 2.45, -span * 0.5 - 0.55, 0, 0, 'koipond'), 0.94, false);

  // Smooth granite stepping stones curving across the shallow SW water rim (`depth <= 0.23u`)
  const stepOffsets: [number, number][] = [
    [-2.45, -1.65], [-2.95, -0.45], [-2.90, 0.72], [-2.40, 1.85], [-1.62, 2.82],
  ];
  for (const [sx, sz] of stepOffsets) {
    k.s.cyl(0.48, 0.36, sx, -0.28, sz, SONG.granite, { seg: 10, noFooting: true });
    k.s.cyl(0.43, 0.06, sx, 0.07, sz, SONG.plasterWarm, { seg: 10, noFooting: true });
    addWalkableQuad(ctx, k.p(sx - 0.40, 0.13, sz + 0.40), k.p(sx + 0.40, 0.13, sz + 0.40), k.p(sx + 0.40, 0.13, sz - 0.40), k.p(sx - 0.40, 0.13, sz - 0.40));
  }

  // Flagstone apron at NW bridgehead where 青黛 (`qingdai`) sits overlooking the pond & chime!
  const qingFrame = b.frameOn(bridgeFrame, 1.35, span * 0.5 + 1.48, -2.55);
  ground.disc(qingFrame.up, 2.25, 2.05, SONG.granite, { style: { rough: 0.18, halo: 0, mottle: 0.38 } });
  b.cats.qingdai = b.kit(qingFrame, 'koipond').anchor(0, 0.04, 0, 0, 1);

  // =========================================================================
  // 8 Animated 3D Koi Fish (5 vermilion calico + 3 glossy charcoal ink) with
  // Choreographed Leaping Over-The-Bridge Arc (`world.triggerKoiLeap()`!)
  // =========================================================================
  const koiRoot = new Group();
  koiRoot.name = 'InkKoiFish';
  dynamicGroup.add(koiRoot);

  const vermilionMat = createToonMaterial({ color: INK_PALETTE.vermilionBright, name: 'KoiVermilion', castShadow: false });
  const inkKoiMat = createToonMaterial({ color: INK_PALETTE.xiaomoCharcoal, name: 'KoiInk', castShadow: false });
  const spotMat = createToonMaterial({ color: INK_PALETTE.paperLight, name: 'KoiCream', castShadow: false });
  const goldMat = createToonMaterial({ color: '#f3cf72', name: 'KoiGold', castShadow: false });

  const bodyGeo = new SphereGeometry(0.16, 12, 8);
  bodyGeo.scale(0.68, 0.54, 2.22);
  const tailGeo = new ConeGeometry(0.14, 0.34, 5);
  tailGeo.rotateX(Math.PI * 0.5);
  tailGeo.scale(0.28, 0.90, 1.0);
  const finGeo = new BoxGeometry(0.30, 0.02, 0.15);

  interface KoiAgent {
    group: Group;
    tail: Mesh;
    cx: number;
    cz: number;
    rx: number;
    rz: number;
    speed: number;
    phase: number;
    fig8: boolean;
    leapDelay: number;
    leapZ: number;
    leapPeak: number;
    leapSign: number;
  }

  const koiSpecs: Omit<KoiAgent, 'group' | 'tail'>[] = [
    { cx: 1.70, cz: -0.35, rx: 1.15, rz: 1.55, speed: 0.46, phase: 0.0, fig8: false, leapDelay: 0.00, leapZ: -0.75, leapPeak: 2.35, leapSign: 1 },
    { cx: 1.95, cz: 0.85, rx: 0.95, rz: 1.25, speed: -0.52, phase: 2.1, fig8: true, leapDelay: 0.38, leapZ: 0.45, leapPeak: 2.55, leapSign: -1 },
    { cx: -1.45, cz: 0.25, rx: 0.92, rz: 1.45, speed: 0.42, phase: 4.0, fig8: false, leapDelay: 0.78, leapZ: -0.15, leapPeak: 2.48, leapSign: 1 },
    { cx: 0.55, cz: -1.85, rx: 1.35, rz: 0.78, speed: -0.48, phase: 1.2, fig8: false, leapDelay: 1.15, leapZ: 1.10, leapPeak: 2.22, leapSign: -1 },
    { cx: -1.65, cz: -1.05, rx: 0.88, rz: 1.05, speed: 0.56, phase: 3.1, fig8: true, leapDelay: 1.52, leapZ: -1.35, leapPeak: 2.20, leapSign: 1 },
    { cx: 1.15, cz: 1.80, rx: 1.18, rz: 0.82, speed: 0.44, phase: 5.0, fig8: false, leapDelay: 1.90, leapZ: 0.15, leapPeak: 2.60, leapSign: -1 },
    { cx: -1.10, cz: 1.65, rx: 0.96, rz: 0.92, speed: -0.50, phase: 0.7, fig8: false, leapDelay: 2.25, leapZ: 0.80, leapPeak: 2.32, leapSign: 1 },
    { cx: 2.15, cz: -1.25, rx: 0.86, rz: 1.10, speed: 0.48, phase: 2.9, fig8: true, leapDelay: 2.60, leapZ: -0.55, leapPeak: 2.45, leapSign: -1 },
  ];

  const koiList: KoiAgent[] = koiSpecs.map((spec, idx) => {
    const g = new Group();
    const isVermilion = idx < 5;
    const mat = isVermilion ? vermilionMat : inkKoiMat;
    const sc = 1.14 + (idx % 3) * 0.18;
    g.scale.setScalar(sc);

    const body = new Mesh(bodyGeo, mat);
    g.add(body);
    if (idx === 0 || idx === 2 || idx === 4) {
      const spot = new Mesh(bodyGeo, idx === 4 ? goldMat : spotMat);
      spot.scale.set(0.65, 0.62, 0.46);
      spot.position.set(0, 0.045, 0.06);
      g.add(spot);
    }
    const fins = new Mesh(finGeo, isVermilion ? spotMat : mat);
    fins.position.set(0, -0.01, 0.08);
    g.add(fins);
    const tail = new Mesh(tailGeo, mat);
    tail.position.set(0, 0, -0.35);
    g.add(tail);

    koiRoot.add(g);
    return { ...spec, group: g, tail };
  });

  let leapTimer = -1;
  const LEAP_ARC_DUR = 1.85;
  const LEAP_SHOW_DUR = 5.4;

  b.onKoiLeap(() => {
    leapTimer = 0;
  });

  const koiPos = new Vector3();
  const koiNext = new Vector3();
  const koiNorm = new Vector3();
  const koiFwd = new Vector3();
  const koiTan = new Vector3();
  const pitchQ = new Quaternion();
  const xAxis = new Vector3(1, 0, 0);
  const bridgeMat = bridgeFrame.matrix;

  b.onUpdate((time, dt) => {
    if (leapTimer >= 0) {
      leapTimer += Math.max(0, dt);
      if (leapTimer > LEAP_SHOW_DUR) leapTimer = -1;
    }

    for (let i = 0; i < koiList.length; i++) {
      const koi = koiList[i];

      // Check whether this koi is actively leaping in a shimmering parabolic arc OVER the stone arch bridge!
      const localLeap = leapTimer >= 0 ? leapTimer - koi.leapDelay : -1;
      if (localLeap >= 0 && localLeap <= LEAP_ARC_DUR) {
        const u = localLeap / LEAP_ARC_DUR;
        const uNext = Math.min(1, u + 0.03);
        const evalLeap = (s: number, out: Vector3) => {
          const lx = koi.leapSign * (2.65 - 5.30 * s);
          const lz = koi.leapZ + Math.sin(s * Math.PI) * 0.35 * koi.leapSign;
          const ly = -0.08 + koi.leapPeak * 4 * s * (1 - s);
          out.set(lx, ly, lz).applyMatrix4(bridgeMat);
        };
        evalLeap(u, koiPos);
        evalLeap(uNext, koiNext);
        koiNorm.copy(koiPos).normalize();
        koiTan.copy(koiNext).sub(koiPos).normalize();
        koiFwd.copy(sphereTangent(koiNorm, koiTan));
        const pitch = -Math.asin(Math.max(-0.85, Math.min(0.85, koiTan.dot(koiNorm))));

        koi.group.position.copy(koiPos);
        koi.group.quaternion.copy(sphereOrientation(koiNorm, koiFwd));
        pitchQ.setFromAxisAngle(xAxis, pitch);
        koi.group.quaternion.multiply(pitchQ);
        koi.tail.rotation.y = Math.sin(time * 18.0 + koi.phase * 3) * 0.58;
        continue;
      }

      // Calm graceful pond swimming visibly under the translucent ink mirror water
      const t = time * koi.speed + koi.phase;
      const dtLook = 0.08;
      const sample = (ang: number, out: Vector3) => {
        const lx = koi.cx + Math.cos(ang) * koi.rx;
        const lz = koi.cz + (koi.fig8 ? Math.sin(ang * 2) * 0.55 : Math.sin(ang)) * koi.rz;
        out.set(lx, 0, lz).applyMatrix4(bridgeMat).normalize().multiplyScalar(SEA_RADIUS - 0.08);
      };
      sample(t, koiPos);
      sample(t + dtLook * Math.sign(koi.speed), koiNext);
      koiNorm.copy(koiPos).normalize();
      koiFwd.copy(koiNext).sub(koiPos);
      if (koiFwd.lengthSq() < 1e-8) koiFwd.set(0, 0, 1);
      koiFwd.copy(sphereTangent(koiNorm, koiFwd));

      koi.group.position.copy(koiPos);
      koi.group.quaternion.copy(sphereOrientation(koiNorm, koiFwd));
      koi.tail.rotation.y = Math.sin(time * 7.8 + koi.phase * 3) * 0.42;
    }
  });
}

// =============================================================================
// 2. SCULPTED COLOSSAL BAMBOO CALLIGRAPHY BRUSH SKY-BRIDGE (`brushridge`, Quest 4 — 焦墨)
// Faithfully modeled after `毛笔定妆照.png`, `concept-overview.png`, `concept-gameplay.png`!
// =============================================================================

/** Build a smooth high-segment lofted multi-tuft ink brush tip BufferGeometry in local space
 * (`z = 0` at ferrule collar extending along `+Z` to `z = tipLen`, gently curving downward in `-Y`).
 * Vertex-colored cleanly from dry mixed-hair `#d8cbb0` with wavy scalloped ink-dip boundary into
 * lush glossy charcoal wet ink `#25262a`! */
function createSculptedBrushTipGeometry(collarR: number, tipLen: number): BufferGeometry {
  const rings = 14;
  const radSegs = 24;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const dryCol = new Color(INK_PALETTE.brushTipBase);
  const dryShade = new Color('#bfa984');
  const wetCol = new Color(INK_PALETTE.brushTipInk);
  const tipBlack = new Color('#191a1e');
  const tmpCol = new Color();

  for (let i = 0; i <= rings; i++) {
    const u = i / rings;
    // Authentic calligraphy water-drop profile (`毛笔定妆照.png`: swells gracefully to 1.14x, tapers smoothly to fine point!)
    let profile: number;
    if (u < 0.26) {
      const s = u / 0.26;
      profile = 1.0 + 0.14 * Math.sin(s * Math.PI * 0.5);
    } else {
      const s = (u - 0.26) / 0.74;
      profile = 1.14 * Math.pow(Math.max(0.008, 1 - s), 1.38);
    }
    const z = u * tipLen;
    // Gentle artistic calligraphy brush-tip droop & sweeping S-curve in free misty air!
    const droopY = -0.36 * u * u;
    const swayX = Math.sin(u * Math.PI) * 0.08 * u;

    for (let j = 0; j <= radSegs; j++) {
      const a = (j / radSegs) * Math.PI * 2;
      // Subtle organic multi-tuft bristle fluting along the tapered lower brush tip!
      const flute = 1 + 0.055 * Math.sin(a * 7 + u * 2.5) * Math.sin(u * Math.PI);
      const r = collarR * profile * flute;
      const vx = swayX + Math.cos(a) * r;
      const vy = droopY + Math.sin(a) * r;
      positions.push(vx, vy, z);

      // Authentic wavy scalloped ink-dip line (`波浪蘸墨锋` from `毛笔定妆照.png`!)
      const waveBoundary = 0.28 + 0.085 * Math.sin(a * 6.0) + 0.035 * Math.cos(a * 11.0);
      const wetMix = Math.min(1, Math.max(0, (u - waveBoundary + 0.03) / 0.06));
      // Subtle dry-bristle longitudinal hair streaks on the dry upper portion
      const streak = 0.5 + 0.5 * Math.sin(a * 18.0);
      tmpCol.copy(dryCol).lerp(dryShade, streak * 0.34);
      const inkTone = wetCol.clone().lerp(tipBlack, Math.min(1, Math.max(0, (u - 0.55) / 0.45)));
      tmpCol.lerp(inkTone, wetMix);
      colors.push(tmpCol.r, tmpCol.g, tmpCol.b);
    }
  }

  const stride = radSegs + 1;
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < radSegs; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildCalligraphyBrushLandmark(ctx: Ctx): void {
  const { b, ground, dynamicGroup } = ctx;

  // Twin dramatic rocky sumi-e mountain peaks spanning `lat 16, lon 148`
  const peakSEPos = groundPoint(BRUSH_PEAK_SE, 0.48);
  const peakNWPos = groundPoint(BRUSH_PEAK_NW, 0.56);

  const spanVec = peakNWPos.clone().sub(peakSEPos);
  const spanLen = spanVec.length();
  const axisZ = spanVec.clone().normalize();
  const midPos = peakSEPos.clone().add(peakNWPos).multiplyScalar(0.5);
  const radialUp = midPos.clone().normalize();
  const axisX = new Vector3().crossVectors(radialUp, axisZ).normalize();
  const axisY = new Vector3().crossVectors(axisZ, axisX).normalize();

  const brushBasis = new Matrix4().makeBasis(axisX, axisY, axisZ).setPosition(peakSEPos);
  const toBrushWorld = (x: number, y: number, z: number) => new Vector3(x, y, z).applyMatrix4(brushBasis);

  // Graceful arched bamboo shaft curve `archY(u)` for `u ∈ [0, 1]` along the walkable shaft!
  const shaftEnd = spanLen - 0.35;
  const archLift = 1.05;
  const archY = (z: number) => {
    const u = Math.max(0, Math.min(1, z / shaftEnd));
    return archLift * Math.sin(u * Math.PI);
  };
  const archSlope = (z: number) => {
    const u = Math.max(0, Math.min(1, z / shaftEnd));
    return (archLift * Math.PI / shaftEnd) * Math.cos(u * Math.PI);
  };

  const bk = b.worldKit('brushridge');
  const bs = bk.s.withMatrix(brushBasis);

  const seFrame = b.placeAt(BRUSH_PEAK_SE, 0);
  const nwFrame = b.placeAt(BRUSH_PEAK_NW, 0);
  ground.disc(BRUSH_PEAK_SE, 3.0, 3.0, SONG.granite, { style: { rough: 0.18, halo: 0 } });
  ground.disc(BRUSH_PEAK_NW, 3.4, 3.4, SONG.granite, { style: { rough: 0.18, halo: 0 } });

  // Sculpted dark-ink sumi-e rocky peak crags cradling BOTH mountain shoulders (NO ugly balls!)
  songInkCrag(b.on(seFrame, 2.35, -1.75, 0.4, 0, 'brushridge'), 1.55, 601);
  songInkCrag(b.on(seFrame, -2.25, 1.65, 1.2, 0, 'brushridge'), 1.35, 602);
  songInkCrag(b.on(seFrame, 1.95, 2.35, 2.4, 0, 'brushridge'), 1.15, 605);
  songInkCrag(b.on(nwFrame, -2.55, -1.65, 0.7, 0, 'brushridge'), 1.55, 603);
  songInkCrag(b.on(nwFrame, 2.65, 1.35, 2.1, 0, 'brushridge'), 1.32, 604);
  songInkCrag(b.on(nwFrame, -1.85, 2.55, 1.1, 0, 'brushridge'), 1.18, 606);

  // 1. GRACEFUL 20-SEGMENT SMOOTH ARCHED BAMBOO SHAFT (`宣竹杆`, #e9dcc0) + 5 DOUBLE-RING NODES (`#c9b68e`)
  const shaftSegs = 20;
  const shaftRBase = 0.56;
  const shaftR = (u: number) => shaftRBase * (0.94 + 0.12 * u); // subtly tapers sleeker toward handle butt!

  // Polished dark-wood end cap bead at bamboo handle butt
  bs.cyl(shaftR(0) * 0.90, 0.24, 0, archY(0), -0.22, SONG.timberDark, {
    seg: 18,
    rot: [Math.PI * 0.5 - Math.atan(archSlope(0)), 0, 0],
    caps: 'both',
    noFooting: true,
    jitter: 0,
  });

  const deckHalfW = 0.58;
  const deckPointsL: Vector3[] = [];
  const deckPointsR: Vector3[] = [];

  for (let i = 0; i < shaftSegs; i++) {
    const u0 = i / shaftSegs;
    const u1 = (i + 1) / shaftSegs;
    const z0 = u0 * shaftEnd;
    const z1 = u1 * shaftEnd;
    const y0 = archY(z0);
    const y1 = archY(z1);
    const r0 = shaftR(u0);
    const r1 = shaftR(u1);
    const segLen = Math.hypot(z1 - z0, y1 - y0);
    const pitch = Math.atan2(y1 - y0, z1 - z0);

    // Smooth high-segment cylindrical bamboo link (`seg: 18` — zero chunky faceting!)
    bs.cyl(r0, segLen + 0.04, 0, y0, z0, INK_PALETTE.brushBamboo, {
      seg: 18,
      rTop: r1,
      rot: [Math.PI * 0.5 - pitch, 0, 0],
      caps: 'both',
      noFooting: true,
      jitter: 0,
    });

    // Subtle sleek timber-plank catwalk tread hugging the top spine of the bamboo shaft
    // (narrow enough that the curved golden bamboo cylinder gleams unmistakably along both flanks!)
    const zm = (z0 + z1) * 0.5;
    const ym = (y0 + y1) * 0.5;
    const rm = (r0 + r1) * 0.5;
    bs.box(deckHalfW * 1.38, 0.055, segLen + 0.04, 0, ym + rm * 0.98, zm, i % 2 ? SONG.timberLight : SONG.timber, {
      rot: [-pitch, 0, 0],
      noFooting: true,
      jitter: 0,
    });

    // Slender bamboo rope-rail posts & twin rope handrails along edges (`concept-gameplay.png`!)
    if (i > 0 && i < shaftSegs - 1 && i % 2 === 0) {
      for (const sx of [-1, 1]) {
        bs.cyl(0.028, 0.44, sx * (deckHalfW * 0.96), ym + rm * 0.92, z0, SONG.timberDark, { seg: 5, noFooting: true });
      }
    }
    if (i >= 1 && i < shaftSegs - 1) {
      for (const sx of [-1, 1]) {
        const px = sx * (deckHalfW * 0.96);
        bs.rod(px, y0 + r0 * 0.92 + 0.34, z0, px, y1 + r1 * 0.92 + 0.34, z1, 0.016, INK_PALETTE.brushBambooShade, {
          seg: 4,
          noFooting: true,
        });
      }
    }

    // Iconic DOUBLE-RING BAMBOO NODES (`双弧竹节`, #c9b68e) at 4 evenly spaced rhythm joints!
    if (i > 0 && i % 4 === 0) {
      const nodeRot: [number, number, number] = [Math.PI * 0.5 - pitch, 0, 0];
      bs.cyl(r0 * 1.08, 0.065, 0, y0, z0 - 0.06, INK_PALETTE.brushBambooShade, {
        seg: 18,
        rot: nodeRot,
        caps: 'both',
        noFooting: true,
        jitter: 0,
      });
      bs.cyl(r0 * 1.08, 0.065, 0, y0, z0 + 0.03, INK_PALETTE.brushBambooShade, {
        seg: 18,
        rot: nodeRot,
        caps: 'both',
        noFooting: true,
        jitter: 0,
      });
    }

    deckPointsL.push(toBrushWorld(-deckHalfW, y0 + r0 * 1.01, z0));
    deckPointsR.push(toBrushWorld(deckHalfW, y0 + r0 * 1.01, z0));
    if (i === shaftSegs - 1) {
      deckPointsL.push(toBrushWorld(-deckHalfW, y1 + r1 * 1.01, z1));
      deckPointsR.push(toBrushWorld(deckHalfW, y1 + r1 * 1.01, z1));
    }
  }

  // Welded smooth continuous walkable collider along the arched bamboo catwalk!
  for (let i = 0; i < shaftSegs; i++) {
    addWalkableQuad(ctx, deckPointsL[i], deckPointsR[i], deckPointsR[i + 1], deckPointsL[i + 1]);
  }

  // Quest 4 (`焦墨 · 踏笔锋收五颗墨珠`): 5 glowing ink-dewdrop orbs spaced cleanly along the arched bamboo shaft!
  const dewFrac = [0.14, 0.32, 0.50, 0.68, 0.85];
  for (const u of dewFrac) {
    const z = u * shaftEnd;
    const y = archY(z) + shaftR(u) + 0.58;
    const pos = toBrushWorld(0, y, z);
    const normal = pos.clone().normalize();
    b.questBrushDewdrops.push({
      position: pos,
      normal,
      forward: sphereTangent(normal, axisZ),
    });
  }

  // 2. SLEEK TAPERED GLOSSY CHARCOAL FERRULE (`焦墨笔斗`, #262626) + CRISP WHITE BAND (`笔斗白杠`, #faf6eb)
  // Continues smoothly off the NW end of the arch in FREE MISTY AIR (ZERO stone boxes intersecting it!)
  const endY = archY(shaftEnd);
  const endPitch = Math.atan(archSlope(shaftEnd)) * 0.55; // gently levels out into majestic brush point!
  const ferruleStart = shaftEnd - 0.06;
  const ferruleLen = 1.56;
  const ferruleR0 = shaftR(1) * 1.04;
  const ferruleR1 = shaftR(1) * 1.14;
  const ferruleDir = new Vector3(0, Math.sin(endPitch), Math.cos(endPitch)).normalize();

  bs.cyl(ferruleR0, ferruleLen, 0, endY, ferruleStart, INK_PALETTE.brushFerrule, {
    seg: 20,
    rTop: ferruleR1,
    rot: [Math.PI * 0.5 - endPitch, 0, 0],
    caps: 'both',
    noFooting: true,
    jitter: 0,
  });
  // Crisp white signature collar band (`笔斗白杠`) wrapping around the dark charcoal ferrule!
  const bandPosZ = ferruleStart + ferruleLen * 0.58 * ferruleDir.z;
  const bandPosY = endY + ferruleLen * 0.58 * ferruleDir.y;
  bs.cyl(ferruleR0 * 1.07, 0.13, 0, bandPosY, bandPosZ, INK_PALETTE.brushBand, {
    seg: 20,
    rot: [Math.PI * 0.5 - endPitch, 0, 0],
    caps: 'both',
    noFooting: true,
    jitter: 0,
  });

  // 3. SCULPTED FLOWING MULTI-TUFT INK BRUSH TIP (`波浪蘸墨锋`) projecting dramatically into free air!
  const tipStartZ = ferruleStart + ferruleLen * ferruleDir.z;
  const tipStartY = endY + ferruleLen * ferruleDir.y;
  const tipWorldPos = toBrushWorld(0, tipStartY, tipStartZ);
  const tipWorldZ = ferruleDir.clone().transformDirection(brushBasis).normalize();
  const tipWorldX = axisX.clone();
  const tipWorldY = new Vector3().crossVectors(tipWorldZ, tipWorldX).normalize();
  const tipMatrix = new Matrix4().makeBasis(tipWorldX, tipWorldY, tipWorldZ).setPosition(tipWorldPos);

  const tipGeo = createSculptedBrushTipGeometry(ferruleR1 * 0.99, 4.15);
  const tipMat = createToonMaterial({ vertexColors: true, name: 'SculptedBrushTip' });
  const tipMesh = new Mesh(tipGeo, tipMat);
  tipMesh.name = 'SculptedBrushTip';
  tipMesh.matrixAutoUpdate = false;
  tipMesh.matrix.copy(tipMatrix);
  tipMesh.matrixWorldNeedsUpdate = true;
  dynamicGroup.add(tipMesh);

  // 4. SE MOUNTAIN ENTRY GATEHOUSE PAVILION (`笔桥亭`, concept-overview.png!) + Grounded Approach Stair!
  const seGatePos = toBrushWorld(0, archY(0.15) + shaftR(0) * 0.96, 0.15);
  const seGateK = b.kitAtPoint(seGatePos, axisZ);
  for (const sx of [-1.02, 1.02]) {
    seGateK.s.cyl(0.095, 2.65, sx, -0.45, 0, SONG.timberDark, { seg: 7, noFooting: true });
    seGateK.c.cyl(0.11, 2.2, sx, 0, 0, '#fff', { seg: 5, noFooting: true });
  }
  seGateK.s.box(2.45, 0.16, 0.28, 0, 2.16, 0, SONG.timberDark, { noFooting: true });
  songRoof(ctx, seGateK, 2.65, 1.65, 2.24, 0.78, { walkable: false, lite: false, finials: true, flyingCorners: true });
  songPaperLantern(ctx, seGateK, -0.88, 2.10, 0.45, { scale: 0.85, light: true });

  // Clean grounded stone entry steps climbing smoothly from Peak SE terrain onto the SE bamboo handle butt!
  const seFootY = seGateK.groundY(0, -2.25);
  addStoneStairway(ctx, seGateK, 1.58, -2.25, seFootY, -0.15, 0.02, 5, true);

  // 5. NW SIDE-LANDING EXIT DECK & GROUNDED STAIR OFF THE FERRULE SHOULDER (leaves brush tip 100% CLEAN!)
  const nwExitZ = shaftEnd - 0.55;
  const nwExitPos = toBrushWorld(0, archY(nwExitZ) + shaftR(0.95) * 1.0, nwExitZ);
  const nwExitK = b.kitAtPoint(nwExitPos, axisZ);
  // Handcrafted timber-plank side landing with carved corner posts & subtle side rail curbs
  for (let p = 0; p < 5; p++) {
    const pz = -0.60 + p * 0.30;
    nwExitK.s.box(1.55, 0.09, 0.26, -0.92, -0.04, pz, p % 2 ? SONG.timber : SONG.timberLight, { noFooting: true });
  }
  nwExitK.s.box(1.58, 0.10, 0.08, -0.92, 0.03, -0.72, SONG.timberDark, { noFooting: true });
  nwExitK.s.box(1.58, 0.10, 0.08, -0.92, 0.03, 0.72, SONG.timberDark, { noFooting: true });
  nwExitK.s.cyl(0.08, 1.85, -1.62, -1.86, -0.66, SONG.timberDark, { seg: 6, noFooting: true });
  nwExitK.s.cyl(0.08, 1.85, -1.62, -1.86, 0.66, SONG.timberDark, { seg: 6, noFooting: true });
  // Low bamboo railing along north-west edge of side landing
  nwExitK.s.cyl(0.032, 0.44, -1.62, 0.0, 0.66, SONG.timberDark, { seg: 5, noFooting: true });
  nwExitK.s.rod(-0.45, 0.36, 0.66, -1.62, 0.36, 0.66, 0.018, INK_PALETTE.brushBambooShade, { seg: 4, noFooting: true });
  addWalkableQuad(
    ctx,
    nwExitK.p(-1.72, 0.03, -0.76),
    nwExitK.p(-0.1, 0.03, -0.76),
    nwExitK.p(-0.1, 0.03, 0.76),
    nwExitK.p(-1.72, 0.03, 0.76),
  );
  // Grounded stair stepping cleanly outward along `-X` down onto Peak NW overlook terrain!
  const nwStairK = nwExitK.at(-1.72, 0, 0, -Math.PI * 0.5);
  const nwFootY = nwStairK.groundY(0, 2.25);
  addStoneStairway(ctx, nwStairK, 1.32, 0.02, 0.03, 2.25, nwFootY, 5, false);

  // Iconic Vermilion Seal Banner Mast (`concept-gameplay.png`) rising beside the ferrule!
  const mastPos = toBrushWorld(0.98, endY + shaftR(1) * 0.8, ferruleStart + 0.12);
  const mastK = b.kitAtPoint(mastPos, axisZ);
  mastK.s.cyl(0.055, 3.65, 0, -0.35, 0, SONG.timberDark, { seg: 7, noFooting: true });
  mastK.s.box(0.92, 0.06, 0.06, 0.45, 3.22, 0, SONG.timberDark, { noFooting: true });
  mastK.f.box(0.78, 1.28, 0.04, 0.45, 2.55, 0, SONG.vermilion, { sway: 0.85, swayHeight: 3.6, noFooting: true });
  mastK.f.box(0.48, 0.48, 0.055, 0.45, 2.68, 0, SONG.plaster, { sway: 0.85, swayHeight: 3.6, noFooting: true });
  mastK.f.box(0.24, 0.24, 0.065, 0.45, 2.68, 0, INK_PALETTE.ink, { sway: 0.85, swayHeight: 3.6, noFooting: true });

  // Bamboo, plum & stone lantern accents framing the twin rocky peaks
  songPlumTree(b.on(nwFrame, -2.55, 2.45, 0.6, 0, 'brushridge'), 610, 1.12);
  songBambooCluster(b.on(seFrame, 2.55, 1.95, -0.4, 0, 'brushridge'), 611, 5, 3.8);
  songStoneLantern(ctx, b.on(nwFrame, 1.85, -1.85, 0, 0, 'brushridge'), 0.95, true);

  // Cat Anchor: 焦墨 (`jiaomo`) perched proudly on the flat Peak NW stone overlook beside the giant brush!
  const jiaomoSpot = groundPoint(dir(24.4, 165.0), 0.04);
  const jiaomoNorm = jiaomoSpot.clone().normalize();
  const jiaomoFwd = sphereTangent(jiaomoNorm, peakSEPos.clone().sub(jiaomoSpot));
  b.cats.jiaomo = { position: jiaomoSpot, normal: jiaomoNorm, forward: jiaomoFwd };

  // Secret Calligraphic Seal Page #5: rocky overlook beside the flowing sculpted brush tip!
  const pg5Dir = dir(26.2, 167.2);
  const pg5Pos = groundPoint(pg5Dir, 0.55);
  b.secretPages.push({
    id: 'page-brush',
    title: '落笔山河',
    poem: '巨毫横架苍烟外，挥墨成山亦成猫',
    position: pg5Pos,
    normal: pg5Dir,
  });
}

// =============================================================================
// 3. OPEN-TERRACE SUMMIT MOON-VIEWING PAVILION (`观月飞檐亭`, `lat 42, lon 6`)
// Rear Double-Eaved Song Pavilion + Front WIDE OPEN Moon-Viewing Stone Terrace (`观月露台`)
// ZERO PILLARS BLOCKING THE 5 CATS OR THE COLOSSAL FULL MOON!
// =============================================================================
function buildMoonPavilionLandmark(ctx: Ctx): void {
  const { b, ground, mats, dynamicGroup } = ctx;

  const pavF = b.place(42, 6, 0); // +Z = North (giant Full Moon!), -Z = South (Courtyard!)
  const k = b.kit(pavF, 'moonpavilion');

  ground.disc(MOONPAVILION_DIR, 5.6, 5.6, SONG.granite, { style: { rough: 0.16, halo: 0, mottle: 0.35 } });

  // Grand TERRAIN-HUGGING SPHERICAL south stairway descending cleanly to just north of Courtyard's Moon Gate!
  addSphericalStairway(ctx, pavF, 0, -8.10, -5.25, 2.85, 9, 0.42, 'moonpavilion', true);
  songPaperLantern(ctx, b.on(pavF, -2.25, -7.85, 0, 0, 'moonpavilion'), 0, 1.92, 0, { scale: 0.94, light: true, postHeight: 1.92 });
  songPaperLantern(ctx, b.on(pavF, 2.25, -7.85, 0, 0, 'moonpavilion'), 0, 1.92, 0, { scale: 0.94, light: false, postHeight: 1.92 });

  // Grounded East & West approach stairs leading straight onto the summit promenade
  addStoneStairway(ctx, k.at(0, 0, -0.5, Math.PI * 0.5), 2.15, -4.95, -0.18, -3.75, 0.42, 4, false);
  addStoneStairway(ctx, k.at(0, 0, -0.5, -Math.PI * 0.5), 2.15, -4.95, -0.18, -3.75, 0.42, 4, false);

  // =========================================================================
  // (A) WIDE UNIFIED SUMMIT STONE TERRACE DECK (`z ∈ [-5.3, +3.65]`, top `y = 0.44`)
  // =========================================================================
  const terraceY = 0.44;
  // Grounded massive masonry foundation extending -1.4 deep into the summit rock (zero edge floating!)
  k.s.box(7.6, 1.84, 8.95, 0, terraceY - 0.92, -0.82, SONG.graniteMid, { noFooting: true });
  // Crisp warm Xuan-stone paving deck surface
  k.s.box(7.35, 0.10, 8.70, 0, terraceY - 0.04, -0.82, SONG.plasterWarm, { noFooting: true });
  // Welded smooth walkable terrace deck collider covering BOTH rear pavilion AND open north moon terrace!
  addWalkableQuad(ctx, k.p(-3.75, terraceY, 3.65), k.p(3.75, terraceY, 3.65), k.p(3.75, terraceY, -5.30), k.p(-3.75, terraceY, -5.30));

  // Low carved Song stone cliff balustrade ONLY around the open north/east/west moon-terrace edges!
  // Height = 0.34u (below cat eye level & well below the moon horizon — ZERO visual obstruction!)
  const balH = 0.34;
  const balTop = terraceY + balH;
  // North front cliff rail (`z = +3.55`)
  k.s.box(7.35, balH, 0.14, 0, terraceY + balH * 0.5, 3.55, SONG.plaster, { noFooting: true });
  k.s.box(7.45, 0.065, 0.22, 0, balTop, 3.55, SONG.granite, { noFooting: true });
  // East & West moon-terrace rails (`z = -0.5 .. +3.55`)
  for (const sx of [-1, 1]) {
    k.s.box(0.14, balH, 4.10, sx * 3.62, terraceY + balH * 0.5, 1.52, SONG.plaster, { noFooting: true });
    k.s.box(0.22, 0.065, 4.18, sx * 3.62, balTop, 1.52, SONG.granite, { noFooting: true });
    // Sculpted low corner lotus posts on the moon terrace rim
    for (const pz of [-0.45, 1.55, 3.55]) {
      k.s.box(0.22, balH + 0.10, 0.22, sx * 3.62, terraceY + (balH + 0.10) * 0.5, pz, SONG.granite, { noFooting: true });
      k.s.ball(0.08, sx * 3.62, balTop + 0.14, pz, SONG.plaster, { detail: 1, noFooting: true });
    }
  }
  for (const px of [-1.85, 0, 1.85]) {
    k.s.box(0.20, balH + 0.08, 0.20, px, terraceY + (balH + 0.08) * 0.5, 3.55, SONG.granite, { noFooting: true });
    k.s.ball(0.075, px, balTop + 0.13, 3.55, SONG.plaster, { detail: 1, noFooting: true });
  }

  // =========================================================================
  // (B) GRAND REAR DOUBLE-EAVED SONG PAVILION (`z = -3.05` — 100% BEHIND THE OPEN TERRACE!)
  // =========================================================================
  const pavZ = -3.05;
  const pk = k.at(0, terraceY, pavZ);
  const colR = 2.08;
  const colH = 2.68;

  // 8 slender lacquered timber columns at `z ∈ [-5.13, -0.97]` — COMPLETELY CLEAR of the open moon terrace!
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const cx = Math.cos(a) * colR;
    const cz = Math.sin(a) * colR;
    pk.s.cyl(0.16, 0.16, cx, 0.0, cz, SONG.granite, { seg: 8, noFooting: true });
    pk.s.cyl(0.10, colH, cx, 0.06, cz, SONG.timberDark, { seg: 7, noFooting: true });
    pk.c.cyl(0.11, colH, cx, 0.06, cz, '#fff', { seg: 6, noFooting: true });
  }

  // Bracket cornice frieze (`斗拱` + vermilion architrave accent)
  pk.s.cyl(colR + 0.14, 0.22, 0, colH - 0.16, 0, SONG.timberDark, { seg: 8, caps: 'both', noFooting: true });
  pk.s.cyl(colR + 0.24, 0.09, 0, colH + 0.04, 0, SONG.vermilion, { seg: 8, caps: 'both', noFooting: true });

  // Lower double-pitched sweeping octagonal Song roof (`y = 2.74 -> 3.68`) with 8 dramatic ribbed hips + flying eaves!
  pk.s.cyl(3.48, 0.11, 0, 2.64, 0, SONG.timberDark, { seg: 8, rTop: 3.60, caps: 'both', noFooting: true });
  pk.s.cyl(3.66, 0.44, 0, 2.74, 0, SONG.tileMid, { seg: 8, rTop: 2.38, caps: 'both', noFooting: true });
  pk.s.cyl(2.46, 0.46, 0, 3.16, 0, SONG.tileDark, { seg: 8, rTop: 1.78, caps: 'both', noFooting: true });
  for (let i = 0; i < 8; i++) {
    const theta = (i / 8) * Math.PI * 2;
    const ex = Math.sin(theta) * 3.42;
    const ez = Math.cos(theta) * 3.42;
    // Radiating dark hip-ridge rib running from upper crown down to each upturned flying-eave horn!
    pk.s.rod(Math.sin(theta) * 1.72, 3.62, Math.cos(theta) * 1.72, ex, 2.78, ez, 0.055, SONG.tileRidge, { seg: 5, noFooting: true });
    // Turned flying-eave corner horn (`飞檐翘角`)
    pk.s.box(0.22, 0.08, 0.52, Math.sin(theta) * 3.56, 2.86, Math.cos(theta) * 3.56, SONG.tileRidge, {
      rot: [-0.34, theta, 0],
      noFooting: true,
    });
  }

  // Warm glowing octagonal clerestory story (`y = 3.58 -> 4.18`)
  pk.s.cyl(1.62, 0.58, 0, 3.58, 0, SONG.timberDark, { seg: 8, caps: 'both', noFooting: true });
  pk.d.cyl(1.66, 0.34, 0, 3.70, 0, SONG.windowGlow, { seg: 8, glow: GLOW.windows, noFooting: true });

  // Upper octagonal sweeping crown roof (`y = 4.12 -> 5.45`) + ribbed hips + upturned eaves + bronze gourd finial!
  pk.s.cyl(2.48, 0.10, 0, 4.04, 0, SONG.timberDark, { seg: 8, rTop: 2.60, caps: 'both', noFooting: true });
  pk.s.cyl(2.64, 0.42, 0, 4.12, 0, SONG.tileMid, { seg: 8, rTop: 1.38, caps: 'both', noFooting: true });
  pk.s.cyl(1.44, 0.90, 0, 4.50, 0, SONG.tileDark, { seg: 8, rTop: 0.10, caps: 'both', noFooting: true });
  for (let i = 0; i < 8; i++) {
    const theta = (i / 8) * Math.PI * 2;
    pk.s.rod(Math.sin(theta) * 0.14, 5.38, Math.cos(theta) * 0.14, Math.sin(theta) * 2.52, 4.16, Math.cos(theta) * 2.52, 0.045, SONG.tileRidge, {
      seg: 5,
      noFooting: true,
    });
    pk.s.box(0.18, 0.07, 0.42, Math.sin(theta) * 2.58, 4.24, Math.cos(theta) * 2.58, SONG.tileRidge, {
      rot: [-0.34, theta, 0],
      noFooting: true,
    });
  }
  // Crown spire gourd finial (`宝顶`)
  pk.s.cyl(0.20, 0.16, 0, 5.36, 0, SONG.tileRidge, { seg: 8, noFooting: true });
  pk.s.ball(0.17, 0, 5.64, 0, SONG.tileRidge, { scale: [0.85, 1.35, 0.85], detail: 1, noFooting: true });
  pk.s.cone(0.08, 0.36, 0, 5.82, 0, SONG.tileRidge, { seg: 6, noFooting: true });

  // 4 glowing vermilion paper lanterns suspended under lower pavilion eaves
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    songPaperLantern(ctx, pk, Math.cos(a) * 2.75, 2.72, Math.sin(a) * 2.75, { scale: 0.94, light: i < 2 });
  }

  // Sculptural flanking plum trees & sumi-e crags framing the outer flanks (leaving center Moon view 100% OPEN!)
  songPlumTree(b.on(pavF, 5.25, 0.65, -0.5, 0, 'moonpavilion'), 701, 1.18);
  songPlumTree(b.on(pavF, -5.15, 0.85, 0.6, 0, 'moonpavilion'), 702, 1.12);
  songInkCrag(b.on(pavF, 4.85, -3.25, 0.3, 0, 'moonpavilion'), 1.25, 703);
  songInkCrag(b.on(pavF, -4.95, -3.15, 1.5, 0, 'moonpavilion'), 1.18, 704);
  songStoneLantern(ctx, b.on(pavF, 3.15, -0.35, 0, 0, 'moonpavilion'), 0.92, true);
  songStoneLantern(ctx, b.on(pavF, -3.15, -0.35, 0, 0, 'moonpavilion'), 0.92, false);

  // =========================================================================
  // (C) GLOWING VERMILION SEAL DAIS ON THE OPEN MOON TERRACE + EXACT FINALE CAMERA!
  // =========================================================================
  const altarZ = 1.92;
  k.s.cyl(1.18, 0.10, 0, terraceY, altarZ, SONG.granite, { seg: 20, noFooting: true });
  k.d.box(0.88, 0.055, 0.88, 0, terraceY + 0.09, altarZ, SONG.vermilionBright, { glow: GLOW.beacon, noFooting: true });
  k.d.box(0.58, 0.070, 0.58, 0, terraceY + 0.10, altarZ, SONG.plaster, { glow: GLOW.beacon, noFooting: true });
  k.d.box(0.32, 0.080, 0.32, 0, terraceY + 0.11, altarZ, SONG.vermilion, { glow: GLOW.beacon, noFooting: true });

  const altarPos = k.p(0, terraceY + 0.12, altarZ);
  addHalo(altarPos, 1.45, GLOW.beacon);

  const sealLight = {
    position: k.p(0, terraceY + 1.15, altarZ),
    color: new Color('#ff6c48'),
    intensity: 0.48,
    radius: 7.8,
  };
  b.pointLights.push(sealLight);

  // `anchors.altar` right on the open Moon-Viewing Terrace facing North (+Z) toward the colossal Moon!
  b.altar = k.anchor(0, terraceY + 0.06, altarZ, 0, 1);

  // Exact unobstructed finale postcard camera!
  // Placed cleanly on the open stone terrace (`z = -0.82`, clear in front of all rear pavilion pillars
  // which end at `z = -1.02`!) with comfortable 2.75u framing width so ALL 5 cats (焦墨, 朱砂, 小墨, 青黛, 白宣)
  // AND the entire colossal luminous pale-ink full moon fit cleanly inside one breathtaking postcard frame!
  b.finaleCamPos = k.p(-0.28, terraceY + 1.06, -0.82);
  b.finaleLookAt = k.p(0.05, terraceY + 0.86, altarZ + 0.95);

  // MRT-safe glowing calligraphic Vermilion Seal Ring floating around the open moon terrace dais
  const sealRingMat = new ShaderMaterial({
    name: 'MoonSealRing',
    side: DoubleSide,
    userData: { noOutline: true, castShadow: false },
    uniforms: {
      uTime: { value: 0 },
      uLit: { value: 0.20 },
      uVermilion: { value: new Color(INK_PALETTE.vermilionBright) },
      uGold: { value: new Color('#ffd99a') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vLocal;
      void main() {
        vLocal = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uLit;
      uniform vec3 uVermilion, uGold;
      varying vec2 vLocal;
      void main() {
        float r = length(vLocal);
        float ang = atan(vLocal.y, vLocal.x);
        float outerRing = exp(-pow((r - 0.92) / 0.045, 2.0));
        float innerRing = exp(-pow((r - 0.72) / 0.032, 2.0)) * 0.75;
        float sealMark = smoothstep(0.65, 0.92, cos(ang * 8.0 - uTime * 0.55)) * smoothstep(0.68, 0.96, r) * (1.0 - smoothstep(0.95, 1.0, r));
        float pulse = 0.82 + 0.18 * sin(uTime * 2.4);
        float alpha = (outerRing + innerRing + sealMark * 0.65) * uLit * pulse * 0.78;
        if (alpha < 0.004) discard;
        vec3 col = mix(uVermilion, uGold, clamp(innerRing * 0.55 + uLit * 0.25, 0.0, 1.0));
        gl_FragColor = vec4(col * (1.1 + uLit * 0.45), clamp(alpha, 0.0, 0.88));
      }
    `,
  });
  overlayBlending(sealRingMat, true);

  const sealRingMesh = new Mesh(new RingGeometry(0.62, 1.0, 64, 1), sealRingMat);
  sealRingMesh.name = 'MoonSealRing';
  sealRingMesh.renderOrder = 6;
  sealRingMesh.userData.noOutline = true;
  sealRingMesh.userData.ignoreDepthPrepass = true;
  sealRingMesh.frustumCulled = false;

  const ringGroup = new Group();
  ringGroup.name = 'MoonSealGroup';
  ringGroup.position.copy(k.p(0, terraceY + 0.06, altarZ));
  ringGroup.quaternion.copy(sphereOrientation(pavF.up.clone(), pavF.forward.clone()));
  sealRingMesh.rotation.x = -Math.PI * 0.5;
  sealRingMesh.scale.setScalar(2.05);
  ringGroup.add(sealRingMesh);
  dynamicGroup.add(ringGroup);

  let sealLitTarget = 0;
  let sealLitCurrent = 0;
  b.onMoonSeal(lit => {
    sealLitTarget = lit ? 1 : 0;
  });

  b.onUpdate((time, dt) => {
    sealLitCurrent += (sealLitTarget - sealLitCurrent) * (1 - Math.exp(-Math.max(0, dt) * 3.2));
    sealRingMat.uniforms.uTime.value = time;
    sealRingMat.uniforms.uLit.value = 0.18 + sealLitCurrent * 0.82;
    sealRingMesh.scale.setScalar(1.75 + sealLitCurrent * 1.15);

    const pulse = 0.5 + 0.5 * Math.sin(time * 2.8);
    mats.setGlow(GLOW.beacon, [1.28, 0.34, 0.24], 0.38 + 0.14 * pulse + sealLitCurrent * 1.15);
    sealLight.intensity = 0.48 + sealLitCurrent * 1.35 + pulse * 0.12;
  });
}

// =============================================================================
// 4. 15 INTERACTIVE KNOCKABLE INK PROPS (`world.props`, EVERY ONE TAGGED WITH `district`)
// =============================================================================
function buildKnockableProps(ctx: Ctx): void {
  const { b, dynamicGroup } = ctx;

  const propRoot = new Group();
  propRoot.name = 'InkKnockableProps';
  dynamicGroup.add(propRoot);

  const celadonMat = createToonMaterial({ color: INK_PALETTE.celadonPot, name: 'PropCeladon' });
  const soilMat = createToonMaterial({ color: INK_PALETTE.woodDark, name: 'PropSoil' });
  const leafMat = createToonMaterial({ color: INK_PALETTE.bambooLight, name: 'PropSprout' });
  const inkstoneMat = createToonMaterial({ color: INK_PALETTE.tileRidge, name: 'PropInkstone' });
  const wetInkMat = createToonMaterial({ color: INK_PALETTE.inkDeep, name: 'PropWetInk' });
  const woodMat = createToonMaterial({ color: INK_PALETTE.wood, name: 'PropWood' });
  const fishMat = createToonMaterial({ color: INK_PALETTE.stoneLight, name: 'PropFish' });
  const lanternMat = createToonMaterial({ color: INK_PALETTE.vermilionBright, emissive: 0.45, name: 'PropLantern' });
  const capMat = createToonMaterial({ color: INK_PALETTE.woodDark, name: 'PropCap' });

  const potGeo = new CylinderGeometry(0.24, 0.16, 0.32, 12);
  const potRimGeo = new CylinderGeometry(0.27, 0.25, 0.06, 12);
  const soilGeo = new SphereGeometry(0.18, 8, 6);
  soilGeo.scale(1, 0.42, 1);
  const sproutGeo = new ConeGeometry(0.06, 0.18, 5);

  const stoneGeo = new CylinderGeometry(0.26, 0.28, 0.10, 14);
  const inkPoolGeo = new CylinderGeometry(0.17, 0.17, 0.025, 12);
  const miniBrushGeo = new CylinderGeometry(0.022, 0.022, 0.38, 6);

  const poleGeo = new CylinderGeometry(0.032, 0.038, 0.96, 6);
  const crossGeo = new CylinderGeometry(0.024, 0.024, 0.72, 6);
  const fishGeo = new SphereGeometry(0.095, 8, 6);
  fishGeo.scale(0.45, 1.6, 0.3);

  const lanternGeo = new IcosahedronGeometry(0.18, 1);
  lanternGeo.scale(0.95, 1.24, 0.95);
  const capGeo = new CylinderGeometry(0.10, 0.10, 0.04, 8);

  interface PropSpec {
    id: string;
    kind: InkToyKind;
    district: string;
    position: Vector3;
    yaw?: number;
  }

  const courtF = b.place(0, 0, 0);
  const mainHallK = b.on(courtF, 4.95, 0.85, -Math.PI * 0.46, 0, 'courtyard');
  const southWallK = b.on(courtF, 0.95, -4.85, 0.08, 0, 'courtyard');
  const benchK = b.on(courtF, 2.15, -0.75, 0.14, 0, 'courtyard');
  const bamF = b.place(14, 46, -20);
  const teaK = b.on(bamF, 0.0, 1.05, 0, 0, 'bamboo');
  const bridgeFrame = b.placeRadius(KOIPOND_DIR, 26 * DEG, SEA_RADIUS);
  const plumF = b.place(10, -46, 22);
  const plumWestK = b.on(plumF, 3.65, 0.75, -Math.PI * 0.42, 0, 'plumlane');
  const plumEastK = b.on(plumF, -3.75, 1.45, Math.PI * 0.42, 0, 'plumlane');
  const nwFrame = b.placeAt(BRUSH_PEAK_NW, 0);
  const seFrame = b.placeAt(BRUSH_PEAK_SE, 0);
  const pavF = b.place(42, 6, 0);
  const pavK = b.kit(pavF, 'moonpavilion');

  const specs: PropSpec[] = [
    // Courtyard (4 juicy instant props right from spawn!)
    { id: 'inkstone-courtyard', kind: 'inkstone', district: 'courtyard', position: benchK.p(0, 0.60, 0), yaw: 0.3 },
    { id: 'pot-courtyard-eave', kind: 'pot', district: 'courtyard', position: mainHallK.p(0.65, 1.24, 1.88), yaw: 0.1 },
    { id: 'pot-courtyard-wall', kind: 'pot', district: 'courtyard', position: southWallK.p(-0.45, 1.26, 0), yaw: 0.4 },
    { id: 'fishrack-courtyard', kind: 'fishrack', district: 'courtyard', position: b.on(courtF, -2.35, 0.65, 0.4, 0, 'courtyard').p(0, 0.02, 0), yaw: 0.4 },

    // Bamboo Courtyard (2 props)
    { id: 'pot-bamboo-terrace', kind: 'pot', district: 'bamboo', position: teaK.p(-1.55, 0.44, -1.52), yaw: 0.6 },
    { id: 'inkstone-bamboo', kind: 'inkstone', district: 'bamboo', position: teaK.p(1.42, 0.44, -1.48), yaw: -0.4 },

    // Koi Pond (2 props)
    { id: 'fishrack-koipond', kind: 'fishrack', district: 'koipond', position: b.on(bridgeFrame, 2.35, 5.15, 0.25, 0, 'koipond').p(0, 0.02, 0), yaw: 0.3 },
    { id: 'lantern-koipond', kind: 'lantern', district: 'koipond', position: b.on(bridgeFrame, -2.35, 5.05, -0.3, 0, 'koipond').p(0, 0.02, 0), yaw: -0.2 },

    // Plum Blossom Lane (4 clustered props right around `questPlumZone` for juicy Quest 3 swipe combos!)
    { id: 'pot-plum-west-eave', kind: 'pot', district: 'plumlane', position: plumWestK.p(-0.55, 1.24, 1.82), yaw: 0.2 },
    { id: 'pot-plum-east-eave', kind: 'pot', district: 'plumlane', position: plumEastK.p(0.45, 1.24, 1.76), yaw: -0.3 },
    { id: 'inkstone-plum-alley', kind: 'inkstone', district: 'plumlane', position: b.on(plumF, -0.95, 0.55, 0.2, 0, 'plumlane').p(0, 0.02, 0), yaw: 0.5 },
    { id: 'fishrack-plumlane', kind: 'fishrack', district: 'plumlane', position: b.on(plumF, 1.35, 1.15, -0.35, 0, 'plumlane').p(0, 0.02, 0), yaw: -0.4 },

    // Brush Ridge (2 props)
    { id: 'lantern-brushridge', kind: 'lantern', district: 'brushridge', position: b.on(seFrame, -1.75, 1.45, 0.4, 0, 'brushridge').p(0, 0.02, 0), yaw: 0.4 },
    { id: 'pot-brushridge', kind: 'pot', district: 'brushridge', position: b.on(nwFrame, 1.85, -1.25, 0.5, 0, 'brushridge').p(0, 0.02, 0), yaw: 0.5 },

    // Summit Moon-Viewing Terrace (1 prop tucked cleanly on western terrace side)
    { id: 'inkstone-moonpavilion', kind: 'inkstone', district: 'moonpavilion', position: pavK.p(2.75, 0.46, 0.65), yaw: 0.2 },
  ];

  interface PropSim {
    handle: InkPropHandle;
    kind: InkToyKind;
    anchorGroup: Group;
    bodyGroup: Group;
    normal: Vector3;
    localPos: Vector3;
    localVel: Vector3;
    rot: Vector3;
    angVel: Vector3;
    active: boolean;
    bounces: number;
    swingAngle: number;
    swingVel: number;
    swingAxis: Vector3;
    twist: number;
    twistVel: number;
  }

  const sims: PropSim[] = [];

  for (const spec of specs) {
    const normal = spec.position.clone().normalize();
    const forward = sphereTangent(normal, new Vector3(0, 1, 0)).applyAxisAngle(normal, spec.yaw ?? 0);

    const anchorGroup = new Group();
    anchorGroup.name = `Prop:${spec.id}`;
    anchorGroup.position.copy(spec.position);
    anchorGroup.quaternion.copy(sphereOrientation(normal, forward));
    propRoot.add(anchorGroup);

    const bodyGroup = new Group();
    anchorGroup.add(bodyGroup);

    if (spec.kind === 'pot') {
      const pot = new Mesh(potGeo, celadonMat);
      pot.position.y = 0.16;
      const rim = new Mesh(potRimGeo, celadonMat);
      rim.position.y = 0.33;
      const soil = new Mesh(soilGeo, soilMat);
      soil.position.y = 0.32;
      const sproutA = new Mesh(sproutGeo, leafMat);
      sproutA.position.set(0.04, 0.42, 0);
      sproutA.rotation.z = -0.28;
      const sproutB = new Mesh(sproutGeo, leafMat);
      sproutB.position.set(-0.05, 0.40, 0.03);
      sproutB.rotation.z = 0.34;
      bodyGroup.add(pot, rim, soil, sproutA, sproutB);
    } else if (spec.kind === 'inkstone') {
      const stone = new Mesh(stoneGeo, inkstoneMat);
      stone.position.y = 0.05;
      const pool = new Mesh(inkPoolGeo, wetInkMat);
      pool.position.y = 0.105;
      const brush = new Mesh(miniBrushGeo, woodMat);
      brush.position.set(0.08, 0.13, 0.02);
      brush.rotation.set(0, 0.3, Math.PI * 0.5);
      bodyGroup.add(stone, pool, brush);
    } else if (spec.kind === 'fishrack') {
      const postL = new Mesh(poleGeo, woodMat);
      postL.position.set(-0.34, 0.48, 0);
      const postR = new Mesh(poleGeo, woodMat);
      postR.position.set(0.34, 0.48, 0);
      const bar = new Mesh(crossGeo, woodMat);
      bar.rotation.z = Math.PI * 0.5;
      bar.position.y = 0.92;
      anchorGroup.add(postL, postR, bar);

      bodyGroup.position.set(0, 0.92, 0);
      for (let f = -1; f <= 1; f++) {
        const fish = new Mesh(fishGeo, fishMat);
        fish.position.set(f * 0.19, -0.28, 0);
        bodyGroup.add(fish);
      }
    } else {
      const post = new Mesh(poleGeo, capMat);
      post.scale.set(1.15, 1.38, 1.15);
      post.position.set(-0.18, 0.66, 0);
      const arm = new Mesh(crossGeo, capMat);
      arm.scale.set(1, 0.62, 1);
      arm.rotation.z = Math.PI * 0.5;
      arm.position.set(0.02, 1.28, 0);
      anchorGroup.add(post, arm);

      bodyGroup.position.set(0.20, 1.26, 0);
      const bulb = new Mesh(lanternGeo, lanternMat);
      bulb.position.y = -0.26;
      const topCap = new Mesh(capGeo, capMat);
      topCap.position.y = -0.05;
      const botCap = new Mesh(capGeo, capMat);
      botCap.position.y = -0.47;
      bodyGroup.add(bulb, topCap, botCap);

      b.addPointLight(spec.position.clone().addScaledVector(normal, 0.95), '#ff784c', 0.85, 5.2);
    }

    const invAnchorQuat = anchorGroup.quaternion.clone().invert();
    const sim: PropSim = {
      handle: {
        id: spec.id,
        kind: spec.kind,
        district: spec.district,
        position: spec.position.clone(),
        normal: normal.clone(),
        knocked: false,
        knock(impulseDir: Vector3) {
          this.knocked = true;
          const localDir = impulseDir.clone().normalize().applyQuaternion(invAnchorQuat);
          localDir.y = 0;
          if (localDir.lengthSq() < 1e-4) localDir.set(0, 0, 1);
          localDir.normalize();

          if (spec.kind === 'pot' || spec.kind === 'inkstone') {
            sim.active = true;
            sim.bounces = 0;
            const speed = spec.kind === 'pot' ? 2.6 : 2.1;
            sim.localVel.set(localDir.x * speed, 3.2 + (spec.kind === 'pot' ? 0.6 : 0.2), localDir.z * speed);
            sim.angVel.set(localDir.z * 11.5, (Math.random() - 0.5) * 6.5, -localDir.x * 11.5);
          } else {
            sim.active = true;
            sim.swingAxis.set(localDir.z, 0, -localDir.x).normalize();
            sim.swingVel = Math.min(15, Math.abs(sim.swingVel) * 0.4 + 12.2);
            sim.twistVel = (Math.random() > 0.5 ? 1 : -1) * 7.5;
          }
        },
      },
      kind: spec.kind,
      anchorGroup,
      bodyGroup,
      normal,
      localPos: new Vector3(),
      localVel: new Vector3(),
      rot: new Vector3(),
      angVel: new Vector3(),
      active: false,
      bounces: 0,
      swingAngle: 0,
      swingVel: 0,
      swingAxis: new Vector3(1, 0, 0),
      twist: 0,
      twistVel: 0,
    };

    sims.push(sim);
    b.props.push(sim.handle);
  }

  const tmpQ = new Quaternion();
  const twistQ = new Quaternion();
  const yAxis = new Vector3(0, 1, 0);
  const worldPosScratch = new Vector3();

  b.onUpdate((time, dt) => {
    const step = Math.min(0.05, Math.max(0, dt));
    for (const sim of sims) {
      if (sim.kind === 'pot' || sim.kind === 'inkstone') {
        if (!sim.active) continue;
        sim.localVel.y -= 13.5 * step;
        sim.localPos.addScaledVector(sim.localVel, step);
        sim.rot.addScaledVector(sim.angVel, step);

        const horiz = Math.hypot(sim.localPos.x, sim.localPos.z);
        if (horiz > 1.65) {
          const clampScale = 1.65 / horiz;
          sim.localPos.x *= clampScale;
          sim.localPos.z *= clampScale;
          sim.localVel.x *= -0.35;
          sim.localVel.z *= -0.35;
        }

        const restY = sim.kind === 'pot' ? 0.18 : 0.06;
        if (sim.localPos.y <= restY && sim.localVel.y < 0) {
          sim.localPos.y = restY;
          sim.bounces++;
          if (sim.bounces <= 2 && Math.abs(sim.localVel.y) > 0.55) {
            sim.localVel.y = -sim.localVel.y * 0.42;
            sim.localVel.x *= 0.62;
            sim.localVel.z *= 0.62;
            sim.angVel.multiplyScalar(0.55);
          } else {
            sim.localVel.set(0, 0, 0);
            sim.angVel.set(0, 0, 0);
            sim.rot.z = Math.sign(sim.rot.z || 1) * 1.38;
            sim.active = false;
          }
        }
        sim.bodyGroup.position.copy(sim.localPos);
        sim.bodyGroup.rotation.set(sim.rot.x, sim.rot.y, sim.rot.z);
        worldPosScratch.copy(sim.localPos).applyQuaternion(sim.anchorGroup.quaternion).add(sim.anchorGroup.position);
        sim.handle.position.copy(worldPosScratch);
      } else {
        const breeze = Math.sin(time * 2.1 + sim.anchorGroup.position.x * 3.0) * 0.06;
        if (sim.active) {
          const gravityAcc = -24.0 * Math.sin(sim.swingAngle);
          sim.swingVel = (sim.swingVel + gravityAcc * step) * Math.exp(-1.55 * step);
          sim.swingAngle += sim.swingVel * step;
          sim.swingAngle = Math.max(-1.25, Math.min(1.25, sim.swingAngle));

          sim.twistVel = (sim.twistVel - sim.twist * 12.0 * step) * Math.exp(-2.1 * step);
          sim.twist += sim.twistVel * step;

          if (Math.abs(sim.swingAngle) < 0.015 && Math.abs(sim.swingVel) < 0.05 && Math.abs(sim.twistVel) < 0.05) {
            sim.active = false;
            sim.swingAngle = 0;
            sim.swingVel = 0;
            sim.twist = 0;
          }
        }
        tmpQ.setFromAxisAngle(sim.swingAxis, sim.swingAngle + breeze);
        twistQ.setFromAxisAngle(yAxis, sim.twist);
        sim.bodyGroup.quaternion.copy(tmpQ).multiply(twistQ);
      }
    }
  });
}

/** Assemble all iconic landmarks (Arched Koi Pond Bridge + 8 Leaping Koi + Chime Lantern,
 * Sculpted Arched Colossal Calligraphy Brush Sky-Bridge + 5 Dewdrop Anchors, Open-Terrace
 * Summit Moon-Viewing Pavilion + Exact Unobstructed Finale Camera) & 15 district-tagged props. */
export function buildLandmarks(ctx: Ctx): void {
  buildKoiPondLandmark(ctx);
  buildCalligraphyBrushLandmark(ctx);
  buildMoonPavilionLandmark(ctx);
  buildKnockableProps(ctx);
}
