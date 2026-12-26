import { MILL_BANK, MILL_BANKS_ON } from '../../constants/millBank';
import { PALLET_LINE, RING_PACKER_ID } from '../../constants/palletLineLayout';
import type { Vec3Tuple } from '../../constants/siteLayout';
import { MachineType } from '../../types';
import { PROCESS_PAD_TOP } from '../infrastructure/hallDressingLayout';

/**
 * WHERE TROUBLE SHOWS ON EACH KIND OF MACHINE (B5), in metres from the plant's
 * own anchor (`machine.position`).
 *
 * Named places and never a shape, so the signs fit the machines as they are and
 * as they are being rebuilt: a new casing only has to move a point here.
 */
export interface TroubleAnchors {
  /** The cover that comes loose: its middle on the casing's face, and which way it faces (yaw). */
  readonly hatch: { readonly at: Vec3Tuple; readonly yaw: number };
  /** Which way the door's smoke leans as it climbs, x and z per metre: clear of the lamps. */
  readonly lean: readonly [number, number];
  /** Where meal or flour lies, and how far a full spill reaches, m. */
  readonly spill: { readonly at: Vec3Tuple; readonly radius: number };
  /** What it lies on, and in which colour: cracked wheat under a mill, flour under the rest. */
  readonly stock: 'meal' | 'flour' | 'grain';
  /** Flour that falls through the gallery's throat onto the floor under a sifter. */
  readonly fall: {
    readonly from: Vec3Tuple;
    readonly floor: number;
    readonly radius: number;
  } | null;
}

const MILL_ONE: TroubleAnchors = {
  hatch: { at: [-0.4, 1.04, 1.1], yaw: 0 },
  lean: [-0.16, 0.03],
  spill: { at: [-0.34, PROCESS_PAD_TOP, 1.56], radius: 1.2 },
  stock: 'meal',
  fall: null,
};
/** The bank's middle machine, which carries the controls: its left door, and its deck. */
const MILL_THREE: TroubleAnchors = {
  hatch: { at: [-0.6, 0.98, MILL_BANK.casing.front + 0.09], yaw: 0 },
  // West: the stack lamp and the beacon are to the east, and the mill's number hangs over it.
  lean: [-0.4, 0.05],
  // Against the plinth, where the door's stream comes down; only its foot lies on the mat.
  spill: { at: [-0.66, PROCESS_PAD_TOP, 1.2], radius: 1.1 },
  stock: 'meal',
  fall: null,
};

const ANCHORS: Partial<Record<MachineType, TroubleAnchors>> = {
  [MachineType.ROLLER_MILL]: MILL_BANKS_ON ? MILL_THREE : MILL_ONE,
  [MachineType.PLANSIFTER]: {
    hatch: { at: [-0.98, 1.3, 1.61], yaw: 0 },
    lean: [-0.12, 0.05],
    // The gallery deck lies 0.15 m under the machine's anchor.
    spill: { at: [-0.95, -0.15, 1.86], radius: 1.1 },
    stock: 'flour',
    fall: { from: [0.1, -0.35, 0.12], floor: -9, radius: 1.7 },
  },
  [MachineType.PACKER]: {
    hatch: { at: [-1.18, 1.86, 0], yaw: -Math.PI / 2 },
    // Away from the beacon on its front corner.
    lean: [-0.1, -0.13],
    spill: { at: [-1.42, 0.174, 0.05], radius: 1.2 },
    stock: 'flour',
    fall: null,
  },
  [MachineType.SILO]: {
    // On the drum's west side (6 m out), towards the hall: its discharge drive.
    // Midway between two of its ribs, and clear of the floodlight on the pad.
    hatch: { at: [-6.03, 1.62, -0.35], yaw: -1.629 },
    lean: [-0.1, 0.12],
    spill: { at: [-6.32, PROCESS_PAD_TOP, -0.37], radius: 1.1 },
    stock: 'grain',
    fall: null,
  },
};

/** B1's turning packer: its side door, up on the housing over the ring. */
const RING: TroubleAnchors | null = PALLET_LINE
  ? {
      ...ANCHORS[MachineType.PACKER]!,
      hatch: { at: [-1.13, 2.46, -0.02], yaw: -Math.PI / 2 },
    }
  : null;

export const troubleAnchors = (type: MachineType, id?: string): TroubleAnchors | null =>
  RING && id === RING_PACKER_ID ? RING : (ANCHORS[type] ?? null);

/**
 * Where somebody stands to look into a mill's trouble: on the pad, an arm's
 * length off the casing and clear of the spill, turned to the open cover.
 */
export const MILL_LOOK = MILL_BANKS_ON
  ? ({ x: 0.78, z: 1.86 } as const)
  : ({ x: 0.98, z: 1.95 } as const);

/** The turn (yaw, a walker's own sense: 0 looks along +z) from a stand to a point. */
export const facing = (from: readonly [number, number], to: readonly [number, number]): number =>
  Math.atan2(to[0] - from[0], to[1] - from[1]);
