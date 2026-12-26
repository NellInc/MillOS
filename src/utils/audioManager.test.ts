import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { audioManager, calculateOutdoorAmbientMix } from './audioManager';
import { landmarkLocalToWorld, SITE_LAYOUT } from '../constants/siteLayout';

describe('calculateOutdoorAmbientMix', () => {
  it('occludes the exterior soundscape inside the factory', () => {
    const inside = calculateOutdoorAmbientMix({ x: 0, z: 0 }, 'day', 'clear');
    const outside = calculateOutdoorAmbientMix({ x: -190, z: 0 }, 'day', 'clear');
    expect(inside.birds).toBeLessThan(outside.birds);
    expect(inside.wind).toBeLessThan(outside.wind);
  });

  it('locates water and farm animals in their authored world areas', () => {
    const [x, , z] = landmarkLocalToWorld(SITE_LAYOUT.landmarks.village, [20, 0, 25]);
    const village = calculateOutdoorAmbientMix({ x, z }, 'day', 'clear');
    const farm = calculateOutdoorAmbientMix({ x: 75, z: 120 }, 'day', 'clear');
    expect(village.water).toBeGreaterThan(0);
    expect(village.ducks).toBeGreaterThan(0);
    expect(farm.pigs).toBeGreaterThan(0);
    expect(farm.cows).toBeGreaterThan(0);
    const farFromPond = calculateOutdoorAmbientMix({ x: 190, z: 0 }, 'day', 'clear');
    expect(farFromPond.ducks).toBe(0);
  });

  it('suppresses wildlife and strengthens weather layers in a storm', () => {
    const clear = calculateOutdoorAmbientMix({ x: 75, z: 120 }, 'day', 'clear');
    const storm = calculateOutdoorAmbientMix({ x: 75, z: 120 }, 'day', 'storm');
    expect(storm.birds).toBe(0);
    expect(storm.pigs).toBeLessThan(clear.pigs);
    expect(storm.wind).toBeGreaterThan(clear.wind);
    expect(storm.water).toBeGreaterThan(clear.water);
  });
});

describe('music playlist', () => {
  it('defaults to the approved MillOS album in authored order', () => {
    audioManager.musicShuffle = false;
    audioManager.selectMusicTrack(0);
    const trackIds: string[] = [];

    for (let index = 0; index < audioManager.trackCount; index += 1) {
      trackIds.push(audioManager.currentTrack.id);
      audioManager.nextTrack();
    }

    expect(audioManager.trackCount).toBe(8);
    expect(trackIds).toEqual([
      'millos_the_mill_wakes',
      'millos_grain_at_the_gate',
      'millos_between_the_rolls',
      'millos_the_sifters_sing',
      'millos_forty_two_bags_a_minute',
      'millos_safe_hands_clear_ways',
      'millos_every_grain_every_watt',
      'millos_partner_in_the_control_room',
    ]);
  });

  it('skips hidden songs, keeps the current one, and restores them in album order', () => {
    audioManager.musicShuffle = false;
    // nextTrack does not autoplay here; jsdom's play() returns no promise.
    while (audioManager.currentTrack.id !== 'millos_between_the_rolls') audioManager.nextTrack();
    expect(audioManager.currentTrack.id).toBe('millos_between_the_rolls');

    audioManager.setMusicTrackHidden('millos_grain_at_the_gate', true);
    expect(audioManager.trackCount).toBe(7);
    expect(audioManager.currentTrack.id).toBe('millos_between_the_rolls');
    expect(audioManager.hiddenMusicTracks.map((track) => track.id)).toEqual([
      'millos_grain_at_the_gate',
    ]);
    audioManager.prevTrack();
    expect(audioManager.currentTrack.id).toBe('millos_the_mill_wakes');

    // Hiding the song that is playing moves on to the one after it.
    audioManager.setMusicTrackHidden('millos_the_mill_wakes', true);
    expect(audioManager.currentTrack.id).toBe('millos_between_the_rolls');
    expect(JSON.parse(localStorage.getItem('millos-audio') ?? '{}').hiddenMusicTracks).toEqual([
      'millos_grain_at_the_gate',
      'millos_the_mill_wakes',
    ]);

    audioManager.setMusicTrackHidden('millos_grain_at_the_gate', false);
    audioManager.setMusicTrackHidden('millos_the_mill_wakes', false);
    expect(audioManager.trackCount).toBe(8);
    expect(audioManager.availableMusicTracks[1].id).toBe('millos_grain_at_the_gate');
    expect(audioManager.currentTrack.id).toBe('millos_between_the_rolls');
    expect(audioManager.hiddenMusicTracks).toEqual([]);
  });

  it('never hides the last song in the playlist', () => {
    audioManager.musicShuffle = false;
    const ids = audioManager.availableMusicTracks.map((track) => track.id);
    ids.forEach((id) => audioManager.setMusicTrackHidden(id, true));
    expect(audioManager.trackCount).toBe(1);
    expect(audioManager.currentTrack.id).toBe(ids.at(-1));
    ids.forEach((id) => audioManager.setMusicTrackHidden(id, false));
    expect(audioManager.trackCount).toBe(8);
  });

  // Nell, 2026-11-07: "The music stopped, and didn't repeat at all." On
  // millos.net a range request hung, the element fired 'stalled' (not 'error')
  // and the song never reached 'ended'. Working if a stalled song is reloaded
  // where it stopped, and gives way to the next song if it keeps stalling.
  it('recovers a song whose download hangs, then moves on if it keeps stalling', () => {
    class FakeAudio extends EventTarget {
      src = '';
      paused = true;
      ended = false;
      seeking = false;
      currentTime = 0;
      duration = 289.5;
      volume = 1;
      muted = false;
      loop = false;
      loads = 0;
      constructor(src?: string) {
        super();
        if (src) this.src = src;
      }
      play() {
        this.paused = false;
        this.dispatchEvent(new Event('play'));
        return Promise.resolve();
      }
      pause() {
        this.paused = true;
        this.dispatchEvent(new Event('pause'));
      }
      load() {
        this.loads += 1;
        this.pause();
      }
    }
    vi.useFakeTimers();
    vi.stubGlobal('Audio', FakeAudio);
    const internals = audioManager as unknown as { musicAudio: FakeAudio | null };
    try {
      audioManager.musicShuffle = false;
      audioManager.selectMusicTrack(0);
      internals.musicAudio = null;
      audioManager.startMusic();
      const audio = internals.musicAudio as unknown as FakeAudio;
      expect(audio.paused).toBe(false);
      audio.currentTime = 120;

      // Playhead frozen and no bytes arriving: reload in place, twice.
      vi.advanceTimersByTime(12_000);
      expect(audio.loads).toBe(1);
      expect(audio.paused).toBe(false);
      expect(audioManager.currentTrack.id).toBe('millos_the_mill_wakes');
      vi.advanceTimersByTime(12_000);
      expect(audio.loads).toBe(2);

      // Downloading slowly is not a stall.
      for (let i = 0; i < 6; i++) {
        audio.dispatchEvent(new Event('progress'));
        vi.advanceTimersByTime(4_000);
      }
      expect(audio.loads).toBe(2);

      // A third stall on the same song gives way to the next one.
      vi.advanceTimersByTime(12_000);
      expect(audioManager.currentTrack.id).toBe('millos_grain_at_the_gate');
      expect(audio.src).toContain('02-grain-at-the-gate');
      expect(audio.paused).toBe(false);

      // A stall in a song's last seconds skips straight on.
      audio.currentTime = audio.duration - 1;
      vi.advanceTimersByTime(12_000);
      expect(audioManager.currentTrack.id).toBe('millos_between_the_rolls');
      expect(audio.loads).toBe(2);
    } finally {
      audioManager.stopMusic();
      internals.musicAudio = null;
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });
});

describe('vehicle engine spatial level', () => {
  type EngineLevel = {
    calculateVehicleEngineVolume: (id: string, base: number, ref: number) => number;
  };
  const level = (id: string) =>
    (audioManager as unknown as EngineLevel).calculateVehicleEngineVolume(id, 1, 10);

  it('is full inside the reference distance and falls off inversely beyond it', () => {
    audioManager.updateCameraPosition(0, 2, 0);
    audioManager.registerSoundPosition('engine-near', 3, 1, 0);
    audioManager.registerSoundPosition('engine-mid', 0, 2, 40);
    expect(level('engine-near')).toBe(1);
    expect(level('engine-mid')).toBeCloseTo(0.25, 5);
  });

  it('never cuts an engine to zero from the default overview camera', () => {
    const [x, y, z] = SITE_LAYOUT.cameras.overview.position;
    audioManager.updateCameraPosition(x, y, z);
    // Outdoors: distance alone, ~92 m from a truck at the shipping apron.
    audioManager.registerSoundPosition('engine-yard', 0, 1.5, 70);
    expect(level('engine-yard')).toBeGreaterThan(0.1);
    // Indoors: the same wall occlusion as the factory hum applies on top.
    audioManager.registerSoundPosition('engine-floor', 0, 1, 0);
    expect(level('engine-floor')).toBeGreaterThan(0);
    expect(level('engine-floor')).toBeLessThan(level('engine-yard'));
  });
});

const audioParam = () => ({
  value: 0,
  setValueAtTime: vi.fn(),
  linearRampToValueAtTime: vi.fn(),
  exponentialRampToValueAtTime: vi.fn(),
  setTargetAtTime: vi.fn(),
});

class MockAudioNode {
  connect = vi.fn(() => this);
  disconnect = vi.fn();
}

class MockScheduledNode extends MockAudioNode {
  failOnStart = false;
  start = vi.fn(() => {
    if (this.failOnStart) throw new Error('scheduled source start failed');
  });
  stop = vi.fn();
}

class MockGainNode extends MockAudioNode {
  gain = audioParam();
}

class MockOscillatorNode extends MockScheduledNode {
  type: OscillatorType = 'sine';
  frequency = audioParam();
}

class MockBufferSourceNode extends MockScheduledNode {
  buffer: AudioBuffer | null = null;
  loop = false;
}

class MockBiquadFilterNode extends MockAudioNode {
  type: BiquadFilterType = 'lowpass';
  frequency = audioParam();
  Q = audioParam();
  gain = audioParam();
}

class MockAudioContext {
  static instances: MockAudioContext[] = [];

  readonly currentTime = 0;
  readonly destination = new MockAudioNode();
  readonly sampleRate = 10;
  readonly state: AudioContextState = 'running';
  readonly bufferSources: MockBufferSourceNode[] = [];
  readonly oscillators: MockOscillatorNode[] = [];
  readonly gains: MockGainNode[] = [];
  readonly filters: MockBiquadFilterNode[] = [];
  failNextOscillatorStart = false;

  constructor() {
    MockAudioContext.instances.push(this);
  }

  createGain = vi.fn(() => {
    const gain = new MockGainNode();
    this.gains.push(gain);
    return gain;
  });
  createBiquadFilter = vi.fn(() => {
    const filter = new MockBiquadFilterNode();
    this.filters.push(filter);
    return filter;
  });
  createBufferSource = vi.fn(() => {
    const source = new MockBufferSourceNode();
    this.bufferSources.push(source);
    return source;
  });
  createOscillator = vi.fn(() => {
    const oscillator = new MockOscillatorNode();
    if (this.failNextOscillatorStart) {
      oscillator.failOnStart = true;
      this.failNextOscillatorStart = false;
    }
    this.oscillators.push(oscillator);
    return oscillator;
  });
  createBuffer = vi.fn((_channels: number, length: number) => ({
    getChannelData: () => new Float32Array(length),
  }));
  resume = vi.fn().mockResolvedValue(undefined);
}

describe('compressor resource lifecycle', () => {
  let manager: typeof import('./audioManager').audioManager;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0);
    vi.stubGlobal('AudioContext', MockAudioContext);
    vi.stubGlobal('requestIdleCallback', vi.fn());
    MockAudioContext.instances = [];
    vi.resetModules();
    manager = (await import('./audioManager')).audioManager;
    manager.muted = false;
    manager.volume = 0.5;
    await manager.resume();
  });

  afterEach(() => {
    manager.stopCompressorCycling();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('cancels the current on-duration callback before a restarted cycle begins', async () => {
    manager.startCompressorCycling();
    await vi.advanceTimersByTimeAsync(5_000);

    manager.stopCompressorCycling();
    manager.startCompressorCycling();
    await vi.advanceTimersByTimeAsync(5_000);

    const context = MockAudioContext.instances[0];
    expect(context.bufferSources).toHaveLength(2);
    const restartedSource = context.bufferSources[1];

    // The first cycle's original on-duration would end at 13 seconds. Its
    // delayed fade must not stop the replacement source at 13.5 seconds.
    await vi.advanceTimersByTimeAsync(3_500);
    expect(restartedSource.stop).not.toHaveBeenCalled();
  });

  it('keeps cycling after the first scheduled cycle fires while muted', async () => {
    manager.muted = true;
    manager.startCompressorCycling();

    await vi.advanceTimersByTimeAsync(5_000);
    const context = MockAudioContext.instances[0];
    expect(context.bufferSources).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(1);

    manager.muted = false;
    await vi.advanceTimersByTimeAsync(15_000);

    expect(context.bufferSources).toHaveLength(1);
    expect(context.bufferSources[0].start).toHaveBeenCalledOnce();
  });

  it('disposes the complete compressor graph if the pumping oscillator cannot start', async () => {
    const context = MockAudioContext.instances[0];
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    context.failNextOscillatorStart = true;

    manager.startCompressorCycling();
    await vi.advanceTimersByTimeAsync(5_000);

    expect(context.bufferSources).toHaveLength(1);
    expect(context.oscillators).toHaveLength(1);
    expect(context.filters).toHaveLength(2);
    expect(context.gains).toHaveLength(4); // master, machine bus, compressor output, pumping depth

    const source = context.bufferSources[0];
    const pumpingOscillator = context.oscillators[0];
    expect(source.start).toHaveBeenCalledOnce();
    expect(pumpingOscillator.start).toHaveBeenCalledOnce();
    expect(source.stop).toHaveBeenCalledOnce();
    expect(pumpingOscillator.stop).toHaveBeenCalledOnce();

    for (const node of [source, pumpingOscillator, ...context.filters, ...context.gains.slice(2)]) {
      expect(node.disconnect).toHaveBeenCalledOnce();
    }
    expect(warning).toHaveBeenCalledWith(
      expect.stringContaining('Compressor startup sound failed'),
      expect.any(Error)
    );
  });

  // The air compressor cycles with the plant, as the clanks and the hum do: a
  // paused clock, an E-STOP, a drill or a 0% line starts no run, and stops one
  // already pumping. PAAnnouncementSystem reports the line's motion.
  it('starts no compressor run while the line stands, and resumes with it', async () => {
    manager.setPlantMotion(false);
    manager.startCompressorCycling();

    await vi.advanceTimersByTimeAsync(5_000 + 15_000 * 2);
    const context = MockAudioContext.instances[0];
    expect(context.bufferSources).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(1);

    manager.setPlantMotion(true);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(context.bufferSources).toHaveLength(1);
    expect(context.bufferSources[0].start).toHaveBeenCalledOnce();
  });

  it('stops a compressor run when the line stops under it', async () => {
    manager.startCompressorCycling();
    await vi.advanceTimersByTimeAsync(5_000);
    const source = MockAudioContext.instances[0].bufferSources[0];
    expect(source.start).toHaveBeenCalledOnce();

    manager.setPlantMotion(false);
    await vi.advanceTimersByTimeAsync(500);

    expect(source.stop).toHaveBeenCalledOnce();
  });

  it('stops and disconnects both indefinite compressor sources', async () => {
    manager.startCompressorCycling();
    await vi.advanceTimersByTimeAsync(5_000);

    const context = MockAudioContext.instances[0];
    const source = context.bufferSources[0];
    const pumpingOscillator = context.oscillators[0];
    expect(source.start).toHaveBeenCalledOnce();
    expect(pumpingOscillator.start).toHaveBeenCalledOnce();

    manager.stopCompressorCycling();
    await vi.advanceTimersByTimeAsync(500);

    expect(source.stop).toHaveBeenCalledOnce();
    expect(pumpingOscillator.stop).toHaveBeenCalledOnce();
    expect(source.disconnect).toHaveBeenCalledOnce();
    expect(pumpingOscillator.disconnect).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('forklift hydraulic lifecycle', () => {
  let manager: typeof import('./audioManager').audioManager;
  const STOP_AT = 0.08; // currentTime 0 plus the short fade in stopHydraulic

  beforeEach(async () => {
    vi.stubGlobal('AudioContext', MockAudioContext);
    vi.stubGlobal('requestIdleCallback', vi.fn());
    MockAudioContext.instances = [];
    vi.resetModules();
    manager = (await import('./audioManager')).audioManager;
    manager.muted = false;
    manager.volume = 0.5;
    await manager.resume();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const sources = () => MockAudioContext.instances[0].bufferSources;

  it('stops the pump and the fluid layers a lift started', () => {
    manager.playHydraulicLift('forklift-1', 2);
    expect(sources()).toHaveLength(2);
    manager.stopHydraulic('forklift-1');
    for (const source of sources()) expect(source.stop).toHaveBeenLastCalledWith(STOP_AT);
  });

  it('stops a lowering sound and leaves the other forklifts playing', () => {
    manager.playHydraulicLower('forklift-1', 2);
    manager.playHydraulicLower('forklift-2', 2);
    manager.stopHydraulic('forklift-1');
    expect(sources()[0].stop).toHaveBeenLastCalledWith(STOP_AT);
    expect(sources()[1].stop).not.toHaveBeenLastCalledWith(STOP_AT);
  });

  it('a new lift on the same forklift ends the one still sounding', () => {
    manager.playHydraulicLift('forklift-1', 2);
    manager.playHydraulicLower('forklift-1', 2);
    const [pump, fluid, lower] = sources();
    expect(pump.stop).toHaveBeenLastCalledWith(STOP_AT);
    expect(fluid.stop).toHaveBeenLastCalledWith(STOP_AT);
    expect(lower.stop).not.toHaveBeenLastCalledWith(STOP_AT);
  });

  it('stopAll ends every hydraulic sound', () => {
    manager.playHydraulicLift('forklift-1', 2);
    manager.stopAll();
    for (const source of sources()) expect(source.stop).toHaveBeenLastCalledWith(STOP_AT);
  });

  it('stopping a forklift with no hydraulic sound is a no-op', () => {
    expect(() => manager.stopHydraulic('forklift-9')).not.toThrow();
  });
});

describe('the partner’s question tone', () => {
  let manager: typeof import('./audioManager').audioManager;

  beforeEach(async () => {
    vi.stubGlobal('AudioContext', MockAudioContext);
    vi.stubGlobal('requestIdleCallback', vi.fn());
    MockAudioContext.instances = [];
    vi.resetModules();
    manager = (await import('./audioManager')).audioManager;
    manager.muted = false;
    manager.volume = 0.5;
    await manager.resume();
  });
  afterEach(() => vi.unstubAllGlobals());

  const peak = (gain: MockGainNode) =>
    Math.max(...vi.mocked(gain.gain.linearRampToValueAtTime).mock.calls.map(([level]) => level));

  it('is one note, once for two questions in a tick, and softer than the win bell', () => {
    const context = () => MockAudioContext.instances[0];
    const before = context().oscillators.length;
    manager.playQuestionTone();
    manager.playQuestionTone();
    expect(context().oscillators).toHaveLength(before + 1);
    const note = peak(context().gains.at(-1)!);
    // The mock context has no delay line, so the bell plays into a plain node.
    vi.spyOn(
      manager as unknown as { getPAReverbChain: () => unknown },
      'getPAReverbChain'
    ).mockReturnValue({ inputGain: new MockGainNode() });
    const gains = context().gains.length;
    manager.playCycleBell();
    const bell = context()
      .gains.slice(gains)
      .filter((gain) => vi.mocked(gain.gain.linearRampToValueAtTime).mock.calls.length > 0)
      .map(peak);
    expect(note).toBeGreaterThan(0);
    expect(note).toBeLessThan(Math.max(...bell) / 2);
  });

  it('is silent muted', () => {
    manager.muted = true;
    manager.playQuestionTone();
    expect(MockAudioContext.instances[0]?.oscillators ?? []).toHaveLength(0);
  });
});

describe('ambient one-shot schedulers', () => {
  let manager: typeof import('./audioManager').audioManager;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0);
    vi.stubGlobal('AudioContext', MockAudioContext);
    vi.stubGlobal('requestIdleCallback', vi.fn());
    MockAudioContext.instances = [];
    vi.resetModules();
    manager = (await import('./audioManager')).audioManager;
    manager.muted = false;
    manager.volume = 0.5;
    await manager.resume();
  });

  afterEach(() => {
    manager.stopPASystem();
    manager.stopMetalClanks();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('keeps the PA bells scheduled after a tick fires while muted', async () => {
    const bell = vi.spyOn(manager, 'playCycleBell').mockImplementation(() => undefined);
    manager.muted = true;
    manager.startPASystem();

    await vi.advanceTimersByTimeAsync(30_000);
    expect(bell).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(1);

    manager.muted = false;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(bell).toHaveBeenCalledOnce();
  });

  // PA mode Off is the player's way to quiet the PA; the routine cycle bells
  // and tones ride the PA chain, so they go quiet with it and resume after.
  it('rings no routine PA bell or tone while PA mode is Off', async () => {
    const { useAnnouncementsStore } = await import('../stores/announcementsStore');
    const bell = vi.spyOn(manager, 'playCycleBell').mockImplementation(() => undefined);
    const tone = vi
      .spyOn(manager as unknown as { playPATone: () => void }, 'playPATone')
      .mockImplementation(() => undefined);
    useAnnouncementsStore.setState({ mode: 'off' });
    manager.startPASystem();

    await vi.advanceTimersByTimeAsync(30_000 + 60_000 * 3);
    expect(bell).not.toHaveBeenCalled();
    expect(tone).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(1);

    useAnnouncementsStore.setState({ mode: 'focused' });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(bell).toHaveBeenCalledOnce();
  });

  // A drill, a facility or forklift stop, or a crisis is sounding its own alarm;
  // a routine "cycle complete" bell over it says the plant is running normally.
  // GameInterface marks them (and a standing critical alert) as safetyCritical.
  it('rings no routine PA bell or tone while a safety state holds the plant', async () => {
    const { useAnnouncementsStore } = await import('../stores/announcementsStore');
    const bell = vi.spyOn(manager, 'playCycleBell').mockImplementation(() => undefined);
    const tone = vi
      .spyOn(manager as unknown as { playPATone: () => void }, 'playPATone')
      .mockImplementation(() => undefined);
    useAnnouncementsStore.setState({ mode: 'focused' });
    useAnnouncementsStore.getState().setContext({ safetyCritical: true });
    manager.startPASystem();

    await vi.advanceTimersByTimeAsync(30_000 + 60_000 * 3);
    expect(bell).not.toHaveBeenCalled();
    expect(tone).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(1);

    useAnnouncementsStore.getState().setContext({ safetyCritical: false });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(bell).toHaveBeenCalledOnce();
  });

  // The PA marks its own safety states (the forklift stop among them) under a
  // key of its own, so GameInterface's critical-alert writer cannot clear it.
  it('rings no routine PA bell or tone while the PA holds for its own safety state', async () => {
    const { useAnnouncementsStore } = await import('../stores/announcementsStore');
    const bell = vi.spyOn(manager, 'playCycleBell').mockImplementation(() => undefined);
    const tone = vi
      .spyOn(manager as unknown as { playPATone: () => void }, 'playPATone')
      .mockImplementation(() => undefined);
    useAnnouncementsStore.setState({ mode: 'focused' });
    useAnnouncementsStore.getState().setContext({ safetyCritical: false, safetyHold: true });
    manager.startPASystem();

    await vi.advanceTimersByTimeAsync(30_000 + 60_000 * 3);
    expect(bell).not.toHaveBeenCalled();
    expect(tone).not.toHaveBeenCalled();

    useAnnouncementsStore.getState().setContext({ safetyHold: false });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(bell).toHaveBeenCalledOnce();
  });

  // A "cycle complete" bell while the plant is paused says it is cycling.
  // PAAnnouncementSystem marks a paused plant as the PA's plantPaused context.
  it('rings no routine PA bell or tone while the plant is paused', async () => {
    const { useAnnouncementsStore } = await import('../stores/announcementsStore');
    const bell = vi.spyOn(manager, 'playCycleBell').mockImplementation(() => undefined);
    const tone = vi
      .spyOn(manager as unknown as { playPATone: () => void }, 'playPATone')
      .mockImplementation(() => undefined);
    useAnnouncementsStore.setState({ mode: 'focused' });
    useAnnouncementsStore.getState().setContext({ plantPaused: true });
    manager.startPASystem();

    await vi.advanceTimersByTimeAsync(30_000 + 60_000 * 3);
    expect(bell).not.toHaveBeenCalled();
    expect(tone).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(1);

    useAnnouncementsStore.getState().setContext({ plantPaused: false });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(bell).toHaveBeenCalledOnce();
  });

  // A 0% line rate is running clock and no hold, but nothing is cycling: a
  // "cycle complete" bell would say otherwise, as the clanks and hum would.
  it('rings no routine PA bell or tone while the line stands at 0%', async () => {
    const { useAnnouncementsStore } = await import('../stores/announcementsStore');
    const bell = vi.spyOn(manager, 'playCycleBell').mockImplementation(() => undefined);
    const tone = vi
      .spyOn(manager as unknown as { playPATone: () => void }, 'playPATone')
      .mockImplementation(() => undefined);
    useAnnouncementsStore.setState({ mode: 'focused' });
    manager.setPlantMotion(false);
    manager.startPASystem();

    await vi.advanceTimersByTimeAsync(30_000 + 60_000 * 3);
    expect(bell).not.toHaveBeenCalled();
    expect(tone).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(1);

    manager.setPlantMotion(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(bell).toHaveBeenCalledOnce();
  });

  it('keeps the metal clanks scheduled after a tick fires while muted', async () => {
    const clank = vi
      .spyOn(manager as unknown as { playMetalClankHeavy: () => void }, 'playMetalClankHeavy')
      .mockImplementation(() => undefined);
    manager.muted = true;
    manager.startMetalClanks();

    await vi.advanceTimersByTimeAsync(8_000);
    expect(clank).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(1);

    manager.muted = false;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(clank).toHaveBeenCalledOnce();
  });

  // Tools dropping and chains rattling on the floor are plant activity, like
  // the machinery hum: none while the line stands (a paused clock, an E-STOP,
  // a drill or a 0% line). PAAnnouncementSystem reports the line's motion.
  it('plays no metal clank while the line stands, and resumes with it', async () => {
    const clank = vi
      .spyOn(manager as unknown as { playMetalClankHeavy: () => void }, 'playMetalClankHeavy')
      .mockImplementation(() => undefined);
    manager.setPlantMotion(false);
    manager.startMetalClanks();

    await vi.advanceTimersByTimeAsync(8_000 + 10_000 * 3);
    expect(clank).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(1);

    manager.setPlantMotion(true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(clank).toHaveBeenCalledOnce();
  });
});

describe('muted-start audio gestures', () => {
  let manager: typeof import('./audioManager').audioManager;
  let cleanup: (() => void) | undefined;

  beforeEach(async () => {
    vi.stubGlobal('AudioContext', MockAudioContext);
    vi.stubGlobal('requestIdleCallback', vi.fn());
    MockAudioContext.instances = [];
    vi.resetModules();
    manager = (await import('./audioManager')).audioManager;
  });

  afterEach(() => {
    cleanup?.();
    cleanup = undefined;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('keeps muted clicks and keys dormant, then unlocks once on a later unmuted click', async () => {
    manager.muted = true;
    const initialize = vi.fn(() => void manager.resume());
    cleanup = manager.onFirstUnmutedGesture(initialize);
    window.dispatchEvent(new MouseEvent('click'));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'o' }));
    expect(initialize).not.toHaveBeenCalled();
    expect(manager.initialized).toBe(false);
    expect(manager.getDiagnostics()).toEqual({ activeNodes: 0, contextState: 'not-created' });
    expect(MockAudioContext.instances).toHaveLength(0);

    manager.muted = false;
    window.dispatchEvent(new MouseEvent('click'));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'o' }));
    expect(initialize).toHaveBeenCalledOnce();
    expect(manager.initialized).toBe(true);
    expect(MockAudioContext.instances).toHaveLength(1);
  });

  it('retains first-key initialization for an already unmuted session', () => {
    manager.muted = false;
    const initialize = vi.fn();
    cleanup = manager.onFirstUnmutedGesture(initialize);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'o' }));
    window.dispatchEvent(new MouseEvent('click'));
    expect(initialize).toHaveBeenCalledOnce();
  });

  it('removes both dormant listeners on unmount', () => {
    manager.muted = true;
    const initialize = vi.fn();
    cleanup = manager.onFirstUnmutedGesture(initialize);
    cleanup();
    manager.muted = false;
    window.dispatchEvent(new MouseEvent('click'));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'o' }));
    expect(initialize).not.toHaveBeenCalled();
    expect(MockAudioContext.instances).toHaveLength(0);
  });
});

describe('belt, spout and engine loops fade in from silence', () => {
  let manager: typeof import('./audioManager').audioManager;

  beforeEach(async () => {
    vi.stubGlobal('AudioContext', MockAudioContext);
    vi.stubGlobal('requestIdleCallback', vi.fn());
    MockAudioContext.instances = [];
    vi.resetModules();
    manager = (await import('./audioManager')).audioManager;
    manager.muted = false;
    manager.volume = 0.5;
    await manager.resume();
  });

  afterEach(() => {
    manager.stopConveyorSound('belt-far');
    manager.stopSpoutingSound('spout-far');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const loopGain = () => MockAudioContext.instances[0].gains.at(-1)!;

  it('a conveyor started out of earshot never sounds at its base level', () => {
    manager.updateCameraPosition(0, 2, 200);
    manager.startConveyorSound('belt-far', 0, 1, 0);
    const gain = loopGain().gain;
    // No instant jump to the base level before the position is known.
    expect(gain.setValueAtTime).not.toHaveBeenCalledWith(0.015, expect.anything());
    expect(gain.setValueAtTime).toHaveBeenCalledWith(0, expect.anything());
    // And the first spatial target is the level for where it is: silence.
    expect(gain.setTargetAtTime).toHaveBeenLastCalledWith(0, expect.anything(), 0.2);
  });

  // Engines start from an effect, before the frame loop has placed them; the
  // first placement then ramps them in. A whole fleet at base level for that
  // moment was a rumble from an overview camera 150 m away.
  it('a vehicle engine stays silent until its position is known', () => {
    manager.updateCameraPosition(0, 2, 200);
    manager.startForkliftEngine('forklift-unplaced');
    // The output gain; the tremolo stage's two gains are created after it.
    const gain = MockAudioContext.instances[0].gains.at(-3)!.gain;
    manager.updateForkliftEngine('forklift-unplaced', true, false);
    expect(gain.setValueAtTime).toHaveBeenCalledWith(0, expect.anything());
    expect(gain.setTargetAtTime).toHaveBeenLastCalledWith(0, expect.anything(), 0.3);

    manager.startTruckEngine('truck-unplaced', true);
    const truckGain = MockAudioContext.instances[0].gains.at(-3)!.gain;
    manager.updateTruckEngine('truck-unplaced', true);
    expect(truckGain.setValueAtTime).toHaveBeenCalledWith(0, expect.anything());
    expect(truckGain.setTargetAtTime).toHaveBeenLastCalledWith(0, expect.anything(), 0.3);

    // Placed, it ramps to the level for where it is.
    manager.registerSoundPosition('forklift-unplaced', 0, 1, 198);
    manager.updateForkliftSpatialVolume('forklift-unplaced');
    expect(gain.setTargetAtTime).toHaveBeenLastCalledWith(0.035, expect.anything(), 0.3);
    manager.stopForkliftEngine('forklift-unplaced');
    manager.stopTruckEngine('truck-unplaced');
  });

  it('a spout started out of earshot never sounds at its base level', () => {
    manager.updateCameraPosition(0, 2, 200);
    manager.startSpoutingSound('spout-far', 0, 9, 0);
    const gain = loopGain().gain;
    expect(gain.setValueAtTime).not.toHaveBeenCalledWith(0.02, expect.anything());
    expect(gain.setValueAtTime).toHaveBeenCalledWith(0, expect.anything());
    expect(gain.setTargetAtTime).toHaveBeenLastCalledWith(0, expect.anything(), 0.2);
  });

  it('seekMusic tolerates InvalidStateError before media metadata loads', () => {
    const mockAudio = {
      duration: 120,
      paused: true,
      ended: false,
      get currentTime() {
        return 0;
      },
      set currentTime(_v: number) {
        throw new DOMException('Invalid state', 'InvalidStateError');
      },
    };
    const previous = (manager as unknown as { musicAudio: unknown }).musicAudio;
    (manager as unknown as { musicAudio: unknown }).musicAudio = mockAudio;
    try {
      expect(() => manager.seekMusic(30)).not.toThrow();
    } finally {
      (manager as unknown as { musicAudio: unknown }).musicAudio = previous;
    }
  });
});

describe('Web Audio lifecycle, finite params, PA voice, and stopAll cleanup', () => {
  let manager: typeof import('./audioManager').audioManager;

  class ExtendedMockAudioContext extends MockAudioContext {
    override state: AudioContextState = 'running';
    close = vi.fn(() => {
      this.state = 'closed';
      return Promise.resolve();
    });
    createDelay = vi.fn(() => {
      const node = new MockAudioNode() as MockAudioNode & {
        delayTime: ReturnType<typeof audioParam>;
      };
      node.delayTime = audioParam();
      return node;
    });
    override createBuffer = vi.fn((_channels: number, length: number) => ({
      duration: length / this.sampleRate,
      copyToChannel: vi.fn(),
      getChannelData: () => new Float32Array(length),
    }));
  }

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.stubGlobal('AudioContext', ExtendedMockAudioContext);
    vi.stubGlobal('requestIdleCallback', vi.fn());
    MockAudioContext.instances = [];
    vi.resetModules();
    manager = (await import('./audioManager')).audioManager;
    manager.muted = false;
    manager.volume = 0.5;
    await manager.resume();
  });

  afterEach(() => {
    manager.stopAll();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('keeps an empty berth silent, idles on hold and stops when the truck leaves', () => {
    const dock = manager.createDockAudio('shipping-truck');
    const start = vi.spyOn(manager, 'startTruckEngine');
    const motion = vi.spyOn(manager, 'updateTruckEngine');
    const count = () => manager.getDiagnostics().activeNodes;
    const initial = count();
    dock.update(false, 8, 66, false, false, true);
    expect(count()).toBe(initial);
    dock.update(true, 8, 66, true, true, false);
    dock.update(true, 8, 65, true, true, true);
    expect(start).toHaveBeenCalledOnce();
    expect(count()).toBe(initial + 2);
    dock.idle();
    expect(motion).toHaveBeenLastCalledWith('shipping-truck', false);
    expect(count()).toBe(initial + 1);
    dock.update(false, 8, 65, false, false, false);
    expect(count()).toBe(initial);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps the delayed air brake and shutter catch with their own visit', () => {
    const shipping = manager.createDockAudio('shipping-truck');
    const receiving = manager.createDockAudio('receiving-truck');
    const brake = vi.spyOn(manager, 'playAirBrake');
    const ctx = MockAudioContext.instances[0];
    shipping.update(true, 8, 66, false, false, true);
    receiving.update(true, -8, -66, false, false, true);
    shipping.playTruckArrival();
    shipping.playDoorOpen();
    receiving.playTruckArrival();
    shipping.stop();
    shipping.update(true, 8, 66, false, false, true);
    vi.advanceTimersByTime(700);
    expect(brake).toHaveBeenCalledTimes(1);
    expect(brake).toHaveBeenCalledWith('receiving-truck');
    const voices = ctx.oscillators.length + ctx.bufferSources.length;
    vi.advanceTimersByTime(4000);
    expect(ctx.oscillators.length + ctx.bufferSources.length).toBe(voices);
  });

  it('places water on the correct side of the listener even when turning in place', () => {
    const panner = Object.assign(new MockAudioNode(), { pan: audioParam() });
    Object.assign(MockAudioContext.instances[0], { createStereoPanner: () => panner });
    manager.updateCameraPosition(105, 1.6, -80);
    manager.startOutdoorAmbient();
    const turn = (x: number) => {
      manager.updateListener(x, 0, -1, 0);
      return panner.pan.setTargetAtTime.mock.calls.at(-1)?.[0];
    };
    expect(turn(1)).toBeGreaterThan(0.5);
    expect(turn(-1)).toBeLessThan(-0.5);
    manager.updateCameraPosition(115, 1.6, -80);
    expect(turn(1)).toBeCloseTo(0);
    manager.updateCameraPosition(125, 1.6, -80);
    expect(turn(1)).toBeLessThan(-0.5);
    manager.stopOutdoorAmbient();
    expect(panner.disconnect).toHaveBeenCalledOnce();
  });

  it('recreates a closed AudioContext and ignores updates while closed', () => {
    const firstCtx = MockAudioContext.instances[0] as ExtendedMockAudioContext;
    firstCtx.state = 'closed';

    // Updating volume/mute/visibility/pitch against a closed context must not schedule on it.
    manager.volume = 0.7;
    manager.muted = true;
    manager.setBackgroundVisibility(true);
    manager.setBackgroundVisibility(false);
    expect(firstCtx.gains[0].gain.setTargetAtTime).not.toHaveBeenCalledWith(
      0.7,
      expect.anything(),
      expect.anything()
    );

    manager.muted = false;
    const recreated = manager.getAudioContext();
    expect(recreated).not.toBe(firstCtx);
    expect(MockAudioContext.instances).toHaveLength(2);
  });

  it('guards non-finite AudioParam inputs across machine, hydraulic, jake brake, clock, and PA voice', () => {
    const ctx = MockAudioContext.instances[0] as ExtendedMockAudioContext;
    manager.updateCameraPosition(0, 2, 0);

    expect(() => manager.playMillSound('mill-nan', Number.NaN)).not.toThrow();
    expect(() => manager.playSifterSound('sifter-inf', Number.POSITIVE_INFINITY)).not.toThrow();
    expect(() => manager.updateMachinePitch('mill-nan', -5000)).not.toThrow();
    expect(() => manager.playJakeBrake('truck-1', Number.NaN)).not.toThrow();
    expect(() => manager.playHydraulicLift('fork-1', Number.NaN)).not.toThrow();
    expect(() => manager.playHydraulicLower('fork-2', Number.POSITIVE_INFINITY)).not.toThrow();
    expect(() => manager.playClockChime(12, Number.POSITIVE_INFINITY)).not.toThrow();

    // Every scheduled AudioParam call must receive finite values.
    for (const osc of ctx.oscillators) {
      for (const call of osc.frequency.setValueAtTime.mock.calls) {
        expect(Number.isFinite(call[0])).toBe(true);
        expect(Number.isFinite(call[1])).toBe(true);
      }
    }

    expect(manager.playPAVoice(new Float32Array(8), Number.NaN)).toBeNull();
    expect(manager.playPAVoice(new Float32Array(8), 0)).toBeNull();
  });

  it('resolves ended and safely disconnects PA voice when stopped without onended firing', async () => {
    const handle = manager.playPAVoice(new Float32Array(16), 16000);
    expect(handle).not.toBeNull();
    const ctx = MockAudioContext.instances[0] as ExtendedMockAudioContext;
    const source = ctx.bufferSources.at(-1)!;
    source.disconnect.mockImplementation(() => {
      throw new Error('already disconnected');
    });

    handle!.stop();
    await expect(handle!.ended).resolves.toBeUndefined();
    expect(source.stop).toHaveBeenCalledOnce();
    expect(source.disconnect).toHaveBeenCalledOnce();
  });

  it('still stops and disconnects the LFO if vehicle source.stop throws', () => {
    manager.startTruckEngine('truck-err', true);
    manager.startForkliftEngine('fork-err');
    const ctx = MockAudioContext.instances[0] as ExtendedMockAudioContext;
    for (const src of ctx.bufferSources) {
      src.stop.mockImplementation(() => {
        throw new Error('already stopped');
      });
    }

    expect(() => manager.stopTruckEngine('truck-err')).not.toThrow();
    expect(() => manager.stopForkliftEngine('fork-err')).not.toThrow();
    for (const lfo of ctx.oscillators) {
      expect(lfo.stop).toHaveBeenCalledOnce();
      expect(lfo.disconnect).toHaveBeenCalledOnce();
    }
  });

  it('stopAll cancels pending delayed sounds and does not create a new AudioContext after teardown', () => {
    manager.playDoorOpen();
    manager.startRain();
    manager.stopAll();
    expect(manager.initialized).toBe(false);

    vi.advanceTimersByTime(5_000);
    expect(MockAudioContext.instances).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
