/**
 * The sparrows of the square (art entry G9): six of them drink and bathe in the fountain,
 * go up together and dive into the town hall's hedge, and come back. Where each is follows
 * from `phase`, the seconds into their round, so a picture of an hour repeats. Everything
 * is in the fountain's own metres. Plain numbers, no three.js.
 */
import { chance, smoother, wrap } from '../birds/birdAir';
import { blend, smooth } from '../riverLife/dayPlan';

export const SPARROWS = 6;
export const COCKS = 3;

/** The basin of the fountain's model: the top of its coping, and its water. */
export const BASIN = { rim: 1.385, rimAt: 1.45, water: 1.258 } as const;
/** How deep a bathing sparrow stands: to its belly. */
const WADES = 0.036;
/** The hedge before the town hall, seen from the fountain, over the paving. */
export const HEDGE = { x: 5.5, z: 5.75, top: 0.98, inside: 0.55 } as const;

/** Seconds of a round. Eight of them pass in six hours of the clock, so noon is always the same. */
export const ROUND = 90;
/** Where in a round the clock's whole hours begin. */
const NOON = 34;
export const LEAVES = 70;
const FLIGHT = 3.3,
  STAGGER = 0.4;
export const HIDDEN = LEAVES + FLIGHT + STAGGER;
export const RETURNS = ROUND - FLIGHT - STAGGER;
export const roundAt = (seconds: number): { round: number; phase: number } => {
  const t = seconds + NOON;
  const round = Math.floor(t / ROUND);
  return { round, phase: t - round * ROUND };
};

export interface SparrowPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  /** Weights of `SPARROW_MORPHS`. */
  fly: number;
  up: number;
  down: number;
  half: number;
  dip: number;
  puff: number;
  turn: number;
  /** 1 on its feet. */
  stand: number;
  /** 0 to 1: how hard it throws the water about. */
  bathes: number;
  shown: boolean;
}
export const sparrowPose = (): SparrowPose => ({
  x: 0,
  y: 0,
  z: 0,
  yaw: 0,
  pitch: 0,
  roll: 0,
  fly: 0,
  up: 0,
  down: 0,
  half: 0,
  dip: 0,
  puff: 0,
  turn: 0,
  stand: 1,
  bathes: 0,
  shown: true,
});

const TAU = Math.PI * 2;
/**
 * Its place on the coping and the one in the water, clear of the four spouts at the quarters
 * and far enough in to be seen over the rim by somebody who stands beside it.
 */
const RIM = [-0.98, -0.64, -0.36, -1.2, -2.05, -0.8].map((a, i) => ({
  a,
  r: BASIN.rimAt - 0.03 * (i % 2),
}));
const BATH = [
  { a: -0.98, r: 0.87 },
  { a: -0.67, r: 0.74 },
  { a: -0.41, r: 0.88 },
  { a: -1.18, r: 0.71 },
  { a: -2.2, r: 0.84 },
  { a: -0.77, r: 0.97 },
] as const;
const when = { from: 0, long: 0 };
/** Three baths a round, everybody at about the same time, as sparrows do; one of them now and then sits one out. */
function bath(i: number, round: number, k: number): typeof when {
  const s = i * 7 + round * 41 + k * 13;
  const late = i === 1 || i === 4 ? 9 : 0;
  when.from = 4.5 + k * 22.5 + late * (k === 1 ? 1 : 0.3) + 3.5 * chance(s, 61);
  when.long = 8.5 + 3.5 * chance(s, 62);
  return when;
}
const HOP = 0.36;

const at = (spot: { readonly a: number; readonly r: number }, y: number, out: SparrowPose) => {
  out.x = Math.cos(spot.a) * spot.r;
  out.z = Math.sin(spot.a) * spot.r;
  out.y = y;
};
const clear = (out: SparrowPose) => {
  out.pitch = out.roll = out.fly = out.up = out.down = out.half = out.dip = out.puff = out.turn = 0;
  out.bathes = 0;
  out.stand = 1;
  out.shown = true;
};

/** The quick turns of a small bird's head and body: still, then elsewhere, with nothing between. */
function look(i: number, t: number, salt: number, every: number): number {
  const n = t / every + chance(i, salt);
  const k = Math.floor(n);
  const was = chance(k - 1 + i * 19, salt + 1),
    is = chance(k + i * 19, salt + 1);
  return blend(was, is, smoother(((n - k) * every) / 0.09));
}

/** On the coping: it looks about, wipes its bill, and after a bath sits fluffed up and shakes. */
function sit(i: number, round: number, t: number, wet: number, out: SparrowPose): void {
  at(RIM[i], BASIN.rim, out);
  const s = i + round * 11;
  const inward = Math.atan2(-out.x, -out.z);
  out.yaw = inward + (i % 3 === 2 ? 2.4 : 0) + 1.9 * (look(s, t, 70, 3.1) - 0.5);
  const side = look(s, t, 72, 0.9);
  out.turn = side > 0.62 ? 1 : side > 0.45 ? 0.3 : 0;
  const n = t / 5.3 + chance(s, 74);
  const into = (n - Math.floor(n)) * 5.3;
  if (chance(Math.floor(n) + s, 75) < 0.4 && wet < 0.2 && into < 1) {
    const reach = smooth(into, 0, 0.12) * (1 - smooth(into, 0.75, 0.95));
    out.dip = reach * (0.75 + 0.2 * Math.sin(into * 34));
    out.turn *= 1 - reach;
  }
  // Four seconds after it came out it has shaken twice and is thin again.
  out.puff = Math.max(wet, 0.12 * chance(s, 76));
  const shake = wet > 0.05 ? smooth(Math.sin(t * 2.6 + s), 0.55, 0.85) * wet : 0;
  out.roll = 0.24 * shake * Math.sin(t * 58);
  out.half = 0.35 * shake;
  out.bathes = 0.4 * shake;
  out.turn *= 1 - out.half;
}

/** In the water: breast down, wings thrown from side to side, up again with its bill high. */
function bathe(i: number, round: number, t: number, into: number, out: SparrowPose): void {
  at(BATH[i], BASIN.water - WADES, out);
  const s = i + round * 11;
  out.yaw = Math.atan2(-out.x, -out.z) + 1.2 + 4 * (look(s, t, 80, 4.2) - 0.5);
  const every = 1.7 + 0.5 * chance(i, 82);
  const n = into / every;
  const u = (n - Math.floor(n)) * every;
  const down = smooth(u, 0, 0.13) * (1 - smooth(u, every - 0.62, every - 0.46));
  const splash = down * (0.75 + 0.25 * Math.sin(u * 19));
  out.dip = 0.82 * down * (0.72 + 0.28 * Math.sin(u * 15 + i));
  out.half = splash * (0.62 + 0.38 * Math.sin(t * 76 + i * 2));
  out.roll = splash * 0.26 * Math.sin(t * 38 + i);
  out.y -= 0.012 * down;
  out.pitch = -0.12 * (1 - down);
  out.puff = 0.5 + 0.2 * down;
  out.bathes = splash;
  out.turn = down > 0.1 ? 0 : look(s, t, 84, 0.7) > 0.6 ? 0.8 : 0;
}

const rimPose = sparrowPose(),
  bathPose = sparrowPose();
/** By the fountain, `phase` before `LEAVES`. */
function visit(i: number, round: number, phase: number, out: SparrowPose): void {
  clear(out);
  let wet = 0;
  for (let k = 0; k < 3; k++) {
    const { from, long } = bath(i, round, k);
    const into = phase - from;
    if (into < 0) break;
    if (into > long) {
      wet = 1 - smooth(into - long, 2.5, 6);
      continue;
    }
    if (into > HOP && into < long - HOP) return bathe(i, round, phase, into - HOP, out);
    // Over the edge in one hop, wings half open.
    const u = into < long / 2 ? into / HOP : (long - into) / HOP;
    clear(rimPose);
    clear(bathPose);
    sit(i, round, into < long / 2 ? from : from + long, 0, rimPose);
    bathe(i, round, phase, into < long / 2 ? 0 : long - 2 * HOP, bathPose);
    out.x = blend(rimPose.x, bathPose.x, u);
    out.z = blend(rimPose.z, bathPose.z, u);
    out.y = blend(rimPose.y, bathPose.y, u) + 0.1 * 4 * u * (1 - u);
    const way =
      Math.atan2(bathPose.x - rimPose.x, bathPose.z - rimPose.z) + (into < long / 2 ? 0 : Math.PI);
    const air = 4 * u * (1 - u);
    out.yaw = rimPose.yaw + wrap(way - rimPose.yaw) * smooth(u, 0, 0.3);
    out.yaw += wrap(bathPose.yaw - out.yaw) * smooth(u, 0.7, 1);
    out.half = 0.9 * smooth(air, 0, 0.5) * (0.7 + 0.3 * Math.sin(phase * 80));
    out.pitch = 0.25 * air;
    out.puff = blend(rimPose.puff, bathPose.puff, u);
    out.roll = bathPose.roll * smooth(u, 0.85, 1);
    out.stand = air > 0.1 ? 0 : 1;
    return;
  }
  sit(i, round, phase, wet, out);
}

/** The way from the fountain to the hedge, by thirds: up, over the square, down. */
const SKY = [
  [1.9, 3, -0.2],
  [5.6, 3.7, 1.6],
  [6.4, 2.3, 4.4],
] as const;
type Three = [number, number, number];
const line = (p: readonly Readonly<Three>[], u: number, out: Three): void => {
  const n = p.length - 1;
  const k = Math.min(n - 1, Math.floor(u * n)),
    f = u * n - k;
  const a = p[Math.max(0, k - 1)],
    b = p[k],
    c = p[k + 1],
    d = p[Math.min(n, k + 2)];
  for (let m = 0; m < 3; m++)
    out[m] =
      b[m] +
      0.5 *
        f *
        (c[m] -
          a[m] +
          f * (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m] + f * (3 * (b[m] - c[m]) + d[m] - a[m])));
};
const knots: Three[] = [0, 1, 2, 3, 4].map(() => [0, 0, 0]);
const p0: Three = [0, 0, 0],
  p1: Three = [0, 0, 0];

/** `u` from 0 at the fountain to 1 in the hedge; coming back it runs from 1 to 0. */
function flight(
  i: number,
  round: number,
  u: number,
  back: boolean,
  ground: number,
  from: SparrowPose,
  out: SparrowPose
): void {
  const s = i * 5 + round * 23 + (back ? 700 : 0);
  knots[0][0] = from.x;
  knots[0][1] = from.y + 0.056;
  knots[0][2] = from.z;
  for (let k = 0; k < SKY.length; k++) {
    const [x, y, z] = SKY[k];
    // A loose bunch, an arm's length from one to the next.
    knots[k + 1][0] = x * (back ? 0.8 : 1) + 0.9 * (chance(s + k, 90) - 0.5);
    knots[k + 1][1] = ground + (y - (back && k === 1 ? 0.5 : 0)) + 0.8 * (chance(s + k, 91) - 0.5);
    knots[k + 1][2] = z + 1.1 * (chance(s + k, 92) - 0.5) - (back ? 0.9 : 0);
  }
  knots[4][0] = HEDGE.x + 2 * (chance(i, 93) - 0.5);
  knots[4][1] = ground + HEDGE.inside;
  knots[4][2] = HEDGE.z + 0.3 * (chance(i, 94) - 0.5);
  const step = back ? -0.02 : 0.02;
  line(knots, u, p0);
  line(knots, Math.min(1, Math.max(0, u + step)), p1);
  let [dx, dy, dz] = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
  if (Math.hypot(dx, dy, dz) < 1e-4) [dx, dy, dz] = [0, 0, 1];
  out.x = p0[0];
  out.y = p0[1];
  out.z = p0[2];
  out.yaw = Math.atan2(dx, dz);
  out.pitch = Math.max(-0.75, Math.min(0.85, Math.atan2(dy, Math.hypot(dx, dz)) * 0.8));
}

/**
 * Sparrow `i` in `round` at `phase`. `ground` is the paving in the fountain's metres (the
 * basin may be sunk). `from`, if somebody put them up early, is where each was then.
 */
export function sparrowAt(
  i: number,
  round: number,
  phase: number,
  ground: number,
  out: SparrowPose,
  from?: readonly SparrowPose[]
): void {
  if (phase < LEAVES) return visit(i, round, phase, out);
  clear(out);
  const late = STAGGER * chance(i + round * 3, 95);
  const back = phase >= RETURNS;
  if (!back && phase >= HIDDEN) {
    out.x = HEDGE.x;
    out.y = ground + HEDGE.inside;
    out.z = HEDGE.z;
    out.shown = false;
    return;
  }
  const gone = back ? ROUND - STAGGER + late - phase : phase - LEAVES - late;
  const start = back ? rimPose : (from?.[i] ?? rimPose);
  if (start === rimPose) visit(i, back ? round + 1 : round, back ? 0 : LEAVES, rimPose);
  if (gone <= 0) {
    Object.assign(out, start);
    out.bathes = 0;
    return;
  }
  const time = Math.min(1, gone / FLIGHT);
  // Off like a shot, and down into the leaves as fast; coming home it slows over the rim.
  const u = back ? time ** 1.25 : time * (0.72 + 0.28 * time) ** 0.5;
  flight(i, round, u, back, ground, start, out);
  const air = smooth(gone, 0, 0.12);
  out.fly = air;
  out.stand = air > 0.3 ? 0 : 1;
  // Until it is off its feet the drawing stands on them.
  out.y -= 0.056 * (1 - air);
  const first = start.yaw;
  out.yaw = first + wrap(out.yaw - first) * smooth(gone, 0.02, 0.22);
  // Beats in bursts, and shoots along with shut wings between them; hard work off the rim.
  const t = phase * TAU;
  const work = 1 - 0.75 * smooth(gone, 0.7, 1.1) * smooth(Math.sin(gone * 7.5 + i * 1.3), 0.1, 0.5);
  const beat = Math.sin(t * 13.5 + i * 2.1) * work * air;
  out.up = Math.max(0, beat);
  out.down = Math.max(0, -beat);
  out.half = 0;
  out.y +=
    0.05 * smooth(gone, 0.5, 1) * Math.sin(gone * 7.5 + i * 1.3) * (1 - smooth(time, 0.8, 1));
  out.roll = 0.35 * Math.sin(gone * 2.4 + i) * air * (1 - smooth(time, 0.85, 1));
  out.shown = time < 1;
}
