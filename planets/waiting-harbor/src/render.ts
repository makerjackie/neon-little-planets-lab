import {
  AdditiveBlending, AddEquation, CustomBlending, NormalBlending,
  OneFactor, OneMinusSrcAlphaFactor, SrcAlphaFactor, ZeroFactor,
  DepthTexture, DepthFormat, UnsignedIntType, WebGLRenderTarget, HalfFloatType,
  ShaderMaterial, Vector2, Color,
  type WebGLRenderer, type Scene, type PerspectiveCamera, type Material,
  type Object3D, DataUtils,
  MeshDepthMaterial, type Mesh,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { LOW_DETAIL } from './performance';
import { GPU_SKINNED } from './character/skin';
import { toonShared } from './art/toon';

/** Deep twilight comic/storybook ink tuned for crisp contrast without muddy blacks. */
const TWILIGHT_INK = '#111826';

function appendToMain(shader: string, code: string): string {
  const main = shader.indexOf('void main');
  if (main < 0) throw new Error('Ink rendering requires a fragment main function');
  const start = shader.indexOf('{', main);
  let depth = 1;
  let end = start + 1;
  for (; end < shader.length && depth; end++) {
    if (shader[end] === '{') depth++;
    if (shader[end] === '}') depth--;
  }
  return shader.slice(0, end - 1) + code + shader.slice(end - 1);
}

function prependToMain(shader: string, code: string): string {
  const main = shader.indexOf('void main');
  if (main < 0) throw new Error('Ink rendering requires a fragment main function');
  const start = shader.indexOf('{', main);
  if (start < 0) throw new Error('Ink rendering requires a fragment main body');
  return shader.slice(0, start + 1) + code + shader.slice(start + 1);
}

function createSurfaceInstaller(
  camera: PerspectiveCamera,
  resolution: Vector2,
  depthExcludedMeshes: Object3D[],
) {
  const configured = new WeakSet<Material>();
  const scannedObjects = new WeakSet<Object3D>();
  const ids = new Map<string, number>();
  return (scene: Scene) => scene.traverse((object: Object3D & { material?: Material | Material[] }) => {
    if (!object.material) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    if (!scannedObjects.has(object)) {
      scannedObjects.add(object);
      const meshLike = (object as Mesh).isMesh || (object as unknown as { isPoints?: boolean }).isPoints;
      if (meshLike && (
        object.userData.ignoreDepthPrepass ||
        object.name === 'HarborSky' ||
        materials.some(m => m.transparent || ((m as ShaderMaterial).isShaderMaterial && (m as ShaderMaterial).uniforms?.uUseSceneDepth))
      )) {
        depthExcludedMeshes.push(object);
      }
    }
    for (const material of materials) {
      if (configured.has(material)) continue;
      configured.add(material);
      const previous = material.onBeforeCompile;
      const cacheKey = material.customProgramCacheKey.bind(material);
      const type = material as Material & { color?: Color };
      const styleKey = `${material.name}:${type.color?.getHexString() ?? material.uuid}`;
      if (!ids.has(styleKey)) ids.set(styleKey, (ids.size + 1) / 1024);
      const surfaceId = ids.get(styleKey)!;
      const isWater = material.name.includes('Water');
      const isAdditive = material.blending === AdditiveBlending
        || (material.blending === CustomBlending && material.blendDst === OneFactor);
      const contribution = object.userData.noOutline || material.userData.noOutline || material.transparent || isWater || isAdditive ? 0 : 1;
      const skipInkSurface = isAdditive || (material.transparent && contribution === 0);

      // In WebGL2 MRT, blending applies to ALL color attachments. Preserve destination alpha
      // on additive/transparent overlays so they never corrupt tDiffuse.a (surfaceId) or inkSurface.
      if (material.blending === AdditiveBlending) {
        material.blending = CustomBlending;
        material.blendEquation = AddEquation;
        material.blendSrc = material.premultipliedAlpha ? OneFactor : SrcAlphaFactor;
        material.blendDst = OneFactor;
        material.blendSrcAlpha = ZeroFactor;
        material.blendDstAlpha = OneFactor;
      } else if (skipInkSurface && material.blending === NormalBlending) {
        material.blending = CustomBlending;
        material.blendEquation = AddEquation;
        material.blendSrc = material.premultipliedAlpha ? OneFactor : SrcAlphaFactor;
        material.blendDst = OneMinusSrcAlphaFactor;
        material.blendSrcAlpha = ZeroFactor;
        material.blendDstAlpha = OneFactor;
      }

      material.onBeforeCompile = (shader, renderer) => {
        previous.call(material, shader, renderer);
        if (skipInkSurface) {
          shader.fragmentShader = `
            layout(location = 1) out highp vec4 inkSurface;
          ` + prependToMain(shader.fragmentShader, `
            inkSurface = vec4(0.0, 0.0, 0.0, 0.0);
          `);
          return;
        }
        shader.uniforms.uInkProjectionInverse = { value: camera.projectionMatrixInverse };
        shader.uniforms.uInkResolution = { value: resolution };
        shader.uniforms.uInkSurfaceId = { value: surfaceId };
        const outlineContribution = shader.uniforms.uCameraVisibility
          ? `${contribution.toFixed(1)} * smoothstep(0.9, 1.0, uCameraVisibility)`
          : contribution.toFixed(1);
        const idExpression = /varying\s+float\s+vSurfaceId/.test(shader.fragmentShader)
          ? 'fract(vSurfaceId / 1000000.0)' : 'uInkSurfaceId';
        shader.fragmentShader = `
          layout(location = 1) out highp vec4 inkSurface;
          uniform mat4 uInkProjectionInverse;
          uniform vec2 uInkResolution;
          uniform float uInkSurfaceId;
        ` + appendToMain(shader.fragmentShader, `
          vec4 inkView = uInkProjectionInverse * vec4(gl_FragCoord.xy / uInkResolution * 2.0 - 1.0, gl_FragCoord.z * 2.0 - 1.0, 1.0);
          vec3 inkPosition = inkView.xyz / inkView.w;
          ${material.userData.smoothInkNormal
            ? 'vec3 inkNormal = normalize((viewMatrix * vec4(normalize(vNormal), 0.0)).xyz);'
            : 'vec3 inkNormal = normalize(cross(dFdx(inkPosition), dFdy(inkPosition)));\n          if (!gl_FrontFacing) inkNormal = -inkNormal;'}
          inkSurface = vec4(inkNormal * 0.5 + 0.5, ${outlineContribution});
          ${material.transparent || material.userData.preserveInkSurfaceId ? '' : `gl_FragColor.a = ${idExpression};`}
        `);
      };
      material.customProgramCacheKey = () => `${cacheKey()}:harbor-mrt-v3:${contribution}:${skipInkSurface ? 'z' : 'n'}:${material.userData.smoothInkNormal ? 's' : 'f'}`;
      material.needsUpdate = true;
    }
  });
}

/** Depth/normal/material ink edges with hand-drawn storybook crispness tuned for twilight harbor. */
export async function createInkRenderer(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera) {
  const cssSize = renderer.getSize(new Vector2());
  const resolution = renderer.getDrawingBufferSize(new Vector2());
  const waterMeshes: Mesh[] = [];
  const depthExcludedMeshes: Object3D[] = [];
  const installSurfaceOutput = createSurfaceInstaller(camera, resolution, depthExcludedMeshes);
  installSurfaceOutput(scene);
  const target = new WebGLRenderTarget(resolution.x, resolution.y, {
    count: 2, depthBuffer: true, type: HalfFloatType, samples: 0,
  });
  target.depthTexture = new DepthTexture(resolution.x, resolution.y, UnsignedIntType);
  target.depthTexture.format = DepthFormat;
  scene.traverse(object => {
    const mesh = object as Mesh;
    const material = mesh.material as ShaderMaterial | undefined;
    if (material?.isShaderMaterial && material.uniforms.uUseSceneDepth) waterMeshes.push(mesh);
  });
  const waterDepth = new WebGLRenderTarget(resolution.x, resolution.y, { depthBuffer: true });
  waterDepth.depthTexture = new DepthTexture(resolution.x, resolution.y, UnsignedIntType);
  const depthMaterial = new MeshDepthMaterial();
  for (const mesh of waterMeshes) {
    const material = mesh.material as ShaderMaterial;
    material.uniforms.tSceneDepth.value = waterDepth.depthTexture;
    material.uniforms.uUseSceneDepth.value = 1;
    material.uniforms.uResolution.value = resolution;
  }
  const composer = new EffectComposer(renderer);
  const ink = new ShaderMaterial({
    uniforms: {
      tDiffuse: { value: null }, tDepth: { value: null }, tInfo: { value: null },
      resolution: { value: resolution }, near: { value: camera.near },
      far: { value: camera.far }, ink: { value: new Color(TWILIGHT_INK) }, time: { value: 0 },
      lineWidth: { value: Math.max(1, renderer.getPixelRatio() * 0.92) },
      dusk: toonShared.uDusk,
      paper: toonShared.uPaper,
    },
    vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse,tDepth,tInfo;
      uniform vec2 resolution;
      uniform float near,far,time,lineWidth,dusk;
      uniform vec3 ink,paper;
      varying vec2 vUv;
      float hash(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
      float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
      float viewDepth(vec2 p) {
        float d=texture2D(tDepth,p).r;
        return near*far/(far-d*(far-near));
      }
      void main() {
        vec4 colors=texture2D(tDiffuse,vUv);
        vec2 fragment=gl_FragCoord.xy;
        float unit=resolution.y;
        // Subtle calm hand-drawn nib wobble (spatial paper tooth + ultra-gentle organic boil)
        float boil=mod(floor(time*2.5),3.0);
        vec2 np=fragment/unit*9.5+boil*7.3;
        vec2 wobble=(vec2(vnoise(np),vnoise(np+41.3))-.5)*.28
          +(vec2(vnoise(np*3.6+7.0),vnoise(np*3.6+19.0))-.5)*.11;
        vec2 px=vec2(lineWidth)/resolution;
        vec2 uvBase=vUv+wobble*lineWidth/resolution;
        vec2 dirs[5]=vec2[5](vec2(0.),vec2(-1.,0.),vec2(1.,0.),vec2(0.,-1.),vec2(0.,1.));
        float depths[5],ids[5],contributions[5];vec3 normals[5];
        float nearest=far;float contribution=0.;
        for(int i=0;i<5;i++) {
          vec2 uv=uvBase+dirs[i]*px;
          vec4 info=texture2D(tInfo,uv);
          depths[i]=viewDepth(uv);
          ids[i]=texture2D(tDiffuse,uv).a;
          normals[i]=info.rgb*2.-1.;
          contributions[i]=info.a;
          if(depths[i]<nearest) {nearest=depths[i];contribution=info.a;}
        }
        // Keep starry sky & far space completely untouched by ink edges
        if(nearest>=far*.97) contribution=0.;
        float depthDelta=length(vec2(depths[1]-depths[2],depths[3]-depths[4]))/max(nearest,0.1);
        float normalDelta=length(vec2(distance(normals[1],normals[0])-distance(normals[2],normals[0]),distance(normals[3],normals[0])-distance(normals[4],normals[0])));
        float idDelta=length(vec2(ids[1]-ids[2],ids[3]-ids[4]));

        // Crisp storybook silhouette + architectural bevels & material lines (kept delicate even in overview!)
        float silhouette=smoothstep(.0085,.026,depthDelta);
        float detail=mix(.38,1.,1.-smoothstep(11.,36.,nearest));
        float crease=smoothstep(.42,.54,normalDelta)*.56*detail;
        float materialEdge=smoothstep(.0001,.00025,idDelta)*.42*detail;
        float fade=1.-smoothstep(68.,145.,nearest);
        float pressure=.94+.06*vnoise(fragment/unit*14.0+boil*5.3);

        // Protect luminous amber lanterns, windows & lighthouse beacon from getting choked by dark ink
        float luma=dot(colors.rgb,vec3(.2126,.7152,.0722));
        float glowGuard=1.-smoothstep(.92,1.85,luma)*.58;

        float line=clamp(silhouette+crease+materialEdge,0.,1.)*contribution*fade*glowGuard;
        vec3 color=mix(colors.rgb,ink,line*.88*pressure);

        // Subtle watercolor paper grain + delicate twilight vignette (preserves sky stars & moons)
        float isSky=step(far*.92,depths[0]);
        float fiber=vnoise(fragment*.48)*.6+vnoise(fragment*1.65+3.1)*.4;
        float blotch=vnoise(fragment/unit*2.5+5.0);
        float grain=hash(fragment+boil*13.0);
        float paperAmt=mix(1.,.42,isSky);
        color*=1.+((fiber-.5)*.022+(blotch-.5)*.018+(grain-.5)*.012)*paperAmt;

        // Warm subtle paper-tone lift on bright amber lights, cool velvety indigo edges
        vec2 centered=(vUv-.5)*vec2(resolution.x/resolution.y,1.)*.74;
        float vignette=smoothstep(.34,1.12,length(centered));
        color*=mix(vec3(1.),vec3(.82,.85,.93),vignette*mix(.24,.15,isSky));
        gl_FragColor=vec4(max(color,0.),1.);
      }`,
    depthTest: false, depthWrite: false,
  });
  const pass = new ShaderPass(ink, '__sceneSource');
  const originalRender = pass.render.bind(pass);
  let captured = false;
  const pixel = (buffer: WebGLRenderTarget, attachment = 0) => {
    const bytes = new Uint16Array(4);
    renderer.readRenderTargetPixels(buffer, Math.floor(buffer.width / 2), Math.floor(buffer.height / 2), 1, 1, bytes, undefined, attachment);
    return Array.from(bytes, DataUtils.fromHalfFloat);
  };
  pass.render = (r, write, read, dt, mask) => {
    ink.uniforms.tDiffuse.value = target.texture;
    ink.uniforms.tDepth.value = target.depthTexture;
    ink.uniforms.tInfo.value = target.textures[1];
    const source = import.meta.env.DEV && !captured ? { color: pixel(target), info: pixel(target, 1) } : undefined;
    originalRender(r, write, read, dt, mask);
    if (source) {
      captured = true;
      const worldEl = document.querySelector<HTMLElement>('#world');
      if (worldEl) {
        worldEl.dataset.renderEvidence = JSON.stringify({
          source, result: pixel(write), size: [target.width, target.height], samples: target.samples,
        });
      }
    }
  };
  composer.addPass(pass);
  composer.addPass(new OutputPass());
  composer.setSize(cssSize.x, cssSize.y);
  const frameStats = { calls: 0, triangles: 0, points: 0, shadowUpdates: 0 };
  let elapsed = 0, frame = 0;
  let waterWanted: () => boolean = () => true;
  return {
    refresh() { installSurfaceOutput(scene); },
    setWaterWanted(test: () => boolean) { waterWanted = test; },
    render(dt = 1 / 60) {
      elapsed += dt;
      ink.uniforms.time.value = elapsed;
      installSurfaceOutput(scene);
      const autoReset = renderer.info.autoReset;
      renderer.info.autoReset = false;
      renderer.info.reset();
      const shadowsEnabled = renderer.shadowMap.enabled;
      if (LOW_DETAIL) {
        renderer.shadowMap.autoUpdate = false;
        if (frame++ % 3 === 0) renderer.shadowMap.needsUpdate = true;
      }
      try {
        if (waterMeshes.length && waterWanted()) {
          const excluded = [...depthExcludedMeshes, ...GPU_SKINNED];
          const visible = excluded.map(mesh => mesh.visible);
          excluded.forEach(mesh => { mesh.visible = false; });
          const override = scene.overrideMaterial;
          scene.overrideMaterial = depthMaterial;
          renderer.shadowMap.enabled = false;
          try {
            renderer.setRenderTarget(waterDepth);
            renderer.render(scene, camera);
          } finally {
            renderer.shadowMap.enabled = shadowsEnabled;
            scene.overrideMaterial = override;
            excluded.forEach((mesh, i) => { mesh.visible = visible[i]; });
          }
        }
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
        renderer.setRenderTarget(null);
        composer.render();
      } finally {
        frameStats.calls = renderer.info.render.calls;
        frameStats.triangles = renderer.info.render.triangles;
        frameStats.points = renderer.info.render.points;
        frameStats.shadowUpdates = shadowsEnabled && (!LOW_DETAIL || (frame - 1) % 3 === 0) ? 1 : 0;
        renderer.info.autoReset = autoReset;
      }
    },
    stats() { return { ...frameStats }; },
    resize(width: number, height: number) {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(width, height);
      renderer.getDrawingBufferSize(resolution);
      target.setSize(resolution.x, resolution.y);
      waterDepth.setSize(resolution.x, resolution.y);
      waterMeshes.forEach(mesh => {
        const uniforms = (mesh.material as ShaderMaterial).uniforms;
        uniforms.uCameraNear.value = camera.near;
        uniforms.uCameraFar.value = camera.far;
      });
      ink.uniforms.near.value = camera.near;
      ink.uniforms.far.value = camera.far;
      ink.uniforms.lineWidth.value = Math.max(1, renderer.getPixelRatio() * 0.92);
    },
  };
}
