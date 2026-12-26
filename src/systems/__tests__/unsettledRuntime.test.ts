import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { STANDARD_GAME_SPEED } from '../../simulation/pace';
import { DEFAULT_CHARTER } from '../../chronicle/charter';
import { resetUnifiedTickState, unifiedGameTick } from '../UnifiedGameTick';
import type { TickContext } from '../CentralTickSystem';
import { setLocale } from '../../i18n';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { useQCLabStore } from '../../stores/qcLabStore';
import { useTruckScheduleStore } from '../../stores/truckScheduleStore';
import { useUIStore } from '../../stores/uiStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { getWearConfig, useProductionStore } from '../../stores/productionStore';
import { useBreakdownStore } from '../../stores/breakdownStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { useChronicleStore } from '../../stores/chronicleStore';
import {
  defaultSavedLogisticsLayout,
  useLogisticsLayoutStore,
} from '../../stores/logisticsLayoutStore';
import { usePartnerProposalStore } from '../../stores/partnerProposalStore';
import { answerPartnerProposal } from '../partnerProposalRuntime';
import {
  minutesToFailure,
  priceAll,
  PROPOSAL_KIND_IDS,
  sanitizeProposal,
  type PartnerProposal,
} from '../../simulation/partnerProposals';
import { describeProposalRecord } from '../../simulation/shiftReview';
import { cardRoad, roadRanges } from '../../simulation/unsettledProposal';
import {
  failureWear,
  HAULIER_ANSWER_MINUTES,
  roadPace,
  roadStretch,
  type RoadPace,
} from '../../simulation/unsettled';
import {
  canReadUnit,
  canRingHaulier,
  failsFromWear,
  failureWindow,
  haulierRingsIn,
  knownRoad,
  readRoadAtDock,
  readUnit,
  ringHaulier,
  shippingRoadRate,
  wearOutlook,
} from '../unsettledRuntime';
import { MachineType, type MachineData } from '../../types';

const tick = (): void =>
  unifiedGameTick({
    deltaSeconds: 0.5,
    gameTime: useGameSimulationStore.getState().gameTime,
    gameSpeed: STANDARD_GAME_SPEED,
    elapsedTime: 0,
    tickCount: 0,
  } satisfies TickContext);
const minute = () => useOperationsCampaignStore.getState().elapsedMinutes;
const proposals = () => usePartnerProposalStore.getState().proposals;
const byId = (id: string) => proposals().find((proposal) => proposal.id === id)!;
const stretchNow = () => {
  const { gameDay, gameTime } = useGameSimulationStore.getState();
  return roadStretch(gameDay * 1440 + gameTime * 60);
};
const mill = (wear: number, id = 'rm-101'): MachineData =>
  ({
    id,
    name: 'R.M. 101',
    type: MachineType.ROLLER_MILL,
    position: [0, 0, 0],
    size: [1, 1, 1],
    rotation: 0,
    status: 'running',
    metrics: { rpm: 1, temperature: 40, vibration: 1, load: 80, wear, efficiency: 90 },
    lastMaintenance: '',
    nextMaintenance: '',
  }) as unknown as MachineData;

/** A charter seed whose road runs at these paces this shift and the next. */
function seedFor(now: RoadPace, next: RoadPace): number {
  for (let seed = 1; seed < 5000; seed++)
    if (roadPace(seed, stretchNow()) === now && roadPace(seed, stretchNow() + 1) === next)
      return seed;
  throw new Error('no such road');
}
const sign = (seed: number, mill: 'settled' | 'unsettled' = 'unsettled') =>
  useChronicleStore.getState().sign({ ...DEFAULT_CHARTER, mode: 'sandbox', mill }, seed);

/** The early-programme card, raised by the real tick with one programme open. */
function earlyCard(): PartnerProposal<'commitment'> {
  const campaign = useOperationsCampaignStore.getState();
  useOperationsCampaignStore.setState({
    orders: campaign.orders.map((order) => ({
      ...order,
      status: 'fulfilled' as const,
      shippedKg: order.requiredKg,
      completedAtMinute: 1,
    })),
    activeOrderId: null,
  });
  useOperationsCampaignStore.getState().acceptNextProgramme('operator');
  tick();
  return proposals().find(
    (proposal) => proposal.kind === 'commitment' && proposal.status === 'open'
  ) as PartnerProposal<'commitment'>;
}

beforeEach(() => {
  setLocale('en');
  window.history.replaceState(null, '', '/');
  resetUnifiedTickState();
  useLogisticsLayoutStore.getState().restoreSaved(defaultSavedLogisticsLayout());
  useMaterialFlowStore.getState().resetMaterialFlow();
  useOperationsCampaignStore.getState().resetCampaign();
  useTruckScheduleStore.getState().resetTruckSchedule();
  useBreakdownStore.getState().resetBreakdownStore();
  useQCLabStore.getState().resetQCLab();
  useGameSimulationStore.getState().resetGameState();
  useGameSimulationStore.getState().setGameSpeed(STANDARD_GAME_SPEED);
  useProductionStore.setState({ ...useProductionStore.getInitialState(), machines: [] });
  useChronicleStore.setState(useChronicleStore.getInitialState(), true);
  usePartnerProposalStore.getState().reset();
  for (const kind of PROPOSAL_KIND_IDS)
    usePartnerProposalStore.getState().setDelegation(kind, 'ask');
  useUIStore.setState({ alerts: [] });
  tick();
});
afterEach(() => {
  setLocale('en');
  window.history.replaceState(null, '', '/');
});

describe('a settled mill', () => {
  it.each(['no charter', 'a settled charter'])('is the plant it was: %s', (which) => {
    if (which === 'a settled charter') sign(7, 'settled');
    expect(useChronicleStore.getState().chronicle.charter?.mill).toBeUndefined();
    expect(shippingRoadRate()).toBe(1);
    expect(knownRoad()).toEqual({});
    expect(ringHaulier()).toBe(false);
    expect(readRoadAtDock()).toBe(false);
    const { warningThreshold, breakdownThreshold } = getWearConfig(MachineType.ROLLER_MILL);
    for (let wear = warningThreshold; wear < breakdownThreshold; wear += 0.25)
      expect(failsFromWear(mill(wear), wear - 0.25, wear)).toBe(false);
    expect(failsFromWear(mill(89.9), 89.9, breakdownThreshold)).toBe(true);
    expect(wearOutlook(mill(70), 70)).toBeNull();
    expect(failureWindow('rm-101', 600)).toBeNull();
    const card = earlyCard();
    expect(card.facts.dock).toBeDefined();
    expect(card.facts.dock).not.toHaveProperty('road');
    expect(roadRanges(card)).toEqual({});
    expect(canRingHaulier(card)).toBe(false);
    expect(useChronicleStore.getState().chronicle.unsettled).toBeUndefined();
  });

  it('is what a benchmark or a capture runs, whatever charter is saved', () => {
    sign(seedFor('slow', 'slow'));
    expect(shippingRoadRate()).toBeLessThan(1);
    window.history.replaceState(null, '', '/?benchmark=1');
    expect(shippingRoadRate()).toBe(1);
    expect(knownRoad()).toEqual({});
    expect(wearOutlook(mill(70), 70)).toBeNull();
  });
});

describe('the road of an unsettled mill', () => {
  it('is missing from the card until the haulier rings back, inside its window', () => {
    sign(seedFor('slow', 'slow'));
    const card = earlyCard();
    expect(cardRoad(card)).toMatchObject({ pace: null });
    const range = roadRanges(card).take;
    const take = card.options.find((option) => option.id === 'take')!.price;
    // The button's own figure lies inside the range the card gives.
    expect(range.net[0]).toBeLessThan(range.net[1]);
    expect(take.net!).toBeGreaterThanOrEqual(range.net[0]);
    expect(take.net!).toBeLessThanOrEqual(range.net[1]);

    expect(canRingHaulier(card)).toBe(true);
    expect(ringHaulier()).toBe(true);
    expect(ringHaulier()).toBe(false);
    const rung = minute();
    expect(haulierRingsIn()).toBe(HAULIER_ANSWER_MINUTES);
    while (cardRoad(byId(card.id))?.pace === null && minute() < rung + 30) tick();
    expect(minute() - rung).toBeLessThan(HAULIER_ANSWER_MINUTES + 1);

    const known = byId(card.id) as PartnerProposal<'commitment'>;
    expect(known.status).toBe('open');
    expect(cardRoad(known)).toMatchObject({ pace: 'slow', next: 'slow' });
    expect(haulierRingsIn()).toBeNull();
    expect(roadRanges(known)).toEqual({});
    // One function: the buttons, and the reason's figure, are the card's facts priced.
    expect(known.options).toEqual(priceAll('commitment', known.facts));
    expect(known.facts.lateMinutes).toBe(known.options[0].price.minutes);
    expect(known.options[0].price.net!).toBeCloseTo(range.net[0], 0);
    // A mark that moved says what it was.
    expect(cardRoad(known)?.was).toBe(
      known.defaultOptionId === card.defaultOptionId ? undefined : card.defaultOptionId
    );
    // The same card after a reload.
    expect(sanitizeProposal(JSON.parse(JSON.stringify(known)))).toEqual(known);
  });

  it('moves the partner’s mark when the road is not what it took', () => {
    // Whichever way this dock's card leans, some road turns it.
    const moved = (['quick', 'slow'] as const).map((pace) => {
      const stretch = stretchNow();
      sign(seedFor(pace, pace));
      expect(stretchNow()).toBe(stretch);
      usePartnerProposalStore.getState().reset();
      const card = earlyCard();
      const booked = { ...card.facts.dock!, road: undefined };
      expect(card.options).toEqual(priceAll('commitment', { ...card.facts, dock: booked }));
      return card.options[0].price.net !== roadRanges(card).take?.net[pace === 'quick' ? 1 : 0];
    });
    expect(moved.some(Boolean)).toBe(true);
  });

  it('cannot be rung for once the window is too short for an answer', () => {
    sign(seedFor('quick', 'slow'));
    const card = earlyCard();
    const closes = card.raisedAtMinute + card.windowMinutes;
    expect(canRingHaulier(card, closes - HAULIER_ANSWER_MINUTES - 0.5)).toBe(true);
    expect(canRingHaulier(card, closes - HAULIER_ANSWER_MINUTES)).toBe(false);
  });

  it('is read at once at the dock, and the open card says so', () => {
    sign(seedFor('quick', 'ordinary'));
    const card = earlyCard();
    ringHaulier();
    expect(readRoadAtDock()).toBe(true);
    expect(cardRoad(byId(card.id))).toMatchObject({ pace: 'quick', next: 'ordinary' });
    expect(haulierRingsIn()).toBeNull();
    expect(readRoadAtDock()).toBe(false);
  });

  it('is the same road after a reload, and an old save knows nothing', () => {
    const seed = seedFor('slow', 'quick');
    sign(seed);
    readRoadAtDock();
    const before = knownRoad();
    const { merge, partialize } = useChronicleStore.persist.getOptions();
    const saved = JSON.parse(JSON.stringify(partialize!(useChronicleStore.getState())));
    const read = merge!(saved, useChronicleStore.getInitialState());
    useChronicleStore.setState(useChronicleStore.getInitialState(), true);
    expect(knownRoad()).toEqual({});
    useChronicleStore.setState(read, true);
    expect(knownRoad()).toEqual(before);

    // A save from before the choice carries neither field: the settled mill.
    delete saved.chronicle.charter.mill;
    delete saved.chronicle.unsettled;
    const old = merge!(saved, useChronicleStore.getInitialState());
    expect(old.chronicle.charter).toEqual({ ...DEFAULT_CHARTER, mode: 'sandbox', seed });
    useChronicleStore.setState(old, true);
    expect(knownRoad()).toEqual({});
  });

  it('forgets a later shift’s road when the plant is wound back, and a new charter starts blank', () => {
    sign(seedFor('slow', 'quick'));
    readRoadAtDock();
    const { chronicle } = useChronicleStore.getState();
    useChronicleStore.setState({
      chronicle: { ...chronicle, unsettled: { roadTo: stretchNow() + 40, ringAt: minute() + 900 } },
    });
    expect(knownRoad().road?.pace).toBeNull();
    expect(haulierRingsIn()).toBeNull();
    expect(ringHaulier()).toBe(true);
    sign(5);
    expect(useChronicleStore.getState().chronicle.unsettled).toBeUndefined();
  });

  it('puts what the partner expected beside what happened, an hour on', () => {
    sign(seedFor('slow', 'slow'));
    const card = earlyCard();
    expect(answerPartnerProposal(card.id, 'wait')).toBe(true);
    const answered = minute();
    while (!byId(card.id).comparison && minute() < answered + 70) tick();
    const { comparison } = byId(card.id);
    // The record says what road it met; the next card is still priced on the bookings.
    expect(knownRoad().road?.pace).toBeNull();
    const taken = card.options[0].price;
    expect(comparison?.expected).toEqual({
      marked: card.defaultOptionId,
      pace: 'slow',
      option: 'take',
      net: Math.round(taken.net!),
      late: taken.lateOrders,
      minutes: Math.round(taken.minutes!),
    });
    const line = useOperationsCampaignStore
      .getState()
      .logbook.find((entry) => entry.relatedId === card.id);
    expect(line?.message).toContain(
      'The road was slow. The partner expected “Take it now” to give'
    );
    expect(describeProposalRecord(byId(card.id), 'pt-BR')).toContain('A estrada estava lenta.');
    expect(sanitizeProposal(JSON.parse(JSON.stringify(byId(card.id))))?.comparison).toEqual(
      comparison
    );
  });
});

describe('a worn unit of an unsettled mill', () => {
  const limits = getWearConfig(MachineType.ROLLER_MILL);
  const setMill = (wear: number) => useProductionStore.setState({ machines: [mill(wear)] });
  const unit = () => useProductionStore.getState().machines[0];

  it('warns before it fails, and fails once at its draw', () => {
    sign(33);
    const at = failureWear(33, 'rm-101', limits, { key: 'first', wear: 0 });
    expect(at).toBeGreaterThan(limits.warningThreshold);
    expect(failsFromWear(mill(at), at - 0.01, at)).toBe(true);
    expect(failsFromWear(mill(at), at - 0.02, at - 0.01)).toBe(false);
    // Already past it as the charter was signed: it runs to its limit.
    expect(failsFromWear(mill(at + 1), at + 0.99, at + 1)).toBe(false);
  });

  it('breaks on the real tick, is repaired, and does not break again at once', () => {
    sign(33);
    const at = failureWear(33, 'rm-101', limits, { key: 'first', wear: 0 });
    setMill(at - 0.01);
    const from = minute();
    while (unit().status !== 'critical' && minute() < from + 120) tick();
    expect(unit().status).toBe('critical');
    expect(useBreakdownStore.getState().getBreakdownForMachine('rm-101')).toBeDefined();
    const broke = unit().metrics.wear!;
    expect(broke).toBeLessThan(limits.breakdownThreshold);
    // The work order's own restart: the unit comes back still worn, with wear left to run on.
    const order = useBreakdownStore.getState().workOrders[0];
    useBreakdownStore.setState((state) => ({
      workOrders: state.workOrders.map((entry) => ({
        ...entry,
        phase: 'restart_requested' as const,
      })),
    }));
    tick();
    expect(useBreakdownStore.getState().getBreakdownForMachine('rm-101')).toBeUndefined();
    expect(order.machineId).toBe('rm-101');
    const repaired = minute();
    while (minute() < repaired + 20) tick();
    expect(unit().status).not.toBe('critical');
    expect(wearOutlook(unit(), unit().metrics.wear!)!.from).toBeGreaterThanOrEqual(
      Math.min(limits.breakdownThreshold, unit().maintenanceHistory![0] ? broke : 0)
    );
  });

  it('gives a range, which a reading at the unit narrows, on the open card too', () => {
    sign(33);
    setMill(limits.warningThreshold - 0.01);
    const from = minute();
    const service = () =>
      proposals().find((p) => p.kind === 'service') as PartnerProposal<'service'> | undefined;
    while (!service() && minute() < from + 120) tick();
    const card = service()!;
    const [least, most] = card.facts.failsBetween!;
    expect(least).toBeLessThan(card.facts.breakdownWear);
    expect(card.facts.breakdownWear).toBeCloseTo((least + most) / 2, 6);
    // The bell's warning and the maintenance list give the range too.
    const bell = useUIStore
      .getState()
      .alerts.find((alert) => alert.id === `partner-proposal-${card.id}`);
    expect(bell?.message).toMatch(/will fail in \d+\.\d h to \d+\.\d h\. Partner/);
    const minutes = minutesToFailure(card.facts)!;
    const window = failureWindow('rm-101', minutes)!;
    expect(window[0]).toBeLessThan(minutes);
    expect(window[1]).toBeGreaterThan(minutes);
    expect(canReadUnit(unit())).toBe(true);
    expect(readUnit('rm-101')).toBe(true);
    expect(readUnit('rm-101')).toBe(false);
    tick();
    const read = service()!;
    expect(read.facts.failsRead).toBe(true);
    expect(read.facts.failsBetween![1] - read.facts.failsBetween![0]).toBeLessThan(
      (most - least) / 2
    );
    expect(read.options).toEqual(priceAll('service', read.facts));
    expect(sanitizeProposal(JSON.parse(JSON.stringify(read)))).toEqual(read);
  });
});
