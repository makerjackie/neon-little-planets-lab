import { Color, DoubleSide, ShaderMaterial, UniformsLib, UniformsUtils, Vector2, Vector3, Vector4, type Side } from 'three';
import { dir, PLANET_RADIUS, SEA_RADIUS } from '../chapter/data';
import type { PointLightSpec } from '../contracts';
import { INK_PALETTE } from '../world/palette';
import { glslColor as rgb } from './glsl';
import { revivalGlsl, revivalUniforms } from './revival';
import { GPU_SKIN_DECLARATIONS, GPU_SKIN_POSITION } from './gpu-skin';
import { shadowFragmentDeclarations, shadowVertexDeclarations, shadowVertexPosition } from '../shadow-glsl';

/** Shared art-direction constants (sRGB hex) locked to the rice-paper ink-wash bible. */
export const PALETTE = {
  ink: INK_PALETTE.ink,
  paper: INK_PALETTE.paperLight,
  shadowTint: INK_PALETTE.shadowTint,
  grass: INK_PALETTE.bambooMid,
  grassLight: INK_PALETTE.mossWash,
  sand: INK_PALETTE.paperWarm,
  path: INK_PALETTE.paperMid,
  rock: INK_PALETTE.stoneMid,
  water: INK_PALETTE.waterShallow,
  roofTerracotta: INK_PALETTE.tileDark,
  roofTeal: INK_PALETTE.tileMid,
  roofMustard: INK_PALETTE.brushBamboo,
  wallCream: INK_PALETTE.plasterWall,
  wallPink: INK_PALETTE.plasterShade,
  wallBlue: INK_PALETTE.tileLight,
  wood: INK_PALETTE.wood,
  leaf: INK_PALETTE.bambooMid,
  leafLight: INK_PALETTE.bambooLight,
  blossom: INK_PALETTE.vermilion,
  lantern: INK_PALETTE.vermilionBright,
} as const;

export const MAX_POINT_LIGHTS = 12;

const LANTERN_COLOR = new Color('#ff9b6a');
const LANTERN_RADIUS = 5.0;
const LANTERN_INTENSITY = 1.15;

/** Shared lighting & atmosphere uniforms referenced by every toon & water material. */
export const toonShared = {
  uLightPosition: { value: new Vector3(-24, 46, 32) },
  uShadowTint: { value: new Color(INK_PALETTE.shadowTint) },
  uPaper: { value: new Color(INK_PALETTE.paperLight) },
  uFringe: { value: new Color(INK_PALETTE.vermilionBright) },
  /** 0 bright rice-paper daylight .. 1 deeper dusk; kept airy & luminous for Chinese ink wash. */
  uDusk: { value: 0.10 },
  /** 0..1 subtle cool mist tint. */
  uNight: { value: 0.0 },
  /** Player position for foliage near-fade dithering. */
  uFocus: { value: new Vector3(0, 1e4, 0) },
  /** 12 nearest dynamic warm lantern/seal point lights: xyz = world pos, w = radius (<=0 inactive). */
  uPointPos: { value: Array.from({ length: MAX_POINT_LIGHTS }, () => new Vector4(0, 0, 0, 0)) },
  /** 12 nearest dynamic warm point light colors: rgb = linear color, w = intensity. */
  uPointCol: { value: Array.from({ length: MAX_POINT_LIGHTS }, () => new Vector4(0, 0, 0, 0)) },
};

// Preallocated scratch buffers for zero-GC nearest-N selection in syncPointLights.
const topLights: (PointLightSpec | null)[] = new Array(MAX_POINT_LIGHTS).fill(null);
const topDistSq: number[] = new Array(MAX_POINT_LIGHTS).fill(Infinity);

/** Sync up to 12 nearest warm lantern & seal point lights into `toonShared`. */
export function syncPointLights(
  lights: readonly PointLightSpec[],
  focus: Vector3,
  lanternPos?: Vector3 | null,
): void {
  const posArr = toonShared.uPointPos.value;
  const colArr = toonShared.uPointCol.value;

  const startSlot = lanternPos ? 1 : 0;
  if (lanternPos) {
    posArr[0].set(lanternPos.x, lanternPos.y, lanternPos.z, LANTERN_RADIUS);
    colArr[0].set(LANTERN_COLOR.r, LANTERN_COLOR.g, LANTERN_COLOR.b, LANTERN_INTENSITY);
  }

  const slots = MAX_POINT_LIGHTS - startSlot;
  for (let i = 0; i < slots; i++) {
    topLights[i] = null;
    topDistSq[i] = Infinity;
  }

  const fx = focus.x, fy = focus.y, fz = focus.z;
  let count = 0;
  for (let i = 0; i < lights.length; i++) {
    const light = lights[i];
    if (!light || light.radius <= 0.001 || light.intensity <= 0.001) continue;
    const dx = light.position.x - fx;
    const dy = light.position.y - fy;
    const dz = light.position.z - fz;
    const d2 = dx * dx + dy * dy + dz * dz;

    if (count < slots) {
      let idx = count++;
      while (idx > 0 && d2 < topDistSq[idx - 1]) {
        topDistSq[idx] = topDistSq[idx - 1];
        topLights[idx] = topLights[idx - 1];
        idx--;
      }
      topDistSq[idx] = d2;
      topLights[idx] = light;
    } else if (d2 < topDistSq[slots - 1]) {
      let idx = slots - 1;
      while (idx > 0 && d2 < topDistSq[idx - 1]) {
        topDistSq[idx] = topDistSq[idx - 1];
        topLights[idx] = topLights[idx - 1];
        idx--;
      }
      topDistSq[idx] = d2;
      topLights[idx] = light;
    }
  }

  for (let i = 0; i < slots; i++) {
    const light = topLights[i];
    const slot = i + startSlot;
    if (light) {
      posArr[slot].set(light.position.x, light.position.y, light.position.z, light.radius);
      colArr[slot].set(light.color.r, light.color.g, light.color.b, light.intensity);
    } else {
      posArr[slot].set(0, 0, 0, 0);
      colArr[slot].set(0, 0, 0, 0);
    }
  }
}

const HATCH_FREQUENCY = 12;
const HATCH_SLOPE = 0.9;

export interface ToonOptions {
  color?: string | Color;
  vertexColors?: boolean;
  alwaysAlive?: boolean;
  emissive?: number;
  sway?: boolean;
  side?: Side;
  noOutline?: boolean;
  name?: string;
  castShadow?: boolean;
  hatch?: number;
  nearFade?: number;
  atlas?: import('three').Texture;
  map?: import('three').Texture;
  groundPaint?: boolean;
}

export const MAX_TOWNS = 24;

const HATCH_AXES = [dir(-38, 0), dir(-55, -80)];
const glslVec3 = (v: Vector3) => `vec3(${v.x.toFixed(5)}, ${v.y.toFixed(5)}, ${v.z.toFixed(5)})`;

const vertexShader = /* glsl */ `
  #include <common>
  ${shadowVertexDeclarations}
  uniform float uTime;
  uniform float uPlanetRadius;
  #ifdef USE_SWAY
    attribute float aSway;
  #endif
  #ifdef USE_SIGNMAP
    varying vec2 vSignUv;
  #endif
  #ifdef USE_ATLAS
    varying vec2 vAtlasUv;
  #endif
  #ifdef USE_GPUSKIN
    ${GPU_SKIN_DECLARATIONS}
  #endif
  varying vec3 vWorldPosition;
  varying vec3 vNormal;
  varying vec3 vColor;
  varying vec3 vHatch;
  varying vec2 vHatchOrigin;
  const vec3 HATCH_AXIS_A = ${glslVec3(HATCH_AXES[0])};
  const vec3 HATCH_AXIS_B = ${glslVec3(HATCH_AXES[1])};
  float hatchField(vec3 p, vec3 axis) {
    float h = length(p);
    float ang = acos(clamp(dot(p / max(h, 1e-3), axis), -1.0, 1.0));
    return (ang * uPlanetRadius + (h - uPlanetRadius) * ${HATCH_SLOPE.toFixed(2)}) * ${HATCH_FREQUENCY.toFixed(2)};
  }
  void main() {
    vec4 local = vec4(position, 1.0);
    #ifdef USE_ATLAS
      vAtlasUv = uv;
    #endif
    vec3 objectNormal = normal;
    #ifdef USE_GPUSKIN
      ${GPU_SKIN_POSITION}
      local = vec4(gpuSkinned, 1.0);
      objectNormal = gpuSkinnedNormal;
    #endif
    vColor = vec3(1.0);
    #ifdef USE_SIGNMAP
      vSignUv = uv;
    #endif
    #ifdef USE_COLOR
      vColor *= color.rgb;
    #endif
    vec3 origin = modelMatrix[3].xyz;
    #ifdef USE_INSTANCING
      local = instanceMatrix * local;
      objectNormal = mat3(instanceMatrix) * objectNormal;
      origin = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
    #endif
    #ifdef USE_INSTANCING_COLOR
      vColor *= instanceColor.rgb;
    #endif
    vec4 world = modelMatrix * local;
    vHatch = world.xyz - origin;
    vHatchOrigin = length(origin) > 0.5 ? vec2(hatchField(origin, HATCH_AXIS_A), hatchField(origin, HATCH_AXIS_B)) : vec2(0.0);
    #ifdef USE_SWAY
      vec3 up = normalize(world.xyz);
      vec3 side = normalize(cross(up, vec3(0.31, 0.83, 0.47)));
      float phase = dot(world.xyz, vec3(0.7, 0.4, 0.6)) + uTime * 1.6;
      world.xyz += (side * sin(phase) + cross(up, side) * cos(phase * 0.85)) * aSway * 0.055;
    #endif
    vWorldPosition = world.xyz;
    vNormal = normalize(mat3(modelMatrix) * objectNormal);
    ${shadowVertexPosition}
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragmentShader = /* glsl */ `
  ${shadowFragmentDeclarations}
  ${revivalGlsl}
  uniform vec3 uColor;
  uniform vec3 uLightPosition;
  uniform vec3 uShadowTint;
  uniform vec3 uPaper;
  uniform vec3 uFringe;
  uniform float uAlwaysAlive;
  uniform float uEmissive;
  uniform float uFlatten;
  uniform float uHatch;
  uniform float uDusk;
  uniform float uNight;
  uniform vec4 uPointPos[${MAX_POINT_LIGHTS}];
  uniform vec4 uPointCol[${MAX_POINT_LIGHTS}];
  #ifdef USE_SIGNMAP
    uniform sampler2D uSignMap;
    varying vec2 vSignUv;
  #endif
  #ifdef USE_ATLAS
    uniform sampler2D uAtlas;
    varying vec2 vAtlasUv;
  #endif
  varying vec3 vWorldPosition;
  varying vec3 vNormal;
  varying vec3 vColor;
  varying vec3 vHatch;
  varying vec2 vHatchOrigin;
  const vec3 HATCH_AXIS_A = ${glslVec3(HATCH_AXES[0])};
  const vec3 HATCH_AXIS_B = ${glslVec3(HATCH_AXES[1])};
  float hatchField(vec3 p, vec3 axis) {
    float h = length(p);
    float ang = acos(clamp(dot(p / max(h, 1e-3), axis), -1.0, 1.0));
    return (ang * uPlanetRadius + (h - uPlanetRadius) * ${HATCH_SLOPE.toFixed(2)}) * ${HATCH_FREQUENCY.toFixed(2)};
  }

  float pencilFamily(float phase, vec3 hp, float tone, float seed, float aa) {
    float s = phase + unSine3(hp * 1.3 + seed) * 0.22;
    float id = floor(s);
    float f = fract(s) - 0.5;
    float r = unHash12(vec2(id, seed));
    float halfWidth = mix(0.04, 0.15, tone) * mix(0.7, 1.2, r);
    float stroke = 1.0 - smoothstep(halfWidth - aa, halfWidth + aa, abs(f));
    float along = unSine3(hp * 3.4 + vec3(id * 1.37, seed * 3.1, id * 0.61));
    float keep = smoothstep(mix(0.0, -0.9, tone), mix(0.45, -0.45, tone), along);
    return stroke * keep * mix(0.6, 1.0, r);
  }

  vec3 sketchColor(vec3 base, float lightAmt, float halfLight, float skyFill, vec3 hp,
      vec2 phase, vec2 fw) {
    float value = sqrt(max(unLuma(base), 0.0));
    float dark = 1.0 - smoothstep(0.25, 1.0, value);
    float shade = clamp((1.0 - lightAmt) * 0.55 + (1.0 - halfLight) * 0.45, 0.0, 1.0);
    vec3 paper = uPaper * (1.0 - 0.07 * dark);
    paper *= mix(1.0, 0.9, shade);
    paper *= mix(vec3(1.0), vec3(0.95, 0.96, 1.02), shade);
    paper *= 1.0 + 0.03 * unSine3(hp * 0.55) + 0.018 * unSine3(hp * 1.7 + 4.0);
    float tone = clamp((shade - 0.18) * 1.25 * (0.55 + 0.6 * dark + (1.0 - skyFill) * 0.25), 0.0, 1.0) * uHatch;
    if (tone > 0.02) {
      vec2 spacing = 1.0 / max(fw, vec2(1e-4));
      vec2 level = clamp(log2(spacing / 7.0), vec2(0.0), vec2(5.0));
      vec2 k = floor(level), t = fract(level);
      vec2 resolved = 1.0 - smoothstep(vec2(0.16), vec2(0.34), fw);
      float a0 = pencilFamily(phase.x * exp2(k.x), hp, tone, 1.0, clamp(fw.x * exp2(k.x) * 0.8, 0.02, 0.3));
      float a1 = pencilFamily(phase.x * exp2(k.x + 1.0), hp, tone, 1.0, clamp(fw.x * exp2(k.x + 1.0) * 0.8, 0.02, 0.3));
      float coverage = mix(a0, a1, t.x) * resolved.x;
      float crossAmount = smoothstep(0.6, 0.9, tone);
      if (crossAmount > 0.0) {
        float b0 = pencilFamily(phase.y * exp2(k.y), hp, tone, 7.0, clamp(fw.y * exp2(k.y) * 0.8, 0.02, 0.3));
        float b1 = pencilFamily(phase.y * exp2(k.y + 1.0), hp, tone, 7.0, clamp(fw.y * exp2(k.y + 1.0) * 0.8, 0.02, 0.3));
        coverage = max(coverage, mix(b0, b1, t.y) * resolved.y * crossAmount);
      }
      float average = mix(0.035, 0.14, tone) * 1.2;
      coverage = mix(average, coverage, resolved.x);
      vec3 graphite = vec3(0.14, 0.15, 0.18);
      paper = mix(paper, graphite, clamp(coverage * 0.55, 0.0, 0.6));
    }
    return paper;
  }

  #ifdef USE_NEARFADE
    uniform float uNearFade;
    uniform vec3 uFocus;
  #endif
  #ifdef USE_GROUNDPAINT
    uniform samplerCube uGroundPaint;
    uniform vec2 uFarm;
    uniform vec4 uTowns[${MAX_TOWNS}];
    uniform float uTownOut[${MAX_TOWNS}];

    // Crisp Song-Ming rice-paper flagstone & sumi-e ink-wash ground shader.
    // ZERO muddy olive-beige void: renders clean pale grey-white flagstone courtyards,
    // stepped slate-ink hill contours (山石皴法), and soft misty sumi-e ink veins across the whole sphere!
    vec3 inkWashGround(vec3 base, vec3 gp, vec3 radial, vec3 n) {
      float seaR = uFarm.x;
      float alt = length(gp) - seaR;
      float upSlope = clamp(dot(n, radial), 0.0, 1.0);

      float macro = unNoise3(gp * 0.28 + 1.9);
      float brush = unNoise3(gp * 1.10 + 6.4);
      float grain = unNoise3(gp * 3.90 + 2.1);
      float veinNoise = unNoise3(gp * 0.68 - vec3(4.2, 1.7, 3.5));

      // Pale Xuan-paper & crisp slate-stone palette (matching concept-overview.png!)
      vec3 xuanFlag = ${rgb(0xeae4d6)};
      vec3 paleStone = ${rgb(0xd4cfc3)};
      vec3 slateWash = ${rgb(0x8e959c)};
      vec3 inkCrag = ${rgb(0x3a4149)};
      vec3 deepInk = ${rgb(0x272c33)};
      vec3 mistGlow = ${rgb(0xf4efe3)};

      float aboveShore = smoothstep(0.06, 0.36, alt);
      float flatMask = smoothstep(0.76, 0.94, upSlope) * aboveShore;

      // Subtle global flagstone masonry pattern so even interstitial lanes read as carved ancient town stone!
      float lon = atan(radial.x, radial.z);
      float lat = asin(clamp(radial.y, -1.0, 1.0));
      vec2 gridUv = vec2(lon * uFarm.y * 0.85, lat * uFarm.y * 0.85);
      float rowId = floor(gridUv.y);
      vec2 cellUv = vec2(gridUv.x + mod(rowId, 2.0) * 0.5, gridUv.y);
      vec2 fCell = fract(cellUv);
      vec2 cellId = floor(cellUv);
      float mortar = 1.0 - smoothstep(0.03, 0.085, min(min(fCell.x, 1.0 - fCell.x), min(fCell.y, 1.0 - fCell.y)));
      float slabTone = unHash12(cellId + 13.7);

      vec3 townStone = mix(paleStone, xuanFlag, 0.35 + 0.45 * slabTone + 0.20 * macro);
      townStone = mix(townStone, slateWash, mortar * 0.24 * flatMask);
      // Soft misty sumi-e ink-wash watermarks sweeping gently across stone courtyards
      float inkVein = smoothstep(0.58, 0.82, veinNoise * 0.65 + brush * 0.35);
      townStone = mix(townStone, slateWash, inkVein * 0.22 * flatMask);
      base = mix(base, mix(base, townStone, 0.72), flatMask);

      // Stepped sumi-e hill contours (山石皴法) & dry-brush ink crags on all slopes and peaks!
      float slopeAmt = smoothstep(0.93, 0.66, upSlope) * smoothstep(0.10, 0.40, alt);
      float peakAmt = smoothstep(1.35, 2.35, alt);
      float rockMask = clamp(slopeAmt * 0.92 + peakAmt * 0.48, 0.0, 1.0);
      if (rockMask > 0.005) {
        // Stepped Chinese ink-wash mountain terrace contours
        float contourWave = alt * 8.2 + macro * 4.5 + brush * 1.9;
        float strata = 0.5 + 0.5 * sin(contourWave);
        float inkCrease = 1.0 - smoothstep(0.0, 0.24, abs(fract(contourWave * 0.16) - 0.5));
        float dryBrush = unNoise3(gp * 2.35 + vec3(3.1, 8.7, 1.4)) * 0.62 + grain * 0.38;

        vec3 cragCol = mix(inkCrag, slateWash, clamp(dryBrush * 0.65 + strata * 0.35, 0.0, 1.0));
        cragCol = mix(cragCol, deepInk, inkCrease * 0.42);
        // Pale sumi-e mist-wash ledges catching the top edge of rocky terraces
        float mistLedge = smoothstep(0.72, 0.93, strata) * smoothstep(0.36, 0.76, macro) * 0.42;
        cragCol = mix(cragCol, mistGlow, mistLedge);
        base = mix(base, cragCol, rockMask * 0.88);
      }

      // Shallow Koi Pond slate-pebble basin & damp charcoal-slate rim
      float pondBed = 1.0 - smoothstep(-0.04, 0.24, alt);
      if (pondBed > 0.005) {
        vec3 pondSlate = mix(${rgb(0x5d727b)}, ${rgb(0x95a4a8)}, grain * 0.6 + brush * 0.4);
        base = mix(base, pondSlate, pondBed * 0.76);
      }

      // Clean warm Xuan-paper flagstone lift inside district squares
      float townFactor = 0.0;
      for (int i = 0; i < ${MAX_TOWNS}; i++) {
        vec4 t = uTowns[i];
        if (t.w > 1.5) continue;
        float d = dot(radial, t.xyz);
        townFactor = max(townFactor, smoothstep(uTownOut[i], t.w, d));
      }
      base = mix(base, mix(base, xuanFlag, 0.28), townFactor * 0.55);

      // Clean premultiplied uGroundPaint flagstone courtyard & pathway compositing
      vec4 paint = textureCube(uGroundPaint, radial);
      float paperGrain = 0.965 + 0.07 * grain;
      base = base * (1.0 - paint.a) + paint.rgb * paperGrain;
      return base;
    }
  #endif
  void main() {
    #ifdef USE_ATLAS
      vec4 atlas = texture2D(uAtlas, vAtlasUv);
      if (atlas.a < 0.5) discard;
    #endif
    #ifdef USE_NEARFADE
      vec3 toFocus = uFocus - cameraPosition;
      float focusLength = length(toFocus);
      vec3 focusDir = toFocus / max(focusLength, 1e-3);
      vec3 rel = vWorldPosition - cameraPosition;
      float along = dot(rel, focusDir);
      float off = length(rel - focusDir * along);
      float keep = smoothstep(0.45, 1.0, length(rel) / uNearFade);
      if (focusLength < 16.0 && along > 0.0 && along < focusLength - 0.4) {
        keep = min(keep, smoothstep(0.9, 1.7, off + max(0.0, along - focusLength + 1.2) * 1.5));
      }
      if (keep < 0.999) {
        vec2 cell = mod(floor(gl_FragCoord.xy), 4.0);
        float bayer = mod(cell.x * 4.0 + cell.y * 9.0 + cell.x * cell.y * 3.0, 16.0) / 16.0;
        if (keep < bayer + 0.03) discard;
      }
    #endif
    vec3 n = normalize(vNormal);
    if (!gl_FrontFacing) n = -n;
    vec3 toLight = normalize(uLightPosition - vWorldPosition);
    vec3 viewDir = normalize(cameraPosition - vWorldPosition);
    float diffuse = dot(n, toLight);
    float shadow = sunShadow();

    // Clean 2-tone Chinese ink-wash cel band with crisp shadow cast boundary
    float lightAmt = smoothstep(0.02, 0.16, min(diffuse, shadow));
    float halfLight = smoothstep(-0.34, -0.02, diffuse);
    vec3 radial = normalize(vWorldPosition);
    float skyFill = 0.5 + 0.5 * dot(n, radial);

    vec3 base = uColor * mix(vColor, vec3(dot(vColor, vec3(0.299, 0.587, 0.114)) * 1.2), uFlatten);
    #ifdef USE_SIGNMAP
      base *= texture2D(uSignMap, vSignUv).rgb;
    #endif
    #ifdef USE_ATLAS
      base *= atlas.rgb;
    #endif
    #ifdef USE_GROUNDPAINT
      base = inkWashGround(base, vWorldPosition, radial, n);
    #endif
    vec2 phase = vec2(hatchField(vWorldPosition, HATCH_AXIS_A), hatchField(vWorldPosition, HATCH_AXIS_B)) - vHatchOrigin;
    vec2 fw = vec2(fwidth(phase.x), fwidth(phase.y));

    vec3 life = uAlwaysAlive > 0.5 ? vec3(1.0, 0.0, 0.0) : revivalDetail(vWorldPosition);
    float alive = max(life.x, uAlwaysAlive);

    // Rice-paper highlight + cool blue-slate ink shadow (#74808e) keeping charcoal tiles & cats rich & crisp
    vec3 slateWash = mix(base * 0.60, base * 0.52 + uShadowTint * 0.34, 0.50);
    vec3 dark = slateWash * mix(vec3(0.90, 0.93, 0.99), vec3(0.99, 0.99, 1.00), skyFill);
    vec3 lit = base * mix(vec3(1.02, 1.00, 0.97), vec3(0.97, 0.97, 0.96), uDusk);
    vec3 colored = mix(dark, lit, lightAmt) + base * (0.045 + 0.03 * skyFill);

    // Delicate Xuan-paper backlit rim edge so dark clay tiles & Xiaomo silhouettes read crisply
    float fresnel = pow(1.0 - clamp(dot(n, viewDir), 0.0, 1.0), 3.1);
    float paperRim = fresnel * smoothstep(-0.22, 0.50, diffuse) * 0.13;
    colored += uPaper * paperRim;

    // Subtle atmospheric dusk modulation (keeps the daytime/moonlit rice-paper canvas light & breathable)
    colored *= mix(vec3(1.0), mix(vec3(0.91, 0.93, 0.98), vec3(0.99, 0.97, 0.94), lightAmt), uDusk * 0.52);
    colored *= mix(vec3(1.0), vec3(0.90, 0.92, 0.96), uNight * 0.35);

    // 12 dynamic warm red-lantern & summit seal local light pools
    vec3 warmPool = vec3(0.0);
    for (int i = 0; i < ${MAX_POINT_LIGHTS}; i++) {
      vec4 lp = uPointPos[i];
      float rad = lp.w;
      if (rad <= 0.001) continue;
      vec3 toP = lp.xyz - vWorldPosition;
      float dist = length(toP);
      if (dist >= rad) continue;
      vec4 lc = uPointCol[i];
      float u = clamp(1.0 - dist / rad, 0.0, 1.0);
      float atten = pow(u, 2.1);
      vec3 lDir = toP / max(dist, 1e-4);
      float wrap = clamp((dot(n, lDir) + 0.55) / 1.55, 0.0, 1.0);
      warmPool += lc.rgb * (lc.w * atten * (0.38 + 0.62 * wrap));
    }
    vec3 pool = warmPool / (1.0 + warmPool * 1.15);
    colored += (base * 0.55 + vec3(0.08, 0.035, 0.015)) * pool * 0.62;

    // Soft painterly highlight knee so white plaster walls stay warm Xuan-paper, never clipped white
    colored = colored / (1.0 + max(colored - 0.88, vec3(0.0)) * 0.65);

    vec3 color = colored;
    if (alive < 0.995) {
      vec3 sketch = sketchColor(base, lightAmt, halfLight, skyFill, vHatch, phase, fw);
      color = mix(sketch, colored, alive);
    }
    color += base * uEmissive * alive;
    float fringe = life.y * (1.0 - uAlwaysAlive);
    color = mix(color, uFringe, fringe * 0.42) + uFringe * fringe * 0.16;
    gl_FragColor = vec4(color, 1.0);
  }
`;

export function createToonMaterial(options: ToonOptions = {}): ShaderMaterial {
  const material = new ShaderMaterial({
    name: options.name ?? 'Toon',
    uniforms: {
      ...UniformsUtils.clone(UniformsLib.lights),
      ...revivalUniforms,
      ...toonShared,
      uColor: { value: new Color(options.color ?? '#ffffff') },
      uAlwaysAlive: { value: options.alwaysAlive ? 1 : 0 },
      uEmissive: { value: options.emissive ?? 0 },
      uFlatten: { value: 0 },
      uHatch: { value: options.hatch ?? 1 },
      uNearFade: { value: options.nearFade ?? 0 },
      uGroundPaint: { value: null },
      uAtlas: { value: options.atlas ?? null },
      uBones: { value: null },
      uFarm: { value: new Vector2(SEA_RADIUS, PLANET_RADIUS) },
      uTowns: { value: Array.from({ length: MAX_TOWNS }, () => new Vector4(0, 0, 0, 2)) },
      uTownOut: { value: new Array(MAX_TOWNS).fill(1.5) },
    },
    vertexShader,
    fragmentShader,
    lights: true,
    vertexColors: !!options.vertexColors,
  });
  const side = options.side ?? (options.sway ? DoubleSide : undefined);
  if (side !== undefined) material.side = side;
  if (options.sway) material.defines = { ...material.defines, USE_SWAY: '' };
  if (options.nearFade) material.defines = { ...material.defines, USE_NEARFADE: '' };
  if (options.groundPaint) material.defines = { ...material.defines, USE_GROUNDPAINT: '' };
  if (options.atlas) material.defines = { ...material.defines, USE_ATLAS: '' };
  if (options.map) {
    material.defines = { ...material.defines, USE_SIGNMAP: '' };
    material.uniforms.uSignMap = { value: options.map };
  }
  material.userData.planetShadowReceiver = true;
  material.userData.castShadow = options.castShadow ?? true;
  material.userData.noOutline = !!options.noOutline;
  return material;
}

export function setTowns(material: ShaderMaterial, towns: { dir: Vector3; radius: number }[], fade = 1.8): void {
  const R = PLANET_RADIUS;
  const list = towns.slice(0, MAX_TOWNS);
  list.forEach((t, i) => {
    const n = t.dir.clone().normalize();
    material.uniforms.uTowns.value[i].set(n.x, n.y, n.z, Math.cos(t.radius / R));
    material.uniforms.uTownOut.value[i] = Math.cos((t.radius + fade) / R);
  });
}

export function linearColor(hex: string): Color {
  return new Color(hex);
}
