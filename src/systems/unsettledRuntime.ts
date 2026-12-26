/**
 * The unsettled mill on the live plant (simulation/unsettled.ts): the road the
 * tick runs its shipping trucks on, the road the partner knows, ringing the
 * haulier, and the wear a unit fails at. All of it is inert, and every figure
 * the settled mill's, unless a charter signed as unsettled is running;
 * benchmarks, captures, replays and trials never are.
 */
import { minutesLeft, type DockState, type PartnerProposal } from '../simulation/partnerProposals';
import { cardRoad, repriceOnRoad } from '../simulation/unsettledProposal';
import {
  failureOutlook,
  failureWear,
  HAULIER_ANSWER_MINUTES,
  MAX_READINGS,
  ROAD_GAP_FACTOR,
  roadPace,
  roadStretch,
  roadStretchEnds,
  roadUnknown,
  type DockRoad,
  type FailureOutlook,
  type LastService,
  type UnsettledKnowledge,
} from '../simulation/unsettled';
import { isWorkplaceReplayActive } from '../simulation/workplaceReplayRuntime';
import { isBenchmarkRuntime } from '../runtime/runtimeMode';
import { useChronicleStore } from '../stores/chronicleStore';
import { useGameSimulationStore } from '../stores/gameSimulationStore';
import { useOperationsCampaignStore } from '../stores/operationsCampaignStore';
import { usePartnerProposalStore } from '../stores/partnerProposalStore';
import { getWearConfig, useProductionStore } from '../stores/productionStore';
import { useWorkplaceStore } from '../stores/workplaceStore';
import type { MachineData } from '../types';

const finite = (value: number) => (Number.isFinite(value) ? value : 0);

/** The unsettled charter's seed; null in a settled mill, and wherever play is not running. */
export function unsettledSeed(): number | null {
  const { status, charter } = useChronicleStore.getState().chronicle;
  if (status !== 'active' || charter?.mill !== 'unsettled') return null;
  if (isBenchmarkRuntime() || isWorkplaceReplayActive()) return null;
  // A handoff trial measures the plant against itself: it keeps the settled one.
  const { mode, phase, improvement } = useWorkplaceStore.getState().workplace;
  const onTrial = mode === 'game' && improvement && !(phase === 'review' && improvement.verdict);
  return onTrial ? null : charter.seed;
}

const knowledge = (): UnsettledKnowledge => useChronicleStore.getState().chronicle.unsettled ?? {};
const learn = (found: UnsettledKnowledge) =>
  useChronicleStore.setState((state) => {
    const { ringAt, ...kept } = { ...state.chronicle.unsettled, ...found };
    return {
      chronicle: {
        ...state.chronicle,
        unsettled: { ...kept, ...(ringAt === undefined ? {} : { ringAt }) },
      },
    };
  });

/** The plant's clock in minutes since day 0, which the shifts are cut from. */
function clockMinute(): number {
  const { gameDay, gameTime } = useGameSimulationStore.getState();
  return finite(gameDay) * 1440 + finite(gameTime) * 60;
}
const campaignMinute = () => finite(useOperationsCampaignStore.getState().elapsedMinutes);

// ---------------------------------------------------------------------------
// The road
// ---------------------------------------------------------------------------

/** How fast the shipping dock's countdown runs now, against its booking: 1 in a settled mill. */
export function shippingRoadRate(): number {
  const seed = unsettledSeed();
  return seed === null ? 1 : 1 / ROAD_GAP_FACTOR[roadPace(seed, roadStretch(clockMinute()))];
}

/** The road as the partner knows it now, for a dock's facts; nothing in a settled mill. */
export function knownRoad(): { road?: DockRoad } {
  const seed = unsettledSeed();
  if (seed === null) return {};
  const clock = clockMinute();
  const stretch = roadStretch(clock);
  const until = campaignMinute() + roadStretchEnds(stretch) - clock;
  const to = knowledge().roadTo;
  // A plant wound back leaves a later shift known: nobody has asked on this clock.
  if (to === undefined || to < stretch || to > stretch + 1) return { road: { pace: null, until } };
  return {
    road: {
      pace: roadPace(seed, stretch),
      until,
      ...(to > stretch ? { next: roadPace(seed, stretch + 1) } : {}),
    },
  };
}

/** Somebody has asked: this shift's road is known, and the next one's. */
const learnRoad = () => learn({ roadTo: roadStretch(clockMinute()) + 1 });

/**
 * The dock as a record measures it an hour on: on the road its trucks met,
 * asked about or not. The partner still prices the next card on the bookings
 * until somebody asks. The same dock in a settled mill.
 */
export function dockAsMet(dock: DockState): DockState {
  const seed = unsettledSeed();
  if (seed === null || !dock.road) return dock;
  return { ...dock, road: { ...dock.road, pace: roadPace(seed, roadStretch(clockMinute())) } };
}

/** Game minutes until the haulier rings back; null when nobody has rung. */
export function haulierRingsIn(
  ringAt: number | undefined = knowledge().ringAt,
  minute = campaignMinute()
): number | null {
  if (ringAt === undefined) return null;
  const left = ringAt - minute;
  // A call from before the plant was wound back is not answered on this clock.
  return left > HAULIER_ANSWER_MINUTES + 1e-6 ? null : Math.max(0, left);
}

/** Whether a card can still use the haulier's answer: its road is unknown and its window outlasts the call. */
export const canRingHaulier = (proposal: PartnerProposal, minute = campaignMinute()): boolean =>
  proposal.status === 'open' &&
  roadUnknown(cardRoad(proposal)) &&
  minutesLeft(proposal, minute) > HAULIER_ANSWER_MINUTES;

/** Ring the haulier about this shift's road and the next one's. False when there is nothing to ask. */
export function ringHaulier(): boolean {
  const { road } = knownRoad();
  if (!roadUnknown(road) || haulierRingsIn() !== null) return false;
  learn({ ringAt: campaignMinute() + HAULIER_ANSWER_MINUTES });
  return true;
}

/** The dock's own board read on foot: what the haulier would say, at once. False when it is known already. */
export function readRoadAtDock(): boolean {
  if (!roadUnknown(knownRoad().road)) return false;
  learnRoad();
  learn({ ringAt: undefined });
  const store = usePartnerProposalStore.getState();
  store.setProposals(onKnownRoad(store.proposals));
  return true;
}

const onKnownRoad = (proposals: PartnerProposal[]): PartnerProposal[] => {
  const { road } = knownRoad();
  if (!road || road.pace === null) return proposals;
  const next = proposals.map((proposal) => repriceOnRoad(proposal, road));
  return next.some((proposal, i) => proposal !== proposals[i]) ? next : proposals;
};

/**
 * The tick's one call, before the proposals are read: the haulier rings back,
 * and an open card is priced on what is now known. The same list when nothing
 * was found out.
 */
export function stepRoad(proposals: PartnerProposal[], minute: number): PartnerProposal[] {
  if (unsettledSeed() === null) return proposals;
  const { ringAt } = knowledge();
  if (ringAt !== undefined) {
    const left = haulierRingsIn(ringAt, minute);
    if (left === 0) learnRoad();
    if (left === null || left === 0) learn({ ringAt: undefined });
  }
  return onKnownRoad(proposals);
}

// ---------------------------------------------------------------------------
// Where a worn unit fails
// ---------------------------------------------------------------------------

/** The unit's newest service or repair, from its own maintenance record. */
function lastService(machine: Pick<MachineData, 'maintenanceHistory'>): LastService {
  const record = machine.maintenanceHistory?.[0] as
    | { id: string; figures?: { toWear: number } }
    | undefined;
  return { key: record?.id ?? 'first', wear: finite(record?.figures?.toWear ?? 0) };
}

type WornUnit = Pick<MachineData, 'id' | 'type' | 'maintenanceHistory'>;

/**
 * Whether wear taking a unit from `before` to `now` breaks it: at the settled
 * limit always, and in an unsettled mill on crossing its drawn failure wear. A
 * unit already past its draw when the charter was signed runs to the limit.
 */
export function failsFromWear(machine: WornUnit, before: number, now: number): boolean {
  const limits = getWearConfig(machine.type);
  if (now >= limits.breakdownThreshold) return true;
  if (now < limits.warningThreshold) return false;
  const seed = unsettledSeed();
  if (seed === null) return false;
  const at = failureWear(seed, machine.id, limits, lastService(machine));
  return before < at && now >= at;
}

/** What the partner knows of the wear a unit fails at; null in a settled mill, where it is the limit. */
export function wearOutlook(machine: WornUnit, wear: number): FailureOutlook | null {
  const seed = unsettledSeed();
  if (seed === null) return null;
  const service = lastService(machine);
  return failureOutlook(
    seed,
    machine.id,
    getWearConfig(machine.type),
    service,
    wear,
    knowledge().read?.[machine.id] === service.key
  );
}

/** The wear the partner takes a unit to fail at: its limit in a settled mill. */
export function expectedFailureWear(machineId: string, limit: number, wear: number): number {
  const machine = useProductionStore.getState().machines.find((unit) => unit.id === machineId);
  return (machine && wearOutlook(machine, wear)?.expected) ?? limit;
}

/**
 * A wear prediction's window as a range, least and most minutes: `minutesLeft`
 * runs to the middle of the band the warning was given on. Null in a settled
 * mill, and once a unit has outlasted that middle.
 */
export function failureWindow(machineId: string, minutesLeft: number): [number, number] | null {
  const machine = useProductionStore.getState().machines.find((unit) => unit.id === machineId);
  const wear = finite(machine?.metrics?.wear ?? 0);
  const outlook = machine && wearOutlook(machine, wear);
  const seed = unsettledSeed();
  if (!machine || !outlook || seed === null) return null;
  const limits = getWearConfig(machine.type);
  const service = lastService(machine);
  const warned = failureOutlook(seed, machineId, limits, service, limits.warningThreshold, false);
  if (!(minutesLeft > 0) || wear >= warned.expected) return null;
  const perWear = minutesLeft / (warned.expected - wear);
  return [Math.max(0, outlook.from - wear) * perWear, Math.max(0, outlook.to - wear) * perWear];
}

/** Whether a reading at the unit would narrow its range: unsettled, past its warning, not yet read. */
export function canReadUnit(machine: MachineData): boolean {
  const wear = finite(machine.metrics?.wear);
  return (
    wear >= getWearConfig(machine.type).warningThreshold &&
    machine.status !== 'critical' &&
    wearOutlook(machine, wear)?.read === false
  );
}

/** Read the unit at its own screen. False when there is nothing to learn. */
export function readUnit(machineId: string): boolean {
  const machine = useProductionStore.getState().machines.find((unit) => unit.id === machineId);
  if (!machine || !canReadUnit(machine)) return false;
  const { [machineId]: _old, ...others } = knowledge().read ?? {};
  const kept = Object.entries(others).slice(1 - MAX_READINGS);
  learn({ read: { ...Object.fromEntries(kept), [machineId]: lastService(machine).key } });
  return true;
}
