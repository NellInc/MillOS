import { beforeEach, describe, expect, it, vi } from 'vitest';

const audio = vi.hoisted(() => ({ muted: true }));
const phonon = vi.hoisted(() => ({ load: vi.fn() }));

vi.mock('../utils/audioManager', () => ({
  audioManager: {
    get muted() {
      return audio.muted;
    },
    playPAVoice: vi.fn(() => null),
  },
}));
vi.mock('phonon-webgpu', () => ({ Phonon: { load: phonon.load } }));

import { speakPAVoice } from './paVoice';

// D15: a muted PA is captions only, so it never downloads or runs a voice model.
describe('PA voice under mute', () => {
  beforeEach(() => {
    audio.muted = true;
    phonon.load.mockReset();
  });

  it('does not load a model to speak a line while muted', async () => {
    expect(await speakPAVoice('Heads up! R.M. 101 needs a look, please.', 'en')).toBeNull();
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(phonon.load).not.toHaveBeenCalled();
  });

  it('aborts playback if muted while synthesis is in flight', async () => {
    audio.muted = false;
    let resolveSpeak!: (value: { audio: Float32Array; sampleRate: number }) => void;
    const close = vi.fn(() => Promise.resolve());
    const speak = vi.fn(
      () =>
        new Promise<{ audio: Float32Array; sampleRate: number }>((resolve) => {
          resolveSpeak = resolve;
        })
    );
    phonon.load.mockResolvedValue({
      voices: [{ name: 'Lottie' }],
      defaultVoice: 'Lottie',
      backend: { name: 'wasm' },
      lost: new Promise(() => undefined),
      close,
      speak,
    });
    const { preparePAVoice, releasePAVoice } = await import('./paVoice');
    expect(await preparePAVoice('en')).toBe(true);

    const pending = speakPAVoice('Heads up! R.M. 101 needs a look, please.', 'en');
    audio.muted = true;
    resolveSpeak({ audio: new Float32Array(16), sampleRate: 16000 });
    expect(await pending).toBeNull();
    releasePAVoice();
  });
});
