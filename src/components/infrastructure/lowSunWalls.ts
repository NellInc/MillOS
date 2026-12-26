import type * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import { GAIN_KEPT, LOW_SUN_KEY_GAIN, LOW_SUN_KEY_GAIN_APPLIED } from '../environment/keyLight';

/**
 * THE MILL'S WALLS IN A LOW SUN (art endView).
 *
 * The evening key is raised for level ground, which a low sun only skims, and a wall
 * that faces it takes all of it: red brick went one hot orange and the cream stone the
 * same salmon. Each gives back part of that light, so brick keeps its reds and browns.
 */
type Take = readonly [r: number, g: number, b: number];
export const LOW_SUN_BRICK: Take = [0.62, 0.72, 0.86];
export const LOW_SUN_STONE: Take = [0.76, 0.82, 0.88];
/** The castle's plaster is near white and stands in the haze: brighter than the sky behind it. */
export const LOW_SUN_PLASTER: Take = [0.42, 0.48, 0.57];

const ON = artOn('endView');

/** How far into the low sun the key stands: 0 by day and at night, 0.83 at 17.15. */
export const lowSunNow = (): number =>
  Math.max(0, (LOW_SUN_KEY_GAIN_APPLIED.value - 1) / (LOW_SUN_KEY_GAIN * GAIN_KEPT));

/** Dims a wall's colour by its share of the low sun. Writes and returns `colour`. */
export function lowSunOn(colour: THREE.Color, keep: Take, share = lowSunNow()): THREE.Color {
  if (!ON) return colour;
  const s = Math.min(1, share);
  colour.r *= 1 + (keep[0] - 1) * s;
  colour.g *= 1 + (keep[1] - 1) * s;
  colour.b *= 1 + (keep[2] - 1) * s;
  return colour;
}
