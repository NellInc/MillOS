/**
 * Shade that reaches the foot of what casts it, on the near hills (art entry E2).
 *
 * The hill reads its shade from the dress texture's cover, once, from a crown's
 * height towards the sun. That puts a dark oval where a crown's shadow falls and
 * nothing between it and the trunk, and the castle's firs were not in the cover
 * at all, so they stood on the grass like cut paper. Here the firs are painted
 * in, and the cover is read at four heights instead of one: a narrow shade at
 * the foot that widens to the crown's. No draw is added.
 */

import { artOn } from '../../runtime/artSwitches';
import type { HillDressPatch } from './hillCountry';

/** Read once, when the page loads: it decides what the hill's program says. */
export const HILL_SHADE_JOINED = artOn('E2');

/** `at(t)`: the cover `t` of the way from the ground here to the casting height. */
const at = (t: number, extent: string) =>
  `texture2D(uAtmHillDressMap, atmUV + atmCoverOff * ${t.toFixed(2)} / ${extent}).r`;

/**
 * The share of shade, 0 to 1, from `atmCoverOff` (ground metres to the caster's
 * middle). `extent` is the texture's width in metres.
 */
export const joinedShadeGlsl = (extent: string) => /* glsl */ `
      float atmCast = max(smoothstep(0.15, 0.6, ${at(1, extent)}),
        max(smoothstep(0.45, 0.9, ${at(0.7, extent)}),
          max(smoothstep(0.7, 1.0, ${at(0.4, extent)}), smoothstep(0.78, 1.0, ${at(0.12, extent)}))));`;

/** The firs' cover: a little inside the skirt, so the shade starts under it. */
export function firShadePatches(
  wood: readonly { readonly x: number; readonly z: number; readonly radius: number }[]
): HillDressPatch[] {
  return wood.map(({ x, z, radius }) => ({ x, z, radius: radius * 0.72, kind: 'shade' }));
}
