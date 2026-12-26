import { afterEach, describe, expect, it, vi } from 'vitest';
import { MODELS } from 'phonon-webgpu';
import { PA_VOICE_MODELS } from './paVoice';
import {
  connectionConstrained,
  PA_VOICE_WEIGHTS,
  paVoiceFetchReason,
  paVoiceHeld,
  subscribeConnection,
  type PAVoiceVisit,
} from './paVoicePolicy';

const quiet: PAVoiceVisit = {
  audible: true,
  held: false,
  constrained: false,
  machineWarned: false,
  stopBegan: false,
  playedLong: false,
};
const everything = { machineWarned: true, stopBegan: true, playedLong: true };

describe('when the PA voice is fetched', () => {
  it.each<[string, Partial<PAVoiceVisit>, ReturnType<typeof paVoiceFetchReason>]>([
    ['a visit with nothing wrong waits', {}, null],
    ['a held model loads at once', { held: true }, 'held'],
    ['a held model loads at once on a slow link', { held: true, constrained: true }, 'held'],
    ['a warning fetches it', { machineWarned: true }, 'warning'],
    ['a stop or drill fetches it', { stopBegan: true }, 'stop'],
    ['five minutes of play fetch it', { playedLong: true }, 'play'],
    ['data saving or a slow link never does', { constrained: true, ...everything }, null],
    ['muted, nothing does', { audible: false, held: true, ...everything }, null],
  ])('%s', (_name, visit, reason) => {
    expect(paVoiceFetchReason({ ...quiet, ...visit })).toBe(reason);
  });
});

const withConnection = (connection: unknown) =>
  Object.defineProperty(navigator, 'connection', { configurable: true, value: connection });

describe('a connection to spare', () => {
  afterEach(() => withConnection(undefined));

  it.each([
    [undefined, false],
    [{ effectiveType: '4g' }, false],
    [{ effectiveType: '4g', saveData: true }, true],
    [{ effectiveType: '3g' }, true],
    [{ effectiveType: '2g' }, true],
    [{ effectiveType: 'slow-2g' }, true],
  ])('%o is constrained: %s', (connection, constrained) => {
    withConnection(connection);
    expect(connectionConstrained()).toBe(constrained);
  });

  it('is watched, where the browser reports changes', () => {
    const link = new EventTarget();
    withConnection(link);
    const listener = vi.fn();
    const stop = subscribeConnection(listener);
    link.dispatchEvent(new Event('change'));
    stop();
    link.dispatchEvent(new Event('change'));
    expect(listener).toHaveBeenCalledTimes(1);
    withConnection({ saveData: true });
    expect(() => subscribeConnection(listener)()).not.toThrow();
  });
});

describe('a model the browser holds', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is looked for at the address phonon-webgpu keeps it under', () => {
    for (const locale of ['en', 'pt-BR'] as const)
      expect(PA_VOICE_WEIGHTS[locale]).toBe(MODELS[PA_VOICE_MODELS[locale]].weights);
  });

  it('is found by reading the cache, without a request or a new cache', async () => {
    const fetchSpy = vi.fn();
    const open = vi.fn();
    const match = vi.fn(async (url: string, options: { cacheName: string }) =>
      options.cacheName === 'phonon-webgpu' && url === PA_VOICE_WEIGHTS.en ? {} : undefined
    );
    vi.stubGlobal('fetch', fetchSpy);
    vi.stubGlobal('caches', { match, open });
    expect(await paVoiceHeld('en')).toBe(true);
    expect(await paVoiceHeld('pt-BR')).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it('is not held where there is no Cache Storage', async () => {
    vi.stubGlobal('caches', undefined);
    expect(await paVoiceHeld('en')).toBe(false);
  });
});
