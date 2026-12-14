import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SCADAService } from '../SCADAService';
import { MILL_TAGS } from '../tagDatabase';

describe('SCADAService start/stop lifecycle race', () => {
  const services: SCADAService[] = [];
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith('/health')) {
        return { ok: true, status: 200 } as unknown as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          tags: MILL_TAGS.map((tag) => ({
            tagId: tag.id,
            value: tag.dataType === 'BOOL' ? false : tag.dataType === 'STRING' ? '' : 0,
            quality: 'GOOD',
            timestamp: Date.now(),
          })),
          serverTime: Date.now(),
        }),
      } as unknown as Response;
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(async () => {
    try {
      for (const service of services.splice(0)) await service.stop();
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('does not leave a running adapter when stop() is called while start() is awaiting connection', async () => {
    let releaseHealth!: () => void;
    const healthGate = new Promise<Response>((resolve) => {
      releaseHealth = () => resolve({ ok: true, status: 200 } as unknown as Response);
    });
    fetchMock.mockReturnValueOnce(healthGate);

    const service = new SCADAService({
      mode: 'live',
      connection: { type: 'rest', baseUrl: 'https://scada-service.example.invalid/api' },
      alarmsEnabled: false,
    });
    services.push(service);

    const starting = service.start().catch(() => undefined);
    // Yield so historyStore.init() resolves and adapter.connect() begins awaiting /health.
    for (let i = 0; i < 6; i += 1) await Promise.resolve();

    const stopping = service.stop();
    releaseHealth();
    await Promise.all([starting, stopping]);

    expect(service.isRunning()).toBe(false);
    expect(service.getState().connected).toBe(false);
  });

  it('a late stop cannot detach a new session or keep old samples visible', async () => {
    const service = new SCADAService({ mode: 'simulation', alarmsEnabled: false });
    services.push(service);
    await service.start();
    const counts: number[] = [];
    service.subscribeToValues((values) => counts.push(values.length));
    const stop = service.stop();
    expect(counts.at(-1)).toBe(0);
    await Promise.all([stop, service.start()]);
    expect(service.getState().connected).toBe(true);
    expect(service.getAllValues()).toHaveLength(MILL_TAGS.length);
  });

  it('cannot display a simulated plant as a live installation without an endpoint', async () => {
    const service = new SCADAService({ mode: 'live', connection: { type: 'opcua' } });
    services.push(service);
    await expect(service.start()).rejects.toThrow(/endpoint/);
    expect(service.getAllValues()).toEqual([]);
    expect(service.getState().connected).toBe(false);
  });

  it('aborts start() before adapter creation when stop() runs synchronously during init', async () => {
    const service = new SCADAService({
      mode: 'live',
      connection: { type: 'rest', baseUrl: 'https://scada-service.example.invalid/api' },
      alarmsEnabled: false,
    });
    services.push(service);

    const starting = service.start();
    const stopping = service.stop();
    await Promise.all([starting, stopping]);

    expect(service.isRunning()).toBe(false);
    expect(service.getState().connected).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
