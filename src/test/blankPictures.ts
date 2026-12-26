import { DataTexture } from 'three';
import { vi } from 'vitest';

/**
 * Import this first in a test that never looks at a picture. The shared ones are painted as
 * `sharedMaterials.ts` loads and the lawn's as a hill is drawn: half a minute each on a slow
 * machine. Here they are one blank pixel. The maps that say where grass grows stay real.
 */
const blank = () => new DataTexture(new Uint8Array(4), 1, 1);

vi.mock('../utils/sharedTextureRecipes', async (real) => {
  const all = await real<typeof import('../utils/sharedTextureRecipes')>();
  const names = Object.keys(all.SHARED_TEXTURE_RECIPES);
  return { ...all, SHARED_TEXTURE_RECIPES: Object.fromEntries(names.map((n) => [n, blank])) };
});

vi.mock('../components/terrain/terrainTextures', async (real) => ({
  ...(await real<typeof import('../components/terrain/terrainTextures')>()),
  getTerrainGrassTexture: blank,
  getTerrainSurfaceMaps: () => ({ grass: blank(), tarmac: blank(), dirt: blank(), macro: blank() }),
}));
