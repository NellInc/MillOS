/**
 * WHAT STANDS ON THE HALL FLOOR, FOR SOMEBODY WALKING (A24).
 *
 * The walking rules knew the machines, the belts, the docks and the rooms.
 * Everything else in the hall was walked straight through: barriers, desks,
 * sack stacks, racks, benches. This is the one list of those things, in metres
 * on the floor, read by `walkingCollides` for every player on foot or on
 * wheels. The barriers among them stop a driven forklift too
 * (`hallBarrierSolids`).
 *
 * Whatever has a layout of its own is read from there, so it moves when the
 * layout does. The rest is drawn by hand inside the large merged shapes of
 * `OptimizedFactoryInfrastructure`, and its boxes are measured from the mounted
 * hall by `jobs/on-foot/inventory.tsx`.
 *
 * A thing is in the list when it reaches the knee (0.3 m) and is not a chair
 * drawn up to a table: a body of 0.8 m could not reach the table past it.
 *
 * Working if, in the mounted hall, nobody standing where the walker lets them
 * stand is inside anything, and no box here stands on bare floor
 * (`hallWalkingSolids.test.tsx`), and every marked walk, staffed place and way
 * out is still open (`hallWalkingWays.test.ts`).
 */
import { armFenceSolids } from './armFence';
import { END_OF_LINE_FOOTPRINTS } from '../components/conveyors/endOfLineLayout';
import { FACILITY_SEATS } from '../components/facilities/facilityLayout';
import { hallDressingSolids } from '../components/infrastructure/hallDressingLayout';
import { FLOOR_CRAFT_LOADS } from '../components/infrastructure/hallSackPlan';
import { artOn } from '../runtime/artSwitches';
import { WHEAT_CLEANER_SOLID } from './branLayout';
import { floorOn } from './floorFinish';
import { PALLET_LINE, RING_PACKER_ID } from './palletLineLayout';
import { PACKING_VACUUM_ON, VACUUM_AT } from './packingVacuum';
import { QUIET_ROOM, WORKPOST_ALERT_LAMP } from './accessibilityLayout';
import { QUIET_BENCH } from './quietRoomLayout';
import { FLOUR_LAB_ON } from './flourLab';
import { LIFT_WELL } from './galleryLayout';
import { buildSafetyRails, EXIT_WALK_RAILING } from './hallBarriers';
import { MILL_BANK_BOLLARDS, MILL_BANKS_ON } from './millBank';
import { PROCESS_GALLERY_POST_X, SITE_LAYOUT } from './siteLayout';

export interface HallWalkingSolid {
  readonly id: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

const box = (
  id: string,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number
): HallWalkingSolid => ({ id, minX, maxX, minZ, maxZ });
/** A box round its middle. */
const at = (id: string, x: number, z: number, halfX: number, halfZ = halfX): HallWalkingSolid =>
  box(id, x - halfX, x + halfX, z - halfZ, z + halfZ);

/** The low walls and railings that keep people and vehicles apart. */
export function hallBarrierSolids(): HallWalkingSolid[] {
  const { x, from, to, half } = EXIT_WALK_RAILING;
  return [
    ...buildSafetyRails().map(({ position, scale }, i) =>
      at(`aisle-barrier-${i}`, position[0], position[2], scale[0] / 2, scale[2] / 2)
    ),
    box('exit-railing-front', x - half, x + half, from, to),
    box('exit-railing-back', x - half, x + half, -to, -from),
  ];
}

/** Drawn inside the merged shapes, in every version of the hall. */
const DRAWN_IN: readonly HallWalkingSolid[] = [
  // The packing pad and the floor in front of it.
  box('checkweigher', -12.15, -11.15, -11.85, -10.95),
  box('sack-stand-1', -4.65, -3.55, -12, -11.2),
  box('sack-stand-2', 3.35, 4.45, -12, -11.2),
  box('packing-console', 11, 12.1, -11.8, -11),
  box('crash-hoop-west', -12.6, -11.75, -8.05, -7.85),
  box('crash-hoop-east', 11.75, 12.6, -8.05, -7.85),
  // ART finFloor: the old fire post and its box go when finFloor is on for good
  ...(floorOn(8) ? [] : [box('packing-bins', -12.05, -11.5, -5.95, -5.65)]),
  box('inspection-desk', -5, -3.8, -4.8, -4),
  // ART finFloor: the plain-box pallet jack goes when finFloor is on for good
  ...(floorOn(5) ? [] : [box('inspection-lectern', 5.65, 6.2, -4.75, -4.05)]),
  box('staging-post-and-cart', 18.45, 19.15, -3.45, -1.25),
  box('switchgear-guard-rail', 20.25, 20.4, 0.5, 4.7),
  at('alert-lamp', WORKPOST_ALERT_LAMP.position[0], WORKPOST_ALERT_LAMP.position[2], 0.12),
  // Along the belts.
  box('palletiser-console', -19.2, -18, -14, -13.4),
  box('line-cart', -15.2, -14, -13, -12.2),
  // ART finFloor: beside the slim belts both cords stand within the belts' own bounds
  ...(floorOn(4)
    ? []
    : [
        box('main-belt-cord', -19.6, 4.6, -14.35, -14.15),
        box('transfer-belt-cord', 27.7, 28.05, -10.1, 22.1),
      ]),
  box('transfer-belt-guard-rail', 27.35, 27.55, 10.4, 17.6),
  box('bag-counter-cabinet', 26.95, 27.5, 3.9, 4.5),
  box('hall-vacuum', -20.1, -19.2, 36.4, 37),
  // The bays under the gallery.
  box('staging-tote-1', 5.3, 6.4, 18.05, 19.15),
  box('staging-tote-2', 7, 8.1, 18.05, 19.15),
  box('staging-tote-3', 8.7, 9.8, 18.05, 19.15),
  box('staging-pallet', -1.15, 0.15, 19.75, 20.85),
  box('staging-lectern', 0.5, 1.2, 18.25, 18.75),
  box('staging-hand-truck', 2.3, 2.95, 20.05, 20.75),
  box('carton-rack', 10.95, 12.85, 19.2, 20),
  box('sample-table', -3.8, -2.3, 22.55, 23.3),
  ...[-1.55, 0.55, 3.35, 4.85, 9.25, 13.55].map((x) => at(`staging-bollard-${x}`, x, 22.75, 0.09)),
  ...[-12.6, -9.4].map((x) => at(`pair-bollard-${x}`, x, 19.95, 0.09)),
  box('switchgear-rail', -16.55, -13.3, 23.55, 23.7),
  box('broom-and-bin', -11.25, -10.5, 24.4, 24.9),
  // The wings that turn the aisle barriers' corners, and the main belt's two ends.
  ...[26.92, 33.08].flatMap((z) => [
    box(`barrier-wing-west-${z}`, -29.1, -28.25, z - 0.08, z + 0.08),
    box(`barrier-wing-east-${z}`, 22.25, 23.05, z - 0.08, z + 0.08),
  ]),
  // ART finFloor: the wide ends go when finFloor is on for good
  ...(floorOn(4)
    ? [box('main-belt-west-end', -30.3, -30.1, -16.5, -15.5)]
    : [
        box('main-belt-west-end', -30.3, -30.1, -17.3, -14.7),
        box('main-belt-east-end', 30.1, 30.6, -17.3, -14.8),
      ]),
  // Fire points on the side walls' columns, and the columns with none.
  ...[-1, 1].flatMap((side) => [
    at(`fire-point-${side}-10`, side * 39.1, 10, 0.23, 0.7),
    at(`fire-point-${side}--30`, side * 39.1, -30, 0.23, 0.7),
    at(`column-${side}--10`, side * 39.4, -10, 0.3, 0.25),
    at(`column-${side}-30`, side * 39.4, 30, 0.3, 0.25),
    at(`end-column-${side}-back`, side * 20, -49.35, 0.25, 0.25),
    at(`end-column-${side}-front`, side * 20, 49.35, 0.25, 0.25),
    at(`exit-sign-post-${side}`, 39, side * 44, 0.06),
    at(`dock-bollard-front-${side}`, side * 18, 47.5, 0.26),
    at(`dock-bollard-back-${side}`, side * 12, -47.5, 0.26),
    // The step-free doors' bollards, at the corners of each landing.
    at(`landing-bollard-west-${side}`, 35.9, side * 52.375, 0.13),
    at(`landing-bollard-east-${side}`, 38.1, side * 52.375, 0.13),
  ]),
];

/** The mill pad as it is while each mill is one machine. */
// ART B11: goes when B11 is on for good; the banks stand on clear floor.
const SINGLE_MILL_PAD: readonly HallWalkingSolid[] = [
  ...[-16.2, -1.8, 11.4].map((x) => at(`gap-console-${x}`, x, 27.55, 0.55, 0.35)),
  box('sieve-bench', -17, -15.7, 29.4, 30.3),
  box('bearing-bench', -7.15, -5.85, 29.5, 30.2),
  box('sieve-cabinet', -4.5, -3.1, 29.65, 30.4),
  box('roll-stand', 10.25, 11.35, 29.25, 29.95),
  box('sample-post', -12.3, -12.1, 28.75, 29.15),
  box('mill-bin', 0.3, 0.9, 31.75, 32.25),
  box('floor-scrubber', -14.7, -13.85, 31.85, 32.35),
];

/** Beside each packer, from its own middle: the sacks at its spouts, its posts, its cabinet. */
const packerFittings = (): HallWalkingSolid[] =>
  SITE_LAYOUT.machines.packers.flatMap(({ id, position: [x, , z] }) => [
    box(`${id}-front`, x - 1.5, x + 1.5, z + 1, z + 1.75),
    // B1's turning packer fills its sacks inside its own frame, and so do `endHall`'s hand packers.
    ...(PALLET_LINE && (id === RING_PACKER_ID || artOn('endHall'))
      ? []
      : [box(`${id}-spouts`, x - 0.45, x + 0.45, z + 1.7, z + 2.05)]),
    box(`${id}-cabinet`, x + 1.35, x + 2.2, z + 0.15, z + 0.85),
  ]);

/** The quiet room's walls and glass, its doorway left open, and the chair inside. */
function quietRoomSolids(): HallWalkingSolid[] {
  const { centre, width, depth, doorX, doorWidth } = QUIET_ROOM;
  const [x, , z] = centre;
  const [west, east] = [x - width / 2, x + width / 2];
  const [front, back] = [z - depth / 2, z + depth / 2];
  return [
    box('quiet-room-west', west, west + 0.07, front, back),
    box('quiet-room-east', east - 0.07, east, front, back),
    box('quiet-room-back', west, east, back - 0.09, back),
    box('quiet-room-glass-west', west, doorX - doorWidth / 2, front, front + 0.07),
    box('quiet-room-glass-east', doorX + doorWidth / 2, east, front, front + 0.07),
    box('quiet-room-chair', x - 0.45, x + 0.84, z + 0.12, z + 0.95),
    ...(artOn('finRooms')
      ? [
          box(
            'quiet-room-bench',
            west - QUIET_BENCH.depth,
            west,
            z + QUIET_BENCH.from,
            z + QUIET_BENCH.to
          ),
        ]
      : []),
  ];
}

/** Furniture in the staff rooms that `FACILITY_FITTINGS` leaves out. */
const ROOM_FURNITURE: readonly HallWalkingSolid[] = [
  box('staff-room-plant', -12.05, -10.85, -36.35, -35.7),
  box('locker-shelf', -21.7, -20.7, -36.35, -36),
  box('office-credenza', 12.1, 14.35, -34.35, -34),
  box('office-coats', 10.85, 11.2, -33.95, -33.55),
  box('office-plant-north', 10.85, 11.45, -29.45, -28.85),
  box('office-plant-east', 15.85, 16.35, -30.85, -30.2),
  box('office-cabinet', 16.15, 16.35, -32.95, -31.5),
  box('office-lamp', 15.9, 16.35, -33.6, -33.2),
  box('meeting-plant-south', 16.85, 17.3, -34.35, -33.9),
  box('meeting-plant-north', 16.85, 17.45, -29.55, -28.9),
  box('meeting-screen', 20.4, 21.05, -34.25, -33.65),
  box('meeting-shelf', 20.95, 21.15, -33.45, -31.15),
  box('first-aid-cabinet', 23, 24.05, -34.35, -33.85),
  box('first-aid-shelf', 24.55, 24.75, -31.95, -30.5),
  box('first-aid-plant-east', 24.3, 24.75, -30.1, -29.6),
  // Each corner behind these two is shut off by them: solid to the wall, so that
  // nobody is ever put down in it.
  box('first-aid-corner', 23.15, 24.75, -29.3, -28.85),
  ...FACILITY_SEATS.filter(({ kind }) => kind === 'armchair').map(({ id, position: [x, , z] }) =>
    box(id, x - 0.54, x + 2.1, z - 0.54, z + 0.54)
  ),
];

/** What a thing's plan box gives back at its front, in metres. */
const GIVES_WAY: Readonly<Record<string, number>> = {
  // Its plan is as deep in front as its mast is behind; nothing stands there.
  'pallet-wrapper': 0.3,
  // These two reach to exactly a body's width from the walk along the mills.
  'hose-reel-rm101': 0.1,
  'spill-kit-milling': 0.1,
};

function buildHallWalkingSolids(): HallWalkingSolid[] {
  const solids: HallWalkingSolid[] = [
    ...hallBarrierSolids(),
    // The lift is walked into, and a hose along the floor is stepped over.
    ...hallDressingSolids()
      .filter(
        ({ id, onFloor, maxY, baseY }) => onFloor && id !== LIFT_WELL.id && maxY - baseY > 0.3
      )
      .map(({ id, minX, maxX, minZ, maxZ }) =>
        box(id, minX, maxX, minZ, maxZ - (GIVES_WAY[id] ?? 0))
      ),
    // ART B1: goes when B1 is on for good; its line is among the belts (`palletLineSolids`).
    ...(PALLET_LINE ? [] : END_OF_LINE_FOOTPRINTS).map(({ id, minX, maxX, minZ, maxZ }) =>
      box(id, minX, maxX, minZ, maxZ)
    ),
    ...DRAWN_IN,
    // The wheat cleaner between the silos and the mills (ART B24).
    ...(artOn('B24') ? [WHEAT_CLEANER_SOLID] : []),
    ...(PACKING_VACUUM_ON
      ? [at('packing-vacuum', VACUUM_AT.x, VACUUM_AT.z, VACUUM_AT.radius)]
      : []),
    ...packerFittings(),
    ...quietRoomSolids(),
    ...ROOM_FURNITURE,
    // The packing floor's fire point (`PACKING_FIRE_POINT`), behind the crash hoop.
    ...(floorOn(8) ? [at('packing-fire-point', -12.3, -8.25, 0.17)] : []),
    ...(floorOn(10)
      ? armFenceSolids().map(({ id, ...b }) => box(id, b.minX, b.maxX, b.minZ, b.maxZ))
      : []),
    ...PROCESS_GALLERY_POST_X.flatMap((x) => [
      at(`gallery-post-south-${x}`, x, 15.2, 0.26),
      // The north posts carry the extinguishers and hose points on their aisle side.
      box(`gallery-post-north-${x}`, x - 0.4, x + 0.4, 24.55, x < 0 ? 25.2 : 25.3),
    ]),
  ];
  // The loads by the docks came with the printed sacks (B2); those under the
  // gallery stood in the same places before it.
  for (const [i, { x, z }] of FLOOR_CRAFT_LOADS.entries())
    if (artOn('B2') || z < 30) solids.push(at(`floor-load-${i}`, x, z, 0.62, 0.6));
  // ART B2: the hoop goes when B2 is on for good
  if (!artOn('B2')) solids.push(box('belt-end-hoop', -14.65, -14.45, 36.8, 39.2));
  if (MILL_BANKS_ON) for (const { id, x, z } of MILL_BANK_BOLLARDS) solids.push(at(id, x, z, 0.09));
  else solids.push(...SINGLE_MILL_PAD);
  // ART B1: the open-floor bench and its table go when the laboratory is on for good
  if (!FLOUR_LAB_ON)
    solids.push(
      box('quality-bench', -20.9, -19.05, 2.15, 2.95),
      box('quality-tea-table', -24.1, -23.1, 6.05, 7.05)
    );
  return solids;
}

let built: readonly HallWalkingSolid[] | null = null;
/** Built when first asked for: half the game imports the walking rules, few of it walks. */
export const hallWalkingSolids = (): readonly HallWalkingSolid[] =>
  (built ??= buildHallWalkingSolids());

/**
 * What stops a driven forklift too: the barriers, the end of the packing line
 * and the loads under the gallery. Not the small things: a forklift going back
 * to its lane by itself steers by the lane, not by what stands about, and
 * bollards and desks left it stuck (measured, `jobs/on-foot/returns.tsx`), and so
 * did the arm's fence.
 */
export const hallVehicleSolids = (): readonly HallWalkingSolid[] =>
  hallWalkingSolids().filter(
    ({ id, maxZ }) =>
      /^(aisle-barrier|exit-railing|eol)-/.test(id) ||
      (/^(floor-load|staging-tote)-/.test(id) && maxZ < 30)
  );

// A search for somewhere to stand asks thousands of times, so the hall is cut
// into four-metre squares, each knowing what reaches into it.
const CELL = 4;
const COLUMNS = 24;
const ROWS = 30;
const LEFT = -48;
const TOP = -60;
/** The widest body the squares allow for. */
const WIDEST = 0.8;
let squares: HallWalkingSolid[][] | null = null;

function cut(): HallWalkingSolid[][] {
  const cells: HallWalkingSolid[][] = Array.from({ length: COLUMNS * ROWS }, () => []);
  for (const solid of hallWalkingSolids())
    for (
      let i = Math.floor((solid.minX - WIDEST - LEFT) / CELL);
      i <= Math.floor((solid.maxX + WIDEST - LEFT) / CELL);
      i += 1
    )
      for (
        let j = Math.floor((solid.minZ - WIDEST - TOP) / CELL);
        j <= Math.floor((solid.maxZ + WIDEST - TOP) / CELL);
        j += 1
      )
        if (i >= 0 && i < COLUMNS && j >= 0 && j < ROWS) cells[i * ROWS + j].push(solid);
  return cells;
}

/** What a body of `radius` standing at (x, z) would be inside, or null. */
export function hallWalkingSolidAt(x: number, z: number, radius = 0.4): HallWalkingSolid | null {
  const i = Math.floor((x - LEFT) / CELL);
  const j = Math.floor((z - TOP) / CELL);
  if (!(i >= 0 && i < COLUMNS && j >= 0 && j < ROWS)) return null;
  for (const solid of (squares ??= cut())[i * ROWS + j])
    if (
      x + radius > solid.minX &&
      x - radius < solid.maxX &&
      z + radius > solid.minZ &&
      z - radius < solid.maxZ
    )
      return solid;
  return null;
}
