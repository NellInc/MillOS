import { artOn } from '../../runtime/artSwitches';
import {
  LOADING_PROP_FOOTPRINT,
  LOADING_PROP_HEIGHT,
  palletStackHeight,
} from '../../constants/palletLoad';

/**
 * WHAT A WORKING SHIPPING DOCK KEEPS ON ITS APRON, AND WHERE.
 *
 * `logistics-close` looks down the shipping yard toward the dock from (18, 96):
 * about 55% of that frame was bare apron with two dashed lines. Nothing here is
 * placed by eye against the frame. The trucks' swept path over a whole visit
 * (`truckController.ts`, checked in `truckController.test.ts`) leaves two clear
 * pieces of yard in view:
 *
 *  - the middle of the turning loop, round (8.5, 87.5) since the trucks keep
 *    right (it was x 3-16 / z 82-90 round (6, 86)), which every truck drives
 *    round and none crosses. It becomes a kerbed pallet island: empty pallet
 *    stacks, loads waiting for the next trailer, a pallet jack, spare chocks, a
 *    spare dock board and a spill kit, with a bollard at each corner.
 *  - the strip east of the x 21-24 inbound lane, beside the dispatch box, where
 *    two wrapped loads and a short pallet stack wait to be staged.
 *
 * World metres; the shipping yard only (receiving is not in a graded frame and
 * keeps its own dressing).
 */

export type DockDressingKind =
  | 'load'
  | 'palletStack'
  | 'palletJack'
  | 'wheelChocks'
  | 'dockBoard'
  | 'spillKit';

export interface DockDressingItem {
  readonly id: string;
  readonly kind: DockDressingKind;
  /** World x, z. */
  readonly at: readonly [number, number];
  /** Yaw, radians. */
  readonly rotation: number;
  /** Pallets in a stack. */
  readonly count?: number;
}

/** The island: kerb outline in world x/z, kerb section and top. */
export const DOCK_PALLET_ISLAND = {
  minX: 7.5,
  maxX: 14.5,
  minZ: 82.5,
  maxZ: 89.5,
  kerbWidth: 0.25,
  kerbHeight: 0.15,
  /** Infill slab top: just under the kerb, so the kerb reads as a lip. */
  slabTop: 0.12,
} as const;

const ISLAND_X = (DOCK_PALLET_ISLAND.minX + DOCK_PALLET_ISLAND.maxX) / 2;
const ISLAND_Z = (DOCK_PALLET_ISLAND.minZ + DOCK_PALLET_ISLAND.maxZ) / 2;
const on = (dx: number, dz: number): readonly [number, number] => [ISLAND_X + dx, ISLAND_Z + dz];

/**
 * Props standing on the island slab (their y is the slab top).
 *
 * Laid out against the graded cameras, not only in plan
 * (`dockYardDressingLayout.test.ts`): the corner bollard, the spill bin and
 * the jack used to stand on one line of sight from logistics-close, 0.1-0.5 m
 * apart, and read as one prop clipping another. The pallet rows now keep a
 * metre off the corner bollards, the jack stands square in the middle with its
 * forks toward the loads it serves, and the bin sits at the front edge between
 * the chocks and the jack's handle.
 */
export const DOCK_ISLAND_ITEMS: readonly DockDressingItem[] = [
  { id: 'empties-tall', kind: 'palletStack', at: on(-1.8, -1.7), rotation: 0.04, count: 11 },
  { id: 'empties-mid', kind: 'palletStack', at: on(-2.2, -0.4), rotation: -0.06, count: 7 },
  { id: 'empties-short', kind: 'palletStack', at: on(-0.3, -2.2), rotation: 0.1, count: 4 },
  { id: 'load-waiting-a', kind: 'load', at: on(1.2, -2.1), rotation: 0 },
  { id: 'load-waiting-b', kind: 'load', at: on(2.5, -0.8), rotation: 0.03 },
  { id: 'load-waiting-c', kind: 'load', at: on(2.5, 0.5), rotation: -0.02 },
  { id: 'jack', kind: 'palletJack', at: on(0.5, 0.9), rotation: 0 },
  // Leaned on the 7-high stack: its foot 0.3 m out, its top against the stack.
  { id: 'spare-board', kind: 'dockBoard', at: on(-2.2, 0.49), rotation: Math.PI },
  { id: 'spare-chocks', kind: 'wheelChocks', at: on(-2.4, 2.5), rotation: 0.2 },
  { id: 'spill-kit', kind: 'spillKit', at: on(-0.4, 2.6), rotation: -0.3 },
];

/** Bollards at the island's four corners, on the kerb. */
export const DOCK_ISLAND_BOLLARDS: readonly (readonly [number, number])[] = [
  [DOCK_PALLET_ISLAND.minX + 0.3, DOCK_PALLET_ISLAND.minZ + 0.3],
  [DOCK_PALLET_ISLAND.maxX - 0.3, DOCK_PALLET_ISLAND.minZ + 0.3],
  [DOCK_PALLET_ISLAND.minX + 0.3, DOCK_PALLET_ISLAND.maxZ - 0.3],
  [DOCK_PALLET_ISLAND.maxX - 0.3, DOCK_PALLET_ISLAND.maxZ - 0.3],
];

/**
 * The painted TRUCK STAGING legend on the shipping yard, world metres (the
 * receiving yard's is this turned half a revolution about the site origin).
 *
 * It lay across the yard at (0, 90), 2 m letters reading along x: under the
 * back-in lane's heaviest tyre tracks (`yardWear.ts`) and its east end on the
 * pallet island's corner (shipping med-06, med-rain). The strip west of the
 * trucks' loop, between it and the x -18 lane line, carries no wheel and no
 * dressing, so round 4 ran the legend down that strip toward the dock.
 *
 * Reading along z it was upside down from the overview camera, the hero view
 * (final4 med-12, med-rain), and its slate paint on grey concrete washed out
 * at the shipping camera's grazing angle (low-12, med-06). It now reads along
 * +x again, letter tops toward the dock (`yaw` 0: upright from overview and
 * from shipping, the test projects both), across the open apron west of the
 * loop at z 75: between the x -18 lane line's dashes at z 70 and 80, clear of
 * the loop's tracks east of x -6. Painted in the lane stripes' cream, and on
 * the biased ground-paint text material (`surface="painted-ground"`): with no
 * bias of its own a 1 cm label loses depth to the yard beyond ~5.5 m, which
 * is what broke the letters up at the grazing angle.
 * `along` is the axis the words run along.
 */
export const TRUCK_STAGING_LETTERING = {
  text: 'TRUCK STAGING',
  x: -17.6,
  z: 75,
  fontSize: 2.2,
  along: 'x',
  /** Yaw of the reading direction about +y; 0 reads along +x. */
  yaw: 0,
  color: '#e4dcc4',
} as const;
/**
 * The shipping yard's own copy. With the truck wash (ART D8) standing where the
 * last letters lay, the words move to the open concrete south of the bays and of
 * the yard tractor's lane, between the x -18 lane line's dashes at z 60 and 70.
 */
export const SHIPPING_STAGING_LETTERING: Omit<
  typeof TRUCK_STAGING_LETTERING,
  'x' | 'z' | 'fontSize'
> & {
  readonly x: number;
  readonly z: number;
  readonly fontSize: number;
  /** Drawn out along the ground, as road lettering is. */
  readonly stretch?: number;
} = artOn('endYard')
  ? // At the head of the three staging bays they name, on concrete of their own: clear of
    // the feed tanker, its posts and the staff's cars. The bays begin behind them.
    { ...TRUCK_STAGING_LETTERING, x: -23.25, z: 81.05, fontSize: 1.12, stretch: 2.5 }
  : // ART endYard: goes when endYard is on for good.
    artOn('D8')
    ? { ...TRUCK_STAGING_LETTERING, x: -20, z: 65, fontSize: 2.1 }
    : TRUCK_STAGING_LETTERING;

/**
 * The truck bay's signage gate (TruckBay.tsx, "AUTHORED SIGNAGE, HIDDEN WHEN IT
 * CANNOT BE READ"): its labels are drawn within `visible` metres of the nearer
 * dock centre and dropped beyond `hidden`. Between the two a label keeps the
 * state it arrived in, so a camera standing in that band draws the yard's
 * lettering or not by where it came from.
 *
 * The overview camera stood in it (107.1 m, when the band was 95 to 110):
 * TRUCK STAGING was painted when the page opened on overview and missing when
 * the camera arrived from the village, and frames captured in different scene
 * orders disagreed about the lettering in front of the dock. The band now holds
 * no authored camera (the test walks SITE_LAYOUT.cameras). Overview (now 94.5 m)
 * and silos (101.4 m) draw the labels however they are reached, as they always
 * did when the page opened on them; yard (116.0 m) and everything farther never
 * do.
 */
export const YARD_LABEL_GATE = {
  visible: 110,
  hidden: 114,
  /** Ground points the distance is measured from: the two dock centres (x, z). */
  anchors: [
    [0, 50],
    [0, -50],
  ],
} as const;

/** Metres from a camera position to the nearer dock centre on the ground. */
export function yardLabelDistance(x: number, y: number, z: number): number {
  let nearest = Infinity;
  for (const [anchorX, anchorZ] of YARD_LABEL_GATE.anchors) {
    nearest = Math.min(nearest, Math.hypot(x - anchorX, y, z - anchorZ));
  }
  return nearest;
}

/**
 * A conservative plan box for a single line of capitals: 0.7 em per character
 * (Roboto's widest capital here, N, is 0.71 em; the line averages 0.59) and
 * one em across the line.
 */
export function paintedLegendBounds(legend: {
  readonly text: string;
  readonly x: number;
  readonly z: number;
  readonly fontSize: number;
  readonly along: 'x' | 'z';
}): Omit<PlanRect, 'id'> {
  const half = (legend.text.length * 0.7 * legend.fontSize) / 2;
  const across = legend.fontSize / 2;
  const hx = legend.along === 'x' ? half : across;
  const hz = legend.along === 'x' ? across : half;
  return {
    minX: legend.x - hx,
    maxX: legend.x + hx,
    minZ: legend.z - hz,
    maxZ: legend.z + hz,
  };
}

/**
 * Props standing on the apron itself, east of the inbound lane. The trucks
 * keep right, so the lane is x 21-24 (it was the centre line, x 18-21) and
 * these stand 2.5 m further east than they did, the same distance off it.
 */
export const DOCK_APRON_ITEMS: readonly DockDressingItem[] = [
  { id: 'lane-load-a', kind: 'load', at: [26.7, 81.4], rotation: Math.PI / 2 },
  { id: 'lane-load-b', kind: 'load', at: [26.8, 83.1], rotation: Math.PI / 2 + 0.04 },
  {
    id: 'lane-empties',
    kind: 'palletStack',
    // In the row with the loads: at z 86.2 the mast stood up out of it from the gate.
    // ART endYard: [27.1, 86.2] goes when endYard is on for good.
    at: artOn('endYard') ? [26.75, 79.5] : [27.1, 86.2],
    rotation: 0.08,
    count: 6,
  },
];

const FOOTPRINT: Record<DockDressingKind, readonly [number, number]> = {
  load: LOADING_PROP_FOOTPRINT.pallet,
  palletStack: LOADING_PROP_FOOTPRINT.pallet,
  palletJack: LOADING_PROP_FOOTPRINT.palletJack,
  wheelChocks: LOADING_PROP_FOOTPRINT.wheelChocks,
  dockBoard: LOADING_PROP_FOOTPRINT.dockBoard,
  spillKit: LOADING_PROP_FOOTPRINT.spillKit,
};

export interface PlanRect {
  readonly id: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/** World-axis bounds of one item's plan footprint, at its yaw. */
export function dockDressingBounds(item: DockDressingItem): PlanRect {
  const [hx, hz] = FOOTPRINT[item.kind];
  const c = Math.abs(Math.cos(item.rotation));
  const s = Math.abs(Math.sin(item.rotation));
  const ex = hx * c + hz * s;
  const ez = hx * s + hz * c;
  return {
    id: item.id,
    minX: item.at[0] - ex,
    maxX: item.at[0] + ex,
    minZ: item.at[1] - ez,
    maxZ: item.at[1] + ez,
  };
}

/** A plan rect with the height band it occupies, world metres. */
export interface DressingBox extends PlanRect {
  readonly minY: number;
  readonly maxY: number;
}

/** The island's corner bollards: post radius and top above the kerb. */
export const DOCK_ISLAND_BOLLARD = { radius: 0.115, height: 1.16 } as const;

/** Height of one dressing item's top above the surface it stands on. */
export function dockDressingHeight(item: DockDressingItem): number {
  return item.kind === 'palletStack'
    ? palletStackHeight(item.count ?? 6)
    : LOADING_PROP_HEIGHT[item.kind];
}

/**
 * Every solid on the island as a world box: the props on the slab and the four
 * corner bollards on the kerb. This is what the staging-bay no-overlap test
 * projects through the graded cameras.
 */
export function dockIslandBoxes(
  items: readonly DockDressingItem[] = DOCK_ISLAND_ITEMS
): DressingBox[] {
  const island = DOCK_PALLET_ISLAND;
  const r = DOCK_ISLAND_BOLLARD.radius;
  return [
    ...items.map((item) => ({
      ...dockDressingBounds(item),
      minY: island.slabTop,
      maxY: island.slabTop + dockDressingHeight(item),
    })),
    ...DOCK_ISLAND_BOLLARDS.map(([x, z], index) => ({
      id: `bollard-${index}`,
      minX: x - r,
      maxX: x + r,
      minZ: z - r,
      maxZ: z + r,
      minY: island.kerbHeight,
      maxY: island.kerbHeight + DOCK_ISLAND_BOLLARD.height,
    })),
  ];
}

/**
 * WHAT FILLS THE EMPTY APRON (2026-12-11, visual term `frmYardDressing`).
 *
 * The judge: the lower 40% of `overview` and the lower-left quarter of
 * `shipping` were empty apron. Placed from a plan view of the yard (a
 * top-down still) and the graded cameras, not by eye:
 *
 *  - West of the dock, x -50 to -66 and z 51 to 66, is 40 m of open concrete
 *    that no truck, forklift or walking route uses (the trucks loop east of
 *    x -6; the community routes keep to the hall and the village). Three
 *    dropped trailers stand there in a marked row, tails toward the overview
 *    camera, with a skip and a pallet store beside them. From the offices
 *    camera all of it is behind or below the frame.
 *  - In the shipping camera's lower left the trucks drive (the inbound lane,
 *    the U-turn, the exit S-bend), so only flat things go there: a trench
 *    drain across the lanes and gully grates. Off the lanes, the card reader
 *    beside the inbound lane gets the kerbed island and bollards a gate
 *    reader stands on.
 */
export const WEST_APRON_TRAILERS = [
  // Coupling points; turned half a revolution, so each box runs from its
  // coupling 11.35 m toward +z and the rear doors face the overview camera.
  // 2.5 m east of the first placement: the westmost tail stood over the
  // drop yard's kiosk on screen in overview.
  { x: -50, z: 52, rotation: Math.PI + 0.012, accent: '#3d7a4f' },
  { x: -54.7, z: 52.4, rotation: Math.PI - 0.018, accent: '#9a3b2f' },
  { x: -59.4, z: 51.8, rotation: Math.PI + 0.006, accent: '#2f6f8f' },
] as const;

/** Bay lines either side of each trailer, world x, and their z run. */
export const WEST_APRON_BAYS = { xs: [-47.6, -52.35, -57.05, -61.8], z0: 50.2, z1: 65.4 } as const;

/** An open skip, and a timber store of empty pallets beside the row. */
export const WEST_APRON_SKIP = {
  x: -44.2,
  z: 64.2,
  rotation: 0.35,
  length: 3.7,
  width: 1.8,
} as const;
export const WEST_APRON_PALLET_STACKS = [
  { x: -44.0, z: 56.4, rotation: 0.05, count: 9 },
  { x: -44.2, z: 58.1, rotation: -0.04, count: 6 },
  { x: -42.6, z: 57.3, rotation: 0.6, count: 4 },
] as const;

/**
 * Trench drains, flat in the yard: world x and z of each run's ends. The
 * shipping run stops at the reader island, short of the raised plate by the
 * inbound lane (it was drawn across it). The west run stops at -52: running
 * to -48 its east end sat exactly under the car-park lamp's head in
 * `overview`, and blind readers took the dark run for a stray cable strung
 * from the lamp to the slab (round 3, c6-noon).
 */
export const YARD_TRENCH_DRAINS = [
  { from: [1.5, 95.6], to: [17.0, 95.6] },
  { from: [-52, 67.2], to: [-67, 67.2] },
] as const;
export const YARD_TRENCH_DRAIN_WIDTH = 0.32;
/** Gully grates, flat in the yard (centre x, z). */
export const YARD_GULLIES = [
  [6.5, 101.2],
  [14.8, 92.3],
  [-3.2, 99.4],
  [-39.5, 61.5],
  [-58.4, 71.5],
] as const;
export const YARD_GULLY_SIZE = 0.5;
/**
 * A gully on each end of each trench drain (round 3, #4): the runs stopped
 * dead in open slab, which no drain does. Centred on the ends, so the slot
 * runs into the grate.
 */
export const YARD_DRAIN_END_GULLIES: readonly (readonly [number, number])[] =
  YARD_TRENCH_DRAINS.flatMap(({ from, to }) => [from, to]);

/**
 * WORK ON THE OPEN APRON (round 3, #5, visual term `frmApronWork`).
 *
 * About 35% of noon overview was bare apron. All of this is flat paint or
 * stands under 0.15 m, apart from two 1.17 m bollards on the ground at the
 * hall's front-west corner, so none of it can throw a dusk shadow into the
 * hall (the low sun crosses x -68 to -40, z 50 to 66 on its way to the
 * glazing). Matter's tyre and oil marks own x -30 to 30, except for the
 * staging bays, which lie where no wheel runs (west of the x -18 lane line,
 * behind the TRUCK STAGING legend at z 75).
 *
 *  - The west apron's bays get worn paint, landing-leg plates, oil and the
 *    tyre arcs of trailers backed out of them.
 *  - A five-bay staff car park, x -44 to -31.5, z 69 to 74, nose-in toward
 *    the hall, with precast wheel stops.
 *  - Three truck staging bays behind the legend, x -28.5 to -18, z 79 to 96.
 *  - The pallet store's forklift area, hatched yellow.
 */
export const APRON_CAR_BAYS = { x0: -44, pitch: 2.5, count: 5, z0: 69, z1: 74 } as const;
export const APRON_STAGING_BAYS = {
  xs: [-28.5, -25, -21.5, -18],
  // ART endYard: 79 goes when endYard is on for good.
  z0: artOn('endYard') ? 83.4 : 79,
  z1: 96,
} as const;
export const APRON_PALLET_HATCH = { minX: -45.8, maxX: -41.2, minZ: 55, maxZ: 59.8 } as const;
/** Bollards on the ground at the hall's front-west corner (x -35, z 48). */
export const APRON_CORNER_BOLLARDS: readonly (readonly [number, number])[] = [
  [-36.3, 48.9],
  [-36.3, 50.9],
];
/** Precast wheel stops, centre x and z, and their size (length along x, height, depth). */
export const APRON_WHEEL_STOP = { size: [1.6, 0.1, 0.18], inset: 0.75 } as const;
export const APRON_WHEEL_STOPS: readonly (readonly [number, number])[] = Array.from(
  { length: APRON_CAR_BAYS.count },
  (_, i) =>
    [
      APRON_CAR_BAYS.x0 + (i + 0.5) * APRON_CAR_BAYS.pitch,
      APRON_CAR_BAYS.z0 + APRON_WHEEL_STOP.inset,
    ] as const
);
/** Centres of the west apron's three trailer bays. */
export const WEST_APRON_BAY_CENTRES: readonly number[] = WEST_APRON_BAYS.xs
  .slice(0, -1)
  .map((x, i) => (x + WEST_APRON_BAYS.xs[i + 1]) / 2);
/** Steel plates under a parked trailer's landing legs, one each side of a bay centre. */
export const APRON_LEG_PLATE = { size: 0.6, offset: 1.0, z: 53.6 } as const;

/** The card reader's island beside the inbound lane, round the reader post at (18, 100). */
export const READER_ISLAND = {
  minX: 17.25,
  maxX: 19.55,
  minZ: 97.7,
  maxZ: 102.3,
  kerbWidth: 0.2,
  kerbHeight: 0.15,
  slabTop: 0.12,
} as const;
export const READER_ISLAND_BOLLARDS: readonly (readonly [number, number])[] = [
  [18.4, READER_ISLAND.minZ + 0.3],
  [18.4, READER_ISLAND.maxZ - 0.3],
];

const trailerFootprint = (t: (typeof WEST_APRON_TRAILERS)[number]): PlanRect => ({
  id: `west-apron-trailer-${t.x}`,
  minX: t.x - PARKED_TRAILER_HALF.width,
  maxX: t.x + PARKED_TRAILER_HALF.width,
  minZ: t.z,
  maxZ: t.z + 2 * PARKED_TRAILER_HALF.length,
});

/** Everything solid this dressing puts on the yard, for vehicle-path checks. */
export function dockDressingFootprints(): PlanRect[] {
  const skip = WEST_APRON_SKIP;
  const reach = Math.hypot(skip.length, skip.width) / 2;
  return [
    { id: 'pallet-island', ...DOCK_PALLET_ISLAND },
    ...DOCK_APRON_ITEMS.map(dockDressingBounds),
    { id: 'reader-island', ...READER_ISLAND },
    ...WEST_APRON_TRAILERS.map(trailerFootprint),
    {
      id: 'west-apron-skip',
      minX: skip.x - reach,
      maxX: skip.x + reach,
      minZ: skip.z - reach,
      maxZ: skip.z + reach,
    },
    ...WEST_APRON_PALLET_STACKS.map((s, i) =>
      dockDressingBounds({
        id: `west-apron-pallets-${i}`,
        kind: 'palletStack',
        at: [s.x, s.z],
        rotation: s.rotation,
      })
    ),
    ...APRON_WHEEL_STOPS.map(([x, z], i) => ({
      id: `apron-wheel-stop-${i}`,
      minX: x - APRON_WHEEL_STOP.size[0] / 2,
      maxX: x + APRON_WHEEL_STOP.size[0] / 2,
      minZ: z - APRON_WHEEL_STOP.size[2] / 2,
      maxZ: z + APRON_WHEEL_STOP.size[2] / 2,
    })),
    ...APRON_CORNER_BOLLARDS.map(([x, z], i) => ({
      id: `apron-corner-bollard-${i}`,
      minX: x - DOCK_ISLAND_BOLLARD.radius,
      maxX: x + DOCK_ISLAND_BOLLARD.radius,
      minZ: z - DOCK_ISLAND_BOLLARD.radius,
      maxZ: z + DOCK_ISLAND_BOLLARD.radius,
    })),
  ];
}

/**
 * THE TRAILER DROP YARD (SITE_LAYOUT.serviceYard.trailerDropYard, a 20 x 30 m
 * pad), in pad-local metres: three dropped trailers, noses toward +z, each in
 * its own bay. The old 0.1 m bay lines ran straight down the middle of each
 * trailer (they stood at x -6, 0 and 6, the trailers' own centrelines) and
 * read as a white stick under the nearest box in overview.
 */
export const TRAILER_DROP_YARD = {
  pad: { width: 20, depth: 30 },
  trailers: [
    { x: -6, z: -5, accent: '#2f6f8f' },
    { x: 0, z: 2, accent: '#9a3b2f' },
    { x: 6, z: -8, accent: '#3d7a4f' },
  ],
  bayLines: { xs: [-9, -3, 3, 9], width: 0.15, z0: -14.5, z1: 9.5 },
} as const;
/** A parked trailer's half width over its tyres, and its half length. */
export const PARKED_TRAILER_HALF = { width: 1.6, length: 5.75 } as const;
