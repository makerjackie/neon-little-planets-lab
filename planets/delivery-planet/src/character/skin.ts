import type { Object3D } from 'three';

/** Registry of GPU-skinned meshes excluded from the scene depth prepass in `render.ts`. */
export const GPU_SKINNED: Object3D[] = [];
