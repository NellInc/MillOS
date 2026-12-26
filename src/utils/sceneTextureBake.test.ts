/**
 * After the shared bake, evaluating the scene chunk still generated ~1.1 s of
 * textures on the main thread (the ~1.5 s long task at ~3.4 s in the startup
 * profile). The startup bake now runs the scene chunk's own recipes too.
 *
 *   A  cold: every scene recipe generated on this thread (the old path), and
 *      equal to the golden hashes taken on 0b899e77, before the recipes existed
 *   B  the worker side: every startup recipe run with the generation recorder,
 *      results structured-cloned with transferred buffers as `postMessage` would
 *   C  the main thread after a bake: B's results seeded, then the scene chunk's
 *      texture modules evaluate and must generate nothing; every texture they
 *      reach equals A byte for byte and field for field
 */
import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

type Generator = typeof import('./textureGenerator');
type Codec = typeof import('./textureBakeCodec');
type Startup = typeof import('./startupTextureRecipes');
type Scene = typeof import('./sceneTextureRecipes');

/** `<w>x<h>:<colorSpace>:<sha256 first 16>`, by direct generator call on 0b899e77. */
const GOLDEN_0B899E77: Record<string, string> = {
  // Re-pinned 2026-11-06 for the slab's contraction cuts and per-panel cure
  // (factoryFloorMacro.ts, runtime-triage-20261106); still sRGB / linear.
  // Re-pinned 2026-12-06 (Wave IK): forklift-aisle polish and poured slab roughness variation.
  // Re-pinned 2026-12-09 (D-128): slab base #a09b92 under the energy contract, tyre
  // arcs at the route corners, shunt swirls on the dock aprons, mopped spills.
  'factoryFloorMacro.albedo': '1024x1024:srgb:67e5137ff63ddabf',
  'factoryFloorMacro.surface': '1024x1024::2f9cfbeb40e3642d',
  // Re-pinned 2026-12-06 (Wave II): concrete aggregate grain and panel-joint relief.
  floorDetailConcrete: '512x512:srgb:3b5460a8689bee96',
  machineOrmVertical: '512x512::f0278619a49da4fa',
  // Re-pinned for the mill identity plates (millNameplates.test.ts); the
  // painter refactor alone reproduced 9aaa19ccb1096bc9.
  machineDecalAtlas: '512x768:srgb:128ff9fd08130b9a',
  floorAggregateNormal: '512x512::02537e068e618de5',
  enamelOrm: '256x256::f5b02b1fe4d5e43c',
  galvanizedOrm: '256x256::6aab236387c53478',
  galvanizedNormalCorrugated: '256x256::35c59289cd602876',
  galvanizedNormalFlat: '256x256::78be882715b4fbee',
  // Both maps match the published weathered brick generator (06d44cb0) byte for byte.
  'millFrontage.map': '256x256:srgb:f1f20398b17a72a3',
  'millFrontage.normalMap': '256x256::2604f35084e2e24c',
  // The hall's brick, from the same picture with its burnt bricks lifted, and
  // the painted brick inside (textures/hallBrick.ts), added 2026-12-24.
  'millFrontage.hallBrick': '256x256:srgb:843df7e9cdaf515a',
  // The mill's brick at life size (textures/millBrick.ts), added 2026-12-25.
  'millFrontage.millBrick': '512x512:srgb:b65dfd8bf2927b62',
  'millFrontage.millBrickNormal': '256x256::d323552c59de3074',
  hallPaintedBrick: '256x256:srgb:ceb9d15f48dd34f7',
  millSkinNormal: '256x256::0afcbdc50e191a2e',
};

/**
 * The exterior chunks' textures, by direct generator call on 4dd77779. The leaf
 * atlases carry hand-built mip levels: `:mips<count>:<sha256 of all levels>`.
 */
const GOLDEN_4DD77779: Record<string, string> = {
  // The parish church's stone, slate and glass (textures/parishChurchTextures.ts), added
  // 2026-12-24: painted in the workers now, not while the loading cover waits.
  'parishChurch.color': '1024x1024:srgb:5a8c3badaea59695',
  'parishChurch.normal': '1024x1024::ca8ff43d1f6f3a24',
  'parishChurch.roughness': '1x64::a6eac794464f6d7e',
  'parishChurch.glass': '512x512:srgb:47243b89664d4489',
  tankFarmPadColor: '512x1024:srgb:888cd9ca3d8fb526',
  // Leaf atlases re-pinned 2026-12-09 (D-132): leaf green with blue held low
  // (lit crowns had measured g/r 1.07-1.17 at noon, grey and "frosted").
  broadleafAtlas: '384x384:srgb:c978360dee576393:mips9:2cdcd45f8f973682',
  tankFarmPadRoughness: '256x512::d05cf09a78a3af06',
  broadleafNormal: '384x384::27125166e3b2812f',
  needleAtlas: '256x256:srgb:396d297b9a2f2e7c:mips9:7a7da13c39f36a60',
  needleNormal: '256x256::8c079fc272f8d3b6',
  // Re-pinned in cee862a0 for matte leaf roughness [0.8, 0.98] (textures/foliage.ts).
  leafRoughness: '256x256::22bc10cb16d80146',
  grassBlades: '256x256:srgb:96b6c508ee86a2e0',
  mulch: '128x128:srgb:4b1b74ed6c008f1f',
  // The authored 256px raster replaced the old 128px stencil in 9dc5447e.
  // grain.test.ts checks these alpha bytes against the retained source PNG.
  flourSackPrint: '256x256:srgb:8eb7166ad3bad7c4',
};

/** The mount-time terrain, sack cloth and spout maps, by direct generator call on 0dbb4ed6. */
const GOLDEN_0DBB4ED6: Record<string, string> = {
  'terrainSurfaceMaps.grass': '512x512::ea751c120c4ab22e',
  // Re-pinned 2026-12-25: sound tarmac, without the old cracks (finPaving).
  'terrainSurfaceMaps.tarmac': '256x256::90523693259a84e3',
  'terrainSurfaceMaps.dirt': '512x512::761929a8e798f8ae',
  'terrainSurfaceMaps.macro': '256x256::0b30e730098c7b3e',
  terrainDirt: '256x256:srgb:678f35f8c71e0485',
  terrainDirtDetail: '512x512:srgb:e6aa7c6704f9c48f',
  // Grass albedo v2 (2026-11-06, maps2 near-grass pass): jittered blade layers
  // replace the v1 leaf grid; re-pinned with Nell's 2026-11-06 instruction.
  // Re-pinned 2026-12-06 (Wave HR): velvety emerald meadow grass palette.
  // Re-pinned 2026-12-09 (D-133): grass albedo v3, base on GRASS_PALETTE.meadow
  // (#566939); the old base's red sat 37% under its green.
  terrainGrass: '1024x1024:srgb:3c59d0c1ecc5fb03',
  'flourSackCloth.map': '256x256:srgb:37ea388885e8abd3',
  // Re-pinned 2026-12-06 (Wave IJ): enriched burlap weave/crease/hem relief.
  'flourSackCloth.normal': '256x256::36eecf5819f73586',
  'flourSackCloth.roughness': '256x256::062a86015853c761',
  spoutDetailNormal: '256x256::df4517730e743a02',
  // Riverside station's roof and platforms at life size (textures/stationSurfaces.ts), 2026-12-25.
  'railwayStationTiles.map': '512x512:srgb:f36178ed8257cf38',
  'railwayStationTiles.normalMap': '256x256::7e623770649bd113',
  'railwayStationTiles.flags': '512x512:srgb:219ce07855408fdd',
  'railwayStationTiles.flagsNormal': '512x512::42684ca65fd6c036',
  // Its engine's steam puff (textures/railwayStationTiles.ts), added 2026-11-01.
  railwaySteamPuff: '64x64:srgb:c480410b282db97f',
  // Re-pinned 2026-12-06 (Wave IK): Cotswold cream/honey gravel footpaths.
  gravelPathColor: '512x512:srgb:94a93380bee7d0be',
  gravelPathNormal: '512x512::2d196b19ec9d616b',
  gravelPathRoughness: '512x512::b620cf1be0eed6d7',
  // Re-pinned 2026-12-06 (Waves II/IJ): Cotswold Yorkstone paving and honey-limestone canal ashlar.
  pavedPathColor: '512x512:srgb:5e6bf0e6c2f7234c',
  pavedPathNormal: '512x512::91640795b0697478',
  pavedPathRoughness: '512x512::5ead6977fcc02b14',
  canalMasonryColor: '512x512:srgb:0e64e54f0ae50085',
  canalMasonryNormal: '512x512::bcae877aa0f49e1e',
  canalMasonryRoughness: '512x512::328ad1d71a802d41',
  // Re-pinned 2026-12-06 (Wave IK): fractured granite railway ballast facet relief.
  railwayBallastColor: '512x512:srgb:0087764b75e8c4b5',
  railwayBallastNormal: '512x512::e36434bc017ecb15',
  railwayBallastRoughness: '512x512::4be92e498d3a51a8',
  sleeperWoodColor: '256x256:srgb:1e99ba26fcab6718',
  sleeperWoodNormal: '256x256::9ebb5823b8530a16',
  sleeperWoodRoughness: '256x256::1aba7b33626a7e2d',
  // Re-pinned 2026-12-06 (Wave II): crushed-basalt tarmac slopeScale 0.48.
  tarmacAggregateNormal: '512x512::7d6f234cb2fd891e',
  // Staff facilities pure-CPU RGBA textures (atlas, rug, and 9 tiled finishes).
  facilityAtlas: '1024x1024:srgb:f94bd38e9b63a371',
  facilityRug: '256x192:srgb:231ffab01f6348f2',
  facilityBlockwork: '256x256:srgb:f1944ebb09221757',
  facilityOakBoards: '256x256:srgb:5a7a9ea8da51d845',
  // Re-pinned 2026-12-24: the staff rooms' new boards (B18, B19), at twice the size.
  facilityOakVeneer: '512x512:srgb:24f179dd7d8fc41a',
  facilityFloorTile: '256x256:srgb:b5cb06b26ad6b3a0',
  facilitySafetyVinyl: '256x256:srgb:f8e15fb13a76006a',
  facilityMetroTile: '256x256:srgb:de99e83d07846377',
  facilityCarpet: '256x256:srgb:9eaa00616e3e18a0',
  facilityCeilingGrid: '256x256:srgb:583d3b76cc7baa1f',
  facilityPaint: '128x128:srgb:135a8259a45e0dee',
  // Horizontal utility tank-farm painted-steel shell maps (1024 x 768 RGBA, 2 sizes).
  'storageTankShell_3x10.map': '1024x768:srgb:3997577685bf9c1b',
  'storageTankShell_3x10.roughnessMap': '1024x768::a21569b9c7254ab6',
  'storageTankShell_3x10.normalMap': '1024x768::ee93d28b5830e270',
  'storageTankShell_2_5x8.map': '1024x768:srgb:496b3988e96ff36a',
  'storageTankShell_2_5x8.roughnessMap': '1024x768::335d4c46504f23fd',
  'storageTankShell_2_5x8.normalMap': '1024x768::c6fa849c51c04d93',
  'storageTankShell_3x10_diesel.map': '1024x768:srgb:4def057a06187cff',
  'storageTankShell_3x10_diesel.roughnessMap': '1024x768::a21569b9c7254ab6',
  'storageTankShell_3x10_diesel.normalMap': '1024x768::ee93d28b5830e270',
  // Canal lock gate oak/iron maps (512 x 256 RGBA) and village allotment crop atlas (256 x 256 RGBA).
  'lockGateSurface.map': '512x256:srgb:2169b6891f46cfad',
  'lockGateSurface.bumpMap': '512x256::973c3d1dd174715b',
  'allotmentSurface.map': '256x256:srgb:815a358574691dc8',
  'allotmentSurface.detail': '256x256::3d90b90a9933d6a4',
  // Village square fountain water (4 x 128px), station souvenir fabric/wood (4 x 128px), and market produce atlas (2 x 256px).
  'fountainWater.water': '128x128:srgb:981b064793cce384',
  'fountainWater.normal': '128x128::20aa63ae8ca1cac0',
  'fountainWater.fall': '128x128:srgb:c1acf4efa4cda73b',
  'fountainWater.ripple': '128x128:srgb:c07afe556125df93',
  'souvenirFabric.map': '128x128:srgb:e0be77c5d79ce950',
  'souvenirFabric.normalMap': '128x128::e9c2ddc87655172e',
  'souvenirFabric.roughnessMap': '128x128::bb7d41fb1183c506',
  souvenirWood: '128x128:srgb:46cd230fb013fa56',
  'marketFruit.colour': '256x256:srgb:9bb328b6796fb34c',
  'marketFruit.finish': '256x256::431977b8bf79a745',
};

const fingerprint = (texture: THREE.Texture): string => {
  const image = texture.image as { data: Uint8Array; width: number; height: number };
  const digest = createHash('sha256').update(image.data).digest('hex').slice(0, 16);
  const base = `${image.width}x${image.height}:${texture.colorSpace}:${digest}`;
  const mips = texture.mipmaps as Array<{ data: Uint8Array }>;
  if (!mips.length) return base;
  const all = createHash('sha256');
  for (const level of mips) all.update(level.data);
  return `${base}:mips${mips.length}:${all.digest('hex').slice(0, 16)}`;
};

/** Every own field of a texture except its identity, with math types flattened. */
const fieldsOf = (texture: THREE.Texture): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(texture)) {
    if (key === 'uuid' || key === 'id' || key === 'source') continue;
    if (value instanceof THREE.Vector2) out[key] = [value.x, value.y];
    else if (value instanceof THREE.Matrix3) out[key] = Array.from(value.elements);
    else if (key === 'mipmaps') {
      // By content (a structured clone's arrays belong to another realm here,
      // which `toEqual` treats as a different type), plus whether level 0 is
      // still the very texel array the texture uploads.
      const image = texture.image as { data: Uint8Array };
      out[key] = (value as Array<{ data: Uint8Array; width: number; height: number }>).map(
        (level) => ({
          width: level.width,
          height: level.height,
          bytes: createHash('sha256').update(level.data).digest('hex'),
          isImage: level.data === image.data,
        })
      );
    } else out[key] = value;
  }
  return out;
};

/** A recipe returns one texture, or the floor's `{ albedo, surface }` pair. */
const texturesOf = (name: string, result: unknown): Array<[string, THREE.Texture]> =>
  result instanceof THREE.Texture
    ? [[name, result]]
    : Object.entries(result as Record<string, THREE.Texture>).map(([part, texture]) => [
        `${name}.${part}`,
        texture,
      ]);

const fresh = async () => {
  vi.resetModules();
  const generator: Generator = await import('./textureGenerator');
  const codec: Codec = await import('./textureBakeCodec');
  const startup: Startup = await import('./startupTextureRecipes');
  const scene: Scene = await import('./sceneTextureRecipes');
  return { generator, codec, startup, scene };
};

describe('scene texture startup bake', () => {
  it('bakes the scene chunk textures off-thread and its modules then generate none, with identical output', async () => {
    // A: cold.
    const a = await fresh();
    const names = Object.keys(a.scene.SCENE_TEXTURE_RECIPES) as Array<
      keyof Scene['SCENE_TEXTURE_RECIPES']
    >;
    const cold = new Map<string, THREE.Texture>();
    for (const name of names)
      for (const [key, texture] of texturesOf(name, a.scene.SCENE_TEXTURE_RECIPES[name]()))
        cold.set(key, texture);
    expect(Object.fromEntries([...cold].map(([key, t]) => [key, fingerprint(t)]))).toEqual({
      ...GOLDEN_0B899E77,
      ...GOLDEN_4DD77779,
      ...GOLDEN_0DBB4ED6,
    });
    // The bake order runs every startup recipe exactly once.
    expect(new Set(a.startup.STARTUP_TEXTURE_BAKE_ORDER)).toEqual(
      new Set(Object.keys(a.startup.STARTUP_TEXTURE_RECIPES))
    );
    expect(a.startup.STARTUP_TEXTURE_BAKE_ORDER).toHaveLength(
      Object.keys(a.startup.STARTUP_TEXTURE_RECIPES).length
    );

    // B: the worker side.
    const b = await fresh();
    const baked: ReturnType<Codec['snapshotGeneratedTexture']>[] = [];
    b.generator.setTextureGenerationRecorder((key, texture) =>
      baked.push(b.codec.snapshotGeneratedTexture(key, texture))
    );
    for (const name of b.startup.STARTUP_TEXTURE_BAKE_ORDER)
      b.startup.STARTUP_TEXTURE_RECIPES[name]();
    const posted = structuredClone(baked, {
      transfer: b.codec.bakedTextureBuffers(baked),
    });

    // C: the main thread after the bake.
    const c = await fresh();
    for (const entry of posted) {
      expect(c.codec.isBakedTexture(entry)).toBe(true);
      expect(
        c.generator.seedGeneratedTexture(entry.key, c.codec.restoreGeneratedTexture(entry))
      ).toBe(true);
    }
    const generatedOnMainThread: string[] = [];
    c.generator.setTextureGenerationRecorder((key) => generatedOnMainThread.push(key));
    // The scene chunk modules that generate textures at evaluation.
    await import('../components/infrastructure/OptimizedFactoryInfrastructure');
    await import('../components/infrastructure/OpenDockOpening');
    await import('../components/machines/machineDecals');
    await import('../components/machines/machineSurfaces');
    // The exterior chunks: the tank farm pad and, through InstancedFoliage, the foliage.
    await import('../components/FactoryExterior');
    await import('./flourSacks');
    // machineSurfaces builds its instrument screen (~15 ms) at evaluation; it
    // lives in a React-side module and is deliberately not baked.
    expect(generatedOnMainThread).toEqual(['v2-srgb:machine-instrument-screen-v1']);
    // Built at mount: the terrain's own map functions and the idle preloader.
    const terrain = await import('../components/terrain/terrainTextures');
    terrain.getTerrainSurfaceMaps();
    terrain.getTerrainDirtTexture();
    terrain.getTerrainDirtTexture(true);
    terrain.getTerrainGrassTexture();
    const { preloadGenerativeTextures } = await import('./texturePreloader');
    await preloadGenerativeTextures();
    expect(generatedOnMainThread).toEqual(['v2-srgb:machine-instrument-screen-v1']);

    // The hills (`hillMaps.ts`): their colours, their hedges and the woods that shape
    // them come out of the bake as painted, and nothing of them is painted here.
    const { hillCountryBake } = await import('../components/environment/hillCountry');
    const hills = hillCountryBake();
    expect(generatedOnMainThread).toEqual(['v2-srgb:machine-instrument-screen-v1']);
    const sha = ({ buffer, byteOffset, byteLength }: ArrayBufferView) =>
      createHash('sha256')
        .update(new Uint8Array(buffer, byteOffset, byteLength))
        .digest('hex');
    const painted = a.startup.STARTUP_TEXTURE_RECIPES.hillCountry();
    expect(hills.depth).toHaveLength(1024 * 1024);
    expect(sha(hills.depth)).toBe(sha(painted.depth.image.data!));
    expect(sha(hills.albedo.value!.image.data!)).toBe(sha(painted.albedo.image.data!));
    expect(sha(hills.field.value!.image.data!)).toBe(sha(painted.field.image.data!));

    for (const name of names)
      for (const [key, texture] of texturesOf(name, c.scene.SCENE_TEXTURE_RECIPES[name]())) {
        expect(fingerprint(texture), key).toBe(fingerprint(cold.get(key)!));
        expect(fieldsOf(texture), key).toEqual(fieldsOf(cold.get(key)!));
      }
  }, 600_000);
});
