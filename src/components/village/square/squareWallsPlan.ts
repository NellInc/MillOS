/**
 * WHAT CLOSES THE SQUARE BETWEEN ITS HOUSES (F2): garden walls, two gateways, the
 * churchyard railings and the yards behind the shops. Village frame, in metres.
 *
 * Every way that people walk stays open and level: the allotment's path (z 9), the
 * canal path (z 12), the high street's axis to the church (x 0), the alley to the
 * pub's court, and the stepping stones round the allotment's corner.
 *
 * No three.js here: `walkingObstacles.ts` reads this file.
 */
import { END_SQUARE } from './endSquare';

export interface PlanBox {
  readonly id: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/** The brick wall before the allotment, from the tea rooms to the town hall's corner. */
export const GARDEN_WALL = {
  x: -18.05,
  half: 0.17,
  from: 2.9,
  /** Three metres high as far as here, behind the market shelter; then it comes down. */
  high: 7.05,
  /** The allotment's gateway: clear between its piers. */
  gate: [7.9, 10.1],
  /** Where the stepping stones pass. */
  gap: [14.9, 16.8],
  to: 17.35,
  pier: 0.23,
} as const;

/** A tiled lean-to on oak posts against that wall, open to the square. */
export const MARKET_SHELTER = {
  from: 3.12,
  to: 7.02,
  /** The posts' line, and the eaves beyond it. */
  posts: -16.55,
  eaves: -16.22,
  post: 0.08,
  bench: { from: 3.5, to: 6.1, x: -17.42 },
} as const;

/** The stepped gateway between the ironmonger's and the wall of the pub's court. */
export const PUB_GATEWAY = {
  x: -17.64,
  thick: 0.36,
  from: -7.74,
  // Let into the ironmonger's side wall: end to end with it, the sky showed in the joint.
  to: END_SQUARE ? -4.66 : -4.72,
  halfWidth: 0.85,
  spring: 1.8,
  height: 2.65,
} as const;

/** The gateway over the canal path, beside the baker's. */
export const WHARF_GATEWAY = {
  x: 17.86,
  thick: 0.46,
  middle: 12,
  half: 2.4,
  halfWidth: 1.66,
  spring: 2.15,
  height: 3.4,
  /** The lower walls to either side: to the baker's, and to a last pier by the pond. */
  wallX: 18.09,
  from: 7.62,
  to: 17.25,
} as const;

/** Railings on a dwarf wall before the church, with a wide gateway on the high street's axis. */
export const CHURCH_RAILING = {
  z: -12.74,
  half: 0.15,
  /** The gate piers' middles, and the last piers beside the two streets. */
  gate: 2.35,
  gatePier: 0.29,
  end: 9.85,
  middle: 6.1,
  pier: 0.22,
} as const;

export interface Yard {
  readonly id: 'butcher' | 'baker' | 'west';
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  /** The house's back wall is on this side. */
  readonly house: 'west' | 'east';
  /** Gate in the far wall: where it begins and ends. */
  readonly gate: readonly [number, number];
}
export const YARD_WALL = 0.12;
/** Walled yards at the back doors. Everything that stood behind the shops stays outside them. */
export const SQUARE_YARDS: readonly Yard[] = [
  {
    id: 'butcher',
    minX: 22.3,
    maxX: 25.2,
    minZ: -12.62,
    maxZ: -10.28,
    house: 'west',
    gate: [-11.9, -10.95],
  },
  { id: 'baker', minX: 22.3, maxX: 25.1, minZ: 5.72, maxZ: 7.72, house: 'west', gate: [6.1, 7.05] },
  {
    id: 'west',
    minX: -26.1,
    maxX: -22.75,
    minZ: -4.5,
    maxZ: 2.74,
    house: 'east',
    gate: [0.5, 1.45],
  },
];
/** The wall between the ironmonger's half of the west yard and the tea rooms'. */
export const WEST_PARTY_WALL = -1.05;

/** The stores and stacks inside the yards, against their walls. */
export const YARD_STANDS: readonly PlanBox[] = [
  { id: 'butcher-store', minX: 23.95, maxX: 25.2, minZ: -10.98, maxZ: -10.28 },
  { id: 'baker-woodstack', minX: 23.2, maxX: 24.7, minZ: 5.72, maxZ: 6.02 },
  { id: 'ironmonger-store', minX: -26.1, maxX: -24.55, minZ: -4.5, maxZ: -3.1 },
  { id: 'tearooms-coal', minX: -24.3, maxX: -23.2, minZ: -1.05, maxZ: -0.35 },
];

const box = (id: string, minX: number, maxX: number, minZ: number, maxZ: number): PlanBox => ({
  id,
  minX,
  maxX,
  minZ,
  maxZ,
});

/**
 * Behind the east row (endSquare): the way from the arch to the canal, whose slabs keep the beat
 * of those before the arch, the dug bed on one side of it and the wash on the other.
 */
export const BACK_PATH = {
  first: 27.09,
  pitch: 1.16,
  count: 5,
  z: -2.5,
  minX: 26.6,
  maxX: 32.25,
  minZ: -3.3,
  maxZ: -1.7,
} as const;
export const BACK_BED = { minX: 27.9, maxX: 31.5, minZ: 0.2, maxZ: 3.4 } as const;
export const BACK_WASH = { minX: 27.6, maxX: 31.6, z: -5.3 } as const;

/** What nobody walks through. Everything drawn at walking height stands inside one of these. */
export const SQUARE_WALL_SOLIDS: readonly PlanBox[] = (() => {
  const g = GARDEN_WALL,
    m = MARKET_SHELTER,
    p = PUB_GATEWAY,
    w = WHARF_GATEWAY,
    c = CHURCH_RAILING;
  const [gx0, gx1] = [g.x - g.half - 0.05, g.x + g.half + 0.05];
  const [px0, px1] = [g.x - g.pier - 0.04, g.x + g.pier + 0.04];
  const middle = (p.from + p.to) / 2;
  return [
    box('garden-wall-south', gx0, gx1, g.from, g.gate[0]),
    box('garden-pier-south', px0, px1, g.gate[0] - 2 * g.pier, g.gate[0]),
    box('garden-pier-north', px0, px1, g.gate[1], g.gate[1] + 2 * g.pier),
    box('garden-wall-north', gx0, gx1, g.gate[1], g.gap[0]),
    box('garden-pier-gap', px0, px1, g.gap[0] - 2 * g.pier, g.gap[0]),
    box('garden-wall-end', px0, px1, g.gap[1], g.to),
    ...shelterPosts().map((z, i) =>
      box(`shelter-post-${i}`, m.posts - 0.14, m.posts + 0.14, z - 0.14, z + 0.14)
    ),
    box('shelter-bench', g.x + g.half, m.bench.x + 0.06, m.bench.from, m.bench.to),
    box('shelter-barrels', g.x + g.half, -17.2, 6.2, m.to - 0.2),
    box('pub-gateway-south', p.x - p.thick - 0.05, p.x + 0.1, p.from, middle - p.halfWidth),
    box('pub-gateway-north', p.x - p.thick - 0.05, p.x + 0.1, middle + p.halfWidth, p.to),
    box('wharf-wall-south', w.wallX - 0.22, w.wallX + 0.22, w.from, w.middle - w.half),
    box(
      'wharf-gate-south',
      w.x - 0.1,
      w.x + w.thick + 0.1,
      w.middle - w.half,
      w.middle - w.halfWidth
    ),
    box(
      'wharf-gate-north',
      w.x - 0.1,
      w.x + w.thick + 0.1,
      w.middle + w.halfWidth,
      w.middle + w.half
    ),
    box('wharf-wall-north', w.wallX - 0.28, w.wallX + 0.28, w.middle + w.half, w.to),
    ...([-1, 1] as const).map((s) =>
      box(
        `church-railing-${s < 0 ? 'west' : 'east'}`,
        s < 0 ? -c.end - c.pier - 0.04 : c.gate - c.gatePier,
        s < 0 ? -c.gate + c.gatePier : c.end + c.pier + 0.04,
        c.z - c.gatePier,
        c.z + c.gatePier
      )
    ),
    // Every yard gate is shut: a yard is one solid, so nobody drops into it from its wall.
    ...SQUARE_YARDS.map(({ id, minX, maxX, minZ, maxZ, house }) =>
      box(
        `${id}-yard`,
        house === 'west' ? minX : minX - 0.3,
        house === 'west' ? maxX + YARD_WALL + 0.05 : maxX,
        minZ - 0.27,
        maxZ + 0.27
      )
    ),
    ...(END_SQUARE
      ? [
          box('back-bed', BACK_BED.minX, BACK_BED.maxX, BACK_BED.minZ, BACK_BED.maxZ),
          box('back-wash', BACK_WASH.minX, BACK_WASH.maxX, BACK_WASH.z - 0.12, BACK_WASH.z + 0.12),
        ]
      : []),
  ];
})();

/** The shelter's four posts, along the wall. */
export function shelterPosts(): number[] {
  const { from, to } = MARKET_SHELTER;
  return [0, 1, 2, 3].map((i) => from + 0.12 + ((to - from - 0.24) * i) / 3);
}

const rect = (minX: number, maxX: number, minZ: number, maxZ: number) => ({
  x: (minX + maxX) / 2,
  z: (minZ + maxZ) / 2,
  halfX: (maxX - minX) / 2,
  halfZ: (maxZ - minZ) / 2,
});

/** Setts under the shelter and through both gateways. */
export const SQUARE_WALL_PAVING = [rect(-18, -15.5, 2.8, 8.1), rect(-19.2, -15.5, -7.6, -4.9)];

/** Nothing grows through a wall, nor in a paved yard. */
export const SQUARE_WALL_SWEPT = [
  rect(-18.6, -16.1, GARDEN_WALL.from, GARDEN_WALL.to),
  rect(-19.4, -17.2, PUB_GATEWAY.from, PUB_GATEWAY.to),
  rect(17.5, 18.7, WHARF_GATEWAY.from, WHARF_GATEWAY.to),
  rect(-10.3, -1.9, CHURCH_RAILING.z - 0.55, CHURCH_RAILING.z + 0.55),
  rect(1.9, 10.3, CHURCH_RAILING.z - 0.55, CHURCH_RAILING.z + 0.55),
  ...SQUARE_YARDS.map((y) => rect(y.minX - 0.4, y.maxX + 0.4, y.minZ - 0.4, y.maxZ + 0.4)),
  ...(END_SQUARE
    ? [BACK_PATH, BACK_BED].map((b) => rect(b.minX, b.maxX, b.minZ - 0.1, b.maxZ + 0.1))
    : []),
];
