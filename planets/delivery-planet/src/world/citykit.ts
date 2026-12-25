import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DataTexture,
  DoubleSide, LinearFilter, Matrix4, Mesh, PlaneGeometry, RGBAFormat, ShaderMaterial,
  SRGBColorSpace, Texture, UnsignedByteType, Vector3,
} from 'three';
import { overlayBlending } from '../art/blend';
import { toonShared } from '../art/toon';
import type { Ctx, Kit } from './context';
import { addHalo } from './halos';
import { mix, shade, type ColorLike } from './kit';
import { GLOW } from './materials';
import { C } from './palette';

/* ============================================================================
 * 1. SINGLE-DRAW-CALL CHINESE NEON SIGNBOARD ATLAS (24 Crisp High-DPI Signs!)
 * ========================================================================== */

export type NeonSignKey =
  | 'bbq'
  | 'noodle'
  | 'coffee'
  | 'milktea'
  | 'dessert'
  | 'crayfish'
  | 'shaxian'
  | 'pharmacy'
  | 'changfen'
  | 'store24h'
  | 'subwayA'
  | 'cbdCenter'
  | 'nightMarketArch'
  | 'xingfuGate'
  | 'seaCafe'
  | 'midnightDiner'
  | 'beefHotpot'
  | 'oldNoodle'
  | 'fruitTea'
  | 'kangarooExpress'
  | 'footSpa'
  | 'hardware'
  | 'barber'
  | 'netcafe';

interface SignDef {
  text: string;
  bg: string;
  border: string;
  fg?: string;
  vertical?: boolean;
  sub?: string;
}

const SIGN_DEFS: Record<NeonSignKey, SignDef> = {
  bbq:             { text: '烧烤',       bg: '#2d1114', border: '#ff7b3b', vertical: true },
  noodle:          { text: '螺蛳粉',     bg: '#2b1024', border: '#ff5286', vertical: true },
  coffee:          { text: '冰美式',     bg: '#0e2430', border: '#3ce3dd', vertical: true },
  milktea:         { text: '霸气奶茶',   bg: '#2b1e0f', border: '#ffca52', vertical: true },
  dessert:         { text: '深夜糖水',   bg: '#261428', border: '#ff90c2', vertical: true },
  crayfish:        { text: '小龙虾',     bg: '#321010', border: '#ff5436', vertical: true },
  shaxian:         { text: '沙县小吃',   bg: '#281c0f', border: '#ffb63b', vertical: true },
  pharmacy:        { text: '24H 药房',   bg: '#0d2921', border: '#37f08b', vertical: true },
  changfen:        { text: '旺角肠粉',   bg: '#1c1d30', border: '#ffbe48', vertical: true },
  store24h:        { text: '24H 便利店', bg: '#0d262e', border: '#3ce3dd', sub: 'OPEN ALL NIGHT' },
  subwayA:         { text: '地铁 A口',   bg: '#0b2a22', border: '#37f08b', sub: 'METRO EXIT A' },
  cbdCenter:       { text: 'CBD 中心',   bg: '#0d2138', border: '#5ae4f0', sub: 'TOWER PLAZA' },
  nightMarketArch: { text: '深夜大排档', bg: '#271324', border: '#ffca52', sub: 'NIGHT MARKET' },
  xingfuGate:      { text: '幸福小区',   bg: '#2a1810', border: '#ffbe52', sub: 'XINGFU COURT' },
  seaCafe:         { text: '海风茶座',   bg: '#0f2432', border: '#66e2ea', sub: 'COAST LOUNGE' },
  midnightDiner:   { text: '深夜食堂',   bg: '#2a1414', border: '#ff8a42', vertical: true },
  beefHotpot:      { text: '潮汕牛肉',   bg: '#2e1214', border: '#ff6446', vertical: true },
  oldNoodle:       { text: '老字号面',   bg: '#261910', border: '#ffc84e', vertical: true },
  fruitTea:        { text: '鲜果茶',     bg: '#142a22', border: '#7cf268', vertical: true },
  kangarooExpress: { text: '袋鼠快送',   bg: '#281e0a', border: '#ffc928', sub: '24H EXPRESS' },
  footSpa:         { text: '足浴推拿',   bg: '#24122c', border: '#d870ff', vertical: true },
  hardware:        { text: '五金百货',   bg: '#172234', border: '#72b8ff', vertical: true },
  barber:          { text: '时尚理发',   bg: '#281222', border: '#ff6ca8', vertical: true },
  netcafe:         { text: '24H 网咖',   bg: '#0f1c34', border: '#46d8ff', vertical: true },
};

const SIGN_KEYS = Object.keys(SIGN_DEFS) as NeonSignKey[];
const ATLAS_COLS = 6;
const ATLAS_ROWS = 4;
const CELL_W = 256;
const CELL_H = 256;

let cachedAtlasTexture: Texture | null = null;

function getNeonAtlasTexture(): Texture {
  if (cachedAtlasTexture) return cachedAtlasTexture;

  if (typeof document === 'undefined') {
    const data = new Uint8Array([255, 206, 88, 255]);
    const fallback = new DataTexture(data, 1, 1, RGBAFormat, UnsignedByteType);
    fallback.colorSpace = SRGBColorSpace;
    fallback.needsUpdate = true;
    cachedAtlasTexture = fallback;
    return fallback;
  }

  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_COLS * CELL_W;
  canvas.height = ATLAS_ROWS * CELL_H;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#0e1320';
  g.fillRect(0, 0, canvas.width, canvas.height);

  const fontFamily = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

  SIGN_KEYS.forEach((key, idx) => {
    const def = SIGN_DEFS[key];
    const col = idx % ATLAS_COLS;
    const row = Math.floor(idx / ATLAS_COLS);
    const ox = col * CELL_W;
    const oy = row * CELL_H;
    const pad = 10;
    const w = CELL_W - pad * 2;
    const h = CELL_H - pad * 2;

    g.save();
    g.beginPath();
    g.rect(ox, oy, CELL_W, CELL_H);
    g.clip();

    // Rich dark neon acrylic box gradient
    const grad = g.createLinearGradient(ox, oy, ox + CELL_W, oy + CELL_H);
    grad.addColorStop(0, def.bg);
    grad.addColorStop(1, '#101626');
    g.fillStyle = grad;
    g.fillRect(ox, oy, CELL_W, CELL_H);

    // Outer glowing neon tube frame
    g.strokeStyle = def.border;
    g.lineWidth = 10;
    g.shadowColor = def.border;
    g.shadowBlur = 16;
    g.strokeRect(ox + pad, oy + pad, w, h);

    // Inner bright filament line
    g.strokeStyle = '#fff9eb';
    g.lineWidth = 3;
    g.shadowBlur = 5;
    g.strokeRect(ox + pad + 8, oy + pad + 8, w - 16, h - 16);

    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const fg = def.fg ?? '#fffef4';

    if (def.vertical) {
      const chars = Array.from(def.text);
      const count = chars.length;
      const usableH = h - 38;
      const fontSize = Math.min(72, Math.floor(usableH / Math.max(1, count * 0.94)));
      g.font = `900 ${fontSize}px ${fontFamily}`;
      const step = usableH / Math.max(1, count);
      chars.forEach((ch, ci) => {
        const cy = oy + pad + 19 + (ci + 0.5) * step;
        g.shadowColor = def.border;
        g.shadowBlur = 18;
        g.fillStyle = def.border;
        g.fillText(ch, ox + CELL_W * 0.5, cy);
        g.shadowColor = fg;
        g.shadowBlur = 6;
        g.fillStyle = fg;
        g.fillText(ch, ox + CELL_W * 0.5, cy);
      });
    } else {
      const chars = Array.from(def.text);
      const fontSize = Math.min(54, Math.floor((w - 28) / Math.max(2, chars.length * 0.88)));
      const textY = def.sub ? oy + CELL_H * 0.44 : oy + CELL_H * 0.52;
      g.font = `900 ${fontSize}px ${fontFamily}`;
      g.shadowColor = def.border;
      g.shadowBlur = 18;
      g.fillStyle = def.border;
      g.fillText(def.text, ox + CELL_W * 0.5, textY);
      g.shadowColor = fg;
      g.shadowBlur = 6;
      g.fillStyle = fg;
      g.fillText(def.text, ox + CELL_W * 0.5, textY);

      if (def.sub) {
        g.font = `700 18px "Menlo", "SF Mono", sans-serif`;
        g.shadowColor = def.border;
        g.shadowBlur = 8;
        g.fillStyle = def.border;
        g.fillText(def.sub, ox + CELL_W * 0.5, oy + CELL_H * 0.74);
      }
    }
    g.restore();
  });

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.needsUpdate = true;
  cachedAtlasTexture = tex;
  return tex;
}

/** Single-draw-call collector for all Chinese neon blade & fascia signboards across the city! */
export class NeonSignBatch {
  private readonly positions: number[] = [];
  private readonly uvs: number[] = [];
  private readonly indices: number[] = [];
  count = 0;

  private pushQuad(
    mat: Matrix4,
    w: number,
    h: number,
    zOff: number,
    flipX: boolean,
    u0: number,
    v0: number,
    u1: number,
    v1: number,
  ): void {
    const hw = w * 0.5;
    const hh = h * 0.5;
    const base = this.positions.length / 3;
    const corners: [number, number, number, number][] = flipX
      ? [
          [hw, -hh, u0, v0],
          [-hw, -hh, u1, v0],
          [-hw, hh, u1, v1],
          [hw, hh, u0, v1],
        ]
      : [
          [-hw, -hh, u0, v0],
          [hw, -hh, u1, v0],
          [hw, hh, u1, v1],
          [-hw, hh, u0, v1],
        ];
    const p = new Vector3();
    for (const [cx, cy, u, v] of corners) {
      p.set(cx, cy, zOff).applyMatrix4(mat);
      this.positions.push(p.x, p.y, p.z);
      this.uvs.push(u, v);
    }
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** Mount a double-sided crisp Chinese neon signboard with steel housing & wall brackets! */
  add(
    ctx: Ctx,
    k: Kit,
    key: NeonSignKey,
    options: {
      x: number;
      y: number;
      z: number;
      w: number;
      h: number;
      yaw?: number;
      bracketX?: number;
      bracketZ?: number;
      haloChannel?: number;
      pointLightColor?: string;
      lightRadius?: number;
      doubleSided?: boolean;
    },
  ): void {
    const idx = SIGN_KEYS.indexOf(key);
    const col = idx % ATLAS_COLS;
    const row = Math.floor(idx / ATLAS_COLS);
    const padU = 0.004;
    const padV = 0.006;
    const u0 = col / ATLAS_COLS + padU;
    const u1 = (col + 1) / ATLAS_COLS - padU;
    // Canvas row 0 is top -> WebGL v=1 is top (`flipY = true` on CanvasTexture)
    const v1 = 1 - row / ATLAS_ROWS - padV;
    const v0 = 1 - (row + 1) / ATLAS_ROWS + padV;

    const { x, y, z, w, h, yaw = 0, doubleSided = true } = options;
    const local = k.at(x, y, z, yaw);
    // Slim dark steel neon lightbox housing
    local.s.box(w + 0.09, h + 0.09, 0.10, 0, 0, 0, C.iron, { noFooting: true, jitter: 0 });

    // Optional steel mounting arms connecting projecting blade sign cleanly to a facade wall
    if (options.bracketX !== undefined || options.bracketZ !== undefined) {
      const bx = options.bracketX ?? 0;
      const bz = options.bracketZ ?? 0;
      for (const sy of [-h * 0.34, h * 0.34]) {
        k.s.rod(x, y + sy, z, bx, y + sy, bz, 0.026, C.iron, { seg: 4, noFooting: true, jitter: 0 });
      }
    }

    const worldMat = local.s.worldMatrix();
    this.pushQuad(worldMat, w, h, 0.058, false, u0, v0, u1, v1);
    if (doubleSided) {
      this.pushQuad(worldMat, w, h, -0.058, true, u0, v0, u1, v1);
    }
    this.count++;

    const centerWorld = k.p(x, y, z);
    if (options.haloChannel !== undefined) {
      addHalo(centerWorld, Math.max(w, h) * 0.84, options.haloChannel);
    }
    if (options.pointLightColor) {
      ctx.b.addPointLight(centerWorld, options.pointLightColor, 1.32, options.lightRadius ?? 7.4);
    }
  }

  buildMesh(): Mesh | null {
    if (!this.positions.length) return null;
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(this.positions), 3));
    geo.setAttribute('uv', new BufferAttribute(new Float32Array(this.uvs), 2));
    geo.setIndex(this.indices);
    geo.computeBoundingSphere();

    const mat = new ShaderMaterial({
      name: 'CityNeonSignAtlas',
      userData: { noOutline: true, castShadow: false },
      side: DoubleSide,
      uniforms: {
        uMap: { value: getNeonAtlasTexture() },
        uRushHour: toonShared.uRushHour,
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform float uRushHour;
        varying vec2 vUv;
        void main() {
          vec4 c = texture2D(uMap, vUv);
          float boost = 1.24 + uRushHour * 0.28;
          gl_FragColor = vec4(c.rgb * boost, 1.0);
        }
      `,
    });

    const mesh = new Mesh(geo, mat);
    mesh.name = 'CityNeonSignAtlas';
    mesh.userData.noOutline = true;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    return mesh;
  }
}

/* ============================================================================
 * 2. ARCHITECTURAL DETAIL HELPERS (Windows, AC Units, Security Cages, Roofs)
 * ========================================================================== */

/** Recessed framed window with perimeter frame, optional iron security cage (`防盗网`) & sill! */
function addDetailedWindow(
  k: Kit,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  faceSign: 1 | -1,
  lit: boolean,
  glowChan: number,
  glassColor: string,
  options: { cage?: boolean; planter?: boolean; lite?: boolean; mullion?: boolean } = {},
): void {
  const s = faceSign;
  // Dark recessed window frame & stone sill
  k.s.frame(w + 0.08, h + 0.08, 0.06, 0.055, x, y, z, C.roofDark, { noFooting: true, jitter: 0 });
  k.s.box(w + 0.14, 0.05, 0.11, x, y - h * 0.5 - 0.03, z + s * 0.04, C.sidewalkLight, { noFooting: true, jitter: 0 });

  // Pane (lit warm/cyan OR dark glass)
  if (lit) {
    k.d.box(w - 0.03, h - 0.03, 0.03, x, y, z + s * 0.015, glassColor, { glow: glowChan, noFooting: true, jitter: 0 });
  } else {
    k.s.box(w - 0.03, h - 0.03, 0.03, x, y, z + s * 0.012, C.cbdFrame, { noFooting: true, jitter: 0 });
  }

  // Center vertical window sash mullion
  if (options.mullion !== false && !options.lite) {
    k.s.box(0.03, h - 0.02, 0.04, x, y, z + s * 0.035, C.iron, { noFooting: true, jitter: 0 });
  }

  // Authentic Chinese wrought-iron projecting security balcony grille (`防盗网`)
  if (options.cage && !options.lite) {
    const cz = z + s * 0.14;
    const cw = w + 0.10;
    const ch = h * 0.86;
    const cy = y - h * 0.06;
    k.s.box(cw, 0.035, 0.24, x, cy - ch * 0.5, z + s * 0.11, C.iron, { noFooting: true, jitter: 0 });
    k.s.box(cw, 0.03, 0.24, x, cy + ch * 0.5, z + s * 0.11, C.iron, { noFooting: true, jitter: 0 });
    for (const bx of [-cw * 0.45, -cw * 0.15, cw * 0.15, cw * 0.45]) {
      k.s.box(0.022, ch, 0.022, x + bx, cy, cz, C.iron, { noFooting: true, jitter: 0 });
    }
    if (options.planter) {
      // Tiny potted greenery tucked inside the iron balcony cage!
      k.s.cyl(0.065, 0.10, x - cw * 0.22, cy - ch * 0.5 + 0.02, z + s * 0.12, C.roofRust, { seg: 5, noFooting: true });
      k.f.ball(0.095, x - cw * 0.22, cy - ch * 0.5 + 0.14, z + s * 0.12, C.grassMid, { detail: 0, sway: 0.35, swayHeight: 0.4 });
    }
  }
}

/** Wall-mounted Chinese exterior AC condenser unit (`空调外机`) with fan grille & bracket. */
function addACUnit(k: Kit, x: number, y: number, z: number, faceSign: 1 | -1, lite = false): void {
  const s = faceSign;
  k.s.box(0.36, 0.25, 0.21, x, y, z + s * 0.11, C.acWhite, { noFooting: true, jitter: 0 });
  k.s.box(0.15, 0.15, 0.03, x - 0.05, y, z + s * 0.22, C.iron, { noFooting: true, jitter: 0 });
  if (!lite) {
    // Wall brackets & vertical copper/black refrigerant pipe
    k.s.box(0.38, 0.03, 0.22, x, y - 0.14, z + s * 0.10, C.stoneDark, { noFooting: true, jitter: 0 });
    k.s.rod(x + 0.19, y, z + s * 0.05, x + 0.19, y - 0.55, z + s * 0.04, 0.018, C.iron, { seg: 4, noFooting: true, jitter: 0 });
  }
}

/** Sloped dark-blue vacuum-tube rooftop solar water heater (`太阳能热水器`) inspired by Chaoshan. */
function addSolarHeater(k: Kit, x: number, y: number, z: number, yaw = 0): void {
  const sh = k.at(x, y, z, yaw);
  // Steel tripod frame
  for (const sx of [-0.36, 0.36]) {
    sh.s.rod(sx, 0, -0.22, sx, 0.62, -0.22, 0.02, C.iron, { seg: 4, noFooting: true, jitter: 0 });
    sh.s.rod(sx, 0, 0.34, sx, 0.18, 0.34, 0.02, C.iron, { seg: 4, noFooting: true, jitter: 0 });
    sh.s.rod(sx, 0.18, 0.34, sx, 0.62, -0.22, 0.018, C.iron, { seg: 4, noFooting: true, jitter: 0 });
  }
  // White insulated hot-water tank across top
  sh.s.barrelX(0.11, 0.92, 0, 0.68, -0.20, C.white, { seg: 8, noFooting: true, jitter: 0 });
  // Sloped dark-blue solar vacuum-tube collector panel
  sh.s.box(0.84, 0.05, 0.68, 0, 0.40, 0.08, '#243a5c', { rot: [0.62, 0, 0], noFooting: true, jitter: 0 });
  for (let i = -2; i <= 2; i++) {
    sh.s.box(0.03, 0.06, 0.66, i * 0.16, 0.41, 0.08, '#3d5c86', { rot: [0.62, 0, 0], noFooting: true, jitter: 0 });
  }
}

/** Rooftop parapet wall + stair penthouse + water tank / solar heater / laundry rack. */
function addRooftopLife(
  k: Kit,
  w: number,
  d: number,
  h: number,
  wallColor: string,
  roofColor: string,
  seed: number,
  lite = false,
): void {
  const pH = 0.24;
  const pT = 0.12;
  // Recessed roof slab & 4-sided parapet wall rim (gives crisp architectural silhouette!)
  k.s.box(w + 0.06, 0.10, d + 0.06, 0, h, 0, shade(roofColor, -0.15), { noFooting: true, jitter: 0 });
  k.s.box(w + 0.12, pH, pT, 0, h + pH * 0.5, d * 0.5, roofColor, { noFooting: true, jitter: 0 });
  k.s.box(w + 0.12, pH, pT, 0, h + pH * 0.5, -d * 0.5, roofColor, { noFooting: true, jitter: 0 });
  k.s.box(pT, pH, d + 0.04, -w * 0.5, h + pH * 0.5, 0, roofColor, { noFooting: true, jitter: 0 });
  k.s.box(pT, pH, d + 0.04, w * 0.5, h + pH * 0.5, 0, roofColor, { noFooting: true, jitter: 0 });

  // Rooftop stair hut (`楼梯间`)
  if (w >= 2.2) {
    const hw = Math.min(0.95, w * 0.34);
    const hd = Math.min(0.85, d * 0.36);
    k.s.box(hw, 0.68, hd, w * 0.22, h + 0.38, -d * 0.16, shade(wallColor, -0.07), { noFooting: true });
    k.s.box(hw + 0.12, 0.08, hd + 0.12, w * 0.22, h + 0.74, -d * 0.16, C.cbdFrame, { noFooting: true });
  }

  // Stainless steel / sky-blue cylindrical rooftop water tank on legs
  if (seed % 3 !== 0) {
    const tx = -w * 0.24;
    const tz = -d * 0.16;
    const tankCol = seed % 2 === 0 ? '#aeb8c4' : C.cbdGlassLit;
    k.s.cyl(0.24, 0.48, tx, h + 0.14, tz, tankCol, { seg: 8, noFooting: true });
    k.s.cyl(0.26, 0.05, tx, h + 0.62, tz, C.stoneDark, { seg: 8, noFooting: true });
  }

  if (lite) return;

  // Sloped solar water heater (`太阳能热水器`) on selected rooftops
  if (seed % 2 === 1 && w >= 2.4 && d >= 1.9) {
    addSolarHeater(k, -w * 0.18, h + 0.05, d * 0.16, (seed % 4) * 0.25 - 0.35);
  }

  // Hanging rooftop laundry rack with gently swaying clothes!
  if (seed % 3 === 0 && w >= 2.5) {
    const lx0 = -w * 0.32;
    const lx1 = w * 0.28;
    const lz = d * 0.22;
    k.s.rod(lx0, h + 0.05, lz, lx0, h + 0.72, lz, 0.02, C.iron, { seg: 4, noFooting: true, jitter: 0 });
    k.s.rod(lx1, h + 0.05, lz, lx1, h + 0.72, lz, 0.02, C.iron, { seg: 4, noFooting: true, jitter: 0 });
    k.s.rod(lx0, h + 0.68, lz, lx1, h + 0.68, lz, 0.012, C.iron, { seg: 3, noFooting: true, jitter: 0 });
    const cloths = [C.roadWhite, C.cbdGlassLit, C.lanternRed, C.riderYellow];
    for (let i = 0; i < 3; i++) {
      const cx = lx0 + ((i + 0.8) / 3.6) * (lx1 - lx0);
      k.f.box(0.22, 0.30, 0.02, cx, h + 0.50, lz, cloths[(seed + i) % cloths.length], {
        sway: 0.45,
        swayHeight: 0.35,
        noFooting: true,
        jitter: 0,
      });
    }
  }
}

/* ============================================================================
 * 3. `handshakeBuilding` — 城中村握手楼 / 居民楼 (2–4 Stories, Rich Depth!)
 * ========================================================================== */

export interface HandshakeOptions {
  x: number;
  z: number;
  yaw?: number;
  w: number;
  d: number;
  h: number;
  wallColor: string;
  roofColor?: string;
  /** Optional sloped terracotta hip roof (for old apartment blocks). */
  slopedRoof?: boolean;
  /** Ground-floor shopfront treatment: glowing shop, metal shutter, or residential door. */
  groundMode?: 'shop' | 'shutter' | 'door';
  awningA?: string;
  awningB?: string;
  /** Optional projecting vertical neon blade signboard sticking out over the street! */
  bladeSign?: NeonSignKey;
  bladeSide?: -1 | 1;
  /** Optional flat fascia signboard above the ground-floor awning. */
  fasciaSign?: NeonSignKey;
  signs?: NeonSignBatch;
  haloChannel?: number;
  lightColor?: string;
  lite?: boolean;
  seed?: number;
}

export function handshakeBuilding(ctx: Ctx, k: Kit, opts: HandshakeOptions): Kit {
  const b = k.down(opts.x, opts.z, opts.yaw ?? 0);
  const { w, d, h, wallColor, roofColor = C.roofDark, lite = false } = opts;
  const seed = opts.seed ?? Math.abs(Math.round(opts.x * 13 + opts.z * 29 + h * 7));
  ctx.b.buildings++;

  // 1) Main building shell + dark stone base plinth + collider
  b.s.box(w, h, d, 0, h * 0.5, 0, wallColor);
  b.s.box(w + 0.08, 0.24, d + 0.08, 0, 0.12, 0, C.stoneDark, { jitter: 0 });
  b.c.box(w + 0.08, h + 0.22, d + 0.08, 0, h * 0.5, 0);

  // Horizontal concrete slab belt moldings between every story
  const stories = Math.max(2, Math.round(h / 1.18));
  const floorH = h / stories;
  for (let f = 1; f < stories; f++) {
    b.s.box(w + 0.10, 0.08, d + 0.10, 0, f * floorH, 0, shade(wallColor, -0.15), { noFooting: true, jitter: 0 });
  }

  // Corner vertical PVC rain drainpipe
  if (!lite) {
    b.s.rod(w * 0.48, 0.05, d * 0.49, w * 0.48, h, d * 0.49, 0.032, C.stoneDark, { seg: 4, noFooting: true, jitter: 0 });
  }

  // 2) Ground-floor entrance / shopfront alcove (+Z front face)
  const gMode = opts.groundMode ?? (seed % 3 === 0 ? 'shutter' : 'shop');
  const frontZ = d * 0.5;
  // Crisp granite doorstep
  b.s.box(w * 0.78, 0.10, 0.34, 0, 0.05, frontZ + 0.15, C.sidewalkLight, { jitter: 0 });

  if (gMode === 'shop') {
    const sw = w * 0.78;
    const sh = Math.min(1.06, floorH * 0.84);
    // Dark recessed storefront frame + warm glowing display glazing + interior doorway spill
    b.s.frame(sw + 0.10, sh + 0.08, 0.12, 0.07, 0, sh * 0.5 + 0.08, frontZ + 0.02, C.iron, { noFooting: true, jitter: 0 });
    b.d.box(sw - 0.04, sh - 0.04, 0.04, 0, sh * 0.5 + 0.08, frontZ + 0.03, C.windowWarm, { glow: GLOW.windows, noFooting: true, jitter: 0 });
    // Center sliding glass doorway divider
    b.s.box(0.05, sh - 0.02, 0.08, 0, sh * 0.5 + 0.08, frontZ + 0.06, C.iron, { noFooting: true, jitter: 0 });
    // Striped overhanging cloth awning (`雨棚`)
    const awA = opts.awningA ?? (seed % 2 === 0 ? C.lanternRed : C.cbdGlassLit);
    const awB = opts.awningB ?? C.roadWhite;
    const stripes = lite ? 3 : 5;
    const stW = (sw + 0.22) / stripes;
    for (let i = 0; i < stripes; i++) {
      const sx = -(sw + 0.22) * 0.5 + (i + 0.5) * stW;
      b.s.box(stW + 0.006, 0.09, 0.64, sx, sh + 0.19, frontZ + 0.28, i % 2 === 0 ? awA : awB, {
        rot: [0.26, 0, 0],
        noFooting: true,
        jitter: 0,
      });
    }
  } else if (gMode === 'shutter') {
    // Classic Chinese ribbed metal rolling shutter (`卷帘门`) + warm glowing security transom light
    const sw = w * 0.72;
    const sh = Math.min(1.02, floorH * 0.82);
    b.s.box(sw, sh, 0.08, 0, sh * 0.5 + 0.08, frontZ + 0.02, C.wallTileBlue, { noFooting: true, jitter: 0 });
    b.s.frame(sw + 0.10, sh + 0.08, 0.10, 0.06, 0, sh * 0.5 + 0.08, frontZ + 0.04, C.iron, { noFooting: true, jitter: 0 });
    if (!lite) {
      for (let r = 0; r < 4; r++) {
        b.s.box(sw - 0.06, 0.025, 0.04, 0, 0.24 + r * 0.21, frontZ + 0.065, shade(C.wallTileBlue, -0.22), { noFooting: true, jitter: 0 });
      }
    }
    b.s.box(sw + 0.22, 0.08, 0.44, 0, sh + 0.18, frontZ + 0.20, shade(wallColor, -0.18), { rot: [0.16, 0, 0], noFooting: true, jitter: 0 });
    b.d.box(0.32, 0.08, 0.08, 0, sh + 0.12, frontZ + 0.22, C.neonAmber, { glow: GLOW.lanterns, noFooting: true, jitter: 0 });
  } else {
    // Residential apartment unit doorway (`单元门`) with glowing intercom light & canopy
    b.s.box(0.84, 1.08, 0.08, 0, 0.58, frontZ + 0.02, C.iron, { noFooting: true, jitter: 0 });
    b.d.box(0.46, 0.44, 0.04, 0, 0.74, frontZ + 0.06, C.windowWarm, { glow: GLOW.windows, noFooting: true, jitter: 0 });
    b.s.box(1.18, 0.09, 0.52, 0, 1.18, frontZ + 0.24, C.stoneDark, { rot: [0.12, 0, 0], noFooting: true, jitter: 0 });
    b.d.ball(0.08, 0, 1.10, frontZ + 0.28, C.neonAmber, { glow: GLOW.lanterns, detail: 0 });
  }

  // 3) Upper-story recessed windows, wrought-iron security cages (`防盗网`) & exterior AC units!
  const cols = Math.max(2, Math.min(4, Math.round(w / 0.96)));
  const usableW = Math.max(0.6, w - 0.54);
  const cellW = usableW / cols;
  const winW = Math.min(0.62, cellW * 0.56);
  const winH = Math.min(0.58, floorH * 0.52);

  for (let f = 1; f < stories; f++) {
    const wy = f * floorH + floorH * 0.52;
    if (wy + winH * 0.5 > h - 0.18) continue;
    for (let c = 0; c < cols; c++) {
      const wx = -usableW * 0.5 + (c + 0.5) * cellW;
      const litFront = (c * 3 + f * 5 + seed) % 4 !== 0;
      const litBack = (c * 2 + f * 3 + seed) % 3 !== 0;
      const warmFront = (c + f + seed) % 5 !== 0;
      addDetailedWindow(b, wx, wy, frontZ + 0.02, winW, winH, 1, litFront,
        warmFront ? GLOW.windows : GLOW.clockface,
        warmFront ? C.windowWarm : C.windowCyan,
        { cage: (c + f + seed) % 2 === 0, planter: (c + seed) % 3 === 0, lite });
      if (!lite || f % 2 === 1) {
        addDetailedWindow(b, wx, wy, -frontZ - 0.02, winW * 0.9, winH * 0.9, -1, litBack,
          GLOW.windows, C.windowWarm, { cage: false, lite: true });
      }
    }
    // Exterior white AC unit tucked beneath/beside a window on each upper story
    if (!lite || f === 1) {
      const acX = ((f + seed) % 2 === 0 ? 1 : -1) * Math.min(w * 0.36, usableW * 0.44);
      addACUnit(b, acX, wy - winH * 0.52, frontZ + 0.01, 1, lite);
    }
  }

  // Side accent windows for wide buildings so corner views look alive!
  if (!lite && d >= 2.2) {
    const sideKit = b.at(0, 0, 0, Math.PI * 0.5);
    for (let f = 1; f < Math.min(stories, 3); f++) {
      const wy = f * floorH + floorH * 0.52;
      if (wy + winH * 0.5 > h - 0.2) continue;
      addDetailedWindow(sideKit, 0, wy, w * 0.5 + 0.02, 0.46, winH * 0.85, 1, (f + seed) % 2 === 0,
        GLOW.windows, C.windowWarm, { lite: true });
      addDetailedWindow(sideKit, 0, wy, -w * 0.5 - 0.02, 0.46, winH * 0.85, -1, (f + seed + 1) % 2 === 0,
        GLOW.windows, C.windowWarm, { lite: true });
    }
  }

  // 4) Rooftop parapet / sloped terracotta roof + tanks / solar heaters / laundry
  if (opts.slopedRoof) {
    b.s.box(w + 0.16, 0.14, d + 0.16, 0, h + 0.05, 0, shade(roofColor, -0.15), { noFooting: true });
    b.s.hip(w + 0.34, 0.68, d + 0.34, 0.24, 0, h + 0.12, 0, roofColor, { noFooting: true });
    if (!lite && seed % 2 === 0) {
      addSolarHeater(b, -w * 0.18, h + 0.42, d * 0.08, 0);
    }
  } else {
    addRooftopLife(b, w, d, h, wallColor, roofColor, seed, lite);
  }

  // 5) Optional Chinese Neon Blade Signboard & Fascia Signboard
  if (opts.signs) {
    if (opts.fasciaSign) {
      opts.signs.add(ctx, b, opts.fasciaSign, {
        x: 0,
        y: Math.min(h - 0.5, floorH + 0.28),
        z: frontZ + 0.22,
        w: Math.min(w * 0.82, 2.05),
        h: 0.68,
        haloChannel: opts.haloChannel ?? GLOW.lanterns,
        pointLightColor: opts.lightColor,
      });
    }
    if (opts.bladeSign) {
      const side = opts.bladeSide ?? (seed % 2 === 0 ? -1 : 1);
      const bx = side * (w * 0.5 + 0.48);
      const by = Math.min(h - 0.65, Math.max(2.15, h * 0.58));
      opts.signs.add(ctx, b, opts.bladeSign, {
        x: bx,
        y: by,
        z: frontZ + 0.18,
        w: 0.64,
        h: 1.48,
        yaw: Math.PI * 0.5,
        bracketX: side * (w * 0.48),
        bracketZ: frontZ + 0.02,
        haloChannel: opts.haloChannel ?? GLOW.skyLantern,
        pointLightColor: opts.lightColor,
      });
    }
  }

  return b;
}

/* ============================================================================
 * 4. `arcadeShop` — 骑楼 / 夜市沿街商铺 (Deep Illuminated Arcade + Dual Neon!)
 * ========================================================================== */

export interface ArcadeShopOptions {
  x: number;
  z: number;
  yaw?: number;
  w?: number;
  d?: number;
  wallColor: string;
  awningA: string;
  awningB?: string;
  fasciaSign: NeonSignKey;
  bladeSign?: NeonSignKey;
  bladeSide?: -1 | 1;
  signs: NeonSignBatch;
  haloChannel: number;
  lightColor?: string;
  lite?: boolean;
  seed?: number;
}

export function arcadeShop(ctx: Ctx, k: Kit, opts: ArcadeShopOptions): Kit {
  const s = k.down(opts.x, opts.z, opts.yaw ?? 0);
  const w = opts.w ?? 3.1;
  const d = opts.d ?? 2.35;
  const h1 = 1.62;
  const h2 = 1.42;
  const totalH = h1 + h2;
  const arcadeDepth = 0.62;
  const lite = opts.lite ?? false;
  const seed = opts.seed ?? Math.abs(Math.round(opts.x * 17 + opts.z * 31));
  ctx.b.buildings++;

  // Solid upper block + recessed ground-floor rear body
  const rearD = d - arcadeDepth;
  const rearZ = -arcadeDepth * 0.5;
  s.s.box(w, h1, rearD, 0, h1 * 0.5, rearZ, shade(opts.wallColor, -0.06));
  s.s.box(w, h2, d, 0, h1 + h2 * 0.5, 0, opts.wallColor);
  s.c.box(w + 0.08, totalH + 0.2, d + 0.08, 0, totalH * 0.5, 0);

  // Granite sidewalk step & arcade ceiling slab
  s.s.box(w + 0.08, 0.10, d + 0.22, 0, 0.05, 0.06, C.sidewalkLight, { jitter: 0 });
  s.s.box(w + 0.14, 0.12, d + 0.16, 0, h1, 0, shade(opts.wallColor, -0.14), { noFooting: true, jitter: 0 });

  // Twin front arcade columns (`骑楼立柱`) with granite plinth bases
  const colZ = d * 0.5 - 0.14;
  for (const sx of [-w * 0.44, w * 0.44]) {
    s.s.box(0.24, h1, 0.24, sx, h1 * 0.5, colZ, shade(opts.wallColor, 0.06), { jitter: 0 });
    s.s.box(0.30, 0.26, 0.30, sx, 0.13, colZ, C.stoneDark, { jitter: 0 });
  }

  // Deep illuminated shop interior visible under the arcade!
  const shopFrontZ = rearZ + rearD * 0.5;
  s.d.box(w * 0.80, h1 * 0.72, 0.06, 0, h1 * 0.46, shopFrontZ + 0.02, C.windowWarm, { glow: GLOW.windows, noFooting: true, jitter: 0 });
  s.s.frame(w * 0.84, h1 * 0.76, 0.08, 0.06, 0, h1 * 0.46, shopFrontZ + 0.04, C.iron, { noFooting: true, jitter: 0 });
  // Glowing arcade ceiling fluorescent bar + serving counter ledge
  s.d.box(w * 0.72, 0.07, 0.12, 0, h1 - 0.12, colZ - 0.16, C.neonAmber, { glow: GLOW.lanterns, noFooting: true, jitter: 0 });
  s.s.box(w * 0.64, 0.58, 0.38, 0, 0.34, shopFrontZ + 0.22, C.wood, { jitter: 0 });
  s.s.box(w * 0.68, 0.07, 0.44, 0, 0.65, shopFrontZ + 0.24, C.woodLight, { noFooting: true, jitter: 0 });

  // Striped overhanging awning projecting warmly from the arcade beam
  const awB = opts.awningB ?? C.roadWhite;
  const stripes = lite ? 4 : 6;
  const sw = (w + 0.16) / stripes;
  for (let i = 0; i < stripes; i++) {
    const sx = -(w + 0.16) * 0.5 + (i + 0.5) * sw;
    s.s.box(sw + 0.006, 0.09, 0.66, sx, h1 + 0.04, d * 0.5 + 0.26, i % 2 === 0 ? opts.awningA : awB, {
      rot: [0.28, 0, 0],
      noFooting: true,
      jitter: 0,
    });
  }

  // Second-floor shuttered/lit windows + balcony railing + AC unit
  const wy = h1 + h2 * 0.52;
  for (const wx of [-w * 0.24, w * 0.24]) {
    addDetailedWindow(s, wx, wy, d * 0.5 + 0.02, 0.64, 0.68, 1, (seed + (wx > 0 ? 1 : 0)) % 3 !== 0,
      GLOW.windows, C.windowWarm, { cage: false, lite });
  }
  if (!lite) {
    // Slim wrought-iron 2nd floor balcony rail + AC unit
    s.s.box(w * 0.86, 0.04, 0.18, 0, h1 + 0.12, d * 0.5 + 0.09, C.iron, { noFooting: true, jitter: 0 });
    s.s.box(w * 0.86, 0.04, 0.04, 0, h1 + 0.42, d * 0.5 + 0.16, C.iron, { noFooting: true, jitter: 0 });
    for (let i = -3; i <= 3; i++) {
      s.s.box(0.025, 0.30, 0.025, i * (w * 0.12), h1 + 0.27, d * 0.5 + 0.16, C.iron, { noFooting: true, jitter: 0 });
    }
    addACUnit(s, w * 0.42, h1 + 0.45, d * 0.5 + 0.02, 1, false);
  }

  // Rooftop parapet & equipment
  addRooftopLife(s, w, d, totalH, opts.wallColor, C.roofDark, seed + 5, lite);

  // Fascia neon sign mounted cleanly above the awning
  opts.signs.add(ctx, s, opts.fasciaSign, {
    x: 0,
    y: h1 + 0.46,
    z: d * 0.5 + 0.28,
    w: SIGN_DEFS[opts.fasciaSign].vertical ? 0.72 : Math.min(w * 0.74, 1.95),
    h: SIGN_DEFS[opts.fasciaSign].vertical ? 1.24 : 0.70,
    haloChannel: opts.haloChannel,
    pointLightColor: opts.lightColor,
  });

  // Iconic projecting vertical street-blade neon sign readable straight down the avenue!
  if (opts.bladeSign) {
    const side = opts.bladeSide ?? -1;
    opts.signs.add(ctx, s, opts.bladeSign, {
      x: side * (w * 0.5 + 0.44),
      y: h1 + 0.78,
      z: d * 0.5 + 0.24,
      w: 0.66,
      h: 1.52,
      yaw: Math.PI * 0.5,
      bracketX: side * (w * 0.48),
      bracketZ: d * 0.5 + 0.02,
      haloChannel: opts.haloChannel,
    });
  }

  return s;
}

/* ============================================================================
 * 5. `cbdTower` — CBD 玻璃幕墙写字楼 (Recessed Curtain Wall + Lobby Canopy!)
 * ========================================================================== */

export interface CbdTowerOptions {
  x: number;
  z: number;
  yaw?: number;
  w: number;
  d: number;
  h: number;
  crown?: 'step' | 'slant' | 'spire' | 'twin';
  lite?: boolean;
  seed?: number;
}

export function cbdTower(ctx: Ctx, k: Kit, opts: CbdTowerOptions): Kit {
  const t = k.down(opts.x, opts.z, opts.yaw ?? 0);
  const { w, d, h, crown = 'step', lite = false } = opts;
  const seed = opts.seed ?? Math.abs(Math.round(opts.x * 11 + opts.z * 19));
  ctx.b.buildings++;

  // Base podium & dark granite steps
  const lobbyH = 1.28;
  t.s.box(w + 0.24, 0.14, d + 0.24, 0, 0.07, 0, C.stoneDark, { jitter: 0 });
  // Recessed glowing glass corporate lobby + exterior structural steel piers
  t.d.box(w - 0.18, lobbyH - 0.12, d - 0.18, 0, lobbyH * 0.5 + 0.06, 0, C.windowCyan, { glow: GLOW.clockface, noFooting: true, jitter: 0 });
  for (const sx of [-w * 0.48, 0, w * 0.48]) {
    for (const sz of [-d * 0.48, d * 0.48]) {
      t.s.box(0.22, lobbyH, 0.22, sx, lobbyH * 0.5, sz, C.cbdFrame, { jitter: 0 });
    }
  }
  // Projecting cantilevered glass entrance canopy on +Z lobby front
  t.s.box(w * 0.78, 0.10, 0.76, 0, lobbyH + 0.04, d * 0.5 + 0.36, C.cbdFrame, { noFooting: true, jitter: 0 });
  t.d.box(w * 0.68, 0.05, 0.58, 0, lobbyH - 0.02, d * 0.5 + 0.34, C.windowWarm, { glow: GLOW.windows, noFooting: true, jitter: 0 });

  // Main upper curtain-wall shaft + collider
  const shaftH = h - lobbyH;
  t.s.box(w, shaftH, d, 0, lobbyH + shaftH * 0.5, 0, C.cbdGlass);
  t.c.box(w + 0.12, h + 0.22, d + 0.12, 0, h * 0.5, 0);

  // Recessed dark steel vertical & horizontal curtain-wall mullions
  const vCols = Math.max(2, Math.round(w / 0.85));
  for (let i = 0; i <= vCols; i++) {
    const mx = -w * 0.5 + (i / vCols) * w;
    t.s.box(0.10, shaftH + 0.04, 0.10, mx, lobbyH + shaftH * 0.5, d * 0.5 + 0.02, C.cbdFrame, { noFooting: true, jitter: 0 });
    t.s.box(0.10, shaftH + 0.04, 0.10, mx, lobbyH + shaftH * 0.5, -d * 0.5 - 0.02, C.cbdFrame, { noFooting: true, jitter: 0 });
  }
  const sCols = Math.max(2, Math.round(d / 0.85));
  for (let i = 1; i < sCols; i++) {
    const mz = -d * 0.5 + (i / sCols) * d;
    t.s.box(0.10, shaftH + 0.04, 0.10, w * 0.5 + 0.02, lobbyH + shaftH * 0.5, mz, C.cbdFrame, { noFooting: true, jitter: 0 });
    t.s.box(0.10, shaftH + 0.04, 0.10, -w * 0.5 - 0.02, lobbyH + shaftH * 0.5, mz, C.cbdFrame, { noFooting: true, jitter: 0 });
  }

  // Horizontal spandrel bands + late-night lit amber & cyan office window panels
  const floors = Math.max(3, Math.round(shaftH / 0.82));
  const fH = shaftH / floors;
  const paneH = fH * 0.58;
  const paneW = (w / vCols) * 0.72;
  const paneD = (d / sCols) * 0.72;

  for (let r = 0; r < floors; r++) {
    const fy = lobbyH + r * fH;
    t.s.box(w + 0.08, 0.11, d + 0.08, 0, fy, 0, C.cbdFrame, { noFooting: true, jitter: 0 });
    const wy = fy + fH * 0.52;
    for (let c = 0; c < vCols; c++) {
      const wx = -w * 0.5 + (c + 0.5) * (w / vCols);
      const hVal = (c * 5 + r * 3 + seed) % 7;
      if (hVal < 5) {
        const warm = hVal < 3;
        t.d.box(paneW, paneH, 0.04, wx, wy, d * 0.5 + 0.02, warm ? C.windowWarm : C.windowCyan, {
          glow: warm ? GLOW.windows : GLOW.clockface,
          noFooting: true,
          jitter: 0,
        });
      }
      if (!lite && (c * 2 + r * 5 + seed) % 5 < 3) {
        t.d.box(paneW, paneH, 0.04, wx, wy, -d * 0.5 - 0.02, C.windowCyan, { glow: GLOW.clockface, noFooting: true, jitter: 0 });
      }
    }
    if (!lite || r % 2 === 0) {
      for (let c = 0; c < sCols; c++) {
        const wz = -d * 0.5 + (c + 0.5) * (d / sCols);
        if ((c * 3 + r * 7 + seed) % 4 !== 0) {
          const warm = (c + r + seed) % 2 === 0;
          t.d.box(0.04, paneH, paneD, w * 0.5 + 0.02, wy, wz, warm ? C.windowWarm : C.windowCyan, {
            glow: warm ? GLOW.windows : GLOW.clockface,
            noFooting: true,
            jitter: 0,
          });
          t.d.box(0.04, paneH, paneD, -w * 0.5 - 0.02, wy, wz, warm ? C.windowCyan : C.windowWarm, {
            glow: warm ? GLOW.clockface : GLOW.windows,
            noFooting: true,
            jitter: 0,
          });
        }
      }
    }
  }

  // Architectural stepped crown + beacon antenna
  t.s.box(w + 0.14, 0.16, d + 0.14, 0, h + 0.06, 0, C.cbdFrame, { noFooting: true, jitter: 0 });
  if (crown === 'step') {
    t.s.box(w * 0.72, 0.85, d * 0.72, 0, h + 0.52, 0, C.cbdGlassLit, { noFooting: true });
    t.s.box(w * 0.78, 0.12, d * 0.78, 0, h + 0.96, 0, C.cbdFrame, { noFooting: true });
    t.d.box(w * 0.80, 0.09, d * 0.80, 0, h + 0.16, 0, C.neonCyan, { glow: GLOW.clockface, noFooting: true });
    t.s.taper(0, h + 0.98, 0, 0, h + 2.35, 0, 0.065, 0.02, C.acWhite, { seg: 6 });
    t.d.ball(0.10, 0, h + 2.38, 0, C.lanternRed, { glow: GLOW.skyLantern, detail: 0 });
  } else if (crown === 'slant') {
    t.s.wedge(w * 0.94, 1.35, d * 0.94, 0, h + 0.12, 0, C.cbdGlassLit, { noFooting: true });
    t.d.box(w * 0.98, 0.09, 0.12, 0, h + 0.16, d * 0.48, C.neonAmber, { glow: GLOW.lanterns, noFooting: true });
    t.s.taper(w * 0.25, h + 1.1, d * 0.25, w * 0.25, h + 2.1, d * 0.25, 0.04, 0.015, C.acWhite, { seg: 5 });
  } else if (crown === 'twin') {
    for (const sx of [-w * 0.24, w * 0.24]) {
      t.s.box(w * 0.36, 0.92, d * 0.68, sx, h + 0.52, 0, C.cbdFrame, { noFooting: true });
      t.s.taper(sx, h + 0.98, 0, sx, h + 2.0, 0, 0.045, 0.015, C.acWhite, { seg: 5 });
      t.d.ball(0.08, sx, h + 2.02, 0, C.lanternRed, { glow: GLOW.skyLantern, detail: 0 });
    }
    t.d.box(w * 0.92, 0.08, d * 0.92, 0, h + 0.14, 0, C.neonCyan, { glow: GLOW.clockface, noFooting: true });
  } else {
    t.s.box(w * 0.64, 0.62, d * 0.64, 0, h + 0.40, 0, C.cbdGlassLit, { noFooting: true });
    t.s.cone(0.30, 1.55, 0, h + 0.72, 0, C.cbdFrame, { seg: 6 });
    t.d.ball(0.10, 0, h + 2.30, 0, C.neonCyan, { glow: GLOW.clockface, detail: 0 });
  }

  return t;
}

/* ============================================================================
 * 6. STREET-LIFE MICRO-DETAILS (Food Carts, Tables, Crates, Bikes, Vending, Poles!)
 * ========================================================================== */

/** Miniature Chinese night-market street-food pushcart with spoked wheels, glowing grill,
 * gas tank, steaming pots, striped canopy & optional neon sign! */
export function foodCart(
  ctx: Ctx,
  k: Kit,
  x: number,
  z: number,
  yaw: number,
  opts: {
    awningA: string;
    awningB?: string;
    signKey?: NeonSignKey;
    signs?: NeonSignBatch;
    haloChannel?: number;
    lightColor?: string;
  },
): void {
  const c = k.down(x, z, yaw);
  const w = 1.65;
  const d = 0.92;
  // Cart wheels + axle + push handle
  for (const sx of [-w * 0.36, w * 0.36]) {
    c.s.barrelX(0.20, 0.07, sx, 0.21, 0, C.iron, { seg: 8, jitter: 0 });
    c.s.barrelX(0.10, 0.08, sx, 0.21, 0, C.acWhite, { seg: 6, jitter: 0 });
  }
  c.s.box(w, 0.64, d, 0, 0.58, 0, C.wallCream);
  c.s.box(w + 0.10, 0.07, d + 0.10, 0, 0.92, 0, C.acWhite, { noFooting: true, jitter: 0 });
  c.c.box(w + 0.14, 2.0, d + 0.18, 0, 1.0, 0);

  // Orange LPG gas cylinder tucked beside the wheel (classic Chinese street-stall touch!)
  c.s.cyl(0.14, 0.44, -w * 0.5 - 0.15, 0, 0.08, C.roofRust, { seg: 8 });
  c.s.cyl(0.06, 0.08, -w * 0.5 - 0.15, 0.44, 0.08, C.iron, { seg: 6, noFooting: true });

  // Glowing charcoal grill bed + stainless steaming pots on top
  c.d.box(0.58, 0.09, 0.36, 0.34, 0.99, 0.04, C.neonOrange, { glow: GLOW.skyLantern, noFooting: true });
  c.s.cyl(0.18, 0.22, -0.36, 0.96, 0.06, C.acWhite, { seg: 8, noFooting: true });
  c.s.cyl(0.14, 0.18, -0.02, 0.96, -0.10, C.acWhite, { seg: 8, noFooting: true });

  // 4 slim metal canopy poles + cheerful striped stall canopy + warm bulb
  for (const sx of [-w * 0.46, w * 0.46]) {
    for (const sz of [-d * 0.42, d * 0.42]) {
      c.s.rod(sx, 0.92, sz, sx, 2.02, sz, 0.024, C.iron, { seg: 4, noFooting: true, jitter: 0 });
    }
  }
  const awB = opts.awningB ?? C.roadWhite;
  for (let i = 0; i < 5; i++) {
    const sx = -(w + 0.26) * 0.5 + (i + 0.5) * ((w + 0.26) / 5);
    c.s.box((w + 0.26) / 5 + 0.005, 0.08, d + 0.48, sx, 2.06, 0.08, i % 2 === 0 ? opts.awningA : awB, {
      rot: [0.16, 0, 0],
      noFooting: true,
      jitter: 0,
    });
  }
  c.d.ball(0.09, 0, 1.92, 0.08, C.neonAmber, { glow: GLOW.lanterns, detail: 0 });
  addHalo(c.p(0, 1.92, 0.08), 0.72, GLOW.lanterns);

  if (opts.signKey && opts.signs) {
    opts.signs.add(ctx, c, opts.signKey, {
      x: 0,
      y: 2.34,
      z: d * 0.5 + 0.24,
      w: SIGN_DEFS[opts.signKey].vertical ? 0.56 : 1.38,
      h: SIGN_DEFS[opts.signKey].vertical ? 0.98 : 0.56,
      haloChannel: opts.haloChannel ?? GLOW.lanterns,
      pointLightColor: opts.lightColor,
      lightRadius: 6.4,
    });
  }
}

/** Folding night-market dining table + red/blue plastic stools (`红塑料凳`) + bowls & beer crate! */
export function diningSet(k: Kit, x: number, z: number, yaw = 0, withCrate = true): void {
  const t = k.down(x, z, yaw);
  t.s.box(0.84, 0.05, 0.66, 0, 0.54, 0, C.woodLight, { noFooting: true, jitter: 0 });
  for (const sx of [-0.33, 0.33]) {
    for (const sz of [-0.24, 0.24]) {
      t.s.rod(sx, 0, sz, sx, 0.52, sz, 0.02, C.iron, { seg: 4, jitter: 0 });
    }
  }
  // Steaming bowls & green beer bottles
  t.s.cyl(0.10, 0.06, -0.15, 0.57, 0.08, C.white, { seg: 6, noFooting: true });
  t.s.cyl(0.08, 0.05, 0.18, 0.57, -0.06, C.neonOrange, { seg: 6, noFooting: true });
  t.s.cyl(0.032, 0.16, 0.04, 0.57, 0.14, '#3e8a4c', { seg: 5, noFooting: true });
  // Red & blue plastic stools
  for (const [sx, sz, col] of [
    [-0.54, 0.04, C.lanternRed],
    [0.54, -0.04, C.cbdGlassLit],
    [0.02, 0.50, C.lanternRed],
  ] as [number, number, string][]) {
    t.s.box(0.26, 0.04, 0.26, sx, 0.30, sz, col, { noFooting: true, jitter: 0 });
    for (const lx of [-0.09, 0.09]) {
      for (const lz of [-0.09, 0.09]) {
        t.s.box(0.035, 0.29, 0.035, sx + lx, 0.145, sz + lz, shade(col, -0.12), { jitter: 0 });
      }
    }
  }
  if (withCrate) {
    drinkCrates(k, x + Math.cos(yaw) * 0.72, z - Math.sin(yaw) * 0.72, yaw + 0.3, 2);
  }
}

/** Stack of colorful plastic beverage crates (`啤酒/饮料筐`) outside shops. */
export function drinkCrates(k: Kit, x: number, z: number, yaw = 0, stack = 2): void {
  const c = k.down(x, z, yaw);
  const cols = [C.lanternRed, C.riderYellow, C.cbdGlassLit];
  for (let i = 0; i < stack; i++) {
    const col = cols[(i + Math.abs(Math.round(x * 7))) % cols.length];
    const y = 0.14 + i * 0.27;
    c.s.box(0.38, 0.25, 0.30, 0, y, 0, col, { rot: [0, i * 0.12, 0], noFooting: i > 0, jitter: 0 });
    c.s.box(0.32, 0.04, 0.24, 0, y + 0.11, 0, shade(col, -0.35), { rot: [0, i * 0.12, 0], noFooting: true, jitter: 0 });
  }
}

/** Glowing 24H illuminated drinks vending machine (`自动贩卖机`). */
export function vendingMachine(ctx: Ctx, k: Kit, x: number, z: number, yaw = 0): void {
  const v = k.down(x, z, yaw);
  v.s.box(0.84, 1.48, 0.56, 0, 0.74, 0, C.white, { jitter: 0 });
  v.s.box(0.86, 0.12, 0.58, 0, 1.48, 0, C.cbdGlass, { noFooting: true, jitter: 0 });
  v.c.box(0.90, 1.54, 0.62, 0, 0.77, 0);
  // Bright display window with colorful beverage strips
  v.d.box(0.64, 0.78, 0.04, -0.04, 0.96, 0.28, '#e8fbff', { glow: GLOW.clockface, noFooting: true, jitter: 0 });
  v.s.box(0.58, 0.07, 0.06, -0.04, 1.15, 0.30, C.lanternRed, { noFooting: true, jitter: 0 });
  v.s.box(0.58, 0.07, 0.06, -0.04, 0.96, 0.30, C.riderYellow, { noFooting: true, jitter: 0 });
  v.s.box(0.58, 0.07, 0.06, -0.04, 0.77, 0.30, C.neonGreen, { noFooting: true, jitter: 0 });
  // Dark pickup dispenser tray
  v.s.box(0.56, 0.24, 0.06, -0.04, 0.34, 0.28, C.iron, { noFooting: true, jitter: 0 });
  addHalo(v.p(0, 0.96, 0.42), 0.75, GLOW.clockface);
  ctx.b.addPointLight(v.p(0, 0.95, 0.6), '#7eeaf0', 0.85, 4.6);
}

/** Parked shared bicycle (`共享单车`) OR parked commuter motorbike/e-bike along sidewalks! */
export function parkedBike(k: Kit, x: number, z: number, yaw = 0, kind: 'shared' | 'ebike' = 'shared', color?: string): void {
  const b = k.down(x, z, yaw).at(0, 0.01, 0, 0, 0, 0.11); // leaning gently on kickstand
  const col = color ?? (kind === 'shared' ? C.riderYellow : C.cbdGlassLit);
  if (kind === 'shared') {
    for (const wz of [-0.36, 0.36]) {
      b.s.barrelX(0.19, 0.05, 0, 0.20, wz, C.iron, { seg: 8, jitter: 0 });
      b.s.barrelX(0.11, 0.06, 0, 0.20, wz, C.acWhite, { seg: 6, jitter: 0 });
    }
    b.s.rod(0, 0.20, -0.36, 0, 0.48, 0.02, 0.018, col, { seg: 4, noFooting: true, jitter: 0 });
    b.s.rod(0, 0.20, 0.36, 0, 0.62, 0.26, 0.018, col, { seg: 4, noFooting: true, jitter: 0 });
    b.s.rod(0, 0.48, 0.02, 0, 0.54, 0.28, 0.018, col, { seg: 4, noFooting: true, jitter: 0 });
    b.s.rod(-0.18, 0.64, 0.25, 0.18, 0.64, 0.25, 0.014, C.iron, { seg: 4, noFooting: true, jitter: 0 });
    b.s.box(0.18, 0.14, 0.16, 0, 0.56, 0.35, C.stoneDark, { noFooting: true, jitter: 0 }); // front basket
    b.s.box(0.11, 0.05, 0.16, 0, 0.52, -0.02, C.iron, { noFooting: true, jitter: 0 }); // saddle
  } else {
    // Sleek parked local commuter e-bike/motorbike (inspired by chaoshan/village-life.ts)
    for (const wz of [-0.46, 0.48]) {
      b.s.barrelX(0.20, 0.09, 0, 0.21, wz, C.iron, { seg: 8, jitter: 0 });
      b.s.barrelX(0.11, 0.10, 0, 0.21, wz, C.acWhite, { seg: 6, jitter: 0 });
    }
    b.s.box(0.26, 0.32, 0.12, 0, 0.52, 0.40, col, { rot: [0.22, 0, 0], noFooting: true, jitter: 0 });
    b.s.box(0.20, 0.12, 0.42, 0, 0.30, 0.06, col, { noFooting: true, jitter: 0 });
    b.s.box(0.28, 0.24, 0.46, 0, 0.44, -0.28, col, { noFooting: true, jitter: 0 });
    b.s.box(0.26, 0.08, 0.48, 0, 0.60, -0.24, '#242832', { noFooting: true, jitter: 0 });
    b.s.rod(-0.22, 0.74, 0.34, 0.22, 0.74, 0.34, 0.016, C.acWhite, { seg: 4, noFooting: true, jitter: 0 });
    b.s.ball(0.06, 0, 0.66, 0.44, C.white, { detail: 0, noFooting: true, jitter: 0 });
  }
}

/** Dual-compartment urban recycling trash bin. */
export function trashBin(k: Kit, x: number, z: number, yaw = 0): void {
  const b = k.down(x, z, yaw);
  b.s.box(0.32, 0.58, 0.30, -0.17, 0.29, 0, '#2e6896', { jitter: 0 });
  b.s.box(0.32, 0.58, 0.30, 0.17, 0.29, 0, '#3a7a56', { jitter: 0 });
  b.s.box(0.70, 0.10, 0.34, 0, 0.62, 0, C.stoneDark, { noFooting: true, jitter: 0 });
}

/** Crisp brick/granite raised street tree planter (`树池`) — keeping greenery strictly inside tidy urban planters! */
export function brickTreePlanter(k: Kit, x: number, z: number, scale = 1, brick = true): void {
  const t = k.down(x, z);
  const w = 1.02 * scale;
  // Crisp raised brick or granite planter border + dark mulch soil bed
  t.s.box(w, 0.32, w, 0, 0.16, 0, brick ? C.roofRust : C.stone);
  t.s.box(w + 0.08, 0.06, w + 0.08, 0, 0.33, 0, C.sidewalkLight, { noFooting: true, jitter: 0 });
  t.s.box(w - 0.18, 0.34, w - 0.18, 0, 0.17, 0, '#3d2d22', { jitter: 0 });
  // Sculpted trunk & branches
  t.s.taper(0, 0.32, 0, 0, 1.56 * scale, 0, 0.12 * scale, 0.075 * scale, C.woodDark, { seg: 6 });
  // Lush layered multi-ball toon foliage crown swaying gently in the night breeze
  t.f.ball(0.82 * scale, 0, 2.02 * scale, 0, C.grassMid, { sway: 0.65, swayHeight: 2.2 * scale, detail: 1 });
  t.f.ball(0.60 * scale, 0.40 * scale, 1.88 * scale, 0.24 * scale, C.grassLight, { sway: 0.80, swayHeight: 2.2 * scale, detail: 1 });
  t.f.ball(0.56 * scale, -0.36 * scale, 2.16 * scale, -0.22 * scale, C.grassDark, { sway: 0.72, swayHeight: 2.2 * scale, detail: 1 });
  t.c.cyl(0.48 * scale, 1.9 * scale, 0, 0, 0);
}

/** Cozy potted plants cluster tucked outside doorways & stairs. */
export function pottedPlants(k: Kit, x: number, z: number): void {
  const p = k.down(x, z);
  p.s.cyl(0.14, 0.22, -0.14, 0, 0.04, C.roofRust, { seg: 6 });
  p.f.ball(0.20, -0.14, 0.34, 0.04, C.grassMid, { detail: 0, sway: 0.35, swayHeight: 0.5 });
  p.s.cyl(0.11, 0.17, 0.16, 0, -0.05, C.wallOchre, { seg: 6 });
  p.f.ball(0.16, 0.16, 0.27, -0.05, C.grassLight, { detail: 0, sway: 0.4, swayHeight: 0.45 });
}

/** Tasteful architectural wood-and-iron curbside bench + low warm amber garden bollard. */
export function streetBench(k: Kit, x: number, z: number, yaw = 0, withLamp = true): void {
  const b = k.down(x, z, yaw);
  b.s.box(1.16, 0.06, 0.36, 0, 0.38, 0, C.woodLight, { noFooting: true, jitter: 0 });
  b.s.box(1.16, 0.22, 0.05, 0, 0.56, -0.16, C.wood, { rot: [-0.14, 0, 0], noFooting: true, jitter: 0 });
  for (const sx of [-0.46, 0.46]) {
    b.s.box(0.06, 0.38, 0.34, sx, 0.19, 0, C.iron, { jitter: 0 });
  }
  if (withLamp) {
    // Warm architectural low lantern bollard (replaces v1 raw cyan laser sticks!)
    const lx = 0.78;
    b.s.box(0.16, 0.62, 0.16, lx, 0.31, -0.06, C.iron, { jitter: 0 });
    b.d.box(0.12, 0.16, 0.12, lx, 0.52, -0.06, C.neonAmber, { glow: GLOW.lanterns, noFooting: true, jitter: 0 });
    b.s.box(0.20, 0.05, 0.20, lx, 0.64, -0.06, C.stoneDark, { noFooting: true, jitter: 0 });
    addHalo(b.p(lx, 0.52, -0.06), 0.58, GLOW.lanterns);
  }
}

/** Authentic Chinese concrete street utility pole with crossarms, insulators & optional transformer drum. */
export function utilityPole(k: Kit, x: number, z: number, yaw = 0, withTransformer = false): Vector3 {
  const p = k.down(x, z, yaw);
  const h = 4.05;
  p.s.taper(0, 0, 0, 0, h, 0, 0.10, 0.068, C.stoneDark, { seg: 6 });
  // Twin steel crossarms with porcelain insulators
  p.s.box(0.76, 0.07, 0.07, 0, h - 0.24, 0, C.iron, { noFooting: true, jitter: 0 });
  p.s.box(0.58, 0.06, 0.06, 0, h - 0.58, 0, C.iron, { noFooting: true, jitter: 0 });
  for (const ix of [-0.30, 0, 0.30]) {
    p.s.cyl(0.032, 0.09, ix, h - 0.20, 0, C.acWhite, { seg: 5, noFooting: true, jitter: 0 });
  }
  if (withTransformer) {
    p.s.cyl(0.18, 0.42, 0.24, h - 1.15, 0, C.stone, { seg: 7, noFooting: true });
  }
  return p.p(0, h - 0.22, 0);
}

/** Overhead street string of glowing warm bulbs & red Chinese paper lanterns! */
export function lanternString(
  k: Kit,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  sag: number,
  count: number,
  style: 'red' | 'bulbs' = 'red',
): void {
  k.s.cable(ax, ay, az, bx, by, bz, sag, 0.018, C.iron, 8);
  for (let i = 1; i <= count; i++) {
    const t = i / (count + 1);
    const lx = ax + (bx - ax) * t;
    const lz = az + (bz - az) * t;
    const ly = ay + (by - ay) * t - sag * 4 * t * (1 - t);
    if (style === 'red') {
      k.d.ball(0.16, lx, ly - 0.15, lz, i % 2 === 0 ? C.lanternRed : C.neonOrange, {
        scale: [1, 1.16, 1],
        glow: GLOW.skyLantern,
        detail: 1,
        soft: false,
      });
      k.s.box(0.12, 0.04, 0.12, lx, ly - 0.31, lz, C.roadYellow, { noFooting: true, jitter: 0 });
      if (i % 2 === 1) addHalo(k.p(lx, ly - 0.15, lz), 0.72, GLOW.skyLantern);
    } else {
      k.d.ball(0.085, lx, ly - 0.08, lz, C.neonAmber, { glow: GLOW.lanterns, detail: 0, soft: false });
      if (i % 2 === 0) addHalo(k.p(lx, ly - 0.08, lz), 0.48, GLOW.lanterns);
    }
  }
}

/** Sagging dual overhead utility power cables between two local points. */
export function powerWireSpan(
  k: Kit,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  sag = 0.42,
): void {
  k.s.cable(ax, ay, az, bx, by, bz, sag, 0.014, C.iron, 7);
  k.s.cable(ax, ay - 0.28, az, bx, by - 0.28, bz, sag * 1.12, 0.012, C.iron, 7);
}

/** Cantilevered Chinese urban traffic signal pole with glowing red/amber/green lights! */
export function trafficSignal(k: Kit, x: number, z: number, yaw = 0): void {
  const s = k.down(x, z, yaw);
  s.s.cyl(0.12, 0.26, 0, 0, 0, C.stoneDark, { seg: 6 });
  s.s.taper(0, 0.22, 0, 0, 3.65, 0, 0.08, 0.06, C.acWhite, { seg: 6 });
  // Cantilevered horizontal signal arm
  s.s.rod(0, 3.45, 0, 0, 3.45, 1.55, 0.045, C.acWhite, { seg: 5, noFooting: true });
  // Signal housing box + glowing lenses facing oncoming drivers
  s.s.box(0.86, 0.30, 0.16, 0, 3.45, 1.15, C.iron, { noFooting: true, jitter: 0 });
  s.d.ball(0.08, -0.25, 3.45, 1.24, C.lanternRed, { glow: GLOW.skyLantern, detail: 0 });
  s.d.ball(0.08, 0, 3.45, 1.24, C.neonAmber, { glow: GLOW.lanterns, detail: 0 });
  s.d.ball(0.08, 0.25, 3.45, 1.24, C.neonGreen, { glow: GLOW.harbor, detail: 0 });
  addHalo(s.p(0.25, 3.45, 1.28), 0.56, GLOW.harbor);
}

/* ============================================================================
 * 7. DETAILED TIERED RED-AND-WHITE COASTAL LIGHTHOUSE (Stone Plinth, Arched
 *    Door, Gallery Balcony Railing, Glass Lantern Room & Rotating Golden Beam!)
 * ========================================================================== */

export function buildTieredLighthouse(ctx: Ctx, lat: number, lon: number, bearingDeg: number): void {
  const lhFrame = ctx.b.place(lat, lon, bearingDeg);
  const lh = ctx.b.kit(lhFrame, 'coast');

  // 1) Stepped octagonal dressed-stone foundation plinth & stone entrance steps
  lh.s.cyl(1.36, 0.58, 0, -0.32, 0, C.stoneDark, { seg: 8 });
  lh.s.cyl(1.18, 0.34, 0, 0.24, 0, C.stone, { seg: 8 });
  lh.s.cyl(1.22, 0.08, 0, 0.56, 0, C.sidewalkLight, { seg: 8, noFooting: true });
  // Stone steps descending toward the boardwalk side (+Z)
  lh.s.box(0.88, 0.22, 0.56, 0, 0.18, 1.18, C.stone, { jitter: 0 });
  lh.s.box(0.96, 0.14, 0.34, 0, 0.07, 1.52, C.sidewalkLight, { jitter: 0 });
  lh.c.cyl(1.26, 5.2, 0, 0, 0);

  // 2) Crisp tiered alternating red-and-white masonry drum with molding rings
  const tiers: [number, number, number, number, string][] = [
    [0.62, 0.96, 0.96, 0.86, C.white],
    [1.58, 0.92, 0.86, 0.76, C.lanternRed],
    [2.50, 0.88, 0.76, 0.67, C.white],
    [3.38, 0.82, 0.67, 0.59, C.lanternRed],
  ];
  for (const [y0, bh, r0, r1, col] of tiers) {
    lh.s.cyl(r0, bh, 0, y0, 0, col, { seg: 12, rTop: r1 });
    lh.s.cyl(r0 + 0.045, 0.07, 0, y0, 0, C.stoneDark, { seg: 12, noFooting: true });
  }

  // 3) Arched timber keeper's doorway (+Z) with warm porch lantern & brass porthole windows!
  lh.s.box(0.56, 0.86, 0.18, 0, 1.05, 0.88, C.stoneDark, { noFooting: true, jitter: 0 });
  lh.s.box(0.44, 0.74, 0.14, 0, 1.00, 0.94, C.woodDark, { noFooting: true, jitter: 0 });
  lh.s.cyl(0.22, 0.14, 0, 1.36, 0.94, C.woodDark, { seg: 8, rot: [Math.PI * 0.5, 0, 0], noFooting: true });
  lh.d.ball(0.08, 0, 1.54, 1.02, C.neonAmber, { glow: GLOW.lanterns, detail: 0 });
  addHalo(lh.p(0, 1.54, 1.04), 0.55, GLOW.lanterns);

  // Small illuminated portholes spiraling up the tower
  for (const [py, ang, rad] of [[2.05, 0.55, 0.80], [2.95, -0.75, 0.71], [3.78, 0.15, 0.62]] as [number, number, number][]) {
    const px = Math.sin(ang) * rad;
    const pz = Math.cos(ang) * rad;
    lh.s.box(0.22, 0.26, 0.12, px, py, pz, C.iron, { rot: [0, ang, 0], noFooting: true, jitter: 0 });
    lh.d.box(0.14, 0.18, 0.14, px, py, pz, C.windowWarm, { rot: [0, ang, 0], glow: GLOW.windows, noFooting: true, jitter: 0 });
  }

  // 4) Projecting black iron gallery balcony deck & crisp perimeter railing (`环廊护栏`)!
  const galY = 4.20;
  lh.s.cyl(0.76, 0.14, 0, galY - 0.10, 0, C.stoneDark, { seg: 12, rTop: 0.86, noFooting: true });
  lh.s.cyl(0.88, 0.08, 0, galY, 0, C.iron, { seg: 12, noFooting: true });
  const railPosts = 10;
  const railR = 0.82;
  for (let i = 0; i < railPosts; i++) {
    const a0 = (i / railPosts) * Math.PI * 2;
    const a1 = ((i + 1) / railPosts) * Math.PI * 2;
    const x0 = Math.cos(a0) * railR, z0 = Math.sin(a0) * railR;
    const x1 = Math.cos(a1) * railR, z1 = Math.sin(a1) * railR;
    lh.s.rod(x0, galY + 0.04, z0, x0, galY + 0.44, z0, 0.022, C.iron, { seg: 4, noFooting: true, jitter: 0 });
    lh.s.rod(x0, galY + 0.42, z0, x1, galY + 0.42, z1, 0.024, C.iron, { seg: 4, noFooting: true, jitter: 0 });
    lh.s.rod(x0, galY + 0.24, z0, x1, galY + 0.24, z1, 0.016, C.iron, { seg: 3, noFooting: true, jitter: 0 });
  }

  // 5) Glass-mullioned lantern room + glowing golden Fresnel lens + red cupola dome + brass finial
  const lanY = galY + 0.08;
  lh.s.cyl(0.56, 0.22, 0, lanY, 0, C.iron, { seg: 10, noFooting: true }); // dwarf drum wall
  lh.d.cyl(0.46, 0.70, 0, lanY + 0.22, 0, C.neonAmber, { seg: 12, glow: GLOW.beacon, noFooting: true });
  // Vertical black lantern window mullions framing the glowing glass!
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    lh.s.rod(Math.cos(a) * 0.50, lanY + 0.20, Math.sin(a) * 0.50,
      Math.cos(a) * 0.50, lanY + 0.94, Math.sin(a) * 0.50, 0.026, C.iron, { seg: 4, noFooting: true, jitter: 0 });
  }
  lh.s.cyl(0.62, 0.09, 0, lanY + 0.92, 0, C.iron, { seg: 12, noFooting: true });
  lh.s.cone(0.58, 0.64, 0, lanY + 1.00, 0, C.lanternRed, { seg: 12, noFooting: true });
  lh.s.ball(0.10, 0, lanY + 1.66, 0, C.roadYellow, { detail: 0, noFooting: true });
  lh.s.cyl(0.032, 0.34, 0, lanY + 1.72, 0, C.roadYellow, { seg: 6, noFooting: true });

  const beaconOrigin = lh.p(0, lanY + 0.58, 0);
  addHalo(beaconOrigin, 2.45, GLOW.beacon);
  ctx.b.addPointLight(beaconOrigin, '#ffd66c', 1.85, 12.2);

  // 6) Smooth Rotating Golden Volumetric Lighthouse Beam (MRT-safe additive blending!)
  const beamGeo = new CylinderGeometry(0.16, 2.05, 9.6, 20, 1, true);
  beamGeo.translate(0, 4.8, 0);
  beamGeo.rotateX(Math.PI * 0.5);
  const beamMat = new ShaderMaterial({
    name: 'LighthouseGoldenBeam',
    userData: { noOutline: true, castShadow: false },
    side: DoubleSide,
    uniforms: {
      uColor: { value: new Color('#ffe28a') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        float along = 1.0 - vUv.y;
        float fade = smoothstep(0.0, 0.12, along) * pow(1.0 - along, 1.6);
        float softEdge = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 1.35);
        float a = fade * softEdge * 0.36;
        if (a < 0.003) discard;
        gl_FragColor = vec4(uColor * 1.28, a);
      }
    `,
  });
  overlayBlending(beamMat, true);

  const beamPivot = new Mesh(new PlaneGeometry(0.001, 0.001), beamMat);
  beamPivot.name = 'LighthouseBeamPivot';
  beamPivot.position.copy(beaconOrigin);
  beamPivot.quaternion.setFromRotationMatrix(lhFrame.matrix);
  beamPivot.userData.noOutline = true;
  beamPivot.userData.ignoreDepthPrepass = true;

  // Twin opposing lighthouse volumetric sweep beams (main + softer counter-glint)
  const beamMesh = new Mesh(beamGeo, beamMat);
  beamMesh.name = 'LighthouseBeam';
  beamMesh.renderOrder = 6;
  beamMesh.userData.noOutline = true;
  beamMesh.userData.ignoreDepthPrepass = true;
  beamMesh.frustumCulled = false;
  beamMesh.rotation.x = 0.24;
  beamPivot.add(beamMesh);
  ctx.dynamicGroup.add(beamPivot);

  ctx.b.onUpdate(time => {
    beamPivot.rotation.set(0, 0, 0);
    beamPivot.quaternion.setFromRotationMatrix(lhFrame.matrix);
    beamPivot.rotateY(time * 0.68);
  });
}

// Re-export mix/shade convenience for districts
export { mix, shade, type ColorLike };
