import { getRiverbankHedgePosition } from './exterior/riverbankHedgeGrounding';
import {
  createWestRiverLampGrounding,
  WEST_RIVER_LAMP_POOL_RADIUS,
  type WestRiverLampGrounding,
} from './exterior/westRiverLampGrounding';
import { NissenHutFallback } from './exterior/NissenHutFallback';
import { WasteBinFallback } from './exterior/WasteBinFallback';
import {
  WATER_ABSORPTION,
  WATER_POLISH_GAIN,
  WATER_CRAFT_GAIN,
  JUNCTION_FROTH_GLSL,
} from '../utils/waterOptics';
import { applyWaterCaustics } from '../utils/waterCaustics';
import {
  WaterSceneReflection,
  WATER_SCENE_REFLECTION,
  captureWaterScene,
} from './exterior/WaterSceneReflection';
import { Bicycle as CanalBicycle, Trolley as CanalTrolley } from './scenery/CanalFinds';
import { getExteriorLampLevel } from './exterior/ExteriorLighting';
import { WorldPublicRealm } from './scenery/WorldPublicRealm';
import { BusinessBrandMark, HeritagePoster, TransitServiceBoard } from './scenery/HeritageSignage';
import React, { useMemo, useRef, useEffect, useLayoutEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { SceneText as Text } from './shared/SceneText';
import { useFrame, useThree, ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { applyWorldSurface, pinSurfaceProfile } from '../utils/worldSurface';
import { ApartmentFacade } from './exterior/ApartmentFacade';
import {
  WATER_FRESNEL_EXPONENT,
  WATER_FRESNEL_EXPONENT_FLAT,
  WATER_CLOUD_COVER,
  WATER_CLOUD_TONE,
  WATER_PROFILES,
  WATER_SKY_DETAIL,
  WATER_SKY_DETAIL_PROFILE,
  WATER_BANK_DETAIL,
  WATER_BANK_PROFILE,
  WATER_NATURAL_PROFILE,
  WATER_NIGHT_PROFILE,
  WATER_PRECIPITATION,
  WATER_VISUAL_TIME,
  WATER_WIND,
  type WaterKind,
} from '../utils/waterAppearance';
import { RAIN_FAR, RAIN_RING_STRENGTH, RAIN_RINGS_GLSL } from '../shaders/rainRings';
import { useGameSimulationStore } from '../stores/gameSimulationStore';
import { useGraphicsStore } from '../stores/graphicsStore';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { playCritterSound } from '../utils/critterAudio';
import { HeartParticle } from './effects/HeartParticle';
import {
  EXTERIOR_LAYERS,
  FLOOR_LAYERS,
  POLYGON_OFFSET,
  RENDER_ORDER,
  SURFACE_LAYERS,
} from '../constants/renderLayers';
import {
  BULK_STORAGE_GALLERY,
  CANAL_BOAT_BERTH,
  GAS_STATION_SITE,
  landmarkLocalToWorld,
  RIVER_FOOTBRIDGE_DECK,
  RIVER_FOOTBRIDGE_LANDINGS,
  SITE_LAYOUT,
  STATION_ROAD_EDGE_SEGMENTS,
} from '../constants/siteLayout';
import {
  createStationAccessMarkings,
  createStationAccessSurface,
} from './exterior/stationAccessGeometry';
import {
  createRailwayRoadAprons,
  createRailwayRoadMarkings,
  createRailwayRoadSurface,
  railwayRoadCrossing,
  type StraightPath,
} from './exterior/railwayRoadGeometry';
import { RAILWAY_ROAD_VALLEY_EDGE_SEGMENTS } from '../constants/railwayRoadLayout';
import { createDisplacedGeometry } from './terrain/TerrainGround';
import { getTerrainGridSegments, TERRAIN_BOUNDS } from './terrain/terrainTypes';
import { LAKE_BASIN } from './terrain/lakeBasin';
import {
  getRiverCenterZ,
  getRiverHeightfield,
  MILLOS_RIVER_CONFIG,
  sampleTerrainGroundHeight,
} from './terrain/splatMapGenerator';
import {
  createRiverCulvertGeometries,
  createRiverFootbridgeAccessGeometry,
  createRiverFootbridgeDeckGeometry,
  createRiverFootbridgeFrameGeometry,
  createRoadRiverBridgeFrameGeometry,
  createRiverSurfaceGeometry,
  createRiverShoreGeometry,
  createRiverShoreDetails,
  fitRiverCulvertBank,
} from './exterior/riverGeometry';
import { UTILITY_ASSET_DEFINITIONS } from '../constants/utilityAssets';
import { DOCK_CANOPY } from '../constants/dockLoading';
import {
  generateContainmentPad,
  generateContainmentPadRoughness,
} from '../textures/containmentPad';
import { TANK_FARM_PAD_LAYOUT, TANK_FARM_PAD_SIZE } from '../textures/tankFarmPad';
import { ServiceBuildingCraft, SERVICE_BUILDING_ENVELOPES } from './exterior/serviceBuildingCraft';
import { ServiceEntranceLighting } from './exterior/ServiceEntranceLighting';
import { Weighbridge } from './exterior/Weighbridge';
import {
  approachEdgeLines,
  APPROACH_EDGE_OFFSET,
  APPROACH_LINE_WIDTH,
  type EdgeLineSegment,
} from './exterior/tunnelApproachMarkings';
import {
  UtilityTankHardware,
  LpgValveHardware,
  UtilityPressureGauge,
  VESSEL_SADDLE,
  createVesselSaddleGeometry,
  storageTankAxisHeight,
  utilityLadderLayout,
  utilityTankNozzles,
} from './exterior/utilityVesselDetails';
import { TankFarmManifold, YardIntake } from './exterior/ServiceYardDressing';
import type { ManifoldTank } from './exterior/serviceYardDressingLayout';
import {
  generateVesselShellMaps,
  vesselShellUvs,
  type VesselShellLayout,
} from '../textures/vesselShell';
import {
  createAtmosphereState,
  createCelestialState,
  sampleAtmosphere,
  sampleCelestial,
} from '../simulation/atmosphere';
import { positionRegistry } from '../utils/positionRegistry';
import { PROCEDURAL_TEXTURES, TREE_MATERIALS } from '../utils/sharedMaterials';
import { generateConcrete } from '../textures/concrete';
import {
  BUS_SHELTER_SITE,
  BUS_SHELTER_LIGHT,
  CAFE_COURT_LANTERN,
  FARMHOUSE_NORTH_WALK,
  FRONT_POND_APPROACH,
  LAKE_APPROACH_PATH,
} from '../constants/publicRealmLayout';
import { generateMachineORM } from '../textures';
import { createCheckpointGateState, stepCheckpointGate } from './exterior/checkpointLogic';
import { PlotGeometry } from '../utils/authoredPlotGeometry';
import {
  EXTERIOR_LAMP_LENS_MATERIAL,
  ExteriorLampDriver,
  ExteriorDownlight,
  ExteriorPointLight,
  ExteriorLampPool,
  PICNIC_SHELTER_LIGHT,
  picnicShelterLightLayout,
  CANAL_CROSSING_LAMPS,
  CANAL_CROSSING_LIGHT,
  CANAL_BOAT_LANTERN,
  WEST_FACTORY_PATH,
  WEST_FACTORY_PATH_LAMPS,
  WEST_FACTORY_PATH_POOL_RADIUS,
} from './exterior/ExteriorLighting';
// OUTDOOR_MATERIALS removed - grass plane now handled by TerrainGround
import { GasStation } from './GasStationInstanced';
import { GeneratedBoundary, GeneratedModel } from './models/GeneratedModel';
import { GeneratedLampModel } from './models/GeneratedLampModel';
import { GeneratedPaintedModel } from './models/GeneratedPaintedModel';
import { GeneratedOfficeModel } from './models/GeneratedOfficeModel';
import { GeneratedBoatModel } from './models/GeneratedBoatModel';
import {
  GeneratedBoxSurface,
  GeneratedGeometrySurface,
  GeneratedSurfaceMesh,
} from './models/GeneratedGeometrySurface';
import {
  createVictorianTunnelPortalGeometry,
  createVictorianTunnelSideGeometry,
  ROAD_TUNNEL_EARTH_MATERIAL,
  ROAD_TUNNEL_HILL,
  ROAD_TUNNEL_TREES,
  RoadTunnel,
} from './scenery/Tunnel';
import { InstancedTreeField } from './scenery/InstancedFoliage';
import { RAILWAY, RAILWAY_PORTALS, RAILWAY_STATION } from '../constants/railwayLayout';
import { RailwayTrack } from './scenery/RailwayTrack';
import { RAILWAY_LAMPS, RailwayStation } from './scenery/RailwayStation';
import { RailwayTrain } from './scenery/RailwayTrain';
import {
  SimpleTreeInstances,
  ParkBenchInstances,
  MAIN_EXTERIOR_TREES,
  MAIN_EXTERIOR_BENCHES,
  PARKLAND_TREES,
  PARKLAND_BENCHES,
  FRONT_PARKLAND_TREES,
  FRONT_PARKLAND_BENCHES,
  TREE_FOLIAGE_VARIANTS,
  TREE_FOLIAGE_SPRAY_VARIANTS,
  TREE_FOLIAGE_MATERIALS,
  treeJitterFromPosition,
  groundedTreePosition,
  SHARED_TREE_TRUNK,
  TREE_BRANCH_GEOMETRY,
} from './exterior/ExteriorVegetation';
import { createTreeMatrix } from './scenery/treeForms';
import { HedgeFoliage } from './exterior/HedgeFoliage';
import { LandscapeDressing } from './exterior/LandscapeDressing';
import { PerimeterKerb } from './exterior/PerimeterKerb';
import {
  LockGateJoinery,
  LockGateLighting,
  CANAL_BOAT_LANTERN_HOUSING,
  CANAL_BOAT_LANTERN_METAL,
} from './scenery/AuthoredPropTrim';
import {
  CANAL_OUTLET,
  CANAL_WEIR_IMPACT,
  CANAL_WEIR_PROFILE,
  canalEastBankSections,
  canalClosedEndSpec,
  canalHeads,
  createCanalClosedEndGeometry,
  createCanalWallGeometry,
  createCanalOutletSurface,
  createCanalWeirCurtain,
  createOutletStoneGeometry,
} from './exterior/canalOutletGeometry';
import { createLakeShoreDetails } from './exterior/lakeShoreDetails';
import { LakeAquaticLife } from './exterior/LakeAquaticLife';
import { LakeDragonflies } from './exterior/LakeDragonflies';
import { MineralFinish } from './scenery/MineralFinish';
import { PondFrogModel } from './scenery/PondFrogModel';
import { TacoTruckSign } from './exterior/TacoTruckSign';
import { POND_LILY_GEOMETRIES, POND_LILY_MATERIAL } from './scenery/PondLilies';
import { BROADLEAF_DEPTH } from './scenery/InstancedFoliage';
import {
  PondMarginCraft,
  POND_FROG_REST_Y,
  updatePondFrogMotion,
  advancePondFrogTime,
} from './scenery/PondMarginCraft';
import {
  createOrganicLakeBankGeometry,
  createOrganicLakeBedGeometry,
  createOrganicLakeSurfaceGeometry,
} from './exterior/organicLakeGeometry';

/** The shipping dock line (TruckBay's dock group); receiving is its half turn. */
const SHIPPING_DOCK_Z = 50;
interface FactoryExteriorProps {
  floorWidth?: number;
  floorDepth?: number;
  showFactoryShell?: boolean;
}

const PROPANE_COMPOUND_CENTRE = SITE_LAYOUT.serviceYard.propaneCompound.position;
const UTILITY_TANK_FARM_CENTRE = SITE_LAYOUT.serviceYard.utilityTankFarm.position;

/** Dry west-bank arrival follows the actual pond after its move away from the river.
 * Working if the route stops at the kerb and stays clear of the apartment block.
 */
export const EAST_POND_APPROACH: [number, number, number] = [
  SITE_LAYOUT.exteriorFeatures.ponds[1].position[0] -
    SITE_LAYOUT.exteriorFeatures.ponds[1].radius -
    0.8,
  0,
  SITE_LAYOUT.exteriorFeatures.ponds[1].position[2],
];

const TANK_SUPPORT_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    color: '#64707a',
    roughness: 0.68,
    metalness: 0.08,
  }),
  'painted'
);
const UTILITY_CONCRETE_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#a9afb0',
  roughness: 0.92,
  metalness: 0,
});
/**
 * The tank farm's bund slab. It was `UTILITY_CONCRETE_MATERIAL`, one flat
 * mint-grey with no map, and the art review's one blocker: "an untextured slab"
 * filling the tank-farm frame (luma std 4.7 on low). Its map is generated at
 * repeat 1 from the same vessel table the tanks are placed from, so the
 * drip stains sit under the real saddles and the drip lines under the real
 * flanks - see `textures/containmentPad.ts`. The albedo is sRGB, so the tint is
 * white. The propane pad keeps the plain material: this layout is not its own.
 * Size and layout live in `textures/tankFarmPad.ts`, where the startup bake
 * worker builds these two maps from the same layout.
 */
const TANK_FARM_PAD_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#ffffff',
  map: generateContainmentPad(TANK_FARM_PAD_LAYOUT),
  roughnessMap: generateContainmentPadRoughness(TANK_FARM_PAD_LAYOUT),
  roughness: 1,
  metalness: 0,
});
const UTILITY_CURB_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#858d8e',
  roughness: 0.88,
  metalness: 0,
});
const UTILITY_RAIL_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#aeb8ba',
  roughness: 0.58,
  metalness: 0.18,
});
const UTILITY_SAFETY_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#e4a90c',
  roughness: 0.58,
  metalness: 0.04,
});

// ---------------------------------------------------------------------------
// SHARED EXTERIOR SURFACE TEXTURES
// ---------------------------------------------------------------------------
// `Texture.clone()` shares `.source`, so a tiling variant costs a second
// sampler binding and no extra GPU upload. Deliberately few clones exist: the
// merge key in `performance/StaticMeshBatch.tsx` includes texture identity and
// repeat, so one clone per call site would splinter every road into its own
// batch group. Three tarmac tilings cover every paved surface on the site.
//
// COLOUR SPACE - READ BEFORE CHANGING ANY `color` BELOW.
// `generateTarmac`/`generateBrick`/`generateConcrete` author sRGB bytes and
// return them through `createColorDataTexture`, which tags SRGBColorSpace, so
// the sampled albedo is already the correct linear reflectance (~0.055 for
// weathered asphalt). A non-white `color` on a mesh carrying one of these maps
// multiplies the same hue a second time. Surfaces that gain a map here
// therefore take `#ffffff`, or a deliberate hue-preserving lift where the tint
// encodes a distinct variant - never the old dark compensating hex.
const cloneTiledTexture = (source: THREE.Texture, x: number, y: number): THREE.Texture => {
  const texture = source.clone();
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(x, y);
  return texture;
};

/** Footpaths and small forecourt aprons. */
const TARMAC_PATH_MAP = cloneTiledTexture(PROCEDURAL_TEXTURES.tarmacColor, 4, 4);
const TARMAC_PATH_ROUGHNESS = cloneTiledTexture(PROCEDURAL_TEXTURES.tarmacRoughness, 4, 4);
/** Carriageways - access roads, connecting roads, bridge decks. */
const TARMAC_ROAD_MAP = cloneTiledTexture(PROCEDURAL_TEXTURES.tarmacColor, 12, 12);
const TARMAC_ROAD_ROUGHNESS = cloneTiledTexture(PROCEDURAL_TEXTURES.tarmacRoughness, 12, 12);
/** Large open pours - car parks, station forecourts. */
const TARMAC_LOT_MAP = cloneTiledTexture(PROCEDURAL_TEXTURES.tarmacColor, 25, 25);
const TARMAC_LOT_ROUGHNESS = cloneTiledTexture(PROCEDURAL_TEXTURES.tarmacRoughness, 25, 25);

// ---------------------------------------------------------------------------
// CANAL
// ---------------------------------------------------------------------------
// Main canal maps retain their authored 220 m tiling. The new overflow uses
// metre-scaled geometry UVs so its shorter walls share a consistent stone grain.
//
// COLOUR SPACE: both albedo sources come through `createColorDataTexture`, so the
// sampled albedo is already correct linear reflectance and each surface takes
// `#ffffff`. The old `#7d6d5e` / `#5d6d7e` / `#2c3e50` hexes are gone rather
// than kept as tints - keeping them would multiply the same hue twice, which is
// the double-darkening CLAUDE.md records for the village cobbles.

/** Towpath: 3 m wide x 220 m. Compacted gravel; ~3 m per tile. */
const TOWPATH_MAP = cloneTiledTexture(PROCEDURAL_TEXTURES.mudColor, 1, 73);
const TOWPATH_ROUGHNESS = cloneTiledTexture(PROCEDURAL_TEXTURES.mudRoughness, 1, 73);
/** Canal walls: 1.5 m high x 220 m of coursed stone; ~2 m per tile. */
const CANAL_WALL_MAP = cloneTiledTexture(PROCEDURAL_TEXTURES.concreteColor, 110, 1);
const CANAL_WALL_ROUGHNESS = cloneTiledTexture(PROCEDURAL_TEXTURES.concreteRoughness, 110, 1);
const CANAL_WALL_NORMAL = cloneTiledTexture(PROCEDURAL_TEXTURES.panelNormal, 110, 1);
const CANAL_WALL_NORMAL_SCALE = new THREE.Vector2(0.25, 0.25);

/** Coarse brick for the Victorian portals on the railway's tunnel mouths. */
const VICTORIAN_PORTAL_FACE = createVictorianTunnelPortalGeometry();
const PORTAL_BRICK_MAP = cloneTiledTexture(PROCEDURAL_TEXTURES.brickColor, 2, 3);
const PORTAL_BRICK_NORMAL = cloneTiledTexture(PROCEDURAL_TEXTURES.brickNormal, 2, 3);
const PORTAL_BRICK_NORMAL_SCALE = new THREE.Vector2(0.45, 0.45);
const VICTORIAN_PORTAL_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#ffffff',
  map: PORTAL_BRICK_MAP,
  normalMap: PORTAL_BRICK_NORMAL,
  normalScale: PORTAL_BRICK_NORMAL_SCALE,
  roughness: 0.88,
});
/** Cast/rendered concrete for outbuilding walls and stone dressings. */
const OUTBUILDING_CONCRETE_ROUGHNESS = cloneTiledTexture(
  PROCEDURAL_TEXTURES.concreteRoughness,
  3,
  2
);
const OUTBUILDING_PANEL_NORMAL = cloneTiledTexture(PROCEDURAL_TEXTURES.panelNormal, 3, 2);
const OUTBUILDING_NORMAL_SCALE = new THREE.Vector2(0.14, 0.14);

// ---------------------------------------------------------------------------
// ROAD PAINT
// ---------------------------------------------------------------------------
// Markings were `meshBasicMaterial` at pure #ffffff / #f1c40f: unlit, so they
// never darkened through the day/night cycle, never took the sun's shadow, and
// never sat in the same tonal range as the surface they are painted on - flat
// cut-out quads floating on the asphalt. Real thermoplastic road paint is a
// chalky off-white that weathers grey, and it is lit.
//
// These are spread onto `<meshStandardMaterial>` rather than being shared
// material instances because each call site still supplies its own
// polygonOffset pair, which is what holds the paint above the road. The
// material TYPE, `receiveShadow` and `renderOrder` are all components of the
// StaticMeshBatch merge key, so every marking in the file is converted in one
// pass - a partial conversion would split one merge group into two.
const ROAD_PAINT_WHITE = {
  color: '#d8d4c8',
  roughness: 0.78,
  metalness: 0,
  // A small emissive floor keeps markings legible under the night ambient
  // instead of going fully black, without making them glow in daylight.
  emissive: '#141310',
  emissiveIntensity: 0.2,
  depthWrite: false,
} as const;

const ROAD_PAINT_YELLOW = {
  ...ROAD_PAINT_WHITE,
  color: '#d9bb3f',
  emissive: '#151004',
} as const;

// ---------------------------------------------------------------------------
// PERIMETER FENCE
// ---------------------------------------------------------------------------
// The fence frames the whole site and had no map of any kind. The panel normal
// runs ALONG each member (1x8 up a post, 24x1 down a rail) so the grain reads
// as drawn steel rather than a tiled patch, and metalness drops because these
// are painted sections - the same reasoning as the silo volumes.
// CHANNEL ORDER MATTERS. `PROCEDURAL_TEXTURES.brushedMetal` is
// generateBrushedMetal, which packs R=roughness, G=metalness, B=AO - three
// reads a roughnessMap from GREEN, so binding it here would silently multiply
// roughness by the METALNESS channel. `generateMachineORM` is the glTF order
// (R=AO, G=roughness, B=metal) and is what this file must use. The 512/vertical
// /96 variant is already built by machineSurfaces.ts and
// OptimizedFactoryInfrastructure.tsx, and `getTexture` memoises on that key, so
// this is a cache hit: no extra generation pass and no extra GPU upload.
// Do NOT also bind it as a metalnessMap - its B channel is a constant 1.
const FENCE_ORM = generateMachineORM(512, 'vertical', 96);
const FENCE_POST_NORMAL = cloneTiledTexture(PROCEDURAL_TEXTURES.panelNormal, 1, 8);
const FENCE_POST_ROUGHNESS = cloneTiledTexture(FENCE_ORM, 1, 8);
const FENCE_RAIL_NORMAL = cloneTiledTexture(PROCEDURAL_TEXTURES.panelNormal, 24, 1);
const FENCE_RAIL_ROUGHNESS = cloneTiledTexture(FENCE_ORM, 24, 1);
const FENCE_NORMAL_SCALE = new THREE.Vector2(0.2, 0.2);
const BRICK_CARPORT_NORMAL_SCALE = new THREE.Vector2(0.3, 0.3);
const ROOF_PANEL_NORMAL_SCALE = new THREE.Vector2(0.15, 0.15);
const EXTERIOR_WALL_NORMAL_SCALE = new THREE.Vector2(0.2, 0.2);

const FENCE_POST_SURFACE = {
  color: '#37474f',
  roughness: 0.72,
  metalness: 0.1,
  normalMap: FENCE_POST_NORMAL,
  normalScale: FENCE_NORMAL_SCALE,
  roughnessMap: FENCE_POST_ROUGHNESS,
} as const;

const FENCE_RAIL_SURFACE = {
  color: '#455a64',
  roughness: 0.72,
  metalness: 0.1,
  normalMap: FENCE_RAIL_NORMAL,
  normalScale: FENCE_NORMAL_SCALE,
  roughnessMap: FENCE_RAIL_ROUGHNESS,
} as const;

const FENCE_POST_GEOMETRY = new THREE.BoxGeometry(0.15, 2.4, 0.15);
const FENCE_RAIL_MATERIAL = new THREE.MeshStandardMaterial(FENCE_RAIL_SURFACE);
const BRIDGE_HOUSING_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#b0b3ac',
  roughness: 0.6,
  metalness: 0.4,
});
const BRIDGE_SUPPORT_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#777d79',
  roughness: 0.5,
  metalness: 0.5,
});

// Shared surface for the untextured outbuilding shells. No albedo map, so each
// call site KEEPS its own `color` - with no map the colour is the albedo and
// resetting it would flatten every shed to the same hue.
const OUTBUILDING_SURFACE = {
  roughness: 0.85,
  normalMap: OUTBUILDING_PANEL_NORMAL,
  normalScale: OUTBUILDING_NORMAL_SCALE,
  roughnessMap: OUTBUILDING_CONCRETE_ROUGHNESS,
} as const;

// ---------------------------------------------------------------------------
// GROUND CONTACT BLOBS
// ---------------------------------------------------------------------------
// ONE module-level unit plane, scaled per instance. `StaticMeshBatch` keys
// instancing on `geometrySignature`, which includes geometry `parameters` but
// NOT the matrix scale, so a shared unit plane collapses every blob in a cell
// into a single InstancedMesh. Writing `<planeGeometry args={[w, h]} />` per
// prop would turn one draw call back into one per blob.
const GROUND_BLOB_GEOMETRY = new THREE.PlaneGeometry(1, 1);

// One shared material as well as one shared geometry: transparent materials are
// rejected by `getInstanceColor`, so blobs can only ever instance (never merge),
// and instancing wants an identical material signature across every blob.
// Built lazily because `CAR_SHADOW_TEXTURE` is declared further down the file.
let groundBlobMaterial: THREE.MeshBasicMaterial | null = null;
const getGroundBlobMaterial = (): THREE.MeshBasicMaterial => {
  if (!groundBlobMaterial) {
    groundBlobMaterial = new THREE.MeshBasicMaterial({
      map: CAR_SHADOW_TEXTURE,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: POLYGON_OFFSET.strong.factor,
      polygonOffsetUnits: POLYGON_OFFSET.strong.units,
    });
  }
  return groundBlobMaterial;
};

/**
 * Y datum for contact blobs.
 *
 * Was 0.06, "just above TerrainGround's 0.05 default" - but that default was
 * itself 7 cm off the site's declared ground datum and has been corrected to
 * `SITE_LAYOUT.datum.terrain`. Left at 0.06 these decals would hang 8 cm in the
 * air under every parked car. `groundOverlay` is the layer CLAUDE.md's
 * decision tree already names for a marking on the exterior ground, and it sits
 * 1 cm above both the terrain and the authored asphalt beneath it.
 */
const GROUND_BLOB_Y = EXTERIOR_LAYERS.groundOverlay;

// ---------------------------------------------------------------------------
// GRAVITY WEATHERING
// ---------------------------------------------------------------------------
// `PROCEDURAL_TEXTURES.rust` is generateRustPattern(256, 0.3, 'down') - built
// with a downward streak bias and a real alpha channel (alpha = rust
// intensity, zero where clean), and until now it had no consumer at all.
//
// Deliberately a decal quad and NOT an `onBeforeCompile` injection:
// `StaticMeshBatch.isSupportedMaterial` rejects any material carrying an own
// `onBeforeCompile` or `customProgramCacheKey`, so a shader-based weathering
// layer would evict every wall it touched from batching permanently. Decals
// leave the base materials batch-eligible.
//
// Same instancing discipline as GroundBlob: one module-level unit plane and one
// module-level material, sized through the mesh `scale`. Transparent materials
// can only instance, never merge, so shared geometry is what keeps this cheap.
const GRIME_GEOMETRY = new THREE.PlaneGeometry(1, 1);
const GRIME_MATERIAL = new THREE.MeshBasicMaterial({
  map: PROCEDURAL_TEXTURES.rust,
  transparent: true,
  opacity: 0.28,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: POLYGON_OFFSET.standard.factor,
  polygonOffsetUnits: POLYGON_OFFSET.standard.units,
});

/**
 * A rain-streak / rust-bleed decal on a vertical surface. Keep one plane per
 * wall face: two overlapping transparent quads on the same wall sort by
 * distance and can flicker against each other. Place only BELOW a horizontal
 * edge where water would actually run - applied uniformly it reads as smeared
 * dirt rather than gravity.
 */
const GrimeStreak: React.FC<{
  position: [number, number, number];
  width: number;
  height: number;
  rotation?: [number, number, number];
}> = React.memo(({ position, width, height, rotation }) => (
  <mesh
    geometry={GRIME_GEOMETRY}
    material={GRIME_MATERIAL}
    position={position}
    rotation={rotation}
    scale={[width, height, 1]}
  />
));
GrimeStreak.displayName = 'GrimeStreak';

/**
 * Soft contact darkening under a static yard prop. The sun shadow frustum does
 * not reach the outer yard (parking lot, tunnel, gas station, lake), and there
 * is no shadow pass at all on `low`, so without this props meet the ground on a
 * hard unshaded seam. Deliberately not the CuteCar y=0.01, which is below the
 * terrain and survives only on its polygonOffset.
 *
 * Overlapping blobs double-darken (alpha over alpha), so keep neighbours at
 * least one radius apart, and keep them away from the displaced terrain within
 * ~20 units of the river canyon at z=-145 where a flat quad would clip.
 */
const GroundBlob: React.FC<{
  /** Ground-plane centre; Y is fixed to the blob datum. */
  position: [number, number];
  /** World-space diameter along X. */
  scale: number;
  /** World-space diameter along Z; defaults to `scale`. */
  scaleZ?: number;
  /** Override for props standing on their own foundation slab. */
  y?: number;
}> = React.memo(({ position, scale, scaleZ, y = GROUND_BLOB_Y }) => (
  <mesh
    geometry={GROUND_BLOB_GEOMETRY}
    material={getGroundBlobMaterial()}
    position={[position[0], y, position[1]]}
    rotation={[-Math.PI / 2, 0, 0]}
    scale={[scale, scaleZ ?? scale, 1]}
    renderOrder={RENDER_ORDER.floorEffects}
  />
));
GroundBlob.displayName = 'GroundBlob';

// The same grounded rest transform and card crowns as the instanced parkland.
// Three shared meshes per individual tree: trunk, scaffold branches and canopy.
const SimpleTree: React.FC<{ position: [number, number, number]; scale?: number }> = React.memo(
  ({ position, scale = 1 }) => {
    // Deterministic per-tree variant, rotation and scale jitter from position hash
    const { variant, colorVariant, rotY, jitter } = useMemo(
      () => treeJitterFromPosition(position),
      [position]
    );
    const quality = useGraphicsStore((state) => state.graphics.quality);
    const matrix = useMemo(
      () => createTreeMatrix(groundedTreePosition(position, quality), scale * jitter, rotY),
      [position, quality, scale, jitter, rotY]
    );

    return (
      <group name="tree-single" matrix={matrix} matrixAutoUpdate={false}>
        {/* Trunk - the same designed bole the instanced parkland trees use.
            This was an inline `cylinderGeometry args={[0.3, 0.4, 3, 6]}`, so
            these six individually-placed trees kept a straight 6-sided cone
            while the 24 instanced ones got a root flare and a knee. Sharing the
            geometry rather than copying its numbers keeps the two paths from
            drifting apart again; it arrives pre-translated with its base at
            y = 0, so the mesh no longer carries the +1.5 offset. */}
        <GeneratedSurfaceMesh
          asset="parkTrunkUnit"
          geometry={SHARED_TREE_TRUNK}
          material={TREE_MATERIALS.trunk}
          castShadow
        />
        <mesh
          geometry={TREE_BRANCH_GEOMETRY}
          material={TREE_MATERIALS.trunk}
          castShadow
          receiveShadow
        />
        {/* Retained alpha-cut crown and atlas, single draw call */}
        <GeneratedSurfaceMesh
          asset={
            (['parkCanopyZeroUnit', 'parkCanopyOneUnit', 'parkCanopyTwoUnit'] as const)[variant]
          }
          geometry={TREE_FOLIAGE_VARIANTS[variant]}
          material={TREE_FOLIAGE_MATERIALS[colorVariant]}
          castShadow
        />
        <mesh
          geometry={TREE_FOLIAGE_SPRAY_VARIANTS[variant]}
          material={TREE_FOLIAGE_MATERIALS[colorVariant]}
          customDepthMaterial={BROADLEAF_DEPTH}
          castShadow
          receiveShadow
          dispose={null}
        />
      </group>
    );
  }
);

// Simple park bench
const ParkBench: React.FC<{ position: [number, number, number]; rotation?: number }> = React.memo(
  ({ position, rotation = 0 }) => (
    <group position={position} rotation={[0, rotation, 0]}>
      <GeneratedBoundary
        fallback={
          <group>
            {/* Seat */}
            <mesh position={[0, 0.45, 0]} castShadow>
              <boxGeometry args={[1.8, 0.1, 0.5]} />
              <meshStandardMaterial color="#8d6e63" roughness={0.7} />
            </mesh>
            {/* Backrest */}
            <mesh position={[0, 0.75, -0.2]} rotation={[0.2, 0, 0]} castShadow>
              <boxGeometry args={[1.8, 0.5, 0.08]} />
              <meshStandardMaterial color="#8d6e63" roughness={0.7} />
            </mesh>
            {/* Legs */}
            {[-0.7, 0.7].map((x, i) => (
              <mesh key={i} position={[x, 0.22, 0]} castShadow>
                <boxGeometry args={[0.1, 0.45, 0.4]} />
                <meshStandardMaterial color="#424242" roughness={0.6} metalness={0.3} />
              </mesh>
            ))}
          </group>
        }
      >
        <GeneratedModel asset="parkBench" />
      </GeneratedBoundary>
    </group>
  )
);

// Small office building - module-level shared materials (procedural stucco walls)
const officeWallColor = PROCEDURAL_TEXTURES.stuccoColor.clone();
const officeWallNormal = PROCEDURAL_TEXTURES.stuccoNormal.clone();
officeWallColor.wrapS = officeWallColor.wrapT = THREE.RepeatWrapping;
officeWallNormal.wrapS = officeWallNormal.wrapT = THREE.RepeatWrapping;
officeWallColor.repeat.set(3, 2);
officeWallNormal.repeat.set(3, 2);

const OFFICE_MATERIALS = {
  wall: new THREE.MeshStandardMaterial({
    color: '#8fa3ad',
    roughness: 0.8,
    map: officeWallColor,
    normalMap: officeWallNormal,
    normalScale: new THREE.Vector2(0.3, 0.3),
  }),
  trim: new THREE.MeshStandardMaterial({ color: '#546e7a', roughness: 0.6 }),
  frame: new THREE.MeshStandardMaterial({ color: '#37474f', roughness: 0.5, metalness: 0.4 }),
  glassDay: new THREE.MeshStandardMaterial({ color: '#90caf9', metalness: 0.3, roughness: 0.15 }),
  glassNight: new THREE.MeshStandardMaterial({
    color: '#ffd28a',
    emissive: '#ffb74d',
    emissiveIntensity: 0.9,
    roughness: 0.3,
  }),
  hvac: new THREE.MeshStandardMaterial({ color: '#9e9e9e', roughness: 0.5, metalness: 0.5 }),
  door: new THREE.MeshStandardMaterial({ color: '#5d4037', roughness: 0.8 }),
};

// Inset window with thin frame; glass sits behind the frame so it reads recessed
const OfficeWindow: React.FC<{
  position: [number, number, number];
  lit: boolean;
  width?: number;
  height?: number;
}> = React.memo(({ position, lit, width = 2, height = 2.5 }) => (
  <group position={position}>
    {/* Frame - top/bottom/left/right, slightly proud of the wall */}
    <mesh position={[0, height / 2, 0.06]} material={OFFICE_MATERIALS.frame}>
      <boxGeometry args={[width + 0.12, 0.1, 0.1]} />
    </mesh>
    <mesh position={[0, -height / 2, 0.06]} material={OFFICE_MATERIALS.frame}>
      <boxGeometry args={[width + 0.12, 0.1, 0.1]} />
    </mesh>
    <mesh position={[-width / 2, 0, 0.06]} material={OFFICE_MATERIALS.frame}>
      <boxGeometry args={[0.1, height + 0.12, 0.1]} />
    </mesh>
    <mesh position={[width / 2, 0, 0.06]} material={OFFICE_MATERIALS.frame}>
      <boxGeometry args={[0.1, height + 0.12, 0.1]} />
    </mesh>
    {/* Glass - recessed behind the frame */}
    <mesh
      position={[0, 0, 0.02]}
      material={lit ? OFFICE_MATERIALS.glassNight : OFFICE_MATERIALS.glassDay}
      userData={{ dynamic: true }}
    >
      <planeGeometry args={[width, height]} />
    </mesh>
  </group>
));
OfficeWindow.displayName = 'OfficeWindow';

export const SmallOffice: React.FC<{
  position: [number, number, number];
  size?: [number, number, number];
  rotation?: number;
}> = React.memo(({ position, size = [12, 8, 10], rotation = 0 }) => {
  const isNight = useGameSimulationStore(
    useShallow((state) => getExteriorLampLevel(state.gameTime) > 0.1)
  );

  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <GeneratedBoundary
        fallback={
          <group>
            {' '}
            {/* Main building - procedural stucco walls */}
            <mesh
              position={[0, size[1] / 2, 0]}
              castShadow
              receiveShadow
              material={OFFICE_MATERIALS.wall}
            >
              <boxGeometry args={[size[0], size[1], size[2]]} />
            </mesh>
            {/* Roof slab */}
            <mesh position={[0, size[1] + 0.15, 0]} castShadow material={OFFICE_MATERIALS.trim}>
              <boxGeometry args={[size[0] + 0.3, 0.3, size[2] + 0.3]} />
            </mesh>
            {/* Parapet - four low walls around the roof edge */}
            <mesh
              position={[0, size[1] + 0.55, size[2] / 2 + 0.1]}
              castShadow
              material={OFFICE_MATERIALS.trim}
            >
              <boxGeometry args={[size[0] + 0.5, 0.5, 0.15]} />
            </mesh>
            <mesh
              position={[0, size[1] + 0.55, -(size[2] / 2 + 0.1)]}
              castShadow
              material={OFFICE_MATERIALS.trim}
            >
              <boxGeometry args={[size[0] + 0.5, 0.5, 0.15]} />
            </mesh>
            <mesh
              position={[size[0] / 2 + 0.1, size[1] + 0.55, 0]}
              castShadow
              material={OFFICE_MATERIALS.trim}
            >
              <boxGeometry args={[0.15, 0.5, size[2] + 0.5]} />
            </mesh>
            <mesh
              position={[-(size[0] / 2 + 0.1), size[1] + 0.55, 0]}
              castShadow
              material={OFFICE_MATERIALS.trim}
            >
              <boxGeometry args={[0.15, 0.5, size[2] + 0.5]} />
            </mesh>
            {/* Rooftop HVAC unit */}
            <group position={[size[0] / 5, size[1] + 0.75, -size[2] / 6]}>
              <mesh castShadow material={OFFICE_MATERIALS.hvac}>
                <boxGeometry args={[2, 0.9, 1.4]} />
              </mesh>
              {/* Fan grille on top */}
              <mesh
                position={[0, 0.47, 0]}
                rotation={[-Math.PI / 2, 0, 0]}
                material={OFFICE_MATERIALS.frame}
              >
                <circleGeometry args={[0.5, 12]} />
              </mesh>
            </group>
            {/* Windows - front (raised to avoid overlap with door); middle bay dark for variety */}
            {[-3, 0, 3].map((x, i) => (
              <OfficeWindow
                key={`front-${i}`}
                position={[x, size[1] / 2 + 0.8, size[2] / 2 + 0.01]}
                lit={isNight && i !== 1}
              />
            ))}
            {/* Door with frame */}
            <mesh position={[0, 1.2, size[2] / 2 + 0.02]} material={OFFICE_MATERIALS.door}>
              <planeGeometry args={[1.5, 2.4]} />
            </mesh>
            <mesh position={[0, 2.45, size[2] / 2 + 0.05]} material={OFFICE_MATERIALS.frame}>
              <boxGeometry args={[1.7, 0.1, 0.08]} />
            </mesh>
          </group>
        }
      >
        <group scale={[size[0] / 14, size[1] / 7, size[2] / 10]}>
          <GeneratedOfficeModel />
        </group>
      </GeneratedBoundary>
    </group>
  );
});
SmallOffice.displayName = 'SmallOffice';

/**
 * Grass bank seating the Nissen hut raft on falling ground.
 *
 * The raft is a level slab down to the lowest ground under the hut, so on the
 * river side of the west hut ~1.2 m of dark slab face stood proud of the bank
 * (huts, asset-accepted-20261105: "propped on a ramp"). A ring of earth now
 * runs from just under the raft lip to the real terrain, sampled through the
 * same height field as the raft, at a 1:1.7 batter on the low side and a few
 * centimetres where the ground already meets it. UVs are world metres, as on
 * the road-tunnel banks, so the grass period matches theirs.
 */
const NISSEN_BERM_GRASS = PROCEDURAL_TEXTURES.grassColor.clone();
NISSEN_BERM_GRASS.repeat.set(1 / 8, 1 / 8);
const NISSEN_BERM_ROUGHNESS = PROCEDURAL_TEXTURES.grassRoughness.clone();
NISSEN_BERM_ROUGHNESS.repeat.set(1 / 8, 1 / 8);
// Tinted to the terrain's own grass: untinted, the shared lawn image sat
// about a third brighter than the ground it meets (maps-after-3 huts).
const NISSEN_BERM_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#cfd4c8',
  map: NISSEN_BERM_GRASS,
  roughnessMap: NISSEN_BERM_ROUGHNESS,
  roughness: 1,
  metalness: 0,
});

export function createNissenBermGeometry(
  halfWidth: number,
  halfDepth: number,
  lipY: number,
  groundAt: (localX: number, localZ: number) => number,
  toWorld: (localX: number, localZ: number) => [number, number]
): THREE.BufferGeometry {
  const ring: Array<{ x: number; z: number; nx: number; nz: number }> = [];
  const step = 0.5;
  const corners: Array<[number, number, number]> = [
    [halfWidth, halfDepth, 0],
    [-halfWidth, halfDepth, Math.PI / 2],
    [-halfWidth, -halfDepth, Math.PI],
    [halfWidth, -halfDepth, (Math.PI * 3) / 2],
  ];
  corners.forEach(([cx, cz, start], index) => {
    // Quarter-round corner fan, then the straight side to the next corner.
    for (let k = 0; k <= 4; k++) {
      const angle = start + (k / 4) * (Math.PI / 2);
      ring.push({ x: cx, z: cz, nx: Math.cos(angle), nz: Math.sin(angle) });
    }
    const [nextX, nextZ] = corners[(index + 1) % 4];
    const length = Math.hypot(nextX - cx, nextZ - cz);
    const count = Math.max(1, Math.round(length / step));
    const outward = corners[(index + 1) % 4][2];
    for (let k = 1; k < count; k++) {
      const t = k / count;
      ring.push({
        x: cx + (nextX - cx) * t,
        z: cz + (nextZ - cz) * t,
        nx: Math.cos(outward),
        nz: Math.sin(outward),
      });
    }
  });
  const positions: number[] = [];
  const uvs: number[] = [];
  const push = (x: number, y: number, z: number) => {
    positions.push(x, y, z);
    const [wx, wz] = toWorld(x, z);
    uvs.push(wx, wz);
  };
  // Four rings: lip, a convex shoulder, a concave toe and a buried foot, so
  // the bank eases into the terrain instead of meeting it along one straight
  // crease (the first, three-ring bank read as a hard-edged wedge, maps-after-2).
  const RINGS = 4;
  for (const { x, z, nx, nz } of ring) {
    const innerX = x - nx * 0.02;
    const innerZ = z - nz * 0.02;
    const drop = Math.max(0, lipY - groundAt(x, z));
    const run = Math.max(0.35, drop * 2.4);
    const at = (t: number): [number, number] => [x + nx * run * t, z + nz * run * t];
    const [outerX, outerZ] = at(1);
    const outerY = groundAt(outerX, outerZ) - 0.1;
    const height = lipY - outerY;
    push(innerX, lipY, innerZ);
    for (const [t, share] of [
      [0.3, 0.72],
      [0.68, 0.12],
    ] as const) {
      const [px, pz] = at(t);
      push(px, Math.max(groundAt(px, pz) - 0.03, outerY + height * share), pz);
    }
    push(outerX, outerY, outerZ);
  }
  const indices: number[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = i * RINGS;
    const b = ((i + 1) % ring.length) * RINGS;
    for (let r = 0; r < RINGS - 1; r++) {
      indices.push(a + r, b + r, a + r + 1, a + r + 1, b + r, b + r + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  // Keep the bank facing the sky whichever way the ring was wound.
  const normals = geometry.getAttribute('normal');
  let upward = 0;
  for (let i = 0; i < normals.count; i++) upward += normals.getY(i);
  if (upward < 0) {
    for (let i = 0; i < indices.length; i += 3) {
      const swap = indices[i + 1];
      indices[i + 1] = indices[i + 2];
      indices[i + 2] = swap;
    }
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
  }
  geometry.computeBoundingSphere();
  return geometry;
}

// Nissen hut - semi-cylindrical corrugated building
const NissenHut: React.FC<{
  position: readonly [number, number, number];
  length?: number;
  rotation?: number;
}> = ({ position, length = 12, rotation = 0 }) => {
  const radius = 2.5;
  const quality = useGraphicsStore((state) => state.graphics.quality);
  // Level concrete raft, built up on the low side. The west hut stands on the
  // river bank, whose ground falls 1.19 m along its 14 m: set at y 0 its river
  // end hung in the air. The raft runs down to the lowest ground under its
  // footprint and 0.2 m into it (the east hut's falls 0.11 m); on ground
  // within 6 cm of the datum there is none.
  const raft = useMemo(() => {
    const segments = getTerrainGridSegments(quality);
    const width = radius * 2 + 0.6;
    const depth = length + 0.8;
    const cos = Math.cos(rotation);
    const sin = Math.sin(rotation);
    let low = Infinity;
    for (let i = 0; i <= 4; i++)
      for (let j = 0; j <= 8; j++) {
        const lx = (i / 4 - 0.5) * width;
        const lz = (j / 8 - 0.5) * depth;
        low = Math.min(
          low,
          sampleTerrainGroundHeight(
            position[0] + lx * cos + lz * sin,
            position[2] - lx * sin + lz * cos,
            segments
          )
        );
      }
    const bottom = SITE_LAYOUT.datum.terrain + low - position[1] - 0.2;
    const top = -0.01;
    return bottom < -0.28 ? { width, depth, top, bottom } : null;
  }, [position, length, rotation, quality]);
  const berm = useMemo(() => {
    if (!raft) return null;
    const segments = getTerrainGridSegments(quality);
    const cos = Math.cos(rotation);
    const sin = Math.sin(rotation);
    const toWorld = (lx: number, lz: number): [number, number] => [
      position[0] + lx * cos + lz * sin,
      position[2] - lx * sin + lz * cos,
    ];
    const groundAt = (lx: number, lz: number) => {
      const [wx, wz] = toWorld(lx, lz);
      return SITE_LAYOUT.datum.terrain + sampleTerrainGroundHeight(wx, wz, segments) - position[1];
    };
    // A 10 cm concrete lip stays visible above the bank.
    return createNissenBermGeometry(
      raft.width / 2,
      raft.depth / 2,
      raft.top - 0.1,
      groundAt,
      toWorld
    );
  }, [raft, position, rotation, quality]);
  useEffect(() => () => berm?.dispose(), [berm]);

  return (
    <group position={[position[0], position[1], position[2]]} rotation={[0, rotation, 0]}>
      {raft && (
        <OutletStone
          position={[0, (raft.top + raft.bottom) / 2, 0]}
          size={[raft.width, raft.top - raft.bottom, raft.depth]}
        />
      )}
      {berm && (
        <mesh
          name="nissen-hut-berm"
          geometry={berm}
          material={NISSEN_BERM_MATERIAL}
          receiveShadow
        />
      )}
      <GeneratedBoundary fallback={<NissenHutFallback length={length} />}>
        <group scale={[1, 1, (length + 0.4) / 12.4]}>
          <GeneratedModel asset="nissenHut" />
          {/* Tripo mirrored the front door onto the rear. Retain the authored
              closed rear wall; 6.16 m clears the measured 6.1515 m door relief. */}
          <mesh position={[0, 0, 6.16]} castShadow receiveShadow>
            <circleGeometry args={[2.5, 48, 0, Math.PI]} />
            <meshStandardMaterial color="#5a6268" roughness={0.8} />
          </mesh>
        </group>
      </GeneratedBoundary>
    </group>
  );
};

// Office apartment building - multi-story
const OfficeApartment: React.FC<{
  position: [number, number, number];
  floors?: number;
  rotation?: number;
}> = ({ position, floors = 4, rotation = 0 }) => {
  const floorHeight = 3.5;
  const buildingHeight = floors * floorHeight;
  const width = 16;
  const depth = 12;

  const primitiveBuilding = (
    <group>
      {' '}
      {/* Main building structure */}
      <mesh position={[0, buildingHeight / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[width, buildingHeight, depth]} />
        <meshStandardMaterial color="#8d9db6" roughness={0.7} />
      </mesh>
      {/* Floor bands */}
      {Array.from({ length: floors }).map((_, floor) => (
        <mesh key={`band-${floor}`} position={[0, floor * floorHeight + floorHeight - 0.1, 0]}>
          <boxGeometry args={[width + 0.2, 0.2, depth + 0.2]} />
          <meshStandardMaterial color="#667292" roughness={0.6} />
        </mesh>
      ))}
      {/* Windows - front and back */}
      {Array.from({ length: floors }).map((_, floor) =>
        [-5, -1.5, 1.5, 5].map((x, winIdx) => (
          <React.Fragment key={`win-${floor}-${winIdx}`}>
            {/* Front window */}
            <mesh position={[x, floor * floorHeight + floorHeight / 2 + 0.5, depth / 2 + 0.05]}>
              <planeGeometry args={[2.2, 2]} />
              <meshStandardMaterial color="#87ceeb" metalness={0.3} roughness={0.2} />
            </mesh>
            {/* Back window */}
            <mesh
              position={[x, floor * floorHeight + floorHeight / 2 + 0.5, -depth / 2 - 0.05]}
              rotation={[0, Math.PI, 0]}
            >
              <planeGeometry args={[2.2, 2]} />
              <meshStandardMaterial color="#87ceeb" metalness={0.3} roughness={0.2} />
            </mesh>
          </React.Fragment>
        ))
      )}
      {/* Side windows */}
      {Array.from({ length: floors }).map((_, floor) =>
        [-3, 0, 3].map((z, winIdx) => (
          <React.Fragment key={`side-win-${floor}-${winIdx}`}>
            {/* Left side */}
            <mesh
              position={[-width / 2 - 0.05, floor * floorHeight + floorHeight / 2 + 0.5, z]}
              rotation={[0, -Math.PI / 2, 0]}
            >
              <planeGeometry args={[2, 2]} />
              <meshStandardMaterial color="#87ceeb" metalness={0.3} roughness={0.2} />
            </mesh>
            {/* Right side */}
            <mesh
              position={[width / 2 + 0.05, floor * floorHeight + floorHeight / 2 + 0.5, z]}
              rotation={[0, Math.PI / 2, 0]}
            >
              <planeGeometry args={[2, 2]} />
              <meshStandardMaterial color="#87ceeb" metalness={0.3} roughness={0.2} />
            </mesh>
          </React.Fragment>
        ))
      )}
      {/* Main entrance */}
      <group position={[0, 0, depth / 2]}>
        {/* Entrance canopy */}
        <mesh position={[0, 3, 1.5]} castShadow>
          <boxGeometry args={[5, 0.3, 3]} />
          <meshStandardMaterial color="#546e7a" roughness={0.5} />
        </mesh>
        {/* Entrance columns */}
        {[-2, 2].map((x, i) => (
          <mesh key={`col-${i}`} position={[x, 1.5, 2.5]} castShadow>
            <cylinderGeometry args={[0.2, 0.2, 3, 8]} />
            <meshStandardMaterial color="#78909c" roughness={0.5} />
          </mesh>
        ))}
        {/* Glass doors */}
        <mesh position={[0, 1.3, 0.1]}>
          <planeGeometry args={[3, 2.6]} />
          <meshStandardMaterial color="#64b5f6" metalness={0.4} roughness={0.1} />
        </mesh>
      </group>
      {/* Roof structure */}
      <mesh position={[0, buildingHeight + 0.3, 0]} castShadow>
        <boxGeometry args={[width + 0.5, 0.6, depth + 0.5]} />
        <meshStandardMaterial color="#546e7a" roughness={0.6} />
      </mesh>
      {/* Roof equipment */}
      <mesh position={[-4, buildingHeight + 1.2, 0]} castShadow>
        <boxGeometry args={[3, 1.8, 4]} />
        <meshStandardMaterial color="#757575" roughness={0.7} />
      </mesh>
      <mesh position={[4, buildingHeight + 0.8, 2]} castShadow>
        <boxGeometry args={[2, 1, 2]} />
        <meshStandardMaterial color="#616161" roughness={0.7} />
      </mesh>
    </group>
  );
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <GeneratedBoundary fallback={primitiveBuilding}>
        {floors === 4 || floors === 3 ? (
          <group position={[0, 0, 1.25]}>
            <GeneratedOfficeModel
              asset={floors === 4 ? 'officeApartment' : 'officeApartmentThree'}
            />
          </group>
        ) : (
          primitiveBuilding
        )}
      </GeneratedBoundary>
      {/* Galleries, their columns and a stair tower on the face the site sees,
          on both generated blocks. */}
      {(floors === 3 || floors === 4) && <ApartmentFacade floors={floors} />}
    </group>
  );
};

/** Three fixed rails share one geometry, material and instance buffer.
 * Working if the original heights and envelope survive with one draw per section.
 */
export function setFenceRailInstances(mesh: THREE.InstancedMesh): void {
  const matrix = new THREE.Matrix4();
  [2.2, 1.2, 0.4].forEach((height, index) => {
    mesh.setMatrixAt(index, matrix.makeTranslation(0, height, 0));
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
}

const FixedFenceRails: React.FC<{ length: number }> = ({ length }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => new THREE.BoxGeometry(0.11, 0.11, length), [length]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useLayoutEffect(() => {
    if (ref.current) setFenceRailInstances(ref.current);
  }, [geometry]);
  return (
    <instancedMesh
      name="authored-perimeter-fence-rails"
      ref={ref}
      args={[geometry, FENCE_RAIL_MATERIAL, 3]}
      matrixAutoUpdate={false}
      castShadow
    >
      <GeneratedBoundary fallback={null}>
        <GeneratedGeometrySurface
          asset="fenceRailUnit"
          fitEnvelope
          original={geometry}
          meshRef={ref}
          finishStaticSource
        />
      </GeneratedBoundary>
    </instancedMesh>
  );
};

// Perimeter fence section - optimized with InstancedMesh
/**
 * Post positions along a fence section, as fractions of its length. A section
 * whose end meets another section's post at a corner leaves that post to it:
 * both used to place one, two identical posts in one spot at every corner.
 */
export function fencePostFractions(
  length: number,
  postSpacing: number,
  shared: { start?: boolean; end?: boolean } = {}
): number[] {
  const count = Math.floor(length / postSpacing) + 1;
  return Array.from({ length: count }, (_, i) => (count > 1 ? i / (count - 1) : 0)).filter(
    (_, i) => !(shared.start && i === 0) && !(shared.end && i === count - 1)
  );
}

const FenceSection: React.FC<{
  start: [number, number, number];
  end: [number, number, number];
  postSpacing?: number;
  /** Ends whose corner post another section already places. */
  sharedStart?: boolean;
  sharedEnd?: boolean;
}> = React.memo(({ start, end, postSpacing = 8, sharedStart, sharedEnd }) => {
  const dx = end[0] - start[0];
  const dz = end[2] - start[2];
  const length = Math.sqrt(dx * dx + dz * dz);
  const angle = Math.atan2(dx, dz);
  const posts = useMemo(
    () => fencePostFractions(length, postSpacing, { start: sharedStart, end: sharedEnd }),
    [length, postSpacing, sharedStart, sharedEnd]
  );
  const postCount = posts.length;
  const meshRef = useRef<THREE.InstancedMesh>(null);

  // Memoize post positions
  const dummy = useMemo(() => new THREE.Object3D(), []);

  // Layout effect + explicit bounds: three caches an InstancedMesh's bounding
  // sphere the first time it is frustum-tested and never invalidates it, so a
  // sphere built from identity matrices would cull the posts wrongly.
  useLayoutEffect(() => {
    if (!meshRef.current) return;

    posts.forEach((t, i) => {
      dummy.position.set(start[0] + dx * t, 1.2, start[2] + dz * t);
      dummy.updateMatrix();
      meshRef.current!.setMatrixAt(i, dummy.matrix);
    });
    meshRef.current.instanceMatrix.needsUpdate = true;
    meshRef.current.computeBoundingBox();
    meshRef.current.computeBoundingSphere();
  }, [posts, start, dx, dz, dummy]);

  return (
    <group name="factory-exterior-content">
      {/* Fence posts - instanced */}
      <instancedMesh ref={meshRef} args={[undefined, undefined, postCount]} castShadow>
        <primitive object={FENCE_POST_GEOMETRY} attach="geometry" />
        <meshStandardMaterial {...FENCE_POST_SURFACE} />
        <GeneratedBoundary fallback={null}>
          <GeneratedGeometrySurface
            asset="fencePostUnit"
            fitEnvelope
            original={FENCE_POST_GEOMETRY}
            meshRef={meshRef}
          />
        </GeneratedBoundary>
      </instancedMesh>

      {/* Horizontal rails */}
      <group
        position={[(start[0] + end[0]) / 2, 0, (start[2] + end[2]) / 2]}
        rotation={[0, -angle, 0]}
      >
        {/* Rails thickened 0.08 -> 0.11: at 190 units of run the old section
            was sub-pixel from any exterior camera and the fence read as three
            aliasing hairlines rather than a structure. */}
        <FixedFenceRails length={length} />
      </group>
    </group>
  );
});

// Water colors
const WATER_COLORS = {
  deep: '#173f4a', // Deep blue-green water
  shallow: '#2d6670', // Mineral-rich shallows
  surface: '#6d989e', // Muted sky reflection
  edge: '#1d3c42', // Wet bank transition
  pond: '#2b6871', // Decorative pond water
};

// The former `WATER_DEPTH_MATERIALS` pair is gone. Every consumer painted a
// full-footprint MeshStandardMaterial plane a few centimetres BENEATH an
// opaque (`transparent: false`, `gl_FragColor.a = 1.0`) water surface of the
// same outline and the same rotation, at a lower `renderOrder`, so it was
// rasterised first and then completely overdrawn: one wasted draw call and one
// wasted full-lit PBR fill each, now with four point lights, a shadowed sun and
// an IBL lookup per fragment. Removing them also closes a latent artefact - the
// water vertex shader displaces +/-0.035 in Y, which is larger than the 0.03
// gap the pond left, so wave troughs cut through and flashed the plane. That is
// exactly the failure the `Lake` comment below records as already fixed by
// deleting its own equivalent disc.

const waterMaterials = new Set<THREE.ShaderMaterial>();
/** One paired control for the real sky palette and single-count reflection radiance. */
export const WATER_SKY_RADIANCE = { value: 1 };
/** Metre-scale ripple normal: 1 everywhere but Low, where the term compiles in but never runs. */
export const WATER_RIPPLE_DETAIL = { value: 1 };
const DEFAULT_WATER_FLOW = [0.25, 1] as const;

// Sky palette for the water's analytic reflection. Two stops plus a twilight
// push is enough: the reflection is a broad, low-frequency term and a real
// probe is reserved for the bounded High/Ultra junction capture, not every water body.
const WATER_ZENITH_DAY = new THREE.Color('#3f7fd0');
const WATER_ZENITH_NIGHT = new THREE.Color('#0a1024');
const WATER_HORIZON_DAY = new THREE.Color('#cfe3f2');
const WATER_HORIZON_NIGHT = new THREE.Color('#141c2e');
const WATER_HORIZON_TWILIGHT = new THREE.Color('#e0995c');
const WATER_OVERCAST = new THREE.Color('#9aa7b0');
const WATER_SUN_TINT = new THREE.Color('#fff2d5');
/**
 * Colour of the light the water body scatters back, relative to noon.
 *
 * The body term (deep/shallow) carried a fixed noon cyan at every hour and was
 * only scaled in brightness, so at a steep view - where Fresnel leaves the sky
 * reflection at a few percent - the dawn pond stayed the same cyan as noon under
 * an orange sky (base-med-06). The body is lit by that sky: tint it by the
 * horizon's chromaticity through golden hour. Exactly white at noon and night.
 */
export function waterBodyTint(
  target: THREE.Color,
  horizon: THREE.Color,
  goldenHour: number
): THREE.Color {
  target.setRGB(1, 1, 1);
  const weight = Number.isFinite(goldenHour) ? THREE.MathUtils.clamp(goldenHour, 0, 1) * 0.65 : 0;
  if (weight <= 0) return target;
  const luminance = Math.max(1e-4, 0.2126 * horizon.r + 0.7152 * horizon.g + 0.0722 * horizon.b);
  const channel = (value: number) => THREE.MathUtils.clamp(value / luminance, 0.35, 1.6);
  return target.lerp(
    _waterTintScratch.setRGB(channel(horizon.r), channel(horizon.g), channel(horizon.b)),
    weight
  );
}
const _waterTintScratch = new THREE.Color();

// useFrame scratch - never allocate per frame.
const _waterZenith = new THREE.Color();
const _waterHorizon = new THREE.Color();
const _waterSun = new THREE.Color();
const _waterCelestial = createCelestialState();
const _waterAtmosphere = createAtmosphereState();

export const WaterAnimationManager: React.FC = () => {
  const reducedMotion = useReducedMotion();
  const { scene } = useThree();
  const skyRef = useRef<THREE.Mesh | null>(null);
  const phase = useRef({ time: 0 });
  useFrame((_state, delta) => {
    const { gameDay, gameTime, gameSpeed, weather, isTabVisible } =
      useGameSimulationStore.getState();
    if (!isTabVisible) return;
    // The water phase is render seconds, the convention NaturalDuckPond and the
    // fountain already follow. It was game minutes x 0.38, a factor authored
    // at the old 180x default pace (pace.ts); at today's 30x it ran at 0.19 s
    // per second, so the lake bed's caustics took four minutes per cycle and
    // read as a still print (2026-11-07, Nell: "Can we animate water please").
    // It holds, keeping its phase, while the world is paused (benchmarks pause
    // it unless `motion=1`), under reduced motion and in a hidden tab, and a
    // `holdFrame` advances with delta 0. Clamping a long frame stops a jump.
    // Working if water moves at one pace at every game pace and stands still
    // under all four holds.
    if (!reducedMotion && gameSpeed > 0 && delta > 0) {
      phase.current.time += Math.min(delta, 0.1);
    }
    WATER_VISUAL_TIME.value = phase.current.time;
    WATER_RIPPLE_DETAIL.value = useGraphicsStore.getState().graphics.quality === 'low' ? 0 : 1;
    if (waterMaterials.size === 0) return;
    const atmosphere = sampleAtmosphere(gameDay, gameTime, weather, _waterAtmosphere);
    const celestial = sampleCelestial(atmosphere, _waterCelestial);
    const daylight = atmosphere.daylight * atmosphere.lightMultiplier;

    _waterZenith.copy(WATER_ZENITH_NIGHT).lerp(WATER_ZENITH_DAY, daylight);
    _waterHorizon.copy(WATER_HORIZON_NIGHT).lerp(WATER_HORIZON_DAY, daylight);
    _waterHorizon.lerp(WATER_HORIZON_TWILIGHT, Math.min(1, atmosphere.twilight) * 0.55);
    // Cloud cover flattens both stops toward a grey overcast dome.
    const overcast = atmosphere.cloudCoverage * 0.7 * daylight;
    _waterZenith.lerp(WATER_OVERCAST, overcast);
    _waterHorizon.lerp(WATER_OVERCAST, overcast);
    _waterSun.copy(WATER_SUN_TINT).multiplyScalar(celestial.sunOpacity * (0.35 + daylight * 0.65));

    // Reuse the sky's settled palette, including its cool blue-hour horizon.
    // The retained analytic fallback covers staged loading and isolated tests.
    // No render target, texture lookup, new light or per-frame allocation.
    // Working if dusk/night water reflects the displayed sky instead of an
    // independent amber palette, with the existing single-pass material.
    if (!skyRef.current?.parent) {
      const dome = scene.getObjectByName('analytic-sky-dome');
      skyRef.current = dome instanceof THREE.Mesh ? dome : null;
    }
    const sky = skyRef.current?.material;
    if (sky instanceof THREE.ShaderMaterial) {
      const top = sky.uniforms.topColor?.value;
      const horizon = sky.uniforms.horizonColor?.value;
      if (top instanceof THREE.Color) _waterZenith.lerp(top, WATER_SKY_RADIANCE.value);
      if (horizon instanceof THREE.Color) _waterHorizon.lerp(horizon, WATER_SKY_RADIANCE.value);
    }
    // The mirrored deck takes the displayed sky's cover and lit cloud colour.
    const cloudAmount =
      sky instanceof THREE.ShaderMaterial ? sky.uniforms.cloudAmount?.value : null;
    WATER_CLOUD_COVER.value =
      typeof cloudAmount === 'number' ? cloudAmount : atmosphere.cloudCoverage;
    const cloudLit = sky instanceof THREE.ShaderMaterial ? sky.uniforms.uCloudLit?.value : null;
    if (cloudLit instanceof THREE.Color) WATER_CLOUD_TONE.value.copy(cloudLit);
    else WATER_CLOUD_TONE.value.copy(_waterHorizon);

    WATER_WIND.value = atmosphere.wind;
    WATER_PRECIPITATION.value = atmosphere.precipitation;
    waterMaterials.forEach((material) => {
      const uniforms = material.uniforms;
      const transparent =
        material.userData.actualWaterBed === true && WATER_RIPPLE_DETAIL.value > 0;
      if (material.transparent !== transparent) {
        material.transparent = transparent;
        material.depthWrite = !transparent;
        material.needsUpdate = true;
      }
      uniforms.uTime.value = phase.current.time;
      uniforms.uWetness.value = atmosphere.wetness;
      uniforms.uPrecipitation.value = atmosphere.precipitation;
      uniforms.uWind.value = atmosphere.wind;
      uniforms.uDaylight.value = daylight;
      uniforms.uSkyZenith.value.copy(_waterZenith);
      uniforms.uSkyHorizon.value.copy(_waterHorizon);
      uniforms.uAfterglow.value =
        sky instanceof THREE.ShaderMaterial
          ? (sky.uniforms.uAfterglow?.value ?? 0) *
            (sky.uniforms.uSkyAfterglowStrength?.value ?? 1) *
            WATER_SKY_RADIANCE.value
          : 0;
      const afterglowColour =
        sky instanceof THREE.ShaderMaterial ? sky.uniforms.uAfterglowColor?.value : null;
      if (afterglowColour instanceof THREE.Color)
        uniforms.uAfterglowColour.value.copy(afterglowColour);
      uniforms.uSunColour.value.copy(_waterSun);
      waterBodyTint(uniforms.uBodyTint.value, _waterHorizon, celestial.goldenHour);
      uniforms.uSunDirection.value.set(
        celestial.sunDirection[0],
        celestial.sunDirection[1],
        celestial.sunDirection[2]
      );
    });
  });
  return null;
};

interface UnifiedWaterSurfaceMaterialProps {
  kind?: WaterKind;
  /** Real maximum submerged bed depth. Opt-in, main canal remains opaque. */
  bedDepth?: number;
  /** Pin the supported outlet's northern edge to its curved crest datum. */
  outletApron?: boolean;
  /**
   * The main canal's east bank opens into the outlet over the mouth. Its depth
   * there is measured to the bank ends, not to a bank that is not there.
   */
  canalMouth?: boolean;
  deep?: string;
  shallow?: string;
  reflection?: string;
  flowSpeed?: number;
  flowDirection?: readonly [number, number];
  opacity?: number;
  radial?: boolean;
  /**
   * Measure shore distance ACROSS the flow only. A river or canal is authored
   * as a run of separate plane segments, so a four-sided edge distance puts a
   * full-strength foam band 1-2 units in from every segment END - a ladder of
   * bright transverse bars down the watercourse, doubled where the 0.5-unit
   * segment overlaps stack. Lakes and ponds are `radial` and unaffected.
   */
  crossOnly?: boolean;
  /** Vertical falling sheet, driven by the same water clock and daylight. */
  falling?: boolean;
  /** Local hydraulic finish on the existing receiving river draw only. */
  weirImpact?: boolean;
  /**
   * Shore radii in metres along the mesh's U and V (world x and z for a flat
   * radial surface). Bounded water with radii reflects its far bank on Medium
   * and up (WATER_BANK_PROFILE); without them there is no bank term.
   */
  bankRadii?: readonly [number, number];
}

export const UnifiedWaterSurfaceMaterial: React.FC<UnifiedWaterSurfaceMaterialProps> = ({
  kind = 'lake',
  bedDepth = 0,
  outletApron = false,
  canalMouth = false,
  deep = '#153747',
  shallow = '#3f7f8c',
  reflection = '#b9dce3',
  flowSpeed,
  flowDirection = DEFAULT_WATER_FLOW,
  opacity = 0.88,
  radial = false,
  crossOnly = false,
  falling = false,
  weirImpact = false,
  bankRadii,
}) => {
  const profile = WATER_PROFILES[kind];
  const actualBedDepth = Number.isFinite(bedDepth) ? Math.max(0, bedDepth) : 0;
  const actualBed = falling || actualBedDepth > 0;
  const speed = flowSpeed ?? profile.speed;
  const flowX = flowDirection[0];
  const flowY = flowDirection[1];
  const bankX = bankRadii?.[0] ?? 0;
  const bankZ = bankRadii?.[1] ?? 0;
  const material = useMemo(() => {
    const direction = new THREE.Vector2(flowX, flowY);
    if (direction.lengthSq() < 0.0001) direction.set(0, 1);
    direction.normalize();
    const crossFlow = new THREE.Vector2(-direction.y, direction.x);
    // The three ripple axes are constant for the life of the material. They
    // used to be `normalize()`d once PER FRAGMENT; hoisting them to uniforms is
    // bit-identical output for three fewer inverse square roots per pixel.
    const rippleA = crossFlow.clone().multiplyScalar(0.16).add(direction).normalize();
    // Counter-cross the weaker trains so calm water avoids parallel bands.
    const rippleB = crossFlow.clone().multiplyScalar(-0.85).add(direction).normalize();
    const rippleC = crossFlow.clone().multiplyScalar(1.35).add(direction).normalize();
    const value = new THREE.ShaderMaterial({
      name: 'MillOS Unified Water Surface',
      // These are authored, immutable material properties. Compile out work
      // whose result is always zero or replaced by the falling-sheet finish.
      // Working if sheltered water has no foam path and the weir has no sky
      // reflection path, with identical pixels at the same phase and weather.
      defines: {
        ...(falling
          ? { MILLOS_FALLING_WATER: 1 }
          : profile.shoreFoam > 0
            ? { MILLOS_SHORE_FOAM: 1 }
            : {}),
        ...(weirImpact ? { MILLOS_WEIR_IMPACT: 1 } : {}),
        ...(outletApron ? { MILLOS_OUTLET_APRON: 1 } : {}),
        ...(canalMouth ? { MILLOS_CANAL_MOUTH: 1 } : {}),
      },
      uniforms: {
        uWaterFinish: WATER_POLISH_GAIN,
        uWaterCraft: WATER_CRAFT_GAIN,
        uBedDepth: { value: actualBedDepth },
        uTransmission: { value: actualBed ? 1 : 0 },
        uAbsorption: { value: new THREE.Vector3(...WATER_ABSORPTION) },
        ...(weirImpact
          ? {
              uSceneReflection: WATER_SCENE_REFLECTION.texture,
              uSceneProjector: WATER_SCENE_REFLECTION.matrix,
              uSceneReflectionReady: WATER_SCENE_REFLECTION.ready,
              uSceneReflectionGain: WATER_SCENE_REFLECTION.gain,
            }
          : {}),
        uTime: { value: 0 },
        // Same-page zero control; no clocks, geometry or lights are replaced.
        uWeirFinish: { value: falling || weirImpact ? 1 : 0 },
        uWeirImpact: {
          value: new THREE.Vector4(
            ...CANAL_WEIR_IMPACT.position,
            CANAL_WEIR_IMPACT.halfWidth,
            CANAL_WEIR_IMPACT.runMetres
          ),
        },
        uDeep: { value: new THREE.Color(deep) },
        uShallow: { value: new THREE.Color(shallow) },
        uReflection: { value: new THREE.Color(reflection) },
        uFlowDirection: { value: direction },
        uDrift: { value: profile.drift },
        uCrossFlow: { value: crossFlow },
        uRippleA: { value: rippleA },
        uRippleB: { value: rippleB },
        uRippleC: { value: rippleC },
        uSkyRadiance: WATER_SKY_RADIANCE,
        uRippleDetail: WATER_RIPPLE_DETAIL,
        uSkyDetail: WATER_SKY_DETAIL,
        uCloudCover: WATER_CLOUD_COVER,
        uCloudTone: WATER_CLOUD_TONE,
        // Still water only (lake, pond, canal): the authored cyan moves toward
        // natural water on Medium and up (WATER_NATURAL_PROFILE); Low keeps it
        // exactly. The canal read as a flat deep blue (final5-med-12 village).
        uNaturalBody: {
          value:
            kind === 'lake' || kind === 'pond' || kind === 'canal'
              ? WATER_NATURAL_PROFILE.weight
              : 0,
        },
        uBankDetail: WATER_BANK_DETAIL,
        uBankRadii: { value: new THREE.Vector2(bankX, bankZ) },
        uFlowSpeed: { value: speed },
        uWaveHeight: { value: profile.waveHeight },
        uRippleStrength: { value: profile.rippleStrength },
        uRoughness: { value: profile.roughness },
        uShoreFoam: { value: profile.shoreFoam },
        uOpacity: { value: opacity },
        uRadial: { value: radial ? 1 : 0 },
        uCrossOnly: { value: crossOnly ? 1 : 0 },
        uWetness: { value: 0 },
        uPrecipitation: { value: 0 },
        uRainRings: RAIN_RING_STRENGTH,
        uWind: { value: 0.2 },
        uDaylight: { value: 1 },
        uBodyTint: { value: new THREE.Color(1, 1, 1) },
        uSkyZenith: { value: WATER_ZENITH_DAY.clone() },
        uSkyHorizon: { value: WATER_HORIZON_DAY.clone() },
        uSunColour: { value: WATER_SUN_TINT.clone() },
        uAfterglow: { value: 0 },
        uAfterglowColour: { value: new THREE.Color('#ffb66f') },
        uSunDirection: { value: new THREE.Vector3(0.35, 0.86, 0.37) },
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      },
      vertexShader: `
        #include <fog_pars_vertex>
        uniform float uTime;
        uniform vec2 uFlowDirection;
        uniform vec2 uCrossFlow;
        uniform float uFlowSpeed;
        uniform float uWind;
        uniform float uWaveHeight;
        uniform float uRippleDetail;
        uniform float uRadial;
        uniform float uCrossOnly;
        varying vec2 vUv;
        varying float vWave;
        varying vec3 vWorldPosition;
        varying vec3 vWorldNormal;
        void main() {
          vUv = uv;
          vec2 crossFlow = uCrossFlow;
          float along = dot(position.xy, uFlowDirection);
          float across = dot(position.xy, crossFlow);
          float waveA = sin(along * 0.32 + uTime * uFlowSpeed);
          float waveB = cos(across * 0.44 - uTime * uFlowSpeed * 0.71);
          vWave = (waveA + waveB) * 0.5;
          vec2 waveDerivative =
            cos(along * 0.32 + uTime * uFlowSpeed) * 0.32 * uFlowDirection
            - sin(across * 0.44 - uTime * uFlowSpeed * 0.71) * 0.44 * crossFlow;
          float windAmplitude = mix(0.75, 1.45, clamp(uWind, 0.0, 1.0));
          float crossEdge = min(uv.x, 1.0 - uv.x);
          float boxEdge = min(crossEdge, min(uv.y, 1.0 - uv.y));
          float edge = mix(mix(boxEdge, crossEdge, uCrossOnly), 1.0 - length(uv * 2.0 - 1.0), uRadial);
          // Hold the shoreline at its authored datum. Only the interior swell
          // moves, so a lower, uneven bank never exposes a flashing gap.
          float waveEnvelope = smoothstep(0.0, 0.12, edge);
          #ifdef MILLOS_OUTLET_APRON
          // Shape XY maps to world X,-Z here. Hold the mouth at the same
          // datum as the curved film, avoiding a waving gap at the crest.
          if (uRippleDetail > 0.0) waveEnvelope *= smoothstep(0.0,0.45,
            -position.y-(${CANAL_OUTLET.north.toFixed(3)}));
          #endif
          vec2 heightDerivative = waveDerivative * (uWaveHeight * 0.5) * windAmplitude * waveEnvelope;
          vec3 displaced = position;
          displaced.z += vWave * uWaveHeight * windAmplitude * waveEnvelope;
          vec3 localNormal = normalize(vec3(-heightDerivative.x, -heightDerivative.y, 1.0));
          #ifdef MILLOS_FALLING_WATER
          // Actual crest curvature, rather than a synthetic flat-plane normal.
          // Low keeps its original wave displacement and normal exactly.
          if (uRippleDetail > 0.0) {
            displaced = position;
            localNormal = normal;
          }
          #endif
          vWorldNormal = normalize(mat3(modelMatrix) * localNormal);
          vWorldPosition = (modelMatrix * vec4(displaced, 1.0)).xyz;
          vec4 mvPosition = modelViewMatrix * vec4(displaced, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader: `
        #include <fog_pars_fragment>
        uniform float uWaterFinish;
        uniform float uWaterCraft;
        uniform float uBedDepth;
        uniform float uTransmission;
        uniform vec3 uAbsorption;
        #ifdef MILLOS_WEIR_IMPACT
        uniform sampler2D uSceneReflection;
        uniform mat4 uSceneProjector;
        uniform float uSceneReflectionReady;
        uniform float uSceneReflectionGain;
        #endif
        uniform vec3 uDeep;
        uniform vec3 uShallow;
        uniform vec3 uReflection;
        uniform vec2 uRippleA;
        uniform vec2 uRippleB;
        uniform vec2 uRippleC;
        uniform float uRippleStrength;
        uniform float uRoughness;
        uniform float uShoreFoam;
        uniform float uSkyRadiance;
        uniform float uRippleDetail;
        uniform float uTime;
        uniform float uFlowSpeed;
        uniform float uOpacity;
        uniform float uRadial;
        uniform float uCrossOnly;
        uniform float uWetness;
        uniform float uPrecipitation;
        uniform float uRainRings;
        uniform float uDaylight;
        uniform vec3 uBodyTint;
        uniform vec3 uSkyZenith;
        uniform vec3 uSkyHorizon;
        uniform vec3 uSunColour;
        uniform float uAfterglow;
        uniform vec3 uAfterglowColour;
        uniform vec3 uSunDirection;
        uniform float uSkyDetail;
        uniform float uCloudCover;
        uniform vec3 uCloudTone;
        uniform float uNaturalBody;
        uniform float uBankDetail;
        uniform float uWeirFinish;
        uniform vec4 uWeirImpact;
        uniform vec2 uBankRadii;
        uniform vec2 uFlowDirection;
        uniform float uDrift;
        uniform float uWind;
        varying vec2 vUv;
        varying float vWave;
        varying vec3 vWorldPosition;
        varying vec3 vWorldNormal;
        float millosWaterHash(vec2 p) {
          vec3 q = fract(vec3(p.xyx) * 0.1031);
          q += dot(q, q.yzx + 33.33);
          return fract((q.x + q.y) * q.z);
        }
        float millosWaterNoise(vec2 p) {
          vec2 cell = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(millosWaterHash(cell), millosWaterHash(cell + vec2(1.0, 0.0)), f.x),
            mix(millosWaterHash(cell + vec2(0.0, 1.0)), millosWaterHash(cell + vec2(1.0)), f.x), f.y);
        }
        ${JUNCTION_FROTH_GLSL}
        ${RAIN_RINGS_GLSL}
        // Natural body (WATER_NATURAL_PROFILE): the authored cyan read as a
        // saturated swimming-pool tone (final4-med-12 rubric). Same luminance,
        // toward a muted blue-green.
        vec3 millosNaturalWater(vec3 c) {
          vec3 pondTint = vec3(${WATER_NATURAL_PROFILE.tint.map((v) => v.toFixed(3)).join(', ')});
          float bodyLuma = dot(c, vec3(0.2126, 0.7152, 0.0722));
          return mix(c, pondTint * (bodyLuma / dot(pondTint, vec3(0.2126, 0.7152, 0.0722))),
            uNaturalBody);
        }
        void main() {
          // Shade the water body once, before adding incident sky radiance.
          // Previously a final daylight multiplier also darkened the already
          // night-coloured reflection, making lit sky reflect as a black hole.
          float illumination = mix(0.14, 1.0,
            clamp(uDaylight * (1.0 + uWetness * 0.08), 0.0, 1.0));
          float bodyLight = mix(1.0, illumination, uSkyRadiance);
          vec3 colour;
          float opticalFoam = 0.0;
          float opticalFacing = 1.0;
          float opticalReflectance = 0.0;
          float filmCoverage = 1.0;
          #ifdef MILLOS_FALLING_WATER
          // Fine vertical filaments stay quiet at the crest and aerate toward
          // the foot. Pixel filtering prevents distant white pinpricks. The
          // Low/zero arm retains the original sheet exactly.
          if (uRippleDetail > 0.0 && uWeirFinish > 0.0) {
            float across = vWorldPosition.x - uWeirImpact.x;
            float drop = clamp(1.0 - vUv.y, 0.0, 1.0);
            float travel = uTime * uFlowSpeed;
            float filamentPhase = across * 23.0
              + millosWaterNoise(vec2(across * 0.8, 2.7)) * 14.0
              + sin(across * 2.1) * 1.4
              + sin(vWorldPosition.y * 4.0 + travel * 5.1) * drop * 0.40;
            float filamentFilter = 1.0 - smoothstep(0.70, 2.40, fwidth(filamentPhase));
            float filament = smoothstep(0.64, 0.96, 0.5 + 0.5 * cos(filamentPhase))
              * filamentFilter * (0.25 + 0.75 * millosWaterNoise(vec2(across * 2.7, 9.4)));
            float airDetail = 1.0 - smoothstep(0.055, 0.16,
              max(fwidth(across), fwidth(vWorldPosition.y)));
            float air = mix(0.5, millosWaterNoise(vec2(across * 3.5,
              vWorldPosition.y * 1.2 + travel * 3.0)), airDetail);
            float aeration = smoothstep(0.18, 0.92, drop) * smoothstep(0.40, 0.78, air);
            float foot = 1.0 - smoothstep(0.0, 0.16, vUv.y);
            float film = 0.52 + 0.12 * sin(across * 7.0 + sin(across * 2.7));
            colour = mix(uDeep, uShallow, film);
            colour = mix(colour, uReflection, filament * (0.04 + drop * 0.15)
              + aeration * 0.24 + foot * (0.20 + air * 0.16));
            opticalFoam = clamp(aeration*.6 + foot*.4 + filament*.2,0.0,.96);
            if (uWaterCraft > 0.0 && uWaterFinish > 0.0) {
              // Broad clear ribbons carry finer lit threads down the face.
              // Coverage only softens the outer centimetres inside the mesh;
              // the crest, wall attachment and supported fall stay unchanged.
              float ribbon = millosWaterNoise(vec2(across*1.6,
                vWorldPosition.y*.65+travel*2.1));
              float threads = filament * smoothstep(.24,.74,ribbon);
              vec3 ribbonColour = mix(uDeep,uShallow,.35+ribbon*.35);
              ribbonColour = mix(ribbonColour,uReflection,
                threads*(.12+drop*.20)+aeration*.18+foot*.22);
              colour = mix(colour,ribbonColour,uWaterCraft*uWaterFinish*.72);
              float side = uWeirImpact.z-abs(across);
              float edgeSoftness = .025+drop*.085;
              filmCoverage = mix(1.0,smoothstep(0.0,edgeSoftness,side),
                uWaterCraft*uWaterFinish);
              opticalFoam = mix(opticalFoam,
                clamp(aeration*.65+foot*.48+threads*.28,0.0,.96),uWaterCraft*uWaterFinish);
            }
            colour *= bodyLight;
            // A rounded crest catches the real sky/sun using its actual normal.
            // No emissive stripe; the sun term disappears with daylight.
            vec3 filmNormal = normalize(vWorldNormal);
            vec3 filmView = normalize(cameraPosition-vWorldPosition);
            if (dot(filmNormal,filmView)<0.0) filmNormal = -filmNormal;
            vec3 filmBounce = reflect(-filmView,filmNormal);
            float crest = smoothstep(.64,.98,vUv.y);
            float filmFresnel = pow(1.0-max(dot(filmNormal,filmView),0.0),5.0);
            vec3 filmSky = mix(uSkyHorizon,uSkyZenith,clamp(filmBounce.y,0.0,1.0));
            float filmRoughness = clamp(.15+length(fwidth(filmNormal)),.15,.4);
            float filmSun = pow(max(dot(filmBounce,uSunDirection),0.0),
              2.0/(filmRoughness*filmRoughness)-2.0);
            colour = mix(colour,filmSky,crest*filmFresnel*.32*uWaterCraft*uWaterFinish);
            colour += uSunColour*filmSun*uDaylight*crest*.18*uWaterCraft*uWaterFinish;
          } else {
            // A vertical weir has no useful XZ phase gradient down its face.
            // Thin falling ribbons in XY, with downward-travelling breakup,
            // give it readable motion using the existing clock and one draw.
            float fallY = vWorldPosition.y * 3.4 + uTime * 2.2;
            float seam = vWorldPosition.x * 12.0
              + sin(vWorldPosition.x * 2.7) * 3.4
              + sin(vWorldPosition.x * 7.1) * 1.3;
            float curl = sin(fallY + sin(vWorldPosition.x * 3.0)) * 1.5
              + sin(fallY * 2.31 - vWorldPosition.x * 1.7) * 0.55;
            float stream = 0.5 + 0.5 * sin(seam + curl);
            float thread = 0.5 + 0.5 * sin(vWorldPosition.x * 41.3
              + sin(fallY * 3.1 + vWorldPosition.x * 4.7) * 2.4);
            float pulse = 0.5 + 0.5 * sin(vWorldPosition.y * 12.0
              + uTime * 9.0 + vWorldPosition.x * 4.0);
            float brokenFoam = smoothstep(0.70, 0.98,
              stream * 0.5 + thread * 0.22 + pulse * 0.28);
            float landing = 1.0 - smoothstep(0.0, 0.18, vUv.y);
            colour = mix(uDeep, uShallow, 0.22 + 0.45 * stream);
            colour = mix(colour, uReflection,
              brokenFoam * 0.7 + landing * (0.12 + pulse * 0.12));
            colour *= bodyLight;
          }
          #else
          vec2 centred = vUv * 2.0 - 1.0;

          // Three travelling wave trains in world space. UV-scaled phases
          // forced every surface to carry the same number of waves, stretching
          // broad white bands across long canals and compressing them on small
          // ponds. World-space wavelengths stay physically consistent and
          // continue seamlessly between neighbouring water meshes.
          vec2 waterCoord = vWorldPosition.xz;
          // The accepted sub-metre finish is the production path.
          // Working if water keeps a quiet sheen without long parallel bands,
          // and distant crests fade instead of turning into sparkling aliases.
          vec2 axisB = uRippleB;
          vec2 axisC = uRippleC;
          const float frequencyA = 7.30;
          const float frequencyB = 11.70;
          const float frequencyC = 4.90;
          const float bendC = 0.85;
          const float bendA = 0.35;
          // The ripple field drifts downstream at the profile's drift; the
          // trains still travel both ways inside it, so it flows, not slides.
          vec2 rippleCoord = waterCoord - uFlowDirection * (uTime * uDrift);
          float phaseC = dot(rippleCoord, axisC) * frequencyC + uTime * uFlowSpeed * 0.63;
          float rawC = cos(phaseC);
          float phaseA = dot(rippleCoord, uRippleA) * frequencyA + uTime * uFlowSpeed * 1.62
            + rawC * bendC;
          float rawA = sin(phaseA);
          float phaseB = dot(rippleCoord, axisB) * frequencyB
            - uTime * uFlowSpeed * 1.09 + rawA * bendA;
          // Screen derivatives filter only the finish, never its world phase.
          // Neighbouring segments keep continuous waves regardless of UV size.
          vec3 rippleFilter = 1.0 - smoothstep(vec3(0.70), vec3(2.40),
            vec3(fwidth(phaseA), fwidth(phaseB), fwidth(phaseC)));
          float rippleA = rawA * rippleFilter.x;
          float rippleB = sin(phaseB) * rippleFilter.y;
          float rippleC = rawC * rippleFilter.z;
          // Weather is uniform across the draw, so dry frames skip the ring
          // field on a uniform branch. Staggered drop events with radial
          // slopes (shaders/rainRings.ts, from glsl-studies liquids/14); the
          // old in-phase tile tilted every ring along one diagonal.
          float rainRipple = 0.0;
          vec2 rainSlope = vec2(0.0);
          // Where a ring is under a few pixels it cannot be drawn, but rain
          // still breaks the water: hand the unresolved share to the glint's
          // roughness and the mirror's reflectance below (millosRainFar).
          float rainFar = uPrecipitation * uRainRings
            * millosRainUnresolved(length(fwidth(vWorldPosition.xz)));
          if (uPrecipitation > 0.0) {
            vec3 rainRings = millosRainRings(vWorldPosition.xz, uTime, uPrecipitation * uRainRings);
            rainRipple = rainRings.z;
            rainSlope = rainRings.xy * (0.35 + uRippleStrength * 0.65);
          }
          float ripples =
            rippleA * 0.54 +
            rippleB * 0.26 +
            rippleC * 0.10 +
            vWave * 0.06 +
            rainRipple * 0.08;

          // DEPTH IS DISTANCE FROM THE BANK, not a UV ramp. The old
          // 0.48 + vUv.y * 0.16 gradient ran across the mesh regardless of
          // where the shore actually was, so one side of every pond read as
          // permanently deeper than the other.
          // planeGeometry maps UV.x across the mesh width, so crossEdge is the
          // cross-stream distance to the bank; boxEdge also counts the two
          // ends, which is what a pond-shaped plane wants and a river does not.
          float crossEdge = min(vUv.x, 1.0 - vUv.x);
          // 2026-11-07: where the canal meets its outlet both waters measured
          // depth to a bank at the seam, so each drew its shallow ramp and wet
          // margin along a line of open water: a pale stripe between two blues.
          // Both now measure to the stone that is actually there, in metres
          // over their own width, so the seam is deep on both sides.
          #ifdef MILLOS_CANAL_MOUTH
          {
            float mouthZ = vWorldPosition.z;
            float mouthNorth = ${(CANAL_OUTLET.south - CANAL_OUTLET.width).toFixed(3)};
            float mouthSouth = ${CANAL_OUTLET.south.toFixed(3)};
            if (mouthZ > mouthNorth && mouthZ < mouthSouth) {
              float toEnd = min(mouthZ - mouthNorth, mouthSouth - mouthZ);
              float toCorner = length(vec2(${CANAL_OUTLET.west.toFixed(3)} - vWorldPosition.x, toEnd));
              crossEdge = min(vUv.x, toCorner / ${(CANAL_OUTLET.west - CANAL_OUTLET.canalOuterWest - 1).toFixed(3)});
            }
          }
          #endif
          float boxEdge = min(crossEdge, min(vUv.y, 1.0 - vUv.y));
          float linearEdge = mix(boxEdge, crossEdge, uCrossOnly);
          float radialEdge = 1.0 - length(centred);
          float edge = max(mix(linearEdge, radialEdge, uRadial), 0.0);
          #ifdef MILLOS_OUTLET_APRON
          {
            // Distance to the L's walls; its west end is open to the canal.
            vec2 p = vWorldPosition.xz;
            float innerX = ${(CANAL_OUTLET.east - CANAL_OUTLET.width).toFixed(3)};
            float innerZ = ${(CANAL_OUTLET.south - CANAL_OUTLET.width).toFixed(3)};
            float toWall = min(${CANAL_OUTLET.south.toFixed(3)} - p.y, ${CANAL_OUTLET.east.toFixed(3)} - p.x);
            if (p.y < innerZ) toWall = min(toWall, p.x - innerX);
            else if (p.x < innerX) toWall = min(toWall, p.y - innerZ);
            else toWall = min(toWall, length(p - vec2(innerX, innerZ)));
            edge = max(toWall, 0.0) / ${CANAL_OUTLET.width.toFixed(1)};
          }
          #endif
          float depth = clamp(smoothstep(0.0, 0.34, edge) + ripples * 0.012 * uRippleStrength, 0.0, 1.0);
          // Still water's deep end lifts toward the shallows on Medium
          // (WATER_NATURAL_PROFILE.deepLift): the fully deep core read as a
          // dark smudge at noon. Low and the river keep the authored deep.
          vec3 deepBody = uDeep;
          if (uRippleDetail > 0.0 && uNaturalBody > 0.0) {
            deepBody = mix(uDeep, uShallow, ${WATER_NATURAL_PROFILE.deepLift.toFixed(2)});
          }
          colour = mix(uShallow, deepBody, depth) * bodyLight * uBodyTint;
          // Natural body on still water, Medium and up (millosNaturalWater).
          if (uRippleDetail > 0.0 && uNaturalBody > 0.0) {
            colour = millosNaturalWater(colour);
          }

          // Micro-relief from the analytic derivatives of the same three wave
          // trains. The vertex stage carries the long swell; this is the
          // centimetre chop that makes the reflection break up. No texture
          // fetch, no second pass - purely ALU, which is the budget we have.
          // Chain rule follows both phase bends. Heights shrink with the
          // shorter wavelengths, preserving centimetre-scale relief instead
          // of turning the same amplitude into steep ridges.
          vec2 gradientC = -sin(phaseC) * frequencyC * axisC;
          vec2 gradientA = cos(phaseA) * (frequencyA * uRippleA + gradientC * bendC);
          vec2 gradientB = cos(phaseB) * (frequencyB * axisB + gradientA * bendA);
          vec2 slope = gradientA * rippleFilter.x * 0.0048
            + gradientB * rippleFilter.y * 0.0015
            + gradientC * rippleFilter.z * 0.0028;
          slope *= uRippleStrength;
          // Metre-scale ripple normal. The trains above are 0.5-1.3 m with a
          // 0.009 peak slope, which moves neither the Fresnel nor the reflected
          // sky, so at site-camera range the water read as a still gradient.
          // Two 1.9-3 m counter-crossed trains at ~0.03 slope bend the sky band
          // faintly. They scroll on uTime, which reduced motion freezes, and
          // fade where unresolved. Low skips them on a uniform branch.
          // Working if the pond and canal carry a faint broken sky sheen.
          // Long-wave bends and a calm/rough envelope keep the two trains from
          // printing as parallel stripes (the first pass read as corrugation).
          if (uRippleDetail > 0.0) {
            float macroBend = sin(dot(rippleCoord, uRippleA) * 0.37) * 1.8;
            float macroA = dot(rippleCoord, axisB) * 2.1 + uTime * uFlowSpeed * 0.9 + macroBend;
            float macroB = dot(rippleCoord, axisC) * 3.3 - uTime * uFlowSpeed * 0.7
              + sin(macroA) * 0.6 + cos(dot(rippleCoord, uRippleA) * 0.53) * 1.4;
            float macroGust = 0.5 + 0.5 * sin(dot(rippleCoord, vec2(0.31, -0.95)) * 0.41
              + sin(dot(rippleCoord, axisB) * 0.23) * 2.0);
            vec2 macroFilter = 1.0 - smoothstep(vec2(0.70), vec2(2.40),
              vec2(fwidth(macroA), fwidth(macroB)));
            vec2 macroSlope = cos(macroA) * 2.1 * axisB * 0.007 * macroFilter.x
              + cos(macroB) * 3.3 * axisC * 0.0045 * macroFilter.y;
            slope += macroSlope * (0.25 + 0.75 * macroGust) * (0.5 + uRippleStrength)
              * uRippleDetail;
          }
          #ifdef MILLOS_WEIR_IMPACT
          float weirFoam = 0.0;
          // Derivatives are outside the spatial branch; even boundary quads
          // have a valid footprint. Bounds on the bent phase gradients filter
          // the rolling normal before it can become sub-pixel glitter.
          vec2 hydraulicFootprint = fwidth(waterCoord);
          if (uRippleDetail > 0.0 && uWeirFinish > 0.0) {
            vec2 impactCoord = waterCoord - uWeirImpact.xy;
            float run = -impactCoord.y;
            if (run > -0.12 && run < uWeirImpact.w
                && abs(impactCoord.x) < uWeirImpact.z + uWeirImpact.w * 0.5) {
              float across = impactCoord.x - run * 0.18;
              float spread = uWeirImpact.z + max(run, 0.0) * 0.22;
              float mask = smoothstep(-0.12, 0.12, run)
                * (1.0 - smoothstep(uWeirImpact.w * 0.45, uWeirImpact.w, run))
                * (1.0 - smoothstep(spread * 0.74, spread, abs(across)));
              vec2 boilPhase = vec2(
                across * 9.0 + sin(run * 4.0 - uTime * 1.8) * 1.2,
                run * 11.0 - uTime * 4.0 + sin(across * 2.1) * 1.1);
              vec2 boilFootprint = vec2(
                dot(hydraulicFootprint, vec2(9.0, 6.5)),
                dot(hydraulicFootprint, vec2(2.4, 11.5)));
              vec2 boilFilter = 1.0 - smoothstep(vec2(0.70), vec2(2.40), boilFootprint);
              slope += vec2(sin(boilPhase.x), cos(boilPhase.y)) * boilFilter
                * mask * 0.075 * uWeirFinish;
              float foamDetail = 1.0 - smoothstep(0.03, 0.12,
                max(hydraulicFootprint.x, hydraulicFootprint.y));
              float pockets = millosWaterNoise(vec2(across * 0.95, run * 1.4 - uTime * 0.6));
              // Thin contours gather air into broken lace, rather than filling
              // noise cells with broad painted white patches.
              float lace = 1.0 - smoothstep(0.03, 0.14, abs(pockets - 0.52));
              float froth = mix(0.32, lace, foamDetail);
              float foot = 1.0 - smoothstep(0.12, 0.85, run);
              float foamRun = 1.0 - smoothstep(0.80, 3.20, run);
              weirFoam = mask * foamRun * (foot * 0.28 + froth * 0.42) * uWeirFinish;
            }
          }
          #endif
          #ifdef MILLOS_WEIR_IMPACT
          if (uRippleDetail > 0.0 && uWaterFinish > 0.0) {
            float gathered = millosJunctionFroth(waterCoord,uWeirImpact,uTime,uFlowSpeed,uWaterCraft);
            weirFoam = mix(weirFoam,max(weirFoam,gathered),uWaterFinish);
            // Restrained spreading wake, bounded to the actual receiving pool.
            // Filter derivatives outside the spatial branch above, never from
            // fragments which may have returned before their neighbours.
            vec2 wake = vec2(waterCoord.x-uWeirImpact.x,
              uWeirImpact.y-waterCoord.y);
            float wakeRadius = length(wake*vec2(.65,1.0));
            float wakeMask = smoothstep(.0,.5,wake.y)
              * (1.0-smoothstep(2.0,uWeirImpact.w*2.4,wakeRadius));
            float wakeFilter = 1.0-smoothstep(.7,2.4,length(hydraulicFootprint)*8.0);
            vec2 wakeNormal = wake*vec2(.4225,1.0)/max(.1,wakeRadius);
            slope += wakeNormal*cos(wakeRadius*8.0-uTime*uFlowSpeed*2.2)
              * .012*wakeMask*wakeFilter*uWaterCraft*uWaterFinish;
          }
          #endif
          vec3 normal = normalize(vWorldNormal + vec3(slope.x + rainSlope.x, 0.0, slope.y + rainSlope.y));

          vec3 viewDirection = normalize(cameraPosition - vWorldPosition);
          // Cubic where the metre-scale ripple is drawn, Schlick's fifth power
          // on Low's unbroken mirror: see WATER_FRESNEL_EXPONENT(_FLAT).
          float fresnel = pow(1.0 - max(dot(normal, viewDirection), 0.0),
            mix(${WATER_FRESNEL_EXPONENT_FLAT.toFixed(1)}, ${WATER_FRESNEL_EXPONENT.toFixed(1)}, uRippleDetail));

          // Reflection without a render target: bounce the view ray off the
          // perturbed normal and read a two-stop analytic sky whose colours are
          // pushed every frame from the same atmosphere sample that drives the
          // real sky, sun and fog. High/Ultra may overlay captured junction scenery.
          vec3 reflected = reflect(-viewDirection, normal);
          // Linear in elevation: the square root reached 60% zenith blue by a
          // 20 degree bounce, so the reflection took the body's own hue.
          vec3 skyColour = mix(uSkyHorizon, uSkyZenith, clamp(reflected.y, 0.0, 1.0));
          // The same localized afterglow as the actual sky, reflected only
          // toward the setting sun. No offscreen camera or render target.
          // Working if the opposite bank stays cool and noon/night are unchanged.
          if (uAfterglow > 0.0001) {
            float sunwardReflection = max(dot(normalize(reflected.xz + vec2(0.0001)),
              normalize(uSunDirection.xz + vec2(0.0001))), 0.0);
            float glow = uAfterglow * pow(sunwardReflection, 2.0)
              * (1.0 - smoothstep(0.08, 0.38, reflected.y)) * smoothstep(-0.02, 0.04, reflected.y);
            skyColour = mix(skyColour, uAfterglowColour * 0.45 + vec3(0.0, 0.03, 0.06), glow * 0.55);
            skyColour += uAfterglowColour * glow * 0.86;
          }
          // Broad broken cloud reflections give quiet water depth without a
          // reflection camera. Metre-space phase follows the same slow breeze;
          // avoid bright painted stripes and fade at the horizon/shore.
          // Working if a moving ripple bends the soft sky bands, never the bank.
          float cloudBand = sin(reflected.x * 8.0 + reflected.z * 5.0 + uTime * 0.004)
            * sin(reflected.z * 13.0 - reflected.x * 3.0 - uTime * 0.003);
          float cloudReflection = smoothstep(0.22, 0.75, cloudBand)
            * smoothstep(0.04, 0.24, reflected.y) * (1.0 - smoothstep(0.58, 0.95, reflected.y));
          skyColour = mix(skyColour, uSkyHorizon * 0.85 + uSkyZenith * 0.15,
            cloudReflection * 0.2 * (0.3 + 0.7 * uDaylight));
          // Far-bank reflection (WATER_BANK_PROFILE). Walk the reflected ray's
          // heading to the shore (an ellipse, or straight walls across U on a
          // crossOnly canal); if it has risen less than the bank by then, it
          // sees bank rather than sky, and the reflected sky darkens at its
          // own hue. Round 5 painted a constant olive there: a flat teal band
          // (final5-med-06, 18:30, 22:00 water). The bank wanders along the
          // shore, a finer reed term breaks its line, and the ramp is wide.
          float bankHit = 0.0;
          if (uRippleDetail > 0.0 && uBankDetail > 0.0 && uBankRadii.x > 0.0) {
            float runLength = max(length(reflected.xz), 0.0001);
            vec2 heading = reflected.xz / runLength;
            // centred is the shore-normalised position; mesh V runs to -z.
            vec2 shoreStep = vec2(heading.x, -heading.y) / uBankRadii;
            float toShore;
            if (uCrossOnly > 0.5) {
              toShore = abs(shoreStep.x) > 1e-5
                ? max((sign(shoreStep.x) - centred.x) / shoreStep.x, 0.0)
                : 10000.0;
            } else {
              float stepA = max(dot(shoreStep, shoreStep), 1e-6);
              float stepB = dot(centred, shoreStep);
              float stepC = dot(centred, centred) - 1.0;
              toShore = max((-stepB + sqrt(max(stepB * stepB - stepA * stepC, 0.0))) / stepA, 0.0);
            }
            vec2 shorePoint = centred + shoreStep * toShore;
            // A masonry wall keeps a near-level top; a natural bank wanders.
            float bankWander = mix(1.0, 0.25, uCrossOnly);
            float bankHeight = ${WATER_BANK_PROFILE.bankMetres.toFixed(2)}
              * (1.0 + ((millosWaterNoise(shorePoint * 4.0 + vec2(2.3, 7.1)) - 0.5)
                * ${(WATER_BANK_PROFILE.bankVariation * 2).toFixed(2)}
                + (millosWaterNoise(shorePoint * ${WATER_BANK_PROFILE.reedScale.toFixed(1)} + vec2(5.9, 1.3)) - 0.5)
                * ${(WATER_BANK_PROFILE.reedVariation * 2).toFixed(2)}) * bankWander);
            float rise = reflected.y / runLength * toShore;
            bankHit = (1.0 - smoothstep(bankHeight * ${WATER_BANK_PROFILE.ramp[0].toFixed(2)},
              bankHeight * ${WATER_BANK_PROFILE.ramp[1].toFixed(2)}, rise)) * uBankDetail;
          }
          // Mirrored cloud and wind-roughened patches (WATER_SKY_DETAIL). The
          // band above is a function of the reflected DIRECTION alone, which
          // turns through about half a period across the whole lake from the
          // water camera, and the ripple moves it by a few percent of that: the
          // pond took one uniform sky over its depth gradient (final3-med-12
          // water). Projecting the reflected ray onto a cloud deck sweeps a few
          // hundred metres of deck across the same pond, so mirrored clouds
          // resolve and the ripple wobbles them. Cat's paws, the gust-roughened
          // patches that read as lighter streaks from above, raise the sky
          // weight where they pass. Low skips both on the same uniform branch.
          float pawSky = 0.0;
          if (uRippleDetail > 0.0 && uSkyDetail > 0.0) {
            // The deck sits deckHeightMetres up, so it also moves with the
            // reflection point: on direction alone the canal mirrored one patch.
            vec2 deck = reflected.xz / (reflected.y + ${WATER_SKY_DETAIL_PROFILE.deckLift.toFixed(2)})
              * ${WATER_SKY_DETAIL_PROFILE.deckScale.toFixed(2)}
              + waterCoord * ${(WATER_SKY_DETAIL_PROFILE.deckScale / WATER_SKY_DETAIL_PROFILE.deckHeightMetres).toFixed(4)}
              + uFlowDirection * uTime * 0.004;
            float deckCloud = millosWaterNoise(deck) * 0.62 + millosWaterNoise(deck * 2.31 + 4.7) * 0.38;
            float mirrored = smoothstep(${WATER_SKY_DETAIL_PROFILE.cloud[0].toFixed(2)},
              ${WATER_SKY_DETAIL_PROFILE.cloud[1].toFixed(2)}, deckCloud + uCloudCover * 0.25)
              * smoothstep(0.06, 0.22, reflected.y);
            // The bank hides the mirrored cloud with the sky, and a lake's deck
            // is half as strong (waterMirroredCloudWeight): a cloud-free cell
            // read as a dark smudge and the far shore as a white glare band.
            skyColour = mix(skyColour, uCloudTone, mirrored
              * mix(${WATER_SKY_DETAIL_PROFILE.cloudWeight.toFixed(2)}, ${WATER_SKY_DETAIL_PROFILE.radialCloudWeight.toFixed(2)}, uRadial)
              * (1.0 - bankHit) * uSkyDetail);
            vec2 gustCoord = waterCoord * ${WATER_SKY_DETAIL_PROFILE.pawScale.toFixed(3)}
              + uFlowDirection * uTime * 0.012;
            float gust = millosWaterNoise(gustCoord) * 0.65
              + millosWaterNoise(gustCoord * 2.7 + vec2(3.1, 8.3)) * 0.35;
            pawSky = smoothstep(${WATER_SKY_DETAIL_PROFILE.paw[0].toFixed(2)},
              ${WATER_SKY_DETAIL_PROFILE.paw[1].toFixed(2)}, gust)
              * ${WATER_SKY_DETAIL_PROFILE.pawReflectance.toFixed(3)} * (0.5 + uWind) * uSkyDetail;
            skyColour = mix(skyColour, uSkyHorizon, pawSky * 3.0);
          }
          float bankShade = mix(1.0, ${WATER_BANK_PROFILE.shade.toFixed(2)}, bankHit);
          vec3 reflectionColour = mix(uReflection * mix(0.08, 1.0, uDaylight), skyColour, 0.75);
          float reflectance = clamp(0.02 + fresnel * 0.98 + pawSky, 0.02, 0.95)
            * (1.0 - ${RAIN_FAR.reflectanceLoss.toFixed(2)} * rainFar);
          // Night sheen on still water (WATER_NIGHT_PROFILE): steep views
          // reflected a near-black zenith over a 14% body, and the lake centre
          // went near-black at 22:00 (final5-med-22). After dark the
          // reflection leans toward the horizon glow and keeps a floor.
          if (uRippleDetail > 0.0 && uNaturalBody > 0.0) {
            float nightSheen = ${WATER_NIGHT_PROFILE.floor.toFixed(2)} * (1.0 - smoothstep(
              ${WATER_NIGHT_PROFILE.daylight[0].toFixed(2)}, ${WATER_NIGHT_PROFILE.daylight[1].toFixed(2)}, uDaylight));
            reflectionColour = mix(reflectionColour, uSkyHorizon,
              nightSheen / ${WATER_NIGHT_PROFILE.floor.toFixed(2)} * ${WATER_NIGHT_PROFILE.horizon.toFixed(2)});
            reflectance = max(reflectance, nightSheen);
          }
          #ifdef MILLOS_WEIR_IMPACT
          if (uRippleDetail > 0.0 && uSceneReflectionReady > 0.0 && uSceneReflectionGain > 0.0 && uWaterFinish > 0.0) {
            vec4 projected = uSceneProjector * vec4(vWorldPosition,1.0);
            vec2 uv = projected.xy / max(projected.w,.001) + normal.xz * .025;
            float region = 1.0-smoothstep(48.0,70.0,distance(waterCoord,uWeirImpact.xy));
            if(projected.w>0.0 && all(greaterThan(uv,vec2(.005))) && all(lessThan(uv,vec2(.995))) && region>0.0) {
              vec2 tap = vec2(1.0/512.0,1.0/256.0)*(0.5+uRoughness*3.0);
              vec4 reflectedScene = texture2D(uSceneReflection,uv)*.5
                + texture2D(uSceneReflection,uv+tap)*.25 + texture2D(uSceneReflection,uv-tap)*.25;
              vec3 incident = reflectedScene.rgb / max(reflectedScene.a,.001);
              reflectionColour = mix(reflectionColour,incident,clamp(reflectedScene.a,0.0,1.0)*region*uSceneReflectionGain*uWaterFinish);
            }
          }
          #endif
          opticalFacing = abs(dot(normal,viewDirection));
          #ifdef MILLOS_WEIR_IMPACT
          opticalFoam = weirFoam;
          #endif
          opticalReflectance = reflectance;
          colour = mix(colour, reflectionColour * bankShade, reflectance);

          // Specular sun: a tight glitter lobe plus a broad sheen. Both are
          // tone-mapped with the rest of the frame (this shader runs
          // <tonemapping_fragment>), so they roll off on the no-composer path
          // instead of clipping to a flat white blob.
          float sunAlignment = max(dot(reflected, uSunDirection), 0.0);
          // Broaden unresolved highlights instead of flashing sub-pixel glitter.
          // The same sky/sun radiance still passes through scene tone mapping.
          float roughness = clamp(uRoughness + length(fwidth(slope)) * 0.5
            + ${RAIN_FAR.roughness.toFixed(2)} * rainFar, 0.045, 0.45);
          float sunPower = min(1024.0, 2.0 / (roughness * roughness) - 2.0);
          float glitter = pow(sunAlignment, sunPower) * 0.9 + pow(sunAlignment, 24.0) * 0.035;
          colour += uSunColour * glitter * uDaylight;

          float crestSignal = rippleA * 0.7 + rippleB * 0.22 + rippleC * 0.08;
          float crest = smoothstep(0.78, 1.0, crestSignal);
          colour = mix(colour, uReflection * bodyLight, crest * uRippleStrength * (0.010 + 0.015 * uDaylight));

          #ifdef MILLOS_SHORE_FOAM
          // The river alone carries gathered shore foam. World-space pockets
          // keep neighbouring segments continuous without texture taps.
          float swell = sin(uTime * uFlowSpeed * 0.9 + crestSignal * 1.7) * 0.5 + 0.5;
          float foamBand = 1.0 - smoothstep(0.0, 0.018 + swell * 0.012, edge);
          float foamPocket = smoothstep(0.28, 0.72,
            sin(waterCoord.x * 0.47 + sin(waterCoord.y * 0.31)) *
            cos(waterCoord.y * 0.63 - waterCoord.x * 0.19));
          float lace = smoothstep(0.45, 1.0, foamBand) * (0.55 + 0.45 * rippleB);
          vec3 foamColour = mix(vec3(0.36, 0.46, 0.44), uReflection, 0.20) * bodyLight;
          colour = mix(colour, foamColour, uShoreFoam * foamPocket * (foamBand * 0.15 + lace * 0.12));
          #endif

          #ifdef MILLOS_WEIR_IMPACT
          // Gathered air is lit matter on this same opaque water surface. It
          // inherits the shared night/day body light, tint and distance fog.
          vec3 weirFoamColour = mix(uShallow, uReflection, 0.72);
          weirFoamColour = mix(weirFoamColour,vec3(.72,.78,.72),uWaterFinish*.65);
          colour = mix(colour, weirFoamColour * bodyLight * uBodyTint, weirFoam);
          #endif

          // Damp margin so the bank mesh and the water meet on a wet
          // transition rather than a cut edge.
          float shore = smoothstep(0.0, 0.012, edge);
          vec3 margin = vec3(0.16, 0.26, 0.26) * bodyLight;
          if (uRippleDetail > 0.0 && uNaturalBody > 0.0) {
            margin = millosNaturalWater(margin);
          }
          colour = mix(margin, colour, shore);

          #endif
          colour = mix(uDeep * 0.92 * bodyLight * uBodyTint, colour, clamp(uOpacity, 0.0, 1.0));
          // The zero control restores the old double-attenuated reflection.
          // In the finish arm, only the body/foam receive this illumination.
          colour *= mix(illumination, 1.0, uSkyRadiance);

          float surfaceAlpha = 1.0;
          if (uTransmission > 0.0 && uRippleDetail > 0.0 && uWaterFinish > 0.0) {
            #ifdef MILLOS_FALLING_WATER
              opticalFacing = abs(dot(normalize(vWorldNormal),normalize(cameraPosition-vWorldPosition)));
              float transmitted = .68 * (1.0-opticalFoam);
            #else
              float actualDepth = uBedDepth;
              if (uRadial > 0.5) {
                float basinRadius = clamp(length(vUv - .5) * 2.0, 0.0, 1.0);
                float innerRadius = min(1.0,basinRadius/.94);
                actualDepth = mix(.12,uBedDepth,1.0-smoothstep(.42,1.0,innerRadius));
                if (basinRadius > .94) actualDepth = .12*(1.0-basinRadius)/.06;
              }
              #ifdef MILLOS_WEIR_IMPACT
                actualDepth *= clamp(vUv.x*2.0,0.0,1.0);
              #endif
              vec3 throughWater = exp(-uAbsorption * actualDepth / max(.2,opticalFacing));
              float transmitted = min(.68,dot(throughWater,vec3(.2126,.7152,.0722))*.72)
                * (1.0-opticalFoam) * (1.0-opticalReflectance);
              #ifdef MILLOS_OUTLET_APRON
                // The main canal is opaque. Where the bywash meets it the apron
                // fades in over 3 m, rather than ending on the water's seam as a
                // hard line between grey-lit stone and canal blue (2026-11-07).
                transmitted *= smoothstep(${CANAL_OUTLET.west.toFixed(3)},
                  ${(CANAL_OUTLET.west + 3).toFixed(3)}, vWorldPosition.x);
              #endif
            #endif
            surfaceAlpha = 1.0-transmitted*uWaterFinish;
          }
          gl_FragColor = vec4(colour, surfaceAlpha * filmCoverage);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }
      `,
      // Opt in to scene fog. Without it the lake, river and canals stayed clear
      // and saturated while every bank around them hazed out with distance.
      fog: true,
      transparent: actualBed && useGraphicsStore.getState().graphics.quality !== 'low',
      depthWrite: !(actualBed && useGraphicsStore.getState().graphics.quality !== 'low'),
      forceSinglePass: true,
      // DoubleSide retained. A flat ground quad has no backfacing triangles
      // seen from above, so FrontSide would cull nothing - while
      // the river sits at its declared level inside the terrain channel, where a
      // first-person eye on the canyon floor would be BELOW the surface and
      // the water would simply vanish. No gain, real risk.
      side: THREE.DoubleSide,
    });
    // MANUALLY VERSIONED, never derived from time or randomness - see the
    // documented `Date.now()` cache-key bug. Bump this whenever the shader
    // source above changes or a stale cached program will be reused.
    value.customProgramCacheKey = () => 'millos-unified-water-v36';
    value.userData.actualWaterBed = actualBed;
    if (weirImpact)
      value.onBeforeRender = (renderer, scene, camera) =>
        captureWaterScene(renderer, scene, camera);
    return value;
  }, [
    actualBed,
    actualBedDepth,
    outletApron,
    canalMouth,
    bankX,
    bankZ,
    crossOnly,
    deep,
    falling,
    weirImpact,
    kind,
    speed,
    profile,
    flowX,
    flowY,
    opacity,
    radial,
    reflection,
    shallow,
  ]);

  useEffect(() => {
    waterMaterials.add(material);
    return () => {
      waterMaterials.delete(material);
      material.dispose();
    };
  }, [material]);

  return <primitive object={material} attach="material" />;
};

// Sheltered canal surface: almost level, with slow, fine reflection ripples.
const StillCanalWater: React.FC<{
  width: number;
  length: number;
  position?: [number, number, number];
}> = ({ width, length, position = [0, 0, 0] }) => {
  // CRITICAL: Guard against NaN/zero dimensions to prevent PlaneGeometry errors
  const safeWidth = Number.isFinite(width) && width > 0 ? width : 10;
  const safeLength = Number.isFinite(length) && length > 0 ? length : 10;

  // KEPT AT 0.15. Not terrain clearance any more - the terrain datum is -0.02 -
  // but the canal's own stack: the towpath sits at `EXTERIOR_LAYERS.ground`
  // beside the walls, and this surface has to read as water held between banks
  // rather than a film lying on them.
  const waterY = 0.15;

  return (
    <group>
      {/* No depth plane: it sat 0.04 below an opaque surface of identical
          outline and was overdrawn every frame. See the note above the
          `waterMaterials` set. */}
      <mesh
        position={[position[0], waterY, position[2]]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
        renderOrder={RENDER_ORDER.waterSurface}
      >
        <planeGeometry args={[safeWidth, safeLength]} />
        <UnifiedWaterSurfaceMaterial
          deep={WATER_COLORS.deep}
          shallow={WATER_COLORS.shallow}
          reflection="#86aeb5"
          kind="canal"
          opacity={0.9}
          crossOnly
          canalMouth
          bankRadii={[safeWidth / 2, safeLength / 2]}
        />
      </mesh>
    </group>
  );
};

// Industrial Canal component - straight waterway with stone walls
/** Top of the canal walls: each is 1.5 m tall, centred at y 0.3. */
const CANAL_COPING_TOP = 0.3 + 1.5 / 2;

const Canal: React.FC<{
  position: readonly [number, number, number];
  length: number;
  width: number;
  rotation?: number;
}> = ({ position, length, width, rotation = 0 }) => {
  // CRITICAL: Guard against NaN/zero dimensions to prevent PlaneGeometry errors
  const safeWidth = Number.isFinite(width) && width > 0 ? width : 12;
  const safeLength = Number.isFinite(length) && length > 0 ? length : 10;
  const closedEnd = canalClosedEndSpec(safeWidth, safeLength);
  // Both heads are closed; the water and the west bank run between their inner
  // faces, and the east bank from the outlet's south wall to the closed head.
  const centerZ = position[2];
  const { heads, eastSections, closedEndGeometry, westGeometry, eastGeometries } = useMemo(() => {
    const heads = canalHeads(safeLength, centerZ);
    const eastSections = canalEastBankSections(safeLength, centerZ);
    return {
      heads,
      eastSections,
      closedEndGeometry: createCanalClosedEndGeometry(safeWidth),
      westGeometry: createCanalWallGeometry([1, 1.5, heads.south - heads.north]),
      eastGeometries: eastSections.map(([start, end]) =>
        createCanalWallGeometry([1, 1.5, end - start])
      ),
    };
  }, [safeWidth, safeLength, centerZ]);
  useEffect(
    () => () => {
      closedEndGeometry.dispose();
      westGeometry.dispose();
      eastGeometries.forEach((geometry) => geometry.dispose());
    },
    [closedEndGeometry, westGeometry, eastGeometries]
  );

  return (
    <group position={[position[0], position[1], position[2]]} rotation={[0, rotation, 0]}>
      {/* Still shiny water surface for canal, wall face to wall face */}
      <StillCanalWater
        width={safeWidth - 1}
        length={heads.south - heads.north}
        position={[0, -0.15, (heads.north + heads.south) / 2]}
      />
      {/* No bed or depth-wash planes: the canal water is opaque and meets the
          wall faces edge to edge, so from above anything below it was overdrawn
          every frame. */}
      {/* Left canal wall */}
      <mesh
        position={[-safeWidth / 2, 0.3, (heads.north + heads.south) / 2]}
        geometry={westGeometry}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial
          color="#ffffff"
          map={CANAL_WALL_MAP}
          roughnessMap={CANAL_WALL_ROUGHNESS}
          normalMap={CANAL_WALL_NORMAL}
          normalScale={CANAL_WALL_NORMAL_SCALE}
          roughness={0.9}
        />
      </mesh>
      {/* Open the east bank into the overflow instead of drawing a wall
          through the connection. */}
      {eastSections.map(([start, end], index) => (
        <mesh
          key={start}
          position={[safeWidth / 2, 0.3, (start + end) / 2]}
          geometry={eastGeometries[index]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            color="#ffffff"
            map={CANAL_WALL_MAP}
            roughnessMap={CANAL_WALL_ROUGHNESS}
            normalMap={CANAL_WALL_NORMAL}
            normalScale={CANAL_WALL_NORMAL_SCALE}
            roughness={0.9}
          />
        </mesh>
      ))}
      {/* Towpath along the left bank. Sits on the site's ground datum with the
          `exteriorTop` offset holding it above the terrain, per CLAUDE.md's
          exterior stack - it used to be lifted to 0.08 to clear
          `TerrainGround`'s old 0.05 default, which now floats it 10 cm. */}
      <mesh
        position={[-safeWidth / 2 - 2, EXTERIOR_LAYERS.ground, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[3, safeLength]} />
        <meshStandardMaterial
          color="#ffffff"
          map={TOWPATH_MAP}
          roughnessMap={TOWPATH_ROUGHNESS}
          roughness={0.9}
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={POLYGON_OFFSET.exteriorTop.factor}
          polygonOffsetUnits={POLYGON_OFFSET.exteriorTop.units}
        />
      </mesh>
      {/* Close the head opposite the retained river overflow. */}
      <mesh
        name="canal-closed-headwall"
        position={closedEnd.position}
        geometry={closedEndGeometry}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial
          color="#ffffff"
          map={CANAL_WALL_MAP}
          roughnessMap={CANAL_WALL_ROUGHNESS}
          normalMap={CANAL_WALL_NORMAL}
          normalScale={CANAL_WALL_NORMAL_SCALE}
          roughness={0.9}
        />
      </mesh>
      {/* Mooring posts */}
      {[-safeLength / 3, 0, safeLength / 3].map((z, i) => (
        <mesh key={`mooring-${i}`} position={[-safeWidth / 2 - 0.3, 0.8, z]} castShadow>
          <cylinderGeometry args={[0.15, 0.15, 1.5, 8]} />
          <meshStandardMaterial color="#3d2d1d" roughness={0.8} />
        </mesh>
      ))}
    </group>
  );
};

const OUTLET_STONE = new THREE.MeshStandardMaterial({
  color: '#a5aaa5',
  map: PROCEDURAL_TEXTURES.concreteColor,
  roughnessMap: PROCEDURAL_TEXTURES.concreteRoughness,
  roughness: 0.82,
  vertexColors: true,
});
const OUTLET_COPING = new THREE.MeshStandardMaterial({
  color: '#c7c4b6',
  map: PROCEDURAL_TEXTURES.concreteColor,
  roughness: 0.84,
  vertexColors: true,
});
function OutletStone({
  position,
  size,
  coping = false,
}: {
  position: [number, number, number];
  size: [number, number, number];
  coping?: boolean;
}) {
  const [width, height, depth] = size;
  const geometry = useMemo(
    () =>
      createOutletStoneGeometry(
        width,
        height,
        depth,
        position,
        coping,
        !coping && Math.min(width, depth) < 1
      ),
    [width, height, depth, position, coping]
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh
      position={position}
      geometry={geometry}
      material={coping ? OUTLET_COPING : OUTLET_STONE}
      castShadow
      receiveShadow
    />
  );
}

/** Every stone box of the canal overflow, walls with their copings, then the
 * invert. Each box carries its own centred UVs, so two boxes may never share a
 * same-facing face in one plane (`coplanarSweep.test.ts`).
 */
export const CANAL_OUTLET_STONES = (() => {
  const { west, east, north, south, width, foundation, wallTop, canalOuterWest } = CANAL_OUTLET;
  const height = wallTop - foundation;
  const walls = [
    {
      position: [(west + east + 0.8) / 2, (wallTop + foundation) / 2, south + 0.4],
      size: [east - west + 0.8, height, 0.8],
    },
    // The north wall carries on west across the main canal's end to the outer
    // face of its west bank, so it is also the canal's north head (canalHeads).
    {
      position: [
        (canalOuterWest + east - width) / 2,
        (wallTop + foundation) / 2,
        south - width - 0.4,
      ],
      size: [east - width - canalOuterWest, height, 0.8],
    },
    // The two north-running walls butt into the south walls rather than
    // overlapping them, and their copings stop at the south copings' faces:
    // overlapping corners put two stones' tops and sides in one plane.
    {
      position: [east + 0.4, (wallTop + foundation) / 2, (north + south) / 2],
      size: [0.8, height, south - north],
      butts: true,
    },
    {
      position: [east - width - 0.4, (wallTop + foundation) / 2, (north + south - width - 0.8) / 2],
      size: [0.8, height, south - width - 0.8 - north],
      butts: true,
    },
  ];
  type Stone = {
    position: [number, number, number];
    size: [number, number, number];
    coping?: boolean;
  };
  return [
    ...walls.flatMap(({ position, size, butts }): Stone[] => [
      {
        position: position as Stone['position'],
        size: size as Stone['size'],
      },
      {
        position: [position[0], wallTop + 0.09, position[2] - (butts ? 0.06 : 0)],
        size: [size[0] + 0.12, 0.18, size[2] + (butts ? 0 : 0.12)],
        coping: true,
      },
    ]),
    // A stone invert supports the raised channel all the way to the lip.
    {
      position: [(west + east) / 2, CANAL_OUTLET.apronLevel - 0.15, south - width / 2],
      size: [east - west, 0.3, width],
    },
    {
      position: [east - width / 2, (foundation + 0.1) / 2, (north + south - width) / 2],
      size: [width, 0.1 - foundation, south - width - north],
    },
  ] satisfies Stone[];
})();

/** A supported stone overflow keeps the canal level while joining the lower
 * river. The receiving river owns optional captured scenery; the falling
 * film uses the same clock without particles or additional lights.
 */
function CanalRiverOutlet() {
  const { width, upperLevel, lowerLevel } = CANAL_OUTLET;
  const detailed = useGraphicsStore((state) => state.graphics.quality !== 'low');
  const surface = useMemo(createCanalOutletSurface, []);
  const curtain = useMemo(createCanalWeirCurtain, []);
  const flatCurtain = useMemo(
    () => new THREE.PlaneGeometry(width, upperLevel - lowerLevel, 8, 8),
    [width, upperLevel, lowerLevel]
  );
  useEffect(
    () => () => {
      surface.dispose();
      curtain.dispose();
      flatCurtain.dispose();
    },
    [surface, curtain, flatCurtain]
  );
  return (
    <group name="canal-river-overflow">
      {CANAL_OUTLET_STONES.map((stone, i) => (
        <OutletStone key={i} {...stone} />
      ))}
      <mesh
        name="canal-overflow-water"
        position={[0, upperLevel, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        geometry={surface}
        renderOrder={RENDER_ORDER.waterSurface}
      >
        <UnifiedWaterSurfaceMaterial
          deep={WATER_COLORS.deep}
          shallow={WATER_COLORS.shallow}
          reflection="#86aeb5"
          kind="canal"
          opacity={0.9}
          bedDepth={upperLevel - CANAL_OUTLET.apronLevel}
          outletApron
          flowDirection={[1, 0]}
          crossOnly
        />
      </mesh>
      <mesh
        name="canal-weir-falling-water"
        position={[
          CANAL_WEIR_IMPACT.position[0],
          (upperLevel + lowerLevel) / 2,
          CANAL_OUTLET.north - CANAL_WEIR_PROFILE.flatOffset,
        ]}
        rotation={[0, Math.PI, 0]}
        geometry={detailed ? curtain : flatCurtain}
        renderOrder={RENDER_ORDER.waterSurface}
      >
        <UnifiedWaterSurfaceMaterial
          deep="#2e5962"
          shallow="#6999a1"
          reflection="#d2e3dc"
          kind="river"
          flowSpeed={0.9}
          flowDirection={[0, -1]}
          falling
          crossOnly
        />
      </mesh>
    </group>
  );
}

// English Narrowboat - cute traditional canal boat with roses and castles style
const CANAL_PORTHOLE_GLASS_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#add8e6',
  emissive: '#000000',
  emissiveIntensity: 0,
  metalness: 0.5,
  roughness: 0.1,
});

export const CanalBoat: React.FC<{
  position: [number, number, number];
  rotation?: number;
  hullColor?: string;
  cabinColor?: string;
}> = React.memo(
  ({
    position,
    rotation = 0,
    hullColor = '#1e3a5a', // Traditional dark blue
    cabinColor = '#8b2323', // Traditional burgundy red
  }) => {
    const isNight = useGameSimulationStore(
      useShallow((state) => getExteriorLampLevel(state.gameTime) > 0.1)
    );
    const realDeckLight = useGraphicsStore(
      (state) =>
        state.graphics.quality !== 'low' &&
        !state.graphics.perfDebug.disablePunctualLights &&
        !state.graphics.perfDebug.disableLightingPolish
    );
    useEffect(() => {
      CANAL_PORTHOLE_GLASS_MATERIAL.color.set(isNight ? '#ffaa00' : '#add8e6');
      CANAL_PORTHOLE_GLASS_MATERIAL.emissive.set(isNight ? '#ffaa00' : '#000000');
      CANAL_PORTHOLE_GLASS_MATERIAL.emissiveIntensity = isNight ? 2 : 0;
      CANAL_PORTHOLE_GLASS_MATERIAL.metalness = isNight ? 0.15 : 0.5;
      CANAL_PORTHOLE_GLASS_MATERIAL.roughness = isNight ? 0.35 : 0.1;
    }, [isNight]);

    // Narrowboat dimensions (scaled for scene)
    const boatLength = 12;
    const boatWidth = 2.4; // Slightly wider for better proportion
    const hullHeight = 0.9;
    const cabinHeight = 1.5;
    const cabinLength = 7.5;

    return (
      <group position={position} rotation={[0, rotation, 0]}>
        <GeneratedBoundary
          fallback={
            <group>
              {' '}
              {/* ===== UPGRADED NARROWBOAT HULL ===== */}
              {/* Main Hull Body - smoother darker metal */}
              <mesh position={[0, -0.1, 0]} castShadow receiveShadow>
                <boxGeometry args={[boatWidth, hullHeight, boatLength - 2.5]} />
                <meshStandardMaterial color={hullColor} roughness={0.4} metalness={0.3} />
              </mesh>
              {/* Tapered Bow Section */}
              <group position={[0, 0, boatLength / 2 - 1.25]}>
                <mesh position={[0, -0.1, 1]} rotation={[Math.PI / 2, Math.PI, 0]} castShadow>
                  <cylinderGeometry
                    args={[0.1, boatWidth / 2, 2, 8, 1, false, Math.PI / 2, Math.PI]}
                  />
                  <meshStandardMaterial color={hullColor} roughness={0.4} metalness={0.3} />
                </mesh>
                <mesh position={[0, -0.1, 1]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                  <cylinderGeometry
                    args={[0.1, boatWidth / 2, 2, 8, 1, false, Math.PI / 2, Math.PI]}
                  />
                  <meshStandardMaterial color={hullColor} roughness={0.4} metalness={0.3} />
                </mesh>
                {/* Bow Deck */}
                <mesh position={[0, 0.35, 1]} castShadow>
                  <cylinderGeometry args={[boatWidth / 2 - 0.2, boatWidth / 2 - 0.2, 0.1, 16]} />
                  <meshStandardMaterial color="#5d4e37" roughness={0.9} />
                </mesh>
              </group>
              {/* Tapered Stern Section */}
              <group position={[0, 0, -boatLength / 2 + 1.25]}>
                <mesh position={[0, -0.1, -0.5]} castShadow>
                  <boxGeometry args={[boatWidth, hullHeight, 1]} />
                  <meshStandardMaterial color={hullColor} roughness={0.4} metalness={0.3} />
                </mesh>
                {/* Stern Deck */}
                <mesh position={[0, 0.36, -0.2]} castShadow>
                  <boxGeometry args={[boatWidth - 0.2, 0.05, 2.5]} />
                  <meshStandardMaterial color="#5d4e37" roughness={0.9} />
                </mesh>
              </group>
              {/* Rubbing Strakes (Protective Rails) - More detailed */}
              {[-0.2, 0.1].map((y, i) => (
                <group key={`strake-${i}`} position={[0, y, 0]}>
                  <mesh position={[boatWidth / 2 + 0.05, 0, 0]} castShadow>
                    <boxGeometry args={[0.1, 0.1, boatLength - 3]} />
                    <meshStandardMaterial color="#111" roughness={0.8} />
                  </mesh>
                  <mesh position={[-boatWidth / 2 - 0.05, 0, 0]} castShadow>
                    <boxGeometry args={[0.1, 0.1, boatLength - 3]} />
                    <meshStandardMaterial color="#111" roughness={0.8} />
                  </mesh>
                </group>
              ))}
              {/* ===== CABIN ===== */}
              <group position={[0, 0.4, -0.5]}>
                {/* Main Cabin Structure */}
                <mesh position={[0, cabinHeight / 2, 0]} castShadow receiveShadow>
                  <boxGeometry args={[boatWidth - 0.4, cabinHeight, cabinLength]} />
                  <meshStandardMaterial color={cabinColor} roughness={0.6} />
                </mesh>

                {/* Painted Panels (Roses & Castles style) */}
                {[-1, 0, 1].map((xOffset) => (
                  <mesh position={[0, cabinHeight / 2, xOffset * 2]} key={`panel-${xOffset}`}>
                    <boxGeometry args={[boatWidth - 0.35, cabinHeight - 0.4, 1.5]} />
                    <meshStandardMaterial color="#a03030" roughness={0.6} />
                  </mesh>
                ))}

                {/* Windows - Proper portholes and rectangle windows */}
                {[-2.5, -1, 0.5, 2].map((z, i) => (
                  <React.Fragment key={`win-${i}`}>
                    {/* Port */}
                    <group position={[-boatWidth / 2 + 0.2, 0.9, z]}>
                      <mesh rotation={[0, 0, Math.PI / 2]}>
                        <cylinderGeometry args={[0.25, 0.25, 0.1, 16]} />
                        <meshStandardMaterial color="#d4af37" metalness={0.8} roughness={0.2} />
                      </mesh>
                      <mesh
                        rotation={[0, 0, Math.PI / 2]}
                        position={[0.02, 0, 0]}
                        userData={{ dynamic: true }}
                      >
                        <cylinderGeometry args={[0.2, 0.2, 0.1, 16]} />
                        <primitive object={CANAL_PORTHOLE_GLASS_MATERIAL} attach="material" />
                      </mesh>
                    </group>
                    {/* Starboard */}
                    <group position={[boatWidth / 2 - 0.2, 0.9, z]}>
                      <mesh rotation={[0, 0, Math.PI / 2]}>
                        <cylinderGeometry args={[0.25, 0.25, 0.1, 16]} />
                        <meshStandardMaterial color="#d4af37" metalness={0.8} roughness={0.2} />
                      </mesh>
                      <mesh
                        rotation={[0, 0, Math.PI / 2]}
                        position={[-0.02, 0, 0]}
                        userData={{ dynamic: true }}
                      >
                        <cylinderGeometry args={[0.2, 0.2, 0.1, 16]} />
                        <primitive object={CANAL_PORTHOLE_GLASS_MATERIAL} attach="material" />
                      </mesh>
                    </group>
                  </React.Fragment>
                ))}

                {/* Roof Accessories Restored */}

                {/* Chimney - Brass and Smoke */}
                <group position={[0.5, cabinHeight + 0.6, -1.5]}>
                  <mesh castShadow>
                    <cylinderGeometry args={[0.15, 0.18, 1, 12]} />
                    <meshStandardMaterial color="#b8860b" metalness={0.8} roughness={0.3} />
                  </mesh>
                  <mesh position={[0, 0.5, 0]} rotation={[Math.PI / 2, 0, 0]}>
                    <torusGeometry args={[0.18, 0.04, 8, 16]} />
                    <meshStandardMaterial color="#b8860b" metalness={0.8} roughness={0.3} />
                  </mesh>
                  {/* Rain Cap */}
                  <mesh position={[0, 0.8, 0]} rotation={[0, 0, 0.4]}>
                    <cylinderGeometry args={[0.2, 0.01, 0.1, 8]} />
                    <meshStandardMaterial color="#333" />
                  </mesh>
                </group>

                {/* Roof Storage Box */}
                <mesh position={[-0.4, cabinHeight + 0.3, 1]} castShadow>
                  <boxGeometry args={[0.6, 0.3, 1.2]} />
                  <meshStandardMaterial color="#5d4e37" roughness={0.9} />
                </mesh>

                {/* Lantern on Roof */}
                <group position={[0, cabinHeight + 0.15, 3]}>
                  <mesh castShadow>
                    <boxGeometry args={[0.2, 0.3, 0.2]} />
                    <meshStandardMaterial color="#222" metalness={0.6} />
                  </mesh>
                  <mesh position={[0, 0, 0]} material={EXTERIOR_LAMP_LENS_MATERIAL}>
                    <boxGeometry args={[0.15, 0.25, 0.15]} />
                  </mesh>
                </group>
              </group>
              {/* ===== DECK DETAILS ===== */}
              {/* Tiller (Steering) - Distinctive Z shape */}
              <group position={[0, 1.1, -boatLength / 2 + 1.5]}>
                <mesh rotation={[0.5, 0, 0]}>
                  <cylinderGeometry args={[0.04, 0.04, 0.8]} />
                  <meshStandardMaterial color="#8b4513" />
                </mesh>
                <mesh position={[0, 0.4, -0.4]} rotation={[1.8, 0, 0]}>
                  <cylinderGeometry args={[0.035, 0.035, 1]} />
                  <meshStandardMaterial color="#ccc" metalness={0.7} />
                </mesh>
                <mesh position={[0, 0.4, -0.9]}>
                  <sphereGeometry args={[0.06]} />
                  <meshStandardMaterial color="#d4af37" metalness={0.8} />
                </mesh>
              </group>
              {/* Cratch Board (Front triangular cover frame) */}
              <group position={[0, 0.8, boatLength / 2 - 1.2]}>
                <mesh rotation={[-0.4, 0, 0]}>
                  <boxGeometry args={[boatWidth - 0.4, 0.8, 0.05]} />
                  {/* depthWrite off: this fill is coplanar with the wireframe frame below */}
                  <meshStandardMaterial color="#222" transparent opacity={0.4} depthWrite={false} />
                </mesh>
                <mesh rotation={[-0.4, 0, 0]} position={[0, 0, 0]}>
                  <boxGeometry args={[boatWidth - 0.4, 0.8, 0.05]} />
                  <meshStandardMaterial color="#333" wireframe />
                </mesh>
              </group>
              {/* Rope Coils on Bow */}
              <group position={[0, 0.4, boatLength / 2 - 0.5]}>
                <mesh rotation={[Math.PI / 2, 0, 0]}>
                  <torusGeometry args={[0.3, 0.08, 8, 16]} />
                  <meshStandardMaterial color="#c2b280" roughness={1} />
                </mesh>
                <mesh rotation={[Math.PI / 2, 0, 0.5]} position={[0.2, 0.05, 0.1]}>
                  <torusGeometry args={[0.25, 0.07, 8, 16]} />
                  <meshStandardMaterial color="#c2b280" roughness={1} />
                </mesh>
              </group>
            </group>
          }
        >
          {/* Hull-top measurement puts the waterline 0.6 m above its keel. */}
          <group position={[0, -CANAL_BOAT_BERTH.keelSink, 0]}>
            <GeneratedBoatModel />
          </group>
          {[-1, 1].map((side) => (
            <Text
              key={side}
              name="canal-boat-painted-name"
              position={[side * 1.115, 0.91, -0.4]}
              rotation={[0, (side * Math.PI) / 2, 0]}
              fontSize={0.14}
              maxWidth={3.2}
              letterSpacing={0.11}
              color="#ecd3a1"
              anchorX="center"
              anchorY="middle"
              surface="painted"
            >
              FLOURISH
            </Text>
          ))}
          <group name="canal-boat-bow-lantern" position={[...CANAL_BOAT_LANTERN.mount]}>
            <mesh
              name="canal-boat-lantern-bronze-frame"
              geometry={CANAL_BOAT_LANTERN_HOUSING}
              material={CANAL_BOAT_LANTERN_METAL}
              dispose={null}
              castShadow
              receiveShadow
            />
            <mesh position={[0, -0.01, 0]} material={EXTERIOR_LAMP_LENS_MATERIAL}>
              <boxGeometry args={[0.16, 0.235, 0.16]} />
            </mesh>
            {realDeckLight && (
              <group
                position={[...CANAL_BOAT_LANTERN.source]}
                rotation={[CANAL_BOAT_LANTERN.tilt, 0, 0]}
              >
                <ExteriorDownlight
                  name="canal-boat-deck-light"
                  position={[0, 0, 0]}
                  intensity={CANAL_BOAT_LANTERN.intensity}
                  distance={CANAL_BOAT_LANTERN.distance}
                  color={CANAL_BOAT_LANTERN.color}
                />
              </group>
            )}
          </group>
        </GeneratedBoundary>
      </group>
    );
  }
);

const LAKE_REED_MATERIAL = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.92,
  side: THREE.DoubleSide,
});
const LAKE_STONE_MATERIAL = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.97,
});
// Reuse the mineral-grain generator with BOTH manufactured features disabled.
// Existing floorDetailConcrete startup recipe seeds this same unjointed key.
const SHORE_MINERAL_MAP = generateConcrete(512, 512, false, false);
// The basin is the lake's only bed, 0.12-0.5 m under the surface: the depth
// range where the caustic network is sharpest (utils/waterCaustics.ts).
const LAKE_BED_MATERIAL = applyWaterCaustics(
  new THREE.MeshStandardMaterial({ vertexColors: true, map: SHORE_MINERAL_MAP, roughness: 0.88 }),
  { waterLevel: LAKE_BASIN.waterLevel, speed: WATER_PROFILES.lake.speed },
  'millos-lake-bed-caustics-v1'
);

// Natural Lake component - irregular shape with shoreline
const Lake: React.FC<{
  position: readonly [number, number, number];
  size: [number, number];
}> = ({ position, size }) => {
  // CRITICAL: Guard against NaN/undefined/zero dimensions which cause
  // "computeBoundingSphere(): Computed radius is NaN" errors in THREE.js
  const safeW = Number.isFinite(size?.[0]) && size[0] > 0 ? size[0] : 20;
  const safeH = Number.isFinite(size?.[1]) && size[1] > 0 ? size[1] : 20;
  const mainRadiusX = Math.max(0.1, safeW / 2 - 1);
  const mainRadiusZ = Math.max(0.1, safeH / 2 - 1);
  const shoreRadiusX = Math.max(0.1, safeW / 2 + 1.2);
  const shoreRadiusZ = Math.max(0.1, safeH / 2 + 1.2);
  const waterGeometry = useMemo(
    () => createOrganicLakeSurfaceGeometry(mainRadiusX, mainRadiusZ),
    [mainRadiusX, mainRadiusZ]
  );
  const bankGeometry = useMemo(
    () => createOrganicLakeBankGeometry(mainRadiusX, mainRadiusZ, shoreRadiusX, shoreRadiusZ),
    [mainRadiusX, mainRadiusZ, shoreRadiusX, shoreRadiusZ]
  );
  const bedGeometry = useMemo(
    () => createOrganicLakeBedGeometry(mainRadiusX, mainRadiusZ, LAKE_BASIN.depth),
    [mainRadiusX, mainRadiusZ]
  );
  const shoreDetails = useMemo(() => createLakeShoreDetails(bankGeometry), [bankGeometry]);
  useEffect(
    () => () => {
      waterGeometry.dispose();
      bankGeometry.dispose();
      bedGeometry.dispose();
      shoreDetails.vegetation.dispose();
      shoreDetails.stones.dispose();
      shoreDetails.brush.dispose();
      shoreDetails.gravel.dispose();
      shoreDetails.moss.dispose();
      shoreDetails.groundcover.dispose();
    },
    [bankGeometry, bedGeometry, waterGeometry, shoreDetails]
  );
  // grassRadius removed - grass now handled by TerrainGround system

  return (
    <group name="organic-lake" position={[position[0], position[1], position[2]]}>
      {/* Grass around lake - REMOVED: now handled by TerrainGround system */}
      {/* One organic bank mesh replaces the exposed concentric shoreline disc. */}
      <mesh position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <primitive object={bankGeometry} attach="geometry" />
        <meshStandardMaterial
          vertexColors
          map={SHORE_MINERAL_MAP}
          roughnessMap={PROCEDURAL_TEXTURES.concreteRoughness}
          roughness={0.96}
          metalness={0}
        />
      </mesh>
      {/* Real excavated basin, at least12cm below the surface, safely beyond
          the lake's5.8mm maximum wave trough. Terrain is cut to its rim. */}
      <mesh
        name="lake-mineral-basin"
        position={[0, LAKE_BASIN.waterLevel, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        geometry={bedGeometry}
        material={LAKE_BED_MATERIAL}
        receiveShadow
      />
      <mesh
        name="lake-translucent-water"
        position={[0, LAKE_BASIN.waterLevel, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
        renderOrder={RENDER_ORDER.waterSurface}
      >
        <primitive object={waterGeometry} attach="geometry" />
        <UnifiedWaterSurfaceMaterial
          deep="#143b48"
          shallow="#4a8790"
          reflection="#c4e0e4"
          kind="lake"
          bedDepth={LAKE_BASIN.depth}
          opacity={0.85}
          radial
          bankRadii={[mainRadiusX, mainRadiusZ]}
        />
      </mesh>
      {/* Rooted on the actual bank triangles, with most of the shore left open. */}
      <mesh
        name="lake-shore-reeds"
        geometry={shoreDetails.vegetation}
        material={LAKE_REED_MATERIAL}
        castShadow
        receiveShadow
      />
      <mesh name="lake-shore-stones" geometry={shoreDetails.stones} castShadow receiveShadow>
        <MineralFinish base={LAKE_STONE_MATERIAL} kind="fieldstone" />
      </mesh>
      <mesh
        name="lake-shore-brush"
        geometry={shoreDetails.brush}
        material={LAKE_REED_MATERIAL}
        castShadow
        receiveShadow
      />
      <mesh name="lake-shore-gravel" geometry={shoreDetails.gravel} castShadow receiveShadow>
        <MineralFinish base={LAKE_STONE_MATERIAL} kind="fieldstone" />
      </mesh>
      <mesh
        name="lake-shore-groundcover"
        geometry={shoreDetails.groundcover}
        material={LAKE_REED_MATERIAL}
        castShadow
        receiveShadow
      />
      <mesh name="lake-rock-moss" geometry={shoreDetails.moss} receiveShadow>
        <meshStandardMaterial
          vertexColors
          roughness={0.98}
          polygonOffset
          polygonOffsetFactor={POLYGON_OFFSET.subtle.factor}
          polygonOffsetUnits={POLYGON_OFFSET.subtle.units}
        />
      </mesh>
      <LakeAquaticLife />
      <LakeDragonflies vegetation={shoreDetails.vegetation} />
      {/* Willow trees by lake */}
      {/* Off the beach, clear of the victorian lamp at (-safeW / 2 - 2, 0) that
          this willow's trunk used to stand against, and of the LAKE sign at
          (-safeW / 2 - 5, -5). */}
      <SimpleTree position={[-safeW / 2 - 5, 0, 6]} scale={1.3} />
      <SimpleTree position={[safeW / 3, 0, safeH / 2 + 6]} scale={1.1} />
      {/* Park bench overlooking lake */}
      <ParkBench position={[safeW / 2 + 4, 0, 0]} rotation={-Math.PI / 2} />
    </group>
  );
};

const RIVER_CULVERT_GEOMETRIES = createRiverCulvertGeometries();
const RIVER_CULVERT_STONE = new THREE.MeshStandardMaterial({
  color: '#d4d2c9',
  map: PROCEDURAL_TEXTURES.concreteColor,
  roughnessMap: PROCEDURAL_TEXTURES.concreteRoughness,
  roughness: 0.96,
});
const RIVER_CULVERT_RING = RIVER_CULVERT_STONE.clone();
RIVER_CULVERT_RING.color.set('#eceae0');
RIVER_CULVERT_RING.vertexColors = true;
const RIVER_CULVERT_DARKNESS = new THREE.MeshBasicMaterial({
  color: '#030505',
  side: THREE.DoubleSide,
});

const RiverTunnel: React.FC<{
  position: [number, number, number];
  width: number;
  rotation?: number;
  flowDirection: 'in' | 'out';
}> = React.memo(({ position, width, rotation = 0, flowDirection }) => {
  const quality = useGraphicsStore((state) => state.graphics.quality);
  const yaw = rotation + (flowDirection === 'in' ? Math.PI : 0);
  const [x, , z] = position;
  const bank = useMemo(
    () =>
      fitRiverCulvertBank(
        RIVER_CULVERT_GEOMETRIES.earth,
        x + MILLOS_RIVER_CONFIG.position[0],
        z + MILLOS_RIVER_CONFIG.position[1],
        yaw,
        getTerrainGridSegments(quality),
        SITE_LAYOUT.datum.terrain
      ),
    [x, z, yaw, quality]
  );
  useEffect(() => () => bank.dispose(), [bank]);
  return (
    <group name="river-culvert" position={position} rotation={[0, yaw, 0]} scale={width / 20}>
      <mesh
        name="river-culvert-headwall"
        geometry={RIVER_CULVERT_GEOMETRIES.face}
        material={RIVER_CULVERT_STONE}
        castShadow
        receiveShadow
      />
      <mesh
        name="river-culvert-arch"
        geometry={RIVER_CULVERT_GEOMETRIES.ring}
        material={RIVER_CULVERT_RING}
        castShadow
        receiveShadow
      />
      <mesh
        name="river-culvert-bank"
        geometry={bank}
        material={ROAD_TUNNEL_EARTH_MATERIAL}
        castShadow
        receiveShadow
      />
      <mesh
        name="river-culvert-recess"
        geometry={RIVER_CULVERT_GEOMETRIES.darkness}
        material={RIVER_CULVERT_DARKNESS}
      />
    </group>
  );
});

const ROAD_RIVER_BRIDGE_FRAME_GEOMETRY = createRoadRiverBridgeFrameGeometry();
const RIVER_FOOTBRIDGE_DECK_GEOMETRY = createRiverFootbridgeDeckGeometry();
const RIVER_FOOTBRIDGE_FRAME_GEOMETRY = createRiverFootbridgeFrameGeometry();

/**
 * The north-road bridge, seated so its carriageway is flush with the road.
 *
 * Its wearing course stood at y 0.61 while the road on both banks lies at the
 * -0.02 ground datum: the deck ends were 0.63 m kerbs with bare end faces, and
 * the receiving trucks, which run at road level, drove through the deck. The
 * assembly drops by that 0.63 m whole, so piers, girders and rails keep their
 * relation to the deck. The deck also stopped at z -180 while the canyon bank
 * already falls from z -188 (to -1.04 m at the deck end), so a north abutment
 * carries the carriageway over that dip to level ground.
 * Working if the carriageway reads continuous from road to deck to road.
 */
const ROAD_RIVER_BRIDGE_DROP = 0.61 - SITE_LAYOUT.datum.terrain;
const ROAD_RIVER_BRIDGE_ABUTMENT = { length: 8, depth: 2.1 } as const;

export const RoadRiverBridge: React.FC = () => (
  <group name="road-river-bridge" position={[-20, -ROAD_RIVER_BRIDGE_DROP, -145]}>
    {/* North abutment over the bank dip, its top at the deck's top. */}
    <mesh
      name="road-river-bridge-north-abutment"
      position={[
        0,
        0.6 - ROAD_RIVER_BRIDGE_ABUTMENT.depth / 2,
        -35 - ROAD_RIVER_BRIDGE_ABUTMENT.length / 2,
      ]}
      castShadow
      receiveShadow
    >
      <boxGeometry
        args={[18, ROAD_RIVER_BRIDGE_ABUTMENT.depth, ROAD_RIVER_BRIDGE_ABUTMENT.length]}
      />
      <meshStandardMaterial color="#6b7280" roughness={0.9} />
    </mesh>
    {/* Runs on to z -34, where the deck's own course begins (it is 68 m on
        the 70 m deck), so no bare strip shows between the two. */}
    <mesh
      name="road-river-bridge-north-abutment-wearing-course"
      position={[0, 0.61, -34 - (ROAD_RIVER_BRIDGE_ABUTMENT.length + 1) / 2]}
      rotation={[-Math.PI / 2, 0, 0]}
      receiveShadow
    >
      <planeGeometry args={[16, ROAD_RIVER_BRIDGE_ABUTMENT.length + 1]} />
      <meshStandardMaterial
        color="#ffffff"
        roughness={0.9}
        map={TARMAC_ROAD_MAP}
        roughnessMap={TARMAC_ROAD_ROUGHNESS}
      />
    </mesh>
    {/* Road deck - spans the canyon */}
    <mesh name="road-river-bridge-deck" position={[0, 0.3, 0]} castShadow receiveShadow>
      <boxGeometry args={[18, 0.6, 70]} />
      <meshStandardMaterial color="#4b5563" roughness={0.85} />
    </mesh>
    {/* Carriageway wearing course on top of the structural deck */}
    <mesh
      name="road-river-bridge-wearing-course"
      position={[0, 0.61, 0]}
      rotation={[-Math.PI / 2, 0, 0]}
      receiveShadow
    >
      <planeGeometry args={[16, 68]} />
      <meshStandardMaterial
        color="#ffffff"
        roughness={0.9}
        map={TARMAC_ROAD_MAP}
        roughnessMap={TARMAC_ROAD_ROUGHNESS}
      />
    </mesh>
    <mesh
      name="road-river-bridge-frame"
      geometry={ROAD_RIVER_BRIDGE_FRAME_GEOMETRY}
      castShadow
      receiveShadow
      dispose={null}
    >
      <meshStandardMaterial vertexColors roughness={0.74} metalness={0} />
    </mesh>
  </group>
);

const RIVER_FOOTBRIDGE_ACCESS_GEOMETRY = createRiverFootbridgeAccessGeometry();

// The visible river and its shoreline share the actual terrain assembly.
const River: React.FC = React.memo(() => {
  const config = MILLOS_RIVER_CONFIG;
  const {
    position: [riverX, riverZ],
    length,
    width,
    waterLevel,
  } = config;
  const quality = useGraphicsStore((state) => state.graphics.quality);
  const segments = getTerrainGridSegments(quality);
  const bankAssembly = useMemo(() => {
    const heightfield = getRiverHeightfield(config);
    const terrain = createDisplacedGeometry(
      TERRAIN_BOUNDS.maxX - TERRAIN_BOUNDS.minX,
      TERRAIN_BOUNDS.maxZ - TERRAIN_BOUNDS.minZ,
      segments,
      heightfield.data,
      heightfield.resolution,
      config.depth,
      TERRAIN_BOUNDS
    );
    try {
      return {
        surface: createRiverSurfaceGeometry(terrain, config, waterLevel, SITE_LAYOUT.datum.terrain),
        shore: createRiverShoreGeometry(terrain, waterLevel, SITE_LAYOUT.datum.terrain),
        details: createRiverShoreDetails(config, segments, SITE_LAYOUT.datum.terrain),
      };
    } finally {
      terrain.dispose();
    }
  }, [segments, config, waterLevel]);
  useEffect(
    () => () => {
      bankAssembly.surface.dispose();
      bankAssembly.shore.dispose();
      bankAssembly.details.vegetation.dispose();
      bankAssembly.details.stones.dispose();
      bankAssembly.details.moss.dispose();
    },
    [bankAssembly]
  );
  const startZ = getRiverCenterZ(riverX - length / 2, config) - riverZ;
  const endZ = getRiverCenterZ(riverX + length / 2, config) - riverZ;

  return (
    <group position={[riverX, 0, riverZ]} name="river-channel">
      {/* Exact ground faces, a feathered sediment margin and sparse rooted
          plants. No raised ribbon, water outline change or road collider. */}
      <group position={[-riverX, 0, -riverZ]}>
        <mesh name="terrain-fitted-river-shore" geometry={bankAssembly.shore} receiveShadow>
          <meshStandardMaterial
            vertexColors
            map={SHORE_MINERAL_MAP}
            roughnessMap={PROCEDURAL_TEXTURES.concreteRoughness}
            roughness={0.94}
            transparent
            depthWrite={false}
            polygonOffset
            polygonOffsetFactor={POLYGON_OFFSET.subtle.factor}
            polygonOffsetUnits={POLYGON_OFFSET.subtle.units}
          />
        </mesh>
        <mesh
          name="river-shore-reeds"
          geometry={bankAssembly.details.vegetation}
          material={LAKE_REED_MATERIAL}
          castShadow
          receiveShadow
        />
        <mesh
          name="river-shore-stones"
          geometry={bankAssembly.details.stones}
          castShadow
          receiveShadow
        >
          <MineralFinish base={LAKE_STONE_MATERIAL} kind="fieldstone" />
        </mesh>
        <mesh name="river-rock-moss" geometry={bankAssembly.details.moss} receiveShadow>
          <meshStandardMaterial
            vertexColors
            roughness={0.98}
            polygonOffset
            polygonOffsetFactor={POLYGON_OFFSET.subtle.factor}
            polygonOffsetUnits={POLYGON_OFFSET.subtle.units}
          />
        </mesh>
      </group>
      <mesh
        name="terrain-fitted-river-water"
        position={[0, waterLevel, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
        renderOrder={RENDER_ORDER.waterSurface}
      >
        <primitive object={bankAssembly.surface} attach="geometry" />
        <UnifiedWaterSurfaceMaterial
          deep="#123746"
          shallow="#3b7d8a"
          reflection="#c0e1e6"
          kind="river"
          flowDirection={[1, 0.16]}
          opacity={0.9}
          crossOnly
          bedDepth={config.depth + waterLevel - SITE_LAYOUT.datum.terrain}
          weirImpact
        />
      </mesh>
      {/* Girder footbridge spanning both sloped banks. */}
      <group position={[0, 0, 0]}>
        {/* The collider reads this same deck centre and physical envelope. */}
        <mesh
          name="river-footbridge-deck"
          position={[
            RIVER_FOOTBRIDGE_DECK.centre[0] - riverX,
            RIVER_FOOTBRIDGE_DECK.centre[1],
            RIVER_FOOTBRIDGE_DECK.centre[2] - riverZ,
          ]}
          geometry={RIVER_FOOTBRIDGE_DECK_GEOMETRY}
          dispose={null}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial vertexColors roughness={0.9} />
        </mesh>
        <mesh
          name="river-footbridge-ground-access"
          position={[-riverX, 0, -riverZ]}
          geometry={RIVER_FOOTBRIDGE_ACCESS_GEOMETRY}
          castShadow
          receiveShadow
          dispose={null}
        >
          <meshStandardMaterial vertexColors roughness={0.9} />
        </mesh>
        <mesh
          name="river-footbridge-open-ironwork"
          position={[
            RIVER_FOOTBRIDGE_DECK.centre[0] - riverX,
            0,
            RIVER_FOOTBRIDGE_DECK.centre[2] - riverZ,
          ]}
          geometry={RIVER_FOOTBRIDGE_FRAME_GEOMETRY}
          castShadow
          receiveShadow
          dispose={null}
        >
          <meshStandardMaterial vertexColors roughness={0.76} metalness={0} />
        </mesh>
      </group>
      {/* Both five-metre foundations extend below the four-metre channel bed. */}
      <RiverTunnel
        position={[-length / 2 - 2, 0, startZ]}
        width={width}
        rotation={-Math.PI / 2}
        flowDirection="out"
      />
      <RiverTunnel
        position={[length / 2 + 2, 0, endZ]}
        width={width}
        rotation={-Math.PI / 2}
        flowDirection="in"
      />
    </group>
  );
});

/**
 * A frog's hop at time `t` (seconds plus its offset): a 0.3 m arc every 3.75 s,
 * leaning into it, otherwise sitting. `lift` is relative to the frog's own
 * group, which already stands at its seat; adding the seat height here again
 * held every frog 0.21 m above its lily pad.
 */
export function frogHop(t: number): { lift: number; lean: number } {
  const hopPhase = (t * 0.8) % 3;
  if (hopPhase >= 0.3) return { lift: 0, lean: 0 };
  const hopProgress = hopPhase / 0.3;
  return { lift: Math.sin(hopProgress * Math.PI) * 0.3, lean: -hopProgress * 0.3 };
}

/** Pad top (the notch ring) and the frog model's feet below its origin. */
export const LILY_PAD_TOP = 0.165;
export const FROG_FOOT_DROP = 0.12;

/**
 * Lily pads of a pond of `radius`, pond-local. Each pad's spin is about the
 * disc's own axis (Z before the -90 degree X turn): on Y, three's XYZ order
 * tilted every pad about 30 degrees out of the water.
 */
export function pondLilyPads(radius: number) {
  return [
    { x: -radius * 0.3, z: radius * 0.2, rot: 0.5, frogRot: Math.PI * 0.3, hopOffset: 0 },
    { x: radius * 0.4, z: -radius * 0.1, rot: 2.1, frogRot: -Math.PI * 0.5, hopOffset: 1.2 },
    { x: -radius * 0.1, z: -radius * 0.4, rot: 4.2, frogRot: Math.PI * 0.8, hopOffset: 2.5 },
    { x: radius * 0.2, z: radius * 0.35, rot: 1.0, frogRot: -Math.PI * 0.2, hopOffset: 0.7 },
    { x: -radius * 0.45, z: -radius * 0.15, rot: 3.5, frogRot: Math.PI * 0.6, hopOffset: 1.8 },
  ].map((pad) => ({
    ...pad,
    rotation: [-Math.PI / 2, 0, pad.rot] as [number, number, number],
    frogY: LILY_PAD_TOP + FROG_FOOT_DROP,
  }));
}

// Animated frog that hops on lily pads
const AnimatedFrog: React.FC<{
  position: [number, number, number];
  rotation?: number;
  hopOffset?: number;
}> = ({ position, rotation = 0, hopOffset = 0 }) => {
  const frogRef = useRef<THREE.Group>(null);
  const heartCounter = useRef(0);
  const hoveredRef = useRef(false);
  const reducedMotion = useReducedMotion();
  const pose = useRef({ y: 0, pitch: 0, petPhase: 0, wasExcited: false });
  const activeTime = useRef(0);
  const [isExcited, setIsExcited] = useState(false);
  const [hearts, setHearts] = useState<{ id: number; pos: [number, number, number] }[]>([]);

  const handlePet = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    setIsExcited(true);
    pose.current.petPhase = 0;
    playCritterSound('frog');
    const id = ++heartCounter.current;
    setHearts((prev: { id: number; pos: [number, number, number] }[]) => [
      ...prev,
      { id, pos: [0, 0.5, 0] },
    ]);
  };

  const removeHeart = (id: number) => {
    setHearts((prev: { id: number; pos: [number, number, number] }[]) =>
      prev.filter((h) => h.id !== id)
    );
  };

  useEffect(() => {
    if (isExcited) {
      const t = setTimeout(() => setIsExcited(false), 500);
      return () => clearTimeout(t);
    }
  }, [isExcited]);

  // Only reset the cursor if this frog set it, so unmounting cannot clobber
  // another element's hover state.
  useEffect(
    () => () => {
      if (hoveredRef.current) document.body.style.cursor = 'auto';
    },
    []
  );

  useFrame((_, delta) => {
    const { gameSpeed, isTabVisible } = useGameSimulationStore.getState();
    if (!isTabVisible || reducedMotion) return;
    if (frogRef.current) {
      // The placed parent already carries the pad datum. Only local motion
      // belongs here; the old path added position[1] for a second time.
      activeTime.current = advancePondFrogTime(
        activeTime.current,
        delta,
        gameSpeed,
        isTabVisible,
        reducedMotion
      );
      updatePondFrogMotion(
        activeTime.current,
        hopOffset,
        delta,
        isExcited,
        gameSpeed <= 0,
        pose.current
      );
      frogRef.current.position.y = pose.current.y;
      frogRef.current.rotation.x = pose.current.pitch;
    }
  });

  return (
    <group
      position={position}
      rotation={[0, rotation, 0]}
      onClick={handlePet}
      onPointerOver={(e) => {
        e.stopPropagation();
        hoveredRef.current = true;
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        hoveredRef.current = false;
        document.body.style.cursor = 'auto';
      }}
    >
      <group ref={frogRef} name={`pond-frog-motion-${hopOffset}`}>
        <PondFrogModel />
      </group>

      {hearts.map((h: { id: number; pos: [number, number, number] }) => (
        <HeartParticle key={h.id} position={h.pos} onComplete={() => removeHeart(h.id)} />
      ))}
    </group>
  );
};

// Cupid/Eros statue for pond centerpiece
const CupidStatue: React.FC<{
  position: [number, number, number];
}> = ({ position }) => (
  <group position={position}>
    <GeneratedBoundary
      fallback={
        <>
          <mesh position={[0, 0.15, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.6, 0.7, 0.3, 8]} />
            <meshStandardMaterial color="#8b9298" roughness={0.85} />
          </mesh>
          <mesh position={[0, 0.7, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.35, 0.45, 0.8, 8]} />
            <meshStandardMaterial color="#9ca3ab" roughness={0.8} />
          </mesh>
          <mesh position={[0, 1.2, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.5, 0.4, 0.2, 8]} />
            <meshStandardMaterial color="#a8b0b8" roughness={0.75} />
          </mesh>
          <group position={[0, 1.4492506, 0]}>
            {/* Body/torso */}
            <mesh position={[0, 0.3, 0]} castShadow>
              <capsuleGeometry args={[0.15, 0.3, 8, 12]} />
              <meshStandardMaterial color="#e8dcd0" roughness={0.6} metalness={0.1} />
            </mesh>
            {/* Head */}
            <mesh position={[0, 0.65, 0]} castShadow>
              <sphereGeometry args={[0.12, 12, 10]} />
              <meshStandardMaterial color="#ebe0d4" roughness={0.55} metalness={0.1} />
            </mesh>
            {/* Curly hair */}
            <mesh position={[0, 0.72, 0]} castShadow>
              <sphereGeometry args={[0.11, 10, 8]} />
              <meshStandardMaterial color="#d4c8bc" roughness={0.7} />
            </mesh>
            {/* Left wing */}
            <group position={[-0.1, 0.4, -0.12]} rotation={[0.2, -0.4, 0.3]}>
              <mesh castShadow>
                <coneGeometry args={[0.2, 0.5, 4]} />
                <meshStandardMaterial color="#f0e8e0" roughness={0.5} side={THREE.DoubleSide} />
              </mesh>
            </group>
            {/* Right wing */}
            <group position={[0.1, 0.4, -0.12]} rotation={[0.2, 0.4, -0.3]}>
              <mesh castShadow>
                <coneGeometry args={[0.2, 0.5, 4]} />
                <meshStandardMaterial color="#f0e8e0" roughness={0.5} side={THREE.DoubleSide} />
              </mesh>
            </group>
            {/* Left arm - holding bow */}
            <mesh position={[-0.18, 0.35, 0.05]} rotation={[0, 0, -0.8]} castShadow>
              <capsuleGeometry args={[0.04, 0.15, 4, 8]} />
              <meshStandardMaterial color="#e8dcd0" roughness={0.6} metalness={0.1} />
            </mesh>
            {/* Right arm - drawing bowstring */}
            <mesh position={[0.15, 0.4, 0.08]} rotation={[0.5, 0, 0.6]} castShadow>
              <capsuleGeometry args={[0.04, 0.15, 4, 8]} />
              <meshStandardMaterial color="#e8dcd0" roughness={0.6} metalness={0.1} />
            </mesh>
            {/* Bow */}
            <group position={[-0.28, 0.3, 0.1]} rotation={[0, 0, 0.2]}>
              <mesh castShadow>
                <torusGeometry args={[0.15, 0.015, 8, 12, Math.PI]} />
                <meshStandardMaterial color="#c4a87c" roughness={0.7} />
              </mesh>
            </group>
            {/* Legs */}
            <mesh position={[-0.06, 0, 0]} rotation={[0, 0, 0.1]} castShadow>
              <capsuleGeometry args={[0.05, 0.2, 4, 8]} />
              <meshStandardMaterial color="#e8dcd0" roughness={0.6} metalness={0.1} />
            </mesh>
            <mesh position={[0.06, 0, 0]} rotation={[0, 0, -0.1]} castShadow>
              <capsuleGeometry args={[0.05, 0.2, 4, 8]} />
              <meshStandardMaterial color="#e8dcd0" roughness={0.6} metalness={0.1} />
            </mesh>
          </group>
        </>
      }
    >
      <group position={[0, -1e-8, 0]}>
        <GeneratedModel asset="cupidAuthoredBody" />
      </group>
    </GeneratedBoundary>
  </group>
);

// Small decorative pond
const Pond: React.FC<{
  position: readonly [number, number, number];
  radius: number;
}> = ({ position, radius }) => {
  // Fixed lily pad positions and rotations (avoid Math.random in render)
  const lilyPads = useMemo(() => pondLilyPads(radius), [radius]);

  return (
    <group name="decorative-wildlife-pond" position={[position[0], position[1], position[2]]}>
      {/* Surrounding grass - REMOVED: now handled by TerrainGround system */}
      {/* Stone kerb. KEPT AT 0.08, and no longer as terrain clearance: the
          terrain datum moved from 0.05 to -0.02, so this now stands 10 cm proud
          of the bank, which is what a pond kerb should do. Dropping it to the
          ground datum with the rest of the exterior stack would flatten a
          deliberate silhouette AND open a 22 cm step down to the water below.
          The offset is unchanged and still holds it clear of the terrain. */}
      {/* The two ponds are 21 m and 13 m across and both are read flat-on from
          the bank, where a 24-gon is 2.7 m of dead-straight stone kerb per
          facet - the one silhouette here that has nothing else to hide behind.
          48 halves it. The water disc below carries the same count so the
          kerb and the waterline stay concentric; both are flat fans, so this
          is a few dozen vertices for the whole feature. */}
      <mesh
        name="pond-stone-kerb"
        position={[0, 0.08, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <ringGeometry args={[radius - 0.3, radius + 0.5, 48]} />
        <meshStandardMaterial
          color="#7d8590"
          roughness={0.85}
          depthWrite
          polygonOffset
          polygonOffsetFactor={POLYGON_OFFSET.moderate.factor}
          polygonOffsetUnits={POLYGON_OFFSET.moderate.units}
        />
      </mesh>
      {/* Water surface. KEPT AT 0.15, and independently justified rather than
          terrain clearance: it was set when the wave displacement was +/-0.035,
          so the trough reached 0.115 and had to clear the kerb at 0.08. The
          pond profile's swell is now 0.0005 (waterAppearance.ts, x1.45 at full
          wind), which leaves the lily pads at 0.16 clear of every crest. The
          0.12 depth disc that used to sit here was both
          invisible (opaque surface of the same radius 0.03 above it) and
          actively harmful, for the same reason - troughs cut below 0.12 and
          flashed it through. `WATER_LAYERS.surface` is 0.08 and is what the
          OPEN water on the site uses; a kerbed pond is not that case. */}
      <mesh
        position={[0, 0.15, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
        renderOrder={RENDER_ORDER.waterSurface}
      >
        {/* 48 to match the stone kerb. The shoreline stays pinned while
            interior swell and fragment ripples animate inside the disc. */}
        <circleGeometry args={[radius - 0.5, 48]} />
        <UnifiedWaterSurfaceMaterial
          deep="#183f4b"
          shallow="#4c8990"
          reflection="#c6e2e2"
          kind="pond"
          opacity={0.9}
          radial
          bankRadii={[radius - 0.5, radius - 0.5]}
        />
      </mesh>
      <PondMarginCraft radius={radius} />
      {/* Lily pads with frogs */}
      {lilyPads.map((pad, i) => (
        <group key={`lilypad-${i}`}>
          {/* Lily pad - floating on water surface */}
          <mesh
            position={[pad.x, 0.16, pad.z]}
            rotation={[0, pad.frogRot, 0]}
            scale={1.2}
            geometry={POND_LILY_GEOMETRIES[1]}
            material={POND_LILY_MATERIAL}
            dispose={null}
            renderOrder={RENDER_ORDER.waterFloating}
          />
          {/* Frog on the lily pad */}
          <AnimatedFrog
            position={[pad.x, POND_FROG_REST_Y, pad.z]}
            rotation={pad.frogRot}
            hopOffset={pad.hopOffset}
          />
        </group>
      ))}
      {/* Cupid/Eros statue in center, its foot 2 cm under the water surface
          (0.15). At 0.15 the base's underside lay on the water plane. */}
      <CupidStatue position={[0, 0.13, 0]} />
      {/* Bench nearby */}
      <ParkBench position={[radius + 2, 0, 0]} rotation={-Math.PI / 2} />
    </group>
  );
};

// Cute kiosk cafe
const KioskCafe: React.FC<{
  position: [number, number, number];
  rotation?: number;
}> = ({ position, rotation = 0 }) => {
  const woodColor = '#8b5a2b';
  const accentColor = '#e74c3c'; // Red accent for awning
  const creamColor = '#fdf5e6'; // Cream for contrast

  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <GeneratedBoundary
        fallback={
          <group>
            {' '}
            {/* Base platform */}
            <mesh position={[0, 0.05, 0]} receiveShadow castShadow>
              <cylinderGeometry args={[2.2, 2.4, 0.1, 8]} />
              <meshStandardMaterial color="#8b7355" roughness={0.9} />
            </mesh>
            {/* Main octagonal hut body */}
            <mesh position={[0, 1.4, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[1.8, 2, 2.7, 8]} />
              <meshStandardMaterial color={woodColor} roughness={0.75} />
            </mesh>
            {/* Roof - conical with overhang */}
            <mesh position={[0, 3.2, 0]} castShadow>
              <coneGeometry args={[2.8, 1.8, 8]} />
              <meshStandardMaterial color={accentColor} roughness={0.6} />
            </mesh>
            {/* Roof trim */}
            <mesh position={[0, 2.35, 0]} castShadow>
              <torusGeometry args={[2.1, 0.08, 8, 8]} />
              <meshStandardMaterial color="#5d4037" roughness={0.7} />
            </mesh>
            {/* Roof finial - cute little ball on top */}
            <mesh position={[0, 4.2, 0]} castShadow>
              <sphereGeometry args={[0.15, 12, 12]} />
              <meshStandardMaterial color="#f4d03f" roughness={0.3} metalness={0.5} />
            </mesh>
            {/* Serving window - front */}
            <group position={[0, 1.5, 1.85]}>
              {/* Window frame */}
              <mesh castShadow>
                <boxGeometry args={[1.4, 1.2, 0.15]} />
                <meshStandardMaterial color="#5d4037" roughness={0.7} />
              </mesh>
              {/* Window opening (dark) */}
              <mesh position={[0, 0, 0.05]}>
                <boxGeometry args={[1.1, 0.9, 0.1]} />
                <meshStandardMaterial color="#1a1a2e" roughness={0.9} />
              </mesh>
              {/* Serving counter shelf */}
              <mesh position={[0, -0.5, 0.3]} castShadow>
                <boxGeometry args={[1.6, 0.1, 0.6]} />
                <meshStandardMaterial color={woodColor} roughness={0.7} />
              </mesh>
            </group>
            {/* Cute striped awning over window */}
            <group position={[0, 2.3, 2.2]}>
              {/* Awning frame */}
              <mesh rotation={[0.4, 0, 0]} castShadow>
                <boxGeometry args={[1.8, 0.05, 1.2]} />
                <meshStandardMaterial color={accentColor} roughness={0.6} />
              </mesh>
              {/* Awning stripes - alternating red and cream */}
              {[-0.6, -0.2, 0.2, 0.6].map((x, i) => (
                <mesh key={`stripe-${i}`} position={[x, 0.045, 0]} rotation={[0.4, 0, 0]}>
                  <boxGeometry args={[0.35, 0.03, 1.2]} />
                  <meshStandardMaterial
                    color={i % 2 === 0 ? accentColor : creamColor}
                    roughness={0.6}
                  />
                </mesh>
              ))}
              {/* Scalloped edge */}
              {[-0.7, -0.35, 0, 0.35, 0.7].map((x, i) => (
                <mesh
                  key={`scallop-${i}`}
                  position={[x, -0.27, 0.6]}
                  rotation={[0.4, 0, 0]}
                  castShadow
                >
                  <sphereGeometry args={[0.12, 8, 8]} />
                  <meshStandardMaterial
                    color={i % 2 === 0 ? accentColor : creamColor}
                    roughness={0.6}
                  />
                </mesh>
              ))}
            </group>
            {/* Menu board sign */}
            <group position={[1.5, 2.8, 1.2]} rotation={[0, -0.4, 0]}>
              {/* Sign post */}
              <mesh position={[0, -0.8, 0]} castShadow>
                <cylinderGeometry args={[0.05, 0.05, 1.6, 8]} />
                <meshStandardMaterial color="#5d4037" roughness={0.8} />
              </mesh>
              {/* Sign board */}
              <mesh castShadow>
                <boxGeometry args={[0.8, 0.6, 0.06]} />
                <meshStandardMaterial color={creamColor} roughness={0.8} />
              </mesh>
              {/* Sign frame */}
              <mesh position={[0, 0, -0.02]}>
                <boxGeometry args={[0.9, 0.7, 0.02]} />
                <meshStandardMaterial color="#5d4037" roughness={0.7} />
              </mesh>
            </group>
            {/* Flower boxes on sides */}
            {[
              { pos: [1.4, 0.6, 1.2] as [number, number, number], rot: -0.4 },
              { pos: [-1.4, 0.6, 1.2] as [number, number, number], rot: 0.4 },
            ].map(({ pos, rot }, i) => (
              <group key={`flowerbox-${i}`} position={pos} rotation={[0, rot, 0]}>
                {/* Box */}
                <mesh castShadow>
                  <boxGeometry args={[0.8, 0.35, 0.3]} />
                  <meshStandardMaterial color="#6d4c41" roughness={0.85} />
                </mesh>
                {/* Flowers */}
                {[-0.25, 0, 0.25].map((x, j) => (
                  <mesh key={`flower-${j}`} position={[x, 0.3, 0]} castShadow>
                    <sphereGeometry args={[0.12, 8, 8]} />
                    <meshStandardMaterial
                      color={['#ff6b9d', '#ffd93d', '#ff8fab'][j]}
                      roughness={0.7}
                    />
                  </mesh>
                ))}
                {/* Greenery */}
                <mesh position={[0, 0.2, 0]} castShadow>
                  <sphereGeometry args={[0.3, 8, 8]} />
                  <meshStandardMaterial color="#4a7c59" roughness={0.85} />
                </mesh>
              </group>
            ))}
          </group>
        }
      >
        <GeneratedModel asset="kioskCafe" />
        {/* Cute striped awning over window */}
        <group position={[0, 2.3, 2.2]}>
          {/* Awning frame */}
          <mesh rotation={[0.4, 0, 0]} castShadow>
            <boxGeometry args={[1.8, 0.05, 1.2]} />
            <meshStandardMaterial color={accentColor} roughness={0.6} />
          </mesh>
          {/* Awning stripes - alternating red and cream */}
          {[-0.6, -0.2, 0.2, 0.6].map((x, i) => (
            <mesh key={`stripe-${i}`} position={[x, 0.045, 0]} rotation={[0.4, 0, 0]}>
              <boxGeometry args={[0.35, 0.03, 1.2]} />
              <meshStandardMaterial
                color={i % 2 === 0 ? accentColor : creamColor}
                roughness={0.6}
              />
            </mesh>
          ))}
          {/* Scalloped edge */}
          {[-0.7, -0.35, 0, 0.35, 0.7].map((x, i) => (
            <mesh key={`scallop-${i}`} position={[x, -0.27, 0.6]} rotation={[0.4, 0, 0]} castShadow>
              <sphereGeometry args={[0.12, 8, 8]} />
              <meshStandardMaterial
                color={i % 2 === 0 ? accentColor : creamColor}
                roughness={0.6}
              />
            </mesh>
          ))}
        </group>
      </GeneratedBoundary>
      {/* Outdoor seating area - small table with umbrella */}
      <group position={[0, 0, 6]}>
        {/* Table */}
        <mesh position={[0, 0.7, 0]} castShadow>
          <cylinderGeometry args={[0.6, 0.6, 0.06, 16]} />
          <meshStandardMaterial color={woodColor} roughness={0.7} />
        </mesh>
        {/* Table leg */}
        <mesh position={[0, 0.35, 0]} castShadow>
          <cylinderGeometry args={[0.08, 0.1, 0.7, 8]} />
          <meshStandardMaterial color="#5d4037" roughness={0.7} />
        </mesh>
        {/* Umbrella pole */}
        <mesh position={[0, 1.6, 0]} castShadow>
          <cylinderGeometry args={[0.04, 0.04, 2.2, 8]} />
          <meshStandardMaterial color="#5d4037" roughness={0.6} />
        </mesh>
        {/* Umbrella canopy */}
        <mesh position={[0, 2.6, 0]} castShadow>
          <coneGeometry args={[1.5, 0.6, 8]} />
          <meshStandardMaterial color={accentColor} roughness={0.6} side={THREE.DoubleSide} />
        </mesh>
        {/* Umbrella finial */}
        <mesh position={[0, 2.95, 0]} castShadow>
          <sphereGeometry args={[0.08, 8, 8]} />
          <meshStandardMaterial color="#f4d03f" roughness={0.4} metalness={0.4} />
        </mesh>
        {/* Two small stools */}
        {[
          [-0.9, 0, 0.5],
          [0.9, 0, 0.5],
        ].map((p, i) => (
          <group key={`stool-${i}`} position={p as [number, number, number]}>
            <mesh position={[0, 0.4, 0]} castShadow>
              <cylinderGeometry args={[0.25, 0.25, 0.06, 12]} />
              <meshStandardMaterial color={woodColor} roughness={0.7} />
            </mesh>
            <mesh position={[0, 0.2, 0]} castShadow>
              <cylinderGeometry args={[0.06, 0.08, 0.4, 8]} />
              <meshStandardMaterial color="#5d4037" roughness={0.7} />
            </mesh>
          </group>
        ))}
      </group>

      {/* A small fascia gives the painted lettering a real surface. */}
      <mesh position={[0, 1.74, 2.95]} castShadow>
        <boxGeometry args={[1.7, 0.43, 0.055]} />
        <meshStandardMaterial color="#5d4037" roughness={0.7} />
      </mesh>
      <BusinessBrandMark
        brand="cafe"
        width={1.64}
        height={0.38}
        position={[0, 1.74, 2.981]}
        backlit={false}
      />
    </group>
  );
};

// Cute vintage caravan/trailer
const Caravan: React.FC<{
  position: [number, number, number];
  rotation?: number;
  color?: string;
}> = ({ position, rotation = 0, color = '#e8d5b7' }) => {
  const accentColor = '#2e7d32'; // Retro green trim
  const wheelColor = '#424242';

  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <GeneratedBoundary
        fallback={
          <group>
            {/* Main body - rounded rectangular shape */}
            <mesh position={[0, 1.1, 0]} castShadow receiveShadow>
              <boxGeometry args={[2.4, 1.8, 5]} />
              <meshStandardMaterial color={color} roughness={0.7} />
            </mesh>

            {/* Rounded roof */}
            <mesh position={[0, 2.1, 0]} castShadow>
              <boxGeometry args={[2.2, 0.3, 4.8]} />
              <meshStandardMaterial color={color} roughness={0.7} />
            </mesh>
            <mesh position={[0, 2.25, 0]} castShadow>
              <boxGeometry args={[1.8, 0.15, 4.6]} />
              <meshStandardMaterial color={color} roughness={0.7} />
            </mesh>

            {/* Bottom trim stripe */}
            <mesh position={[0, 0.35, 0]}>
              <boxGeometry args={[2.45, 0.15, 5.05]} />
              <meshStandardMaterial color={accentColor} roughness={0.6} />
            </mesh>

            {/* Top trim stripe */}
            <mesh position={[0, 1.95, 0]}>
              <boxGeometry args={[2.45, 0.1, 5.05]} />
              <meshStandardMaterial color={accentColor} roughness={0.6} />
            </mesh>

            {/* Front end (rounded) */}
            <mesh position={[0, 1.1, 2.4]} rotation={[0, 0, Math.PI / 2]} castShadow>
              <cylinderGeometry args={[0.9, 0.9, 2.2, 16, 1, false, 0, Math.PI]} />
              <meshStandardMaterial color={color} roughness={0.7} />
            </mesh>

            {/* Hitch/tongue */}
            <mesh position={[0, 0.5, 3.2]} castShadow>
              <boxGeometry args={[0.15, 0.1, 1.2]} />
              <meshStandardMaterial color={wheelColor} roughness={0.5} metalness={0.4} />
            </mesh>
            {/* Hitch coupling */}
            <mesh position={[0, 0.5, 3.8]} castShadow>
              <sphereGeometry args={[0.12, 8, 8]} />
              <meshStandardMaterial color={wheelColor} roughness={0.4} metalness={0.5} />
            </mesh>

            {/* Door - right side */}
            <mesh position={[1.21, 1.0, 0.5]}>
              <boxGeometry args={[0.05, 1.4, 0.8]} />
              <meshStandardMaterial color="#5d4037" roughness={0.8} />
            </mesh>
            {/* Door window */}
            <mesh position={[1.23, 1.3, 0.5]}>
              <boxGeometry args={[0.02, 0.5, 0.5]} />
              <meshStandardMaterial color="#90caf9" roughness={0.2} metalness={0.3} />
            </mesh>
            {/* Door handle */}
            <mesh position={[1.25, 0.9, 0.2]}>
              <boxGeometry args={[0.04, 0.08, 0.15]} />
              <meshStandardMaterial color="#bdbdbd" roughness={0.3} metalness={0.6} />
            </mesh>

            {/* Windows - left side */}
            {[-0.8, 0.8].map((z, i) => (
              <mesh key={`win-l-${i}`} position={[-1.21, 1.3, z]}>
                <boxGeometry args={[0.05, 0.6, 0.7]} />
                <meshStandardMaterial color="#90caf9" roughness={0.2} metalness={0.3} />
              </mesh>
            ))}
            {/* Window - right side (back) */}
            <mesh position={[1.21, 1.3, -0.8]}>
              <boxGeometry args={[0.05, 0.6, 0.7]} />
              <meshStandardMaterial color="#90caf9" roughness={0.2} metalness={0.3} />
            </mesh>

            {/* Rear window */}
            <mesh position={[0, 1.4, -2.51]}>
              <boxGeometry args={[1.2, 0.5, 0.05]} />
              <meshStandardMaterial color="#90caf9" roughness={0.2} metalness={0.3} />
            </mesh>

            {/* Wheels */}
            {[-0.9, 0.9].map((x, i) => (
              <group key={`wheel-${i}`} position={[x, 0.35, -1]}>
                {/* Tire */}
                <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
                  <cylinderGeometry args={[0.35, 0.35, 0.2, 16]} />
                  <meshStandardMaterial color="#1a1a1a" roughness={0.9} />
                </mesh>
                {/* Hubcap */}
                <mesh position={[x > 0 ? 0.11 : -0.11, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[0.18, 0.18, 0.05, 12]} />
                  <meshStandardMaterial color="#bdbdbd" roughness={0.3} metalness={0.6} />
                </mesh>
                {/* Wheel well/fender */}
                <mesh position={[0, 0.25, 0]} castShadow>
                  <boxGeometry args={[0.3, 0.35, 0.5]} />
                  <meshStandardMaterial color={color} roughness={0.7} />
                </mesh>
              </group>
            ))}

            {/* Awning rolled up on side */}
            <mesh position={[-1.35, 2.0, 0]} castShadow>
              <cylinderGeometry args={[0.12, 0.12, 3, 8]} />
              <meshStandardMaterial color="#f57c00" roughness={0.7} />
            </mesh>

            {/* Small steps at door */}
            <mesh position={[1.5, 0.15, 0.5]} castShadow>
              <boxGeometry args={[0.4, 0.1, 0.5]} />
              <meshStandardMaterial color={wheelColor} roughness={0.6} metalness={0.3} />
            </mesh>

            {/* Propane tank on tongue */}
            <mesh position={[0.3, 0.6, 2.8]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <capsuleGeometry args={[0.12, 0.3, 4, 8]} />
              <meshStandardMaterial color="#f5f5f5" roughness={0.5} />
            </mesh>

            {/* Roof vent */}
            <mesh position={[0, 2.4, 0]} castShadow>
              <boxGeometry args={[0.4, 0.15, 0.4]} />
              <meshStandardMaterial color="#f5f5f5" roughness={0.5} />
            </mesh>

            {/* Cute flower box on window */}
            <group position={[-1.35, 0.9, 0.8]}>
              <mesh castShadow>
                <boxGeometry args={[0.2, 0.15, 0.5]} />
                <meshStandardMaterial color="#6d4c41" roughness={0.85} />
              </mesh>
              {/* Flowers */}
              {[-0.15, 0, 0.15].map((z, i) => (
                <mesh key={`flower-${i}`} position={[0, 0.15, z]} castShadow>
                  <sphereGeometry args={[0.08, 6, 6]} />
                  <meshStandardMaterial
                    color={['#e91e63', '#ffeb3b', '#e91e63'][i]}
                    roughness={0.7}
                  />
                </mesh>
              ))}
            </group>
          </group>
        }
      >
        <group position={[0.115, 0, 0.6925]}>
          <GeneratedModel asset="caravan" />
        </group>
      </GeneratedBoundary>
    </group>
  );
};

/**
 * A small asphalt hardstanding, for vehicles that would otherwise be parked on
 * grass.
 *
 * Two sites needed one and neither had it: the taco truck at (135, 42) sits
 * 5.5 m clear of the car park's east kerb, and the three `CuteCar`s beside the
 * gas station stand in open field 15 m south of the forecourt apron. Both read
 * exactly as what they are - vehicles abandoned in a meadow - on the `carpark`
 * and `forecourt` review cameras.
 *
 * Follows CLAUDE.md's exterior stack rather than inventing a Y offset: the pad
 * shares the site's ground datum with the terrain and separates from it by
 * `polygonOffset` alone, at `exteriorMid` so it draws over the grass channel and
 * under any road or marking laid on top of it. Same tarmac image and grain as
 * the car park it is a satellite of.
 *
 * TILED IN METRES. It used to share `TARMAC_LOT_MAP`, whose fixed 25 x 25
 * repeat suits the near-square lot. The station forecourt pad is 8.5 x 76 m,
 * so that repeat stretched the aggregate nine to one along the pad: the long
 * directional smear streaks in the `picnic-shelter` foreground
 * (asset-accepted-20261105), unchanged with AO and every post pass disabled
 * (test-results/art-review/maps-streak-diagnostic). UVs now run in metres
 * over one shared 1 m tile, the lot's own scale, so every pad keeps square
 * grain whatever its shape.
 */
const HARDSTANDING_MAP = cloneTiledTexture(PROCEDURAL_TEXTURES.tarmacColor, 1, 1);
const HARDSTANDING_ROUGHNESS = cloneTiledTexture(PROCEDURAL_TEXTURES.tarmacRoughness, 1, 1);
const Hardstanding: React.FC<{
  position: [number, number, number];
  size: [number, number];
  rotation?: number;
}> = ({ position, size, rotation = 0 }) => {
  const [width, depth] = size;
  const geometry = useMemo(() => {
    const plane = new THREE.PlaneGeometry(width, depth);
    const uv = plane.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * width, uv.getY(i) * depth);
    uv.needsUpdate = true;
    return plane;
  }, [width, depth]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh
      position={[position[0], EXTERIOR_LAYERS.ground, position[2]]}
      rotation={[-Math.PI / 2, 0, rotation]}
      geometry={geometry}
      receiveShadow
    >
      <meshStandardMaterial
        color="#ffffff"
        roughness={0.9}
        map={HARDSTANDING_MAP}
        roughnessMap={HARDSTANDING_ROUGHNESS}
        polygonOffset
        polygonOffsetFactor={POLYGON_OFFSET.exteriorMid.factor}
        polygonOffsetUnits={POLYGON_OFFSET.exteriorMid.units}
      />
    </mesh>
  );
};

// Cute food truck
const FoodTruck: React.FC<{
  position: [number, number, number];
  rotation?: number;
  color?: string;
  name?: string;
}> = ({ position, rotation = 0, color = '#ff6b6b', name = 'TACOS' }) => {
  const trimColor = '#ffffff';

  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <GeneratedBoundary
        fallback={
          <group>
            {' '}
            {/* Main truck body */}
            <mesh position={[0, 1.2, 0]} castShadow receiveShadow>
              <boxGeometry args={[2.8, 2.2, 6]} />
              <meshStandardMaterial color={color} roughness={0.6} />
            </mesh>
            {/* Cab section (front) */}
            <mesh position={[0, 0.9, 3.5]} castShadow receiveShadow>
              <boxGeometry args={[2.6, 1.6, 1.5]} />
              <meshStandardMaterial color={color} roughness={0.6} />
            </mesh>
            {/* Cab roof (slightly lower) */}
            <mesh position={[0, 1.8, 3.5]} castShadow>
              <boxGeometry args={[2.5, 0.15, 1.4]} />
              <meshStandardMaterial color={color} roughness={0.6} />
            </mesh>
            {/* Windshield */}
            <mesh position={[0, 1.1, 4.26]} rotation={[0.15, 0, 0]}>
              <boxGeometry args={[2.2, 1.0, 0.08]} />
              <meshStandardMaterial color="#64b5f6" roughness={0.1} metalness={0.4} />
            </mesh>
            {/* Side windows - cab */}
            {[-1.31, 1.31].map((x, i) => (
              <mesh key={`cab-win-${i}`} position={[x, 1.1, 3.5]}>
                <boxGeometry args={[0.05, 0.7, 1.0]} />
                <meshStandardMaterial color="#64b5f6" roughness={0.1} metalness={0.4} />
              </mesh>
            ))}
            {/* Serving window (left side) */}
            <group position={[-1.41, 1.4, -0.5]}>
              {/* Window opening */}
              <mesh>
                <boxGeometry args={[0.05, 1.2, 2.0]} />
                <meshStandardMaterial color="#1a1a2e" roughness={0.9} />
              </mesh>
              {/* Window frame */}
              <mesh position={[-0.03, 0, 0]}>
                <boxGeometry args={[0.08, 1.4, 2.2]} />
                <meshStandardMaterial color={trimColor} roughness={0.5} />
              </mesh>
              {/* Serving counter/shelf */}
              <mesh position={[-0.4, -0.5, 0]} castShadow>
                <boxGeometry args={[0.8, 0.08, 2.0]} />
                <meshStandardMaterial color="#5d4037" roughness={0.7} />
              </mesh>
            </group>
            {/* Awning over serving window */}
            <group position={[-1.8, 2.1, -0.5]}>
              <mesh rotation={[0, 0, -0.4]} castShadow>
                <boxGeometry args={[1.2, 0.08, 2.4]} />
                <meshStandardMaterial color="#f57c00" roughness={0.6} />
              </mesh>
              {/* Awning stripes */}
              {[-0.8, -0.4, 0, 0.4, 0.8].map((z, i) => (
                <mesh key={`awn-${i}`} position={[0, -0.03, z]} rotation={[0, 0, -0.4]}>
                  <boxGeometry args={[1.2, 0.04, 0.35]} />
                  <meshStandardMaterial
                    color={i % 2 === 0 ? '#f57c00' : '#fff3e0'}
                    roughness={0.6}
                  />
                </mesh>
              ))}
            </group>
            {/* Trim stripe */}
            <mesh position={[0, 0.4, 0]}>
              <boxGeometry args={[2.85, 0.15, 6.05]} />
              <meshStandardMaterial color={trimColor} roughness={0.5} />
            </mesh>
            {/* Roof equipment - AC unit */}
            <mesh position={[0.5, 2.45, 0]} castShadow>
              <boxGeometry args={[1.0, 0.4, 1.2]} />
              <meshStandardMaterial color="#9e9e9e" roughness={0.5} metalness={0.3} />
            </mesh>
            {/* Roof vent */}
            <mesh position={[-0.5, 2.4, -1]} castShadow>
              <cylinderGeometry args={[0.2, 0.25, 0.3, 8]} />
              <meshStandardMaterial color="#757575" roughness={0.5} metalness={0.4} />
            </mesh>
            {/* Wheels */}
            {[
              [-1.0, 2.5],
              [1.0, 2.5],
              [-1.0, -1.8],
              [1.0, -1.8],
            ].map(([x, z], i) => (
              <group key={`wheel-${i}`} position={[x, 0.4, z]}>
                <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
                  <cylinderGeometry args={[0.4, 0.4, 0.25, 16]} />
                  <meshStandardMaterial color="#1a1a1a" roughness={0.9} />
                </mesh>
                <mesh position={[x > 0 ? 0.14 : -0.14, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[0.2, 0.2, 0.06, 12]} />
                  <meshStandardMaterial color="#bdbdbd" roughness={0.3} metalness={0.6} />
                </mesh>
              </group>
            ))}
            {/* Headlights */}
            {[-0.8, 0.8].map((x, i) => (
              <mesh key={`hl-${i}`} position={[x, 0.7, 4.28]} castShadow>
                <cylinderGeometry args={[0.15, 0.15, 0.08, 12]} />
                <meshStandardMaterial
                  color="#ffeb3b"
                  roughness={0.3}
                  emissive="#ffeb3b"
                  emissiveIntensity={0.2}
                />
              </mesh>
            ))}
            {/* Bumper */}
            <mesh position={[0, 0.35, 4.35]} castShadow>
              <boxGeometry args={[2.4, 0.2, 0.15]} />
              <meshStandardMaterial color="#424242" roughness={0.5} metalness={0.4} />
            </mesh>
            {/* Rear lights */}
            {[-1.0, 1.0].map((x, i) => (
              <mesh key={`tl-${i}`} position={[x, 0.8, -3.01]}>
                <boxGeometry args={[0.3, 0.2, 0.05]} />
                <meshStandardMaterial
                  color="#ef5350"
                  roughness={0.4}
                  emissive="#ef5350"
                  emissiveIntensity={0.1}
                />
              </mesh>
            ))}
            {/* Menu board on side */}
            <group position={[-1.45, 1.4, 1.5]} rotation={[0, -0.1, 0]}>
              <mesh castShadow>
                <boxGeometry args={[0.08, 0.8, 0.6]} />
                <meshStandardMaterial color="#2d2d2d" roughness={0.8} />
              </mesh>
            </group>
            {/* Name sign on top */}
            <Text
              position={[-1.42, 1.9, -0.5]}
              rotation={[0, -Math.PI / 2, 0]}
              fontSize={0.35}
              color="#ffffff"
              anchorX="center"
              anchorY="middle"
              fontWeight="bold"
            >
              {name}
            </Text>
            {/* Decorative string lights (just little spheres) */}
            {[-1.5, -1.0, -0.5, 0, 0.5].map((z, i) => (
              <mesh key={`light-${i}`} position={[-1.5, 2.25, z]} castShadow>
                <sphereGeometry args={[0.06, 8, 8]} />
                <meshStandardMaterial
                  color={['#ffeb3b', '#ff7043', '#4fc3f7', '#ab47bc', '#ffeb3b'][i]}
                  emissive={['#ffeb3b', '#ff7043', '#4fc3f7', '#ab47bc', '#ffeb3b'][i]}
                  emissiveIntensity={0.3}
                  roughness={0.4}
                />
              </mesh>
            ))}
            {/* Small generator on back */}
            <mesh position={[0, 0.3, -3.3]} castShadow>
              <boxGeometry args={[0.8, 0.5, 0.5]} />
              <meshStandardMaterial color="#616161" roughness={0.6} metalness={0.3} />
            </mesh>
          </group>
        }
      >
        <group position={[-0.3991, 0, 0.4375]}>
          <GeneratedModel asset="foodTruck" />
        </group>
        {/* "La Molinita": roof board, awning valance (on the measured outer
            awning edge, clear of the generated service window), festoon
            bulbs and A-frame menu, painted from one atlas. Its own Suspense, so the truck shows
            while the sign texture loads. */}
        <React.Suspense fallback={null}>
          <TacoTruckSign />
        </React.Suspense>

        {/* Rear lights */}
        {[-1.0, 1.0].map((x, i) => (
          <mesh key={`tl-${i}`} position={[x, 0.8, -3.56]}>
            <boxGeometry args={[0.3, 0.2, 0.05]} />
            <meshStandardMaterial
              color="#ef5350"
              roughness={0.4}
              emissive="#ef5350"
              emissiveIntensity={0.1}
            />
          </mesh>
        ))}

        {/* Small generator on back */}
        <mesh position={[0, 0.3, -3.75]} castShadow>
          <boxGeometry args={[0.8, 0.5, 0.5]} />
          <meshStandardMaterial color="#616161" roughness={0.6} metalness={0.3} />
        </mesh>
      </GeneratedBoundary>
    </group>
  );
};

// Brick carport/shelter structure - outdoor seating area with brick pillars
// Shared rounded pendant buffers; no per-frame or per-render geometry work.
const PICNIC_LAMP_GEOMETRY = {
  housing: new THREE.CylinderGeometry(
    PICNIC_SHELTER_LIGHT.housing.topRadius,
    PICNIC_SHELTER_LIGHT.housing.bottomRadius,
    PICNIC_SHELTER_LIGHT.housing.height,
    24
  ),
  lens: new THREE.CylinderGeometry(
    PICNIC_SHELTER_LIGHT.lens.topRadius,
    PICNIC_SHELTER_LIGHT.lens.bottomRadius,
    PICNIC_SHELTER_LIGHT.lens.height,
    24
  ),
  cap: new THREE.CylinderGeometry(0.12, 0.12, 0.06, 16),
  stem: new THREE.CylinderGeometry(0.022, 0.022, 1, 8),
};
const PICNIC_LAMP_PAINT = new THREE.MeshStandardMaterial({
  color: '#29463c',
  roughness: 0.68,
  metalness: 0,
});

const BrickCarport: React.FC<{
  position: [number, number, number];
  rotation?: number;
  size?: [number, number, number]; // width, height, depth
}> = ({ position, rotation = 0, size = [8, 3.5, 6] }) => {
  const [width, height, depth] = size;
  const light = picnicShelterLightLayout(width, height, depth);
  const realRoofLight = useGraphicsStore(
    (state) =>
      state.graphics.quality !== 'low' &&
      !state.graphics.perfDebug.disablePunctualLights &&
      !state.graphics.perfDebug.disableLightingPolish
  );

  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <GeneratedBoundary
        fallback={
          <group>
            {/* Brick pillars at corners */}
            {[
              [-width / 2 + 0.3, 0.3],
              [width / 2 - 0.3, 0.3],
              [-width / 2 + 0.3, -depth / 2 + 0.3],
              [width / 2 - 0.3, -depth / 2 + 0.3],
            ].map(([x, z], i) => (
              <mesh key={`pillar-${i}`} position={[x, height / 2, z]} castShadow receiveShadow>
                <boxGeometry args={[0.5, height, 0.5]} />
                <meshStandardMaterial
                  // Was #b5836d, compensating for the albedo being read as linear.
                  // brickColor is sRGB-tagged now, so any tint double-multiplies.
                  color="#ffffff"
                  roughness={0.85}
                  map={PROCEDURAL_TEXTURES.brickColor}
                  normalMap={PROCEDURAL_TEXTURES.brickNormal}
                  normalScale={BRICK_CARPORT_NORMAL_SCALE}
                />
              </mesh>
            ))}

            {/* Roof structure */}
            <mesh position={[0, height + 0.15, -depth / 4]} castShadow receiveShadow>
              <boxGeometry args={[width + 0.4, 0.3, depth + 0.4]} />
              <meshStandardMaterial
                color="#6b4423"
                roughness={0.8}
                normalMap={PROCEDURAL_TEXTURES.panelNormal}
                normalScale={ROOF_PANEL_NORMAL_SCALE}
              />
            </mesh>

            {/* Roof tiles/covering */}
            <mesh position={[0, height + 0.35, -depth / 4]} castShadow>
              <boxGeometry args={[width + 0.6, 0.1, depth + 0.6]} />
              <meshStandardMaterial color="#8b4513" roughness={0.9} />
            </mesh>
          </group>
        }
      >
        <group
          position={[0, 0, -depth / 4]}
          scale={[(width + 0.6) / 10.6, (height + 0.4) / 3.9, (depth + 0.6) / 8.6]}
        >
          <GeneratedModel asset="brickCarport" />
        </group>
      </GeneratedBoundary>
      {/* Floor/paved area */}
      <mesh position={[0, 0.02, -depth / 4]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[width, depth]} />
        <meshStandardMaterial
          // Was #b0b0b0 - same compensating tint; cobblestone measured 3.9x
          // darker after the colour-space fix, so the tint has to go.
          color="#ffffff"
          roughness={0.9}
          map={PROCEDURAL_TEXTURES.cobblestoneColor}
          normalMap={PROCEDURAL_TEXTURES.cobblestoneNormal}
        />
      </mesh>

      <group name="picnic-shelter-pendant">
        <mesh
          name="picnic-shelter-ceiling-cap"
          geometry={PICNIC_LAMP_GEOMETRY.cap}
          material={PICNIC_LAMP_PAINT}
          position={light.cap}
          castShadow
          receiveShadow
        />
        <mesh
          name="picnic-shelter-hanger"
          geometry={PICNIC_LAMP_GEOMETRY.stem}
          material={PICNIC_LAMP_PAINT}
          position={light.stem}
          scale={[1, light.stemLength, 1]}
          castShadow
          receiveShadow
        />
        <mesh
          name="picnic-shelter-housing"
          geometry={PICNIC_LAMP_GEOMETRY.housing}
          material={PICNIC_LAMP_PAINT}
          position={light.housing}
          castShadow
          receiveShadow
        />
        <mesh
          name="picnic-shelter-opal-lens"
          geometry={PICNIC_LAMP_GEOMETRY.lens}
          material={EXTERIOR_LAMP_LENS_MATERIAL}
          position={light.lens}
          userData={{ noStaticBatch: true }}
        />
        <group position={light.pool} scale={[PICNIC_SHELTER_LIGHT.poolWidthScale, 1, 1]}>
          <ExteriorLampPool radius={light.poolRadius} />
        </group>
        {realRoofLight && (
          <ExteriorDownlight
            name="picnic-shelter-downlight"
            position={light.source}
            intensity={PICNIC_SHELTER_LIGHT.intensity}
            distance={PICNIC_SHELTER_LIGHT.distance}
            color={PICNIC_SHELTER_LIGHT.color}
          />
        )}
      </group>

      {/* Picnic tables under the shelter */}
      {[-2, 2].map((x, i) => (
        <group key={`table-${i}`} position={[x, 0, -depth / 4]}>
          <GeneratedBoundary
            fallback={
              <group>
                {/* Table top */}
                <mesh position={[0, 0.75, 0]} castShadow>
                  <boxGeometry args={[1.8, 0.08, 0.8]} />
                  <meshStandardMaterial color="#8b6914" roughness={0.8} />
                </mesh>
                {/* Benches */}
                {[-0.55, 0.55].map((z, j) => (
                  <mesh key={`bench-${j}`} position={[0, 0.45, z]} castShadow>
                    <boxGeometry args={[1.8, 0.05, 0.3]} />
                    <meshStandardMaterial color="#8b6914" roughness={0.8} />
                  </mesh>
                ))}
                {/* Table legs */}
                {[-0.7, 0.7].map((lx, k) => (
                  <mesh key={`leg-${k}`} position={[lx, 0.4, 0]} castShadow>
                    <boxGeometry args={[0.08, 0.8, 0.6]} />
                    <meshStandardMaterial color="#5d4037" roughness={0.9} />
                  </mesh>
                ))}
              </group>
            }
          >
            <GeneratedModel asset="picnicTable" />
          </GeneratedBoundary>
        </group>
      ))}
    </group>
  );
};

/** Fit path vertices to the same rendered ground grid, with metre-scale UVs.
 * Working if both quality grids keep path edges seated, including canyon dips.
 */
export function createGroundPathGeometry(
  width: number,
  length: number,
  originX: number,
  originZ: number,
  yaw: number,
  segments: number
) {
  const geometry = new THREE.PlaneGeometry(
    width,
    length,
    Math.max(1, Math.ceil(width)),
    Math.max(1, Math.ceil(length))
  );
  const p = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw);
  for (let i = 0; i < p.count; i++) {
    // The host mesh lays the plane down, then its group turns it about Y.
    const x = originX + cos * p.getX(i) - sin * p.getY(i);
    const z = originZ - sin * p.getX(i) - cos * p.getY(i);
    p.setZ(i, sampleTerrainGroundHeight(x, z, segments));
    // Shared samplers repeat four times, giving a consistent 2 m feature size.
    uv.setXY(i, x / 8, z / 8);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function GroundPathGeometry({
  width,
  length,
  originX,
  originZ,
  yaw,
}: {
  width: number;
  length: number;
  originX: number;
  originZ: number;
  yaw: number;
}) {
  const quality = useGraphicsStore((s) => s.graphics.quality);
  const segments = getTerrainGridSegments(quality);
  const geometry = useMemo(
    () => createGroundPathGeometry(width, length, originX, originZ, yaw, segments),
    [width, length, originX, originZ, yaw, segments]
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <primitive object={geometry} attach="geometry" />;
}

// Meet the physical landing edge instead of drawing a second top beneath it.
// Working if the receiving approach ends at the shared landing with no overlap.
export const RIVER_FOOTBRIDGE_APPROACH = {
  start: [0, 0, -85] as [number, number, number],
  end: [
    RIVER_FOOTBRIDGE_DECK.centre[0],
    0,
    Math.max(...RIVER_FOOTBRIDGE_LANDINGS.map((landing) => landing.maxZ)),
  ] as [number, number, number],
  width: 3,
};

/** The gravel walk down the west side of the canal-side parkland. */
export const CANAL_WEST_PATH = {
  start: [-130, 0, 86.5] as [number, number, number],
  end: [-130, 0, 50] as [number, number, number],
  width: 2.5,
};

// The paved walk out to the lake now lives with the other world walks
// (`publicRealmLayout.ts`), so the farm's ground cover can keep off it.
export { LAKE_APPROACH_PATH };

/** The gravel walk round the lake. */
export const LAKE_LOOP_PATH = {
  position: [120, 0, 120] as [number, number, number],
  radius: 24.5,
  radiusZ: 19.5,
  startAngle: 0,
  endAngle: Math.PI * 2,
  width: 2,
  type: 'gravel' as const,
};

/**
 * The turn from the lake approach into the loop. It stopped at angle 0, at
 * (128, 100) heading +z, where the loop's near edge runs at z 100.6-100.9:
 * a blunt end 0.5-0.9 m short of it on the grass. It runs on 0.11 rad, so its
 * square end crosses the loop's slanted edge, and sits one depth step behind
 * the loop (`bias`) so the loop draws over the overlap.
 * Working if the paved turn reaches the loop with no grass between them.
 */
export const LAKE_APPROACH_TURN = {
  position: [120, 0, 100] as [number, number, number],
  radius: 8,
  startAngle: -Math.PI / 2,
  endAngle: 0.11,
  width: 2.5,
  type: 'paved' as const,
  bias: 'standard' as const,
};

/**
 * The lake walk where the railway road (D-047) crosses it: cut 0.3 m short of
 * each road edge, with a dropped-kerb apron of the same paving filling the
 * rest, and a zebra between. It used to run straight across the old car park
 * road at that road's own polygon offset. `LAKE_APPROACH_PATH` stays the walk.
 */
const LAKE_ROAD_CROSSING = railwayRoadCrossing(LAKE_APPROACH_PATH);
export const LAKE_APPROACH_NORTH = LAKE_ROAD_CROSSING.before;
export const LAKE_APPROACH_SOUTH = LAKE_ROAD_CROSSING.after;

/** The farmhouse's north walk in world X/Z; it ends on the railway road's south edge. */
const FARMHOUSE_NORTH_WALK_WORLD: StraightPath = (() => {
  const farm = SITE_LAYOUT.landmarks.farm;
  const [start, end] = [FARMHOUSE_NORTH_WALK.start, FARMHOUSE_NORTH_WALK.end].map(
    ([x, z]) => [...landmarkLocalToWorld(farm, [x, 0, z])] as [number, number, number]
  );
  return { start, end, width: FARMHOUSE_NORTH_WALK.width * farm.scale };
})();

/**
 * A clipped hedge laid along one side of a path: same direction, `side` metres
 * of verge (+1 left of travel, -1 right) between the path edge and the hedge
 * face, and trimmed `inset` metres short of each path end.
 */
export function hedgeAlongPath(
  path: { start: [number, number, number]; end: [number, number, number]; width: number },
  side: 1 | -1,
  {
    height,
    width,
    verge = 0.6,
    inset = 1,
  }: { height: number; width: number; verge?: number; inset?: number }
) {
  const dx = path.end[0] - path.start[0];
  const dz = path.end[2] - path.start[2];
  const length = Math.hypot(dx, dz);
  const ux = dx / length;
  const uz = dz / length;
  // Left of travel in plan (x right, z toward the viewer): (-uz, ux) rotated.
  const offset = side * (path.width / 2 + verge + width / 2);
  const nx = -uz * offset;
  const nz = ux * offset;
  return {
    start: [path.start[0] + ux * inset + nx, 0, path.start[2] + uz * inset + nz] as [
      number,
      number,
      number,
    ],
    end: [path.end[0] - ux * inset + nx, 0, path.end[2] - uz * inset + nz] as [
      number,
      number,
      number,
    ],
    height,
    width,
  };
}

/**
 * Hedges that border a path, each a run between anchors (`pathHedges.test.ts`).
 * The canal-side one stood on the gravel walk's centreline; it now follows the
 * walk's west side, one verge off its edge (its east side meets the paved
 * walk's corner), end to end.
 *
 * The lake walk has none. Its hedge began as a diagonal across open grass,
 * (95, 90) -> (110, 100); laid along the walk's north verge it ran straight
 * over the 5 m car-park road, which leaves the walk at its start heading
 * north-east (final3, every condition); cut back clear of the road and of a
 * trunk on the farm camera's bearing it was an 8.5 m piece starting mid-walk,
 * an orphaned stub (r4-land final-water-hedge). With the road taking the
 * walk's start and the lakeside curve its end, there is no run on that side
 * long enough to read as a boundary, so the walk stays open.
 */
export const PATH_HEDGES = [
  { ...hedgeAlongPath(CANAL_WEST_PATH, -1, { height: 0.6, width: 0.5 }), path: CANAL_WEST_PATH },
] as const;

// Gravel/paved path component
export const GravelPath: React.FC<{
  start: [number, number, number];
  end: [number, number, number];
  width?: number;
  /** `walkway`: a pedestrian route painted on a paved yard. No surface of its
   * own (the yard's concrete is the surface), and the edges are lit yard paint. */
  type?: 'gravel' | 'paved' | 'cobble' | 'walkway';
}> = ({ start, end, width = 2, type = 'gravel' }) => {
  const dx = end[0] - start[0];
  const dz = end[2] - start[2];
  const rawLength = Math.sqrt(dx * dx + dz * dz);
  const angle = Math.atan2(dx, dz);
  const midX = (start[0] + end[0]) / 2;
  const midZ = (start[2] + end[2]) / 2;

  // CRITICAL: Guard against NaN/zero dimensions to prevent PlaneGeometry errors
  const safeWidth = Number.isFinite(width) && width > 0 ? width : 2;
  const safeLength = Number.isFinite(rawLength) && rawLength > 0 ? rawLength : 0.1;

  // Hue-preserving lifts over a shared tarmac albedo. Each keeps its own cast
  // (gravel warm and pale, paved neutral, cobble browner) so the three path
  // types still read apart, but none of them re-multiplies the map's hue.
  const colors = {
    gravel: '#e6e0d2',
    paved: '#c9ced2',
    cobble: '#d8cec2',
  };
  const walkway = type === 'walkway';

  // On the site's ground datum plus the sampled ground profile, with
  // polygonOffset retaining the exterior stack and what the canal towpath above
  // already does. The literal 0.08 this replaces was chosen to clear
  // `TerrainGround`'s old 0.05 default; the terrain now renders at
  // `SITE_LAYOUT.datum.terrain` (-0.02), which left the path floating 10 cm over
  // ground that already paints a path under it.
  const pathY = EXTERIOR_LAYERS.ground;

  return (
    <group position={[midX, pathY, midZ]} rotation={[0, angle, 0]}>
      {/* Opaque circulation writes depth before the terrain's late draw.
          Working if the full path remains visible with terrain enabled. */}
      {!walkway && (
        <mesh name="footpath-surface" rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <GroundPathGeometry
            width={safeWidth}
            length={safeLength}
            originX={midX}
            originZ={midZ}
            yaw={angle}
          />
          <meshStandardMaterial
            color={colors[type]}
            roughness={0.95}
            map={TARMAC_PATH_MAP}
            roughnessMap={TARMAC_PATH_ROUGHNESS}
            depthWrite
            polygonOffset
            polygonOffsetFactor={POLYGON_OFFSET.moderate.factor}
            polygonOffsetUnits={POLYGON_OFFSET.moderate.units}
          />
        </mesh>
      )}
      {/* Edging shares the ground datum, separated only by polygon offset. */}
      {[-1, 1].map((side, i) => (
        <mesh
          key={i}
          // Walkway paint lies on the yard, as the yard's lane dashes do: the
          // overlay datum, drawn after the ground it is painted on.
          position={[
            side * (safeWidth / 2 + 0.1),
            walkway ? EXTERIOR_LAYERS.groundOverlay - EXTERIOR_LAYERS.ground : 0,
            0,
          ]}
          rotation={[-Math.PI / 2, 0, 0]}
          renderOrder={walkway ? RENDER_ORDER.floorMarkings : undefined}
        >
          <GroundPathGeometry
            width={0.15}
            length={safeLength}
            originX={midX + Math.cos(angle) * side * (safeWidth / 2 + 0.1)}
            originZ={midZ - Math.sin(angle) * side * (safeWidth / 2 + 0.1)}
            yaw={angle}
          />
          {walkway ? (
            <meshStandardMaterial
              {...ROAD_PAINT_WHITE}
              polygonOffset
              polygonOffsetFactor={POLYGON_OFFSET.exteriorOverlay.factor}
              polygonOffsetUnits={POLYGON_OFFSET.exteriorOverlay.units}
            />
          ) : (
            <meshStandardMaterial
              color="#57534e"
              roughness={0.9}
              depthWrite
              polygonOffset
              polygonOffsetFactor={POLYGON_OFFSET.carriagewayMarking.factor}
              polygonOffsetUnits={POLYGON_OFFSET.carriagewayMarking.units}
            />
          )}
        </mesh>
      ))}
    </group>
  );
};

/**
 * The valley roads' white edge lines, in world X/Z. Each road's runs are its
 * authored open-road intervals; `approachEdgeLines` tapers them into the
 * tunnel's carriageway so neither line runs under a portal post.
 */
const VALLEY_ROAD_EDGE_LINES: readonly EdgeLineSegment[] = [
  ...approachEdgeLines(
    SITE_LAYOUT.roadTunnels.south,
    -APPROACH_EDGE_OFFSET,
    STATION_ROAD_EDGE_SEGMENTS
  ),
  ...approachEdgeLines(
    SITE_LAYOUT.roadTunnels.south,
    APPROACH_EDGE_OFFSET,
    RAILWAY_ROAD_VALLEY_EDGE_SEGMENTS
  ),
  ...approachEdgeLines(SITE_LAYOUT.roadTunnels.north, -APPROACH_EDGE_OFFSET, [[-280, -110]]),
  ...approachEdgeLines(SITE_LAYOUT.roadTunnels.north, APPROACH_EDGE_OFFSET, [[-280, -110]]),
];

/** One white edge-line strip on the ground-overlay datum. */
const ApproachEdgeLine: React.FC<{ segment: EdgeLineSegment }> = ({ segment }) => {
  const [x0, z0] = segment.start;
  const [x1, z1] = segment.end;
  return (
    <mesh
      position={[(x0 + x1) / 2, EXTERIOR_LAYERS.groundOverlay, (z0 + z1) / 2]}
      rotation={[-Math.PI / 2, 0, Math.atan2(x1 - x0, z1 - z0)]}
      renderOrder={RENDER_ORDER.floorMarkings}
      receiveShadow
    >
      <planeGeometry args={[APPROACH_LINE_WIDTH, Math.hypot(x1 - x0, z1 - z0)]} />
      <meshStandardMaterial
        {...ROAD_PAINT_WHITE}
        polygonOffset
        polygonOffsetFactor={POLYGON_OFFSET.exteriorOverlay.factor}
        polygonOffsetUnits={POLYGON_OFFSET.exteriorOverlay.units}
      />
    </mesh>
  );
};

// Curved path section for connecting paths
export const CurvedPath: React.FC<{
  position: [number, number, number];
  radius: number;
  radiusZ?: number;
  startAngle: number;
  endAngle: number;
  width?: number;
  type?: 'gravel' | 'paved';
  /**
   * Depth bias. A spur that runs on into the path it joins takes `standard`,
   * one step behind the default, so the path it meets draws over the overlap
   * instead of fighting it at the same offset.
   */
  bias?: 'moderate' | 'standard';
}> = ({
  position,
  radius,
  radiusZ,
  startAngle,
  endAngle,
  width = 2,
  type = 'gravel',
  bias = 'moderate',
}) => {
  const segments = Math.max(8, Math.ceil(Math.abs(endAngle - startAngle) / (Math.PI / 16)));
  const angleStep = (endAngle - startAngle) / segments;

  // CRITICAL: Guard against NaN/zero dimensions to prevent PlaneGeometry errors
  const safeWidth = Number.isFinite(width) && width > 0 ? width : 2;
  const safeRadius = Number.isFinite(radius) && radius > 0 ? radius : 1;
  const safeRadiusZ = Number.isFinite(radiusZ) && (radiusZ ?? 0) > 0 ? (radiusZ ?? 1) : safeRadius;

  // Same hue-preserving lift as GravelPath: the tarmac map now supplies the
  // albedo, so these tints only carry the warm/neutral cast that tells the two
  // path types apart.
  const colors = {
    gravel: '#dcd6c6',
    paved: '#bfc6cb',
  };

  // Ground datum plus polygonOffset, as GravelPath above - the literal 0.08 was
  // clearance for `TerrainGround`'s old 0.05 default and floats 10 cm now.
  const pathY = EXTERIOR_LAYERS.ground;

  return (
    <group position={[position[0], pathY, position[2]]}>
      {Array.from({ length: segments }).map((_, i) => {
        const angle1 = startAngle + i * angleStep;
        const angle2 = startAngle + (i + 1) * angleStep;
        const x1 = Math.cos(angle1) * safeRadius;
        const z1 = Math.sin(angle1) * safeRadiusZ;
        const x2 = Math.cos(angle2) * safeRadius;
        const z2 = Math.sin(angle2) * safeRadiusZ;
        const midX = (x1 + x2) / 2;
        const midZ = (z1 + z2) / 2;
        const rawSegLength = Math.sqrt(Math.pow(x2 - x1, 2) + Math.pow(z2 - z1, 2));
        const safeSegLength =
          Number.isFinite(rawSegLength) && rawSegLength > 0 ? rawSegLength : 0.1;
        const segAngle = Math.atan2(z2 - z1, x2 - x1);

        return (
          <group key={i} position={[midX, 0, midZ]} rotation={[0, -segAngle, 0]}>
            <mesh name="footpath-curve-surface" rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
              <GroundPathGeometry
                width={safeSegLength + 0.25}
                length={safeWidth}
                originX={position[0] + midX}
                originZ={position[2] + midZ}
                yaw={-segAngle}
              />
              <meshStandardMaterial
                color={colors[type]}
                roughness={0.95}
                map={TARMAC_PATH_MAP}
                roughnessMap={TARMAC_PATH_ROUGHNESS}
                depthWrite
                polygonOffset
                polygonOffsetFactor={POLYGON_OFFSET[bias].factor}
                polygonOffsetUnits={POLYGON_OFFSET[bias].units}
              />
            </mesh>
          </group>
        );
      })}
    </group>
  );
};

// Footbridge over water
const FootBridge: React.FC<{
  position: [number, number, number];
  length: number;
  width?: number;
  rotation?: number;
  style?: 'wooden' | 'stone' | 'iron';
}> = ({ position, length, width = 3, rotation = 0, style = 'wooden' }) => {
  const colors = {
    wooden: { deck: '#8b5a2b', rail: '#6b4423', support: '#5d4037' },
    stone: { deck: '#6b7280', rail: '#4b5563', support: '#374151' },
    iron: { deck: '#374151', rail: '#1f2937', support: '#111827' },
  };
  const c = colors[style];

  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <GeneratedBoundary
        enabled={length === 14 && width === 2.5 && style === 'wooden'}
        fallback={
          <>
            {/* Bridge deck */}
            <mesh position={[0, 1.2, 0]} castShadow receiveShadow>
              <boxGeometry args={[width, 0.2, length]} />
              <meshStandardMaterial color={c.deck} roughness={0.8} />
            </mesh>
            {/* Deck planks detail */}
            {style === 'wooden' &&
              Array.from({ length: Math.floor(length / 0.4) }).map((_, i) => (
                <mesh key={i} position={[0, 1.32, -length / 2 + 0.2 + i * 0.4]} castShadow>
                  <boxGeometry args={[width - 0.1, 0.03, 0.35]} />
                  <meshStandardMaterial color="#7a4a1b" roughness={0.9} />
                </mesh>
              ))}
            {/* Support beams underneath */}
            {[-length / 3, 0, length / 3].map((z, i) => (
              <mesh key={`support-${i}`} position={[0, 0.5, z]} castShadow>
                <boxGeometry args={[width + 0.5, 0.3, 0.4]} />
                <meshStandardMaterial color={c.support} roughness={0.85} />
              </mesh>
            ))}
            {/* Vertical supports */}
            {[-length / 3, length / 3].map((z, i) => (
              <React.Fragment key={`vert-${i}`}>
                <mesh position={[-width / 2 - 0.1, 0.6, z]} castShadow>
                  <boxGeometry args={[0.25, 1.2, 0.25]} />
                  <meshStandardMaterial color={c.support} roughness={0.8} />
                </mesh>
                <mesh position={[width / 2 + 0.1, 0.6, z]} castShadow>
                  <boxGeometry args={[0.25, 1.2, 0.25]} />
                  <meshStandardMaterial color={c.support} roughness={0.8} />
                </mesh>
              </React.Fragment>
            ))}
            {/* Railings */}
            {[-1, 1].map((side, i) => (
              <group key={`rail-${i}`} position={[side * (width / 2 + 0.15), 0, 0]}>
                {/* Top rail */}
                <mesh position={[0, 2, 0]} castShadow>
                  <boxGeometry args={[0.1, 0.1, length - 0.5]} />
                  <meshStandardMaterial color={c.rail} roughness={0.7} />
                </mesh>
                {/* Railing posts */}
                {Array.from({ length: Math.floor(length / 1.5) + 1 }).map((_, j) => (
                  <mesh key={j} position={[0, 1.6, -length / 2 + 0.5 + j * 1.5]} castShadow>
                    <boxGeometry args={[0.08, 0.9, 0.08]} />
                    <meshStandardMaterial color={c.rail} roughness={0.75} />
                  </mesh>
                ))}
              </group>
            ))}
          </>
        }
      >
        <group position={[0, 0, 0.02]}>
          <GeneratedModel asset="woodenFootbridge" />
        </group>
      </GeneratedBoundary>
    </group>
  );
};

// Canal lock gate
const LockGate: React.FC<{
  position: [number, number, number];
  width: number;
  rotation?: number;
}> = ({ position, width, rotation = 0 }) => (
  <group position={position} rotation={[0, rotation, 0]}>
    <GeneratedBoundary
      enabled={width === 10}
      fallback={
        <>
          {/* Gate posts */}
          {[-width / 2 - 0.3, width / 2 + 0.3].map((x, i) => (
            <mesh key={i} position={[x, 1.5, 0]} castShadow>
              <boxGeometry args={[0.5, 3, 0.5]} />
              <meshStandardMaterial color="#374151" roughness={0.7} metalness={0.3} />
            </mesh>
          ))}
          {/* Gate doors (closed) */}
          {[-1, 1].map((side, i) => (
            <mesh key={`door-${i}`} position={[(side * width) / 4, 0.5, 0]} castShadow>
              <boxGeometry args={[width / 2 - 0.2, 2.5, 0.3]} />
              <meshStandardMaterial color="#1f2937" roughness={0.8} />
            </mesh>
          ))}
          {/* No centreline operating beam: it hung 4 m over open water where
              no keeper could reach it. LockGateJoinery's balance beams stand
              over the lockside for both bodies. */}
          {/* Walkway across top */}
          <mesh position={[0, 3, 0]} castShadow>
            <boxGeometry args={[width + 1.5, 0.15, 1]} />
            <meshStandardMaterial color="#6b7280" roughness={0.8} />
          </mesh>
        </>
      }
    >
      <group position={[0, -0.75, 0]}>
        <GeneratedModel asset="lockGateStructure" receiveShadow={false} />
      </group>
    </GeneratedBoundary>
    {width === 10 && (
      <>
        <LockGateJoinery />
        <LockGateLighting />
      </>
    )}
  </group>
);

// Lamp post for paths
const PathLamp: React.FC<{
  position: [number, number, number];
  style?: 'modern' | 'victorian';
  poolRadius?: number;
  poolGeometry?: THREE.BufferGeometry;
  name?: string;
}> = React.memo(({ position, style = 'modern', poolRadius, poolGeometry, name }) => (
  <group name={name} position={position}>
    <ExteriorLampPool
      radius={poolRadius ?? (style === 'victorian' ? 5.5 : 4.8)}
      geometry={poolGeometry}
    />
    <GeneratedBoundary
      fallback={
        <group>
          {/* Pole */}
          <mesh position={[0, 2, 0]} castShadow>
            <cylinderGeometry args={[0.08, 0.1, 4, 8]} />
            <meshStandardMaterial
              color={style === 'victorian' ? '#1f2937' : '#6b7280'}
              roughness={0.5}
              metalness={0.4}
            />
          </mesh>
          {/* Lamp head */}
          {style === 'victorian' ? (
            <group position={[0, 4.2, 0]}>
              <mesh castShadow>
                <boxGeometry args={[0.4, 0.5, 0.4]} />
                <meshStandardMaterial color="#1f2937" roughness={0.5} metalness={0.3} />
              </mesh>
              <mesh position={[0, -0.1, 0]} material={EXTERIOR_LAMP_LENS_MATERIAL}>
                <boxGeometry args={[0.3, 0.25, 0.3]} />
              </mesh>
            </group>
          ) : (
            <group position={[0, 4.1, 0]}>
              <mesh castShadow>
                <cylinderGeometry args={[0.2, 0.15, 0.3, 8]} />
                <meshStandardMaterial color="#4b5563" roughness={0.5} metalness={0.4} />
              </mesh>
              <mesh position={[0, -0.1, 0]} material={EXTERIOR_LAMP_LENS_MATERIAL}>
                <cylinderGeometry args={[0.12, 0.15, 0.15, 8]} />
              </mesh>
            </group>
          )}
        </group>
      }
    >
      <GeneratedLampModel style={style} />
    </GeneratedBoundary>
  </group>
));

/** Whole-body seating and a terrain-parallel pool belong only to this bank lamp. */
const WestRiverPathLamp: React.FC = () => {
  const segments = useGraphicsStore((state) => getTerrainGridSegments(state.graphics.quality));
  const [grounding, setGrounding] = useState<WestRiverLampGrounding | null>(null);
  useLayoutEffect(() => {
    // Allocate on commit; abandoned renders must not retain owned geometry.
    const next = createWestRiverLampGrounding(segments);
    setGrounding(next);
    return () => next.poolGeometry.dispose();
  }, [segments]);
  if (!grounding || grounding.segments !== segments) return null;
  return (
    <PathLamp
      position={grounding.position}
      style="modern"
      poolRadius={WEST_RIVER_LAMP_POOL_RADIUS}
      poolGeometry={grounding.poolGeometry}
    />
  );
};

// Bollard for paths and waterside
const Bollard: React.FC<{
  position: [number, number, number];
  type?: 'wood' | 'metal' | 'stone';
}> = React.memo(({ position, type = 'metal' }) => {
  const colors = {
    wood: '#5d4037',
    metal: '#374151',
    stone: '#6b7280',
  };
  return (
    <GeneratedBoundary
      enabled={type !== 'stone'}
      fallback={
        <mesh position={[position[0], position[1] + 0.4, position[2]]} castShadow>
          <cylinderGeometry args={[0.12, 0.15, 0.8, 8]} />
          <meshStandardMaterial
            color={colors[type]}
            roughness={type === 'metal' ? 0.5 : 0.85}
            metalness={type === 'metal' ? 0.4 : 0}
          />
        </mesh>
      }
    >
      <group position={position}>
        <GeneratedModel
          asset={type === 'metal' ? 'metalBollard' : 'woodenBollard'}
          receiveShadow={false}
        />
      </group>
    </GeneratedBoundary>
  );
});

// Information sign
const InfoSign: React.FC<{
  position: [number, number, number];
  text: string;
  rotation?: number;
}> = ({ position, text, rotation = 0 }) => (
  <group position={position} rotation={[0, rotation, 0]}>
    <GeneratedBoundary
      fallback={
        <group>
          {/* Post */}
          <mesh position={[0, 0.6, 0]} castShadow>
            <boxGeometry args={[0.1, 1.2, 0.1]} />
            <meshStandardMaterial color="#5d4037" roughness={0.85} />
          </mesh>
          {/* Sign board */}
          <mesh position={[0, 1.3, 0.08]} castShadow>
            <boxGeometry args={[0.8, 0.5, 0.05]} />
            <meshStandardMaterial color="#1f2937" roughness={0.7} />
          </mesh>
        </group>
      }
    >
      <GeneratedModel asset="infoSign" />
    </GeneratedBoundary>
    {/* Text */}
    <Text
      position={[0, 1.3, 0.12]}
      fontSize={0.12}
      surface="painted"
      color="#ffffff"
      anchorX="center"
      anchorY="middle"
    >
      {text}
    </Text>
  </group>
);

// Flower bed / hedge border
export const HedgeRow: React.FC<{
  start: [number, number, number];
  end: [number, number, number];
  height?: number;
  width?: number;
}> = ({ start, end, height = 0.8, width = 0.6 }) => {
  const dx = end[0] - start[0];
  const dz = end[2] - start[2];
  const length = Math.sqrt(dx * dx + dz * dz);
  const angle = Math.atan2(dx, dz);
  const midX = (start[0] + end[0]) / 2;
  const midZ = (start[2] + end[2]) / 2;

  return (
    <HedgeFoliage
      size={[width, height, length]}
      position={[midX, height / 2, midZ]}
      rotation={[0, angle, 0]}
    />
  );
};

/** Move only this row to the dry bank; preserve its foliage and resource owners. */
const RiverbankHedge: React.FC = () => {
  const segments = useGraphicsStore((state) => getTerrainGridSegments(state.graphics.quality));
  const position = useMemo(() => getRiverbankHedgePosition(segments), [segments]);
  return (
    <group name="grounded-riverbank-hedge" position={position}>
      <HedgeRow start={[-10, 0, -128]} end={[10, 0, -128]} height={0.5} width={0.4} />
    </group>
  );
};

// Picnic table
const PicnicTable: React.FC<{
  position: [number, number, number];
  rotation?: number;
}> = ({ position, rotation = 0 }) => (
  <group position={position} rotation={[0, rotation, 0]}>
    <GeneratedBoundary
      fallback={
        <group>
          {/* Table top */}
          <mesh position={[0, 0.75, 0]} castShadow>
            <boxGeometry args={[1.8, 0.08, 0.8]} />
            <meshStandardMaterial color="#8b5a2b" roughness={0.85} />
          </mesh>
          {/* Bench seats */}
          {[-0.6, 0.6].map((z, i) => (
            <mesh key={i} position={[0, 0.45, z]} castShadow>
              <boxGeometry args={[1.8, 0.06, 0.3]} />
              <meshStandardMaterial color="#8b5a2b" roughness={0.85} />
            </mesh>
          ))}
          {/* Legs */}
          {[
            [-0.7, -0.4],
            [-0.7, 0.4],
            [0.7, -0.4],
            [0.7, 0.4],
          ].map(([x, z], i) => (
            <mesh key={i} position={[x, 0.35, z]} castShadow>
              <boxGeometry args={[0.08, 0.7, 0.08]} />
              <meshStandardMaterial color="#5d4037" roughness={0.9} />
            </mesh>
          ))}
          {/* Cross braces */}
          {[-0.7, 0.7].map((x, i) => (
            <mesh key={i} position={[x, 0.25, 0]} rotation={[0, 0, 0]} castShadow>
              <boxGeometry args={[0.06, 0.06, 0.9]} />
              <meshStandardMaterial color="#5d4037" roughness={0.9} />
            </mesh>
          ))}
        </group>
      }
    >
      <GeneratedModel asset="picnicTable" />
    </GeneratedBoundary>
  </group>
);

// Waste bin
const WasteBin: React.FC<{
  position: [number, number, number];
}> = ({ position }) => (
  <group position={position}>
    <GeneratedBoundary fallback={<WasteBinFallback />}>
      <GeneratedModel asset="wasteBin" />
    </GeneratedBoundary>
  </group>
);

// Industrial grain silo - typical flour mill storage
// Matte printed ink has no glossy white highlight under the nearby roof lamp.
// Working if the night timetable keeps dark, legible lettering on its lit paper.
// European-style covered bus stop with advertisements
const BusStop: React.FC<{
  position: [number, number, number];
  rotation?: number;
}> = ({ position, rotation = 0 }) => {
  const realRoofLight = useGraphicsStore(
    (state) =>
      state.graphics.quality !== 'low' &&
      !state.graphics.perfDebug.disablePunctualLights &&
      !state.graphics.perfDebug.disableLightingPolish
  );
  const shelterWidth = 4;
  const shelterDepth = 1.8;
  const shelterHeight = 2.8;
  // Measured GLB end faces are at abs(x) 1.959 and 2.002 m.
  const adPanelCentre = 1.98;
  const adPanelWidth = 1.4;
  const adPanelHeight = 2;

  return (
    <group position={position} rotation={[0, rotation, 0]}>
      {/* Generated structure only: authored glass, adverts and timetable remain live. */}
      <GeneratedBoundary
        fallback={
          <group>
            {/* Ground platform */}
            <mesh position={[0, BUS_SHELTER_SITE.platform.top / 2, 0]} castShadow receiveShadow>
              <boxGeometry
                args={[
                  BUS_SHELTER_SITE.platform.halfX * 2,
                  BUS_SHELTER_SITE.platform.top,
                  BUS_SHELTER_SITE.platform.halfZ * 2,
                ]}
              />
              <meshStandardMaterial color="#6b7280" roughness={0.9} />
            </mesh>

            {/* Corner posts - dark green metal */}
            {[
              [-adPanelCentre, shelterDepth / 2],
              [adPanelCentre, shelterDepth / 2],
              [-adPanelCentre, -shelterDepth / 2],
              [adPanelCentre, -shelterDepth / 2],
            ].map(([x, z], i) => (
              <mesh key={i} position={[x, 1.49, z]} castShadow>
                <boxGeometry args={[0.08, 2.75, 0.08]} />
                <meshStandardMaterial color="#1f4e3d" roughness={0.4} metalness={0.6} />
              </mesh>
            ))}

            {/* Roof */}
            <mesh position={[0, 2.9, 0]} castShadow>
              <boxGeometry args={[4.28, 0.08, 2.26]} />
              <meshStandardMaterial color="#1f4e3d" roughness={0.4} metalness={0.6} />
            </mesh>
            {[-1, 1].map((side) => (
              <group key={side} position={[side * adPanelCentre, 0, 0]}>
                <mesh position={[0, shelterHeight / 2, 0]} castShadow>
                  <boxGeometry args={[0.044, shelterHeight - 0.2, shelterDepth - 0.2]} />
                  <meshStandardMaterial color="#1f4e3d" roughness={0.4} metalness={0.6} />
                </mesh>
              </group>
            ))}
            {/* Bench */}
            <group position={[0, 0, -shelterDepth / 2 + 0.35]}>
              <mesh position={[0, 0.49, 0]} castShadow>
                <boxGeometry args={[shelterWidth - 0.5, 0.064, 0.372]} />
                <meshStandardMaterial color="#8b5a2b" roughness={0.8} />
              </mesh>
              {[0.72, 0.91].map((y, i) => (
                <mesh key={`back-${i}`} position={[0, y, i === 0 ? -0.225 : -0.25]} castShadow>
                  <boxGeometry args={[3.5, 0.155, 0.055]} />
                  <meshStandardMaterial color="#8b5a2b" roughness={0.8} />
                </mesh>
              ))}
              {[-1.2, 0, 1.2].map((x, i) => (
                <mesh key={i} position={[x, 0.22, 0]} castShadow>
                  <boxGeometry args={[0.08, 0.44, 0.35]} />
                  <meshStandardMaterial color="#1f4e3d" roughness={0.4} metalness={0.6} />
                </mesh>
              ))}
            </group>
          </group>
        }
      >
        <GeneratedModel asset="busShelter" />
      </GeneratedBoundary>
      <mesh position={[0, shelterHeight + 0.06, 0]}>
        <boxGeometry args={[shelterWidth - 0.1, 0.04, shelterDepth + 0.3]} />
        <meshStandardMaterial color="#a7f3d0" transparent opacity={0.3} roughness={0.1} />
      </mesh>

      {/* Waterproof roof light shares the existing lens/pool dimmer. The
          short-range real light never casts another shadow map. */}
      <group name="bus-shelter-roof-light" userData={{ noStaticBatch: true }}>
        <mesh name="bus-shelter-light-housing" position={[...BUS_SHELTER_LIGHT.housing.position]}>
          <boxGeometry args={[...BUS_SHELTER_LIGHT.housing.size]} />
          <meshStandardMaterial color="#274b3a" roughness={0.58} metalness={0.25} />
        </mesh>
        <mesh name="bus-shelter-light-lens" position={[...BUS_SHELTER_LIGHT.lens.position]}>
          <boxGeometry args={[...BUS_SHELTER_LIGHT.lens.size]} />
          <primitive object={EXTERIOR_LAMP_LENS_MATERIAL} attach="material" />
        </mesh>
        <group
          position={[...BUS_SHELTER_LIGHT.pool.position]}
          scale={[1, 1, BUS_SHELTER_LIGHT.pool.depthScale]}
        >
          <ExteriorLampPool radius={BUS_SHELTER_LIGHT.pool.radius} />
        </group>
        {realRoofLight && (
          <ExteriorDownlight
            name="bus-shelter-downlight"
            position={[...BUS_SHELTER_LIGHT.downlight.position]}
            intensity={BUS_SHELTER_LIGHT.downlight.intensity}
            distance={BUS_SHELTER_LIGHT.downlight.distance}
            color={BUS_SHELTER_LIGHT.downlight.color}
          />
        )}
      </group>

      {/* Back panel - glass */}
      <mesh position={[0, shelterHeight / 2, -shelterDepth / 2 - 0.02]}>
        <boxGeometry args={[shelterWidth - 0.1, shelterHeight - 0.3, 0.04]} />
        <meshStandardMaterial color="#e0f2fe" transparent opacity={0.4} roughness={0.1} />
      </mesh>

      {/* Outward and inward faces stay outside the measured cabinet skins. */}
      {([-1, 1] as const).map((end) => (
        <group key={end} position={[end * adPanelCentre, adPanelHeight / 2 + 0.3, 0]}>
          {([-1, 1] as const).map((side) => (
            <group
              key={side}
              position={[side * 0.04, 0, 0]}
              rotation={[0, (side * Math.PI) / 2, 0]}
            >
              <HeritagePoster
                brand={end === -1 ? 'flour' : 'dino'}
                width={adPanelWidth}
                height={adPanelHeight}
              />
            </group>
          ))}
        </group>
      ))}

      <TransitServiceBoard />
    </group>
  );
};

/**
 * Bolted grain-bin geometry for the two exterior silo landmarks.
 *
 * These are the biggest objects on the site - 12 m x 35 m and 10 m x 30 m - and
 * the only ones visible from every corner of it, and they were a smooth
 * `CylinderGeometry` drum, a smooth `ConeGeometry` roof and a plain tapered
 * cylinder for a cap: three primitives that together read as a plastic bottle.
 * The machine-bank silos in `src/components/machines/CompactMachines.tsx`
 * already carry a corrugated shell and a rolled-eave bin roof. These are the
 * same family at five times the size.
 *
 * Every profile below was designed and previewed in Blender before it was
 * ported: the numbers are transcribed from
 * `scripts/blender/specs/grain-silos-exterior.json`, rendered with
 * `scripts/blender/machine_part_preview.py` at both the across-the-site
 * distance (62 m) and first-person walk-up distance (14 m), and from the orbit
 * camera's 34-degree elevation, which is the only view that shows the roof.
 *
 * Each profile keeps the EXACT envelope of the primitive it replaces - the
 * harness reports 0.00 mm drift on all of them - because these parts are
 * stacked by hand-tuned offsets: the roof eave overhangs the drum by 0.3 m, the
 * fill-cap flange lands on the roof peak, the plinth leaves a 0.5 m ledge. Any
 * drift here turns a fix into a new bug.
 */
const SILO_SHEET_INSET = 0.14; // sheet face, inset so the hoops stand proud
const SILO_SEAM_INSET = 0.17; // lap groove at each course boundary
const SILO_BASE_SKIRT = 0.55; // anchor flange at the foot of the wall
const SILO_EAVE_RING = 0.78; // heavier ring the roof lands on
const SILO_COURSE_TARGET = 1.1; // nominal rolled-sheet course height, metres
const SILO_RADIAL_SEGMENTS = 48; // 0.79 m facets on the 12 m drum (was 24 at HEAD)

/**
 * Bin wall: sheet courses, lap seams and stiffener hoops.
 *
 * The wall is built from SHEET COURSES, not from fine corrugation. Real bin
 * corrugation has a ~100 mm pitch; at the 60-100 m these silos are actually
 * viewed from that is under a pixel and averages straight back to a smooth
 * cylinder. A 1.08 m sheet course is ~13 px at the same distance, and it is the
 * feature the eye uses to read a bin's scale, because it already knows how tall
 * a steel sheet is. That works out at 31 courses on the 35 m silo and 26 on the
 * 30 m one.
 *
 * Three radii, and the envelope is the largest of them:
 *   `radius`                  stiffener hoops, base skirt, eave ring
 *   `radius` - 0.14           the sheet face - hoops stand 140 mm proud of it
 *   `radius` - 0.17           the lap groove at each course boundary
 * Insetting the wall instead of standing the hoops proud of it is what keeps
 * max radius exactly `radius`. It also lifts the `CurvedText` brand mark, which
 * is placed at exactly `radius`, off a wall it used to be coplanar with.
 *
 * Every fourth course is a stiffener hoop - except where one would land on the
 * brand mark at 0.6 * height. That run is left as clear sheet on purpose, the
 * way a real bin's painted mark is.
 *
 * This replaces twelve meshes per silo, not one. The eleven `TorusGeometry`
 * "corrugation rings" went with it: three.js lays a torus in the XY plane and
 * they carried no rotation, so they stood INSIDE the drum as vertical hoops and
 * all that ever escaped the wall was a thin lens at +/-X. The preview harness
 * counts its own lathe rebuild of the drum at 192 -> 6,000 verts; in three.js
 * the real figures are 292 for `CylinderGeometry(radius, radius, height, 48)`
 * and 6,125 for this lathe on the 35 m silo (5,194 on the 30 m one), against
 * 11 x 225 = 2,475 verts of broken torus deleted alongside.
 *
 * Two silos exist and neither carries pointer handlers - the first-person
 * controller collides against analytic boxes, not scene raycasts - so this
 * needs no picking proxy the way `raycastSiloShell` does in CompactMachines.
 * The geometry is cached per (radius, height) at module level so a re-render
 * never rebuilds it.
 *
 * A leaner 1.6 m course variant was built and previewed too (spec entry
 * `grain_silo_shell_lean`, 1,824 verts cheaper) and rejected: it reads as an
 * oil drum, and no rolled steel sheet is 1.6 m tall.
 */
function createGrainSiloShellGeometry(radius: number, height: number): THREE.LatheGeometry {
  const face = radius - SILO_SHEET_INSET;
  const seam = radius - SILO_SEAM_INSET;
  const wallFrom = SILO_BASE_SKIRT + 0.07;
  const wallTo = height - SILO_EAVE_RING;
  const courses = Math.max(6, Math.round((wallTo - wallFrom) / SILO_COURSE_TARGET));
  const course = (wallTo - wallFrom) / courses;
  const brandFrom = 0.52 * height;
  const brandTo = 0.7 * height;

  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(radius, 0), // base skirt - envelope max radius
    new THREE.Vector2(radius, SILO_BASE_SKIRT),
    new THREE.Vector2(face, wallFrom),
  ];
  for (let i = 0; i < courses; i += 1) {
    const y = wallFrom + i * course;
    const hoop = i % 4 === 3 && (y + 0.74 * course < brandFrom || y + 0.3 * course > brandTo);
    if (hoop) {
      profile.push(
        new THREE.Vector2(face, y + 0.05 * course),
        new THREE.Vector2(face, y + 0.24 * course),
        new THREE.Vector2(radius, y + 0.3 * course), // hoop, 140 mm proud
        new THREE.Vector2(radius, y + 0.74 * course),
        new THREE.Vector2(face, y + 0.8 * course),
        new THREE.Vector2(face, y + 0.92 * course),
        new THREE.Vector2(seam, y + course) // lap groove
      );
    } else {
      profile.push(
        new THREE.Vector2(face, y + 0.05 * course),
        new THREE.Vector2(face, y + 0.92 * course),
        new THREE.Vector2(seam, y + course) // lap groove
      );
    }
  }
  profile.push(
    new THREE.Vector2(face, wallTo + 0.1),
    new THREE.Vector2(radius, wallTo + 0.2), // eave ring
    new THREE.Vector2(radius, height),
    new THREE.Vector2(0, height)
  );
  // The drum mesh sits at [0, height / 2, 0], so the lathe has to be centred.
  for (const point of profile) point.y -= height / 2;

  return new THREE.LatheGeometry(profile, SILO_RADIAL_SEGMENTS);
}

/**
 * Bin roof: rolled eave, drip lip, 24 radial panel seams, peak collar.
 *
 * Radial seams are what a bin roof actually shows, because it is built from
 * overlapping wedge panels - and unlike the 4.7 m machine-bank roof, where
 * ribs were previewed and rejected as indistinguishable at viewing distance,
 * this roof is 12.6 m across and the orbit camera looks DOWN on it. The seams
 * are its main contribution to the scene from the default view.
 *
 * `LatheGeometry` cannot modulate radius by angle, so this is a hand-built
 * surface: `THREE.LatheGeometry`'s exact vertex layout, winding and UV
 * convention with `rib` folded into the radius. The modulation is faded out
 * with a sine at both ends of the slope so the eave rim and the peak collar
 * stay perfectly circular - which is what holds the envelope at radius + 0.3
 * and lets the fill cap's flange land flush on the peak.
 *
 * The seam column is wrapped rather than duplicated so `computeVertexNormals`
 * does not split normals at phi = 0 and draw a bright line up one panel.
 *
 * The preview harness counts 192 -> 1,152 verts against the cone; in three.js
 * the real figures are 195 for `ConeGeometry(radius + 0.3, radius * 0.8, 48)`
 * and 1,152 here (2,112 triangles against the cone's 96), once per silo.
 */
function createGrainSiloRoofGeometry(radius: number): THREE.BufferGeometry {
  const SEGMENTS = 96; // two per drum facet, so the eave never reads polygonal
  const RIBS = 24; // 1.65 m panels on the 12.6 m roof
  const RIB_DEPTH = 0.16;

  const outer = radius + 0.3; // eave rim - envelope max radius
  const half = radius * 0.4; // half the cone height - envelope max y
  // (radius fraction of `outer`, y fraction of `half`)
  const shape: Array<[number, number]> = [
    [0.0, -1.0],
    [1.0, -1.0], // eave rim
    [0.99, -0.925], // rolled drip lip, curls up and in
    [0.952, -0.875], // fascia returns onto the slope
    [0.667, -0.333],
    [0.317, 0.354],
    [0.162, 0.658], // knuckle: the pitch breaks into the peak collar
    [0.095, 0.742],
    [0.089, 0.812], // collar shoulder
    [0.089, 0.958],
    [0.07, 1.0], // collar top chamfer
    [0.0, 1.0],
  ];
  const points = shape.map(([r, y]) => new THREE.Vector2(outer * r, half * y));
  const ribFrom = -0.925 * half; // drip lip: seams start above it
  const ribTo = 0.658 * half; // knuckle: seams stop below the collar

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const rows = points.length;
  for (let i = 0; i < SEGMENTS; i += 1) {
    const phi = (i / SEGMENTS) * Math.PI * 2;
    const rib = (1 - Math.cos(RIBS * phi)) / 2;
    const sin = Math.sin(phi);
    const cos = Math.cos(phi);
    for (let j = 0; j < rows; j += 1) {
      const span = Math.min(Math.max((points[j].y - ribFrom) / (ribTo - ribFrom), 0), 1);
      const fade = Math.sin(Math.PI * span);
      const r = Math.max(points[j].x - RIB_DEPTH * rib * fade, 0);
      positions.push(r * sin, points[j].y, r * cos);
      uvs.push(i / SEGMENTS, j / (rows - 1));
    }
  }
  for (let i = 0; i < SEGMENTS; i += 1) {
    const base = i * rows;
    const next = ((i + 1) % SEGMENTS) * rows;
    for (let j = 0; j < rows - 1; j += 1) {
      indices.push(base + j, next + j, base + j + 1);
      indices.push(next + j + 1, base + j + 1, next + j);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Roof fill cap: base flange, collar, overhanging rolled lid, lift-eye bead.
 *
 * `CylinderGeometry(0.8, 1, 1.5, 24)` was a plain tapered drum sitting on the
 * roof apex - the one object on the silo with clear sky behind it on every
 * side, and the least shaped. A real bin's fill cap is a collar with a lid
 * that overhangs it, and the overhang is what reads: it puts a shadow line
 * right where the silhouette narrows.
 *
 * Authored at world size rather than as a unit envelope, because the component
 * gives both silos the same 2 m cap - so this is one shared geometry, and it
 * keeps the replaced envelope exactly (max radius 1.0, y in [-0.75, 0.75]).
 * 24 segments, unchanged: the part is 2 m across and 39 m up.
 */
function createGrainSiloFillCapGeometry(): THREE.LatheGeometry {
  const profile = [
    new THREE.Vector2(0.0, -0.75),
    new THREE.Vector2(1.0, -0.75), // base flange rim - envelope max radius
    new THREE.Vector2(1.0, -0.66), // flange edge
    new THREE.Vector2(0.8, -0.6), // step in to the collar
    new THREE.Vector2(0.75, -0.52), // collar shoulder
    new THREE.Vector2(0.75, 0.16), // collar
    new THREE.Vector2(0.79, 0.2), // lid underside
    new THREE.Vector2(0.95, 0.26), // lid skirt overhangs the collar
    new THREE.Vector2(0.94, 0.36), // rolled rim
    new THREE.Vector2(0.86, 0.44), // rim rolls back onto the lid
    new THREE.Vector2(0.58, 0.6), // lid dome
    new THREE.Vector2(0.28, 0.7),
    new THREE.Vector2(0.12, 0.715), // neck under the lift-eye boss
    // A lathe cannot make a discrete lug, so this is the ring bead the eye
    // bolt would be welded into - a bright rim on the apex, not an ear.
    new THREE.Vector2(0.17, 0.735),
    new THREE.Vector2(0.09, 0.75), // envelope max y
    new THREE.Vector2(0.0, 0.75),
  ];
  return new THREE.LatheGeometry(profile, 24);
}

const GRAIN_SILO_FILL_CAP = createGrainSiloFillCapGeometry();

/**
 * Both silos are authored from `radius`/`height` props rather than from a unit
 * envelope, so the shell and roof cannot be one shared geometry the way the
 * cap is - a non-uniform scale would stretch the sheet courses differently on
 * each silo. Two entries land in each cache instead, built once.
 */
const grainSiloShells = new Map<string, THREE.LatheGeometry>();
const grainSiloRoofs = new Map<number, THREE.BufferGeometry>();

const getGrainSiloShell = (radius: number, height: number): THREE.LatheGeometry => {
  const key = `${radius}x${height}`;
  let geometry = grainSiloShells.get(key);
  if (!geometry) {
    geometry = createGrainSiloShellGeometry(radius, height);
    grainSiloShells.set(key, geometry);
  }
  return geometry;
};

const getGrainSiloRoof = (radius: number): THREE.BufferGeometry => {
  let geometry = grainSiloRoofs.get(radius);
  if (!geometry) {
    geometry = createGrainSiloRoofGeometry(radius);
    grainSiloRoofs.set(radius, geometry);
  }
  return geometry;
};

export const GrainSilo: React.FC<{
  position: [number, number, number];
  radius?: number;
  height?: number;
  color?: string;
}> = ({ position, radius = 5, height = 30, color = '#94a3b8' }) => (
  <group position={position}>
    <GeneratedBoundary
      enabled={
        (radius === 6 && height === 35 && color === '#94a3b8') ||
        (radius === 5 && height === 30 && color === '#a3b1c6')
      }
      fallback={
        <>
          {/* Bin wall - sheet courses, lap seams and stiffener hoops, cut into one
        lathe by `createGrainSiloShellGeometry`. This mesh also carries the
        eleven separate `TorusGeometry` "corrugation rings" that used to stand
        vertically INSIDE the drum: the hoops are part of the profile now, so
        they are actually around the wall, and eleven meshes per silo are gone
        with them. */}
          <mesh
            geometry={getGrainSiloShell(radius, height)}
            position={[0, height / 2, 0]}
            castShadow
            receiveShadow
          >
            {/* PAINTED steel, so dielectric. These metalness values are tuned
          against the sky-derived PMREM on `scene.environment`
          (environmentIntensity 0.30); if that probe is removed or its
          intensity changes materially, revisit them together. Bare hardware
          (ladder, cage, vents) deliberately keeps its high metalness so the
          fitting/volume contrast reads. */}
            <meshStandardMaterial color={color} roughness={0.66} metalness={0.15} />
          </mesh>
          {/* Bin roof - rolled eave, drip lip and 24 radial panel seams. The 12.6 m
        eave keeps exactly the cone's radius + 0.3 overhang. */}
          <mesh
            geometry={getGrainSiloRoof(radius)}
            position={[0, height + radius * 0.4, 0]}
            castShadow
          >
            <meshStandardMaterial color="#475569" roughness={0.58} metalness={0.2} />
          </mesh>
        </>
      }
    >
      <GeneratedModel
        asset={radius === 6 ? 'grainSiloLargeShell' : 'grainSiloSmallShell'}
        receiveShadow={true}
      />
    </GeneratedBoundary>
    {/* Fill cap - collar with an overhanging rolled lid. One shared geometry:
        the component gives both silos the same 2 m cap. */}
    <mesh geometry={GRAIN_SILO_FILL_CAP} position={[0, height + radius * 0.8, 0]} castShadow>
      <meshStandardMaterial color="#374151" roughness={0.4} metalness={0.6} />
    </mesh>
    {/* Access ladder */}
    <group position={[radius - 0.1, 0, 0]}>
      {/* Rails */}
      <mesh position={[-0.15, height / 2, 0]} castShadow>
        <boxGeometry args={[0.08, height, 0.08]} />
        <meshStandardMaterial color="#fbbf24" roughness={0.4} metalness={0.5} />
      </mesh>
      <mesh position={[0.15, height / 2, 0]} castShadow>
        <boxGeometry args={[0.08, height, 0.08]} />
        <meshStandardMaterial color="#fbbf24" roughness={0.4} metalness={0.5} />
      </mesh>
      {/* Rungs */}
      {Array.from({ length: Math.floor(height / 0.5) }).map((_, i) => (
        <mesh key={`rung-${i}`} position={[0, 0.5 + i * 0.5, 0]} castShadow>
          <boxGeometry args={[0.35, 0.04, 0.04]} />
          <meshStandardMaterial color="#fbbf24" roughness={0.4} metalness={0.5} />
        </mesh>
      ))}
      {/* Safety cage */}
      <mesh position={[0.3, height / 2 + 5, 0]}>
        <cylinderGeometry args={[0.5, 0.5, height - 10, 8, 1, true]} />
        <meshStandardMaterial
          color="#fbbf24"
          roughness={0.4}
          metalness={0.5}
          wireframe
          transparent
          opacity={0.8}
        />
      </mesh>
    </group>
    {/* Foundation ring. A shaped batter was rendered and rejected: this low,
        grazing-angle part reads as one concrete mass, so the original 24-sided
        frustum is the more disciplined geometry. */}
    <mesh position={[0, 0.3, 0]} castShadow receiveShadow>
      <cylinderGeometry args={[radius + 0.5, radius + 0.8, 0.6, 24]} />
      <meshStandardMaterial color="#6b7280" roughness={0.9} />
    </mesh>
    {/* Contact darkening at the terrain datum. The opaque foundation ring
        (outer radius +0.8) writes depth first and rejects the middle of the
        blob, so what survives is the soft annulus spreading out from the
        plinth - which is what a ground shadow actually looks like. Putting the
        blob on TOP of the ring instead would leave its outer rim floating
        0.55 above the ground. */}
    <GroundBlob position={[0, 0]} scale={radius * 3.1} />
    {/* Company marking on silo - curved to wrap around cylinder */}
    <BusinessBrandMark
      brand="mill"
      name="silo-millos-brand"
      width={6}
      height={2}
      surfaceRadius={radius + 0.1}
      position={[0, height * 0.6, 0]}
      backlit={false}
    />
  </group>
);

// Open braced elevator: the two bucket legs stay visible through the steelwork.
// Working if all four supports meet the foundation and the gallery still joins
// the head at its authored endpoint, with no solid facade masking the legs.
const ELEVATOR_STEEL = new THREE.MeshStandardMaterial({
  color: '#869795',
  roughness: 0.52,
  metalness: 1,
});
const ELEVATOR_FOUNDATION = new THREE.MeshStandardMaterial({ color: '#92968e', roughness: 0.92 });
const ELEVATOR_HEAD = new THREE.MeshStandardMaterial({
  color: '#32666a',
  roughness: 0.64,
  metalness: 0,
});

type ElevatorFitting = {
  position: [number, number, number];
  rotation?: [number, number, number];
};

// Group only exact authored dimensions. Instance scale stays one, retaining the
// metre-sized UVs, generated atlas and analytic finish used by each old box.
export const GRAIN_ELEVATOR_FITTING_GROUPS = (() => {
  const beams: {
    position: [number, number, number];
    size: [number, number, number];
    rotation?: [number, number, number];
  }[] = [];
  for (const x of [-3.5, 3.5]) {
    for (const z of [-2.5, 2.5]) {
      beams.push({ position: [x, 22.5, z], size: [0.55, 44, 0.55] });
    }
  }
  for (let bay = 0; bay < 7; bay++) {
    const y = 4 + bay * 6;
    for (const z of [-2.5, 2.5]) {
      beams.push({ position: [0, y, z], size: [7.5, 0.35, 0.35] });
      beams.push({
        position: [0, y + 3, z],
        size: [Math.hypot(7, 6), 0.18, 0.18],
        rotation: [0, 0, (bay % 2 ? -1 : 1) * Math.atan2(6, 7)],
      });
    }
    for (const x of [-3.5, 3.5]) {
      beams.push({ position: [x, y, 0], size: [0.35, 0.35, 5.5] });
      beams.push({
        position: [x, y + 3, 0],
        size: [0.18, 0.18, Math.hypot(5, 6)],
        rotation: [(bay % 2 ? -1 : 1) * Math.atan2(6, 5), 0, 0],
      });
    }
  }
  const groups = new Map<string, { size: [number, number, number]; fittings: ElevatorFitting[] }>();
  for (const { size, ...fitting } of beams) {
    const key = size.join(',');
    if (!groups.has(key)) groups.set(key, { size, fittings: [] });
    groups.get(key)!.fittings.push(fitting);
  }
  return [...groups.values()];
})();

export const GRAIN_ELEVATOR_HEAD_SLATS: ElevatorFitting[] = Array.from(
  { length: 15 },
  (_, index) => ({ position: [-4.25 + index * 0.607, 46.5, 3.55] })
);
const ELEVATOR_SLAT_SIZE: [number, number, number] = [0.055, 6.9, 0.1];

export function getElevatorFittingMatrix(fitting: ElevatorFitting) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(...fitting.position),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...(fitting.rotation ?? [0, 0, 0]))),
    new THREE.Vector3(1, 1, 1)
  );
}

/** Rigid elevator fittings share draws, with their original geometry and finish.
 * Working if all 75 beams/slats keep unit-scale transforms and leg/head shadows,
 * while the five steel sizes and head slats submit six instanced draws.
 */
function ElevatorFittingInstances({
  size,
  fittings,
  material,
  receiveShadow = true,
}: {
  size: [number, number, number];
  fittings: ElevatorFitting[];
  material: THREE.MeshStandardMaterial;
  receiveShadow?: boolean;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => new THREE.BoxGeometry(...size), [size]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    fittings.forEach((fitting, index) =>
      mesh.setMatrixAt(index, getElevatorFittingMatrix(fitting))
    );
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
  }, [fittings]);
  return (
    <instancedMesh
      name="grain-elevator-fixed-fittings"
      ref={ref}
      args={[geometry, material, fittings.length]}
      castShadow
      receiveShadow={receiveShadow}
    >
      <GeneratedBoundary fallback={null}>
        <GeneratedGeometrySurface
          asset="factorySteelUnit"
          original={geometry}
          meshRef={ref}
          fitEnvelope
          finishStaticSource
        />
      </GeneratedBoundary>
    </instancedMesh>
  );
}

export const GrainElevator: React.FC<{
  position: [number, number, number];
}> = ({ position }) => {
  return (
    <group position={position} name="open-grain-elevator">
      {GRAIN_ELEVATOR_FITTING_GROUPS.map(({ size, fittings }) => (
        <ElevatorFittingInstances
          key={size.join(',')}
          size={size}
          fittings={fittings}
          material={ELEVATOR_STEEL}
        />
      ))}
      {[-1.2, 1.2].map((x) => (
        <GeneratedBoxSurface
          key={x}
          asset="bridgeHousingUnit"
          position={[x, 22.5, 0]}
          size={[1.35, 44, 1.35]}
          material={ELEVATOR_STEEL}
          castShadow
          receiveShadow
        />
      ))}
      <GeneratedBoxSurface
        asset="bridgeHousingUnit"
        position={[0, 46.5, 0]}
        size={[9, 7, 7]}
        material={ELEVATOR_HEAD}
        castShadow
        receiveShadow
      />
      <ElevatorFittingInstances
        size={ELEVATOR_SLAT_SIZE}
        fittings={GRAIN_ELEVATOR_HEAD_SLATS}
        material={ELEVATOR_HEAD}
        receiveShadow={false}
      />
      <GeneratedBoxSurface
        asset="factorySteelUnit"
        position={[0, 50.2, 0]}
        size={[9.8, 0.4, 7.8]}
        material={ELEVATOR_STEEL}
        castShadow
        receiveShadow
      />
      <GeneratedBoxSurface
        asset="factoryConcreteUnit"
        position={[0, 0.5, 0]}
        size={[11, 1, 9]}
        material={ELEVATOR_FOUNDATION}
        castShadow
        receiveShadow
      />
      {/* Contact darkening round the plinth, as the silos and tanks have: the
          opaque foundation rejects the blob's middle, leaving the soft annulus
          on the yard. Without it the 1 m plinth read as lifted. Sized so the
          plinth's faces sit at ~0.55 of the blob radius, where the gradient
          is still ~0.18 dark; the silos' 3.1R put this 11 x 9 m block's
          faces in the falloff and the near edge barely darkened (measured
          2% in yard). */}
      <GroundBlob position={[0, 0]} scale={20} scaleZ={17} />
      <GeneratedBoxSurface
        asset="bridgeHousingUnit"
        position={[0, 2.1, 0]}
        size={[5.5, 3.2, 3.5]}
        material={ELEVATOR_HEAD}
        castShadow
        receiveShadow
      />
      <BusinessBrandMark
        brand="mill"
        name="elevator-millos-brand"
        width={4.5}
        height={1.1}
        position={[0, 47.1, 3.63]}
        backlit={false}
      />
    </group>
  );
};

// Connecting conveyor bridge between structures
export const ConveyorBridge: React.FC<{
  start: [number, number, number];
  end: [number, number, number];
}> = ({ start, end }) => {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const dz = end[2] - start[2];
  const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const orientation = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(dx, dy, dz).normalize()
  );

  const bays = Math.max(1, Math.ceil(length / 5));
  const bayLength = length / bays;
  const braceLength = Math.hypot(bayLength, 0.8);

  return (
    <group
      name="bulk-conveyor-gallery"
      position={[(start[0] + end[0]) / 2, (start[1] + end[1]) / 2, (start[2] + end[2]) / 2]}
      quaternion={orientation}
    >
      {/* The grain path stays enclosed. Side walkways and their braced support
          remain open, rather than stretching one solid box across the skyline. */}
      <GeneratedBoxSurface
        name="gallery-enclosed-conveyor"
        asset="bridgeHousingUnit"
        size={[1, 0.45, length]}
        position={[0, -0.15, 0]}
        material={BRIDGE_HOUSING_MATERIAL}
        castShadow
        receiveShadow
      />
      <GeneratedBoxSurface
        name="gallery-walkway"
        asset="bridgeSupportUnit"
        size={[2.4, 0.12, length]}
        position={[0, -0.5, 0]}
        material={BRIDGE_SUPPORT_MATERIAL}
        castShadow
        receiveShadow
      />
      {[-1, 1].map((side) => (
        <group key={side}>
          {[0.76, 0.16, -1.34].map((y) => (
            <mesh
              key={y}
              name="gallery-longitudinal-rail"
              position={[side * 1.14, y, 0]}
              castShadow
            >
              <boxGeometry args={[0.08, 0.08, length]} />
              <primitive object={BRIDGE_SUPPORT_MATERIAL} attach="material" />
            </mesh>
          ))}
          {Array.from({ length: bays + 1 }, (_, i) => (
            <mesh
              key={`post-${i}`}
              name="gallery-guardrail-post"
              position={[side * 1.14, 0.16, -length / 2 + i * bayLength]}
              castShadow
            >
              <boxGeometry args={[0.08, 1.2, 0.08]} />
              <primitive object={BRIDGE_SUPPORT_MATERIAL} attach="material" />
            </mesh>
          ))}
          {Array.from({ length: bays }, (_, i) => (
            <mesh
              key={`brace-${i}`}
              name="gallery-truss-brace"
              position={[side * 1.14, -0.94, -length / 2 + (i + 0.5) * bayLength]}
              rotation={[(i % 2 ? -1 : 1) * Math.atan2(0.8, bayLength), 0, 0]}
              castShadow
            >
              <boxGeometry args={[0.1, 0.1, braceLength]} />
              <primitive object={BRIDGE_SUPPORT_MATERIAL} attach="material" />
            </mesh>
          ))}
        </group>
      ))}
      {Array.from({ length: bays + 1 }, (_, i) => (
        <mesh
          key={`cross-${i}`}
          name="gallery-cross-member"
          position={[0, -0.64, -length / 2 + i * bayLength]}
          castShadow
        >
          {/* 2 cm short of each walkway side plane, which its ends touched. */}
          <boxGeometry args={[2.36, 0.16, 0.14]} />
          <primitive object={BRIDGE_SUPPORT_MATERIAL} attach="material" />
        </mesh>
      ))}
    </group>
  );
};

/**
 * The two yard canopies over the dock approaches. Exported so the rain field
 * can keep the ground under them dry (`Precipitation.tsx` RAIN_SHELTERS).
 */
export const LOADING_DOCK_CANOPIES = [
  {
    position: [0, 0, SHIPPING_DOCK_Z + DOCK_CANOPY.u],
    width: DOCK_CANOPY.width,
    depth: DOCK_CANOPY.depth,
    rotation: 0,
  },
  {
    position: [0, 0, -(SHIPPING_DOCK_Z + DOCK_CANOPY.u)],
    width: DOCK_CANOPY.width,
    depth: DOCK_CANOPY.depth,
    rotation: Math.PI,
  },
] as const satisfies readonly {
  position: readonly [number, number, number];
  width: number;
  depth: number;
  rotation: number;
}[];

// Loading dock canopy for trucks
export const LoadingDockCanopy: React.FC<{
  position: [number, number, number];
  width?: number;
  depth?: number;
  rotation?: number;
}> = ({ position, width = 15, depth = 8, rotation = 0 }) => (
  <group position={position} rotation={[0, rotation, 0]}>
    <GeneratedBoundary
      enabled={width === 20 && depth === 5}
      fallback={
        <>
          {/* Canopy roof */}
          <mesh position={[0, 6, 0]} castShadow receiveShadow>
            <boxGeometry args={[width, 0.2, depth]} />
            <meshStandardMaterial color="#374151" roughness={0.5} metalness={0.5} />
          </mesh>
          {/* Corrugated roof panels */}
          {Array.from({ length: Math.floor(depth / 2) }).map((_, i) => (
            <mesh key={`panel-${i}`} position={[0, 6.15, -depth / 2 + 1 + i * 2]} castShadow>
              <boxGeometry args={[width - 0.2, 0.1, 0.5]} />
              <meshStandardMaterial color="#64748b" roughness={0.5} metalness={0.5} />
            </mesh>
          ))}
          {/* Support columns */}
          {[
            [-width / 2 + 1, depth / 2 - 1],
            [width / 2 - 1, depth / 2 - 1],
            [-width / 2 + 1, -depth / 2 + 1],
            [width / 2 - 1, -depth / 2 + 1],
          ].map(([x, z], i) => (
            <mesh key={`col-${i}`} position={[x, 3, z]} castShadow>
              <cylinderGeometry args={[0.2, 0.25, 6, 8]} />
              <meshStandardMaterial color="#475569" roughness={0.5} metalness={0.5} />
            </mesh>
          ))}
          {/* Lighting fixtures */}
          {[-width / 3, 0, width / 3].map((x, i) => (
            <group key={`light-${i}`} position={[x, 5.7, 0]}>
              <mesh castShadow>
                <boxGeometry args={[0.8, 0.2, 0.4]} />
                <meshStandardMaterial color="#1f2937" roughness={0.5} metalness={0.4} />
              </mesh>
              <mesh position={[0, -0.1, 0]} material={EXTERIOR_LAMP_LENS_MATERIAL}>
                <boxGeometry args={[0.6, 0.08, 0.3]} />
              </mesh>
            </group>
          ))}
          {/* Gutter */}
          <mesh position={[0, 5.8, depth / 2]} castShadow>
            <boxGeometry args={[width + 0.5, 0.3, 0.4]} />
            <meshStandardMaterial color="#64748b" roughness={0.6} metalness={0.5} />
          </mesh>
        </>
      }
    >
      <group position={[0, 0, DOCK_CANOPY.modelOffsetU]}>
        <GeneratedModel asset="dockCanopyStructure" />
      </group>
      {[-width / 3, 0, width / 3].map((x, i) => (
        <mesh key={`light-face-${i}`} position={[x, 5.6, 0]} material={EXTERIOR_LAMP_LENS_MATERIAL}>
          <boxGeometry args={[0.6, 0.08, 0.3]} />
        </mesh>
      ))}
    </GeneratedBoundary>
  </group>
);

/**
 * 2:1 semi-elliptical pressure-vessel head, the commonest head on a horizontal
 * storage tank: a half ellipse whose depth is a quarter of the diameter.
 *
 * Both tank families on this site were drawn by GLB shells with dished heads
 * whose head-to-shell weld groove sat 0.5 R inboard of the head, on the shell,
 * where it read as a paint band; with nothing marking where the head began,
 * the ends read as the rounded ends of a pill (tank-farm review). The vessel
 * is now one lathe: a true 2:1 ellipse, a short straight flange, and a proud
 * weld bead at the head-to-shell seam, so the end of the barrel is a line.
 */
export const VESSEL_HEAD_DEPTH = 0.5;
/** Straight flange between the head's tangent line and the seam, x radius. */
export const VESSEL_FLANGE = 0.04;
/** Head-to-shell weld bead: width and height proud of the shell, x radius. */
export const VESSEL_BEAD = { width: 0.035, height: 0.012 } as const;
const VESSEL_HEAD_STEPS = 12;

/**
 * 24 earned on its own terms, not inherited: the largest barrel is 6 m across
 * and lies at eye height, so 24 is a 0.78 m chord, and the knuckle needs that
 * much radial resolution or the shoulder shades as a hexagon rather than a
 * curve. State the baseline plainly - the last committed barrel was 16 and its
 * end caps 12, so this is not "unchanged"; 24 is kept because of the chord.
 *
 * 24 is also a 15 degree step, the same grid as the saddle cradles below
 * (12 segments over a half turn), which is why those are 12 and should stay 12.
 * The propane warning band takes 24 for the same reason and must not go below
 * 20: it is only 0.02 m proud, so at 12 its flats fall 0.03 m inside a 24-gon
 * shell's vertices and the stripe gets swallowed.
 *
 * 48, not 24, since final-med-12: the chord was right for the shading, but a
 * head seen END-ON is all silhouette, and a 24-gon's flats sit 23 mm inside
 * the 3 m circle - the polygon read on the right tank's head from the
 * tank-farm camera. 48 is 6.5 mm, under a pixel there, and still a multiple of
 * the 15 degree grid the saddles and the warning band share.
 */
const VESSEL_SEGMENTS = 48;
/**
 * The lathe profile, pole to pole along +y, as (radius, y). The envelope's
 * axial extent is unchanged: +-(length / 2 + radius), so saddles, ladders,
 * bands and hardware keep their seats; the weld bead alone stands proud of
 * `radius`, by 1.2% of it.
 */
/** Axial distance of each head-to-shell seam from the vessel's centre. */
export function vesselSeamOffset(radius: number, length: number): number {
  return length / 2 + radius - VESSEL_HEAD_DEPTH * radius - VESSEL_FLANGE * radius;
}

export function vesselProfile(radius: number, length: number): THREE.Vector2[] {
  const half = length / 2 + radius;
  const depth = VESSEL_HEAD_DEPTH * radius;
  const seam = vesselSeamOffset(radius, length);
  const bead = VESSEL_BEAD.width * radius;
  const proud = radius * (1 + VESSEL_BEAD.height);
  const points: THREE.Vector2[] = [];
  // Bottom head, pole first: the profile runs strictly bottom-to-top so
  // LatheGeometry's normals face outward.
  for (let i = 0; i <= VESSEL_HEAD_STEPS; i += 1) {
    const t = (i / VESSEL_HEAD_STEPS) * (Math.PI / 2);
    points.push(new THREE.Vector2(radius * Math.sin(t), -half + depth * (1 - Math.cos(t))));
  }
  const beadAt = (y: number) => {
    points.push(new THREE.Vector2(radius, y - bead / 2));
    points.push(new THREE.Vector2(proud, y - bead / 4));
    points.push(new THREE.Vector2(proud, y + bead / 4));
    points.push(new THREE.Vector2(radius, y + bead / 2));
  };
  beadAt(-seam);
  beadAt(seam);
  for (let i = VESSEL_HEAD_STEPS; i >= 0; i -= 1) {
    const t = (i / VESSEL_HEAD_STEPS) * (Math.PI / 2);
    points.push(new THREE.Vector2(radius * Math.sin(t), half - depth * (1 - Math.cos(t))));
  }
  return points;
}

function createVesselGeometry(radius: number, length: number): THREE.LatheGeometry {
  const profile = vesselProfile(radius, length);
  // v by arc length, so the shell maps are laid out in metres (vesselShell.ts).
  return vesselShellUvs(new THREE.LatheGeometry(profile, VESSEL_SEGMENTS), profile);
}

/**
 * Shared vessel geometry, keyed by size.
 *
 * Both tank components take their dimensions as props, so the geometry cannot
 * be a single module constant - but there are only four distinct sizes on the
 * whole site (the two 3 x 10 storage tanks share one). Caching collapses what
 * was fifteen inline `<cylinderGeometry>`/`<sphereGeometry>` instances across
 * five tanks into four geometries, and folds each tank's three meshes into one.
 * Neither tank carries pointer handlers, so no picking proxy is needed.
 */
const VESSEL_GEOMETRY_CACHE = new Map<string, THREE.LatheGeometry>();
const VESSEL_WARNING_BAND_CACHE = new Map<number, THREE.LatheGeometry>();

function vesselGeometry(radius: number, length: number): THREE.LatheGeometry {
  const key = `${radius}x${length}`;
  let geometry = VESSEL_GEOMETRY_CACHE.get(key);
  if (!geometry) {
    geometry = createVesselGeometry(radius, length);
    VESSEL_GEOMETRY_CACHE.set(key, geometry);
  }
  return geometry;
}

const VESSEL_SADDLE_CACHE = new Map<number, THREE.BufferGeometry>();
function vesselSaddleGeometry(radius: number): THREE.BufferGeometry {
  let geometry = VESSEL_SADDLE_CACHE.get(radius);
  if (!geometry) {
    geometry = createVesselSaddleGeometry(radius);
    VESSEL_SADDLE_CACHE.set(radius, geometry);
  }
  return geometry;
}

/**
 * The seam band over each weld bead: a 0.07 R strip of bare, darker steel,
 * 1.8% proud of the shell. The bead alone is shell-white and 1.2% proud, and
 * the dressing-r2 tank-farm frame showed it inert - same paint, no line. The
 * band is what makes the head's start read from the yard. 0.045 R and 1.4%
 * proud since final4: at 0.07 R and 0.8 shade it sat beside the shell map's
 * own seam weld and the two read as a doubled, near-black ring (med-12).
 */
export const VESSEL_SEAM_BAND = { width: 0.045, height: 0.014 } as const;
/**
 * The band is painted with the shell, a shade darker where the weld stands
 * proud. It was bare steel (#7c868a, metalness 0.35): with no sun to reflect
 * at 18:30 that went black and drew a hard ink rim round every head
 * (final3-med-1830 tank-farm). 0.88 since final4, near the shell map's weld
 * shade: one line in the shell's own paint, not an ink rim.
 */
export const VESSEL_SEAM_SHADE = 0.88;
const VESSEL_SEAM_MATERIALS = new Map<string, THREE.MeshStandardMaterial>();
export function vesselSeamMaterial(color: string): THREE.MeshStandardMaterial {
  let material = VESSEL_SEAM_MATERIALS.get(color);
  if (!material) {
    material = applyWorldSurface(
      pinSurfaceProfile(
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(color).multiplyScalar(VESSEL_SEAM_SHADE),
          roughness: 0.62,
          metalness: 0.05,
          envMapIntensity: 0.72,
        }),
        'vessel'
      ),
      'vessel'
    );
    VESSEL_SEAM_MATERIALS.set(color, material);
  }
  return material;
}
const VESSEL_SEAM_CACHE = new Map<number, THREE.LatheGeometry>();
function vesselSeamBand(radius: number): THREE.LatheGeometry {
  let geometry = VESSEL_SEAM_CACHE.get(radius);
  if (!geometry) {
    const w = (VESSEL_SEAM_BAND.width * radius) / 2;
    const outer = radius * (1 + VESSEL_SEAM_BAND.height);
    geometry = new THREE.LatheGeometry(
      [
        new THREE.Vector2(radius * 0.995, -w),
        new THREE.Vector2(outer, -w * 0.7),
        new THREE.Vector2(outer, w * 0.7),
        new THREE.Vector2(radius * 0.995, w),
      ],
      VESSEL_SEGMENTS
    );
    VESSEL_SEAM_CACHE.set(radius, geometry);
  }
  return geometry;
}

/** Both seam bands of a vessel lathe, in the lathe's own frame (axis +y). */
const VesselSeams: React.FC<{ radius: number; length: number; color: string }> = ({
  radius,
  length,
  color,
}) => (
  <>
    {[-1, 1].map((side) => (
      <mesh
        key={side}
        geometry={vesselSeamBand(radius)}
        material={vesselSeamMaterial(color)}
        position={[0, side * vesselSeamOffset(radius, length), 0]}
        receiveShadow
      />
    ))}
  </>
);

/**
 * Vessel paint, one shared material per colour: two-pack on steel, satin
 * rather than gloss. Roughness 0.4 so one clean highlight runs along the
 * shell, and the PINNED `vessel` world-surface finish (a faint long-period
 * drift and nothing else): `painted`'s meso, splash grime and crown dust read
 * as cotton on a white cylinder (final-med-12 tank-farm), and the static
 * batcher re-finishes the merged clone from the source's pin, where it would
 * otherwise choose `painted` from the roughness.
 */
const VESSEL_SHELL_MATERIALS = new Map<string, THREE.MeshStandardMaterial>();
export function vesselShellMaterial(color: string): THREE.MeshStandardMaterial {
  let material = VESSEL_SHELL_MATERIALS.get(color);
  if (!material) {
    material = applyWorldSurface(
      pinSurfaceProfile(
        new THREE.MeshStandardMaterial({
          color,
          roughness: 0.4,
          metalness: 0.03,
          envMapIntensity: 0.72,
        }),
        'vessel'
      ),
      'vessel'
    );
    VESSEL_SHELL_MATERIALS.set(color, material);
  }
  return material;
}

/**
 * The storage tanks' shells: the same two-pack, with the steel in maps laid
 * out on the lathe in metres (`textures/vesselShell.ts`): plate-course and
 * longitudinal welds, run-off under the crown fittings, roughness that varies
 * along and round the barrel, and grime toward each head's knuckle. One
 * material per colour and size, because the maps are per size.
 */
const STORAGE_SHELL_MATERIALS = new Map<string, THREE.MeshStandardMaterial>();
/** What the shell maps know about one storage tank size, in lathe coordinates. */
export function storageTankShellLayout(radius: number, length: number): VesselShellLayout {
  return {
    radius,
    profile: vesselProfile(radius, length),
    seamOffset: vesselSeamOffset(radius, length),
    // Lathe y runs along tank-local -x (the lathe lies on its side, turned +pi/2 about z).
    nozzles: utilityTankNozzles(length).map((nozzle) => ({
      y: -nozzle.x,
      radius: nozzle.radius,
    })),
    // Saddles stand at tank-local x = +-length / 3 (`StorageTank`).
    saddles: {
      ys: [-length / 3, length / 3],
      width: VESSEL_SADDLE.wearPlate.width,
      halfAngle: VESSEL_SADDLE.contactHalfAngle + VESSEL_SADDLE.wearPlate.overArc,
    },
    // The ladder's shell brackets, at tank-local x 0: lathe u from the
    // bracket's height and side on the shell (tank y = r sin 2 pi u, tank
    // z = r cos 2 pi u once the lathe lies on its side).
    flankFittings: utilityLadderLayout(radius).mounts.map(({ shell }) => ({
      y: 0,
      u: (Math.atan2(shell[1] - storageTankAxisHeight(radius), shell[2]) / (2 * Math.PI) + 1) % 1,
      span: 0.3,
    })),
  };
}
export function storageTankShellMaterial(
  color: string,
  radius: number,
  length: number
): THREE.MeshStandardMaterial {
  const key = `${color}:${radius}x${length}`;
  let material = STORAGE_SHELL_MATERIALS.get(key);
  if (!material) {
    const maps = generateVesselShellMaps(storageTankShellLayout(radius, length));
    material = applyWorldSurface(
      pinSurfaceProfile(
        new THREE.MeshStandardMaterial({
          color,
          ...maps,
          roughness: 1,
          metalness: 0.05,
          envMapIntensity: 0.72,
        }),
        'vessel'
      ),
      'vessel'
    );
    material.name = `storage-tank-shell-${radius}x${length}`;
    STORAGE_SHELL_MATERIALS.set(key, material);
  }
  return material;
}

/**
 * Rolled warning band for vertical vessels. Its lips tuck 4 mm into the shell,
 * then chamfer out to the same radius + 0.02 envelope as the previous band.
 * The 24-sided sweep therefore carries an actual pressed profile rather than
 * being a generic segment-count increase on a cylinder.
 */
function vesselWarningBandGeometry(radius: number): THREE.LatheGeometry {
  let geometry = VESSEL_WARNING_BAND_CACHE.get(radius);
  if (!geometry) {
    geometry = new THREE.LatheGeometry(
      [
        new THREE.Vector2(radius - 0.004, -0.15),
        new THREE.Vector2(radius + 0.012, -0.146),
        new THREE.Vector2(radius + 0.02, -0.132),
        new THREE.Vector2(radius + 0.02, 0.132),
        new THREE.Vector2(radius + 0.012, 0.146),
        new THREE.Vector2(radius - 0.004, 0.15),
      ],
      VESSEL_SEGMENTS
    );
    VESSEL_WARNING_BAND_CACHE.set(radius, geometry);
  }
  return geometry;
}

// Industrial storage tank - horizontal cylindrical tank with legs
export const StorageTank: React.FC<{
  assetId?: string;
  position: [number, number, number];
  length?: number;
  radius?: number;
  rotation?: number;
  color?: string;
  accentColor?: string;
  label?: string;
}> = ({
  assetId,
  position,
  length = 8,
  radius = 2.5,
  rotation = 0,
  color = '#e5e7eb',
  accentColor = '#2f6f8f',
  label = 'UTILITY',
}) => {
  const centreY = storageTankAxisHeight(radius);

  return (
    <group
      position={position}
      rotation={[0, rotation, 0]}
      name={assetId}
      userData={{ assetId, equipmentType: 'utility-tank' }}
    >
      {/* One lathe: 2:1 elliptical heads, straight flanges and proud weld
          beads at both head-to-shell seams (vesselProfile). It replaces the
          generated shells, whose seam sat on the barrel and whose ends read
          as a pill. */}
      <mesh
        geometry={vesselGeometry(radius, length)}
        material={storageTankShellMaterial(color, radius, length)}
        position={[0, centreY, 0]}
        rotation={[0, 0, Math.PI / 2]}
        castShadow
        receiveShadow
      />
      <group position={[0, centreY, 0]} rotation={[0, 0, Math.PI / 2]}>
        <VesselSeams radius={radius} length={length} color={color} />
      </group>
      {/* Identification bands make the vessel orientation readable even in
          overcast and night lighting without adding a light or emissive hack. */}
      {[-length / 3, length / 3].map((x) => (
        <mesh
          key={`band-${x}`}
          position={[x, centreY, 0]}
          rotation={[0, Math.PI / 2, 0]}
          castShadow
        >
          {/* As many sides as the shell, or the band's flats cut its silhouette. */}
          <torusGeometry args={[radius + 0.035, 0.085, 8, VESSEL_SEGMENTS]} />
          <meshStandardMaterial
            color={accentColor}
            roughness={0.64}
            metalness={0.03}
            envMapIntensity={0.72}
          />
        </mesh>
      ))}
      {/* Two saddles: a 120 degree cradle, its web, ribs and base plate. */}
      {[-length / 3, length / 3].map((x) => (
        <mesh
          key={`saddle-${x}`}
          geometry={vesselSaddleGeometry(radius)}
          material={TANK_SUPPORT_MATERIAL}
          position={[x, 0, 0]}
          castShadow
          receiveShadow
        />
      ))}
      <GroundBlob position={[0, 0]} scale={length + 3} scaleZ={radius * 3.4} />
      <UtilityTankHardware radius={radius} length={length} />
      <Text
        surface="painted"
        position={[0, centreY, radius + 0.08]}
        fontSize={0.42}
        color="#27343a"
        anchorX="center"
        anchorY="middle"
        fontWeight="bold"
      >
        {label}
      </Text>
    </group>
  );
};

// Propane tank - smaller vertical cylindrical tank
export const PropaneTank: React.FC<{
  assetId?: string;
  position: [number, number, number];
  height?: number;
  radius?: number;
  color?: string;
  accentColor?: string;
}> = ({
  assetId,
  position,
  height = 4,
  radius = 1.2,
  color = '#f1f3ef',
  accentColor = '#b83a32',
}) => (
  <group position={position} name={assetId} userData={{ assetId, equipmentType: 'lpg-vessel' }}>
    {/* The same vessel lathe as the horizontal tanks, its lower head buried
        in the plinth and the upper head and weld bead above it. */}
    <mesh
      geometry={vesselGeometry(radius, height)}
      material={vesselShellMaterial(color)}
      position={[0, height / 2 + 0.5, 0]}
      castShadow
      receiveShadow
    />
    <group position={[0, height / 2 + 0.5, 0]}>
      <VesselSeams radius={radius} length={height} color={color} />
    </group>
    {/* Support legs - 3 legs */}
    {[0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].map((angle, i) => (
      <mesh
        key={`leg-${i}`}
        position={[Math.sin(angle) * (radius + 0.2), 0.25, Math.cos(angle) * (radius + 0.2)]}
        castShadow
      >
        <boxGeometry args={[0.25, 0.5, 0.25]} />
        <meshStandardMaterial color="#374151" roughness={0.6} metalness={0.4} />
      </mesh>
    ))}
    <LpgValveHardware radius={radius} height={height} />
    <UtilityPressureGauge assetId={assetId} radius={radius} height={height} />
    {/* Rolled warning band, with tucked lips and a chamfered face. */}
    <mesh
      geometry={vesselWarningBandGeometry(radius)}
      position={[0, height * 0.3 + 0.5, 0]}
      castShadow
    >
      <meshStandardMaterial
        color={accentColor}
        roughness={0.64}
        metalness={0.03}
        envMapIntensity={0.72}
      />
    </mesh>
  </group>
);

/** The tank farm's vessels as the manifold sees them, farm-local. */
const TANK_FARM_MANIFOLD_TANKS: readonly ManifoldTank[] = UTILITY_ASSET_DEFINITIONS.filter(
  (asset) => asset.compound === 'tank_farm'
).map((asset) => {
  const radius = asset.radius ?? 2.5;
  const length = asset.length ?? 8;
  return {
    z: asset.relativePosition[2],
    radius,
    length,
    seamOffset: vesselSeamOffset(radius, length),
  };
});

const UtilityTankFarm: React.FC = React.memo(() => (
  <group
    position={UTILITY_TANK_FARM_CENTRE}
    rotation={[0, SITE_LAYOUT.serviceYard.utilityTankFarm.rotation, 0]}
    name="utility-tank-farm"
  >
    {/* Raised containment pad. Its underside meets the shared exterior datum,
        so it neither floats nor competes with TerrainGround. */}
    <mesh position={[0, EXTERIOR_LAYERS.ground + TANK_FARM_PAD_SIZE.height / 2, 0]} receiveShadow>
      <boxGeometry
        args={[TANK_FARM_PAD_SIZE.width, TANK_FARM_PAD_SIZE.height, TANK_FARM_PAD_SIZE.depth]}
      />
      <primitive object={TANK_FARM_PAD_MATERIAL} attach="material" />
    </mesh>
    {/* Low bund walls contain a spill while keeping the vessels readable from
        the yard camera and leaving the west-side service access unobstructed.
        0.55 m tall (0.45 m above the slab): the old 0.34 m read as a kerb line,
        not a wall, from the tank-farm camera. 924 m2 at 0.45 m holds ~400 m3,
        far above 110% of the largest 36 m3 vessel. */}
    {[
      { position: [0, 0.335, -21] as [number, number, number], size: [22, 0.55, 0.28] },
      { position: [0, 0.335, 21] as [number, number, number], size: [22, 0.55, 0.28] },
      { position: [11, 0.335, 0] as [number, number, number], size: [0.28, 0.55, 42] },
      { position: [-11, 0.335, -12] as [number, number, number], size: [0.28, 0.55, 18] },
      { position: [-11, 0.335, 12] as [number, number, number], size: [0.28, 0.55, 18] },
    ].map(({ position, size }, index) => (
      <mesh key={`tank-bund-${index}`} position={position} castShadow receiveShadow>
        <boxGeometry args={size as [number, number, number]} />
        <primitive object={UTILITY_CURB_MATERIAL} attach="material" />
      </mesh>
    ))}
    {UTILITY_ASSET_DEFINITIONS.filter((asset) => asset.compound === 'tank_farm').map((asset) => (
      <StorageTank
        key={asset.id}
        assetId={asset.id}
        position={[...asset.relativePosition]}
        length={asset.length}
        radius={asset.radius}
        color={asset.color}
        accentColor={asset.accentColor}
        label={asset.label}
      />
    ))}
    <TankFarmManifold tanks={TANK_FARM_MANIFOLD_TANKS} />
  </group>
));
UtilityTankFarm.displayName = 'UtilityTankFarm';

const PropaneSafetyCompound: React.FC = React.memo(() => {
  const railSegments: Array<{
    position: [number, number, number];
    size: [number, number, number];
  }> = [
    { position: [0, 1.25, -4.5], size: [12, 0.1, 0.1] },
    { position: [0, 1.25, 4.5], size: [12, 0.1, 0.1] },
    { position: [6, 1.25, 0], size: [0.1, 0.1, 9] },
    { position: [-6, 1.25, -3.25], size: [0.1, 0.1, 2.5] },
    { position: [-6, 1.25, 3.25], size: [0.1, 0.1, 2.5] },
    { position: [0, 2.2, -4.5], size: [12, 0.1, 0.1] },
    { position: [0, 2.2, 4.5], size: [12, 0.1, 0.1] },
    { position: [6, 2.2, 0], size: [0.1, 0.1, 9] },
    { position: [-6, 2.2, -3.25], size: [0.1, 0.1, 2.5] },
    { position: [-6, 2.2, 3.25], size: [0.1, 0.1, 2.5] },
  ];

  return (
    <group position={PROPANE_COMPOUND_CENTRE} name="propane-safety-compound">
      <mesh position={[0, EXTERIOR_LAYERS.ground + 0.08, 0]} receiveShadow>
        <boxGeometry args={[12, 0.16, 9]} />
        <primitive object={UTILITY_CONCRETE_MATERIAL} attach="material" />
      </mesh>
      {[
        [-6, -4.5],
        [-6, -2],
        [-6, 2],
        [-6, 4.5],
        [6, -4.5],
        [6, 4.5],
      ].map(([x, z], index) => (
        <mesh key={`lpg-post-${index}`} position={[x, 1.2, z]} castShadow>
          <boxGeometry args={[0.14, 2.4, 0.14]} />
          <primitive object={UTILITY_RAIL_MATERIAL} attach="material" />
        </mesh>
      ))}
      {railSegments.map(({ position, size }, index) => (
        <mesh key={`lpg-rail-${index}`} position={position} castShadow>
          <boxGeometry args={size} />
          <primitive object={UTILITY_RAIL_MATERIAL} attach="material" />
        </mesh>
      ))}
      {[-3, 0, 3].map((z) => (
        <mesh key={`lpg-bollard-${z}`} position={[-6.6, 0.72, z]} castShadow>
          <cylinderGeometry args={[0.13, 0.16, 1.4, 10]} />
          <primitive object={UTILITY_SAFETY_MATERIAL} attach="material" />
        </mesh>
      ))}
      {UTILITY_ASSET_DEFINITIONS.filter((asset) => asset.compound === 'propane').map((asset) => (
        <PropaneTank
          key={asset.id}
          assetId={asset.id}
          position={[...asset.relativePosition]}
          height={asset.height}
          radius={asset.radius}
          color={asset.color}
          accentColor={asset.accentColor}
        />
      ))}
      {/* Warning plate clamped between the east rails (1.25 and 2.2), so the
          lettering is painted on something instead of hovering over the fence. */}
      <mesh position={[6.05, 1.725, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.04, 0.9, 6.2]} />
        <meshStandardMaterial color="#f4f1e8" roughness={0.7} />
      </mesh>
      <Text
        position={[6.08, 1.725, 0]}
        rotation={[0, Math.PI / 2, 0]}
        fontSize={0.34}
        color="#7f1d1d"
        anchorX="center"
        anchorY="middle"
        fontWeight="bold"
        surface="painted"
      >
        LPG · NO IGNITION SOURCES
      </Text>
    </group>
  );
});
PropaneSafetyCompound.displayName = 'PropaneSafetyCompound';

// Optimized car component - good looks with efficient rendering
// Uses React.memo, reduced geometry segments, consolidated meshes
export const CuteCar: React.FC<{
  position: [number, number, number];
  rotation?: number;
  color?: string;
  style?: 'sedan' | 'hatchback' | 'suv' | 'pickup';
}> = React.memo(({ position, rotation = 0, color = '#ef4444', style = 'sedan' }) => {
  // Memoize dimensions lookup
  const { d, cabinX, cabinY } = useMemo(() => {
    const dimensions = {
      sedan: {
        bodyLength: 3.2,
        bodyWidth: 1.4,
        bodyHeight: 0.7,
        cabinLength: 1.8,
        cabinHeight: 0.65,
      },
      hatchback: {
        bodyLength: 2.6,
        bodyWidth: 1.3,
        bodyHeight: 0.65,
        cabinLength: 1.4,
        cabinHeight: 0.6,
      },
      suv: {
        bodyLength: 3.4,
        bodyWidth: 1.6,
        bodyHeight: 0.9,
        cabinLength: 2.2,
        cabinHeight: 0.75,
      },
      pickup: {
        bodyLength: 3.8,
        bodyWidth: 1.5,
        bodyHeight: 0.75,
        cabinLength: 1.2,
        cabinHeight: 0.7,
      },
    };
    const dim = dimensions[style];
    return {
      d: dim,
      cabinX: style === 'pickup' ? -0.5 : 0,
      cabinY: 0.4 + dim.bodyHeight / 2 + dim.cabinHeight / 2,
    };
  }, [style]);

  const darkColor = '#2d3748';
  const trimColor = '#4a5568';

  const primitiveBody = (
    <group>
      {/* Main body - single shadow-casting mesh */}
      <mesh position={[0, 0.4, 0]} castShadow>
        <boxGeometry args={[d.bodyLength, d.bodyHeight, d.bodyWidth]} />
        <meshStandardMaterial color={color} roughness={0.35} metalness={0.4} />
      </mesh>

      {/* Cabin/roof */}
      <mesh position={[cabinX, cabinY, 0]} castShadow>
        <boxGeometry args={[d.cabinLength, d.cabinHeight, d.bodyWidth - 0.1]} />
        <meshStandardMaterial color={color} roughness={0.35} metalness={0.4} />
      </mesh>
      {/* Roof cap - inset box softens the hard cabin roofline */}
      <mesh position={[cabinX, cabinY + d.cabinHeight / 2 + 0.025, 0]} castShadow>
        <boxGeometry args={[d.cabinLength * 0.82, 0.06, (d.bodyWidth - 0.1) * 0.82]} />
        <meshStandardMaterial color={color} roughness={0.3} metalness={0.45} />
      </mesh>

      {/* Window pillars - A and C combined per side */}
      {[-1, 1].map((side) => (
        <group key={`pillars-${side}`}>
          <mesh
            position={[cabinX + d.cabinLength / 2 - 0.06, cabinY, side * (d.bodyWidth / 2 - 0.04)]}
          >
            <boxGeometry args={[0.08, d.cabinHeight + 0.02, 0.06]} />
            <meshStandardMaterial color={darkColor} roughness={0.6} />
          </mesh>
          {style !== 'pickup' && (
            <mesh
              position={[
                cabinX - d.cabinLength / 2 + 0.06,
                cabinY,
                side * (d.bodyWidth / 2 - 0.04),
              ]}
            >
              <boxGeometry args={[0.08, d.cabinHeight + 0.02, 0.06]} />
              <meshStandardMaterial color={darkColor} roughness={0.6} />
            </mesh>
          )}
          {/* B-pillar */}
          <mesh position={[cabinX - 0.05, cabinY, side * (d.bodyWidth / 2 - 0.03)]}>
            <boxGeometry args={[0.06, d.cabinHeight + 0.02, 0.04]} />
            <meshStandardMaterial color={darkColor} roughness={0.6} />
          </mesh>
        </group>
      ))}

      {/* Roof rails for SUV only */}
      {style === 'suv' &&
        [-1, 1].map((side) => (
          <mesh
            key={`roof-rail-${side}`}
            position={[cabinX, cabinY + d.cabinHeight / 2 + 0.03, side * (d.bodyWidth / 2 - 0.12)]}
          >
            <boxGeometry args={[d.cabinLength - 0.3, 0.04, 0.05]} />
            <meshStandardMaterial color="#718096" roughness={0.4} metalness={0.6} />
          </mesh>
        ))}

      {/* Windows - front and back */}
      <mesh position={[cabinX + d.cabinLength / 2 - 0.05, cabinY, 0]}>
        <boxGeometry args={[0.02, d.cabinHeight - 0.18, d.bodyWidth - 0.3]} />
        <meshStandardMaterial
          color="#a8d4e6"
          transparent
          opacity={0.75}
          metalness={0.7}
          roughness={0.05}
        />
      </mesh>
      {style !== 'pickup' && (
        <mesh position={[cabinX - d.cabinLength / 2 + 0.05, cabinY, 0]}>
          <boxGeometry args={[0.02, d.cabinHeight - 0.18, d.bodyWidth - 0.3]} />
          <meshStandardMaterial
            color="#a8d4e6"
            transparent
            opacity={0.75}
            metalness={0.7}
            roughness={0.05}
          />
        </mesh>
      )}

      {/* Side windows - simplified to one per side */}
      {[-1, 1].map((side) => (
        <mesh key={`side-window-${side}`} position={[cabinX, cabinY, side * (d.bodyWidth / 2)]}>
          <boxGeometry args={[d.cabinLength - 0.25, d.cabinHeight - 0.18, 0.02]} />
          <meshStandardMaterial
            color="#a8d4e6"
            transparent
            opacity={0.75}
            metalness={0.7}
            roughness={0.05}
          />
        </mesh>
      ))}

      {/* Door handles - simplified */}
      {[-1, 1].map((side) => (
        <group key={`door-${side}`}>
          <mesh position={[0.15, 0.45, side * (d.bodyWidth / 2 + 0.01)]}>
            <boxGeometry args={[0.12, 0.04, 0.02]} />
            <meshStandardMaterial color="#9ca3af" metalness={0.8} roughness={0.2} />
          </mesh>
          {style !== 'pickup' && (
            <mesh position={[-0.7, 0.45, side * (d.bodyWidth / 2 + 0.01)]}>
              <boxGeometry args={[0.12, 0.04, 0.02]} />
              <meshStandardMaterial color="#9ca3af" metalness={0.8} roughness={0.2} />
            </mesh>
          )}
        </group>
      ))}

      {/* Side mirrors - simplified to single mesh per side */}
      {[-1, 1].map((side) => (
        <mesh
          key={`mirror-${side}`}
          position={[
            cabinX + d.cabinLength / 2 - 0.15,
            cabinY - 0.15,
            side * (d.bodyWidth / 2 + 0.15),
          ]}
        >
          <boxGeometry args={[0.1, 0.07, 0.06]} />
          <meshStandardMaterial color={color} roughness={0.4} metalness={0.3} />
        </mesh>
      ))}

      {/* Front grille - single mesh */}
      <mesh position={[d.bodyLength / 2 + 0.01, 0.32, 0]}>
        <boxGeometry args={[0.04, 0.22, d.bodyWidth * 0.5]} />
        <meshStandardMaterial color={darkColor} roughness={0.7} />
      </mesh>

      {/* Headlights - simplified */}
      {[-0.4, 0.4].map((z, i) => (
        <mesh key={`headlight-${i}`} position={[d.bodyLength / 2 + 0.02, 0.38, z]}>
          <boxGeometry args={[0.06, 0.16, 0.26]} />
          <meshBasicMaterial color="#fffde7" />
        </mesh>
      ))}

      {/* Taillights - simplified */}
      {[-0.45, 0.45].map((z, i) => (
        <mesh key={`taillight-${i}`} position={[-d.bodyLength / 2 - 0.02, 0.38, z]}>
          <boxGeometry args={[0.05, 0.14, 0.2]} />
          <meshBasicMaterial color="#dc2626" />
        </mesh>
      ))}

      {/* License plates */}
      <mesh position={[d.bodyLength / 2 + 0.02, 0.18, 0]}>
        <boxGeometry args={[0.02, 0.08, 0.25]} />
        <meshStandardMaterial color="#f7fafc" roughness={0.5} />
      </mesh>
      <mesh position={[-d.bodyLength / 2 - 0.02, 0.18, 0]}>
        <boxGeometry args={[0.02, 0.08, 0.25]} />
        <meshStandardMaterial color="#f7fafc" roughness={0.5} />
      </mesh>

      {/* Wheels - optimized with fewer segments */}
      {[
        [d.bodyLength / 2 - 0.5, -d.bodyWidth / 2 - 0.05],
        [d.bodyLength / 2 - 0.5, d.bodyWidth / 2 + 0.05],
        [-d.bodyLength / 2 + 0.5, -d.bodyWidth / 2 - 0.05],
        [-d.bodyLength / 2 + 0.5, d.bodyWidth / 2 + 0.05],
      ].map(([x, z], i) => (
        <group key={`wheel-${i}`} position={[x, 0.22, z]} rotation={[Math.PI / 2, 0, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.27, 0.27, 0.16, 10]} />
            <meshStandardMaterial color="#1a1a1a" roughness={0.95} />
          </mesh>
          <mesh position={[0, z > 0 ? 0.08 : -0.08, 0]}>
            <cylinderGeometry args={[0.15, 0.15, 0.03, 10]} />
            <meshStandardMaterial color="#a0aec0" metalness={0.8} roughness={0.2} />
          </mesh>
        </group>
      ))}

      {/* Bumpers - simplified */}
      <mesh position={[d.bodyLength / 2 + 0.1, 0.18, 0]} castShadow>
        <boxGeometry args={[0.12, 0.18, d.bodyWidth - 0.15]} />
        <meshStandardMaterial color={trimColor} roughness={0.7} metalness={0.2} />
      </mesh>
      <mesh position={[-d.bodyLength / 2 - 0.1, 0.18, 0]} castShadow>
        <boxGeometry args={[0.12, 0.18, d.bodyWidth - 0.15]} />
        <meshStandardMaterial color={trimColor} roughness={0.7} metalness={0.2} />
      </mesh>

      {/* Pickup truck bed */}
      {style === 'pickup' && (
        <group>
          <mesh position={[0.9, 0.45, 0]} castShadow>
            <boxGeometry args={[1.4, 0.1, d.bodyWidth - 0.1]} />
            <meshStandardMaterial color={color} roughness={0.5} />
          </mesh>
          {[-1, 1].map((side) => (
            <mesh
              key={`bed-wall-${side}`}
              position={[0.9, 0.7, side * (d.bodyWidth / 2 - 0.08)]}
              castShadow
            >
              <boxGeometry args={[1.4, 0.4, 0.08]} />
              <meshStandardMaterial color={color} roughness={0.5} />
            </mesh>
          ))}
          <mesh position={[1.62, 0.65, 0]} castShadow>
            <boxGeometry args={[0.08, 0.3, d.bodyWidth - 0.25]} />
            <meshStandardMaterial color={color} roughness={0.5} />
          </mesh>
        </group>
      )}
    </group>
  );

  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <GeneratedBoundary fallback={primitiveBody}>
        {style === 'sedan' ? (
          <GeneratedPaintedModel asset="cuteCarSedan" color={color} profile="ochre" />
        ) : style === 'suv' ? (
          <GeneratedPaintedModel asset="cuteCarSuv" color={color} profile="green" />
        ) : style === 'hatchback' ? (
          <GeneratedPaintedModel asset="cuteCarHatchback" color={color} profile="blue" />
        ) : (
          <GeneratedPaintedModel asset="cuteCarPickup" color={color} profile="ochre" />
        )}
      </GeneratedBoundary>
      {/* Shadow underneath - soft radial-gradient blob (alpha falloff, no hard edges) */}
      <mesh
        position={[0, 0.01, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        renderOrder={RENDER_ORDER.floorEffects}
      >
        <planeGeometry args={[d.bodyLength + 1.2, d.bodyWidth + 0.9]} />
        <meshBasicMaterial
          map={CAR_SHADOW_TEXTURE}
          transparent
          opacity={0.85}
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={POLYGON_OFFSET.strong.factor}
          polygonOffsetUnits={POLYGON_OFFSET.strong.units}
        />
      </mesh>
    </group>
  );
});

// Shared soft radial-gradient shadow blob for parked cars (created once at module load)
const createCarShadowTexture = (): THREE.CanvasTexture => {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 6, 32, 32, 32);
    grad.addColorStop(0, 'rgba(0,0,0,0.55)');
    grad.addColorStop(0.6, 'rgba(0,0,0,0.3)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
};
const CAR_SHADOW_TEXTURE = createCarShadowTexture();

// Car colors palette - fun and varied
const CAR_COLORS = [
  '#ef4444', // Red
  '#3b82f6', // Blue
  '#22c55e', // Green
  '#f59e0b', // Amber
  '#8b5cf6', // Purple
  '#ec4899', // Pink
  '#06b6d4', // Cyan
  '#f97316', // Orange
  '#64748b', // Slate gray
  // Charcoal, not near-black: #1f2937 decodes to 0.02 linear luminance, so the
  // three dark cars on the `carpark` camera lost every panel and crease
  // (asset-accepted-20261105). #374151 (0.05) still read near-black from above
  // once the atlas shading multiplied in (maps-after-1); 0.09 keeps a dark
  // car that shows its form.
  '#4b5563', // Charcoal
  '#ffffff', // White
  '#fbbf24', // Yellow
];

// Parking lot with cute parked cars
const ParkingLot: React.FC<{
  position: [number, number, number];
  rows?: number;
  spotsPerRow?: number;
  rotation?: number;
}> = ({ position, rows = 2, spotsPerRow = 5, rotation = 0 }) => {
  // Generate random but consistent car placements
  const cars = useMemo(() => {
    const carList: Array<{
      row: number;
      spot: number;
      color: string;
      style: 'sedan' | 'hatchback' | 'suv' | 'pickup';
      occupied: boolean;
    }> = [];

    for (let row = 0; row < rows; row++) {
      for (let spot = 0; spot < spotsPerRow; spot++) {
        // ~75% occupancy rate
        const occupied = (row * spotsPerRow + spot) % 4 !== 2;
        if (occupied) {
          const styles: Array<'sedan' | 'hatchback' | 'suv' | 'pickup'> = [
            'sedan',
            'hatchback',
            'suv',
            'pickup',
          ];
          carList.push({
            row,
            spot,
            color: CAR_COLORS[(row * spotsPerRow + spot * 3) % CAR_COLORS.length],
            style: styles[(row + spot) % styles.length],
            occupied: true,
          });
        }
      }
    }
    return carList;
  }, [rows, spotsPerRow]);

  const spotWidth = 3.5;
  const spotDepth = 5;
  const aisleWidth = 6;
  const totalWidth = spotsPerRow * spotWidth;
  const totalDepth = rows * spotDepth + (rows > 1 ? aisleWidth : 0);

  /**
   * World Z of a row's centre line. ONE definition, used by the markings and by
   * the cars, because they were two copies of the same expression and a copy is
   * where they drift apart.
   *
   * The expression they shared was `row * (spotDepth + aisleWidth / 2) -
   * totalDepth / 2 + spotDepth / 2`, which is wrong twice over: the pitch
   * between two rows facing across an aisle is a full bay plus a full aisle
   * (11 m), not a bay plus half an aisle (8 m), and the result was not centred
   * in the slab it was drawn on - rows landed at -5.5 and 2.5 inside a lot
   * spanning -8..8, so the whole bay block sat 3 m north of its own tarmac with
   * a bald margin along the south edge. Both are visible on the `carpark`
   * review camera.
   */
  const rowCentreZ = (row: number): number =>
    row * (spotDepth + aisleWidth) - (totalDepth - spotDepth) / 2;

  // The exterior stack from CLAUDE.md: lot and markings share the site's ground
  // datum and separate by polygonOffset, the lot at -2 against the terrain's
  // `exteriorBase` +6 and the markings at `exteriorOverlay` -4 above that. The
  // literals these replace (0.08 / 0.09) were clearance for `TerrainGround`'s
  // old 0.05 default and now float the whole lot 10 cm off the ground.
  const asphaltY = EXTERIOR_LAYERS.ground;
  const markingsY = EXTERIOR_LAYERS.groundOverlay;

  return (
    <group position={position} rotation={[0, rotation, 0]}>
      {/* Asphalt surface, on the ground datum */}
      <mesh position={[0, asphaltY, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[totalWidth + 4, totalDepth + 4]} />
        <meshStandardMaterial
          color="#ffffff"
          roughness={0.9}
          map={TARMAC_LOT_MAP}
          roughnessMap={TARMAC_LOT_ROUGHNESS}
          polygonOffset
          polygonOffsetFactor={POLYGON_OFFSET.moderate.factor}
          polygonOffsetUnits={POLYGON_OFFSET.moderate.units}
        />
      </mesh>

      {/* Parking spot markings */}
      {Array.from({ length: rows }).map((_, row) => (
        <group key={`row-${row}`} position={[0, markingsY, rowCentreZ(row)]}>
          {/* Spot dividers */}
          {Array.from({ length: spotsPerRow + 1 }).map((_, spot) => (
            <mesh
              key={`divider-${row}-${spot}`}
              position={[spot * spotWidth - totalWidth / 2, 0, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              receiveShadow
              renderOrder={RENDER_ORDER.floorMarkings}
            >
              <planeGeometry args={[0.15, spotDepth - 0.5]} />
              <meshStandardMaterial
                {...ROAD_PAINT_WHITE}
                polygonOffset
                polygonOffsetFactor={POLYGON_OFFSET.exteriorOverlay.factor}
                polygonOffsetUnits={POLYGON_OFFSET.exteriorOverlay.units}
              />
            </mesh>
          ))}
          {/* Front line of row */}
          <mesh
            position={[0, 0, spotDepth / 2 - 0.25]}
            rotation={[-Math.PI / 2, 0, 0]}
            receiveShadow
            renderOrder={RENDER_ORDER.floorMarkings}
          >
            <planeGeometry args={[totalWidth, 0.15]} />
            <meshStandardMaterial
              {...ROAD_PAINT_WHITE}
              polygonOffset
              polygonOffsetFactor={POLYGON_OFFSET.exteriorOverlay.factor}
              polygonOffsetUnits={POLYGON_OFFSET.exteriorOverlay.units}
            />
          </mesh>
        </group>
      ))}

      {/* Parked cars */}
      {cars.map((car, i) => {
        const xPos = car.spot * spotWidth - totalWidth / 2 + spotWidth / 2;
        const zPos = rowCentreZ(car.row);
        // Slight random offset for natural look
        const xOffset = (((car.spot * 7) % 5) - 2) * 0.1;
        const zOffset = (((car.row * 11 + car.spot) % 5) - 2) * 0.15;
        const rotOffset = (((car.spot * 3) % 5) - 2) * 0.02;

        return (
          <CuteCar
            key={`car-${i}`}
            position={[xPos + xOffset, 0, zPos + zOffset]}
            // A bay is `spotWidth` (3.5 m) across in X and `spotDepth` (5 m)
            // deep in Z: the dividers are the SHORT ticks running along Z and
            // the long line across each row is its front edge. `CuteCar` is
            // modelled length-along-local-X, so a quarter turn is exactly what
            // puts its length down the bay - this is right and was right before.
            //
            // It did not look right, and the reason was not the cars. A 5 m
            // carriageway ran straight through the lot at the same ground datum
            // (see the ConnectingRoad note at the call site) and the two rows
            // were pitched 8 m apart instead of 11 and sat 3 m off-centre on
            // their own tarmac. With those two fixed the cars sit in their bays.
            // Recorded because a quarter turn was removed here on the strength
            // of a frame that was showing a different fault, and putting it back
            // cost a build and a capture.
            rotation={Math.PI / 2 + rotOffset}
            color={car.color}
            style={car.style}
          />
        );
      })}

      {/* Corner bollards */}
      {[
        [-totalWidth / 2 - 1.5, -totalDepth / 2 - 1.5],
        [totalWidth / 2 + 1.5, -totalDepth / 2 - 1.5],
        [-totalWidth / 2 - 1.5, totalDepth / 2 + 1.5],
        [totalWidth / 2 + 1.5, totalDepth / 2 + 1.5],
      ].map(([x, z], i) => (
        <mesh key={`bollard-${i}`} position={[x, 0.4, z]} castShadow>
          <cylinderGeometry args={[0.15, 0.15, 0.8, 8]} />
          <meshStandardMaterial color="#fbbf24" roughness={0.5} />
        </mesh>
      ))}

      {/* Parking sign, beside the south entrance where the gate road arrives.
          It stood on the east kerb, where the old tunnel road came in; that
          kerb is now the station forecourt, and from the overhead carpark
          camera its edge-on board read as a blue bar lying on the ground. */}
      <group position={[4.5, 0, totalDepth / 2 + 3]}>
        {/* Sign pole */}
        <mesh position={[0, 1.5, 0]} castShadow>
          <cylinderGeometry args={[0.08, 0.08, 3, 8]} />
          <meshStandardMaterial color="#6b7280" roughness={0.5} metalness={0.3} />
        </mesh>
        {/* Sign */}
        <mesh position={[0, 2.8, 0]} castShadow>
          <boxGeometry args={[1.2, 1.2, 0.1]} />
          <meshStandardMaterial color="#3b82f6" roughness={0.5} />
        </mesh>
        {/* P letter */}
        <Text
          position={[0, 2.8, 0.06]}
          fontSize={0.7}
          color="#ffffff"
          anchorX="center"
          anchorY="middle"
          fontWeight="bold"
          surface="painted"
        >
          P
        </Text>
      </group>

      {/* Small trees at corners for decoration. The south-east one stands on
          the verge south of the lot, not on Riverside station's forecourt
          tarmac in front of its entrance steps. */}
      <SimpleTree position={[-totalWidth / 2 - 3, 0, -totalDepth / 2 - 3]} scale={0.6} />
      <SimpleTree position={[totalWidth / 2 - 2.5, 0, totalDepth / 2 + 8]} scale={0.7} />
    </group>
  );
};

/**
 * A brick mouth where the Riverside railway enters the foothills.
 *
 * The facade - arch, keystone, cornice, finialled parapet, lanterns and the
 * 1892 plaque - is the one that stood on the road tunnel at (160, 0, 50)
 * before Riverside station replaced it. Its 8 m arch clears a 2.7 m coach on
 * either track of the double line by at least 0.4 m (`railwayLayout.test.ts`).
 * Behind it the barrel vault
 * runs `RAILWAY.boreDepth` to a black void cap, where a train disappears. The
 * earth is the road tunnels' own hill and oaks, posed the same way
 * (`RAILWAY_PORTALS`), so `Tunnel.test.ts` checks that its tail is buried in
 * the foothills by the same rule.
 * Working if a train passing the cap vanishes into the dark, and no grass,
 * sky or hill core shows inside the bore.
 */
const RailwayTunnelMouth: React.FC<{
  position: readonly [number, number, number];
  rotation: number;
}> = React.memo(({ position, rotation }) => {
  const length = RAILWAY.boreDepth;
  const tunnelWidth = 9;
  const tunnelHeight = 6;
  const sideGeometry = useMemo(() => createVictorianTunnelSideGeometry(length), [length]);
  useEffect(() => () => sideGeometry.dispose(), [sideGeometry]);
  // Victorian Red Brick. The albedo is the procedural brick map, whose bytes
  // are sRGB-tagged and already carry the right reflectance, so the tint is
  // white - a flat `#8d4004` would multiply the same hue twice and render the
  // portal near-black. Coarse 2x3 repeat suits a 6m opening.
  const brickSurface = {
    color: '#ffffff',
    map: PORTAL_BRICK_MAP,
    normalMap: PORTAL_BRICK_NORMAL,
    normalScale: PORTAL_BRICK_NORMAL_SCALE,
    roughness: 0.88,
  } as const;
  // Portland Stone dressings keep their colour: with no albedo map the `color`
  // IS the albedo. They gain only a roughness break-up map.
  const stoneColor = '#a89f91';

  return (
    <group
      name="railway-tunnel-mouth"
      position={[position[0], position[1], position[2]]}
      rotation={[0, rotation, 0]}
    >
      <mesh
        name="railway-tunnel-hill"
        geometry={ROAD_TUNNEL_HILL}
        material={ROAD_TUNNEL_EARTH_MATERIAL}
        castShadow
        receiveShadow
      />
      <group name="railway-tunnel-oaks">
        <InstancedTreeField trees={ROAD_TUNNEL_TREES} />
      </group>

      {/* ===== BORE ===== */}
      {/* Soot-blackened barrel vault from the facade to the void cap. The
          hill's own 12.6 m core stays hidden behind the facade and outside
          this lining. The track and ballast run in along the alignment. */}
      <group position={[0, 0, -length / 2]}>
        <mesh position={[0, 2.5, 0]} rotation={[Math.PI / 2, Math.PI / 2, 0]}>
          {/* args: [topRadius, bottomRadius, height, segments, openEnded, thetaStart, thetaLength] */}
          <cylinderGeometry
            args={[
              tunnelWidth / 2 - 0.5,
              tunnelWidth / 2 - 0.5,
              length + 0.1,
              32,
              1,
              true,
              0,
              Math.PI,
            ]}
          />
          <meshStandardMaterial
            // A deliberate dark variant of the same brick, well above a flat
            // #3e2723 because the map carries most of the darkness itself.
            color="#9a8880"
            roughness={0.92}
            map={PORTAL_BRICK_MAP}
            normalMap={PORTAL_BRICK_NORMAL}
            normalScale={PORTAL_BRICK_NORMAL_SCALE}
            side={THREE.DoubleSide}
          />
        </mesh>
        {/* The vault carried down to the ground below its spring line. */}
        <mesh geometry={sideGeometry} castShadow receiveShadow>
          <meshStandardMaterial {...brickSurface} color="#9a8880" roughness={0.92} />
        </mesh>
      </group>

      {/* Void cap: a train beyond it is hidden. Unlit, like the road tunnels'. */}
      <mesh name="railway-tunnel-void" position={[0, 3.3, -length + 0.08]}>
        <planeGeometry args={[8.3, 6.7]} />
        <meshBasicMaterial color="#030405" />
      </mesh>

      {/* ===== FACADE ===== */}
      {/* Its decorated face is local +Z, toward the valley and the approaching line. */}
      <group name="railway-tunnel-facade">
        {/* A true arch opening, shared with the lining. The former three boxes
            left a square hole, while the inverted stone trim fell underground. */}
        <GeneratedSurfaceMesh
          asset="victorianPortalUnit"
          geometry={VICTORIAN_PORTAL_FACE}
          material={VICTORIAN_PORTAL_MATERIAL}
          castShadow
          receiveShadow
        />

        {/* Rain streaking down the brick columns from under the cornice.
            SURFACE_LAYERS.decal off the 1.2-deep column face (front at z=0.6). */}
        {[-tunnelWidth / 2 - 1, tunnelWidth / 2 + 1].map((x) => (
          <GrimeStreak
            key={`portal-grime-${x}`}
            position={[x, tunnelHeight / 2 - 0.6, 0.6 + SURFACE_LAYERS.decal]}
            width={2.4}
            height={5.4}
          />
        ))}

        {/* Stone Archway Trim */}
        <mesh position={[0, tunnelHeight / 2 - 0.5, 0.65]} castShadow>
          {/* The half torus opens upwards; its inner radius meets the bore. */}
          <torusGeometry args={[tunnelWidth / 2, 0.6, 8, 16, Math.PI]} />
          <meshStandardMaterial
            color={stoneColor}
            roughness={0.82}
            roughnessMap={OUTBUILDING_CONCRETE_ROUGHNESS}
          />
        </mesh>

        {/* Keystone */}
        <mesh position={[0, 7.35, 0.7]} castShadow>
          <boxGeometry args={[1.2, 1.1, 1.4]} />
          <meshStandardMaterial
            color={stoneColor}
            roughness={0.78}
            roughnessMap={OUTBUILDING_CONCRETE_ROUGHNESS}
          />
        </mesh>

        {/* Base Plinths (Stone). Their back faces stop 4 cm inside the 1.2 m
            portal wall (z -0.56): at depth 1.4 from z 0.1 they ended exactly
            on the wall's back face and the two were coplanar. */}
        <mesh position={[-tunnelWidth / 2 - 1, 1, 0.12]} castShadow>
          <boxGeometry args={[3.2, 2, 1.36]} />
          <meshStandardMaterial
            color={stoneColor}
            roughness={0.84}
            roughnessMap={OUTBUILDING_CONCRETE_ROUGHNESS}
          />
        </mesh>
        <mesh position={[tunnelWidth / 2 + 1, 1, 0.12]} castShadow>
          <boxGeometry args={[3.2, 2, 1.36]} />
          <meshStandardMaterial
            color={stoneColor}
            roughness={0.84}
            roughnessMap={OUTBUILDING_CONCRETE_ROUGHNESS}
          />
        </mesh>

        {/* Cornice / Coping Stones at top */}
        <mesh position={[0, tunnelHeight + 3, 0]} castShadow>
          <boxGeometry args={[tunnelWidth + 6, 0.6, 1.6]} />
          <meshStandardMaterial
            color={stoneColor}
            roughness={0.84}
            roughnessMap={OUTBUILDING_CONCRETE_ROUGHNESS}
          />
        </mesh>

        {/* Decorative Parapet on top */}
        <group position={[0, tunnelHeight + 4, 0]}>
          <mesh position={[0, -0.2, 0]}>
            <boxGeometry args={[tunnelWidth + 5, 0.8, 1]} />
            <meshStandardMaterial {...brickSurface} />
          </mesh>
          {/* Spikes/Finials */}
          {[-6, -3, 0, 3, 6].map((x) => (
            <mesh position={[x, 0.6, 0]} key={x}>
              <sphereGeometry args={[0.4]} />
              <meshStandardMaterial
                color={stoneColor}
                roughness={0.84}
                roughnessMap={OUTBUILDING_CONCRETE_ROUGHNESS}
              />
            </mesh>
          ))}
        </group>

        {/* Lanterns on sides */}
        {[-tunnelWidth / 2 - 1, tunnelWidth / 2 + 1].map((x) => (
          <group position={[x, tunnelHeight / 2 + 1, 0.8]} key={x}>
            <mesh>
              <boxGeometry args={[0.5, 0.8, 0.5]} />
              <meshStandardMaterial color="#222" metalness={0.6} />
            </mesh>
            <mesh position={[0, 0, 0]} material={EXTERIOR_LAMP_LENS_MATERIAL}>
              <boxGeometry args={[0.3, 0.6, 0.6]} />
            </mesh>
          </group>
        ))}

        {/* Date Plaque */}
        <group position={[0, 8.3, 0.66]}>
          <mesh>
            <boxGeometry args={[3, 0.7, 0.1]} />
            <meshStandardMaterial
              color={stoneColor}
              roughness={0.84}
              roughnessMap={OUTBUILDING_CONCRETE_ROUGHNESS}
            />
          </mesh>
          <Text
            position={[0, 0, 0.06]}
            fontSize={0.5}
            color="#3e2723"
            anchorX="center"
            anchorY="middle"
            // Carved into the stone, so lit with it: unlit troika glowed at night.
            surface="painted"
          >
            1892
          </Text>
        </group>
      </group>
    </group>
  );
});
RailwayTunnelMouth.displayName = 'RailwayTunnelMouth';

/**
 * The railway road (D-047): Riverside station's car park to the south valley
 * road, one carriageway with a flared T junction, laid out in
 * `constants/railwayRoadLayout.ts`. The surface is `moderate` like the paths
 * it meets: the lake walk is cut at it with aprons that abut rather than
 * overlap, the farmhouse walk's realm paving (`strong`) laps 0.15 m onto its
 * edge, and the parkland stub (`exteriorTop`) runs under it. Paint is
 * `carriagewayMarking` on the overlay datum. Vertices follow the rendered
 * ground grid, as the footpaths' do.
 */
const RailwayRoad: React.FC = () => {
  const quality = useGraphicsStore((state) => state.graphics.quality);
  const { surface, aprons, white, yellow } = useMemo(() => {
    const segments = getTerrainGridSegments(quality);
    const ground = (x: number, z: number) => sampleTerrainGroundHeight(x, z, segments);
    return {
      surface: createRailwayRoadSurface(ground),
      aprons: createRailwayRoadAprons([LAKE_ROAD_CROSSING], ground),
      ...createRailwayRoadMarkings([LAKE_ROAD_CROSSING], [FARMHOUSE_NORTH_WALK_WORLD], ground),
    };
  }, [quality]);
  useEffect(
    () => () => {
      surface.dispose();
      aprons.dispose();
      white.dispose();
      yellow.dispose();
    },
    [surface, aprons, white, yellow]
  );
  return (
    <group name="railway-road">
      <mesh
        name="railway-road-surface"
        geometry={surface}
        position-y={EXTERIOR_LAYERS.ground}
        receiveShadow
      >
        {/* The bell mouth's tone blends into the valley road's (`bellMouthTone`). */}
        <meshStandardMaterial
          color="#ffffff"
          vertexColors
          roughness={0.85}
          map={TARMAC_ROAD_MAP}
          roughnessMap={TARMAC_ROAD_ROUGHNESS}
          depthWrite
          polygonOffset
          polygonOffsetFactor={POLYGON_OFFSET.moderate.factor}
          polygonOffsetUnits={POLYGON_OFFSET.moderate.units}
        />
      </mesh>
      <mesh
        name="railway-road-crossing-aprons"
        geometry={aprons}
        position-y={EXTERIOR_LAYERS.ground}
        receiveShadow
      >
        <meshStandardMaterial
          color="#c9ced2"
          roughness={0.95}
          map={TARMAC_PATH_MAP}
          roughnessMap={TARMAC_PATH_ROUGHNESS}
          depthWrite
          polygonOffset
          polygonOffsetFactor={POLYGON_OFFSET.moderate.factor}
          polygonOffsetUnits={POLYGON_OFFSET.moderate.units}
        />
      </mesh>
      <mesh
        name="railway-road-paint"
        geometry={white}
        position-y={EXTERIOR_LAYERS.groundOverlay}
        renderOrder={RENDER_ORDER.floorMarkings}
        receiveShadow
      >
        <meshStandardMaterial
          {...ROAD_PAINT_WHITE}
          polygonOffset
          polygonOffsetFactor={POLYGON_OFFSET.carriagewayMarking.factor}
          polygonOffsetUnits={POLYGON_OFFSET.carriagewayMarking.units}
        />
      </mesh>
      <mesh
        name="railway-road-centre-line"
        geometry={yellow}
        position-y={EXTERIOR_LAYERS.groundOverlay}
        renderOrder={RENDER_ORDER.floorMarkings}
        receiveShadow
      >
        <meshStandardMaterial
          {...ROAD_PAINT_YELLOW}
          polygonOffset
          polygonOffsetFactor={POLYGON_OFFSET.carriagewayMarking.factor}
          polygonOffsetUnits={POLYGON_OFFSET.carriagewayMarking.units}
        />
      </mesh>
    </group>
  );
};

const StationAccess: React.FC = () => {
  const pavement = useMemo(createStationAccessSurface, []);
  const markings = useMemo(createStationAccessMarkings, []);
  return (
    <group name="station-road-access">
      <mesh geometry={pavement} position-y={EXTERIOR_LAYERS.ground} receiveShadow>
        {/* The bell mouth's tone blends into the valley road's (`bellMouthTone`). */}
        <meshStandardMaterial
          color="#ffffff"
          vertexColors
          map={TARMAC_ROAD_MAP}
          roughnessMap={TARMAC_ROAD_ROUGHNESS}
          roughness={0.85}
          polygonOffset
          polygonOffsetFactor={POLYGON_OFFSET.exteriorTop.factor}
          polygonOffsetUnits={POLYGON_OFFSET.exteriorTop.units}
        />
      </mesh>
      <mesh
        geometry={markings}
        position-y={EXTERIOR_LAYERS.groundOverlay}
        renderOrder={RENDER_ORDER.floorMarkings}
        receiveShadow
      >
        <meshStandardMaterial
          {...ROAD_PAINT_WHITE}
          polygonOffset
          polygonOffsetFactor={POLYGON_OFFSET.exteriorOverlay.factor}
          polygonOffsetUnits={POLYGON_OFFSET.exteriorOverlay.units}
        />
      </mesh>
    </group>
  );
};

/** Pivot height of a checkpoint boom: closed, it crosses a car's bonnet. */
const BARRIER_ARM_HEIGHT = 1.05;

// Checkpoint Charlie style barrier gate with animated lifting arms
// DESIGN: Booth sits BESIDE the road, barrier arms span ACROSS the road
// Barriers automatically raise when trucks approach
const CheckpointBarrier: React.FC<{
  position: [number, number, number];
  rotation?: number;
  label?: string;
  roadWidth?: number;
  checkpointType?: 'shipping' | 'receiving';
}> = ({ position, rotation = 0, label = 'CHECKPOINT', roadWidth = 16, checkpointType }) => {
  const checkpointRootRef = useRef<THREE.Group>(null);
  const barrierArmRef = useRef<THREE.Group>(null);
  const barrierArm2Ref = useRef<THREE.Group>(null);
  const lightRef = useRef<THREE.MeshBasicMaterial>(null);
  const light2Ref = useRef<THREE.MeshBasicMaterial>(null);
  const openRef = useRef(false);
  const gateStateRef = useRef(createCheckpointGateState());
  const dock = checkpointType ?? (position[2] > 0 ? 'shipping' : 'receiving');
  const checkpointPosition = useMemo(
    () => ({ x: position[0], z: position[2] }),
    [position[0], position[2]]
  );

  // Follow the same live tractor and trailer poses that are rendered in the
  // yard. This replaces the old duplicate clock animation, which could open a
  // barrier for an imaginary truck while the visible one remained elsewhere.
  useFrame((state, delta) => {
    const time = state.clock.elapsedTime;
    gateStateRef.current = stepCheckpointGate(
      gateStateRef.current,
      checkpointPosition,
      positionRegistry.get(`${dock}-truck-cab`),
      positionRegistry.get(`${dock}-truck-trailer`),
      delta
    );
    openRef.current = gateStateRef.current.open;
    const targetAngle = openRef.current ? Math.PI / 2 : 0;
    const safeDelta = Math.min(Math.max(delta, 0), 0.1);

    if (barrierArmRef.current) {
      barrierArmRef.current.rotation.z = THREE.MathUtils.damp(
        barrierArmRef.current.rotation.z,
        targetAngle,
        5.2,
        safeDelta
      );
    }
    if (barrierArm2Ref.current) {
      barrierArm2Ref.current.rotation.z = THREE.MathUtils.damp(
        barrierArm2Ref.current.rotation.z,
        targetAngle,
        5.2,
        safeDelta
      );
    }

    const currentAngle = barrierArmRef.current?.rotation.z ?? 0;
    const armMoving = Math.abs(currentAngle - targetAngle) > 0.04;
    const armRaised = currentAngle > Math.PI / 2 - 0.12;
    const flash = Math.sin(time * 7) > 0;
    const signalColor = armMoving
      ? flash
        ? 0xffb000
        : 0x4a2600
      : armRaised && openRef.current
        ? 0x35d46f
        : 0xef2929;
    if (lightRef.current) {
      lightRef.current.color.setHex(signalColor);
    }
    if (light2Ref.current) {
      light2Ref.current.color.setHex(signalColor);
    }
    if (checkpointRootRef.current) {
      checkpointRootRef.current.userData.gateOpen = openRef.current;
      checkpointRootRef.current.userData.gatePhase = armMoving
        ? openRef.current
          ? 'opening'
          : 'closing'
        : openRef.current
          ? 'open'
          : 'closed';
      checkpointRootRef.current.userData.clearanceSecondsRemaining =
        gateStateRef.current.clearanceSecondsRemaining;
      checkpointRootRef.current.userData.armAngle = currentAngle;
    }
  });

  // Arms span half the road from each side
  const armLength = roadWidth / 2 + 1;
  const armGeometry = useMemo(() => {
    const geometry = new PlotGeometry();
    geometry.box([armLength, 0.2, 0.2], [armLength / 2, 0, 0], '#ffffff');
    for (let i = 0; i < Math.floor(armLength / 1.2); i++)
      geometry.box([0.5, 0.21, 0.02], [0.6 + i * 1.2, 0, 0.11], '#dc2626');
    geometry.box([0.3, 0.3, 0.3], [armLength + 0.15, 0, 0], '#dc2626');
    return geometry.finish();
  }, [armLength]);
  const armMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.5 }),
    []
  );
  useEffect(
    () => () => {
      armGeometry.dispose();
      armMaterial.dispose();
    },
    [armGeometry, armMaterial]
  );
  const boothWidth = 3.5;
  const boothDepth = 3;
  const boothHeight = 3.5;
  // Booth offset: positioned beside the road (half road width + gap + half booth)
  const boothOffset = roadWidth / 2 + 2 + boothWidth / 2;

  return (
    <group
      ref={checkpointRootRef}
      name={`${dock}-checkpoint`}
      position={position}
      rotation={[0, rotation, 0]}
      userData={{
        gateOpen: false,
        gatePhase: 'closed',
        clearanceSecondsRemaining: 0,
        armAngle: 0,
      }}
    >
      {/* ===== CHECKPOINT BOOTH (beside road on LEFT side) ===== */}
      <group position={[-boothOffset, 0, 0]}>
        {/* Booth base/platform */}
        <mesh position={[0, 0.15, 0]} castShadow receiveShadow>
          <boxGeometry args={[boothWidth + 1, 0.3, boothDepth + 1]} />
          <meshStandardMaterial color="#4b5563" roughness={0.8} />
        </mesh>

        <GeneratedBoundary
          fallback={
            <>
              {/* Main booth structure */}
              <mesh position={[0, boothHeight / 2 + 0.3, 0]} castShadow receiveShadow>
                <boxGeometry args={[boothWidth, boothHeight, boothDepth]} />
                <meshStandardMaterial color="#f5f5f4" roughness={0.6} />
              </mesh>

              {/* Booth roof */}
              <mesh position={[0, boothHeight + 0.5, 0]} castShadow>
                <boxGeometry args={[boothWidth + 0.8, 0.3, boothDepth + 0.8]} />
                <meshStandardMaterial color="#1f2937" roughness={0.5} />
              </mesh>
            </>
          }
        >
          <group position={[0, 0.3, 0]}>
            <GeneratedModel asset="checkpointBooth" />
          </group>
        </GeneratedBoundary>

        {/* Windows - front and back. Daylight glass, as on the offices
            (APARTMENT_GLASS_SKY in GeneratedOfficeModel): the sky-tinted
            #8aa4bb at low roughness, with the metalness down from 0.5 so the
            reflections are no longer tinted saturated #87ceeb, which read as
            flat teal. Literals, because checkpointFixture.test.tsx evaluates
            this declaration with a fixed set of bindings. */}
        {[boothDepth / 2 + 0.01, -boothDepth / 2 - 0.01].map((z, i) => (
          <mesh key={`window-${i}`} position={[0, boothHeight / 2 + 0.8, z]}>
            <planeGeometry args={[boothWidth - 0.6, 1.5]} />
            <meshStandardMaterial
              color="#8aa4bb"
              transparent
              opacity={0.5}
              metalness={0.2}
              roughness={0.14}
              side={THREE.DoubleSide}
            />
          </mesh>
        ))}

        {/* Side windows. The -X wall carries the booth's door (z 0.35..1.35,
            head 2.25 in the asset frame, D-036), so its pane stops at the jamb:
            1.6 m, z -1.3..0.3, where the delivered booth paints its glazing. */}
        {[
          { x: boothWidth / 2 + 0.01, z: 0, width: boothDepth - 0.4 },
          { x: -boothWidth / 2 - 0.01, z: -0.5, width: 1.6 },
        ].map(({ x, z, width }, i) => (
          <mesh
            key={`side-window-${i}`}
            position={[x, boothHeight / 2 + 0.8, z]}
            rotation={[0, Math.PI / 2, 0]}
          >
            <planeGeometry args={[width, 1.5]} />
            <meshStandardMaterial
              color="#8aa4bb"
              transparent
              opacity={0.5}
              metalness={0.2}
              roughness={0.14}
              side={THREE.DoubleSide}
            />
          </mesh>
        ))}

        {/* Fixed uprights seat the sign on the roof without moving its lettering. */}
        {[-1.2, 1.2].map((x) => (
          <mesh key={`sign-mount-${x}`} position={[x, boothHeight + 0.75, 0]} castShadow>
            <boxGeometry args={[0.08, 0.24, 0.08]} />
            <meshStandardMaterial color="#1f2937" roughness={0.5} />
          </mesh>
        ))}
        {/* Checkpoint sign on roof */}
        <mesh position={[0, boothHeight + 1.2, 0]} castShadow>
          <boxGeometry args={[boothWidth + 0.4, 0.7, 0.2]} />
          <meshStandardMaterial color="#1e3a8a" roughness={0.5} />
        </mesh>
        <Text
          position={[0, boothHeight + 1.2, 0.12]}
          fontSize={0.3}
          color="#ffffff"
          anchorX="center"
          anchorY="middle"
          surface="painted"
        >
          {label}
        </Text>
        <Text
          position={[0, boothHeight + 1.2, -0.12]}
          fontSize={0.3}
          color="#ffffff"
          anchorX="center"
          anchorY="middle"
          rotation={[0, Math.PI, 0]}
          surface="painted"
        >
          {label}
        </Text>
      </group>

      {/* ===== BARRIER 1 - INBOUND (z=+3), on the inbound lane's kerb =====
          Traffic keeps right (SOUTH_ROAD_LANES): coming in it heads local -z,
          so its lane is the +x half and its kerb is the +x edge. This post
          stood on the -x edge with its arm over the outbound lane, as it
          would for traffic on the left. */}
      <group position={[roadWidth / 2 + 0.5, 0, 3]}>
        {/* Barrier post */}
        <mesh position={[0, 1.5, 0]} castShadow>
          <boxGeometry args={[0.4, 3, 0.4]} />
          <meshStandardMaterial color="#dc2626" roughness={0.5} />
        </mesh>
        {/* Warning light housing */}
        <mesh position={[0, 3.2, 0]} castShadow>
          <boxGeometry args={[0.5, 0.4, 0.5]} />
          <meshStandardMaterial color="#1f2937" roughness={0.5} />
        </mesh>
        <mesh
          name="checkpoint-inbound-signal"
          position={[0, 3.2, 0.26]}
          userData={{ noStaticBatch: true, dynamic: true }}
        >
          <circleGeometry args={[0.15, 12]} />
          <meshBasicMaterial ref={lightRef} color="#ff0000" />
        </mesh>

        {/* Barrier arm pivot - swings inward across its lane (rotated 180°).
            At boom height: on the 2.9 m post top a closed arm cleared a car
            roof. */}
        <group
          ref={barrierArmRef}
          name={`${dock}-checkpoint-inbound-arm`}
          position={[0, BARRIER_ARM_HEIGHT, 0]}
          rotation={[0, Math.PI, 0]}
          userData={{ noStaticBatch: true, dynamic: true }}
        >
          {/* Same arm, stripes and reflector, one draw rotating with the pivot.
              Only pivots/signals are dynamic; fixed booth/bollards may batch.
              Working if live arms and signals still respond to trucks while
              fixed geometry and each striped beam require fewer submissions. */}
          <mesh geometry={armGeometry} material={armMaterial} dispose={null} castShadow />
          {/* Counterweight */}
          <mesh position={[-0.4, 0, 0]} castShadow>
            <boxGeometry args={[0.6, 0.3, 0.3]} />
            <meshStandardMaterial color="#374151" roughness={0.6} />
          </mesh>
        </group>
      </group>

      {/* ===== BARRIER 2 - OUTBOUND (z=-3), on the outbound lane's kerb =====
          Going out, traffic heads local +z, so its lane and kerb are -x. */}
      <group position={[-roadWidth / 2 - 0.5, 0, -3]}>
        {/* Barrier post */}
        <mesh position={[0, 1.5, 0]} castShadow>
          <boxGeometry args={[0.4, 3, 0.4]} />
          <meshStandardMaterial color="#dc2626" roughness={0.5} />
        </mesh>
        {/* Warning light housing */}
        <mesh position={[0, 3.2, 0]} castShadow>
          <boxGeometry args={[0.5, 0.4, 0.5]} />
          <meshStandardMaterial color="#1f2937" roughness={0.5} />
        </mesh>
        <mesh
          name="checkpoint-outbound-signal"
          position={[0, 3.2, -0.26]}
          rotation={[0, Math.PI, 0]}
          userData={{ noStaticBatch: true, dynamic: true }}
        >
          <circleGeometry args={[0.15, 12]} />
          <meshBasicMaterial ref={light2Ref} color="#ff0000" />
        </mesh>

        {/* Barrier arm pivot - swings inward across its lane */}
        <group
          ref={barrierArm2Ref}
          name={`${dock}-checkpoint-outbound-arm`}
          position={[0, BARRIER_ARM_HEIGHT, 0]}
          userData={{ noStaticBatch: true, dynamic: true }}
        >
          <mesh geometry={armGeometry} material={armMaterial} dispose={null} castShadow />
          {/* Counterweight */}
          <mesh position={[-0.4, 0, 0]} castShadow>
            <boxGeometry args={[0.6, 0.3, 0.3]} />
            <meshStandardMaterial color="#374151" roughness={0.6} />
          </mesh>
        </group>
      </group>

      {/* Stop lines painted onto `ConnectingRoad`'s carriageway. They take the
          ground-overlay datum because the road they mark took the ground datum:
          the old literals (0.09 here, 0.08 there) were a matched pair of
          clearances for `TerrainGround`'s vanished 0.05 default, and moving one
          without the other would have left the paint hanging 10 cm over its
          own road. -3 keeps them in front of the carriageway's -2. Each runs
          across its own approach lane only, in front of its arm: inbound on
          the +x half, outbound on the -x half. */}
      <mesh
        position={[roadWidth / 4, EXTERIOR_LAYERS.groundOverlay, 5]}
        rotation={[-Math.PI / 2, 0, 0]}
        renderOrder={RENDER_ORDER.floorMarkings}
        receiveShadow
      >
        <planeGeometry args={[roadWidth / 2, 0.5]} />
        <meshStandardMaterial
          {...ROAD_PAINT_WHITE}
          polygonOffset
          polygonOffsetFactor={POLYGON_OFFSET.carriagewayMarking.factor}
          polygonOffsetUnits={POLYGON_OFFSET.carriagewayMarking.units}
        />
      </mesh>
      <mesh
        position={[-roadWidth / 4, EXTERIOR_LAYERS.groundOverlay, -5]}
        rotation={[-Math.PI / 2, 0, 0]}
        renderOrder={RENDER_ORDER.floorMarkings}
        receiveShadow
      >
        <planeGeometry args={[roadWidth / 2, 0.5]} />
        <meshStandardMaterial
          {...ROAD_PAINT_WHITE}
          polygonOffset
          polygonOffsetFactor={POLYGON_OFFSET.carriagewayMarking.factor}
          polygonOffsetUnits={POLYGON_OFFSET.carriagewayMarking.units}
        />
      </mesh>

      {/* Safety bollards at road edges */}
      {[
        [-roadWidth / 2 - 0.5, 6],
        [roadWidth / 2 + 0.5, 6],
        [-roadWidth / 2 - 0.5, -6],
        [roadWidth / 2 + 0.5, -6],
      ].map(([x, z], i) => (
        <mesh key={`bollard-${i}`} position={[x, 0.5, z]} castShadow>
          <cylinderGeometry args={[0.2, 0.2, 1, 8]} />
          <meshStandardMaterial color="#fbbf24" roughness={0.5} />
        </mesh>
      ))}
    </group>
  );
};

// Factory exterior walls with large signs - positioned OUTSIDE the existing factory elements
export const FactoryExterior: React.FC<FactoryExteriorProps> = ({ showFactoryShell = true }) => {
  const realCrossingLights = useGraphicsStore(
    (state) =>
      state.graphics.quality !== 'low' &&
      !state.graphics.perfDebug.disablePunctualLights &&
      !state.graphics.perfDebug.disableLightingPolish
  );
  // Wall dimensions - positioned outside the factory floor
  const wallHeight = 20; // Same height for ALL walls
  const wallThickness = 0.4;

  // Exterior wall positions - these are OUTSIDE the existing factory elements
  // Factory floor extends to about x=±60, z=±80 (for truck yards)
  // Main building is roughly x=±55, z=±45 where service egress doors are
  const buildingHalfWidth = 58; // X extent (slightly outside the x=±55 doors)
  const buildingFrontZ = 48; // Front wall Z (behind the z=42 front doors)
  const buildingBackZ = -48; // Back wall Z (behind the z=-45 back doors)

  // Dock opening dimensions - per-wall widths match the <OpenDockOpening> frames
  // mounted in MillScene (shipping front width=30, receiving back width=18); height
  // matches the 14-tall frames so the steel frame/bollards/stripes frame a real hole,
  // not solid wall.
  const frontDockOpeningWidth = 30; // matches <OpenDockOpening width={30}> shipping
  const backDockOpeningWidth = 18; // matches <OpenDockOpening width={18}> receiving
  const dockOpeningHeight = 14;

  // Colors
  const wallColor = '#475569';
  const trimColor = '#374151';

  return (
    <group>
      <ExteriorLampDriver />
      <WaterAnimationManager />
      <WaterSceneReflection />
      {/* ========== EXTERIOR GRASS GROUND ========== */}
      {/* DISABLED: Replaced by TerrainGround unified terrain system */}
      {/* This plane at y=-0.2 was occluding the river channel displacement (y=-2.52) */}
      {/*
      <mesh position={[0, -0.2, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[600, 600]} />
        <meshStandardMaterial color="#4a7c59" />
      </mesh>
      */}

      {showFactoryShell && (
        <>
          {/* ========== FRONT WALL (Z+) with single centered dock opening ========== */}
          {/* Left section - FULL HEIGHT - extends PAST side wall for clean corner */}
          <mesh
            position={[
              -((buildingHalfWidth + wallThickness) / 2 + frontDockOpeningWidth / 4),
              wallHeight / 2,
              buildingFrontZ,
            ]}
            castShadow
            receiveShadow
          >
            <boxGeometry
              args={[
                buildingHalfWidth + wallThickness - frontDockOpeningWidth / 2,
                wallHeight,
                wallThickness,
              ]}
            />
            <meshStandardMaterial
              color={wallColor}
              roughness={0.8}
              metalness={0.2}
              side={THREE.DoubleSide}
              normalMap={PROCEDURAL_TEXTURES.panelNormal}
              normalScale={EXTERIOR_WALL_NORMAL_SCALE}
            />
          </mesh>

          {/* Right section - FULL HEIGHT - extends PAST side wall for clean corner */}
          <mesh
            position={[
              (buildingHalfWidth + wallThickness) / 2 + frontDockOpeningWidth / 4,
              wallHeight / 2,
              buildingFrontZ,
            ]}
            castShadow
            receiveShadow
          >
            <boxGeometry
              args={[
                buildingHalfWidth + wallThickness - frontDockOpeningWidth / 2,
                wallHeight,
                wallThickness,
              ]}
            />
            <meshStandardMaterial
              color={wallColor}
              roughness={0.8}
              metalness={0.2}
              side={THREE.DoubleSide}
              normalMap={PROCEDURAL_TEXTURES.panelNormal}
              normalScale={EXTERIOR_WALL_NORMAL_SCALE}
            />
          </mesh>

          {/* Section above the centered dock opening */}
          <mesh
            position={[0, wallHeight - (wallHeight - dockOpeningHeight) / 2, buildingFrontZ]}
            castShadow
            receiveShadow
          >
            <boxGeometry
              args={[frontDockOpeningWidth, wallHeight - dockOpeningHeight, wallThickness]}
            />
            <meshStandardMaterial
              color={wallColor}
              roughness={0.8}
              metalness={0.2}
              side={THREE.DoubleSide}
              normalMap={PROCEDURAL_TEXTURES.panelNormal}
              normalScale={EXTERIOR_WALL_NORMAL_SCALE}
            />
          </mesh>

          {/* Front wall trim */}
          <mesh position={[0, wallHeight + 0.3, buildingFrontZ]}>
            <boxGeometry args={[buildingHalfWidth * 2 + 1, 0.6, 0.8]} />
            <meshStandardMaterial
              color={trimColor}
              roughness={0.6}
              metalness={0.4}
              side={THREE.DoubleSide}
            />
          </mesh>

          {/* ========== FRONT SERVICE ENTRANCES ========== */}
          {/* Left service entrance at x=-45, positioned 1.5 units in front of wall */}
          <group position={[-45, 0, buildingFrontZ + 1.5]}>
            {/* Concrete entrance platform/steps */}
            <mesh position={[0, 0.2, 1.5]} castShadow receiveShadow>
              <boxGeometry args={[5, 0.4, 4]} />
              <meshStandardMaterial color="#6b7280" roughness={0.9} />
            </mesh>
            <mesh position={[0, 0.08, 3.5]} castShadow receiveShadow>
              <boxGeometry args={[5, 0.16, 1.5]} />
              <meshStandardMaterial color="#6b7280" roughness={0.9} />
            </mesh>
            {/* Door surround - protruding frame structure */}
            <mesh position={[0, 1.8, -0.3]} castShadow>
              <boxGeometry args={[4.5, 3.8, 1]} />
              <meshStandardMaterial color="#4b5563" roughness={0.7} metalness={0.3} />
            </mesh>
            {/* Door opening recess */}
            <mesh position={[0, 1.6, 0.1]}>
              <boxGeometry args={[3.2, 3.2, 0.5]} />
              <meshStandardMaterial color="#1f2937" roughness={0.9} />
            </mesh>
            {/* Double doors - industrial blue */}
            <mesh position={[-0.75, 1.55, 0.4]} castShadow>
              <boxGeometry args={[1.4, 3, 0.15]} />
              <meshStandardMaterial color="#1e3a5f" roughness={0.5} metalness={0.4} />
            </mesh>
            <mesh position={[0.75, 1.55, 0.4]} castShadow>
              <boxGeometry args={[1.4, 3, 0.15]} />
              <meshStandardMaterial color="#1e3a5f" roughness={0.5} metalness={0.4} />
            </mesh>
            {/* Glass panels on doors */}
            <mesh position={[-0.75, 1.9, 0.5]}>
              <boxGeometry args={[1, 2, 0.04]} />
              <meshStandardMaterial
                color="#87ceeb"
                transparent
                opacity={0.5}
                metalness={0.6}
                roughness={0.1}
              />
            </mesh>
            <mesh position={[0.75, 1.9, 0.5]}>
              <boxGeometry args={[1, 2, 0.04]} />
              <meshStandardMaterial
                color="#87ceeb"
                transparent
                opacity={0.5}
                metalness={0.6}
                roughness={0.1}
              />
            </mesh>
            {/* Door handles - vertical pull bars */}
            <mesh position={[-0.2, 1.5, 0.55]}>
              <boxGeometry args={[0.08, 0.7, 0.08]} />
              <meshStandardMaterial color="#d4d4d4" metalness={0.8} roughness={0.2} />
            </mesh>
            <mesh position={[0.2, 1.5, 0.55]}>
              <boxGeometry args={[0.08, 0.7, 0.08]} />
              <meshStandardMaterial color="#d4d4d4" metalness={0.8} roughness={0.2} />
            </mesh>
            {/* Metal awning/canopy */}
            <mesh position={[0, 3.9, 0.8]} castShadow>
              <boxGeometry args={[5, 0.15, 2.5]} />
              <meshStandardMaterial color="#374151" roughness={0.5} metalness={0.5} />
            </mesh>
            {/* Awning support brackets */}
            <mesh position={[-2, 3.4, 0.3]} rotation={[0.5, 0, 0]} castShadow>
              <boxGeometry args={[0.12, 1, 0.12]} />
              <meshStandardMaterial color="#4b5563" metalness={0.5} />
            </mesh>
            <mesh position={[2, 3.4, 0.3]} rotation={[0.5, 0, 0]} castShadow>
              <boxGeometry args={[0.12, 1, 0.12]} />
              <meshStandardMaterial color="#4b5563" metalness={0.5} />
            </mesh>
            {/* Handrails */}
            <mesh position={[-2.3, 0.6, 1.5]} castShadow>
              <boxGeometry args={[0.1, 1.2, 0.1]} />
              <meshStandardMaterial color="#6b7280" metalness={0.6} />
            </mesh>
            <mesh position={[2.3, 0.6, 1.5]} castShadow>
              <boxGeometry args={[0.1, 1.2, 0.1]} />
              <meshStandardMaterial color="#6b7280" metalness={0.6} />
            </mesh>
            <mesh position={[-2.3, 1.2, 2]} castShadow>
              <boxGeometry args={[0.1, 0.1, 4]} />
              <meshStandardMaterial color="#6b7280" metalness={0.6} />
            </mesh>
            <mesh position={[2.3, 1.2, 2]} castShadow>
              <boxGeometry args={[0.1, 0.1, 4]} />
              <meshStandardMaterial color="#6b7280" metalness={0.6} />
            </mesh>
            {/* Yellow safety bollards */}
            <mesh position={[-3.2, 0.5, 2.5]} castShadow>
              <cylinderGeometry args={[0.18, 0.18, 1, 12]} />
              <meshStandardMaterial color="#eab308" roughness={0.5} />
            </mesh>
            <mesh position={[3.2, 0.5, 2.5]} castShadow>
              <cylinderGeometry args={[0.18, 0.18, 1, 12]} />
              <meshStandardMaterial color="#eab308" roughness={0.5} />
            </mesh>
            {/* Exterior light fixture */}
            <mesh position={[0, 4.2, 0]} castShadow>
              <boxGeometry args={[0.6, 0.35, 0.5]} />
              <meshStandardMaterial color="#374151" roughness={0.5} metalness={0.4} />
            </mesh>
            <mesh position={[0, 4.05, 0.3]}>
              <boxGeometry args={[0.4, 0.2, 0.25]} />
              <meshBasicMaterial color="#fef3c7" />
            </mesh>
          </group>

          {/* Right service entrance at x=45, positioned 1.5 units in front of wall */}
          <group position={[45, 0, buildingFrontZ + 1.5]}>
            {/* Concrete entrance platform/steps */}
            <mesh position={[0, 0.2, 1.5]} castShadow receiveShadow>
              <boxGeometry args={[5, 0.4, 4]} />
              <meshStandardMaterial color="#6b7280" roughness={0.9} />
            </mesh>
            <mesh position={[0, 0.08, 3.5]} castShadow receiveShadow>
              <boxGeometry args={[5, 0.16, 1.5]} />
              <meshStandardMaterial color="#6b7280" roughness={0.9} />
            </mesh>
            {/* Door surround - protruding frame structure */}
            <mesh position={[0, 1.8, -0.3]} castShadow>
              <boxGeometry args={[4.5, 3.8, 1]} />
              <meshStandardMaterial color="#4b5563" roughness={0.7} metalness={0.3} />
            </mesh>
            {/* Door opening recess */}
            <mesh position={[0, 1.6, 0.1]}>
              <boxGeometry args={[3.2, 3.2, 0.5]} />
              <meshStandardMaterial color="#1f2937" roughness={0.9} />
            </mesh>
            {/* Double doors - industrial blue */}
            <mesh position={[-0.75, 1.55, 0.4]} castShadow>
              <boxGeometry args={[1.4, 3, 0.15]} />
              <meshStandardMaterial color="#1e3a5f" roughness={0.5} metalness={0.4} />
            </mesh>
            <mesh position={[0.75, 1.55, 0.4]} castShadow>
              <boxGeometry args={[1.4, 3, 0.15]} />
              <meshStandardMaterial color="#1e3a5f" roughness={0.5} metalness={0.4} />
            </mesh>
            {/* Glass panels on doors */}
            <mesh position={[-0.75, 1.9, 0.5]}>
              <boxGeometry args={[1, 2, 0.04]} />
              <meshStandardMaterial
                color="#87ceeb"
                transparent
                opacity={0.5}
                metalness={0.6}
                roughness={0.1}
              />
            </mesh>
            <mesh position={[0.75, 1.9, 0.5]}>
              <boxGeometry args={[1, 2, 0.04]} />
              <meshStandardMaterial
                color="#87ceeb"
                transparent
                opacity={0.5}
                metalness={0.6}
                roughness={0.1}
              />
            </mesh>
            {/* Door handles - vertical pull bars */}
            <mesh position={[-0.2, 1.5, 0.55]}>
              <boxGeometry args={[0.08, 0.7, 0.08]} />
              <meshStandardMaterial color="#d4d4d4" metalness={0.8} roughness={0.2} />
            </mesh>
            <mesh position={[0.2, 1.5, 0.55]}>
              <boxGeometry args={[0.08, 0.7, 0.08]} />
              <meshStandardMaterial color="#d4d4d4" metalness={0.8} roughness={0.2} />
            </mesh>
            {/* Metal awning/canopy */}
            <mesh position={[0, 3.9, 0.8]} castShadow>
              <boxGeometry args={[5, 0.15, 2.5]} />
              <meshStandardMaterial color="#374151" roughness={0.5} metalness={0.5} />
            </mesh>
            {/* Awning support brackets */}
            <mesh position={[-2, 3.4, 0.3]} rotation={[0.5, 0, 0]} castShadow>
              <boxGeometry args={[0.12, 1, 0.12]} />
              <meshStandardMaterial color="#4b5563" metalness={0.5} />
            </mesh>
            <mesh position={[2, 3.4, 0.3]} rotation={[0.5, 0, 0]} castShadow>
              <boxGeometry args={[0.12, 1, 0.12]} />
              <meshStandardMaterial color="#4b5563" metalness={0.5} />
            </mesh>
            {/* Handrails */}
            <mesh position={[-2.3, 0.6, 1.5]} castShadow>
              <boxGeometry args={[0.1, 1.2, 0.1]} />
              <meshStandardMaterial color="#6b7280" metalness={0.6} />
            </mesh>
            <mesh position={[2.3, 0.6, 1.5]} castShadow>
              <boxGeometry args={[0.1, 1.2, 0.1]} />
              <meshStandardMaterial color="#6b7280" metalness={0.6} />
            </mesh>
            <mesh position={[-2.3, 1.2, 2]} castShadow>
              <boxGeometry args={[0.1, 0.1, 4]} />
              <meshStandardMaterial color="#6b7280" metalness={0.6} />
            </mesh>
            <mesh position={[2.3, 1.2, 2]} castShadow>
              <boxGeometry args={[0.1, 0.1, 4]} />
              <meshStandardMaterial color="#6b7280" metalness={0.6} />
            </mesh>
            {/* Yellow safety bollards */}
            <mesh position={[-3.2, 0.5, 2.5]} castShadow>
              <cylinderGeometry args={[0.18, 0.18, 1, 12]} />
              <meshStandardMaterial color="#eab308" roughness={0.5} />
            </mesh>
            <mesh position={[3.2, 0.5, 2.5]} castShadow>
              <cylinderGeometry args={[0.18, 0.18, 1, 12]} />
              <meshStandardMaterial color="#eab308" roughness={0.5} />
            </mesh>
            {/* Exterior light fixture */}
            <mesh position={[0, 4.2, 0]} castShadow>
              <boxGeometry args={[0.6, 0.35, 0.5]} />
              <meshStandardMaterial color="#374151" roughness={0.5} metalness={0.4} />
            </mesh>
            <mesh position={[0, 4.05, 0.3]}>
              <boxGeometry args={[0.4, 0.2, 0.25]} />
              <meshBasicMaterial color="#fef3c7" />
            </mesh>
          </group>

          {/* ========== FRONT SIGN - Branded grain-mill sign ========== */}
          <group position={[0, wallHeight / 2 + 2, buildingFrontZ + 1.5]}>
            {/* Physically lit enamel field */}
            <mesh frustumCulled={false}>
              <boxGeometry args={[80, 10, 0.5]} />
              <meshStandardMaterial color="#173c45" roughness={0.7} />
            </mesh>
            {/* Gold trim border */}
            <mesh position={[0, 0, 0.3]} frustumCulled={false}>
              <boxGeometry args={[82, 10.6, 0.15]} />
              <meshStandardMaterial color="#d1aa60" roughness={0.55} metalness={0.05} />
            </mesh>
            {/* Inner brand panel */}
            <mesh position={[0, 0, 0.4]} frustumCulled={false}>
              <boxGeometry args={[79, 9.5, 0.1]} />
              <meshStandardMaterial color="#173c45" roughness={0.7} />
            </mesh>
            {/* MillOS GRAIN MILL retains its business identity and old mounting. */}
            <BusinessBrandMark
              brand="mill"
              width={72}
              height={5.4}
              position={[0, 1.5, 0.6]}
              backlit={false}
            />
            <Text
              position={[0, -1.9, 0.6]}
              fontSize={1.3}
              letterSpacing={0.14}
              color="#fef3c7"
              anchorX="center"
              anchorY="middle"
              surface="painted"
            >
              GRAIN MILL
            </Text>
            {/* Tagline */}
            <Text
              position={[0, -3.45, 0.6]}
              fontSize={1.1}
              color="#fef3c7"
              surface="painted"
              anchorX="center"
              anchorY="middle"
            >
              EST. 1952 • QUALITY FLOUR PRODUCTS
            </Text>
          </group>

          {/* ========== BACK WALL (Z-) with dock opening ========== */}
          {/* Left section - FULL HEIGHT - extends PAST side wall for clean corner */}
          <mesh
            position={[
              -((buildingHalfWidth + wallThickness) / 2 + backDockOpeningWidth / 4),
              wallHeight / 2,
              buildingBackZ,
            ]}
            castShadow
            receiveShadow
          >
            <boxGeometry
              args={[
                buildingHalfWidth + wallThickness - backDockOpeningWidth / 2,
                wallHeight,
                wallThickness,
              ]}
            />
            <meshStandardMaterial
              color={wallColor}
              roughness={0.8}
              metalness={0.2}
              side={THREE.DoubleSide}
              normalMap={PROCEDURAL_TEXTURES.panelNormal}
              normalScale={EXTERIOR_WALL_NORMAL_SCALE}
            />
          </mesh>
          {/* Right section - FULL HEIGHT - extends PAST side wall for clean corner */}
          <mesh
            position={[
              (buildingHalfWidth + wallThickness) / 2 + backDockOpeningWidth / 4,
              wallHeight / 2,
              buildingBackZ,
            ]}
            castShadow
            receiveShadow
          >
            <boxGeometry
              args={[
                buildingHalfWidth + wallThickness - backDockOpeningWidth / 2,
                wallHeight,
                wallThickness,
              ]}
            />
            <meshStandardMaterial
              color={wallColor}
              roughness={0.8}
              metalness={0.2}
              side={THREE.DoubleSide}
              normalMap={PROCEDURAL_TEXTURES.panelNormal}
              normalScale={EXTERIOR_WALL_NORMAL_SCALE}
            />
          </mesh>
          {/* Section above dock opening - matches wall height */}
          <mesh
            position={[0, wallHeight - (wallHeight - dockOpeningHeight) / 2, buildingBackZ]}
            castShadow
            receiveShadow
          >
            <boxGeometry
              args={[backDockOpeningWidth, wallHeight - dockOpeningHeight, wallThickness]}
            />
            <meshStandardMaterial
              color={wallColor}
              roughness={0.8}
              metalness={0.2}
              side={THREE.DoubleSide}
              normalMap={PROCEDURAL_TEXTURES.panelNormal}
              normalScale={EXTERIOR_WALL_NORMAL_SCALE}
            />
          </mesh>

          {/* Back wall trim */}
          <mesh position={[0, wallHeight + 0.3, buildingBackZ]}>
            <boxGeometry args={[buildingHalfWidth * 2 + 1, 0.6, 0.8]} />
            <meshStandardMaterial
              color={trimColor}
              roughness={0.6}
              metalness={0.4}
              side={THREE.DoubleSide}
            />
          </mesh>

          {/* ========== BACK EMERGENCY EXITS - Realistic Industrial Style ========== */}
          {/* Left emergency exit at x=-45 - positioned 1.5 units out from wall */}
          <group position={[-45, 0, buildingBackZ - 1.5]} rotation={[0, Math.PI, 0]}>
            {/* Concrete landing pad */}
            <mesh position={[0, 0.15, 1.5]} castShadow receiveShadow>
              <boxGeometry args={[4, 0.3, 3.5]} />
              <meshStandardMaterial color="#6b7280" roughness={0.9} />
            </mesh>
            {/* Door surround - protruding frame structure */}
            <mesh position={[0, 1.6, -0.2]} castShadow>
              <boxGeometry args={[3.5, 3.4, 0.8]} />
              <meshStandardMaterial color="#4b5563" roughness={0.7} metalness={0.3} />
            </mesh>
            {/* Door opening recess */}
            <mesh position={[0, 1.5, 0.15]}>
              <boxGeometry args={[2.5, 3, 0.4]} />
              <meshStandardMaterial color="#1f2937" roughness={0.9} />
            </mesh>
            {/* Steel fire door - industrial green */}
            <mesh position={[0, 1.5, 0.4]} castShadow>
              <boxGeometry args={[2, 2.8, 0.12]} />
              <meshStandardMaterial color="#365314" roughness={0.6} metalness={0.4} />
            </mesh>
            {/* Small reinforced window */}
            <mesh position={[0, 2.1, 0.5]}>
              <boxGeometry args={[0.5, 0.6, 0.03]} />
              <meshStandardMaterial
                color="#64748b"
                transparent
                opacity={0.5}
                metalness={0.6}
                roughness={0.2}
              />
            </mesh>
            {/* Wire mesh on window */}
            <mesh position={[0, 2.1, 0.52]}>
              <boxGeometry args={[0.48, 0.58, 0.01]} />
              <meshStandardMaterial color="#374151" wireframe transparent opacity={0.6} />
            </mesh>
            {/* Crash bar / panic hardware */}
            <mesh position={[0, 1.3, 0.5]}>
              <boxGeometry args={[1.5, 0.12, 0.1]} />
              <meshStandardMaterial color="#9ca3af" metalness={0.7} roughness={0.3} />
            </mesh>
            {/* Door closer at top */}
            <mesh position={[0.6, 2.75, 0.45]}>
              <boxGeometry args={[0.5, 0.15, 0.1]} />
              <meshStandardMaterial color="#374151" metalness={0.5} />
            </mesh>
            {/* EXIT sign above door - standard emergency */}
            <mesh position={[0, 3.4, 0.3]}>
              <boxGeometry args={[1, 0.45, 0.1]} />
              <meshStandardMaterial color="#dc2626" emissive="#dc2626" emissiveIntensity={0.5} />
            </mesh>
            {/* Running man pictogram area */}
            <mesh position={[0, 3.4, 0.36]}>
              <boxGeometry args={[0.8, 0.35, 0.02]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
            {/* Wall-mounted emergency light */}
            <mesh position={[0, 3.8, 0.2]} castShadow>
              <boxGeometry args={[0.6, 0.22, 0.15]} />
              <meshStandardMaterial color="#e5e7eb" roughness={0.4} />
            </mesh>
            <mesh position={[0, 3.7, 0.3]}>
              <boxGeometry args={[0.5, 0.1, 0.06]} />
              <meshStandardMaterial color="#22c55e" emissive="#22c55e" emissiveIntensity={0.6} />
            </mesh>
            {/* Kick plate at bottom of door */}
            <mesh position={[0, 0.25, 0.48]}>
              <boxGeometry args={[1.9, 0.4, 0.03]} />
              <meshStandardMaterial color="#6b7280" metalness={0.6} roughness={0.4} />
            </mesh>
            {/* Yellow hazard stripes on ground */}
            <mesh position={[0, FLOOR_LAYERS.safetyMain, 2]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[3.5, 2]} />
              <meshStandardMaterial
                color="#eab308"
                roughness={0.8}
                polygonOffset
                polygonOffsetFactor={POLYGON_OFFSET.standard.factor}
                polygonOffsetUnits={POLYGON_OFFSET.standard.units}
              />
            </mesh>
          </group>

          {/* Right emergency exit at x=45 - positioned 1.5 units out from wall */}
          <group position={[45, 0, buildingBackZ - 1.5]} rotation={[0, Math.PI, 0]}>
            {/* Concrete landing pad */}
            <mesh position={[0, 0.15, 1.5]} castShadow receiveShadow>
              <boxGeometry args={[4, 0.3, 3.5]} />
              <meshStandardMaterial color="#6b7280" roughness={0.9} />
            </mesh>
            {/* Door surround - protruding frame structure */}
            <mesh position={[0, 1.6, -0.2]} castShadow>
              <boxGeometry args={[3.5, 3.4, 0.8]} />
              <meshStandardMaterial color="#4b5563" roughness={0.7} metalness={0.3} />
            </mesh>
            {/* Door opening recess */}
            <mesh position={[0, 1.5, 0.15]}>
              <boxGeometry args={[2.5, 3, 0.4]} />
              <meshStandardMaterial color="#1f2937" roughness={0.9} />
            </mesh>
            {/* Steel fire door - industrial green */}
            <mesh position={[0, 1.5, 0.4]} castShadow>
              <boxGeometry args={[2, 2.8, 0.12]} />
              <meshStandardMaterial color="#365314" roughness={0.6} metalness={0.4} />
            </mesh>
            {/* Small reinforced window */}
            <mesh position={[0, 2.1, 0.5]}>
              <boxGeometry args={[0.5, 0.6, 0.03]} />
              <meshStandardMaterial
                color="#64748b"
                transparent
                opacity={0.5}
                metalness={0.6}
                roughness={0.2}
              />
            </mesh>
            {/* Wire mesh on window */}
            <mesh position={[0, 2.1, 0.52]}>
              <boxGeometry args={[0.48, 0.58, 0.01]} />
              <meshStandardMaterial color="#374151" wireframe transparent opacity={0.6} />
            </mesh>
            {/* Crash bar / panic hardware */}
            <mesh position={[0, 1.3, 0.5]}>
              <boxGeometry args={[1.5, 0.12, 0.1]} />
              <meshStandardMaterial color="#9ca3af" metalness={0.7} roughness={0.3} />
            </mesh>
            {/* Door closer at top */}
            <mesh position={[0.6, 2.75, 0.45]}>
              <boxGeometry args={[0.5, 0.15, 0.1]} />
              <meshStandardMaterial color="#374151" metalness={0.5} />
            </mesh>
            {/* EXIT sign above door - standard emergency */}
            <mesh position={[0, 3.4, 0.3]}>
              <boxGeometry args={[1, 0.45, 0.1]} />
              <meshStandardMaterial color="#dc2626" emissive="#dc2626" emissiveIntensity={0.5} />
            </mesh>
            {/* Running man pictogram area */}
            <mesh position={[0, 3.4, 0.36]}>
              <boxGeometry args={[0.8, 0.35, 0.02]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
            {/* Wall-mounted emergency light */}
            <mesh position={[0, 3.8, 0.2]} castShadow>
              <boxGeometry args={[0.6, 0.22, 0.15]} />
              <meshStandardMaterial color="#e5e7eb" roughness={0.4} />
            </mesh>
            <mesh position={[0, 3.7, 0.3]}>
              <boxGeometry args={[0.5, 0.1, 0.06]} />
              <meshStandardMaterial color="#22c55e" emissive="#22c55e" emissiveIntensity={0.6} />
            </mesh>
            {/* Kick plate at bottom of door */}
            <mesh position={[0, 0.25, 0.48]}>
              <boxGeometry args={[1.9, 0.4, 0.03]} />
              <meshStandardMaterial color="#6b7280" metalness={0.6} roughness={0.4} />
            </mesh>
            {/* Yellow hazard stripes on ground */}
            <mesh position={[0, FLOOR_LAYERS.safetyMain, 2]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[3.5, 2]} />
              <meshStandardMaterial
                color="#eab308"
                roughness={0.8}
                polygonOffset
                polygonOffsetFactor={POLYGON_OFFSET.standard.factor}
                polygonOffsetUnits={POLYGON_OFFSET.standard.units}
              />
            </mesh>
          </group>

          {/* ========== BACK SIGN - Matching branded grain-mill sign ========== */}
          <group position={[0, wallHeight / 2 + 2, buildingBackZ - 1.5]} rotation={[0, Math.PI, 0]}>
            {/* Physically lit enamel field */}
            <mesh frustumCulled={false}>
              <boxGeometry args={[80, 10, 0.5]} />
              <meshStandardMaterial color="#173c45" roughness={0.7} />
            </mesh>
            {/* Gold trim border */}
            <mesh position={[0, 0, 0.3]} frustumCulled={false}>
              <boxGeometry args={[82, 10.6, 0.15]} />
              <meshStandardMaterial color="#d1aa60" roughness={0.55} metalness={0.05} />
            </mesh>
            {/* Inner brand panel */}
            <mesh position={[0, 0, 0.4]} frustumCulled={false}>
              <boxGeometry args={[79, 9.5, 0.1]} />
              <meshStandardMaterial color="#173c45" roughness={0.7} />
            </mesh>
            {/* MillOS GRAIN MILL retains its business identity and old mounting. */}
            <BusinessBrandMark
              brand="mill"
              width={72}
              height={5.4}
              position={[0, 1.5, 0.6]}
              backlit={false}
            />
            <Text
              position={[0, -1.9, 0.6]}
              fontSize={1.3}
              letterSpacing={0.14}
              color="#fef3c7"
              anchorX="center"
              anchorY="middle"
              surface="painted"
            >
              GRAIN MILL
            </Text>
            {/* Tagline */}
            <Text
              position={[0, -3.45, 0.6]}
              fontSize={1.1}
              color="#fef3c7"
              surface="painted"
              anchorX="center"
              anchorY="middle"
            >
              EST. 1952 • QUALITY FLOUR PRODUCTS
            </Text>
          </group>

          {/* ========== LEFT SIDE WALL (X-) with service egress ========== */}
          {/* Side walls end INSIDE front/back walls - front/back walls wrap around corners */}
          {/* Service egress opening in the wall, West Exit */}
          {(() => {
            const sideWallLength = Math.abs(buildingFrontZ - buildingBackZ) - wallThickness * 2;
            const doorWidth = 3;
            const doorHeight = 3;
            const doorZ = 0;
            const frontSegmentLength = sideWallLength / 2 - doorWidth / 2;
            const backSegmentLength = sideWallLength / 2 - doorWidth / 2;
            const frontSegmentZ = doorZ + doorWidth / 2 + frontSegmentLength / 2;
            const backSegmentZ = doorZ - doorWidth / 2 - backSegmentLength / 2;

            return (
              <>
                {/* Front section of left wall */}
                <mesh
                  position={[-buildingHalfWidth, wallHeight / 2, frontSegmentZ]}
                  castShadow
                  receiveShadow
                >
                  <boxGeometry args={[wallThickness, wallHeight, frontSegmentLength]} />
                  <meshStandardMaterial
                    color={wallColor}
                    roughness={0.8}
                    metalness={0.2}
                    side={THREE.DoubleSide}
                  />
                </mesh>
                {/* Back section of left wall */}
                <mesh
                  position={[-buildingHalfWidth, wallHeight / 2, backSegmentZ]}
                  castShadow
                  receiveShadow
                >
                  <boxGeometry args={[wallThickness, wallHeight, backSegmentLength]} />
                  <meshStandardMaterial
                    color={wallColor}
                    roughness={0.8}
                    metalness={0.2}
                    side={THREE.DoubleSide}
                  />
                </mesh>
                {/* Section above door opening */}
                <mesh
                  position={[-buildingHalfWidth, doorHeight + (wallHeight - doorHeight) / 2, doorZ]}
                  castShadow
                  receiveShadow
                >
                  <boxGeometry args={[wallThickness, wallHeight - doorHeight, doorWidth]} />
                  <meshStandardMaterial
                    color={wallColor}
                    roughness={0.8}
                    metalness={0.2}
                    side={THREE.DoubleSide}
                  />
                </mesh>
                {/* West service egress, exterior side */}
                <group
                  position={[-buildingHalfWidth - 0.3, 0, doorZ]}
                  rotation={[0, Math.PI / 2, 0]}
                >
                  <mesh position={[0, doorHeight / 2, 0]} castShadow>
                    <boxGeometry args={[doorWidth + 0.3, doorHeight + 0.15, 0.15]} />
                    <meshStandardMaterial color="#374151" roughness={0.6} metalness={0.3} />
                  </mesh>
                  <mesh position={[0, doorHeight / 2, 0.08]}>
                    <boxGeometry args={[doorWidth - 0.3, doorHeight - 0.2, 0.1]} />
                    <meshStandardMaterial color="#1f2937" roughness={0.8} />
                  </mesh>
                  <mesh position={[-0.7, doorHeight / 2, 0.15]} castShadow>
                    <boxGeometry args={[1.2, doorHeight - 0.4, 0.08]} />
                    <meshStandardMaterial color="#dc2626" roughness={0.5} metalness={0.3} />
                  </mesh>
                  <mesh position={[0.7, doorHeight / 2, 0.15]} castShadow>
                    <boxGeometry args={[1.2, doorHeight - 0.4, 0.08]} />
                    <meshStandardMaterial color="#dc2626" roughness={0.5} metalness={0.3} />
                  </mesh>
                  <mesh position={[-0.7, doorHeight * 0.65, 0.2]}>
                    <boxGeometry args={[0.6, 0.8, 0.02]} />
                    <meshStandardMaterial
                      color="#1e3a5f"
                      transparent
                      opacity={0.7}
                      roughness={0.1}
                    />
                  </mesh>
                  <mesh position={[0.7, doorHeight * 0.65, 0.2]}>
                    <boxGeometry args={[0.6, 0.8, 0.02]} />
                    <meshStandardMaterial
                      color="#1e3a5f"
                      transparent
                      opacity={0.7}
                      roughness={0.1}
                    />
                  </mesh>
                  <mesh position={[-0.7, doorHeight * 0.4, 0.2]}>
                    <boxGeometry args={[0.8, 0.08, 0.05]} />
                    <meshStandardMaterial color="#fbbf24" roughness={0.85} />
                  </mesh>
                  <mesh position={[0.7, doorHeight * 0.4, 0.2]}>
                    <boxGeometry args={[0.8, 0.08, 0.05]} />
                    <meshStandardMaterial color="#fbbf24" roughness={0.85} />
                  </mesh>
                  <mesh position={[0, doorHeight + 0.4, 0.1]}>
                    <boxGeometry args={[1.5, 0.4, 0.08]} />
                    <meshStandardMaterial
                      color="#dc2626"
                      emissive="#dc2626"
                      emissiveIntensity={0.3}
                    />
                  </mesh>
                  <mesh position={[0, doorHeight + 0.7, 0.1]}>
                    <boxGeometry args={[0.6, 0.15, 0.1]} />
                    <meshStandardMaterial
                      color="#22c55e"
                      emissive="#22c55e"
                      emissiveIntensity={0.5}
                    />
                  </mesh>
                </group>
                {/* West service egress, interior side */}
                <group
                  position={[-buildingHalfWidth + 0.3, 0, doorZ]}
                  rotation={[0, -Math.PI / 2, 0]}
                >
                  <mesh position={[0, doorHeight / 2, 0]} castShadow>
                    <boxGeometry args={[doorWidth + 0.3, doorHeight + 0.15, 0.15]} />
                    <meshStandardMaterial color="#374151" roughness={0.6} metalness={0.3} />
                  </mesh>
                  <mesh position={[-0.7, doorHeight / 2, 0.15]} castShadow>
                    <boxGeometry args={[1.2, doorHeight - 0.4, 0.08]} />
                    <meshStandardMaterial color="#dc2626" roughness={0.5} metalness={0.3} />
                  </mesh>
                  <mesh position={[0.7, doorHeight / 2, 0.15]} castShadow>
                    <boxGeometry args={[1.2, doorHeight - 0.4, 0.08]} />
                    <meshStandardMaterial color="#dc2626" roughness={0.5} metalness={0.3} />
                  </mesh>
                  <mesh position={[-0.7, doorHeight * 0.65, 0.2]}>
                    <boxGeometry args={[0.6, 0.8, 0.02]} />
                    <meshStandardMaterial
                      color="#1e3a5f"
                      transparent
                      opacity={0.7}
                      roughness={0.1}
                    />
                  </mesh>
                  <mesh position={[0.7, doorHeight * 0.65, 0.2]}>
                    <boxGeometry args={[0.6, 0.8, 0.02]} />
                    <meshStandardMaterial
                      color="#1e3a5f"
                      transparent
                      opacity={0.7}
                      roughness={0.1}
                    />
                  </mesh>
                  <mesh position={[-0.7, doorHeight * 0.4, 0.2]}>
                    <boxGeometry args={[0.8, 0.08, 0.05]} />
                    <meshStandardMaterial color="#fbbf24" roughness={0.85} />
                  </mesh>
                  <mesh position={[0.7, doorHeight * 0.4, 0.2]}>
                    <boxGeometry args={[0.8, 0.08, 0.05]} />
                    <meshStandardMaterial color="#fbbf24" roughness={0.85} />
                  </mesh>
                  <mesh position={[0, doorHeight + 0.4, 0.1]}>
                    <boxGeometry args={[1.5, 0.4, 0.08]} />
                    <meshStandardMaterial
                      color="#dc2626"
                      emissive="#dc2626"
                      emissiveIntensity={0.3}
                    />
                  </mesh>
                </group>
              </>
            );
          })()}
          <mesh position={[-buildingHalfWidth, wallHeight + 0.3, 0]}>
            <boxGeometry
              args={[0.8, 0.6, Math.abs(buildingFrontZ - buildingBackZ) - wallThickness * 2 + 0.5]}
            />
            <meshStandardMaterial
              color={trimColor}
              roughness={0.6}
              metalness={0.4}
              side={THREE.DoubleSide}
            />
          </mesh>

          {/* ========== RIGHT SIDE WALL (X+) with service egress ========== */}
          {/* Service egress opening in the wall, East Exit */}
          {(() => {
            const sideWallLength = Math.abs(buildingFrontZ - buildingBackZ) - wallThickness * 2;
            const doorWidth = 3;
            const doorHeight = 3;
            const doorZ = 0;
            const frontSegmentLength = sideWallLength / 2 - doorWidth / 2;
            const backSegmentLength = sideWallLength / 2 - doorWidth / 2;
            const frontSegmentZ = doorZ + doorWidth / 2 + frontSegmentLength / 2;
            const backSegmentZ = doorZ - doorWidth / 2 - backSegmentLength / 2;

            return (
              <>
                {/* Front section of right wall */}
                <mesh
                  position={[buildingHalfWidth, wallHeight / 2, frontSegmentZ]}
                  castShadow
                  receiveShadow
                >
                  <boxGeometry args={[wallThickness, wallHeight, frontSegmentLength]} />
                  <meshStandardMaterial
                    color={wallColor}
                    roughness={0.8}
                    metalness={0.2}
                    side={THREE.DoubleSide}
                  />
                </mesh>
                {/* Back section of right wall */}
                <mesh
                  position={[buildingHalfWidth, wallHeight / 2, backSegmentZ]}
                  castShadow
                  receiveShadow
                >
                  <boxGeometry args={[wallThickness, wallHeight, backSegmentLength]} />
                  <meshStandardMaterial
                    color={wallColor}
                    roughness={0.8}
                    metalness={0.2}
                    side={THREE.DoubleSide}
                  />
                </mesh>
                {/* Section above door opening */}
                <mesh
                  position={[buildingHalfWidth, doorHeight + (wallHeight - doorHeight) / 2, doorZ]}
                  castShadow
                  receiveShadow
                >
                  <boxGeometry args={[wallThickness, wallHeight - doorHeight, doorWidth]} />
                  <meshStandardMaterial
                    color={wallColor}
                    roughness={0.8}
                    metalness={0.2}
                    side={THREE.DoubleSide}
                  />
                </mesh>
                {/* East service egress, exterior side */}
                <group
                  position={[buildingHalfWidth + 0.3, 0, doorZ]}
                  rotation={[0, -Math.PI / 2, 0]}
                >
                  <mesh position={[0, doorHeight / 2, 0]} castShadow>
                    <boxGeometry args={[doorWidth + 0.3, doorHeight + 0.15, 0.15]} />
                    <meshStandardMaterial color="#374151" roughness={0.6} metalness={0.3} />
                  </mesh>
                  <mesh position={[0, doorHeight / 2, 0.08]}>
                    <boxGeometry args={[doorWidth - 0.3, doorHeight - 0.2, 0.1]} />
                    <meshStandardMaterial color="#1f2937" roughness={0.8} />
                  </mesh>
                  <mesh position={[-0.7, doorHeight / 2, 0.15]} castShadow>
                    <boxGeometry args={[1.2, doorHeight - 0.4, 0.08]} />
                    <meshStandardMaterial color="#dc2626" roughness={0.5} metalness={0.3} />
                  </mesh>
                  <mesh position={[0.7, doorHeight / 2, 0.15]} castShadow>
                    <boxGeometry args={[1.2, doorHeight - 0.4, 0.08]} />
                    <meshStandardMaterial color="#dc2626" roughness={0.5} metalness={0.3} />
                  </mesh>
                  <mesh position={[-0.7, doorHeight * 0.65, 0.2]}>
                    <boxGeometry args={[0.6, 0.8, 0.02]} />
                    <meshStandardMaterial
                      color="#1e3a5f"
                      transparent
                      opacity={0.7}
                      roughness={0.1}
                    />
                  </mesh>
                  <mesh position={[0.7, doorHeight * 0.65, 0.2]}>
                    <boxGeometry args={[0.6, 0.8, 0.02]} />
                    <meshStandardMaterial
                      color="#1e3a5f"
                      transparent
                      opacity={0.7}
                      roughness={0.1}
                    />
                  </mesh>
                  <mesh position={[-0.7, doorHeight * 0.4, 0.2]}>
                    <boxGeometry args={[0.8, 0.08, 0.05]} />
                    <meshStandardMaterial color="#fbbf24" roughness={0.85} />
                  </mesh>
                  <mesh position={[0.7, doorHeight * 0.4, 0.2]}>
                    <boxGeometry args={[0.8, 0.08, 0.05]} />
                    <meshStandardMaterial color="#fbbf24" roughness={0.85} />
                  </mesh>
                  <mesh position={[0, doorHeight + 0.4, 0.1]}>
                    <boxGeometry args={[1.5, 0.4, 0.08]} />
                    <meshStandardMaterial
                      color="#dc2626"
                      emissive="#dc2626"
                      emissiveIntensity={0.3}
                    />
                  </mesh>
                  <mesh position={[0, doorHeight + 0.7, 0.1]}>
                    <boxGeometry args={[0.6, 0.15, 0.1]} />
                    <meshStandardMaterial
                      color="#22c55e"
                      emissive="#22c55e"
                      emissiveIntensity={0.5}
                    />
                  </mesh>
                </group>
                {/* East service egress, interior side */}
                <group
                  position={[buildingHalfWidth - 0.3, 0, doorZ]}
                  rotation={[0, Math.PI / 2, 0]}
                >
                  <mesh position={[0, doorHeight / 2, 0]} castShadow>
                    <boxGeometry args={[doorWidth + 0.3, doorHeight + 0.15, 0.15]} />
                    <meshStandardMaterial color="#374151" roughness={0.6} metalness={0.3} />
                  </mesh>
                  <mesh position={[-0.7, doorHeight / 2, 0.15]} castShadow>
                    <boxGeometry args={[1.2, doorHeight - 0.4, 0.08]} />
                    <meshStandardMaterial color="#dc2626" roughness={0.5} metalness={0.3} />
                  </mesh>
                  <mesh position={[0.7, doorHeight / 2, 0.15]} castShadow>
                    <boxGeometry args={[1.2, doorHeight - 0.4, 0.08]} />
                    <meshStandardMaterial color="#dc2626" roughness={0.5} metalness={0.3} />
                  </mesh>
                  <mesh position={[-0.7, doorHeight * 0.65, 0.2]}>
                    <boxGeometry args={[0.6, 0.8, 0.02]} />
                    <meshStandardMaterial
                      color="#1e3a5f"
                      transparent
                      opacity={0.7}
                      roughness={0.1}
                    />
                  </mesh>
                  <mesh position={[0.7, doorHeight * 0.65, 0.2]}>
                    <boxGeometry args={[0.6, 0.8, 0.02]} />
                    <meshStandardMaterial
                      color="#1e3a5f"
                      transparent
                      opacity={0.7}
                      roughness={0.1}
                    />
                  </mesh>
                  <mesh position={[-0.7, doorHeight * 0.4, 0.2]}>
                    <boxGeometry args={[0.8, 0.08, 0.05]} />
                    <meshStandardMaterial color="#fbbf24" roughness={0.85} />
                  </mesh>
                  <mesh position={[0.7, doorHeight * 0.4, 0.2]}>
                    <boxGeometry args={[0.8, 0.08, 0.05]} />
                    <meshStandardMaterial color="#fbbf24" roughness={0.85} />
                  </mesh>
                  <mesh position={[0, doorHeight + 0.4, 0.1]}>
                    <boxGeometry args={[1.5, 0.4, 0.08]} />
                    <meshStandardMaterial
                      color="#dc2626"
                      emissive="#dc2626"
                      emissiveIntensity={0.3}
                    />
                  </mesh>
                </group>
              </>
            );
          })()}
          <mesh position={[buildingHalfWidth, wallHeight + 0.3, 0]}>
            <boxGeometry
              args={[0.8, 0.6, Math.abs(buildingFrontZ - buildingBackZ) - wallThickness * 2 + 0.5]}
            />
            <meshStandardMaterial
              color={trimColor}
              roughness={0.6}
              metalness={0.4}
              side={THREE.DoubleSide}
            />
          </mesh>
        </>
      )}

      {/* CORNER COLUMNS REMOVED - were causing visual protrusion issues */}

      {/* Kerb and edge channel where the site hardstanding meets the grass. */}
      <PerimeterKerb />

      {/* ========== PERIMETER FENCE ========== */}
      {/* Fence around property - with gate openings for truck access */}
      {/* Shipping road at x=20 (width 16, spans x=12-28), Receiving road at x=-20 (spans x=-28 to -12) */}
      <group>
        {/* Front fence (Z+) - left section (ends before receiving road area) */}
        <FenceSection start={[-95, 0, 85]} end={[-32, 0, 85]} />
        {/* Front fence - right section (starts after shipping road area) */}
        <FenceSection start={[32, 0, 85]} end={[95, 0, 85]} />

        {/* Back fence (Z-) - left section (ends before receiving road area) */}
        <FenceSection start={[-95, 0, -85]} end={[-32, 0, -85]} />
        {/* Back fence - right section (starts after shipping road area) */}
        <FenceSection start={[32, 0, -85]} end={[95, 0, -85]} />

        {/* Canal pedestrian gate, aligned with the bridge-to-mill footway. */}
        {/* The side sections leave their corner posts to the front and back
            sections, so no corner carries two posts in one spot. */}
        <FenceSection start={[-95, 0, -85]} end={[-95, 0, -51.8]} sharedStart />
        <FenceSection start={[-95, 0, -48.2]} end={[-95, 0, 85]} sharedEnd />

        {/* Right fence (X+) */}
        <FenceSection start={[95, 0, -85]} end={[95, 0, 85]} sharedStart sharedEnd />

        {/* Gate posts - front entrance (at fence gap edges) */}
        {[-32, 32].map((x, i) => (
          <group key={`gate-front-${i}`} position={[x, 0, 85]}>
            <mesh position={[0, 1.5, 0]} castShadow>
              <boxGeometry args={[0.4, 3, 0.4]} />
              <meshStandardMaterial color="#263238" roughness={0.5} metalness={0.4} />
            </mesh>
            <mesh position={[0, 3.2, 0]} castShadow>
              <sphereGeometry args={[0.25, 8, 8]} />
              <meshStandardMaterial color="#37474f" roughness={0.4} metalness={0.5} />
            </mesh>
          </group>
        ))}

        {/* Gate posts - back entrance (at fence gap edges) */}
        {[-32, 32].map((x, i) => (
          <group key={`gate-back-${i}`} position={[x, 0, -85]}>
            <mesh position={[0, 1.5, 0]} castShadow>
              <boxGeometry args={[0.4, 3, 0.4]} />
              <meshStandardMaterial color="#263238" roughness={0.5} metalness={0.4} />
            </mesh>
            <mesh position={[0, 3.2, 0]} castShadow>
              <sphereGeometry args={[0.25, 8, 8]} />
              <meshStandardMaterial color="#37474f" roughness={0.4} metalness={0.5} />
            </mesh>
          </group>
        ))}
      </group>

      {/* ========== GROUND PLANE EXTENSION ========== */}
      {/* DISABLED: Now handled by unified TerrainGround system above */}
      {/* Old polygon-offset surfaces removed to eliminate z-fighting */}

      {/* ========== ACCESS ROADS FOR TRUCKS ========== */}
      {/* Front road (shipping trucks) - extends from z=135 to z=280 */}
      {/* Edge lines for both valley roads, tapered into the tunnel openings. */}
      {VALLEY_ROAD_EDGE_LINES.map((segment, index) => (
        <ApproachEdgeLine key={index} segment={segment} />
      ))}
      <group position={[20, 0, 195]}>
        {/* Road surface - DISABLED: handled by TerrainGround */}
        {/* Center dashed line - yellow */}
        {Array.from({ length: 17 }).map((_, i) => (
          <mesh
            key={`front-dash-${i}`}
            position={[0, EXTERIOR_LAYERS.groundOverlay, -75 + i * 10]}
            rotation={[-Math.PI / 2, 0, 0]}
            renderOrder={RENDER_ORDER.floorMarkings}
            receiveShadow
          >
            <planeGeometry args={[0.25, 5]} />
            <meshStandardMaterial
              {...ROAD_PAINT_YELLOW}
              polygonOffset
              polygonOffsetFactor={POLYGON_OFFSET.exteriorOverlay.factor}
              polygonOffsetUnits={POLYGON_OFFSET.exteriorOverlay.units}
            />
          </mesh>
        ))}
        {/* Grass shoulders - DISABLED: handled by TerrainGround */}
      </group>

      {/* Back road (receiving trucks) - extends from z=-135 to z=-280 */}
      <group position={[-20, 0, -195]}>
        {/* Road surface - DISABLED: handled by TerrainGround */}
        {/* Edge lines: VALLEY_ROAD_EDGE_LINES, above. */}
        {/* Center dashed line - yellow */}
        {Array.from({ length: 17 }).map((_, i) => (
          <mesh
            key={`back-dash-${i}`}
            position={[0, EXTERIOR_LAYERS.groundOverlay, -75 + i * 10]}
            rotation={[-Math.PI / 2, 0, 0]}
            renderOrder={RENDER_ORDER.floorMarkings}
            receiveShadow
          >
            <planeGeometry args={[0.25, 5]} />
            <meshStandardMaterial
              {...ROAD_PAINT_YELLOW}
              polygonOffset
              polygonOffsetFactor={POLYGON_OFFSET.exteriorOverlay.factor}
              polygonOffsetUnits={POLYGON_OFFSET.exteriorOverlay.units}
            />
          </mesh>
        ))}
        {/* Grass shoulders - DISABLED: handled by TerrainGround */}
      </group>

      {/* ========== ROAD BRIDGE OVER RIVER CANYON ========== */}
      {/* Back road crosses river at z=-145, road centered at x=-20 */}
      <RoadRiverBridge />

      {/* ========== CHECKPOINT BARRIERS AT TRUCK BAY ENTRANCES ========== */}
      {/* Front checkpoint - shipping dock entrance (on the road at z=110) */}
      <CheckpointBarrier
        position={[20, 0, 110]}
        rotation={0}
        label="SHIPPING"
        checkpointType="shipping"
      />

      {/* Back checkpoint - receiving dock entrance (on the road at z=-110) */}
      <CheckpointBarrier
        position={[-20, 0, -110]}
        rotation={Math.PI}
        label="RECEIVING"
        checkpointType="receiving"
      />

      {/* ========== PARKLAND AREA (Front-right) - trees/benches use instanced versions ========== */}
      <group position={[75, 0, 100]}>
        {/* Grass disc DELETED. It sat at y=-0.15 with exteriorBase polygonOffset
            (authored against the old -0.02 ground datum) while TerrainGround
            renders at y=0.05 with a splat-mapped, textured grass channel: the
            disc was either fully buried - a draw call and a shadow receiver for
            nothing - or punching through as a flat untextured green patch on
            otherwise textured ground. Raising its Y is NOT the fix; that puts
            untextured green beside textured green and reintroduces the boundary
            seam the EXTERIOR_LAYERS comment block warns against. If a distinct
            parkland tint is wanted it belongs in
            terrain/splatMapGenerator.ts, which is the terrain owner's file. */}

        {/* Trees and benches now rendered via instanced components */}

        {/* Parkland path. Ground datum with `exteriorTop`, per the block comment
            on the grass disc above: the 0.15 it replaces was authored against
            `TerrainGround`'s old 0.05 default and stood 17 cm over grass the
            terrain splat already paints. */}
        <mesh
          position={[0, EXTERIOR_LAYERS.ground, -12]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
        >
          <planeGeometry args={[3, 8]} />
          <meshStandardMaterial
            color="#c9ced2"
            roughness={0.85}
            map={TARMAC_PATH_MAP}
            roughnessMap={TARMAC_PATH_ROUGHNESS}
            polygonOffset
            polygonOffsetFactor={POLYGON_OFFSET.exteriorTop.factor}
            polygonOffsetUnits={POLYGON_OFFSET.exteriorTop.units}
          />
        </mesh>
      </group>
      {/* Front parkland instanced trees/benches (absolute positions) */}
      <SimpleTreeInstances trees={FRONT_PARKLAND_TREES} />
      <ParkBenchInstances benches={FRONT_PARKLAND_BENCHES} />

      {/* ========== SMALL OFFICE BUILDINGS ========== */}
      {/* Admin office - front left outside fence */}
      <SmallOffice position={[-45, 0, 110]} size={[14, 7, 10]} rotation={0} />
      <GroundBlob position={[-45, 110]} scale={19} scaleZ={15} />

      {/* Security/visitor office - near front gate */}
      <group position={[-25, 0, 115]}>
        <GroundBlob position={[0, 0]} scale={9.5} scaleZ={8.5} />
        <mesh position={[0, 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[6, 4, 5]} />
          <meshStandardMaterial color="#607d8b" {...OUTBUILDING_SURFACE} />
        </mesh>
        <mesh position={[0, 4.3, 0]} castShadow>
          <boxGeometry args={[6.5, 0.5, 5.5]} />
          <meshStandardMaterial color="#455a64" {...OUTBUILDING_SURFACE} />
        </mesh>
        <ServiceBuildingCraft kind="security" />
        {/* Window */}
        <mesh position={[0, 2.2, 2.55]}>
          <planeGeometry args={[4, 2]} />
          <meshStandardMaterial color="#90caf9" metalness={0.4} roughness={0.2} />
        </mesh>
        {/* Opaque painted enamel, seated above the window and below the roof. */}
        <mesh position={[0, 3.6, 2.535]} castShadow receiveShadow>
          <boxGeometry args={[2.85, 0.76, 0.07]} />
          <meshStandardMaterial color="#173c45" roughness={0.74} />
        </mesh>
        <BusinessBrandMark
          brand="security"
          width={2.75}
          height={0.71}
          position={[0, 3.6, 2.578]}
          backlit={false}
        />
      </group>

      {/* Maintenance shed - back area */}
      <group
        position={[...SERVICE_BUILDING_ENVELOPES.maintenance.position]}
        name="maintenance-shed"
      >
        <GroundBlob position={[0, 0]} scale={14} scaleZ={12} />
        <mesh position={[0, 2.5, 0]} castShadow receiveShadow>
          <boxGeometry args={[10, 5, 8]} />
          <meshStandardMaterial color="#6d4c41" {...OUTBUILDING_SURFACE} />
        </mesh>
        <ServiceBuildingCraft kind="maintenance" />
        <ServiceEntranceLighting site="maintenance" />
      </group>

      {/* ========== STREET LAMPS ========== */}
      {[
        [-50, 80],
        [50, 80],
        [-50, -80],
        [50, -80],
        [-90, 0],
        [90, 0],
      ].map(([x, z], i) => (
        <group key={`lamp-${i}`} position={[x, 0, z]}>
          <GroundBlob position={[0, 0]} scale={2.4} />
          <ExteriorLampPool radius={7} />
          {/* Pole */}
          <mesh position={[0, 3, 0]} castShadow>
            <cylinderGeometry args={[0.1, 0.15, 6, 8]} />
            <meshStandardMaterial color="#37474f" roughness={0.68} metalness={0.12} />
          </mesh>
          {/* Lamp head */}
          <mesh position={[0, 6.2, 0]}>
            <cylinderGeometry args={[0.4, 0.3, 0.5, 8]} />
            <meshStandardMaterial color="#263238" roughness={0.5} metalness={0.4} />
          </mesh>
          {/* Light bulb area */}
          <mesh position={[0, 5.9, 0]} material={EXTERIOR_LAMP_LENS_MATERIAL}>
            <cylinderGeometry args={[0.25, 0.35, 0.3, 8]} />
          </mesh>
        </group>
      ))}

      {/* ========== PARKING AREA MARKINGS (Front) ========== */}
      <group position={[60, EXTERIOR_LAYERS.groundOverlay, 70]}>
        {[0, 1, 2, 3, 4].map((i) => (
          <mesh
            key={`parking-${i}`}
            position={[i * 4 - 8, 0, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            renderOrder={RENDER_ORDER.floorMarkings}
            receiveShadow
          >
            <planeGeometry args={[0.15, 5]} />
            <meshStandardMaterial
              {...ROAD_PAINT_WHITE}
              polygonOffset
              polygonOffsetFactor={POLYGON_OFFSET.exteriorOverlay.factor}
              polygonOffsetUnits={POLYGON_OFFSET.exteriorOverlay.units}
            />
          </mesh>
        ))}
      </group>

      {/* ========== GAS STATION ========== */}
      <GasStation position={[...GAS_STATION_SITE.position]} rotation={0} />
      <StationAccess />
      {/* Shop block contact shadow. The station's own canopy columns are an
          InstancedMesh inside GasStationInstanced and are thin enough that the
          real sun shadow carries them on high/ultra. */}
      <GroundBlob position={[-97, 140]} scale={11} scaleZ={13} />

      {/* Caravan parked behind gas station */}
      <Caravan position={[-100, 0, 125]} rotation={0.3} color="#f5e6d3" />

      {/* ========== BUS STOP ========== */}
      {/* European-style bus shelter on shipping road, past checkpoint, near farm */}
      <BusStop position={[...BUS_SHELTER_SITE.position]} rotation={BUS_SHELTER_SITE.rotation} />

      {/* ========== VISITOR PARKING LOT WITH CUTE CARS ========== */}
      {/* Parking lot positioned outside east fence (fence is at x=95) */}
      <ParkingLot position={[120, 0, 50]} rows={2} spotsPerRow={6} rotation={0} />

      {/* ========== RIVERSIDE RAILWAY (constants/railwayLayout.ts) ========== */}
      {/* Riverside station stands where the Victorian road tunnel did. That
          tunnel's brick facade now faces the line at both foothill portals. */}
      {RAILWAY_PORTALS.map((portal) => (
        <RailwayTunnelMouth key={portal.id} position={portal.position} rotation={portal.rotation} />
      ))}
      <RailwayTrack />
      <RailwayStation />
      <RailwayTrain />
      {/* The forecourt between the car park kerb and the booking hall. */}
      <Hardstanding
        position={[
          (RAILWAY_STATION.forecourt.minX + RAILWAY_STATION.forecourt.maxX) / 2,
          0,
          (RAILWAY_STATION.forecourt.minZ + RAILWAY_STATION.forecourt.maxZ) / 2,
        ]}
        size={[
          RAILWAY_STATION.forecourt.maxX - RAILWAY_STATION.forecourt.minX,
          RAILWAY_STATION.forecourt.maxZ - RAILWAY_STATION.forecourt.minZ,
        ]}
      />
      {/* Contact shade at the station's street front, as every other building
          here has, so it still sits down on the low tier without shadows. */}
      <GroundBlob
        position={[
          (RAILWAY_STATION.building.minX + RAILWAY_STATION.building.maxX) / 2,
          (RAILWAY_STATION.building.minZ + RAILWAY_STATION.building.maxZ) / 2,
        ]}
        scale={RAILWAY_STATION.building.maxX - RAILWAY_STATION.building.minX + 5}
        scaleZ={RAILWAY_STATION.building.maxZ - RAILWAY_STATION.building.minZ + 5}
      />
      {RAILWAY_LAMPS.map(([x, y, z, pool]) => (
        <PathLamp
          key={`railway-lamp-${x}-${z}`}
          name="railway-lamp"
          position={[x, y, z]}
          style="victorian"
          poolRadius={pool}
        />
      ))}

      {/* Truck road tunnels at each end of the valley (v0.30 blocky design). */}
      {Object.values(SITE_LAYOUT.roadTunnels).map((tunnel) => (
        <RoadTunnel key={tunnel.id} position={tunnel.position} rotation={tunnel.rotation} />
      ))}
      {/* No east portal road: Riverside station replaced the east truck tunnel
          (2026-11-03, D-018), so the old connector and its continuation would
          run into the station's front wall. */}

      {/* The railway road (D-047), from the car park's south kerb past the
          mill's south frontage and the farm to a T junction on the valley road
          at z 156. It replaced the car park stub and the gate road, which
          stopped in the grass at the yard's kerb corner. IT MUST STOP AT THE
          LOT, NOT CROSS IT: an earlier road ran through the middle of
          `ParkingLot` at the same datum and drew over its bay markings. */}
      <RailwayRoad />

      {/* A few extra parked cars near the gas station for variety, on a layby
          rather than in the field they were standing in. */}
      <Hardstanding position={[-70, 0, 125.5]} size={[17, 7]} />
      <CuteCar
        position={[-75, 0, 125]}
        rotation={Math.PI * 0.9}
        color="#3b82f6"
        style="hatchback"
      />
      <CuteCar position={[-70, 0, 125]} rotation={Math.PI * 1.1} color="#f59e0b" style="sedan" />
      <CuteCar position={[-65, 0, 126]} rotation={Math.PI} color="#22c55e" style="suv" />

      {/* ========== NISSEN HUTS ========== */}
      {/* Storage hut near back fence */}
      <NissenHut {...SITE_LAYOUT.exteriorFeatures.nissenHuts[0]} />
      <GroundBlob position={[-75, -100]} scale={12} scaleZ={18} />
      {/* Equipment hut near side */}
      <NissenHut {...SITE_LAYOUT.exteriorFeatures.nissenHuts[1]} />
      <GroundBlob position={[85, -100]} scale={14} scaleZ={12} />

      {/* ========== OFFICE APARTMENT BUILDINGS ========== */}
      {/* Main office block - front left (moved right to not occlude kiosk parasol) */}
      <OfficeApartment position={[-78, 0, 95]} floors={4} rotation={0} />
      <GroundBlob position={[-78, 95]} scale={20} scaleZ={16} />
      {/* Smaller office block - back right. Doors (local +Z) face north onto
          the end of the tank-yard walkway and the east pond path; turned
          half round, they opened south onto the river bank's grass. */}
      <OfficeApartment position={[100, 0, -100]} floors={3} rotation={0} />
      <GroundBlob position={[100, -100]} scale={18} scaleZ={14} />

      {/* ========== ADDITIONAL SMALL BUILDINGS ========== */}
      {/* Weighbridge: a flush steel deck in the shipping trucks' inbound lane,
          ending at the checkpoint's stop line, and its office on a kerbed
          island beside it (exterior/Weighbridge.tsx). */}
      <Weighbridge />

      {/* Substation */}
      <group position={[-70, 0, -60]} name="site-substation">
        <GroundBlob position={[0, 0]} scale={8} scaleZ={7} />
        <mesh position={[0, 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[5, 4, 4]} />
          <meshStandardMaterial color="#78909c" {...OUTBUILDING_SURFACE} />
        </mesh>
        <ServiceBuildingCraft kind="substation" />
        <ServiceEntranceLighting site="substation" />
      </group>

      {/* Instanced trees and benches for draw call optimization (~48 -> 7 draw calls) */}
      <SimpleTreeInstances trees={MAIN_EXTERIOR_TREES} />
      <ParkBenchInstances benches={MAIN_EXTERIOR_BENCHES} />

      {/* Second parkland area - back left (trees/benches use instanced versions) */}
      {/* Moved further from riverbank (was z=-110, now z=-90) */}
      <group position={[-85, 0, -90]}>
        {/* Second sub-terrain grass disc deleted for the same reason. */}
        {/* Trees and bench now rendered via instanced components */}
      </group>
      {/* Parkland instanced trees/benches (absolute positions) */}
      <SimpleTreeInstances trees={PARKLAND_TREES} />
      <ParkBenchInstances benches={PARKLAND_BENCHES} />

      {/* ========== WATER FEATURES & WATERWAY INFRASTRUCTURE ========== */}
      {/* Historically, grain mills were built near waterways for power and transport */}

      {/* Industrial Canal - West side (for barge transport of grain and flour) */}
      {/* Extended to connect with the branch canal at z=-110 */}
      <Canal {...SITE_LAYOUT.exteriorFeatures.canal} />

      {/* Cute English narrowboat moored on the canal */}
      <CanalBoat position={[...CANAL_BOAT_BERTH.position]} rotation={0} />

      {/* Canal Lock Gate - controls water level for barge access */}
      <LockGate position={[-145, 0, 50]} width={10} rotation={0} />

      {/* Wooden docks removed - were floating in canal */}

      {/* Footbridge over canal - connects factory area to west */}
      {/* Rotation=PI/2 to span across canal (east-west) rather than along it */}
      <FootBridge
        position={[-145, 0, -50]}
        length={14}
        width={2.5}
        rotation={Math.PI / 2}
        style="wooden"
      />

      {/* Lake in front-right area - scenic water feature */}
      <Lake
        position={SITE_LAYOUT.exteriorFeatures.lake.position}
        size={[...SITE_LAYOUT.exteriorFeatures.lake.size]}
      />

      {/* Taco truck on the station forecourt beside the car park, its hatch
          facing the lot, with the picnic shelter beyond it. */}
      <FoodTruck
        position={[...RAILWAY_STATION.foodTruck.position]}
        rotation={RAILWAY_STATION.foodTruck.rotation}
        color="#ff6b6b"
        name="TACOS"
      />
      <BrickCarport
        position={[...RAILWAY_STATION.shelter.position]}
        rotation={RAILWAY_STATION.shelter.rotation}
        size={[...RAILWAY_STATION.shelter.size]}
      />

      {/* River segment - runs along the back boundary */}
      <River />

      {/* Small decorative pond near the front office buildings */}
      <Pond {...SITE_LAYOUT.exteriorFeatures.ponds[0]} />

      {/* The canal finds, fished out onto the west bank beside the walk (D-046). */}
      <CanalTrolley />
      <CanalBicycle />

      {/* Cute kiosk cafe by the pond - facing toward the water */}
      <KioskCafe position={[-108, 0, 105]} rotation={Math.PI} />
      {/* Same shared lens/pool as the park paths, with no additional light or shadow map. */}
      <group name="cafe-court-lantern">
        <PathLamp position={[...CAFE_COURT_LANTERN]} style="victorian" />
      </group>

      <CanalRiverOutlet />

      {/* Additional smaller pond near back parkland - moved away from river canyon */}
      <Pond {...SITE_LAYOUT.exteriorFeatures.ponds[1]} />

      {/* ========== LANDMARKS ========== */}

      {/* Fairytale Castle moved to MillScene (Global Landmark) */}

      {/* ========== INDUSTRIAL STRUCTURES ========== */}

      {/* Loading dock canopies - FRONT (shipping) and BACK (receiving) */}
      {LOADING_DOCK_CANOPIES.map((canopy) => (
        <LoadingDockCanopy
          key={canopy.position[2]}
          position={[...canopy.position]}
          width={canopy.width}
          depth={canopy.depth}
          rotation={canopy.rotation}
        />
      ))}

      {/* The elevator feeds the same five bins used by the production model. */}
      <GrainElevator position={[...SITE_LAYOUT.bulkStorage.elevator.position]} />
      <ConveyorBridge
        start={[...BULK_STORAGE_GALLERY.head]}
        end={[...BULK_STORAGE_GALLERY.nearBin]}
      />
      <ConveyorBridge
        start={[...BULK_STORAGE_GALLERY.nearBin]}
        end={[...BULK_STORAGE_GALLERY.farBin]}
      />

      {/* Utility compounds use the site-layout anchors as their sole placement
          authority, including containment, access control and safety clearance. */}
      <UtilityTankFarm />
      <PropaneSafetyCompound />
      {/* The grain intake grate and slot drains on the apron east of the silo
          pad (serviceYardDressingLayout.ts). */}
      <YardIntake />

      {/* ========== PATHS & WALKWAYS ========== */}

      {/* Main path from factory front gate to canal towpath. The paved run
          stops at the gravel leg's east edge (x -128.75) and the gravel leg
          takes the whole corner (from z 86.5): both ran to the centreline
          point (-130, 85), which overlapped 1.9 m^2 of two -2 surfaces and
          left the outer corner bare. */}
      <GravelPath start={[-95, 0, 85]} end={[-128.75, 0, 85]} width={3} type="paved" />
      <GravelPath {...CANAL_WEST_PATH} type="gravel" />

      {/* Path to the lake area */}
      <GravelPath {...LAKE_APPROACH_NORTH} type="paved" />
      <GravelPath {...LAKE_APPROACH_SOUTH} type="paved" />
      <CurvedPath {...LAKE_APPROACH_TURN} />

      {/* Lakeside walking path - around the lake */}
      <CurvedPath {...LAKE_LOOP_PATH} />

      {/* Path from back gate to river */}
      {/* Painted across the receiving yard: the footbridge's landing stands in the
          yard, so its approach is a marked walkway on the concrete, not a strip of
          path tarmac laid over it (2026-11-03). */}
      <GravelPath {...RIVER_FOOTBRIDGE_APPROACH} type="walkway" />

      {/* Riverbank path removed - was crossing through river */}

      {/* Path to front pond, by way of the café court */}
      {FRONT_POND_APPROACH.map((leg) => (
        <GravelPath key={leg.start[0]} {...leg} type="gravel" />
      ))}
      <CurvedPath
        position={[-125, 0, 105]}
        radius={14}
        startAngle={0}
        endAngle={Math.PI * 1.5}
        width={1.8}
        type="gravel"
      />

      {/* Factory perimeter path - west side */}
      <GravelPath {...WEST_FACTORY_PATH} type="paved" />

      {/* No east perimeter path: the outdoor silo row (x 59-71, z 1-65) and the
          open grain elevator (z -47) stand on its old line at x 65. */}

      {/* Cross path at rear - behind factory */}
      <GravelPath start={[-65, 0, -60]} end={[65, 0, -60]} width={2} type="paved" />

      {/* Path to east pond */}
      <GravelPath start={[100, 0, -85]} end={EAST_POND_APPROACH} width={1.8} type="gravel" />

      {/* ========== PATH AMENITIES & FURNITURE ========== */}

      {/* Victorian lamps along the towpath's outer edge, in line with the
          crossing lamp at x -156.7; at x -155 they stood in its paving. */}
      {[80, 40, 0, -80].map((z) => (
        <PathLamp key={z} position={[-156.7, 0, z]} style="victorian" />
      ))}
      {/* Real light reaches the raised timber; Low keeps the shared glass and ground pools.
          Working if the two dry-bank fixtures leave both approach flights clear. */}
      {CANAL_CROSSING_LAMPS.map((lamp) => (
        <group key={lamp.id} name={`canal-crossing-${lamp.id}`}>
          <PathLamp
            name={`canal-crossing-${lamp.id}-fixture`}
            position={lamp.position}
            style="victorian"
            poolRadius={CANAL_CROSSING_LIGHT.poolRadius}
          />
          {realCrossingLights && (
            <ExteriorPointLight
              name={`canal-crossing-${lamp.id}-light`}
              position={[
                lamp.position[0],
                lamp.position[1] + CANAL_CROSSING_LIGHT.height,
                lamp.position[2],
              ]}
              intensity={CANAL_CROSSING_LIGHT.intensity}
              distance={CANAL_CROSSING_LIGHT.distance}
              color={CANAL_CROSSING_LIGHT.color}
            />
          )}
        </group>
      ))}

      {/* Modern lamps along factory paths */}
      {WEST_FACTORY_PATH_LAMPS.map((position) => (
        <PathLamp
          key={position[2]}
          name={`factory-west-path-lamp-${position[2]}`}
          position={position}
          style="modern"
          poolRadius={WEST_FACTORY_PATH_POOL_RADIUS}
        />
      ))}
      {/* Silo-yard lamp on the apron; its twin at z 30 stood inside a silo. */}
      <PathLamp position={[65, 0, -30]} style="modern" />

      {/* Lamps around lake */}
      <PathLamp position={[98, 0, 120]} style="victorian" />
      <PathLamp position={[142, 0, 120]} style="victorian" />
      <PathLamp position={[120, 0, 142]} style="victorian" />

      {/* Lamps along river path - moved back from canyon edge */}
      <WestRiverPathLamp />
      <PathLamp position={[0, 0, -110]} style="modern" />
      <PathLamp position={[60, 0, -110]} style="modern" />

      {/* Mooring bollards on the east wall's coping (x -139.5..-138.5, top
          1.05). At x -137/-138 they stood in the canal walk's paving, a metre
          below and clear of the water they were meant to serve. */}
      {[-25, -15, 15, 25].map((z) => (
        <Bollard key={z} position={[-139, CANAL_COPING_TOP, z]} type="wood" />
      ))}
      <Bollard position={[-139, CANAL_COPING_TOP, -32]} type="metal" />
      <Bollard position={[-139, CANAL_COPING_TOP, 32]} type="metal" />

      {/* Information signs, beside the walks rather than in them. A sign
          faces +z at rotation 0; each now faces the walk it serves (the
          canal, lake and dock boards showed their backs to them). */}
      <InfoSign position={[-156.9, 0, 85]} text="CANAL" rotation={Math.PI / 2} />
      <InfoSign position={[95, 0, 115]} text="LAKE" rotation={Math.PI / 2} />
      <InfoSign position={[10, 0, -110]} text="RIVER" rotation={0} />
      <InfoSign position={[-134.6, 0, -45]} text="DOCK" rotation={-Math.PI / 2} />

      {/* Picnic area by the lake */}
      <PicnicTable position={[145, 0, 105]} rotation={Math.PI / 6} />
      <PicnicTable position={[150, 0, 130]} rotation={-Math.PI / 4} />
      <WasteBin position={[148, 0, 118]} />

      {/* Picnic area by canal, on the open bank north of the bin. At
          (-160, 60) it stood on Pearl Cottage's front-garden paving, behind
          the garden hedge, where the walk could not reach it. */}
      <PicnicTable position={[-161.5, 0, 77]} rotation={Math.PI / 2} />
      <WasteBin position={[-158, 0, 70]} />

      {/* Benches along paths - now rendered via instanced components above */}

      <LandscapeDressing />
      <WorldPublicRealm />
      {/* Hedges bordering paths */}
      {PATH_HEDGES.map((hedge) => (
        <HedgeRow
          key={`${hedge.start[0]}-${hedge.start[2]}`}
          start={hedge.start}
          end={hedge.end}
          height={hedge.height}
          width={hedge.width}
        />
      ))}
      <RiverbankHedge />

      {/* Trees along waterways, by river, and by lake - now rendered via instanced components above */}
    </group>
  );
};

export default FactoryExterior;
