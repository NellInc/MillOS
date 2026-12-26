import { create } from 'zustand';
import type { Camera } from 'three';
import { MEADOW_HOME_START } from '../constants/meadowWay';
import { inspectingOnFoot, useRoomConsole } from '../hooks/useWalkLesson';
import { formatFixed, formatGrouped, translate } from '../i18n';
import { customerDisplayName } from './customerNames';
import { type CustomerOrder, useOperationsCampaignStore } from './operationsCampaignStore';
import { walkShiftMessages } from './walkShift.messages';
import { firstPersonPose } from '../utils/firstPersonPose';
import { sampleWalkingGroundHeight } from '../utils/stepFreeNavigation';
import { useForkliftDriveStore } from './forkliftDriveStore';
import { galleryLift } from './galleryLift';
import { readingsBand, type LotReadings } from '../simulation/lotQuality';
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
type Evidence = NonNullable<ReturnType<typeof useRoomConsole.getState>['shiftEvidence']>;
type Reading = {
  timestamp: number;
  value: number;
  companion?: { tagId: string; value: number; unit: string };
};
type Brief = Pick<CustomerOrder, 'id' | 'customer' | 'requiredKg' | 'shippedKg' | 'dueAtMinute'> & {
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
    order.requiredKg !== brief.requiredKg ||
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
export const predictions = ['higher', 'same', 'lower'] as const;
type Prediction = (typeof predictions)[number];
type Finding = {
  tagId: string;
  unit: string;
  site: 'mill' | 'desk';
  before: number;
  after: number;
  paired?: { tagId: string; unit: string; before: number; after: number };
  prediction?: Prediction;
};

// Match the console's displayed precision, including comma-decimal locales.
export function readingDirection(before: number, after: number): Prediction {
  const delta = Number(formatFixed(after, 2, 'en')) - Number(formatFixed(before, 2, 'en'));
  return delta > 0 ? 'higher' : delta < 0 ? 'lower' : 'same';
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

export function feedAdvice(tag: string, before: number, after: number, pair?: Finding['paired']) {
  const feed = 'RM101.FT001.PV',
    motor = 'RM101.IT001.PV';
  const primary = { tagId: tag, before, after };
  const flow = tag === feed ? primary : pair?.tagId === feed ? pair : undefined;
  if (!flow) return;
  const current = tag === motor ? primary : pair?.tagId === motor ? pair : undefined;
  if (flow.before > 0 && flow.after === 0) return translate(walkShiftMessages, 'stoppedFeed');
  if (flow.before === 0 && flow.after > 0) return translate(walkShiftMessages, 'returnedFeed');
  if (!current || flow.after <= 0 || flow.before <= 0) return;
  const change = readingDirection(flow.before, flow.after);
  if (readingDirection(current.before, current.after) === 'higher') {
    if (change === 'lower') return translate(walkShiftMessages, 'opposed');
    if (change === 'same') return translate(walkShiftMessages, 'loadRise');
  }
}

export function findingLine(f: Finding) {
  const outcome = readingDirection(f.before, f.after);
  const t = (key: Prediction | 'desk' | 'mill') => translate(walkShiftMessages, key);
  const readings = translate(walkShiftMessages, 'readings', {
    site: t(f.site),
    tag: f.tagId,
    unit: f.unit,
    before: formatFixed(f.before, 2),
    after: formatFixed(f.after, 2),
  });
  const other = f.paired;
  const paired = other
    ? ' ' +
      translate(walkShiftMessages, 'paired', {
        tag: other.tagId,
        before: formatFixed(other.before, 2),
        after: formatFixed(other.after, 2),
        unit: other.unit,
      })
    : '';
  const advice = feedAdvice(f.tagId, f.before, f.after, other);
  const report = readings + paired + (advice ? ' ' + advice : '');
  if (!f.prediction) return report;
  return (
    report +
    ' ' +
    translate(walkShiftMessages, f.prediction === outcome ? 'matched' : 'unexpected', {
      guess: t(f.prediction),
      result: t(outcome),
    })
  );
}
type WalkShift = {
  prediction?: Prediction;
  finding?: Finding;
  stage: keyof typeof shiftGoals | null;
  brief?: Brief;
  receipt?: Receipt;
  sample?: Evidence;
  check?: { site: 'mill' | 'desk'; before: Reading; after?: Reading };
  spawn: boolean;
};
const idle: WalkShift = {
  stage: null,
  prediction: undefined,
  finding: undefined,
  spawn: false,
  sample: undefined,
  check: undefined,
  brief: undefined,
  receipt: undefined,
};
export const useWalkShift = create<WalkShift>(() => idle);
const state = useWalkShift.getState;
const update = useWalkShift.setState;
export const endWalkShift = () => update(idle);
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
export function startWalkShift() {
  if (state().stage || !onFoot()) return false;
  update({ stage: 'outbound', spawn: true });
  return true;
}

// Both controllers own their camera. Consume the request once, before
// collecting any input, without changing the saved orbit pose.
export function spawnAtHome(camera: Camera, eye: number, segments: number) {
  if (!state().spawn) return false;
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
export function clockIn() {
  if (state().stage !== 'clockIn' || !near(shiftGate)) return;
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
        requiredKg: order.requiredKg,
        shippedKg: order.shippedKg,
        dueAtMinute: order.dueAtMinute,
        minute: elapsedMinutes,
        ...(intake ? { intake } : {}),
      }
    : undefined;
  update({ stage: 'sampleMill', brief });
}
export function checkHome() {
  if (state().stage === 'walkHome' && near(MEADOW_HOME_START)) update({ stage: 'shiftDone' });
}

// Subscribe for one first-person visit only. A comparison, alarm or note
// for a different batch of readings cannot satisfy this assignment.
export function watchWalkShift() {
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
      update({ stage: 'sampleMill', sample: undefined, check: undefined, prediction: undefined });
    if (
      !e ||
      e === previous.shiftEvidence ||
      !matches(e) ||
      e.session !== useMaterialFlowStore.getState().sessionId
    )
      return;
    if (e.kind === 'sample') {
      update({ stage: 'investigate', sample: e, check: undefined, prediction: undefined });
    } else if (sample && matches(sample)) {
      if (stage === 'investigate' && e.kind === 'investigate') update({ stage: 'handover' });
      if (stage === 'handover' && e.kind === 'handover') {
        const { brief, check, prediction } = state();
        // Freeze the evidence, not a translated sentence or a live tag.
        const paired = check?.after && pairedScans(check.before, check.after);
        const finding =
          check?.after && floorSample
            ? {
                tagId: sample.tagId,
                unit: floorSample.unit,
                site: check.site,
                before: check.before.value,
                after: check.after.value,
                ...(paired ? { paired } : {}),
                prediction,
              }
            : undefined;
        const receipt = brief && shiftProgress(brief, useOperationsCampaignStore.getState().orders);
        update({ ...idle, stage: 'returnBus', brief, receipt, finding });
      }
    }
  });
  const session = useMaterialFlowStore.subscribe((next, prev) => {
    if (next.sessionId !== prev.sessionId && state().stage) endWalkShift();
  });
  return () => {
    bus();
    consoleEvents();
    session();
    endWalkShift();
  };
}
