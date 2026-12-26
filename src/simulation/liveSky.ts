/**
 * The sky as it stands now (art E10): the calendar's day, and over it the storm
 * of an open severe-rain incident, which builds and clears instead of flipping.
 *
 * `WeatherDriver` steps it once a frame on the game clock. `sampleAtmosphere`
 * shows it to everybody who asks about the present hour, so the light, fog,
 * water, wind and wet ground all change together. While it is off (the switch
 * off, a benchmark or picture page, a test) nothing here is read.
 */
import type { AtmosphereWeather, MutableAtmosphereState } from './atmosphere';
import {
  FRONT,
  FRONT_LOOK,
  calendarSky,
  createFrontState,
  createSkyState,
  ease,
  layFront,
  skyWord,
  type SkyWord,
} from './weatherCalendar';

export const STORM_FRONT = {
  /** Minutes from the incident until its front stands overhead, and from its close until its back does. */
  arrives: 9,
  leaves: 10,
  /** Minutes in which its cloud comes up into sight, and in which the last of it goes down. */
  builds: 3,
  /** Cloud heights an hour: a squall runs faster than ordinary weather. */
  speed: 80,
  /** The clock has jumped, not run, past this many minutes: the storm is as it would be by then. */
  jump: 60,
} as const;

/** Minutes within which a sample is about the present. */
const PRESENT = 20;
const NEVER = Number.POSITIVE_INFINITY;

export const LIVE_SKY = {
  on: false,
  /** Game minutes since the first midnight. */
  minutes: 0,
  ...createSkyState(),
  storm: createFrontState(),
  /** 0 to 1: how far the storm stands over the mill. Thunder weather above a half. */
  stormHere: 0,
  word: 'clear' as SkyWord,
};

/** When the storm's two edges stand overhead, and when its incident opened and closed, in game minutes. */
const squall = { from: NEVER, to: NEVER, opened: -NEVER, closed: -NEVER, open: false };

export function resetLiveSky(): void {
  LIVE_SKY.on = false;
  LIVE_SKY.stormHere = 0;
  LIVE_SKY.storm.strength = 0;
  squall.from = squall.to = NEVER;
  squall.open = false;
}

export function stepLiveSky(day: number, hour: number, incident: boolean): typeof LIVE_SKY {
  const minutes = day * 1440 + hour * 60;
  const jumped = !LIVE_SKY.on || Math.abs(minutes - LIVE_SKY.minutes) > STORM_FRONT.jump;
  LIVE_SKY.on = true;
  LIVE_SKY.minutes = minutes;
  calendarSky(day, hour, LIVE_SKY);

  if (incident && (!squall.open || jumped)) {
    // One that was open already when the game was loaded stands overhead.
    const returns = squall.from < minutes && minutes < squall.to;
    if (jumped) squall.from = minutes - 600;
    else if (!returns) squall.from = minutes + STORM_FRONT.arrives;
    if (jumped || !returns) squall.opened = jumped ? -NEVER : minutes;
    squall.to = NEVER;
  } else if (!incident && squall.open) {
    squall.to = jumped ? minutes - 600 : minutes + STORM_FRONT.leaves;
    squall.closed = jumped ? -NEVER : minutes;
  } else if (jumped && !incident) {
    squall.from = squall.to = NEVER;
  }
  squall.open = incident;

  const { storm } = LIVE_SKY;
  storm.strength = 0;
  LIVE_SKY.stormHere = 0;
  LIVE_SKY.word = skyWord(LIVE_SKY);
  if (squall.from === NEVER) return LIVE_SKY;
  const since = (minutes - squall.from) / 60;
  const left = squall.to === NEVER ? 24 : (squall.to - minutes) / 60;
  if (-left * STORM_FRONT.speed > FRONT.gone[1] && Math.exp(left / FRONT.dry) < 0.02) {
    squall.from = squall.to = NEVER;
    return LIVE_SKY;
  }
  // Its back comes from below the horizon to where `left` has it.
  const behind = 40 * (1 - ease(0, STORM_FRONT.builds, minutes - squall.closed));
  layFront(
    LIVE_SKY,
    storm,
    FRONT_LOOK.storm,
    hour,
    Math.max(-60, -since * STORM_FRONT.speed),
    Math.min(99, left * STORM_FRONT.speed + behind),
    since,
    left
  );
  // It opens near enough to be drawn whole at once, so what is drawn of it comes up by degrees.
  const risen = ease(0, STORM_FRONT.builds, minutes - squall.opened);
  storm.strength *= risen;
  storm.rain *= risen;
  LIVE_SKY.stormHere = LIVE_SKY.precipitation >= 0.6 ? 1 : LIVE_SKY.precipitation / 0.6;
  LIVE_SKY.stormHere *= storm.strength;
  // The last of a storm that is over is rain.
  LIVE_SKY.word = skyWord(LIVE_SKY);
  return LIVE_SKY;
}

/**
 * The word for the sky that is drawn. The store says storm from the moment the
 * incident opens; its rain is still some minutes away then.
 */
export function shownWeather(weather: AtmosphereWeather): AtmosphereWeather {
  if (!LIVE_SKY.on) return weather;
  return weather === 'storm' && LIVE_SKY.stormHere > 0.5 ? 'storm' : LIVE_SKY.word;
}

/** What `sampleAtmosphere` adds: the living sky, for a sample of the present only. */
export function showLiveSky(minutes: number, target: MutableAtmosphereState): void {
  const off = Math.abs(minutes - LIVE_SKY.minutes);
  // An hour smoothed for the eye may lag behind midnight while the day has turned.
  if (off > PRESENT && Math.abs(off - 1440) > PRESENT) return;
  target.cloudCoverage = LIVE_SKY.cloudCoverage;
  target.lightMultiplier = LIVE_SKY.lightMultiplier;
  target.wetness = LIVE_SKY.wetness;
  target.precipitation = LIVE_SKY.precipitation;
  target.wind = LIVE_SKY.wind;
  target.fogDensity = LIVE_SKY.fogDensity;
}
