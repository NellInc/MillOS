import { afterEach, describe, expect, it, vi } from 'vitest';
import { audioManager } from './audioManager';
import { playCritterSound } from './critterAudio';

interface FakeNode {
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  type?: OscillatorType;
  frequency?: {
    setValueAtTime: ReturnType<typeof vi.fn>;
    linearRampToValueAtTime: ReturnType<typeof vi.fn>;
    exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
  };
  gain?: {
    setValueAtTime: ReturnType<typeof vi.fn>;
    linearRampToValueAtTime: ReturnType<typeof vi.fn>;
    exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
  };
  start?: ReturnType<typeof vi.fn>;
  stop?: ReturnType<typeof vi.fn>;
  onended?: (() => void) | null;
}

const makeParam = () => ({
  setValueAtTime: vi.fn(),
  linearRampToValueAtTime: vi.fn(),
  exponentialRampToValueAtTime: vi.fn(),
});

const makeOsc = (): FakeNode => ({
  type: 'sine',
  frequency: makeParam(),
  connect: vi.fn(),
  disconnect: vi.fn(),
  start: vi.fn(),
  stop: vi.fn(),
  onended: null,
});

const makeGain = (): FakeNode => ({
  gain: makeParam(),
  connect: vi.fn(),
  disconnect: vi.fn(),
});

describe('critterAudio lifecycle safety', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates no WebAudio nodes and skips resume when muted (D-098)', () => {
    vi.spyOn(audioManager, 'muted', 'get').mockReturnValue(true);
    const resumeSpy = vi.spyOn(audioManager, 'resume').mockResolvedValue(undefined);
    const ctxSpy = vi.spyOn(audioManager, 'getAudioContext');

    playCritterSound('cat');

    expect(resumeSpy).not.toHaveBeenCalled();
    expect(ctxSpy).not.toHaveBeenCalled();
  });

  it('aborts cleanly on closed context or non-finite currentTime without creating nodes', () => {
    vi.spyOn(audioManager, 'muted', 'get').mockReturnValue(false);
    vi.spyOn(audioManager, 'resume').mockResolvedValue(undefined);
    const createOsc = vi.fn();
    const out = makeGain() as unknown as GainNode;
    vi.spyOn(audioManager, 'getAnalyzerMasterGain').mockReturnValue(out);

    vi.spyOn(audioManager, 'getAudioContext').mockReturnValue({
      state: 'closed',
      currentTime: 0,
      createOscillator: createOsc,
      createGain: vi.fn(),
    } as unknown as AudioContext);
    playCritterSound('duck');
    expect(createOsc).not.toHaveBeenCalled();

    vi.spyOn(audioManager, 'getAudioContext').mockReturnValue({
      state: 'running',
      currentTime: Number.NaN,
      createOscillator: createOsc,
      createGain: vi.fn(),
    } as unknown as AudioContext);
    playCritterSound('duck');
    expect(createOsc).not.toHaveBeenCalled();
  });

  it('disconnects created nodes and does not throw when a secondary voice fails mid-synthesis', () => {
    vi.spyOn(audioManager, 'muted', 'get').mockReturnValue(false);
    vi.spyOn(audioManager, 'resume').mockResolvedValue(undefined);
    const firstOsc = makeOsc();
    const firstGain = makeGain();
    let oscCalls = 0;
    const ctx = {
      state: 'running',
      currentTime: 1.5,
      createOscillator: vi.fn(() => {
        oscCalls += 1;
        if (oscCalls === 1) return firstOsc;
        throw new DOMException('Context closed', 'InvalidStateError');
      }),
      createGain: vi.fn(() => firstGain),
    } as unknown as AudioContext;
    vi.spyOn(audioManager, 'getAudioContext').mockReturnValue(ctx);
    vi.spyOn(audioManager, 'getAnalyzerMasterGain').mockReturnValue(
      makeGain() as unknown as GainNode
    );

    expect(() => playCritterSound('frog')).not.toThrow();
    expect(firstOsc.disconnect).toHaveBeenCalledTimes(1);
    expect(firstGain.disconnect).toHaveBeenCalledTimes(1);
  });

  it('disconnects the gain node on ended even if oscillator disconnect throws', () => {
    vi.spyOn(audioManager, 'muted', 'get').mockReturnValue(false);
    vi.spyOn(audioManager, 'resume').mockResolvedValue(undefined);
    const osc = makeOsc();
    const gain = makeGain();
    osc.disconnect.mockImplementation(() => {
      throw new Error('already disconnected');
    });
    const ctx = {
      state: 'running',
      currentTime: 2.0,
      createOscillator: vi.fn(() => osc),
      createGain: vi.fn(() => gain),
    } as unknown as AudioContext;
    vi.spyOn(audioManager, 'getAudioContext').mockReturnValue(ctx);
    vi.spyOn(audioManager, 'getAnalyzerMasterGain').mockReturnValue(
      makeGain() as unknown as GainNode
    );

    playCritterSound('cat');
    expect(typeof osc.onended).toBe('function');
    expect(() => osc.onended?.()).not.toThrow();
    expect(gain.disconnect).toHaveBeenCalledTimes(1);
  });
});
