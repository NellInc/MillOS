/**
 * When each kind of small flying thing is about (art entry G9), and the seconds they live
 * by. Plain numbers, no three.js.
 */
import { artOn } from '../../runtime/artSwitches';
import { visualTerm } from '../../runtime/visualTerms';
import { shownWeather } from '../../simulation/liveSky';
import type { AtmosphereWeather } from '../../simulation/atmosphere';
import { smooth } from '../riverLife/dayPlan';

/** One name for each kind, so that each can be judged and taken out on its own (D-136). */
export const SMALL_WINGS = ['bees', 'butterflies', 'moths', 'fireflies', 'sparrows'] as const;
export type SmallWing = (typeof SMALL_WINGS)[number];
const strength = Object.fromEntries(
  SMALL_WINGS.map((kind) => [kind, visualTerm(`artG9${kind}`)])
) as Record<SmallWing, { value: number }>;
/** Whether a kind is drawn. Without it the older version stays, where there was one. */
export const wingsOn = (kind: SmallWing): boolean => artOn('G9') && strength[kind].value > 0;

/** Seconds of the clock in an hour of the day: what an hour lasts at the standard pace. */
const SECONDS_AN_HOUR = 120;
/** One tick of the running clock moves the hour by less than this; a larger step is a jump. */
const LEAP = 0.021;
/** The hour moves twice a second while the game runs. One that has not for this long is held. */
const HELD = 0.7;

export interface WingClock {
  /** The hour last seen, counted from day 0. */
  world: number;
  seconds: number;
  /** Seconds that went by in this frame. */
  step: number;
  /** Seconds since the hour last moved, though the game runs. */
  quiet: number;
  /** The clock was set: everybody is where the hour puts them. */
  leapt: boolean;
}
export const createWingClock = (): WingClock => ({
  world: Number.NaN,
  seconds: 0,
  step: 0,
  quiet: 0,
  leapt: true,
});

interface WingNow {
  gameDay: number;
  gameTime: number;
  gameSpeed: number;
  isTabVisible: boolean;
}
/**
 * Real seconds while the game runs, counted from the hour whenever that is set. So wings
 * beat at one rate at every pace, a pause holds them, a safety stop does not, and a
 * picture of an hour is always the same picture.
 */
export function stepWingClock(clock: WingClock, now: WingNow, delta: number): void {
  const world = now.gameDay * 24 + now.gameTime;
  const runs = now.gameSpeed > 0 && now.isTabVisible;
  const moved = world - clock.world;
  const set = now.gameTime * SECONDS_AN_HOUR;
  // One long frame is not an hour that stands still.
  clock.quiet = runs && moved === 0 ? clock.quiet + Math.min(delta, 0.1) : 0;
  const held = runs && clock.quiet > HELD;
  // Set back, set far on, or held at an hour: everybody is where that hour has them.
  clock.leapt = !(moved >= 0 && moved < LEAP) || (held && Math.abs(clock.seconds - set) > 1e-6);
  clock.step = runs && !held && !clock.leapt ? Math.min(Math.max(delta, 0), 0.1) : 0;
  clock.seconds = clock.leapt ? set : clock.seconds + clock.step;
  clock.world = world;
}

/** Hours of the day: comes out over the first pair, goes in over the second. */
const HOURS: Record<Exclude<SmallWing, 'sparrows'>, readonly [number, number, number, number]> = {
  bees: [7, 8.5, 18.2, 19.4],
  butterflies: [8.2, 9.6, 17.6, 18.8],
  moths: [20.2, 21, 27.5, 28.6],
  fireflies: [20.4, 21.4, 26, 27.5],
};
/**
 * Places in the year, 0 the first of August (`valleySeason.ts`): out over the first pair,
 * gone over the second. A mill without a charter stays at 0, where all are out.
 */
const YEAR: Record<Exclude<SmallWing, 'sparrows'>, readonly [number, number, number, number]> = {
  bees: [-0.4, -0.32, 0.17, 0.25],
  butterflies: [-0.3, -0.2, 0.13, 0.2],
  moths: [-0.32, -0.22, 0.2, 0.29],
  fireflies: [-0.19, -0.13, 0.05, 0.1],
};
const spell = (x: number, [a, b, c, d]: readonly [number, number, number, number]) =>
  smooth(x, a, b) * (1 - smooth(x, c, d));

/** 0 none about, 1 as many as there ever are. `position` is the place in the year, 0 to 1. */
export function wingsOut(
  kind: Exclude<SmallWing, 'sparrows'>,
  hour: number,
  position: number,
  weather: AtmosphereWeather
): number {
  const sky = shownWeather(weather);
  if (sky === 'rain' || sky === 'storm') return 0;
  const h = HOURS[kind];
  // The night runs on past midnight.
  const time = h[3] > 24 && hour < 12 ? hour + 24 : hour;
  const place = position > 0.5 ? position - 1 : position;
  const dull = sky === 'cloudy' && kind === 'butterflies' ? 0.45 : 1;
  return spell(time, h) * spell(place, YEAR[kind]) * dull;
}

/** Sparrows are here all year; they leave the water for the hedge at dusk and in rain. */
export const SPARROW_HOURS = { from: 6.6, to: 19.1 } as const;
export function sparrowsOut(hour: number, weather: AtmosphereWeather): boolean {
  const sky = shownWeather(weather);
  return hour > SPARROW_HOURS.from && hour < SPARROW_HOURS.to && sky !== 'rain' && sky !== 'storm';
}
