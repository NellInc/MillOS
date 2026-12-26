/**
 * The valley's weather, day by day (art E10).
 *
 * A pure function of the game day and hour, so the same saved game always has
 * the same weather and nothing about it is saved. It is for looks only: no
 * rate, order or sum of money reads it. The one storm still belongs to the
 * severe-rain incident (`liveSky.ts`).
 *
 * A front is a sheet of cloud a kilometre up with a straight, ragged edge that
 * comes over from the west. `edgeIn` and `edgeOut` say how far upwind the
 * front and the back of it stand, in cloud heights: 14 is low on the horizon, 0
 * is overhead, below 0 it has passed. The sky draws that sheet in its place
 * (`weatherFront.ts`), and the light, the rain and the wet ground follow from
 * where it stands, so nothing changes without a cause that can be seen coming.
 */
import { SITE_LATITUDE_DEG } from './siteLatitude';

export type FrontKind = 'grey' | 'shower' | 'rain';

/** One sheet of cloud: `start` and `end` are the hours its two edges stand overhead. */
export interface WeatherFront {
  readonly kind: FrontKind;
  readonly start: number;
  readonly end: number;
}

export type DayKind = 'fair' | 'broken' | 'greyMorning' | 'showers' | 'wetEvening' | 'wetMorning';

export interface WeatherDay {
  readonly kind: DayKind;
  /** Fair-weather cloud at 0, 6, 12 and 18 o'clock; the next day's first value ends it. */
  readonly cover: readonly [number, number, number, number];
  readonly fronts: readonly WeatherFront[];
}

/** What a sheet does to the sky and the ground while it stands over the mill. */
export interface FrontLook {
  readonly cover: number;
  readonly light: number;
  readonly fog: number;
  readonly wind: number;
  readonly rain: number;
  /** 0 a pale stratus, 1 a storm's black belly. */
  readonly dark: number;
}

export const FRONT_LOOK = {
  grey: { cover: 0.7, light: 0.74, fog: 0.0031, wind: 0.24, rain: 0, dark: 0.12 },
  shower: { cover: 0.76, light: 0.62, fog: 0.0036, wind: 0.56, rain: 0.72, dark: 0.7 },
  rain: { cover: 0.78, light: 0.6, fog: 0.0041, wind: 0.46, rain: 0.6, dark: 0.5 },
  storm: { cover: 0.9, light: 0.42, fog: 0.0054, wind: 0.92, rain: 1, dark: 1 },
} as const satisfies Record<FrontKind | 'storm', FrontLook>;

export const FRONT = {
  /** Cloud heights an hour: about 25 km/h with the cloud at a kilometre. */
  speed: 22,
  /** The way the weather comes from, a level unit vector: site west, a little north, over the village. */
  from: [-0.97, -0.243],
  /** A front fades in and out as it stands this far off, low on the horizon. */
  far: [16, 26],
  /** Its back stays in sight longer: it is what a rainbow stands on. */
  gone: [24, 38],
  /** Hours from the front overhead to the first drops and to the full fall. */
  rainFrom: [0.04, 0.2],
  /** The same at the back, before it passes. */
  rainTo: [-0.16, 0],
  /** Hours the ground takes to lose two thirds of its water. */
  dry: 1.1,
} as const;

/** Rain at or above this falls as rain for people, animals, sound and the HUD. */
export const RAIN_LABEL = 0.12;
/** Cloud at or above this is called cloudy. */
export const CLOUDY_LABEL = 0.46;

export type SkyWord = 'clear' | 'cloudy' | 'rain';

export interface FrontState {
  /** 0 when there is none in sight. */
  strength: number;
  edgeIn: number;
  edgeOut: number;
  dark: number;
  /** How hard it rains under it, 0 to 1. */
  rain: number;
}

export interface SkyState {
  cloudCoverage: number;
  lightMultiplier: number;
  wetness: number;
  precipitation: number;
  wind: number;
  fogDensity: number;
  readonly front: FrontState;
}

export const createFrontState = (): FrontState => ({
  strength: 0,
  edgeIn: 99,
  edgeOut: 99,
  dark: 0,
  rain: 0,
});

export const createSkyState = (): SkyState => ({
  cloudCoverage: 0.2,
  lightMultiplier: 1,
  wetness: 0,
  precipitation: 0,
  wind: 0.2,
  fogDensity: 0.002,
  front: createFrontState(),
});

export const ease = (from: number, to: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

const SEED = 0x4d696c6c;

/** 0 to 1 from the day and a slot, the same on every machine. */
export function dayChance(day: number, slot: number): number {
  let h = (SEED ^ Math.imul(day | 0, 0x9e3779b1) ^ Math.imul(slot + 1, 0x85ebca6b)) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Two shapes of five days. Never more than two dry days together, across the joins too. */
const WET_WEEKS = ['DWDDW', 'DDWDW'] as const;

/**
 * A new game opens fair, clouds over after lunch and has one shower with a
 * bow after it; the second day has a grey morning, the third a wet evening.
 */
const FIRST_DAYS: readonly DayKind[] = ['showers', 'greyMorning', 'wetEvening'];

export function dayKind(day: number): DayKind {
  const d = Number.isFinite(day) ? Math.max(0, Math.floor(day)) : 0;
  if (d < FIRST_DAYS.length) return FIRST_DAYS[d];
  const block = Math.floor((d - FIRST_DAYS.length) / 5);
  const week = WET_WEEKS[dayChance(block, 77) < 0.5 ? 0 : 1];
  const pick = dayChance(d, 0);
  if (week[(d - FIRST_DAYS.length) % 5] === 'W')
    return pick < 0.5 ? 'showers' : pick < 0.78 ? 'wetEvening' : 'wetMorning';
  return pick < 0.48 ? 'fair' : pick < 0.74 ? 'broken' : 'greyMorning';
}

function planDay(day: number): WeatherDay {
  const kind = dayKind(day);
  const r = (slot: number, from: number, to: number) => mix(from, to, dayChance(day, slot));
  switch (kind) {
    case 'fair':
      return { kind, cover: [0.2, r(1, 0.16, 0.24), r(2, 0.22, 0.32), 0.2], fronts: [] };
    case 'broken':
      return { kind, cover: [0.28, 0.34, r(1, 0.48, 0.52), r(2, 0.36, 0.46)], fronts: [] };
    case 'greyMorning':
      return {
        kind,
        cover: [0.26, 0.34, r(1, 0.32, 0.42), 0.24],
        fronts: [{ kind: 'grey', start: r(2, 2.6, 3.6), end: r(3, 10.7, 12.2) }],
      };
    case 'wetEvening': {
      const start = r(1, 18.2, 19);
      return {
        kind,
        cover: [0.24, 0.24, 0.32, 0.38],
        fronts: [{ kind: 'rain', start, end: Math.min(22.2, start + r(2, 3.2, 4)) }],
      };
    }
    case 'wetMorning': {
      const start = r(1, 5.2, 6.4);
      return {
        kind,
        cover: [0.3, 0.38, 0.4, 0.26],
        fronts: [{ kind: 'rain', start, end: start + r(2, 2.6, 4) }],
      };
    }
    case 'showers': {
      // The first day's shower falls in the afternoon, when the sun can stand behind the player.
      if (day <= 0)
        return {
          kind,
          cover: [0.2, 0.2, 0.26, 0.3],
          fronts: [{ kind: 'shower', start: 15, end: 15.85 }],
        };
      const first = r(1, 8.2, 10.6);
      const second = r(2, 14.8, 16.4);
      const fronts: WeatherFront[] = [
        { kind: 'shower', start: second, end: second + r(3, 0.7, 1.1) },
      ];
      if (dayChance(day, 4) < 0.6)
        fronts.unshift({ kind: 'shower', start: first, end: first + r(5, 0.6, 1) });
      return { kind, cover: [0.22, 0.28, r(6, 0.32, 0.4), 0.28], fronts };
    }
  }
}

const planned = new Map<number, WeatherDay>();
/** The plan of one day, kept, so a frame loop asks for it without allocating. */
export function weatherDay(day: number): WeatherDay {
  const d = Number.isFinite(day) ? Math.floor(day) : 0;
  let plan = planned.get(d);
  if (!plan) {
    if (planned.size > 12) planned.clear();
    plan = planDay(d);
    planned.set(d, plan);
  }
  return plan;
}

const LATITUDE = (SITE_LATITUDE_DEG * Math.PI) / 180;
const AZIMUTH = (20 * Math.PI) / 180;

/**
 * Where the sun shines through the sheet, on the same scale as the edges: a sun
 * in the west is covered before the front is overhead, and is out again before
 * its back is. `sampleCelestial` has the same path (`weatherCalendar.test.ts`).
 */
export function sunOnSheet(hour: number): number {
  const angle = ((hour - 6) / 24) * Math.PI * 2;
  const up = Math.sin(angle) * Math.cos(LATITUDE);
  if (up <= 0.02) return 0;
  const x = Math.cos(angle);
  const z = Math.sin(angle) * Math.sin(LATITUDE);
  const east = x * Math.cos(AZIMUTH) + z * Math.sin(AZIMUTH);
  const south = -x * Math.sin(AZIMUTH) + z * Math.cos(AZIMUTH);
  const along = (east * FRONT.from[0] + south * FRONT.from[1]) / up;
  // A setting sun counts for less and less, so nothing steps as it goes under.
  return Math.min(7, Math.max(-4, along)) * ease(0.02, 0.12, up);
}

/** How far a sheet covers a point `at` cloud heights upwind of overhead. */
export function sheetCovers(edgeIn: number, edgeOut: number, at: number): number {
  return ease(-4, 3.2, at - edgeIn) * (1 - ease(-3.2, 4, at - edgeOut));
}

/** Rain comes in gusts: 0.7 to 1, on the hour's own clock. */
const gusts = (hour: number): number =>
  0.86 + 0.09 * Math.sin(hour * 41) + 0.05 * Math.sin(hour * 97 + 1.3);

/** Lay one sheet over the sky already in `out`. */
export function layFront(
  out: SkyState,
  front: FrontState,
  look: FrontLook,
  hour: number,
  edgeIn: number,
  edgeOut: number,
  /** Hours since the front, and to the back, stood overhead. */
  since: number,
  left: number
): void {
  front.edgeIn = edgeIn;
  front.edgeOut = edgeOut;
  front.dark = look.dark;
  front.strength =
    (1 - ease(FRONT.far[0], FRONT.far[1], edgeIn)) *
    (1 - ease(FRONT.gone[0], FRONT.gone[1], -edgeOut));
  const falls = ease(FRONT.rainFrom[0], FRONT.rainFrom[1], since);
  const stops = 1 - ease(FRONT.rainTo[0], FRONT.rainTo[1], -left);
  front.rain = look.rain * front.strength;
  const rain = look.rain * falls * stops * gusts(hour);

  const c = sheetCovers(edgeIn, edgeOut, sunOnSheet(hour)) * front.strength;
  out.cloudCoverage = mix(out.cloudCoverage, look.cover, c);
  out.lightMultiplier = mix(out.lightMultiplier, look.light, c);
  out.fogDensity = mix(out.fogDensity, look.fog, Math.max(c, falls * stops));
  // The wind gets up before the rain and drops after it.
  const blows = ease(9, 2, edgeIn) * (1 - ease(2, 12, -edgeOut));
  out.wind = mix(out.wind, look.wind, blows * front.strength);
  out.precipitation = Math.max(out.precipitation, rain);
  // `left` is negative once the back has passed: from there on the ground dries.
  const soaked = ease(FRONT.rainFrom[0], FRONT.rainFrom[1] + 0.1, since) * ease(0, 0.3, look.rain);
  const dries = left >= 0 ? 1 : Math.exp(left / FRONT.dry);
  out.wetness = Math.max(out.wetness, soaked * dries, 0.08 * c);
}

/** Fair-weather cloud between the fronts, without a step at midnight. */
export function fairCover(day: number, hour: number): number {
  const node = Math.min(3, Math.floor(hour / 6));
  const from = weatherDay(day).cover[node];
  const to = node < 3 ? weatherDay(day).cover[node + 1] : weatherDay(day + 1).cover[0];
  return mix(from, to, ease(0, 1, hour / 6 - node));
}

/** The whole sky at a day and hour, written into `out`. */
export function calendarSky(day: number, hour: number, out: SkyState): SkyState {
  const d = Number.isFinite(day) ? Math.floor(day) : 0;
  const h = Number.isFinite(hour) ? Math.min(24, Math.max(0, hour)) : 12;
  const cover = fairCover(d, h);
  const cloudy = ease(0.2, 0.52, cover);
  out.cloudCoverage = cover;
  out.lightMultiplier = 1 - 0.18 * cloudy;
  out.wind = 0.2 + 0.16 * cloudy;
  out.fogDensity = 0.002 + 0.0007 * cloudy;
  out.wetness = 0;
  out.precipitation = 0;
  out.front.strength = 0;

  // Last night's rain is still on the ground in the morning.
  if (d > 0)
    for (const { kind, end } of weatherDay(d - 1).fronts)
      if (FRONT_LOOK[kind].rain > 0)
        out.wetness = Math.max(out.wetness, Math.exp((end - 24 - h) / FRONT.dry));
  const { fronts } = weatherDay(d);
  for (const { kind, start, end } of fronts) {
    const edgeIn = FRONT.speed * (start - h);
    const edgeOut = FRONT.speed * (end - h);
    if (edgeIn > FRONT.far[1]) continue;
    if (edgeOut < -FRONT.gone[1]) {
      if (FRONT_LOOK[kind].rain > 0)
        out.wetness = Math.max(out.wetness, Math.exp((end - h) / FRONT.dry));
      continue;
    }
    layFront(out, out.front, FRONT_LOOK[kind], h, edgeIn, edgeOut, h - start, end - h);
  }
  return out;
}

/** The word the rest of the game has for a sky: people, animals, sound and the HUD go by it. */
export function skyWord(sky: Pick<SkyState, 'precipitation' | 'cloudCoverage'>): SkyWord {
  if (sky.precipitation >= RAIN_LABEL) return 'rain';
  return sky.cloudCoverage >= CLOUDY_LABEL ? 'cloudy' : 'clear';
}

/** Hours a combine takes to stop and to set off again. */
const STOPS = 0.05;
const field = { hours: 0, still: false };

/**
 * How far the combines have got by `hours` since the first midnight. Nobody
 * cuts wet wheat, so they stand while it rains. They stand for whole circuits
 * (two hours each), so afterwards the field is again where the plant's own
 * count of circuits has it: rain parks what can be seen and delays no tonnes.
 */
export function combineHours(hours: number): Readonly<typeof field> {
  field.hours = hours;
  field.still = false;
  const today = Math.floor(hours / 24);
  for (let day = Math.max(0, today - 1); day <= today; day += 1)
    for (const { kind, start, end } of weatherDay(day).fronts) {
      if (FRONT_LOOK[kind].rain <= 0) continue;
      const since = hours - day * 24 - start - FRONT.rainFrom[0];
      const stands = 2 * Math.ceil((end - start + 0.3) / 2);
      if (since <= 0 || since >= stands + STOPS) continue;
      const slows = Math.min(1, since / STOPS);
      const sets = Math.max(0, (since - stands) / STOPS);
      // What an eased stop and an eased start have cost by now.
      const lost = (t: number) => STOPS * (t ** 3 - t ** 4 / 2);
      field.hours =
        hours -
        lost(slows) -
        Math.max(0, Math.min(since, stands) - STOPS) -
        (STOPS * sets - lost(sets));
      field.still = slows === 1 && sets === 0;
    }
  return field;
}
