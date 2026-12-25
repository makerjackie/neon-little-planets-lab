import { BufferAttribute, BufferGeometry, Color, Points, ShaderMaterial, Vector3 } from 'three';
import { dir, PLANET_RADIUS, SEA_RADIUS } from '../chapter/data';
import type { World } from '../contracts';
import { HARBOR_PALETTE } from '../world/palette';
import { fxUniforms, markEffect, mulberry32, overlayBlending, tangentFrame } from './shared';

interface ClusterSpec {
  center: Vector3;
  spreadDeg: number;
  count: number;
  minHeight: number;
  maxHeight: number;
  allowOverWater?: boolean;
}

const CLUSTERS: readonly ClusterSpec[] = [
  // Starflower Pine Bluff — lush firefly meadow (`concept-gameplay.jpg` & `concept-overview.jpg`)
  { center: dir(-8, 19), spreadDeg: 14, count: 44, minHeight: 0.28, maxHeight: 1.85 },
  // Harbor Pier & Cove Rim — drifting golden lantern motes
  { center: dir(-4, -7), spreadDeg: 13, count: 36, minHeight: 0.45, maxHeight: 2.35, allowOverWater: true },
  // Lantern Old Town stepped alleys & flower terraces
  { center: dir(15, 4), spreadDeg: 17, count: 42, minHeight: 0.55, maxHeight: 2.65 },
  // Astronomical Clocktower Summit plaza & ridges
  { center: dir(36, 6), spreadDeg: 13, count: 28, minHeight: 0.45, maxHeight: 2.6 },
  // Headland Lighthouse cliffs & path
  { center: dir(5, -27), spreadDeg: 12, count: 22, minHeight: 0.4, maxHeight: 2.2 },
  // Starlit Back Village & opposite coastal meadows
  { center: dir(10, 145), spreadDeg: 26, count: 28, minHeight: 0.35, maxHeight: 2.1 },
];

const vertexShader = /* glsl */ `
  attribute vec3 aNormal;
  attribute vec3 aAxisA;
  attribute vec3 aAxisB;
  attribute vec4 aParams; // x = size, y = phase, z = freq, w = wanderRadius
  attribute vec3 aTint;
  uniform float uTime;
  uniform float uDusk;
  uniform float uPixelHeight;
  uniform vec3 uPlayer;
  varying float vGlow;
  varying vec3 vTint;

  void main() {
    float t = uTime * aParams.z + aParams.y;
    float wander = aParams.w;
    // Gentle helical breeze drift above the curved planet surface
    vec3 offset = aAxisA * (sin(t) * wander + cos(t * 0.43 + aParams.y) * wander * 0.45)
      + aAxisB * (cos(t * 0.87 + 1.3) * wander + sin(t * 0.37) * wander * 0.4)
      + aNormal * (sin(t * 1.15 + aParams.y * 2.0) * 0.24);
    vec3 world = position + offset;

    // Subtle playful drift away/upward when the traveler walks right through a firefly cluster
    vec3 fromPlayer = world - uPlayer;
    float pd = length(fromPlayer);
    if (pd < 2.4) {
      float push = (1.0 - smoothstep(0.3, 2.4, pd)) * 0.45;
      world += normalize(fromPlayer + aNormal * 0.6) * push + aNormal * push * 0.4;
    }

    vec4 mv = viewMatrix * vec4(world, 1.0);
    float pulse = 0.42 + 0.58 * pow(0.5 + 0.5 * sin(uTime * (1.35 + aParams.z * 1.4) + aParams.y * 5.7), 1.6);
    vGlow = pulse * (0.55 + 0.45 * uDusk);
    vTint = aTint;

    float depth = max(-mv.z, 1.0);
    float px = aParams.x * (uPixelHeight * 0.42) / depth;
    gl_PointSize = clamp(px, 2.2, 26.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const fragmentShader = /* glsl */ `
  varying float vGlow;
  varying vec3 vTint;

  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    float core = exp(-r * r * 11.5);
    float halo = exp(-r * r * 2.6) * 0.52;
    // Subtle diamond glint for crisp starry firefly feel
    float star = (exp(-abs(p.x) * 14.0) * exp(-abs(p.y) * 3.8) + exp(-abs(p.y) * 14.0) * exp(-abs(p.x) * 3.8)) * 0.22;
    float intensity = (core + halo + star) * vGlow;
    vec3 col = mix(vTint, vec3(1.0, 0.98, 0.88), clamp(core * 1.1, 0.0, 1.0));
    gl_FragColor = vec4(col * 1.25, clamp(intensity, 0.0, 1.0));
  }
`;

export function createFireflies(world: World): { mesh: Points; count: number } {
  const rand = mulberry32(41761);
  const positions: number[] = [];
  const normals: number[] = [];
  const axesA: number[] = [];
  const axesB: number[] = [];
  const params: number[] = [];
  const tints: number[] = [];

  const palette = [
    new Color(HARBOR_PALETTE.amberCore),
    new Color(HARBOR_PALETTE.amberGlow),
    new Color(HARBOR_PALETTE.starflower),
    new Color('#ffe79e'),
  ];

  const t1 = new Vector3();
  const t2 = new Vector3();
  const n = new Vector3();
  const a1 = new Vector3();
  const a2 = new Vector3();

  for (const cluster of CLUSTERS) {
    tangentFrame(cluster.center, t1, t2);
    const maxAngle = (cluster.spreadDeg * Math.PI) / 180;

    let placed = 0;
    let guard = 0;
    while (placed < cluster.count && guard < cluster.count * 4) {
      guard++;
      const angle = Math.sqrt(rand()) * maxAngle;
      const theta = rand() * Math.PI * 2;
      n.copy(cluster.center)
        .multiplyScalar(Math.cos(angle))
        .addScaledVector(t1, Math.sin(angle) * Math.cos(theta))
        .addScaledVector(t2, Math.sin(angle) * Math.sin(theta))
        .normalize();

      const rSurf = world.sampleRadius(n);
      if (!cluster.allowOverWater && rSurf < SEA_RADIUS + 0.05) continue;

      const baseR = Math.max(rSurf, SEA_RADIUS + 0.15);
      const lift = cluster.minHeight + rand() * (cluster.maxHeight - cluster.minHeight);
      const px = n.x * (baseR + lift);
      const py = n.y * (baseR + lift);
      const pz = n.z * (baseR + lift);

      tangentFrame(n, a1, a2);
      const col = palette[Math.floor(rand() * palette.length)];
      const size = (0.14 + rand() * 0.16) * (PLANET_RADIUS / 18);
      const phase = rand() * Math.PI * 2;
      const freq = 0.42 + rand() * 0.55;
      const wander = 0.28 + rand() * 0.55;

      positions.push(px, py, pz);
      normals.push(n.x, n.y, n.z);
      axesA.push(a1.x, a1.y, a1.z);
      axesB.push(a2.x, a2.y, a2.z);
      params.push(size, phase, freq, wander);
      tints.push(col.r, col.g, col.b);
      placed++;
    }
  }

  const count = positions.length / 3;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('aNormal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('aAxisA', new BufferAttribute(new Float32Array(axesA), 3));
  geometry.setAttribute('aAxisB', new BufferAttribute(new Float32Array(axesB), 3));
  geometry.setAttribute('aParams', new BufferAttribute(new Float32Array(params), 4));
  geometry.setAttribute('aTint', new BufferAttribute(new Float32Array(tints), 3));

  const material = new ShaderMaterial({
    name: 'HarborFireflies',
    uniforms: {
      uTime: fxUniforms.uTime,
      uDusk: fxUniforms.uDusk,
      uPixelHeight: fxUniforms.uPixelHeight,
      uPlayer: fxUniforms.uPlayer,
    },
    vertexShader,
    fragmentShader,
  });
  overlayBlending(material, true);

  const mesh = new Points(geometry, material);
  mesh.name = 'HarborFireflies';
  mesh.renderOrder = 8;
  markEffect(mesh);
  return { mesh, count };
}
