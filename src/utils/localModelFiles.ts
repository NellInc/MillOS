/**
 * Whether the on-device model is already on this computer, answered without
 * loading web-llm (about 6 MB of script): the settings dialog asks every time
 * it opens, and a player who never chose the on-device model should fetch
 * nothing by looking.
 *
 * web-llm keeps a model's files in the Cache API store `webllm/model` under the
 * addresses it fetched them from: `.../resolve/<commit>/tensor-cache.json`
 * lists the weight shards beside it. The copy counts as downloaded only when
 * every shard is there, as web-llm's own check has it. Where a browser refused
 * that store the files are in an IndexedDB database of the same name; only
 * when that database exists is the library asked.
 */
import { logger } from './logger';
import { WEBGPU_MODEL_PROFILES, WebGPUClient } from './webgpuClient';

const STORE = 'webllm/model';

const commitOf = (modelId: string): string | undefined =>
  Object.prototype.hasOwnProperty.call(WEBGPU_MODEL_PROFILES, modelId)
    ? WEBGPU_MODEL_PROFILES[modelId as keyof typeof WEBGPU_MODEL_PROFILES].pin.modelCommit
    : undefined;

/**
 * What the player agrees to download: this build at this pinned version. A new
 * model on offer, or a new version of this one, is a new download and asks again.
 */
export const downloadKey = (modelId: string): string => `${modelId}@${commitOf(modelId) ?? ''}`;

async function inCacheStore(commit: string): Promise<boolean> {
  // `open` would create the store, so ask whether it exists first.
  if (!(await caches.has(STORE))) return false;
  const store = await caches.open(STORE);
  const index = (await store.keys()).find((request) =>
    request.url.endsWith(`/${commit}/tensor-cache.json`)
  );
  const listed = index && (await (await store.match(index))?.json());
  const shards = (listed as { records?: unknown } | undefined)?.records;
  if (!index || !Array.isArray(shards) || shards.length === 0) return false;
  for (const shard of shards as { dataPath?: unknown }[]) {
    if (typeof shard?.dataPath !== 'string') return false;
    if (!(await store.match(new URL(shard.dataPath, index.url).href))) return false;
  }
  return true;
}

async function hasFallbackStore(): Promise<boolean> {
  if (typeof indexedDB === 'undefined' || typeof indexedDB.databases !== 'function') return false;
  return (await indexedDB.databases()).some(({ name }) => name === STORE);
}

export async function isLocalModelDownloaded(modelId: string): Promise<boolean> {
  const commit = commitOf(modelId);
  try {
    // No Cache API to look in (a plain http address): only the library can say.
    if (typeof caches === 'undefined' || !commit) return await WebGPUClient.isModelCached(modelId);
    if (await inCacheStore(commit)) return true;
    return (await hasFallbackStore()) && (await WebGPUClient.isModelCached(modelId));
  } catch (error) {
    logger.warn('[WebGPU] Could not look for a downloaded model:', error);
    return false;
  }
}
