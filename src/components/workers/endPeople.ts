import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';

/**
 * The last round on people (art entry endPeople). One switch, but several looks that
 * may win or lose apart: a look that is not wanted is set to false here.
 */
const LOOKS = {
  /** The long coats: seams, half-belt, cuffs, a waist, and a skirt that sits down. */
  coat: true,
  /** Hair that lies in locks from its parting, whorl or knot. Out until judges have seen it
   * without the black specks its cut tips left; on their word, set it to true. */
  hair: true,
  /** Hair under the rim of a helmet, where a band of bare skin was. */
  rim: true,
  /** Checked shirts whose sleeves are checked too. */
  check: true,
  /** Laces and faces that do not glow after dark. */
  dark: true,
} as Record<'coat' | 'hair' | 'rim' | 'check' | 'dark', boolean>;

export const endPeople = (look: keyof typeof LOOKS): boolean => LOOKS[look] && artOn('endPeople');

/** Wool that has been worn returns this much light at the least, whatever it was dyed. */
const WORN = 0.082;

/** The same hue, no darker than worn wool: a navy coat at dusk stays a coat, not a hole. */
export function wornCloth(dye: string): string {
  const colour = new THREE.Color(dye);
  const light = 0.2126 * colour.r + 0.7152 * colour.g + 0.0722 * colour.b;
  if (light >= WORN) return dye;
  return `#${colour.multiplyScalar(WORN / Math.max(light, 0.001)).getHexString()}`;
}
