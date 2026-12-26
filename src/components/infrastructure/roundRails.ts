/**
 * The hall's guard rails as round pipe (B19): ball stanchions on bolted flanges,
 * a full handrail, a thinner knee rail, a closed bend where a run stops at a
 * gate, and a folded kick plate along the deck's edge.
 *
 * It reads the same list of square bars the gallery has always been laid out
 * with (`buildProcessGallery().rails`), so every gate, stair landing and test
 * that measures that list still describes what is drawn.
 */
import * as THREE from 'three';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { bar, bentBar, lathe, rolled, type V3 } from '../facilities/roomCraft';

/** One bar of the old layout: a box from its centre. */
export interface RailBar {
  readonly position: readonly [number, number, number];
  readonly scale: readonly [number, number, number];
}

export const ROUND_RAIL = Object.freeze({
  hand: 0.034,
  knee: 0.026,
  post: 0.029,
  ball: 0.049,
  /** Kick plate: its height, thickness, and how far inside the posts it stands. */
  kick: Object.freeze({ height: 0.17, thick: 0.012, inset: 0.036 }),
});

/** Sides of a pipe: a rail is looked along from close to, a post is not. */
const SEGMENTS = 10;
const POST_SEGMENTS = 8;
/** The old layout's sizes, which say what each bar is. */
const SQUARE = 0.11;
const near = (a: number, b: number, by = 0.012) => Math.abs(a - b) < by;

/** A straight run, whichever way it goes, from its lower end to its higher one. */
interface Run {
  readonly along: 0 | 2;
  readonly from: number;
  readonly to: number;
  readonly y: number;
  /** The fixed coordinate: z for a run along x, x for a run along z. */
  readonly row: number;
}

function runOf({ position: [x, y, z], scale: [w, , d] }: RailBar): Run {
  return w > d
    ? { along: 0, from: x - w / 2, to: x + w / 2, y, row: z }
    : { along: 2, from: z - d / 2, to: z + d / 2, y, row: x };
}

const at = (run: Run, s: number, y = run.y): V3 =>
  run.along === 0 ? [s, y, run.row] : [run.row, y, s];

/** A gate in a run along x: where the square bars stopped, and how much sooner the bend does. */
export interface RailGate {
  readonly x: number;
  /** Room for a jamb that stands in the end of the square bars. */
  readonly clear?: number;
}

/** The closed bend at a gate: hand and knee rail turned into one another. */
function gateBend(
  put: (g: THREE.BufferGeometry) => void,
  hand: Run,
  knee: Run,
  end: 1 | -1,
  clear: number
) {
  const r = (hand.y - knee.y) / 2;
  const s = (end === 1 ? hand.to : hand.from) - end * clear;
  // The bend never passes the end of the square bars, so no gate is narrower.
  const centre = s - end * (r + ROUND_RAIL.hand);
  const points: V3[] = [];
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI / 2 - (Math.PI * i) / 10;
    points.push(at(hand, centre + end * Math.cos(a) * r, knee.y + r + Math.sin(a) * r));
  }
  put(bentBar(points, ROUND_RAIL.hand, 12, SEGMENTS));
  // A sleeve over each joint, where the thinner knee rail takes over.
  for (const y of [hand.y, knee.y])
    put(
      bar(
        at(hand, centre - end * 0.045, y),
        at(hand, centre + end * 0.02, y),
        ROUND_RAIL.hand + 0.006,
        SEGMENTS
      )
    );
  return centre;
}

/**
 * Draws the rails in `bars` as round pipe. `inside` says which side of a run the
 * deck is on, from the run's own position; `gates` are the ends, along x, that
 * stop at an opening and so are closed with a bend. The bolts and flanges go to
 * `fine`, which the hall draws only for somebody near.
 */
export function addRoundRails(
  plot: PlotGeometry,
  bars: readonly RailBar[],
  colour: string,
  {
    deckTop,
    middle,
    gates = [],
    fine = plot,
  }: {
    deckTop: number;
    middle: readonly [number, number];
    gates?: readonly RailGate[];
    fine?: PlotGeometry;
  }
) {
  const put = (geometry: THREE.BufferGeometry) => void plot.add(geometry, colour);
  const posts: V3[] = [];
  const runs: Run[] = [];
  const kicks: Run[] = [];
  for (const rail of bars) {
    const [w, h, d] = rail.scale;
    if (near(w, SQUARE) && near(d, SQUARE) && h > 0.5) posts.push(rail.position);
    else (near(h, SQUARE) ? runs : kicks).push(runOf(rail));
  }
  const hands = runs.filter((run) => run.y > deckTop + 0.9);
  const knees = runs.filter((run) => run.y <= deckTop + 0.9);
  const partner = (hand: Run) =>
    knees.find(
      (knee) =>
        knee.along === hand.along && near(knee.row, hand.row) && near(knee.from, hand.from, 0.05)
    );

  const pipe = (run: Run, radius: number, from: number, to: number) =>
    put(bar(at(run, from), at(run, to), radius, SEGMENTS));
  for (const hand of hands) {
    const knee = partner(hand);
    let from = hand.from;
    let to = hand.to;
    if (knee && hand.along === 0) {
      const west = gates.find((gate) => near(gate.x, hand.from));
      const east = gates.find((gate) => near(gate.x, hand.to));
      if (west) from = gateBend(put, hand, knee, -1, west.clear ?? 0);
      if (east) to = gateBend(put, hand, knee, 1, east.clear ?? 0);
    }
    pipe(hand, ROUND_RAIL.hand, from, to);
    if (knee) pipe(knee, ROUND_RAIL.knee, from, to);
  }

  const touches = (run: Run, [x, , z]: V3) => {
    const [s, row] = run.along === 0 ? [x, z] : [z, x];
    return near(row, run.row, 0.06) && s > run.from - 0.06 && s < run.to + 0.06;
  };
  for (const post of posts) {
    const [x, , z] = post;
    // A post whose rails are drawn elsewhere (the control room's return) stands the same.
    const met = runs.filter((run) => touches(run, post)).map((run) => run.y);
    const heights = met.length ? [...new Set(met)] : [deckTop + 0.57, deckTop + 1.145];
    const top = Math.max(...heights);
    // Open at both ends: one is in the ball at the top, the other on the deck.
    put(bar([x, deckTop, z], [x, top, z], ROUND_RAIL.post, POST_SEGMENTS, true));
    // The flange, its collar and its four bolts.
    fine.add(
      lathe(
        [x, deckTop, z],
        [
          [0.082, 0],
          [0.079, 0.012],
          [0.043, 0.013],
          [0.032, 0.038],
        ],
        14
      ),
      colour
    );
    for (const [dx, dz] of [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ] as const)
      fine.add(
        new THREE.BoxGeometry(0.016, 0.009, 0.016)
          .rotateY(dx * dz * 0.4)
          .translate(x + dx * 0.058, deckTop + 0.016, z + dz * 0.035),
        colour
      );
    for (const y of heights)
      put(new THREE.SphereGeometry(ROUND_RAIL.ball, 8, 6).translate(x, y, z));
  }

  // A plate standing just inside the posts, with its top edge folded over them.
  const { height, thick, inset } = ROUND_RAIL.kick;
  for (const kick of kicks) {
    const inward = Math.sign(middle[kick.along === 0 ? 1 : 0] - kick.row) || 1;
    const length = kick.to - kick.from;
    const mid = (kick.from + kick.to) / 2;
    const slab = (y: number, h: number, depth: number, off: number) => {
      const row = kick.row + inward * off;
      const size: V3 = kick.along === 0 ? [length, h, depth] : [depth, h, length];
      put(rolled(size, kick.along === 0 ? [mid, y, row] : [row, y, mid], 0.004));
    };
    slab(deckTop + 0.012 + height / 2, height, thick, inset);
    slab(deckTop + 0.012 + height, 0.012, 0.036, inset - 0.012);
  }
}
