import {
  BackSide, Color, DoubleSide, Group, Mesh, Quaternion, RingGeometry, ShaderMaterial, SphereGeometry, Vector3,
} from 'three';
import { dir } from './chapter/data';
import { sphereOrientation, sphereTangent } from './sphere';
import { revivalUniforms } from './art/revival';
import { toonShared } from './art/toon';
import { glslColor as rgb, noiseGlsl } from './art/glsl';
import { overlayBlending } from './art/blend';
import { INK_PALETTE } from './world/palette';

/** Colossal pale-ink full moon direction in gameplay sky:
 * - From Courtyard (`lat 0, lon 0`) & mid-districts, crowns majestically behind the Summit Moon-Viewing Pavilion.
 * - At the Summit Open Moon-Viewing Terrace (`lat 42, lon 6`), aligns directly behind all 5 cats along the
 *   unobstructed `finaleCamPos -> finaleLookAt` axis so the colossal full moon fills the sky behind them! */
const SUMMIT_DIR = dir(42, 6);
const SUMMIT_NORTH = sphereTangent(SUMMIT_DIR, new Vector3(0, 1, 0));
const SUMMIT_WEST = new Vector3().crossVectors(SUMMIT_DIR, SUMMIT_NORTH).normalize();

export const MOON_GAME_DIR = dir(78, 6);
const MOON_SUMMIT_VISTA_DIR = SUMMIT_NORTH.clone()
  .multiplyScalar(0.972)
  .addScaledVector(SUMMIT_DIR, 0.215)
  .addScaledVector(SUMMIT_WEST, 0.065)
  .normalize();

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
  uniform float uGlobalLife, uTime, uDusk, uTitle, uNight, uFinale;
  uniform vec3 uUp, uEast, uNorth, uMoonDir, uPaper;
  uniform vec3 uHorizon, uMid, uTop, uMoonDisc, uMoonWash, uMistWash;
  varying vec3 vRay;
  varying vec4 vClip;
  varying vec2 vProjection;

  // Painterly colossal luminous pale-ink full moon with delicate sumi-e lunar maria & calligraphic rim
  vec3 compositeInkMoon(vec3 sky, float dist, float radius, vec2 localUv, float finale) {
    // Soft luminous Xuan-paper halo around the full moon
    float aura = exp(-pow(dist / (radius * 1.48), 2.0));
    vec3 auraCol = mix(vec3(0.995, 0.98, 0.93), vec3(1.0, 0.945, 0.85), finale * 0.55);
    sky = mix(sky, auraCol, aura * (0.54 + finale * 0.24));

    float rimSoft = radius * 0.022;
    float disc = 1.0 - smoothstep(radius - rimSoft, radius + rimSoft * 0.45, dist);
    if (disc > 0.001) {
      vec2 p = localUv / max(radius, 1e-4);
      float r2 = length(p);
      // Multi-scale sumi-e ink-wash lunar craters (faithful to concept-overview.png!)
      float m1 = unFbm2(p * 2.2 + vec2(1.4, 2.7));
      float m2 = unFbm2(p * 5.0 - vec2(2.1, 0.8));
      float m3 = unNoise2(p * 10.5 + vec2(4.1, -1.6));
      float maria = smoothstep(0.36, 0.75, m1 * 0.58 + m2 * 0.30 + m3 * 0.12);
      float limb = smoothstep(0.56, 1.0, r2);
      vec3 brightMoon = vec3(0.995, 0.988, 0.962);
      vec3 mariaWash = ${rgb(0xbcb6a6)};
      vec3 moonCol = mix(brightMoon, mariaWash, maria * 0.70 + limb * 0.22);
      // Delicate hand-drawn pale-ink lunar contour rim
      float edgeRing = exp(-pow((r2 - 0.986) / 0.020, 2.0));
      moonCol = mix(moonCol, ${rgb(0x8a8f92)}, edgeRing * 0.56);
      // Warm ceremonial radiance during finale
      moonCol += vec3(0.045, 0.036, 0.016) * (1.0 - limb * 0.48) * (0.28 + finale * 0.95);
      sky = mix(sky, moonCol, disc * 0.98);
    }
    return sky;
  }

  void main() {
    vec3 rd = normalize(vRay);
    vec3 result = uHorizon;

    // ============ Gameplay Aged Rice-Paper Ink-Wash Sky ============
    if (uTitle < 0.999) {
      float el = dot(rd, uUp);
      // Warm aged Xuan-paper vertical gradient so the luminous white-ink moon & clouds POP!
      float t = smoothstep(-0.42, 0.58, el);
      vec3 sky = mix(uHorizon, uMid, smoothstep(0.0, 0.44, t));
      sky = mix(sky, uTop, smoothstep(0.36, 1.0, t));

      // Delicate Xuan-paper fiber texture
      float paperFiber = unFbm3(rd * 7.5) * 0.6 + unNoise3(rd * 22.0) * 0.4;
      sky *= 0.965 + 0.05 * paperFiber;

      // Colossal luminous pale-ink Full Moon towering behind the Moon-Viewing Terrace
      vec3 mRef = abs(uMoonDir.y) < 0.92 ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0);
      vec3 mRight = normalize(cross(mRef, uMoonDir));
      vec3 mUp = normalize(cross(uMoonDir, mRight));
      float moonAng = acos(clamp(dot(rd, uMoonDir), -1.0, 1.0));
      vec2 moonLocal = vec2(dot(rd, mRight), dot(rd, mUp));
      float moonRadius = mix(0.265, 0.255, uFinale);
      sky = compositeInkMoon(sky, moonAng, moonRadius, moonLocal, uFinale);

      // Distant misty sumi-e mountain ridge silhouettes & layered cloud banks (concept-gameplay.png!)
      vec2 horiz = vec2(dot(rd, uEast), dot(rd, uNorth));
      float hAng = atan(horiz.y, horiz.x);
      float ridgeA = -0.18 + 0.095 * sin(hAng * 3.0 + 0.7) + 0.045 * sin(hAng * 7.0 - 1.2) + 0.022 * cos(hAng * 13.0);
      float ridgeB = -0.24 + 0.075 * sin(hAng * 4.0 + 2.5) + 0.032 * cos(hAng * 9.0 + 0.4);
      float mtnFar = (1.0 - smoothstep(ridgeA - 0.012, ridgeA + 0.025, el)) * smoothstep(-0.48, -0.22, el);
      float mtnNear = (1.0 - smoothstep(ridgeB - 0.010, ridgeB + 0.020, el)) * smoothstep(-0.50, -0.26, el);
      sky = mix(sky, ${rgb(0xc3c6c6)}, mtnFar * 0.42 * (1.0 - smoothstep(0.0, moonRadius * 1.15, moonAng) * 0.55));
      sky = mix(sky, ${rgb(0xa9b0b6)}, mtnNear * 0.48);

      // Layered drifting sumi-e ink-wash cloud banks across horizon & upper sky
      float cloudBand = smoothstep(-0.46, -0.18, el) * (1.0 - smoothstep(0.18, 0.52, el));
      if (cloudBand > 0.005) {
        float hLen = max(length(horiz), 1e-4);
        vec2 hDir = horiz / hLen;
        float drift = uTime * 0.008;
        float cd = cos(drift), sd = sin(drift);
        vec2 hRot = vec2(cd * hDir.x - sd * hDir.y, sd * hDir.x + cd * hDir.y);

        // Lower misty ink-wash cloud bank
        vec3 cp1 = vec3(hRot * 2.15, (el + 0.18) * 5.8);
        vec3 cp2 = vec3(hRot * 4.4 - vec2(uTime * 0.014, 0.0), (el + 0.10) * 8.4);
        float c1 = unFbm3(cp1);
        float c2 = unFbm3(cp2 + 4.3);
        float puff = smoothstep(0.44, 0.68, c1 * 0.62 + c2 * 0.38) * cloudBand;

        // Upper curly ink-cloud wisps (concept-gameplay.png top right!)
        float highBand = smoothstep(0.08, 0.24, el) * (1.0 - smoothstep(0.32, 0.52, el));
        float hc = unFbm3(vec3(hRot * 3.1 + vec2(1.8, -0.7), el * 9.0 + uTime * 0.012));
        float highPuff = smoothstep(0.54, 0.74, hc) * highBand * 0.58;

        float topEdge = smoothstep(-0.20, 0.18, el) * 0.55 + c2 * 0.45;
        vec3 inkCloud = mix(${rgb(0x9ea8b0)}, ${rgb(0xf6f2e6)}, clamp(topEdge, 0.0, 1.0));
        inkCloud = mix(inkCloud, ${rgb(0xfcf3e4)}, exp(-moonAng * 2.4) * (0.36 + uFinale * 0.35));
        sky = mix(sky, inkCloud, clamp(puff * 0.68 + highPuff * 0.52, 0.0, 0.78));
      }

      // Soft lower atmospheric mist cradling the curved roofscape horizon
      float lowMist = exp(-pow((el + 0.36) * 4.6, 2.0));
      sky = mix(sky, ${rgb(0xf4eee0)}, lowMist * 0.52);

      result = sky;
    }

    // ============ Overview / Title Rice-Paper Scroll Backdrop ============
    if (uTitle > 0.001) {
      vec2 ndc = vClip.xy / vClip.w;
      float aspect = vProjection.y;
      vec2 q = vec2(ndc.x * aspect, ndc.y);
      float r = length(q);

      // Aged Xuan-paper hanging scroll ground (slightly richer parchment contrast so the colossal moon shines!)
      vec3 col = mix(${rgb(0xe6decc)}, ${rgb(0xd4cbb8)}, smoothstep(0.18, 1.05, r));
      col = mix(col, ${rgb(0xc4baa7)}, smoothstep(0.75, 1.65, r));

      float scrollGrain = unFbm2(q * 3.8 + vec2(0.0, 1.2)) * 0.6 + unNoise2(q * 11.0) * 0.4;
      col *= 0.965 + 0.045 * scrollGrain;

      // Colossal pale-ink full moon towering HUGE directly behind the Summit Moon-Viewing Pavilion!
      vec2 moonCenter = vec2(0.02, 0.48);
      vec2 moonDelta = q - moonCenter;
      col = compositeInkMoon(col, length(moonDelta), 1.06, moonDelta, uFinale);

      // Subtle distant sumi-e mountain peaks peeking out of the scroll mist on left & right margins
      float mtnH = -0.28 + 0.16 * sin(q.x * 2.4 + 0.8) + 0.08 * cos(q.x * 5.2 - 0.6);
      float mtnMask = (1.0 - smoothstep(mtnH - 0.02, mtnH + 0.06, q.y)) * smoothstep(0.55, 1.05, abs(q.x));
      col = mix(col, ${rgb(0xb8bdbd)}, mtnMask * 0.42);

      // Multi-layered painterly sumi-e cloud banks cradling the floating ink planet (concept-overview.png!)
      vec2 cq = q * vec2(1.25, 2.15) + vec2(uTime * 0.012, 0.18);
      float cloudField = unFbm2(cq) * 0.60 + unFbm2(cq * 2.3 - vec2(uTime * 0.009, 3.7)) * 0.40;
      float mistZone = smoothstep(0.72, -0.45, q.y) * smoothstep(0.18, 0.72, r);
      float cloudAlpha = smoothstep(0.42, 0.68, cloudField) * mistZone * 0.64;
      vec3 cloudCol = mix(${rgb(0xaab3b8)}, ${rgb(0xf8f4e8)}, smoothstep(0.44, 0.72, cloudField));
      col = mix(col, cloudCol, cloudAlpha);

      result = mix(result, col, uTitle);
    }

    gl_FragColor = vec4(result, 1.0);
  }
`;

function createBrushOrbitRing(
  innerR: number,
  outerR: number,
  rot: [number, number, number],
  phaseOffset: number,
  baseOpacity: number,
  tintHex: string,
): { mesh: Mesh; material: ShaderMaterial } {
  const material = new ShaderMaterial({
    name: 'InkBrushOrbit',
    side: DoubleSide,
    userData: { noOutline: true, castShadow: false },
    uniforms: {
      uTime: { value: 0 },
      uAmount: { value: 1 },
      uFinale: { value: 0 },
      uPhase: { value: phaseOffset },
      uOpacity: { value: baseOpacity },
      uColor: { value: new Color(tintHex) },
      uVermilion: { value: new Color(INK_PALETTE.vermilion) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vPlane;
      void main() {
        vPlane = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uAmount, uFinale, uPhase, uOpacity;
      uniform vec3 uColor, uVermilion;
      varying vec2 vPlane;
      void main() {
        float angle = atan(vPlane.y, vPlane.x);
        float stroke = smoothstep(-0.35, 0.78, sin(angle + uPhase + uTime * 0.035));
        float dryBreak = 0.72 + 0.28 * sin(angle * 7.0 - uPhase * 2.0);
        vec3 col = mix(uColor, uVermilion, uFinale * 0.35 * smoothstep(0.4, 1.0, stroke));
        float alpha = uOpacity * stroke * dryBreak * uAmount;
        if (alpha < 0.002) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.65));
      }
    `,
  });
  overlayBlending(material, false);
  const mesh = new Mesh(new RingGeometry(innerR, outerR, 160, 1), material);
  mesh.name = 'InkBrushOrbit';
  mesh.rotation.set(rot[0], rot[1], rot[2]);
  mesh.renderOrder = 3;
  mesh.userData.noOutline = true;
  mesh.userData.ignoreDepthPrepass = true;
  mesh.frustumCulled = false;
  return { mesh, material };
}

/** Warm aged rice-paper sky dome (`#efe8d6` -> `#d2c9b4`), layered sumi-e mountain-mist cloud banks,
 * colossal luminous pale-ink full moon towering behind the Moon-Viewing Terrace, and delicate brush rings. */
export function createSky() {
  const material = new ShaderMaterial({
    name: 'InkWashSky',
    userData: { noOutline: true, castShadow: false },
    uniforms: {
      uGlobalLife: revivalUniforms.uGlobalLife,
      uTime: { value: 0 },
      uDusk: toonShared.uDusk,
      uNight: toonShared.uNight,
      uTitle: { value: 1 },
      uFinale: { value: 0 },
      uUp: { value: new Vector3(0, 1, 0) },
      uEast: { value: new Vector3(1, 0, 0) },
      uNorth: { value: new Vector3(0, 0, 1) },
      uMoonDir: { value: MOON_GAME_DIR.clone() },
      uPaper: toonShared.uPaper,
      uHorizon: { value: new Color('#efe8d6') },
      uMid: { value: new Color('#e1d8c3') },
      uTop: { value: new Color('#cfc6b2') },
      uMoonDisc: { value: new Color(INK_PALETTE.moonDisc) },
      uMoonWash: { value: new Color(INK_PALETTE.moonWash) },
      uMistWash: { value: new Color(INK_PALETTE.mistWash) },
    },
    vertexShader,
    fragmentShader,
    side: BackSide,
    depthWrite: false,
  });

  const mesh = new Mesh(new SphereGeometry(186, 40, 28), material);
  mesh.name = 'InkWashSky';
  mesh.renderOrder = 1000;
  mesh.userData.noOutline = true;
  mesh.userData.ignoreDepthPrepass = true;
  mesh.frustumCulled = false;

  const orbitGroup = new Group();
  orbitGroup.name = 'InkTitleOrbits';
  const arcs = [
    createBrushOrbitRing(22.2, 22.33, [0.18, -0.14, 0.08], 0.5, 0.22, '#7d858e'),
    createBrushOrbitRing(24.6, 24.69, [-0.15, 0.22, -0.12], 2.7, 0.16, '#999488'),
  ];
  for (const arc of arcs) orbitGroup.add(arc.mesh);
  mesh.add(orbitGroup);

  const orientation = new PlanetSkyOrientation();
  const east = new Vector3(), up = new Vector3(), north = new Vector3();
  const targetMoonDir = new Vector3();
  let title = 1;
  let lastTime = 0;
  let finaleTarget = 0;
  let finaleCurrent = 0;

  return {
    mesh,
    reset(normal: Vector3, forward: Vector3) {
      orientation.reset(normal, forward);
    },
    setHour(_value: number) {},
    setDusk(amount: number) {
      toonShared.uDusk.value = Math.min(1, Math.max(0, amount));
    },
    setFinale(level: number | boolean) {
      finaleTarget = typeof level === 'boolean' ? (level ? 1 : 0) : Math.min(1, Math.max(0, level));
    },
    update(time: number, normal?: Vector3, forward?: Vector3) {
      const dt = Math.min(0.1, Math.max(0, time - lastTime));
      lastTime = time;
      const uniforms = material.uniforms;
      uniforms.uTime.value = time;

      const targetTitle = normal ? 0 : 1;
      title += (targetTitle - title) * (1 - Math.exp(-dt * 3.2));
      if (Math.abs(title - targetTitle) < 0.002) title = targetTitle;
      uniforms.uTitle.value = title;

      finaleCurrent += (finaleTarget - finaleCurrent) * (1 - Math.exp(-dt * 1.6));
      if (Math.abs(finaleCurrent - finaleTarget) < 0.001) finaleCurrent = finaleTarget;
      uniforms.uFinale.value = finaleCurrent;

      const arcVis = Math.max(title, finaleCurrent * 0.16);
      orbitGroup.visible = arcVis > 0.005;
      for (const arc of arcs) {
        arc.material.uniforms.uAmount.value = arcVis;
        arc.material.uniforms.uTime.value = time;
        arc.material.uniforms.uFinale.value = finaleCurrent;
      }

      if (normal) {
        orientation.update(normal, forward);
        orientation.basis(east, up, north);
        uniforms.uUp.value.copy(normal).normalize();
        uniforms.uEast.value.copy(east);
        uniforms.uNorth.value.copy(north);

        // Smoothly glide the colossal moon into exact hero vista elevation right behind the
        // Moon-Viewing Terrace (`观月露台`) as Xiaomo approaches or triggers the 5-cat finale!
        const dSum = normal.dot(SUMMIT_DIR);
        const summitBlend = Math.min(1, Math.max(0, (dSum - 0.82) / 0.14));
        const s = summitBlend * summitBlend * (3 - 2 * summitBlend);
        targetMoonDir.copy(MOON_GAME_DIR).lerp(MOON_SUMMIT_VISTA_DIR, Math.max(s, finaleCurrent)).normalize();
        uniforms.uMoonDir.value.lerp(targetMoonDir, 1 - Math.exp(-dt * 4.8)).normalize();
      }
    },
  };
}

export const createPlanetSky = createSky;
