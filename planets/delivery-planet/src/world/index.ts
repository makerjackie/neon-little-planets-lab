import {
  Color, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshDepthMaterial, Ray, RGBADepthPacking,
  SphereGeometry, Vector3, type WebGLRenderer,
} from 'three';
import { acceleratedRaycast, computeBoundsTree, type MeshBVH } from 'three-mesh-bvh';
import { dir, DISTRICTS, PLANET_RADIUS, SEA_RADIUS, type StationId } from '../chapter/data';
import type { SurfaceAnchor, World, WorldAnchors } from '../contracts';
import { createWaterMaterial } from '../art/water';
import { setTowns, toonShared } from '../art/toon';
import { LOW_DETAIL } from '../performance';
import { sphereTangent } from '../sphere';
import { Builder, type Ctx } from './context';
import { Ground } from './ground';
import { createWorldMaterials, GLOW } from './materials';
import { buildTerrain, type PaintHook } from './terrainMesh';
import { groundPoint, terrainHeight } from './terrain';
import { buildHalos, resetHalos } from './halos';
import { loadAtlas } from './atlas';
import { buildRoads } from './roads';
import { buildDistricts } from './districts';
import { noise3 } from './groundPaint';

const REQUIRED_STATIONS: StationId[] = [
  'shop_bbq',
  'shop_coffee',
  'shop_noodle',
  'shop_store',
  'drop_village',
  'drop_cbd',
  'drop_subway',
  'drop_apartments',
  'drop_coast',
  'drop_market_roof',
];

function setupBounds(mesh: Mesh): void {
  mesh.geometry.computeBoundingBox();
  mesh.geometry.computeBoundingSphere();
  computeBoundsTree.call(mesh.geometry, { targetLeafSize: 8 });
  mesh.raycast = acceleratedRaycast;
}

export { terrainHeight };

const HORIZON_SLACK = Math.acos(PLANET_RADIUS / (PLANET_RADIUS + 8));

/** Build the dense 3D Miniature Chinese Night-City Spherical Planet (`《深夜外卖模拟小星球 · 袋鼠快送》`). */
export async function createWorld(_renderer?: WebGLRenderer): Promise<World> {
  const group = new Group();
  group.name = 'DeliveryPlanetWorld';
  const dynamicGroup = new Group();
  dynamicGroup.name = 'WorldDynamic';
  resetHalos();

  const mats = createWorldMaterials();
  await loadAtlas(texture => {
    for (const m of [mats.solid, mats.detail, mats.foliage, mats.small]) {
      m.uniforms.uAtlas.value = texture;
    }
  });

  const b = new Builder(29);
  const ground = new Ground(b);
  const paint: PaintHook[] = [];
  const ctx: Ctx = { b, ground, mats, group, dynamicGroup, paint };

  // Zero-Lawn Urban Ground PaintHook: replace ALL dry-land green grass vertex colors with warm
  // granite/concrete plaza tones so ZERO green golf-course voids ever exist anywhere on the planet!
  const urbanSlateA = new Color('#6c7280');
  const urbanSlateB = new Color('#585f6f');
  const urbanWarm = new Color('#777576');
  const coastalStone = new Color('#8c887d');
  paint.push((up, height, color) => {
    if (height < SEA_RADIUS + 0.14) return;
    const n1 = noise3(up.x * 7.2, up.y * 7.2, up.z * 7.2);
    const n2 = noise3(up.x * 16.5 + 3.1, up.y * 16.5 - 2.4, up.z * 16.5 + 5.7);
    if (height < SEA_RADIUS + 0.30) {
      const t = (height - (SEA_RADIUS + 0.14)) / 0.16;
      color.copy(coastalStone).lerp(urbanSlateA, t);
    } else {
      color.copy(urbanSlateB).lerp(urbanSlateA, 0.35 + 0.65 * n1);
      if (n2 > 0.56) color.lerp(urbanWarm, (n2 - 0.56) * 0.72);
    }
  });

  // 1) Continuous looping asphalt ring road, cross avenues, 64-pt trafficLoop, streetlamps & 3 sleek ramps
  buildRoads(ctx);

  // 2) All 6 bustling districts, 55+ shoulder-to-shoulder buildings, single-draw-call neon sign atlas & 10 stations
  const neonSigns = buildDistricts(ctx);
  const signAtlasMesh = neonSigns.buildMesh();
  if (signAtlasMesh) {
    group.add(signAtlasMesh);
  }

  // 3) Luminous late-night city emissive glow channels + smooth midnight rush-hour boost
  let rushTarget = 0;
  let rushCurrent = 0;
  toonShared.uRushHour.value = 0;

  const applyGlowLevels = (time: number, rush: number) => {
    const r = 1 + rush * 0.28;
    const warmR = 1 + rush * 0.34;
    mats.setGlow(GLOW.windows, [1.26, 0.92, 0.44], 0.96 * warmR);
    mats.setGlow(GLOW.lanterns, [1.40, 0.88, 0.34], 1.18 * warmR);
    mats.setGlow(GLOW.beacon, [1.48, 1.20, 0.56], 1.38 * r);
    mats.setGlow(GLOW.clockface, [0.38, 1.16, 1.26], 0.96 * r);
    mats.setGlow(GLOW.harbor, [0.30, 1.28, 0.86], 1.14 * r);
    mats.setGlow(GLOW.boat, [1.38, 0.90, 0.38], 1.12 * warmR);
    mats.setGlow(GLOW.starflowers, [1.38, 0.38, 0.70], 1.18 * warmR);
    mats.setGlow(GLOW.skyLantern, [1.42, 0.52, 0.26], 1.20 * warmR);
    mats.setGlow(GLOW.hearth, [1.24, 0.96, 0.34], 0.54 * (1 + rush * 0.25));
    mats.setGlow(GLOW.hint, [1.40, 1.12, 0.36], (0.68 + 0.38 * Math.sin(time * 3.8)) * (1 + rush * 0.25));
  };
  applyGlowLevels(0, 0);

  b.onUpdate((time, dt) => {
    const step = 1 - Math.exp(-Math.max(0, dt) * 2.8);
    rushCurrent += (rushTarget - rushCurrent) * step;
    if (Math.abs(rushTarget - rushCurrent) < 0.002) rushCurrent = rushTarget;
    toonShared.uRushHour.value = rushCurrent;
    applyGlowLevels(time, rushCurrent);
  });

  // MRT-safe additive billboard light halos around streetlamps, lanterns & neon signs
  buildHalos(ctx);

  // 4) Smooth drivable terrain mesh (44 subdivisions at R=19) + baked asphalt/sidewalk/plaza cube map
  const terrain = buildTerrain(44, paint);
  mats.terrain.uniforms.uGroundPaint.value = ground.paint.bake();
  setTowns(
    mats.terrain,
    DISTRICTS.map(d => ({ dir: dir(d.lat, d.lon), radius: 6.2 })),
  );
  for (const chunk of terrain.chunks) {
    const mesh = new Mesh(chunk, mats.terrain);
    mesh.name = 'Terrain';
    group.add(mesh);
  }

  // NOTE: ZERO sea blockers! The southern coastal cove is intentionally shallow (depth <= 0.24u, slope < 14°)
  // so scooters can splash in and drive cleanly back out with zero invisible traps.

  // 5) Luminous turquoise shallow cove water shell
  const water = new Mesh(new SphereGeometry(SEA_RADIUS, 72, 48), createWaterMaterial());
  water.name = 'CityCoveOcean';
  group.add(water);

  // 6) Batched city district zone meshes with horizon culling
  let triangles = 0;
  const casters: { mesh: Mesh; dir: Vector3 }[] = [];
  const zoneMeshes: { mesh: Mesh; dir: Vector3; spread: number; fine: boolean; detail: boolean }[] = [];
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
        detail: material === mats.detail,
      });
    }
  }

  // 7) Validate and settle Spawn + ALL 10 Required StationId Anchors
  const settle = (a: SurfaceAnchor): SurfaceAnchor => {
    const normal = a.position.clone().normalize();
    return { position: a.position.clone(), normal, forward: sphereTangent(normal, a.forward) };
  };

  const stations = {} as Record<StationId, SurfaceAnchor>;
  for (const id of REQUIRED_STATIONS) {
    const authored = b.stations[id];
    if (!authored) {
      throw new Error(`Missing required delivery station anchor: ${id}`);
    }
    stations[id] = settle(authored);
  }

  const defaultSpawnNormal = dir(0, -10);
  const spawn = settle(
    b.spawn ?? {
      position: groundPoint(defaultSpawnNormal).addScaledVector(defaultSpawnNormal, 0.03),
      normal: defaultSpawnNormal,
      forward: sphereTangent(defaultSpawnNormal, dir(0, 5).sub(defaultSpawnNormal)),
    },
  );

  const anchors: WorldAnchors = {
    spawn,
    stations,
    ramps: b.ramps,
    trafficLoop: b.trafficLoop.map(p => p.clone()),
    paths: b.paths,
  };

  // 8) Colliders: smooth terrain + static structures & welded ramps/stairs/boardwalk
  const terrainCollider = new Mesh(terrain.geometry, new MeshBasicMaterial({ side: DoubleSide }));
  terrainCollider.name = 'TerrainCollider';
  terrainCollider.visible = false;
  setupBounds(terrainCollider);

  const obstacles: Mesh[] = [];
  const structureGeometry = b.structures.build();
  if (structureGeometry) {
    const structures = new Mesh(structureGeometry, new MeshBasicMaterial());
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
  let viewPosition: Vector3 | undefined;

  const firstTerrain = group.children.find(child => child.name === 'Terrain') as Mesh | undefined;
  if (firstTerrain) {
    const baseHook = firstTerrain.onBeforeRender;
    firstTerrain.onBeforeRender = function (r, sc, c, g, m, gr) {
      viewPosition = c.position;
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
    pointLights: b.pointLights,
    setRushHour(active: boolean) {
      rushTarget = active ? 1 : 0;
    },
    sampleRadius(normal) {
      ray.set(new Vector3(0, 0, 0), normal.clone().normalize());
      const hit = bvh.raycastFirst(ray, DoubleSide);
      return hit ? hit.distance : terrainHeight(normal.clone().normalize());
    },
    isWater(point) {
      return point.length() < SEA_RADIUS + 0.05 && terrainHeight(point.clone().normalize()) < SEA_RADIUS;
    },
    setView(position) {
      if (position) viewPosition = position;
    },
    update(time, dt) {
      for (const run of b.hooks.updaters) run(time, dt, viewPosition);
      sun.copy(toonShared.uLightPosition.value).normalize();
      if (viewPosition) {
        const distance = viewPosition.length();
        const far = distance > PLANET_RADIUS + 16;
        const reach = Math.acos(Math.min(1, PLANET_RADIUS / Math.max(distance, PLANET_RADIUS))) + HORIZON_SLACK;
        viewDir.copy(viewPosition).normalize();
        for (const zone of zoneMeshes) {
          const angle = Math.acos(Math.min(1, Math.max(-1, zone.dir.dot(viewDir))));
          const show = zone.fine ? !far && angle < reach * (LOW_DETAIL ? 0.45 : 0.6) + zone.spread : angle < reach + zone.spread;
          if (zone.mesh.visible !== show) zone.mesh.visible = show;
        }
      }
      const near = viewPosition && viewPosition.length() < PLANET_RADIUS + 16;
      if (near) viewDir.copy(viewPosition!).normalize();
      for (const caster of casters) {
        const cast = caster.dir.dot(sun) > -0.05 && (near ? caster.dir.dot(viewDir) > 0.45 : !LOW_DETAIL);
        if (caster.mesh.castShadow !== cast) caster.mesh.castShadow = cast;
      }
    },
    stats() {
      let meshCount = 0;
      group.traverse(obj => { if ((obj as Mesh).isMesh) meshCount++; });
      dynamicGroup.traverse(obj => { if ((obj as Mesh).isMesh) meshCount++; });
      const out: Record<string, number> = {
        colliders: colliderMeshes.length,
        meshes: meshCount,
        buildings: b.buildings,
        neonSigns: neonSigns.count,
        trafficLoopPoints: anchors.trafficLoop.length,
        staticTriangles: Math.round(triangles),
        structureTriangles: Math.round(b.structures.positions.length / 9),
        terrainTriangles: Math.round(terrain.geometry.getAttribute('position').count / 3),
        pointLights: b.pointLights.length,
        stations: REQUIRED_STATIONS.length,
        ramps: b.ramps.length,
      };
      for (const zone of b.zones) {
        out[`tri:${zone.id}`] = Math.round(zone.solid.triangles + zone.detail.triangles + zone.foliage.triangles + zone.small.triangles);
      }
      return out;
    },
  };
}
