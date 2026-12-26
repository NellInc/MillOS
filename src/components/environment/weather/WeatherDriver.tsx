import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { isBenchmarkRuntime } from '../../../runtime/runtimeMode';
import { visualTerm } from '../../../runtime/visualTerms';
import { HALL_FILL_UNDO } from '../../../shaders/interiorLighting';
import { WEATHER_FRONT } from '../../../shaders/weatherFront';
import {
  createAtmosphereState,
  createCelestialState,
  getOvercastDeck,
  sampleAtmosphere,
  sampleCelestial,
} from '../../../simulation/atmosphere';
import { LIVE_SKY, resetLiveSky, stepLiveSky } from '../../../simulation/liveSky';
import { createSmoothHour, stepSmoothHour } from '../../../simulation/presentedClock';
import { ease } from '../../../simulation/weatherCalendar';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { LIGHTNING, lightningAt, swells } from './lightning';

/**
 * For pictures. Benchmark and picture pages keep the weather their address asks
 * for; `weatherCalendar` 1, 2, 3 ... gives such a page the calendar of game day
 * 0, 1, 2 ... at the hour it holds. `weatherStorm` 1 stands for an open
 * severe-rain incident there. In play neither is read.
 */
const PICTURE_DAY = visualTerm('weatherCalendar');
const PICTURE_STORM = visualTerm('weatherStorm');
PICTURE_DAY.value = 0;
PICTURE_STORM.value = 0;
/** On a picture page: a flash begins this many seconds after the value is set. */
const PICTURE_FLASH = visualTerm('weatherFlash');
PICTURE_FLASH.value = 0;
const cue = { asked: 0, from: 0 };
/** A spell with three swells in it, low in the north-east. */
const CUED_SPELL = 5;
/** Lightning by itself, so that it can be judged alone. */
const LIGHTNING_STRENGTH = visualTerm('weatherLightning');

/** How much a full flash adds to the light from the sky, by night; by day it is lost in the grey. */
const FLASH_FILL = 1.15;
/** The same for what steel and glass mirror. */
const FLASH_MIRROR = 1.7;
const FLASH_COLOUR = new THREE.Color(0.7, 0.8, 1);

const LIT_DAY = new THREE.Color('#c3cad0');
const LIT_NIGHT = new THREE.Color('#33435a');
const SHADE_DAY = new THREE.Color('#5a6671');
const SHADE_NIGHT = new THREE.Color('#0a0f17');
const LOW_SUN = new THREE.Color('#ffb475');

const air = createAtmosphereState();
const celestial = createCelestialState();
const flash = { light: 0, bearing: 0, height: 0 };

/** The flash of this frame, for the light it throws (`WeatherFlash`). */
const NOW = { flash: 0 };

/**
 * Steps the living sky, before anything in the frame asks what the weather is,
 * and gives the game its word for it. It never writes a storm and never lifts
 * one: that is the severe-rain incident's (`gameSimulationStore`).
 */
export function WeatherDriver() {
  const reducedMotion = useReducedMotion();
  const picture = useMemo(isBenchmarkRuntime, []);
  const smooth = useMemo(createSmoothHour, []);
  useEffect(
    () => () => {
      resetLiveSky();
      WEATHER_FRONT.uFrontLive.value = 0;
      NOW.flash = 0;
    },
    []
  );

  useFrame(({ clock }, delta) => {
    const game = useGameSimulationStore.getState();
    const pinned = picture ? PICTURE_DAY.value : 0;
    if (picture && pinned <= 0) {
      if (LIVE_SKY.on) {
        resetLiveSky();
        WEATHER_FRONT.uFrontLive.value = 0;
        NOW.flash = 0;
      }
      return;
    }
    const incident = picture ? PICTURE_STORM.value > 0 : game.weather === 'storm';
    // The store's hour goes in half-second steps, and a front would leap with it.
    const hours = picture ? (pinned - 1) * 24 + game.gameTime : stepSmoothHour(smooth, game, delta);
    const day = Math.floor(hours / 24);
    const live = stepLiveSky(day, hours - day * 24, incident);
    // Picture pages hold day 0, and everybody samples the store's own day.
    if (picture) live.minutes = game.gameDay * 1440 + game.gameTime * 60;
    const word = incident ? 'storm' : live.word;
    if (word !== game.weather && (picture || game.weather !== 'storm')) game.setWeather(word);

    const u = WEATHER_FRONT;
    u.uFrontLive.value = 1;
    const { front, storm } = live;
    u.uFrontA.value.set(front.edgeIn, front.edgeOut, front.strength, front.dark);
    u.uFrontB.value.set(storm.edgeIn, storm.edgeOut, storm.strength, storm.dark);
    u.uFrontRain.value.set(front.rain, storm.rain);

    sampleAtmosphere(game.gameDay, game.gameTime, game.weather, air);
    sampleCelestial(air, celestial);
    const day01 = THREE.MathUtils.clamp(air.daylight, 0, 1);
    u.uBankLit.value.copy(LIT_NIGHT).lerp(LIT_DAY, day01);
    u.uBankShade.value.copy(SHADE_NIGHT).lerp(SHADE_DAY, day01);
    u.uBankLit.value.lerp(LOW_SUN, 0.42 * celestial.goldenHour * day01);
    // The bow needs the sun out, and low enough for the arc to stand above the ground.
    const height = celestial.sunDirection[1];
    u.uBow.value =
      (1 - getOvercastDeck(air.cloudCoverage)) *
      (1 - ease(0.5, 0.72, air.cloudCoverage)) *
      ease(0.03, 0.12, height) *
      (1 - ease(0.6, 0.68, height));

    let seconds = clock.elapsedTime;
    if (picture && PICTURE_FLASH.value > 0) {
      if (cue.asked !== PICTURE_FLASH.value) {
        cue.asked = PICTURE_FLASH.value;
        cue.from = seconds;
      }
      seconds += swells(CUED_SPELL)[0][0] + CUED_SPELL * LIGHTNING.spell - cue.from - cue.asked;
    }
    lightningAt(seconds, flash);
    NOW.flash = reducedMotion ? 0 : flash.light * live.stormHere * LIGHTNING_STRENGTH.value;
    const level = Math.sqrt(Math.max(0, 1 - flash.height * flash.height));
    u.uBolt.value.set(
      Math.sin(flash.bearing) * level,
      flash.height,
      Math.cos(flash.bearing) * level,
      NOW.flash * (1 - 0.55 * day01)
    );
  });
  return null;
}

/**
 * The light of a flash on the valley, silos and yard: from the whole sky, since
 * it is the lit cloud that throws it. Mounted after `SceneEnvironmentIBL`, which
 * writes the hemisphere anew every frame, so that needs nothing taken off again.
 */
export function WeatherFlash() {
  const scene = useThree((state) => state.scene);
  const sky = useRef<THREE.HemisphereLight | null>(null);
  const mirror = useRef({ base: 0, lit: Number.NaN });
  useFrame(() => {
    // Nobody writes this one anew while a photographed sky is up (Ultra), so take ours off first.
    const kept = mirror.current;
    if (scene.environmentIntensity === kept.lit) scene.environmentIntensity = kept.base;
    kept.lit = Number.NaN;
    if (NOW.flash <= 0.002) return;
    if (!sky.current?.parent) {
      sky.current = null;
      scene.traverse((object) => {
        if (!sky.current && object instanceof THREE.HemisphereLight) sky.current = object;
      });
    }
    const light = sky.current;
    if (!light) return;
    const day01 = THREE.MathUtils.clamp(air.daylight, 0, 1);
    kept.base = scene.environmentIntensity;
    kept.lit = scene.environmentIntensity *= 1 + NOW.flash * FLASH_MIRROR * (1 - 0.8 * day01);
    const gain = NOW.flash * FLASH_FILL * (1 - 0.6 * day01);
    const r = FLASH_COLOUR.r * gain;
    const g = FLASH_COLOUR.g * gain;
    const b = FLASH_COLOUR.b * gain;
    light.color.r += r;
    light.color.g += g;
    light.color.b += b;
    light.groundColor.r += r * 0.12;
    light.groundColor.g += g * 0.12;
    light.groundColor.b += b * 0.12;
    // Under the mill's roof only what comes through the glass.
    const undo = HALL_FILL_UNDO;
    undo.sky.x -= r * 0.8;
    undo.sky.y -= g * 0.8;
    undo.sky.z -= b * 0.8;
    undo.ground.x -= r * 0.1;
    undo.ground.y -= g * 0.1;
    undo.ground.z -= b * 0.1;
  });
  return null;
}
