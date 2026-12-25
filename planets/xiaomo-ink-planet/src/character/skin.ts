import type { Mesh } from 'three';

/** Registry of GPU-skinned meshes excluded from static water depth prepass (`src/render.ts`). */
export const GPU_SKINNED: Mesh[] = [];
