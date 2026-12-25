import { Color, DoubleSide, ShaderMaterial, UniformsLib, UniformsUtils, Vector2, Vector3, Vector4, type Side } from 'three';
import { dir, PLANET_RADIUS, SEA_RADIUS } from '../chapter/data';
import type { PointLightSpec } from '../contracts';
import { C, CITY_PALETTE } from '../world/palette';
import { glslColor as rgb } from './glsl';
import { revivalGlsl, revivalUniforms } from './revival';
import { GPU_SKIN_DECLARATIONS, GPU_SKIN_POSITION } from './gpu-skin';
import { shadowFragmentDeclarations, shadowVertexDeclarations, shadowVertexPosition } from '../shadow-glsl';

/** Shared art-direction constants (sRGB hex) for 《深夜外卖模拟小星球 · 袋鼠快送》. */
export const PALETTE = {
  ink: CITY_PALETTE.ink,
  paper: CITY_PALETTE.paper,
  shadowTint: CITY_PALETTE.shadowTint,
  grass: CITY_PALETTE.grassMid,
  grassLight: CITY_PALETTE.grassLight,
  sand: C.sand,
  path: CITY_PALETTE.asphaltLight,
  rock: CITY_PALETTE.stone,
  water: CITY_PALETTE.waterShallow,
  roofTerracotta: CITY_PALETTE.roofRust,
  roofTeal: CITY_PALETTE.cbdGlass,
  roofMustard: CITY_PALETTE.riderYellow,
  wallCream: CITY_PALETTE.wallCream,
  wallPink: CITY_PALETTE.wallPeach,
  wallBlue: CITY_PALETTE.wallTileBlue,
  wood: CITY_PALETTE.wood,
  leaf: CITY_PALETTE.grassMid,
  leafLight: CITY_PALETTE.grassLight,
  blossom: CITY_PALETTE.neonAmber,
  lantern: CITY_PALETTE.neonAmber,
} as const;

export const MAX_POINT_LIGHTS = 16;

const HEADLIGHT_COLOR = new Color('#ffe094');
const HEADLIGHT_RADIUS = 6.4;
const HEADLIGHT_INTENSITY = 1.5;

/** Shared lighting & atmosphere uniforms referenced by every toon, sky & water material. */
export const toonShared = {
  uLightPosition: { value: new Vector3(-28, 44, 34) },
  uShadowTint: { value: new Color(CITY_PALETTE.shadowTint) },
  uPaper: { value: new Color(CITY_PALETTE.paper) },
  uFringe: { value: new Color('#ffca52') },
  /** 0 daylight .. 1 deep twilight; tuned for vivid late-night Chinese city contrast. */
  uDusk: { value: 0.78 },
  /** 0..1 subtle nocturnal indigo shift. */
  uNight: { value: 0.14 },
  /** 0..1 midnight rush-hour warmth & neon surge (`world.setRushHour`). */
  uRushHour: { value: 0 },
  /** Rider chest position for foliage near-fade dithering. */
  uFocus: { value: new Vector3(0, 1e4, 0) },
  /** 16 nearest dynamic streetlamp & neon bounce point lights: xyz = world pos, w = radius. */
  uPointPos: { value: Array.from({ length: MAX_POINT_LIGHTS }, () => new Vector4(0, 0, 0, 0)) },
  /** 16 nearest dynamic point light colors: rgb = linear color, w = intensity. */
  uPointCol: { value: Array.from({ length: MAX_POINT_LIGHTS }, () => new Vector4(0, 0, 0, 0)) },
};

const topLights: (PointLightSpec | null)[] = new Array(MAX_POINT_LIGHTS - 1).fill(null);
const topDistSq: number[] = new Array(MAX_POINT_LIGHTS - 1).fill(Infinity);

/** Sync up to 16 dynamic point lights into `toonShared`.
 * Slot 0 is reserved for the rider's scooter headlight pool (`headlightPos`),
 * and slots 1..15 select the 15 closest active city streetlamps & neon lights around `focus`. */
export function syncPointLights(
  lights: readonly PointLightSpec[],
  focus: Vector3,
  headlightPos?: Vector3 | null,
): void {
  const posArr = toonShared.uPointPos.value;
  const colArr = toonShared.uPointCol.value;

  if (headlightPos) {
    posArr[0].set(headlightPos.x, headlightPos.y, headlightPos.z, HEADLIGHT_RADIUS);
    colArr[0].set(HEADLIGHT_COLOR.r, HEADLIGHT_COLOR.g, HEADLIGHT_COLOR.b, HEADLIGHT_INTENSITY);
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
      world.xyz += (side * sin(phase) + cross(up, side) * cos(phase * 0.8)) * aSway * 0.05;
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
  uniform float uRushHour;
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

    // Zero-lawn Chinese night-city urban ground: warm granite/concrete plaza tiles,
    // crisp stone embankments near the cove & damp late-night asphalt sheen.
    vec3 cityGround(vec3 base, vec3 gp, vec3 radial, vec3 n, out float dampSheen) {
      float seaR = uFarm.x;
      float alt = length(gp) - seaR;
      float upSlope = clamp(dot(n, radial), 0.0, 1.0);

      float macro = unNoise3(gp * 0.38 + 2.3);
      float blockNoise = unNoise3(gp * 1.15 + 6.7);
      float speck = unNoise3(gp * 5.6 + 1.9);

      // Urban granite / warm concrete plaza paving (ZERO green grass voids!)
      float aboveShore = smoothstep(0.15, 0.42, alt);
      vec3 graniteLight = ${rgb(0x747986)};
      vec3 graniteMid = ${rgb(0x636978)};
      vec3 graniteWarm = ${rgb(0x797574)};
      vec3 urbanBase = mix(graniteMid, graniteLight, smoothstep(0.28, 0.76, macro));
      urbanBase = mix(urbanBase, graniteWarm, smoothstep(0.45, 0.82, blockNoise) * 0.34);

      // Crisp triplanar-like spherical paving slab grid so courtyards & alleys read human-scale
      vec3 absR = abs(radial);
      vec2 tileUV = absR.y > 0.62
        ? gp.xz
        : (absR.x > absR.z ? gp.yz : gp.xy);
      vec2 slabF = fract(tileUV * 1.15);
      vec2 slabId = floor(tileUV * 1.15);
      float tileJitter = unHash12(slabId) * 0.075 - 0.037;
      float edgeDist = min(min(slabF.x, 1.0 - slabF.x), min(slabF.y, 1.0 - slabF.y));
      float mortar = 1.0 - smoothstep(0.018, 0.055, edgeDist);
      urbanBase *= (1.0 + tileJitter) * (1.0 - mortar * 0.13);
      urbanBase *= 0.96 + 0.08 * speck;
      base = mix(base, urbanBase, aboveShore);

      // Dressed slate retaining bank along coastal slopes
      float steep = smoothstep(0.90, 0.68, upSlope) * smoothstep(0.04, 0.28, alt);
      if (steep > 0.005) {
        float rockMottle = unNoise3(gp * 2.4 + vec3(3.1, 8.7, 1.4)) * 0.65 + speck * 0.35;
        vec3 slateDark = ${rgb(0x434b5c)};
        vec3 slateMid = ${rgb(0x687081)};
        base = mix(base, mix(slateDark, slateMid, rockMottle), steep * 0.76);
      }

      // Damp warm coastal sand & stone rim along the turquoise cove waterline
      float wetBand = (1.0 - smoothstep(-0.08, 0.26, alt)) * smoothstep(-0.34, -0.02, alt);
      base *= mix(vec3(1.0), vec3(0.84, 0.88, 0.91) * (0.93 + 0.12 * speck), wetBand * 0.62);

      // Subtle warm plaza ambiance around the 6 bustling districts
      float townFactor = 0.0;
      for (int i = 0; i < ${MAX_TOWNS}; i++) {
        vec4 t = uTowns[i];
        if (t.w > 1.5) continue;
        float d = dot(radial, t.xyz);
        townFactor = max(townFactor, smoothstep(uTownOut[i], t.w, d));
      }
      base = mix(base, base * vec3(1.06, 1.03, 0.99), townFactor * 0.26);

      // Crisp premultiplied asphalt ring road, sidewalks & tiled plaza paint compositing
      vec4 paint = textureCube(uGroundPaint, radial);
      float asphaltGrain = 0.955 + 0.09 * speck;
      base = base * (1.0 - paint.a) + paint.rgb * asphaltGrain;

      // Subtle damp late-night sheen stronger on dark asphalt lanes & wet shoreline
      float isDarkAsphalt = (1.0 - smoothstep(0.10, 0.28, unLuma(paint.rgb))) * paint.a;
      float puddleNoise = smoothstep(0.38, 0.78, unNoise3(gp * 1.65 + 4.2));
      dampSheen = clamp(aboveShore * 0.18 + isDarkAsphalt * (0.48 + 0.38 * puddleNoise) + wetBand * 0.55, 0.0, 1.0);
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
    float lightAmt = smoothstep(0.02, 0.13, min(diffuse, shadow));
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
    float dampSheen = 0.0;
    #ifdef USE_GROUNDPAINT
      base = cityGround(base, vWorldPosition, radial, n, dampSheen);
    #endif
    vec2 phase = vec2(hatchField(vWorldPosition, HATCH_AXIS_A), hatchField(vWorldPosition, HATCH_AXIS_B)) - vHatchOrigin;
    vec2 fw = vec2(fwidth(phase.x), fwidth(phase.y));

    vec3 life = uAlwaysAlive > 0.5 ? vec3(1.0, 0.0, 0.0) : revivalDetail(vWorldPosition);
    float alive = max(life.x, uAlwaysAlive);

    // Crisp comic night-city cel shading: luminous indigo shadows (#3e4d7a) + crisp cool-moonlit planes
    vec3 shadowBase = mix(unCelShadow(base), base * 0.45 + uShadowTint * 0.27, 0.54);
    vec3 dark = shadowBase * mix(vec3(0.84, 0.90, 1.08), vec3(0.96, 1.01, 1.12), skyFill);
    vec3 lit = base * mix(vec3(1.0), vec3(0.91, 0.94, 1.00), uDusk * 0.62);
    vec3 colored = mix(dark, lit, lightAmt) + base * (0.048 + 0.030 * skyFill);

    // Crisp moonlight rim + subtle damp night-asphalt sky gloss on street lanes
    float fresnel = pow(1.0 - clamp(dot(n, viewDir), 0.0, 1.0), 3.0);
    float moonRim = fresnel * smoothstep(-0.15, 0.45, diffuse) * shadow * 0.14;
    colored += vec3(0.68, 0.84, 0.96) * moonRim;
    if (dampSheen > 0.01) {
      vec3 halfMoon = normalize(toLight + viewDir);
      float roadGlint = pow(max(dot(n, halfMoon), 0.0), 16.0) * shadow * 0.14;
      colored += vec3(0.45, 0.64, 0.86) * (fresnel * 0.16 + roadGlint) * dampSheen;
    }

    // Cohesive starry night-city contrast so warm sodium lamps, neon signs & yellow rider POP!
    colored *= mix(vec3(1.0), mix(vec3(0.75, 0.83, 1.04), vec3(0.89, 0.92, 0.98), lightAmt), uDusk * 0.64);
    colored *= mix(vec3(1.0), vec3(0.83, 0.89, 0.98), uNight * 0.34);

    // 16 dynamic sodium streetlamp, neon signboard & scooter headlight bounce pools + wet road specular
    float rushBoost = 1.0 + uRushHour * 0.24;
    vec3 bouncePool = vec3(0.0);
    vec3 wetSpec = vec3(0.0);
    for (int i = 0; i < ${MAX_POINT_LIGHTS}; i++) {
      vec4 lp = uPointPos[i];
      float rad = lp.w;
      if (rad <= 0.001) continue;
      vec3 toP = lp.xyz - vWorldPosition;
      float dist = length(toP);
      if (dist >= rad) continue;
      vec4 lc = uPointCol[i];
      float u = clamp(1.0 - dist / rad, 0.0, 1.0);
      float atten = pow(u, 2.0);
      vec3 lDir = toP / max(dist, 1e-4);
      float wrap = clamp((dot(n, lDir) + 0.58) / 1.58, 0.0, 1.0);
      float celLight = mix(wrap, smoothstep(0.05, 0.88, wrap), 0.16);
      float str = lc.w * rushBoost * atten;
      bouncePool += lc.rgb * (str * (0.38 + 0.62 * celLight));
      if (dampSheen > 0.05) {
        vec3 halfP = normalize(lDir + viewDir);
        float pSpec = pow(max(dot(n, halfP), 0.0), 18.0);
        wetSpec += lc.rgb * (str * pSpec * dampSheen * 0.42);
      }
    }
    vec3 pool = bouncePool / (1.0 + bouncePool * 0.80);
    float poolStrength = smoothstep(0.0, 0.82, length(pool));
    colored += (base * 0.80 + vec3(0.068, 0.054, 0.038)) * pool * 0.94 + wetSpec;
    colored = mix(colored, colored * vec3(1.06, 1.02, 0.95), poolStrength * 0.28);
    colored = colored / (1.0 + max(colored - 0.90, vec3(0.0)) * 0.66);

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
