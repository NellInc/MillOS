/**
 * Procedural textures the scene chunk's own modules build at evaluation, one
 * recipe each, beside `sharedTextureRecipes.ts` (which covers
 * `sharedMaterials.ts`). After the shared bake landed, evaluating the scene
 * chunk still spent ~1.1 s of its ~1.5 s long task generating these on the
 * main thread: the factory floor macro pair, the floor detail concrete, the
 * vertical machine ORM, the placard atlas and the machine metal maps.
 *
 * Each recipe is the exact call its consumer makes, so it lands on the same
 * `getTexture` key and the consumer's call becomes a cache hit:
 *
 *   factoryFloorMacro    OptimizedFactoryInfrastructure `FLOOR_MACRO`
 *   floorDetailConcrete  OptimizedFactoryInfrastructure `FLOOR_DETAIL_ALBEDO`
 *   machineOrmVertical   machineSurfaces `SKIN_ORM`, OptimizedFactoryInfrastructure
 *                        `STRUCTURAL_ORM`, OpenDockOpening, FactoryExterior
 *   machineDecalAtlas    machineDecals `MACHINE_DECAL_MATERIAL`
 *   enamelOrm, galvanized*, millSkinNormal   machineSurfaces
 *   floorAggregateNormal OptimizedFactoryInfrastructure `FLOOR_AGGREGATE_NORMAL`
 *
 * The lazily loaded exterior chunks (FactoryExterior with its foliage, TruckBay)
 * evaluate after the bake too, and generated another ~0.4 s at evaluation:
 *
 *   tankFarmPad*         FactoryExterior `TANK_FARM_PAD_MATERIAL`
 *   broadleaf*, needle*, leafRoughness, grassBlades, mulch   InstancedFoliage
 *   flourSackPrint       flourSacks `FLOUR_STRIPE_MATERIAL` (TruckBay, conveyors)
 *
 * A recipe whose consumer changes its arguments simply stops matching: the
 * consumer generates on the main thread as before, and nothing renders
 * differently. Keep this module free of React, materials and DOM access: the
 * bake worker imports it.
 */
import {
  generateGalvanizedNormal,
  generateGalvanizedORM,
  generateMachineORM,
} from '../textures/brushedMetal';
import { artOn } from '../runtime/artSwitches';
import { millFrontageMaps } from '../textures/brick';
import { generateConcrete } from '../textures/concrete';
import { getFloorMacroMaps } from '../textures/factoryFloorMacro';
import { hallBrickMap, hallPaintedBrickMap } from '../textures/hallBrick';
import { millBrickMap, millBrickNormal } from '../textures/millBrick';
import { generateProceduralNormal } from '../textures/normalGenerator';
import { generateEnamelORM } from '../textures/paintedMetal';
import { getMachineDecalAtlas } from '../components/machines/machineDecalAtlas';
import {
  generateContainmentPad,
  generateContainmentPadRoughness,
} from '../textures/containmentPad';
import { TANK_FARM_PAD_LAYOUT } from '../textures/tankFarmPad';
import {
  FOLIAGE_ATLAS_SIZE,
  generateGrassBladeAtlas,
  generateLeafAtlas,
  generateLeafNormal,
  generateLeafRoughness,
  generateMulchDecal,
} from '../textures/foliage';
import { getFlourSackMaps, getFlourSackPrint } from '../textures/grain';
import {
  getTerrainDirtTexture,
  getTerrainGrassTexture,
  getTerrainSurfaceMaps,
} from '../components/terrain/terrainTextures';
import { parishChurchGlass, parishChurchSheet } from '../textures/parishChurchTextures';
import { getRailwayStationTileMap, getRailwaySteamPuffMap } from '../textures/railwayStationTiles';
import {
  platformFlagsMap,
  platformFlagsNormal,
  stationRoofMap,
  stationRoofNormal,
} from '../textures/stationSurfaces';
import {
  generateGravelPathColor,
  generateGravelPathNormal,
  generateGravelPathRoughness,
} from '../textures/gravelPath';
import {
  generatePavedPathColor,
  generatePavedPathNormal,
  generatePavedPathRoughness,
} from '../textures/pavedPath';
import {
  generateCanalMasonryColor,
  generateCanalMasonryNormal,
  generateCanalMasonryRoughness,
} from '../textures/canalMasonry';
import {
  generateRailwayBallastColor,
  generateRailwayBallastNormal,
  generateRailwayBallastRoughness,
  generateSleeperWoodColor,
  generateSleeperWoodNormal,
  generateSleeperWoodRoughness,
} from '../textures/railwayBallast';
import { generateTarmacNormal } from '../textures/tarmacNormal';
import {
  getFacilityAtlas,
  getFacilityFinish,
  getFacilityRug,
} from '../components/facilities/facilityTextures';
import {
  generateVesselShellMaps,
  storageTankShellLayout,
  storageTankShellSeed,
} from '../textures/vesselShell';
import {
  getAllotmentTextures,
  getFountainWaterTextures,
  getLockGateTextures,
  getMarketFruitTextures,
  getSouvenirFabricTextures,
  getSouvenirWoodTexture,
} from '../textures/scenerySurfaceMaps';

/** Listed slowest first (startup profile, main thread under load). */
export const SCENE_TEXTURE_RECIPES = {
  factoryFloorMacro: () => getFloorMacroMaps(),
  floorDetailConcrete: () => generateConcrete(512, 512, false, false),
  machineOrmVertical: () => generateMachineORM(512, 'vertical', 96),
  machineDecalAtlas: () => getMachineDecalAtlas(),
  floorAggregateNormal: () => generateProceduralNormal(512, 1, 26),
  enamelOrm: () => generateEnamelORM(),
  galvanizedOrm: () => generateGalvanizedORM(),
  galvanizedNormalCorrugated: () => generateGalvanizedNormal(true),
  galvanizedNormalFlat: () => generateGalvanizedNormal(false),
  // One recipe: the hall's brick is drawn from the frontage's, and the worker
  // gives a recipe's texels away as soon as it is done.
  millFrontage: () => ({
    ...millFrontageMaps(),
    hallBrick: hallBrickMap(),
    ...(artOn('finBrick') && { millBrick: millBrickMap(), millBrickNormal: millBrickNormal() }),
  }),
  hallPaintedBrick: () => hallPaintedBrickMap(),
  millSkinNormal: () => generateProceduralNormal(256, 0.18, 24),
  // Exterior chunks, slowest first.
  parishChurch: () => ({ ...parishChurchSheet(), glass: parishChurchGlass() }),
  tankFarmPadColor: () => generateContainmentPad(TANK_FARM_PAD_LAYOUT),
  broadleafAtlas: () => generateLeafAtlas(FOLIAGE_ATLAS_SIZE.broadleaf, 'broadleaf'),
  tankFarmPadRoughness: () => generateContainmentPadRoughness(TANK_FARM_PAD_LAYOUT),
  broadleafNormal: () => generateLeafNormal(FOLIAGE_ATLAS_SIZE.broadleaf, 'broadleaf'),
  needleAtlas: () => generateLeafAtlas(FOLIAGE_ATLAS_SIZE.needle, 'needle'),
  needleNormal: () => generateLeafNormal(FOLIAGE_ATLAS_SIZE.needle, 'needle'),
  leafRoughness: () => generateLeafRoughness(256),
  grassBlades: () => generateGrassBladeAtlas(256),
  mulch: () => generateMulchDecal(128),
  flourSackPrint: () => getFlourSackPrint(),
  // Built at mount rather than at evaluation, but on the same startup path:
  // the terrain's maps (TerrainGround) and the conveyor sack cloth and spout
  // relief (texturePreloader, ConveyorSystem, SpoutingSystem).
  terrainSurfaceMaps: () => getTerrainSurfaceMaps(),
  terrainDirt: () => getTerrainDirtTexture(),
  terrainDirtDetail: () => getTerrainDirtTexture(true),
  terrainGrass: () => getTerrainGrassTexture(),
  flourSackCloth: () => getFlourSackMaps(),
  spoutDetailNormal: () => generateProceduralNormal(256, 0.12, 16),
  // FactoryExterior's Riverside station: its roof tiles and its platforms' flags
  // (stationFinishMaterials; before finStation, RailwayStation `ROOF_MATERIAL`).
  railwayStationTiles: () =>
    artOn('finStation')
      ? {
          map: stationRoofMap(),
          normalMap: stationRoofNormal(),
          flags: platformFlagsMap(),
          flagsNormal: platformFlagsNormal(),
        }
      : getRailwayStationTileMap(),
  // RailwayTrain's steam billboards (`STEAM_MATERIAL`).
  railwaySteamPuff: () => getRailwaySteamPuffMap(),
  // Exterior landscape paving, gravel, canal ashlar, railway ballast/sleepers, and tarmac normal.
  gravelPathColor: () => generateGravelPathColor(512),
  gravelPathNormal: () => generateGravelPathNormal(512),
  gravelPathRoughness: () => generateGravelPathRoughness(512),
  pavedPathColor: () => generatePavedPathColor(512),
  pavedPathNormal: () => generatePavedPathNormal(512),
  pavedPathRoughness: () => generatePavedPathRoughness(512),
  canalMasonryColor: () => generateCanalMasonryColor(512),
  canalMasonryNormal: () => generateCanalMasonryNormal(512),
  canalMasonryRoughness: () => generateCanalMasonryRoughness(512),
  railwayBallastColor: () => generateRailwayBallastColor(512),
  railwayBallastNormal: () => generateRailwayBallastNormal(512),
  railwayBallastRoughness: () => generateRailwayBallastRoughness(512),
  sleeperWoodColor: () => generateSleeperWoodColor(256),
  sleeperWoodNormal: () => generateSleeperWoodNormal(256),
  sleeperWoodRoughness: () => generateSleeperWoodRoughness(256),
  tarmacAggregateNormal: () => generateTarmacNormal(512),
  // Staff facilities pure-CPU RGBA textures (atlas, rug, and 9 tiled finishes).
  facilityAtlas: () => getFacilityAtlas(),
  facilityRug: () => getFacilityRug(),
  facilityBlockwork: () => getFacilityFinish('blockwork'),
  facilityOakBoards: () => getFacilityFinish('oakBoards'),
  facilityOakVeneer: () => getFacilityFinish('oakVeneer'),
  facilityFloorTile: () => getFacilityFinish('floorTile'),
  facilitySafetyVinyl: () => getFacilityFinish('safetyVinyl'),
  facilityMetroTile: () => getFacilityFinish('metroTile'),
  facilityCarpet: () => getFacilityFinish('carpet'),
  facilityCeilingGrid: () => getFacilityFinish('ceilingGrid'),
  facilityPaint: () => getFacilityFinish('paint'),
  // Horizontal utility tank-farm painted-steel shell maps (1024 x 768 RGBA, 2 sizes, 3 tanks).
  // One per tank: the head run-off is seeded by asset id; roughness and normal
  // are shared by the two 3 x 10 tanks (same keys), only the colour map differs.
  storageTankShell_3x10: () =>
    generateVesselShellMaps(
      storageTankShellLayout(3, 10, storageTankShellSeed('utility-fuel-oil-01'))
    ),
  storageTankShell_2_5x8: () =>
    generateVesselShellMaps(
      storageTankShellLayout(2.5, 8, storageTankShellSeed('utility-process-oil-02'))
    ),
  storageTankShell_3x10_diesel: () =>
    generateVesselShellMaps(
      storageTankShellLayout(3, 10, storageTankShellSeed('utility-diesel-03'))
    ),
  // Canal lock gate oak/iron maps (512 x 256 RGBA) and village allotment crop atlas (256 x 256 RGBA).
  lockGateSurface: () => getLockGateTextures(),
  allotmentSurface: () => getAllotmentTextures(),
  // Village square fountain water (4 x 128px), station souvenir fabric/wood (4 x 128px), and market produce atlas (2 x 256px).
  fountainWater: () => getFountainWaterTextures(),
  souvenirFabric: () => getSouvenirFabricTextures(),
  souvenirWood: () => getSouvenirWoodTexture(),
  marketFruit: () => getMarketFruitTextures(),
} as const;

export type SceneTextureRecipeName = keyof typeof SCENE_TEXTURE_RECIPES;
