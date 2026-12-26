/**
 * THE MARKET IN THE SQUARE (art entry C10), as somebody on foot meets it: the
 * four stalls, both sides of each counter, and what stands about between them.
 * Metres in the village's own frame, which is the world's moved along x.
 */
export const VILLAGE_X = -190;

export type StallId = 'greens' | 'cheese' | 'bread' | 'harvest';
export interface MarketStall {
  readonly id: StallId;
  readonly x: number;
  readonly z: number;
  /** Where the seller stands, facing +x over the counter, and where a customer does, facing -x. */
  readonly seller: readonly [number, number];
  readonly customer: readonly [number, number];
}
/** Half the counter across and along, and the height of its boards. */
export const COUNTER = { halfAcross: 0.7, halfAlong: 1.35, top: 0.93 } as const;
/** Behind the cheese stall and at one end of its front: a lower board, for somebody seated. */
export const LOW_LEDGE = { top: 0.75, deep: 0.4, seller: 10.62, customer: 9.5 } as const;

const REACH = 0.84;
export const MARKET_STALLS: readonly MarketStall[] = [
  { id: 'greens', x: -8, z: 10, seller: [-8 - REACH, 10.3], customer: [-8 + REACH, 10.54] },
  { id: 'cheese', x: 8, z: 10, seller: [6.62, LOW_LEDGE.seller], customer: [9.6, 9.6] },
  { id: 'bread', x: -8, z: 2, seller: [-8 - REACH, 2.5], customer: [-8 + REACH, 2.74] },
  { id: 'harvest', x: 8, z: 2, seller: [8 - REACH, 1.72], customer: [8 + REACH, 1.96] },
];
export const stallOf = (id: StallId) => MARKET_STALLS.find((stall) => stall.id === id)!;

/** What a walker goes round, as circles: read off the square from above. */
export const SQUARE_THINGS: readonly (readonly [x: number, z: number, radius: number])[] = [
  [0, 6, 1.6], // the fountain's kerb
  [-10, -5, 1.95], // the wishing well and its paving
  [3.1, 2.9, 0.42],
  [-3.1, 2.9, 0.42],
  [3.1, 9.1, 0.42],
  [-3.1, 9.1, 0.42],
  [4.6, 7.66, 0.36],
  [-4.6, 7.66, 0.36],
  [4.5, 4.45, 0.27],
  [2.3, 1.5, 0.14],
  [-2.3, 1.5, 0.14],
  [2.3, 10.5, 0.14],
  [-2.3, 10.5, 0.14],
  [1.35, -0.1, 0.45],
  [6.75, -1.5, 0.95],
  [5.9, 1.65, 0.55],
  [5.85, 9.6, 0.55],
  [-5.85, 9.6, 0.55],
  [-5.85, 2.45, 0.55],
  [-6.55, 0.55, 0.55],
  [-7.5, 0.15, 0.5],
  [-6.05, -0.4, 0.4],
  [8.45, 4.5, 0.75],
  [10.95, 7.05, 0.2],
];

/** The counters and the fountain stop the player. World metres. */
export const MARKET_SOLIDS = [
  ...MARKET_STALLS.map(({ id, x, z }) => ({
    id: `market-${id}`,
    minX: VILLAGE_X + x - COUNTER.halfAcross,
    maxX: VILLAGE_X + x + COUNTER.halfAcross,
    minZ: z - COUNTER.halfAlong,
    maxZ: z + COUNTER.halfAlong,
  })),
  {
    id: 'market-fountain',
    minX: VILLAGE_X - 1.42,
    maxX: VILLAGE_X + 1.42,
    minZ: 6 - 1.42,
    maxZ: 6 + 1.42,
  },
] as const;
