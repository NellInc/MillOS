/**
 * The rooks and gulls behind the combine (art entry G2), where each one is at a
 * moment of the harvest. The combine's own place is a function of the hours it
 * has worked (`farmHarvest.ts`); so is theirs, and nothing is remembered. Field
 * metres, as `FarmHarvester` draws the combine. Plain numbers, no three.js.
 *
 * Each bird flies along with the machine, drops on to the straw it has just
 * laid, feeds there while it drives on, and goes up again to catch it.
 */
import {
  createHarvestSample,
  FIELD_CENTRE_Z,
  HALF_CROP,
  HARVEST_LANES,
  sampleFarmHarvest,
} from '../../simulation/farmHarvest';
import {
  AIR_FAR,
  AIR_STEP,
  chance,
  feedingPose,
  flyingPose,
  smoother,
  wander,
  wanderYaw,
  WINGBEAT,
  type BirdPose,
  type Point3,
} from './birdAir';

export type FieldKind = 'rook' | 'gull';
export const FIELD_FLOCK = { rook: 13, gull: 9 } as const satisfies Record<FieldKind, number>;

/** One second of play in the plant's hours, at its usual pace. */
const HOUR = 120;
/** One circuit of the field in those seconds, its way home first (`sampleFarmHarvest`). */
const CIRCUIT = 240;
const HOME = 30;
/** Hours 0 of the calendar stands this far into a circuit. */
const START = 1.25 * HOUR;

const UP = 3.2;
const DOWN = 3.7;
/** The combine's run up one lane: seconds, metres; and how early they make way for it. */
const LANE = 27;
const RUN_SECONDS = 21;
const RUN = 9.6;
const MAKES_WAY = 6.4;
const WANDERS = { rook: 0.55, gull: 0.4 } as const;
const SALT = { rook: 60, gull: 90 } as const;
/** Seconds from one landing to the next. */
const everyOf = (kind: FieldKind, i: number) =>
  (kind === 'rook' ? 21 : 15) + 5 * chance(i, SALT[kind]);

const combine = createHarvestSample();
const at = (seconds: number) => sampleFarmHarvest(seconds / HOUR, combine);

interface Visit {
  /** It is on the ground from, to. Seconds. */
  lands: number;
  leaves: number;
  x: number;
  z: number;
  yaw: number;
  /** There is fresh stubble to come down on. */
  real: boolean;
}
const newVisit = (): Visit => ({ lands: 0, leaves: 0, x: 0, z: 0, yaw: 0, real: false });

/** Bird `i`'s `n`th visit to the ground. */
export function visitOf(kind: FieldKind, i: number, n: number, out: Visit): Visit {
  const salt = SALT[kind];
  const every = everyOf(kind, i);
  const begins = n * every - every * chance(i, salt + 1);
  const air = kind === 'rook' ? 7.4 : 8.2;
  out.lands = begins + air + 1.6 * chance(i * 9 + n, salt + 2);
  out.leaves = begins + every;
  // Behind the combine on the lane it has just cut, or on one of the two before.
  const behind = 5.2 + 5 * chance(i * 9 + n, salt + 3);
  const then = out.lands - behind;
  const own = (((then - START) % CIRCUIT) + CIRCUIT) % CIRCUIT;
  const lane = Math.floor((own - HOME) / LANE);
  const back = Math.min(lane, Math.floor(chance(i * 9 + n, salt + 6) * 3.2 - 0.45));
  out.real = lane >= 0 && back >= -1;
  if (!out.real) return out;
  at(then);
  const side = chance(i * 9 + n, salt + 4) - 0.5;
  out.x = HARVEST_LANES[lane - Math.max(0, back)] + side * 2.4;
  const end = HALF_CROP - 0.7 - 1.5 * Math.abs(side);
  out.z = FIELD_CENTRE_Z + Math.min(end, Math.max(-end, combine.z - FIELD_CENTRE_Z));
  out.yaw = combine.yaw + (chance(i * 9 + n, salt + 5) - 0.5) * 1.6;
  // Gone before the next sowing comes up, and before the machine is back on the lane beside.
  const begun = then - own;
  out.leaves = Math.min(out.leaves, begun + CIRCUIT - 1);
  if (back <= 0) {
    const way = (lane + 1) % 2 ? -1 : 1;
    const run = (way * (out.z - FIELD_CENTRE_Z) + RUN) / (2 * RUN);
    out.leaves = Math.min(
      out.leaves,
      begun + HOME + (lane + 1) * LANE + run * RUN_SECONDS - MAKES_WAY
    );
  }
  out.real = out.leaves - out.lands > 3.5;
  return out;
}

/** Riding along above and behind the combine. */
function alongside(kind: FieldKind, i: number, t: number, out: Point3): Point3 {
  // Where it was a little ago: a flock does not turn on the spot when the machine does.
  at(t - 3.5);
  const x0 = combine.x,
    z0 = combine.z;
  at(t - 7);
  const s = chance(i, 71),
    q = chance(i, 72),
    v = chance(i, 73);
  const gull = kind === 'gull';
  const way = chance(i, 74) > (gull ? 0.3 : 0.75) ? -1 : 1;
  const pace = (gull ? 0.72 : 0.62) + 0.14 * q;
  const a = way * t * pace + s * Math.PI * 2;
  const r = (gull ? 5.2 : 6.6) + 3.4 * v + 0.9 * Math.sin(t * 0.37 + q * 20);
  out.x = (x0 + combine.x) / 2 + r * Math.cos(a) + 1.1 * Math.sin(t * 0.53 + s * 12);
  out.z = (z0 + combine.z) / 2 + r * 0.8 * Math.sin(a) + 1.1 * Math.cos(t * 0.47 + v * 12);
  out.y =
    (gull ? 4.4 : 5.6) + 2.6 * q + 0.9 * Math.sin(t * 0.9 + v * 17) + 0.5 * Math.sin(a * 2 + s * 7);
  return out;
}

const before = newVisit(),
  coming = newVisit();
const strays = { x: 0, z: 0 };

/** Where they come from and go to: the wood past the end of the field, and high over it. */
const HAUNT = { rook: { x: -72, y: 22, z: 38 }, gull: { x: 84, y: 30, z: 46 } } as const;

function placeOf(
  kind: FieldKind,
  i: number,
  t: number,
  here: number,
  ground: number,
  out: Point3
): void {
  alongside(kind, i, t, out);
  if (before.real) {
    const w = smoother((t - before.leaves) / UP);
    if (w < 1) {
      wander(i + SALT[kind], before.leaves - before.lands, strays, WANDERS[kind]);
      const gone = Math.max(0, t - before.leaves);
      const x = before.x + strays.x,
        y = ground + 2.1 * ((gone * gone) / (gone + 0.25)),
        z = before.z + strays.z;
      out.x = x + (out.x - x) * w;
      out.y = y + (out.y - y) * w;
      out.z = z + (out.z - z) * w;
    }
  }
  if (coming.real) {
    const left = coming.lands - t;
    const w = smoother(left / DOWN);
    if (w < 1) {
      const y = ground + 0.8 * Math.max(0, left);
      out.x = coming.x + (out.x - coming.x) * w;
      out.y = y + (out.y - y) * w;
      out.z = coming.z + (out.z - coming.z) * w;
    }
  }
  // Over the machine, never through it.
  at(t);
  const clear = 1 - smoother((Math.hypot(out.x - combine.x, out.z - combine.z) - 3.7) / 2.6);
  if (clear > 0) {
    const free =
      (before.real ? smoother((t - before.leaves) / 1.1) : 1) *
      (coming.real ? smoother((coming.lands - t) / 2) : 1);
    out.y += Math.max(0, ground + 4.3 - out.y) * clear * free;
  }
  if (here < 1) {
    const haunt = HAUNT[kind];
    const w = smoother(here);
    out.x = haunt.x + 9 * (chance(i, 81) - 0.5) + (out.x - haunt.x) * w;
    out.y = haunt.y + 5 * (chance(i, 82) - 0.5) + (out.y - haunt.y) * w;
    out.z = haunt.z + 9 * (chance(i, 83) - 0.5) + (out.z - haunt.z) * w;
  }
}

const probe = { x: 0, y: 0, z: 0 };
/** Which way it flies between two moments. */
function headingOver(kind: FieldKind, i: number, t: number, over: number, ground: number) {
  placeOf(kind, i, t, 1, ground, probe);
  const { x, z } = probe;
  placeOf(kind, i, t + over, 1, ground, probe);
  return Math.atan2(probe.x - x, probe.z - z);
}

const now = { x: 0, y: 0, z: 0 },
  soon = { x: 0, y: 0, z: 0 },
  later = { x: 0, y: 0, z: 0 };
const AHEAD = [
  [AIR_STEP, soon],
  [AIR_FAR, later],
] as const;

/** What the whole flock is about, as far as it is not the combine's doing. */
export interface FieldMood {
  /** How far the flock has come to the field, 0 away to 1, and how fast that changes in a second. */
  here: number;
  change: number;
  /** Somebody has walked in among them: 1 when all are up, and seconds since that began or ended. */
  fright: number;
  rising: boolean;
}
export const createFieldMood = (): FieldMood => ({ here: 1, change: 0, fright: 0, rising: false });
/** Seconds in which a fright puts them all up, and in which they dare to come down again. */
export const FRIGHT = { up: 3, down: 6 };
const HIGHER = 2.4;

function moodPlace(
  kind: FieldKind,
  i: number,
  t: number,
  here: number,
  fright: number,
  standing: boolean,
  ground: number,
  out: Point3
) {
  if (standing) {
    wander(i + SALT[kind], t - coming.lands, strays, WANDERS[kind]);
    out.x = coming.x + strays.x;
    out.y = ground;
    out.z = coming.z + strays.z;
  } else placeOf(kind, i, t, here, ground, out);
  if (fright <= 0) return;
  const w = smoother(fright);
  alongside(kind, i, t, probe);
  // Straight up first, then away with the others.
  const across = w * w;
  out.x += (probe.x - out.x) * across;
  out.y += (probe.y + HIGHER - out.y) * w;
  out.z += (probe.z - out.z) * across;
}

/**
 * The pose of bird `i` after the combine has worked `hours`. Birds arrive and
 * leave one after another. `wings` is a clock for the wingbeat alone: the
 * combine's stands still while it rains.
 */
export function fieldBirdPose(
  kind: FieldKind,
  i: number,
  hours: number,
  mood: Readonly<FieldMood>,
  ground: number,
  out: BirdPose,
  wings = hours * HOUR
): BirdPose {
  const t = hours * HOUR;
  const { here, change, fright, rising } = mood;
  const salt = SALT[kind];
  const every = everyOf(kind, i);
  const n = Math.floor(t / every + chance(i, salt + 1));
  visitOf(kind, i, n, coming);
  // It may have made way for the combine before its time was up.
  const up = coming.real && t >= coming.leaves ? 1 : 0;
  visitOf(kind, i, n - 1 + up, before);
  visitOf(kind, i, n + up, coming);
  const spread = chance(i, 80) * 0.5;
  const own = (h: number) => Math.min(1, Math.max(0, h * 1.5 - spread));
  const present = own(here);
  const grounded = coming.real && t >= coming.lands;
  if (grounded && present === 1 && !(change < 0) && fright <= 0)
    return feedingPose(
      out,
      i + salt,
      t - coming.lands,
      coming.x,
      ground,
      coming.z,
      coming.yaw,
      WANDERS[kind]
    );
  const standing = grounded && present === 1;
  let gone = grounded ? 9 : before.real ? t - before.leaves : 9;
  let left = grounded || !coming.real ? 9 : coming.lands - t;
  if (present < 1) {
    // Called away from its feeding, or come straight down to it, it goes by the flock's own clock.
    const turned = change !== 0 ? (1 - present) / (Math.abs(change) * 1.5) : 9;
    gone = grounded && change < 0 ? turned : 9;
    left = grounded && change > 0 ? turned : 9;
  }
  if (standing) {
    gone = rising ? fright * FRIGHT.up : 9;
    left = rising ? 9 : fright * FRIGHT.down;
  } else {
    gone = Math.max(gone, fright * FRIGHT.up);
    left = Math.max(left, fright * FRIGHT.down);
  }
  const speed = fright > 0 && fright < 1 ? (rising ? 1 / FRIGHT.up : -1 / FRIGHT.down) : 0;
  const scared = (after: number) => Math.min(1, Math.max(0, fright + speed * after));
  moodPlace(kind, i, t, present, fright, standing, ground, now);
  for (const [after, where] of AHEAD)
    moodPlace(
      kind,
      i,
      t + after,
      own(here + change * after),
      scared(after),
      standing,
      ground,
      where
    );
  const facing = standing
    ? wanderYaw(i + salt, t - coming.lands, coming.yaw, WANDERS[kind])
    : before.real
      ? wanderYaw(i + salt, before.leaves - before.lands, before.yaw, WANDERS[kind])
      : 0;
  const landing = standing ? facing : coming.yaw;
  return flyingPose(
    out,
    now,
    soon,
    later,
    WINGBEAT[kind],
    chance(i, 77),
    wings,
    Math.max(0.001, gone),
    Math.max(0.001, left),
    facing,
    landing,
    !standing && gone < 0.9 && before.real
      ? headingOver(kind, i, before.leaves, 1.3, ground)
      : facing,
    !standing && left < 0.9 && coming.real
      ? headingOver(kind, i, coming.lands - 1.4, 1.4, ground)
      : landing
  );
}
