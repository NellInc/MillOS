/** The large sheets the startup workers paint are the ones the scene then wears, unpainted by it. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type * as THREE from 'three';

beforeEach(() => vi.resetModules());
afterEach(() => window.history.replaceState(null, '', '/'));

it('dresses the scene in the workers’ sheets and paints none of them again', async () => {
  const worker = {
    ...(await import('./textureGenerator')),
    ...(await import('./textureBakeCodec')),
  };
  const { STARTUP_TEXTURE_RECIPES } = await import('./startupTextureRecipes');
  const painted: ReturnType<typeof worker.snapshotGeneratedTexture>[] = [];
  worker.setTextureGenerationRecorder((key, texture) =>
    painted.push(worker.snapshotGeneratedTexture(key, texture))
  );
  for (const name of [
    'groundCharacter',
    'yardPaving',
    'brickPath',
    'groundMends',
    'wheatGround',
    'wheatAtlas',
    'strawBale',
    'walkLettering',
    'squarePrint',
    'townHallAshlar',
    'flags',
    'movingStock',
  ] as const) {
    const before = painted.length;
    STARTUP_TEXTURE_RECIPES[name]();
    expect(painted.length, name).toBeGreaterThan(before);
  }

  vi.resetModules();
  const page = {
    ...(await import('./textureGenerator')),
    ...(await import('./textureBakeCodec')),
  };
  const sent = new Set<THREE.Texture>();
  for (const sheet of structuredClone(painted)) {
    const texture = page.restoreGeneratedTexture(sheet);
    page.seedGeneratedTexture(sheet.key, texture);
    sent.add(texture);
  }
  const again: string[] = [];
  page.setTextureGenerationRecorder((key) => again.push(key));

  const { getGroundCharacterTexture } = await import('../components/terrain/groundCharacter');
  const { yardPavingMaps } = await import('../textures/yardPaving');
  const { brickPathMaps } = await import('../textures/brickPath');
  const { groundMendMap } = await import('../textures/groundMends');
  const { wheatGroundMaterial } = await import('../components/wheat/wheatSoil');
  const { wheatMaterial } = await import('../components/wheat/wheatMaterial');
  const { baleMaterial } = await import('../components/wheat/strawBale');
  const { walkLetteringMap } = await import('../components/scenery/valleyWalk/walkFurniture');
  const { squarePrint } = await import('../components/village/square/squarePrint');
  const { townHallStone } = await import('../components/village/square/hallAshlar');
  const { buildFlags, CASTLE_PENNANTS, PARISH_FLAG } =
    await import('../components/scenery/clothFlag');
  const { stockPicture } = await import('../components/flow/grainPicture');
  const flagMap = (spec: typeof PARISH_FLAG) =>
    (buildFlags(spec).material as THREE.MeshStandardMaterial).map;
  const path = brickPathMaps();
  const worn = {
    ground: getGroundCharacterTexture(),
    ...yardPavingMaps(),
    path: path.map,
    pathNormal: path.normalMap,
    pathRoughness: path.roughnessMap,
    mends: groundMendMap(),
    wheatGround: wheatGroundMaterial().map,
    wheat: wheatMaterial().map,
    bale: baleMaterial().map,
    walk: walkLetteringMap(),
    ...squarePrint(),
    hall: townHallStone().map,
    hallNormal: townHallStone().normalMap,
    parishFlag: flagMap(PARISH_FLAG),
    pennants: flagMap(CASTLE_PENNANTS),
    stock: stockPicture(),
  };
  expect(again).toEqual([]);
  for (const [name, texture] of Object.entries(worn))
    expect(texture && sent.has(texture), name).toBe(true);
  expect(new Set(Object.values(worn)).size).toBe(sent.size);
}, 120_000);

// A worker has no `?terms`: it would bake the shipped ground for a page that asked for another.
it.each(['', '?terms=none', '?terms=all', '?terms=-E9', '?terms=-D20'])(
  'bakes the ground character only for a page whose ground is the shipped one: "%s"',
  async (search) => {
    window.history.replaceState(null, '', `/${search}`);
    const { artTermsFrom } = await import('../runtime/artSwitches');
    const { STARTUP_TEXTURE_BAKE_ORDER, STARTUP_TEXTURE_RECIPES } =
      await import('./startupTextureRecipes');
    const ground = (address: string) =>
      ['E4', 'E9', 'F8', 'finFields', 'finPaving', 'finStreets'].map((entry) =>
        artTermsFrom(address).on.has(entry)
      );
    expect(STARTUP_TEXTURE_BAKE_ORDER.includes('groundCharacter')).toBe(
      `${ground(search)}` === `${ground('')}`
    );
    expect([...STARTUP_TEXTURE_BAKE_ORDER].sort()).toEqual(
      Object.keys(STARTUP_TEXTURE_RECIPES).sort()
    );
  }
);
