import { Color, ShaderMaterial, Vector3 } from 'three';
import { createToonMaterial } from '../art/toon';
import { atlasTexture } from './atlas';

/** Emissive channels for Waiting Harbor detail geometry (`aGlow` attribute). */
export const GLOW = {
  none: 0,
  /** Warm amber cottage & shop windows across the harbor town. */
  windows: 1,
  /** Pier & street post lanterns. */
  lanterns: 2,
  /** Headland lighthouse lamp & lens core. */
  beacon: 3,
  /** Astronomical clock tower dial face & warm summit glow. */
  clockface: 4,
  /** Ticket booth & harbor edge lights. */
  harbor: 5,
  /** Sailboat cabin / stern lantern. */
  boat: 6,
  /** Interactive hint pulse (ropes, levers, bench). */
  hint: 7,
  /** Starflower meadow soft luminous tips. */
  starflowers: 8,
  /** Floating sky lantern & back-village eaves. */
  skyLantern: 9,
  /** Chimney hearth / cozy shopfront awnings. */
  hearth: 10,
} as const;

export const GLOW_CHANNELS = 16;

export interface WorldMaterials {
  solid: ShaderMaterial;
  detail: ShaderMaterial;
  foliage: ShaderMaterial;
  small: ShaderMaterial;
  terrain: ShaderMaterial;
  glow: Vector3[];
  setGlow(channel: number, tint: Vector3 | string | [number, number, number], level: number): void;
}

export function createWorldMaterials(): WorldMaterials {
  const solid = createToonMaterial({ vertexColors: true, name: 'WorldSolid', atlas: atlasTexture });
  const terrain = createToonMaterial({ vertexColors: true, name: 'WorldTerrain', castShadow: false, groundPaint: true });
  const small = createToonMaterial({ vertexColors: true, sway: true, name: 'WorldGroundCover', castShadow: false, atlas: atlasTexture });
  const foliage = createToonMaterial({ vertexColors: true, sway: true, name: 'WorldFoliage', nearFade: 3.2, atlas: atlasTexture });
  foliage.userData.smoothInkNormal = true;
  const detail = createToonMaterial({ vertexColors: true, name: 'WorldDetail', castShadow: false, atlas: atlasTexture });
  const glow = Array.from({ length: GLOW_CHANNELS }, () => new Vector3());
  patchGlow(detail, glow);
  const scratch = new Color();
  const tints = new Map<number, Vector3>();
  return {
    solid, detail, foliage, small, terrain, glow,
    setGlow(channel, tint, level) {
      let rgb = tints.get(channel);
      if (!rgb) { rgb = new Vector3(1, 0.85, 0.5); tints.set(channel, rgb); }
      if (Array.isArray(tint)) rgb.set(tint[0], tint[1], tint[2]);
      else if (typeof tint === 'string') { scratch.set(tint); rgb.set(scratch.r, scratch.g, scratch.b); }
      else rgb.copy(tint);
      glow[channel].copy(rgb).multiplyScalar(level);
    },
  };
}

export function patchGlow(material: ShaderMaterial, glow: Vector3[]): boolean {
  const vertex = material.vertexShader, fragment = material.fragmentShader;
  const anchor = 'color += base * uEmissive * alive;';
  if (!vertex.includes('void main() {') || !fragment.includes('void main() {') || !fragment.includes(anchor)) return false;
  material.vertexShader = vertex.replace('void main() {', 'attribute float aGlow;\nvarying float vGlow;\nvoid main() {\n    vGlow = aGlow;');
  material.fragmentShader = fragment
    .replace('void main() {', `varying float vGlow;\nuniform vec3 uGlow[${GLOW_CHANNELS}];\nvoid main() {`)
    .replace(anchor, `${anchor}\n    color += uGlow[int(vGlow + 0.5)] * alive;`);
  material.uniforms.uGlow = { value: glow };
  return true;
}
