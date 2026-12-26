/**
 * The coaches of the branch train with real windows (D15): where everything in
 * them is, in a coach's own metres. +z ahead, +x to the left, y 0 at the top of
 * the rail. The platform is always on the left: the train keeps to it whichever
 * way she runs.
 *
 * Six bays, each with a window on either side, a table under the window and a
 * seat at each end of the table; a vestibule with the doors at both ends.
 * No three.js here: the shell, the saloon, the passengers and the test read the
 * same numbers.
 */
export const COACH = {
  /** Half the length of the body, without gangways and buffers. */
  end: 6.85,
  /** The side's outer face, and the wall's inner one. */
  side: 1.33,
  wall: 1.27,
  floor: 1.3,
  /** Maroon below this line, cream above it. */
  waist: 2.03,
  cornice: 3.36,
  bay: 1.9,
  bays: [-4.75, -2.85, -0.95, 0.95, 2.85, 4.75],
  window: { half: 0.74, sill: 2.13, head: 3.12, bar: 2.9 },
  door: { z: 6.31, half: 0.4, light: 0.25, sill: 2.22, head: 3.06 },
  /** The wall between the saloon and each vestibule, and half its doorway. */
  partition: 5.72,
  gangway: 0.38,
  table: { x0: 0.64, x1: 1.25, half: 0.3, top: 2.03 },
  lamp: { x: 1.09, y: 2.03 },
  /** Cushion top above the floor, and how far a sitter's root is from the bay's middle. */
  seat: { height: 0.46, x0: 0.36, x1: 1.25, depth: 0.52, root: 0.6, sitter: 0.94 },
  rack: 3.2,
  ceiling: 3.72,
} as const;

/** Metres from the nearest coach at which her panes start to close, and are shut. */
export const PANES_CLOSING = 52;
export const PANES_SHUT = 68;
