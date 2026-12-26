/**
 * A frog's croak across the pond at dusk (art entry G6). It goes through the mill's own
 * sound, so mute, volume and a hidden tab silence it, and it never wakes the sound by itself.
 */
import { audioManager } from '../../utils/audioManager';
import { playEffect } from '../../audio/effects';

const HEARD = 34,
  LOUD = 0.02;
function bus(): { ctx: AudioContext; out: AudioNode } | null {
  if (audioManager.muted) return null;
  const ctx = audioManager.getAudioContext(),
    out = audioManager.getAnalyzerMasterGain();
  return ctx && out && ctx.state === 'running' ? { ctx, out } : null;
}

/** One croak `away` metres off; `voice` 0 to 1 is whose it is, `side` -1 to 1 where it comes from. */
export function frogCroaks(away: number, voice: number, side: number): void {
  const heard = away < HEARD ? bus() : null;
  if (!heard) return;
  const { ctx, out } = heard,
    t = ctx.currentTime + 0.01,
    long = 0.3 + 0.12 * voice;
  if (playEffect(out, 'frog', 0.058 * (1 - away / HEARD) ** 1.5, 0.78 + voice * 0.44, side)) return;
  // A low saw cut into pulses, through the hollow of the throat.
  const saw = ctx.createOscillator(),
    pulses = ctx.createOscillator(),
    chop = ctx.createGain(),
    depth = ctx.createGain(),
    throat = ctx.createBiquadFilter(),
    swell = ctx.createGain(),
    pan = ctx.createStereoPanner();
  saw.type = 'sawtooth';
  saw.frequency.setValueAtTime(205 + 85 * voice, t);
  saw.frequency.linearRampToValueAtTime(235 + 95 * voice, t + long);
  pulses.type = 'square';
  pulses.frequency.setValueAtTime(23 + 9 * voice, t);
  pulses.frequency.linearRampToValueAtTime(31 + 10 * voice, t + long);
  chop.gain.value = 0.5;
  depth.gain.value = 0.45;
  throat.type = 'bandpass';
  throat.frequency.value = 760 + 420 * voice;
  throat.Q.value = 1.6;
  pan.pan.value = Math.max(-0.7, Math.min(0.7, side));
  const loud = LOUD * (1 - away / HEARD) ** 1.5;
  swell.gain.setValueAtTime(0, t);
  swell.gain.linearRampToValueAtTime(loud, t + 0.05);
  swell.gain.setValueAtTime(loud, t + long - 0.07);
  swell.gain.linearRampToValueAtTime(0, t + long);
  pulses.connect(depth);
  depth.connect(chop.gain);
  saw.connect(chop).connect(throat).connect(swell).connect(pan).connect(out);
  saw.start(t);
  pulses.start(t);
  saw.stop(t + long + 0.01);
  pulses.stop(t + long + 0.01);
  saw.onended = () => {
    for (const node of [saw, pulses, depth, chop, throat, swell, pan]) node.disconnect();
  };
}

/** Something goes into the water: a plop with a little hiss after it. `size` 0 to 1. */
export function plop(away: number, size: number, side: number): void {
  const heard = away < HEARD ? bus() : null;
  if (!heard) return;
  const { ctx, out } = heard,
    t = ctx.currentTime + 0.005;
  const drop = ctx.createOscillator(),
    swell = ctx.createGain(),
    pan = ctx.createStereoPanner();
  const pitch = 420 - 170 * size;
  drop.type = 'sine';
  drop.frequency.setValueAtTime(pitch * 0.8, t);
  drop.frequency.exponentialRampToValueAtTime(pitch * 2.1, t + 0.09);
  const loud = LOUD * 2.4 * (0.5 + 0.5 * size) * (1 - away / HEARD) ** 1.4;
  swell.gain.setValueAtTime(0, t);
  swell.gain.linearRampToValueAtTime(loud, t + 0.012);
  swell.gain.exponentialRampToValueAtTime(loud * 0.01, t + 0.16);
  pan.pan.value = Math.max(-0.7, Math.min(0.7, side));
  drop.connect(swell).connect(pan).connect(out);
  drop.start(t);
  drop.stop(t + 0.18);
  drop.onended = () => {
    for (const node of [drop, swell, pan]) node.disconnect();
  };
}
