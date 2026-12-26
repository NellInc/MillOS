/**
 * Start every startup-world download at App load, in parallel.
 *
 * WHY: the complete world sits under ONE Suspense boundary (App.tsx, the
 * `<Suspense fallback={<CoreScenePreview />}>` around the authored scene), and
 * that is deliberate: world-ready means the whole site has resolved, so nothing
 * pops in behind the cover. But each loader hook that suspends throws away the
 * whole uncommitted render, React retries from the boundary when that one
 * promise resolves, and the retry reaches exactly one more uncached hook before
 * it suspends again. React's sibling prerender never finishes, because the
 * previous asset's ping (5-180 ms) arrives long before a 1-2.5 s world render
 * does. A 2026-10-19 cold-load trace measured 25 such waves, 37 s of React
 * render work and world-ready at 46.4 s, with every asset itself fetching in
 * under 0.2 s.
 *
 * Preloading through the hooks' OWN caches removes the serial discovery: when
 * the render reaches a hook, its entry is already in flight or resolved.
 * suspend-react keys every entry on [LoaderClass, url] (fiber's useLoader), so:
 *   useDracoGLTF(path)               <- preloadDracoModel(path)
 *   useTexture(url), useLoader(TextureLoader, url) <- useLoader.preload(TextureLoader, url)
 *   useTexture([albedo, normal, roughness]) <- preload the same ordered array
 *   useLoader(FileLoader, url)       <- useLoader.preload(FileLoader, url)
 * Every request still passes through THREE.DefaultLoadingManager, so the
 * readiness counts (startupReadiness.ts) see each one; readiness is unchanged.
 *
 * WHAT IS LISTED: the assets a cold load at Medium requested before
 * world-ready, by their owning constants (a renamed file fails typecheck, a
 * missing one fails startupAssetPreload.test.ts). An asset that is mounted at
 * startup but missing here is not a bug, only one re-render wave of delay; an
 * asset listed here that 404s IS one (it raises a startup error), and an asset
 * listed here that is never mounted costs a download. Keep it to the startup set.
 *
 * This module is imported by App.tsx, so it must not import scene modules: the
 * URL tables live in dependency-free leaves for exactly this reason.
 */
import * as THREE from 'three';
import { useLoader } from '@react-three/fiber';
import { preloadDracoModel } from './dracoLoader';
import { artOn, type ArtEntry } from '../runtime/artSwitches';
import { MINERAL_KINDS, mineralTextureUrls } from '../constants/mineralTextureUrls';
import {
  CREATURE_ASSET_PATHS,
  GENERATED_ASSET_PATHS,
  MODEL_PATHS,
  type CreatureId,
  type GeneratedAssetId,
} from './modelLoader';
import {
  BUSINESS_BRANDS,
  CIVIC_PRIVET_TEXTURE_URL,
  HERITAGE_PRINT_ART,
  STATION_RETAIL_ART,
  STATION_SOUVENIR_ART,
  TACO_SIGN_URL,
  WORKER_ASSET_PATHS,
} from '../constants/worldAssetUrls';
import {
  CIVIC_SHADOW_BAKE_READY,
  CIVIC_SHADOW_DEPTH_URL,
  CIVIC_SHADOW_METADATA_URL,
} from '../constants/civicSquareLighting';

/** In the order the cold-load trace first requested them. */
const STARTUP_GENERATED_MODELS: readonly GeneratedAssetId[] = [
  // Factory shell, machines, spouting and yard (first world render).
  'cityMasonryUnit',
  'factorySteelUnit',
  'factoryConcreteUnit',
  'machineSiloUnit',
  'machineMillUnit',
  'machineSifterUnit',
  'machinePackerUnit',
  'spoutingFlangeUnit',
  'spoutingColumnUnit',
  'spoutingCrossbeamUnit',
  'flourSackUnit',
  'dockLevelerLip',
  'dockLevelerPlate',
  'dockDoorFrame',
  'dockShelterFrame',
  'dockShelterSide',
  'dockShelterTop',
  'wheelChockBody',
  'yardManifestBody',
  'yardBumperBody',
  'dockBumperRubber',
  'yardSafetyMirrorBody',
  'yardExtinguisherBody',
  'yardMaintenanceBody',
  'yardTelemetryBody',
  // The truck cab and trailer are built in code (truckbay/truckCabBody.ts);
  // their two glbs are no longer drawn, so they are not fetched at startup.
  'forkliftChassisUnit',
  // Perimeter, park, travel stop and roadside.
  'fencePostUnit',
  'fenceRailUnit',
  'checkpointBooth',
  'parkTrunkUnit',
  'parkCanopyZeroUnit',
  'parkCanopyOneUnit',
  'parkBench',
  'smallOffice',
  'stationWallUnit',
  'stationRoofUnit',
  'stationCounter',
  'stationRegister',
  'stationCardReader',
  'stationShelving',
  'stationDrinksCabinet',
  'stationCoffeeMachine',
  'stationSlushieMachine',
  'stationGrill',
  'stationMagazineRack',
  'stationCanopy',
  'fuelPumpShell',
  'stationSignPoleUnit',
  'stationSignCabinetUnit',
  'caravan',
  'busShelter',
  'cuteCarSedan',
  'cuteCarHatchback',
  'cuteCarPickup',
  'cuteCarSuv',
  'parkCanopyTwoUnit',
  'victorianPortalUnit',
  // InstancedFoliage keeps each species' leaf-cloud geometry for crown shading.
  'oakTrunkUnit',
  'nissenHut',
  'officeApartment',
  'officeApartmentThree',
  'canalBoat',
  'lockGateStructure',
  'woodenFootbridge',
  'foodTruck',
  'brickCarport',
  'picnicTable',
  'cupidAuthoredBody',
  'kioskCafe',
  'pathLampVictorian',
  'dockCanopyStructure',
  'bridgeHousingUnit',
  'bridgeSupportUnit',
  'pathLampModern',
  'woodenBollard',
  'metalBollard',
  'infoSign',
  'wasteBin',
  'hedgeUnit',
  // Castle, farm and village.
  'castle',
  'barn',
  'coop',
  'farmhouse',
  'gardenbed',
  // No 'drainagePipeUnit': no DrainageCulvert is placed (D-040).
  'fence',
  'windmill',
  'watertrough',
  'haybale',
  'pineTrunkUnit',
  'church',
  'townhall',
  'pub',
  'school',
  'forge',
  'shop',
  'wishingwell',
  'marketstall',
  'fountain',
  'duckpond',
  'postbox',
  'birchTrunkUnit',
  // ProcFloraDressing's independent Suspense boundaries used to begin
  // decoding only at the end of the first full scene traversal.
  'ptgEnglishOak',
  'ptgEnglishOakOld',
  'ptgSilverBirch',
  'ptgSilverBirchTall',
  'ptgWeepingWillow',
  'ptgAppleTree',
  'ptgEuropeanBeech',
  'ptgEuropeanRowan',
  'ptgCommonHazel',
  'ptgDogRose',
  'ptgBlackthorn',
  'ptgLadyFern',
  'ptgAutumnFern',
  'ptgFallenOakLog',
  'ptgMossyFallenTimber',
  'ptgFlyAgaric',
  'ptgYellowFlagIris',
  'ptgMarshMarigold',
  'ptgOxeyeDaisy',
  'ptgEnglishBluebell',
  'ptgCommonPoppy',
  'ptgWildDaffodil',
  'ptgCornflower',
  'ptgCommonYarrow',
  'ptgGraniteBoulder',
  'ptgRiverBasalt',
];

/**
 * Listed models that an art entry builds in code instead. With the entry on
 * nothing draws the file, so it is not fetched either.
 */
const BUILT_IN_CODE: Partial<Record<GeneratedAssetId, ArtEntry>> = {
  church: 'F4',
  haybale: 'finFields',
  canalBoat: 'E8boat',
  machineMillUnit: 'B10',
  machineSifterUnit: 'B10',
  machinePackerUnit: 'B10',
  spoutingColumnUnit: 'B9',
  spoutingCrossbeamUnit: 'B9',
  flourSackUnit: 'B2',
  dockLevelerLip: 'B14',
  dockLevelerPlate: 'B14',
  dockDoorFrame: 'B14',
  yardSafetyMirrorBody: 'B14',
  parkTrunkUnit: 'E2',
  parkCanopyZeroUnit: 'E2',
  parkCanopyOneUnit: 'E2',
  parkCanopyTwoUnit: 'E2',
  oakTrunkUnit: 'E2',
  birchTrunkUnit: 'E2',
  lockGateStructure: 'E8',
  foodTruck: 'D17',
  fencePostUnit: 'D18',
  fenceRailUnit: 'D18',
  shop: 'F2',
  dockCanopyStructure: 'finBrick',
  bridgeSupportUnit: 'B12',
  ptgLadyFern: 'E15',
  ptgAutumnFern: 'E15',
  ptgYellowFlagIris: 'E15',
  ptgMarshMarigold: 'E15',
  ptgEnglishBluebell: 'E15',
  ptgWildDaffodil: 'E15',
  ptgRiverBasalt: 'E15',
  infoSign: 'E16',
  wasteBin: 'E16',
  stationRegister: 'F13',
  stationCardReader: 'F13',
  stationSlushieMachine: 'F13',
  stationGrill: 'F13',
  stationMagazineRack: 'F13',
};

const isDrawn = (id: GeneratedAssetId): boolean => {
  const entry = BUILT_IN_CODE[id];
  return !entry || !artOn(entry);
};

/** Rigged animals, read through useDracoGLTF(CREATURE_ASSET_PATHS[id]). */
const STARTUP_CREATURES: readonly CreatureId[] = [
  'chicken',
  'pig',
  'cow',
  'sheep',
  'crow',
  'horse',
  'cat',
  'duck',
];

/**
 * Models only Medium and above mount: the authored forklift and its chassis
 * surface (ForkliftModel.tsx, Low renders CompactForklift) and the old
 * spouting's column and crossbeam (MillScene.tsx, `!isLowGraphics || greatFan`).
 */
const DETAIL_ONLY_MODELS: ReadonlySet<string> = new Set([
  MODEL_PATHS.forklift,
  GENERATED_ASSET_PATHS.forkliftChassisUnit,
  GENERATED_ASSET_PATHS.spoutingColumnUnit,
  GENERATED_ASSET_PATHS.spoutingCrossbeamUnit,
]);

/** The great spouts (B9) bring their flanges to Low as well. */
const mountsOnLow = (path: string): boolean =>
  !DETAIL_ONLY_MODELS.has(path) &&
  (artOn('B9') || path !== GENERATED_ASSET_PATHS.spoutingFlangeUnit);

/** Raster assets read through useTexture or useLoader by startup scenery. */
const STARTUP_TEXTURES: readonly string[] = [
  TACO_SIGN_URL,
  BUSINESS_BRANDS.mill.primary,
  BUSINESS_BRANDS.flourExpress.primary,
  BUSINESS_BRANDS.grainCo.primary,
  // The parked trailers' other two hauliers (HAULIERS in truckbay/HollowTrailer.tsx).
  BUSINESS_BRANDS.bakery.primary,
  BUSINESS_BRANDS.grocer.primary,
  BUSINESS_BRANDS.security.primary,
  BUSINESS_BRANDS.workshop.primary,
  STATION_RETAIL_ART,
  STATION_SOUVENIR_ART,
  BUSINESS_BRANDS.dino.fascia,
  BUSINESS_BRANDS.dino.pylon,
  HERITAGE_PRINT_ART.flour,
  HERITAGE_PRINT_ART.dino,
  HERITAGE_PRINT_ART.route,
  BUSINESS_BRANDS.electrical.primary,
  BUSINESS_BRANDS.cafe.primary,
  BUSINESS_BRANDS.townHall.primary,
  CIVIC_PRIVET_TEXTURE_URL,
  BUSINESS_BRANDS.inn.fascia,
  BUSINESS_BRANDS.inn.primary,
  BUSINESS_BRANDS.school.primary,
  BUSINESS_BRANDS.blacksmith.primary,
  BUSINESS_BRANDS.bakery.fascia,
  BUSINESS_BRANDS.butcher.fascia,
  BUSINESS_BRANDS.grocer.fascia,
  BUSINESS_BRANDS.greengrocer.primary,
  BUSINESS_BRANDS.cheesemonger.primary,
  BUSINESS_BRANDS.breadRolls.primary,
  BUSINESS_BRANDS.harvest.primary,
];

// CivicSquareLighting.tsx loads the baked atlas only when the bake is retained
// and this is not an export build; mirror that so no unused request is made.
const CIVIC_SHADOWS_LOADED =
  CIVIC_SHADOW_BAKE_READY && import.meta.env.VITE_CIVIC_BAKE_EXPORT !== '1';

export interface StartupAssetManifest {
  /** GLBs read through useDracoGLTF. */
  models: string[];
  /** Images read through useTexture or useLoader(TextureLoader). */
  textures: string[];
  /** Ordered lists read by one useTexture call per set. */
  textureSets: string[][];
  /** Text read through useLoader(FileLoader). */
  files: string[];
}

export function startupAssetManifest(quality: string): StartupAssetManifest {
  const models = [
    ...STARTUP_GENERATED_MODELS.filter(isDrawn).map((id) => GENERATED_ASSET_PATHS[id]),
    // The mill's cats (G3) are built in code too.
    ...STARTUP_CREATURES.filter((id) => id !== 'cat' || !artOn('G3')).map(
      (id) => CREATURE_ASSET_PATHS[id]
    ),
    MODEL_PATHS.forklift,
    WORKER_ASSET_PATHS.masculine,
    WORKER_ASSET_PATHS.feminine,
  ].filter((path) => quality !== 'low' || mountsOnLow(path));
  return {
    models,
    textures: [...STARTUP_TEXTURES, ...(CIVIC_SHADOWS_LOADED ? [CIVIC_SHADOW_DEPTH_URL] : [])],
    textureSets: quality === 'low' ? [] : MINERAL_KINDS.map(mineralTextureUrls),
    files: CIVIC_SHADOWS_LOADED ? [CIVIC_SHADOW_METADATA_URL] : [],
  };
}

let started = false;

/**
 * Queue every startup download once per page load. Returns false when an
 * earlier call already did. A quality change later needs no second pass: Low
 * only removes models, and anything a higher tier adds loads on demand.
 */
export function preloadStartupWorldAssets(quality: string): boolean {
  if (started) return false;
  started = true;
  const { models, textures, textureSets, files } = startupAssetManifest(quality);
  for (const path of models) preloadDracoModel(path);
  for (const url of textures) useLoader.preload(THREE.TextureLoader, url);
  // Preloading the URLs separately would populate different Suspense keys.
  for (const urls of textureSets) useLoader.preload(THREE.TextureLoader, urls);
  for (const url of files) useLoader.preload(THREE.FileLoader, url);
  return true;
}

export function resetStartupWorldAssetPreloadForTests(): void {
  started = false;
}
