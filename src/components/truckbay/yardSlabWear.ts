/**
 * WHAT USE HAS DONE TO THE YARD'S POURED CONCRETE (endGround). It was one clean sheet from
 * the hall to the fence, on every side. Vans and the fork truck have their own ways over it
 * to the west door and round the back, and leave rubber on them; slabs that broke were cast
 * again; two trenches were cut, filled and sealed with tar; the west yard falls to a slot drain, and
 * the dirt goes that way with the water; oil lies where engines stand; grit and rubber lie
 * along the lanes' edges, where lorries cut the corner; and what nobody drives on grows weeds
 * in its joints.
 *
 * Plan data in world metres, cut to the concrete. `yardLaneWear.ts` lays it in the one mesh
 * that carries the tarmac's wear, so none of it is a draw of its own. Everything here is
 * darker than the concrete: at night the hall's windows light the ground, not this mesh.
 */
import { SLAB_JOINT_PITCH } from '../../utils/concreteSlab';
import { treeSeed } from '../scenery/treeForms';
import {
  HALL_FOOT,
  LANE_CHANNEL,
  SETT_RUNS,
  YARD_BEDS,
  shippingLaneDistance,
  yardLaneLoops,
  type GroundRect,
  type PlanPoint,
  type YardSide,
} from './yardGroundLayout';
import type { WearStrip } from './yardLaneWear';

/** Linear tones on concrete of about 0.3: rubber, damp dirt, tar, a later pour, and weeds. */
const RUBBER = 0.055;
const DIRT = 0.075;
const TAR = 0.016;
const LATER_POUR = 0.15;
const WEEDS = [0.055, 0.085, 0.028] as const;

const seeded = (index: number, stream: number) =>
  treeSeed([index * 2.71 + 0.3, 0, stream * 6.13], stream + 9);
const between = (a: PlanPoint, b: PlanPoint) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/**
 * The slot drain the west yard falls to, set in the slabs' own joint, and its two ends. Not
 * nearer the hall: at noon the edge of its shadow lies along x -50.6, and the two lines
 * together were a row of teeth.
 */
export const SLOT_DRAIN = { x: -11 * SLAB_JOINT_PITCH, from: -47.5, to: 41 } as const;

/**
 * The ways over the concrete, each once: middle line, half the wheels' track, a tyre's
 * width, and how much of its rubber it leaves.
 */
const WAYS: readonly {
  readonly line: readonly PlanPoint[];
  readonly wheel: number;
  readonly tyre: number;
  readonly strength: number;
  /** Metres to one side where they come by as often: one lone track is a loop from nowhere. */
  readonly again?: number;
}[] = [
  // Off the drop yard's tarmac and up the west yard to the west door, where vans turn in.
  {
    line: [
      [-64.2, 53.6],
      [-64, 42],
      [-62, 26],
      [-57.6, 12],
      [-54, -4],
      [-52.4, -14],
      [-46.6, -20.4],
    ],
    wheel: 0.78,
    tyre: 0.24,
    strength: 0.42,
    again: 0.4,
  },
  // The other half of the turn: back out of the door, then away.
  {
    line: [
      [-46.4, -19],
      [-51, -22.4],
      [-57, -26],
      [-61, -20],
      [-61.6, -8],
      [-61, 8],
      [-62.6, 24],
      [-65.4, 40],
      [-65.8, 53.6],
    ],
    wheel: 0.78,
    tyre: 0.24,
    strength: 0.34,
  },
  // Round the back of the hall to the receiving yard.
  {
    line: [
      [-60.6, -6],
      [-59, -26],
      [-58.4, -46],
      [-55, -58],
      [-45, -65.6],
      [-30, -69.4],
      [-14, -72.4],
      [-7, -72.6],
    ],
    wheel: 0.86,
    tyre: 0.28,
    strength: 0.36,
    again: -0.46,
  },
  // The fork truck between the pallet store and the trailers.
  {
    line: [
      [-29, 65.8],
      [-37, 63.2],
      [-46, 60],
      [-52, 49],
      [-53.4, 36],
      [-51.6, 12],
      [-46.4, -17.6],
    ],
    wheel: 0.44,
    tyre: 0.17,
    strength: 0.4,
  },
  // Front of the hall: from the dock's side to the dispatch bays and the east gate.
  {
    line: [
      [11.2, 63],
      [18, 62.6],
      [30, 64],
      [44, 63],
      [56, 60],
      [60, 44],
      [60.6, 10],
      [58, -30],
      [52, -56],
      [36, -66],
      [14, -69],
    ],
    wheel: 0.84,
    tyre: 0.28,
    strength: 0.3,
  },
];

/** Slabs cast again after they broke: whole bays of the joints' own grid, west and south first. */
const RECAST: readonly (readonly [bayX: number, bayZ: number, wide: number, long: number])[] = [
  [-13, 5, 1, 1],
  [-13, 6, 2, 1],
  [-11, 1, 1, 2],
  [-14, -3, 1, 1],
  [-12, -5, 1, 1],
  [-16, 1, 1, 1],
  [-11, -9, 1, 1],
  [-15, -10, 2, 1],
  [-7, -14, 1, 1],
  [-4, -15, 1, 1],
  [-17, -5, 1, 2],
  [7, 13, 1, 1],
  [10, 9, 1, 1],
  [12, 2, 1, 2],
  [9, -13, 1, 1],
];

/** A cut trench filled again and sealed with tar, in the drains' and the lamps' true lines. */
const TRENCHES: readonly (readonly [from: PlanPoint, to: PlanPoint, width: number])[] = [
  // From the gutter by the setts, where its drain comes out of the ground, to the lamps' line.
  [[-47.75, 15.6], [-67.6, 16.4], 0.72],
  [[-67, 17], [-66.4, -46], 0.5],
  [[-41.2, -61.4], [-41.8, -80], 0.62],
  [[48, 20.6], [88, 21.2], 0.66],
];

/** Where engines and couplings stand: middle, length, width, how black. */
const OIL: readonly (readonly [x: number, z: number, long: number, wide: number, much: number])[] =
  [
    [-49, -15.2, 1.5, 0.9, 0.62],
    [-50.2, -22.4, 1.1, 0.7, 0.5],
    [-57.6, -25.4, 2, 1, 0.42],
    [-62.4, 24.6, 1.2, 0.6, 0.36],
    [-43.2, 58, 1.3, 1, 0.5],
    [-41.6, 61.6, 0.9, 0.6, 0.55],
    [-26.8, 85, 2.3, 1.1, 0.6],
    [-23.2, 86.2, 1.6, 0.8, 0.66],
    [-19.8, 84.6, 2, 1, 0.52],
    [-23.4, 91, 1.2, 0.6, 0.4],
    [-32, -68, 1.7, 0.9, 0.4],
    [17, 60.6, 1.8, 0.9, 0.5],
    [23, 58.4, 1.4, 0.8, 0.45],
  ];

const line = (from: PlanPoint, to: PlanPoint, step: number): PlanPoint[] => {
  const steps = Math.max(1, Math.round(between(from, to) / step));
  return Array.from({ length: steps + 1 }, (_, i): PlanPoint => {
    const t = i / steps;
    return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
  });
};

/** A way's middle as one smooth line through its points, walked at `step`. */
function driven(points: readonly PlanPoint[], step: number): PlanPoint[] {
  const at = (i: number) => points[Math.max(0, Math.min(points.length - 1, i))];
  const out: PlanPoint[] = [];
  for (let i = 0; i + 1 < points.length; i += 1) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const parts = Math.max(2, Math.round(between(b, c) / step));
    for (let k = 0; k < parts; k += 1) {
      const t = k / parts;
      const curve = (n: 0 | 1) =>
        0.5 *
        (2 * b[n] +
          (c[n] - a[n]) * t +
          (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t +
          (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t * t * t);
      out.push([curve(0), curve(1)]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

const beside = (points: readonly PlanPoint[], by: number): PlanPoint[] =>
  points.map((p, i) => {
    const [a, b] = [points[Math.max(0, i - 1)], points[Math.min(points.length - 1, i + 1)]];
    const length = between(a, b) || 1;
    return [p[0] + ((b[1] - a[1]) / length) * by, p[1] - ((b[0] - a[0]) / length) * by];
  });

/** A line without the points where a strip this wide would fold over on itself. */
function unfolded(points: readonly PlanPoint[], width: number): readonly PlanPoint[] {
  for (let pass = 0; pass < 12; pass += 1) {
    const [left, right] = [beside(points, -width / 2), beside(points, width / 2)];
    // Each of the two triangles between a pair of points has to look up.
    const up = (a: PlanPoint, b: PlanPoint, c: PlanPoint) =>
      (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0.01;
    const kept = points.filter(
      (_, i) =>
        i === 0 || (up(left[i - 1], left[i], right[i - 1]) && up(right[i - 1], left[i], right[i]))
    );
    if (kept.length === points.length) break;
    points = kept;
  }
  return points;
}

const inside = (r: GroundRect, x: number, z: number, m: number) =>
  x > r.minX - m && x < r.maxX + m && z > r.minZ - m && z < r.maxZ + m;
const HALL: GroundRect = {
  minX: -HALL_FOOT.x,
  maxX: HALL_FOOT.x,
  minZ: -HALL_FOOT.z,
  maxZ: HALL_FOOT.z,
};
const APRONS: readonly GroundRect[] = [
  { minX: -10, maxX: 10, minZ: 50, maxZ: 66 },
  { minX: -10, maxX: 10, minZ: -66, maxZ: -50 },
];
/** The brick way from the gate to the front door, which is swept. */
const FRONT_WALK: GroundRect = { minX: 32, maxX: 38, minZ: 50, maxZ: 90 };

/** Whether poured concrete lies here, `margin` metres clear of everything else. */
export function onPouredYard(x: number, z: number, margin = 0): boolean {
  const poured =
    (Math.abs(x) < 29.6 && Math.abs(z) < 108) || (Math.abs(x) < 97 && Math.abs(z) < 87);
  if (!poured || inside(HALL, x, z, margin)) return false;
  const lane = z > 0 ? shippingLaneDistance(x, z, true) : shippingLaneDistance(-x, -z, false);
  if (lane < margin + LANE_CHANNEL.width - LANE_CHANNEL.within) return false;
  for (const list of [SETT_RUNS, YARD_BEDS, APRONS])
    for (const piece of list) if (inside(piece, x, z, margin)) return false;
  return !inside(FRONT_WALK, x, z, margin);
}

/** Cut a strip wherever it would leave the concrete. */
function poured(strip: WearStrip): WearStrip[] {
  const kept: WearStrip[] = [];
  let points: PlanPoint[] = [];
  const flush = () => {
    const laid = unfolded(points, strip.width);
    if (laid.length > 1) kept.push({ ...strip, points: laid });
    points = [];
  };
  for (const p of strip.points)
    if (onPouredYard(p[0], p[1], strip.width / 2 - strip.soft * 0.5)) points.push(p);
    else flush();
  flush();
  return kept;
}

/** Grit and rubber along the outside of the lanes' edging, thickest where the lorries turn. */
function laneShoulders(side: YardSide): WearStrip[] {
  const strips: WearStrip[] = [];
  const out = LANE_CHANNEL.width + 0.34;
  for (const loop of yardLaneLoops(side)) {
    // The outline's own points, but for those a round corner sets close together.
    const spaced: PlanPoint[] = [];
    for (const p of loop)
      if (spaced.length === 0 || between(spaced[spaced.length - 1], p) > 1.3) spaced.push(p);
    const closed = [...spaced, spaced[0], spaced[1]];
    const points = closed.flatMap((p, i): PlanPoint[] => {
      const q = closed[i + 1];
      return q ? line(p, q, 4.6).slice(0, -1) : [p];
    });
    strips.push({
      points: beside(points, out),
      width: 0.9,
      soft: 0.42,
      tone: DIRT,
      strength: 0.4,
      broken: 0.85,
    });
  }
  return strips;
}

/** Everything worn into the poured yard, in world metres. */
export function yardSlabWear(): WearStrip[] {
  const strips: WearStrip[] = [];
  const P = SLAB_JOINT_PITCH;
  RECAST.forEach(([bx, bz, wide, long], i) => {
    const x = (bx + wide / 2) * P;
    strips.push({
      points: line([x, bz * P + 0.03], [x, (bz + long) * P - 0.03], P / 2),
      width: wide * P - 0.06,
      soft: 0.02,
      tone: LATER_POUR,
      strength: 0.3 + 0.25 * seeded(i, 1),
      broken: 0.12,
    });
  });
  // Water carries the dirt across the fall to the drain, from either side.
  for (let i = 0; i < 12; i += 1) {
    const z = SLOT_DRAIN.from + 3 + i * 7 + seeded(i, 2) * 3;
    const far = SLOT_DRAIN.x - 5 - seeded(i, 3) * 9;
    strips.push({
      points: driven(
        [
          [far, z + (seeded(i, 4) - 0.5) * 2.4],
          [(far + SLOT_DRAIN.x) / 2, z + (seeded(i, 5) - 0.5) * 1.4],
          [SLOT_DRAIN.x - 0.2, z],
        ],
        3.2
      ),
      width: 0.34 + seeded(i, 6) * 0.5,
      soft: 0.16,
      tone: DIRT,
      strength: 0.12 + 0.14 * seeded(i, 7),
      broken: 0.5,
      tapered: true,
    });
  }
  const drain = line([SLOT_DRAIN.x, SLOT_DRAIN.from], [SLOT_DRAIN.x, SLOT_DRAIN.to], 4.4);
  for (const [width, soft, tone, strength, broken] of [
    [1.3, 0.6, DIRT, 0.3, 0.6],
    [0.28, 0.03, 0.17, 0.5, 0.25],
    // Darkest along its middle and gone at its edges, so that far off it fades and never dots.
    [0.1, 0.05, 0.012, 0.95, 0.1],
  ] as const)
    strips.push({ points: drain, width, soft, tone, strength, broken });
  for (const { line: way, wheel, tyre, strength, again } of WAYS) {
    const middle = driven(way, 3);
    // Dust between the wheels, hardly there: any more, and at eye height it is a shadow.
    strips.push({
      points: middle.filter((_, i) => i % 2 === 0 || i === middle.length - 1),
      width: wheel * 2 + 1,
      soft: 0.6,
      tone: DIRT,
      strength: strength * 0.22,
      broken: 0.45,
      tapered: true,
    });
    // Rubber has an edge, as a tyre has.
    const tyres = (by: number, much: number) => {
      for (const at of [-wheel, wheel])
        strips.push({
          points: beside(middle, at + by),
          width: tyre,
          soft: 0.045,
          tone: RUBBER,
          strength: strength * much,
          broken: 0.6,
          tapered: true,
        });
    };
    tyres(0, 1);
    if (again) tyres(again, 0.55);
  }
  // Weathered nearly to the slab's own tone; it is the poured joint each side that shows.
  for (const [from, to, width] of TRENCHES) {
    const points = line(from, to, 5);
    strips.push({ points, width, soft: 0.025, tone: LATER_POUR, strength: 0.5, broken: 0.18 });
    for (const edge of [-0.5, 0.5])
      strips.push({
        points: beside(points, edge * width),
        width: 0.07,
        soft: 0.03,
        tone: TAR,
        strength: 0.6,
        broken: 0.6,
      });
  }
  // A blot, and its darker heart.
  for (const [x, z, long, wide, much] of OIL)
    for (const [size, strength] of [
      [1, much * 0.55],
      [0.5, much],
    ] as const)
      strips.push({
        points: line(
          [x - 0.1 * long, z - (long * size) / 2],
          [x + 0.08 * long, z + (long * size) / 2],
          (long * size) / 4
        ),
        width: wide * size,
        soft: wide * size * 0.44,
        tone: TAR,
        strength,
        broken: 0.3,
        tapered: true,
      });
  // Weeds in the joints, along the west fence, by the drain and behind the hall.
  for (let i = 0; i < 24; i += 1) {
    const west = i % 3 !== 2;
    const across = seeded(i, 10) < 0.5;
    const x = west ? -89 + seeded(i, 11) * 21 : -62 + seeded(i, 11) * 48;
    const z = west ? -78 + seeded(i, 12) * 94 : -84 + seeded(i, 12) * 12;
    const [jx, jz] = [Math.round(x / P) * P, Math.round(z / P) * P];
    const long = 2 + seeded(i, 13) * 6;
    strips.push({
      points: across
        ? line([x - long / 2, jz], [x + long / 2, jz], 1.3)
        : line([jx, z - long / 2], [jx, z + long / 2], 1.3),
      width: 0.13,
      soft: 0.05,
      tone: WEEDS,
      strength: 0.85,
      broken: 1,
      tapered: true,
    });
  }
  strips.push(...laneShoulders('shipping'), ...laneShoulders('receiving'));
  return strips.flatMap(poured);
}
