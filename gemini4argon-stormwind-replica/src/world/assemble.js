import { CollisionWorld } from '../core/collision.js';
import { GeometryBatcher } from '../core/batcher.js';
import { createMaterialLibrary } from '../core/materials.js';
import { buildTerrain } from './terrain.js';
import { buildWalls } from './walls.js';
import { buildHouses } from './houses.js';
import { buildLandmarks } from './landmarks.js';
import { buildAtmosphereAndProps } from './atmosphere.js';

export function assembleStormwindWorld({
  visual = true,
  scene = null,
  roofGroup = null,
} = {}) {
  const collision = new CollisionWorld();
  const materials = visual ? createMaterialLibrary() : null;
  const batcher = new GeometryBatcher(materials, collision, { visual });
  const lightRegistry = [];

  const terrainRes = buildTerrain(batcher, collision, scene, lightRegistry);
  buildWalls(batcher, collision, lightRegistry);
  const interiorGroups = buildHouses(batcher, collision, scene, roofGroup, lightRegistry);
  const animatedObjects = buildLandmarks(batcher, collision, scene, roofGroup, lightRegistry);
  const atmosRes = buildAtmosphereAndProps(batcher, collision, scene, lightRegistry);

  const batchStats = visual ? batcher.flush(scene, roofGroup) : batcher.stats;

  return {
    collision,
    materials,
    batcher,
    batchStats,
    lightRegistry,
    interiorGroups,
    animatedObjects,
    waterMesh: terrainRes.waterMesh,
    waterMat: terrainRes.waterMat,
    particleSystem: atmosRes.particleSystem,
  };
}
