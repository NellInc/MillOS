import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('panelPreloader', () => {
  const originalRequestIdleCallback = globalThis.requestIdleCallback;

  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    if (originalRequestIdleCallback === undefined) {
      Reflect.deleteProperty(globalThis, 'requestIdleCallback');
    } else {
      globalThis.requestIdleCallback = originalRequestIdleCallback;
    }
    vi.restoreAllMocks();
  });

  it('schedules and invokes the ai preloader once for overview without preloading scada', async () => {
    const idleCallbacks: Array<IdleRequestCallback> = [];
    const ricMock = vi.fn((cb: IdleRequestCallback) => {
      idleCallbacks.push(cb);
      return idleCallbacks.length;
    });
    globalThis.requestIdleCallback = ricMock;

    const { preloadPanelsForMode } = await import('./panelPreloader');
    const ai = vi.fn(() => Promise.resolve());
    const scada = vi.fn(() => Promise.resolve());

    preloadPanelsForMode('overview', { ai, scada });
    // Repeated mode switches while queued must not schedule duplicate callbacks
    preloadPanelsForMode('safety', { ai, scada });
    preloadPanelsForMode('overview', { ai, scada });

    expect(ricMock).toHaveBeenCalledTimes(1);
    expect(ricMock).toHaveBeenCalledWith(expect.any(Function), { timeout: 1500 });
    expect(ai).not.toHaveBeenCalled();
    expect(scada).not.toHaveBeenCalled();

    idleCallbacks[0]({ didTimeout: false, timeRemaining: () => 50 });
    await Promise.resolve();

    expect(ai).toHaveBeenCalledTimes(1);
    expect(scada).not.toHaveBeenCalled();

    // Already preloaded: subsequent mode switches are no-ops
    preloadPanelsForMode('settings', { ai, scada });
    expect(ricMock).toHaveBeenCalledTimes(1);
    expect(ai).toHaveBeenCalledTimes(1);
  });

  it('falls back to setTimeout(300) when requestIdleCallback is unavailable', async () => {
    Reflect.deleteProperty(globalThis, 'requestIdleCallback');

    const { preloadPanelsForMode } = await import('./panelPreloader');
    const ai = vi.fn(() => Promise.resolve());
    const scada = vi.fn(() => Promise.resolve());

    preloadPanelsForMode('overview', { ai, scada });
    preloadPanelsForMode('chronicle', { ai, scada });
    expect(ai).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(300);

    expect(ai).toHaveBeenCalledTimes(1);
    expect(scada).not.toHaveBeenCalled();
  });

  it('invokes the ai preloader immediately for mode "ai"', async () => {
    const { preloadPanelsForMode } = await import('./panelPreloader');
    const ai = vi.fn(() => Promise.resolve());
    const scada = vi.fn(() => Promise.resolve());

    preloadPanelsForMode('ai', { ai, scada });
    expect(ai).toHaveBeenCalledTimes(1);
    expect(scada).not.toHaveBeenCalled();
  });
});
