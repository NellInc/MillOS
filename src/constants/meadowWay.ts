import { artOn } from '../runtime/artSwitches';

/**
 * Surveyed gaps in the valley verges. The bus steers down the middle; both
 * flared junctions, the turning disc and the two accessible landings stay open.
 * Only masonry, timber, trunks and iron are solid. Low sowings are traversable.
 */
export const WAY_TREES = [
  // West bank, either side of the opening for the shop walk.
  [5.5, 193.5, 1.53],
  [6.35, 186.4, 1.63],
  [3.6, 180.1, 2.04],
  [6.25, 170.4, 1.95],
  [4.3, 162, 1.14],
  [7.06, 154, 1.72],
  // Staggered to frame the sails through the coach windows.
  [33.6, 194.7, 1.44],
  [31.2, 185.4, 1.72],
  [36.6, 180.8, 1.01],
  [32.7, 167.3, 1.91],
  [34.28, 146.7, 1.19],
  // The station pavement is the sight line to the clock. Alternate canopies
  // with gaps for the two farm paths; no planting on the bus turning disc.
  // Over the way it leaves the arriving visitor the mill, its sign and its clock.
  // ART finWater: the old place goes when finWater is on for good.
  artOn('finWater') ? [47.2, 112.3, 1.37] : [31.86, 101.92, 1.37],
  [45.2, 100.2, 1.38],
  [44.42, 107.3, 1.86],
  [45.4, 122.34, 1.45],
  [44.36, 129.7, 1.73],
  [46.5, 137.9, 1.24],
  [46.78, 142, 1.63],
  [44.6, 146.7, 1.91],
] as const;

export const WAY_RAILS = [
  // x, first and last post, side towards the road, optional narrower border.
  [8.62, 151.6, 171.9, 1],
  [8.45, 184.55, 195.7, 1],
  [30.15, 164.9, 174.5, -1],
  [30.25, 179.2, 193.4, -1],
  // Behind the timetable, leaving the chair-width return round its east side.
  [32.7, 143.4, 147.4, -1, 0.26],
  [43.1, 99.3, 108.6, -1],
  [43.1, 138.4, 147.5, -1],
] as const;

// The stonework curves back onto the farm at both entrances. Ends are
// measured to the centres of the gateposts, rather than the end of the cap.
export const FARM_GATES = [
  [43.12, 121.49, 123.2],
  [43.12, 126.8, 132.2],
  [43.12, 135.8, 137.89],
] as const;

export const WAY_LAMPS = [
  // The arms sweep over the flower borders, clear of the carriageway.
  [10.52, 188.46, 1],
  [10.48, 172.17, 1],
  [10.52, 154.28, 1],
  [29.82, 190.5, -1],
  [29.85, 169.3, -1],
  [29.75, 146.12, -1],
  [32.4, 131.1, 1],
  // ART A15: the old place, inside the weighbridge's office, goes when A15 is on for good.
  artOn('A15') ? [32.62, 118.9, 1] : [32.62, 110.9, 1],
  [32.54, 98, 1],
  [42.25, 122, -1],
  [42.35, 137.5, -1],
  [42.17, 104.51, -1],
] as const;

// Leave a full metre behind the last planter for the return to the lift.
export const MILL_NORTH_BORDER_X = 28.66;
// The top of the flush lift apron, past the tactile strip. The road marking
// datum here would put the entire blue enamel square under the flagstones.
export const MILL_BOARDING_MARK = [28.44, 0, 137.19] as const;
export const MILL_CYCLE_POST = { x: 28.1, z: 143.15 } as const;
export const MILL_LITTER_BIN = { x: 30.02, z: 142.54 } as const;
export const MILL_CYCLE_STAND = {
  x: 28.95,
  z: 143.09,
  top: 0.05,
  scale: 0.875,
  lean: 0.155,
} as const;
// Keep the base off the rack's flagstone and out of the first planter.
export const MILL_VERGE_LANTERNS = [
  [28.35, 136.18, 1],
  [28.22, 143.925, -1],
] as const;

// createBusStopCivicCraftGeometry and createBusStopVergeCraftGeometry,
// Mill Gate. X, Z, half width, half depth
// and the flagstone the fitting stands on. The 2 cm slots between successive
// planters admit neither a wheel nor a foot. The sign arms are overhead.
export const MILL_STOP_FITTINGS = [
  ['grit-bin', 29.13, 127.35, 0.44, 0.53, 0.03],
  ['seat', 29.05, 129.6, 0.23, 0.83, 0.04],
  ['fingerpost', 28.85, 131.35, 0.15, 0.15, 0.03],
  ['north-bed', MILL_NORTH_BORDER_X, 133.92, 0.61, 1.97, 0.03],
  ['north-lantern', MILL_VERGE_LANTERNS[0][0], MILL_VERGE_LANTERNS[0][1], 0.21, 0.21, 0.03],
  ['postbox', 28.9, 136.22, 0.26, 0.26, 0.05],
  ['stop-flag', 27.65, 136.08, 0.135, 0.23, 0.04],
  ['rail', 30.18, 140, 0.03, 2.09, 0.044],
  ['bin', MILL_LITTER_BIN.x, MILL_LITTER_BIN.z, 0.28, 0.28, MILL_CYCLE_STAND.top],
  ['cycle-post', MILL_CYCLE_POST.x, MILL_CYCLE_POST.z, 0.115, 0.115, MILL_CYCLE_STAND.top],
  [
    'cycles',
    MILL_CYCLE_STAND.x + MILL_CYCLE_STAND.lean,
    MILL_CYCLE_STAND.z,
    0.81,
    0.89,
    MILL_CYCLE_STAND.top,
  ],
  ['south-lantern', MILL_VERGE_LANTERNS[1][0], MILL_VERGE_LANTERNS[1][1], 0.21, 0.21, 0.03],
  // The angled timetable's broadest section is the sloping glazed face.
  ['timetable', 30.55, 144.45, 0.5, 0.56, 0.03],
  ['south-bed', 28.9, 147.44, 0.61, 3.29, 0.03],
  ['bollard', 28.35, 151.1, 0.15, 0.15, 0.03],
] as const;

function bounds(id: string, x: number, start: number, end: number, r: number) {
  return { id, minX: x - r, maxX: x + r, minZ: start - r, maxZ: end + r };
}

// West edge of the gravel walk. Four party-wall plots share a building
// line; the stall boards stop short of the full 2.4 m crossing approach.
export const MEADOW_ROW = { back: -11.4, front: -4, start: 148, bay: 6, count: 4 } as const;
/** Under the roofs of the row and of the house at its end. */
export const inMeadowRow = (x: number, z: number) =>
  x > MEADOW_ROW.back &&
  x < MEADOW_ROW.front + 0.2 &&
  z > MEADOW_ROW.start - 4.2 &&
  z < MEADOW_ROW.start + MEADOW_ROW.count * MEADOW_ROW.bay;
export const MEADOW_HOME_START = [-2, MEADOW_ROW.start - 2] as const;
export const MEADOW_SEAT = { x: 0.3, z: 158 } as const;
// The Daily Loaf has an open, 1.24 m level entrance between the two pilasters.
export const BAKERY = {
  left: MEADOW_ROW.start + 0.36,
  right: MEADOW_ROW.start + 1.6,
  end: MEADOW_ROW.start + MEADOW_ROW.bay,
  counter: MEADOW_ROW.back + 1.54,
} as const;
export const MEADOW_ROW_SOLIDS = [
  {
    id: 'meadow-terrace',
    minX: MEADOW_ROW.back - 0.16,
    maxX: MEADOW_ROW.front + 0.16,
    minZ: MEADOW_ROW.start - 4.16,
    maxZ: BAKERY.left,
  },
  ...Array.from({ length: MEADOW_ROW.count }, (_, i) => ({
    id: 'meadow-counter-' + i,
    minX: MEADOW_ROW.front + 0.16,
    maxX: MEADOW_ROW.front + 0.76,
    minZ: MEADOW_ROW.start + i * MEADOW_ROW.bay + 1.86,
    maxZ: MEADOW_ROW.start + i * MEADOW_ROW.bay + 5.72,
  })),
  {
    id: 'meadow-bakery-window',
    minX: MEADOW_ROW.front - 0.2,
    maxX: MEADOW_ROW.front + 0.16,
    minZ: BAKERY.right,
    maxZ: BAKERY.end,
  },
  {
    id: 'meadow-bakery-counter',
    minX: MEADOW_ROW.back - 0.16,
    maxX: BAKERY.counter,
    minZ: BAKERY.left,
    maxZ: BAKERY.end,
  },
  {
    id: 'meadow-shops',
    minX: MEADOW_ROW.back - 0.16,
    maxX: MEADOW_ROW.front + 0.16,
    minZ: BAKERY.end,
    maxZ: MEADOW_ROW.start + MEADOW_ROW.bay * MEADOW_ROW.count + 0.16,
  },
  {
    id: 'meadow-seat',
    minX: MEADOW_SEAT.x - 0.3,
    maxX: MEADOW_SEAT.x + 0.3,
    minZ: MEADOW_SEAT.z - 1,
    maxZ: MEADOW_SEAT.z + 1,
  },
];

export const WAY_SOLIDS = [
  ...WAY_TREES.map(([x, z, scale], i) => bounds('avenue-oak-' + i, x, z, z, 0.32 * scale)),
  ...WAY_RAILS.map(([x, start, end, side], i) => ({
    ...bounds('avenue-rail-' + i, x - 0.48 * side, start, end, 0.655),
    minZ: start - 0.095,
    maxZ: end + 0.095,
  })),
  ...FARM_GATES.map(([x, from, to], i) => ({
    ...bounds('avenue-gate-' + i, x, from, to, 0.34),
    maxX: x + 0.66,
  })),
  ...WAY_LAMPS.map(([x, z], i) => bounds('avenue-lamp-' + i, x, z, z, 0.164)),
];
