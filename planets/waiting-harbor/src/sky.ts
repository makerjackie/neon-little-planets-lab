import {
  BackSide, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, Group,
  InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, PlaneGeometry, Points, Quaternion,
  RingGeometry, ShaderMaterial, SphereGeometry, Vector3,
} from 'three';
import { sphereOrientation, sphereTangent } from './sphere';
import { revivalUniforms } from './art/revival';
import { toonShared } from './art/toon';
import { glslColor as rgb, noiseGlsl } from './art/glsl';
import { overlayBlending } from './art/blend';
import { createSkyBodies, MOON_GAME_DIR } from './art/sky-bodies';
import { HARBOR_PALETTE } from './world/palette';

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
    // Follow cameraPosition so the sky dome never clips at max overview zoom while mesh transform stays at (0,0,0)
    vec4 world = vec4(cameraPosition + position, 1.0);
    vRay = position;
    vProjection = vec2(1.0 / projectionMatrix[1][1], projectionMatrix[1][1] / projectionMatrix[0][0]);
    vClip = projectionMatrix * viewMatrix * world;
    gl_Position = vClip;
  }
`;

const fragmentShader = /* glsl */ `
  ${noiseGlsl}
  uniform float uGlobalLife, uTime, uDusk, uTitle, uNight, uFinale, uMood;
  uniform vec3 uUp, uEast, uNorth, uSunDir, uMoonDir, uPaper;
  uniform vec3 uHorizon, uMid, uTop;
  uniform float uSunVisible, uMoonVisible;
  varying vec3 vRay;
  varying vec4 vClip;
  varying vec2 vProjection;

  void main() {
    vec3 rd = normalize(vRay);
    vec3 result = vec3(0.0);

    // 3-step atmospheric progression weights (0 stagnant -> 1 clock -> 2 beacon -> 3 boat sailed)
    float m1 = smoothstep(0.0, 1.0, uMood);
    float m2 = smoothstep(1.0, 2.0, uMood);
    float m3 = smoothstep(2.0, 3.0, uMood);
    float mist0 = 1.0 - m1;

    // ============ gameplay twilight sky ============
    if (uTitle < 0.999) {
      float el = dot(rd, uUp);
      // Curved R=18 planet horizon sits around el ~ -0.44; map twilight gradient cleanly above it
      float t = smoothstep(-0.46, 0.42, el);
      vec3 horizonCol = mix(uHorizon * vec3(0.86, 0.91, 0.95), uHorizon, m1);
      horizonCol = mix(horizonCol, ${rgb(0x4a8296)}, m2 * 0.42);
      vec3 midCol = mix(uMid * vec3(0.92, 0.95, 0.99), uMid, m1);
      midCol = mix(midCol, ${rgb(0x284364)}, m2 * 0.35);
      vec3 topCol = mix(uTop, ${rgb(0x121b33)}, m3 * 0.45);

      vec3 sky = mix(horizonCol, midCol, smoothstep(0.0, 0.42, t));
      sky = mix(sky, topCol, smoothstep(0.36, 1.0, t));

      // Stage 0: calm coastal twilight mist veil right along horizon (thins cleanly at Mood 1)
      float hazeBand = exp(-pow((el + 0.35) * 3.9, 2.0));
      sky = mix(sky, ${rgb(0x36546a)}, hazeBand * mist0 * 0.24);

      // Stage 1 (clock_freed): rich honey-gold horizon bloom rises cleanly without washing out contrast
      float goldBand = exp(-pow((el + 0.35) * 6.0, 2.0));
      float sunBias = 0.46 + 0.54 * smoothstep(-0.35, 0.65, dot(rd, uSunDir));
      sky += ${rgb(0xe89e44)} * goldBand * sunBias * (m1 * 0.18 * (1.0 - m2 * 0.30) + m3 * 0.08);

      // Stage 2 (beacon_opened): luminous jewel-turquoise coastal glow intensifies under awakened beacon
      float mistBand = exp(-pow((el + 0.34) * 5.0, 2.0));
      sky += ${rgb(0x40a8b8)} * mistBand * (0.14 + m2 * 0.28 + (uFinale + m3) * 0.10);

      // Gentle atmospheric scatter behind the fixed ringed Ocean Moon (brightens warmly at Mood 2-3)
      float moonAngle = acos(clamp(dot(rd, uMoonDir), -1.0, 1.0));
      sky += ${rgb(0x74cfd8)} * exp(-moonAngle * 3.5) * uMoonVisible * (0.15 + m2 * 0.24 + (uFinale + m3) * 0.12);
      sky += ${rgb(0xf4d68c)} * exp(-moonAngle * 5.2) * uMoonVisible * (m2 * 0.11 + m3 * 0.14);

      // Stage 3 (boat_sailed): delicate luminous stardust / golden-teal aurora whisper across upper sky
      if (m3 > 0.01) {
        float ribbonBand = exp(-pow((el - 0.16 + sin(dot(rd, uEast) * 3.2 + uTime * 0.08) * 0.09) * 5.2, 2.0));
        float shimmer = 0.55 + 0.45 * unFbm3(rd * 3.4 + vec3(uTime * 0.02, -uTime * 0.015, 0.0));
        vec3 dustCol = mix(${rgb(0x63b8c8)}, ${rgb(0xf5cf82)}, smoothstep(-0.4, 0.6, dot(rd, uEast)));
        sky += dustCol * ribbonBand * shimmer * m3 * 0.14;
      }

      // Subtle flat-shaded horizontal twilight cloud wisps floating gently near the local horizon
      float cloudBand = smoothstep(-0.42, -0.26, el) * (1.0 - smoothstep(-0.08, 0.10, el));
      float cloudAlpha = 0.0;
      if (cloudBand > 0.005) {
        vec2 horiz = vec2(dot(rd, uEast), dot(rd, uNorth));
        vec2 hDir = horiz / max(length(horiz), 1e-4);
        float drift = uTime * 0.008;
        float cd = cos(drift), sd = sin(drift);
        vec2 hRot = vec2(cd * hDir.x - sd * hDir.y, sd * hDir.x + cd * hDir.y);
        vec3 cp = vec3(hRot * 2.15, (el + 0.30) * 8.2);
        float w1 = unFbm3(cp);
        float w2 = unFbm3(cp * vec3(2.1, 1.6, 1.8) + 5.7);
        float cField = w1 * 0.65 + w2 * 0.35;
        float shape = smoothstep(0.58, 0.64, cField) * cloudBand;
        float upperEdge = smoothstep(0.61, 0.70, cField + 0.06 * smoothstep(-0.28, 0.04, el));
        vec3 cloudBase = mix(${rgb(0x273e57)}, ${rgb(0x3f647c)}, upperEdge);
        // Warm amber-gold cloud lining as Mood 1+ opens the sky
        cloudBase += ${rgb(0xefb463)} * (1.0 - upperEdge) * m1 * 0.18;
        // Pale moonlit highlight on clouds near the moon
        cloudBase += ${rgb(0x88bfc9)} * exp(-moonAngle * 2.6) * (0.18 + m2 * 0.14);
        cloudAlpha = shape * mix(0.38, 0.28, m1);
        sky = mix(sky, cloudBase, cloudAlpha);
      }

      // Crisp two-tier twinkling warm & cool stars across the upper dome (brighten across Mood 0 -> 3)
      float starMask = smoothstep(-0.34, 0.06, el) * (1.0 - cloudAlpha * 0.85);
      if (starMask > 0.01) {
        float starBoost = 0.76 + m1 * 0.16 + m2 * 0.20 + max(uFinale, m3) * 0.52;
        // Tier 1: fine pinprick twilight starfield
        vec3 sp = rd * 62.0;
        vec3 cell = floor(sp);
        float h = unHash13(cell);
        float starThresh = mix(0.934, 0.912, m3);
        if (h > starThresh) {
          vec3 jitter = unHash33(cell + 4.1) * 0.58 + 0.21;
          float dist = length(fract(sp) - jitter);
          float twinkle = 0.62 + 0.38 * sin(uTime * (1.1 + h * 3.2) + h * 47.0);
          float star = (1.0 - smoothstep(0.035, 0.13 + (h - starThresh) * 1.9, dist)) * twinkle;
          vec3 starCol = mix(${rgb(0xcde8f6)}, ${rgb(0xfff4d4)}, fract(h * 19.3));
          sky = mix(sky, starCol * starBoost, clamp(star * starMask * 0.92, 0.0, 1.0));
        }

        // Tier 2: sparse brighter accent stars with warm/cool diamond glints
        vec3 sp2 = rd * 25.0;
        vec3 cell2 = floor(sp2);
        float h2 = unHash13(cell2 + 17.3);
        float accentThresh = mix(0.966, 0.950, m3);
        if (h2 > accentThresh) {
          vec3 jitter2 = unHash33(cell2 + 9.7) * 0.52 + 0.24;
          vec3 dv = fract(sp2) - jitter2;
          float d2 = length(dv);
          float twinkle2 = 0.7 + 0.3 * sin(uTime * (0.9 + h2 * 2.4) + h2 * 71.0);
          float core = (1.0 - smoothstep(0.025, 0.095, d2)) * twinkle2;
          float halo = exp(-d2 * 15.0) * 0.35 * twinkle2 * starBoost;
          vec3 starCol2 = mix(${rgb(0xdcf0fa)}, ${rgb(0xffecc0)}, step(0.42, fract(h2 * 31.7)));
          sky += starCol2 * (core * 0.95 + halo) * starMask * (0.88 + m3 * 0.35);
        }
      }
      result = sky;
    }

    // ============ overview / title twilight backdrop ============
    if (uTitle > 0.001) {
      vec2 ndc = vClip.xy / vClip.w;
      float aspect = vProjection.y;
      vec2 q = vec2(ndc.x * aspect, ndc.y);
      float r = length(q);
      // Deep twilight-indigo backdrop with soft coastal-teal & golden halo framing the planet
      vec3 col = mix(${rgb(0x366277)}, ${rgb(0x21314d)}, smoothstep(0.18, 0.88, r));
      col = mix(col, ${rgb(0x161e34)}, smoothstep(0.68, 1.55, r));
      col += ${rgb(0x4f99ad)} * exp(-pow((r - 0.56) * 2.35, 2.0)) * (0.24 + m2 * 0.14 + max(uFinale, m3) * 0.14);
      col += ${rgb(0xebb35e)} * exp(-pow((r - 0.48) * 3.1, 2.0)) * (m1 * 0.10 + m3 * 0.10);

      // Two-tier crisp twinkling warm & cool stars in world-ray space (so stars parallax when orbiting!)
      float starBoost = 0.85 + m1 * 0.12 + m2 * 0.16 + max(uFinale, m3) * 0.48;
      vec3 sp = rd * 58.0;
      vec3 cell = floor(sp);
      float h = unHash13(cell);
      if (h > mix(0.940, 0.922, m3)) {
        vec3 jitter = unHash33(cell + 3.7) * 0.56 + 0.22;
        float dist = length(fract(sp) - jitter);
        float twinkle = 0.62 + 0.38 * sin(uTime * (1.2 + h * 2.8) + h * 61.0);
        float star = (1.0 - smoothstep(0.035, 0.13, dist)) * twinkle;
        vec3 starCol = mix(${rgb(0xcde8f6)}, ${rgb(0xfff4d4)}, fract(h * 23.1));
        col += starCol * star * 0.88 * starBoost;
      }
      vec3 sp2 = rd * 24.0;
      vec3 cell2 = floor(sp2);
      float h2 = unHash13(cell2 + 31.1);
      if (h2 > mix(0.974, 0.960, m3)) {
        vec3 jitter2 = unHash33(cell2 + 12.3) * 0.52 + 0.24;
        float d2 = length(fract(sp2) - jitter2);
        float twinkle2 = 0.72 + 0.28 * sin(uTime * (1.0 + h2 * 2.0) + h2 * 83.0);
        float star2 = (1.0 - smoothstep(0.02, 0.09, d2) + exp(-d2 * 16.0) * 0.35) * twinkle2;
        vec3 starCol2 = mix(${rgb(0xdcf0fa)}, ${rgb(0xffecc0)}, step(0.45, fract(h2 * 17.9)));
        col += starCol2 * star2 * 0.85 * starBoost;
      }

      result = mix(result, col, uTitle);
    }
    gl_FragColor = vec4(result, 1.0);
  }
`;

function createOrbitalArc(
  innerR: number,
  outerR: number,
  rot: [number, number, number],
  phaseOffset: number,
  baseOpacity: number,
  tintHex: string,
): { mesh: Mesh; material: ShaderMaterial } {
  const material = new ShaderMaterial({
    name: 'HarborTitleOrbit',
    side: DoubleSide,
    userData: { noOutline: true },
    uniforms: {
      uTime: { value: 0 },
      uAmount: { value: 1 },
      uFinale: { value: 0 },
      uPhase: { value: phaseOffset },
      uOpacity: { value: baseOpacity },
      uColor: { value: new Color(tintHex) },
      uGold: { value: new Color('#f2d99d') },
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
      uniform vec3 uColor, uGold;
      varying vec2 vPlane;
      void main() {
        float angle = atan(vPlane.y, vPlane.x);
        // Graceful tapered partial-arc visibility matching concept-overview.jpg
        float arc1 = smoothstep(-0.25, 0.85, sin(angle * 1.0 + uPhase + uTime * 0.04));
        float arc2 = smoothstep(-0.15, 0.92, sin(angle * 2.0 - uPhase * 1.7 - uTime * 0.03));
        float ribbon = 0.22 + 0.56 * arc1 + 0.22 * arc2;
        // Delicate travelling starlight glint bead along the golden arc
        float beadPhase = fract((angle + uPhase * 2.0 + uTime * 0.065) / 6.2831853);
        float bead = exp(-pow((beadPhase - 0.5) * 42.0, 2.0)) * (0.55 + uFinale * 0.65);
        vec3 col = mix(uColor, uGold, 0.58 + 0.35 * arc1 + uFinale * 0.22);
        col += vec3(1.0, 0.94, 0.76) * bead * 0.7;
        float alpha = (uOpacity * ribbon + bead * 0.28) * uAmount * (1.0 + uFinale * 0.45);
        if (alpha < 0.002) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.9));
      }
    `,
  });
  overlayBlending(material);
  const mesh = new Mesh(new RingGeometry(innerR, outerR, 192, 1), material);
  mesh.name = 'HarborTitleOrbit';
  mesh.rotation.set(rot[0], rot[1], rot[2]);
  mesh.renderOrder = 3;
  mesh.userData.noOutline = true;
  mesh.userData.ignoreDepthPrepass = true;
  mesh.frustumCulled = false;
  return { mesh, material };
}

/** Deterministic PRNG for sky-lanterns & floating golden amber mood motes. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SKY_LANTERN_COUNT = 48;
const MOOD_MOTE_COUNT = 108;

/** Luminous floating Kongming sky-lanterns (`孔明灯 / 星灯`) & rising golden amber motes
 * driven by the 3-step atmospheric mood arc (motes bloom at Mood 1+, sky-lanterns fill the sky at Mood 3). */
function createAtmosphericLanternsAndMotes() {
  const rand = mulberry32(51907);
  const group = new Group();
  group.name = 'HarborSkyLanternsGroup';

  // ---- 1) Floating golden amber motes (brighten smoothly at Mood 1 -> 3) ----
  const moteBaseDir = new Float32Array(MOOD_MOTE_COUNT * 3);
  const moteTangA = new Float32Array(MOOD_MOTE_COUNT * 3);
  const moteTangB = new Float32Array(MOOD_MOTE_COUNT * 3);
  const moteParams = new Float32Array(MOOD_MOTE_COUNT * 4); // x=baseR, y=speed, z=phase, w=size
  const tmpN = new Vector3();
  const tmpA = new Vector3();
  const tmpB = new Vector3();
  const refY = new Vector3(0, 1, 0);
  const refX = new Vector3(1, 0, 0);

  for (let i = 0; i < MOOD_MOTE_COUNT; i++) {
    const z = rand() * 2 - 1;
    const phi = rand() * Math.PI * 2;
    const rxy = Math.sqrt(Math.max(0, 1 - z * z));
    tmpN.set(rxy * Math.cos(phi), z, rxy * Math.sin(phi)).normalize();
    tmpA.crossVectors(Math.abs(tmpN.y) < 0.9 ? refY : refX, tmpN).normalize();
    tmpB.crossVectors(tmpN, tmpA).normalize();

    moteBaseDir[i * 3] = tmpN.x;
    moteBaseDir[i * 3 + 1] = tmpN.y;
    moteBaseDir[i * 3 + 2] = tmpN.z;
    moteTangA[i * 3] = tmpA.x;
    moteTangA[i * 3 + 1] = tmpA.y;
    moteTangA[i * 3 + 2] = tmpA.z;
    moteTangB[i * 3] = tmpB.x;
    moteTangB[i * 3 + 1] = tmpB.y;
    moteTangB[i * 3 + 2] = tmpB.z;
    moteParams[i * 4] = 19.2 + rand() * 4.2;
    moteParams[i * 4 + 1] = 0.045 + rand() * 0.055;
    moteParams[i * 4 + 2] = rand() * Math.PI * 2;
    moteParams[i * 4 + 3] = 0.16 + rand() * 0.22;
  }

  const moteGeo = new BufferGeometry();
  moteGeo.setAttribute('position', new BufferAttribute(moteBaseDir, 3));
  moteGeo.setAttribute('aTangA', new BufferAttribute(moteTangA, 3));
  moteGeo.setAttribute('aTangB', new BufferAttribute(moteTangB, 3));
  moteGeo.setAttribute('aParams', new BufferAttribute(moteParams, 4));

  const moteMat = new ShaderMaterial({
    name: 'HarborMoodMotes',
    uniforms: {
      uTime: { value: 0 },
      uMood: toonShared.uMood,
      uPixelHeight: { value: 900 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aTangA;
      attribute vec3 aTangB;
      attribute vec4 aParams;
      uniform float uTime, uMood, uPixelHeight;
      varying float vAlpha;
      varying float vWarmth;
      void main() {
        float moteVis = smoothstep(0.12, 1.0, uMood);
        if (moteVis < 0.005) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          vAlpha = 0.0;
          vWarmth = 0.0;
          return;
        }
        float cycle = fract(aParams.z * 0.15915 + uTime * aParams.y);
        float alt = aParams.x + cycle * 4.8;
        float sway = aParams.z + uTime * 0.55;
        vec3 world = position * alt + (aTangA * sin(sway) + aTangB * cos(sway * 0.82)) * (0.65 + cycle * 0.9);
        vec4 mv = viewMatrix * vec4(world, 1.0);
        float env = smoothstep(0.0, 0.16, cycle) * (1.0 - smoothstep(0.74, 1.0, cycle));
        float twinkle = 0.58 + 0.42 * sin(uTime * 2.6 + aParams.z * 7.0);
        vAlpha = moteVis * env * twinkle * (0.68 + 0.32 * smoothstep(1.0, 3.0, uMood));
        vWarmth = fract(aParams.z * 11.3);
        float depth = max(-mv.z, 1.0);
        gl_PointSize = clamp(aParams.w * (uPixelHeight * 0.42) / depth, 2.5, 22.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying float vWarmth;
      void main() {
        if (vAlpha < 0.005) discard;
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float core = exp(-r * r * 10.0);
        float halo = exp(-r * r * 2.6) * 0.55;
        vec3 col = mix(vec3(1.0, 0.78, 0.36), vec3(1.0, 0.94, 0.72), clamp(core + vWarmth * 0.35, 0.0, 1.0));
        gl_FragColor = vec4(col * 1.35, clamp((core + halo) * vAlpha, 0.0, 0.95));
      }
    `,
  });
  overlayBlending(moteMat, true);
  const moteMesh = new Points(moteGeo, moteMat);
  moteMesh.name = 'HarborMoodMotes';
  moteMesh.renderOrder = 8;
  moteMesh.frustumCulled = false;
  moteMesh.userData.noOutline = true;
  moteMesh.userData.ignoreDepthPrepass = true;
  group.add(moteMesh);

  // ---- 2) Sculpted 3D Kongming Sky-Lanterns (`孔明灯 / 星灯`) drifting up around the sphere ----
  const lanternGeo = new CylinderGeometry(0.24, 0.15, 0.46, 6, 1, false);
  const lanternMat = new ShaderMaterial({
    name: 'HarborSkyLanternBody',
    uniforms: {
      uTime: { value: 0 },
      uAmount: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aLanternAlpha;
      attribute float aLanternSeed;
      varying float vHeight;
      varying float vAlpha;
      varying float vSeed;
      void main() {
        vHeight = clamp((position.y + 0.23) / 0.46, 0.0, 1.0);
        vAlpha = aLanternAlpha;
        vSeed = aLanternSeed;
        if (aLanternAlpha < 0.005) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying float vHeight;
      varying float vAlpha;
      varying float vSeed;
      void main() {
        if (vAlpha < 0.005) discard;
        // Authentic Kongming paper lantern gradient: blazing cream-gold candle base -> honey amber -> warm coral-ochre dome top
        float flicker = 0.90 + 0.10 * sin(uTime * (3.2 + vSeed * 2.4) + vSeed * 19.0);
        vec3 baseGlow = vec3(1.0, 0.96, 0.78);
        vec3 midAmber = vec3(1.0, 0.72, 0.30);
        vec3 topPaper = vec3(0.88, 0.44, 0.24);
        vec3 col = mix(baseGlow, midAmber, smoothstep(0.08, 0.55, vHeight));
        col = mix(col, topPaper, smoothstep(0.55, 1.0, vHeight));
        // Subtle paper lantern top rim band
        col *= 1.24 * flicker;
        gl_FragColor = vec4(col, clamp(vAlpha * 0.94, 0.0, 0.96));
      }
    `,
    side: DoubleSide,
  });
  overlayBlending(lanternMat, false);

  const lanternAlphaArr = new Float32Array(SKY_LANTERN_COUNT);
  const lanternSeedArr = new Float32Array(SKY_LANTERN_COUNT);
  const lanternAlphaAttr = new InstancedBufferAttribute(lanternAlphaArr, 1);
  const lanternSeedAttr = new InstancedBufferAttribute(lanternSeedArr, 1);
  lanternGeo.setAttribute('aLanternAlpha', lanternAlphaAttr);
  lanternGeo.setAttribute('aLanternSeed', lanternSeedAttr);

  const lanternMesh = new InstancedMesh(lanternGeo, lanternMat, SKY_LANTERN_COUNT);
  lanternMesh.name = 'HarborSkyLanterns';
  lanternMesh.renderOrder = 8;
  lanternMesh.frustumCulled = false;
  lanternMesh.userData.noOutline = true;
  lanternMesh.userData.ignoreDepthPrepass = true;
  group.add(lanternMesh);

  // Soft warm golden halos around each floating sky-lantern
  const haloGeo = new PlaneGeometry(2, 2);
  haloGeo.deleteAttribute('normal');
  const haloDataArr = new Float32Array(SKY_LANTERN_COUNT * 4);
  const haloAlphaArr = new Float32Array(SKY_LANTERN_COUNT);
  const haloDataAttr = new InstancedBufferAttribute(haloDataArr, 4);
  const haloAlphaAttr = new InstancedBufferAttribute(haloAlphaArr, 1);
  haloGeo.setAttribute('aHaloData', haloDataAttr);
  haloGeo.setAttribute('aHaloAlpha', haloAlphaAttr);

  const haloMat = new ShaderMaterial({
    name: 'HarborSkyLanternHalos',
    vertexShader: /* glsl */ `
      attribute vec4 aHaloData;
      attribute float aHaloAlpha;
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        if (aHaloAlpha < 0.005 || aHaloData.w <= 0.001) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          vUv = vec2(0.0);
          vAlpha = 0.0;
          return;
        }
        vUv = position.xy;
        vAlpha = aHaloAlpha;
        vec4 center = modelViewMatrix * vec4(aHaloData.xyz, 1.0);
        center.xy += position.xy * aHaloData.w;
        center.z += 0.16;
        gl_Position = projectionMatrix * center;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        if (vAlpha < 0.005) discard;
        float r = length(vUv);
        if (r >= 1.0) discard;
        float soft = pow(smoothstep(1.0, 0.0, r), 2.15);
        float core = smoothstep(0.50, 0.0, r);
        vec3 col = mix(vec3(1.0, 0.64, 0.24), vec3(1.0, 0.94, 0.72), core);
        gl_FragColor = vec4(col * 1.25, (soft * 0.44 + core * core * 0.22) * vAlpha);
      }
    `,
  });
  overlayBlending(haloMat, true);
  const haloMesh = new InstancedMesh(haloGeo, haloMat, SKY_LANTERN_COUNT);
  haloMesh.name = 'HarborSkyLanternHalos';
  haloMesh.renderOrder = 7;
  haloMesh.frustumCulled = false;
  haloMesh.userData.noOutline = true;
  haloMesh.userData.ignoreDepthPrepass = true;
  group.add(haloMesh);

  interface SkyLanternSlot {
    normal: Vector3;
    tangA: Vector3;
    tangB: Vector3;
    phase: number;
    riseRate: number;
    scale: number;
    swayAmp: number;
    seed: number;
    herald: boolean;
  }

  // Distribute lanterns evenly around the sphere using a Fibonacci spiral + gentle jitter,
  // with extra early herald lanterns visible right over the harbor cove & town sky!
  const slots: SkyLanternSlot[] = [];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < SKY_LANTERN_COUNT; i++) {
    const y = 1 - ((i + 0.5) / SKY_LANTERN_COUNT) * 1.85;
    const rad = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i + (rand() - 0.5) * 0.35;
    const normal = new Vector3(Math.cos(theta) * rad, y, Math.sin(theta) * rad).normalize();
    const tangA = new Vector3().crossVectors(Math.abs(normal.y) < 0.9 ? refY : refX, normal).normalize();
    const tangB = new Vector3().crossVectors(normal, tangA).normalize();
    const seed = rand();
    lanternSeedArr[i] = seed;
    slots.push({
      normal,
      tangA,
      tangB,
      phase: rand(),
      riseRate: 0.024 + rand() * 0.022,
      scale: 0.78 + rand() * 0.55,
      swayAmp: 0.55 + rand() * 0.95,
      seed,
      herald: i % 6 === 0,
    });
  }
  lanternSeedAttr.needsUpdate = true;

  const identity = new Matrix4().identity();
  const zeroMat = new Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < SKY_LANTERN_COUNT; i++) {
    lanternMesh.setMatrixAt(i, zeroMat);
    haloMesh.setMatrixAt(i, identity);
  }
  lanternMesh.instanceMatrix.needsUpdate = true;
  haloMesh.instanceMatrix.needsUpdate = true;

  const pos = new Vector3();
  const upVec = new Vector3();
  const rightVec = new Vector3();
  const fwdVec = new Vector3();
  const mat4 = new Matrix4();

  const update = (time: number, mood: number) => {
    moteMat.uniforms.uTime.value = time;
    if (typeof window !== 'undefined') {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      moteMat.uniforms.uPixelHeight.value = Math.max(480, window.innerHeight * dpr);
    }

    lanternMat.uniforms.uTime.value = time;
    const heraldVis = Math.max(0, Math.min(1, (mood - 1.35) / 0.65));
    const fullVis = Math.max(0, Math.min(1, (mood - 2.05) / 0.85));
    const anyLanterns = heraldVis > 0.005 || fullVis > 0.005;
    lanternMesh.visible = anyLanterns;
    haloMesh.visible = anyLanterns;
    if (!anyLanterns) return;

    for (let i = 0; i < SKY_LANTERN_COUNT; i++) {
      const s = slots[i];
      const vis = s.herald ? Math.max(heraldVis * 0.72, fullVis) : fullVis;
      if (vis < 0.005) {
        lanternMesh.setMatrixAt(i, zeroMat);
        lanternAlphaArr[i] = 0;
        haloAlphaArr[i] = 0;
        continue;
      }

      const cycle = (s.phase + time * s.riseRate) % 1;
      const alt = 19.35 + cycle * 9.8;
      const swayPhase = time * (0.42 + s.seed * 0.25) + s.phase * Math.PI * 2;
      const ox = Math.sin(swayPhase) * s.swayAmp * (0.5 + cycle * 0.8);
      const oy = Math.cos(swayPhase * 0.85 + 1.1) * s.swayAmp * (0.5 + cycle * 0.8);

      pos.copy(s.normal).multiplyScalar(alt)
        .addScaledVector(s.tangA, ox)
        .addScaledVector(s.tangB, oy);

      const env = Math.min(1, cycle / 0.14) * Math.min(1, (1 - cycle) / 0.22);
      const alpha = vis * env;
      const sc = s.scale * (0.85 + 0.25 * Math.sin(cycle * Math.PI));

      upVec.copy(pos).normalize();
      rightVec.crossVectors(Math.abs(upVec.y) < 0.9 ? refY : refX, upVec).normalize();
      fwdVec.crossVectors(upVec, rightVec).normalize();

      mat4.makeBasis(
        rightVec.multiplyScalar(sc),
        upVec.multiplyScalar(sc),
        fwdVec.multiplyScalar(sc),
      );
      mat4.setPosition(pos);
      lanternMesh.setMatrixAt(i, mat4);
      lanternAlphaArr[i] = alpha;

      const flicker = 0.88 + 0.12 * Math.sin(time * 3.1 + s.seed * 17.0);
      haloDataArr[i * 4] = pos.x;
      haloDataArr[i * 4 + 1] = pos.y;
      haloDataArr[i * 4 + 2] = pos.z;
      haloDataArr[i * 4 + 3] = 1.18 * sc * (0.94 + 0.06 * flicker);
      haloAlphaArr[i] = alpha * 0.82 * flicker;
    }

    lanternMesh.instanceMatrix.needsUpdate = true;
    lanternAlphaAttr.needsUpdate = true;
    haloDataAttr.needsUpdate = true;
    haloAlphaAttr.needsUpdate = true;
  };

  return { group, update };
}

/** Deep twilight starry harbor sky dome, fixed-world Ringed Ocean Moon, delicate golden
 * orbital arcs, floating horizon clouds, distant amber Star-Lantern, and 3-step atmospheric
 * mood progression (golden horizon bloom, turquoise beacon glow & floating Kongming sky-lanterns). */
export function createPlanetSky() {
  const material = new ShaderMaterial({
    name: 'HarborSky',
    userData: { noOutline: true },
    uniforms: {
      uGlobalLife: revivalUniforms.uGlobalLife,
      uTime: { value: 0 },
      uDusk: toonShared.uDusk,
      uNight: toonShared.uNight,
      uMood: toonShared.uMood,
      uTitle: { value: 1 },
      uFinale: { value: 0 },
      uUp: { value: new Vector3(0, 1, 0) },
      uEast: { value: new Vector3(1, 0, 0) },
      uNorth: { value: new Vector3(0, 0, 1) },
      uSunDir: { value: new Vector3(-0.4, 0.65, 0.5).normalize() },
      uMoonDir: { value: MOON_GAME_DIR.clone() },
      uPaper: toonShared.uPaper,
      uHorizon: { value: new Color(HARBOR_PALETTE.skyHorizon) },
      uMid: { value: new Color(HARBOR_PALETTE.skyMid) },
      uTop: { value: new Color(HARBOR_PALETTE.skyZenith) },
      uSunVisible: { value: 0 },
      uMoonVisible: { value: 1 },
    },
    vertexShader,
    fragmentShader,
    side: BackSide,
    depthWrite: false,
  });
  const mesh = new Mesh(new SphereGeometry(145, 36, 28), material);
  mesh.name = 'HarborSky';
  mesh.renderOrder = 1000;
  mesh.userData.noOutline = true;
  mesh.userData.ignoreDepthPrepass = true;
  mesh.frustumCulled = false;

  // Three delicate golden concentric orbital arcs framing the planet like concept-overview.jpg
  const orbitGroup = new Group();
  orbitGroup.name = 'HarborTitleOrbits';
  const arcs = [
    createOrbitalArc(21.45, 21.53, [0.16, -0.14, 0.08], 0.4, 0.34, '#e5cc94'),
    createOrbitalArc(23.55, 23.62, [-0.14, 0.22, -0.12], 2.3, 0.26, '#d9c598'),
    createOrbitalArc(25.70, 25.77, [0.34, 0.10, 0.22], 4.2, 0.19, '#9eb7c9'),
  ];
  for (const arc of arcs) orbitGroup.add(arc.mesh);
  mesh.add(orbitGroup);

  const atmosphereLanterns = createAtmosphericLanternsAndMotes();
  mesh.add(atmosphereLanterns.group);

  const orientation = new PlanetSkyOrientation();
  const east = new Vector3(), up = new Vector3(), north = new Vector3(), sun = new Vector3();
  let title = 1, lastTime = 0;
  let finaleTarget = 0, finaleCurrent = 0;
  let moodTarget = 0, moodCurrent = 0;

  const bodies = createSkyBodies();
  mesh.add(bodies.mesh);

  const setHour = (_value: number) => {
    material.uniforms.uHorizon.value.set(HARBOR_PALETTE.skyHorizon);
    material.uniforms.uMid.value.set(HARBOR_PALETTE.skyMid);
    material.uniforms.uTop.value.set(HARBOR_PALETTE.skyZenith);
    material.uniforms.uMoonVisible.value = 1;
    material.uniforms.uSunVisible.value = 0;
  };
  setHour(19.5);

  return {
    mesh,
    reset(normal: Vector3, forward: Vector3) { orientation.reset(normal, forward); },
    setHour,
    setDusk(amount: number) { toonShared.uDusk.value = Math.min(1, Math.max(0, amount)); },
    setFinale(level: number) { finaleTarget = Math.min(1, Math.max(0, level)); },
    setMood(level: number, instant = false) {
      moodTarget = Math.min(3, Math.max(0, level));
      if (instant) {
        moodCurrent = moodTarget;
        toonShared.uMood.value = moodCurrent;
      }
    },
    getMood(): number {
      return moodCurrent;
    },
    update(time: number, normal?: Vector3, forward?: Vector3) {
      const dt = Math.min(0.1, Math.max(0, time - lastTime));
      lastTime = time;
      const uniforms = material.uniforms;
      uniforms.uTime.value = time;

      title += ((normal ? 0 : 1) - title) * (1 - Math.exp(-dt * 3));
      if (Math.abs(title - (normal ? 0 : 1)) < 0.002) title = normal ? 0 : 1;
      uniforms.uTitle.value = title;

      finaleCurrent += (finaleTarget - finaleCurrent) * (1 - Math.exp(-dt * 1.4));
      if (Math.abs(finaleCurrent - finaleTarget) < 0.001) finaleCurrent = finaleTarget;
      uniforms.uFinale.value = finaleCurrent;

      moodCurrent += (moodTarget - moodCurrent) * (1 - Math.exp(-dt * 1.45));
      if (Math.abs(moodCurrent - moodTarget) < 0.002) moodCurrent = moodTarget;
      toonShared.uMood.value = moodCurrent;

      const m2 = Math.max(0, Math.min(1, moodCurrent - 1));
      const m3 = Math.max(0, Math.min(1, moodCurrent - 2));

      // Golden orbital arcs shine in title/overview and shimmer softly as beacon & finale awaken
      const arcVis = Math.max(title, m2 * 0.14 + m3 * 0.14 + finaleCurrent * 0.18);
      orbitGroup.visible = arcVis > 0.005;
      for (const arc of arcs) {
        arc.material.uniforms.uAmount.value = arcVis;
        arc.material.uniforms.uTime.value = time;
        arc.material.uniforms.uFinale.value = Math.max(finaleCurrent, m2 * 0.45 + m3 * 0.55);
      }

      if (normal) {
        orientation.update(normal, forward);
        orientation.basis(east, up, north);
        uniforms.uUp.value.copy(normal).normalize();
        uniforms.uEast.value.copy(east);
        uniforms.uNorth.value.copy(north);
        sun.copy(toonShared.uLightPosition.value).addScaledVector(normal, -12).normalize();
        uniforms.uSunDir.value.copy(sun);
        bodies.setSun(sun);
      }

      bodies.setFinale(Math.max(finaleCurrent, m2 * 0.46 + m3 * 0.54));
      bodies.update(time, 1 - title, title);
      atmosphereLanterns.update(time, moodCurrent);
    },
  };
}
