/**
 * Bread on the water (art entry G5). Every duck that is awake leaves its round, swims
 * back or on to the place where its course passes nearest, goes across to the crumbs,
 * eats, and is on its round again exactly where it would have been by then.
 *
 * All of it is worked out in the moment of the throw, so a feast is a function of the
 * birds' clock as their round is: a pause holds it and nothing drifts.
 */
import {
  createFowlPlace,
  fowlAt,
  fowlRound,
  placeOnCourse,
  standOn,
  type FowlBird,
  type FowlPlace,
} from './fowlCourse';
import { fowlChance } from './fowlPose';

/** Open water where bread may land, and the point of the course the ducks reach it from. */
export interface FeastPlace {
  readonly x: number;
  readonly z: number;
  readonly gate: readonly [x: number, z: number];
}

interface Way {
  /** Seconds: leaves its round, arrives, goes, is back. */
  readonly start: number;
  readonly there: number;
  readonly leave: number;
  readonly back: number;
  /** Metres on the round where it left it, of the gate, and where it joins it again. */
  readonly from: number;
  readonly gate: number;
  readonly home: number;
  readonly out: number;
  readonly in: number;
  readonly speedOut: number;
  readonly speedIn: number;
  /** Its own place beside the crumbs, and its way across. */
  readonly x: number;
  readonly z: number;
  readonly gateX: number;
  readonly gateZ: number;
  readonly across: number;
}

export interface Feast {
  readonly at: number;
  readonly place: FeastPlace;
  readonly ways: readonly (Way | null)[];
  /** When the last crumb is gone, and when the last bird is on its round again. */
  readonly eaten: number;
  readonly over: number;
}

const HASTE = 0.46;
const TURN = 0.9;
const smooth = (x: number) => {
  const f = Math.min(1, Math.max(0, x));
  return f * f * (3 - 2 * f);
};
const _a = createFowlPlace();

function nearestOn({ course }: FowlBird, [x, z]: readonly [number, number]): number {
  let best = Infinity,
    at = 0;
  const count = course.x.length - 1;
  for (let i = 0; i < count; i++) {
    const d = (course.x[i] - x) ** 2 + (course.z[i] - z) ** 2;
    if (d < best) {
      best = d;
      at = i;
    }
  }
  return (at / count) * course.length;
}

/** The best of `n` places round the crumbs, as the turn from the side they come from and metres: far ones first. */
const FAN = [
  [2.45, 0.42],
  [-2.45, 0.42],
  [1.2, 0.62],
  [-1.2, 0.62],
] as const;
/** Seconds between two birds at the same point. */
const APART = 1.9;

export function throwBread(birds: readonly FowlBird[], place: FeastPlace, now: number): Feast {
  // Who is nearest comes first and takes an outer place, so that nobody crosses another.
  const guests = birds
    .map((bird, i) => {
      const { length } = bird.course;
      const start = now + 0.6 + 0.7 * fowlChance(bird.who, 21);
      const near = nearestOn(bird, place.gate) - bird.ahead;
      const from = fowlRound(bird, start, _a);
      const gate = near + Math.round((from - near) / length) * length;
      return { bird, i, start, near, gate, awake: _a.act !== 'sleep', far: Math.abs(gate - from) };
    })
    .filter(({ awake }) => awake)
    .sort((a, b) => a.far - b.far);
  const ways: (Way | null)[] = birds.map(() => null);
  let last = -Infinity;
  const out = guests.map(({ bird, i, start: ready, near, gate }, n) => {
    const { length } = bird.course;
    placeOnCourse(bird, gate, _a);
    const gateX = _a.x,
      gateZ = _a.z;
    const [aside, reach] = FAN[n % FAN.length];
    const turn = Math.atan2(gateX - place.x, gateZ - place.z) + aside;
    const x = place.x + Math.sin(turn) * reach,
      z = place.z + Math.cos(turn) * reach;
    const across = Math.hypot(x - gateX, z - gateZ);
    let start = ready,
      from = 0,
      far = 0,
      there = 0;
    // One that would come abreast of the bird before it sets out a little later.
    for (let k = 0; k < 8; k++) {
      from = fowlRound(bird, start, _a);
      far = Math.abs(gate - from) + across;
      there = start + far / HASTE + 1.4;
      if (there >= last + APART) break;
      start += last + APART - there;
    }
    last = there;
    return {
      i,
      bird,
      near,
      length,
      gate,
      gateX,
      gateZ,
      x,
      z,
      across,
      start,
      from,
      far,
      there,
      speed: _a.speed,
    };
  });
  const full = Math.max(now + 19, last + 8);
  // The one with the longest way home goes first.
  const homeward = [...out].sort((a, b) => {
    const way = ({ bird, near, length }: (typeof out)[number]) => {
      const home = fowlRound(bird, full + 12, _a);
      return Math.abs(home - near - Math.round((home - near) / length) * length);
    };
    return way(b) - way(a);
  });
  homeward.forEach((guest, n) => {
    const { i, bird, near, length, across } = guest;
    const leave = full + n * 2.8;
    let back = leave + 10,
      home = 0,
      gate = guest.gate,
      far = 0;
    // Where it would have been by then depends on when it gets there: closes in quickly.
    for (let k = 0; k < 8; k++) {
      home = fowlRound(bird, back, _a);
      gate = near + Math.round((home - near) / length) * length;
      far = Math.abs(home - gate) + across;
      back = leave + far / HASTE + 1.4;
    }
    home = fowlRound(bird, back, _a);
    ways[i] = {
      start: guest.start,
      there: guest.there,
      leave,
      back,
      from: guest.from + gate - guest.gate,
      gate,
      home,
      out: guest.far,
      in: Math.abs(home - gate) + across,
      speedOut: guest.speed,
      speedIn: _a.speed,
      x: guest.x,
      z: guest.z,
      gateX: guest.gateX,
      gateZ: guest.gateZ,
      across,
    };
  });
  const those = ways.filter((way): way is Way => !!way);
  return {
    at: now,
    place,
    ways,
    eaten: those.length ? full - 1.5 : now + 45,
    over: those.length ? Math.max(...those.map((way) => way.back)) : now + 45,
  };
}

/** A point `q` metres from the crumbs' side along the way: across first, then the round. */
function point(bird: FowlBird, way: Way, end: number, q: number, out: FowlPlace) {
  if (q <= way.across) {
    const f = way.across ? Math.max(0, q) / way.across : 0;
    out.x = way.x + (way.gateX - way.x) * f;
    out.z = way.z + (way.gateZ - way.z) * f;
  } else placeOnCourse(bird, way.gate + Math.sign(end - way.gate) * (q - way.across), out);
}

const _p = createFowlPlace();
/** The same way with its corner taken wide. */
function eased(
  bird: FowlBird,
  way: Way,
  end: number,
  whole: number,
  q: number,
  out: { x: number; z: number }
) {
  const w = Math.min(0.42, Math.max(0, q), Math.max(0, whole - q));
  out.x = out.z = 0;
  for (let k = -2; k <= 2; k++) {
    point(bird, way, end, q + (w * k) / 2, _p);
    out.x += _p.x / 5;
    out.z += _p.z / 5;
  }
}

const _b = { x: 0, z: 0 },
  _c = { x: 0, z: 0 };
const turnTo = (a: number, b: number, f: number) =>
  a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * f;

/** Where a bird is while the feast lasts; its round again before and after. */
export function feastAt(
  feast: Feast | null,
  i: number,
  bird: FowlBird,
  seconds: number,
  out: FowlPlace
): FowlPlace {
  fowlAt(bird, seconds, out);
  const way = feast?.ways[i];
  if (!feast || !way || seconds <= way.start || seconds >= way.back) return out;
  const facing = Math.atan2(feast.place.x - way.x, feast.place.z - way.z);
  if (seconds >= way.there && seconds <= way.leave) {
    out.x = way.x;
    out.z = way.z;
    out.heading = facing;
    out.act = 'eat';
    out.into = seconds - way.there;
    out.left = way.leave - seconds;
    out.speed = 0;
    standOn(bird, out);
    return out;
  }
  const going = seconds < way.there;
  const [from, till, whole, end, v] = going
    ? [way.start, way.there, way.out, way.from, way.speedOut]
    : [way.leave, way.back, way.in, way.home, way.speedIn];
  const lasts = till - from,
    // Read from the crumbs outwards, both ways.
    u = going ? (till - seconds) / lasts : (seconds - from) / lasts;
  const same = Math.sign(end - way.gate) * (going ? -1 : 1);
  const q = whole * u * u * (3 - 2 * u) + v * lasts * same * u * u * (u - 1);
  eased(bird, way, end, whole, Math.max(q - 0.1, 0), _b);
  eased(bird, way, end, whole, q + 0.1, _c);
  const to = going ? -1 : 1;
  const along = Math.atan2(to * (_c.x - _b.x), to * (_c.z - _b.z));
  eased(bird, way, end, whole, q, _b);
  // On its round at one end, bill to the bread at the other; it turns in a second.
  const round = out.heading;
  let heading = turnTo(along, facing, 1 - smooth((u * lasts) / TURN));
  heading = turnTo(heading, round, 1 - smooth(((1 - u) * lasts) / TURN));
  out.x = _b.x;
  out.z = _b.z;
  out.heading = heading;
  out.act = 'swim';
  out.into = seconds - from;
  out.left = till - seconds;
  out.speed = Math.abs((whole * 6 * u * (1 - u)) / lasts);
  out.way = q;
  standOn(bird, out);
  return out;
}
