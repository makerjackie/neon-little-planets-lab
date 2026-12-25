import { Vector3, type Object3D } from 'three';
import { noiseGlsl } from '../art/glsl';
import { revivalUniforms } from '../art/revival';
import { toonShared } from '../art/toon';

export const fxUniforms = {
  uTime: revivalUniforms.uTime,
  uDusk: toonShared.uDusk,
  uLife: revivalUniforms.uGlobalLife,
  uPlayer: { value: new Vector3() },
  uPlayerUp: { value: new Vector3(0, 1, 0) },
  uPixelHeight: { value: 800 },
};

export const fxWorldUniforms = {
  ...revivalUniforms,
  uLightPosition: toonShared.uLightPosition,
  uShadowTint: toonShared.uShadowTint,
  uPaper: toonShared.uPaper,
  uFringe: toonShared.uFringe,
};

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function tangentFrame(normal: Vector3, first = new Vector3(), second = new Vector3()): [Vector3, Vector3] {
  const reference = Math.abs(normal.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  first.crossVectors(reference, normal).normalize();
  second.crossVectors(normal, first).normalize();
  return [first, second];
}

export function markEffect(object: Object3D, options: { outline?: boolean } = {}): void {
  object.frustumCulled = false;
  object.userData.ignoreDepthPrepass = true;
  object.userData.noShadowCast = true;
  object.castShadow = false;
  object.receiveShadow = false;
  if (!options.outline) object.userData.noOutline = true;
}

export { overlayBlending } from '../art/blend';

export const fxCommonGlsl = /* glsl */ `
  uniform vec3 uLightPosition, uShadowTint, uPaper, uFringe, uPlayer, uPlayerUp;
  uniform float uDusk, uTime, uLife, uPixelHeight;
`;

export const fxLightingGlsl = /* glsl */ `
  ${noiseGlsl}
  vec3 fxToon(vec3 base, vec3 normal, vec3 worldPosition, float alive, float dusk) {
    float diffuse = dot(normal, normalize(uLightPosition - worldPosition));
    float lit = smoothstep(0.02, 0.1, diffuse);
    vec3 colored = mix(unCelShadow(base), base, lit) + base * 0.04;
    colored *= mix(vec3(1.0), mix(vec3(0.84, 0.78, 1.02), vec3(1.0, 0.82, 0.7), lit), dusk);
    vec3 paper = uPaper * mix(0.84, 1.0, lit) * mix(0.8, 1.0, dot(base, vec3(0.3, 0.55, 0.15)));
    return mix(paper, colored, alive);
  }
`;
