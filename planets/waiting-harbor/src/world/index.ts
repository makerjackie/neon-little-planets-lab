import { DoubleSide, Group, Mesh, MeshBasicMaterial, MeshDepthMaterial, Ray, RGBADepthPacking, SphereGeometry, Vector3 } from 'three';
import { acceleratedRaycast, computeBoundsTree, type MeshBVH } from 'three-mesh-bvh';
import {
  dir, DISTRICTS, INTERACT_HINTS, NPC_PLACEMENTS, PLANET_RADIUS, SEA_RADIUS, SPAWN,
  type InteractId, type NpcId,
} from '../chapter/data';
import type { SurfaceAnchor, World, WorldAnchors, WorldDynamicHandles } from '../contracts';
import { createWaterMaterial } from '../art/water';
import { setTowns, toonShared } from '../art/toon';
import { LOW_DETAIL } from '../performance';
import { sphereTangent } from '../sphere';
import { Builder, type Ctx } from './context';
import { Ground } from './ground';
import { createWorldMaterials, GLOW } from './materials';
import { buildSeaBlockers, buildTerrain, type PaintHook } from './terrainMesh';
import { groundPoint, terrainHeight } from './terrain';
import { buildHalos, resetHalos } from './halos';
import { loadAtlas } from './atlas';
import { buildHarbor } from './harbor';
import { buildLighthouse } from './lighthouse';
import { buildClocktower } from './clocktower';
import { buildFoliage } from './foliage';
import { buildTown } from './town';
import { buildBackVillage } from './backvillage';
import { buildRoads } from './roads';
import { buildProps } from './props';

function setupBounds(mesh: Mesh): void {
  mesh.geometry.computeBoundingBox();
  mesh.geometry.computeBoundingSphere();
  computeBoundsTree.call(mesh.geometry, { targetLeafSize: 8 });
  mesh.raycast = acceleratedRaycast;
}

function hintAnchor(lat: number, lon: number, faceLat?: number, faceLon?: number, lift = 0): SurfaceAnchor {
  const normal = dir(lat, lon);
  const position = groundPoint(normal).addScaledVector(normal, lift);
  const toward = faceLat === undefined ? new Vector3(0, 0, -1) : dir(faceLat, faceLon!).sub(normal);
  return { position, normal, forward: sphereTangent(normal, toward) };
}

export { terrainHeight };

const HORIZON_SLACK = Math.acos(PLANET_RADIUS / (PLANET_RADIUS + 6));
const WINDOW_WARM: [number, number, number] = [1.22, 0.86, 0.44];
const LANTERN_AMBER: [number, number, number] = [1.35, 0.88, 0.36];

export async function createWorld(): Promise<World> {
  const group = new Group();
  group.name = 'WaitingHarborWorld';
  const dynamicGroup = new Group();
  dynamicGroup.name = 'WorldDynamic';
  resetHalos();

  const mats = createWorldMaterials();
  await loadAtlas(texture => {
    for (const m of [mats.solid, mats.detail, mats.foliage, mats.small]) m.uniforms.uAtlas.value = texture;
  });

  const b = new Builder(17);
  const ground = new Ground(b);
  const paint: PaintHook[] = [];
  const ctx: Ctx = { b, ground, mats, group, dynamicGroup, paint };

  // Assemble all districts & networks
  buildRoads(ctx);
  buildHarbor(ctx);
  buildLighthouse(ctx);
  buildClocktower(ctx);
  buildTown(ctx);
  buildBackVillage(ctx);
  buildFoliage(ctx);
  buildProps(ctx);

  // Baseline twilight harbor lighting channels
  const applyTwilight = (twilight: number) => {
    const level = Math.min(1, Math.max(0.2, twilight));
    mats.setGlow(GLOW.windows, WINDOW_WARM, 0.92 * level);
    mats.setGlow(GLOW.lanterns, LANTERN_AMBER, 1.15 * level);
    mats.setGlow(GLOW.harbor, LANTERN_AMBER, 0.95 * level);
    mats.setGlow(GLOW.boat, LANTERN_AMBER, 0.9 * level);
    mats.setGlow(GLOW.hearth, [1.25, 0.72, 0.34], 0.85 * level);
    mats.setGlow(GLOW.starflowers, [1.1, 1.0, 0.55], 0.5 * level);
    mats.setGlow(GLOW.skyLantern, LANTERN_AMBER, 1.25 * level);
  };
  applyTwilight(0.9);
  b.onTime(applyTwilight);
  b.onUpdate(time => {
    mats.setGlow(GLOW.hint, [1.35, 1.05, 0.52], 0.42 + 0.32 * Math.sin(time * 3.1));
  });

  buildHalos(ctx);

  // Terrain mesh (44 icosahedron subdivisions at R=18) + painted ground cube map
  const terrain = buildTerrain(44, paint);
  mats.terrain.uniforms.uGroundPaint.value = ground.paint.bake();
  setTowns(
    mats.terrain,
    DISTRICTS.map(d => ({ dir: dir(d.lat, d.lon), radius: (d.extent * Math.PI / 180) * PLANET_RADIUS * 0.55 })),
  );
  for (const chunk of terrain.chunks) {
    const mesh = new Mesh(chunk, mats.terrain);
    mesh.name = 'Terrain';
    group.add(mesh);
  }

  // Sea blockers prevent walking into deep cove water except where piers open
  const seaWalls = buildSeaBlockers(terrain.geometry, pt => b.openings.some(test => test(pt)));
  if (seaWalls.length) b.structures.addWorldTriangles(seaWalls);

  // Ocean sphere
  const water = new Mesh(new SphereGeometry(SEA_RADIUS, 72, 48), createWaterMaterial());
  water.name = 'HarborOcean';
  group.add(water);

  // Zone meshes with horizon culling
  let triangles = 0;
  const casters: { mesh: Mesh; dir: Vector3 }[] = [];
  const zoneMeshes: { mesh: Mesh; dir: Vector3; spread: number; fine: boolean; detail: boolean }[] = [];
  const cutoutDepth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, map: mats.foliage.uniforms.uAtlas.value, alphaTest: 0.5 });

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

  const settle = (a: SurfaceAnchor): SurfaceAnchor => {
    const normal = a.position.clone().normalize();
    return { position: a.position, normal, forward: sphereTangent(normal, a.forward) };
  };

  const interacts = {} as Record<InteractId, SurfaceAnchor>;
  for (const [id, hint] of Object.entries(INTERACT_HINTS) as [InteractId, (typeof INTERACT_HINTS)[InteractId]][]) {
    interacts[id] = settle(b.interacts[id] ?? hintAnchor(hint.lat, hint.lon, hint.faceLat, hint.faceLon));
  }
  const npcs = {} as Record<NpcId, SurfaceAnchor>;
  for (const npc of NPC_PLACEMENTS) {
    npcs[npc.id] = settle(b.npcs[npc.id] ?? hintAnchor(npc.lat, npc.lon, npc.faceLat, npc.faceLon));
  }
  const anchors: WorldAnchors = {
    spawn: settle(b.spawn ?? hintAnchor(SPAWN.lat, SPAWN.lon, SPAWN.faceLat, SPAWN.faceLon)),
    interacts,
    npcs,
    paths: b.paths,
  };

  const handles: WorldDynamicHandles = {
    setRopeState(index, untied) { for (const fn of b.hooks.rope) fn(index, untied); },
    setBoatSailProgress(t) { for (const fn of b.hooks.boatSail) fn(t); },
    setClockFreed(freed) { for (const fn of b.hooks.clockFreed) fn(freed); },
    setBeaconOpen(open) { for (const fn of b.hooks.beaconOpen) fn(open); },
    pointLights: b.pointLights,
    interactAnchors: interacts,
    npcAnchors: npcs,
  };

  // Colliders: terrain + static structures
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
    handles,
    sampleRadius(normal) {
      ray.set(new Vector3(0, 0, 0), normal.clone().normalize());
      const hit = bvh.raycastFirst(ray, DoubleSide);
      return hit ? hit.distance : terrainHeight(normal.clone().normalize());
    },
    isWater(point) {
      return point.length() < SEA_RADIUS + 0.05 && terrainHeight(point.clone().normalize()) < SEA_RADIUS;
    },
    setView() {},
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
          const show = zone.fine ? !far && angle < reach * (LOW_DETAIL ? 0.4 : 0.55) + zone.spread : angle < reach + zone.spread;
          if (zone.mesh.visible !== show) zone.mesh.visible = show;
        }
      }
      const near = camera && camera.position.length() < PLANET_RADIUS + 16;
      if (near) viewDir.copy(camera!.position).normalize();
      for (const caster of casters) {
        const cast = caster.dir.dot(sun) > -0.05 && (near ? caster.dir.dot(viewDir) > 0.5 : !LOW_DETAIL);
        if (caster.mesh.castShadow !== cast) caster.mesh.castShadow = cast;
      }
    },
    setTime(twilight) { for (const run of b.hooks.time) run(twilight); },
    stats() {
      const out: Record<string, number> = {
        colliders: colliderMeshes.length,
        staticTriangles: triangles,
        structureTriangles: b.structures.positions.length / 9,
        terrainTriangles: terrain.geometry.getAttribute('position').count / 3,
        pointLights: b.pointLights.length,
      };
      for (const zone of b.zones) out[`tri:${zone.id}`] = zone.solid.triangles + zone.detail.triangles + zone.foliage.triangles + zone.small.triangles;
      return out;
    },
  };
}
