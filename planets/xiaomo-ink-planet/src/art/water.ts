import { Color, ShaderMaterial, Vector2 } from 'three';
import { INK_PALETTE } from '../world/palette';
import { overlayBlending } from './blend';
import { glslColor as rgb } from './glsl';
import { revivalGlsl, revivalUniforms } from './revival';
import { MAX_POINT_LIGHTS, toonShared } from './toon';

/** Translucent serene celadon-ink mirror Koi Pond water surface (`concept-overview.png`).
 * Uses MRT-safe `overlayBlending` + `userData.noOutline = true` so WebGL2 attachment 1
 * (`inkSurface`) is never corrupted, while letting animated vermilion & charcoal koi fish
 * swim vividly underneath and leap cleanly above the surface! */
export function createWaterMaterial(): ShaderMaterial {
  const material = new ShaderMaterial({
    name: 'InkPondWater',
    userData: { noOutline: true, castShadow: false },
    uniforms: {
      ...revivalUniforms,
      ...toonShared,
      uDeep: { value: new Color('#4d6470') },
      uMid: { value: new Color('#77909b') },
      uShallow: { value: new Color('#a6b9be') },
      uFoam: { value: new Color(INK_PALETTE.waterFoam) },
      tSceneDepth: { value: null },
      uUseSceneDepth: { value: 0 },
      uResolution: { value: new Vector2(1, 1) },
      uCameraNear: { value: 0.1 },
      uCameraFar: { value: 200 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPosition;
      varying float vViewDepth;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vec3 up = normalize(world.xyz);
        float wave = sin(dot(world.xyz, vec3(1.8, 1.1, 1.4)) + uTime * 1.05) * 0.007
          + sin(dot(world.xyz, vec3(-1.1, 1.7, 0.8)) * 1.9 - uTime * 0.82) * 0.004;
        world.xyz += up * wave;
        vWorldPosition = world.xyz;
        vec4 view = viewMatrix * world;
        vViewDepth = -view.z;
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: /* glsl */ `
      #include <packing>
      ${revivalGlsl}
      uniform vec3 uDeep, uMid, uShallow, uFoam, uPaper, uLightPosition;
      uniform vec4 uPointPos[${MAX_POINT_LIGHTS}];
      uniform vec4 uPointCol[${MAX_POINT_LIGHTS}];
      uniform sampler2D tSceneDepth;
      uniform float uUseSceneDepth, uCameraNear, uCameraFar, uTime;
      uniform vec2 uResolution;
      varying vec3 vWorldPosition;
      varying float vViewDepth;

      void main() {
        vec3 up = normalize(vWorldPosition);
        vec3 viewDir = normalize(vWorldPosition - cameraPosition);
        vec3 toCamera = -viewDir;

        float dv = 0.22;
        if (uUseSceneDepth > 0.5) {
          float depth = texture2D(tSceneDepth, gl_FragCoord.xy / uResolution).r;
          float sceneView = perspectiveDepthToViewZ(depth, uCameraNear, uCameraFar);
          float thickness = max(-sceneView - vViewDepth, 0.0);
          dv = depth > 0.9999 ? 0.35 : thickness * clamp(abs(dot(viewDir, up)), 0.38, 1.0);
        }
        float px = clamp(fwidth(dv), 0.002, 0.06);
        float aa = min(px, 0.035);

        float edgeNoise = unNoise3(vWorldPosition * 2.8 + vec3(0.0, uTime * 0.09, 0.0));
        float fineNoise = unNoise3(vWorldPosition * 7.2 - uTime * 0.16);

        // Soft sumi-e ink ripple normal
        float pa = dot(vWorldPosition, vec3(2.1, 1.2, 1.6)) + uTime * 1.1;
        float pb = dot(vWorldPosition, vec3(-1.3, 1.9, 0.9)) * 1.7 - uTime * 0.85;
        vec3 grad = cos(pa) * 0.017 * vec3(2.1, 1.2, 1.6) + cos(pb) * 0.013 * vec3(-1.3, 1.9, 0.9);
        grad += (vec3(
          unNoise3(vWorldPosition * 6.5 + uTime * 0.35),
          unNoise3(vWorldPosition * 6.5 + 17.0 - uTime * 0.30),
          unNoise3(vWorldPosition * 6.5 + 31.0 + uTime * 0.25)
        ) - 0.5) * 0.15;
        vec3 normal = normalize(up - (grad - up * dot(grad, up)));
        vec3 toLight = normalize(uLightPosition - vWorldPosition);

        // Clear misty blue-celadon mirror ink pond contrasting cleanly with white-plaster banks!
        float depthNorm = smoothstep(0.0, 0.26, dv + (edgeNoise - 0.5) * 0.04);
        vec3 color = mix(uShallow, uMid, smoothstep(0.0, 0.62, depthNorm));
        color = mix(color, uDeep, smoothstep(0.45, 1.0, depthNorm) * 0.68);

        // Soft Xuan-paper sky & moonlight reflection across the calm ink mirror
        float fresnel = pow(1.0 - clamp(dot(normal, toCamera), 0.0, 1.0), 2.5);
        vec3 skyMirror = mix(${rgb(0xbecfd4)}, ${rgb(0xf2ecdf)}, 0.35 + 0.65 * fresnel);
        color = mix(color, skyMirror, 0.20 + fresnel * 0.42);

        // Delicate painted calligraphic water ripples
        float ring = sin(dot(vWorldPosition, vec3(2.6, 1.4, 2.0)) * 2.5 + uTime * 1.0 + fineNoise * 3.0)
          * sin(dot(vWorldPosition, vec3(-1.6, 2.3, 1.0)) * 2.1 - uTime * 0.78 + edgeNoise * 3.2);
        color = mix(color, uFoam, smoothstep(0.66, 0.84, ring) * 0.34);

        // Crisp rice-paper ink rim along pond walls, bridge piers & stepping stones
        float foamEdge = 0.040 + 0.012 * sin(uTime * 1.1 + edgeNoise * 7.0) + (edgeNoise - 0.5) * 0.024;
        float foam = 1.0 - smoothstep(foamEdge - aa, foamEdge + aa * 1.2, dv);
        float innerWave = smoothstep(0.84, 0.92, fract(dv * 7.2 + uTime * 0.18 + edgeNoise * 0.6))
          * (1.0 - smoothstep(0.14, 0.34, dv)) * smoothstep(0.03, 0.09, dv) * 0.52;
        foam = max(foam, innerWave);
        color = mix(color, uFoam, foam * 0.88);

        // Warm red lantern reflection shimmers on water
        vec3 lanternShimmer = vec3(0.0);
        for (int i = 0; i < ${MAX_POINT_LIGHTS}; i++) {
          vec4 lp = uPointPos[i];
          float rad = lp.w;
          if (rad <= 0.001) continue;
          vec3 toP = lp.xyz - vWorldPosition;
          float dist = length(toP);
          if (dist >= rad * 1.4) continue;
          vec4 lc = uPointCol[i];
          float u = clamp(1.0 - dist / (rad * 1.4), 0.0, 1.0);
          vec3 halfV = normalize(toP / max(dist, 1e-4) + toCamera);
          float spec = pow(max(dot(normal, halfV), 0.0), 16.0);
          lanternShimmer += lc.rgb * lc.w * (pow(u, 2.2) * 0.24 + spec * u * 0.58);
        }
        color += lanternShimmer / (1.0 + lanternShimmer);

        // Subtle pale moonlight sheen
        vec3 refl = reflect(viewDir, normal);
        float glint = pow(max(dot(refl, toLight), 0.0), 20.0);
        color += uPaper * glint * 0.30 * (1.0 - foam);

        // Translucent mirror alpha so the 8 vermilion & ink koi glow crisply underneath!
        float alpha = mix(0.48, 0.68, depthNorm);
        alpha = max(alpha, fresnel * 0.62);
        alpha = mix(alpha, 0.88, foam);
        gl_FragColor = vec4(color, clamp(alpha, 0.38, 0.90));
      }
    `,
  });
  overlayBlending(material, false);
  return material;
}
