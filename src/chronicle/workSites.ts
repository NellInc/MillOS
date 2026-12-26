/**
 * Where a finished work is (GW8): the machines whose cards list it, and the one
 * place a player is taken to see it. Pure: no store, no clock.
 *
 * A plan is placed only where the game itself ties it to something that stands
 * in the world. Every plan is on one of the two lists, and `workSites.test.ts`
 * fails when a new one is on neither. Nothing here grants anything (D-007).
 */
import { incidentApproach, type IncidentApproach } from '../constants/incidentPlaces';
import { MEADOW_CROSSING, type RealmPoint } from '../constants/publicRealmLayout';
import { SITE_LAYOUT } from '../constants/siteLayout';
import type { ChronicleState } from './engine';
import { getImprovements, IMPROVEMENTS } from './plans';
import type { ImprovementId } from './types';

export type WorkPlace = 'silos' | 'mills' | 'sifters' | 'bay' | 'yard';

interface WorkSite {
  readonly place: WorkPlace;
  /** The machines whose own cards list the work; none for a work beside no machine. */
  readonly machines: readonly string[];
}

const { machines, cameras } = SITE_LAYOUT;
const ids = (units: readonly { readonly id: string }[]) => units.map((unit) => unit.id);
const silos = ids(machines.silos);
const mills = ids(machines.rollerMills);
const sifters = ids(machines.sifters);

export const WORK_SITES: Readonly<Record<ImprovementId, WorkSite>> = {
  // Each silo has its own grain moisture transmitter.
  'moisture-meters': { place: 'silos', machines: silos },
  // The bearings that overheat are the roller mills'.
  'vibration-monitoring': { place: 'mills', machines: mills },
  // Drawn as twin bins over each mill (CompactMachines).
  'blending-bins': { place: 'mills', machines: mills },
  // The dust filter's incident stands beside a plansifter.
  'aspiration-upgrade': { place: 'sifters', machines: sifters },
  // Drawn as split sieves on each plansifter (CompactMachines).
  'sifter-retrofit': { place: 'sifters', machines: sifters },
  // The mills' rolls, ground in the maintenance bay.
  'roll-regrinding-shop': { place: 'bay', machines: mills },
  'spare-parts-store': { place: 'bay', machines: [] },
  // The trench drain and gullies in the truck yard.
  'drainage-works': { place: 'yard', machines: [] },
};

/** Nothing in the world to go and see yet, or an agreement or people rather than a thing. */
export const WORKS_WITHOUT_A_SITE: readonly ImprovementId[] = [
  'members-library',
  'grain-dryer',
  'standby-generator',
  'haulage-agreement',
  'wind-turbine',
  'heat-recovery',
  'federated-purchasing',
  'solar-canopy',
];

export function workSite(id: ImprovementId): WorkSite | null {
  return Object.prototype.hasOwnProperty.call(WORK_SITES, id) ? WORK_SITES[id] : null;
}

type View = {
  readonly position: readonly [number, number, number];
  readonly target: readonly [number, number, number];
};
/** What a press goes to: a machine, by the Inspect flight, or a view of a place without one. */
type Sight = { readonly machine: string } | { readonly view: View };

const SIGHTS: Readonly<Record<WorkPlace, Sight>> = {
  silos: { machine: silos[0] },
  mills: { machine: mills[0] },
  sifters: { machine: sifters[0] },
  bay: { view: cameras.garage },
  // Low over the trench drain that crosses the lanes at z 95.6.
  yard: { view: { position: [-4, 8, 108], target: [8, 0, 95.6] } },
};

export function workSight(id: ImprovementId): Sight | null {
  const site = workSite(id);
  return site && SIGHTS[site.place];
}

// Marked paths off the walk's own runs, proven both ways with the foot and
// wheel solvers in workSites.walk.test.ts, as the incident beacons' are.
const BAY_PATH: readonly RealmPoint[] = [
  [37, -20],
  [63.59, -20],
  // West of the bay's bollards (x 73.95), east of the silos.
  [73.2, -20],
  [73.2, -2],
  [75.2, -2],
];
/** On the marked crossing itself, beside the west end of the trench drain. */
const DRAIN_STAND: RealmPoint = [MEADOW_CROSSING.x, 95.6];

const APPROACHES: Readonly<Record<WorkPlace, IncidentApproach>> = {
  // The silos' own marked place, beside the first of them.
  silos: { path: [[57, 59]], upstairs: false },
  mills: incidentApproach('bearing_overheat', mills[0])!,
  sifters: incidentApproach('dust_filter_pressure', sifters[0])!,
  bay: { path: BAY_PATH, upstairs: false },
  yard: { path: [DRAIN_STAND], upstairs: false },
};

/** The floor paths the walk's directions add for finished works. */
export const WORK_FLOOR_PATHS: readonly (readonly RealmPoint[])[] = Object.values(APPROACHES)
  .filter((approach) => !approach.upstairs)
  .map((approach) => approach.path);

/** A finished work as somewhere to walk to. */
export type WorkGoal = `work:${ImprovementId}`;
export const workGoal = (id: ImprovementId): WorkGoal => `work:${id}`;
export const isWorkGoal = (goal: string): goal is WorkGoal => goal.startsWith('work:');
export const workOfGoal = (goal: WorkGoal): ImprovementId => goal.slice('work:'.length);

/** The way to a finished work on foot; null when it has no place. */
export function workApproach(goal: WorkGoal): IncidentApproach | null {
  const site = workSite(workOfGoal(goal));
  return site && APPROACHES[site.place];
}

/** A work's name, in the language active now. */
export const workName = (id: ImprovementId): string =>
  getImprovements().find((plan) => plan.id === id)?.label ?? '';

export interface FinishedWork {
  readonly id: ImprovementId;
  /** The shift it was finished at; null when a save does not say. */
  readonly shift: number | null;
}

type Works = Pick<ChronicleState, 'status' | 'improvements'>;

/** The works finished under a running charter, in the order they were finished. */
export function finishedWorks({ status, improvements }: Works): FinishedWork[] {
  if (status !== 'active') return [];
  return improvements
    .filter((p) => p.phase === 'installed' && IMPROVEMENTS.some((plan) => plan.id === p.id))
    .map(({ id, completesShift }) => ({
      id,
      shift:
        typeof completesShift === 'number' && Number.isFinite(completesShift)
          ? completesShift
          : null,
    }))
    .sort((a, b) => (a.shift ?? 0) - (b.shift ?? 0));
}

/** The works this close finished: installed after it and not before it. */
export function worksFinishedBetween(before: Works, after: Works): FinishedWork[] {
  const had = new Set(before.improvements.filter((p) => p.phase === 'installed').map((p) => p.id));
  return finishedWorks(after).filter((work) => !had.has(work.id));
}
