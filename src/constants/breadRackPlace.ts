/**
 * Where the bakers' bread stands at the market (art entry C14): two trays hung on the end of
 * the bread stall's own counter, below its top, so that the seller is seen over them. They
 * stand clear of everybody's way round the square. World metres.
 */
import { stallOf, VILLAGE_X } from './marketLayout';

const { x, z } = stallOf('bread');
/** The stall's own middle; the trays are built in its frame and turn with it. */
export const BREAD_STALL = [x, 0, z] as const;
/** From the stall's middle: where the trays begin and how far they reach. */
export const BREAD_TRAYS = { from: 1.37, to: 2.02, half: 0.68 } as const;

/** They stop the player. */
export const BREAD_RACK_SOLID = {
  id: 'market-bread-rack',
  minX: VILLAGE_X + x - BREAD_TRAYS.half,
  maxX: VILLAGE_X + x + BREAD_TRAYS.half,
  minZ: z + BREAD_TRAYS.from - 0.02,
  maxZ: z + BREAD_TRAYS.to + 0.08,
} as const;
