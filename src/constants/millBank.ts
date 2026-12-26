import { artOn } from '../runtime/artSwitches';
import { PROCESS_MACHINE_INSTALL_SCALE, SITE_LAYOUT, type Vec3Tuple } from './siteLayout';

/**
 * A NUMBERED MILL IS A BANK OF THREE (B11).
 *
 * The plant counts four roller mills and goes on counting four: same ids,
 * places, sizes in the saves, one status light, one set of controls. What stands
 * on the floor is three matching machines, shoulder to shoulder along x on one
 * low plinth, each its real size (2.9 m long, 2.64 m to its feed inlet).
 *
 * Every figure is in metres from the plant's own mill anchor, which stays the
 * middle machine's centre: +z is the front, where the operator stands. This
 * file is plain data so that the machines, the pipes, the floor, the walls a
 * player meets and the tests all read one bank.
 */
export const MILL_BANK = {
  machines: 3,
  /** Centre to centre, and so the length of one machine. */
  pitch: 2.9,
  /** The middle machine first: it carries the controls and the plant's own pipe. */
  offsets: [0, -2.9, 2.9],
  plinth: { length: 9.4, depth: 1.84, top: 0.36 },
  /** The casings' flat front and back, inside the plinth's edge. */
  casing: { front: 0.78, back: -0.78 },
  /** Where the feed glass sits on each machine: the port the pipes already use. */
  feed: { y: 2.636, z: 0 },
  /** One level duct shares the intake pipe between the three columns. */
  header: { y: 5.72, radius: 0.25, halfLength: 3.36 },
  /** From the glass up: with the long glasses (B3) that much less of it is steel. */
  // ART B3: the stouter, longer column goes when B3 is on for good
  column: artOn('B3') ? { radius: 0.225, bottom: 4.336 } : { radius: 0.28, bottom: 3.816 },
  /** The bank's one number: west end, front column (`millBankLettering.ts`), and the load dial. */
  plates: {
    west: { x: -4.5, y: 1.24, z: 0.4, width: 0.52, height: 0.4 },
    front: { x: 0, y: 4.76, z: 0.345, width: 1.36, height: 0.98 },
    dial: { x: -4.5, y: 1.66, z: -0.32, diameter: 0.2 },
  },
  /** Where one person minds the whole bank, from the anchor. */
  operator: { x: 0, z: 3 },
} as const;

/** Half the bank's length on the floor: the plinth's ends, and nothing beyond them. */
export const MILL_BANK_HALF_LENGTH = MILL_BANK.plinth.length / 2;

/** Read once, as a page loads: whether the hall is laid out with banks. */
export const MILL_BANKS_ON = artOn('B11');

/**
 * The floor a mill of this size covers. A layout or a save still carries the
 * one machine's size; the bank grows it to its own length and keeps its depth.
 */
export function millFloorSize(size: Vec3Tuple, banked: boolean = MILL_BANKS_ON): Vec3Tuple {
  // ART B11: the plain size goes when B11 is on for good
  if (!banked) return size;
  return [MILL_BANK.plinth.length, size[1], Math.max(size[2], MILL_BANK.plinth.depth)];
}

/** The four banks as they stand in the shipped hall. */
export const MILL_BANK_PLACES = SITE_LAYOUT.machines.rollerMills.map(
  ({ id, position: [x, , z] }) => ({
    id,
    x,
    z,
    minX: x - MILL_BANK_HALF_LENGTH,
    maxX: x + MILL_BANK_HALF_LENGTH,
    minZ: z - MILL_BANK.plinth.depth / 2,
    maxZ: z + MILL_BANK.plinth.depth / 2,
    operator: { x: x + MILL_BANK.operator.x, z: z + MILL_BANK.operator.z },
  })
);

/**
 * Yellow posts on the pad, off a bank's front corners. The west corners go
 * without, so that a hand has room at the belt wheels there; the last bank's east
 * corner has the hall's own rail beside it.
 */
export const MILL_BANK_BOLLARDS = MILL_BANK_PLACES.slice(0, -1).map(({ id, maxX }) => ({
  id: `${id}-bollard-east`,
  x: maxX + 0.25,
  z: 31.35,
}));

/** Metres to the authored frame the mill's older parts and placards are drawn in. */
export const MILL_AUTHORED = 1 / PROCESS_MACHINE_INSTALL_SCALE.rollerMill;
