/**
 * What the kingfisher does all day (art entry G6): it watches the water from its stake,
 * drops in, comes back with a fish and beats it on the wood; it carries some of them to
 * the lookout's rail, and now and then goes off down the river as a blue line.
 */
import { blend, chances, doingAt, smooth, swell, turnTo, type Doing } from './dayPlan';
import { kingfisherPose, type KingfisherPose } from './kingfisherBody';
import {
  DAY_SECONDS,
  KINGFISHER_POST,
  KINGFISHER_RAIL,
  RIVER_WATER,
  SECONDS_AN_HOUR,
} from './riverPlaces';

type Act = 'watch' | 'dive' | 'eat' | 'to-rail' | 'rail' | 'to-post' | 'leave' | 'gone' | 'return';
interface Fishing extends Doing<Act> {
  readonly fish: boolean;
  readonly chance: number;
  /** Where it goes into the water. */
  readonly x: number;
  readonly z: number;
  /** The way it faced before. */
  readonly was: number;
  readonly faces: number;
}
const RISES = 5.5,
  RESTS = 19.6;
/** Seconds of a dive: in the air, under water, and back up to the stake. */
export const DIVE = { air: 0.62, under: 0.42, home: 0.95 } as const;
const RAIL_FLIGHT = 1.55,
  AWAY = 7;

function makeDay(): readonly Fishing[] {
  const next = chances(17);
  const day: Fishing[] = [];
  let was = -2.4;
  const add = (act: Act, from: number, long: number, more: Partial<Fishing> = {}) => {
    const doing = {
      act,
      from,
      to: from + long,
      fish: false,
      chance: next(),
      x: 0,
      z: 0,
      was,
      faces: was,
      ...more,
    };
    day.push(doing);
    was = doing.faces;
    return from + long;
  };
  let t = add('gone', 0, RISES * SECONDS_AN_HOUR);
  t = add('return', t, AWAY, { faces: 2.6 });
  let catches = 0,
    rounds = 0;
  while (t < RESTS * SECONDS_AN_HOUR - 60) {
    // Out over the deeper water, on the side away from the bridge.
    const angle = Math.PI - 0.15 - next() * 1.15,
      out = 1.25 + next() * 0.95;
    t = add('watch', t, 6 + next() * 9, { faces: angle + 0.25 });
    const x = KINGFISHER_POST.x + Math.sin(angle) * out,
      z = KINGFISHER_POST.z + Math.cos(angle) * out;
    const fish = next() < 0.72;
    t = add('dive', t, DIVE.air + DIVE.under + DIVE.home, { fish, x, z, faces: angle + 0.5 });
    if (!fish) continue;
    catches++;
    if (catches % 2) {
      t = add('eat', t, 5.4, { fish: true });
      continue;
    }
    // To the rail with it, a rest there, and back.
    t = add('to-rail', t, RAIL_FLIGHT, { fish: true, faces: 2.45 });
    // It hops round to face along the oak, breast and cheek to the bench.
    t = add('rail', t, 13 + next() * 9, { fish: true, faces: -1.25 });
    t = add('to-post', t, RAIL_FLIGHT, { faces: -2.6 });
    if (++rounds % 4 === 0) {
      t = add('watch', t, 5);
      t = add('leave', t, AWAY);
      t = add('gone', t, 14 + next() * 8);
      t = add('return', t, AWAY, { faces: 2.6 });
    }
  }
  t = add('leave', t, AWAY);
  add('gone', t, DAY_SECONDS - t);
  return day;
}
let made: readonly Fishing[] | undefined;
export const kingfisherDay = (): readonly Fishing[] => (made ??= makeDay());

export interface KingfisherNow {
  x: number;
  y: number;
  z: number;
  heading: number;
  roll: number;
  readonly pose: KingfisherPose;
  act: Act;
  /** The second of the day at which this began, and seconds since. */
  began: number;
  into: number;
  /** Not to be drawn: away down the river, or under the water. */
  away: boolean;
  /** Where and how long ago it last broke the water, or -1. */
  splashX: number;
  splashZ: number;
  splashAge: number;
}
export const kingfisherNow = (): KingfisherNow => ({
  x: 0,
  y: 0,
  z: 0,
  heading: 0,
  roll: 0,
  pose: kingfisherPose(),
  act: 'gone',
  began: 0,
  into: 0,
  away: true,
  splashX: 0,
  splashZ: 0,
  splashAge: -1,
});

const WHIRR = 9.5 * Math.PI * 2;
/** Beating wings: `hard` 0 a glide on half-closed wings. */
function fly(pose: KingfisherPose, time: number, hard: number): void {
  pose.open = 1;
  pose.beat = 0.12 + 0.85 * hard * Math.sin(time * WHIRR);
  pose.hand = 0.5 * hard * Math.sin(time * WHIRR - 1.1);
  pose.tuck = 1;
  pose.body = 0.12;
  pose.head = 0.02;
  pose.look = pose.tail = 0;
}
function sit(pose: KingfisherPose, into: number, lasts: number, chance: number): void {
  // Upright, bill level; it bobs and cocks its tail when something moves below.
  const bob = Math.max(0, Math.sin(into * 1.35 + chance * 6) - 0.86) * 5;
  pose.body = 1.02 - 0.16 * bob;
  pose.head = -0.1 + 0.12 * bob;
  pose.tail = -0.35 + 0.5 * bob;
  const glance = Math.sin(into * 0.8 + chance * 11);
  pose.look =
    0.85 * smooth(Math.abs(glance), 0.3, 0.6) * Math.sign(glance) * swell(into, lasts, 0.4);
  pose.open = pose.beat = pose.hand = pose.tuck = 0;
}
/** Beats a fish on the wood under it, left and right, then tips it down. */
function eat(pose: KingfisherPose, into: number): number {
  const beating = swell(into - 0.5, 2.6, 0.3);
  const beat = Math.sin(into * 9);
  pose.look = blend(pose.look, 1.15 * beat, beating);
  pose.body = blend(pose.body, 0.72, beating);
  pose.head = blend(pose.head, -0.5 - 0.35 * Math.abs(beat), beating);
  const gulp = swell(into - 3.4, 1.5, 0.35);
  pose.head = blend(pose.head, 0.95, gulp);
  pose.look *= 1 - gulp;
  return 1 - smooth(into, 3.9, 4.3);
}

const along = (
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number },
  u: number,
  arch: number,
  out: KingfisherNow
) => {
  const k = smooth(u) * 0.55 + u * 0.45;
  out.x = blend(a.x, b.x, k);
  out.z = blend(a.z, b.z, k);
  out.y = blend(a.y, b.y, k) + arch * Math.sin(Math.PI * k);
  out.heading = Math.atan2(b.x - a.x, b.z - a.z);
};
/** The river bend it goes round, low over the water. */
const FAR = { x: 74, y: RIVER_WATER + 0.7, z: -150 } as const;

/** Between the stake and the rail, `into` seconds after it let go. */
function hopOver(
  back: boolean,
  into: number,
  was: number,
  faces: number,
  out: KingfisherNow
): void {
  const { pose } = out;
  const [a, b] = back ? [KINGFISHER_RAIL, KINGFISHER_POST] : [KINGFISHER_POST, KINGFISHER_RAIL];
  const u = into / RAIL_FLIGHT;
  along(a, b, u, back ? 0.15 : 0.35, out);
  fly(pose, into, 1 - 0.5 * smooth(u, 0.55, 0.8));
  const landing = smooth(u, 0.8, 1),
    off = 1 - smooth(u, 0, 0.12);
  pose.body = blend(pose.body, 1.02, Math.max(landing, off * 0.7));
  pose.open = 1 - Math.max(smooth(u, 0.93, 1), 1 - smooth(u, 0, 0.06));
  pose.tuck = 1 - landing;
  out.heading = turnTo(out.heading, off > 0 ? was : faces, Math.max(off, smooth(u, 0.85, 1)));
}

/**
 * Where the kingfisher is at a second of the day. `fled` is the second at which somebody
 * came too near while it sat on the rail: it goes back to its stake then, and stays there.
 */
export function kingfisherAt(seconds: number, out: KingfisherNow, fled = -1): KingfisherNow {
  const day = kingfisherDay();
  const time = ((seconds % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS;
  const doing = day[Math.max(0, doingAt(day, time))];
  const into = time - doing.from,
    lasts = doing.to - doing.from;
  const { pose } = out;
  out.act = doing.act;
  out.began = doing.from;
  out.into = into;
  out.away = false;
  out.roll = 0;
  out.splashAge = -1;
  pose.fish = doing.fish ? 1 : 0;
  const perch = (at: { x: number; y: number; z: number }) => {
    out.x = at.x;
    out.y = at.y;
    out.z = at.z;
    out.heading = turnTo(doing.was, doing.faces, smooth(into, 0.2, 0.75));
    sit(pose, into, lasts, doing.chance);
  };
  if (fled >= 0 && (doing.act === 'rail' || doing.act === 'to-post')) {
    const since = time - fled;
    if (since < RAIL_FLIGHT) hopOver(true, since, doing.faces, -2.6, out);
    else {
      perch(KINGFISHER_POST);
      out.heading = -2.6;
      pose.fish = 0;
    }
    return out;
  }
  switch (doing.act) {
    case 'gone':
      out.away = true;
      break;
    case 'watch':
      perch(KINGFISHER_POST);
      // The last second it looks straight down at what it has seen.
      pose.head = blend(pose.head, -0.95, smooth(into, lasts - 1.4, lasts - 0.7));
      pose.body = blend(pose.body, 0.62, smooth(into, lasts - 0.8, lasts));
      pose.look *= 1 - smooth(into, lasts - 1.4, lasts - 0.9);
      break;
    case 'eat':
      perch(KINGFISHER_POST);
      pose.fish = eat(pose, into);
      break;
    case 'rail':
      perch(KINGFISHER_RAIL);
      pose.fish = eat(pose, into - 1.2);
      break;
    case 'dive':
      dive(doing, into, out);
      break;
    case 'to-rail':
    case 'to-post':
      hopOver(doing.act === 'to-post', into, doing.was, doing.faces, out);
      break;
    case 'leave':
    case 'return': {
      const u = into / lasts,
        goes = doing.act === 'leave';
      along(goes ? KINGFISHER_POST : FAR, goes ? FAR : KINGFISHER_POST, u, -0.4, out);
      // Low and straight, down to the water at once.
      const near = goes ? u : 1 - u;
      out.y =
        blend(
          blend(KINGFISHER_POST.y, FAR.y, smooth(near, 0, 0.16)),
          FAR.y,
          smooth(near, 0.1, 0.3)
        ) +
        0.12 * Math.sin(into * 2.2);
      out.z += -4 * Math.sin(Math.PI * near);
      fly(pose, into, 0.75 + 0.25 * Math.sin(into * 2.2));
      const perched = 1 - smooth(near, 0, 0.03);
      pose.body = blend(pose.body, 1.02, perched);
      pose.open = 1 - (1 - smooth(near, 0, 0.012));
      pose.tuck = 1 - perched;
      out.heading = turnTo(out.heading, goes ? doing.was : doing.faces, perched);
      break;
    }
  }
  return out;
}

function dive(doing: Fishing, into: number, out: KingfisherNow): void {
  const { pose } = out,
    { air, under, home } = DIVE;
  const course = Math.atan2(doing.x - KINGFISHER_POST.x, doing.z - KINGFISHER_POST.z);
  out.splashX = doing.x;
  out.splashZ = doing.z;
  if (into < air) {
    const u = into / air;
    // A short spring up and out, then almost straight down with the wings shut.
    out.x = blend(KINGFISHER_POST.x, doing.x, 1 - (1 - u) ** 1.7);
    out.z = blend(KINGFISHER_POST.z, doing.z, 1 - (1 - u) ** 1.7);
    out.y = KINGFISHER_POST.y + 0.42 * u - (KINGFISHER_POST.y + 0.42 - RIVER_WATER) * u ** 2.2;
    out.heading = turnTo(doing.was, course, smooth(u, 0, 0.2));
    fly(pose, into, 0.8 * (1 - smooth(u, 0.3, 0.6)));
    pose.open = smooth(u, 0, 0.12) * (1 - 0.8 * smooth(u, 0.45, 0.75));
    pose.body = blend(0.62, -1.2, smooth(u, 0.12, 0.72));
    pose.head = blend(-0.6, -1.25, smooth(u, 0.1, 0.6));
    pose.fish = 0;
    return;
  }
  const wet = into - air;
  if (wet < under) {
    out.away = true;
    out.x = doing.x;
    out.z = doing.z;
    out.y = RIVER_WATER - 0.2;
    out.splashAge = wet;
    return;
  }
  const up = wet - under;
  out.splashAge = up;
  const u = up / home;
  const k = 1 - (1 - u) ** 1.35;
  out.x = blend(doing.x, KINGFISHER_POST.x, k);
  out.z = blend(doing.z, KINGFISHER_POST.z, k);
  out.y =
    blend(RIVER_WATER - 0.05, KINGFISHER_POST.y, smooth(u, 0, 0.92)) + 0.1 * Math.sin(Math.PI * u);
  fly(pose, into, 1);
  const landing = smooth(u, 0.78, 1);
  pose.body = blend(0.75, 1.02, landing);
  pose.head = blend(0.25, -0.1, landing);
  pose.open = 1 - smooth(u, 0.92, 1);
  pose.tuck = 1 - landing;
  out.heading = turnTo(course + Math.PI, doing.faces, smooth(u, 0.7, 1));
}

/** For somebody who asked for less motion: it sits where it sat last. */
export function kingfisherStill(seconds: number, out: KingfisherNow): KingfisherNow {
  const day = kingfisherDay();
  const time = ((seconds % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS;
  let i = Math.max(0, doingAt(day, time));
  if (day[i].act !== 'gone') while (i > 0 && day[i].act !== 'watch' && day[i].act !== 'gone') i--;
  return kingfisherAt(day[i].from + 1.5, out);
}
