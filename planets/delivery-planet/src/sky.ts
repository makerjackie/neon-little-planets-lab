import {
  BackSide, Color, Mesh, Quaternion, ShaderMaterial, SphereGeometry, Vector3,
} from 'three';
import { dir } from './chapter/data';
import { glslColor as rgb, noiseGlsl } from './art/glsl';
import { toonShared } from './art/toon';
import { sphereOrientation, sphereTangent } from './sphere';
import { CITY_PALETTE } from './world/palette';

/** Smoothly transported local-sky orientation frame around the spherical city planet. */
export class PlanetSkyOrientation {
  readonly rotation = new Quaternion();
  private readonly frame = new Quaternion();
  private readonly previousFrame = new Quaternion();
  private readonly offset = new Quaternion();
  private readonly correction = new Quaternion();
  private readonly target = new Quaternion();
  private readonly previousNormal = new Vector3();
  private initialized = false;

  reset(normal: Vector3, forward = sphereTangent(normal)): void {
    this.frame.copy(sphereOrientation(normal, forward));
    this.previousFrame.copy(this.frame);
    this.previousNormal.copy(normal).normalize();
    this.offset.setFromAxisAngle(new Vector3(0, 0, 1), Math.PI * 0.5);
    this.rotation.copy(this.frame).multiply(this.offset);
    this.initialized = true;
  }

  update(normal: Vector3, forward?: Vector3): Quaternion {
    if (!this.initialized) this.reset(normal, forward);
    const nextNormal = normal.clone().normalize();
    if (this.previousNormal.dot(nextNormal) < -1 + 1e-8) {
      this.reset(nextNormal, forward);
      return this.rotation;
    }
    this.correction.setFromUnitVectors(this.previousNormal, nextNormal);
    this.frame.premultiply(this.correction).normalize();
    this.correction.copy(this.frame).invert().multiply(this.previousFrame);
    this.target.copy(this.offset).premultiply(this.correction);
    this.offset.slerp(this.target, 0.9).normalize();
    this.rotation.copy(this.frame).multiply(this.offset).normalize();
    this.previousFrame.copy(this.frame);
    this.previousNormal.copy(nextNormal);
    return this.rotation;
  }

  basis(east: Vector3, up: Vector3, north: Vector3): void {
    east.set(1, 0, 0).applyQuaternion(this.frame);
    up.set(0, 1, 0).applyQuaternion(this.frame);
    north.set(0, 0, 1).applyQuaternion(this.frame);
  }
}

const vertexShader = /* glsl */ `
  varying vec3 vRay;
  varying vec4 vClip;
  varying vec2 vProjection;
  void main() {
    vec4 world = vec4(cameraPosition + position, 1.0);
    vRay = position;
    vProjection = vec2(1.0 / projectionMatrix[1][1], projectionMatrix[1][1] / projectionMatrix[0][0]);
    vClip = projectionMatrix * viewMatrix * world;
    gl_Position = vClip;
  }
`;

const fragmentShader = /* glsl */ `
  ${noiseGlsl}
  uniform float uTime, uTitle, uRushHour;
  uniform vec3 uUp, uEast, uNorth, uMoonDir;
  uniform vec3 uHorizon, uMid, uTop, uMoonDisc, uMoonGlow;
  varying vec3 vRay;
  varying vec4 vClip;
  varying vec2 vProjection;

  vec3 starfield(vec3 rd, float mask, float time) {
    vec3 acc = vec3(0.0);
    if (mask <= 0.005) return acc;

    // Tier 1: dense crisp pinprick indigo-night starfield
    vec3 sp1 = rd * 68.0;
    vec3 c1 = floor(sp1);
    float h1 = unHash13(c1);
    if (h1 > 0.926) {
      vec3 j1 = unHash33(c1 + 4.1) * 0.56 + 0.22;
      float d1 = length(fract(sp1) - j1);
      float tw1 = 0.62 + 0.38 * sin(time * (1.2 + h1 * 3.4) + h1 * 53.0);
      float s1 = (1.0 - smoothstep(0.028, 0.122 + (h1 - 0.926) * 1.4, d1)) * tw1;
      vec3 col1 = mix(${rgb(0xcde8f8)}, ${rgb(0xfff1cc)}, fract(h1 * 19.7));
      acc += col1 * s1 * 0.98;
    }

    // Tier 2: sparse bright twinkling stars with subtle diamond glints
    vec3 sp2 = rd * 27.0;
    vec3 c2 = floor(sp2);
    float h2 = unHash13(c2 + 19.3);
    if (h2 > 0.960) {
      vec3 j2 = unHash33(c2 + 11.7) * 0.52 + 0.24;
      float d2 = length(fract(sp2) - j2);
      float tw2 = 0.68 + 0.32 * sin(time * (1.0 + h2 * 2.6) + h2 * 71.0);
      float core = (1.0 - smoothstep(0.022, 0.085, d2)) * tw2;
      float halo = exp(-d2 * 16.0) * 0.36 * tw2;
      vec3 col2 = mix(${rgb(0xdff2ff)}, ${rgb(0xffe7ad)}, step(0.45, fract(h2 * 29.3)));
      acc += col2 * (core * 1.08 + halo);
    }
    return acc * mask;
  }

  /** Subtle warm floating night-city haze motes drifting lazily above the skyline (extra lush in rush hour!). */
  vec3 warmHazeMotes(vec3 rd, float el, float time, float rush) {
    float band = smoothstep(-0.38, -0.18, el) * (1.0 - smoothstep(0.02, 0.28, el));
    if (band <= 0.005) return vec3(0.0);
    vec2 horiz = vec2(dot(rd, uEast), dot(rd, uNorth));
    float ang = atan(horiz.y, horiz.x);
    vec2 uv = vec2(ang * 5.2 + time * 0.045, (el + 0.35) * 14.5 - time * 0.16);
    vec2 cell = floor(uv);
    float h = unHash12(cell + 13.7);
    if (h < mix(0.84, 0.72, rush)) return vec3(0.0);
    vec2 jitter = vec2(
      0.5 + 0.26 * sin(time * 0.7 + h * 31.0),
      0.5 + 0.24 * cos(time * 0.6 + h * 47.0)
    );
    float d = length(fract(uv) - jitter);
    float shimmer = 0.55 + 0.45 * sin(time * (1.8 + h * 2.2) + h * 61.0);
    float mote = exp(-d * d * 28.0) * shimmer * band;
    vec3 col = mix(${rgb(0xffb452)}, ${rgb(0xff7d58)}, fract(h * 17.3));
    return col * mote * (0.28 + 0.44 * rush);
  }

  /** Crisp luminous crescent moon matching concept-overview.jpg. */
  vec3 renderCrescent2D(vec2 delta, float rOuter, vec3 discCol, vec3 glowCol) {
    float d = length(delta);
    // Offset shadow bite upper-left so crescent opens cleanly toward upper-left like concept-overview.jpg
    vec2 cutCenter = vec2(-rOuter * 0.42, rOuter * 0.26);
    float dCut = length(delta - cutCenter);
    float outerMask = 1.0 - smoothstep(rOuter * 0.94, rOuter * 1.04, d);
    float cutMask = 1.0 - smoothstep(rOuter * 0.80, rOuter * 0.90, dCut);
    float crescent = clamp(outerMask * (1.0 - cutMask), 0.0, 1.0);
    float corona = exp(-d / (rOuter * 1.65)) * 0.36 + exp(-d / (rOuter * 4.2)) * 0.11;
    float earthshine = outerMask * 0.055;
    return glowCol * (corona + earthshine) + discCol * crescent * 1.32;
  }

  void main() {
    vec3 rd = normalize(vRay);
    vec3 result = vec3(0.0);
    float rush = clamp(uRushHour, 0.0, 1.0);

    // ============ Gameplay starry late-night city sky ============
    if (uTitle < 0.999) {
      float el = dot(rd, uUp);
      float t = smoothstep(-0.46, 0.44, el);
      vec3 sky = mix(uHorizon, uMid, smoothstep(0.0, 0.42, t));
      sky = mix(sky, uTop, smoothstep(0.35, 1.0, t));

      // Warm Chinese night-city horizon light-dome glow (amber/coral mist rising above neon signs)
      float cityGlow = exp(-pow((el + 0.34) * 4.8, 2.0));
      float cityHalo = exp(-pow((el + 0.24) * 2.9, 2.0));
      vec3 glowHue = mix(${rgb(0xffa64c)}, ${rgb(0xff7c48)}, rush * 0.45);
      sky += glowHue * cityGlow * (0.18 + 0.16 * rush);
      sky += mix(${rgb(0x3a6494)}, ${rgb(0x5e4a7e)}, rush * 0.35) * cityHalo * 0.18;

      // Soft indigo-milky galactic wisp across the zenith
      float milky = smoothstep(0.18, 0.72, unFbm3(rd * 2.8 + vec3(0.0, 0.4, 0.0)))
        * exp(-pow((dot(rd, normalize(uEast * 0.7 - uNorth * 0.7))) * 2.3, 2.0))
        * smoothstep(-0.15, 0.35, el);
      sky += ${rgb(0x4a73a8)} * milky * 0.20;

      // Subtle low night clouds near the curved city horizon
      float cloudBand = smoothstep(-0.42, -0.24, el) * (1.0 - smoothstep(-0.08, 0.10, el));
      float cloudAlpha = 0.0;
      if (cloudBand > 0.005) {
        vec2 horiz = vec2(dot(rd, uEast), dot(rd, uNorth));
        vec2 hDir = horiz / max(length(horiz), 1e-4);
        float drift = uTime * 0.007;
        float cd = cos(drift), sd = sin(drift);
        vec2 hRot = vec2(cd * hDir.x - sd * hDir.y, sd * hDir.x + cd * hDir.y);
        vec3 cp = vec3(hRot * 2.2, (el + 0.28) * 8.0);
        float cField = unFbm3(cp) * 0.65 + unFbm3(cp * vec3(2.1, 1.6, 1.8) + 4.9) * 0.35;
        float shape = smoothstep(0.58, 0.65, cField) * cloudBand;
        vec3 cloudCol = mix(${rgb(0x1f3052)}, ${rgb(0x395880)}, smoothstep(0.60, 0.72, cField));
        cloudCol += glowHue * (1.0 - smoothstep(0.58, 0.68, cField)) * (0.12 + 0.12 * rush);
        cloudAlpha = shape * 0.26;
        sky = mix(sky, cloudCol, cloudAlpha);
      }

      // Twinkling stars + drifting warm night haze motes
      float starMask = smoothstep(-0.34, 0.04, el) * (1.0 - cloudAlpha * 0.85);
      sky += starfield(rd, starMask, uTime);
      sky += warmHazeMotes(rd, el, uTime, rush);

      // Crisp 3D crescent moon perched high over the night-city skyline
      vec3 moonDir = normalize(uMoonDir);
      vec3 moonRight = normalize(cross(uUp, moonDir));
      if (length(moonRight) < 0.01) moonRight = normalize(cross(vec3(1.0, 0.0, 0.0), moonDir));
      vec3 moonUp = normalize(cross(moonDir, moonRight));
      float front = dot(rd, moonDir);
      if (front > 0.75) {
        vec2 mDelta = vec2(dot(rd, moonRight), dot(rd, moonUp));
        sky += renderCrescent2D(mDelta, 0.068, uMoonDisc, uMoonGlow) * smoothstep(-0.22, 0.04, el);
      }
      result = sky;
    }

    // ============ Title / Globe Overview starry night-city backdrop ============
    if (uTitle > 0.001) {
      vec2 ndc = vClip.xy / vClip.w;
      float aspect = vProjection.y;
      vec2 q = vec2(ndc.x * aspect, ndc.y);
      float r = length(q);

      // Deep starry indigo space with soft sapphire & warm amber city-planet rim halo
      vec3 col = mix(${rgb(0x28436b)}, ${rgb(0x152342)}, smoothstep(0.20, 0.86, r));
      col = mix(col, ${rgb(0x0c1428)}, smoothstep(0.66, 1.55, r));
      float nebula = smoothstep(0.32, 0.76, unFbm3(rd * 2.5 + vec3(1.3, 0.0, -0.7)))
        * exp(-pow((q.y * 0.72 - q.x * 0.42 + 0.12) * 1.45, 2.0));
      col += ${rgb(0x41689e)} * nebula * 0.26;
      col += ${rgb(0x4a86b4)} * exp(-pow((r - 0.56) * 2.6, 2.0)) * 0.22;
      col += ${rgb(0xffb556)} * exp(-pow((r - 0.46) * 3.4, 2.0)) * (0.10 + 0.10 * rush);

      // World-ray twinkling stars (parallax smoothly when dragging overview!)
      col += starfield(rd, 1.0, uTime) * 0.94;

      // Crisp bright crescent moon framed cleanly in upper-right sky like concept-overview.jpg
      vec2 moonAnchor = vec2(min(aspect * 0.62, 0.98), 0.50);
      col += renderCrescent2D(q - moonAnchor, 0.115, uMoonDisc, uMoonGlow);

      result = mix(result, col, uTitle);
    }

    gl_FragColor = vec4(result, 1.0);
  }
`;

export interface PlanetSky {
  mesh: Mesh;
  reset(normal: Vector3, forward: Vector3): void;
  setHour(value: number): void;
  setDusk(amount: number): void;
  update(time: number, normal?: Vector3, forward?: Vector3): void;
}

/** Deep starry indigo twilight sky dome with crisp crescent moon, twinkling stars,
 * warm late-night Chinese city horizon glow & floating haze motes. */
export function createSky(): PlanetSky {
  const material = new ShaderMaterial({
    name: 'CityNightSky',
    userData: { noOutline: true },
    uniforms: {
      uTime: { value: 0 },
      uTitle: { value: 1 },
      uRushHour: toonShared.uRushHour,
      uUp: { value: new Vector3(0, 1, 0) },
      uEast: { value: new Vector3(1, 0, 0) },
      uNorth: { value: new Vector3(0, 0, 1) },
      uMoonDir: { value: dir(26, 36) },
      uHorizon: { value: new Color(CITY_PALETTE.skyHorizon) },
      uMid: { value: new Color(CITY_PALETTE.skyMid) },
      uTop: { value: new Color(CITY_PALETTE.skyZenith) },
      uMoonDisc: { value: new Color(CITY_PALETTE.moonDisc) },
      uMoonGlow: { value: new Color(CITY_PALETTE.moonGlow) },
    },
    vertexShader,
    fragmentShader,
    side: BackSide,
    depthWrite: false,
  });

  const mesh = new Mesh(new SphereGeometry(148, 36, 28), material);
  mesh.name = 'HarborSky';
  mesh.renderOrder = 1000;
  mesh.userData.noOutline = true;
  mesh.userData.ignoreDepthPrepass = true;
  mesh.frustumCulled = false;

  const orientation = new PlanetSkyOrientation();
  const east = new Vector3();
  const up = new Vector3();
  const north = new Vector3();
  const localMoon = new Vector3();
  let title = 1;
  let lastTime = 0;

  return {
    mesh,
    reset(normal: Vector3, forward: Vector3) {
      orientation.reset(normal, forward);
    },
    setHour() {
      material.uniforms.uHorizon.value.set(CITY_PALETTE.skyHorizon);
      material.uniforms.uMid.value.set(CITY_PALETTE.skyMid);
      material.uniforms.uTop.value.set(CITY_PALETTE.skyZenith);
    },
    setDusk(amount: number) {
      toonShared.uDusk.value = Math.min(1, Math.max(0, amount));
    },
    update(time: number, normal?: Vector3, forward?: Vector3) {
      const dt = Math.min(0.1, Math.max(0, time - lastTime));
      lastTime = time;
      material.uniforms.uTime.value = time;

      const targetTitle = normal ? 0 : 1;
      title += (targetTitle - title) * (1 - Math.exp(-dt * 3.5));
      if (Math.abs(title - targetTitle) < 0.002) title = targetTitle;
      material.uniforms.uTitle.value = title;

      if (normal) {
        orientation.update(normal, forward);
        orientation.basis(east, up, north);
        material.uniforms.uUp.value.copy(normal).normalize();
        material.uniforms.uEast.value.copy(east);
        material.uniforms.uNorth.value.copy(north);
        localMoon.copy(normal).multiplyScalar(0.38)
          .addScaledVector(east, 0.56)
          .addScaledVector(north, 0.73)
          .normalize();
        material.uniforms.uMoonDir.value.copy(localMoon);
      }
    },
  };
}

export const createPlanetSky = createSky;
