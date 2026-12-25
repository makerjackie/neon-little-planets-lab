import { BufferAttribute, BufferGeometry, Color, Points, ShaderMaterial, Vector3 } from 'three';
import { dir } from '../chapter/data';
import type { World } from '../contracts';
import { fxUniforms, markEffect, mulberry32, overlayBlending, tangentFrame } from './shared';

interface ChimneySpec {
  lat: number;
  lon: number;
  roofHeight: number;
}

/** Curated chimney smoke origins across the Lantern Old Town, Lighthouse Cottage,
 * Harborfront cottages & Back Village (matching `concept-overview.jpg` & `concept-gameplay.jpg`). */
const CHIMNEYS: readonly ChimneySpec[] = [
  { lat: 6.4, lon: -25.8, roofHeight: 2.35 },   // Lighthouse keeper's cottage
  { lat: 8.8, lon: -2.4, roofHeight: 2.65 },    // Harborfront town cottage
  { lat: 12.2, lon: -5.2, roofHeight: 2.75 },   // West lane cottage behind pier
  { lat: 11.4, lon: 6.8, roofHeight: 2.6 },     // East harbor terraced cottage
  { lat: 16.5, lon: 1.8, roofHeight: 2.85 },    // Mid Lantern Old Town hearth
  { lat: 19.2, lon: 9.2, roofHeight: 2.95 },    // Upper-right town chimney (`concept-overview.jpg`)
  { lat: 14.8, lon: 14.5, roofHeight: 2.55 },   // Eastern stair terrace cottage
  { lat: 3.5, lon: 21.5, roofHeight: 2.4 },     // Lower-right cliff cottage (`concept-overview.jpg`)
  { lat: -2.4, lon: 14.0, roofHeight: 2.45 },   // Coastal edge cottage
  { lat: 11.5, lon: 147.0, roofHeight: 2.45 },  // Starlit Back Village hearth
];

const PUFFS_PER_CHIMNEY = 10;

const vertexShader = /* glsl */ `
  attribute vec3 aNormal;
  attribute vec3 aWind;
  attribute vec3 aCross;
  attribute vec4 aParams; // x = baseSize, y = phase (0..1), z = cycleSeconds, w = riseHeight
  uniform float uTime;
  uniform float uPixelHeight;
  varying float vAge;
  varying float vSeed;

  void main() {
    float age = fract(uTime / aParams.z + aParams.y);
    float rise = pow(age, 0.86) * aParams.w;
    // Gentle curling sea-breeze drift as smoke rises
    float curl = sin(age * 5.2 + aParams.y * 19.0 + uTime * 0.45) * 0.24 * age;
    float windDrift = pow(age, 1.25) * 1.15;
    vec3 world = position + aNormal * rise + aWind * windDrift + aCross * curl;

    vec4 mv = viewMatrix * vec4(world, 1.0);
    vAge = age;
    vSeed = aParams.y;
    float expand = mix(0.42, 1.65, smoothstep(0.0, 0.92, age));
    float depth = max(-mv.z, 1.0);
    gl_PointSize = clamp(aParams.x * expand * (uPixelHeight * 0.52) / depth, 3.0, 44.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uLitColor;
  uniform vec3 uShadeColor;
  varying float vAge;
  varying float vSeed;

  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    // Painterly multi-lobe stylized storybook puff silhouette
    float a = vSeed * 6.2831853 + vAge * 1.6;
    float cs = cos(a), sn = sin(a);
    vec2 q = vec2(cs * p.x - sn * p.y, sn * p.x + cs * p.y);
    float d = length(q) - 0.62;
    d = min(d, length(q - vec2(0.24, 0.14)) - 0.46);
    d = min(d, length(q - vec2(-0.22, -0.10)) - 0.44);
    float mask = 1.0 - smoothstep(-0.08, 0.16, d);
    if (mask < 0.01) discard;

    // Fade in gently out of chimney, dissolve gracefully as it rises
    float fadeIn = smoothstep(0.0, 0.14, vAge);
    float fadeOut = 1.0 - smoothstep(0.45, 1.0, vAge);
    float alpha = mask * fadeIn * fadeOut * 0.34;
    if (alpha < 0.005) discard;

    // Soft cel-shaded moonlight upper rim on each puff
    float topLit = smoothstep(-0.4, 0.55, -p.y + p.x * 0.25);
    vec3 col = mix(uShadeColor, uLitColor, topLit);
    gl_FragColor = vec4(col, alpha);
  }
`;

export function createChimneySmoke(world: World): { mesh: Points; count: number } {
  const rand = mulberry32(99173);
  const positions: number[] = [];
  const normals: number[] = [];
  const winds: number[] = [];
  const crosses: number[] = [];
  const params: number[] = [];

  const n = new Vector3();
  const w1 = new Vector3();
  const w2 = new Vector3();
  const breezePref = new Vector3(0.75, 0.45, -0.35).normalize();

  for (const ch of CHIMNEYS) {
    n.copy(dir(ch.lat, ch.lon)).normalize();
    const r = world.sampleRadius(n) + ch.roofHeight;
    // Consistent coastal breeze direction tangent to the planet
    w1.copy(breezePref).addScaledVector(n, -breezePref.dot(n));
    if (w1.lengthSq() < 1e-4) tangentFrame(n, w1, w2);
    else {
      w1.normalize();
      w2.crossVectors(n, w1).normalize();
    }

    for (let i = 0; i < PUFFS_PER_CHIMNEY; i++) {
      const phase = (i + rand() * 0.45) / PUFFS_PER_CHIMNEY;
      const cycle = 5.4 + rand() * 1.8;
      const rise = 2.0 + rand() * 0.9;
      const baseSize = 0.24 + rand() * 0.10;
      positions.push(n.x * r, n.y * r, n.z * r);
      normals.push(n.x, n.y, n.z);
      winds.push(w1.x, w1.y, w1.z);
      crosses.push(w2.x, w2.y, w2.z);
      params.push(baseSize, phase, cycle, rise);
    }
  }

  const count = positions.length / 3;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('aNormal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('aWind', new BufferAttribute(new Float32Array(winds), 3));
  geometry.setAttribute('aCross', new BufferAttribute(new Float32Array(crosses), 3));
  geometry.setAttribute('aParams', new BufferAttribute(new Float32Array(params), 4));

  const material = new ShaderMaterial({
    name: 'HarborChimneySmoke',
    uniforms: {
      uTime: fxUniforms.uTime,
      uPixelHeight: fxUniforms.uPixelHeight,
      uLitColor: { value: new Color('#d5e3ea') },
      uShadeColor: { value: new Color('#6e869c') },
    },
    vertexShader,
    fragmentShader,
  });
  overlayBlending(material, false);

  const mesh = new Points(geometry, material);
  mesh.name = 'HarborChimneySmoke';
  mesh.renderOrder = 7;
  markEffect(mesh);
  return { mesh, count };
}
