/// <reference lib="webworker" />
/**
 * Startup bake worker: runs one `STARTUP_TEXTURE_RECIPES` recipe per request
 * and posts back every texture that recipe generated, texel buffers
 * transferred. See `sharedTextureBake.ts` for the main-thread side.
 */
import {
  EXPENSIVE_BAKES,
  STARTUP_TEXTURE_RECIPES,
  type StartupTextureRecipeName,
} from './startupTextureRecipes';
import { setTextureGenerationRecorder } from './textureGenerator';
import {
  bakedTextureBuffers,
  isBakedTexture,
  snapshotGeneratedTexture,
  type BakedTexture,
} from './textureBakeCodec';

const workerScope = self as DedicatedWorkerGlobalScope;

// Vite emits a self-contained, content-hashed worker. A different recipe,
// colour transform or codec therefore invalidates every old result. Keep a
// single slot per recipe, not another copy for each release. Never use the
// unversioned dev worker. Storage is optional, including in private windows.
const source = workerScope.location.pathname;
let database: Promise<IDBDatabase | null> | undefined;
const openCache = (): Promise<IDBDatabase | null> =>
  new Promise((resolve) => {
    const request = indexedDB.open('millos-procedural-maps', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('maps');
    request.onerror = request.onblocked = () => resolve(null);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });

async function readCache(recipe: string) {
  const db = await (database ??= openCache());
  if (!db) return null;
  return new Promise<{ db: IDBDatabase; textures?: BakedTexture[] } | null>((resolve) => {
    const read = db.transaction('maps').objectStore('maps').get(recipe);
    read.onerror = () => resolve(null);
    read.onsuccess = () => {
      const record = read.result;
      const textures = record?.textures;
      if (
        record?.source === source &&
        Array.isArray(textures) &&
        textures.length &&
        textures.every(isBakedTexture)
      )
        resolve({ db, textures });
      else resolve({ db });
    };
  });
}

async function cachedRecipe(recipe: string) {
  // Never let a blocked database turn into a 20-second worker timeout.
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      readCache(recipe),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), 120);
      }),
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

let generated: BakedTexture[] = [];
setTextureGenerationRecorder((key, texture) => {
  generated.push(snapshotGeneratedTexture(key, texture));
});

workerScope.onmessage = async (event: MessageEvent<unknown>) => {
  const request = event.data as { type?: unknown; recipe?: unknown } | null;
  if (request?.type !== 'bake' || typeof request.recipe !== 'string') return;
  const recipe = request.recipe as StartupTextureRecipeName;
  generated = [];
  try {
    if (!Object.prototype.hasOwnProperty.call(STARTUP_TEXTURE_RECIPES, recipe)) {
      throw new Error(`unknown recipe ${recipe}`);
    }
    const cached =
      EXPENSIVE_BAKES.has(recipe) && /\/sharedTextureBakeWorker-[\w-]+\.js$/.test(source)
        ? await cachedRecipe(recipe)
        : null;
    if (!cached?.textures) STARTUP_TEXTURE_RECIPES[recipe]();
    const textures = cached?.textures ?? generated;
    generated = [];
    if (cached && !cached.textures && textures.length) {
      try {
        // put takes the structured clone before transfer detaches the buffers.
        cached.db
          .transaction('maps', 'readwrite')
          .objectStore('maps')
          .put({ source, textures }, recipe);
      } catch {
        // Quota or shutdown: still deliver the original buffers.
      }
    }
    workerScope.postMessage(
      { type: 'baked', recipe, textures, reused: !!cached?.textures },
      // Deduplicated (listing one buffer twice makes postMessage throw), mip levels included.
      bakedTextureBuffers(textures)
    );
  } catch (error) {
    generated = [];
    workerScope.postMessage({
      type: 'failed',
      recipe,
      message: error instanceof Error ? error.message : String(error),
    });
  }
};

export {};
