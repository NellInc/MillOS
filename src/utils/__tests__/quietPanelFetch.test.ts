import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const startup = vi.hoisted(() => ({ opened: false }));
vi.mock('../startupReadiness', () => ({
  getStartupSnapshot: () => ({ opened: startup.opened, ready: false }),
}));

import {
  QUIET_IDLE_MS,
  QUIET_SETTLE_MS,
  QUIET_STEP_MS,
  startQuietPanelFetch,
} from '../quietPanelFetch';

const connect = (connection: object | undefined, onLine = true) => {
  Object.defineProperty(navigator, 'connection', { value: connection, configurable: true });
  Object.defineProperty(navigator, 'onLine', { value: onLine, configurable: true });
};

describe('fetching the panel files while nobody is playing', () => {
  let stop: () => void;
  const file = () => vi.fn(() => Promise.resolve({}));

  beforeEach(() => {
    vi.useFakeTimers();
    startup.opened = true;
    connect(undefined);
  });
  afterEach(() => {
    stop();
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'connection');
    Reflect.deleteProperty(navigator, 'onLine');
  });

  it('asks for each file once, one at a time, after the scene has settled', async () => {
    let arrive = () => {};
    const first = vi.fn(() => new Promise<void>((resolve) => (arrive = resolve)));
    const second = file();
    stop = startQuietPanelFetch([first, second]);
    await vi.advanceTimersByTimeAsync(QUIET_SETTLE_MS);
    expect(first).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(QUIET_STEP_MS * 5);
    expect(first).toHaveBeenCalledOnce();
    expect(second).not.toHaveBeenCalled();
    arrive();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not ask again for a file that failed', async () => {
    const missing = vi.fn(() => Promise.reject(new Error('gone')));
    const next = file();
    stop = startQuietPanelFetch([missing, next]);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(missing).toHaveBeenCalledOnce();
    expect(next).toHaveBeenCalledOnce();
  });

  it('waits behind the loading cover and while the player is playing', async () => {
    startup.opened = false;
    const panel = file();
    stop = startQuietPanelFetch([panel]);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(panel).not.toHaveBeenCalled();

    startup.opened = true;
    for (let played = 0; played < QUIET_SETTLE_MS * 3; played += 1000) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w' }));
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(panel).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(QUIET_IDLE_MS + QUIET_STEP_MS);
    expect(panel).toHaveBeenCalledOnce();
  });

  it.each([
    ['on data-saver', { saveData: true, effectiveType: '4g' }, true],
    ['on a slow connection', { saveData: false, effectiveType: '3g' }, true],
    ['offline', undefined, false],
  ])('asks for nothing %s', async (_name, connection, onLine) => {
    connect(connection, onLine);
    const panel = file();
    stop = startQuietPanelFetch([panel]);
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(panel).not.toHaveBeenCalled();
  });
});
