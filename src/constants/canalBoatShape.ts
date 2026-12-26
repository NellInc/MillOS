/**
 * The narrowboat's lines (ART E8boat), without three: her outline and her sheer in her
 * own frame, bow toward +z, metres. The hull, her ropes and fenders, the course's
 * clearances and the water's mirror all read these.
 */
import { artOn } from '../runtime/artSwitches';

/** The boat built in code, her crew and her load. Read once: the layout follows it. */
export const CANAL_BOAT_BUILT = artOn('E8boat') && artOn('E8');

/** Half her breadth, 2.16 m in all, and half her length. */
export const CANAL_BOAT_HALF = 1.08;
export const CANAL_BOAT_STEM = 6.475;
const FORE_SHOULDER = 2.9;
const AFT_SHOULDER = -4.55;

/** Half-breadth at the gunwale: a full bow that comes to a stem, and a round counter. */
export function canalBoatHalf(z: number): number {
  if (z > FORE_SHOULDER) {
    const t = Math.min(1, (z - FORE_SHOULDER) / (CANAL_BOAT_STEM - FORE_SHOULDER));
    return Math.max(0.02, CANAL_BOAT_HALF * (1 - t ** 2.4) ** 0.75);
  }
  if (z < AFT_SHOULDER) {
    const t = Math.min(1, (AFT_SHOULDER - z) / (CANAL_BOAT_STEM + AFT_SHOULDER));
    return Math.max(0.02, CANAL_BOAT_HALF * Math.sqrt(1 - t ** 2.3));
  }
  return CANAL_BOAT_HALF;
}

/** Top of the hull's side: low along the hold, up to the stem, a little up to the counter. */
export function canalBoatGunwale(z: number): number {
  if (z > 2.4) return 0.5 + 0.3 * ((z - 2.4) / 4.075) ** 2;
  if (z < -3.8) return 0.5 + 0.07 * ((-3.8 - z) / 2.675) ** 2;
  return 0.5;
}

/** The outline as a table, for whoever steers by it. */
export const CANAL_BOAT_OUTLINE: readonly (readonly [along: number, half: number])[] = [
  -6.475, -6.44, -6.36, -6.2, -6, -5.7, -5.3, -4.9, -4.55, 2.9, 3.6, 4.2, 4.8, 5.3, 5.7, 6, 6.2,
  6.36, 6.475,
].map((z) => [z, canalBoatHalf(z)] as const);

/** The decks lie a finger below the gunwale. */
export const canalBoatDeck = (z: number) => canalBoatGunwale(z) - 0.012;
type Place = readonly [number, number, number];
/** The dollies the lines are made fast to, stern first, at the height a line lies on them. */
export const CANAL_BOAT_DOLLIES: readonly Place[] = [
  [-0.5, canalBoatDeck(-5.72) + 0.2, -5.72],
  [-0.27, canalBoatDeck(5.42) + 0.2, 5.42],
];
/** The deck each line is coiled on. */
export const CANAL_BOAT_COILS: readonly Place[] = [
  [0.56, canalBoatDeck(-5.62) + 0.004, -5.62],
  [0.32, canalBoatDeck(4.78) + 0.02, 4.78],
];
/** The lamp on the cratch board: the middle of its glass. */
export const CANAL_BOAT_LAMP: Place = [0, 1.32, 4.17];
