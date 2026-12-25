import { Color, DoubleSide, ShaderMaterial, UniformsLib, UniformsUtils, Vector2, Vector3, Vector4, type Side } from 'three';
import { dir, PLANET_RADIUS, SEA_RADIUS } from '../chapter/data';
import type { PointLightSpec } from '../contracts';
import { HARBOR_PALETTE } from '../world/palette';
import { glslColor as rgb } from './glsl';
import { revivalGlsl, revivalUniforms } from './revival';
import { GPU_SKIN_DECLARATIONS, GPU_SKIN_POSITION } from './gpu-skin';
import { shadowFragmentDeclarations, shadowVertexDeclarations, shadowVertexPosition } from '../shadow-glsl';

/** Shared art-direction constants (sRGB hex), locked to the Waiting Harbor twilight bible. */
export const PALETTE = {
  ink: HARBOR_PALETTE.ink,
  paper: HARBOR_PALETTE.paper,
  shadowTint: HARBOR_PALETTE.shadowTint,
  grass: HARBOR_PALETTE.grassMid,
  grassLight: HARBOR_PALETTE.grassLight,
  sand: HARBOR_PALETTE.sand,
  path: HARBOR_PALETTE.path,
  rock: HARBOR_PALETTE.stoneBase,
  water: HARBOR_PALETTE.waterShallow,
  roofTerracotta: HARBOR_PALETTE.roofTerracotta,
  roofTeal: HARBOR_PALETTE.roofCopper,
  roofMustard: HARBOR_PALETTE.roofBrass,
  wallCream: HARBOR_PALETTE.plasterCream,
  wallPink: HARBOR_PALETTE.plasterPeach,
  wallBlue: HARBOR_PALETTE.plasterSlate,
  wood: HARBOR_PALETTE.pierWood,
  leaf: HARBOR_PALETTE.leafOlive,
  leafLight: HARBOR_PALETTE.leafBright,
  blossom: HARBOR_PALETTE.starflower,
  lantern: HARBOR_PALETTE.amberGlow,
} as const;

export const MAX_POINT_LIGHTS = 12;

const LANTERN_COLOR = new Color('#ffb652');
const LANTERN_RADIUS = 5.4;
const LANTERN_INTENSITY = 1.35;

/** Shared lighting & atmosphere uniforms referenced by every toon & water material. */
export const toonShared = {
  uLightPosition: { value: new Vector3(-28, 42, 34) },
  uShadowTint: { value: new Color('#2e3d60') },
  uPaper: { value: new Color(PALETTE.paper) },
  uFringe: { value: new Color('#ffd27a') },
  /** 0 daylight .. 1 deep twilight; tuned to Waiting Harbor twilight (~0.85) by default. */
  uDusk: { value: 0.85 },
  /** 0..1 subtle nocturnal indigo shift. */
  uNight: { value: 0.16 },
  /** 0..3 atmospheric progression mood:
   * 0 = stagnant misty twilight, 1 = clock freed warm golden horizon bloom,
   * 2 = beacon opened luminous turquoise & gleaming moon, 3 = boat sailed radiant starlit lanterns. */
  uMood: { value: 0.0 },
  /** Player chest position for foliage near-fade dithering. */
  uFocus: { value: new Vector3(0, 1e4, 0) },
  /** 12 nearest dynamic warm point lights: xyz = world pos, w = radius (<=0 inactive). */
  uPointPos: { value: Array.from({ length: MAX_POINT_LIGHTS }, () => new Vector4(0, 0, 0, 0)) },
  /** 12 nearest dynamic warm point light colors: rgb = linear color, w = intensity. */
  uPointCol: { value: Array.from({ length: MAX_POINT_LIGHTS }, () => new Vector4(0, 0, 0, 0)) },
};

// Preallocated scratch buffers for zero-GC nearest-11 selection in syncPointLights.
const topLights: (PointLightSpec | null)[] = new Array(MAX_POINT_LIGHTS - 1).fill(null);
const topDistSq: number[] = new Array(MAX_POINT_LIGHTS - 1).fill(Infinity);

/** Sync up to 12 dynamic warm point lights into `toonShared`.
 * Slot 0 is reserved for the traveler's hand-held brass lantern (`lanternPos`),
 * and slots 1..11 select the 11 closest active lights from `lights` around `focus`. */
export function syncPointLights(
  lights: readonly PointLightSpec[],
  focus: Vector3,
  lanternPos?: Vector3 | null,
): void {
  const posArr = toonShared.uPointPos.value;
  const colArr = toonShared.uPointCol.value;

  if (lanternPos) {
    posArr[0].set(lanternPos.x, lanternPos.y, lanternPos.z, LANTERN_RADIUS);
    colArr[0].set(LANTERN_COLOR.r, LANTERN_COLOR.g, LANTERN_COLOR.b, LANTERN_INTENSITY);
  } else {
    posArr[0].set(0, 0, 0, 0);
    colArr[0].set(0, 0, 0, 0);
  }

  const slots = MAX_POINT_LIGHTS - 1;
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
    const slot = i + 1;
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
      float phase = dot(world.xyz, vec3(0.7, 0.4, 0.6)) + uTime * 1.7;
      world.xyz += (side * sin(phase) + cross(up, side) * cos(phase * 0.8)) * aSway * 0.06;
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
  uniform float uMood;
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
    paper *= mix(vec3(1.0), vec3(0.95, 0.95, 1.03), shade);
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
      vec3 graphite = vec3(0.16, 0.165, 0.2);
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

    // Coastal harbor mossy-meadow + stratified slate-cliff mottling
    vec3 coastalGround(vec3 base, vec3 gp, vec3 radial, vec3 n) {
      float seaR = uFarm.x;
      float alt = length(gp) - seaR;
      float upSlope = clamp(dot(n, radial), 0.0, 1.0);

      // Soft multi-scale mossy turf variation
      float macro = unNoise3(gp * 0.32 + 1.9);
      float tuft = unNoise3(gp * 1.18 + 7.3);
      float speck = unNoise3(gp * 3.85 + 2.1);
      float meadowMix = macro * 0.52 + tuft * 0.33 + speck * 0.15;

      vec3 mossDeep = ${rgb(0x314a39)};
      vec3 meadowWarm = ${rgb(0x63814e)};
      float aboveShore = smoothstep(0.16, 0.52, alt);
      float flatMask = smoothstep(0.72, 0.90, upSlope) * aboveShore;
      vec3 turf = base * mix(vec3(0.78, 0.84, 0.82), vec3(0.98, 0.99, 0.93), meadowMix);
      turf = mix(turf, mossDeep, smoothstep(0.46, 0.14, macro) * 0.42 * flatMask);
      turf = mix(turf, meadowWarm, smoothstep(0.64, 0.88, tuft) * 0.18 * flatMask);
      base = mix(base, turf, flatMask);

      // Dark slate coastal cliff mottling + subtle horizontal rock strata on steep slopes
      float steep = smoothstep(0.86, 0.60, upSlope) * smoothstep(0.05, 0.32, alt);
      if (steep > 0.005) {
        float strata = 0.5 + 0.5 * sin(alt * 11.5 + macro * 5.2 + tuft * 2.4);
        float rockMottle = unNoise3(gp * 1.9 + vec3(3.1, 8.7, 1.4)) * 0.65 + speck * 0.35;
        vec3 slateDark = ${rgb(0x4a5361)};
        vec3 slateMid = ${rgb(0x6f7782)};
        vec3 rockCol = mix(slateDark, slateMid, clamp(rockMottle * 0.72 + strata * 0.28, 0.0, 1.0));
        // Tiny mossy ledges clinging to upper cliff pockets
        float ledgeMoss = smoothstep(0.62, 0.85, strata) * smoothstep(0.45, 0.75, macro) * 0.22;
        rockCol = mix(rockCol, mossDeep, ledgeMoss);
        base = mix(base, rockCol, steep * 0.78);
      }

      // Damp shoreline pebble & wet-sand darkening right along sea level
      float wetBand = (1.0 - smoothstep(-0.08, 0.26, alt)) * smoothstep(-0.35, -0.02, alt);
      base *= mix(vec3(1.0), vec3(0.84, 0.88, 0.90) * (0.94 + 0.12 * speck), wetBand * 0.65);

      // Subtle village warmth around settled terraces
      float townFactor = 0.0;
      for (int i = 0; i < ${MAX_TOWNS}; i++) {
        vec4 t = uTowns[i];
        if (t.w > 1.5) continue;
        float d = dot(radial, t.xyz);
        townFactor = max(townFactor, smoothstep(uTownOut[i], t.w, d));
      }
      base = mix(base, base * vec3(1.03, 1.01, 0.98), townFactor * 0.25);

      // Clean premultiplied uGroundPaint cobble/path compositing with delicate stone grain
      vec4 paint = textureCube(uGroundPaint, radial);
      float stoneGrain = 0.95 + 0.10 * speck;
      base = base * (1.0 - paint.a) + paint.rgb * stoneGrain;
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
    // Clean 2-tone cel lighting band with crisp shadow cast boundary
    float lightAmt = smoothstep(0.03, 0.14, min(diffuse, shadow));
    float halfLight = smoothstep(-0.32, -0.04, diffuse);
    vec3 radial = normalize(vWorldPosition);
    float skyFill = 0.5 + 0.5 * dot(n, radial);

    vec3 base = uColor * mix(vColor, vec3(dot(vColor, vec3(0.299, 0.587, 0.114)) * 1.25), uFlatten);
    #ifdef USE_SIGNMAP
      base *= texture2D(uSignMap, vSignUv).rgb;
    #endif
    #ifdef USE_ATLAS
      base *= atlas.rgb;
    #endif
    #ifdef USE_GROUNDPAINT
      base = coastalGround(base, vWorldPosition, radial, n);
    #endif
    vec2 phase = vec2(hatchField(vWorldPosition, HATCH_AXIS_A), hatchField(vWorldPosition, HATCH_AXIS_B)) - vHatchOrigin;
    vec2 fw = vec2(fwidth(phase.x), fwidth(phase.y));

    vec3 life = uAlwaysAlive > 0.5 ? vec3(1.0, 0.0, 0.0) : revivalDetail(vWorldPosition);
    float alive = max(life.x, uAlwaysAlive);

    // Clear 2-tone twilight moonlit cel shading:
    // Lit band = cool-cream moonlight; shadow band = luminous indigo-slate (#2e3d60), never muddy/black.
    vec3 shadowBase = mix(unCelShadow(base), base * 0.40 + uShadowTint * 0.30, 0.60);
    vec3 dark = shadowBase * mix(vec3(0.80, 0.87, 1.06), vec3(0.94, 1.00, 1.10), skyFill);
    // Subtle cool-moonlit key color on lit planes
    vec3 lit = base * mix(vec3(1.0), vec3(0.87, 0.91, 0.98), uDusk * 0.72);
    vec3 colored = mix(dark, lit, lightAmt) + base * (0.032 + 0.022 * skyFill);

    // Delicate moonlight rim edge on silhouettes facing the key light
    float m1 = smoothstep(0.0, 1.0, uMood);
    float m2 = smoothstep(1.0, 2.0, uMood);
    float m3 = smoothstep(2.0, 3.0, uMood);

    float fresnel = pow(1.0 - clamp(dot(n, viewDir), 0.0, 1.0), 3.0);
    float moonRim = fresnel * smoothstep(-0.15, 0.45, diffuse) * shadow * (0.12 + m2 * 0.05 + m3 * 0.04);
    vec3 rimCol = mix(vec3(0.64, 0.82, 0.92), vec3(0.95, 0.88, 0.72), m1 * 0.25 + m3 * 0.30);
    colored += rimCol * moonRim;

    // Twilight ambient harmony (velvety harbor twilight so warm amber pools pop cleanly!)
    colored *= mix(vec3(1.0), mix(vec3(0.70, 0.79, 1.02), vec3(0.85, 0.89, 0.95), lightAmt), uDusk * 0.72);
    colored *= mix(vec3(1.0), vec3(0.76, 0.84, 0.96), uNight * 0.42);

    // Subtle progressive atmosphere lift (preserves crisp deep-indigo vs warm-gold contrast, never muddy!)
    colored += base * vec3(0.055, 0.040, 0.015) * (lightAmt * m1 * 0.65);
    colored += base * vec3(0.018, 0.052, 0.062) * (skyFill * m2 * 0.55);

    // 12 dynamic warm amber local point-light pools (slot 0 = traveler's lantern, 1..11 = nearest lamps)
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
      // Creamy smooth cubic-ish falloff (zero hard outer spotlight ring on plaster walls)
      float atten = pow(u, 2.2);
      vec3 lDir = toP / max(dist, 1e-4);
      float wrap = clamp((dot(n, lDir) + 0.56) / 1.56, 0.0, 1.0);
      float celWarm = mix(wrap, smoothstep(0.05, 0.88, wrap), 0.18);
      warmPool += lc.rgb * (lc.w * atten * (0.36 + 0.64 * celWarm));
    }
    // Filmic shoulder preserves rich saturated amber-gold even when several pier lamps overlap
    float poolBoost = 1.0 + m1 * 0.14 + m2 * 0.08 + m3 * 0.10;
    vec3 pool = (warmPool * poolBoost) / (1.0 + warmPool * 0.88);
    float poolStrength = smoothstep(0.0, 0.78, length(pool));
    vec3 warmTint = pool * vec3(1.05, 0.92, 0.70);
    colored += (base * 0.76 + vec3(0.068, 0.040, 0.014)) * warmTint * 0.84;
    colored = mix(colored, colored * vec3(1.08, 0.99, 0.86), poolStrength * 0.34);

    // Stage 0 stagnant harbor gentle coastal mist (thins cleanly to zero as soon as clock awakens at mood 1)
    float mistWeight = (1.0 - m1) * (1.0 - uEmissive * 0.65);
    if (mistWeight > 0.005) {
      float camDist = length(cameraPosition - vWorldPosition);
      float mistAmt = smoothstep(16.0, 54.0, camDist) * 0.17 * mistWeight;
      vec3 mistCol = ${rgb(0x2d4860)};
      colored = mix(colored, mistCol, mistAmt);
    }

    // Soft highlight knee before emissives so sunlit sails & plaster stay painterly, never bleached white
    colored = colored / (1.0 + max(colored - 0.84, vec3(0.0)) * 0.72);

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
