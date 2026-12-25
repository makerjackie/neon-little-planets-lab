import type { ShaderMaterial } from 'three';
import { createToonMaterial, PALETTE } from '../art/toon';

export interface CharacterMaterials {
  body: ShaderMaterial;
  ink: ShaderMaterial;
  player: ShaderMaterial;
  glow: ShaderMaterial;
}

let shared: CharacterMaterials | undefined;

export function characterMaterials(): CharacterMaterials {
  if (!shared) {
    shared = {
      body: createToonMaterial({ vertexColors: true, alwaysAlive: true, name: 'CharacterBody' }),
      ink: createToonMaterial({ color: PALETTE.ink, alwaysAlive: true, name: 'CharacterInk' }),
      player: createToonMaterial({ vertexColors: true, alwaysAlive: true, name: 'CharacterPlayer' }),
      glow: createToonMaterial({ vertexColors: true, alwaysAlive: true, emissive: 1.15, name: 'CharacterGlow', castShadow: false }),
    };
    shared.body.userData.smoothInkNormal = true;
    shared.player.userData.smoothInkNormal = true;
  }
  return shared;
}
