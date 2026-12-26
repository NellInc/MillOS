import { afterEach, expect, it, vi } from 'vitest';
import { SITE_LAYOUT } from '../constants/siteLayout';
import { WEIR_LIP } from '../components/riverLife/riverPlaces';
import { calculateOutdoorAmbientMix } from '../utils/audioManager';
import {
  effectBuffer,
  effects,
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
