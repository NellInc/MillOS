/**
 * How a pallet stands in its marked place (art entry finYard): set down by a fork truck,
 * so a few degrees out of true and a hand's breadth off its spot, always the same for the
 * same place. Drawing only: the plant's stock and its places are untouched (D-060).
 */
import { STAGING_LAYOUT } from './palletStagingLayout';

const part = (n: number) => n - Math.floor(n);

/** Turn in radians (within 6 degrees) and shift in metres (within 10 cm) of staged pallet `index`. */
export function stagedPalletSettle(index: number): { turn: number; dx: number; dz: number } {
  const column = index % STAGING_LAYOUT.columns;
  const row = Math.floor(index / STAGING_LAYOUT.columns);
  // Steps that never come near a whole turn, so no two neighbours along or across lie parallel.
  const turn = (part(0.31 + column * 0.618 + row * 0.382) - 0.5) * 2 * ((6 * Math.PI) / 180);
  return {
    turn,
    dx: (part(0.17 + column * 0.414 + row * 0.732) - 0.5) * 0.2,
    dz: (part(0.53 + column * 0.236 + row * 0.449) - 0.5) * 0.2,
  };
}
