import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

// The store's own start-up load is a timer at import; see AISettingsModal.focus.test.tsx.
vi.hoisted(() => {
  vi.useFakeTimers({ toFake: ['setTimeout'] });
});
beforeAll(() => {
  vi.useRealTimers();
});
import '@testing-library/jest-dom';
import { AISettingsModal } from './AISettingsModal';
import { useAIConfigStore } from '../stores/aiConfigStore';
import { WebGPUClient, webgpuClient } from '../utils/webgpuClient';
import { CLOUD_MODELS, DIRECT_BACKENDS, maxOutputTokens } from '../utils/cloudAIClient';
import { STRATEGIC_INTERVAL_MS } from '../utils/strategicCadence';
import { setLocale } from '../i18n';

// LS1 and LS3 on the settings dialog. Working if reaching the on-device tile by
// mouse or arrow key asks for nothing, its button fetches the model, and each
// cloud model shows the most an hour of it can cost.
describe('the model tiles', () => {
  const original = useAIConfigStore.getState();
  let load: ReturnType<typeof vi.spyOn>;
  let isCached: ReturnType<typeof vi.spyOn>;
  let fetched: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    Object.defineProperty(navigator, 'gpu', {
      value: { requestAdapter: async () => ({ limits: {} }) },
      configurable: true,
    });
    fetched = vi.fn(async () => {
      throw new Error('no network in a test');
    });
    vi.stubGlobal('fetch', fetched);
    // An empty browser: a Cache API with no store in it.
    vi.stubGlobal('caches', { has: async () => false, open: vi.fn() });
    vi.stubGlobal('indexedDB', { databases: async () => [] });
    load = vi.spyOn(webgpuClient, 'load').mockResolvedValue(true);
    vi.spyOn(webgpuClient, 'cancelLoad').mockImplementation(() => undefined);
    vi.spyOn(webgpuClient, 'disconnect').mockResolvedValue();
    isCached = vi.spyOn(WebGPUClient, 'isModelCached').mockResolvedValue(false);
    vi.spyOn(WebGPUClient, 'getCacheStorageSize').mockResolvedValue(null);
    useAIConfigStore.setState({
      llmBackend: 'gemini',
      aiMode: 'heuristic',
      webgpuStatus: 'idle',
      webgpuModelReady: false,
      webgpuError: null,
      webgpuDownloadAgreed: [],
    });
  });
  afterEach(() => {
    cleanup();
    setLocale('en');
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    delete (navigator as unknown as { gpu?: unknown }).gpu;
    useAIConfigStore.setState(original);
  });

  const tiles = () =>
    within(screen.getAllByRole('radiogroup')[0]).getAllByRole('radio') as HTMLButtonElement[];
  const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 20))));

  it('reaches the on-device model with the arrow keys and asks for nothing', async () => {
    render(<AISettingsModal isOpen onClose={() => undefined} />);
    tiles()[0].focus();
    // Left from the first tile wraps to the last, the on-device one.
    fireEvent.keyDown(tiles()[0], { key: 'ArrowLeft' });
    await settle();
    expect(document.activeElement).toBe(tiles().at(-1));
    expect(useAIConfigStore.getState().llmBackend).toBe('webgpu');
    expect(load).not.toHaveBeenCalled();
    expect(isCached).not.toHaveBeenCalled();
    expect(fetched).not.toHaveBeenCalled();
    expect(useAIConfigStore.getState()).toMatchObject({
      webgpuStatus: 'idle',
      webgpuDownloadAgreed: [],
    });
  });

  it('fetches it at a press on Download, which states the size', async () => {
    render(<AISettingsModal isOpen onClose={() => undefined} />);
    fireEvent.click(tiles().at(-1)!);
    await settle();
    expect(load).not.toHaveBeenCalled();
    const button = await screen.findByRole('button', { name: /^Download & load model \(~\d/ });
    await act(async () => {
      fireEvent.click(button);
    });
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    expect(useAIConfigStore.getState().webgpuDownloadAgreed).not.toEqual([]);
  });

  it('shows the most an hour of each cloud model can cost', () => {
    const calls = 3_600_000 / STRATEGIC_INTERVAL_MS;
    render(<AISettingsModal isOpen onClose={() => undefined} />);
    DIRECT_BACKENDS.forEach((backend, index) => {
      const most = (maxOutputTokens(backend) * CLOUD_MODELS[backend].outputPer1M * calls) / 1e6;
      expect(most).toBeGreaterThan(0);
      expect(tiles()[index]).toHaveTextContent(`Up to about $${most.toFixed(2)} an hour`);
    });
    cleanup();
    setLocale('pt-BR');
    render(<AISettingsModal isOpen onClose={() => undefined} />);
    expect(tiles()[0]).toHaveTextContent(/Até cerca de US\$ \d+,\d\d por hora/);
  });

  it('says that the open orders are sent before a key is entered', () => {
    render(<AISettingsModal isOpen onClose={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: /enter .* key/i }));
    expect(screen.getByRole('dialog')).toHaveTextContent(/open orders/i);
  });
});
