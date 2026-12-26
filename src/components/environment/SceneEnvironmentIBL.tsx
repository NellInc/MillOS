import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { shownHour } from '../../runtime/openingHour';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import {
  createAtmosphereState,
  createCelestialState,
  sampleAtmosphere,
  sampleCelestial,
  SUN_KEY_NOON,
} from '../../simulation/atmosphere';
import { artOn } from '../../runtime/artSwitches';
import { visualTerm } from '../../runtime/visualTerms';
import { TONE_EXPOSURE } from '../../constants/colorGrade';
import { HALL_AFTER_DARK } from '../../shaders/hallAfterDark';
import { HALL_FILL_UNDO } from '../../shaders/interiorLighting';
import { LOW_SUN_KEY_GAIN_APPLIED } from './keyLight';

/**
 * Scene environment (image-based lighting) and hemisphere fill.
 *
 * WHY THIS EXISTS: nothing in the scene set `scene.environment`. Every metal
 * surface in the mill - and almost everything in a mill is metal - was lit by
 * direct light alone. A metallic BRDF puts essentially all of its response in
 * the specular lobe and takes its albedo out of the diffuse term, so with no
 * environment to reflect there is nothing left but a broad ambient wash. That
 * is the whole reason the machinery reads chalky rather than metallic.
 *
 * WHY NOT THE HDRI: `public/hdri/warehouse.hdr` exists and `MillScene` already
 * mounts it behind the Ultra reflections toggle, with a note that its PMREM
 * compile costs multiple seconds. That is fine for an explicit opt-in and
 * unacceptable for the default preset. A 128 x 64 procedural equirect costs
 * microseconds to author and a single small PMREM pass to convolve, and it has
 * a property the HDRI does not: it tracks the simulated sun, so reflections
 * move with the time of day.
 *
 * ONE SET OF COLOURS FOR THREE CONSUMERS. The bands are not authored constants.
 * They are read live from the sky's own state:
 *   - top      <- `scene.background`, which `OptimizedSkySystem` keeps equal to
 *                 the sky shader's `topColor` uniform.
 *   - horizon  <- `celestial-ambient-light.color`, already lerped night to day.
 *   - ground   <- terrain bounce, set below. The hemisphere blends a
 *     luminance-matched masonry tone into this base in daylight; the environment
 *     reflection keeps the broad landscape tone. Both follow the same daylight.
 *
 * FLOAT, NOT BYTES. The sun disc is authored well above 1.0 so metals get a
 * specular hit with some punch. A `Uint8` texture clamps that to a flat white
 * blob. It is also why the texture is tagged Linear rather than sRGB:
 * `THREE.Color` stores linear working-space values, so the samples are written
 * through unchanged instead of being decoded a second time.
 */

/**
 * Equirectangular source resolution.
 *
 * PMREM derives its cube size from `source.width / 4`, so a 64 x 32 source
 * produced 16 x 16 cube faces. A mirror-finish metal samples near mip 0, and
 * mip 0 of a 16 x 16 face is a 5.6 degree texel: chrome came back as flat
 * colour, which is why the vehicle materials had to be roughened to 0.26 to
 * hide it. 128 x 64 gives 32 x 32 faces - 2.8 degrees per texel - which is
 * enough to resolve the 12 degree solar disc as a round highlight and the
 * horizon as a gradient rather than a step.
 *
 * NOT HIGHER. The source is three smooth latitude bands plus one soft-edged
 * disc, so it is band-limited; 256 x 128 would resolve nothing that is in the
 * signal. The write loop below is the only real cost and it quadruples with
 * each step (2048 -> 8192 pixels here, still well inside a tenth of a
 * millisecond, and it runs at most every REGENERATE_MIN_INTERVAL_MS).
 */
const ENVIRONMENT_WIDTH = 128;
const ENVIRONMENT_HEIGHT = 64;

const AMBIENT_LIGHT_NAME = 'celestial-ambient-light';
export const HEMISPHERE_LIGHT_NAME = 'environment-hemisphere-fill';

/**
 * Weight of the environment - DIFFUSE **AND** SPECULAR, not diffuse alone.
 *
 * `getIBLIrradiance` returns `PI * radiance * envMapIntensity` and
 * `getIBLRadiance` returns `radiance * envMapIntensity`: one uniform scales the
 * irradiance a dielectric bounces and the reflection a metal mirrors. And
 * `scene.environmentIntensity` is that uniform for almost every material in the
 * project, because `WebGLMaterials` copies `material.envMapIntensity` into the
 * uniform only inside `if ( material.envMap )`, while `WebGLRenderer` then
 * overwrites it with `scene.environmentIntensity` for every standard material
 * whose own `envMap` is null. Set an `envMapIntensity` on a material with no
 * `envMap` and it is dead config.
 *
 * D-124 (2026-12-09): REFLECTION ONLY NOW. The shader no longer takes
 * diffuse irradiance from the PMREM (`shaders/interiorLighting.ts`,
 * `lights_fragment_maps`); the hemisphere carries the sky fill. This value now
 * sets only what non-adopted materials reflect, and is held at 0.3 so the energy
 * contract leaves every reflection as it was. The history below explains why it was low.
 *
 * ON THE FILL SIDE, WHICH IS WHY IT IS LOW. At a typical daytime sky radiance
 * around 0.35 linear, 0.3 contributes roughly 0.33 of irradiance. Added to
 * ambient 0.22 and the hemisphere's 0.22, total fill is about 0.77 against a
 * key of 3.10 - a shade over 2 stops. Raising this is the fastest way to
 * flatten the scene straight back out, so it is deliberately lower than a
 * physically-motivated value, and `SceneEnvironmentIBL.test.ts` pins it there:
 * the fill-budget assertion caps this constant at about 0.36.
 *
 * SO METALS OPT OUT INSTEAD. A metal has no diffuse term at all - its entire
 * appearance is the environment specular - and at 0.3 every bare metal surface
 * in the mill reflected the sky at a third of the sky's own brightness. The fix
 * is not to raise this number, which would drag the diffuse fill up with it,
 * but `adoptEnvironmentMap` below: materials above `METALLIC_ENVMAP_THRESHOLD`
 * are given the PMREM as their own `material.envMap`, which makes their own
 * `envMapIntensity` live and takes them off this dampener.
 */
export const ENVIRONMENT_INTENSITY = 0.3;

/**
 * D-124 (2026-12-09): THE REFLECTION LEVEL FOLLOWS THE FILL.
 *
 * `ENVIRONMENT_INTENSITY` above is now the reference arm's level and the
 * `litEnvLevel` control's. With the term on, the level is set each time the
 * PMREM is rebuilt so that a rough surface reflects the sky the hemisphere
 * fill implies: the PMREM's cosine-weighted mean radiance over the upper
 * hemisphere, times the level, equals the up-facing fill irradiance over pi
 * (`environmentReflectionLevel`). The bands are about twice as bright as that
 * fill at noon (the fill is held low for the 4.3:1 sun:shade of the contract), so
 * the level comes out near 0.5 by day, not 1. The shader
 * (`shaders/interiorLighting.ts`, `litDomeGain`) lifts SMOOTH dielectrics the
 * rest of the way to the bands themselves, so a mirror shows the sky at the
 * brightness the dome draws while rough sheen stays inside the fill budget.
 * Adopted metals keep their own authored `envMapIntensity` (about 1 = the
 * dome), as before.
 */
export const ENVIRONMENT_LEVEL_TERM = visualTerm('litEnvLevel');

/** Where `writeEnvironmentBands` finishes the horizon-to-zenith blend, as sin(elevation). */
export const ZENITH_BAND_SPAN = 0.55;

/**
 * The horizon band's share of the cosine-weighted mean over the upper
 * hemisphere: the integral of 2mu (1 - smoothstep(0, span, mu)) over mu in
 * [0, 1], which is span^2 x 0.3. The zenith band takes the rest. The sun disc
 * is left out: the key carries the sun.
 */
export const ENVIRONMENT_HORIZON_WEIGHT = ZENITH_BAND_SPAN * ZENITH_BAND_SPAN * 0.3;

/** Bounds on the level. The top bound keeps a reflection from out-shining the sky it reflects. */
export const ENVIRONMENT_LEVEL_MIN = 0.05;
export const ENVIRONMENT_LEVEL_MAX = 1;

const colourLuminance = (color: THREE.Color): number =>
  0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;

/**
 * The environment level that makes the PMREM's mean sky radiance equal the
 * hemisphere's up-facing irradiance over pi.
 *
 * @param skyFill the hemisphere's sky colour at intensity 1 (its irradiance on an up-facing surface)
 * @param top the zenith band written to the PMREM
 * @param horizon the horizon band written to the PMREM
 */
export function environmentReflectionLevel(
  skyFill: THREE.Color,
  top: THREE.Color,
  horizon: THREE.Color
): number {
  const bandMean =
    (1 - ENVIRONMENT_HORIZON_WEIGHT) * colourLuminance(top) +
    ENVIRONMENT_HORIZON_WEIGHT * colourLuminance(horizon);
  if (!(bandMean > 1e-5)) return ENVIRONMENT_LEVEL_MAX;
  const level = colourLuminance(skyFill) / Math.PI / bandMean;
  if (!Number.isFinite(level)) return ENVIRONMENT_INTENSITY;
  return THREE.MathUtils.clamp(level, ENVIRONMENT_LEVEL_MIN, ENVIRONMENT_LEVEL_MAX);
}

/**
 * Metalness at or above which a material takes the environment at its own
 * `envMapIntensity` rather than the scene's diffuse-fill value.
 *
 * DERIVED, NOT PICKED. A standard material's diffuse colour is
 * `albedo * (1 - metalness)`, so the extra fill an adopted material takes on is
 * `PI * radiance * envMapIntensity * (1 - metalness)`. Holding the budget the
 * fill test already asserts - a 3.10 key against ambient 0.22 + hemisphere 0.22
 * + IBL, at better than 3.5:1 - the worst case of `envMapIntensity` 1.0 against
 * a 0.35 sky needs `PI * 0.35 * (1 - m) <= 3.10 / 3.5 - 0.44`, which solves to
 * `m > 0.595`. 0.6 is the smallest round number that holds.
 *
 * It also happens to sit in a gap in the repo's own authoring: 0.5 appears 143
 * times as an unauthored default, while every material actually named as metal
 * is above it - painted metal 0.6, mill drums 0.7, silo bodies 0.75, steel and
 * mill bodies 0.85, water and puddles 0.9, chrome 0.95.
 */
export const METALLIC_ENVMAP_THRESHOLD = 0.6;

/** Hemisphere fill intensity, matched to the ambient term. */
export const HEMISPHERE_INTENSITY = 0.22;

/**
 * THE ENERGY CONTRACT'S SKY FILL (D-124, 2026-12-09).
 *
 * Three fills used to stack on every shadow: ambient 0.22, this hemisphere at
 * 0.22 and the PMREM's diffuse lobe at `ENVIRONMENT_INTENSITY`, about 0.24 of
 * albedo on flat open ground against a 0.54 sun term (yard: sun/shade 3.4).
 * Now the hemisphere is the ONLY daylight sky fill: `lights_fragment_maps`
 * no longer reads diffuse irradiance from the PMREM (shaders/interiorLighting.ts),
 * so the environment is reflection only and the fill can be set per hour
 * without touching what glass and metal reflect.
 *
 * `SKY_FILL_NOON` is the up-facing irradiance at clear noon, colour luminance 1:
 * 0.86 / PI * 1.02 exposure = 0.28 of albedo, against the 0.93 sun term that
 * `SUN_KEY_NOON` gives: 4.3:1 sun to shade on flat ground. 4.3 rather than 5
 * because the contract's own display targets (sun 62-72%, shade 26-36%) meet only
 * between about 2.5 and 5 once Neutral's black offset and the grade's
 * contrast are applied; 4.3 keeps shaded concrete above 25%.
 */
export const SKY_FILL_NOON = 0.86;
/**
 * The contract first shaped the noon level as `SKY_FILL_NOON x e^0.7`; the noon value it
 * gives is kept exactly (`skyFillNoonLevel`).
 */
export const SKY_FILL_ELEVATION_EXPONENT = 0.7;
/**
 * As the sun sinks the sky's share of the light RISES. A 7 degree
 * sun (17.25) still leaves the sky about 0.8 of its noon diffuse on flat
 * ground while the beam on flat ground falls to an eighth, so golden hour is
 * the SOFTEST light of the day, not the hardest. The first `e^0.7` cut the
 * fill to 0.44 of noon there, and lawns and shaded concrete read as dusk.
 * The curve is now `1 - exp(-e / scale)`, normalised to noon. At 0.105
 * it gave 0.85 of noon at 7 degrees; 0.05 gives 0.98
 * of noon at 7 degrees and 0.63 at 3, falling to 0 on the horizon, where the
 * legacy dusk path has taken over (`skyFillContractWeight`, `skyFillCeiling`).
 * On level ground at a 7 degree sun the sky gives about as much light as the
 * sun, so shaded lawn sits at about half the sunlit lawn beside it. At 0.85,
 * with the old key, it was a quarter.
 */
export const SKY_FILL_ELEVATION_SCALE = 0.05;
const SKY_FILL_NOON_ELEVATION = THREE.MathUtils.clamp(
  sampleAtmosphere(0, 12, 'clear').solarElevation,
  0.05,
  1
);
const skyFillShape = (e: number) => 1 - Math.exp(-e / SKY_FILL_ELEVATION_SCALE);
/** The clear-noon sky fill, unchanged since the energy contract (D-124). */
export const skyFillNoonLevel =
  SKY_FILL_NOON * Math.pow(SKY_FILL_NOON_ELEVATION, SKY_FILL_ELEVATION_EXPONENT);
/** Ground bounce relative to the sky's luminance, at a high and a low sun. */
export const GROUND_BOUNCE_HIGH = 0.6;
export const GROUND_BOUNCE_LOW = 0.35;
/** How much of the zenith's blue the noon fill keeps (1 = fully neutral). */
export const SKY_FILL_ZENITH_NEUTRALISE = 0.75;
/**
 * Golden-hour fill hue: the sky opposite a low sun is blue-violet, and the
 * horizon band the fill otherwise takes is the warm or teal glow near the sun.
 * Linear RGB; mixed in by `SKY_FILL_GOLDEN_TINT_AMOUNT x goldenHour`.
 */
export const SKY_FILL_GOLDEN_TINT = new THREE.Color(0.52, 0.56, 1);
export const SKY_FILL_GOLDEN_TINT_AMOUNT = 0.6;
/**
 * COOL SHADE (term `litCoolFill`). The daylight fill was pulled most of the
 * way to grey (`SKY_FILL_ZENITH_NEUTRALISE`, `DAYLIGHT_FILL_NEUTRALISE`) because
 * stock Neutral crushed a dark pixel's weak channel and turned blue shade navy;
 * the hue-true toe (D-124) removed that crush, and noon shade on concrete read
 * neutral (blue 0 to 7 over red; readers asked for cool sky fill). The fill's
 * chroma about its own luminance is raised by this factor, luminance kept, so
 * the energy contract does not move.
 */
export const COOL_FILL_CHROMA = 1.8;
export const COOL_FILL_TERM = visualTerm('litCoolFill');
/** The share of the old PMREM diffuse lobe folded into the legacy (sun-down) fill. */
export const LEGACY_DIFFUSE_ENVIRONMENT = 0.3;

/**
 * THE DUSK CEILING (D-124). The legacy dusk path took over from the contract
 * at daylight 0.5 with a fill brighter than the contract's 0.85 of noon at a
 * 7 degree sun: measured on the yard's shaded concrete (scene-linear), 0.077 at
 * 17.25, 0.069 at 17.5, then 0.094 at 18 and 0.103 at 18.25 while the sun was
 * still going down, and 0.070 at 19. The whole fill is now held under
 * `skyFillCeiling`: the contract's own curve by day (so noon and golden do not
 * move), and never under this share of noon, which is where the legacy blue
 * hour already sits at 19. The shade then falls into a plateau through sunset
 * instead of brightening as the sun goes. Night and blue hour sit under it.
 */
export const DUSK_FILL_PLATEAU = 0.78;

/**
 * GOLDEN-HOUR EXPOSURE (D-124, 2026-12-09). The camera opens
 * up as the light goes: a scalar on `toneMappingExposure`, before the tone
 * curve, keyed on the sun's true height (`sunDirection[1]`, the sine of its
 * elevation). 1 at and above 25 degrees, rising to `GOLDEN_EXPOSURE_LIFT`
 * (+0.3 stop) by 7 degrees, held to the horizon while the light keeps
 * falling, and back to 1 by the end of civil twilight (-6 degrees), so noon
 * and night do not move. Measured at 17.25 on the combined build before it:
 * village, yard and lake at 22-26% of full scale against noon's 41-54%.
 * `litGoldenExposure` is its paired control.
 */
export const GOLDEN_EXPOSURE_LIFT = 1.23;
/**
 * Low draws straight to the screen, without the lens that darkens the corners on the tiers
 * above, and its pictures stood about 5 levels brighter throughout. ART B13: the test goes when
 * B13 is on for good.
 */
const LOW_EXPOSURE = artOn('B13') ? 0.92 : 1;
export const GOLDEN_EXPOSURE_TERM = visualTerm('litGoldenExposure');
const SIN_DEG = (degrees: number) => Math.sin((degrees * Math.PI) / 180);

/** Exposure multiplier at a sun height given as the sine of its elevation. */
export function goldenExposureLift(sunHeight: number): number {
  if (!Number.isFinite(sunHeight)) return 1;
  const rise = 1 - THREE.MathUtils.smoothstep(sunHeight, SIN_DEG(7), SIN_DEG(25));
  const release = THREE.MathUtils.smoothstep(sunHeight, SIN_DEG(-6), 0);
  return 1 + (GOLDEN_EXPOSURE_LIFT - 1) * rise * release;
}

/**
 * THE LOW-SUN ARM (term `litLowSun`). The blind read of the combined
 * contract at 17.25 found the contract's fill, held at 0.98 of noon by a 7 degree
 * sun, made golden hour read as mid-afternoon: level ground takes the key at
 * sin(7 deg), about 0.12 of it, so the ground was fill-lit, and an amber key
 * plus a blue-violet fill in near-equal parts summed to lilac paving (overview
 * apron 112,104,111) with sun:shade 1.4-2.2:1 and nothing dark in the frame.
 *
 * Skylight at that height is about half of noon's diffuse, and paler and
 * warmer than the noon zenith. So below 7 degrees the fill is held under
 * `LOW_SUN_FILL_LEVEL` of noon, easing to 0.8 of that by 4 degrees below the
 * horizon so the dusk sweep keeps falling, and its hue goes to
 * `LOW_SUN_FILL_COLOUR` (b > g > r), released by 10 degrees down so the blue
 * hour keeps its own colour. Both fade out between 7 and 25 degrees, so noon
 * is untouched; the level cap only ever lowers a fill above it, so night is
 * untouched too.
 */
export const LOW_SUN_TERM = visualTerm('litLowSun');
/**
 * At 0.47 shade-filled frames crushed (lake shaded lawn 6,15,5; 11.7% of the
 * frame under luma 12); 0.64 left that lawn at luma 19. At 0.72, with the key
 * at x1.47, the arm won farm, overview and shipping in a blind read and lost
 * lake in both orders: shaded lawn at luma 21-23 against 33-35 without the
 * arm, and the display toe is steep there. 0.92 keeps the shade near the
 * contract's level, so what the arm changes is the key (its strength and
 * colour), the fill's hue and the exposure. Fifth form 0.98, the contract's own
 * level at 7 degrees, so the cap no longer bites there: it gives back the
 * shade the dropped exposure lift takes (`LOW_SUN_EXPOSURE_SHARE`), so the
 * shaded lawn holds while the sky and the sunlit faces come down.
 */
export const LOW_SUN_FILL_LEVEL = 0.98;
export const LOW_SUN_DUSK_FLOOR = 0.8;
/**
 * v2: share of the ground bounce's hue taken back to neutral (luminance
 * kept). The golden ground palette is orange, and a shaded wall takes half
 * its fill from it: v1 village shaded cream wall read 63,58,55, brown.
 */
export const LOW_SUN_GROUND_NEUTRALISE = 0.7;
/**
 * Linear RGB, b > g > r: the sky away from a low sun. First arm at (0.83,
 * 0.87, 1) left overview shade neutral (b/r 0.97 display); the key's amber and
 * the haze take more blue out than the hue suggests. (0.62, 0.72, 1) gave
 * shaded paving blue 12 over red at a fill of 0.72; with the fill at 0.92 that
 * much blue would turn sunlit ground lilac again, so the hue is paler. Fifth
 * form (0.58, 0.7, 1): the fourth left shaded apron blue only 5 to 10 over red,
 * and the warmer, stronger key (keyLight.ts) now outweighs the fill on sunlit
 * ground, which is what had turned it lilac.
 */
export const LOW_SUN_FILL_COLOUR = new THREE.Color(0.58, 0.7, 1);
/**
 * Share of the golden exposure lift the arm keeps. With the key raised in its
 * colour (`lowSunKeyGain`, keyLight.ts) the camera need not open as far, and
 * the shade and the sky come down with it: +0.16 stop instead of +0.3. More
 * would lift the shade, but every sunlit white face clips with it. Fifth form
 * 0: the last hour read over-exposed, the key at x2.4 (keyLight.ts) carries the
 * sunlit ground, and the hall, lit by its own banks, took the same lift and
 * stood brighter than at noon. The arm off keeps the contract's whole lift.
 * Only while the key is up: the cut fades out as the sun sets (2 degrees up to
 * 2 down), so twilight keeps the contract's lift (`litGoldenExposure`).
 */
export const LOW_SUN_EXPOSURE_SHARE = 0;

/** The share of the golden lift the arm removes at this sun height (a sine). */
export function lowSunExposureCut(sunHeight: number): number {
  if (!Number.isFinite(sunHeight)) return 0;
  return (
    (1 - LOW_SUN_EXPOSURE_SHARE) * THREE.MathUtils.smoothstep(sunHeight, SIN_DEG(-2), SIN_DEG(2))
  );
}
const _lowSunHue = new THREE.Color();

/** 1 at and below a 7 degree sun, 0 from 25 degrees (sun height as a sine). */
export function lowSunWeight(sunHeight: number): number {
  if (!Number.isFinite(sunHeight)) return 0;
  return 1 - THREE.MathUtils.smoothstep(sunHeight, SIN_DEG(7), SIN_DEG(25));
}

/** The hue share: the level's weight, released between 4 and 10 degrees down. */
export function lowSunHueWeight(sunHeight: number): number {
  if (!Number.isFinite(sunHeight)) return 0;
  return lowSunWeight(sunHeight) * THREE.MathUtils.smoothstep(sunHeight, SIN_DEG(-10), SIN_DEG(-4));
}

/** The most sky-fill luminance the low-sun arm allows at this sun. */
export function lowSunFillCeiling(sunHeight: number, lightMultiplier = 1): number {
  const weather = Number.isFinite(lightMultiplier) ? Math.max(0, lightMultiplier) : 1;
  const h = Number.isFinite(sunHeight) ? sunHeight : 1;
  const dusk = THREE.MathUtils.smoothstep(h, SIN_DEG(-4), SIN_DEG(7));
  return (
    skyFillNoonLevel *
    LOW_SUN_FILL_LEVEL *
    weather *
    (LOW_SUN_DUSK_FLOOR + (1 - LOW_SUN_DUSK_FLOOR) * dusk)
  );
}

/**
 * Indoors the arm is given back (term `litHallLowSun`, see `HALL_FILL_UNDO` in
 * interiorLighting.ts): the key's low-sun gain is divided out and the fill's
 * hue step restored, so the hall's saturated paint keeps its colour at dusk.
 */
export const HALL_LOW_SUN_TERM = visualTerm('litHallLowSun');
// Authored at half: in full (key back to x1 indoors) it matches litGlazing at
// 0.4, which took the raking sun off the floor and lost the hall's dusk blind
// read (D-142). Half keeps the key at x1.7 indoors.
HALL_LOW_SUN_TERM.value = 0.5;
const _hueSkyBefore = new THREE.Color();
const _hueTaken = { sky: new THREE.Color(), ground: new THREE.Color() };
const _hueGroundBefore = new THREE.Color();

/**
 * Apply the low-sun arm at `strength` (the term) to a sky and ground fill pair.
 * With `hueTaken`, also write what the hue step alone changed (before minus
 * after) into it; zero when the hue step does nothing.
 */
export function applyLowSunFill(
  sky: THREE.Color,
  ground: THREE.Color,
  sunHeight: number,
  lightMultiplier: number,
  strength: number,
  hueTaken?: { sky: THREE.Color; ground: THREE.Color }
): void {
  hueTaken?.sky.setRGB(0, 0, 0);
  hueTaken?.ground.setRGB(0, 0, 0);
  const s = Number.isFinite(strength) ? Math.max(0, Math.min(1, strength)) : 0;
  if (!(s > 0)) return;
  const level = lowSunWeight(sunHeight) * s;
  if (level > 0) {
    const lum = colourLuminance(sky);
    const ceiling = lowSunFillCeiling(sunHeight, lightMultiplier);
    if (lum > ceiling && ceiling >= 0) {
      const scale = 1 + (ceiling / lum - 1) * level;
      sky.multiplyScalar(scale);
      ground.multiplyScalar(scale);
    }
  }
  const hue = lowSunHueWeight(sunHeight) * s;
  if (hue > 0) {
    _hueSkyBefore.copy(sky);
    _hueGroundBefore.copy(ground);
    const lum = colourLuminance(sky);
    if (lum > 0) {
      _lowSunHue
        .copy(LOW_SUN_FILL_COLOUR)
        .multiplyScalar(lum / colourLuminance(LOW_SUN_FILL_COLOUR));
      sky.lerp(_lowSunHue, hue);
    }
    const groundLum = colourLuminance(ground);
    if (groundLum > 0) {
      _lowSunHue.setRGB(groundLum, groundLum, groundLum);
      ground.lerp(_lowSunHue, hue * LOW_SUN_GROUND_NEUTRALISE);
    }
    if (hueTaken) {
      // Signed: three's Color.sub clamps each channel at 0.
      const b = _hueSkyBefore;
      const g = _hueGroundBefore;
      hueTaken.sky.setRGB(b.r - sky.r, b.g - sky.g, b.b - sky.b);
      hueTaken.ground.setRGB(g.r - ground.r, g.g - ground.g, g.b - ground.b);
    }
  }
}

/** The most sky-fill luminance allowed at this sun (see `DUSK_FILL_PLATEAU`). */
export function skyFillCeiling(solarElevation: number, lightMultiplier = 1): number {
  const weather = Number.isFinite(lightMultiplier) ? Math.max(0, lightMultiplier) : 1;
  return Math.max(
    daySkyFill(solarElevation, lightMultiplier),
    skyFillNoonLevel * DUSK_FILL_PLATEAU * weather
  );
}

/** Scale a sky and ground fill pair down so the sky's luminance is at most `ceiling`. */
export function capSkyFill(sky: THREE.Color, ground: THREE.Color, ceiling: number): void {
  const lum = 0.2126 * sky.r + 0.7152 * sky.g + 0.0722 * sky.b;
  if (!(lum > ceiling) || !(ceiling >= 0)) return;
  const scale = ceiling / lum;
  sky.multiplyScalar(scale);
  ground.multiplyScalar(scale);
}

/**
 * Weight of the contract fill against the legacy curve: 1 while the sun is
 * about 10 degrees up or more (daylight 0.8), 0 once it is on the horizon
 * (0.5), where the dusk shoulder, the blue hour and the night lift take over
 * unchanged.
 */
export function skyFillContractWeight(daylight: number): number {
  if (!Number.isFinite(daylight)) return 1;
  return THREE.MathUtils.smoothstep(daylight, 0.5, 0.8);
}

/** Up-facing sky fill (colour luminance 1) for a sun at this elevation sine. */
export function daySkyFill(solarElevation: number, lightMultiplier = 1): number {
  const e = Number.isFinite(solarElevation) ? THREE.MathUtils.clamp(solarElevation, 0, 1) : 1;
  const weather = Number.isFinite(lightMultiplier) ? Math.max(0, lightMultiplier) : 1;
  return ((skyFillNoonLevel * skyFillShape(e)) / skyFillShape(SKY_FILL_NOON_ELEVATION)) * weather;
}

const _fillHorizon = new THREE.Color();
const _fillTop = new THREE.Color();

/**
 * The contract's hemisphere colours, energy included. Chroma comes from the
 * live sky (horizon and zenith, so the fill follows the sky's palette);
 * ENERGY comes from `daySkyFill`, never from the sky's luminance, so a retuned
 * sky cannot move the contract. At golden hour the fill leans to the zenith and
 * keeps more of its blue: the cool side of a warm key.
 */
export function skyFillColours(
  sky: THREE.Color,
  ground: THREE.Color,
  horizon: THREE.Color,
  top: THREE.Color,
  groundAlbedo: THREE.Color,
  daylight: number,
  solarElevation: number,
  lightMultiplier: number,
  goldenHour: number
): void {
  const golden = Number.isFinite(goldenHour) ? THREE.MathUtils.clamp(goldenHour, 0, 1) : 0;
  _fillHorizon.copy(horizon);
  _fillTop.copy(top);
  neutraliseDaylightFill(_fillTop, daylight, SKY_FILL_ZENITH_NEUTRALISE * (1 - 0.7 * golden));
  sky.copy(_fillHorizon).lerp(_fillTop, 0.5 + 0.3 * golden);
  sky.lerp(SKY_FILL_GOLDEN_TINT, SKY_FILL_GOLDEN_TINT_AMOUNT * golden);
  const coolFill = 1 + (COOL_FILL_CHROMA - 1) * clamp01(COOL_FILL_TERM.value);
  if (coolFill !== 1) {
    const lum = colourLuminance(sky);
    sky.setRGB(
      lum + (sky.r - lum) * coolFill,
      lum + (sky.g - lum) * coolFill,
      lum + (sky.b - lum) * coolFill
    );
  }
  // Skylight falls b > g > r: a red horizon glow must not leave the fill magenta
  // (D-124; golden-hour shade on #363b40 tarmac read r = g, so the fill had r > g).
  if (sky.r > sky.g) sky.r = sky.g;
  if (sky.r < 0) sky.r = 0;
  const energy = daySkyFill(solarElevation, lightMultiplier);
  normaliseLuminance(sky, energy);
  applyGroundBouncePalette(ground, groundAlbedo, daylight);
  const e = Number.isFinite(solarElevation) ? solarElevation : 1;
  const bounce = THREE.MathUtils.lerp(
    GROUND_BOUNCE_LOW,
    GROUND_BOUNCE_HIGH,
    THREE.MathUtils.smoothstep(e, 0.1, 0.6)
  );
  normaliseLuminance(ground, energy * bounce);
}

/** Scale a colour to the given Rec.709 luminance; a black colour becomes grey. */
function normaliseLuminance(target: THREE.Color, luminance: number): THREE.Color {
  const current = 0.2126 * target.r + 0.7152 * target.g + 0.0722 * target.b;
  if (!(current > 1e-6)) return target.setRGB(luminance, luminance, luminance);
  return target.multiplyScalar(luminance / current);
}

function addScaledColour(target: THREE.Color, source: THREE.Color, scale: number): void {
  target.r += source.r * scale;
  target.g += source.g * scale;
  target.b += source.b * scale;
}

/**
 * Reveal night silhouettes using the existing blue sky fill, with no extra
 * light or shadow pass. Daytime key/fill stays unchanged. Working if paired
 * night captures reveal surfaces while this intensity term is unchanged at noon.
 * A civil-twilight shoulder keeps shaded stone readable as the direct sun fades.
 * Working if dusk gains separation while noon and deep-night endpoints stay exact.
 */
export function hemisphereFillIntensity(
  daylight: number,
  sunAboveHorizon = 0,
  blueHour = 0
): number {
  const t = THREE.MathUtils.clamp(daylight, 0, 1);
  const night = 1 - t * t * (3 - 2 * t);
  const dusk = 16 * t * t * (1 - t) * (1 - t);
  // The shoulder exists for the hour AFTER sunset, when there is no key at all.
  // With the sun still on the horizon it swamped the low key 2.5 to 1 and took
  // every long dawn shadow with it (base-med-06: hall and silo shadows absent).
  const sunUp = Number.isFinite(sunAboveHorizon) ? THREE.MathUtils.clamp(sunAboveHorizon, 0, 1) : 0;
  const shoulder = HEMISPHERE_INTENSITY + 1.38 * night + 1.6 * dusk * (1 - 0.45 * sunUp);
  const sky = Number.isFinite(blueHour) ? THREE.MathUtils.clamp(blueHour, 0, 1) : 0;
  return Math.max(shoulder, BLUE_HOUR_FILL_INTENSITY * sky);
}

/**
 * MOONLIT FILL (term `litMoonFill`). At 22:00 the forecourt's foreground
 * (grass, the layby, a blue car) read 27-34% near-black (fidelity judge,
 * c8art-night): the night lift fills open paving but leaves dark albedos at
 * luma 5-11. This adds `MOON_FILL_LIFT` to the night hemisphere, by darkness,
 * so day and dusk are exactly unchanged. No light, no pass, no recompile.
 * At 0.5 the lift took the forecourt's bottom quarter from 24% to 19% of
 * pixels under luma 6 and the shipping foreground from luma 21 to 24.
 */
export const MOON_FILL_LIFT = 0.8;
const MOON_FILL_TERM = visualTerm('litMoonFill');
export function moonFillLift(daylight: number): number {
  const t = THREE.MathUtils.clamp(Number.isFinite(daylight) ? daylight : 1, 0, 1);
  const night = 1 - t * t * (3 - 2 * t);
  return MOON_FILL_LIFT * Math.min(1, Math.max(0, MOON_FILL_TERM.value)) * night;
}

/**
 * Hemisphere intensity the blue-hour sky holds as a floor.
 *
 * The dusk shoulder above is keyed on `daylight`, a smoothstep of solar
 * elevation that is 0.05 by 19:00 (sun 15 degrees down), so it peaks at sunset
 * and is gone an hour later. The sky's blue hour is keyed on elevation itself
 * and peaks at 19:00 (weight 0.73, horizon still #7186ad-bright): the sky glowed
 * while the ground took night fill, and the 19:00 captures read ground 15-34/255
 * against 11-28 at 22:00 under a sky three times brighter (maps2-dusk-base-med).
 * Taking the larger of the two lets the ground follow the sky that is still lit.
 * At 3.9 the 19:00 fill is 2.8 (shoulder 1.64): about 1.5x the ground light,
 * between 17:30 and night on screen. 18:30 keeps its larger shoulder, so the
 * curve stays monotonic; noon and full night have zero blue hour and are exact.
 */
export const BLUE_HOUR_FILL_INTENSITY = 3.9;

/**
 * The sky's blue-hour weight, restated from `getSkyBlueHourWeight` in
 * `OptimizedSkySystem` (which imports this module, so importing it back would
 * make a cycle). `SceneEnvironmentIBL.test.ts` pins the two to each other.
 */
export function blueHourFillWeight(solarElevation: number, twilight: number): number {
  if (!Number.isFinite(solarElevation) || !Number.isFinite(twilight)) return 0;
  return (
    twilight *
    (1 - THREE.MathUtils.smoothstep(solarElevation, -0.24, -0.02)) *
    THREE.MathUtils.smoothstep(solarElevation, -0.52, -0.24)
  );
}

/**
 * How much of the night fill's colour is pulled to neutral at full dark. 0.55
 * until the energy contract (D-124); both of its causes (the fill reaching inside the hall, and
 * stock Neutral zeroing a weak channel) are gone, and at 0.55 the night apron
 * measured (23, 22, 25): grey, where the target is dark blue.
 */
export const NIGHT_FILL_NEUTRALISE = 0.3;

/**
 * Pull the night sky's blue toward its own luminance, by darkness.
 *
 * The 1.6 night lift is unoccluded: it reaches inside the hall as well, where
 * it turned grey steel deep blue under warm work lights, and a blue-painted box
 * in the yard rendered with its red channel at zero. A moonlit scene still
 * reads cool (blue stays the largest channel); it just stops being monochrome.
 * Dawn, day and dusk are exactly unchanged. Working if night captures keep
 * their luminance while interior steel and painted objects regain their hue.
 */
export function neutraliseNightFill(target: THREE.Color, daylight: number): THREE.Color {
  const d = Number.isFinite(daylight) ? daylight : 1;
  const t = THREE.MathUtils.clamp(d / 0.35, 0, 1);
  const weight = (1 - t * t * (3 - 2 * t)) * NIGHT_FILL_NEUTRALISE;
  if (weight <= 0) return target;
  const luminance = 0.2126 * target.r + 0.7152 * target.g + 0.0722 * target.b;
  return target.lerp(_neutral.setRGB(luminance, luminance, luminance), weight);
}

/**
 * How much of the daylight fill's colour is pulled to neutral at full day.
 *
 * 0.65, from 0.55 (2026-11-06): the Neutral tone map subtracts one black offset,
 * set by a pixel's smallest channel, from all three, so a dark pixel's chroma is
 * multiplied on the way to the screen. Shade lit by fill alone came out navy:
 * receiving's dock-canopy tarmac read sRGB (28, 45, 55) beside (107, 105, 94) in
 * sun, from a scene colour whose red/blue was a mild 0.64. The ambient and the
 * hemisphere sky read this colour; the zenith band takes its own, stronger,
 * `DAYLIGHT_ZENITH_FILL_NEUTRALISE`. Luminance and every intensity are unchanged.
 */
export const DAYLIGHT_FILL_NEUTRALISE = 0.65;

/**
 * The same pull for the environment's zenith band, the raw sky top (#70aed8,
 * red/blue 0.24 linear against the horizon's 0.48). On an up-facing surface it
 * is about a third of the fill and the bluest part of it. At 0.9 blue is still
 * its largest channel; the rendered sky keeps its own colour (fx-ab3-noon, fx-ab3-dusk).
 */
export const DAYLIGHT_ZENITH_FILL_NEUTRALISE = 0.9;

/**
 * Paired rendered control for `neutraliseDaylightFill`, never a cache key.
 * Mirrored on the hemisphere's `userData.daylightFillNeutralise` so a probe on
 * one page load can switch the term off between two frames.
 */
export const DAYLIGHT_FILL_NEUTRALISE_STRENGTH = { value: 1 };

/**
 * Pull the DAYTIME sky fill toward its own luminance.
 *
 * The ambient, the hemisphere sky and the IBL bands all carried the raw clear
 * horizon (#a3cce2: linear red 0.37 against blue 0.76), so everything lit by
 * fill alone went cyan: the shaded hall aisle read sRGB (60, 87, 98) beside a
 * neutral (93, 99, 96), tree shadows on grass turned teal, and the near door
 * columns lost their red channel entirely (final-med-12: a fifth of the
 * interior frame at red <= 5). Skylight is bluer than the sun, not cyan-tinted
 * paint: after this the fill keeps blue as its largest channel at about a
 * third of the chroma (`amount` 0.65), with its luminance exact, so shadows
 * stay cool and lit.
 *
 * Takes over from `neutraliseNightFill` where that one ends (daylight 0.35) so
 * the two together never step; exactly inert below it.
 * Working if shaded floors and shadowed grass lose the teal cast at noon while
 * night captures are unchanged.
 */
export function neutraliseDaylightFill(
  target: THREE.Color,
  daylight: number,
  amount: number = DAYLIGHT_FILL_NEUTRALISE
): THREE.Color {
  const d = Number.isFinite(daylight) ? daylight : 1;
  const t = THREE.MathUtils.clamp((d - 0.35) / 0.45, 0, 1);
  const weight =
    t *
    t *
    (3 - 2 * t) *
    THREE.MathUtils.clamp(amount, 0, 1) *
    THREE.MathUtils.clamp(DAYLIGHT_FILL_NEUTRALISE_STRENGTH.value, 0, 1);
  if (weight <= 0) return target;
  const luminance = 0.2126 * target.r + 0.7152 * target.g + 0.0722 * target.b;
  return target.lerp(_neutral.setRGB(luminance, luminance, luminance), weight);
}

/**
 * THE REFLECTED SKY KEEPS ITS COLOUR (term `litEnvSkyHue`). The PMREM's bands
 * were the FILL's colours, pulled most of the way to grey (horizon 0.65 via the
 * ambient, zenith 0.9) for the old toe's sake, so glass and water mirrored a
 * grey veil: the hall's front glazing from `overview` at noon read blue/red
 * 0.98. Since D-124 the PMREM lights nothing diffusely and indoors its
 * reflection takes the sky visibility, so it can carry the sky's own hue:
 * under the term the zenith band skips its neutralisation and the horizon band
 * has the ambient's undone (luminance kept, so the reflection level holds).
 */
export const ENV_SKY_HUE_TERM = visualTerm('litEnvSkyHue');
// At full strength the silo stiffener rings and roof cones read saturated blue
// (ring patch b/r 1.16 against 1.00 with the term off, bluer than the sky's own
// reflection could be) and both silo views lost their blind read (D-142).
ENV_SKY_HUE_TERM.value = 0.35;

/** Undo `neutraliseDaylightFill` (at its default amount) on a colour, by `strength`. */
export function restoreDaylightHue(
  target: THREE.Color,
  daylight: number,
  strength: number
): THREE.Color {
  const s = Number.isFinite(strength) ? Math.min(1, Math.max(0, strength)) : 0;
  const d = Number.isFinite(daylight) ? daylight : 1;
  const t = THREE.MathUtils.clamp((d - 0.35) / 0.45, 0, 1);
  const w =
    t *
    t *
    (3 - 2 * t) *
    DAYLIGHT_FILL_NEUTRALISE *
    THREE.MathUtils.clamp(DAYLIGHT_FILL_NEUTRALISE_STRENGTH.value, 0, 1);
  if (!(s > 0) || !(w > 0) || w >= 0.95) return target;
  const luminance = 0.2126 * target.r + 0.7152 * target.g + 0.0722 * target.b;
  const k = (s * w) / (1 - w);
  target.r = Math.max(0, target.r + (target.r - luminance) * k);
  target.g = Math.max(0, target.g + (target.g - luminance) * k);
  target.b = Math.max(0, target.b + (target.b - luminance) * k);
  return target;
}

const HEMISPHERE_USER_DATA = { daylightFillNeutralise: DAYLIGHT_FILL_NEUTRALISE_STRENGTH };

/** How much of the twilight fill's colour is pulled to a warm neutral. */
export const TWILIGHT_FILL_NEUTRALISE = 0.75;
/** Warm-neutral grey the twilight fill is pulled toward, at unit luminance. */
const TWILIGHT_GREY = new THREE.Color(1.03, 1.0, 0.95);
TWILIGHT_GREY.multiplyScalar(
  1 / (0.2126 * TWILIGHT_GREY.r + 0.7152 * TWILIGHT_GREY.g + 0.0722 * TWILIGHT_GREY.b)
);

/**
 * Pull the twilight horizon fill toward a warm neutral grey.
 *
 * Around sunset the horizon the hemisphere copies is the blue-hour violet
 * mixed with the warm band, a mauve (#a5908f at 18:30), and the dusk shoulder
 * lifts it to 2.2: it carried 56% of the yard's light and turned the beige
 * tarmac violet. Skylight on the ground at civil twilight is mostly the
 * overhead dome, close to neutral; the sky itself keeps its colour. Bell over
 * the twilight band of solar elevation, exactly inert at noon and deep night
 * (the night fill has its own neutralisation).
 * Working if dusk tarmac reads neutral-warm grey while the sky stays mauve.
 */
export function neutraliseTwilightFill(target: THREE.Color, solarElevation: number): THREE.Color {
  if (!Number.isFinite(solarElevation)) return target;
  const weight =
    THREE.MathUtils.smoothstep(solarElevation, -0.42, -0.22) *
    (1 - THREE.MathUtils.smoothstep(solarElevation, -0.02, 0.1)) *
    TWILIGHT_FILL_NEUTRALISE;
  if (weight <= 0) return target;
  const luminance = 0.2126 * target.r + 0.7152 * target.g + 0.0722 * target.b;
  return target.lerp(_neutral.copy(TWILIGHT_GREY).multiplyScalar(luminance), weight);
}

/** Angular radius of the sun disc stamped into the environment, in radians. */
export const SUN_DISC_RADIANS = (6 * Math.PI) / 180;

/** Peak radiance of the disc, as a multiple of the zenith band. */
export const SUN_DISC_GAIN = 7.5;

/** Sun intensity that counts as full daylight when scaling the disc. */
export const SUN_REFERENCE_INTENSITY = SUN_KEY_NOON;

/** Terrain albedo the hemisphere bounces, and the warm it takes at golden hour. */
const GROUND_ALBEDO = new THREE.Color('#6f806c');
const GROUND_GOLDEN = new THREE.Color('#c2803e');

const MASONRY_BOUNCE = new THREE.Color('#978a71');
const MASONRY_LUMINANCE =
  0.2126 * MASONRY_BOUNCE.r + 0.7152 * MASONRY_BOUNCE.g + 0.0722 * MASONRY_BOUNCE.b;
/** Mix the earth/brick/stone bounce into the grass-only hemisphere colour.
 * The luminance and existing key/fill budget remain exact. Working if a paired
 * daytime capture loses the green cast on shaded cream walls without adding
 * light energy, and night illumination remains unchanged.
 */
export function applyGroundBouncePalette(
  target: THREE.Color,
  source: THREE.Color,
  daylight: number
): THREE.Color {
  const luminance = 0.2126 * source.r + 0.7152 * source.g + 0.0722 * source.b;
  target.copy(MASONRY_BOUNCE).multiplyScalar(luminance / MASONRY_LUMINANCE);
  return target.lerp(source, 1 - 0.6 * THREE.MathUtils.clamp(daylight, 0, 1));
}

/**
 * The ground bounce scales with the light actually reaching the ground, read
 * off the live horizon against clear daylight's (`OptimizedSkySystem`'s
 * `dayHorizon`). Clear noon is exactly unchanged; night keeps a small floor.
 */
const DAY_HORIZON = new THREE.Color('#a3cce2');
const DAY_HORIZON_LUMINANCE =
  0.2126 * DAY_HORIZON.r + 0.7152 * DAY_HORIZON.g + 0.0722 * DAY_HORIZON.b;
const GROUND_NIGHT_FLOOR = 0.12;

/**
 * Calibrate the existing hemisphere to its clear-noon white-irradiance budget.
 * Its coloured sky previously delivered only 0.565 of that nominal energy.
 * This deliberately adds diffuse fill: at noon the brightest direction reaches
 * HEMISPHERE_INTENSITY in luminance, while vertical faces receive less. A common
 * sky/ground gain preserves their chromaticities and ratio, including weather
 * attenuation. Never normalize the live, possibly storm-darkened sky to white.
 * Working if shaded faces gain readable form without changing the sun, PMREM,
 * shadow passes or twilight/night light, and paired captures retain contrast.
 */
export function daylightHemisphereGain(daylight: number): number {
  if (!Number.isFinite(daylight)) return 1;
  return 1 + (1 / DAY_HORIZON_LUMINANCE - 1) * THREE.MathUtils.smoothstep(daylight, 0.85, 1);
}

/** Solar disc tint, matched to the key light's own noon-to-golden ramp. */
const SUN_TINT_DAY = new THREE.Color('#fff1cf');
const SUN_TINT_GOLDEN = new THREE.Color('#ff9638');

/**
 * Minimum change before the environment is convolved again.
 *
 * PMREM is cheap here but not free, and the sun moves a fraction of a degree
 * per real second at default game speed. Regenerating on a fixed timer would be
 * pure waste at night and too coarse at sunrise; keying on actual movement is
 * both.
 */
const REGENERATE_SUN_DOT = 0.9993;
const REGENERATE_COLOR_DELTA = 0.012;
const REGENERATE_MIN_INTERVAL_MS = 400;

// Scratch. No allocation inside useFrame.
const _top = new THREE.Color();
const _horizon = new THREE.Color();
const _ground = new THREE.Color();
const _sunTint = new THREE.Color();
const _band = new THREE.Color();
const _disc = new THREE.Color();
const _sunDirection = new THREE.Vector3();
const _sampleDirection = new THREE.Vector3();
const _celestial = createCelestialState();
const _neutral = new THREE.Color();
const _legacySky = new THREE.Color();
const _legacyGround = new THREE.Color();
const _envBand = new THREE.Color();
const _contractSky = new THREE.Color();
const _contractGround = new THREE.Color();

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));

const smoothstep = (edge0: number, edge1: number, value: number): number => {
  if (edge0 === edge1) return value >= edge1 ? 1 : 0;
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};

/** Squared RGB distance, used as the "has this drifted enough to matter" test. */
export function colorDistanceSquared(a: THREE.Color, b: THREE.Color): number {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return dr * dr + dg * dg + db * db;
}

/** Empty linear-float equirectangular source for the environment. */
export function createEnvironmentSource(
  width: number = ENVIRONMENT_WIDTH,
  height: number = ENVIRONMENT_HEIGHT
): THREE.DataTexture {
  const texture = new THREE.DataTexture(
    new Float32Array(width * height * 4),
    width,
    height,
    THREE.RGBAFormat,
    THREE.FloatType
  );
  texture.mapping = THREE.EquirectangularReflectionMapping;
  // Linear, not sRGB: the samples written below are `THREE.Color` channels,
  // which are already in the linear working space. Tagging this sRGB would
  // decode them a second time and wash the whole environment out.
  texture.colorSpace = THREE.LinearSRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Paint the three latitude bands plus the solar disc into an equirect source.
 *
 * `EquirectangularReflectionMapping` samples with
 * `v = asin(dir.y) / PI + 0.5`, and a `DataTexture` row 0 is v = 0, so rows run
 * from straight down to straight up.
 */
export function writeEnvironmentBands(
  texture: THREE.DataTexture,
  top: THREE.Color,
  horizon: THREE.Color,
  ground: THREE.Color,
  sunDirection: THREE.Vector3,
  discColor: THREE.Color,
  valleyLight = 0
): void {
  const width = texture.image.width;
  const height = texture.image.height;
  const data = texture.image.data as Float32Array;
  const discCos = Math.cos(SUN_DISC_RADIANS);
  const strength = clamp01(valleyLight);

  for (let y = 0; y < height; y += 1) {
    const v = (y + 0.5) / height;
    const elevation = (v - 0.5) * Math.PI;
    const dirY = Math.sin(elevation);
    const radial = Math.cos(elevation);

    _band.copy(horizon);
    if (dirY >= 0) {
      _band.lerp(top, smoothstep(0, ZENITH_BAND_SPAN, dirY));
    } else {
      _band.lerp(ground, smoothstep(0, -0.35, dirY));
    }

    // A dark tree line below a long break in the sky. Keeping these features
    // wide lets them survive the roughness mip used by brushed steel. Light
    // is borrowed from the horizon, so a dark sky cannot light up the mill.
    const skyline = 1 - smoothstep(0.035, 0.19, Math.abs(dirY));
    const opening = smoothstep(0.06, 0.23, dirY) * (1 - smoothstep(0.37, 0.74, dirY));
    const shoulder = smoothstep(-0.5, 0.1, dirY) * (1 - smoothstep(0.62, 1, dirY));
    for (let x = 0; x < width; x += 1) {
      const u = (x + 0.5) / width;
      const longitude = (u - 0.5) * Math.PI * 2;
      _sampleDirection.set(radial * Math.cos(longitude), dirY, radial * Math.sin(longitude));

      let r = _band.r;
      let g = _band.g;
      let b = _band.b;

      const alignment = _sampleDirection.dot(sunDirection);
      if (strength > 0) {
        // Two unequal banks of clerestory light along the mill's long axis.
        // The sunward bank catches straw gold; the return stays pearl blue.
        // Cartesian lobes meet at the equirect seam and vanish at the poles.
        const side = _sampleDirection.x;
        const bank = smoothstep(0.55, 0.93, Math.abs(side));
        const toward = alignment - dirY * sunDirection.y;
        const key = opening * bank * (0.98 + 0.62 * toward);
        // Break up the long reflection in tanks and polished pipe bends.
        // cos(4 * longitude) times radial^4 has zero mean on each latitude,
        // closes across the seam and vanishes at both poles. Bake into the
        // existing environment, never a per-fragment reflection lookup.
        const z = _sampleDirection.z;
        const sweep = side * side - z * z;
        const panes = sweep * sweep - 4 * side * side * z * z;
        const modelling = 0.37 * toward * shoulder - 0.56 * skyline + 0.36 * panes * opening;
        r *= 1 + strength * (modelling + key * (1.01 + 0.17 * toward));
        g *= 1 + strength * (modelling + key);
        b *= 1 + strength * (modelling + key * (1.02 - 0.2 * toward));
      }
      if (alignment > discCos) {
        // Soft-edged so a 64 x 32 source does not alias the disc into a square.
        const falloff = smoothstep(discCos, 1, alignment);
        r += discColor.r * falloff;
        g += discColor.g * falloff;
        b += discColor.b * falloff;
      }

      const offset = (y * width + x) * 4;
      data[offset] = r;
      data[offset + 1] = g;
      data[offset + 2] = b;
      data[offset + 3] = 1;
    }
  }

  texture.needsUpdate = true;
}

/**
 * The slice of a material this rig touches, described structurally so the
 * traversal never has to narrow to a class it may not have.
 */
interface EnvironmentAwareMaterial {
  isMeshStandardMaterial?: boolean;
  metalness?: number;
  metalnessMap?: THREE.Texture | null;
  envMap?: THREE.Texture | null;
}

/**
 * Is this material uniformly metallic enough to be taken off the diffuse-fill
 * dampener?
 *
 * A glTF PBR atlas with a `metalnessMap` must set scalar `metalness = 1` as
 * the map multiplier even when 90%+ of its texels are dielectric stucco, stone,
 * wood, or hide (`metalnessMap.b = 0`). Adopting `envMap` on such a material
 * lifts `envMapIntensity` from `ENVIRONMENT_INTENSITY` (0.3) to 1.0 on every
 * dielectric texel, tripling diffuse IBL fill and washing out directional
 * shadows across the asset. Exclude mapped-metalness materials so their
 * dielectric faces keep the 3.5:1 key/fill shadow budget while their metallic
 * texels still catch direct sun specular and scene IBL.
 */
export function shouldAdoptEnvironmentMap(material: THREE.Material): boolean {
  const candidate = material as EnvironmentAwareMaterial;
  return (
    candidate.isMeshStandardMaterial === true &&
    !candidate.metalnessMap &&
    (candidate.metalness ?? 0) >= METALLIC_ENVMAP_THRESHOLD
  );
}

// Traversal state. Module-level so the visitor is allocated once and a pass
// costs nothing beyond the walk itself - these run inside `useFrame`.
let _envMapTexture: THREE.Texture | null = null;
let _envMapReleasing = false;
let _envMapTouched = 0;

function applyEnvironmentMap(material: THREE.Material): void {
  const candidate = material as EnvironmentAwareMaterial;

  if (_envMapReleasing) {
    // Keyed on identity, not on the metalness predicate: a material whose
    // metalness was changed after adoption must still let go of the texture.
    if (candidate.envMap !== _envMapTexture) return;
    candidate.envMap = null;
    _envMapTouched += 1;
    return;
  }

  // An aisle probe owns its local PMREM until it restores the sky. A later
  // adoption sweep must not swap the sky back under the local shader.
  if (material.defines?.MILLOS_HALL_PROBE || !shouldAdoptEnvironmentMap(material)) return;
  if (candidate.envMap === _envMapTexture) return;
  candidate.envMap = _envMapTexture;
  _envMapTouched += 1;
}

const environmentMapVisitor = (object: THREE.Object3D): void => {
  const material = (object as Partial<THREE.Mesh>).material;
  if (!material) return;
  if (Array.isArray(material)) {
    for (let index = 0; index < material.length; index += 1) {
      applyEnvironmentMap(material[index]);
    }
    return;
  }
  applyEnvironmentMap(material);
};

/**
 * Point every metallic material in the graph at `texture` as its own `envMap`.
 *
 * WHAT THIS BUYS. Until a standard material owns an `envMap`, `WebGLRenderer`
 * overwrites its `envMapIntensity` uniform with `scene.environmentIntensity` on
 * every draw, so the per-material value is inert (see the note on
 * `ENVIRONMENT_INTENSITY`). Assigning the environment the material is already
 * being lit by flips that one branch: the material now supplies its own weight.
 * Metals are the only materials given this, and it is self-limiting - a metal's
 * diffuse colour is `albedo * (1 - metalness)`, so the extra irradiance a
 * 0.6-and-up material can add to the scene's fill is bounded by construction.
 *
 * NO `needsUpdate`, DELIBERATELY. The texture assigned is the same object as
 * `scene.environment`, and the renderer resolves the program from
 * `material.envMap || scene.environment`, so the program parameters, the cache
 * key and `materialProperties.envMap` are all unchanged - there is nothing to
 * recompile. `refreshMaterialUniforms` runs on every material switch and picks
 * the new value up from there. (`envMapRotation` likewise resolves to an
 * identity Euler on both branches; if this scene ever rotates its environment
 * that stops being true.)
 *
 * @returns how many materials changed, for tests and diagnostics.
 */
export function adoptEnvironmentMap(root: THREE.Object3D, texture: THREE.Texture): number {
  _envMapTexture = texture;
  _envMapReleasing = false;
  _envMapTouched = 0;
  root.traverse(environmentMapVisitor);
  _envMapTexture = null;
  return _envMapTouched;
}

/**
 * Undo `adoptEnvironmentMap` for one texture, so nothing is left holding a
 * render target that is about to be disposed or handed to another rig.
 *
 * @returns how many materials changed, for tests and diagnostics.
 */
export function releaseEnvironmentMap(root: THREE.Object3D, texture: THREE.Texture): number {
  _envMapTexture = texture;
  _envMapReleasing = true;
  _envMapTouched = 0;
  root.traverse(environmentMapVisitor);
  _envMapTexture = null;
  _envMapReleasing = false;
  return _envMapTouched;
}

/**
 * How often the graph is re-walked for materials that were not there last time.
 *
 * Adoption cannot be a one-shot. Workers, vehicles and lazily loaded machine
 * models mount long after the first convolution and each arrives with its own
 * materials; the render target, by contrast, is now reused rather than
 * reallocated, so nothing forces a re-walk on its own.
 */
export const ADOPT_INTERVAL_MS = 500;

/**
 * Ceiling the walk interval backs off to once the scene stops producing metals.
 *
 * A walk is a full `scene.traverse` of a graph with thousands of nodes, and it
 * lands entirely inside one frame. While the world is still streaming in, every
 * walk finds something and the interval stays at its floor. Once a walk touches
 * nothing - which is the steady state for the whole of a benchmark run and for
 * most of a session - there is no reason to keep paying it twice a second.
 *
 * The cap is deliberately low rather than unbounded: it is also the worst-case
 * delay before a metal that mounts during a quiet stretch takes the environment
 * as its own `envMap`, and until it does it renders at
 * `scene.environmentIntensity` instead of its authored `envMapIntensity`.
 */
export const ADOPT_INTERVAL_MAX_MS = 8000;

export function SceneEnvironmentIBL(): React.JSX.Element {
  const scene = useThree((state) => state.scene);
  const gl = useThree((state) => state.gl);
  // Ultra can mount drei's `<Environment>` with the warehouse HDRI, which writes
  // the same two scene properties. Regenerating over it would make the two
  // fight over the course of a simulated day, so the explicit cinematic option
  // wins and this rig stands down.
  const hdriEnvironmentActive = useGraphicsStore(
    (state) => state.graphics.quality === 'ultra' && state.graphics.enableAnisotropicReflections
  );

  const hemisphereRef = useRef<THREE.HemisphereLight>(null);
  const source = useMemo(() => createEnvironmentSource(), []);
  const pmremRef = useRef<THREE.PMREMGenerator | null>(null);
  const targetRef = useRef<THREE.WebGLRenderTarget | null>(null);
  const lastSunRef = useRef(new THREE.Vector3(0, 1, 0));
  const lastTopRef = useRef(new THREE.Color(0, 0, 0));
  const lastValleyRef = useRef(0);
  const lastGeneratedRef = useRef(0);
  const levelRef = useRef(ENVIRONMENT_INTENSITY);
  const lastHorizonRef = useRef(new THREE.Color(0, 0, 0));
  const lastAdoptedRef = useRef(0);
  const adoptIntervalRef = useRef(ADOPT_INTERVAL_MS);
  const adoptedTextureRef = useRef<THREE.Texture | null>(null);
  const ambientRef = useRef<THREE.AmbientLight | null>(null);

  useEffect(() => {
    const generator = new THREE.PMREMGenerator(gl);
    generator.compileEquirectangularShader();
    pmremRef.current = generator;
    return () => {
      generator.dispose();
      pmremRef.current = null;
    };
  }, [gl]);

  useEffect(() => {
    return () => {
      const target = targetRef.current;
      if (target) {
        // Release BEFORE dispose. Every adopted metal holds this texture as its
        // own `envMap`; disposing first would leave the whole scene pointing at
        // a dead render target.
        releaseEnvironmentMap(scene, target.texture);
        if (scene.environment === target.texture) scene.environment = null;
        target.dispose();
      }
      targetRef.current = null;
      source.dispose();
    };
  }, [scene, source]);

  useEffect(() => {
    if (hdriEnvironmentActive) {
      // The warehouse HDRI takes `scene.environment` over. Adopted metals have
      // to let go of this rig's texture: it stops being regenerated, and its
      // absolute radiance is not the HDRI's, so honouring per-material
      // intensities against it would be guesswork. They fall back to
      // `scene.environmentIntensity`, which is exactly where Ultra sat before
      // adoption existed.
      const target = targetRef.current;
      if (target) releaseEnvironmentMap(scene, target.texture);
      // The release just cleared every adopted `envMap`, so the record of what
      // the scene is holding is now stale. Clearing it is what lets the branch
      // below re-adopt on identity alone: the render target is reused, so the
      // texture that comes back is the same object that was just released and a
      // pointer comparison would otherwise report nothing to do.
      adoptedTextureRef.current = null;
      return;
    }
    // Force a rebuild the moment the HDRI option is switched back off, rather
    // than waiting for the sun to drift far enough to trip the threshold.
    lastGeneratedRef.current = 0;
    lastAdoptedRef.current = 0;
    adoptedTextureRef.current = null;
    adoptIntervalRef.current = ADOPT_INTERVAL_MS;
    lastSunRef.current.set(0, 0, 0);
  }, [hdriEnvironmentActive, scene]);

  const atmosphereRef = useRef(createAtmosphereState());
  const lastAtmoKeyRef = useRef({ gameDay: Number.NaN, gameTime: Number.NaN, weather: '' });

  useFrame(() => {
    let ambient = ambientRef.current;
    if (!ambient || !ambient.parent) {
      const found = scene.getObjectByName(AMBIENT_LIGHT_NAME);
      ambient = found instanceof THREE.AmbientLight ? found : null;
      ambientRef.current = ambient;
    }
    if (!ambient) return;

    // The horizon colour the sky already computes, reused rather than
    // re-derived: `OptimizedSkySystem` lerps this from night to day horizon by
    // the same daylight value that drives the sky shader.
    _horizon.copy(ambient.color);
    const background = scene.background;
    if (background instanceof THREE.Color) {
      _top.copy(background);
    } else {
      _top.copy(_horizon);
    }

    // Sampled rather than read back off the light. `sun-key-light.position`
    // clamps its height to 8 so the key never rakes in from below the floor,
    // which destroys the elevation the golden-hour term needs, and
    // `SunShadowRig` then rewrites the position entirely. The atmosphere model
    // is pure and cheap, so ask it directly - the same thing `FactoryExterior`
    // and `OptimizedExterior` already do.
    const { gameDay, gameTime: plantHour, weather } = useGameSimulationStore.getState();
    const gameTime = shownHour(plantHour);
    const lastKey = lastAtmoKeyRef.current;
    const atmosphere = atmosphereRef.current;
    if (
      lastKey.gameDay !== gameDay ||
      lastKey.gameTime !== gameTime ||
      lastKey.weather !== weather
    ) {
      sampleAtmosphere(gameDay, gameTime, weather, atmosphere);
      sampleCelestial(atmosphere, _celestial);
      lastKey.gameDay = gameDay;
      lastKey.gameTime = gameTime;
      lastKey.weather = weather;
    }
    const celestial = _celestial;
    // Both tone paths read the renderer's exposure: three binds
    // `toneMappingExposure` into every program that tone maps, the composer's
    // included. A scalar write, no recompile.
    gl.toneMappingExposure =
      TONE_EXPOSURE *
      (LOW_EXPOSURE !== 1 && useGraphicsStore.getState().graphics.quality === 'low'
        ? LOW_EXPOSURE
        : 1) *
      (1 +
        (goldenExposureLift(celestial.sunDirection[1]) - 1) *
          clamp01(GOLDEN_EXPOSURE_TERM.value) *
          (1 - lowSunExposureCut(celestial.sunDirection[1]) * clamp01(LOW_SUN_TERM.value)));
    _ground.copy(GROUND_ALBEDO).lerp(GROUND_GOLDEN, celestial.goldenHour);
    // Without this the nadir band stays at daylight brightness all night and
    // lights the world from below under a black sky.
    const horizonLuminance = 0.2126 * _horizon.r + 0.7152 * _horizon.g + 0.0722 * _horizon.b;
    _ground.multiplyScalar(
      Math.max(GROUND_NIGHT_FLOOR, Math.min(1, horizonLuminance / DAY_HORIZON_LUMINANCE))
    );

    const { disableLightingPolish: referenceLighting, disableValleyLight } =
      useGraphicsStore.getState().graphics.perfDebug;
    const valleyLight =
      referenceLighting || disableValleyLight
        ? 0
        : (1 - 0.65 * atmosphere.cloudCoverage) * (0.38 + 0.62 * atmosphere.daylight);
    const hemisphere = hemisphereRef.current;
    if (hemisphere) {
      // THE PRE-CONTRACT FILL, kept for the sun-down hours it was tuned for
      // (dusk shoulder, D-037 blue hour, night lift) and for the reference
      // arm. Its intensity is folded into the colours, and so is the diffuse
      // share the environment used to add at `LEGACY_DIFFUSE_ENVIRONMENT`,
      // which the shader no longer draws from the PMREM.
      const sunAboveHorizon = THREE.MathUtils.smoothstep(atmosphere.solarElevation, -0.1, 0.04);
      let legacyIntensity = referenceLighting
        ? HEMISPHERE_INTENSITY
        : hemisphereFillIntensity(
            atmosphere.daylight,
            sunAboveHorizon,
            blueHourFillWeight(atmosphere.solarElevation, atmosphere.twilight)
          );
      legacyIntensity += referenceLighting ? 0 : moonFillLift(atmosphere.daylight);
      _legacySky.copy(_horizon);
      if (!referenceLighting) {
        neutraliseNightFill(_legacySky, atmosphere.daylight);
        neutraliseTwilightFill(_legacySky, atmosphere.solarElevation);
        // Preserve a crisp cool-azure sky fill against warm 3600K golden-hour sun
        // (exact zero change at noon when goldenHour == 0, or on overcast decks).
        const goldenCoolSplit = celestial.goldenHour * (1 - atmosphere.cloudCoverage * 0.85) * 0.28;
        if (goldenCoolSplit > 0.001) {
          _legacySky.lerp(_top, goldenCoolSplit);
        }
      }
      if (referenceLighting) _legacyGround.copy(_ground);
      else {
        applyGroundBouncePalette(_legacyGround, _ground, atmosphere.daylight);
        const gain = daylightHemisphereGain(atmosphere.daylight);
        _legacySky.multiplyScalar(gain);
        _legacyGround.multiplyScalar(gain);
        // A clay-coloured return under the cool sky, principally visible on
        // down-facing planes. Keep the night and blue-hour fill intact.
        const bounce = valleyLight * smoothstep(0.35, 0.9, atmosphere.daylight);
        const earth = _legacyGround;
        // Let the low faces borrow a little diffuse light from the lit
        // ground. Leave skylight on horizontal surfaces and the night
        // floor alone. The warm return is strongest beside long shadows.
        earth.multiplyScalar(1 + bounce * (0.32 + 0.3 * celestial.goldenHour));
        const red = earth.r * 0.19 * bounce;
        const blue = earth.b * 0.13 * bounce;
        earth.r += red;
        earth.b -= blue;
        earth.g -= (0.2126 * red - 0.0722 * blue) / 0.7152;
      }
      _legacySky.multiplyScalar(legacyIntensity);
      _legacyGround.multiplyScalar(legacyIntensity);
      // What the PMREM's diffuse lobe gave an up- and a down-facing surface.
      _envBand.copy(_top).lerp(_horizon, 0.5);
      if (!referenceLighting) neutraliseNightFill(_envBand, atmosphere.daylight);
      addScaledColour(_legacySky, _envBand, LEGACY_DIFFUSE_ENVIRONMENT * Math.PI);
      addScaledColour(_legacyGround, _ground, LEGACY_DIFFUSE_ENVIRONMENT * Math.PI);

      const contract = referenceLighting ? 0 : skyFillContractWeight(atmosphere.daylight);
      if (contract > 0) {
        skyFillColours(
          _contractSky,
          _contractGround,
          _horizon,
          _top,
          _ground,
          atmosphere.daylight,
          atmosphere.solarElevation,
          atmosphere.lightMultiplier,
          celestial.goldenHour
        );
        _legacySky.lerp(_contractSky, contract);
        _legacyGround.lerp(_contractGround, contract);
      }
      if (!referenceLighting) {
        capSkyFill(
          _legacySky,
          _legacyGround,
          skyFillCeiling(atmosphere.solarElevation, atmosphere.lightMultiplier)
        );
        applyLowSunFill(
          _legacySky,
          _legacyGround,
          celestial.sunDirection[1],
          atmosphere.lightMultiplier,
          LOW_SUN_TERM.value,
          _hueTaken
        );
      }
      // Indoors the arm is given back (litHallLowSun); zero outside its hours.
      const giveBack = referenceLighting ? 0 : clamp01(HALL_LOW_SUN_TERM.value);
      const undo = HALL_FILL_UNDO;
      undo.sky.x = _hueTaken.sky.r * giveBack;
      undo.sky.y = _hueTaken.sky.g * giveBack;
      undo.sky.z = _hueTaken.sky.b * giveBack;
      undo.ground.x = _hueTaken.ground.r * giveBack;
      undo.ground.y = _hueTaken.ground.g * giveBack;
      undo.ground.z = _hueTaken.ground.b * giveBack;
      const keyGain = LOW_SUN_KEY_GAIN_APPLIED.value;
      undo.key.x = keyGain > 0 ? (1 / keyGain - 1) * giveBack : 0;
      // endNight: against a hall full of lamps the moon draws no window on the wall (0 by day).
      undo.key.x = (1 + undo.key.x) * (1 - HALL_AFTER_DARK.value) - 1;
      hemisphere.intensity = 1;
      hemisphere.color.copy(_legacySky);
      hemisphere.groundColor.copy(_legacyGround);
    }

    if (hdriEnvironmentActive) return;

    // Same neutralisation as the hemisphere: metals indoors reflect these bands.
    // Applied before the change test below, so a settled night does not read as
    // a recolour and re-convolve every interval.
    if (!referenceLighting) {
      neutraliseNightFill(_top, atmosphere.daylight);
      neutraliseNightFill(_horizon, atmosphere.daylight);
      neutraliseTwilightFill(_horizon, atmosphere.solarElevation);
      // The horizon arrives already day-neutralised from the ambient
      // (`applySkyAmbientPalette`); the zenith band is the raw sky top.
      const skyHue = clamp01(ENV_SKY_HUE_TERM.value);
      neutraliseDaylightFill(
        _top,
        atmosphere.daylight,
        DAYLIGHT_ZENITH_FILL_NEUTRALISE * (1 - skyHue)
      );
      restoreDaylightHue(_horizon, atmosphere.daylight, skyHue);
    }

    const now = performance.now();

    _sunDirection.fromArray(celestial.sunDirection);
    const generator = pmremRef.current;
    if (generator && _sunDirection.lengthSq() >= 1e-6) {
      _sunDirection.normalize();

      const moved = _sunDirection.dot(lastSunRef.current) < REGENERATE_SUN_DOT;
      // The horizon band is half of what a pipe mirrors; a change of horizon
      // alone never rebuilt it.
      const recoloured =
        Math.max(
          colorDistanceSquared(_top, lastTopRef.current),
          colorDistanceSquared(_horizon, lastHorizonRef.current)
        ) >
        REGENERATE_COLOR_DELTA * REGENERATE_COLOR_DELTA;
      // A paired control must also work while the render clock is held.
      const stale =
        lastGeneratedRef.current === 0 || (valleyLight === 0) !== (lastValleyRef.current === 0);
      const settled = now - lastGeneratedRef.current >= REGENERATE_MIN_INTERVAL_MS;

      if (
        stale ||
        ((moved || recoloured || Math.abs(valleyLight - lastValleyRef.current) > 0.02) && settled)
      ) {
        const daylight = clamp01(celestial.sunLightIntensity / SUN_REFERENCE_INTENSITY);
        _sunTint.copy(SUN_TINT_DAY).lerp(SUN_TINT_GOLDEN, celestial.goldenHour);
        const topMean = (_top.r + _top.g + _top.b) / 3;
        _disc.copy(_sunTint).multiplyScalar(SUN_DISC_GAIN * topMean * daylight);

        writeEnvironmentBands(source, _top, _horizon, _ground, _sunDirection, _disc, valleyLight);

        // THE TARGET IS REUSED, NOT REALLOCATED. `fromEquirectangular` takes
        // the target to render into, and passing the previous one keeps the
        // texture identity stable. That matters twice over. `WebGLRenderer`
        // compares `materialProperties.envMap` against the current environment
        // on every draw, so a fresh object twice a second pushed every material
        // in the scene back through `getProgram` to rebuild its cache key; and
        // the materials adopted below would otherwise be left holding the
        // target that is disposed on the next line.
        const previous = targetRef.current;
        const generated = generator.fromEquirectangular(source, previous);
        targetRef.current = generated;
        scene.environment = generated.texture;
        // `scene.environment` is written here and nowhere else, which is
        // load-bearing on the Ultra path: drei's `<Environment>` captures
        // `scene.environment` and `scene.environmentIntensity` at mount and
        // restores both on unmount, and this rig reclaims them because the
        // effect above resets `lastGeneratedRef` to 0 on the way back, forcing
        // `stale` here. Drop that reset and Ultra silently keeps whatever the
        // HDRI left behind. (Its restore of `scene.environment` is only safe
        // because the target below is reused - the pointer it captured is
        // still the live one.) The intensity is written below the early
        // return for the HDRI, so it never fights `<Environment>` either.
        if (previous !== null && previous !== generated) previous.dispose();

        lastSunRef.current.copy(_sunDirection);
        lastTopRef.current.copy(_top);
        lastHorizonRef.current.copy(_horizon);
        lastValleyRef.current = valleyLight;
        lastGeneratedRef.current = now;
      }
    }

    const target = targetRef.current;
    if (!target) return;

    // D-124: the level that matches the bands last written to this frame's
    // fill. Per frame (scalars), so a fill control such as `litLowSun` moves
    // the reflections with it under a held frame, with no rebuild.
    levelRef.current =
      hemisphere && !referenceLighting
        ? environmentReflectionLevel(hemisphere.color, lastTopRef.current, lastHorizonRef.current)
        : ENVIRONMENT_INTENSITY;

    // Written every frame (a scalar), so the `litEnvLevel` control and the
    // reference arm take effect without waiting for a rebuild.
    scene.environmentIntensity = referenceLighting
      ? ENVIRONMENT_INTENSITY
      : ENVIRONMENT_INTENSITY +
        (levelRef.current - ENVIRONMENT_INTENSITY) * clamp01(ENVIRONMENT_LEVEL_TERM.value);

    // A REGENERATION IS NOT A REASON TO RE-WALK THE GRAPH.
    //
    // `PMREMGenerator._fromTexture` takes the target to render into and only
    // allocates when it is given none, so passing the previous one back keeps
    // the texture identity stable across every regeneration. Every material
    // adopted earlier therefore still holds the correct object, and the walk
    // this used to force twice a second - once per `REGENERATE_MIN_INTERVAL_MS`
    // while the sun is moving - re-assigned pointers that were already right.
    // What genuinely invalidates an adoption is the identity changing (first
    // convolution, or the return from the Ultra HDRI path, which releases).
    const identityChanged = adoptedTextureRef.current !== target.texture;
    if (identityChanged || now - lastAdoptedRef.current >= adoptIntervalRef.current) {
      const touched = adoptEnvironmentMap(scene, target.texture);
      adoptedTextureRef.current = target.texture;
      lastAdoptedRef.current = now;
      // Back off while nothing new is arriving, snap back the moment it does.
      adoptIntervalRef.current =
        touched > 0
          ? ADOPT_INTERVAL_MS
          : Math.min(ADOPT_INTERVAL_MAX_MS, adoptIntervalRef.current * 2);
    }
  });

  return (
    <hemisphereLight
      ref={hemisphereRef}
      name={HEMISPHERE_LIGHT_NAME}
      userData={HEMISPHERE_USER_DATA}
      args={['#e3f1f2', '#6f806c', HEMISPHERE_INTENSITY]}
    />
  );
}
