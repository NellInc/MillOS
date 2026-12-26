/**
 * What the valley's year does to what grows and lies in it (E17), as plain
 * numbers: how far the leaves have turned, how many are left, how hard the frost
 * is this morning, how much snow lies.
 *
 * `position` runs 0 to 1 from the first of August (`valleySeason.ts`). From
 * mid-June (0.875) round to early September (0.09) every number is exactly at
 * rest, so late summer, where a mill without a charter stays, is the valley as
 * it always was.
 *
 * Pure: no store, no clock, no three.
 */

const clamp = (n: number) => Math.min(1, Math.max(0, n));
/** 0 up to `from`, 1 past `to`, and exactly so at both. */
export const ease = (n: number, from: number, to: number) => {
  const t = clamp((n - from) / (to - from));
  return t * t * (3 - 2 * t);
};
/** Up over the first two numbers, down over the last two. */
const spell = (n: number, a: number, b: number, c: number, d: number) =>
  ease(n, a, b) * (1 - ease(n, c, d));

/** The quiet stretch of the year: before the first and after the second nothing has a season. */
export const AT_REST = { until: 0.09, from: 0.875 } as const;

export interface SeasonLook {
  /** Whether anything below differs from late summer. */
  on: boolean;
  /** Hedges and the small stuff: 0 green, 1 turned. */
  turn: number;
  /** 0 in leaf, 1 bare or withered. */
  bare: number;
  /** New leaf, brighter and yellower: 1 in April, gone by June. */
  fresh: number;
  /** Blossom on hedge and fruit tree. */
  bloom: number;
  /** Fallen leaves on the ground. */
  litter: number;
  /** Daffodils on the verges, 0 to 1 of their height. */
  daffodils: number;
  /** Turf: each multiplies the summer green. */
  turf: [r: number, g: number, b: number];
  /** How far the turf has gone to straw. */
  straw: number;
  /** The gold fields on the hills: how far ploughed, and how far green with the next crop. */
  ploughed: number;
  young: number;
  /** Rime: hardest in the morning, and never quite gone on a winter's day. */
  frost: number;
  /** What is left of an old fall of snow, 0 to 0.5: it lies where it is held (`seasonShade.ts`), never all over. */
  snow: number;
}

export const createSeasonLook = (): SeasonLook => ({
  on: false,
  turn: 0,
  bare: 0,
  fresh: 0,
  bloom: 0,
  litter: 0,
  daffodils: 0,
  turf: [1, 1, 1],
  straw: 0,
  ploughed: 0,
  young: 0,
  frost: 0,
  snow: 0,
});

/** Turf at the height of each season, as a share of the summer green in each channel. */
const TURF = {
  autumn: [0.14, -0.05, -0.12],
  winter: [0, -0.07, -0.06],
  spring: [-0.02, 0.11, -0.08],
} as const;

/** 1 through a cold night to nine, half of it left under the low noon sun, back after dusk. */
export function rimeAt(hour: number): number {
  const h = Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 12;
  return 0.62 + 0.38 * (1 - ease(h, 8.5, 11.5) * (1 - ease(h, 16.5, 21)));
}

/** Fill `out` for a position in the year and an hour of the day. */
export function sampleSeasonLook(position: number, hour: number, out = createSeasonLook()) {
  const p = Number.isFinite(position) ? position - Math.floor(position) : 0;
  out.on = p > AT_REST.until && p < AT_REST.from;
  const second = p > 0.5;
  out.turn = second ? 0 : ease(p, 0.12, 0.22);
  out.bare = spell(p, 0.25, 0.35, 0.6, 0.7);
  out.fresh = second ? 1 - ease(p, 0.77, AT_REST.from) : 0;
  out.bloom = spell(p, 0.655, 0.69, 0.74, 0.79);
  out.litter = spell(p, 0.15, 0.24, 0.34, 0.43);
  out.daffodils = spell(p, 0.6, 0.65, 0.725, 0.78);
  const autumn = spell(p, 0.1, 0.21, 0.32, 0.4);
  const winter = spell(p, 0.32, 0.4, 0.57, 0.64);
  const spring = spell(p, 0.6, 0.69, 0.78, AT_REST.from);
  for (let i = 0; i < 3; i++)
    out.turf[i] = 1 + autumn * TURF.autumn[i] + winter * TURF.winter[i] + spring * TURF.spring[i];
  out.straw = 0.22 * autumn + 0.36 * winter;
  out.ploughed = ease(p, 0.18, 0.24) * (1 - ease(p, 0.8, AT_REST.from));
  out.young = spell(p, 0.33, 0.44, 0.8, AT_REST.from);
  out.frost = spell(p, 0.28, 0.37, 0.55, 0.64) * rimeAt(hour);
  out.snow = 0.5 * spell(p, 0.33, 0.38, 0.54, 0.61);
  return out;
}

/** One kind of tree at this point of the year. */
export interface TreeLook {
  /** 0 green, 1 every spray in its autumn colour. */
  turn: number;
  /** Share of the sprays still in leaf. */
  density: number;
  fresh: number;
  bloom: number;
}

/**
 * `late` is 0 for the first tree to turn and the first in leaf (birch) and 1 for
 * the last (oak), about three weeks behind.
 */
export function sampleTreeLook(position: number, late: number, blooms: number, out: TreeLook) {
  const p = Number.isFinite(position) ? position - Math.floor(position) : 0;
  const second = p > 0.5;
  out.turn = second ? 0 : ease(p, 0.09 + 0.09 * late, 0.22 + 0.08 * late);
  out.density = second
    ? ease(p, 0.605 + 0.035 * late, 0.69 + 0.035 * late)
    : 1 - ease(p, 0.2 + 0.08 * late, 0.305 + 0.045 * late);
  out.fresh = second ? 1 - ease(p, 0.77, AT_REST.from) : 0;
  out.bloom = blooms * spell(p, 0.655, 0.69, 0.74, 0.79);
  return out;
}
