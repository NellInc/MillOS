import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAnnouncementsStore } from '../../stores/announcementsStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useProductionStore } from '../../stores/productionStore';
import { useSafetyStore } from '../../stores/safetyStore';
import { PA_VOICE_PLAY_MS, PA_VOICE_WEIGHTS } from '../../audio/paVoicePolicy';
import { setLocale } from '../../i18n';
import { MachineType, type MachineData } from '../../types';
import { PAAnnouncementSystem } from './PAAnnouncementSystem';

const audio = vi.hoisted(() => ({
  muted: false,
  volume: 0.5,
  listeners: new Set<() => void>(),
}));
const state = vi.hoisted(() => ({ benchmark: false }));
const voice = vi.hoisted(() => ({
  preparePAVoice: vi.fn(async () => true),
  releasePAVoice: vi.fn(),
  stopPAVoice: vi.fn(),
  speakPAVoice: vi.fn(async () => null),
  paDeliverySpeed: vi.fn(() => 1),
}));

vi.mock('../../audio/paVoice', () => voice);
vi.mock('../../utils/audioManager', () => ({
  audioManager: {
    get muted() {
      return audio.muted;
    },
    get volume() {
      return audio.volume;
    },
    initialized: true,
    subscribe: (listener: () => void) => {
      audio.listeners.add(listener);
      return () => audio.listeners.delete(listener);
    },
  },
}));
vi.mock('../../runtime/runtimeMode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../runtime/runtimeMode')>()),
  isBenchmarkRuntime: () => state.benchmark,
}));
vi.mock('../../hooks/useMobileDetection', () => ({
  useMobileDetection: () => ({ isCompactLayout: false }),
}));
vi.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));

const mill = (status: MachineData['status']): MachineData =>
  ({
    id: 'rm-101',
    name: 'R.M. 101',
    type: MachineType.ROLLER_MILL,
    status,
    metrics: {},
  }) as unknown as MachineData;
const setMill = (status: MachineData['status']) =>
  act(() => useProductionStore.setState({ machines: [mill(status)] }));
const setSound = (change: Partial<Pick<typeof audio, 'muted' | 'volume'>>) =>
  act(() => {
    Object.assign(audio, change);
    audio.listeners.forEach((listener) => listener());
  });
const advance = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const connect = (connection: unknown) =>
  Object.defineProperty(navigator, 'connection', { configurable: true, value: connection });
const holdModel = (url: string | null) =>
  vi.stubGlobal('caches', {
    match: vi.fn(async (asked: string) => (asked === url ? {} : undefined)),
  });

beforeEach(() => {
  vi.useFakeTimers();
  audio.muted = false;
  audio.volume = 0.5;
  audio.listeners.clear();
  state.benchmark = false;
  Object.values(voice).forEach((fn) => fn.mockClear());
  holdModel(null);
  connect(undefined);
  useAnnouncementsStore.setState({
    announcements: [],
    lastAnnouncementTime: {},
    mode: 'focused',
    captionsEnabled: true,
    voiceEnabled: true,
    voiceNames: {},
  });
  useGameSimulationStore.setState((s) => ({
    gameSpeed: 30,
    isTabVisible: true,
    emergencyActive: false,
    emergencyDrillMode: false,
    crisisState: { ...s.crisisState, active: false },
  }));
  useSafetyStore.setState({ forkliftEmergencyStop: false });
  useProductionStore.setState({ machines: [mill('running')] });
});

afterEach(() => {
  cleanup();
  connect(undefined);
  vi.unstubAllGlobals();
  vi.useRealTimers();
  setLocale('en');
  useProductionStore.setState({ machines: [] });
});

const asked = () => voice.preparePAVoice.mock.calls.map((call) => (call as unknown[])[0]);

// Working if a short visit where nothing goes wrong downloads nothing, and a
// breakdown that follows a warning finds the voice already asked for.
describe('when the PA voice is loaded', () => {
  it('asks for nothing in a minute, and for the voice after five of play with sound on', async () => {
    render(<PAAnnouncementSystem />);
    await advance(60_000);
    expect(asked()).toEqual([]);
    await advance(PA_VOICE_PLAY_MS - 60_001);
    expect(asked()).toEqual([]);
    await advance(1);
    expect(asked()).toEqual(['en']);
  });

  it('counts only play that can be heard: not muted, paused or in a hidden tab', async () => {
    render(<PAAnnouncementSystem />);
    await advance(200_000);
    setSound({ muted: true });
    await advance(PA_VOICE_PLAY_MS);
    setSound({ muted: false });
    act(() => useGameSimulationStore.setState({ gameSpeed: 0 }));
    await advance(PA_VOICE_PLAY_MS);
    act(() => useGameSimulationStore.setState({ gameSpeed: 30, isTabVisible: false }));
    await advance(PA_VOICE_PLAY_MS);
    act(() => useGameSimulationStore.setState({ isTabVisible: true }));
    await advance(99_000);
    expect(asked()).toEqual([]);
    await advance(1_000);
    expect(asked()).toEqual(['en']);
  });

  it('asks on the warning, so the breakdown line finds it asked for', async () => {
    render(<PAAnnouncementSystem />);
    await advance(20_000);
    setMill('warning');
    expect(asked()).toEqual(['en']);
    expect(voice.speakPAVoice).not.toHaveBeenCalled();
    await advance(20_000);
    setMill('critical');
    await advance(20_000);
    const spoken = voice.speakPAVoice.mock.calls.map((call) => String((call as unknown[])[0]));
    expect(spoken).toContain('R.M. 101 has stopped. It needs a repair.');
  });

  it.each([
    ['an emergency stop', () => useGameSimulationStore.setState({ emergencyActive: true })],
    ['a drill', () => useGameSimulationStore.setState({ emergencyDrillMode: true })],
    ['a forklift stop', () => useSafetyStore.setState({ forkliftEmergencyStop: true })],
  ])('asks as %s begins', async (_name, begin) => {
    render(<PAAnnouncementSystem />);
    await advance(1_000);
    expect(asked()).toEqual([]);
    act(() => begin());
    expect(asked()).toEqual(['en']);
  });

  it('loads at once when the browser holds the model, even on data saving', async () => {
    holdModel(PA_VOICE_WEIGHTS.en);
    connect({ saveData: true, effectiveType: '4g' });
    render(<PAAnnouncementSystem />);
    await advance(0);
    expect(asked()).toEqual(['en']);
  });

  it('asks for nothing on data saving, until the connection improves', async () => {
    const link = Object.assign(new EventTarget(), { effectiveType: '2g' });
    connect(link);
    render(<PAAnnouncementSystem />);
    setMill('warning');
    await advance(PA_VOICE_PLAY_MS);
    expect(asked()).toEqual([]);
    act(() => {
      link.effectiveType = '4g';
      link.dispatchEvent(new Event('change'));
    });
    expect(asked()).toEqual(['en']);
  });

  it.each([
    ['muted', { muted: true }],
    ['with Master at 0', { volume: 0 }],
  ])('asks for nothing %s, and on the sound returning after a warning', async (_name, off) => {
    holdModel(PA_VOICE_WEIGHTS.en);
    Object.assign(audio, off);
    render(<PAAnnouncementSystem />);
    setMill('warning');
    setMill('running');
    act(() => useGameSimulationStore.setState({ emergencyDrillMode: true }));
    await advance(PA_VOICE_PLAY_MS + 60_000);
    expect(asked()).toEqual([]);
    expect(caches.match).not.toHaveBeenCalled();
    setSound({ muted: false, volume: 0.5 });
    expect(asked()).toEqual(['en']);
    // The lines shown while it was off are not spoken now.
    expect(voice.speakPAVoice).not.toHaveBeenCalled();
  });

  it('follows a language change once the visit has called for a voice', async () => {
    render(<PAAnnouncementSystem />);
    act(() => setLocale('pt-BR'));
    await advance(1_000);
    expect(asked()).toEqual([]);
    setMill('warning');
    expect(asked()).toEqual(['pt-BR']);
    setMill('running');
    act(() => setLocale('en'));
    expect(asked()).toEqual(['pt-BR', 'en']);
  });

  it('asks for nothing in a benchmark or with the voice off', async () => {
    holdModel(PA_VOICE_WEIGHTS.en);
    state.benchmark = true;
    render(<PAAnnouncementSystem />);
    setMill('warning');
    await advance(PA_VOICE_PLAY_MS);
    cleanup();
    state.benchmark = false;
    useAnnouncementsStore.setState({ voiceEnabled: false });
    render(<PAAnnouncementSystem />);
    await advance(PA_VOICE_PLAY_MS);
    expect(asked()).toEqual([]);
  });
});
