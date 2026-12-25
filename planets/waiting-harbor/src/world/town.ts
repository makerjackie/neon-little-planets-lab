import { Shape } from 'three';
import { dir, SEA_RADIUS } from '../chapter/data';
import type { Ctx, Kit } from './context';
import { addHalo } from './halos';
import { mix, shade, shapePrim, type ColorLike, type Prim } from './kit';
import { C } from './palette';
import { GLOW } from './materials';
import { terrainHeight } from './terrain';

export type RoofStyle = 'gableSide' | 'gableFront' | 'hip';
export type AwningStyle = 'rust' | 'blue' | 'ochre';

export interface CottageOptions {
  w: number;
  d: number;
  stories: 1 | 2 | 3;
  wall: ColorLike;
  roof: ColorLike;
  roofStyle?: RoofStyle;
  dormers?: 0 | 1 | 2;
  chimney?: 'left' | 'right' | 'center' | 'none';
  shutters?: ColorLike;
  awning?: AwningStyle;
  flowerBox?: boolean;
  doorSide?: 'center' | 'left' | 'right' | 'none';
  plinthH?: number;
  porchLight?: boolean;
  detailLevel?: 'hero' | 'standard';
}

/** Generous semicircular stone archway wall cutout (`width=1, height=1, depth=1`, arch bottom centered at x=0).
 * Opening spans `61%` of width (`±0.305`) and rises to `82.5%` of wall height (`spring 0.52 + radius 0.305`)
 * so both traveler AND FollowCamera glide smoothly through without ever clipping the lintel! */
export function archWallPrim(): Prim {
  return shapePrim('harbor-stone-arch-v2', () => {
    const s = new Shape();
    const hw = 0.5;
    const ahw = 0.305;
    const spring = 0.52;
    s.moveTo(-hw, 0);
    s.lineTo(-ahw, 0);
    s.lineTo(-ahw, spring);
    s.absarc(0, spring, ahw, Math.PI, 0, true);
    s.lineTo(ahw, 0);
    s.lineTo(hw, 0);
    s.lineTo(hw, 1);
    s.lineTo(-hw, 1);
    s.closePath();
    return s;
  }, 12);
}

/** Multi-pane glowing amber window with recessed sill, dark mullions & optional wooden shutters. */
function addWindow(
  k: Kit,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  rotY: number,
  opts: { shutter?: ColorLike; glow?: number; flowerBox?: boolean } = {},
): void {
  const wk = k.at(x, y, z, rotY);
  const glowCh = opts.glow ?? GLOW.windows;
  const trim = C.pierPost;
  const sill = C.stoneLight;

  // Warm glowing glass pane (proud 0.025 of wall -> zero z-fighting)
  wk.d.box(w, h, 0.03, 0, 0, 0.025, C.windowWarm, { glow: glowCh, noFooting: true, jitter: 0.03 });
  // Outer timber surround frame & cross mullions (proud 0.045)
  wk.s.frame(w + 0.07, h + 0.07, 0.055, 0.045, 0, 0, 0.015, trim, { noFooting: true, jitter: 0.02 });
  wk.s.box(0.032, h, 0.04, 0, 0, 0.048, trim, { noFooting: true, jitter: 0 });
  wk.s.box(w, 0.032, 0.04, 0, 0.03, 0.048, trim, { noFooting: true, jitter: 0 });
  // Projecting stone sill + upper lintel cap
  wk.s.box(w + 0.14, 0.065, 0.11, 0, -h / 2 - 0.04, 0.055, sill, { noFooting: true, jitter: 0.02 });
  wk.s.box(w + 0.12, 0.055, 0.08, 0, h / 2 + 0.04, 0.04, mix(sill, C.stoneBase, 0.3), { noFooting: true, jitter: 0.02 });

  // Open painted wooden shutters flanking the frame
  if (opts.shutter) {
    const sw = w * 0.44;
    for (const side of [-1, 1] as const) {
      wk.s.box(sw, h + 0.02, 0.036, side * (w / 2 + 0.05 + sw / 2), 0, 0.042, opts.shutter, { noFooting: true, jitter: 0.03 });
    }
  }

  // Optional window flower box with warm coastal blossoms
  if (opts.flowerBox) {
    const by = -h / 2 - 0.11;
    wk.s.box(w + 0.08, 0.11, 0.14, 0, by, 0.09, C.pierWood, { noFooting: true, jitter: 0.02 });
    wk.s.box(w + 0.02, 0.08, 0.11, 0, by + 0.07, 0.09, C.leafOlive, { noFooting: true, jitter: 0.04 });
    wk.d.box(0.06, 0.06, 0.06, -w * 0.28, by + 0.11, 0.11, C.starflower, { glow: GLOW.starflowers, noFooting: true });
    wk.s.box(0.06, 0.06, 0.06, 0.02, by + 0.12, 0.11, C.scarfRust, { noFooting: true });
    wk.d.box(0.055, 0.055, 0.055, w * 0.28, by + 0.11, 0.1, C.wildflowerWhite, { glow: GLOW.starflowers, noFooting: true });
  }
}

/** Striped cloth shopfront awning over a wide glowing storefront window. */
function addShopAwning(k: Kit, x: number, y: number, z: number, width: number, style: AwningStyle): void {
  const stripeA = style === 'rust' ? C.awningStripe : style === 'blue' ? C.roofSlate : C.plasterOchre;
  const stripeB = C.awningCream;
  const depth = 0.54;
  const ak = k.at(x, y, z, 0);

  const stripes = Math.max(4, Math.round(width / 0.18));
  const sw = width / stripes;
  const tilt = 0.34;
  for (let i = 0; i < stripes; i++) {
    const sx = -width / 2 + (i + 0.5) * sw;
    const col = i % 2 === 0 ? stripeA : stripeB;
    ak.s.box(sw + 0.005, 0.045, depth, sx, 0, depth * 0.45, col, { rot: [tilt, 0, 0], noFooting: true, jitter: 0.015 });
    ak.s.box(sw + 0.004, 0.11, 0.03, sx, -depth * Math.sin(tilt) * 0.48 - 0.06, depth * 0.9, col, { noFooting: true, jitter: 0.015 });
  }
  for (const side of [-1, 1] as const) {
    ak.s.rod(side * (width / 2 - 0.06), -0.26, 0.02, side * (width / 2 - 0.06), -0.08, depth * 0.82, 0.018, C.iron, { noFooting: true });
  }
}

/** Reusable storybook European coastal harbor cottage builder.
 * Grounded with a deep `-0.95` stone masonry plinth so it NEVER floats on slopes. */
export function harborCottage(k: Kit, opts: CottageOptions): void {
  const {
    w,
    d,
    stories,
    wall,
    roof,
    roofStyle = 'gableSide',
    dormers = stories >= 2 ? 1 : 0,
    chimney = 'right',
    shutters,
    awning,
    flowerBox = false,
    doorSide = 'center',
    plinthH = 0.4,
    porchLight = true,
    detailLevel = 'hero',
  } = opts;

  const floorH = stories === 1 ? 1.25 : stories === 2 ? 0.98 : 0.9;
  const bodyH = floorH * stories;
  const baseTop = plinthH;
  const roofY = baseTop + bodyH;
  const roofH = roofStyle === 'hip' ? Math.min(w, d) * 0.46 : (roofStyle === 'gableFront' ? w : d) * 0.5;
  const plinthBottom = -0.95;
  const plinthTotalH = plinthH - plinthBottom;
  const eaveOverhang = 0.23;
  const roofDark = shade(roof, -0.18);

  // 1. Deep Stone Masonry Foundation Plinth + Water-table Cap
  k.s.box(w + 0.14, plinthTotalH, d + 0.14, 0, plinthBottom + plinthTotalH / 2, 0, C.stoneBase, { jitter: 0.03 });
  k.s.box(w + 0.2, 0.08, d + 0.2, 0, plinthH, 0, C.stoneLight, { noFooting: true, jitter: 0.02 });

  // Solid building collider (clean box footprint, no trim snagging)
  k.c.box(w + 0.12, bodyH + plinthH + 0.85, d + 0.12, 0, (bodyH + plinthH) / 2 - 0.1, 0, '#fff', { noFooting: true });

  // 2. Main Plaster Walls
  k.s.box(w, bodyH, d, 0, baseTop + bodyH / 2, 0, wall, { noFooting: true, jitter: 0.025 });

  // Subtle horizontal belt courses between stories & eaves cornice
  for (let s = 1; s < stories; s++) {
    const by = baseTop + s * floorH;
    k.s.box(w + 0.06, 0.06, d + 0.06, 0, by, 0, mix(wall, C.stoneLight, 0.45), { noFooting: true, jitter: 0.015 });
  }
  k.s.box(w + 0.12, 0.08, d + 0.12, 0, roofY - 0.02, 0, C.pierPost, { noFooting: true, jitter: 0.02 });

  // Corner masonry quoins on hero cottages
  if (detailLevel === 'hero') {
    const quoinCol = mix(C.stoneLight, wall, 0.32);
    for (const sx of [-1, 1] as const) {
      for (const sz of [-1, 1] as const) {
        k.s.box(0.14, bodyH - 0.08, 0.14, sx * (w / 2 - 0.02), baseTop + bodyH / 2, sz * (d / 2 - 0.02), quoinCol, { noFooting: true, jitter: 0.02 });
      }
    }
  }

  // 3. Pitched Gable or Hip Roof + Timber Fascia & Ridge Cap
  if (roofStyle === 'gableFront') {
    k.s.gable(w - 0.02, roofH - 0.06, d - 0.02, 0, roofY, 0, wall, { noFooting: true, jitter: 0.02 });
    k.s.gable(w + eaveOverhang * 2, roofH, d + eaveOverhang * 2, 0, roofY + 0.03, 0, roof, { noFooting: true, jitter: 0.03 });
    k.s.box(0.1, 0.09, d + eaveOverhang * 2 + 0.06, 0, roofY + roofH + 0.03, 0, roofDark, { noFooting: true });
    if (w >= 1.55) {
      addWindow(k, 0, roofY + roofH * 0.42, d / 2 + 0.01, 0.28, 0.34, 0, { glow: GLOW.windows });
    }
  } else if (roofStyle === 'hip') {
    k.s.hip(w + eaveOverhang * 2, roofH, d + eaveOverhang * 2, 0.28, 0, roofY, 0, roof, { noFooting: true, jitter: 0.03 });
    k.s.box(Math.max(0.25, w * 0.44), 0.09, 0.11, 0, roofY + roofH, 0, roofDark, { noFooting: true });
  } else {
    k.s.gable(d + eaveOverhang * 2, roofH, w + eaveOverhang * 2, 0, roofY, 0, roof, {
      rot: [0, Math.PI / 2, 0],
      noFooting: true,
      jitter: 0.03,
    });
    k.s.box(w + eaveOverhang * 2 + 0.06, 0.09, 0.1, 0, roofY + roofH, 0, roofDark, { noFooting: true });
    const dormerCount = Math.min(2, dormers);
    if (dormerCount > 0) {
      const xs = dormerCount === 1 ? [0] : [-w * 0.24, w * 0.24];
      for (const dx of xs) {
        const dy = roofY + roofH * 0.44;
        const dz = d * 0.28;
        k.s.box(0.46, 0.44, 0.48, dx, dy, dz, wall, { noFooting: true, jitter: 0.02 });
        k.s.gable(0.58, 0.24, 0.56, dx, dy + 0.21, dz + 0.02, roofDark, { noFooting: true, jitter: 0.02 });
        addWindow(k, dx, dy - 0.01, dz + 0.24, 0.24, 0.28, 0, { glow: GLOW.windows });
      }
    }
  }

  // 4. Brick/Stone Chimney with Terracotta Clay Chimney Pots
  if (chimney !== 'none') {
    const cx = chimney === 'left' ? -w * 0.34 : chimney === 'right' ? w * 0.34 : 0;
    const cz = roofStyle === 'gableFront' ? -d * 0.24 : -d * 0.18;
    const chBase = roofY + roofH * 0.35;
    const chTop = roofY + roofH + 0.42;
    const chH = chTop - chBase;
    k.s.box(0.28, chH, 0.28, cx, chBase + chH / 2, cz, mix(C.stoneBase, C.roofTerracottaDark, 0.35), { noFooting: true, jitter: 0.03 });
    k.s.box(0.35, 0.07, 0.35, cx, chTop, cz, C.stoneLight, { noFooting: true });
    k.s.cyl(0.055, 0.16, cx - 0.05, chTop + 0.03, cz, C.roofTerracotta, { seg: 6, noFooting: true });
    if (detailLevel === 'hero') {
      k.s.cyl(0.048, 0.13, cx + 0.06, chTop + 0.03, cz + 0.02, C.roofTerracottaDark, { seg: 6, noFooting: true });
    }
  }

  // 5. Front Facade (+Z): Doorway, Stone Stoop, Porch Lantern, Shop Awning & Multi-Pane Windows
  const frontZ = d / 2;
  const doorW = 0.52;
  const doorH = Math.min(1.06, floorH * 0.88);
  const doorX = doorSide === 'left' ? -w * 0.26 : doorSide === 'right' ? w * 0.26 : 0;
  const doorColor = awning ? C.coatBlue : mix(C.pierPost, C.roofTerracottaDark, 0.25);

  if (doorSide !== 'none') {
    const dy = baseTop + doorH / 2;
    k.s.box(doorW + 0.14, doorH + 0.1, 0.07, doorX, dy + 0.02, frontZ + 0.02, C.stoneLight, { noFooting: true });
    k.s.box(doorW, doorH, 0.05, doorX, dy, frontZ + 0.045, doorColor, { noFooting: true, jitter: 0.02 });
    k.d.box(doorW * 0.72, 0.14, 0.03, doorX, baseTop + doorH - 0.12, frontZ + 0.065, C.windowWarm, { glow: GLOW.windows, noFooting: true });
    k.s.box(0.045, 0.045, 0.045, doorX + doorW * 0.32, dy - 0.04, frontZ + 0.08, C.brass, { noFooting: true });
    k.s.box(doorW + 0.28, plinthH + 0.24, 0.26, doorX, plinthH / 2 - 0.12, frontZ + 0.16, C.stoneBase, { noFooting: true });
    k.s.box(doorW + 0.32, 0.06, 0.3, doorX, plinthH - 0.01, frontZ + 0.16, C.stoneLight, { noFooting: true });

    if (porchLight) {
      const lx = doorX + (doorX > 0 ? -doorW * 0.72 : doorW * 0.72);
      const ly = baseTop + doorH * 0.82;
      k.s.box(0.05, 0.04, 0.18, lx, ly + 0.06, frontZ + 0.09, C.iron, { noFooting: true });
      k.s.cone(0.085, 0.07, lx, ly + 0.03, frontZ + 0.15, C.iron, { seg: 6, noFooting: true });
      k.d.box(0.09, 0.12, 0.09, lx, ly - 0.03, frontZ + 0.15, C.amberCore, { glow: GLOW.lanterns, noFooting: true });
    }
  }

  const groundWinY = baseTop + floorH * 0.56;
  if (awning) {
    const shopX = doorSide === 'left' ? w * 0.18 : doorSide === 'right' ? -w * 0.18 : 0;
    const shopW = doorSide === 'center' ? Math.min(1.1, w * 0.62) : Math.min(0.84, w * 0.45);
    if (doorSide === 'center') {
      addShopAwning(k, 0, baseTop + floorH * 0.94, frontZ + 0.03, Math.min(w - 0.18, 1.5), awning);
      if (w >= 1.7) {
        addWindow(k, -w * 0.34, groundWinY, frontZ, 0.32, 0.42, 0, { glow: GLOW.hearth });
        addWindow(k, w * 0.34, groundWinY, frontZ, 0.32, 0.42, 0, { glow: GLOW.hearth });
      }
    } else {
      addWindow(k, shopX, groundWinY - 0.04, frontZ, shopW, 0.52, 0, { glow: GLOW.hearth });
      addShopAwning(k, shopX, baseTop + floorH * 0.95, frontZ + 0.03, shopW + 0.26, awning);
    }
  } else {
    if (doorSide === 'center') {
      if (w >= 1.7) {
        addWindow(k, -w * 0.33, groundWinY, frontZ, 0.32, 0.42, 0, { shutter: shutters, flowerBox });
        addWindow(k, w * 0.33, groundWinY, frontZ, 0.32, 0.42, 0, { shutter: shutters, flowerBox });
      }
    } else if (doorSide === 'left') {
      addWindow(k, w * 0.2, groundWinY, frontZ, 0.42, 0.45, 0, { shutter: shutters, flowerBox });
    } else if (doorSide === 'right') {
      addWindow(k, -w * 0.2, groundWinY, frontZ, 0.42, 0.45, 0, { shutter: shutters, flowerBox });
    } else {
      addWindow(k, -w * 0.24, groundWinY, frontZ, 0.36, 0.44, 0, { shutter: shutters, flowerBox });
      addWindow(k, w * 0.24, groundWinY, frontZ, 0.36, 0.44, 0, { shutter: shutters });
    }
  }

  // Upper-story front windows
  for (let s = 1; s < stories; s++) {
    const wy = baseTop + (s + 0.52) * floorH;
    const cols = w >= 1.98 ? 3 : 2;
    for (let c = 0; c < cols; c++) {
      const wx = cols === 2 ? (c === 0 ? -w * 0.25 : w * 0.25) : (c - 1) * (w * 0.3);
      addWindow(k, wx, wy, frontZ, 0.32, 0.42, 0, {
        shutter: s === 1 ? shutters : undefined,
        flowerBox: flowerBox && s === 1 && c === 0,
      });
    }
  }

  // 6. Side & Rear Warm Windows so 360° Orbital Overview NEVER sees blank back walls!
  const sideY = stories >= 2 ? baseTop + floorH * 1.52 : groundWinY;
  addWindow(k, w / 2, sideY, 0, 0.3, 0.38, Math.PI / 2, { shutter: detailLevel === 'hero' ? shutters : undefined });
  addWindow(k, -w / 2, sideY, 0, 0.3, 0.38, -Math.PI / 2);
  addWindow(k, -w * 0.22, sideY, -d / 2, 0.32, 0.4, Math.PI);
  if (w >= 1.7) {
    addWindow(k, w * 0.22, sideY, -d / 2, 0.32, 0.4, Math.PI);
  }
  if (stories >= 2 && detailLevel === 'hero') {
    addWindow(k, 0, groundWinY, -d / 2, 0.32, 0.38, Math.PI);
  }
}

/** Iconic Stone Archway Passage bridging two neighboring harbor cottages over the cobbled main lane
 * (concept-overview.jpg centerpiece!). Clear opening 2.26u wide x 2.90u tall -> effortless walkthrough
 * for BOTH traveler AND FollowCamera with zero lintel clipping! */
function buildTownArchway(ctx: Ctx): void {
  const { b, ground } = ctx;
  const lat = 14.8;
  const lon = 4.4;
  const n = dir(lat, lon);
  const f = b.place(lat, lon, 198);
  const k = b.kit(f, 'town');
  ground.clear(n, 2.7);

  const totalW = 3.74;
  const archH = 3.52;
  const depth = 1.56;
  const pierW = 0.74;
  const halfOpen = totalW / 2 - pierW; // 1.13 -> clear width 2.26 units (>= 2.20u)!
  const archRx = totalW * 0.305;       // 1.141
  const archRy = archH * 0.305;        // 1.074
  const archCenterY = archH * 0.52;    // 1.830 -> crown clear height = 2.904 units (>= 2.75u)!

  // Deep masonry foundations under left & right piers ONLY (open center walkway!)
  for (const side of [-1, 1] as const) {
    const px = side * (halfOpen + pierW / 2);
    k.s.box(pierW + 0.14, 1.35, depth + 0.16, px, -0.35, 0, C.stoneDark, { jitter: 0.03 });
    k.s.box(pierW + 0.2, 0.09, depth + 0.22, px, 0.35, 0, C.stoneLight, { noFooting: true });
    // Sculpted stone impost cap right at the arch springline
    k.s.box(pierW + 0.12, 0.1, depth + 0.14, px, archCenterY, 0, C.stoneLight, { noFooting: true });
    // Solid colliders ONLY on left/right stone piers — central 2.26-unit opening is 100% clear!
    k.c.box(pierW, archH + 1.8, depth + 0.04, px, archH / 2 + 0.4, 0, '#fff', { noFooting: true });
  }

  // Sculpted tall semicircular stone arch body
  const archPrim = archWallPrim();
  k.s.shape(archPrim, totalW, archH, depth, 0, 0, -depth / 2, C.stoneBase, { noFooting: true, jitter: 0.03 });

  // 15 tightly-fitted sculpted stone voussoir blocks + proud central keystone hugging the higher arch cleanly
  const vousRx = archRx + 0.10;
  const vousRy = archRy + 0.10;
  const vousCount = 14;
  for (const faceZ of [depth / 2 + 0.03, -depth / 2 - 0.03]) {
    for (let i = 0; i <= vousCount; i++) {
      const a = (i / vousCount) * Math.PI;
      const vx = Math.cos(a) * vousRx;
      const vy = archCenterY + Math.sin(a) * vousRy;
      const tangentAngle = Math.atan2(vousRy * Math.cos(a), -vousRx * Math.sin(a));
      const isKeystone = i === 7;
      const col = isKeystone ? shade(C.stoneLight, 0.08) : i % 2 === 0 ? C.stoneLight : C.cobbleDark;
      k.s.box(isKeystone ? 0.29 : 0.275, isKeystone ? 0.32 : 0.22, isKeystone ? 0.1 : 0.08, vx, vy, faceZ, col, {
        rot: [0, 0, tangentAngle],
        noFooting: true,
        jitter: 0.02,
      });
    }
  }

  // Cornice molding above arch + upper bridge room overlooking the harbor
  k.s.box(totalW + 0.2, 0.11, depth + 0.24, 0, archH + 0.04, 0, C.stoneLight, { noFooting: true });
  const roomH = 1.2;
  const roomY = archH + 0.1;
  k.s.box(totalW - 0.08, roomH, depth - 0.06, 0, roomY + roomH / 2, 0, C.plasterCream, { noFooting: true, jitter: 0.02 });
  // Decorative timber corbels tucked over the outer piers (clear of the arch crown!)
  for (const side of [-1, 1] as const) {
    k.s.box(0.09, 0.34, 0.18, side * 1.32, archH - 0.12, depth / 2 + 0.06, C.pierPost, { rot: [0.42, 0, 0], noFooting: true });
  }
  const roofY = roomY + roomH;
  k.s.gable(depth + 0.44, 0.78, totalW + 0.3, 0, roofY, 0, C.roofSlate, { rot: [0, Math.PI / 2, 0], noFooting: true });
  k.s.box(totalW + 0.34, 0.08, 0.1, 0, roofY + 0.78, 0, C.roofSlateDark, { noFooting: true });

  addWindow(k, -0.58, roomY + roomH * 0.52, depth / 2 - 0.03, 0.4, 0.46, 0, { shutter: C.roofSlate, flowerBox: true });
  addWindow(k, 0.58, roomY + roomH * 0.52, depth / 2 - 0.03, 0.4, 0.46, 0, { shutter: C.roofSlate });
  addWindow(k, 0, roomY + roomH * 0.52, -depth / 2 + 0.03, 0.46, 0.46, Math.PI, { shutter: C.roofSlate });

  // Compact hanging wrought-iron lantern tucked neatly near the high vault crown (clear of FollowCamera!)
  const crownY = archCenterY + archRy; // 2.904
  const lanternY = crownY - 0.2;       // 2.704 (bottom at ~2.60 -> well above camera eye!)
  k.s.rod(0, crownY - 0.02, 0, 0, lanternY + 0.08, 0, 0.02, C.iron, { noFooting: true });
  k.s.cone(0.13, 0.09, 0, lanternY + 0.05, 0, C.iron, { seg: 6, noFooting: true });
  k.d.cyl(0.085, 0.14, 0, lanternY - 0.09, 0, C.amberCore, { seg: 6, glow: GLOW.lanterns, noFooting: true });
  const lPos = k.p(0, lanternY, 0);
  addHalo(lPos, 1.05, GLOW.lanterns);
  b.addPointLight(lPos, C.amberGlow, 1.35, 7.6);
}

/** Sculpted stepped stone retaining wall + mossy flower terrace linking hillside rows. */
function buildRetainingTerrace(
  ctx: Ctx,
  lat: number,
  lon: number,
  bearingDeg: number,
  w: number,
  d: number,
  h: number,
  zoneId = 'town',
): void {
  const { b, ground } = ctx;
  const n = dir(lat, lon);
  if (terrainHeight(n) < SEA_RADIUS + 0.2) return;
  const f = b.place(lat, lon, bearingDeg);
  const k = b.kit(f, zoneId);
  ground.clear(n, Math.max(w, d) * 0.55);

  const bottom = -0.9;
  const totalH = h - bottom;
  k.s.box(w, totalH, d, 0, bottom + totalH / 2, 0, C.stoneBase, { jitter: 0.03 });
  k.s.box(w + 0.14, 0.09, d + 0.14, 0, h, 0, C.stoneLight, { noFooting: true });
  k.s.box(w + 0.08, 0.24, 0.15, 0, h + 0.14, d / 2 - 0.04, C.stoneBase, { noFooting: true });
  k.s.box(w + 0.14, 0.06, 0.2, 0, h + 0.28, d / 2 - 0.04, C.stoneLight, { noFooting: true });
  k.s.box(w - 0.16, 0.12, d - 0.22, 0, h + 0.06, -0.05, C.grassMid, { noFooting: true, jitter: 0.04 });

  const bushCount = Math.max(2, Math.round(w / 0.6));
  for (let i = 0; i < bushCount; i++) {
    const bx = -w * 0.34 + (i / Math.max(1, bushCount - 1)) * w * 0.68;
    const bz = -d * 0.1 + ((i % 2) * 0.18 - 0.09);
    k.f.ball(0.21 + (i % 2) * 0.05, bx, h + 0.21, bz, i % 2 === 0 ? C.leafOlive : C.leafBright, {
      scale: [1.15, 0.78, 1.05],
      sway: 0.14,
      swayHeight: 0.9,
      noFooting: true,
    });
    k.d.box(0.068, 0.068, 0.068, bx + 0.07, h + 0.3, bz + 0.1, i % 2 === 0 ? C.starflower : C.wildflowerWhite, {
      glow: GLOW.starflowers,
      noFooting: true,
    });
  }
  k.c.box(w + 0.04, h + 0.32, d + 0.04, 0, h / 2, 0, '#fff', { noFooting: true });
}

/** Passenger's lantern-lit overlook nook at `lat: 11.5, lon: 3.5` beside a wooden bench & leather suitcase,
 * gazing down over the horseshoe harbor cove, tethered sailboat & lighthouse. */
function buildPassengerOverlook(ctx: Ctx): void {
  const { b, ground } = ctx;
  const lat = 11.5;
  const lon = 3.5;
  const n = dir(lat, lon);
  const f = b.place(lat, lon, 218);
  const k = b.kit(f, 'town');
  ground.clear(n, 1.9);

  // Register exact passenger NPC anchor on the stone overlook terrace (tucked neatly east of main lane!)
  b.npcs.passenger = k.anchor(-0.35, 0.02, -0.1, 0.25, 0.96);

  // Cozy wooden harbor bench tucked neatly beside the passenger (east edge of nook, clear of >=2u corridor!)
  const bk = k.at(-1.18, 0, -0.18, 0.28);
  bk.s.box(1.06, 0.07, 0.34, 0, 0.35, 0, C.pierWood, { noFooting: true });
  bk.s.box(1.06, 0.07, 0.06, 0, 0.6, -0.14, C.pierPlankLight, { noFooting: true });
  bk.s.box(1.06, 0.07, 0.06, 0, 0.72, -0.16, C.pierWood, { noFooting: true });
  for (const sx of [-0.43, 0.43]) {
    bk.s.box(0.07, 0.4, 0.32, sx, 0.18, 0, C.iron, { noFooting: true });
    bk.s.box(0.06, 0.4, 0.06, sx, 0.54, -0.14, C.iron, { rot: [-0.12, 0, 0], noFooting: true });
  }
  bk.c.box(1.08, 0.76, 0.4, 0, 0.38, 0, '#fff', { noFooting: true });

  // Vintage leather suitcase with brass corner clasps resting beside the bench
  const sk = k.at(-0.74, 0, 0.26, -0.45);
  sk.s.box(0.44, 0.23, 0.28, 0, 0.12, 0, C.satchelLeather, { noFooting: true });
  sk.s.box(0.46, 0.04, 0.05, 0, 0.12, 0.13, C.brass, { noFooting: true });
  sk.s.box(0.15, 0.05, 0.04, 0, 0.25, 0, C.pierPost, { noFooting: true });
  sk.s.box(0.3, 0.15, 0.21, -0.02, 0.3, -0.02, C.roofTerracottaDark, { rot: [0, 0.22, 0], noFooting: true });

  // Warm crooked harbor lamp illuminating the passenger's waiting nook
  const lk = k.at(-1.62, 0, 0.2, 0.35);
  lk.s.cyl(0.11, 0.45, 0, -0.15, 0, C.stoneDark, { seg: 6, rTop: 0.08, noFooting: true });
  lk.s.cyl(0.045, 1.75, 0, 0.28, 0, C.iron, { seg: 6, rTop: 0.032, noFooting: true });
  lk.s.rod(0, 2.0, 0, 0.16, 2.18, 0.12, 0.024, C.iron, { noFooting: true });
  lk.s.rod(0.16, 2.18, 0.12, 0.34, 2.08, 0.22, 0.022, C.iron, { noFooting: true });
  lk.s.cone(0.13, 0.1, 0.34, 2.03, 0.22, C.iron, { seg: 6, noFooting: true });
  lk.d.cyl(0.085, 0.18, 0.34, 1.86, 0.22, C.amberCore, { seg: 6, glow: GLOW.lanterns, noFooting: true });
  const lp = lk.p(0.34, 1.95, 0.22);
  addHalo(lp, 0.9, GLOW.lanterns);
  b.addPointLight(lp, C.amberGlow, 1.25, 6.8);
}

interface TownHouseSpec extends CottageOptions {
  lat: number;
  lon: number;
  bearing: number;
  light?: boolean;
  zoneId?: string;
}

/** Build the complete Lantern Old Town (`lat: -10..24, lon: -20..24`):
 * Harbor Waterfront Row, Iconic Stone Archway Street, East Stepped Cove Cascade,
 * Upper Terraced Cottages, Retaining Garden Walls & Passenger Overlook Nook. */
export function buildTown(ctx: Ctx): void {
  const { b, ground } = ctx;
  b.towns.push({ dir: dir(14, 4), radius: 7.5 });

  // 1. Iconic Stone Archway bridging the main cobbled lane (`lat 14.8, lon 4.4`)
  buildTownArchway(ctx);

  // 2. Passenger's Lantern-Lit Overlook Nook (`lat 11.5, lon 3.5`)
  buildPassengerOverlook(ctx);

  // 3. Complete 20-Cottage Harbor Town Amphitheater (verified crystal-clear of all lanes, stairs & corridors!)
  const houses: TownHouseSpec[] = [
    // --- FRONT WATERFRONT ROW (generous >= 2.1u corridor from Pier -> Stair A -> Town Archway!) ---
    {
      lat: 8.8, lon: -15.8, bearing: 186, w: 1.8, d: 1.46, stories: 2,
      wall: C.plasterCream, roof: C.roofSlate, roofStyle: 'gableSide', dormers: 2,
      chimney: 'left', shutters: C.roofSlateDark, flowerBox: true, doorSide: 'left',
    },
    {
      lat: 8.8, lon: -10.2, bearing: 184, w: 1.76, d: 1.46, stories: 2,
      wall: C.plasterOchre, roof: C.roofTerracotta, roofStyle: 'gableFront', dormers: 0,
      chimney: 'right', awning: 'blue', doorSide: 'left', light: true,
    },
    {
      // Shifted cleanly west-north so Waterfront -> Town Archway lane has zero stoop/corner snag!
      lat: 9.2, lon: -5.0, bearing: 188, w: 1.72, d: 1.42, stories: 2,
      wall: C.plasterCream, roof: C.roofSlate, roofStyle: 'gableSide', dormers: 2,
      chimney: 'left', awning: 'rust', flowerBox: true, doorSide: 'right', light: true,
    },
    // Right of waterfront stair & archway lane (bakery / chandlery shopfront!)
    {
      lat: 7.8, lon: 10.2, bearing: 216, w: 1.82, d: 1.46, stories: 2,
      wall: C.plasterCream, roof: C.roofTerracotta, roofStyle: 'gableFront', dormers: 0,
      chimney: 'right', awning: 'rust', shutters: C.roofCopper, doorSide: 'left', light: true,
    },

    // --- ARCHWAY FLANKING TALL TOWNHOUSES (framing the wider 3.74u stone archway cleanly!) ---
    {
      lat: 15.0, lon: -4.6, bearing: 194, w: 1.74, d: 1.44, stories: 3,
      wall: C.plasterOchre, roof: C.roofSlate, roofStyle: 'gableSide', dormers: 1,
      chimney: 'left', shutters: C.roofSlateDark, flowerBox: true, doorSide: 'right',
    },
    {
      lat: 12.4, lon: 10.0, bearing: 210, w: 1.66, d: 1.38, stories: 3,
      wall: C.plasterCream, roof: C.roofTerracotta, roofStyle: 'gableFront', dormers: 0,
      chimney: 'right', awning: 'blue', shutters: C.roofSlate, doorSide: 'left', light: true,
    },

    // --- EAST COVE STEPPED WATERFRONT CASCADE (cleanly clear of Quay, East Cove Alley & Pine Bluff Trail!) ---
    {
      lat: 4.0, lon: 9.2, bearing: 232, w: 1.66, d: 1.38, stories: 2,
      wall: C.plasterPeach, roof: C.roofTerracotta, roofStyle: 'gableSide', dormers: 1,
      chimney: 'right', shutters: C.pineMid, flowerBox: true, doorSide: 'center', light: true,
    },
    {
      lat: 0.4, lon: 21.4, bearing: 248, w: 1.72, d: 1.42, stories: 2,
      wall: C.plasterSlate, roof: C.roofSlateDark, roofStyle: 'gableSide', dormers: 1,
      chimney: 'left', shutters: C.roofTerracottaDark, doorSide: 'left', light: true,
    },
    {
      lat: -11.4, lon: 14.8, bearing: 268, w: 1.54, d: 1.32, stories: 1,
      wall: C.plasterCream, roof: C.roofTerracottaDark, roofStyle: 'hip', dormers: 0,
      chimney: 'right', flowerBox: true, doorSide: 'center',
    },

    // --- EAST HILLSIDE STEPPED TERRACE ROW (behind East Cove Curved Staircase) ---
    {
      lat: 11.8, lon: 24.0, bearing: 224, w: 1.82, d: 1.46, stories: 2,
      wall: C.plasterSage, roof: C.roofTerracotta, roofStyle: 'gableSide', dormers: 1,
      chimney: 'left', shutters: C.roofSlate, doorSide: 'center', light: true,
    },
    {
      lat: 5.2, lon: 23.2, bearing: 236, w: 1.76, d: 1.44, stories: 2,
      wall: C.plasterOchre, roof: C.roofSlate, roofStyle: 'gableFront', dormers: 0,
      chimney: 'right', shutters: C.roofCopper, flowerBox: true, doorSide: 'right',
    },
    {
      lat: 18.2, lon: 21.6, bearing: 208, w: 1.82, d: 1.46, stories: 2,
      wall: C.plasterPeach, roof: C.roofSlateDark, roofStyle: 'gableSide', dormers: 2,
      chimney: 'right', shutters: C.plasterCream, doorSide: 'left',
    },
    {
      lat: 22.4, lon: 15.2, bearing: 196, w: 1.8, d: 1.48, stories: 2,
      wall: C.plasterCream, roof: C.roofTerracotta, roofStyle: 'gableSide', dormers: 1,
      chimney: 'left', flowerBox: true, doorSide: 'center',
    },

    // --- UPPER WEST HILLSIDE TERRACE (behind front shops, flanking Clocktower climb) ---
    {
      lat: 23.6, lon: -1.8, bearing: 182, w: 1.84, d: 1.48, stories: 2,
      wall: C.plasterCream, roof: C.roofSlate, roofStyle: 'gableSide', dormers: 2,
      chimney: 'right', shutters: C.roofCopper, flowerBox: true, doorSide: 'center', light: true,
    },
    {
      lat: 14.8, lon: -10.8, bearing: 188, w: 1.8, d: 1.48, stories: 2,
      wall: C.plasterPeach, roof: C.roofTerracotta, roofStyle: 'gableSide', dormers: 1,
      chimney: 'left', shutters: C.roofSlate, doorSide: 'right', light: true,
    },
    {
      lat: 14.4, lon: -16.2, bearing: 194, w: 1.76, d: 1.44, stories: 2,
      wall: C.plasterSlate, roof: C.roofSlateDark, roofStyle: 'gableFront', dormers: 0,
      chimney: 'right', shutters: C.plasterCream, doorSide: 'left',
    },
    {
      lat: 23.8, lon: -9.0, bearing: 186, w: 1.8, d: 1.46, stories: 2,
      wall: C.plasterOchre, roof: C.roofCopper, roofStyle: 'hip', dormers: 0,
      chimney: 'center', shutters: C.roofSlateDark, doorSide: 'center',
    },
    {
      lat: 15.6, lon: -25.6, bearing: 158, w: 1.65, d: 1.38, stories: 1,
      wall: C.plasterCream, roof: C.roofTerracotta, roofStyle: 'gableSide', dormers: 1,
      chimney: 'left', flowerBox: true, doorSide: 'center',
      zoneId: 'lighthouse',
    },

    // --- UPPER-WEST HILLSIDE BRIDGE (tying Town, Lighthouse & Clocktower in Overview!) ---
    {
      lat: 25.4, lon: -21.2, bearing: 176, w: 1.82, d: 1.48, stories: 2,
      wall: C.plasterCream, roof: C.roofTerracotta, roofStyle: 'gableSide', dormers: 1,
      chimney: 'left', shutters: C.roofSlate, flowerBox: true, doorSide: 'center', light: true,
      zoneId: 'town',
    },
    {
      lat: 32.6, lon: -25.4, bearing: 166, w: 1.78, d: 1.46, stories: 2,
      wall: C.plasterOchre, roof: C.roofSlate, roofStyle: 'gableFront', dormers: 0,
      chimney: 'right', shutters: C.roofCopper, flowerBox: true, doorSide: 'left',
      zoneId: 'clocktower',
    },
  ];

  for (const h of houses) {
    const n = dir(h.lat, h.lon);
    if (terrainHeight(n) < SEA_RADIUS + 0.16) continue;
    const f = b.place(h.lat, h.lon, h.bearing);
    const k = b.kit(f, h.zoneId ?? 'town');
    harborCottage(k, h);
    ground.clear(n, Math.hypot(h.w, h.d) * 0.58 + 0.35);

    if (h.light) {
      const lp = k.p(0, 1.35, h.d / 2 + 0.45);
      addHalo(lp, 0.72, GLOW.lanterns);
      b.addPointLight(lp, C.amberGlow, 1.05, 6.2);
    }
  }

  // 4. Stepped Stone Retaining Walls & Mossy Flower Terraces framing the hillside & Clocktower flanks
  buildRetainingTerrace(ctx, 26.2, 18.8, 198, 1.6, 1.1, 0.65);
  buildRetainingTerrace(ctx, 27.6, -12.2, 184, 1.6, 1.1, 0.62);
  buildRetainingTerrace(ctx, 23.6, -15.4, 188, 1.5, 1.05, 0.56);
  buildRetainingTerrace(ctx, 29.8, -17.6, 174, 1.65, 1.1, 0.62, 'clocktower');
  buildRetainingTerrace(ctx, 14.8, 26.2, 218, 1.6, 1.08, 0.6);
  buildRetainingTerrace(ctx, 7.6, 26.0, 232, 1.55, 1.05, 0.54);

  // 5. Additional Strategic Warm Point-Light Pools across the Main Street & Stairs
  const extraPools: [number, number, number, number][] = [
    [3.2, -1.6, 1.15, 6.8],   // Waterfront quay landing
    [18.0, 5.4, 1.15, 6.8],   // Upper Archway Terrace
    [21.0, 6.0, 1.1, 6.5],    // Grand Clocktower Stairway mid-landing
  ];
  for (const [lat, lon, intensity, radius] of extraPools) {
    const p = b.place(lat, lon, 0, 1.7).origin;
    b.addPointLight(p, C.amberGlow, intensity, radius);
  }
}
