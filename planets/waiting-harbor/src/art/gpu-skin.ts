/** GLSL shared by every GPU-skinned material (toon.ts and skinned shadow depth in character/skin.ts). */

export const GPU_SKIN_DECLARATIONS = /* glsl */ `
  uniform highp sampler2D uBones;
  attribute vec3 aSkin;
  attribute vec3 aSkinRest;
  attribute float aSkinRow;
  mat4 gpuBone(float index) {
    int i = int(index + 0.5) * 4, r = int(aSkinRow + 0.5);
    return mat4(texelFetch(uBones, ivec2(i, r), 0), texelFetch(uBones, ivec2(i + 1, r), 0),
      texelFetch(uBones, ivec2(i + 2, r), 0), texelFetch(uBones, ivec2(i + 3, r), 0));
  }
`;

export const GPU_SKIN_POSITION = /* glsl */ `
  mat4 gpuSkinA = gpuBone(aSkin.x), gpuSkinB = gpuBone(aSkin.y);
  vec3 gpuSkinned = aSkin.z * (gpuSkinA * vec4(position, 1.0)).xyz + (1.0 - aSkin.z) * (gpuSkinB * vec4(aSkinRest, 1.0)).xyz;
  vec3 gpuSkinnedNormal = normalize(aSkin.z * (mat3(gpuSkinA) * normal) + (1.0 - aSkin.z) * (mat3(gpuSkinB) * normal));
`;
