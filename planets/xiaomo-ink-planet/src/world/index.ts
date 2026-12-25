import {
  Color, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshDepthMaterial, Ray,
  RGBADepthPacking, SphereGeometry, Vector3, type WebGLRenderer,
} from 'three';
import { acceleratedRaycast, computeBoundsTree, type MeshBVH } from 'three-mesh-bvh';
import { dir, DISTRICTS, PLANET_RADIUS, SEA_RADIUS, type CatId } from '../chapter/data';
import type { SurfaceAnchor, World, WorldAnchors } from '../contracts';
import { createWaterMaterial } from '../art/water';
import { setTowns, toonShared } from '../art/toon';
import { LOW_DETAIL } from '../performance';
import { sphereTangent } from '../sphere';
import { atlasTexture } from './atlas';
import { Builder, type Ctx } from './context';
import { Ground } from './ground';
import { buildHalos, resetHalos } from './halos';
import { buildLandmarks } from './landmarks';
import { createWorldMaterials, GLOW } from './materials';
import { buildRooftops } from './rooftops';
import {
  BAMBOO_DIR, BRUSH_PEAK_NW, BRUSH_PEAK_SE, COURTYARD_DIR, groundPoint,
  KOIPOND_DIR, MOONPAVILION_DIR, PLUMLANE_DIR, terrainHeight,
} from './terrain';
import { buildTerrain, type PaintHook } from './terrainMesh';

export { terrainHeight };

function setupBounds(mesh: Mesh): void {
  mesh.geometry.computeBoundingBox();
  mesh.geometry.computeBoundingSphere();
  computeBoundsTree.call(mesh.geometry, { targetLeafSize: 8 });
  mesh.raycast = acceleratedRaycast;
}

function fallbackAnchor(lat: number, lon: number, faceLat = 42, faceLon = 6): SurfaceAnchor {
  const normal = dir(lat, lon);
  const position = groundPoint(normal, 0.04);
  const forward = sphereTangent(normal, dir(faceLat, faceLon).sub(normal));
  return { position, normal, forward };
}

const HORIZON_SLACK = Math.acos(PLANET_RADIUS / (PLANET_RADIUS + 7));
const WINDOW_WARM: [number, number, number] = [1.10, 0.85, 0.48];
const LANTERN_VERMILION: [number, number, number] = [1.34, 0.42, 0.24];

/** Create the complete 3D Chinese Ink-Wash Rooftop Cat Planet (`《小墨 · 水墨屋顶猫星球》`).
 * Synchronous (compatible with both `createWorld(renderer)` and `await createWorld(renderer)`). */
export function createWorld(_renderer?: WebGLRenderer): World {
  const group = new Group();
  group.name = 'XiaomoInkPlanetWorld';
  const dynamicGroup = new Group();
  dynamicGroup.name = 'WorldDynamic';
  resetHalos();

  const mats = createWorldMaterials();
  for (const m of [mats.solid, mats.detail, mats.foliage, mats.small]) {
    m.uniforms.uAtlas.value = atlasTexture;
  }

  const b = new Builder(23);
  const ground = new Ground(b);
  const paint: PaintHook[] = [];
  const ctx: Ctx = { b, ground, mats, group, dynamicGroup, paint };

  // Pure Song-Ming Xuan-paper flagstone & sumi-e slate hill terrain grading (`color.copy` completely
  // overrides legacy olive-green turf in `terrainMesh.ts` — ZERO muddy olive-beige void!)
  const xuanFlagBase = new Color('#e6e0d2');
  const paleGranite = new Color('#d5d0c4');
  const slateHill = new Color('#8c949c');
  const inkPeak = new Color('#474f58');
  const bambooMist = new Color('#c9d0c8');
  const pondBedSlate = new Color('#627782');

  paint.push((up, height, color) => {
    const pondAffinity = Math.max(0, (up.dot(KOIPOND_DIR) - 0.945) / 0.055);
    const bambooAffinity = Math.max(0, (up.dot(BAMBOO_DIR) - 0.92) / 0.08);
    const courtAffinity = Math.max(0, (up.dot(COURTYARD_DIR) - 0.92) / 0.08);
    const plumAffinity = Math.max(0, (up.dot(PLUMLANE_DIR) - 0.92) / 0.08);
    const moonAffinity = Math.max(0, (up.dot(MOONPAVILION_DIR) - 0.91) / 0.09);
    const brushPeakAffinity = Math.max(
      Math.max(0, (up.dot(BRUSH_PEAK_SE) - 0.935) / 0.065),
      Math.max(0, (up.dot(BRUSH_PEAK_NW) - 0.935) / 0.065),
    );

    if (height < SEA_RADIUS + 0.14) {
      color.copy(pondBedSlate).lerp(paleGranite, Math.max(0, (height - (SEA_RADIUS - 0.24)) / 0.42) * 0.35 * (1 - pondAffinity * 0.5));
      return;
    }

    // Crisp warm pale Xuan-paper stone base across the whole water-town globe
    const elev = Math.max(0, height - PLANET_RADIUS);
    const hillWave = 0.5 + 0.5 * Math.sin(up.x * 11.0 + up.z * 9.0) * Math.cos(up.y * 8.0);
    color.copy(paleGranite).lerp(xuanFlagBase, 0.42 + 0.36 * hillWave);

    // Subtle cool ink-wash darkening on elevated ridges & mountain crags
    if (elev > 0.72) {
      const rockT = Math.min(1, (elev - 0.72) / 1.45);
      color.lerp(slateHill, rockT * 0.58);
    }
    if (bambooAffinity > 0) color.lerp(bambooMist, bambooAffinity * 0.45);
    if (courtAffinity > 0 || plumAffinity > 0) color.lerp(xuanFlagBase, Math.max(courtAffinity, plumAffinity) * 0.45);
    if (brushPeakAffinity > 0) color.lerp(inkPeak, brushPeakAffinity * 0.68);
    if (moonAffinity > 0 && elev > 1.15) color.lerp(inkPeak, moonAffinity * 0.36);
  });

  // Build dense 360° Song-Ming roofscape fabric + bespoke landmarks + all quest anchors & 15 props
  buildRooftops(ctx);
  buildLandmarks(ctx);

  // Baseline ink-wash warm lantern & window glow channels
  mats.setGlow(GLOW.windows, WINDOW_WARM, 0.70);
  mats.setGlow(GLOW.lanterns, LANTERN_VERMILION, 0.96);
  mats.setGlow(GLOW.beacon, [1.28, 0.34, 0.24], 0.42);

  let moonSealLit = false;
  const setMoonSealLit = (lit: boolean) => {
    moonSealLit = lit;
    mats.setGlow(GLOW.lanterns, LANTERN_VERMILION, lit ? 1.40 : 0.96);
    mats.setGlow(GLOW.windows, WINDOW_WARM, lit ? 0.94 : 0.70);
    for (const fn of b.hooks.moonSeal) fn(lit);
  };

  const triggerKoiLeap = () => {
    for (const fn of b.hooks.koiLeap) fn();
  };

  buildHalos(ctx);

  // Spherical terrain mesh (44 icosahedron subdivisions at R=18) + painted flagstone ground cube map
  const terrain = buildTerrain(44, paint);
  mats.terrain.uniforms.uGroundPaint.value = ground.paint.bake();
  setTowns(
    mats.terrain,
    [
      ...DISTRICTS.map(d => ({ dir: dir(d.lat, d.lon), radius: 5.2 })),
      ...b.towns.slice(0, 18),
    ],
  );
  for (const chunk of terrain.chunks) {
    const mesh = new Mesh(chunk, mats.terrain);
    mesh.name = 'Terrain';
    group.add(mesh);
  }

  // Translucent serene ink-mirror Koi Pond water sphere (MRT-safe `overlayBlending`, koi visible underneath!)
  const water = new Mesh(new SphereGeometry(SEA_RADIUS, 72, 48), createWaterMaterial());
  water.name = 'InkPondWater';
  water.renderOrder = 2;
  water.userData.noOutline = true;
  water.userData.ignoreDepthPrepass = true;
  group.add(water);

  // Zone static/detail/foliage meshes with horizon culling
  let triangles = 0;
  const casters: { mesh: Mesh; dir: Vector3 }[] = [];
  const zoneMeshes: { mesh: Mesh; dir: Vector3; spread: number; fine: boolean }[] = [];
  const cutoutDepth = new MeshDepthMaterial({
    depthPacking: RGBADepthPacking,
    map: mats.foliage.uniforms.uAtlas.value,
    alphaTest: 0.5,
  });

  for (const zone of b.zones) {
    for (const [collector, material, name] of [
      [zone.solid, mats.solid, 'Solid'],
      [zone.detail, mats.detail, 'Detail'],
      [zone.foliage, mats.foliage, 'Foliage'],
      [zone.small, mats.small, 'Small'],
    ] as const) {
      const geometry = collector.build();
      if (!geometry) continue;
      const mesh = new Mesh(geometry, material);
      mesh.name = `${name}:${zone.id}`;
      if (geometry.getAttribute('uv') && (material === mats.solid || material === mats.foliage)) {
        mesh.customDepthMaterial = cutoutDepth;
      }
      group.add(mesh);
      triangles += collector.triangles;
      if (material === mats.solid || material === mats.foliage) casters.push({ mesh, dir: zone.dir });
      geometry.computeBoundingSphere();
      const sphere = geometry.boundingSphere!;
      const centre = sphere.center.length();
      zoneMeshes.push({
        mesh,
        dir: sphere.center.clone().normalize(),
        spread: centre > sphere.radius ? Math.asin(sphere.radius / centre) : Math.PI,
        fine: material === mats.small,
      });
    }
  }

  const settle = (a: SurfaceAnchor): SurfaceAnchor => {
    const normal = a.position.clone().normalize();
    return { position: a.position.clone(), normal, forward: sphereTangent(normal, a.forward) };
  };

  const cats: Record<CatId, SurfaceAnchor> = {
    baixuan: settle(b.cats.baixuan ?? fallbackAnchor(14, 46)),
    qingdai: settle(b.cats.qingdai ?? fallbackAnchor(-18, 24)),
    zhusha: settle(b.cats.zhusha ?? fallbackAnchor(10, -46)),
    jiaomo: settle(b.cats.jiaomo ?? fallbackAnchor(16, 148)),
  };

  const altar = settle(b.altar ?? fallbackAnchor(42, 6, 70, 6));
  const finaleCamPos = b.finaleCamPos?.clone() ?? altar.position.clone().addScaledVector(altar.forward, -2.2).addScaledVector(altar.normal, 1.0);
  const finaleLookAt = b.finaleLookAt?.clone() ?? altar.position.clone().addScaledVector(altar.forward, 0.9).addScaledVector(altar.normal, 0.65);

  const anchors: WorldAnchors = {
    spawn: settle(b.spawn ?? fallbackAnchor(0, 0)),
    cats,
    altar,
    finaleCamPos,
    finaleLookAt,
    questButterflies: b.questButterflies.map(settle),
    questKoiChime: settle(b.questKoiChime ?? fallbackAnchor(-18, 24)),
    questPlumZone: settle(b.questPlumZone ?? fallbackAnchor(10, -46)),
    questBrushDewdrops: b.questBrushDewdrops.map(settle),
    secretPages: b.secretPages.map(p => ({
      ...p,
      position: p.position.clone(),
      normal: p.position.clone().normalize(),
    })),
    paths: b.paths,
  };

  // Colliders: terrain + static structures (rooftops, stairs, arched bridge, arched brush deck, Moon Gates)
  const terrainCollider = new Mesh(terrain.geometry, new MeshBasicMaterial({ side: DoubleSide }));
  terrainCollider.name = 'TerrainCollider';
  terrainCollider.visible = false;
  setupBounds(terrainCollider);

  const obstacles: Mesh[] = [];
  const structureGeometry = b.structures.build();
  if (structureGeometry) {
    const structures = new Mesh(structureGeometry, new MeshBasicMaterial({ side: DoubleSide }));
    structures.name = 'Structures';
    structures.visible = false;
    setupBounds(structures);
    obstacles.push(structures);
  }
  const colliderMeshes = [terrainCollider, ...obstacles];

  const ray = new Ray();
  const bvh = terrain.geometry.boundsTree as MeshBVH;
  const sun = new Vector3();
  const viewDir = new Vector3();
  let camera: { position: Vector3 } | undefined;
  const firstTerrain = group.children.find(child => child.name === 'Terrain') as Mesh | undefined;
  if (firstTerrain) {
    const baseHook = firstTerrain.onBeforeRender;
    firstTerrain.onBeforeRender = function (r, sc, c, g, m, gr) {
      camera = c;
      baseHook.call(this, r, sc, c, g, m, gr);
    };
  }

  return {
    group,
    dynamicGroup,
    radius: PLANET_RADIUS,
    groundMeshes: [terrainCollider],
    obstacleMeshes: obstacles,
    colliderMeshes,
    spawnNormal: anchors.spawn.normal.clone(),
    anchors,
    props: b.props,
    pointLights: b.pointLights,
    setMoonSealLit,
    triggerKoiLeap,
    sampleRadius(normal) {
      const n = normal.clone().normalize();
      ray.set(new Vector3(0, 0, 0), n);
      const hit = bvh.raycastFirst(ray, DoubleSide);
      return hit ? hit.distance : terrainHeight(n);
    },
    isWater(position) {
      const len = position.length();
      if (len >= SEA_RADIUS + 0.08) return false;
      return terrainHeight(position.clone().normalize()) < SEA_RADIUS;
    },
    setView(position?: Vector3) {
      if (position) toonShared.uFocus.value.copy(position);
    },
    update(time, dt) {
      for (const run of b.hooks.updaters) run(time, dt, camera?.position);
      sun.copy(toonShared.uLightPosition.value).normalize();
      if (camera) {
        const distance = camera.position.length();
        const far = distance > PLANET_RADIUS + 16;
        const reach = Math.acos(Math.min(1, PLANET_RADIUS / Math.max(distance, PLANET_RADIUS))) + HORIZON_SLACK;
        viewDir.copy(camera.position).normalize();
        for (const zone of zoneMeshes) {
          const angle = Math.acos(Math.min(1, Math.max(-1, zone.dir.dot(viewDir))));
          const show = zone.fine ? !far && angle < reach * (LOW_DETAIL ? 0.45 : 0.6) + zone.spread : angle < reach + zone.spread;
          if (zone.mesh.visible !== show) zone.mesh.visible = show;
        }
      }
      const near = camera && camera.position.length() < PLANET_RADIUS + 16;
      if (near) viewDir.copy(camera!.position).normalize();
      for (const caster of casters) {
        const cast = caster.dir.dot(sun) > -0.05 && (near ? caster.dir.dot(viewDir) > 0.45 : !LOW_DETAIL);
        if (caster.mesh.castShadow !== cast) caster.mesh.castShadow = cast;
      }
    },
    stats() {
      const out: Record<string, number> = {
        colliders: colliderMeshes.length,
        staticTriangles: triangles,
        structureTriangles: b.structures.positions.length / 9,
        terrainTriangles: terrain.geometry.getAttribute('position').count / 3,
        pointLights: b.pointLights.length,
        props: b.props.length,
        questButterflies: anchors.questButterflies.length,
        questBrushDewdrops: anchors.questBrushDewdrops.length,
        secretPages: anchors.secretPages.length,
        zoneMeshes: zoneMeshes.length,
        moonSealLit: moonSealLit ? 1 : 0,
      };
      for (const zone of b.zones) {
        out[`tri:${zone.id}`] = zone.solid.triangles + zone.detail.triangles + zone.foliage.triangles + zone.small.triangles;
      }
      return out;
    },
  };
}
