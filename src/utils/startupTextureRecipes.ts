/**
 * Everything the startup bake runs: the `sharedMaterials.ts` recipes and the
 * scene chunk's own module-level textures. Keep free of React, materials and
 * DOM access: the bake worker imports it.
 */
import { SHARED_TEXTURE_BAKE_ORDER, SHARED_TEXTURE_RECIPES } from './sharedTextureRecipes';
import { SCENE_TEXTURE_RECIPES, type SceneTextureRecipeName } from './sceneTextureRecipes';
import { generateBrick, generateBrickNormal } from '../textures/brick';

export const FRONTAGE_TEXTURE_RECIPES = {
  frontageBrick: () =>
    generateBrick(256, {
      baseColor: '#aa5336',
      mortarColor: '#ae9282',
      brickWidth: 32,
      brickHeight: 16,
      mortarWidth: 1,
    }),
  frontageNormal: () => generateBrickNormal(256, 32, 16, 1),
};
export const STARTUP_TEXTURE_RECIPES = {
  ...FRONTAGE_TEXTURE_RECIPES,
  ...SHARED_TEXTURE_RECIPES,
  ...SCENE_TEXTURE_RECIPES,
} as const;

export type StartupTextureRecipeName = keyof typeof STARTUP_TEXTURE_RECIPES;

// Across three full bakes these ten recipes accounted for over half the
// generation time. Start the long jobs together instead of leaving terrain
// behind the smaller scene maps. Also bounds the worker's reusable cache.
export const EXPENSIVE_BAKES = new Set<StartupTextureRecipeName>([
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
  ...SHARED_TEXTURE_BAKE_ORDER.slice(0, 3).filter((key) => !EXPENSIVE_BAKES.has(key)),
  ...(Object.keys(SCENE_TEXTURE_RECIPES) as SceneTextureRecipeName[]).filter(
    (key) => !EXPENSIVE_BAKES.has(key)
  ),
  ...SHARED_TEXTURE_BAKE_ORDER.slice(3).filter((key) => !EXPENSIVE_BAKES.has(key)),
  'frontageBrick',
  'frontageNormal',
];
