/**
 * Geese calling to each other high up (art E18), heard before they are seen. It goes
 * through the mill's own sound, so mute, volume and a hidden tab silence it, and it
 * never wakes the sound by itself.
 */
import { audioManager } from '../../utils/audioManager';

/** Metres at which the last of them is heard, and how loud one is right overhead. */
const HEARD = 330;
const LOUD = 0.028;

/** One call, `away` metres off; `voice` 0 to 1 is whose it is, `side` -1 to 1 where it comes from. */
export function farGooseCalls(away: number, voice: number, side: number): void {
  if (audioManager.muted || !(away < HEARD)) return;
  const ctx = audioManager.getAudioContext();
  const master = audioManager.getAnalyzerMasterGain();
  if (!ctx || !master || ctx.state !== 'running') return;
  const near = (1 - away / HEARD) ** 1.6;
  const t = ctx.currentTime + 0.01;
  const low = 255 + 90 * voice;
  // Air takes the edge off a far call: the nearer, the more of its rasp is left.
  const air = ctx.createBiquadFilter();
  air.type = 'bandpass';
  air.frequency.value = 780 + 500 * near;
  air.Q.value = 0.8;
  const pan = ctx.createStereoPanner();
  pan.pan.value = Math.max(-0.8, Math.min(0.8, side));
  air.connect(pan);
  pan.connect(master);
  // "Aang-ung-ung": a high note that breaks down into one or two lower ones.
  const notes = voice > 0.55 ? 3 : 2;
  for (let i = 0; i < notes; i++) {
    const at = t + i * 0.17;
    const long = i ? 0.12 : 0.15;
    const pitch = low * (i ? 1 : 1.42);
    const call = ctx.createOscillator();
    call.type = 'sawtooth';
    call.frequency.setValueAtTime(pitch * 0.94, at);
    call.frequency.linearRampToValueAtTime(pitch, at + 0.03);
    call.frequency.exponentialRampToValueAtTime(pitch * 0.86, at + long);
    const swell = ctx.createGain();
    swell.gain.setValueAtTime(0, at);
    swell.gain.linearRampToValueAtTime(LOUD * near * (i ? 0.7 : 1), at + 0.025);
    swell.gain.linearRampToValueAtTime(0, at + long);
    call.connect(swell);
    swell.connect(air);
    call.start(at);
    call.stop(at + long + 0.01);
    call.onended = () => {
      call.disconnect();
      swell.disconnect();
      if (i < notes - 1) return;
      air.disconnect();
      pan.disconnect();
    };
  }
}
