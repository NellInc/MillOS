/**
 * The bridge that carries the wheat pipes from the silos to the mill (art entry finYard).
 * Numbers only: `components/exterior/pipeBridge.ts` draws it, `utils/walkingObstacles.ts`
 * keeps walkers out of its legs. The pipes were there first and do not move for it.
 */
export const PIPE_BRIDGE = {
  /** The hall's outer wall, and the gap between two silos, where the last pipe still runs level. */
  from: 40.35,
  to: 62,
  /** Half way between the first pipe and the fourth (`SPOUT_FAN.intake`). */
  middleZ: 26.695,
  /** Two trestles: clear of the tipping bay (x 50 to 54.6, from z 39) and of the crane way. */
  trestles: [46.6, 53.4],
  /** Half the spread of a trestle's legs along z, on the ground and under the cap. */
  foot: 1.15,
  head: 0.66,
} as const;

/** Each foot's concrete pad, half a side. */
export const PIPE_BRIDGE_PAD = 0.24;

export const PIPE_BRIDGE_SOLIDS = PIPE_BRIDGE.trestles.flatMap((x, i) =>
  [-1, 1].map((side) => ({
    id: `pipe-bridge-${i}-${side < 0 ? 'back' : 'front'}`,
    minX: x - PIPE_BRIDGE_PAD,
    maxX: x + PIPE_BRIDGE_PAD,
    minZ: PIPE_BRIDGE.middleZ + side * PIPE_BRIDGE.foot - PIPE_BRIDGE_PAD,
    maxZ: PIPE_BRIDGE.middleZ + side * PIPE_BRIDGE.foot + PIPE_BRIDGE_PAD,
  }))
);
