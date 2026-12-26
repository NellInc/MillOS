import path from 'node:path';
import { runnerImport, type Plugin } from 'vite';

// Run the site's actual selector with shipped art switches and fresh graphics
// settings. Intercept only the lazy imports, before any scene code can run.
export async function defaultSiteImports(root: string) {
  const entry = path.resolve(root, 'src/components/millSceneDeferredLayers.ts');
  const { module } = await runnerImport<{
    requested: string[];
    preloadAuthoredSite: () => Promise<void>;
  }>(entry, {
    root,
    plugins: [
      {
        name: 'record-site-preloads',
        enforce: 'pre',
        transform(code, id) {
          if (id.endsWith('/utils/recoverableLazy.ts')) {
            return 'export const recoverableLazy = preload => ({ preload });';
          }
          if (id !== entry) return;
          const instrumented = code.replace(
            /\bimport\(\s*(['"])([^'"]+)\1\s*\)/g,
            'Promise.resolve(requested.push("$2"))'
          );
          if (/\bimport\s*\(/.test(instrumented)) throw new Error('Unexpected site import');
          return 'export const requested = [];\n' + instrumented;
        },
      },
    ],
  });
  await module.preloadAuthoredSite();
  if (!module.requested.length) throw new Error('No site preloads recorded');
  return module.requested;
}

// The Vite manifest can lose source paths for shared chunks (e.g. terrain
// appears as _index-<hash>.js). Keep Rollup's module-to-output mapping.
export function startupChunks(root: string): Plugin {
  return {
    name: 'startup-chunks',
    apply: 'build',
    async generateBundle(_, bundle) {
      const files = new Map<string, string>();
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue;
        for (const id of chunk.moduleIds) files.set(id, chunk.fileName);
      }
      for (const chunk of Object.values(bundle)) {
        if (chunk.type === 'chunk' && chunk.facadeModuleId) {
          files.set(chunk.facadeModuleId, chunk.fileName);
        }
      }
      const site = await defaultSiteImports(root);
      // App's default non-physics overview also mounts the UI and orbit controls.
      const sources = ['./MillScene', './SceneOrbitControls', './DeferredOperationalUI', ...site];
      const importer = path.resolve(root, 'src/components/millSceneDeferredLayers.ts');
      const preloads: Record<string, string> = {};
      for (const source of sources) {
        const resolved = await this.resolve(source, importer);
        const file = resolved && files.get(resolved.id);
        if (!file) this.error(`Missing startup chunk for ${source}`);
        preloads[source] = file;
      }
      this.emitFile({
        type: 'asset',
        fileName: '.vite/startup.json',
        source: JSON.stringify(preloads, null, 2),
      });
    },
  };
}
