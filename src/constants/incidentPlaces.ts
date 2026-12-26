import { artOn } from '../runtime/artSwitches';
import type { IncidentKind } from '../stores/operationsCampaignStore';
import { MILL_BANK, MILL_BANKS_ON } from './millBank';
import type { RealmPoint } from './publicRealmLayout';
import { SITE_LAYOUT, type Vec3Tuple } from './siteLayout';

/**
 * Where an incident's beacon stands, and what its machine is called. Beside
 * the machine that failed, for every kind that names one; otherwise the kind's
 * own place on the site. Pure and free of three.js, so the walk's directions
 * (a DOM surface) and the beacons (the scene) read one answer.
 */
type Placed = { readonly id: string; readonly position: Vec3Tuple };
const { machines, machineDimensions } = SITE_LAYOUT;

/** A machine-bound kind's beacon, from the machine's own centre. */
const BESIDE: Partial<
  Record<IncidentKind, { units: readonly Placed[]; offset: readonly [number, number, number] }>
> = {
  bearing_overheat: {
    units: machines.rollerMills,
    offset: MILL_BANKS_ON
      ? // At the bank's front, by its west machine (B11): on the pad, its ring clear of the plinth.
        [-MILL_BANK.pitch, 0.18, 2.2]
      : [-machineDimensions.rollerMill[0] / 2 - 1.4, 0.08, 0], // ART B11: goes when B11 is on for good
  },
  dust_filter_pressure: { units: machines.sifters, offset: [5.25, 0.08, 2.75] },
  packaging_shortage: { units: machines.packers, offset: [-5, 0.08, 0] },
};

/** The machine each machine-bound kind takes when its record names none. */
const DEFAULT_UNIT: Partial<Record<IncidentKind, string>> = {
  bearing_overheat: 'rm-101',
  dust_filter_pressure: 'sifter-b',
  packaging_shortage: 'packer-0',
};

const SITE_PLACES: Partial<Record<IncidentKind, Vec3Tuple>> = {
  // Off the south end of the silo bank. The old point sat 5 m from Silo
  // Epsilon's centre, inside its 6 m discharge enclosure.
  power_sag: [
    machines.silos[4].position[0],
    0.04,
    machines.silos[4].position[2] - machineDimensions.silo[2] / 2 - 2.5,
  ],
  delayed_truck: [24, 0.04, SITE_LAYOUT.docks.shipping.bayCentre[2] + 14],
  supplier_contamination: [-22, 0.04, SITE_LAYOUT.docks.receiving.bayCentre[2] - 14],
  severe_rain: [118, SITE_LAYOUT.datum.water + 0.04, 116],
  control_network_degraded: [SITE_LAYOUT.portals.eastService.centre[0] - 7, 0.08, -20],
};

/** The unit an incident of this kind stands beside; null for a kind with no machine. */
export function incidentUnitId(kind: IncidentKind, machineId?: string | null): string | null {
  const units = BESIDE[kind]?.units;
  if (!units) return null;
  return units.some((unit) => unit.id === machineId) ? machineId! : DEFAULT_UNIT[kind]!;
}

export function incidentPlace(kind: IncidentKind, machineId?: string | null): Vec3Tuple {
  const beside = BESIDE[kind];
  if (!beside) return SITE_PLACES[kind]!;
  const id = incidentUnitId(kind, machineId);
  const { position } = beside.units.find((unit) => unit.id === id)!;
  return [
    position[0] + beside.offset[0],
    position[1] + beside.offset[1],
    position[2] + beside.offset[2],
  ];
}

/** A roller mill's painted designation ('R.M. 103'); null for any other id. */
export function millDesignation(machineId?: string | null): string | null {
  const match = /^rm-(\d+)$/.exec(machineId ?? '');
  return match ? `R.M. ${match[1]}` : null;
}

/** How a visitor on foot reaches a beacon: a marked path off the walk's own runs. */
export interface IncidentApproach {
  /** From a corner or straight of the walk's network to a stand beside the beacon. */
  readonly path: readonly RealmPoint[];
  /** The beacon stands on the sifter gallery, by the lift. */
  readonly upstairs: boolean;
}

// Proven with the walk's own foot and wheel solvers, both ways, in
// incidentApproach.test.ts. Every point ends within reach of its beacon.
const FLOOR_APPROACHES: Readonly<Record<string, readonly RealmPoint[]>> = {
  'rm-101': [
    [-24, 33],
    [-26.96, 32],
  ],
  'rm-102': [
    [-17, 33],
    [-14.37, 31.41],
  ],
  'rm-103': [
    [-17, 33],
    [-0.37, 31.41],
  ],
  // East of the shipping conveyor: up the aisle beside the lift.
  'rm-104': [
    [13.63, 10],
    [13.63, 28.59],
  ],
  'packer-0': [
    [-8, -9],
    [-11.59, -10.59],
  ],
  'packer-1': [
    [-5, -9],
    [-5, -10],
  ],
  'packer-2': [
    [3, -9],
    [3, -10],
  ],
  power_sag: [
    [37, -20],
    [63.59, -20],
    [63.59, -2.91],
  ],
  delayed_truck: [
    [30.8, 82],
    [25.41, 76.41],
  ],
  supplier_contamination: [
    [-6, -76],
    [-20, -75],
  ],
  control_network_degraded: [
    [37, -20],
    [34.6, -20],
  ],
  // The hall's furniture stops a player: each stand is on clear floor, and the
  // walks they leave are `hallWalks.ts`'s. ART A24: these replace the ones above.
  ...(artOn('A24') && {
    'rm-102': [
      [-17, 33],
      [-13, 33],
    ],
    'rm-103': [
      [-17, 33],
      [1, 33],
    ],
    'rm-104': [
      [15, 15.6],
      [15, 28.2],
    ],
    'packer-0': [
      [-8, -9],
      [-13, -9],
      [-13, -10.6],
    ],
  }),
  // Every bank is met from the front (B11): these replace the mills' ones above.
  ...(MILL_BANKS_ON && {
    'rm-101': [
      [-24, 33],
      [-25.4, 32.6],
    ],
    'rm-102': [
      [-17, 33],
      [-14.4, 32.6],
    ],
    'rm-103': [
      [-17, 33],
      [-0.4, 32.6],
    ],
    'rm-104': [
      [-17, 33],
      [13.6, 32.6],
    ],
  }),
};
/** The gallery walk runs along z 23.55, 0.8 m off each sifter's beacon. */
const GALLERY_WALK_Z = 23.55;
const GALLERY_WALK_EAST = 18;

/**
 * The approach to an incident's beacon, or null when nobody can walk to it:
 * the high-water beacon stands in the river. Working if every other kind, on
 * every machine it can name, has one.
 */
export function incidentApproach(
  kind: IncidentKind,
  machineId?: string | null
): IncidentApproach | null {
  const unit = incidentUnitId(kind, machineId);
  if (kind === 'dust_filter_pressure') {
    const [x] = incidentPlace(kind, unit);
    return { path: [[Math.min(x, GALLERY_WALK_EAST), GALLERY_WALK_Z]], upstairs: true };
  }
  const path = FLOOR_APPROACHES[unit ?? kind];
  return path ? { path, upstairs: false } : null;
}

export const INCIDENT_FLOOR_PATHS = Object.values(FLOOR_APPROACHES);
export const INCIDENT_GALLERY_STANDS = machines.sifters.map(
  ({ id }) => incidentApproach('dust_filter_pressure', id)!.path
);
