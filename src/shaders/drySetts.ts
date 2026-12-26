import { artOn } from '../runtime/artSwitches';

/**
 * DRY SETTS IN THE SUN (A7).
 *
 * The village setts were given a satin polish for the evening's lanterns and
 * the rain. By day the same polish turned the whole street toward the sun into
 * one white sheet: the sun lay on it as on a pan, and the shine was then
 * multiplied by up to 2.9. Worn granite is dull when it is dry and lit from
 * above. So while the sun is up and the ground is dry the stones lose their
 * polish, and the extra shine is kept for lamps and rain. In its place the sunlit
 * stones are paler, as dry stone is: the street stays bright, but with its joints.
 *
 * `settDry` is 1 on a dry sunny day and 0 at night, under the moon and in rain.
 */
export const DRY_SETTS = {
  /** Strength of the key (green, as the shader has it) from which it counts as the sun. */
  sun: [0.7, 1.8],
  /** Dull with the sun this high (sine); a low sun keeps the evening's gold. */
  high: [0.1, 0.4],
  lowShare: 0.25,
  /** Wetness by which the polish is back. */
  wet: 0.22,
  /** Dry roughness: the stone's own, squeezed into this span. */
  rough: [0.74, 0.96],
  /** Share of the crowns' extra shine that a dry stone in the sun loses. */
  crown: 0.85,
  /** Dry stone in the sun is paler than its wet or shaded self by this much. */
  pale: 0.4,
} as const;

const f = (value: number) => value.toFixed(3);
const D = DRY_SETTS;

/** The word this adds to the material's cache key. */
export const drySettsKey = () => (artOn('A7') ? '_dry' : '');

/** After the stone's roughness is known, wet or dry. */
export const drySettsRoughness = () =>
  artOn('A7')
    ? /* glsl */ `
    float settDry = 0.0;
    #if NUM_DIR_LIGHTS > 0
      settDry = smoothstep(${f(D.sun[0])}, ${f(D.sun[1])}, directionalLights[0].color.g)
        * mix(${f(D.lowShare)}, 1.0, smoothstep(${f(D.high[0])}, ${f(D.high[1])}, dot(directionalLights[0].direction, viewMatrix[1].xyz)))
        * (1.0 - smoothstep(0.0, ${f(D.wet)}, uSurfaceWetness));
    #endif
    roughnessFactor = mix(roughnessFactor, mix(${f(D.rough[0])}, ${f(D.rough[1])}, roughnessFactor), settDry);`
    : '';

/** The extra shine of the stones' crowns, given back to lamps and rain, and the paler dry stone. */
export const drySettsCrown = () =>
  artOn('A7')
    ? `
    cobbleCrown *= 1.0 - ${f(D.crown)} * settDry;
    reflectedLight.directDiffuse *= 1.0 + ${f(D.pale)} * settDry;`
    : '';
