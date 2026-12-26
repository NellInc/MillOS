import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const library = vi.hoisted(() => ({ isModelCached: vi.fn(async () => true) }));
vi.mock('./webgpuClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./webgpuClient')>()),
  WebGPUClient: { isModelCached: library.isModelCached },
}));

import { downloadKey, isLocalModelDownloaded } from './localModelFiles';
import { DEFAULT_WEBGPU_MODEL_ID, WEBGPU_MODEL_PROFILES } from './webgpuClient';

const base = `https://huggingface.co/mlc-ai/${DEFAULT_WEBGPU_MODEL_ID}/resolve/${WEBGPU_MODEL_PROFILES[DEFAULT_WEBGPU_MODEL_ID].pin.modelCommit}/`;
const index = { records: [{ dataPath: 'params_shard_0.bin' }, { dataPath: 'params_shard_1.bin' }] };

function stubCaches(files: string[] | null) {
  const open = vi.fn(async () => ({
    keys: async () => files!.map((url) => ({ url })),
    match: async (request: string | { url: string }) => {
      const url = typeof request === 'string' ? request : request.url;
      return files!.includes(url) ? { json: async () => index } : undefined;
    },
  }));
  vi.stubGlobal('caches', { has: async () => files !== null, open });
  return open;
}
const stubDatabases = (names: string[]) =>
  vi.stubGlobal('indexedDB', { databases: async () => names.map((name) => ({ name })) });

describe('whether the on-device model is already downloaded', () => {
  beforeEach(() => {
    library.isModelCached.mockClear();
    stubDatabases([]);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('says no on an empty browser, without making a store or loading the library', async () => {
    const open = stubCaches(null);
    expect(await isLocalModelDownloaded(DEFAULT_WEBGPU_MODEL_ID)).toBe(false);
    expect(open).not.toHaveBeenCalled();
    expect(library.isModelCached).not.toHaveBeenCalled();
  });

  it('says yes only when every shard is there', async () => {
    stubCaches([`${base}tensor-cache.json`, `${base}params_shard_0.bin`]);
    expect(await isLocalModelDownloaded(DEFAULT_WEBGPU_MODEL_ID)).toBe(false);
    stubCaches([
      `${base}tensor-cache.json`,
      `${base}params_shard_0.bin`,
      `${base}params_shard_1.bin`,
    ]);
    expect(await isLocalModelDownloaded(DEFAULT_WEBGPU_MODEL_ID)).toBe(true);
    expect(library.isModelCached).not.toHaveBeenCalled();
  });

  it('does not take another version of the same model for this one', async () => {
    const other = base.replace(/resolve\/.*/, 'resolve/main/');
    stubCaches([
      `${other}tensor-cache.json`,
      `${other}params_shard_0.bin`,
      `${other}params_shard_1.bin`,
    ]);
    expect(await isLocalModelDownloaded(DEFAULT_WEBGPU_MODEL_ID)).toBe(false);
  });

  it('asks the library only where the other store exists', async () => {
    stubCaches(null);
    stubDatabases(['webllm/model']);
    expect(await isLocalModelDownloaded(DEFAULT_WEBGPU_MODEL_ID)).toBe(true);
    expect(library.isModelCached).toHaveBeenCalledOnce();
  });

  it('names the version in what is agreed to', () => {
    expect(downloadKey(DEFAULT_WEBGPU_MODEL_ID)).toBe(
      `${DEFAULT_WEBGPU_MODEL_ID}@${WEBGPU_MODEL_PROFILES[DEFAULT_WEBGPU_MODEL_ID].pin.modelCommit}`
    );
  });
});
