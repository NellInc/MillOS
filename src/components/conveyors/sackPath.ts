import { CONVEYOR_LAYOUT, SITE_LAYOUT } from '../../constants/siteLayout';
import { PALLET_LINE, RING_PACKER_INDEX } from '../../constants/palletLineLayout';
import { floorOn } from '../../constants/floorFinish';
import { PACKER_SPUR } from '../../constants/sackLineLayout';
import { MILL_PALLET_SACK_SCALE, MILL_SACK } from '../../utils/millSack';

/**
 * WHERE A SACK GOES (B2). A sack leaves the back of the packer that filled it,
 * rides that packer's spur onto the main belt, turns onto the transfer and the
 * shipping run, and goes into the lift at the west end (`sackLift.ts`). It is
 * one sack at one size the whole way: none shrinks, jumps or starts mid-belt.
 *
 * Distances are metres along the belt's middle. On the main belt a sack's
 * distance is its world x; the packers' spurs are laid out so that a sack on
 * one keeps its place in the row it is about to join. Pure: no React, no clock.
 */

/**
 * A sack on the belt, against the full MillOS sack: the size it has on the
 * dispatch pallet, the forklift and the lorry (0.71 m long, 25 kg), so nothing
 * changes size where the belt ends.
 */
export const LINE_SACK_SCALE = MILL_PALLET_SACK_SCALE;
export const LINE_SACK = {
  length: MILL_SACK.length * LINE_SACK_SCALE,
  width: MILL_SACK.width * LINE_SACK_SCALE,
  height: MILL_SACK.height * LINE_SACK_SCALE,
} as const;

/**
 * Belt metres a second at line rate 1, so 1 m/s at the line's usual setting. It
 * was 5, which threw a 25 kg sack down the hall faster than a person can run.
 */
export const SACK_BELT_SPEED = 1.25;
/** World height of every belt's top. */
export const BELT_TOP = 0.85;

const { main, transfer, shipping } = CONVEYOR_LAYOUT;
const MAIN_Z = main.position[2];
const TRANSFER_X = transfer.position[0];
const SHIPPING_Z = shipping.position[2];

/** Radius of the turn at each corner, and where a spur meets the main belt. */
const CORNER = 1;
const MERGE = 0.9;
const QUARTER = Math.PI / 2;

/** Where a sack's middle first exists: inside the cabinet. */
const SPUR_START_Z = SITE_LAYOUT.machines.packers[0].position[2] - 0.6;
const SPUR_STRAIGHT = SPUR_START_Z - (MAIN_Z + MERGE);
export const SPUR_LENGTH = SPUR_STRAIGHT + MERGE * QUARTER;

/** World x of each packer's spur, in packer order. */
export const SPUR_X: readonly number[] = SITE_LAYOUT.machines.packers.map(
  ({ position }) => position[0] + PACKER_SPUR.offsetX
);
/** The distance at which each spur's sacks are on the main belt. */
const MERGE_AT = SPUR_X.map((x) => x + MERGE);
/** The packers whose sacks ride the main belt. B1's turning packer has its own way over it. */
const JOINING: readonly number[] = SPUR_X.map((_, packer) => packer).filter(
  (packer) => !(PALLET_LINE && packer === RING_PACKER_INDEX)
);

/** Where the spurs that feed the main belt stand, in world x. */
export const JOINING_SPUR_X: readonly number[] = JOINING.map((packer) => SPUR_X[packer]);

/** The turns' starts and ends, then the run into the lift. */
const TURN_ONE = TRANSFER_X - CORNER;
const ON_TRANSFER = TURN_ONE + CORNER * QUARTER;
const TURN_TWO = ON_TRANSFER + (SHIPPING_Z - MAIN_Z - 2 * CORNER);
const ON_SHIPPING = TURN_TWO + CORNER * QUARTER;
/** West end of the shipping belt. */
export const SHIPPING_END_X = shipping.position[0] - shipping.length / 2;
/** Where a sack's middle is when the lift has it: wholly behind the curtain. */
export const LIFT_TAKES_X = SHIPPING_END_X - 0.1;

export const LINE_START = Math.min(...JOINING.map((packer) => MERGE_AT[packer])) - SPUR_LENGTH;
export const LINE_END = ON_SHIPPING + (TRANSFER_X - CORNER - LIFT_TAKES_X);
const LINE_LENGTH = LINE_END - LINE_START;

/** Metres of belt a sack has to itself, on average: 40 sacks a minute at 1 m/s. */
const SPACING = 1.5;
/** Places for sacks on the line. A multiple of the packers, so each keeps its own. */
export const LINE_SLOTS = Math.floor(LINE_LENGTH / SPACING / JOINING.length) * JOINING.length;
export const LINE_PITCH = LINE_LENGTH / LINE_SLOTS;
/** Most a sack lies ahead of or behind its place, and to either side of the middle. */
export const SLIP_ALONG = 0.19;
/** Less on a slim belt: its guides stand 0.35 m from the middle. */
const SLIP_ACROSS = floorOn(4) ? 0.05 : 0.1;
const SLIP_YAW = 0.09;

const chance = (a: number, b: number): number => {
  const n = Math.sin(a * 91.7 + b * 217.3) * 43758.5453;
  return n - Math.floor(n);
};

export const packerOfSlot = (slot: number): number => JOINING[slot % JOINING.length];

/** How a sack happens to lie: its own, and the same for all of one trip. */
export interface SackLie {
  along: number;
  across: number;
  yaw: number;
}
export function sackLie(slot: number, trip: number, out: SackLie): SackLie {
  const key = slot + trip * LINE_SLOTS;
  out.along = (chance(key, 1) - 0.5) * 2 * SLIP_ALONG;
  out.across = (chance(key, 2) - 0.5) * 2 * SLIP_ACROSS;
  // A few land the other way round.
  out.yaw = (chance(key, 3) - 0.5) * 2 * SLIP_YAW + (chance(key, 4) < 0.3 ? Math.PI : 0);
  return out;
}

/** A place's distance along the line, and how many times it has been round, after `travel` metres. */
export function slotDistance(slot: number, travel: number): number {
  const at = (slot * LINE_PITCH + travel) % LINE_LENGTH;
  return LINE_START + at;
}
export const slotTrip = (slot: number, travel: number): number =>
  Math.floor((slot * LINE_PITCH + travel) / LINE_LENGTH);

/** The distance at which this packer's sack comes into being, inside its cabinet. */
export const entryDistance = (packer: number): number => MERGE_AT[packer] - SPUR_LENGTH;

export interface SackPlace {
  x: number;
  z: number;
  /** Direction of travel, as a rotation about y (0 is world +z). */
  heading: number;
}

/**
 * Where a sack of `packer` lies at `distance`, `across` metres to the left of
 * the belt's middle. False while it is still inside its packer.
 */
export function sackPlace(
  packer: number,
  distance: number,
  across: number,
  out: SackPlace
): boolean {
  const merge = MERGE_AT[packer];
  let x: number;
  let z: number;
  let heading: number;
  if (distance < merge) {
    const left = merge - distance;
    if (left > SPUR_LENGTH) return false;
    const arc = MERGE * QUARTER;
    if (left > arc) {
      x = SPUR_X[packer];
      z = MAIN_Z + MERGE + (left - arc);
      heading = Math.PI;
    } else {
      // Travelling -z, then round to +x.
      const turned = QUARTER - left / MERGE;
      x = SPUR_X[packer] + MERGE * (1 - Math.cos(turned));
      z = MAIN_Z + MERGE * (1 - Math.sin(turned));
      heading = Math.PI - turned;
    }
  } else if (distance < TURN_ONE) {
    x = distance;
    z = MAIN_Z;
    heading = QUARTER;
  } else if (distance < ON_TRANSFER) {
    const turned = (distance - TURN_ONE) / CORNER;
    x = TURN_ONE + CORNER * Math.sin(turned);
    z = MAIN_Z + CORNER * (1 - Math.cos(turned));
    heading = QUARTER - turned;
  } else if (distance < TURN_TWO) {
    x = TRANSFER_X;
    z = MAIN_Z + CORNER + (distance - ON_TRANSFER);
    heading = 0;
  } else if (distance < ON_SHIPPING) {
    const turned = (distance - TURN_TWO) / CORNER;
    x = TRANSFER_X - CORNER * (1 - Math.cos(turned));
    z = SHIPPING_Z - CORNER + CORNER * Math.sin(turned);
    heading = -turned;
  } else {
    x = TRANSFER_X - CORNER - (distance - ON_SHIPPING);
    z = SHIPPING_Z;
    heading = -QUARTER;
  }
  // Left of the way it is going.
  out.x = x + across * Math.cos(heading);
  out.z = z - across * Math.sin(heading);
  out.heading = heading;
  return true;
}
