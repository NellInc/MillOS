import type { WorkerAppearance } from '../workerTypes';
import type { HairCut, MoodPose } from './faceLooks';
import { AXIS_Z, bell, mix, step, type HeadForm, type V3 } from './headForm';
import { turnOf, type HeadSkin } from './headSkin';
import { endPeople } from '../endPeople';

/**
 * Hair, brows and whiskers (C6). Each is a shell over the head's own skin with its
 * thickness worked out point by point. Past its edge the thickness goes below nothing,
 * so hair grows out of the skin instead of resting on it, and the edge breaks up in locks.
 *
 * Millimetres from the head joint, like the form it stands on. `uv` is the comb: 2 plus
 * the way along a lock, and across it in 43 mm, as the hair's finish reads it.
 */
export interface HairPart {
  position: number[];
  uv: number[];
  colour: number[];
  /** What is drawn for a talk, across a room, and across the yard. */
  near: number[];
  far: number[];
  tiny: number[];
  /** The skin vertex each vertex moves with, or -1. */
  skin: number[];
  /** Whiskers only: the three skin vertices each vertex lies between, and its share of each. */
  ties?: { from: number[]; share: number[] };
  /** How high a brow is raised with the mood of a moment, 0 to 1. */
  raise: number[];
  /** Vertices that lie on one another and are lit as one (endPeople). */
  welds?: number[][];
}

export const emptyPart = (): HairPart => ({
  position: [],
  uv: [],
  colour: [],
  near: [],
  far: [],
  tiny: [],
  skin: [],
  raise: [],
});

const TAU = Math.PI * 2;
/** Chance that is the same for everybody, everywhere: a smooth wander through `x`. */
const wander = (x: number, seed: number) =>
  0.5 * Math.sin(x * 1.7 + seed * 2.3) +
  0.3 * Math.sin(x * 3.1 + seed * 5.1) +
  0.2 * Math.sin(x * 5.3 + seed);

/** One round lock after another across `x`: 1 on its crest, 0 in the furrow beside it. */
const lock = (x: number) => {
  const t = x - Math.floor(x);
  return Math.pow(Math.sin(Math.PI * t), 0.62);
};

/** Where a cut has its edge, how thick it lies and which way it is combed. */
interface Cut {
  /** The height of the edge at an angle from the front (0) to the back (pi). */
  edge(a: number, side: number): number;
  /** Thickness over the skull at a point on it; `v` runs from the edge (0) to the crown (1). */
  thick(p: V3, a: number, v: number): number;
  /** Across the locks, in locks. */
  comb(p: V3, a: number, v: number): number;
  /** How deep the furrows are, 0 to 1. */
  depth: number;
  /** Hanging hair keeps its breadth below this height, so it falls clear of the neck. */
  hang?: number;
  /** How fast it comes in again below that, for each millimetre. */
  tuck?: number;
  /** Tight curls: a bump every so many millimetres. */
  curl?: number;
  /** Rows it takes over the forehead from the edge to its full thickness. */
  rise?: number;
}

/** The hairline of most heads: over the brow, round the ear, down to the nape. */
const line =
  (front: number, recess: number, burn: number, nape: number) =>
  (a: number): number => {
    const brow = front + recess * bell(a, 0.62, 0.3);
    const temple = mix(brow, burn, step(a, 0.84, 1.1));
    const ear = mix(temple, 124, step(a, 1.23, 1.35));
    // Close behind the ear, then in a curve to the middle of the nape.
    return mix(mix(ear, nape + 34, step(a, 1.7, 1.92)), nape, step(a, 1.86, 2.7));
  };

/** Tied hair: a fringe to one side, and a temple that comes down in one long curve. */
const tied = (nape: number) => (a: number, side: number) =>
  a > 1.22
    ? line(150, 0, 74, nape)(a)
    : mix(165 - 21 * step(a * side, 0.02, 0.8), 74, Math.pow(step(a, 0.52, 1.2), 1.15));

const CUT: Record<Exclude<HairCut, 'bare'>, Cut> = {
  crop: {
    edge: line(158, 8, 88, 2),
    thick: ([, y], a) =>
      mix(3.2, 8.4, step(y, 105, 175)) - 1.2 * step(a, 2, 2.6) * (1 - step(y, 20, 60)),
    comb: (p, a) => (a * 11) / Math.PI + 0.02 * p[1],
    depth: 0.18,
  },
  parted: {
    edge: line(160, 10, 84, 6),
    thick: ([x, y, z], a) => {
      const top = step(y, 128, 176);
      const heavy = 8 + 13 * step(x, 44, -8) + 6 * step(z, 30, 95) * step(x, 40, 0);
      const part = 7 * bell(x, 40, 5) * step(y, 140, 160) * step(z, -30, 10);
      return mix(5.4, heavy, top) - part - 1.4 * step(a, 2, 2.8) * (1 - step(y, 10, 60));
    },
    comb: ([x, y, z], a) => mix((a * 9) / Math.PI, 0.052 * z - 0.012 * x + 3, step(y, 128, 160)),
    depth: 0.5,
  },
  quiff: {
    edge: line(161, 9, 84, 6),
    thick: ([x, y, z], a) => {
      const top = step(y, 134, 180);
      const front = step(z, 5, 92) * step(Math.abs(x), 82, 36);
      return mix(4, 11 + 21 * front, top) - 1 * step(a, 2, 2.8);
    },
    comb: ([x, y], a) => mix((a * 9) / Math.PI, 0.062 * x + 4, step(y, 138, 168)),
    depth: 0.55,
  },
  swept: {
    edge: line(174, 14, 84, 5),
    thick: ([, y, z], a) =>
      mix(6.5, 10.5, step(y, 120, 178)) +
      5 * step(-z, 10, 80) * step(y, 10, 60) -
      2 * step(a, 2.2, 3) * (1 - step(y, 0, 34)),
    comb: ([x, y], a) => mix(0.052 * y, 0.058 * x + 5, step(y, 132, 170)) + 0.2 * Math.sin(a * 2),
    depth: 0.5,
  },
  tousled: {
    edge: (a) => line(147, 3, 78, 5)(a) - 6 * wander(a * 5, 3),
    thick: ([x, y, z], a) =>
      mix(9, 17, step(y, 105, 172)) +
      5 * wander(0.05 * x + 0.03 * z, 7) +
      3 * step(a, 1.9, 2.6) * (1 - step(y, 20, 80)),
    comb: ([x, y, z], a) => (a * 8) / Math.PI + 0.014 * y + 0.55 * wander(0.025 * z + 0.02 * x, 2),
    depth: 0.72,
  },
  curls: {
    edge: (a) => line(155, 6, 88, 2)(a) - 3 * wander(a * 7, 5),
    thick: ([, y], a) => mix(9, 20, step(y, 90, 170)) - 3 * step(a, 2.2, 3) * (1 - step(y, 10, 60)),
    comb: (_, a) => (a * 7) / Math.PI,
    depth: 0.1,
    curl: 25,
  },
  afro: {
    // The curls at the edge make it: no line drawn across the forehead.
    edge: (a) => line(160, 5, 92, 4)(a) - 7 * Math.abs(Math.sin(a * 5.2 + 0.6)),
    thick: ([, y], a) => mix(17, 33, step(y, 70, 165)) - 6 * step(a, 2, 3) * (1 - step(y, 0, 50)),
    rise: 8,
    comb: (_, a) => (a * 6) / Math.PI,
    depth: 0,
    curl: 31,
  },
  pixie: {
    // Short, over the ears, with a fringe swept to one side.
    edge: (a, side) =>
      mix(
        mix(160 - 26 * step(Math.abs(a * side + 0.4), 0.05, 0.9), 50, step(a, 0.8, 1.06)),
        22,
        step(a, 1.25, 2.9)
      ),
    thick: ([x, y, z], a) =>
      mix(11, 15, step(y, 118, 176)) +
      5 * step(x, -30, 50) * step(z, 20, 90) * step(y, 130, 165) +
      3 * bell(y, 92, 30) * step(a, 1, 1.4) -
      5 * step(a, 2.2, 2.9) * (1 - step(y, 0, 50)),
    comb: ([x, y, z], a) => mix((a * 8) / Math.PI, 0.05 * z - 0.03 * x + 3, step(y, 126, 160)),
    depth: 0.5,
    hang: 88,
    tuck: 0.0052,
  },
  bob: {
    // Swept across from a parting over the left eye.
    edge: (a, side) =>
      mix(174 - 30 * step(Math.abs(a * side - 0.36), 0.02, 0.95), 0, step(a, 0.82, 1.12)) -
      4 * step(a, 1.4, 2.6),
    thick: ([x, y], a) =>
      mix(15, 13, step(y, 120, 190)) +
      6 * bell(y, 34, 34) -
      5 * bell(x, 34, 5) * step(y, 160, 178) +
      2 * step(a, 1.2, 2),
    comb: ([x, y], a) => mix((a * 10) / Math.PI, 0.03 * x + (a * 6) / Math.PI, step(y, 150, 200)),
    depth: 0.4,
    hang: 92,
  },
  waves: {
    // Parted in the middle, so the forehead is a gable.
    edge: (a) =>
      mix(177 - 34 * step(a, 0.02, 0.8), -20, step(a, 0.84, 1.16)) - 10 * step(a, 1.4, 2.6),
    thick: ([, y], a) =>
      mix(14, 14, step(y, 120, 190)) +
      6.5 * Math.sin(y * 0.085 + a) * (1 - step(y, 120, 170)) +
      7 * bell(y, 10, 40),
    comb: ([x, y], a) =>
      mix((a * 8) / Math.PI + 0.28 * Math.sin(y * 0.085 + 1), 0.05 * x + 4, step(y, 150, 195)),
    depth: 0.6,
    hang: 96,
  },
  bun: {
    // Drawn back, but for a fringe that falls to one side.
    edge: (a, side) => tied(14)(a, side),
    thick: ([, y, z], a) =>
      mix(8, 11, step(y, 110, 180)) +
      5 * step(z, 0, 80) * step(y, 140, 176) +
      3 * step(-z, 0, 70) -
      1.5 * step(a, 2.3, 3) * (1 - step(y, 20, 60)),
    comb: ([x, y, z], a) => mix(0.06 * y + 0.02 * z, 0.06 * x + 5, step(y, 140, 176)) + 0.1 * a,
    depth: 0.42,
  },
  ponytail: {
    edge: (a, side) => tied(18)(a, side),
    thick: ([, y, z], a) =>
      mix(8, 11, step(y, 110, 180)) +
      4 * step(z, 0, 80) * step(y, 140, 176) +
      3 * step(-z, 0, 70) -
      1.5 * step(a, 2.3, 3) * (1 - step(y, 20, 60)),
    comb: ([x, y, z], a) => mix(0.06 * y + 0.02 * z, 0.06 * x + 5, step(y, 140, 176)) + 0.1 * a,
    depth: 0.42,
  },
};

const CENTRE_Y = 92;
const AROUND = 72;
const UP = 21;

/** What sits on the head and leaves room for less hair: millimetres from the axis. */
export interface HeadRoom {
  /** Hair stops here: the inside of a helmet or a cap. */
  top: number;
  side: number;
  back: number;
}

/** Hair pressed against a helmet stays on the head and does not sink into it.
 * ART endPeople: the plain `most` goes when it is on for good. */
const atRim = (most: number, scalp?: V3) =>
  scalp && endPeople('rim') ? Math.max(most, 1.6) : most;

/**
 * Which way the hair lies (endPeople): along lines that run out from a pole on the head,
 * `pole` degrees back from straight up. That is the whorl of short hair, the place where
 * long hair is tied, or the nape that hair is combed back to. With a `part` the lines leave
 * a stretch of the head instead of a point: how far it is to one side, and where it begins
 * and ends from front to back, as tangents of half the angle from the pole.
 */
interface Flow {
  pole: number;
  part?: readonly [side: number, front: number, back: number];
  /** How far the ends of its locks hang apart, mm. */
  tips: number;
}
const FLOW: Record<HairCut, Flow> = {
  bare: { pole: 22, tips: 3 },
  crop: { pole: 22, tips: 3 },
  parted: { pole: 14, part: [0.2, 0.6, -0.12], tips: 3.5 },
  quiff: { pole: 112, tips: 3 },
  swept: { pole: 120, tips: 3 },
  tousled: { pole: 20, tips: 7 },
  curls: { pole: 20, tips: 3 },
  afro: { pole: 20, tips: 2 },
  pixie: { pole: 14, part: [0.12, 0.42, -0.12], tips: 5 },
  bob: { pole: 14, part: [0.17, 0.66, -0.12], tips: 3 },
  waves: { pole: 14, part: [0, 0.7, -0.12], tips: 4 },
  bun: { pole: 25, tips: 3 },
  ponytail: { pole: 64, tips: 3 },
};
/** Across all the hair of a head, in the finish's 43 mm. */
const WIDTHS = 13;
/** The way along a lock starts here, so that the finish knows hair that has roots. */
const ROOTED = 12;

/**
 * The hair of the scalp as locks (endPeople). One smooth field says for every point which
 * lock it lies in, so relief, colour and shine all run the way the hair is combed.
 */
function grownHair(
  form: HeadForm,
  cut: HairCut,
  scalp: V3,
  room: HeadRoom | undefined,
  bearded: boolean
): HairPart {
  const around = 96,
    half = around / 2,
    last = UP - 1;
  const part = emptyPart();
  const { position, uv, colour, near, far, tiny } = part;
  const bare = cut === 'bare';
  const style = bare ? CUT.crop : CUT[cut];
  const flow = FLOW[cut];
  // Tied hair runs to wherever `bun` and `tailHair` have the knot.
  const pole =
    ((cut === 'bun' && room
      ? room.top < 200
        ? 107
        : room.back < 200
          ? 72
          : flow.pole
      : cut === 'ponytail' && room && room.back < 200
        ? 100
        : flow.pole) *
      Math.PI) /
    180;
  const [cosP, sinP] = [Math.cos(pole), Math.sin(pole)];
  const [aside, front, back] = flow.part ?? [0, 0, 0];
  /** The lock at a point, as an angle round the pole (-pi to pi, open at the back), and how far off the pole is. */
  const lie = (x: number, y: number, z: number): [turn: number, off: number] => {
    const l = Math.sqrt(x * x + (y - CENTRE_Y) ** 2 + (z - AXIS_Z) ** 2) || 1;
    const dy = (y - CENTRE_Y) / l,
      dz = (z - AXIS_Z) / l;
    const s = 1 / (1.02 + dy * cosP - dz * sinP);
    const w = (dy * sinP + dz * cosP) * s;
    const u = (x / l) * s - aside * step(w, back - 0.02, back + 0.2);
    if (!flow.part) return [Math.atan2(u, w), Math.hypot(u, w)];
    // Lines that leave a stretch at right angles and end up as spokes: a family of hyperbolas.
    const c = (front - back) / 2,
      m = w - (front + back) / 2;
    const [a, b] = [Math.hypot(m - c, u), Math.hypot(m + c, u)];
    const turn = Math.acos(Math.max(-1, Math.min(1, (b - a) / (2 * c))));
    return [u < 0 || Object.is(u, -0) ? -turn : turn, (a + b) / 2 - c];
  };
  /** Broad locks and what lies between them, 0 to 1. Whole turns, so it closes at the back. */
  const lockAt = (turn: number, off: number) => {
    const n =
      0.5 +
      0.27 * Math.sin(8 * turn + 1.1) +
      0.2 * Math.sin(13 * turn + 2.6 * off) +
      0.1 * Math.sin(19 * turn + 0.7);
    return mix(0.7, Math.min(1, Math.max(0, n)), step(off, 0.03, 0.2));
  };
  const depth: number[] = [];
  // One column more than there are places: the last lock and the first meet at the back.
  for (let i = 0; i <= around; i++) {
    const c = i > half ? i - 1 : i,
      t = c / around;
    const angle = TAU * t - 0.55 * Math.sin(TAU * t) * 0.35;
    const side = i > half ? -1 : 1;
    // Both columns at the back have one shape, or a crack would open between them.
    const hand = c === half ? 1 : side;
    const a = c === half ? Math.PI : angle > Math.PI ? TAU - angle : angle;
    const sin = (c === half || c === 0 ? 0 : Math.sin(a)) * side,
      cos = Math.cos(a);
    let edge =
      (bare ? line(150, 0, 92, 4)(a) : style.edge(a, hand)) -
      (bearded ? 24 * bell(a, 1.16, 0.13) : 0);
    // Locks end at heights of their own; round the ear there is no room for that.
    const e = form.radius(a, edge);
    const tip = lockAt(...lie(e * sin, edge, AXIS_Z + e * cos));
    edge += flow.tips * (1 - 0.75 * bell(a, 1.45, 0.35)) * 2 * (0.55 - tip);
    const start = Math.atan2(edge - 5 - CENTRE_Y, form.radius(a, edge - 5));
    const broad = style.hang ? form.radius(a, style.hang) : 0;
    const way: number[] = [],
      turns: number[] = [],
      deeps: number[] = [],
      tones: number[] = [];
    const p: V3 = [0, 0, 0];
    let gone = 0,
      px = 0,
      py = 0,
      pz = 0;
    for (let k = 0; k < UP; k++) {
      const v = k / last;
      const lean = mix(start, Math.PI / 2, v < 0.12 ? v * 0.75 : 0.09 + ((v - 0.12) / 0.88) * 0.91);
      const ce = Math.cos(lean),
        se = Math.sin(lean);
      let low = 20,
        high = 150;
      for (let n = 0; n < 9; n++) {
        const r = (low + high) / 2;
        const y = CENTRE_Y + r * se;
        let skull = form.radius(a, y);
        if (style.hang && y < style.hang)
          skull = mix(
            skull,
            Math.max(skull, broad * (1 - (style.tuck ?? 0.0009) * (style.hang - y))),
            step(a, 0.95, 1.45)
          );
        if (r * ce < skull) low = r;
        else high = r;
      }
      const r = (low + high) / 2;
      p[0] = r * ce * sin;
      p[1] = CENTRE_Y + r * se;
      p[2] = AXIS_Z + r * ce * cos;
      if (k) gone += Math.hypot(p[0] - px, p[1] - py, p[2] - pz);
      [px, py, pz] = p;
      const [turn, off] = lie(p[0], p[1], p[2]);
      const ridge = lockAt(turn, off);
      // The crown is one point for every column.
      const crown = 1 - step(v, 0.86, 1);
      let deep = style.thick(p, a * hand, v);
      deep *= 1 - style.depth * 0.5 * (1 - ridge) * crown;
      let shade = mix(0.76, 1.05, mix(0.75, ridge, crown));
      if (style.curl) {
        const w = style.curl,
          ring = p[1] / w,
          row = Math.floor(ring);
        const count = Math.max(5, Math.round((TAU * Math.max(24, r * ce)) / w));
        const round = (angle / TAU) * count + 0.5 * (row % 2) + 0.35 * Math.sin(row * 4.1);
        const cell = Math.floor(round);
        const own = 0.5 + 0.5 * Math.sin(cell * 12.9 + row * 78.2);
        const dx = round - cell - 0.5,
          dy = ring - row - 0.5;
        const dome = Math.sqrt(Math.max(0, 1 - 2.3 * (dx * dx + dy * dy)));
        deep += w * (0.56 * dome + 0.16 * own - 0.36);
        shade = mix(0.42, 1.1, dome) * mix(0.9, 1.05, own);
      }
      if (bare)
        deep =
          5.2 * (1 - step(p[1], 118 - 40 * step(a, 2, 3), 142 - 34 * step(a, 2, 3))) -
          8 * step(p[1], 100, 146);
      // Up from the skin: at once where it falls over the forehead, slowly at temple and nape.
      const come = step(k, 0.4, bare ? 4 : mix(style.rise ?? 3.4, 3.6, step(a, 0.9, 1.5)));
      const falls = step(deep, 8, 14);
      if (!bare && !style.curl) deep *= mix(mix(0.45, 0.85, falls), 1, step(v, 0.03, 0.3));
      deep = mix(-2.2, deep, come);
      if (room) {
        const most = mix(room.side, room.back, step(a, 1.7, 2.5)) - r * ce;
        deep = Math.min(deep, mix(deep, atRim(most, scalp), step(p[1], 74, 96)));
        if (p[1] > room.top) deep = Math.min(deep, -1);
      }
      const reach = r + deep;
      const y = CENTRE_Y + reach * se * (style.hang && se < 0 ? r / reach : 1);
      const flat = style.hang && se < 0 ? r * ce + deep : reach * ce;
      position.push(flat * sin, y, AXIS_Z + flat * cos);
      way.push(gone);
      turns.push(turn);
      deeps.push(deep);
      tones.push(shade * mix(0.86, 1, step(v, 0.02, 0.25)));
    }
    // From where it leaves the skin, and for the ring round a bald head from its upper edge too.
    let from = 0,
      to = 1e3,
      sunk = 0;
    for (let k = last; k > 0; k--)
      if (deeps[k] > 0 && deeps[k - 1] <= 0) {
        from = mix(way[k - 1], way[k], -deeps[k - 1] / (deeps[k] - deeps[k - 1]));
        sunk = k - 1;
      }
    // What lies under the skin of the head can stand out of the neck: it is drawn up to the edge.
    const base = position.length - UP * 3;
    for (let k = 0; k < sunk; k++) {
      way[k] = way[sunk];
      for (let n = 0; n < 3; n++) position[base + k * 3 + n] = position[base + sunk * 3 + n];
    }
    if (bare)
      for (let k = 1; k < UP; k++)
        if (deeps[k - 1] > 0 && deeps[k] <= 0 && to > 900)
          to = mix(way[k - 1], way[k], deeps[k - 1] / (deeps[k - 1] - deeps[k]));
    for (let k = 0; k < UP; k++) {
      // Round the ear the edge stands upright, and tips would stick out like quills.
      const inside = Math.min(way[k] - from, to - way[k]) * (1 + 1.4 * bell(a, 1.6, 0.4));
      uv.push(ROOTED + inside * 0.022, (turns[k] * WIDTHS) / TAU);
      // Cropped close at temple and nape, the skin is seen through it for a few millimetres.
      const thin = 0.34 * (1 - step(inside, 0, 11)) * (1 - step(deeps[k], 4, 8)) * step(a, 0.8, 1);
      colour.push(...(scalp.map((s) => mix(tones[k], 0.86 * s, thin)) as V3));
      depth.push(deeps[k]);
      part.skin.push(-1);
      part.raise.push(0);
    }
  }
  const quad = (list: number[], c: number, k: number, dc: number, dk: number) => {
    const on = c < half ? c : c + 1,
      to = c + dc <= half ? c + dc : (c + dc) % around === 0 ? 0 : c + dc + 1;
    const a = on * UP + k,
      b = to * UP + k,
      d = on * UP + Math.min(last, k + dk),
      e = to * UP + Math.min(last, k + dk);
    const seen = (i: number) => depth[i] > -1.6;
    if (seen(a) || seen(b) || seen(d)) list.push(a, b, d);
    if (k + dk < last && (seen(b) || seen(d) || seen(e))) list.push(b, e, d);
  };
  /** Well inside the helmet, whose rim is lower at the back than at the brow. */
  const stop = (c: number, k: number) =>
    room !== undefined &&
    position[((c < half ? c : c + 1) * UP + k) * 3 + 1] >
      room.top + (room.top < 200 ? 14 - 36 * step(Math.abs(c - half), 26, 12) : 14);
  for (const [list, dc, dk] of [
    [near, 1, 1],
    [far, 3, 2],
    [tiny, 8, 4],
  ] as const)
    for (let c = 0; c < around; c += dc)
      for (let k = 0; k < last; k += dk) if (!stop(c, k)) quad(list, c, k, dc, dk);
  part.welds = Array.from({ length: last }, (_, k) => [half * UP + k, (half + 1) * UP + k]);
  part.welds.push(Array.from({ length: around + 1 }, (_, i) => i * UP + last));
  if (cut === 'bun') {
    if (room && room.top < 200) bun(part, 62, -88);
    else if (room && room.back < 200) bun(part, 128, -100);
    else bun(part, 208, -44);
  }
  return part;
}

/** The hair of the scalp. `room` presses it flat under a hat and leaves the crown out. */
export function scalpHair(
  form: HeadForm,
  cut: HairCut,
  room?: HeadRoom,
  /** Sideburns run on into a beard. */
  bearded = false,
  /** The skin it grows from, as what the hair's dye leaves of it. */
  scalp?: V3
): HairPart {
  // ART endPeople: everything below in this function goes when endPeople is on for good.
  if (scalp && endPeople('hair')) return grownHair(form, cut, scalp, room, bearded);
  const around = AROUND;
  const part = emptyPart();
  const { position, uv, colour, near, far } = part;
  const bare = cut === 'bare';
  const style = bare ? CUT.crop : CUT[cut];
  const p: V3 = [0, 0, 0];
  const last = UP - 1;
  const depth: number[] = [];
  for (let c = 0; c < around; c++) {
    // Closer together at the face, where the edge turns.
    const t = c / around;
    const angle = TAU * t - 0.55 * Math.sin(TAU * t) * 0.35;
    const a = angle > Math.PI ? TAU - angle : angle,
      side = angle > Math.PI ? -1 : 1;
    const sin = Math.sin(a) * side,
      cos = Math.cos(a);
    const edge =
      (bare ? line(150, 0, 92, 4)(a) : style.edge(a, side)) -
      (bearded ? 24 * bell(a, 1.16, 0.13) : 0);
    const start = Math.atan2(edge - 5 - CENTRE_Y, form.radius(a, edge - 5));
    const broad = style.hang ? form.radius(a, style.hang) : 0;
    let before = 0;
    for (let k = 0; k < UP; k++) {
      const v = k / last;
      // Rows crowd at the edge, where the thickness changes fastest.
      const lean = mix(start, Math.PI / 2, v < 0.12 ? v * 0.75 : 0.09 + ((v - 0.12) / 0.88) * 0.91);
      const ce = Math.cos(lean),
        se = Math.sin(lean);
      let low = 20,
        high = 150;
      for (let n = 0; n < 9; n++) {
        const r = (low + high) / 2;
        const y = CENTRE_Y + r * se;
        let skull = form.radius(a, y);
        if (style.hang && y < style.hang)
          // Tucked against the cheek in front, clear of the neck behind.
          skull = mix(
            skull,
            Math.max(skull, broad * (1 - (style.tuck ?? 0.0009) * (style.hang - y))),
            step(a, 0.95, 1.45)
          );
        if (r * ce < skull) low = r;
        else high = r;
      }
      const r = (low + high) / 2;
      p[0] = r * ce * sin;
      p[1] = CENTRE_Y + r * se;
      p[2] = AXIS_Z + r * ce * cos;
      const comb = style.comb(p, a * side, v);
      const ridge = style.depth ? lock(comb * 2 + 0.3 * wander(comb, 1)) : 1;
      const fine = style.depth ? lock(comb * 5.3 + 0.4) : 1;
      let deep = style.thick(p, a * side, v);
      let shade = mix(0.62, 1.06, ridge) * mix(0.9, 1.04, fine);
      deep *= 1 - style.depth * 0.62 * (1 - ridge) - style.depth * 0.16 * (1 - fine);
      if (style.curl) {
        // Curls are domes set in staggered rings, each with its own height.
        const w = style.curl,
          ring = p[1] / w,
          row = Math.floor(ring);
        const count = Math.max(5, Math.round((TAU * Math.max(24, r * ce)) / w));
        const round = (angle / TAU) * count + 0.5 * (row % 2) + 0.35 * Math.sin(row * 4.1);
        const cell = Math.floor(round);
        const own = 0.5 + 0.5 * Math.sin(cell * 12.9 + row * 78.2);
        const dx = round - cell - 0.5,
          dy = ring - row - 0.5;
        const dome = Math.sqrt(Math.max(0, 1 - 2.3 * (dx * dx + dy * dy)));
        deep += w * (0.56 * dome + 0.16 * own - 0.36);
        shade = mix(0.42, 1.1, dome) * mix(0.9, 1.05, own);
      }
      if (bare)
        deep =
          5.2 * (1 - step(p[1], 118 - 40 * step(a, 2, 3), 142 - 34 * step(a, 2, 3))) -
          8 * step(p[1], 100, 146);
      // In at the edge: a lock reaches a little further than the furrow beside it.
      const come = step(
        k + 0.7 * ridge,
        0.5,
        bare ? 4 : mix(style.rise ?? 3.6, 3.6, step(a, 0.9, 1.5))
      );
      deep = mix(-2.2, deep, come);
      if (room) {
        const most = mix(room.side, room.back, step(a, 1.7, 2.5)) - r * ce;
        deep = Math.min(deep, mix(deep, atRim(most, scalp), step(p[1], 74, 96)));
        if (p[1] > room.top) deep = Math.min(deep, -1);
      }
      depth.push(deep);
      const reach = r + deep;
      // Over the crown the shell rises straight; at the sides it stands off level.
      const y = CENTRE_Y + reach * se * (style.hang && se < 0 ? r / reach : 1);
      const flat = style.hang && se < 0 ? r * ce + deep : reach * ce;
      position.push(flat * sin, y, AXIS_Z + flat * cos);
      before = k ? before + Math.PI * 0.5 * r * (1 / last) * 0.022 : 0;
      uv.push(2 + before, comb * 0.36);
      const tone = shade * mix(0.72, 1, step(v, 0.02, 0.3));
      colour.push(tone, tone, tone);
      part.skin.push(-1);
      part.raise.push(0);
    }
  }
  const quad = (list: number[], c: number, k: number, dc: number, dk: number) => {
    const at = (cc: number, kk: number) => (cc % around) * UP + kk;
    const a = at(c, k),
      b = at(c + dc, k),
      d = at(c, Math.min(last, k + dk)),
      e = at(c + dc, Math.min(last, k + dk));
    // What lies wholly under the skin is not drawn.
    const seen = (i: number) => depth[i] > -1.6;
    if (seen(a) || seen(b) || seen(d)) list.push(a, b, d);
    if (k + dk < last && (seen(b) || seen(d) || seen(e))) list.push(b, e, d);
  };
  // At the temple a row lies far higher than at the back, where hair ended short of the rim.
  const rim = !!scalp && endPeople('rim');
  const stop = (c: number, k: number) =>
    room !== undefined && position[((rim ? c : around / 4) * UP + k) * 3 + 1] > room.top + 14;
  for (let c = 0; c < around; c++)
    for (let k = 0; k < last; k++) if (!stop(c, k)) quad(near, c, k, 1, 1);
  for (let c = 0; c < around; c += 2)
    for (let k = 0; k < last; k += 2) if (!stop(c, k)) quad(far, c, k, 2, 2);
  for (let c = 0; c < around; c += 6)
    for (let k = 0; k < last; k += 4) if (!stop(c, k)) quad(part.tiny, c, k, 6, 4);
  if (cut === 'bun') {
    // Low at the nape under a helmet, behind the head under a cap, else high on the crown.
    if (room && room.top < 200) bun(part, 62, -88);
    else if (room && room.back < 200) bun(part, 128, -100);
    else bun(part, 208, -44);
  }
  return part;
}

/** A loose lock before each ear, where hair that is tied up never quite stays. */
export function looseLocks(form: HeadForm): HairPart {
  const part = emptyPart();
  const spine: readonly V3[] = [
    // height, depth, half width
    [128, 42, 17],
    [108, 48, 18],
    [88, 51, 17],
    [68, 53, 14],
    [48, 52, 10.5],
    [31, 48, 6],
    [18, 43, 0.4],
  ];
  const around = 6;
  for (const side of [1, -1]) {
    const start = part.position.length / 3;
    spine.forEach(([y0, z0, half], k) => {
      // No two sides alike.
      const y = side > 0 ? y0 : mix(128, y0, 0.86),
        z = z0 + (side > 0 ? 0 : 2);
      const x = form.sideX(y, z) + 2 + 5 * Math.sin((Math.PI * k) / 6);
      for (let c = 0; c < around; c++) {
        const t = (TAU * c) / around;
        part.position.push(side * (x + 4.4 * Math.sin(t)), y, z + half * Math.cos(t));
        part.uv.push(2 + k * 0.35, 0.16 * Math.cos(t));
        const tone = mix(0.66, 1.04, 0.5 + 0.5 * Math.sin(t)) * mix(0.86, 1, k / 6);
        part.colour.push(tone, tone, tone);
        part.skin.push(-1);
        part.raise.push(0);
      }
    });
    const join = (list: number[], k: number, dk: number, dc: number) => {
      for (let c = 0; c < around; c += dc) {
        const a = start + k * around + c,
          b = start + k * around + ((c + dc) % around),
          d = a + dk * around,
          e = b + dk * around;
        if (side > 0) list.push(a, b, d, b, e, d);
        else list.push(a, d, b, b, d, e);
      }
    };
    for (let k = 0; k < 6; k++) join(part.near, k, 1, 1);
    for (let k = 0; k < 6; k += 2) join(part.far, k, 2, 2);
  }
  return part;
}

/** A coil at the back of the head, wound from two strands. */
function bun(part: HairPart, y0: number, z0: number) {
  const start = part.position.length / 3;
  const around = 20,
    rings = 9;
  const ax = 0.1;
  for (let k = 0; k < rings; k++) {
    const v = (Math.PI * k) / (rings - 1);
    for (let c = 0; c < around; c++) {
      const t = (TAU * c) / around;
      const wind = lock((t / TAU) * 5 + k * 0.33);
      const r = 33 * (0.88 + 0.16 * wind);
      const x = r * Math.sin(v) * Math.cos(t),
        u = r * Math.sin(v) * Math.sin(t),
        w = -r * 0.78 * Math.cos(v);
      part.position.push(x, y0 + u * Math.cos(ax) - w * 0.42, z0 - w * 0.9 - u * 0.3);
      part.uv.push(2 + t * 0.4, k * 0.4 + c * 0.12);
      const tone = mix(0.58, 1.04, wind);
      part.colour.push(tone, tone, tone);
      part.skin.push(-1);
      part.raise.push(0);
    }
  }
  const quad = (list: number[], c: number, k: number, dc: number, dk: number) => {
    const at = (cc: number, kk: number) => start + kk * around + (cc % around);
    list.push(
      at(c, k),
      at(c, k + dk),
      at(c + dc, k),
      at(c + dc, k),
      at(c, k + dk),
      at(c + dc, k + dk)
    );
  };
  for (let k = 0; k < rings - 1; k++) for (let c = 0; c < around; c++) quad(part.near, c, k, 1, 1);
  for (let k = 0; k < rings - 1; k += 2)
    for (let c = 0; c < around; c += 2) quad(part.far, c, k, 2, 2);
  for (let k = 0; k < rings - 1; k += 4)
    for (let c = 0; c < around; c += 5) quad(part.tiny, c, k, 5, 4);
}

/** The tail itself, tied high at the back, or low where a helmet's rim passes over it. */
export function tailHair(low = false): HairPart & { flex: number[] } {
  const part = { ...emptyPart(), flex: [] as number[] };
  const down = low ? 62 : 0,
    out0 = low ? 14 : 0;
  const spine: readonly (readonly [number, number, number, number])[] = [
    // height, depth, half width, half depth
    [138, -84, 10, 10],
    [140, -98, 13, 12],
    [134, -114, 19, 17],
    [116, -128, 25, 21],
    [90, -136, 28, 22],
    [60, -137, 27, 20],
    [30, -133, 23, 17],
    [4, -127, 16, 12],
    [-14, -122, 7, 6],
    [-22, -120, 0.6, 0.6],
  ];
  const around = 18;
  spine.forEach(([y, z, w, d], k) => {
    const v = k / (spine.length - 1);
    for (let c = 0; c < around; c++) {
      const t = (TAU * c) / around;
      const comb = (t / TAU) * 6 + 0.35 * Math.sin(v * 5);
      const ridge = lock(comb);
      const g = 0.8 + 0.24 * ridge;
      const next = spine[Math.min(spine.length - 1, k + 1)],
        prior = spine[Math.max(0, k - 1)];
      const dy = next[0] - prior[0],
        dz = next[1] - prior[1],
        l = Math.sqrt(dy * dy + dz * dz) || 1;
      const out = d * Math.sin(t) * g;
      part.position.push(
        w * Math.cos(t) * g + 3 * Math.sin(v * 4),
        y - down - (dz / l) * out,
        z + out0 + (dy / l) * out
      );
      part.uv.push(2 + v * 1.6, comb * 0.4);
      const tone = mix(0.56, 1.05, ridge) * mix(0.75, 1, step(v, 0, 0.25));
      part.colour.push(tone, tone, tone);
      part.flex.push(step(v, 0.1, 1));
      part.skin.push(-1);
      part.raise.push(0);
    }
  });
  const quad = (list: number[], c: number, k: number, dc: number) => {
    const a = k * around + c,
      b = k * around + ((c + dc) % around);
    list.push(a, b, a + around, b, b + around, a + around);
  };
  for (let k = 0; k < spine.length - 1; k++) {
    for (let c = 0; c < around; c++) quad(part.near, c, k, 1);
    for (let c = 0; c < around; c += 3) quad(part.far, c, k, 3);
  }
  return part;
}

/** Two brows, thick at the nose and drawn out to the temple, on the skin of the ridge. */
export function brows(form: HeadForm, mood: MoodPose, heavy: number): HairPart {
  const part = emptyPart();
  const man = form.body === 'masculine';
  const spans = 11,
    rows = 4;
  for (const side of [1, -1]) {
    const start = part.position.length / 3;
    for (let j = 0; j <= spans; j++) {
      const t = j / spans;
      const s = form.marks.eyeX - 19.5 + 40 * t + (man ? 0 : 1.5);
      const arch = Math.sin(Math.PI * Math.pow(t, 1.25));
      const y =
        form.marks.eye +
        (man ? 16.4 : 17.6) +
        (man ? 3.4 : 4.4) * arch -
        4.6 * t * t +
        mood.brow +
        mood.inner * (1 - step(t, 0.1, 0.62)) +
        (side > 0 ? mood.cock : 0) * step(t, 0.05, 0.6);
      const half =
        (man ? 3.7 : 2.5) *
        (1 + 0.32 * heavy) *
        (1 - 0.86 * Math.pow(t, 2.2)) *
        (0.62 + 0.38 * step(t, 0, 0.16));
      const swell = (man ? 2.6 : 1.5) * (1 + 0.4 * heavy) * (1 - 0.72 * t);
      for (let r = 0; r < rows; r++) {
        const q = r / (rows - 1);
        const rough = 0.7 * Math.sin(j * 2.9 + r * 4) * (r === 0 || r === rows - 1 ? 1 : 0);
        const yy = y + (q * 2 - 1) * half + rough * half * 0.22;
        const z = form.frontZ(side * s, yy);
        const lift = r === 0 || r === rows - 1 || j === 0 || j === spans ? -0.5 : swell;
        part.position.push(side * s, yy, z + lift);
        part.uv.push(2 + t * 0.7, q * 0.3);
        // Fine brows let the skin show between the hairs: darker than the hair, never brighter.
        const tone =
          (man ? 1 : 0.78) * (r === 0 ? 0.78 : 1) * (0.86 + 0.2 * Math.abs(Math.sin(j * 1.9 + r)));
        part.colour.push(tone, tone, tone);
        part.skin.push(-1);
        part.raise.push(0.65 + 0.35 * t);
      }
    }
    const quad = (list: number[], j: number, r: number, dj: number, dr: number) => {
      const a = start + j * rows + r,
        b = start + (j + dj) * rows + r,
        c = a + dr,
        d = b + dr;
      if (side > 0) list.push(a, b, c, b, d, c);
      else list.push(a, c, b, b, c, d);
    };
    for (let j = 0; j < spans; j++) for (let r = 0; r < rows - 1; r++) quad(part.near, j, r, 1, 1);
    for (let j = 0; j < 10; j += 2) for (let r = 0; r < rows - 1; r++) quad(part.far, j, r, 2, 1);
    for (let r = 0; r < rows - 1; r++) quad(part.far, 10, r, 1, 1);
    for (const [j, dj] of [
      [0, 5],
      [5, 6],
    ]) {
      quad(part.tiny, j, 0, dj, 1);
      quad(part.tiny, j, 1, dj, 2);
    }
  }
  return part;
}

/** Moustache and beard, raised from the very vertices of the skin, so they go where it goes. */
export function whiskers(
  form: HeadForm,
  skin: HeadSkin,
  grid: { rows: number; columns: number },
  moustache: WorkerAppearance['moustache'],
  beard: WorkerAppearance['beard'],
  /** The hair's colour against the skin's. */
  root: V3 = [1, 1, 1]
): HairPart {
  const part = emptyPart();
  if (form.body !== 'masculine' || (!beard && (!moustache || moustache === 'clean'))) return part;
  const from = skin.geometry.getAttribute('position').array,
    turn = skin.geometry.getAttribute('normal').array,
    paint = skin.geometry.getAttribute('color').array;
  const { marks, mouthHalf } = form;
  const count = grid.rows * grid.columns;
  const size = beard === 'full' ? 1 : beard === 'short' ? 0.36 : 0.7;
  // A thin line of a moustache would be lost over a beard: there it grows down into it.
  const thin = moustache === 'neat' && !beard;
  const reach = mouthHalf + (moustache === 'swept' ? 12 : thin ? 4 : beard ? 9 : 7);
  // Along the jaw from the moustache, then up before the ear.
  const cheekAt = (s: number) => mix(marks.mouth + 1, 108, Math.pow(step(s, 24, 88), 1.8));
  /** Hair over skin by the distance in from its edge, millimetres. */
  const grown = (inside: number, full: number) =>
    0.35 + Math.max(0.2, full) * (1 - Math.exp((-0.7 * Math.max(0, inside)) / Math.max(1, full)));

  // Points: the skin's own first, then those set between them. For each, how far in from
  // the edge it lies (less than nothing outside), the hair over it, and how that is combed.
  const at: number[] = [],
    up: number[] = [],
    own: number[] = [],
    from3: number[] = [],
    share3: number[] = [],
    inside: number[] = [],
    deep: number[] = [],
    tone: number[] = [],
    comb: number[] = [],
    drop: number[] = [];
  const grow = () => {
    const i = own.length - 1;
    const x = at[i * 3],
      y = at[i * 3 + 1],
      z = at[i * 3 + 2];
    const s = Math.abs(x),
      u = Math.min(1.3, s / mouthHalf);
    let most = -40;
    inside.push(-40);
    deep.push(0);
    tone.push(1);
    comb.push(0);
    drop.push(0);
    if (y > 134 || y < -60 || z < -12) return;
    const corner = form.corner(x);
    if (moustache && moustache !== 'clean') {
      // From the groove outwards and down past the corner; the swept one turns up.
      const t = Math.min(1.3, s / reach);
      const bow =
        moustache === 'swept' ? 7 * step(t, 0.72, 1.1) - 3 * t : -(beard ? 9 : 7.5) * t * t;
      const low = marks.mouth + 2.4 + 0.85 * corner + bow + (thin ? 1.2 : 0);
      const high = thin
        ? low + mix(7.4, 3, t)
        : mix(marks.base - (moustache === 'neat' ? 4 : 1.5), low + 4, Math.pow(t, 1.7));
      most = Math.min(y - low, high - y, (1.02 - t) * reach * 0.8);
      const strand = s * 0.16 - y * 0.05,
        ridge = lock(strand);
      const full = thin ? 2.6 : moustache === 'swept' ? 6 : moustache === 'neat' ? 4.6 : 6.8;
      deep[i] = grown(
        most,
        full * (0.68 + 0.32 * ridge) * (1 - 0.45 * t * t) * (1 - 0.3 * bell(s, 0, 2.2))
      );
      tone[i] = mix(0.62, 1.08, ridge);
      comb[i] = strand;
    }
    if (beard) {
      const chin = beard === 'chin';
      const slope = (cheekAt(s + 1) - cheekAt(s - 1)) / 2;
      const strand =
        (Math.atan2(x, z - 26) * 13) / Math.PI + 0.35 * wander(y * 0.05, x > 0 ? 1 : 4);
      const behind = 28 - 2 * Math.min(0, y + 6);
      // The lower lip and the corners stay free, with hair right up to them.
      const lipLow = marks.mouth - 8.6 + 6.5 * u * u + corner;
      const within = Math.min(
        chin
          ? marks.mouth - 8 - y
          : (cheekAt(s) + 1.4 * wander(s * 0.2, 2) - y) / Math.sqrt(1 + slope * slope),
        chin ? 21 - s : 90,
        (z - behind) / (y < -6 ? 2.2 : 1),
        y + (beard === 'full' ? 42 : 36),
        Math.max(lipLow - y, s - mouthHalf - 4)
      );
      const ridge = lock(strand * 1.3 + 0.012 * y),
        fine = lock(strand * 4.1 + 0.2);
      const belly = mix(5.5, 15, step(-y, -34, 18)) * mix(1, 0.42, step(s, 30, 80));
      const over = grown(within, belly * size * (0.48 + 0.42 * ridge + 0.1 * fine));
      if (within > 0 && (most <= 0 || over > deep[i])) {
        deep[i] = over;
        const heart = step(within, 0, 9);
        tone[i] = mix(0.5, 1.08, ridge) * mix(0.86, 1.05, fine) * mix(0.84, 1, heart);
        comb[i] = strand;
        // Its weight hangs below the chin.
        drop[i] = heart * size * 13 * step(-y, -14, 26) * step(z, 40, 90) * (0.7 + 0.4 * ridge);
      }
      most = Math.max(most, within);
    }
    inside[i] = most;
  };
  for (let i = 0; i < count; i++) {
    for (let q = 0; q < 3; q++) {
      at.push(from[i * 3 + q] * 1000);
      up.push(turn[i * 3 + q]);
    }
    own.push(i);
    from3.push(i, i, i);
    share3.push(1, 0, 0);
    grow();
    // The shortest hairs stand singly along the edge: the skin takes on some of their colour.
    const few = 0.38 * step(inside[i], -6, 1.5);
    if (few > 0)
      for (let q = 0; q < 3; q++) paint[i * 3 + q] *= mix(1, Math.min(1.05, root[q]), few);
  }
  const between = new Map<number, number>();
  /** A point part of the way from one to another: on the edge itself, or grown afresh. */
  const middle = (a: number, b: number, t: number, edge: boolean) => {
    const key = (Math.min(a, b) * 65536 + Math.max(a, b)) * 2 + (edge ? 1 : 0);
    const known = between.get(key);
    if (known !== undefined) return known;
    const i = own.length;
    let l = 0;
    for (let q = 0; q < 3; q++) {
      at.push(mix(at[a * 3 + q], at[b * 3 + q], t));
      up.push(mix(up[a * 3 + q], up[b * 3 + q], t));
      l += up[i * 3 + q] ** 2;
    }
    for (let q = 0; q < 3; q++) up[i * 3 + q] /= Math.sqrt(l) || 1;
    own.push(t < 0.5 ? own[a] : own[b]);
    // Any point of a triangle is some of each corner, so that it bends just as the skin does.
    const of: number[] = [],
      much: number[] = [];
    for (const [p, w] of [
      [a, 1 - t],
      [b, t],
    ])
      for (let q = 0; q < 3; q++) {
        const id = from3[p * 3 + q],
          m = w * share3[p * 3 + q];
        if (m <= 0) continue;
        const k = of.indexOf(id);
        if (k < 0) {
          of.push(id);
          much.push(m);
        } else much[k] += m;
      }
    for (let q = 0; q < 3; q++) {
      from3.push(of[q] ?? of[0]);
      share3.push(much[q] ?? 0);
    }
    grow();
    if (edge) {
      const hairy = inside[a] > 0 ? a : b;
      inside[i] = 0;
      deep[i] = 0.35;
      drop[i] = 0;
      tone[i] = 0.84 * tone[hairy];
      comb[i] = comb[hairy];
    }
    between.set(key, i);
    return i;
  };
  const drawn = new Map<number, number>();
  const ties = (part.ties = { from: [] as number[], share: [] as number[] });
  const vertex = (i: number) => {
    let to = drawn.get(i);
    if (to === undefined) {
      to = part.position.length / 3;
      drawn.set(i, to);
      for (let q = 0; q < 3; q++)
        part.position.push(at[i * 3 + q] + up[i * 3 + q] * deep[i] - (q === 1 ? drop[i] : 0));
      part.uv.push(2 + at[i * 3 + 1] * 0.014, comb[i] * 0.42);
      part.colour.push(tone[i], tone[i], tone[i]);
      part.skin.push(own[i]);
      for (let q = 0; q < 3; q++) {
        ties.from.push(from3[i * 3 + q]);
        ties.share.push(share3[i * 3 + q]);
      }
      part.raise.push(0);
    }
    return to;
  };
  /** The part of a triangle that lies inside the edge, cut along it. */
  const clip = (tri: readonly number[], out: number[]) => {
    const kept: number[] = [];
    for (let k = 0; k < 3; k++) {
      const a = tri[k],
        b = tri[(k + 1) % 3],
        fa = inside[a],
        fb = inside[b];
      if (fa > 0) kept.push(a);
      if (fa > 0 !== fb > 0) kept.push(middle(a, b, fa / (fa - fb), true));
    }
    for (let k = 1; k + 1 < kept.length; k++)
      out.push(vertex(kept[0]), vertex(kept[k]), vertex(kept[k + 1]));
  };
  const long = (a: number, b: number) => {
    let l = 0;
    for (let q = 0; q < 3; q++) l += (at[a * 3 + q] - at[b * 3 + q]) ** 2;
    return l > 60;
  };
  const take = (
    list: ArrayLike<number>,
    first: number,
    length: number,
    out: number[],
    fine: boolean
  ) => {
    for (let t = first; t < first + length; t += 3) {
      const a = list[t],
        b = list[t + 1],
        c = list[t + 2];
      if (a >= count || b >= count || c >= count) continue;
      if (Math.max(inside[a], inside[b], inside[c]) < (fine ? -9 : 0)) continue;
      if (!fine) {
        clip([a, b, c], out);
        continue;
      }
      // Wide triangles of the cheek are halved along their long sides, the same from both
      // sides of an edge, so that locks and the beard's line have points to run through.
      const ab = long(a, b) ? middle(a, b, 0.5, false) : -1,
        bc = long(b, c) ? middle(b, c, 0.5, false) : -1,
        ca = long(c, a) ? middle(c, a, 0.5, false) : -1;
      const ring = [a, ab, b, bc, c, ca].filter((i) => i >= 0);
      if (ring.length === 6) {
        clip([a, ab, ca], out);
        clip([ab, b, bc], out);
        clip([ca, bc, c], out);
        clip([ab, bc, ca], out);
      } else {
        // Start at a point in the middle of a side: no fan from a corner lies flat along one.
        const first = ring.findIndex((i) => i === ab || i === bc || i === ca);
        const k0 = Math.max(0, first);
        for (let k = 1; k + 1 < ring.length; k++)
          clip([ring[k0], ring[(k0 + k) % ring.length], ring[(k0 + k + 1) % ring.length]], out);
      }
    }
  };
  const index = skin.geometry.index!.array;
  take(index, 0, skin.near, part.near, true);
  take(index, skin.near, skin.far, part.far, false);
  take(index, skin.near + skin.far, skin.tiny, part.tiny, false);
  return part;
}

/** Freckles over the nose and cheeks, more on one side than the other, seen in a talk only. */
export function freckles(form: HeadForm, tint: V3): HairPart {
  const part = emptyPart();
  const { eye, tip } = form.marks;
  for (let i = 0; i < 34; i++) {
    // Thickest on the cheekbone beside the nose, thinning outwards.
    const side = i % 2 ? 1 : -1,
      r = ((i * 0.618) % 1) * ((i * 0.618) % 1);
    const s = 9 + 40 * r + 2 * Math.sin(i * 17),
      x = side * s,
      y = mix(tip + 9, eye - 24, 0.45) + 1.5 * side + 8.5 * Math.sin(i * 7.7) + 0.1 * (s - 20);
    if (y > eye - 21) continue;
    const size = 0.8 + 0.45 * Math.sin(i * 4.3),
      z = form.frontZ(x, y) + 0.3;
    const dx = form.frontZ(x + 1.5, y) + 0.3 - z,
      dy = form.frontZ(x, y + 1.5) + 0.3 - z;
    const start = part.position.length / 3;
    for (let k = 0; k < 6; k++) {
      const u = size * 1.15 * Math.cos((TAU * k) / 6),
        v = size * Math.sin((TAU * k) / 6);
      part.position.push(x + u, y + v, z + (dx * u + dy * v) / 1.5);
      part.uv.push(0, 0);
      part.colour.push(...tint);
      part.skin.push(-1);
      part.raise.push(0);
      if (k > 1) part.near.push(start, start + k - 1, start + k);
    }
  }
  return part;
}

/** A bent wire of `sides` faces through `points`, in the colour given. */
function wire(
  part: HairPart,
  points: readonly V3[],
  radius: number,
  tint: V3,
  closed = false,
  sides = 5
) {
  const start = part.position.length / 3,
    n = points.length;
  points.forEach((p, k) => {
    const a = points[closed ? (k + n - 1) % n : Math.max(0, k - 1)],
      b = points[closed ? (k + 1) % n : Math.min(n - 1, k + 1)];
    let tx = b[0] - a[0],
      ty = b[1] - a[1],
      tz = b[2] - a[2];
    const l = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
    tx /= l;
    ty /= l;
    tz /= l;
    // Two directions across the wire: one as near to level as it allows.
    let ux = Math.abs(ty) > 0.9 ? 1 : tz,
      uy = 0,
      uz = Math.abs(ty) > 0.9 ? 0 : -tx;
    const d = ux * tx + uy * ty + uz * tz;
    ux -= d * tx;
    uy -= d * ty;
    uz -= d * tz;
    const m = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
    ux /= m;
    uy /= m;
    uz /= m;
    const vx = ty * uz - tz * uy,
      vy = tz * ux - tx * uz,
      vz = tx * uy - ty * ux;
    for (let j = 0; j < sides; j++) {
      const t = (TAU * j) / sides,
        c = Math.cos(t) * radius,
        e = Math.sin(t) * radius;
      part.position.push(p[0] + ux * c + vx * e, p[1] + uy * c + vy * e, p[2] + uz * c + vz * e);
      part.uv.push(0, 0);
      part.colour.push(...tint);
      part.skin.push(-1);
      part.raise.push(0);
    }
  });
  const rings = closed ? n : n - 1;
  for (let k = 0; k < rings; k++)
    for (let j = 0; j < sides; j++) {
      const a = start + k * sides + j,
        b = start + k * sides + ((j + 1) % sides),
        c = start + ((k + 1) % n) * sides + j,
        d = start + ((k + 1) % n) * sides + ((j + 1) % sides);
      const list = [a, b, c, b, d, c];
      part.near.push(...list);
      part.far.push(...list);
    }
}

/** The arm of a pair of glasses: along the temple, over the ear and down behind it. */
function arm(form: HeadForm, side: number, from: V3): V3[] {
  const man = form.body === 'masculine';
  const over = man ? 113 : 107;
  const out: V3[] = [from];
  for (const [y, z, off] of [
    [mix(from[1], over, 0.3), 44, 3.2],
    [over, 26, 3],
    [over + 1, 8, 3.4],
    [over - 7, -5, 4.2],
    [over - 21, -9, 3.4],
  ])
    if (z < from[2] - 4) out.push([side * (form.sideX(y, z) + off), y, z]);
  return out;
}

/** Curved work glasses: one clear shield that follows the brow, and its frame. */
export function workGlasses(form: HeadForm, ink: V3): { frame: HairPart; shield: HairPart } {
  const frame = emptyPart(),
    shield = emptyPart();
  const { eye, eyeZ } = form.marks;
  const columns = 18,
    rows = 5;
  const z0 = 40,
    wide = form.sideX(eye, z0) + 3.5,
    front = eyeZ + 15.5 - z0;
  const top: V3[] = [];
  for (let c = 0; c <= columns; c++) {
    const t = (c / columns) * 2 - 1,
      a = t * 1.42;
    const x = wide * Math.sign(a) * Math.pow(Math.abs(Math.sin(a) / Math.sin(1.42)), 0.92),
      z = z0 + front * Math.pow(Math.max(0, Math.cos(a)), 0.62);
    const s = Math.abs(x);
    const high = eye + 16.5 - 5 * step(s, 40, wide) + 1.5 * bell(s, 34, 16),
      low = eye - 24 + 19 * bell(s, 0, 13) + 13 * step(s, 50, wide);
    for (let r = 0; r < rows; r++) {
      const q = r / (rows - 1);
      // Tilted in at the cheek, and a little rounder in the middle of its height.
      shield.position.push(x, mix(low, high, q), z - 4.5 * (1 - q) + 1.6 * Math.sin(Math.PI * q));
      shield.uv.push(c / columns, q);
      shield.colour.push(1, 1, 1);
      shield.skin.push(-1);
      shield.raise.push(0);
      if (c < columns && r < rows - 1) {
        const i = c * rows + r;
        const list = [i, i + rows, i + 1, i + 1, i + rows, i + rows + 1];
        shield.near.push(...list);
        shield.far.push(...list);
      }
    }
    top.push([x, high, z + 0.4]);
  }
  wire(frame, top, 3, ink);
  // The same frame, slimmer, holds the shield below.
  const under: V3[] = [];
  for (let c = 0; c <= columns; c++) {
    const k = c * rows * 3;
    under.push([shield.position[k], shield.position[k + 1], shield.position[k + 2]]);
  }
  wire(frame, under, 2, ink);
  for (const side of [-1, 1]) wire(frame, arm(form, side, top[side > 0 ? columns : 0]), 2.6, ink);
  return { frame, shield };
}

/** Spectacles: two bent rims, a bridge, and arms that sit on the ears. */
export function spectacles(form: HeadForm, ink: V3, round: boolean): HairPart {
  const part = emptyPart();
  const { eye, eyeX, eyeZ } = form.marks;
  const w = round ? 20 : 22.5,
    h = round ? 18.5 : 15.5,
    cx = eyeX + 0.8,
    cy = eye - 2.6;
  const plane = (s: number, y: number) => eyeZ + 11.5 - 0.0036 * s * s + 0.13 * (y - cy) + 4;
  for (const side of [-1, 1]) {
    const rim: V3[] = [];
    for (let k = 0; k < 20; k++) {
      const t = (TAU * k) / 20;
      const c = Math.cos(t),
        e = Math.sin(t);
      const p = round ? 1 : 0.78;
      const s = cx + w * Math.sign(c) * Math.pow(Math.abs(c), p),
        y = cy + h * Math.sign(e) * Math.pow(Math.abs(e), p);
      rim.push([side * s, y, plane(s, y)]);
    }
    wire(part, rim, 1.25, ink, true);
    const hinge = cx + w;
    wire(part, arm(form, side, [side * hinge, cy + 4, plane(hinge, cy + 4)]), 1.4, ink);
  }
  const inner = cx - w;
  wire(
    part,
    [-1, -0.5, 0, 0.5, 1].map(
      (t): V3 => [
        t * (inner + 1),
        cy + 5 + 3 * (1 - t * t),
        plane(inner * Math.abs(t), cy + 5) + 0.8,
      ]
    ),
    1.35,
    ink
  );
  return part;
}

export interface Merged {
  position: Float32Array;
  normal: Float32Array;
  uv: Float32Array;
  colour: Float32Array;
  index: number[];
  near: number;
  far: number;
  tiny: number;
  skin: Int32Array;
  /** Three skin vertices and three shares for each vertex that rides on the skin. */
  from: Int32Array;
  share: Float32Array;
  raise: Float32Array;
}

/** Several parts as one drawing, the near run first, then the lighter two. Metres. */
export function mergeHair(parts: readonly HairPart[], greyer = 0): Merged {
  const total = parts.reduce((n, p) => n + p.position.length / 3, 0);
  const out = {
    position: new Float32Array(total * 3),
    uv: new Float32Array(total * 2),
    colour: new Float32Array(total * 3),
    skin: new Int32Array(total),
    from: new Int32Array(total * 3),
    share: new Float32Array(total * 3),
    raise: new Float32Array(total),
  };
  const near: number[] = [],
    far: number[] = [],
    tiny: number[] = [],
    welds: number[][] = [];
  let at = 0;
  for (const part of parts) {
    for (const i of part.near) near.push(i + at);
    for (const i of part.far) far.push(i + at);
    for (const i of part.tiny) tiny.push(i + at);
    out.position.set(part.position, at * 3);
    out.uv.set(part.uv, at * 2);
    out.colour.set(part.colour, at * 3);
    out.skin.set(part.skin, at);
    if (part.ties) {
      out.from.set(part.ties.from, at * 3);
      out.share.set(part.ties.share, at * 3);
    }
    out.raise.set(part.raise, at);
    for (const weld of part.welds ?? []) welds.push(weld.map((i) => i + at));
    at += part.position.length / 3;
  }
  const normal = turnOf(out.position, near, [...far, ...tiny]);
  for (const weld of welds) {
    const n = [0, 0, 0];
    for (const i of weld) for (let q = 0; q < 3; q++) n[q] += normal[i * 3 + q];
    const l = Math.hypot(...n);
    if (l > 1e-9) for (const i of weld) for (let q = 0; q < 3; q++) normal[i * 3 + q] = n[q] / l;
  }
  for (let i = 0; i < out.position.length; i++) out.position[i] *= 0.001;
  if (greyer) for (let i = 0; i < out.colour.length; i++) out.colour[i] *= 1 + greyer;
  return {
    ...out,
    normal,
    index: [...near, ...far, ...tiny],
    near: near.length,
    far: far.length,
    tiny: tiny.length,
  };
}
