import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MUSIC_DUCK_LEVEL } from '../audio/musicLevel';

const param = () => ({
  value: 0,
  setValueAtTime: vi.fn(),
  linearRampToValueAtTime: vi.fn(),
  exponentialRampToValueAtTime: vi.fn(),
  setTargetAtTime: vi.fn(),
});
const node = (extra: object = {}) => ({
  connect: vi.fn(),
  disconnect: vi.fn(),
  start: vi.fn(),
  stop: vi.fn(),
  gain: param(),
  frequency: param(),
  delayTime: param(),
  Q: param(),
  ...extra,
});
let voiceSources: Array<ReturnType<typeof node> & { onended?: () => void }> = [];
class Context {
  currentTime = 0;
  destination = node();
  sampleRate = 10;
  state = 'running';
  createGain = () => node();
  createDelay = () => node();
  createBiquadFilter = () => node();
  createOscillator = () => node();
  createBufferSource = () => {
    const source = node();
    voiceSources.push(source);
    return source;
  };
  createBuffer = (_channels: number, length: number) => ({
    duration: length / 10,
    copyToChannel: vi.fn(),
    getChannelData: () => new Float32Array(length),
  });
  resume = async () => undefined;
  close = async () => undefined;
}

let songs: FakeAudio[] = [];
class FakeAudio extends EventTarget {
  volume = 1;
  muted = false;
  paused = true;
  ended = false;
  seeking = false;
  currentTime = 0;
  duration = 200;
  loop = false;
  constructor(public src = '') {
    super();
    songs.push(this);
  }
  play() {
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
  load() {}
}

const KEY = 'millos-audio';
type Manager = typeof import('./audioManager').audioManager;
let manager: Manager;

/** The page as it loads with this saved record, music playing. */
async function visit(record: object | null): Promise<FakeAudio> {
  manager?.stopAll();
  if (record) localStorage.setItem(KEY, JSON.stringify(record));
  else localStorage.removeItem(KEY);
  return revisit();
}
async function revisit(): Promise<FakeAudio> {
  vi.resetModules();
  manager = (await import('./audioManager')).audioManager;
  await manager.resume();
  manager.startMusic();
  return songs.at(-1)!;
}
const saved = () => JSON.parse(localStorage.getItem(KEY) ?? '{}');

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('AudioContext', Context);
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('requestIdleCallback', vi.fn());
  songs = [];
  voiceSources = [];
});
afterEach(() => {
  // jsdom announces each localStorage write on a timer of its own.
  vi.advanceTimersByTime(0);
  manager.stopAll();
  expect(vi.getTimerCount()).toBe(0);
  localStorage.removeItem(KEY);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Master Volume and the music', () => {
  it('is silent at 0, comes up with Master, and has its own slider under it', async () => {
    const song = await visit(null);
    expect(song.volume).toBeCloseTo(0.3, 2);
    manager.volume = 0;
    expect(song.volume).toBe(0);
    expect(song.muted).toBe(true);
    manager.volume = 0.25;
    manager.musicVolume = 1;
    expect(song.volume).toBeCloseTo(0.5);
    expect(song.muted).toBe(false);
    manager.musicVolume = 0;
    expect(song.muted).toBe(true);
    manager.musicVolume = 0.5;
    manager.muted = true;
    expect(song.muted).toBe(true);
  });

  it.each([
    [{ version: 2, volume: 0.5, musicVolume: 0.3 }, 0.3],
    [{ version: 2, volume: 1, musicVolume: 0.8 }, 0.8],
    [{ version: 2, volume: 0.25, musicVolume: 0.8 }, 0.8],
    [{ version: 2, muted: false }, 0.3],
  ])('an old record %o plays as loud as before', async (record, level) => {
    const song = await visit(record);
    expect(song.volume).toBeCloseTo(level, 5);
    expect(manager.musicVolume).toBeLessThanOrEqual(1);
    // Converted once: saved and loaded again, it is no louder.
    manager.machineVolume = 0.4;
    expect(saved().musicVolume).toBeCloseTo(level, 5);
    const again = await revisit();
    expect(again.volume).toBeCloseTo(level, 5);
  });

  it('reads a record an older tab wrote over the new one', async () => {
    await visit({ version: 2, volume: 0.5, musicVolume: 0.3 });
    manager.machineVolume = 0.4;
    const { musicSetting: _dropped, ...older } = saved();
    const song = await visit(older);
    expect(song.volume).toBeCloseTo(0.3, 5);
  });

  it('ignores a damaged setting', async () => {
    const song = await visit({ volume: 0.5, musicSetting: 'loud', musicVolume: null });
    expect(song.volume).toBeCloseTo(0.3, 5);
  });
});

describe('the music under a voice or an alarm', () => {
  const line = () => manager.playPAVoice(new Float32Array(20), 10)!;
  const endLine = () => voiceSources.at(-1)!.onended!();

  it('drops to a third within a fifth of a second and is back within half of the end', async () => {
    const song = await visit(null);
    const full = song.volume;
    line();
    vi.advanceTimersByTime(200);
    expect(song.volume).toBeCloseTo(full * MUSIC_DUCK_LEVEL, 5);
    vi.advanceTimersByTime(3_000);
    expect(song.volume).toBeCloseTo(full * MUSIC_DUCK_LEVEL, 5);
    endLine();
    vi.advanceTimersByTime(500);
    expect(song.volume).toBeCloseTo(full, 5);
  });

  it('stays down between two lines close together', async () => {
    const song = await visit(null);
    line();
    vi.advanceTimersByTime(1_000);
    const low = song.volume;
    // The next line takes the place of the first.
    line();
    vi.advanceTimersByTime(1_000);
    endLine();
    let highest = 0;
    for (let ms = 0; ms < 175; ms += 25) {
      vi.advanceTimersByTime(25);
      highest = Math.max(highest, song.volume);
    }
    line();
    for (let ms = 0; ms < 1_000; ms += 25) {
      vi.advanceTimersByTime(25);
      highest = Math.max(highest, song.volume);
    }
    expect(highest).toBeCloseTo(low, 5);
  });

  it('stays down through the stop alarm, and a line ending under it does not lift it', async () => {
    const song = await visit(null);
    const full = song.volume;
    manager.startEmergencyStopAlarm();
    line();
    vi.advanceTimersByTime(2_000);
    endLine();
    vi.advanceTimersByTime(2_000);
    expect(song.volume).toBeCloseTo(full * MUSIC_DUCK_LEVEL, 5);
    manager.stopEmergencyStopAlarm();
    vi.advanceTimersByTime(500);
    expect(song.volume).toBeCloseTo(full, 5);
  });

  it('muting mid-line leaves it silent, and it returns whole', async () => {
    const song = await visit(null);
    const full = song.volume;
    const spoken = line();
    vi.advanceTimersByTime(300);
    manager.muted = true;
    spoken.stop();
    expect(song.muted).toBe(true);
    vi.advanceTimersByTime(1_000);
    manager.muted = false;
    expect(song.muted).toBe(false);
    expect(song.volume).toBeCloseTo(full, 5);
  });
});

describe('the hall hum trial', () => {
  it('scales the hum alone, over about a second', async () => {
    await visit(null);
    manager.updateCameraPosition(0, 2, 0);
    manager.startAmbientSounds();
    const { ambientNodes } = manager as unknown as {
      ambientNodes: Record<string, { gain: ReturnType<typeof node> }>;
    };
    const target = (bed: string) => ambientNodes[bed].gain.gain.setTargetAtTime.mock.calls.at(-1)!;
    const hum = target('machineryHum')[0];
    const air = target('ventilation')[0];
    manager.setHallHum(0.5);
    expect(target('machineryHum')[0]).toBeCloseTo(hum * 0.5, 6);
    // Three time constants of 0.4 s.
    expect(target('machineryHum')[2]).toBe(0.4);
    expect(target('ventilation')[0]).toBe(air);
    manager.setPlantMotion(false);
    expect(target('machineryHum')[0]).toBe(0);
  });
});
