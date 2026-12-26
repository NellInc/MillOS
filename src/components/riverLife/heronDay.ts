/**
 * What the heron does all day (art entry G6): it stands, wades a few slow steps, leans
 * out over the water, strikes and swallows; between its two fishing places it flies up
 * or down the river, and at night it sleeps on the weir with its head drawn in.
 */
import { blend, chances, doingAt, smooth, swell, turnTo, type Doing } from './dayPlan';
import { HERON_NECK, HERON_STEP, heronBill, heronPose, type HeronPose } from './heronBody';
import {
  BENCH_SHALLOWS,
  DAY_SECONDS,
  SECONDS_AN_HOUR,
  WEIR_LIP,
  type WadeLine,
} from './riverPlaces';

type Act = 'stand' | 'wade' | 'aim' | 'strike' | 'swallow' | 'preen' | 'sleep' | 'fly';
interface HeronDoing extends Doing<Act> {
  readonly line: WadeLine;
  /** Metres along the line and heading, at its beginning and its end. */
  readonly s0: number;
  readonly s1: number;
  readonly h0: number;
  readonly h1: number;
  /** A strike that gets a fish, and the swallow after it. */
  readonly fish: boolean;
  /** Where a flight comes down. */
  readonly onto?: WadeLine;
  readonly chance: number;
}

/** Hours: where it fishes, from when. The last stay runs through the night. */
const STAYS: readonly (readonly [from: number, line: WadeLine])[] = [
  [4.6, WEIR_LIP],
  [9.3, BENCH_SHALLOWS],
  [14.1, WEIR_LIP],
  [16.1, BENCH_SHALLOWS],
  [20.4, WEIR_LIP],
];
const FLIGHT = 19;
const SLEEPS = 21.2;

/** Where a wade along the reeds ends: in this gap between them, or two times in five in the next. */
function gapBeyond(stops: NonNullable<WadeLine['stops']>, s: number, next: () => number): number {
  const here = Math.max(
    0,
    stops.findIndex(([from, to]) => s >= from && s <= to)
  );
  const [from, to] = stops[next() < 0.4 ? (here + 1) % stops.length : here];
  const s1 = from + (to - from) * next();
  // Never on the spot: a wade that short goes to the far end of the gap.
  return Math.abs(s1 - s) > 0.4 ? s1 : s > (from + to) / 2 ? from : to;
}

function makeDay(): readonly HeronDoing[] {
  const next = chances(6);
  const day: HeronDoing[] = [];
  let s = 2.2,
    h = Math.PI / 2;
  const add = (
    act: Act,
    from: number,
    long: number,
    line: WadeLine,
    more: Partial<HeronDoing> = {}
  ) => {
    day.push({
      act,
      from,
      to: from + long,
      line,
      s0: s,
      s1: s,
      h0: h,
      h1: h,
      fish: false,
      chance: next(),
      ...more,
    });
    s = more.s1 ?? s;
    h = more.h1 ?? h;
    return from + long;
  };
  let t = add('sleep', 0, STAYS[0][0] * SECONDS_AN_HOUR, WEIR_LIP);
  STAYS.forEach(([, line], i) => {
    const following = STAYS[i + 1];
    const until = (following ? following[0] : SLEEPS) * SECONDS_AN_HOUR;
    // Upstream or downstream along the line, never into the wall.
    const along = Math.atan2(line.dx, line.dz);
    // Time enough for the longest wade there is, from one gap to the far end of the next.
    while (until - t > 68) {
      t = add('stand', t, 4 + next() * 7, line);
      const steps = 2 + Math.floor(next() * 5);
      const way =
        s < 1.2
          ? 1
          : s > line.long - 1.2
            ? -1
            : next() < 0.68
              ? Math.sign(Math.cos(h - along)) || 1
              : next() < 0.5
                ? 1
                : -1;
      const s1 = line.stops
        ? gapBeyond(line.stops, s, next)
        : Math.min(line.long, Math.max(0, s + way * steps * HERON_STEP));
      // It looks a little out over the deeper water, to the north.
      const on = Math.sign(s1 - s) || way;
      const h1 = along + (on > 0 ? 0 : Math.PI) + on * (0.1 + 0.3 * next());
      t = add(
        'wade',
        t,
        1.2 + Math.max(1, Math.round(Math.abs(s1 - s) / HERON_STEP)) * 1.05,
        line,
        {
          s1,
          h1,
        }
      );
      t = add('stand', t, 1.6 + next() * 2.5, line);
      t = add('aim', t, 3.2 + next() * 3.4, line);
      const fish = next() < 0.6;
      t = add('strike', t, 1.25, line, { fish });
      if (fish) t = add('swallow', t, 3.6, line, { fish });
      else if (next() < 0.5) t = add('preen', t, 6 + next() * 4, line);
    }
    if (!following) {
      // Back to the place where midnight finds it.
      t = add('wade', t, 5, line, { s1: 2.2, h1: Math.PI / 2 });
      add('sleep', t, DAY_SECONDS - t, line);
      return;
    }
    while (until - t > 24) {
      t = add('stand', t, 5 + next() * 6, line);
      t = add('preen', t, 6 + next() * 3, line);
    }
    const last = until - t;
    t = add('stand', t, last, line);
    const onto = following[1];
    const s1 = onto === WEIR_LIP ? 2.2 : 1.1;
    const h1 = Math.atan2(onto.dx, onto.dz) + (onto === WEIR_LIP ? Math.PI + 0.25 : 0.25);
    t = add('fly', t, FLIGHT, line, { onto, s1, h1 });
  });
  return day;
}
let made: readonly HeronDoing[] | undefined,
  laid = 0;
/** The same day, but its headings go by the way the shallows are laid now. */
export function heronDay(): readonly HeronDoing[] {
  if (!made || laid !== BENCH_SHALLOWS.dz) {
    made = makeDay();
    laid = BENCH_SHALLOWS.dz;
  }
  return made;
}

const RAD = Math.PI / 180;
/** Body, the six lengths of the neck and the head, in degrees above level. */
const HOLD: Record<
  'tall' | 'rest' | 'hunch' | 'lean' | 'down' | 'gulp' | 'air' | 'back',
  readonly number[]
> = {
  // An S: out from the breast, up, a little back, then forward to the head.
  rest: [40, 66, 112, 124, 98, 62, 28, -4],
  tall: [46, 72, 92, 98, 92, 84, 62, 4],
  hunch: [56, 88, 142, 158, 128, 60, 8, -14],
  lean: [16, 40, 58, 46, 28, 14, 0, -22],
  down: [-1, 14, -12, -44, -58, -62, -62, -58],
  gulp: [44, 74, 88, 92, 92, 88, 82, 52],
  air: [2, -30, 16, 88, 166, 176, 44, -3],
  back: [40, 70, 120, 150, 176, 196, 214, 228],
};
function hold(pose: HeronPose, to: readonly number[], share: number): void {
  pose.body = blend(pose.body, to[0] * RAD, share);
  for (let i = 0; i < HERON_NECK; i++) pose.neck[i] = blend(pose.neck[i], to[i + 1] * RAD, share);
  pose.head = blend(pose.head, to[HERON_NECK + 1] * RAD, share);
}

export interface HeronNow {
  x: number;
  /** Height of its soles, or of the ground its frame stands for when it flies. */
  y: number;
  z: number;
  heading: number;
  roll: number;
  readonly pose: HeronPose;
  act: Act;
  /** Seconds into what it does, and the seconds that it lasts. */
  into: number;
  lasts: number;
  /** The water it stands in, and where its bill last went in how long ago; -1 for not lately. */
  water: number;
  struckX: number;
  struckZ: number;
  struckAge: number;
}
export const heronNow = (): HeronNow => ({
  x: 0,
  y: 0,
  z: 0,
  heading: 0,
  roll: 0,
  pose: heronPose(),
  act: 'stand',
  into: 0,
  lasts: 1,
  water: 0,
  struckX: 0,
  struckZ: 0,
  struckAge: -1,
});

/** The bill reaches the water this long after a strike begins. */
export const STRIKE_AT = 0.16;

/** Height of a flight over the lower of its two ends, and the wing beats. */
const CRUISE = 7.4,
  BEATS = 2.05;

function posture(doing: HeronDoing, into: number, pose: HeronPose): void {
  const lasts = doing.to - doing.from;
  pose.look = pose.aside = pose.crouch = pose.open = pose.trail = pose.beat = pose.hand = 0;
  pose.footL = 0.015;
  pose.footR = -0.03;
  pose.liftL = pose.liftR = 0;
  hold(pose, HOLD.rest, 1);
  switch (doing.act) {
    case 'stand': {
      // Now and then it draws itself up to look round.
      if (doing.chance > 0.45)
        hold(pose, HOLD.tall, 0.85 * swell(into, lasts, Math.min(1.3, lasts / 2)));
      const glance = Math.sin(into * 0.55 + doing.chance * 9);
      pose.look =
        0.75 *
        smooth(Math.abs(glance), 0.35, 0.8) *
        Math.sign(glance) *
        swell(into, lasts, Math.min(1, lasts / 2));
      break;
    }
    case 'wade':
      hold(pose, HOLD.lean, 0.3);
      break;
    case 'aim': {
      const k = smooth(into, 0, 2.2);
      hold(pose, HOLD.lean, k);
      pose.crouch = 0.035 * k;
      // The sway of a reed, and the last drawing back before the blow.
      pose.aside = 0.06 * Math.sin(into * 0.9) * k;
      hold(pose, HOLD.rest, 0.3 * smooth(into, lasts - 0.7, lasts));
      break;
    }
    case 'strike': {
      const down = smooth(into, 0, STRIKE_AT) * (1 - smooth(into, 0.42, 1.2));
      hold(pose, HOLD.lean, 1);
      pose.crouch = 0.035 - 0.005 * down;
      hold(pose, HOLD.down, down);
      hold(pose, HOLD.rest, 0.3 * (1 - smooth(into, 0, 0.06)));
      hold(pose, HOLD.rest, smooth(into, 0.75, 1.25) * 0.65);
      break;
    }
    case 'swallow': {
      hold(pose, HOLD.lean, 0.35 * (1 - smooth(into, 0, 0.8)));
      const up = swell(into, lasts, 0.7);
      hold(pose, HOLD.gulp, up);
      // Two or three jerks send the fish down.
      const jerk =
        Math.max(0, Math.sin(into * 7.5)) * smooth(into, 0.7, 1) * (1 - smooth(into, 2.2, 2.6));
      pose.head += 0.24 * jerk;
      pose.look = 0.3 * Math.sin(into * 3) * swell(into, 1.2, 0.3);
      break;
    }
    case 'preen': {
      const k = swell(into, lasts, 1.3);
      hold(pose, HOLD.hunch, k * 0.9);
      pose.aside = 1.15 * k * (doing.chance > 0.5 ? 1 : -1);
      pose.head -= k * (0.75 + 0.14 * Math.sin(into * 8.5));
      break;
    }
    case 'sleep': {
      // One sleep, though the day is cut in two at midnight.
      const k =
        (doing.from > 0 ? smooth(into, 0, 6) : 1) *
        (doing.to < DAY_SECONDS ? 1 - smooth(into, lasts - 6, lasts) : 1);
      hold(pose, HOLD.hunch, k);
      // On one leg, the other drawn up into the feathers.
      pose.liftR = 0.3 * k;
      pose.footR = 0.03;
      pose.neck[0] += 0.02 * Math.sin(into * 1.1);
      break;
    }
    case 'fly': {
      const off = smooth(into, 0, 1.5),
        down = smooth(into, lasts - 1.7, lasts - 0.1);
      const air = off * (1 - down);
      // It crouches, springs, and only then draws its neck in and lets its legs trail.
      const spring = swell(into, 0.9, 0.35);
      hold(
        pose,
        HOLD.lean,
        Math.max(smooth(into, 0, 0.5), smooth(into, lasts - 2.6, lasts - 1.6)) * (1 - down)
      );
      hold(pose, HOLD.air, smooth(into, 1.6, 3.6) * (1 - smooth(into, lasts - 3, lasts - 1.7)));
      pose.body = blend(pose.body, 0.62, swell(lasts - into, 2.6, 0.9));
      pose.crouch = 0.09 * spring + 0.07 * swell(lasts - into, 0.8, 0.35);
      pose.open = smooth(into, 0.25, 0.75) * (1 - smooth(into, lasts - 0.75, lasts - 0.1));
      pose.trail = smooth(into, 0.9, 2.6) * (1 - smooth(into, lasts - 2.4, lasts - 1));
      // Deep beats off the water, long easy ones over it, a glide before it lands.
      const hard = 1 - 0.32 * smooth(into, 1.5, 4) + 0.3 * smooth(into, lasts - 2.2, lasts - 1.4);
      const glide = swell(into - (lasts - 5.4), 3, 0.8);
      const turn = into * BEATS * Math.PI * 2;
      pose.beat = (0.12 + 0.62 * hard * Math.sin(turn)) * (1 - glide) + 0.16 * glide;
      pose.hand = 0.6 * hard * Math.sin(turn - 1.05) * (1 - glide) + 0.05 * glide;
      pose.footL = pose.footR = 0.02 * (1 - air) + 0.2 * swell(lasts - into, 1.6, 0.6);
      break;
    }
  }
}

/** The steps of a wade: how far the body has come, and where each sole is from under it. */
function wade(doing: HeronDoing, into: number, pose: HeronPose): number {
  const lasts = doing.to - doing.from,
    way = doing.s1 - doing.s0,
    count = Math.max(1, Math.round(Math.abs(way) / HERON_STEP));
  // One leg after the other; the last step brings the second foot up beside the first.
  const each = lasts / (count + 1);
  const at = Math.min(count + 0.999, into / each);
  const n = Math.floor(at),
    f = at - n;
  const long = Math.abs(way) / count;
  const planted = (k: number) => Math.min(count, Math.max(0, k)) * long;
  // Foot n % 2 swings now, from where it stood two steps ago.
  const swing = blend(planted(n - 1), planted(n + 1), smooth(f, 0.12, 0.82));
  const stand = planted(n);
  const lift = 0.15 * Math.sin(Math.PI * Math.min(1, Math.max(0, (f - 0.08) / 0.78))) ** 1.4;
  const gone = blend(planted(n - 0.5), planted(n + 0.5), smooth(f, 0.05, 0.95));
  const edge = (k: number) => (n === 0 ? k * smooth(f, 0, 0.5) : k);
  if (n % 2) {
    pose.footR = swing - gone;
    pose.footL = stand - gone;
    pose.liftR = edge(lift);
    pose.liftL = 0;
  } else {
    pose.footL = swing - gone;
    pose.footR = stand - gone;
    pose.liftL = edge(lift);
    pose.liftR = 0;
  }
  // From and to the feet of a bird that stands.
  const own = swell(into, lasts, Math.min(0.5, lasts / 3));
  pose.footL = blend(0.015, pose.footL, own);
  pose.footR = blend(-0.03, pose.footR, own);
  // The head goes forward ahead of the step and waits for the body.
  const nod = Math.sin(f * Math.PI * 2);
  pose.neck[1] -= 0.1 * nod;
  pose.neck[2] -= 0.1 * nod;
  pose.head += 0.05 * nod;
  return Math.sign(way) * gone;
}

const _before = heronPose();
const lerpPose = (a: HeronPose, b: HeronPose, t: number) => {
  for (const key of [
    'body',
    'head',
    'look',
    'aside',
    'crouch',
    'footL',
    'footR',
    'liftL',
    'liftR',
  ] as const)
    b[key] = blend(a[key], b[key], t);
  for (let i = 0; i < HERON_NECK; i++) b.neck[i] = blend(a.neck[i], b.neck[i], t);
};

/** Where the heron is and what it does at a second of the day. */
export function heronAt(seconds: number, out: HeronNow): HeronNow {
  const day = heronDay();
  const time = ((seconds % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS;
  const i = Math.max(0, doingAt(day, time));
  const doing = day[i],
    { line } = doing;
  const into = time - doing.from,
    lasts = doing.to - doing.from;
  const { pose } = out;
  posture(doing, into, pose);
  let s = doing.s0;
  if (doing.act === 'wade') s += wade(doing, into, pose);
  // Out of the posture before, which every act but these two leaves where it ended.
  const join =
    doing.act === 'strike' || doing.act === 'fly' ? 0 : doing.act === 'swallow' ? 0.35 : 0.8;
  if (i > 0 && into < join) {
    const last = day[i - 1];
    posture(last, last.to - last.from, _before);
    lerpPose(_before, pose, smooth(into, 0, join));
  }
  out.act = doing.act;
  out.into = into;
  out.lasts = lasts;
  out.roll = 0;
  pose.fish = doing.fish
    ? doing.act === 'strike'
      ? smooth(into, STRIKE_AT, STRIKE_AT + 0.05)
      : 1 - smooth(into, 1.9, 2.3)
    : 0;
  out.heading = turnTo(
    doing.h0,
    doing.h1,
    doing.act === 'wade' ? smooth(into, 0, Math.min(1.6, lasts)) : 0
  );
  out.x = line.x + line.dx * s;
  out.y = line.sole;
  out.z = line.z + line.dz * s;
  out.water = line.water;
  const blow = doing.act === 'strike' ? doing : day[i - 1];
  out.struckAge = blow?.act === 'strike' ? time - blow.from - STRIKE_AT : -1;
  if (out.struckAge >= 0) {
    const ahead = reach();
    out.struckX = blow.line.x + blow.line.dx * blow.s0 + Math.sin(blow.h0) * ahead;
    out.struckZ = blow.line.z + blow.line.dz * blow.s0 + Math.cos(blow.h0) * ahead;
  }
  if (doing.act === 'fly' && doing.onto) flight(doing, into, out);
  return out;
}
let reached = 0;
/** Metres ahead of its feet at which the bill goes in. */
function reach(): number {
  if (!reached) {
    const strike = heronDay().find(({ act }) => act === 'strike')!;
    posture(strike, STRIKE_AT + 0.02, _before);
    reached = heronBill(_before).ahead;
  }
  return reached;
}

/** For somebody who asked for less motion: it stands where it stood last. */
export function heronStill(seconds: number, out: HeronNow): HeronNow {
  const day = heronDay();
  const time = ((seconds % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS;
  let i = Math.max(0, doingAt(day, time));
  while (i > 0 && day[i].act !== 'stand' && day[i].act !== 'sleep') i--;
  return heronAt((day[i].from + day[i].to) / 2, out);
}

/** Up off the water, over both bridges in one long curve above the middle of the river, and down. */
function flight(doing: HeronDoing, into: number, out: HeronNow): void {
  const { line, onto } = doing;
  if (!onto) return;
  const lasts = doing.to - doing.from;
  const x0 = line.x + line.dx * doing.s0,
    z0 = line.z + line.dz * doing.s0,
    x1 = onto.x + onto.dx * doing.s1,
    z1 = onto.z + onto.dz * doing.s1;
  const place = (t: number): readonly [number, number, number] => {
    const u = Math.min(1, Math.max(0, (t - 0.55) / (lasts - 0.75)));
    const share = eased(u);
    const y0 = line.sole,
      y1 = onto.sole;
    const top = Math.max(y0, y1) + CRUISE;
    const rise = smooth(u, 0, 0.34),
      fall = smooth(u, 0.6, 1);
    const y = blend(blend(y0, top, rise), y1, fall);
    // Out over the middle of the river between.
    const out = Math.sin(Math.PI * share) ** 0.8;
    return [blend(x0, x1, share), y, blend(z0, z1, share) - 11 * out];
  };
  const [x, y, z] = place(into);
  const [ax, , az] = place(into - 0.12);
  const [bx, , bz] = place(into + 0.12);
  out.x = x;
  out.y = y;
  out.z = z;
  const moving = Math.hypot(bx - ax, bz - az);
  const course = Math.atan2(bx - ax, bz - az);
  const free = smooth(moving, 0.02, 0.4);
  out.heading = into < lasts / 2 ? turnTo(doing.h0, course, free) : turnTo(doing.h1, course, free);
  const [cx, , cz] = place(into - 0.9);
  const [dx, , dz] = place(into + 0.9);
  const swing = turnTo(0, Math.atan2(dx - x, dz - z) - Math.atan2(x - cx, z - cz), 1);
  out.roll = Math.max(-0.5, Math.min(0.5, swing * 1.6)) * free;
}
/** Share of the way flown: slow off the water and slow at the end. */
function eased(u: number): number {
  const e = 0.2,
    v = 1 / (1 - e);
  if (u < e) return (v * u * u) / (2 * e);
  if (u > 1 - e) return 1 - (v * (1 - u) * (1 - u)) / (2 * e);
  return v * (u - e / 2);
}
