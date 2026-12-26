/**
 * How the garden plants carry themselves (finShops).
 *
 * Where a green ball stood there used to come the same round mound, with two or three
 * flowers the size of plates set round it at arm's length. Here each pot gets a habit of
 * its own: a cushion, an upright tuft, a ragged pair or something that hangs over the
 * rim; a basket's outer balls lie flat on its edge and trail; a climber is small tufts
 * up a cane. Flowers come in loose bunches, each on the nearest leaves.
 */
import { MARK_STRIDE, PLANT, placeChance, SPECIES, type PlantMarks } from './plantMarks';

type V3 = readonly [number, number, number];

/** What `takePlants` knows of one ball. */
export interface Ball {
  readonly at: V3;
  readonly half: V3;
  readonly colour: V3;
}

/** Half the width of the widest flower, as drawn: nine centimetres across. */
export const WIDEST_HEAD = 0.045;
/** From afar one head stands for a bunch: as much petal as all of its heads, up to this half width. */
const FAR_HEAD = 0.07;
/** Balls larger than this are clipped shrubs, and keep their round. */
const SHRUB = 0.3;
/** Balls that nearly touch grow in one pot. */
const SAME_POT = 0.1;

const tint = ([r, g, b]: V3, [i, j, k]: V3): V3 => [r * i, g * j, b * k];
const HABITS = [
  // A cushion of round leaves, wider than it is high.
  { species: SPECIES.geranium, tint: [1.35, 1.2, 0.85], wide: 1.14, high: 0.7 },
  // Narrow leaves standing up.
  { species: SPECIES.herb, tint: [1.2, 1.1, 1.25], wide: 0.74, high: 1.4 },
  // Two tufts, one taller, with a gap between.
  { species: SPECIES.rose, tint: [1.05, 1, 0.9], wide: 0.7, high: 1.02 },
  // Low, and over the rim.
  { species: SPECIES.rose, tint: [1.3, 1.22, 1.05], wide: 1.05, high: 0.62 },
] as const;

const flat = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const widest = ({ half }: Ball) => Math.max(...half);

/** The balls sorted into pots, each with the middle of its plants. */
function pots<T extends Ball>(balls: readonly T[]) {
  const left = new Set(balls);
  const out: { balls: T[]; middle: V3; across: number }[] = [];
  for (const first of balls) {
    if (!left.delete(first)) continue;
    const own = [first];
    for (let i = 0; i < own.length; i++)
      for (const other of left)
        if (
          Math.abs(other.at[1] - own[i].at[1]) < 0.3 &&
          flat(other.at, own[i].at) < (widest(other) + widest(own[i])) * 0.75 + SAME_POT
        ) {
          left.delete(other);
          own.push(other);
        }
    const middle = [0, 1, 2].map(
      (k) => own.reduce((sum, { at }) => sum + at[k], 0) / own.length
    ) as unknown as V3;
    out.push({ balls: own, middle, across: Math.max(...own.map((o) => flat(o.at, middle))) });
  }
  return out;
}

/** One pot's habit; pots side by side take turns. */
export const habitAt = ([x, , z]: V3) =>
  (Math.round(x / 1.1) + 2 * Math.round(z / 1.1) + (placeChance(x, z, 4) > 0.8 ? 1 : 0) + 400) % 4;

/** Two tufts going down from a rim, the lower one smaller: thirty centimetres at most. */
function strand(marks: PlantMarks, [x, y, z]: V3, out: V3, r: number, colour: V3) {
  const long = 0.11 + 0.09 * placeChance(x + y, z, 6);
  const [a, b] = [r * 0.52, r * 0.36];
  marks.add(PLANT.leaf, SPECIES.rose, [x, y - long * 0.45, z], [a, long * 0.62, a], colour);
  marks.add(
    PLANT.leaf,
    SPECIES.rose,
    [x + out[0] * 0.035 - out[2] * 0.03, y - long * 1.15, z + out[2] * 0.035 + out[0] * 0.03],
    [b, long * 0.5, b],
    tint(colour, [1.2, 1.15, 0.95])
  );
}

/** One ball on or near the ground. */
export function mound(marks: PlantMarks, { at, half, colour }: Ball, habit: number) {
  const { species, tint: own, wide, high } = HABITS[habit];
  const [x, y, z] = at,
    [a, b, c] = half;
  const green = tint(colour, own);
  // What it stands in stays where it was: a lower plant sits lower.
  const foot = y - b * 0.7;
  const k = placeChance(x, z, 8);
  if (habit === 2) {
    const turn = k * 6.28;
    for (const [side, size] of [
      [1, 1.12],
      [-1, 0.78],
    ])
      marks.add(
        PLANT.leaf,
        species,
        [
          x + Math.cos(turn) * side * a * 0.46,
          foot + b * high * size * 0.7,
          z + Math.sin(turn) * side * c * 0.46,
        ],
        [a * wide * size, b * high * size, c * wide * size],
        side > 0 ? green : tint(green, [1.18, 1.12, 0.95])
      );
    return;
  }
  marks.add(
    PLANT.leaf,
    species,
    [x, foot + b * high * 0.7, z],
    [a * wide, b * high, c * wide],
    green
  );
}

/** A ball up a cane: two long sprays, this side and that, and a tuft where they part. */
function tufts(marks: PlantMarks, { at: [x, y, z], half: [a, b, c], colour }: Ball) {
  for (let i = 0; i < 3; i++) {
    const k = placeChance(x + y * 1.3, z, i + 11);
    const long = i !== 1;
    const side = (i % 2 ? 1 : -1) * (0.2 + 0.45 * k) * (long ? 1 : 0.8);
    const size = (long ? 0.52 : 0.72) + 0.24 * placeChance(z, x + y, i + 14);
    marks.add(
      PLANT.leaf,
      SPECIES.rose,
      [x + side * a, y + (i - 1) * b * 0.9 + (k - 0.5) * b * 0.4, z + side * c * 0.8],
      [a * size, b * size * (long ? 1.9 : 0.75), c * size],
      tint(colour, i === 1 ? [1.25, 1.18, 0.92] : [1, 0.98 + 0.1 * k, 0.95])
    );
  }
}

/**
 * The plants of one finished plot. `petals` say to which side a window box looks.
 * Returns the balls that became sprays up a cane.
 */
export function plantMounds(
  marks: PlantMarks,
  balls: readonly Ball[],
  petals: readonly Ball[],
  asShrub: (ball: Ball) => void
): ReadonlySet<Ball> {
  const low: Ball[] = [],
    hung: Ball[] = [],
    canes = new Set<Ball>();
  for (const ball of balls) {
    const { at } = ball;
    if (widest(ball) > SHRUB) asShrub(ball);
    else if (balls.some((o) => Math.abs(o.at[1] - at[1]) > 0.3 && flat(o.at, at) < 0.3)) {
      tufts(marks, ball);
      canes.add(ball);
    } else (at[1] > 0.7 ? hung : low).push(ball);
  }
  for (const pot of pots(low)) {
    const own = habitAt(pot.middle);
    for (const ball of pot.balls) {
      // A long bed is several plants; a pot is one.
      const habit = pot.across > 0.6 ? habitAt(ball.at) : own;
      const lifted = ball.at[1] > 0.33;
      mound(marks, ball, habit === 3 && !lifted ? 0 : habit);
      if (habit !== 3 || !lifted) continue;
      const alone = pot.across < 0.05;
      const away = Math.atan2(ball.at[2] - pot.middle[2], ball.at[0] - pot.middle[0]);
      for (let i = 0; i < (alone ? 3 : 1); i++) {
        const a = alone ? placeChance(ball.at[0], ball.at[2]) * 6.28 + i * 2.1 : away;
        const out: V3 = [Math.cos(a), 0, Math.sin(a)];
        const [x, y, z] = ball.at;
        const r = Math.max(ball.half[0], ball.half[2]);
        strand(
          marks,
          [x + out[0] * r, y - ball.half[1] * 0.35, z + out[2] * r],
          out,
          r,
          tint(ball.colour, HABITS[3].tint)
        );
      }
    }
  }
  for (const pot of pots(hung)) {
    const [mx, , mz] = pot.middle;
    const xs = pot.balls.map(({ at }) => Math.abs(at[0] - mx)),
      zs = pot.balls.map(({ at }) => Math.abs(at[2] - mz));
    const wide = Math.max(...xs),
      deep = Math.max(...zs);
    // A window box is a row: it hangs to the side its flowers look to.
    const row = Math.max(wide, deep) > 2.2 * Math.min(wide, deep) + 0.12;
    const near = petals.filter(({ at }) => pot.balls.some((o) => flat(o.at, at) < 0.4));
    const lean = near.reduce((sum, { at }) => sum + (wide > deep ? at[2] - mz : at[0] - mx), 0);
    for (const ball of pot.balls) {
      const { at, half, colour } = ball;
      const [dx, dz] = [at[0] - mx, at[2] - mz];
      const from = Math.hypot(dx, dz);
      const face = lean < 0 ? -1 : 1;
      const out: V3 = row
        ? wide > deep
          ? [0, 0, face]
          : [face, 0, 0]
        : [dx / (from || 1), 0, dz / (from || 1)];
      const outer = row || from > 0.4 * pot.across + 0.02;
      if (!outer) {
        mound(marks, ball, habitAt(pot.middle) === 1 ? 1 : 0);
        continue;
      }
      const [a, b, c] = half;
      const green = tint(colour, HABITS[habitAt(at)].tint);
      marks.add(
        PLANT.leaf,
        HABITS[habitAt(at)].species,
        [at[0], at[1] - b * 0.12, at[2]],
        [a * 1.04, b * 0.66, c * 1.04],
        green
      );
      const r = Math.max(a, c);
      strand(
        marks,
        [at[0] + out[0] * r * 0.8, at[1] - b * 0.3, at[2] + out[2] * r * 0.8],
        out,
        r,
        green
      );
    }
  }
  return canes;
}

/** The mound a flower at `at` belongs to, as it stands now. */
function nearestMound({ values }: PlantMarks, at: V3) {
  let best = -1,
    least = 0.5;
  for (let m = 0; m < values.length; m += MARK_STRIDE) {
    if (values[m] !== PLANT.leaf) continue;
    const far =
      Math.hypot(values[m + 2] - at[0], values[m + 3] - at[1], values[m + 4] - at[2]) -
      Math.max(values[m + 5], values[m + 6], values[m + 7]);
    if (far < least) {
      least = far;
      best = m;
    }
  }
  return best;
}

/** A long spray up a cane, and not a tuft that stands in a pot. */
const isSpray = (values: readonly number[], m: number) =>
  values[m] === PLANT.leaf &&
  values[m + 1] === SPECIES.rose &&
  values[m + 6] > 1.6 * Math.max(values[m + 5], values[m + 7]);

/** The other sprays of the same cane that a flower at `at` may also open on: two at most. */
function spraysBy({ values }: PlantMarks, at: V3, but: number) {
  const near: [far: number, m: number][] = [];
  for (let m = 0; m < values.length; m += MARK_STRIDE) {
    if (m === but || !isSpray(values, m)) continue;
    const far = Math.hypot(values[m + 2] - at[0], values[m + 3] - at[1], values[m + 4] - at[2]);
    if (far < 0.42) near.push([far, m]);
  }
  return near
    .sort((a, b) => a[0] - b[0])
    .slice(0, 2)
    .map(([, m]) => m);
}

/**
 * How far along `look` the last leaf before `at` ends, or 0 where none stands there.
 * Leaves that begin further off than `near` are another plant's. Mounds overlap, and a
 * flower on the skin of one is often inside the next.
 */
function lastLeaf({ values }: PlantMarks, own: number, at: V3, look: V3, near: number) {
  let last = 0;
  for (let m = 0; m < values.length; m += MARK_STRIDE) {
    if (values[m] !== PLANT.leaf || m === own) continue;
    const tips = isSpray(values, m) ? 1.2 : 1.05;
    let along = 0,
      apart = -1,
      long = 0;
    for (let k = 0; k < 3; k++) {
      const half = values[m + 5 + k] * tips;
      const from = (at[k] - values[m + 2 + k]) / half,
        way = look[k] / half;
      along += from * way;
      apart += from * from;
      long += way * way;
    }
    const root = along * along - long * apart;
    if (root <= 0) continue;
    const out = (Math.sqrt(root) - along) / long;
    if (out > last && (-along - Math.sqrt(root)) / long < near) last = out;
  }
  return last;
}
/** What is buried deeper than this stays where it is. */
const DEEPEST = 0.3;

/** How wide a head of each kind grows: many small florets, a double flower, a daisy. */
const headOf = (species: number) =>
  species === SPECIES.truss ? 0.038 : species === SPECIES.daisy ? 0.031 : 0.034;

/**
 * A climber's flowers: a loose bunch by the petal ball, each on the last leaf before
 * whoever stands in front of the cane, and looking that way. On the skin of its own
 * spray it would lie on top like a coin on a shelf, or under the next spray.
 */
function caneFlowers(marks: PlantMarks, at: V3, ball: V3, m: number, petal: V3, species: number) {
  const { values } = marks;
  const chance = (k: number) => placeChance(at[0] + at[1] * 1.7, at[2], k);
  const [dx, dz] = [at[0] - ball[0], at[2] - ball[2]];
  const away = Math.hypot(dx, dz) || 1;
  const out: V3 = [dx / away, 0, dz / away];
  const spray: V3 = [values[m + 2], values[m + 3], values[m + 4]];
  const flower = (kind: number, aside: number, up: number, half: number, k: number) => {
    // Where the ball stood there may be a gap now: then on the spray beside it.
    for (const [on, wide] of [
      [at, 1],
      [spray, 0.5],
    ] as const) {
      const from: V3 = [
        on[0] - out[2] * aside * wide - out[0] * 0.12,
        on[1] + up * wide,
        on[2] + out[0] * aside * wide - out[2] * 0.12,
      ];
      const last = lastLeaf(marks, -1, from, out, 0.24);
      if (!last) continue;
      // Its petals stand proud: flat on a round leaf mound half of them would be in it.
      const reach = last + half * 0.45;
      const place: V3 = [from[0] + out[0] * reach, from[1], from[2] + out[2] * reach];
      if (marks.crowded(place, half * 1.25, kind)) return;
      const tone = kind === PLANT.far ? 1 : 0.82 + 0.34 * chance(k + 60);
      const turn = kind === PLANT.far ? 0 : 0.9 * (chance(k + 30) - 0.5);
      marks.add(
        kind,
        species,
        place,
        [half, half, half],
        [petal[0] * tone, petal[1] * tone, petal[2] * tone],
        [out[0] - out[2] * turn, 0.25 + 0.3 * chance(k + 20), out[2] + out[0] * turn]
      );
      return;
    }
  };
  flower(PLANT.far, 0, 0, FAR_HEAD, 0);
  for (let i = 0; i < 5; i++) {
    const a = (chance(3) + i * 0.382) * Math.PI * 2,
      r = 0.13 * Math.sqrt((i + 0.15) / 5);
    const half = headOf(species) * (0.78 + 0.4 * chance(i * 3 + 50));
    flower(PLANT.near, Math.cos(a) * r, Math.sin(a) * r * 1.3, half, i + 1);
  }
}

/**
 * Flowers where one petal ball was: a loose bunch looking the way the ball stood, lying
 * on the leaves, and one larger head in their place for the far view. False if there is
 * nothing for them to grow on.
 */
export function flowerBunch(
  marks: PlantMarks,
  at: V3,
  colour: V3,
  species: number,
  /** How many balls its mound was given: one with plenty has smaller bunches. */
  given: number,
  /** It stands on a stalk of its own, clear of the leaves. */
  stalked = false,
  /** The middle of the ball it stood on, if that is a spray up a cane now. */
  climbed?: V3
): boolean {
  const { values } = marks;
  const m = nearestMound(marks, at);
  if (m < 0 && !stalked) return false;
  const middle: V3 =
      m < 0 ? [at[0], at[1] - 1, at[2]] : [values[m + 2], values[m + 3], values[m + 4]],
    round: V3 = m < 0 ? [0.1, 0.1, 0.1] : [values[m + 5], values[m + 6], values[m + 7]];
  const chance = (k: number) => placeChance(at[0] + at[1] * 1.7, at[2], k);
  // As it stood, in the round's own measure, and looking up to the light.
  const to = [0, 1, 2].map((k) => (at[k] - middle[k]) / round[k]);
  const long = Math.hypot(...to) || 1;
  const front = [to[0] / long, Math.max(-0.1, to[1] / long) + 0.25, to[2] / long];
  // What the leaves really reach: the cards stand a little out of the round.
  const spray = m >= 0 && isSpray(values, m);
  // Narrow leaves end sooner towards the top than a round would.
  const SKIN = spray ? 1.25 : m >= 0 && values[m + 1] === SPECIES.herb ? 1 : 1.03;
  const seat = (n: readonly number[], out: number, half: number, on = m): [V3, V3] => {
    const l = Math.hypot(...n) || 1;
    const place = [0, 1, 2].map((k) => values[on + 2 + k] + (n[k] / l) * values[on + 5 + k] * out);
    const face = [0, 1, 2].map((k) => n[k] / l / values[on + 5 + k]);
    const f = Math.hypot(...face);
    let look: V3 = [face[0] / f, face[1] / f + 0.45, face[2] / f];
    // On an urn or in a basket one that looks up is seen edge on, as a coin on a shelf: near
    // the height of an eye it stands up on its stalk and looks out.
    const high = Math.min(1, Math.max(0, (place[1] - 0.6) / 1.1));
    const most = 1.2 - 0.9 * high;
    if (high && Math.atan2(look[1], Math.hypot(look[0], look[2])) > most) {
      const turn = Math.hypot(n[0], n[2]) > 0.05 ? Math.atan2(n[2], n[0]) : chance(90) * 6.28;
      const [c, s] = [Math.cos(most), Math.sin(most)];
      look = [Math.cos(turn) * c, s, Math.sin(turn) * c];
      place[1] += half * c * 0.9;
    }
    const g = 1 / Math.hypot(...look);
    const way: V3 = [look[0] * g, look[1] * g, look[2] * g];
    const buried = lastLeaf(marks, on, place as unknown as V3, way, 0.1);
    const step = buried < DEEPEST ? buried : 0;
    return [[place[0] + way[0] * step, place[1] + way[1] * step, place[2] + way[2] * step], look];
  };
  // Paint out of the tube is louder than any petal.
  const grey = (colour[0] + colour[1] + colour[2]) / 3;
  const petal = colour.map((c) => c * 0.86 + grey * 0.14) as unknown as V3;

  if (climbed && m >= 0 && Math.hypot(at[0] - climbed[0], at[2] - climbed[2]) > 0.02) {
    caneFlowers(marks, at, climbed, m, petal, species);
    return true;
  }
  if (stalked && (long - 1) * Math.min(...round) > 0.05) {
    // A truss round the top of its stalk, the lower florets looking out.
    marks.add(PLANT.far, species, at, [0.05, 0.05, 0.05], petal, [front[0], 1, front[2]]);
    for (let i = 0; i < 6; i++) {
      const a = (chance(5) + i * 0.382) * Math.PI * 2,
        drop = Math.floor(i / 2) * 0.042;
      const out: V3 = [Math.cos(a), 0.5 - 0.25 * Math.floor(i / 2), Math.sin(a)];
      const half = 0.027 + 0.006 * chance(i + 70);
      const tone = 0.85 + 0.3 * chance(i + 80);
      marks.add(
        PLANT.near,
        species,
        [at[0] + out[0] * 0.03, at[1] + 0.035 - drop, at[2] + out[2] * 0.03],
        [half, half, half],
        [petal[0] * tone, petal[1] * tone, petal[2] * tone],
        out
      );
    }
    return true;
  }

  const big = Math.max(...round) > 0.075;
  const heads = spray ? 5 : !big ? 3 : given < 2 ? 5 : given < 4 ? 4 : 3;
  // A climber's flowers run on to the sprays beside this one, looking the same way.
  const mounds = spray ? [m, ...spraysBy(marks, at, m)] : big && given < 2 ? [m, m] : [m];
  const far = Math.min(FAR_HEAD, headOf(species) * Math.sqrt(heads * mounds.length));
  const [stand, up] = seat(front, SKIN, far);
  marks.add(PLANT.far, species, stand, [far, far, far], petal, up);
  const across = Math.max(0.5, Math.min(1.1, 0.085 / Math.max(round[0], round[2])));
  for (const [j, on] of mounds.entries()) {
    const swing = spray ? 0.5 * j * (chance(20) - 0.5) : j * (2.1 + 1.6 * chance(20));
    const [c, s] = [Math.cos(swing), Math.sin(swing)];
    // One right on top has no round to swing: the second bunch goes over the shoulder.
    const over = j && !spray && Math.hypot(front[0], front[2]) < 0.4 ? 0.9 : 0;
    const mid = [
      front[0] * c - front[2] * s + over * Math.cos(swing),
      front[1] * (j ? 0.8 : 1),
      front[0] * s + front[2] * c + over * Math.sin(swing),
    ];
    for (let i = 0; i < heads - (spray ? j : j * 2); i++) {
      const a = (chance(3 + j) + i * 0.382) * Math.PI * 2,
        r = across * Math.sqrt((i + 0.15) / heads) * 1.25;
      const n = [
        mid[0] + Math.cos(a) * r,
        mid[1] + (chance(i + 30) - 0.5) * r,
        mid[2] + Math.sin(a) * r,
      ];
      const half = headOf(species) * (0.78 + 0.4 * chance(i * 3 + j + 50));
      const [place, face] = seat(n, SKIN + 0.1 * (chance(i + 40 + j) - 0.4), half, on);
      if (marks.crowded(place, half * 1.25, PLANT.near)) continue;
      const tone = 0.82 + 0.34 * chance(i + 60 + j);
      marks.add(
        PLANT.near,
        species,
        place,
        [half, half, half],
        [petal[0] * tone, petal[1] * tone, petal[2] * tone],
        face
      );
    }
  }
  return true;
}

/**
 * A hollyhock: open flowers all round a thin stalk, each smaller than the one below, then
 * green buds to the tip, and a few round leaves under the lowest flower.
 */
export function hollyhock(
  marks: PlantMarks,
  [x, foot, z]: V3,
  first: number,
  top: number,
  green: V3,
  petal: V3
) {
  const chance = (k: number) => placeChance(x, z, k);
  const turn = chance(1) * 6.28;
  const round = (i: number, up: number): V3 => [
    Math.cos(turn + i * 2.4),
    up,
    Math.sin(turn + i * 2.4),
  ];
  const last = top - 0.1;
  let y = Math.min(first, last - 0.2);
  for (let i = 0; y < last; i++) {
    const t = (y - first) / Math.max(0.1, last - first);
    const half = WIDEST_HEAD * (1 - 0.48 * Math.max(0, t)) * (0.88 + 0.12 * chance(i + 20));
    const out = round(i, 0.3);
    const reach = 0.006 + half * 0.55;
    const at: V3 = [x + out[0] * reach, y, z + out[2] * reach];
    const tone = 0.86 + 0.26 * chance(i + 40);
    marks.add(
      PLANT.near,
      SPECIES.double,
      at,
      [half, half, half],
      [petal[0] * tone, petal[1] * tone, petal[2] * tone],
      out
    );
    if (i % 3 === 0)
      marks.add(PLANT.far, SPECIES.double, at, [half * 1.3, half * 1.3, half * 1.3], petal, out);
    y += half * 1.1;
  }
  for (let k = 0; k < 5; k++) {
    const r = 0.019 - 0.002 * k;
    const out = round(k + 3, 0);
    marks.add(
      PLANT.leaf,
      SPECIES.box,
      [x + out[0] * 0.011, last + 0.01 + k * 0.024, z + out[2] * 0.011],
      [r, r * 1.2, r],
      tint(green, [1.25, 1.2, 1])
    );
  }
  for (let k = 0; k < 4; k++) {
    const under = first - 0.05 - 0.075 * k;
    if (under < foot + 0.02) break;
    const out = round(k + 0.5, 0);
    const r = 0.05 + 0.012 * k;
    marks.add(
      PLANT.leaf,
      SPECIES.geranium,
      [x + out[0] * r, under, z + out[2] * r],
      [r, r * 0.6, r],
      tint(green, [1.1, 1.08, 0.9])
    );
  }
}
