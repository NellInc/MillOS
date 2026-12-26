import * as THREE from 'three';
import {
  AMBIENT_DAY,
  SUN_KEY_NOON,
  getOvercastDeck,
  lowSunShare,
} from '../../simulation/atmosphere';
import { artOn, artTerm } from '../../runtime/artSwitches';
import { visualTerm } from '../../runtime/visualTerms';

/**
 * The key light's colour and its clear-air gain.
 *
 * `OptimizedSkySystem` places and damps the one shadow-casting light every
 * frame. What colour that light is, and how far a clear golden hour lifts it,
 * are decided here, beside the rest of the light energy: the intensities come
 * from `simulation/atmosphere.ts` and the fill from `SceneEnvironmentIBL`.
 */

/**
 * Key colour under a high clear sun (sRGB display hex). Warm white, luminance
 * 0.896 linear: the energy contract's (D-124) noon arithmetic uses that figure, so a
 * change here moves every sunlit surface.
 */
export const KEY_LIGHT_DAY = new THREE.Color('#fff2d6');
/**
 * Key colour at full golden hour: amber, not orange. The old `#ff963a` kept
 * 0.43 of the day colour's luminance, which is half of why golden hour read
 * murky; this keeps 0.46 and the gain below does the rest.
 */
export const KEY_LIGHT_GOLDEN = new THREE.Color('#ff9c48');
/** Key colour when the moon carries it. */
export const KEY_LIGHT_MOON = new THREE.Color('#9bbce5');

/** What the two sky lights hold until the first frame has sampled the sky. */
export const KEY_LIGHT_START = { key: SUN_KEY_NOON, ambient: AMBIENT_DAY } as const;

/**
 * Same-page control for the whole key (sun and moon), a measuring instrument:
 * at 0 a held frame shows the fill alone, so sun/shade ratios are read per
 * pixel. `LightingLayerIsolation` applies it at render time only.
 */
export const KEY_LIGHT_TERM = visualTerm('litKey');

/**
 * Gain on the key through a clear golden hour. An overcast deck removes it.
 *
 * It was 1.2 (2.0x at 17.25, goldenHour 0.83) against an
 * amber key. D-124 moves the amber to the last minutes
 * (`keyLightColour`), so at 17.25 the key is about 3800 K and its colour
 * carries 0.64 luminance instead of 0.53. The fill holds about noon's level
 * there, and the camera opens 0.3 stop (`goldenExposureLift`). On the
 * combined build at 1.2, sunlit meadow in `lake` read as straw (green/red
 * 0.88), and shaded lawn was near black (luma 24) beside it: a sunlit:shade
 * ratio near 4 on level ground, where a 7 degree sun gives about 2. At 0.4
 * (1.33x) the key on level ground is about the fill, so the ratio is about 2.
 * A sun-facing wall still takes about 4.5x the fill.
 */
export const KEY_GOLDEN_GAIN = 0.4;

export function keyGoldenBoost(goldenHour: number, overcastWeight: number): number {
  return 1 + KEY_GOLDEN_GAIN * goldenHour * (1 - overcastWeight);
}

/**
 * ART endView: how much of the amber the evening key keeps. All of it painted brick,
 * stone, lorry and dial one salmon; a camera that sees an evening gives part of it back.
 */
const AMBER_KEPT = artOn('endView') ? 0.6 : 1;

/**
 * How far toward amber the key has gone: `goldenHour` cubed (D-124). A 7
 * degree sun in clear air is about 3800 K, linear (1, 0.6, 0.3); the deep
 * amber belongs to the last couple of degrees. Cubed, 17.25 (goldenHour 0.83)
 * sits at 0.57, which gives linear (1, 0.57, 0.32), and the full amber arrives
 * as goldenHour reaches 1 near the horizon.
 */
export function keyAmberShare(goldenHour: number, strength = LOW_SUN_KEY_TERM.value): number {
  const g = Math.min(1, Math.max(0, Number.isFinite(goldenHour) ? goldenHour : 0));
  const s = Math.min(1, Math.max(0, Number.isFinite(strength) ? strength : 0));
  // Fifth form of the low-sun arm: squared (0.69 at 17.25, linear key (1, 0.5,
  // 0.24)) where cubed (0.57) left the sunlit apron at red - blue 22, which
  // read as afternoon. The arm off keeps the contract's cube.
  return g * g * (g + (1 - g) * s) * AMBER_KEPT;
}

/**
 * THE LOW-SUN KEY (term `litLowSun`, with the fill and exposure
 * in `SceneEnvironmentIBL`). Level ground takes a 7 degree sun at about 0.12
 * of its strength, so under the contract's key golden hour read as fill-lit
 * mid-afternoon. The key at goldenHour 0.83 (17.25) is raised x2.4 (x1.6 in
 * the first two forms, x1.47 in the third and fourth). Carried in the
 * colour, not the intensity: `OptimizedSkySystem` damps it, so a held frame would
 * never show a change there, while the colour is written whole every frame.
 * Every reader takes colour x intensity (three's light uniforms, `SunShafts`).
 * goldenHour is exactly 0 from about 19 degrees of sun up and at night, so
 * noon and night are bit-exact.
 */
export const LOW_SUN_KEY_TERM = visualTerm('litLowSun');
/**
 * Fifth form 1.69 (x2.4 at 17.25). At 0.85 (x1.71) with the squared amber
 * share the sunlit apron in `overview` stayed at red - blue 23 (fourth form
 * 21): on level ground a 7 degree key and the sky fill are near equal, so a
 * warmer key alone barely shows. At x2.4 the key outweighs the fill on sunlit
 * ground (linear sun to shade about 2.4) while the shade, set by the fill, does
 * not move. Sun-facing white faces, which clipped at x1.47 in the third and
 * fourth forms, sit under the display shoulder (`litShoulder`,
 * constants/colorGrade.ts).
 */
export const LOW_SUN_KEY_GAIN = 1.69;
/**
 * The low-sun gain as `keyLightColour` last wrote it into the key (1 from about
 * 19 degrees of sun up, and at night). Shared by reference as a uniform by
 * shading that reads the key's colour but must not follow this gain: the silo's
 * sky glow, which is the sky round the sun and not the sun (`machineSurfaces.ts`).
 */
export const LOW_SUN_KEY_GAIN_APPLIED = { value: 1 };

/** ART endView: how much of the raise is kept. All of it bleached cream walls, paper and paint. */
export const GAIN_KEPT = artOn('endView') ? 0.6 : 1;

const clampShare = (share: number) => Math.min(1, Math.max(0, Number.isFinite(share) ? share : 0));

export function lowSunKeyGain(goldenHour: number, strength = LOW_SUN_KEY_TERM.value): number {
  const g = Math.min(1, Math.max(0, Number.isFinite(goldenHour) ? goldenHour : 0));
  const s = Math.min(1, Math.max(0, Number.isFinite(strength) ? strength : 0));
  return 1 + LOW_SUN_KEY_GAIN * GAIN_KEPT * g * s;
}

const SUNSET_AMBER = artTerm('A19');

/**
 * How far into the amber hour the key's COLOUR stands (A19): by the sun's
 * height alone. `goldenHour` is that times how much of the sun is still there,
 * so read as a colour it drained the light back to day cream within minutes of
 * sunset, while the light itself was still strong: the silos went from gold to
 * noon silver under an orange sky. How strong the light is stays with
 * `goldenHour`; `lowSunShare` equals it to the last bit while the sun is up.
 * Under a closed deck (rain, storm) no low sun is left to hold on to, so there
 * the old fading stands: copper silos under a grey sky looked wrong.
 */
export function keyAmberHour(
  goldenHour: number,
  solarElevation: number,
  cloudCoverage = 0
): number {
  const low = Number.isFinite(solarElevation) ? lowSunShare(solarElevation) : goldenHour;
  // ART A19: the old share goes when A19 is on for good
  return (
    goldenHour + (low - goldenHour) * SUNSET_AMBER.value * (1 - getOvercastDeck(cloudCoverage))
  );
}

/**
 * The key's colour: day to golden by `keyAmberShare(amberHour)`, then toward
 * moonlight by the moon's share of the total key, times `lowSunKeyGain`.
 * Writes `target` and returns it.
 */
export function keyLightColour(
  target: THREE.Color,
  goldenHour: number,
  moonShare: number,
  amberHour = goldenHour
): THREE.Color {
  const gain = 1 + (lowSunKeyGain(goldenHour) - 1) * (1 - clampShare(moonShare));
  LOW_SUN_KEY_GAIN_APPLIED.value = gain;
  return target
    .copy(KEY_LIGHT_DAY)
    .lerp(KEY_LIGHT_GOLDEN, keyAmberShare(amberHour))
    .lerp(KEY_LIGHT_MOON, moonShare)
    .multiplyScalar(gain);
}
