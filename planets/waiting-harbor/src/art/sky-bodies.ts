import {
  BufferAttribute, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Vector3, type Camera,
} from 'three';
import { overlayBlending } from './blend';
import { glslColor as rgb, noiseGlsl } from './glsl';
import { revivalUniforms } from './revival';
import { toonShared } from './toon';

/** Fixed world-space sky directions for gameplay (NEVER camera-mounted!).
 * Verified against the authored harbor pier spawn (`lat -2.5, lon -7.5` looking across the
 * sailboat toward the headland lighthouse) so the giant pale-teal ringed Ocean Moon hangs
 * cleanly in the open twilight sky beside the sailboat mast & lighthouse. */
export const MOON_GAME_DIR = new Vector3(-0.955, 0.085, -0.284).normalize();
export const STAR_LANTERN_GAME_DIR = new Vector3(-0.88, -0.36, -0.31).normalize();

/** Fixed 3D world-space positions for Title / Overview mode (true 3D parallax, NEVER camera-mounted!).
 * Framed cleanly in open sky around the planet at distance 68 (`dir(10, -8)`), matching `concept-overview.jpg`. */
export const MOON_TITLE_POS = new Vector3(-25.5, 16.0, -5.0);
export const STAR_LANTERN_TITLE_POS = new Vector3(28.5, 18.0, -4.0);

/** Stylized flat-shaded twilight cloud wisps floating around the planet perimeter in overview (`concept-overview.jpg`). */
const OVERVIEW_CLOUDS: readonly { pos: [number, number, number]; radius: number; seed: number; speed: number }[] = [
  { pos: [-7.0, 22.8, -2.5], radius: 3.3, seed: 1.3, speed: 0.016 },   // upper-center wispy cloud
  { pos: [21.6, 8.8, -3.0], radius: 3.1, seed: 2.7, speed: 0.013 },    // upper-right cloud
  { pos: [-22.6, -2.8, -2.5], radius: 3.4, seed: 4.1, speed: 0.014 },  // left coastal cloud
  { pos: [-19.4, -13.6, -2.5], radius: 3.8, seed: 5.8, speed: 0.012 }, // lower-left sweeping cloud
  { pos: [18.4, -14.8, -3.0], radius: 3.2, seed: 7.2, speed: 0.015 },  // lower-right cloud
];

// Kinds: 0 = ringed ocean moon, 1 = distant amber star-lantern, 2 = stylized overview cloud wisp
// Modes: 0 = fixed world sky direction (anchored at distance from camera), 1 = fixed 3D world position
const BODY_COUNT = 2 + 2 + OVERVIEW_CLOUDS.length;

const vertexShader = /* glsl */ `
  attribute vec3 aAnchor;
  attribute vec3 aTx;
  attribute vec3 aTy;
  attribute vec4 aInfo; // x = size/radius, y = kind (0 moon, 1 lantern, 2 cloud), z = alpha, w = mode (0 dir-sky, 1 world-pos)
  attribute vec2 aExtra; // x = distance (mode 0) or seed (mode 1), y = bob/orbit seed
  uniform float uTime;
  varying vec2 vUv;
  varying float vKind;
  varying float vAlpha;
  varying float vSeed;
  varying float vMode;

  void main() {
    vKind = aInfo.y;
    vAlpha = aInfo.z;
    vMode = aInfo.w;
    vSeed = aExtra.y;
    float pad = aInfo.y < 0.5 ? 2.15 : (aInfo.y < 1.5 ? 1.85 : 1.35);
    vUv = position.xy * pad;

    if (aInfo.z < 0.004) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }

    vec3 world;
    if (aInfo.w < 0.5) {
      // Fixed world sky direction (moves with infinity, NEVER camera-mounted)
      float dist = aExtra.x;
      float size = aInfo.x * pad;
      vec3 dir = normalize(aAnchor);
      vec3 offset = (aTx * position.x + aTy * position.y) * size;
      // Subtle gentle vertical float on the distant star-lantern
      if (aInfo.y > 0.5 && aInfo.y < 1.5) {
        offset += aTy * (sin(uTime * 0.75 + aExtra.y) * aInfo.x * 0.12);
      }
      world = cameraPosition + (dir + offset) * dist;
    } else {
      // Fixed 3D world-space position around the planet; quad billboards cleanly toward camera
      vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
      vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
      vec3 center = aAnchor;
      if (aInfo.y > 0.5 && aInfo.y < 1.5) {
        center.y += sin(uTime * 0.8 + aExtra.y) * 0.24;
      } else if (aInfo.y > 1.5) {
        center.y += sin(uTime * 0.35 + aExtra.y * 2.1) * 0.16;
      }
      float size = aInfo.x * pad;
      world = center + (camRight * position.x + camUp * position.y) * size;
    }
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  ${noiseGlsl}
  uniform float uGlobalLife, uTime, uFinale;
  uniform vec3 uPaper;
  varying vec2 vUv;
  varying float vKind;
  varying float vAlpha;
  varying float vSeed;
  varying float vMode;

  vec4 ringedOceanMoon(vec2 uv, float aa) {
    float r = length(uv);
    float disc = 1.0 - smoothstep(1.0 - aa * 1.4, 1.0 + aa * 1.4, r);

    // Pale luminous cyan-teal atmospheric glow halo (brightens gently during finale)
    float haloBoost = 1.0 + uFinale * 0.38;
    float edgeFade = smoothstep(2.12, 1.55, r);
    float halo = (exp(-r * r * 1.35) * 0.26 + exp(-max(r - 0.92, 0.0) * 3.8) * 0.14) * haloBoost * edgeFade;

    // Painterly ocean-moon disc (#dcf4f2) with organic teal-slate maria & craters (#8ebec4)
    vec2 p = uv;
    float warp = unFbm2(p * 2.4 + vec2(3.1, 1.7)) * 0.22;
    vec2 pw = p + vec2(warp, -warp * 0.7);

    float mare = 0.0;
    mare += (1.0 - smoothstep(0.18, 0.44, length(pw - vec2(-0.26, 0.22)))) * 0.52;
    mare += (1.0 - smoothstep(0.16, 0.40, length(pw - vec2(0.28, -0.10)))) * 0.48;
    mare += (1.0 - smoothstep(0.14, 0.34, length(pw - vec2(0.05, 0.38)))) * 0.38;
    mare += (1.0 - smoothstep(0.15, 0.38, length(pw - vec2(-0.14, -0.34)))) * 0.42;
    mare += (1.0 - smoothstep(0.10, 0.24, length(pw - vec2(0.36, 0.28)))) * 0.30;
    float fineCraters = smoothstep(0.46, 0.76, unFbm2(p * 5.8 + vec2(9.2, 4.4))) * 0.34;
    float craterAmt = clamp(mare + fineCraters, 0.0, 0.82);

    vec3 moonHighlight = ${rgb(0xeafaf8)};
    vec3 moonDisc = ${rgb(0xdcf4f2)};
    vec3 moonCrater = ${rgb(0x8ebec4)};
    vec3 moonDeep = ${rgb(0x6fa3ac)};

    // Soft spherical shading across the pale-teal moon
    float zSphere = sqrt(max(1.0 - clamp(r * r, 0.0, 1.0), 0.0));
    vec3 nSphere = normalize(vec3(p, zSphere));
    float limb = smoothstep(-0.1, 0.88, dot(nSphere, normalize(vec3(-0.32, 0.42, 0.85))));
    vec3 moonCol = mix(moonDisc, moonCrater, craterAmt);
    moonCol = mix(moonCol, moonDeep, smoothstep(0.55, 0.85, craterAmt) * 0.45);
    moonCol = mix(moonCol * vec3(0.84, 0.92, 0.96), moonHighlight, limb * 0.35);
    // Subtle luminous crescent rim along upper-left moon edge
    float edgeGlow = pow(1.0 - zSphere, 2.4) * smoothstep(-0.2, 0.7, dot(normalize(p + 1e-4), normalize(vec2(-0.4, 0.65))));
    moonCol += ${rgb(0xf2fcfb)} * edgeGlow * (0.28 + uFinale * 0.16);

    // Delicate golden-cream tilted orbital ring around the moon (like concept-gameplay.jpg)
    float tilt = -0.25;
    float cs = cos(tilt), sn = sin(tilt);
    vec2 q = vec2(cs * uv.x + sn * uv.y, -sn * uv.x + cs * uv.y);
    float tiltSquash = 0.245;
    vec2 qe = vec2(q.x, q.y / tiltSquash);
    float rr = length(qe);
    // Thin crisp primary golden-cream band + whisper inner hairline
    float ringW = max(aa * 1.65, 0.014);
    float mainRing = 1.0 - smoothstep(ringW * 0.35, ringW * 2.1, abs(rr - 1.56));
    float innerRing = (1.0 - smoothstep(ringW * 0.3, ringW * 1.6, abs(rr - 1.44))) * 0.38;
    float ringAlpha = clamp(mainRing * 0.84 + innerRing, 0.0, 1.0);
    // Subtle shimmer along the golden ring
    float ringAngle = atan(qe.y, qe.x);
    float shimmer = 0.82 + 0.18 * sin(ringAngle * 3.0 + uTime * 0.6);
    ringAlpha *= shimmer * (0.88 + uFinale * 0.22);
    // Faint moon shadow across the rear-right of the back ring
    float backMask = step(0.0, q.y);
    float frontMask = 1.0 - backMask;
    float backShadow = mix(1.0, 0.55, smoothstep(0.4, 1.2, q.x) * (1.0 - smoothstep(0.8, 1.6, r)));
    vec3 ringCol = mix(${rgb(0xdff4f2)}, ${rgb(0xf3dfaa)}, 0.62);

    vec3 outCol = ${rgb(0x9bd7dc)} * halo;
    float outA = halo;
    // Back half of ring behind moon
    float br = ringAlpha * backMask * backShadow;
    outCol = mix(outCol, ringCol, br);
    outA = max(outA, br);
    // Moon disc
    outCol = mix(outCol, moonCol, disc);
    outA = max(outA, disc);
    // Front half of ring crossing cleanly in front of the moon
    float fr = ringAlpha * frontMask;
    outCol = mix(outCol, ringCol, fr);
    outA = max(outA, fr);
    return vec4(outCol, clamp(outA, 0.0, 1.0));
  }

  vec4 distantStarLantern(vec2 uv, float aa) {
    float r = length(uv);
    float breath = 0.88 + 0.12 * sin(uTime * 2.3 + vSeed * 5.0) + uFinale * 0.45;

    // Warm outer golden halo
    float edgeFade = smoothstep(1.82, 1.25, r);
    float glow = (exp(-r * r * 2.2) * 0.52 + exp(-r * 3.4) * 0.35) * breath * edgeFade;
    // Delicate 4-point star cross gleam
    float starX = exp(-abs(uv.y) * 26.0) * exp(-abs(uv.x) * 3.2);
    float starY = exp(-abs(uv.x) * 26.0) * exp(-abs(uv.y) * 3.2);
    float starSpark = (starX + starY) * (0.34 + uFinale * 0.42) * edgeFade;

    // Sculpted tiny lantern body (slightly tapered glowing amber chamber + dark brass cap & base)
    vec2 lp = uv * vec2(1.45, 1.12);
    float bodyW = mix(0.32, 0.44, smoothstep(-0.42, 0.35, lp.y));
    float insideX = 1.0 - smoothstep(bodyW - aa * 2.0, bodyW + aa * 2.0, abs(lp.x));
    float insideY = smoothstep(-0.46 - aa * 2.0, -0.46 + aa * 2.0, lp.y)
      * (1.0 - smoothstep(0.34 - aa * 2.0, 0.34 + aa * 2.0, lp.y));
    float glass = insideX * insideY;

    // Tiny pointed lantern cap above glass
    float capW = max(0.0, 0.52 * (1.0 - (lp.y - 0.32) * 2.4));
    float cap = (1.0 - smoothstep(capW - aa * 2.0, capW + aa * 2.0, abs(lp.x)))
      * smoothstep(0.30, 0.34, lp.y) * (1.0 - smoothstep(0.72, 0.76, lp.y));
    // Tiny base lip
    float base = (1.0 - smoothstep(0.36 - aa * 2.0, 0.36 + aa * 2.0, abs(lp.x)))
      * smoothstep(-0.56, -0.52, lp.y) * (1.0 - smoothstep(-0.44, -0.40, lp.y));

    vec3 coreCol = mix(${rgb(0xffb648)}, ${rgb(0xfff1b8)}, clamp(1.0 - length(lp) * 1.6, 0.0, 1.0));
    vec3 haloCol = ${rgb(0xffa93e)};
    vec3 capCol = ${rgb(0x3a2d24)};

    vec3 col = haloCol * glow + ${rgb(0xffe9a6)} * starSpark;
    float a = clamp(glow + starSpark * 0.8, 0.0, 1.0);
    col = mix(col, coreCol * (1.15 + uFinale * 0.3), glass);
    a = max(a, glass);
    float frame = clamp(cap + base, 0.0, 1.0);
    col = mix(col, capCol, frame * 0.85);
    a = max(a, frame * 0.85);
    return vec4(col, clamp(a, 0.0, 1.0));
  }

  vec4 overviewCloudWisp(vec2 uv, float aa) {
    // Flat-shaded storybook layered gouache cloud silhouette like concept-overview.jpg
    vec2 p = uv * vec2(1.0, 2.35);
    float wobble = (unNoise2(p * 2.4 + vec2(vSeed * 4.3, uTime * 0.05)) - 0.5) * 0.24;
    float d = 10.0;
    d = min(d, length((p - vec2(-0.52, -0.08)) / vec2(0.55, 0.32)) - 0.95);
    d = min(d, length((p - vec2(0.02, 0.12)) / vec2(0.64, 0.44)) - 0.95);
    d = min(d, length((p - vec2(0.54, -0.06)) / vec2(0.48, 0.30)) - 0.95);
    d = min(d, length((p - vec2(-0.20, -0.22)) / vec2(0.75, 0.26)) - 0.95);
    d += wobble;
    float shape = 1.0 - smoothstep(-aa * 2.5, aa * 2.5, d);
    // Subtle flat cel-rim on upper cloud edge facing the moonlight
    float topRim = smoothstep(-0.08, 0.32, p.y - wobble * 0.4);
    vec3 col = mix(${rgb(0x354d66)}, ${rgb(0x5d8299)}, topRim * 0.72);
    return vec4(col, shape * 0.46);
  }

  void main() {
    float aa = max(length(fwidth(vUv)), 0.002);
    vec4 sprite;
    if (vKind < 0.5) {
      sprite = ringedOceanMoon(vUv, aa);
    } else if (vKind < 1.5) {
      sprite = distantStarLantern(vUv, aa);
    } else {
      sprite = overviewCloudWisp(vUv, aa);
    }
    float alpha = sprite.a * vAlpha;
    if (alpha < 0.003) discard;
    gl_FragColor = vec4(sprite.rgb, alpha);
  }
`;

export interface SkyBodies {
  mesh: Mesh;
  update(time: number, gameAmount: number, titleAmount: number): void;
  /** Back-compat hook if callers pass local frame; bodies remain fixed in world space. */
  updateGame(east: Vector3, north: Vector3, up: Vector3, amount: number): void;
  /** Back-compat hook; overview bodies remain fixed in 3D world space, NEVER camera-mounted. */
  updateTitle(camera: Camera, amount: number): void;
  setSun(direction: Vector3): void;
  setFinale(level: number): void;
}

export function createSkyBodies(): SkyBodies {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);

  const anchor = new InstancedBufferAttribute(new Float32Array(BODY_COUNT * 3), 3);
  const tx = new InstancedBufferAttribute(new Float32Array(BODY_COUNT * 3), 3);
  const ty = new InstancedBufferAttribute(new Float32Array(BODY_COUNT * 3), 3);
  const info = new InstancedBufferAttribute(new Float32Array(BODY_COUNT * 4), 4);
  const extra = new InstancedBufferAttribute(new Float32Array(BODY_COUNT * 2), 2);
  geometry.setAttribute('aAnchor', anchor);
  geometry.setAttribute('aTx', tx);
  geometry.setAttribute('aTy', ty);
  geometry.setAttribute('aInfo', info);
  geometry.setAttribute('aExtra', extra);
  geometry.instanceCount = BODY_COUNT;

  const sun = new Vector3(-0.4, 0.8, 0.45).normalize();
  const material = new ShaderMaterial({
    name: 'HarborSkyBodies',
    uniforms: {
      uGlobalLife: revivalUniforms.uGlobalLife,
      uTime: revivalUniforms.uTime,
      uPaper: toonShared.uPaper,
      uSunDir: { value: sun },
      uFinale: { value: 0 },
    },
    vertexShader,
    fragmentShader,
    side: DoubleSide,
  });
  overlayBlending(material);

  const mesh = new Mesh(geometry, material);
  mesh.name = 'HarborSkyBodies';
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  mesh.userData.noOutline = true;
  mesh.userData.ignoreDepthPrepass = true;

  // Stable world tangent basis for gameplay fixed-direction sky bodies (using +Z as harbor sky-up reference)
  const worldUpRef = new Vector3(-0.13, -0.04, 0.99).normalize();
  const bx = new Vector3();
  const by = new Vector3();
  const tmpPos = new Vector3();

  const writeSkyDir = (
    index: number,
    direction: Vector3,
    angularRadius: number,
    kind: number,
    alpha: number,
    distance: number,
    seed: number,
  ) => {
    by.copy(worldUpRef).addScaledVector(direction, -worldUpRef.dot(direction));
    if (by.lengthSq() < 1e-6) by.set(0, 1, 0).addScaledVector(direction, -direction.y);
    by.normalize();
    bx.crossVectors(direction, by).normalize();
    anchor.setXYZ(index, direction.x, direction.y, direction.z);
    tx.setXYZ(index, bx.x, bx.y, bx.z);
    ty.setXYZ(index, by.x, by.y, by.z);
    info.setXYZW(index, angularRadius, kind, alpha, 0);
    extra.setXY(index, distance, seed);
  };

  const writeWorldPos = (
    index: number,
    position: Vector3,
    radius: number,
    kind: number,
    alpha: number,
    seed: number,
  ) => {
    anchor.setXYZ(index, position.x, position.y, position.z);
    tx.setXYZ(index, 1, 0, 0);
    ty.setXYZ(index, 0, 1, 0);
    info.setXYZW(index, radius, kind, alpha, 1);
    extra.setXY(index, 0, seed);
  };

  const flush = () => {
    anchor.needsUpdate = true;
    tx.needsUpdate = true;
    ty.needsUpdate = true;
    info.needsUpdate = true;
    extra.needsUpdate = true;
  };

  let lastGame = 0;
  let lastTitle = 1;

  const syncAll = (time: number, gameAmount: number, titleAmount: number) => {
    lastGame = gameAmount;
    lastTitle = titleAmount;

    // 0: Gameplay Giant Pale-Teal Ringed Ocean Moon (fixed world sky direction)
    writeSkyDir(0, MOON_GAME_DIR, 0.118, 0, gameAmount, 82, 0.0);

    // 1: Gameplay Distant Amber Star-Lantern (fixed world sky direction, floating over open sea)
    writeSkyDir(1, STAR_LANTERN_GAME_DIR, 0.024, 1, gameAmount, 80, 1.7);

    // 2: Overview Giant Pale-Teal Ringed Ocean Moon (fixed 3D world position, open upper-left sky)
    writeWorldPos(2, MOON_TITLE_POS, 3.15, 0, titleAmount, 0.4);

    // 3: Overview Distant Amber Star-Lantern (fixed 3D world position, upper-right outside golden orbital arc)
    writeWorldPos(3, STAR_LANTERN_TITLE_POS, 1.28, 1, titleAmount, 3.1);

    // 4..8: Overview flat-shaded twilight cloud wisps gently drifting in 3D around the planet
    for (let i = 0; i < OVERVIEW_CLOUDS.length; i++) {
      const c = OVERVIEW_CLOUDS[i];
      const ang = Math.sin(time * c.speed + c.seed) * 0.08;
      const cs = Math.cos(ang), sn = Math.sin(ang);
      tmpPos.set(
        c.pos[0] * cs - c.pos[2] * sn,
        c.pos[1],
        c.pos[0] * sn + c.pos[2] * cs,
      );
      writeWorldPos(4 + i, tmpPos, c.radius, 2, titleAmount, c.seed);
    }

    flush();
  };

  syncAll(0, 0, 1);

  return {
    mesh,
    setSun(direction) { sun.copy(direction); },
    setFinale(level) { material.uniforms.uFinale.value = Math.min(1, Math.max(0, level)); },
    update(time, gameAmount, titleAmount) {
      syncAll(time, gameAmount, titleAmount);
    },
    updateGame(_east, _north, _upFrame, amount) {
      syncAll(revivalUniforms.uTime.value, amount, lastTitle);
    },
    updateTitle(_camera, amount) {
      syncAll(revivalUniforms.uTime.value, lastGame, amount);
    },
  };
}
