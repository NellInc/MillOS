/**
 * Two short notes on a lorry's horn (art entry C14): a driver's thank-you as he pulls
 * out, lighter and quicker than the blast every lorry gives. Both notes are laid on the
 * audio clock in one go. It plays on audioManager's shared context into its master gain,
 * as the mill's bell does; nobody asked for it, so it never wakes a sleeping context,
 * and mute silences it.
 */
import { audioManager } from '../utils/audioManager';

/** The two reeds of the horn, Hz: a fourth apart, higher than the blast's. */
const REEDS = [294, 392] as const;
const LEVEL = 0.055;
/** Full level inside this distance, metres, and none beyond the other. */
const NEAR = 18;
export const LORRY_NOTES_EARSHOT = 240;
/** Through the hall's wall. */
const INDOORS = 0.5;

export function lorryNotesLevel(distance: number, indoors = false): number {
  if (!Number.isFinite(distance) || distance >= LORRY_NOTES_EARSHOT) return 0;
  const rolloff = NEAR / Math.max(NEAR, distance);
  return LEVEL * rolloff * (1 - distance / LORRY_NOTES_EARSHOT) * (indoors ? INDOORS : 1);
}

/** `apart`: seconds from one note's start to the next. Returns false, creating nothing, when it cannot be heard. */
export function playLorryNotes({
  distance,
  pan,
  indoors,
  apart,
  long,
}: {
  distance: number;
  pan: number;
  indoors: boolean;
  apart: number;
  long: number;
}): boolean {
  const ctx = audioManager.getAudioContext();
  const level = lorryNotesLevel(distance, indoors);
  if (audioManager.muted || ctx?.state !== 'running' || level <= 0) return false;
  const master = audioManager.getAnalyzerMasterGain();
  if (!master) return false;
  const start = ctx.currentTime + 0.01;
  const end = start + apart + long;
  const horn = ctx.createGain();
  const mouth = ctx.createBiquadFilter();
  const side = ctx.createStereoPanner();
  mouth.type = 'lowpass';
  mouth.frequency.value = indoors ? 700 : 1500;
  mouth.Q.value = 1.2;
  side.pan.value = Math.max(-1, Math.min(1, pan));
  horn.gain.setValueAtTime(0, start);
  for (const from of [start, start + apart]) {
    horn.gain.setValueAtTime(0, from);
    horn.gain.linearRampToValueAtTime(level, from + 0.025);
    horn.gain.setValueAtTime(level, from + long - 0.05);
    horn.gain.linearRampToValueAtTime(0, from + long);
  }
  horn.connect(mouth);
  mouth.connect(side);
  side.connect(master);
  REEDS.forEach((pitch, i) => {
    const reed = ctx.createOscillator();
    reed.type = 'sawtooth';
    reed.frequency.value = pitch;
    reed.connect(horn);
    reed.start(start);
    reed.stop(end + 0.05);
    if (i > 0) return;
    reed.onended = () => {
      horn.disconnect();
      mouth.disconnect();
      side.disconnect();
    };
  });
  return true;
}
