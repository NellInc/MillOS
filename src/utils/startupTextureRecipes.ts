/**
 * Everything the startup bake runs: the `sharedMaterials.ts` recipes and the
 * scene chunk's own module-level textures. Keep free of React, materials and
 * DOM access: the bake worker imports it.
 */
import { SHARED_TEXTURE_BAKE_ORDER, SHARED_TEXTURE_RECIPES } from './sharedTextureRecipes';
import { SCENE_TEXTURE_RECIPES, type SceneTextureRecipeName } from './sceneTextureRecipes';
import { getBeltRubber } from '../components/conveyors/beltRubber';
import { hillCountryMaps } from '../components/environment/hillMaps';
import { stockPicture } from '../components/flow/grainPicture';
import { gardenSheet } from '../components/garden/gardenSheet';
import { getMachinePlateAtlas } from '../components/machines/machinePlateAtlas';
import { villageRoomSheet } from '../components/models/villageRoomPictures';
import { CASTLE_PENNANTS, flagPicture, PARISH_FLAG } from '../components/scenery/flagPicture';
import { valleySprays } from '../components/scenery/valleyTrees/spraySheet';
import { walkLetteringMap } from '../components/scenery/valleyWalk/walkFurniture';
import { getGroundCharacterTexture } from '../components/terrain/groundCharacter';
import { ashlarMaps } from '../components/village/square/hallAshlar';
import { squarePrint } from '../components/village/square/squarePrint';
import { baleTexture } from '../components/wheat/balePicture';
import { wheatGroundPicture } from '../components/wheat/soilPicture';
import { wheatAtlas } from '../components/wheat/wheatAtlas';
import { artOn, artTermsFrom, type ArtEntry } from '../runtime/artSwitches';
import { brickPathMaps } from '../textures/brickPath';
import { crushedBallastMap, crushedBallastNormal } from '../textures/crushedBallast';
import { groundMendMap } from '../textures/groundMends';
import { getMillSackPrint, getMillSackRelief } from '../textures/millSackPrint';
import { getPackingFlour } from '../textures/packingFlour';
import { pigWallowColour, pigWallowNormal, pigWallowRoughness } from '../textures/pigWallow';
import { yardPavingMaps } from '../textures/yardPaving';

/**
 * The printed mill sack's two sheets (`utils/millSack.ts`), about a second of painting.
 * Only the packing line (B2) and the goods van (E8wagon) use it: with both off it is
 * not baked. ART B2: becomes a plain recipe when either is on for good.
 */
const SACK_PRINT_RECIPE = (
  artOn('B2') || artOn('E8wagon')
    ? { millSackPrint: () => [getMillSackPrint(), getMillSackRelief()] }
    : {}
) as { millSackPrint: () => ReturnType<typeof getMillSackPrint>[] };

/** The flour on the packing floor. ART B4: becomes a plain recipe when B4 is on for good. */
const FLOUR_RECIPE = (artOn('B4') ? { packingFlour: () => getPackingFlour() } : {}) as {
  packingFlour: typeof getPackingFlour;
};

/** The pigs' wallow. ART G8: becomes three plain recipes when G8 is on for good. */
const WALLOW_RECIPES = (
  artOn('G8') ? { pigWallowColour, pigWallowNormal, pigWallowRoughness } : {}
) as {
  pigWallowColour: typeof pigWallowColour;
  pigWallowNormal: typeof pigWallowNormal;
  pigWallowRoughness: typeof pigWallowRoughness;
};

/**
 * The machines' sharp plates, baked in the old atlas's place, and the belts' rubber.
 * ART B10: when B10 is on for good the first becomes the scene's own
 * `machineDecalAtlas` recipe and the second a plain recipe.
 */
const PLATE_RECIPE = (
  artOn('B10') ? { machineDecalAtlas: () => getMachinePlateAtlas() } : {}
) as Pick<typeof SCENE_TEXTURE_RECIPES, 'machineDecalAtlas'>;
const RUBBER_RECIPE = (artOn('B10') ? { beltRubber: () => getBeltRubber() } : {}) as {
  beltRubber: typeof getBeltRubber;
};

/**
 * The hills' fields and woods (`hillCountry.ts`): the dearest painting of all, and the
 * hills cannot take their shape before it is there.
 */
const HILL_RECIPE = { hillCountry: () => hillCountryMaps() };

/**
 * The trees' sprays and the garden plants, each with smaller copies whose cover is
 * weighed by hand. ART E2, E3: plain recipes when both are on for good.
 */
const SPRAY_RECIPE = (artOn('E2') ? { valleySprays } : {}) as {
  valleySprays: typeof valleySprays;
};
const GARDEN_RECIPE = (artOn('E3') ? { gardenSheet } : {}) as {
  gardenSheet: typeof gardenSheet;
};

/**
 * Where the lawn is lush, mown or worn: over a second of work, and every quality reads it.
 * These entries shape it, and a worker does not see the page's `?terms`, so a page that
 * differs from the game in one of them paints its own.
 */
const shipped = artTermsFrom('').on;
const GROUND_RECIPE = (
  (['E4', 'E9', 'F8', 'finFields', 'finPaving', 'finStreets'] as const).every(
    (entry) => artOn(entry) === shipped.has(entry)
  )
    ? { groundCharacter: getGroundCharacterTexture }
    : {}
) as { groundCharacter: typeof getGroundCharacterTexture };

/** Large sheets that one entry alone wears. ART: plain recipes when their entries are on for good. */
const SHEETS = {
  yardPaving: yardPavingMaps,
  brickPath: brickPathMaps,
  groundMends: groundMendMap,
  wheatGround: wheatGroundPicture,
  wheatAtlas,
  strawBale: baleTexture,
  walkLettering: walkLetteringMap,
  squarePrint,
  townHallAshlar: ashlarMaps,
  flags: () => [flagPicture(PARISH_FLAG), flagPicture(CASTLE_PENNANTS)],
  movingStock: stockPicture,
  // The second is drawn from the first one's stones.
  crushedBallast: () => [crushedBallastMap(), crushedBallastNormal()],
};
const WORN_BY: Record<keyof typeof SHEETS, ArtEntry> = {
  yardPaving: 'D20',
  brickPath: 'B23',
  groundMends: 'D13',
  wheatGround: 'E7',
  wheatAtlas: 'E7',
  strawBale: 'E7',
  walkLettering: 'E9',
  squarePrint: 'F2',
  townHallAshlar: 'F2',
  flags: 'E6',
  movingStock: 'B3',
  crushedBallast: 'endStation',
};
const SHEET_RECIPES = Object.fromEntries(
  Object.entries(SHEETS).filter(
    ([name]) =>
      artOn(WORN_BY[name as keyof typeof SHEETS]) &&
      // The stock behind the mills' glass is painted another way with finMills.
      (name !== 'movingStock' || artOn('finMills') === shipped.has('finMills')) &&
      // The square's sheet has bread on it with endSquare.
      (name !== 'squarePrint' || artOn('endSquare') === shipped.has('endSquare')) &&
      // And the bales' ends with finFields.
      (name !== 'strawBale' || artOn('finFields') === shipped.has('finFields'))
  )
) as typeof SHEETS;

/** The rooms behind the village's windows. ART F3: a plain recipe when F3 is on for good. */
const ROOM_RECIPE = (artOn('F3') ? { villageRooms: villageRoomSheet } : {}) as {
  villageRooms: typeof villageRoomSheet;
};

export const STARTUP_TEXTURE_RECIPES = {
  ...ROOM_RECIPE,
  ...SHARED_TEXTURE_RECIPES,
  ...SCENE_TEXTURE_RECIPES,
  ...HILL_RECIPE,
  ...SPRAY_RECIPE,
  ...GARDEN_RECIPE,
  ...SACK_PRINT_RECIPE,
  ...FLOUR_RECIPE,
  ...WALLOW_RECIPES,
  ...PLATE_RECIPE,
  ...RUBBER_RECIPE,
  ...GROUND_RECIPE,
  ...SHEET_RECIPES,
} as const;

export type StartupTextureRecipeName = keyof typeof STARTUP_TEXTURE_RECIPES;

// Across three full bakes ten of these accounted for over half the generation
// time; the hills' maps joined them on 2026-12-24 (1.5 s on a slow computer). Start the long jobs together instead of leaving terrain
// behind the smaller scene maps. Also bounds the worker's reusable cache.
export const EXPENSIVE_BAKES = new Set<StartupTextureRecipeName>([
  'hillCountry',
  ...(Object.keys(GROUND_RECIPE) as StartupTextureRecipeName[]),
  'terrainGrass',
  'grassColor',
  'factoryFloorMacro',
  'terrainSurfaceMaps',
  'storageTankShell_3x10',
  'gravelPathColor',
  'gravelPathRoughness',
  'gravelPathNormal',
  'terrainDirtDetail',
  'tarmacColor',
]);

export const STARTUP_TEXTURE_BAKE_ORDER: readonly StartupTextureRecipeName[] = [
  ...EXPENSIVE_BAKES,
  ...(Object.keys(ROOM_RECIPE) as StartupTextureRecipeName[]),
  ...(Object.keys(SPRAY_RECIPE) as StartupTextureRecipeName[]),
  ...(Object.keys(SHEET_RECIPES) as StartupTextureRecipeName[]),
  ...(Object.keys(GARDEN_RECIPE) as StartupTextureRecipeName[]),
  ...(Object.keys(SACK_PRINT_RECIPE) as StartupTextureRecipeName[]),
  ...(Object.keys(FLOUR_RECIPE) as StartupTextureRecipeName[]),
  ...(Object.keys(WALLOW_RECIPES) as StartupTextureRecipeName[]),
  ...(Object.keys(RUBBER_RECIPE) as StartupTextureRecipeName[]),
  ...SHARED_TEXTURE_BAKE_ORDER.slice(0, 3).filter((key) => !EXPENSIVE_BAKES.has(key)),
  ...(Object.keys(SCENE_TEXTURE_RECIPES) as SceneTextureRecipeName[]).filter(
    (key) => !EXPENSIVE_BAKES.has(key)
  ),
  ...SHARED_TEXTURE_BAKE_ORDER.slice(3).filter((key) => !EXPENSIVE_BAKES.has(key)),
];
