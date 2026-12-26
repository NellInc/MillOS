/**
 * Where a water bird is at any moment of any day (art entry G5). Each flock has one
 * closed course with places on it to dabble, preen or graze. It goes whole rounds of it
 * between rising and bed, and the first place of the course is where it sleeps, so the
 * day closes without a jump and nothing has to be remembered: the hour alone says where
 * every bird is, after a seek, a load or a pause as well.
 *
 * Time here is the birds' clock: the shown hour (counted from day 0) times
 * `FOWL_SECONDS_AN_HOUR`, which is one second a second at the standard pace.
 */
import type { FowlAct, FowlDoing } from './fowlPose';
import type { FowlKind } from './fowlShape';

export const FOWL_SECONDS_AN_HOUR = 120;
const DAY = 24 * FOWL_SECONDS_AN_HOUR;
const TAU = Math.PI * 2;

/** A place the course goes through; with `stop` the birds stay there that many seconds. */
export interface FowlPoint {
  readonly x: number;
  readonly z: number;
  readonly stop?: number;
  /** What the first, the second... bird of the flock does there. */
  readonly acts?: readonly FowlAct[];
}

export interface FowlRoute {
  readonly points: readonly FowlPoint[];
  /** Metres a second. */
  readonly pace: number;
  /** Hours of the day. */
  readonly rise: number;
  readonly bed: number;
  /** Rounds in a day: written for two flocks that share a water, so that they keep apart. */
  readonly rounds?: number;
  /** Height of the water. */
  readonly level: number;
  /** Height of the ground beside the water, for a course that goes ashore. */
  readonly ground?: (x: number, z: number) => number;
}

interface Piece {
  readonly at: number;
  readonly lasts: number;
  readonly from: number;
  readonly to: number;
  readonly pace: number;
  /** Seconds to get to its pace, and to lose it. */
  readonly ease: number;
  readonly acts?: readonly FowlAct[];
}

export interface FowlCourse extends FowlRoute {
  /** Metres and seconds of one round, and the turn of a whole round. */
  readonly length: number;
  readonly round: number;
  readonly turn: number;
  /** Seconds awake, and how much faster than written it goes to fit whole rounds in. */
  readonly awake: number;
  readonly hurry: number;
  readonly pieces: readonly Piece[];
  /** Every `STEP` metres or so: x, z, heading, ground. */
  readonly x: Float64Array;
  readonly z: Float64Array;
  readonly heading: Float64Array;
  readonly height: Float64Array | null;
}

export interface FowlBird {
  readonly kind: FowlKind;
  readonly course: FowlCourse;
  /** Its own number in the valley, for its own beat, and its place in the flock. */
  readonly who: number;
  readonly rank: number;
  /** Seconds after the first bird, and metres ahead of it and to its left. */
  readonly lag: number;
  readonly ahead: number;
  readonly side: number;
  /** Metres it strays to each side of its line, once in `STRAY` metres. */
  readonly stray: number;
  /** Depth of its soles under the water line. */
  readonly stand: number;
}

export interface FowlPlace extends FowlDoing {
  x: number;
  y: number;
  z: number;
  /** Turn about y; the bird goes toward (sin, cos) of it. */
  heading: number;
  /** The slope it stands on, nose down positive. */
  slope: number;
}

export const createFowlPlace = (): FowlPlace => ({
  act: 'rest',
  into: 0,
  left: 0,
  speed: 0,
  way: 0,
  ashore: 0,
  who: 0,
  x: 0,
  y: 0,
  z: 0,
  heading: 0,
  slope: 0,
});

const STEP = 0.08;
const STRAY = 7.3;
const smooth = (x: number) => {
  const f = Math.min(1, Math.max(0, x));
  return f * f * (3 - 2 * f);
};
const wrap = (x: number, n: number) => x - Math.floor(x / n) * n;

/** A closed centripetal Catmull-Rom curve: no loops and no overshoot between uneven points. */
function curve(points: readonly FowlPoint[], i: number, f: number): [number, number] {
  const n = points.length;
  const p = [i - 1, i, i + 1, i + 2].map((k) => points[wrap(k, n)]);
  const t = [0, 0, 0, 0];
  for (let k = 1; k < 4; k++)
    t[k] =
      t[k - 1] + Math.max(1e-4, Math.sqrt(Math.hypot(p[k].x - p[k - 1].x, p[k].z - p[k - 1].z)));
  const u = t[1] + (t[2] - t[1]) * f;
  const mix = (a: number, b: number, ta: number, tb: number) =>
    (a * (tb - u) + b * (u - ta)) / (tb - ta);
  const axis = (key: 'x' | 'z') => {
    const a = mix(p[0][key], p[1][key], t[0], t[1]),
      b = mix(p[1][key], p[2][key], t[1], t[2]),
      c = mix(p[2][key], p[3][key], t[2], t[3]);
    return mix(mix(a, b, t[0], t[2]), mix(b, c, t[1], t[3]), t[1], t[2]);
  };
  return [axis('x'), axis('z')];
}

/** Lays out a course once; everything after this is reading tables. */
export function layCourse(route: FowlRoute): FowlCourse {
  const { points, pace, rise, bed, ground } = route;
  // The curve in small bits, and how far along each of its points lies.
  const fine: [number, number][] = [],
    far: number[] = [],
    pointAt: number[] = [];
  let length = 0;
  points.forEach((_, i) => {
    for (let k = 0; k < 48; k++) {
      const here = curve(points, i, k / 48);
      const last = fine[fine.length - 1];
      if (last) length += Math.hypot(here[0] - last[0], here[1] - last[1]);
      if (!k) pointAt.push(length);
      fine.push(here);
      far.push(length);
    }
  });
  const end = fine[fine.length - 1];
  length += Math.hypot(fine[0][0] - end[0], fine[0][1] - end[1]);
  fine.push(fine[0]);
  far.push(length);

  const count = Math.ceil(length / STEP);
  const x = new Float64Array(count + 1),
    z = new Float64Array(count + 1),
    heading = new Float64Array(count + 1);
  let j = 0;
  for (let i = 0; i <= count; i++) {
    const s = (i / count) * length;
    while (j < far.length - 2 && far[j + 1] < s) j++;
    const f = (s - far[j]) / Math.max(1e-9, far[j + 1] - far[j]);
    x[i] = fine[j][0] + (fine[j + 1][0] - fine[j][0]) * f;
    z[i] = fine[j][1] + (fine[j + 1][1] - fine[j][1]) * f;
  }
  let last = 0;
  for (let i = 0; i <= count; i++) {
    const a = wrap(i - 2, count),
      b = wrap(i + 2, count);
    let h = Math.atan2(x[b] - x[a], z[b] - z[a]);
    if (i) h = last + (wrap(h - last + Math.PI, TAU) - Math.PI);
    heading[i] = last = h;
  }
  const height = ground ? x.map((v, i) => ground(v, z[i])) : null;

  // One round: from stop to stop, easing out of each and into the next.
  const stops = points.flatMap(({ stop, acts }, i) =>
    stop || !i ? [{ at: pointAt[i], stop: stop ?? 4, acts: acts ?? (['rest'] as const) }] : []
  );
  const pieces: Piece[] = [];
  let round = 0;
  const add = (piece: Omit<Piece, 'at'>) => {
    pieces.push({ at: round, ...piece });
    round += piece.lasts;
  };
  stops.forEach(({ at, stop, acts }, i) => {
    add({ lasts: stop, from: at, to: at, pace: 0, ease: 0, acts });
    const to = i + 1 < stops.length ? stops[i + 1].at : length;
    const way = to - at;
    const ease = Math.min(2.4, way / pace);
    add({ lasts: way / pace + ease, from: at, to, pace, ease });
  });
  const awake = (bed - rise) * FOWL_SECONDS_AN_HOUR;
  const rounds = route.rounds ?? Math.max(1, Math.round(awake / round));
  return {
    ...route,
    length,
    round,
    turn: heading[count] - heading[0],
    awake,
    hurry: (rounds * round) / awake,
    pieces,
    x,
    z,
    heading,
    height,
  };
}

/** Metres gone after `t` seconds of a leg, and its speed there. */
function gone(
  { lasts, pace, ease, from, to }: Piece,
  t: number,
  out: { way: number; speed: number }
) {
  if (!pace) {
    out.way = out.speed = 0;
    return;
  }
  // Half of the leg read backwards, so both its ends are alike.
  const back = t > lasts / 2;
  const u = back ? lasts - t : t;
  let way: number, speed: number;
  if (u < ease) {
    const f = u / ease;
    way = pace * ease * f * f * f * (1 - f / 2);
    speed = pace * f * f * (3 - 2 * f);
  } else {
    way = pace * (u - ease / 2);
    speed = pace;
  }
  out.way = back ? to - from - way : way;
  out.speed = speed;
}

const leg = { way: 0, speed: 0 };

/** Puts a bird `s` metres along its course (its own `ahead` and `side` come on top). */
export function placeOnCourse(bird: FowlBird, s: number, out: FowlPlace): void {
  const { course, ahead, side, stray, stand } = bird;
  const { length, x, z, heading, height, level, turn } = course;
  const count = x.length - 1;
  const along = s + ahead;
  const laps = Math.floor(along / length);
  const at = (along / length - laps) * count;
  const i = Math.min(count - 1, Math.floor(at)),
    f = at - i;
  const mix = (a: Float64Array) => a[i] + (a[i + 1] - a[i]) * f;
  // Whole waves to the round, or a bird would jump sideways where it closes.
  const wave = (Math.max(1, Math.round(length / STRAY)) * TAU) / length;
  const strayed = wave * along + bird.who * 2.4;
  const h = mix(heading);
  const left = side + stray * Math.sin(strayed);
  out.x = mix(x) + Math.cos(h) * left;
  out.z = mix(z) - Math.sin(h) * left;
  out.heading = h + laps * turn + Math.atan(stray * wave * Math.cos(strayed));
  out.y = level;
  out.ashore = out.slope = 0;
  if (!height) return;
  const ground = mix(height);
  // Its soles touch, it wades, and from there it stands on the ground.
  out.y = Math.max(level, ground + stand);
  out.ashore = smooth((ground + stand - level + 0.05) / 0.1);
  const ahead2 = Math.max(1, Math.round((0.2 / length) * count));
  const rise = height[wrap(i + ahead2, count)] - height[wrap(i - ahead2, count)];
  out.slope = -Math.atan2(rise, (2 * ahead2 * length) / count) * out.ashore;
}

/** Off its course: afloat, or on whatever stands under it at its x and z. */
export function standOn({ course, stand }: FowlBird, out: FowlPlace): void {
  const { level, ground } = course;
  out.slope = 0;
  const under = ground ? ground(out.x, out.z) + stand : -Infinity;
  out.y = Math.max(level, under);
  out.ashore = ground ? smooth((under - level + 0.05) / 0.1) : 0;
}

/** Where on its round a bird is, before the place itself is read. */
export function fowlRound(bird: FowlBird, seconds: number, out: FowlPlace): number {
  const { course, lag, rank, who } = bird;
  const { awake, hurry, round, pieces, length, rise } = course;
  const today = wrap(seconds - rise * FOWL_SECONDS_AN_HOUR - lag, DAY);
  out.who = who;
  out.speed = 0;
  if (today >= awake) {
    out.act = 'sleep';
    out.into = today - awake;
    out.left = DAY - today;
    out.way = 0;
    return 0;
  }
  const t = today * hurry;
  const lap = Math.floor(t / round);
  const u = t - lap * round;
  let k = 0;
  while (k < pieces.length - 1 && pieces[k + 1].at <= u) k++;
  const piece = pieces[k];
  const into = u - piece.at;
  out.act = piece.acts ? piece.acts[rank % piece.acts.length] : 'swim';
  out.into = into / hurry;
  out.left = (piece.lasts - into) / hurry;
  gone(piece, into, leg);
  out.speed = leg.speed * hurry;
  out.way = lap * length + piece.from + leg.way;
  return out.way;
}

/** Where a bird is and what it does at `seconds` on the birds' clock. */
export function fowlAt(bird: FowlBird, seconds: number, out: FowlPlace): FowlPlace {
  placeOnCourse(bird, fowlRound(bird, seconds, out), out);
  return out;
}

/** For somebody who asked for no motion: at its first place, resting by day, asleep by night. */
export function fowlStill(bird: FowlBird, seconds: number, out: FowlPlace): FowlPlace {
  fowlRound(bird, seconds, out);
  if (out.act !== 'sleep') out.act = 'rest';
  out.into = out.left = 60;
  out.speed = out.way = 0;
  placeOnCourse(bird, 0, out);
  return out;
}
