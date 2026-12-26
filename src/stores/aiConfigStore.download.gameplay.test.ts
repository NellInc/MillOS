import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Choosing the on-device tile, or passing it with the arrow keys, began a
// 2.4 GB download, and every later visit began it again, cancelled or not
// (LS1). Working if only the Download button fetches the model, only an agreed
// one loads itself on the next visit, and a player who already has it keeps it.
const probe = vi.hoisted(() => ({
  load: vi.fn(),
  downloaded: vi.fn(async (_id: string) => false),
}));
vi.mock('../utils/startupReadiness', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/startupReadiness')>()),
  getStartupSnapshot: () => ({ ready: true, opened: true }),
}));
vi.mock('../utils/webgpuClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../utils/webgpuClient')>();
  actual.webgpuClient.load = probe.load as never;
  actual.webgpuClient.cancelLoad = () => undefined;
  actual.webgpuClient.disconnect = async () => undefined;
  actual.WebGPUClient.deleteModelCache = async () => undefined;
  return { ...actual, checkWebGPUAdapter: async () => ({ supported: true }) };
});
vi.mock('../utils/localModelFiles', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/localModelFiles')>()),
  isLocalModelDownloaded: probe.downloaded,
}));

import {
  DEFAULT_WEBGPU_MODEL_ID as MAIN,
  fastLaneDownloadGb,
  fastLaneModelId,
  WEBGPU_MODEL_PROFILES,
} from '../utils/webgpuClient';
import { downloadKey } from '../utils/localModelFiles';

const RECORD = 'millos-ai-config';
const LANE = fastLaneModelId(MAIN);
const saved = () => JSON.parse(localStorage.getItem(RECORD) ?? '{}').state ?? {};

/** A page load on the browser's own storage, past the 2.5 s the start-up load waits. */
async function visit(state?: Record<string, unknown>) {
  if (state) localStorage.setItem(RECORD, JSON.stringify({ state, version: 2 }));
  vi.resetModules();
  // Vitest otherwise keeps the stores in memory (stores/storage.ts).
  vi.stubEnv('VITEST', '');
  vi.stubEnv('NODE_ENV', 'production');
  const { useAIConfigStore } = await import('./aiConfigStore');
  await vi.advanceTimersByTimeAsync(3000);
  return useAIConfigStore;
}

describe('downloading the on-device model', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    probe.load.mockReset().mockResolvedValue(true);
    probe.downloaded.mockReset().mockResolvedValue(false);
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllEnvs();
    localStorage.clear();
    delete (navigator as { deviceMemory?: number }).deviceMemory;
  });

  it('choosing the tile fetches nothing, now or on the next visit', async () => {
    const store = await visit();
    store.getState().setLLMBackend('webgpu');
    await vi.advanceTimersByTimeAsync(3000);
    expect(store.getState()).toMatchObject({ llmBackend: 'webgpu', webgpuStatus: 'idle' });
    expect(saved()).toMatchObject({ llmBackend: 'webgpu', webgpuDownloadAgreed: [] });
    await visit();
    expect(probe.load).not.toHaveBeenCalled();
    // Already settled, so the next visit does not look for the files either.
    expect(probe.downloaded).not.toHaveBeenCalled();
  });

  it('Download fetches it, and the next visit loads it without changing the mode', async () => {
    const store = await visit();
    store.getState().setLLMBackend('webgpu');
    await store.getState().downloadWebGPUModel();
    expect(probe.load).toHaveBeenCalledTimes(1);
    expect(store.getState()).toMatchObject({ webgpuModelReady: true, aiMode: 'hybrid' });
    expect(saved().webgpuDownloadAgreed).toContain(downloadKey(MAIN));

    store.getState().setAIMode('heuristic');
    const next = await visit();
    expect(probe.load).toHaveBeenCalledTimes(2);
    expect(next.getState()).toMatchObject({ webgpuModelReady: true, aiMode: 'heuristic' });
  });

  it.each(['cancelWebGPUModelLoad', 'deleteWebGPUCache'] as const)(
    '%s takes the agreement back, so the next visit fetches nothing',
    async (undo) => {
      const store = await visit();
      store.getState().setLLMBackend('webgpu');
      if (undo === 'cancelWebGPUModelLoad') probe.load.mockReturnValue(new Promise(() => {}));
      void store.getState().downloadWebGPUModel();
      await vi.advanceTimersByTimeAsync(10);
      expect(probe.load).toHaveBeenCalledTimes(1);
      await store.getState()[undo]();
      expect(saved().webgpuDownloadAgreed).toEqual([]);
      await visit();
      expect(probe.load).toHaveBeenCalledTimes(1);
    }
  );

  it('keeps the agreement while a cloud model is chosen', async () => {
    const store = await visit();
    store.getState().setLLMBackend('webgpu');
    await store.getState().downloadWebGPUModel();
    store.getState().setLLMBackend('haiku');
    expect(saved()).toMatchObject({
      llmBackend: 'haiku',
      webgpuDownloadAgreed: [downloadKey(MAIN)],
    });
    // Another model in use: the next visit leaves this one alone.
    await visit();
    expect(probe.load).toHaveBeenCalledTimes(1);
  });

  describe('a choice saved before the agreement was kept', () => {
    it('keeps working when the model is here', async () => {
      probe.downloaded.mockResolvedValue(true);
      const store = await visit({ llmBackend: 'webgpu', aiMode: 'hybrid' });
      expect(probe.load).toHaveBeenCalledTimes(1);
      expect(store.getState()).toMatchObject({ webgpuModelReady: true, aiMode: 'hybrid' });
      expect(saved().webgpuDownloadAgreed).toContain(downloadKey(MAIN));
    });

    it('fetches nothing when it is not', async () => {
      await visit({ llmBackend: 'webgpu', aiMode: 'hybrid' });
      expect(probe.load).not.toHaveBeenCalled();
      expect(saved()).toMatchObject({ llmBackend: 'webgpu', webgpuDownloadAgreed: [] });
    });

    it('is not overruled by a press on Download while the files are looked for', async () => {
      let answer!: (here: boolean) => void;
      probe.downloaded.mockReturnValue(new Promise((resolve) => (answer = resolve)));
      const store = await visit({ llmBackend: 'webgpu', aiMode: 'hybrid' });
      await store.getState().downloadWebGPUModel();
      answer(false);
      await vi.advanceTimersByTimeAsync(10);
      expect(saved().webgpuDownloadAgreed).toContain(downloadKey(MAIN));
      expect(probe.load).toHaveBeenCalledTimes(1);
    });
  });

  it('offers a changed model once with its size, and fetches nothing', async () => {
    const store = await visit({
      llmBackend: 'webgpu',
      aiMode: 'hybrid',
      webgpuDownloadAgreed: ['A-model-no-longer-offered@abc'],
    });
    expect(store.getState().webgpuDownloadOffered).toBeCloseTo(
      WEBGPU_MODEL_PROFILES[MAIN].downloadGb,
      6
    );
    expect(saved().webgpuDownloadAgreed).toEqual([]);
    const next = await visit();
    expect(next.getState().webgpuDownloadOffered).toBeNull();
    expect(probe.load).not.toHaveBeenCalled();
  });

  it('asks again for a new version of the same model', async () => {
    const store = await visit({
      llmBackend: 'webgpu',
      aiMode: 'hybrid',
      webgpuDownloadAgreed: [`${MAIN}@an-older-commit`],
    });
    expect(store.getState().webgpuDownloadOffered).toBeGreaterThan(0);
    expect(probe.load).not.toHaveBeenCalled();
  });

  it('leaves a routing build nobody agreed to where it is', async () => {
    expect(fastLaneDownloadGb(MAIN)).toBeGreaterThan(0);
    Object.defineProperty(navigator, 'deviceMemory', { value: 8, configurable: true });
    const store = await visit({
      llmBackend: 'webgpu',
      aiMode: 'hybrid',
      webgpuDownloadAgreed: [downloadKey(MAIN)],
    });
    expect(probe.load.mock.calls.map(([, id, lane]) => [id, lane])).toEqual([[MAIN, false]]);
    // Ticking it, beside its size, agrees to it.
    await store.getState().setWebGPUFastLane(true);
    expect(saved().webgpuDownloadAgreed).toEqual([downloadKey(MAIN), downloadKey(LANE)]);
    expect(probe.load.mock.calls.at(-1)?.slice(1)).toEqual([MAIN, true]);
  });

  it('reads a damaged agreement as an old choice, not as a yes', async () => {
    await visit({ llmBackend: 'webgpu', aiMode: 'hybrid', webgpuDownloadAgreed: 'yes' });
    expect(probe.downloaded).toHaveBeenCalled();
    expect(probe.load).not.toHaveBeenCalled();
  });
});
