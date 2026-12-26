/**
 * The sizes of the pallets, their sacks and the props that handle them, as plain
 * numbers. `flourSacks.ts` and `LoadingProps.tsx` build shapes and paint pictures as
 * they are read, so a file that loads before the first picture (the walker's obstacles,
 * the yard's layout) takes its numbers from here (`firstFile.test.ts`).
 */
export const FLOUR_SACK_HEIGHT = 0.3;

/**
 * One stable stack shared by the forklift detail tiers. The load stays within
 * the original 0.9 x 0.8 m pallet footprint; its bottom remains on the same
 * carrier datum. Working if six layers sit on the deck without intersecting,
 * and the existing mast transform moves timber, cloth and ink together.
 */
export const PALLET_SACK_LAYOUT = Array.from({ length: 6 }, (_, layer) => {
  const crossBond = layer % 2 === 1;
  // Cross-bonded courses bridge the seam below. Millimetre-scale offsets keep
  // soft shoulders from reading as identical columns without leaning the load.
  const settle = [0, 0.004, -0.003, 0.002, -0.004, 0][layer];
  return [-1, 1].map((side) => ({
    position: [
      crossBond ? settle : side * 0.225,
      0.15 + layer * 0.18,
      crossBond ? side * 0.2 : settle,
    ] as const,
    scale: [crossBond ? 0.64 : 0.74, 0.18 / FLOUR_SACK_HEIGHT, crossBond ? 0.97 : 0.87] as const,
    rotationY: crossBond ? Math.PI / 2 : 0,
  }));
}).flat();

/** The staged-pallet scale: 1.26 x 1.12 m pallets, as in the dispatch box. */
export const LOAD_SCALE = 1.4;
/**
 * The unit pallet runs y -0.06 to 0.06 (feet to deck), 0.9 x 0.8 in plan; the
 * sacks sit on its deck. Lifted 0.06 x scale, as in the dispatch box, its feet
 * stand on the floor.
 */
export const PALLET_LIFT = 0.06 * LOAD_SCALE;
/** One empty pallet's height, and the deck top of a pallet on the floor. */
export const PALLET_HEIGHT = 0.12 * LOAD_SCALE;
/** Height of a full 12-sack load including its pallet. */
export const LOADED_PALLET_HEIGHT =
  PALLET_LIFT + (Math.max(...PALLET_SACK_LAYOUT.map((bag) => bag.position[1])) + 0.09) * LOAD_SCALE;

/** Plan half-extents (x, z) of each prop in its own frame, metres. */
export const LOADING_PROP_FOOTPRINT = {
  pallet: [0.63, 0.56],
  palletJack: [0.3, 0.95],
  wheelChocks: [0.45, 0.2],
  dockBoard: [0.8, 0.35],
  spillKit: [0.4, 0.4],
} as const;

/**
 * Height of each prop's top above its own floor, metres, so a layout can be
 * checked as the camera sees it and not only in plan. The jack's is its tiller
 * grip (0.44 + 1.05 cos 0.38); the dock board's is its leaned top edge; a
 * stack's depends on its count (`palletStackHeight`).
 */
export const LOADING_PROP_HEIGHT = {
  load: LOADED_PALLET_HEIGHT,
  palletJack: 1.42,
  wheelChocks: 0.16,
  dockBoard: 1.0,
  spillKit: 0.975,
} as const;

/** Top of an `EmptyPalletStack` of `count` pallets. */
export const palletStackHeight = (count: number) => PALLET_LIFT + (count - 0.5) * PALLET_HEIGHT;
