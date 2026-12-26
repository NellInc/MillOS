// @vitest-environment node
/**
 * What loads with the game's first file.
 *
 * `sharedMaterials.ts` draws some forty pictures as it is read. The startup bake
 * (`sharedTextureBake.ts`) draws them in workers behind the loading cover and only
 * then lets the scene in, so a single ordinary import of that module from anything
 * the first file reaches puts them all back on the main thread. On 24 December 2026
 * one line did it: 12 s more before the first picture on a slow machine, for every
 * player, with every test and type still passing.
 *
 * Need one of those pictures in a file that loads first? Ask the recipe for it
 * (`SHARED_TEXTURE_RECIPES`, same cache, same texture) at the moment it is used.
 */
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { build, type Metafile } from 'esbuild';
import { beforeAll, expect, it } from 'vitest';

const root = path.resolve(__dirname, '../..');
let inputs: Metafile['inputs'];

beforeAll(async () => {
  const { metafile } = await build({
    absWorkingDir: root,
    entryPoints: ['src/main.tsx'],
    outdir: 'unwritten',
    write: false,
    metafile: true,
    bundle: true,
    splitting: true,
    format: 'esm',
    packages: 'external',
    logLevel: 'silent',
    tsconfigRaw: { compilerOptions: { jsx: 'react-jsx' } },
    plugins: [
      {
        name: 'the project’s own modules only',
        setup(bundler) {
          bundler.onResolve(
            { filter: /\?\w+$|\.(?:css|json|png|jpe?g|webp|svg|glb|woff2?)$/ },
            (file) => ({
              path: file.path,
              external: true,
            })
          );
          bundler.onResolve({ filter: /^@\// }, (file) => {
            const base = path.join(root, file.path.slice(2));
            const found = ['', '.ts', '.tsx', '/index.ts', '/index.tsx']
              .map((ending) => base + ending)
              .find((name) => existsSync(name) && statSync(name).isFile());
            return found ? { path: found } : { path: file.path, external: true };
          });
        },
      },
    ],
  });
  inputs = metafile.inputs;
}, 120_000);

/** Everything ordinary imports bring along with `entry`, each with the way it came in. */
function loadedWith(entry: string): Map<string, string> {
  const ways = new Map([[entry, entry]]);
  const queue = [entry];
  for (let file = queue.shift(); file; file = queue.shift())
    for (const next of inputs[file]?.imports ?? []) {
      if (next.external || next.kind !== 'import-statement' || ways.has(next.path)) continue;
      ways.set(next.path, `${ways.get(file)} -> ${next.path}`);
      queue.push(next.path);
    }
  return ways;
}

it.each([
  'src/utils/sharedMaterials.ts',
  'src/components/MillScene.tsx',
  // These three paint and build as they are read too.
  'src/utils/flourSacks.ts',
  'src/components/props/LoadingProps.tsx',
  'src/components/truckbay/sectionalDoor.ts',
])('%s waits for the startup bake', (heavy) => {
  expect(loadedWith('src/main.tsx').get(heavy)).toBeUndefined();
});

// The bake's workers read every recipe, and the first file reads them for their names.
it('and the recipes bring no component and no store with them', () => {
  const ways = loadedWith('src/utils/startupTextureRecipes.ts');
  expect(ways.size).toBeGreaterThan(50);
  expect(
    [...ways].filter(([file]) => /\.tsx$|^src\/stores\//.test(file)).map(([, way]) => way)
  ).toEqual([]);
});

// The control: without it, a walk that found nothing would pass the test above.
it('and the scene, which comes after the bake, is what reads the shared materials', () => {
  expect(loadedWith('src/main.tsx').size).toBeGreaterThan(300);
  expect(loadedWith('src/components/MillScene.tsx').has('src/utils/sharedMaterials.ts')).toBe(true);
});
