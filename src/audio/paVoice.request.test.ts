import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const phonon = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('../utils/audioManager', () => ({
  audioManager: { muted: false, playPAVoice: vi.fn(() => null) },
}));
vi.mock('phonon-webgpu', () => ({ Phonon: { load: phonon.load } }));

import { preparePAVoice, previewPAVoice, releasePAVoice, speakPAVoice } from './paVoice';

const LINE = 'R.M. 101 has stopped. It needs a repair.';
let lose: (error: Error) => void;

beforeEach(() => {
  phonon.load.mockReset();
  phonon.load.mockImplementation(async () => ({
    voices: [{ name: 'Lottie' }, { name: 'Débora' }],
    defaultVoice: 'Lottie',
    backend: { name: 'wasm' },
    lost: new Promise((resolve) => (lose = resolve)),
    close: vi.fn(async () => undefined),
    speak: vi.fn(async () => ({ audio: new Float32Array(8), sampleRate: 24000 })),
  }));
});
afterEach(() => releasePAVoice());

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

// The 54 MB download is paVoicePolicy.ts's to start, or the player's: a line
// that arrives first is captioned, on a slow link for the whole visit.
describe('a PA line and the voice model', () => {
  it('starts no download of its own', async () => {
    expect(await speakPAVoice(LINE, 'en')).toBeNull();
    await settle();
    expect(phonon.load).not.toHaveBeenCalled();
  });

  it('brings back a model that was asked for and then lost, but no other language', async () => {
    expect(await preparePAVoice('en')).toBe(true);
    lose(new Error('GPU reset'));
    await settle();
    await speakPAVoice(LINE, 'pt-BR');
    await settle();
    expect(phonon.load).toHaveBeenCalledTimes(1);
    await speakPAVoice(LINE, 'en');
    await settle();
    expect(phonon.load).toHaveBeenCalledTimes(2);
  });

  it('is loaded at once by the sample in Settings', async () => {
    await previewPAVoice("Hi, I'm Lottie.", 'en', 'Lottie');
    expect(phonon.load).toHaveBeenCalledTimes(1);
  });
});
