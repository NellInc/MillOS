import { afterEach, expect, it, vi } from 'vitest';
import { SITE_LAYOUT } from '../constants/siteLayout';
import { WEIR_LIP } from '../components/riverLife/riverPlaces';
import { audioManager, calculateOutdoorAmbientMix } from '../utils/audioManager';
import {
  effectBuffer,
  effects,
  LiftSound,
  loadEffects,
  loopBuffer,
  playEffect,
  releaseEffects,
  textureLoop,
} from './effects';

afterEach(() => vi.unstubAllGlobals());

it('puts running water at the weir and both ponds, leaving the hall dry', () => {
  const water = (where: { x: number; z: number }) =>
    calculateOutdoorAmbientMix(where, 'day', 'clear').water;
  const weir = water(WEIR_LIP);
  expect(weir).toBeGreaterThan(0);
  for (const {
    position: [x, , z],
  } of SITE_LAYOUT.exteriorFeatures.ponds) {
    expect(water({ x, z })).toBeGreaterThan(0);
    expect(water({ x, z })).toBeLessThan(weir);
  }
  expect(water({ x: 0, z: 0 })).toBe(0);
});

function audioBuffer(_channels: number, length: number, sampleRate: number) {
  const pcm = new Float32Array(length);
  return {
    getChannelData: () => pcm,
    length,
    sampleRate,
    duration: length / sampleRate,
  } as unknown as AudioBuffer;
}

it.each([32000, 44100, 48000])('wraps adjacent samples after decoding at %i Hz', (rate) => {
  const source = audioBuffer(1, rate, rate);
  const pcm = source.getChannelData(0);
  for (let i = 0; i < rate; i++) pcm[i] = i;
  const data = loopBuffer({ createBuffer: audioBuffer } as BaseAudioContext, source).getChannelData(
    0
  );
  expect(data[0] - data[data.length - 1]).toBe(1);
  const end = Math.round(rate * 0.16);
  expect(data[end] - data[end - 1]).toBe(1);
});

it('starts only still-live loops after unmute and never replays a missed impact', async () => {
  const start = vi.fn(),
    stop = vi.fn();
  const ctx = {
    state: 'running',
    currentTime: 1,
    createBuffer: audioBuffer,
    createGain: () => ({ gain: { setTargetAtTime: vi.fn() }, connect: vi.fn() }),
    createBufferSource: () => ({ playbackRate: {}, start, stop, connect: vi.fn() }),
    decodeAudioData: async () => audioBuffer(1, 32000, 32000),
  } as unknown as BaseAudioContext;
  const fetchAudio = vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) }));
  vi.stubGlobal('fetch', fetchAudio);
  const live = {} as AudioBufferSourceNode,
    gone = {} as AudioBufferSourceNode;
  const output = { context: ctx } as GainNode;
  textureLoop(live, output, 'belt', 1);
  textureLoop(gone, output, 'belt', 1);
  expect(fetchAudio).not.toHaveBeenCalled();
  loadEffects(ctx);
  loadEffects(ctx);
  expect(fetchAudio).toHaveBeenCalledTimes(3);
  expect(playEffect(output, 'drop', 1)).toBe(false);
  gone.onended!(new Event('ended'));
  await vi.waitFor(() => expect(effectBuffer(ctx, 'thunder')).toBeDefined());
  expect(fetchAudio).toHaveBeenCalledTimes(Object.keys(effects).length);
  expect(start).toHaveBeenCalledTimes(1);
  live.onended!(new Event('ended'));
  expect(stop).toHaveBeenCalledOnce();
  releaseEffects(ctx);
  expect(effectBuffer(ctx, 'belt')).toBeUndefined();
});

it('cancels pending downloads on teardown before they can start decoding', async () => {
  const decodeAudioData = vi.fn();
  const ctx = { state: 'running', decodeAudioData } as unknown as BaseAudioContext;
  const signals: AbortSignal[] = [];
  vi.stubGlobal('fetch', async (_file: string, { signal }: RequestInit) => {
    signals.push(signal!);
    return { ok: true, arrayBuffer: async () => new ArrayBuffer(1) };
  });
  loadEffects(ctx);
  releaseEffects(ctx);
  await Promise.resolve();
  await Promise.resolve();
  expect(signals).toHaveLength(3);
  expect(signals.every((signal) => signal.aborted)).toBe(true);
  expect(decodeAudioData).not.toHaveBeenCalled();
});

it('recovers only missing recordings for live loops when an audible session reconnects', async () => {
  const start = vi.fn();
  const ctx = {
    state: 'running',
    currentTime: 1,
    createBuffer: audioBuffer,
    createGain: () => ({ gain: { setTargetAtTime: vi.fn() }, connect: vi.fn() }),
    createBufferSource: () => ({ playbackRate: {}, start, connect: vi.fn() }),
    decodeAudioData: async () => audioBuffer(1, 32000, 32000),
  } as unknown as BaseAudioContext;
  let audible = true,
    online = false;
  const fetchAudio = vi.fn(async (file: string) => ({
    ok: file !== effects.belt.file || online,
    arrayBuffer: async () => new ArrayBuffer(1),
  }));
  vi.stubGlobal('fetch', fetchAudio);
  const reconnect = () => window.dispatchEvent(new Event('online'));
  const live = {} as AudioBufferSourceNode,
    gone = {} as AudioBufferSourceNode;
  const output = { context: ctx } as GainNode;
  textureLoop(live, output, 'belt', 1);
  textureLoop(gone, output, 'belt', 1);
  loadEffects(ctx, () => audible);
  await vi.waitFor(() => expect(effectBuffer(ctx, 'thunder')).toBeDefined());
  expect(effectBuffer(ctx, 'belt')).toBeUndefined();
  gone.onended!(new Event('ended'));
  audible = false;
  online = true;
  reconnect();
  expect(fetchAudio).toHaveBeenCalledTimes(Object.keys(effects).length);
  audible = true;
  reconnect();
  reconnect();
  await vi.waitFor(() => expect(start).toHaveBeenCalledOnce());
  expect(fetchAudio).toHaveBeenCalledTimes(Object.keys(effects).length + 1);
  releaseEffects(ctx);
  reconnect();
  expect(fetchAudio).toHaveBeenCalledTimes(Object.keys(effects).length + 1);
});

async function cueSession() {
  const offsets: number[] = [];
  const stop = vi.fn();
  const ctx = {
    state: 'running',
    currentTime: 0,
    createBuffer: audioBuffer,
    createGain: () => ({ gain: { setTargetAtTime: vi.fn() }, connect: vi.fn() }),
    createBufferSource: () => ({
      playbackRate: {},
      start: (_at: number, offset: number) => offsets.push(offset),
      stop,
      connect: vi.fn(),
    }),
    decodeAudioData: async () => audioBuffer(1, 32000, 32000),
  } as unknown as BaseAudioContext;
  vi.stubGlobal('fetch', async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) }));
  loadEffects(ctx);
  await vi.waitFor(() => expect(effectBuffer(ctx, 'thunder')).toBeDefined());
  return { ctx, output: { context: ctx } as GainNode, offsets, stop };
}

it('sounds both landings once, cuts an interrupted motor and skips muted starts', async () => {
  const { ctx, output, offsets, stop } = await cueSession();
  const lift = new LiftSound();
  const landing = () => {
    for (const gap of [0.2, 0.6, 1, 1, 0.8, 0.2, 0]) lift.update(output, gap, false);
  };
  landing();
  lift.update(output, 0, true);
  lift.update(output, 0, true);
  lift.update(output, 0, false);
  landing();
  expect(offsets).toEqual([2.22, 3.34, 4.58, 0.91, 2.22, 3.34]);
  expect(stop).toHaveBeenCalledOnce();
  lift.update(output, 0, true);
  lift.reset();
  lift.update(null, 0, true);
  lift.update(output, 0, true);
  lift.reset();
  expect(stop).toHaveBeenCalledTimes(2);
  expect(offsets.slice(6)).toEqual([4.58]);
  releaseEffects(ctx);
});

it('tracks a shop swing in both directions, with a plain latch outside the square and silence at distance', async () => {
  const { ctx, output, offsets } = await cueSession();
  const manager = Object.create(audioManager, {
    masterGain: { value: output },
    cameraPosition: { value: { x: 0, y: 1.4, z: 0 } },
    _volume: { value: 0.5 },
    _muted: { value: false },
    _isTabVisible: { value: true },
  }) as typeof audioManager;
  const swing = (x: number, bell: boolean) => {
    let last = 0;
    for (const gap of [0.1, 0.3, 0.35, 0.7, 1, 0.9, 0.6, 0.25, 0.01, 0]) {
      manager.playShopDoor(x, 0, 0, last, gap, bell);
      last = gap;
    }
  };
  swing(22, true);
  expect(offsets).toEqual([]);
  swing(1, true);
  expect([0, 0.67]).toContain(offsets[0]);
  expect(offsets.slice(1)).toEqual([0.91, 0.91, 0.91, 0.91, 1.34]);
  swing(1, false);
  expect(offsets).toHaveLength(8);
  expect(offsets[7]).toBe(1.34);
  releaseEffects(ctx);
});
