import type * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';

/**
 * THE AIR IN A LOW SUN (art endView).
 *
 * The evening haze was half as thick again as noon's and a light periwinkle, lighter than
 * the sky behind what it lay on: at the end of the opening film the mill, 160 m off, and
 * the castle stood there like a faded transfer. A fair evening's air is about as clear as
 * noon's. It takes the grey of the shade it lies in, and away from the sun it is darker
 * than the sky. `grazing` is how low the sun is, 0 by day and at night.
 */
const ON = artOn('endView');

/** What is left of the evening's extra haze. */
export const eveningHazeShare = (grazing: number): number => (ON ? 1 - 0.72 * grazing : 1);

/** Greys and darkens the air's colour in place, away from the sun the most. */
export function settleEveningAir(
  air: THREE.Color,
  grazing: number,
  sunAlignment: number
): THREE.Color {
  if (!ON || grazing <= 0) return air;
  const light = 0.2126 * air.r + 0.7152 * air.g + 0.0722 * air.b;
  const away = grazing * (1 - sunAlignment);
  const grey = 0.5 * away;
  const kept = 1 - 0.3 * away;
  return air.setRGB(
    (air.r + (light - air.r) * grey) * kept,
    (air.g + (light - air.g) * grey) * kept,
    (air.b + (light - air.b) * grey) * kept
  );
}
