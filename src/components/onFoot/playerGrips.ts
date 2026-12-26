/**
 * What the player's hands do (art entry H2), as plain numbers in radians: three
 * joints for each finger from the first to the little one, how far the fingers
 * stand apart, how far the thumb has come round to face the palm, and the bend
 * of its three joints. No two fingers bend alike, and no two hands hang alike.
 */
export const GRIP_SIZE = 17;
export type Grip = Float32Array;
type Bends = readonly [knuckle: number, middle: number, end: number];

const grip = (
  fingers: readonly [Bends, Bends, Bends, Bends],
  apart: number,
  opposed: number,
  thumb: Bends
): Grip => new Float32Array([...fingers.flat(), apart, opposed, ...thumb]);
/** The first finger's bend, and how much more each of the others has. */
const row = (first: Bends, more: number): [Bends, Bends, Bends, Bends] =>
  [0, 1, 2, 3].map(
    (i): Bends => [first[0] + more * i, first[1] + more * i * 0.8, first[2] + more * i * 0.3]
  ) as [Bends, Bends, Bends, Bends];

export const GRIPS = {
  hangLeft: grip(row([0.3, 0.52, 0.3], 0.1), 0.03, 0.42, [0.1, 0.18, 0.22]),
  hangRight: grip(row([0.46, 0.7, 0.36], 0.09), 0.02, 0.6, [0.16, 0.26, 0.3]),
  fist: grip(row([1.15, 1.35, 0.7], 0.05), 0, 0.95, [0.2, 0.5, 0.5]),
  /** On its way to something. */
  open: grip(row([0.1, 0.2, 0.14], 0.03), 0.09, 0.2, [0, 0.05, 0.1]),
  // The next three are worked out, finger by finger, to touch and not to sink in
  // (`jobs/on-foot/h3-fit.ts`), at the distances `PlayerPose.place` keeps from them.
  /** Laid over a broad top. */
  ledge: grip(
    [
      [0.03, 0, 0],
      [0, 0, 0],
      [0.02, 0, 0],
      [0.1, 0, 0],
    ],
    0.1,
    0.05,
    [-0.06, 0, 0.04]
  ),
  /** Over a tube five centimetres thick. */
  rail: grip(
    [
      [0.64, 0.86, 0.4],
      [0.75, 0.96, 0.44],
      [0.65, 0.87, 0.47],
      [0.4, 0.69, 0.27],
    ],
    0.02,
    0.7,
    [0.1, 0.4, 0.4]
  ),
  /** Right round a handle or a rung. */
  bar: grip(
    [
      [0.9, 1.1, 0.5],
      [1.04, 1.2, 0.53],
      [0.89, 1.17, 0.48],
      [0.58, 0.92, 0.39],
    ],
    0,
    1.1,
    [0.15, 0.45, 0.5]
  ),
  /** Flat against something. */
  face: grip(row([-0.05, 0.06, 0.05], 0.02), 0.1, -0.05, [-0.08, 0.02, 0.05]),
  lapLeft: grip(row([0.2, 0.3, 0.2], 0.07), 0.07, 0.15, [0.02, 0.12, 0.18]),
  lapRight: grip(row([0.34, 0.44, 0.26], 0.08), 0.03, 0.4, [0.1, 0.2, 0.24]),
  rim: grip(row([0.95, 1.2, 0.7], 0.05), 0, 0.3, [0.1, 0.2, 0.2]),
} as const satisfies Record<string, Grip>;

/** Takes `into` the given share of the way to another grip. */
export function mixGrip(into: Grip, to: Grip, share: number): void {
  for (let i = 0; i < GRIP_SIZE; i += 1) into[i] += (to[i] - into[i]) * share;
}
