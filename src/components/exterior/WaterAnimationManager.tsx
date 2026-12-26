import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { artOn } from '../../runtime/artSwitches';
import { updateWaterShade } from '../../shaders/waterShade';
import {
  createAtmosphereState,
  createCelestialState,
  getOvercastDeck,
  sampleAtmosphere,
  sampleCelestial,
  type AtmosphereState,
} from '../../simulation/atmosphere';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import {
  WATER_CLOUD_COVER,
  WATER_CLOUD_TONE,
  WATER_GLINT,
  WATER_GLINT_COLOUR,
  WATER_GLINT_DIRECTION,
  WATER_VISUAL_TIME,
} from '../../utils/waterAppearance';
import { goldenWater } from '../environment/dayTurn';
import { mirrorFowl } from './fowl/fowlWater';
import { sprayLight, updateTide } from './WaterDisturbance';

const waterMaterials = new Set<THREE.ShaderMaterial>();

/** Each mounted surface owns its material. Only the clock and palette are shared. */
export function registerWaterMaterial(material: THREE.ShaderMaterial) {
  waterMaterials.add(material);
  return () => {
    waterMaterials.delete(material);
    material.dispose();
  };
}

/** One paired control for the real sky palette and single-count reflection radiance. */
export const WATER_SKY_RADIANCE = { value: 1 };
/** Metre-scale ripple normal: 1 everywhere but Low, where the term compiles in but never runs. */
export const WATER_RIPPLE_DETAIL = { value: 1 };

// Sky palette for the water's analytic reflection. Two stops plus a twilight
// push is enough: the reflection is a broad, low-frequency term and a real
// probe is reserved for the bounded High/Ultra junction capture, not every water body.
export const WATER_ZENITH_DAY = new THREE.Color('#3f7fd0');
const WATER_ZENITH_NIGHT = new THREE.Color('#0a1024');
export const WATER_HORIZON_DAY = new THREE.Color('#cfe3f2');
const WATER_HORIZON_NIGHT = new THREE.Color('#141c2e');
const WATER_HORIZON_TWILIGHT = new THREE.Color('#e6a488');
const WATER_OVERCAST = new THREE.Color('#9aa7b0');
export const WATER_SUN_TINT = new THREE.Color('#fff2d5');
/**
 * Colour of the light the water body scatters back, relative to noon.
 *
 * The body term (deep/shallow) carried a fixed noon cyan at every hour and was
 * only scaled in brightness, so at a steep view - where Fresnel leaves the sky
 * reflection at a few percent - the dawn pond stayed the same cyan as noon under
 * an orange sky (base-med-06). The body is lit by that sky: tint it by the
 * horizon's chromaticity through golden hour. Exactly white at noon and night.
 */
export function waterBodyTint(
  target: THREE.Color,
  horizon: THREE.Color,
  goldenHour: number
): THREE.Color {
  target.setRGB(1, 1, 1);
  const weight = Number.isFinite(goldenHour) ? THREE.MathUtils.clamp(goldenHour, 0, 1) * 0.65 : 0;
  if (weight <= 0) return target;
  const luminance = Math.max(1e-4, 0.2126 * horizon.r + 0.7152 * horizon.g + 0.0722 * horizon.b);
  const channel = (value: number) => THREE.MathUtils.clamp(value / luminance, 0.35, 1.6);
  return target.lerp(
    _waterTintScratch.setRGB(channel(horizon.r), channel(horizon.g), channel(horizon.b)),
    weight
  );
}
const _waterTintScratch = new THREE.Color();

// useFrame scratch - never allocate per frame.
const WATER_SUN_GOLDEN = new THREE.Color('#ffbe6b');
const WATER_STORM_DECK = new THREE.Color('#3d4650');
const WATER_MOON_TINT = new THREE.Color(WATER_GLINT.moonTint);
const _waterZenith = new THREE.Color();
const _waterHorizon = new THREE.Color();
const _waterSun = new THREE.Color();
const _waterStormDeck = new THREE.Color();
const _waterCelestial = createCelestialState();
const _waterAtmosphere = createAtmosphereState();

export function useWaterAnimation(publishWeather: (atmosphere: AtmosphereState) => void) {
  const reducedMotion = useReducedMotion();
  const { scene } = useThree();
  const skyRef = useRef<THREE.Mesh | null>(null);
  const phase = useRef({ time: 0 });
  useFrame((_state, delta) => {
    const { gameDay, gameTime, gameSpeed, weather, isTabVisible } =
      useGameSimulationStore.getState();
    if (!isTabVisible) return;
    // The water phase is render seconds, the convention NaturalDuckPond and the
    // fountain already follow. It was game minutes x 0.38, a factor authored
    // at the old 180x default pace (pace.ts); at today's 30x it ran at 0.19 s
    // per second, so the lake bed's caustics took four minutes per cycle and
    // read as a still print (2026-11-07, Nell: "Can we animate water please").
    // It holds, keeping its phase, while the world is paused (benchmarks pause
    // it unless `motion=1`), under reduced motion and in a hidden tab, and a
    // `holdFrame` advances with delta 0. Clamping a long frame stops a jump.
    // Working if water moves at one pace at every game pace and stands still
    // under all four holds.
    if (!reducedMotion && gameSpeed > 0 && delta > 0) {
      phase.current.time += Math.min(delta, 0.1);
    }
    WATER_VISUAL_TIME.value = phase.current.time;
    WATER_RIPPLE_DETAIL.value = useGraphicsStore.getState().graphics.quality === 'low' ? 0 : 1;
    if (waterMaterials.size === 0) return;
    if (WATER_RIPPLE_DETAIL.value)
      updateTide(phase.current.time, _state?.camera?.position, _state?.camera);
    if (artOn('G5') && _state?.camera) mirrorFowl(_state.camera.position);
    if (artOn('E5')) updateWaterShade(scene);
    const atmosphere = sampleAtmosphere(gameDay, gameTime, weather, _waterAtmosphere);
    const celestial = sampleCelestial(atmosphere, _waterCelestial);
    const daylight = atmosphere.daylight * atmosphere.lightMultiplier;
    sprayLight.value = daylight;

    _waterZenith.copy(WATER_ZENITH_NIGHT).lerp(WATER_ZENITH_DAY, daylight);
    _waterHorizon.copy(WATER_HORIZON_NIGHT).lerp(WATER_HORIZON_DAY, daylight);
    _waterHorizon.lerp(WATER_HORIZON_TWILIGHT, Math.min(1, atmosphere.twilight) * 0.55);
    // Cloud cover flattens both stops toward a grey overcast dome.
    const overcast = atmosphere.cloudCoverage * 0.7 * daylight;
    _waterZenith.lerp(WATER_OVERCAST, overcast);
    _waterHorizon.lerp(WATER_OVERCAST, overcast);

    // Reuse the sky's settled palette, including its cool blue-hour horizon.
    // The retained analytic fallback covers staged loading and isolated tests.
    // No render target, texture lookup, new light or per-frame allocation.
    // Working if dusk/night water reflects the displayed sky instead of an
    // independent amber palette, with the existing single-pass material.
    if (!skyRef.current?.parent) {
      const dome = scene.getObjectByName('analytic-sky-dome');
      skyRef.current = dome instanceof THREE.Mesh ? dome : null;
    }
    const sky = skyRef.current?.material;
    if (sky instanceof THREE.ShaderMaterial) {
      const top = sky.uniforms.topColor?.value;
      const horizon = sky.uniforms.horizonColor?.value;
      if (top instanceof THREE.Color) _waterZenith.lerp(top, WATER_SKY_RADIANCE.value);
      if (horizon instanceof THREE.Color) _waterHorizon.lerp(horizon, WATER_SKY_RADIANCE.value);
      goldenWater(_waterHorizon); // E12: the gold before sunset, nothing at any other hour.
    }
    // The mirrored deck takes the displayed sky's cover and lit cloud colour.
    const cloudAmount =
      sky instanceof THREE.ShaderMaterial ? sky.uniforms.cloudAmount?.value : null;
    WATER_CLOUD_COVER.value =
      typeof cloudAmount === 'number' ? cloudAmount : atmosphere.cloudCoverage;
    const cloudLit = sky instanceof THREE.ShaderMaterial ? sky.uniforms.uCloudLit?.value : null;
    if (cloudLit instanceof THREE.Color) WATER_CLOUD_TONE.value.copy(cloudLit);
    else WATER_CLOUD_TONE.value.copy(_waterHorizon);

    // Under a closed rain/storm cloud deck (overcastDeck > 0), sky topColor/horizonColor
    // still hold the clear-sky gradient before the storm deck composites on top. Blend
    // the reflected zenith, horizon, and cloud tone down to the moody storm deck and
    // suppress direct sun glitter (strictly 0 in clear and cloudy weather).
    const overcastDeck = getOvercastDeck(atmosphere.cloudCoverage);
    if (overcastDeck > 0 && atmosphere.daylight > 0) {
      const deckWeight = overcastDeck * 0.82 * atmosphere.daylight;
      _waterStormDeck.copy(WATER_STORM_DECK).multiplyScalar(0.25 + 0.75 * daylight);
      _waterZenith.lerp(_waterStormDeck, deckWeight);
      _waterHorizon.lerp(_waterStormDeck, deckWeight * 0.88);
      WATER_CLOUD_TONE.value.lerp(_waterStormDeck, deckWeight);
    }
    const goldenWarmth = celestial.goldenHour * (1 - atmosphere.cloudCoverage * 0.8);
    const twilightSheen =
      goldenWarmth *
      Math.min(1, atmosphere.twilight) *
      (1 - overcastDeck) *
      0.36 *
      WATER_SKY_RADIANCE.value;
    const goldenZenithSheen = goldenWarmth * (1 - overcastDeck) * 0.18 * WATER_SKY_RADIANCE.value;
    const waterZenithWarmth = Math.max(twilightSheen, goldenZenithSheen);
    if (waterZenithWarmth > 0) {
      _waterZenith.lerp(_waterHorizon, waterZenithWarmth);
    }
    _waterSun
      .copy(WATER_SUN_TINT)
      .lerp(WATER_SUN_GOLDEN, goldenWarmth * 0.65)
      .multiplyScalar(celestial.sunOpacity * (1 - overcastDeck) * (0.35 + daylight * 0.65));
    // The glitter path mirrors the sun while it is up and the moon after dark;
    // the two are both faint where they cross, so the hand-over does not pop.
    const moonGlint = celestial.moonOpacity * (1 - overcastDeck) * WATER_GLINT.moon;
    if (celestial.sunOpacity * (1 - overcastDeck) * daylight >= moonGlint) {
      WATER_GLINT_DIRECTION.value.fromArray(celestial.sunDirection);
      WATER_GLINT_COLOUR.value.copy(_waterSun).multiplyScalar(daylight);
    } else {
      WATER_GLINT_DIRECTION.value.fromArray(celestial.moonDirection);
      WATER_GLINT_COLOUR.value.copy(WATER_MOON_TINT).multiplyScalar(moonGlint);
    }

    publishWeather(atmosphere);
    for (const material of waterMaterials) {
      const uniforms = material.uniforms;
      const transparent =
        material.userData.actualWaterBed === true && WATER_RIPPLE_DETAIL.value > 0;
      if (material.transparent !== transparent) {
        material.transparent = transparent;
        material.depthWrite = !transparent;
        material.needsUpdate = true;
      }
      uniforms.uTime.value = phase.current.time;
      uniforms.uWetness.value = atmosphere.wetness;
      uniforms.uPrecipitation.value = atmosphere.precipitation;
      uniforms.uWind.value = atmosphere.wind;
      uniforms.uDaylight.value = daylight;
      uniforms.uSkyZenith.value.copy(_waterZenith);
      uniforms.uSkyHorizon.value.copy(_waterHorizon);
      uniforms.uAfterglow.value =
        sky instanceof THREE.ShaderMaterial
          ? (sky.uniforms.uAfterglow?.value ?? 0) *
            (sky.uniforms.uSkyAfterglowStrength?.value ?? 1) *
            WATER_SKY_RADIANCE.value
          : 0;
      const afterglowColour =
        sky instanceof THREE.ShaderMaterial ? sky.uniforms.uAfterglowColor?.value : null;
      if (afterglowColour instanceof THREE.Color)
        uniforms.uAfterglowColour.value.copy(afterglowColour);
      uniforms.uSunColour.value.copy(_waterSun);
      waterBodyTint(uniforms.uBodyTint.value, _waterHorizon, celestial.goldenHour);
      uniforms.uSunDirection.value.set(
        celestial.sunDirection[0],
        celestial.sunDirection[1],
        celestial.sunDirection[2]
      );
    }
  });
}
