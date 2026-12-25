import { Color, ShaderMaterial, Vector2 } from 'three';
import { dir } from '../chapter/data';
import { HARBOR_PALETTE } from '../world/palette';
import { glslColor as rgb } from './glsl';
import { revivalGlsl, revivalUniforms } from './revival';
import { MAX_POINT_LIGHTS, toonShared } from './toon';

const WAVE_AXIS = dir(-38, 0);

/** Luminous twilight turquoise cove ocean shell preserving the ink renderer's opaque-depth
 * contract (`tSceneDepth`, `uUseSceneDepth`, `uResolution`, `uCameraNear`, `uCameraFar`)
 * and sampling `toonShared.uPointPos` / `uPointCol` for shimmering warm golden lantern reflections. */
export function createWaterMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    name: 'HarborWater',
    transparent: false,
    uniforms: {
      ...revivalUniforms,
      ...toonShared,
      uDeep: { value: new Color(HARBOR_PALETTE.waterDeep) },
      uMid: { value: new Color(HARBOR_PALETTE.waterMid) },
      uShallow: { value: new Color(HARBOR_PALETTE.waterShallow) },
      uTurquoise: { value: new Color(HARBOR_PALETTE.waterTurquoise) },
      uFoam: { value: new Color(HARBOR_PALETTE.waterFoam) },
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
        float wave = sin(dot(world.xyz, vec3(1.3, 0.9, 1.1)) + uTime * 1.15) * 0.019
          + sin(dot(world.xyz, vec3(-0.75, 1.55, 0.45)) * 1.65 - uTime * 0.88) * 0.013;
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
      uniform vec3 uDeep, uMid, uShallow, uTurquoise, uFoam, uPaper, uFringe, uLightPosition;
      uniform vec4 uPointPos[${MAX_POINT_LIGHTS}];
      uniform vec4 uPointCol[${MAX_POINT_LIGHTS}];
      uniform sampler2D tSceneDepth;
      uniform float uUseSceneDepth, uCameraNear, uCameraFar, uTime, uDusk, uNight;
      uniform vec2 uResolution;
      varying vec3 vWorldPosition;
      varying float vViewDepth;
      const vec3 WAVE_AXIS = vec3(${WAVE_AXIS.x.toFixed(5)}, ${WAVE_AXIS.y.toFixed(5)}, ${WAVE_AXIS.z.toFixed(5)});

      float softBands(float t, float n, float softness) {
        float x = clamp(t, 0.0, 0.9999) * n;
        float b = floor(x);
        return (b + smoothstep(0.5 - softness * 0.5, 0.5 + softness * 0.5, fract(x))) / n;
      }

      void main() {
        vec3 up = normalize(vWorldPosition);
        vec3 viewDirection = normalize(vWorldPosition - cameraPosition);
        vec3 toCamera = -viewDirection;
        float dv = 6.0;
        if (uUseSceneDepth > 0.5) {
          float depth = texture2D(tSceneDepth, gl_FragCoord.xy / uResolution).r;
          float sceneView = perspectiveDepthToViewZ(depth, uCameraNear, uCameraFar);
          float thickness = max(-sceneView - vViewDepth, 0.0);
          dv = depth > 0.9999 ? 6.0 : thickness * clamp(abs(dot(viewDirection, up)), 0.34, 1.0);
        }
        float px = clamp(fwidth(dv), 0.003, 0.10);
        float aa = min(px, 0.045);
        float edgeNoise = unNoise3(vWorldPosition * 2.5 + vec3(0.0, uTime * 0.11, 0.0));
        float fineNoise = unNoise3(vWorldPosition * 6.8 - uTime * 0.19);

        // Tangential ripple normal for stylized wave glints & horizontal reflection streaks
        float pa = dot(vWorldPosition, vec3(1.3, 0.9, 1.1)) + uTime * 1.15;
        float pb = dot(vWorldPosition, vec3(-0.75, 1.55, 0.45)) * 1.65 - uTime * 0.88;
        vec3 gradient = cos(pa) * 0.024 * vec3(1.3, 0.9, 1.1) + cos(pb) * 0.017 * 1.65 * vec3(-0.75, 1.55, 0.45);
        gradient += (vec3(
          unNoise3(vWorldPosition * 8.5 + uTime * 0.55),
          unNoise3(vWorldPosition * 8.5 + 17.0 - uTime * 0.45),
          unNoise3(vWorldPosition * 8.5 + 31.0 + uTime * 0.35)
        ) - 0.5) * 0.28;
        vec3 tangGrad = gradient - up * dot(gradient, up);
        vec3 normal = normalize(up - tangGrad);
        vec3 toLight = normalize(uLightPosition - vWorldPosition);

        // 4-tier luminous turquoise cove gradient: #64babf -> #4ea4af -> #2f7286 -> #1d495e
        float depthNorm = smoothstep(0.0, 2.35, dv + (edgeNoise - 0.5) * 0.14);
        float depthT = softBands(depthNorm, 5.0, 0.54);
        vec3 color = mix(uTurquoise, uShallow, smoothstep(0.0, 0.22, depthT));
        color = mix(color, uMid, smoothstep(0.20, 0.58, depthT));
        color = mix(color, uDeep, smoothstep(0.54, 1.0, depthT));

        // Subtle luminous cove teal lift in shallow shelf + moonlit directional form
        float shallowLift = 1.0 - smoothstep(0.0, 1.15, dv);
        color += uTurquoise * shallowLift * 0.04;
        color *= mix(0.84, 1.04, smoothstep(-0.25, 0.85, dot(normal, toLight)));
        // Rich twilight cove depth (keeps luminous teal without washing out bright!)
        color *= mix(1.0, 0.84, uDusk * 0.65);

        // Subtle twilight horizon Fresnel harmony (never muddy gray!)
        float fresnel = pow(1.0 - clamp(dot(normal, toCamera), 0.0, 1.0), 3.0);
        vec3 skyReflect = mix(${rgb(0x243754)}, ${rgb(0x3c687c)}, 0.52 + 0.48 * shallowLift);
        color = mix(color, skyReflect, fresnel * 0.26);

        // Painted stylized wave ridges & troughs like concept-gameplay.jpg
        float ridge = sin(dot(vWorldPosition, vec3(2.2, 1.4, 1.7)) * 2.4 + uTime * 1.15 + fineNoise * 2.8)
          * sin(dot(vWorldPosition, vec3(-1.3, 2.1, 0.85)) * 2.0 - uTime * 0.85 + edgeNoise * 3.6);
        color = mix(color, color * 1.16 + vec3(0.03, 0.075, 0.085), smoothstep(0.64, 0.78, ridge) * 0.55);
        color = mix(color, color * 0.84, smoothstep(-0.60, -0.82, ridge) * 0.30);

        // Crisp soft foam rim hugging shoreline, rocks, pilings & boat hull + rolling shore lines
        float foamEdge = 0.06 + 0.025 * sin(uTime * 1.15 + edgeNoise * 8.5) + (edgeNoise - 0.5) * 0.05;
        float foam = 1.0 - smoothstep(foamEdge - aa, foamEdge + aa * 1.25, dv);
        float rolling = dv * 3.2 + uTime * 0.24 + edgeNoise * 0.85;
        float rollId = floor(rolling);
        float rollFrac = fract(rolling);
        float line = smoothstep(0.855, 0.915, rollFrac) * (1.0 - smoothstep(0.935, 0.99, rollFrac));
        line *= (1.0 - smoothstep(0.45, 1.15, dv)) * smoothstep(0.09, 0.25, dv)
          * step(0.35, unNoise3(vWorldPosition * 3.1 + rollId * 5.7));
        foam = max(foam, line * 0.78);
        color = mix(color, uFoam * 0.92, foam * 0.86);

        // Shimmering warm golden lantern reflection streaks across the turquoise bay
        // Build a view-tangent frame on the curved sea so reflections break into horizontal wave ribbons
        vec3 viewTang = toCamera - up * dot(toCamera, up);
        float vtLen = length(viewTang);
        vec3 towardCamTang = vtLen > 1e-4 ? viewTang / vtLen : normalize(cross(up, vec3(0.0, 1.0, 0.1)));
        vec3 acrossCamTang = normalize(cross(up, towardCamTang));

        float waveBands = sin(dot(vWorldPosition, towardCamTang) * 15.5 - uTime * 2.15 + fineNoise * 4.2) * 0.5 + 0.5;
        float waveMicro = sin(dot(vWorldPosition, towardCamTang) * 29.0 - uTime * 3.1 + edgeNoise * 6.0) * 0.5 + 0.5;
        float waveBreak = smoothstep(0.32, 0.78, waveBands * 0.68 + waveMicro * 0.22 + edgeNoise * 0.26);
        float crestSpark = smoothstep(0.68, 0.95, waveBands * 0.72 + waveMicro * 0.36);
        vec3 warmRefl = vec3(0.0);
        vec3 warmSparks = vec3(0.0);

        for (int i = 0; i < ${MAX_POINT_LIGHTS}; i++) {
          vec4 lp = uPointPos[i];
          float rad = lp.w;
          if (rad <= 0.001) continue;
          vec3 toP = lp.xyz - vWorldPosition;
          float dist = length(toP);
          float maxReach = rad * 1.48;
          if (dist >= maxReach) continue;
          vec4 lc = uPointCol[i];

          // Height of lantern above water surface & tangent offset
          float lightElev = dot(toP, up);
          if (lightElev < -0.4) continue;
          vec3 horiz = toP - up * lightElev;
          float hDist = length(horiz);
          float u = clamp(1.0 - dist / maxReach, 0.0, 1.0);
          float atten = pow(u, 2.05);

          // 1) Gentle localized warm reflection pool right below pier lamps & boat lantern
          float poolGlow = pow(u, 2.6) * 0.16;

          // 2) Crisp anisotropic shimmering golden reflection ribbons broken across wave crests
          float along = dot(horiz, -towardCamTang);
          float across = abs(dot(horiz, acrossCamTang));
          float streakWidth = 0.36 + clamp(hDist * 0.13, 0.0, 0.92) + abs(dot(tangGrad, acrossCamTang)) * 2.4;
          float column = exp(-pow(across / max(streakWidth, 0.20), 2.0));
          float forwardMask = smoothstep(-0.85, 0.65, along);

          // Rippled water specular shimmer
          vec3 halfV = normalize(toP / max(dist, 1e-4) + toCamera);
          float spec = pow(max(dot(normal, halfV), 0.0), 18.0);

          float ribbon = (column * forwardMask * (0.24 + 0.76 * waveBreak) + spec * 0.85) * atten;
          vec3 goldCol = lc.rgb * vec3(1.10, 0.86, 0.48) * lc.w;
          warmRefl += goldCol * (poolGlow + ribbon * 0.96);
          warmSparks += goldCol * (column * forwardMask * crestSpark * atten * 0.85);
        }
        // Filmic shoulder keeps deep jewel turquoise in wave troughs while crests shimmer honey-gold!
        vec3 goldenGlow = (warmRefl / (1.0 + warmRefl * 1.15)) * 0.86;
        vec3 goldenCrest = (warmSparks / (1.0 + warmSparks * 1.1)) * 0.55;
        float glowMix = clamp(length(goldenGlow) * 0.62, 0.0, 0.58) * (1.0 - foam * 0.72);
        color = mix(color, color * 0.62 + ${rgb(0xf7b852)} * 0.58, glowMix)
          + (goldenGlow * 0.72 + goldenCrest * vec3(1.12, 1.02, 0.76)) * mix(1.0, 0.24, foam);

        // Gentle moonlight reflection & crisp starlight water sparkles
        vec3 reflected = reflect(viewDirection, normal);
        float glint = max(dot(reflected, toLight), 0.0);
        float moonSide = smoothstep(0.42, 0.95, glint);
        vec3 cellP = vWorldPosition * 11.5;
        vec3 cell = floor(cellP);
        float h = unHash13(cell);
        float pulse = 0.5 + 0.5 * sin(uTime * (1.1 + h * 2.1) + h * 40.0);
        float sparkle = step(0.905, h) * smoothstep(0.32, 1.0, pulse)
          * (1.0 - smoothstep(0.10, 0.44, length(fract(cellP) - 0.5)));
        color += vec3(0.84, 0.96, 0.97) * (sparkle * moonSide * 1.15 + pow(glint, 22.0) * 0.28) * (1.0 - foam);

        // Keep luminous twilight teal saturation (never wash out to muddy gray at night!)
        color *= mix(vec3(1.0), vec3(0.84, 0.92, 1.00), uNight * 0.35);
        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
}
