import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setLocale } from '../../i18n';
import { alertText } from '../../i18n/alertCopy';
import { STANDARD_GAME_SPEED } from '../../simulation/pace';
import { largerOrderKg } from '../../simulation/programmes';
import type { PartnerProposal } from '../../simulation/partnerProposals';
import { describeProposalRecord } from '../../simulation/shiftReview';
import { SIZE_FACTOR } from '../../simulation/sizeProposal';
import {
  registerReplayParticipant,
  REQUIRED_REPLAY_PARTICIPANTS,
} from '../../simulation/workplaceReplayRuntime';
import { useBreakdownStore } from '../../stores/breakdownStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import {
  defaultSavedLogisticsLayout,
  useLogisticsLayoutStore,
} from '../../stores/logisticsLayoutStore';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { logWordingText, useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { usePartnerProposalStore } from '../../stores/partnerProposalStore';
import { runningProgramme } from '../../stores/programmeCommitment';
import { useProductionStore } from '../../stores/productionStore';
import { useQCLabStore } from '../../stores/qcLabStore';
import { useTruckScheduleStore } from '../../stores/truckScheduleStore';
import { useUIStore } from '../../stores/uiStore';
import { useWorkplaceStore } from '../../stores/workplaceStore';
import type { WorkplaceState } from '../../types/workplace';
import {
  capturePhysicalSession,
  encodePhysicalSession,
  installPhysicalSession,
  PHYSICAL_SESSION_KEY,
} from '../../utils/physicalSession';
import type { TickContext } from '../CentralTickSystem';
import { answerPartnerProposal } from '../partnerProposalRuntime';
import { growProgramme, sizeWorld } from '../sizeRuntime';
import { resetUnifiedTickState, unifiedGameTick } from '../UnifiedGameTick';

// Finding GW1 on the real tick and the real stores: a programme just taken can
// be larger. The card is answered each way, left, or decided by the partner,
// and compared an hour on.

type Card = PartnerProposal<'size'>;
const campaign = () => useOperationsCampaignStore.getState();
const minute = () => campaign().elapsedMinutes;
const tick = (): void =>
  unifiedGameTick({
    deltaSeconds: 0.5,
    gameTime: useGameSimulationStore.getState().gameTime,
    gameSpeed: STANDARD_GAME_SPEED,
    elapsedTime: 0,
    tickCount: 0,
  } satisfies TickContext);
const tickUntil = (at: number) => {
  while (minute() < at) tick();
};
const proposals = () => usePartnerProposalStore.getState().proposals;
const cards = () => proposals().filter((proposal): proposal is Card => proposal.kind === 'size');
const byId = (id: string) => cards().find((card) => card.id === id)!;
const open = () =>
  campaign().orders.filter((order) => order.status !== 'fulfilled' && order.status !== 'cancelled');
const owed = () => open().map((order) => order.requiredKg);
const terms = () =>
  open().map(({ requiredKg: _kg, status: _status, ...rest }) => ({
    id: rest.id,
    customer: rest.customer,
    dueAtMinute: rest.dueAtMinute,
    revenuePerKg: rest.revenuePerKg,
    latePenaltyPerKgHour: rest.latePenaltyPerKgHour,
  }));

/** The running programme delivered and the next one taken: the card comes on the next tick. */
function takeProgramme(): Card {
  useOperationsCampaignStore.setState((state) => ({
    orders: state.orders.map((order) => ({
      ...order,
      status: 'fulfilled' as const,
      shippedKg: order.requiredKg,
      completedAtMinute: 1,
    })),
    activeOrderId: null,
  }));
  expect(campaign().acceptNextProgramme()).toBe(true);
  tick();
  return cards().at(-1)!;
}

beforeEach(() => {
  setLocale('en');
  window.history.replaceState(null, '', '/');
  resetUnifiedTickState();
  useLogisticsLayoutStore.getState().restoreSaved(defaultSavedLogisticsLayout());
  useMaterialFlowStore.getState().resetMaterialFlow();
  campaign().resetCampaign();
  useTruckScheduleStore.getState().resetTruckSchedule();
  useBreakdownStore.getState().resetBreakdownStore();
  useQCLabStore.getState().resetQCLab();
  useGameSimulationStore.getState().resetGameState();
  useGameSimulationStore.getState().setGameSpeed(STANDARD_GAME_SPEED);
  useProductionStore.setState({ ...useProductionStore.getInitialState(), machines: [] });
  usePartnerProposalStore.getState().reset();
  usePartnerProposalStore.getState().setDelegation('size', 'ask');
  useUIStore.setState({ alerts: [] });
  tick();
});
afterEach(() => {
  setLocale('en');
  window.history.replaceState(null, '', '/');
});

describe('a programme just taken, as a card', () => {
  it('never comes for the guided first programme, or in a benchmark run', () => {
    tickUntil(minute() + 5);
    expect(cards()).toEqual([]);
    window.history.replaceState(null, '', '/?benchmark=1');
    expect(campaign().orders).not.toHaveLength(0);
    takeProgramme();
    expect(cards()).toEqual([]);
  });

  it('asks once, with a bell row in either language', () => {
    const card = takeProgramme();
    expect(card).toMatchObject({ status: 'open', windowMinutes: 24 });
    expect(card.facts.programmeNumber).toBe(campaign().programmeCount + 1);
    const row = () =>
      alertText(
        useUIStore.getState().alerts.find((alert) => alert.id === `partner-proposal-${card.id}`)!
      ).message;
    expect(row()).toMatch(
      /^Programme 2 could be [\d,]+ kg instead of [\d,]+ kg, by the same times\. Partner: (larger|ordinary)\./
    );
    setLocale('pt-BR');
    expect(row()).toMatch(
      /^O programa 2 pode ter [\d.]+ kg em vez de [\d.]+ kg, nos mesmos prazos\. Parceiro: (maior|normal)\./
    );
    tickUntil(minute() + 30);
    expect(cards()).toHaveLength(1);
  });

  it('taken larger, the same orders ask for more on the same terms, and the goal follows', () => {
    const card = takeProgramme();
    const [before, same] = [owed(), terms()];
    expect(answerPartnerProposal(card.id, 'larger-programme')).toBe(true);
    expect(owed()).toEqual(before.map((kg) => largerOrderKg(kg, SIZE_FACTOR)));
    expect(terms()).toEqual(same);
    const lead = campaign().orders.find((order) => order.id === campaign().activeOrderId)!;
    expect(campaign().execution.remainingKg).toBe(lead.requiredKg);
    const total = owed().reduce((sum, kg) => sum + kg, 0);
    expect(runningProgramme(campaign().orders)?.committedKg).toBe(total);
    // The logbook tells it in the reader's language.
    const line = campaign().logbook.find((entry) => entry.wording?.key === 'logProgrammeLarger')!;
    expect(logWordingText(line.wording)).toMatch(/^Programme 2 is larger: [\d,]+ kg instead of/);
    setLocale('pt-BR');
    expect(logWordingText(line.wording)).toMatch(/^O programa 2 ficou maior: [\d.]+ kg em vez de/);
    setLocale('en');
    // The next programme's own offer is its ordinary size.
    tickUntil(minute() + 5);
    const offer = proposals().find((proposal) => proposal.kind === 'commitment');
    if (offer)
      expect((offer as PartnerProposal<'commitment'>).facts.committedKg).toBeLessThan(total);

    tickUntil(byId(card.id).resolution!.atMinute + 62);
    expect(byId(card.id).comparison).toMatchObject({ chosenOptionId: 'larger-programme' });
    expect(describeProposalRecord(byId(card.id), 'en')).toContain('Larger programme');
    expect(describeProposalRecord(byId(card.id), 'pt-BR')).toContain('Programa maior');
  });

  it('kept ordinary, nothing changes and the record says what the larger one would have done', () => {
    const card = takeProgramme();
    const before = owed();
    expect(answerPartnerProposal(card.id, 'ordinary-programme')).toBe(true);
    expect(owed()).toEqual(before);
    tickUntil(byId(card.id).resolution!.atMinute + 62);
    const { comparison } = byId(card.id);
    expect(comparison?.chosenOptionId).toBe('ordinary-programme');
    expect(comparison?.prices.map((priced) => priced.id)).toEqual([
      'ordinary-programme',
      'larger-programme',
    ]);
  });

  it('left alone, the programme keeps its size, whatever the partner advised', () => {
    const card = takeProgramme();
    const before = owed();
    while (byId(card.id).status === 'open') tick();
    expect(owed()).toEqual(before);
    const { resolution, status } = byId(card.id);
    // Its window ran out, or a truck began to load for it first.
    if (status === 'withdrawn') expect(resolution).toBeUndefined();
    else expect(resolution).toMatchObject({ optionId: 'ordinary-programme', decidedBy: 'nobody' });
  });

  it('told to decide, the partner follows its own advice, and tells the player when it took more', () => {
    usePartnerProposalStore.getState().setDelegation('size', 'decide');
    const card = takeProgramme();
    expect(card.resolution).toMatchObject({
      optionId: card.defaultOptionId,
      decidedBy: 'partner',
      ran: true,
    });
    const told = useUIStore.getState().alerts.find((a) => a.id === `partner-decided-${card.id}`);
    if (card.defaultOptionId === 'larger-programme')
      expect(alertText(told!).message).toMatch(/^The partner made programme 2 larger:/);
    else expect(told).toBeUndefined();
  });
});

describe('growing a programme’s orders', () => {
  const growth = () => open().map((order) => ({ orderId: order.id, toKg: order.requiredKg * 2 }));

  it('changes all of them or none, and never one a truck has begun to load for', () => {
    takeProgramme();
    const before = campaign().orders;
    const [first, second] = growth();
    const grow = campaign().growProgrammeOrders;
    expect(grow([], 2)).toBe(false);
    expect(grow([first, { orderId: 'no-such-order', toKg: 9000 }], 2)).toBe(false);
    expect(grow([first, { ...second, toKg: 1 }], 2)).toBe(false);
    expect(grow([{ ...first, toKg: NaN }], 2)).toBe(false);
    const { execution } = campaign();
    useOperationsCampaignStore.setState({
      execution: {
        ...execution,
        dispatchLoad: {
          ...execution.dispatchLoad,
          status: 'loading',
          loadedKg: 400,
          materialType: open()[0].recipe.finishedMaterial,
        },
      },
    });
    expect(grow(growth(), 2)).toBe(false);
    expect(campaign().orders).toBe(before);
  });

  it('is refused once an order of it has shipped anything', () => {
    const card = takeProgramme();
    const before = owed();
    useOperationsCampaignStore.setState((state) => ({
      orders: state.orders.map((order) =>
        order.id === open()[0].id ? { ...order, shippedKg: 100 } : order
      ),
    }));
    expect(campaign().growProgrammeOrders(growth(), 2)).toBe(false);
    tick();
    expect(byId(card.id).status).toBe('withdrawn');
    expect(owed()).toEqual(before);
  });
});

describe('an order a season or a trial is measuring', () => {
  const idle = useWorkplaceStore.getState().workplace;
  afterEach(() => useWorkplaceStore.setState({ workplace: idle }));
  const bound = (link: Record<string, unknown>) =>
    useWorkplaceStore.setState({
      workplace: { ...idle, ...link } as unknown as WorkplaceState,
    });

  it.each(['mission', 'followOn', 'sequenced', 'improvement'] as const)(
    'never changes size (bound as %s)',
    (link) => {
      takeProgramme();
      const world = sizeWorld()!;
      // Its last order, so the one in hand is free and only the size is held.
      const mission = { orderId: world.orders.at(-1)!.orderId, evidence: 'current' };
      bound(
        link === 'improvement'
          ? { improvement: { mission } }
          : { campaign: { shift: 1, [link]: mission } }
      );
      const before = campaign().orders;
      expect(sizeWorld()).toBeNull();
      expect(growProgramme(world, 'operator')).toBe(false);
      expect(campaign().orders).toBe(before);
    }
  );
});

it('a save taken with a larger programme running restores it, card and all', () => {
  const card = takeProgramme();
  answerPartnerProposal(card.id, 'larger-programme');
  tick();
  const owners = REQUIRED_REPLAY_PARTICIPANTS.map((id) =>
    registerReplayParticipant(id, { capture: () => ({ phase: 'waiting' }), restore: () => {} })
  );
  const kg = () => campaign().orders.map((order) => [order.id, order.requiredKg]);
  const played = {
    orders: kg(),
    remainingKg: campaign().execution.remainingKg,
    goal: runningProgramme(campaign().orders),
    card: byId(card.id),
  };
  let leave: (() => void) | undefined;
  try {
    localStorage.setItem(PHYSICAL_SESSION_KEY, encodePhysicalSession(capturePhysicalSession()));
    campaign().resetCampaign();
    usePartnerProposalStore.getState().reset();
    expect(kg()).not.toEqual(played.orders);
    leave = installPhysicalSession();
    expect(kg()).toEqual(played.orders);
    expect(campaign().execution.remainingKg).toBe(played.remainingKg);
    expect(runningProgramme(campaign().orders)).toEqual(played.goal);
    expect(byId(card.id)).toEqual(played.card);
  } finally {
    leave?.();
    localStorage.removeItem(PHYSICAL_SESSION_KEY);
    owners.forEach((dispose) => dispose());
  }
});
