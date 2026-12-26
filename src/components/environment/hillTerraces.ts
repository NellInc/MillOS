/**
 * THE TOWN ON THE HILL, IN STREETS (endTown).
 *
 * Forty-two single lots stood scattered over the hill, each its own colour, height and
 * roof, most of them taller than they were wide: a heap of card houses. An English
 * market town of 1900 was built a street at a time. One builder put up six or eight
 * houses under one roof, from one kiln or one quarry, and the next row stands a little
 * higher up the slope. So here the streets come first, three along the contours and one
 * that climbs across them to the church, and each carries a few terraces with gardens
 * and trees between them. Stretches of the hill stay bare.
 *
 * Everything built goes into the town's one mesh and every tree into its one draw, as
 * before (`hillTown.ts`). Angles are atan2(z, x) in radians and radii metres from the
 * mill, as in `HILL_DRESS`. The slope is about one in four and a half.
 */
import * as THREE from 'three';
import { END_HILLS } from './hillCountry';
import { groveShade, type GroveForm } from './hillGrove';
import type { HedgeRun } from './hillHedges';
import {
  HILL_TOWN,
  TOWN_KIND,
  TownBuilder,
  at,
  boundary,
  box,
  frameOf,
  hedgerow,
  roof,
} from './hillTown';
import type { Frame, TownHouse, TownParts, V3 } from './hillTown';

type GroundAt = (x: number, z: number) => number;
type Polar = readonly [angle: number, radius: number];

// What the town is made of (sRGB). A street is one of these from end to end.
const BRICK_RED = '#9a5a3a';
const BRICK_DARK = '#87523b';
const BRICK_BUFF = '#c2a272';
const STONE_BUFF = '#b9a883';
const STONE_GREY = '#a29a86';
const LIMEWASH = '#ddd2b6';
const SLATE_BLUE = '#525c68';
const SLATE_DARK = '#454c55';
const STONE_SLATE = '#776f5f';
const TILE_BROWN = '#735039';
const TILE_RED = '#83503a';
const PAVING = '#a59a83';
const WALLING = '#a1977f';
const HEDGE = '#3f5a2e';
const CLAY_POT = '#b0714c';

/** Streets, by their middle line. */
export const TOWN_STREETS = {
  lower: [
    [-0.585, 344],
    [-0.5, 339],
    [-0.38, 335],
    [-0.27, 335],
    [-0.12, 337],
    [0.02, 338],
    [0.14, 335],
  ],
  middle: [
    [-0.49, 361],
    [-0.38, 357],
    [-0.27, 356],
    [-0.19, 359],
    [-0.08, 358],
    [0.08, 356],
  ],
  upper: [
    [-0.45, 377],
    [-0.36, 375],
    [-0.27, 373],
    [-0.17, 372],
    [-0.03, 374],
    [0.06, 371],
  ],
  /** The High Street climbs across the slope from the lower street to the church. */
  high: [
    [-0.335, 334],
    [-0.27, 347],
    [-0.215, 359],
    [-0.175, 370],
  ],
  /** The road up from the valley. */
  lane: [
    [-0.382, 293],
    [-0.374, 300],
    [-0.361, 306],
    [-0.35, 312],
    [-0.344, 319],
    [-0.342, 327],
    [-0.335, 334],
  ],
} as const satisfies Record<string, readonly Polar[]>;
type StreetName = keyof typeof TOWN_STREETS;

/** Half the carriageway with its pavement (m). */
const HALF_STREET: Record<StreetName, number> = {
  lower: 2.3,
  middle: 2.1,
  upper: 1.9,
  high: 2.6,
  lane: 1.9,
};

interface Terrace {
  readonly street: StreetName;
  /** Where it begins and ends: the angle on a street of the contour, the share of the High Street. */
  readonly from: number;
  readonly to: number;
  readonly houses: number;
  readonly depth: number;
  readonly eaves: number;
  readonly groundFloor?: number;
  readonly wall: string;
  readonly roof: string;
  /** Rise of the roof over half its span. */
  readonly pitch: number;
  /** The share of its houses that keep a shop. */
  readonly shops?: number;
  /** Metres of garden behind it. */
  readonly garden?: number;
}

/** Two storeys come to 5.8 m at the eaves; the upper sashes need no less. */
const TWO = 5.8;
const THREE_UP = 8.65;
export const TOWN_TERRACES: readonly Terrace[] = [
  // The lower street, west to east as seen from the mill.
  {
    street: 'lower',
    from: -0.497,
    to: -0.402,
    houses: 6,
    depth: 7.4,
    eaves: TWO,
    wall: BRICK_RED,
    roof: SLATE_BLUE,
    pitch: 0.72,
    garden: 8,
  },
  {
    street: 'lower',
    from: -0.383,
    to: -0.349,
    houses: 2,
    depth: 7.8,
    eaves: TWO,
    wall: STONE_BUFF,
    roof: STONE_SLATE,
    pitch: 0.95,
  },
  {
    street: 'lower',
    from: -0.234,
    to: -0.122,
    houses: 8,
    depth: 7.4,
    eaves: TWO,
    wall: BRICK_RED,
    roof: SLATE_BLUE,
    pitch: 0.72,
    garden: 8,
  },
  {
    street: 'lower',
    from: -0.066,
    to: 0.004,
    houses: 5,
    depth: 7.2,
    eaves: TWO,
    wall: STONE_GREY,
    roof: SLATE_DARK,
    pitch: 0.8,
    garden: 8,
  },
  // Cottages, older than the rest: low, with their upper sashes tight under the eaves.
  {
    street: 'lower',
    from: 0.052,
    to: 0.112,
    houses: 4,
    depth: 6.2,
    eaves: 5.05,
    groundFloor: 2.3,
    wall: LIMEWASH,
    roof: TILE_BROWN,
    pitch: 1,
    garden: 7,
  },
  // The middle street.
  {
    street: 'middle',
    from: -0.468,
    to: -0.398,
    houses: 5,
    depth: 7.4,
    eaves: TWO,
    wall: BRICK_DARK,
    roof: SLATE_BLUE,
    pitch: 0.74,
    garden: 7,
  },
  {
    street: 'middle',
    from: -0.366,
    to: -0.308,
    houses: 4,
    depth: 7.4,
    eaves: TWO,
    wall: STONE_BUFF,
    roof: SLATE_DARK,
    pitch: 0.8,
    garden: 7,
  },
  {
    street: 'middle',
    from: -0.172,
    to: -0.092,
    houses: 6,
    depth: 7.4,
    eaves: TWO,
    wall: BRICK_BUFF,
    roof: SLATE_BLUE,
    pitch: 0.74,
    garden: 7,
  },
  {
    street: 'middle',
    from: 0.008,
    to: 0.066,
    houses: 4,
    depth: 7.2,
    eaves: TWO,
    wall: BRICK_RED,
    roof: TILE_RED,
    pitch: 0.86,
    garden: 7,
  },
  {
    street: 'middle',
    from: -0.081,
    to: -0.055,
    houses: 2,
    depth: 7.4,
    eaves: TWO,
    wall: STONE_GREY,
    roof: SLATE_DARK,
    pitch: 0.82,
  },
  // The upper street has only a few, and the hill beside them.
  {
    street: 'upper',
    from: -0.437,
    to: -0.4,
    houses: 2,
    depth: 8.2,
    eaves: TWO + 0.3,
    wall: STONE_GREY,
    roof: SLATE_DARK,
    pitch: 0.82,
  },
  {
    street: 'upper',
    from: -0.09,
    to: -0.047,
    houses: 3,
    depth: 7.4,
    eaves: TWO,
    wall: STONE_BUFF,
    roof: STONE_SLATE,
    pitch: 0.95,
  },
  {
    street: 'upper',
    from: -0.018,
    to: 0.036,
    houses: 4,
    depth: 7.4,
    eaves: TWO,
    wall: BRICK_DARK,
    roof: SLATE_BLUE,
    pitch: 0.74,
  },
  // The High Street: older houses, no two of one height, shops below.
  {
    street: 'high',
    from: 0.17,
    to: 0.5,
    houses: 4,
    depth: 7.8,
    eaves: TWO + 0.4,
    wall: STONE_BUFF,
    roof: STONE_SLATE,
    pitch: 0.95,
    shops: 0.8,
  },
  {
    street: 'high',
    from: 0.5,
    to: 0.86,
    houses: 4,
    depth: 7.8,
    eaves: TWO,
    wall: BRICK_DARK,
    roof: TILE_BROWN,
    pitch: 0.95,
    shops: 0.6,
  },
];

/** Broad trees by hand: angle, radius, height (m), how wide for its height. */
const GREAT_TREES: ReadonlyArray<readonly [number, number, number, number]> = [
  // Between the terraces of the lower street, and before them.
  [-0.548, 334, 11, 1.2],
  [-0.53, 330, 8, 1.1],
  [-0.392, 341, 10, 1.15],
  [-0.322, 328, 9.5, 1.15],
  [-0.229, 351, 9, 1],
  [-0.106, 345, 11.5, 1.2],
  [-0.084, 342, 8, 1.1],
  [0.026, 346, 10.5, 1.2],
  [0.132, 342, 10.5, 1.2],
  // Behind the middle street.
  [-0.505, 366, 12, 1.15],
  [-0.386, 365, 11, 1.1],
  [-0.282, 367, 10.5, 1],
  [-0.008, 366, 8.5, 1],
  [0.09, 364, 11, 1.2],
  // Limes in the churchyard, and the clumps the upper street keeps its back to.
  [-0.187, 385, 14, 0.95],
  [-0.205, 380, 12, 0.9],
  [-0.118, 385, 13.5, 1],
  [-0.103, 380, 11, 1],
  [-0.475, 383, 12.5, 1.2],
  [-0.462, 389, 10, 1.1],
  [-0.383, 386, 11, 1.15],
  [-0.305, 388, 9, 1.1],
  [-0.04, 390, 11, 1.2],
  [0.05, 384, 10, 1.15],
  // Alone in the pasture below.
  [-0.44, 314, 11.5, 1.3],
  [-0.263, 318, 8, 1.2],
  [0.012, 316, 10.5, 1.3],
];

const rand = (index: number, channel: number): number => {
  const value = Math.sin(index * 91.7 + channel * 269.5 + 11.31) * 43758.5453;
  return value - Math.floor(value);
};
const colour = (hex: string, value = 1) => new THREE.Color(hex).multiplyScalar(value);
const polar = (angle: number, radius: number): [number, number] => [
  Math.cos(angle) * radius,
  Math.sin(angle) * radius,
];

/** A street as walked: points every few metres, level from side to side. */
interface Way {
  readonly half: number;
  /** 1 or -1: which side of the way is up the hill. */
  readonly up: number;
  readonly points: Array<{ x: number; z: number; y: number; s: number }>;
  readonly length: number;
}
function wayOf(name: StreetName, groundAt: GroundAt): Way {
  const line: readonly Polar[] = TOWN_STREETS[name];
  const points: Way['points'] = [];
  let s = 0;
  for (let i = 1; i < line.length; i++) {
    const [a0, r0] = line[i - 1],
      [a1, r1] = line[i];
    const run = Math.hypot(((a1 - a0) * (r0 + r1)) / 2, r1 - r0);
    const steps = Math.max(1, Math.round(run / 4));
    for (let k = i === 1 ? 0 : 1; k <= steps; k++) {
      const [x, z] = polar(a0 + ((a1 - a0) * k) / steps, r0 + ((r1 - r0) * k) / steps);
      const last = points[points.length - 1];
      if (last) s += Math.hypot(x - last.x, z - last.z);
      // Level from side to side and clear of the ground at both: cut into nothing, held up
      // on the valley's side by a wall.
      const half = HALF_STREET[name];
      const across = Math.atan2(((a1 - a0) * (r0 + r1)) / 2, r1 - r0) + Math.atan2(z, x);
      const y = Math.max(
        ...[-half, 0, half].map((d) => groundAt(x - Math.sin(across) * d, z + Math.cos(across) * d))
      );
      points.push({ x, z, y: y + 0.12, s });
    }
  }
  // A road is graded: the bumps of the ground are taken out over some twelve metres.
  const graded = points.map((p, i) => {
    let sum = 0,
      n = 0;
    for (let k = -2; k <= 2; k++) {
      const q = points[i + k];
      if (!q) continue;
      sum += q.y;
      n++;
    }
    return { ...p, y: Math.max(p.y - 0.1, sum / n) };
  });
  const a = graded[0],
    b = graded[graded.length - 1];
  const up = (b.z - a.z) * a.x - (b.x - a.x) * a.z > 0 ? 1 : -1;
  return { half: HALF_STREET[name], up, points: graded, length: s };
}
/** A place along a street: its middle, height, and the unit vector up the hill. */
function along(way: Way, s: number) {
  const { points } = way;
  let i = 1;
  while (i < points.length - 1 && points[i].s < s) i++;
  const a = points[i - 1],
    b = points[i];
  const t = (s - a.s) / (b.s - a.s);
  const dx = (b.x - a.x) / (b.s - a.s),
    dz = (b.z - a.z) / (b.s - a.s);
  const x = a.x + (b.x - a.x) * t,
    z = a.z + (b.z - a.z) * t;
  return { x, z, y: a.y + (b.y - a.y) * t, up: [dz * way.up, -dx * way.up] as [number, number] };
}
/** The length along a contour street at which it passes an angle. */
function lengthAt(way: Way, angle: number): number {
  const { points } = way;
  for (let i = 1; i < points.length; i++) {
    const a0 = Math.atan2(points[i - 1].z, points[i - 1].x),
      a1 = Math.atan2(points[i].z, points[i].x);
    if (angle <= a1)
      return points[i - 1].s + ((angle - a0) / (a1 - a0)) * (points[i].s - points[i - 1].s);
  }
  return way.length;
}

/** The carriageway, and the stone wall that holds it up on the valley's side. */
function buildWay(out: TownBuilder, way: Way, groundAt: GroundAt) {
  const top = colour(PAVING, 0.72),
    wall = colour(WALLING, 0.72);
  const edge = way.points.map((p) => {
    const { up } = along(way, p.s);
    const side = (d: number): V3 => [p.x + up[0] * d, p.y, p.z + up[1] * d];
    return { low: side(-way.half), high: side(way.half) };
  });
  for (let i = 1; i < edge.length; i++) {
    let [a, b] = [edge[i - 1], edge[i]];
    // Faces turn the same way whichever way the street runs.
    const cross =
      (b.low[0] - a.low[0]) * (a.high[2] - a.low[2]) -
      (b.low[2] - a.low[2]) * (a.high[0] - a.low[0]);
    if (cross > 0) [a, b] = [b, a];
    const run = Math.hypot(b.low[0] - a.low[0], b.low[2] - a.low[2]);
    out.face(
      [a.low, b.low, b.high, a.high],
      [
        [0, 3],
        [run, 3],
        [run, 3 + way.half * 2],
        [0, 3 + way.half * 2],
      ],
      top,
      TOWN_KIND.plain,
      0.4,
      99
    );
    const footA = groundAt(a.low[0], a.low[2]) - 0.6,
      footB = groundAt(b.low[0], b.low[2]) - 0.6;
    if (a.low[1] - footA < 0.7 && b.low[1] - footB < 0.7) continue;
    const tall = Math.max(a.low[1] - footA, b.low[1] - footB);
    out.face(
      [[a.low[0], footA, a.low[2]], [b.low[0], footB, b.low[2]], b.low, a.low],
      [
        [0, 0.6],
        [run, 0.6],
        [run, tall + 0.6],
        [0, tall + 0.6],
      ],
      wall,
      TOWN_KIND.stone,
      0.4,
      tall + 0.6
    );
  }
}

/** Bays so wide that no window falls on the wall: a blind gable. */
const BLIND = 99;

/** Four walls, each with its own number of bays (0 is blind). Order: front, right, back, left. */
function walls(
  out: TownBuilder,
  fr: Frame,
  width: number,
  depth: number,
  bottom: number,
  top: number,
  floor: number,
  tint: THREE.Color,
  kinds: readonly [number, number, number, number],
  bays: readonly [number, number, number, number],
  seed: number,
  groundFloor: number
) {
  const hw = width / 2,
    hd = depth / 2;
  const corners: Array<[number, number]> = [
    [-hw, hd],
    [hw, hd],
    [hw, -hd],
    [-hw, -hd],
  ];
  corners.forEach(([u0, v0], s) => {
    const [u1, v1] = corners[(s + 1) % 4];
    const span = Math.hypot(u1 - u0, v1 - v0);
    out.face(
      [at(fr, u0, v0, bottom), at(fr, u1, v1, bottom), at(fr, u1, v1, top), at(fr, u0, v0, top)],
      [
        [0, bottom - floor],
        [span, bottom - floor],
        [span, top - floor],
        [0, top - floor],
      ],
      tint,
      kinds[s],
      seed,
      top - floor,
      bays[s] ? span / bays[s] : BLIND,
      groundFloor
    );
  });
}

/**
 * A gabled roof with its ridge along r, and the two gables under it. The facade's bay
 * carries the length of the roof, less than nothing, so the shader finds its verges.
 */
function gabled(
  out: TownBuilder,
  fr: Frame,
  width: number,
  depth: number,
  eavesY: number,
  floor: number,
  rise: number,
  roofTint: THREE.Color,
  wallTint: THREE.Color,
  wallKind: number,
  seed: number
) {
  const over = HILL_TOWN.overhang;
  const k = rise / (depth / 2);
  const hl = width / 2 + 0.12,
    hs = depth / 2 + over;
  const slope = Math.hypot(hs, rise + over * k);
  for (const side of [1, -1])
    out.face(
      [
        at(fr, -hl * side, hs * side, eavesY - over * k),
        at(fr, hl * side, hs * side, eavesY - over * k),
        at(fr, hl * side, 0, eavesY + rise),
        at(fr, -hl * side, 0, eavesY + rise),
      ],
      [
        [0, 0],
        [hl * 2, 0],
        [hl * 2, slope],
        [0, slope],
      ],
      roofTint,
      TOWN_KIND.roof,
      seed,
      slope,
      -hl * 2
    );
  const H = eavesY - floor;
  for (const end of [1, -1])
    out.face(
      [
        at(fr, (width / 2) * end, (depth / 2) * end, eavesY),
        at(fr, (width / 2) * end, (-depth / 2) * end, eavesY),
        at(fr, (width / 2) * end, 0, eavesY + rise),
      ],
      [
        [0, H],
        [depth, H],
        [depth / 2, H + rise],
      ],
      wallTint,
      wallKind,
      seed,
      H + rise + 1,
      BLIND
    );
}

const PLAIN: [number, number, number, number] = [
  TOWN_KIND.plain,
  TOWN_KIND.plain,
  TOWN_KIND.plain,
  TOWN_KIND.plain,
];
const STONEWORK: [number, number, number, number] = [
  TOWN_KIND.stone,
  TOWN_KIND.stone,
  TOWN_KIND.stone,
  TOWN_KIND.stone,
];

/** A stack astride the ridge at `u`, its oversailing cap and a row of clay pots. */
function stack(
  out: TownBuilder,
  fr: Frame,
  yaw: number,
  u: number,
  ridgeY: number,
  brick: THREE.Color,
  pots: number,
  seed: number
) {
  const wide = 0.42 + pots * 0.3;
  const [x, , z] = at(fr, u, 0, 0);
  const own = frameOf(x, z, yaw);
  const top = ridgeY + 1.05 + rand(seed, 3) * 0.25;
  box(out, own, wide, 0.72, ridgeY - 0.9, top, brick, PLAIN, 0.5, 99, ridgeY - 3, null);
  box(
    out,
    own,
    wide + 0.2,
    0.92,
    top - 0.02,
    top + 0.2,
    brick,
    PLAIN,
    0.5,
    99,
    ridgeY - 3,
    TOWN_KIND.plain
  );
  const clay = colour(CLAY_POT, 0.8);
  for (let p = 0; p < pots; p++) {
    const [px, , pz] = at(own, (p - (pots - 1) / 2) * 0.33, 0, 0);
    const tall = 0.42 + rand(seed * 7 + p, 4) * 0.22;
    box(
      out,
      frameOf(px, pz, yaw),
      0.22,
      0.22,
      top + 0.2,
      top + 0.2 + tall,
      clay,
      PLAIN,
      0.5,
      99,
      ridgeY - 3,
      null
    );
  }
}

/** How tall each form of the grove stands at scale 1 (`hillGrove.ts`). */
const GROVE_TOP: Record<GroveForm, number> = {
  oak: 4.35,
  ash: 5.6,
  lime: 5,
  maple: 3.5,
  thorn: 2.65,
  bush: 1.3,
};

/**
 * ART endHills: goes when endHills is on for good. Hedges between the paddocks under the
 * town, each a line of (angle, radius), from the lower street's wall down the slope and across
 * between them. Every line ends in another one; the only opening is the lane.
 */
const PADDOCK_LINES: ReadonlyArray<readonly Polar[]> = [
  [
    [-0.473, 335],
    [-0.468, 326],
    [-0.476, 314],
    [-0.472, 308],
  ],
  [
    [-0.208, 332],
    [-0.213, 325],
    [-0.206, 316],
    [-0.208, 311],
  ],
  [
    [-0.066, 334],
    [-0.062, 324],
    [-0.07, 313],
    [-0.069, 310],
  ],
  [
    [0.07, 333],
    [0.074, 324],
    [0.068, 311],
  ],
  [
    [-0.337, 316],
    [-0.29, 314],
    [-0.25, 315],
    [-0.207, 313],
  ],
  [
    [-0.208, 311],
    [-0.15, 309],
    [-0.11, 312],
    [-0.069, 310],
  ],
  [
    [-0.07, 312],
    [0, 308],
    [0.068, 311],
  ],
  [
    [-0.472, 308],
    [-0.42, 312],
    [-0.367, 309],
  ],
];
/**
 * The hedge along the hill's foot, where the valley's lawn ends in a rule-straight line: from
 * the gate in the west to the hedge beyond the town, open only at the lane. The hedges between
 * the fields (`hillHedges.ts`) come down to it at -0.347, -0.142, 0.016 and 0.169.
 */
const FOOT_LINES: ReadonlyArray<readonly Polar[]> = [
  [
    [-0.517, 290.2],
    [-0.46, 288],
    [-0.396, 290.5],
  ],
  [
    [-0.372, 290.5],
    [-0.347, 290],
    [-0.27, 287.6],
    [-0.2, 290.4],
    [-0.142, 288.2],
    [-0.06, 290.6],
    [0.016, 288.8],
    [0.1, 290.6],
    [0.169, 289],
  ],
];
// With endHills the fields have standing hedges of their own. The paddocks' stood among them,
// across them and beside them, and what was seen from the mill was a row of broken pieces.
const PADDOCK_HEDGES = END_HILLS ? FOOT_LINES : PADDOCK_LINES;

/** The seed's thirds say which bay the front door is in (`townSeed` in the shader). */
const seedWithDoor = (bay: number, own: number) => Math.min(0.97, (bay + 0.06 + own * 0.86) / 3);

interface Plot {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly width: number;
  readonly depth: number;
}

/** The town in its streets, in the place of the lots (`buildHillTown`). */
export function buildTerraces(
  { out, houses, trees, patches, hedges }: TownParts,
  groundAt: GroundAt
): void {
  const plots: Plot[] = [];
  const ways = Object.fromEntries(
    (Object.keys(TOWN_STREETS) as StreetName[]).map((name) => [name, wayOf(name, groundAt)])
  ) as Record<StreetName, Way>;

  const lowest = (fr: Frame, width: number, depth: number) => {
    let low = Infinity;
    for (const u of [-0.5, 0, 0.5])
      for (const v of [-0.5, 0, 0.5]) {
        const [x, , z] = at(fr, u * width, v * depth, 0);
        low = Math.min(low, groundAt(x, z));
      }
    return low;
  };
  const record = (
    fr: Frame,
    yaw: number,
    width: number,
    depth: number,
    eaves: number,
    baseY: number,
    rest: Pick<TownHouse, 'style' | 'rise' | 'wall' | 'roof' | 'front' | 'chimneys' | 'seed'>
  ) => {
    const footY = Math.min(baseY, lowest(fr, width, depth));
    houses.push({
      x: fr.x,
      z: fr.z,
      yaw,
      width,
      depth,
      eaves,
      baseY,
      footY,
      ridgeAlongR: true,
      sides: rest.front,
      flag: 0,
      ...rest,
    });
    plots.push({ x: fr.x, z: fr.z, yaw, width, depth });
    patches.push({ x: fr.x, z: fr.z, half: [width / 2, depth / 2], yaw, kind: 'shade' });
    return footY;
  };
  /** The base course, from under the lowest ground up to the floor. */
  const footings = (
    fr: Frame,
    w: number,
    d: number,
    foot: number,
    floor: number,
    tint: THREE.Color
  ) =>
    box(
      out,
      fr,
      w + 0.16,
      d + 0.16,
      foot - 0.8,
      floor + 0.35,
      tint,
      STONEWORK,
      0.5,
      floor + 1.6 - foot,
      foot - 0.8,
      null
    );

  /**
   * A hedge: leaf in the grove's own mesh, or one body in the town's.
   */
  const hedge = (line: ReadonlyArray<[number, number]>, height: number, key: number) => {
    // ART endHills: this branch goes when endHills is on for good.
    if (!END_HILLS) {
      hedgerow(out, line, height * 0.85, colour(HEDGE), groundAt, key);
      return;
    }
    const run: Array<HedgeRun[number]> = [];
    line.forEach(([x, z], i) => {
      const [x0, z0] = line[Math.max(0, i - 1)];
      const steps = i ? Math.max(1, Math.round(Math.hypot(x - x0, z - z0) / 2.6)) : 1;
      for (let k = 1; k <= steps; k++)
        run.push({
          x: x0 + ((x - x0) * k) / steps,
          z: z0 + ((z - z0) * k) / steps,
          height: height * (0.85 + 0.35 * rand(key * 7 + run.length, 40)),
          width: 1.2 + 0.4 * rand(key * 7 + run.length, 41),
        });
    });
    hedges.push(run);
  };

  // THE TERRACES. One wall, one roof and one height from end to end, stepping with the
  // street; a stack on every second party wall. A house now and then has been limewashed
  // or slated again since.
  TOWN_TERRACES.forEach((terrace, t) => {
    const way = ways[terrace.street];
    const climbs = terrace.street === 'high';
    const s0 = climbs ? terrace.from * way.length : lengthAt(way, terrace.from),
      s1 = climbs ? terrace.to * way.length : lengthAt(way, terrace.to);
    const width = (s1 - s0) / terrace.houses;
    const { depth } = terrace;
    for (let i = 0; i < terrace.houses; i++) {
      const key = t * 31 + i;
      const place = along(way, s0 + (i + 0.5) * width);
      const [ux, uz] = place.up;
      const yaw = Math.atan2(-ux, -uz);
      const back = way.half + 0.1 + depth / 2;
      const fr = frameOf(place.x + ux * back, place.z + uz * back, yaw);
      // Two houses to a floor on a level street: a row steps at its stacks, not at every door.
      const pair = i ^ 1;
      const level =
        climbs || pair >= terrace.houses
          ? place.y
          : Math.max(place.y, along(way, s0 + (pair + 0.5) * width).y);
      const floor = level + 0.18;
      const own = climbs ? Math.round(rand(key, 1) * 2) * 0.35 : 0;
      const taller = climbs && i === 1 ? HILL_TOWN.storey : 0;
      const eaves = terrace.eaves + own + taller;
      const rise = (depth / 2) * terrace.pitch;
      const limed = terrace.wall !== LIMEWASH && rand(key, 2) < (climbs ? 0.35 : 0.1);
      const wall = limed ? LIMEWASH : terrace.wall;
      const wallTint = colour(wall, 0.78 * (0.94 + 0.12 * rand(key, 3)));
      const roofTint = colour(terrace.roof, 0.9 + 0.2 * rand(key, 4));
      const shop = rand(key, 5) < (terrace.shops ?? 0);
      // Doors in pairs, so that two houses share a stack and a step.
      const seed = seedWithDoor(i % 2 ? 0 : 1, rand(key, 6));
      const front = shop ? TOWN_KIND.shop : TOWN_KIND.wall;
      const groundFloor =
        terrace.groundFloor ?? (shop ? HILL_TOWN.groundFloor[1] - 0.25 : HILL_TOWN.groundFloor[0]);
      const foot = record(fr, yaw, width, depth, eaves, floor, {
        style: 'gable',
        rise,
        wall,
        roof: terrace.roof,
        front,
        chimneys: 1,
        seed,
      });
      footings(fr, width, depth, foot, floor, colour(terrace.wall, 0.6));
      const bays = Math.max(2, Math.round(width / HILL_TOWN.bay));
      walls(
        out,
        fr,
        width + 0.02,
        depth,
        floor - 0.05,
        floor + eaves,
        floor,
        wallTint,
        [front, TOWN_KIND.wall, TOWN_KIND.wall, TOWN_KIND.wall],
        [bays, 0, bays, 0],
        seed,
        groundFloor
      );
      gabled(
        out,
        fr,
        width,
        depth,
        floor + eaves,
        floor,
        rise,
        roofTint,
        wallTint,
        TOWN_KIND.wall,
        seed
      );
      const brick = colour(terrace.wall === BRICK_BUFF ? BRICK_BUFF : BRICK_DARK, 0.72);
      const ridge = floor + eaves + rise;
      if (i % 2 === 0) stack(out, fr, yaw, width / 2 - 0.1, ridge, brick, 4, key);
      if (i === terrace.houses - 1 && i % 2 === 0)
        stack(out, fr, yaw, -width / 2 + 0.5, ridge, brick, 2, key + 9);
    }
    // Long gardens up the hill behind, a wall or a hedge between every two, a lane's hedge
    // along the top.
    if (!terrace.garden) return;
    const deep = terrace.garden;
    const corner = (s: number, v: number): [number, number] => {
      const p = along(way, s);
      const d = way.half + depth + 0.4 + v;
      return [p.x + p.up[0] * d, p.z + p.up[1] * d];
    };
    const middle = along(way, (s0 + s1) / 2);
    const [gx, gz] = corner((s0 + s1) / 2, deep / 2);
    patches.push({
      x: gx,
      z: gz,
      half: [(s1 - s0) / 2, deep / 2],
      yaw: Math.atan2(-middle.up[0], -middle.up[1]),
      kind: 'garden',
    });
    for (let i = 0; i <= terrace.houses; i += 2) {
      const hedged = rand(t * 17 + i, 7) < 0.5;
      const s = s0 + Math.min(i, terrace.houses) * width;
      if (hedged) hedge([corner(s, 0), corner(s, deep)], 1.5, t * 19 + i);
      else
        boundary(
          out,
          corner(s, 0),
          corner(s, deep),
          1.3,
          0.3,
          TOWN_KIND.stone,
          colour(WALLING, 0.8),
          groundAt,
          t * 19 + i
        );
    }
    hedge([corner(s0, deep), corner(s1, deep)], 1.7, t * 23);
  });

  // THE CHURCH at the head of the High Street: a west tower with a parapet and a spire set
  // back inside it, a nave with its aisle, and the chancel lower beyond.
  {
    const [x, z] = polar(-0.158, 382);
    const yaw = Math.atan2(-x, -z) + 0.12;
    const fr = frameOf(x, z, yaw);
    const stone = colour(STONE_GREY, 0.8),
      dressed = colour(STONE_BUFF, 0.86),
      slate = colour(SLATE_DARK);
    const church: [number, number, number, number] = [
      TOWN_KIND.church,
      TOWN_KIND.church,
      TOWN_KIND.church,
      TOWN_KIND.church,
    ];
    const part = (
      u: number,
      v: number,
      w: number,
      d: number,
      eaves: number,
      rise: number,
      roofHex: string,
      style: TownHouse['style']
    ) => {
      const [px, , pz] = at(fr, u, v, 0);
      const own = frameOf(px, pz, yaw);
      const base = groundAt(x, z) + 0.2;
      const foot = record(own, yaw, w, d, eaves, base, {
        style,
        rise,
        wall: STONE_GREY,
        roof: roofHex,
        front: TOWN_KIND.church,
        chimneys: 0,
        seed: 0.5,
      });
      footings(own, w, d, foot, base, dressed);
      return { own, base };
    };
    const tower = part(-11, 0.4, 5.6, 5.6, 16.5, HILL_TOWN.church.spire, SLATE_DARK, 'spire');
    walls(
      out,
      tower.own,
      5.6,
      5.6,
      tower.base,
      tower.base + 16.5,
      tower.base,
      stone,
      church,
      [1, 1, 1, 1],
      0.5,
      3
    );
    const lead = tower.base + 16.5;
    box(
      out,
      tower.own,
      6,
      6,
      lead - 0.15,
      lead + 1,
      dressed,
      STONEWORK,
      0.5,
      1.15,
      lead - 0.15,
      TOWN_KIND.plain
    );
    for (const [su, sv] of [
      [-1, 1],
      [1, 1],
      [1, -1],
      [-1, -1],
    ]) {
      const [px, , pz] = at(tower.own, su * 2.65, sv * 2.65, 0);
      box(
        out,
        frameOf(px, pz, yaw),
        0.6,
        0.6,
        lead + 0.9,
        lead + 2.3,
        dressed,
        PLAIN,
        0.5,
        99,
        lead - 3,
        TOWN_KIND.plain
      );
      // Buttresses clasp the corners as far as the belfry.
      const [bx, , bz] = at(tower.own, su * 2.75, sv * 2.75, 0);
      box(
        out,
        frameOf(bx, bz, yaw),
        1,
        1,
        tower.base - 1.5,
        tower.base + 11,
        dressed,
        PLAIN,
        0.5,
        99,
        tower.base - 3,
        TOWN_KIND.plain
      );
    }
    const apex: V3 = [tower.own.x, lead + 0.9 + HILL_TOWN.church.spire, tower.own.z];
    const rim = Array.from({ length: 8 }, (_, i): V3 => {
      const a = ((i + 0.5) / 8) * Math.PI * 2;
      return at(tower.own, Math.cos(a) * 2.35, -Math.sin(a) * 2.35, lead + 0.9);
    });
    rim.forEach((a, i) =>
      out.face(
        [a, rim[(i + 1) % 8], apex],
        [
          [0, 0],
          [1.8, 0],
          [0.9, 9.8],
        ],
        slate,
        TOWN_KIND.roof,
        0.5,
        9.8
      )
    );
    const nave = part(0, 0, 17, 7.6, 6.6, 4.6, SLATE_DARK, 'gable');
    walls(
      out,
      nave.own,
      17,
      7.6,
      nave.base,
      nave.base + 6.6,
      nave.base,
      stone,
      church,
      [5, 0, 5, 0],
      0.5,
      3
    );
    gabled(
      out,
      nave.own,
      17,
      7.6,
      nave.base + 6.6,
      nave.base,
      4.6,
      slate,
      stone,
      TOWN_KIND.church,
      0.5
    );
    const aisle = part(0, 5, 15, 2.8, 3.6, 1.6, SLATE_DARK, 'gable');
    walls(
      out,
      aisle.own,
      15,
      2.8,
      aisle.base,
      aisle.base + 3.6,
      aisle.base,
      dressed,
      [TOWN_KIND.church, TOWN_KIND.plain, TOWN_KIND.plain, TOWN_KIND.plain],
      [5, 0, 0, 0],
      0.5,
      3
    );
    const eaves = aisle.base + 3.6;
    out.face(
      [
        at(aisle.own, -7.7, 1.7, eaves - 0.2),
        at(aisle.own, 7.7, 1.7, eaves - 0.2),
        at(aisle.own, 7.7, -1.4, eaves + 1.7),
        at(aisle.own, -7.7, -1.4, eaves + 1.7),
      ],
      [
        [0, 0],
        [15.4, 0],
        [15.4, 3.6],
        [0, 3.6],
      ],
      slate,
      TOWN_KIND.roof,
      0.5,
      3.6,
      -15.4
    );
    const chancel = part(12.4, 0, 8, 6, 4.9, 3.6, SLATE_DARK, 'gable');
    walls(
      out,
      chancel.own,
      8,
      6,
      chancel.base,
      chancel.base + 4.9,
      chancel.base,
      stone,
      church,
      [2, 1, 2, 0],
      0.5,
      3
    );
    gabled(
      out,
      chancel.own,
      8,
      6,
      chancel.base + 4.9,
      chancel.base,
      3.6,
      slate,
      stone,
      TOWN_KIND.church,
      0.5
    );
    // The churchyard wall.
    const yard: Array<[number, number]> = [
      [-17, 9.5],
      [18, 9.5],
      [19, -9],
      [-16, -9],
    ];
    yard.forEach(([u, v], i) => {
      const [u1, v1] = yard[(i + 1) % 4];
      const [ax, , az] = at(fr, u, v, 0),
        [bx, , bz] = at(fr, u1, v1, 0);
      boundary(
        out,
        [ax, az],
        [bx, bz],
        1.2,
        0.35,
        TOWN_KIND.stone,
        colour(WALLING, 0.8),
        groundAt,
        71 + i
      );
    });
  }

  /** A house on its own ground: hipped or gabled, a stack toward either end. */
  const villa = (
    angle: number,
    radius: number,
    turn: number,
    size: readonly [number, number, number],
    hex: { wall: string; roof: string },
    style: 'hip' | 'gable',
    front: number,
    index: number
  ) => {
    const [x, z] = polar(angle, radius);
    const yaw = Math.atan2(-x, -z) + turn;
    const [width, depth, eaves] = size;
    const fr = frameOf(x, z, yaw);
    // Cut in half way up the fall of its own ground.
    const [fx, , fz] = at(fr, 0, depth / 2, 0);
    const floor = groundAt(fx, fz) + 0.55;
    const seed = seedWithDoor(1, rand(index, 8));
    const rise = (depth / 2) * 0.78;
    const foot = record(fr, yaw, width, depth, eaves, floor, {
      style,
      rise,
      wall: hex.wall,
      roof: hex.roof,
      front,
      chimneys: 2,
      seed,
    });
    const wallTint = colour(hex.wall, 0.8);
    footings(fr, width, depth, foot, floor, colour(STONE_GREY, 0.7));
    const bays = Math.round(width / HILL_TOWN.bay),
      deep = Math.round(depth / 3.2);
    const gf = front === TOWN_KIND.shop ? 3.25 : HILL_TOWN.groundFloor[0];
    walls(
      out,
      fr,
      width,
      depth,
      floor - 0.05,
      floor + eaves,
      floor,
      wallTint,
      [front, TOWN_KIND.wall, TOWN_KIND.wall, TOWN_KIND.wall],
      [bays, deep, bays, deep],
      seed,
      gf
    );
    const roofTint = colour(hex.roof);
    if (style === 'gable')
      gabled(
        out,
        fr,
        width,
        depth,
        floor + eaves,
        floor,
        rise,
        roofTint,
        wallTint,
        TOWN_KIND.wall,
        seed
      );
    else
      roof(
        out,
        fr,
        width,
        depth,
        floor + eaves,
        floor,
        'hip',
        true,
        rise,
        roofTint,
        wallTint,
        TOWN_KIND.wall,
        seed,
        0
      );
    for (const side of [-1, 1])
      stack(
        out,
        fr,
        yaw,
        side * width * (style === 'hip' ? 0.2 : 0.46),
        floor + eaves + rise - (style === 'hip' ? 0.2 : 0),
        colour(BRICK_DARK, 0.72),
        3,
        index * 5 + side
      );
  };
  // The inn at the foot of the High Street, the chapel's neighbours, the doctor, the brewer.
  villa(
    -0.257,
    341.4,
    0,
    [12, 8.6, THREE_UP + 0.25],
    { wall: LIMEWASH, roof: SLATE_BLUE },
    'hip',
    TOWN_KIND.shop,
    1
  );
  villa(
    -0.33,
    380,
    0.25,
    [10.5, 8, 6],
    { wall: STONE_BUFF, roof: SLATE_DARK },
    'hip',
    TOWN_KIND.wall,
    2
  );
  villa(
    0.108,
    352,
    -0.2,
    [11, 8, 6],
    { wall: BRICK_BUFF, roof: SLATE_BLUE },
    'hip',
    TOWN_KIND.wall,
    3
  );
  villa(
    -0.262,
    380,
    -0.3,
    [9.5, 7.4, 6],
    { wall: BRICK_RED, roof: SLATE_BLUE },
    'gable',
    TOWN_KIND.wall,
    4
  );

  // THE CHAPEL turns its gable to the valley.
  {
    const [x, z] = polar(-0.037, 366);
    const yaw = Math.atan2(-x, -z);
    const fr = frameOf(x, z, yaw + Math.PI / 2);
    const [fx, fz] = polar(-0.037, 359);
    const floor = groundAt(fx, fz) + 0.6;
    const wall = colour(BRICK_DARK, 0.8);
    const foot = record(fr, yaw + Math.PI / 2, 14, 8.6, 6.4, floor, {
      style: 'gable',
      rise: 4.2,
      wall: BRICK_DARK,
      roof: SLATE_BLUE,
      front: TOWN_KIND.church,
      chimneys: 0,
      seed: 0.5,
    });
    footings(fr, 14, 8.6, foot, floor, colour(STONE_BUFF, 0.7));
    walls(
      out,
      fr,
      14,
      8.6,
      floor,
      floor + 6.4,
      floor,
      wall,
      [TOWN_KIND.church, TOWN_KIND.church, TOWN_KIND.church, TOWN_KIND.church],
      [4, 3, 4, 3],
      0.5,
      3
    );
    gabled(
      out,
      fr,
      14,
      8.6,
      floor + 6.4,
      floor,
      4.2,
      colour(SLATE_BLUE),
      wall,
      TOWN_KIND.church,
      0.5
    );
  }

  // THE OTHER MILL of the valley, a cotton mill: five long floors of windows, its hoist tower
  // and its chimney. At three floors it stood there unseen: from the hall the railway's
  // hillside hides all of it below nine metres.
  {
    const long = 29,
      floors = 5;
    const [x, z] = polar(-0.561, 352);
    const yaw = Math.atan2(-x, -z) + 0.1;
    const fr = frameOf(x, z, yaw);
    const [fx, , fz] = at(fr, 0, 5, 0);
    const floor = groundAt(fx, fz) + 0.5;
    const wall = colour(BRICK_DARK, 0.8);
    const eaves = 3.2 + (floors - 1) * HILL_TOWN.storey;
    const foot = record(fr, yaw, long, 10, eaves, floor, {
      style: 'gable',
      rise: 3.6,
      wall: BRICK_DARK,
      roof: SLATE_DARK,
      front: TOWN_KIND.wall,
      chimneys: 0,
      seed: 0.02,
    });
    footings(fr, long, 10, foot, floor, colour(STONE_GREY, 0.7));
    const plain: [number, number, number, number] = [
      TOWN_KIND.wall,
      TOWN_KIND.wall,
      TOWN_KIND.wall,
      TOWN_KIND.wall,
    ];
    walls(
      out,
      fr,
      long,
      10,
      floor - 0.05,
      floor + eaves,
      floor,
      wall,
      plain,
      [11, 3, 11, 3],
      0.02,
      3.2
    );
    gabled(
      out,
      fr,
      long,
      10,
      floor + eaves,
      floor,
      3.6,
      colour(SLATE_DARK),
      wall,
      TOWN_KIND.wall,
      0.02
    );
    const [hx, , hz] = at(fr, long / 2 - 2.1, 4, 0);
    const hoist = frameOf(hx, hz, yaw);
    const head = floor + eaves + 4.2;
    walls(out, hoist, 4.2, 4.2, floor - 2, head, floor, wall, plain, [1, 1, 1, 1], 0.02, 3.2);
    roof(
      out,
      hoist,
      4.2,
      4.2,
      head,
      floor,
      'hip',
      true,
      2.2,
      colour(SLATE_DARK),
      wall,
      TOWN_KIND.wall,
      0.02,
      0
    );
    // The chimney: eight-sided, drawn in as it rises, with a corbelled head.
    const [cx, , cz] = at(fr, -long / 2 - 3, -3, 0);
    const stem = frameOf(cx, cz, yaw);
    const base = groundAt(cx, cz);
    const drum = (y0: number, r0: number, y1: number, r1: number, tint: THREE.Color) => {
      for (let i = 0; i < 8; i++) {
        const [a0, a1] = [i, i + 1].map((k) => (k / 8) * Math.PI * 2);
        const p = (a: number, r: number, y: number): V3 =>
          at(stem, Math.cos(a) * r, -Math.sin(a) * r, y);
        out.face(
          [p(a0, r0, y0), p(a1, r0, y0), p(a1, r1, y1), p(a0, r1, y1)],
          [
            [0, 3],
            [1, 3],
            [1, 4],
            [0, 4],
          ],
          tint,
          TOWN_KIND.plain,
          0.5,
          99
        );
      }
    };
    const brick = colour(BRICK_DARK, 0.8);
    drum(base - 1, 1.75, base + 31, 1.05, brick);
    drum(base + 30.6, 1.12, base + 31.6, 1.42, brick);
    drum(base + 31.6, 1.42, base + 32.8, 1.32, colour(BRICK_DARK, 0.5));
  }

  for (const way of Object.values(ways)) buildWay(out, way, groundAt);
  PADDOCK_HEDGES.forEach((line, i) =>
    hedge(
      line.map(([angle, radius]) => polar(angle, radius)),
      END_HILLS ? 1.6 + 0.6 * rand(i, 42) : 1.1,
      300 + i
    )
  );

  // THE TREES. Great ones by hand, garden trees behind the rows, thorn and elder along the
  // foot of the lower street's wall.
  const clear = (x: number, z: number, gap: number) =>
    plots.every((p) => {
      const dx = x - p.x,
        dz = z - p.z;
      const c = Math.cos(p.yaw),
        s = Math.sin(p.yaw);
      const u = Math.max(0, Math.abs(c * dx - s * dz) - p.width / 2),
        v = Math.max(0, Math.abs(s * dx + c * dz) - p.depth / 2);
      return Math.hypot(u, v) > gap;
    }) &&
    Object.values(ways).every((way) =>
      way.points.every((p) => Math.hypot(p.x - x, p.z - z) > way.half + Math.min(gap, 1.2) + 1)
    );
  const plant = (x: number, z: number, height: number, wide: number, tone: number) => {
    const form: GroveForm =
      height < 2.6
        ? 'thorn'
        : wide > 1.17
          ? 'oak'
          : height < 6.5
            ? 'maple'
            : wide < 1.06
              ? 'ash'
              : 'lime';
    const ground = groundAt(x, z);
    if (END_HILLS) {
      const scale = height / GROVE_TOP[form];
      trees.push({ x, y: ground - 0.1, z, scale, tone, dress: false, form });
      patches.push({ x, z, radius: groveShade(form) * scale, kind: 'shade' });
      return;
    }
    // ART endHills: from here on goes when endHills is on for good. The one crown there is
    // (5.1 m tall at scale 1, its leaf from 1.6 m up) is set lower, so that it comes down
    // to the grass as a hedge tree's does.
    const scale = height / 4.3;
    trees.push({ x, y: ground - 0.8 * scale, z, scale, tone, dress: false, wide, tall: 1 });
    patches.push({ x, z, radius: 2.1 * scale * wide, kind: 'shade' });
  };
  GREAT_TREES.forEach(([angle, radius, height, wide], i) => {
    const [x, z] = polar(angle, radius);
    for (let k = 0; k < 9; k++) {
      const a = k * 2.4,
        d = k * 0.7;
      const px = x + Math.cos(a) * d,
        pz = z + Math.sin(a) * d;
      if (!clear(px, pz, height * 0.26)) continue;
      plant(px, pz, height, wide, rand(i, 20));
      break;
    }
  });
  TOWN_TERRACES.forEach((terrace, t) => {
    if (!terrace.garden) return;
    const way = ways[terrace.street];
    const s0 = lengthAt(way, terrace.from),
      s1 = lengthAt(way, terrace.to);
    const count = Math.round((s1 - s0) / 9);
    for (let i = 0; i < count; i++) {
      const key = t * 41 + i;
      const p = along(way, s0 + ((i + 0.2 + 0.6 * rand(key, 21)) / count) * (s1 - s0));
      const d = way.half + terrace.depth + 3 + rand(key, 22) * (terrace.garden - 3.5);
      const height = 3.4 + rand(key, 23) ** 2 * 5;
      const x = p.x + p.up[0] * d,
        z = p.z + p.up[1] * d;
      if (clear(x, z, height * 0.2))
        plant(x, z, height, 0.95 + rand(key, 24) * 0.35, rand(key, 25));
    }
  });
  // ART endHills: the paddock hedges' leaf, low crowns set close; the grove grows its own.
  if (!END_HILLS)
    PADDOCK_HEDGES.forEach((line, h) => {
      const ends = line.map(([angle, radius]) => polar(angle, radius));
      for (let i = 1, n = 0; i < ends.length; i++) {
        const [[x0, z0], [x1, z1]] = [ends[i - 1], ends[i]];
        const run = Math.hypot(x1 - x0, z1 - z0);
        for (let s = 1.4; s < run; s += 2.6 + rand(h * 31 + n, 44) * 1.4, n++) {
          const key = h * 31 + n;
          const x = x0 + ((x1 - x0) * s) / run,
            z = z0 + ((z1 - z0) * s) / run;
          const scale = (1.5 + rand(key, 45) ** 2 * 1.5) / 4.3;
          trees.push({
            x,
            y: groundAt(x, z) - 1.5 * scale,
            z,
            scale,
            tone: rand(key, 46),
            dress: false,
            wide: 1.5 + rand(key, 47) * 0.5,
            tall: 1,
          });
        }
      }
    });
  const lower = ways.lower;
  for (
    let s = 6, i = 0;
    s < lower.length - 4;
    s += rand(i, 26) < 0.55 ? 2.5 + rand(i, 31) * 2 : 14 + rand(i, 31) * 16, i++
  ) {
    const p = along(lower, s);
    const d = lower.half + 2.2 + rand(i, 27) * 3;
    const x = p.x - p.up[0] * d,
      z = p.z - p.up[1] * d;
    if (clear(x, z, 0.6))
      plant(x, z, 1.7 + rand(i, 28) ** 2 * 4.5, 1.15 + rand(i, 29) * 0.4, rand(i, 30));
  }
}
