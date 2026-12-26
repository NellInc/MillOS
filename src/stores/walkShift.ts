import { create } from 'zustand';
import type { Camera } from 'three';
import { MEADOW_HOME_START } from '../constants/meadowWay';
import { inspectingOnFoot, useRoomConsole } from '../hooks/useWalkLesson';
import { formatFixed, formatGrouped, translate } from '../i18n';
import { customerDisplayName } from './customerNames';
import { type CustomerOrder, useOperationsCampaignStore } from './operationsCampaignStore';
import { useBreakdownStore } from './breakdownStore';
import { useProductionStore, wearHoldsWarning } from './productionStore';
import { walkShiftMessages } from './walkShift.messages';
import { firstPersonPose } from '../utils/firstPersonPose';
import { sampleWalkingGroundHeight } from '../utils/stepFreeNavigation';
import { useForkliftDriveStore } from './forkliftDriveStore';
import { galleryLift } from './galleryLift';
import { readingsBand, type LotReadings } from '../simulation/lotQuality';
import { millGoal, millOfTag, millToCheck } from '../simulation/millRound';
import type { Prediction, WalkFinding } from '../simulation/walkFinding';
import { useUIStore } from './uiStore';
import { useMobileControlStore } from './mobileControlStore';
import { useMaterialFlowStore } from './materialFlowStore';
import { route42, useRoutePrompt } from './route42Ride';

export const shiftGate = [37, 42] as const;
export const shiftGoals = {
  outbound: 'meadowStop',
  clockIn: 'gate',
  sampleMill: 'hall',
  investigate: 'gallery',
  followMill: 'hall',
  followDesk: 'gallery',
  handover: 'gallery',
  returnBus: 'millStop',
  walkHome: 'home',
  shiftDone: 'home',
} as const;
// How a finding is compared and worded lives apart from this store, so the
// campaign's logbook and review can word one too.
export { feedAdvice, findingLine, predictions, readingDirection } from '../simulation/walkFinding';
type Evidence = NonNullable<ReturnType<typeof useRoomConsole.getState>['shiftEvidence']>;
type Reading = {
  timestamp: number;
  value: number;
  companion?: { tagId: string; value: number; unit: string };
};
type Brief = Pick<CustomerOrder, 'id' | 'customer' | 'requiredKg' | 'shippedKg' | 'dueAtMinute'> & {
  recipe?: CustomerOrder['recipe'];
  minute: number;
  intake?: LotReadings & { id: string };
};
type Receipt = { shipped: number; remaining: number; status: CustomerOrder['status'] };

// Keep following the original dispatch order even if the line has started
// making the next product. A changed or withdrawn record cannot prove shipment.
export function shiftProgress(brief: Brief, orders: readonly CustomerOrder[]): Receipt | undefined {
  const order = orders.find((o) => o.id === brief.id);
  if (
    !order ||
    order.customer !== brief.customer ||
    // A programme taken larger (GW1) grows its orders; nothing makes one smaller.
    order.requiredKg < brief.requiredKg ||
    (brief.recipe !== undefined && order.recipe.id !== brief.recipe.id) ||
    !Number.isFinite(order.shippedKg) ||
    order.shippedKg < brief.shippedKg
  )
    return;
  return {
    shipped: order.shippedKg - brief.shippedKg,
    remaining: Math.max(0, order.requiredKg - order.shippedKg),
    status: order.status,
  };
}

// A receipt identifies an intake, not the blend currently on the rolls.
// Never substitute a crop-year average for an unmeasured load.
export function latestWheatReceipt() {
  let latest;
  for (const lot of useMaterialFlowStore.getState().sourceLots.values()) {
    if (
      lot.origin !== 'receiving' ||
      lot.materialType !== 'wheat_grain' ||
      !(lot.receivedKg > 0) ||
      !Number.isFinite(lot.simulationTime)
    )
      continue;
    if (!latest || lot.simulationTime >= latest.simulationTime) latest = lot;
  }
  if (!latest?.crop) return;
  const { moisturePct, proteinPct, fallingNumberS } = latest.crop;
  if (![moisturePct, proteinPct, fallingNumberS].every(Number.isFinite)) return;
  return { id: latest.id, moisturePct, proteinPct, fallingNumberS };
}

export function shiftOrderLine(brief: Brief, receipt?: Receipt) {
  const customer = customerDisplayName(brief.customer);
  if (!receipt) {
    const minutes = brief.dueAtMinute - brief.minute;
    const deadline = translate(walkShiftMessages, minutes < 0 ? 'overdue' : 'due', {
      customer,
      kg: formatGrouped(Math.round(brief.requiredKg - brief.shippedKg)),
      minutes: formatGrouped(Math.ceil(Math.abs(minutes))),
    });
    const lot = brief.intake;
    if (!lot) return deadline;
    return (
      deadline +
      ' ' +
      translate(walkShiftMessages, 'intake', {
        lot: lot.id,
        moisture: formatFixed(lot.moisturePct, 2),
        protein: formatFixed(lot.proteinPct, 2),
        falling: formatFixed(lot.fallingNumberS, 1),
        action: translate(walkShiftMessages, readingsBand(lot)),
      })
    );
  }
  return translate(
    walkShiftMessages,
    receipt.status === 'cancelled'
      ? 'cancelled'
      : receipt.status === 'fulfilled'
        ? 'filled'
        : 'open',
    {
      customer,
      kg: formatGrouped(Math.round(receipt.shipped)),
      left: formatGrouped(Math.ceil(receipt.remaining)),
    }
  );
}
export function pairedScans(a: Reading, b: Reading) {
  const x = a.companion,
    y = b.companion;
  if (
    !x ||
    !y ||
    x.tagId !== y.tagId ||
    x.unit !== y.unit ||
    !Number.isFinite(x.value) ||
    !Number.isFinite(y.value)
  )
    return;
  return { tagId: x.tagId, unit: x.unit, before: x.value, after: y.value };
}

type Snapshot = {
  session?: string;
  archived?: NonNullable<ReturnType<typeof useRoomConsole.getState>['floorSample']>;
  reading?: Snapshot['archived'];
  prediction?: Prediction;
  finding?: WalkFinding;
  /**
   * The roller mill this shift is asked about, chosen as it starts and kept to
   * its end. Absent on a shift begun before the choice: the first mill then.
   */
  mill?: string;
  stage: keyof typeof shiftGoals | null;
  brief?: Brief;
  receipt?: Receipt;
  sample?: Evidence;
  check?: { site: 'mill' | 'desk'; before: Reading; after?: Reading };
  spawn: boolean;
};
type WalkShift = Snapshot & { parked?: Snapshot };
const idle: WalkShift = {
  session: undefined,
  parked: undefined,
  archived: undefined,
  reading: undefined,
  stage: null,
  prediction: undefined,
  finding: undefined,
  mill: undefined,
  spawn: false,
  sample: undefined,
  check: undefined,
  brief: undefined,
  receipt: undefined,
};
export const useWalkShift = create<WalkShift>(() => idle);
/**
 * Where the shift goes next: a mill's own screen while a reading is wanted at
 * one, and the marked place otherwise. The follow-up goes back to whichever
 * mill was sampled.
 */
export function shiftGoal({ stage, mill, sample }: Pick<Snapshot, 'stage' | 'mill' | 'sample'>) {
  if (!stage) return null;
  if (stage === 'sampleMill') return millGoal(mill);
  if (stage === 'followMill') return millGoal(sample && millOfTag(sample.tagId));
  return shiftGoals[stage];
}
const state = useWalkShift.getState;
const update = useWalkShift.setState;
export const endWalkShift = () => update(idle);
// Keep detached work out of the live console so a detour cannot complete it.
export function pauseWalkShift() {
  const { parked, ...walk } = state();
  if (parked || !walk.stage) return;
  if (walk.stage === 'shiftDone') return endWalkShift();
  update({ ...idle, parked: walk });
}

function revalidate(walk: Snapshot) {
  const { session, brief, sample, reading, stage } = walk;
  const { orders, elapsedMinutes } = useOperationsCampaignStore.getState();
  const { floorSample, shiftEvidence } = useRoomConsole.getState();
  const changed = session !== undefined && session !== useMaterialFlowStore.getState().sessionId;
  const withdrawn =
    brief && !walk.receipt && (elapsedMinutes < brief.minute || !shiftProgress(brief, orders));
  const matches = (r?: Evidence | Snapshot['reading']) =>
    r &&
    sample &&
    r.session === sample.session &&
    r.tagId === sample.tagId &&
    r.timestamp === sample.timestamp;
  if (
    changed ||
    withdrawn ||
    (sample &&
      (sample.session !== useMaterialFlowStore.getState().sessionId ||
        !matches(floorSample) ||
        !matches(shiftEvidence) ||
        floorSample?.value !== reading?.value ||
        floorSample?.unit !== reading?.unit ||
        shiftEvidence?.kind !== (stage === 'investigate' ? 'sample' : 'investigate')))
  ) {
    update({
      ...idle,
      session: useMaterialFlowStore.getState().sessionId,
      mill: walk.mill,
      stage: changed || withdrawn ? 'clockIn' : 'sampleMill',
      brief: changed || withdrawn ? undefined : brief,
      archived: reading ?? walk.archived,
    });
  } else update({ ...walk, parked: undefined });
}

export function resumeWalkShift() {
  const { parked } = state();
  if (!parked) return false;
  revalidate(parked);
  return true;
}

export function predictReading(choice: Prediction) {
  const { stage, sample, check, prediction } = state();
  if (stage === 'handover' && sample && !check)
    update({ prediction: choice === prediction ? undefined : choice });
}

// The choice changes where the next measurement has to be taken. Never
// manufacture a change, advance the plant clock, or write a setpoint.
export function checkShiftReading(
  site: 'mill' | 'desk',
  observed: Reading & { tagId: string; quality: string }
) {
  const { sample, stage, check } = state();
  const { open, instrumentOrigin, tagIds, floorSample, shiftEvidence } = useRoomConsole.getState();
  const { tagId, value, timestamp, companion } = observed;
  const age = Date.now() - timestamp;
  if (
    !sample ||
    !open ||
    !floorSample ||
    shiftEvidence?.kind !== 'investigate' ||
    sample.session !== useMaterialFlowStore.getState().sessionId ||
    ![floorSample, shiftEvidence, sample].every(
      (s) => s.tagId === tagId && s.session === sample.session && s.timestamp === sample.timestamp
    ) ||
    observed.quality !== 'GOOD' ||
    !Number.isFinite(value) ||
    !(age >= 0 && age <= 5000 && timestamp > sample.timestamp)
  )
    return;
  const atDesk = instrumentOrigin === 'room' || (!instrumentOrigin && !tagIds);
  if (stage === 'handover' && !check && atDesk) {
    update({
      stage: site === 'mill' ? 'followMill' : 'followDesk',
      check: { site, before: { value, timestamp, companion } },
    });
    return;
  }
  if (
    check?.site !== site ||
    timestamp <= check.before.timestamp ||
    (site === 'mill'
      ? stage !== 'followMill' || instrumentOrigin !== 'mill' || !tagIds?.includes(tagId)
      : stage !== 'followDesk' || !atDesk)
  )
    return;
  update({ stage: 'handover', check: { ...check, after: { value, timestamp, companion } } });
}

function onFoot() {
  return (
    firstPersonPose.active &&
    !route42.riding &&
    !route42.request &&
    !route42.released &&
    !galleryLift.upstairs &&
    !galleryLift.moving &&
    !useForkliftDriveStore.getState().drivenId &&
    !inspectingOnFoot()
  );
}
/** The mill that most needs checking now, by the wear the plant already shows. */
function neediestMill() {
  const { predictiveAlerts } = useBreakdownStore.getState();
  return millToCheck(
    useProductionStore.getState().machines.map((machine) => ({
      id: machine.id,
      wear: machine.metrics?.wear,
      warned:
        wearHoldsWarning(machine) ||
        predictiveAlerts.some(
          (alert) => alert.machineId === machine.id && !alert.acknowledged && !!alert.windowFromWear
        ),
    }))
  );
}
export function startWalkShift() {
  if (state().stage || state().parked || (useUIStore.getState().fpsMode && !onFoot())) return false;
  update({
    ...idle,
    session: useMaterialFlowStore.getState().sessionId,
    mill: neediestMill(),
    stage: 'outbound',
    spawn: true,
  });
  return true;
}

// Both controllers own their camera. Consume the request once, before
// collecting any input, without changing the saved orbit pose.
export function spawnAtHome(camera: Camera, eye: number, segments: number) {
  if (!state().spawn || !firstPersonPose.active) return false;
  if (!onFoot()) {
    endWalkShift();
    return false;
  }
  const [x, z] = MEADOW_HOME_START;
  camera.position.set(x, eye + sampleWalkingGroundHeight(x, z, segments), z);
  camera.rotation.set(0, Math.PI, 0, 'YXZ');
  update({ spawn: false });
  return true;
}

function near([x, z]: readonly [number, number]) {
  return onFoot() && Math.hypot(firstPersonPose.x - x, firstPersonPose.z - z) < 1.6;
}
/** True where J is the shift's own key: all through a shift, and at the gate. */
export const shiftOwnsKey = (): boolean => state().stage !== null || near(shiftGate);
/** True when it clocked in: only at the gate, and only at that point of the shift. */
export function clockIn(): boolean {
  if (state().stage !== 'clockIn' || !near(shiftGate)) return false;
  const { orders, activeOrderId, elapsedMinutes } = useOperationsCampaignStore.getState();
  const order = orders.find(
    (o) =>
      o.id === activeOrderId &&
      o.status !== 'fulfilled' &&
      o.status !== 'cancelled' &&
      o.requiredKg > o.shippedKg
  );
  const intake = order && latestWheatReceipt();
  const brief = order
    ? {
        id: order.id,
        customer: order.customer,
        recipe: order.recipe,
        requiredKg: order.requiredKg,
        shippedKg: order.shippedKg,
        dueAtMinute: order.dueAtMinute,
        minute: elapsedMinutes,
        ...(intake ? { intake } : {}),
      }
    : undefined;
  update({ stage: 'sampleMill', brief });
  return true;
}
export function checkHome() {
  if (state().stage === 'walkHome' && near(MEADOW_HOME_START)) update({ stage: 'shiftDone' });
}

// Subscribe for one first-person visit only. A comparison, alarm or note
// for a different batch of readings cannot satisfy this assignment.
export function watchWalkShift(keepForReturn = false) {
  const bus = useRoutePrompt.subscribe(({ arrival }) => {
    const { stage, spawn } = state();
    if (spawn || !arrival) return;
    if (stage === 'outbound' && arrival === 'mill') update({ stage: 'clockIn' });
    if (stage === 'returnBus' && arrival === 'meadow') update({ stage: 'walkHome' });
  });
  const consoleEvents = useRoomConsole.subscribe(({ shiftEvidence: e, floorSample }, previous) => {
    const { stage, sample } = state();
    if (!sample && stage !== 'sampleMill') return;
    const matches = (reading: Evidence) =>
      floorSample &&
      floorSample.tagId === reading.tagId &&
      floorSample.timestamp === reading.timestamp &&
      floorSample.session === reading.session;
    if (sample && (!matches(sample) || !e))
      update({
        stage: 'sampleMill',
        archived: state().reading,
        reading: undefined,
        sample: undefined,
        check: undefined,
        prediction: undefined,
      });
    if (
      !e ||
      e === previous.shiftEvidence ||
      !matches(e) ||
      e.session !== useMaterialFlowStore.getState().sessionId
    )
      return;
    if (e.kind === 'sample') {
      update({
        stage: 'investigate',
        archived: undefined,
        reading: floorSample,
        sample: e,
        check: undefined,
        prediction: undefined,
      });
    } else if (sample && matches(sample)) {
      if (stage === 'investigate' && e.kind === 'investigate') update({ stage: 'handover' });
      if (stage === 'handover' && e.kind === 'handover') {
        const { brief, check, prediction, mill } = state();
        // Freeze the evidence, not a translated sentence or a live tag.
        const paired = check?.after && pairedScans(check.before, check.after);
        const finding: WalkFinding | undefined =
          check?.after && floorSample
            ? {
                tagId: sample.tagId,
                unit: floorSample.unit,
                site: check.site,
                before: check.before.value,
                after: check.after.value,
                ...(paired ? { paired } : {}),
                ...(prediction ? { prediction } : {}),
              }
            : undefined;
        const campaign = useOperationsCampaignStore.getState();
        const receipt = brief && shiftProgress(brief, campaign.orders);
        update({
          ...idle,
          session: sample.session,
          mill,
          stage: 'returnBus',
          brief,
          receipt,
          finding,
        });
        // The console has just saved the player's note. It carries the finding, so
        // the plant's save keeps it and the shift review reads it from there.
        const note = campaign.logbook.at(-1);
        if (finding && note?.actor === 'operator' && note.relatedId === finding.tagId)
          useOperationsCampaignStore.setState({
            logbook: [...campaign.logbook.slice(0, -1), { ...note, finding }],
          });
      }
    }
  });
  const exit = useUIStore.subscribe((next, previous) => {
    if (previous.fpsMode && !next.fpsMode) pauseWalkShift();
  });
  const session = useMaterialFlowStore.subscribe((next, prev) => {
    if (next.sessionId !== prev.sessionId && state().stage) revalidate(state());
  });
  return () => {
    bus();
    consoleEvents();
    session();
    exit();
    if (!keepForReturn) endWalkShift();
    else if (!useUIStore.getState().fpsMode || useMobileControlStore.getState().mobilePanelVisible)
      pauseWalkShift();
  };
}
