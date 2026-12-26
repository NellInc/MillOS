/**
 * The mill's own bell (art entry F9): the school bell's voice, more than an octave
 * deeper and ringing longer. It carries across the valley and fades out before the
 * edge of the map. Nobody asked for it, so it never wakes a sleeping audio
 * context, and mute silences it.
 */
import { audioManager } from '../utils/audioManager';
import { strikeBell } from './schoolBellVoice';

/** D3: a bell of some five tonnes. */
export const MILL_BELL_PRIME_HZ = 146.8;
const RING = 1.35;
/** Full level inside this distance, metres, and none beyond the other. */
const NEAR = 45;
export const MILL_BELL_EARSHOT = 420;
export const MILL_BELL_LEVEL = 0.13;
/** Through the hall's roof and walls. */
const INDOORS = 0.4;

export function millBellLevel(distance: number, indoors = false): number {
  if (!Number.isFinite(distance) || distance >= MILL_BELL_EARSHOT) return 0;
  const rolloff = NEAR / Math.max(NEAR, distance);
  return MILL_BELL_LEVEL * rolloff * (1 - distance / MILL_BELL_EARSHOT) * (indoors ? INDOORS : 1);
}

/** One stroke. Returns false, creating nothing, when it cannot be heard. */
export function playMillBell({
  distance,
  pan,
  indoors,
}: {
  distance: number;
  pan: number;
  indoors: boolean;
}): boolean {
  if (audioManager.muted || audioManager.getAudioContext()?.state !== 'running') return false;
  return strikeBell({
    level: millBellLevel(distance, indoors),
    pan,
    prime: MILL_BELL_PRIME_HZ,
    ring: RING,
  });
}
