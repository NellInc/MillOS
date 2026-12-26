/**
 * THE GROUND BY YOUR FEET, where things lie on it (art entry D13): the cracks and
 * mends in the tarmac, and how thickly loose grit, spilt grain and fallen leaves
 * gather at a point. Plan data in world metres; no React, no materials.
 *
 * Loose matter gathers where nothing drives or walks it away: against kerbs and
 * walls, in the gutter and in joints. The wheels keep the lanes clean.
 *
 * What it says of the setts, lanes and beds holds only with D20 on, which lays
 * them; the valley road, the walls and the slab joints are there either way.
 */
import { artOn } from '../../runtime/artSwitches';
import { SLAB_JOINT_PITCH } from '../../utils/concreteSlab';
import { treeSeed } from '../scenery/treeForms';
import {
  GUTTER_WIDTH,
  HALL_FOOT,
  SETT_RUNS,
  YARD_BEDS,
  shippingLaneDistance,
  type GroundRect,
  type PlanPoint,
} from './yardGroundLayout';
import { DROP_YARD_MENDS } from './dropYardWear';
import { yardConcreteMends } from './yardCracks';

// ---------------------------------------------------------------------------
// CRACKS AND MENDS
// ---------------------------------------------------------------------------

/**
 * `patch`: a square cut and refilled, sealed round its edge. `seal`: a crack
 * poured with bitumen. `crack`: one left open. `craze`: tarmac broken into a
 * net, as it goes before a pothole.
 */
export type MendKind = 'patch' | 'seal' | 'crack' | 'craze';

export interface GroundMend {
  readonly kind: MendKind;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  /** Along its own axis, and across it. */
  readonly length: number;
  readonly width: number;
  /** Tone against a fresh fill, and how much of the ground it hides. */
  readonly tone: number;
  readonly opacity: number;
  /** A crack's own line, when it does not run straight from end to end. */
  readonly along?: readonly PlanPoint[];
}

/** The valley road between yard and tunnel; the receiving side is its half turn. */
const ROAD: GroundRect = { minX: 12, maxX: 28, minZ: 105, maxZ: 225 };

/** The weighbridge's steel deck and concrete surround (`WEIGHBRIDGE_DECK`), which no crack crosses. */
export const WEIGHED: GroundRect = { minX: 20.65, maxX: 24.35, minZ: 93.15, maxZ: 111.85 };

const random = (index: number, stream: number): number =>
  treeSeed([index * 3.17 + 0.41, 0, stream * 9.73], stream + 5);

const mend = (
  kind: MendKind,
  x: number,
  z: number,
  yaw: number,
  length: number,
  width: number,
  tone = 1,
  opacity = 1
): GroundMend => ({ kind, x, z, yaw, length, width, tone, opacity });

/** One mend of the kind `pick` (0 to 1) falls on, sized and turned from `seed`. */
function seeded(pick: number, x: number, z: number, along: number, seed: number): GroundMend {
  const size = random(seed, 71);
  const turn = (random(seed, 72) - 0.5) * 0.5;
  if (pick < 0.3)
    // Gangs cut square to the road.
    return mend(
      'patch',
      x,
      z,
      along + (random(seed, 73) - 0.5) * 0.05,
      1.3 + size * 1.5,
      0.9 + random(seed, 74) * 0.7,
      0.86 + random(seed, 75) * 0.5,
      0.82
    );
  if (pick < 0.6) return mend('seal', x, z, along + turn, 3.4 + size * 2, 0.5, 1, 0.86);
  if (pick < 0.84) return mend('crack', x, z, along + turn * 1.6, 2.6 + size * 2, 0.6, 1, 0.9);
  return mend('craze', x, z, along + turn, 1.5 + size, 1.3 + size * 0.7, 1, 0.8);
}

function roadMends(stream: number): GroundMend[] {
  const mends: GroundMend[] = [];
  // A trench across the road, filled in four lengths.
  const trench = 150 + stream * 9;
  for (let i = 0; i < 4; i += 1)
    mends.push(
      mend(
        'patch',
        ROAD.minX + 2 + i * 4,
        trench,
        Math.PI / 2,
        4.04,
        1.05,
        1.06 + (i % 2) * 0.05,
        0.84
      )
    );
  for (let i = 0; i < 17; i += 1) {
    const seed = i + stream * 40;
    const z = ROAD.minZ + 5 + i * 6.7 + random(seed, 61) * 3.4;
    if (Math.abs(z - trench) < 3.2) continue;
    // Clear of the kerb lines, and of the worn dashes down the middle.
    const side = random(seed, 62) < 0.5 ? -1 : 1;
    const x = 20 + side * (2.2 + random(seed, 63) * 4);
    const one = seeded(random(seed, 64), x, z, 0, seed);
    if (outside(WEIGHED, x, z) < Math.hypot(one.length, one.width) / 2) continue;
    mends.push(one);
  }
  return mends;
}

/** Mends on the yard's own tarmac, wherever a drawn spot lies well inside it. */
function laneMends(withShunt: boolean, stream: number): GroundMend[] {
  const mends: GroundMend[] = [];
  const width = withShunt ? 114 : 34;
  for (let i = 0; i < (withShunt ? 60 : 26); i += 1) {
    const seed = i + 400 + stream * 90;
    const x = 26 - random(seed, 65) * width;
    const z = 52 + random(seed, 66) * 60;
    const one = seeded(random(seed, 67), x, z, random(seed, 68) * Math.PI, seed);
    const reach = Math.hypot(one.length, one.width) / 2;
    if (shippingLaneDistance(x, z, withShunt) > -reach) continue;
    if (outside(WEIGHED, x, z) < reach) continue;
    if (mends.some((m) => Math.hypot(m.x - x, m.z - z) < 3.4 + reach)) continue;
    mends.push(one);
  }
  return mends;
}

const turned = (m: GroundMend): GroundMend => ({ ...m, x: -m.x, z: -m.z });

/** Every crack and mend, both sides of the hall. */
export function groundMends(): GroundMend[] {
  const paved = artOn('D20');
  const mends = [
    // Where the way in to the yard is first walked over.
    // ART finPaving: the short dark one goes when finPaving is on for good.
    artOn('finPaving')
      ? mend('seal', 22.9, 134.6, 0.3, 7.6, 0.42, 1.25, 0.6)
      : mend('crack', 22.9, 134.6, 0.5, 4.2, 0.6, 1, 0.9),
    ...roadMends(0).filter(
      (m) => Math.hypot(m.x - 22.9, m.z - 134.6) > (artOn('finPaving') ? 5.4 : 3.6)
    ),
    ...roadMends(1).map(turned),
  ];
  if (paved) {
    mends.push(...laneMends(true, 0), ...laneMends(false, 1).map(turned));
  }
  if (artOn('finPaving')) mends.push(...yardConcreteMends(), ...DROP_YARD_MENDS);
  return mends;
}

// ---------------------------------------------------------------------------
// GRIT, GRAIN AND LEAVES
// ---------------------------------------------------------------------------

export interface LooseGround {
  /** How much lies here, 0 to 1. */
  amount: number;
  /** Shares of it that are leaves and spilt grain; the rest is grit. */
  leaves: number;
  grain: number;
  /** Metres to the nearest thing it gathers against. */
  edge: number;
}

const outside = (r: GroundRect, x: number, z: number): number =>
  Math.hypot(Math.max(r.minX - x, 0, x - r.maxX), Math.max(r.minZ - z, 0, z - r.maxZ));

/** The ground this covers: the fenced yard and the two roads out of it. */
export function looseGroundHere(x: number, z: number): boolean {
  if (Math.abs(x) < HALL_FOOT.x && Math.abs(z) < HALL_FOOT.z) return false;
  if (Math.abs(x) < 94.8 && Math.abs(z) < 84.8) return true;
  const rx = z > 0 ? x : -x;
  const rz = Math.abs(z);
  return (Math.abs(x) < 30 && rz < 110) || (rx > 11.6 && rx < 28.4 && rz < 220);
}

/** Read what lies at a point into `out`. Allocates nothing. */
export function readLooseGround(x: number, z: number, out: LooseGround): LooseGround {
  const paved = artOn('D20');
  const rx = z > 0 ? x : -x;
  const rz = Math.abs(z);
  /** Metres to the nearest thing that stops a broom or a wheel. */
  let edge = Math.hypot(
    Math.max(Math.abs(x) - HALL_FOOT.x, 0),
    Math.max(Math.abs(z) - HALL_FOOT.z, 0)
  );
  edge = Math.min(edge, Math.abs(Math.abs(x) - 94.6) + Math.max(0, rz - 85));
  edge = Math.min(edge, Math.abs(rz - 84.6) + (Math.abs(x) < 32 ? 9 : 0));
  let driven = 0;
  let joint = 0;
  if (rz > ROAD.minZ) {
    edge = Math.min(edge, Math.abs(rx - ROAD.minX), Math.abs(rx - ROAD.maxX));
    driven = 1;
  } else {
    // The poured slabs' sawn joints hold a line of grit.
    const half = SLAB_JOINT_PITCH / 2;
    const jx = Math.abs((((x % 5) + 5 + half) % 5) + 0 - half);
    const jz = Math.abs((((z % 5) + 5 + half) % 5) + 0 - half);
    joint = Math.exp(-((Math.min(jx, jz) / 0.05) ** 2));
  }
  let leaves = 0.05;
  if (paved) {
    if (rz > 48 || (z > 18 && x < -66 && artOn('finPaving'))) {
      const lane = shippingLaneDistance(rx, rz, z > 0);
      edge = Math.min(edge, Math.abs(lane) + 0.05);
      if (lane < 0) {
        driven = 1;
        joint = 0;
      }
    }
    for (const run of SETT_RUNS) {
      if (outside(run, x, z) > 0) continue;
      // Metres in from the run's outer edge: the gutter comes first.
      const out =
        run.out === '+x'
          ? run.maxX - x
          : run.out === '-x'
            ? x - run.minX
            : run.out === '+z'
              ? run.maxZ - z
              : z - run.minZ;
      joint = 0.4;
      if (out < GUTTER_WIDTH + 0.2) edge = Math.min(edge, Math.abs(out - 0.4));
    }
    let bed = Infinity;
    for (const b of YARD_BEDS) bed = Math.min(bed, outside(b, x, z));
    if (bed === 0) {
      out.amount = 0;
      out.leaves = 0;
      out.grain = 0;
      out.edge = 0;
      return out;
    }
    edge = Math.min(edge, bed);
    leaves += 0.5 * Math.max(0, 1 - bed / 5);
  }
  // It lies in drifts along an edge, not in an even line.
  const drift =
    0.42 + 0.58 * Math.sin(x * 1.9 + z * 1.3 + 1.4 * Math.sin(z * 0.83 - x * 0.61)) ** 2;
  const gathered = Math.exp(-((edge / 0.17) ** 2)) * drift;
  out.amount = Math.min(1, Math.max(gathered, joint * 0.5 * drift) + (driven ? 0.045 : 0.07));
  out.edge = edge;
  out.leaves = leaves;
  // Grain dribbles from the lorries at the receiving dock, and a little all along.
  const dock = Math.max(Math.abs(x) - 9, 0) + Math.max(Math.abs(rz - 60) - 10, 0);
  out.grain = 0.03 + (z < 0 ? 0.5 : 0.12) * Math.max(0, 1 - dock / 9);
  out.amount = Math.min(1, out.amount + Math.max(0, out.grain - 0.1) * 0.45 * drift);
  return out;
}
