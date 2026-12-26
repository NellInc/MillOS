import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setLocale } from '../../i18n';
import { alertText } from '../../i18n/alertCopy';
import { STANDARD_GAME_SPEED } from '../../simulation/pace';
import { offer, type Booking } from '../../simulation/millTerms';
import type { PartnerProposal } from '../../simulation/partnerProposals';
import { createWorkplace } from '../../simulation/bilateralWorkplace';
import { describeProposalRecord } from '../../simulation/shiftReview';
import {
  beginReplayClock,
  endReplayClock,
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
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { usePartnerProposalStore } from '../../stores/partnerProposalStore';
import { useProductionStore } from '../../stores/productionStore';
import { useQCLabStore } from '../../stores/qcLabStore';
import { useTruckScheduleStore } from '../../stores/truckScheduleStore';
import { useUIStore } from '../../stores/uiStore';
import { useWorkplaceStore } from '../../stores/workplaceStore';
import {
  capturePhysicalSession,
  decodePhysicalSession,
  encodePhysicalSession,
} from '../../utils/physicalSession';
import type { TickContext } from '../CentralTickSystem';
import { announceSettledContract } from '../contractResults';
import { signCapacity } from '../millBook';
import { answerPartnerProposal } from '../partnerProposalRuntime';
import { resetUnifiedTickState, unifiedGameTick } from '../UnifiedGameTick';

// Findings FE1 and FE3 on the real tick and the real stores: a buyer's contract
// comes as a card, is answered or left, and is compared when it would have
// ended; and one that settles is told once.

type Card = PartnerProposal<'capacity'>;
const campaign = () => useOperationsCampaignStore.getState();
const minute = () => campaign().elapsedMinutes;
const book = () => campaign().shiftMetrics.book;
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
const cards = () =>
  usePartnerProposalStore
    .getState()
    .proposals.filter((proposal): proposal is Card => proposal.kind === 'capacity');
const byId = (id: string) => cards().find((card) => card.id === id)!;
const notices = () =>
  useUIStore.getState().alerts.filter((alert) => alert.id.startsWith('contract-'));
const results = () =>
  useGameSimulationStore
    .getState()
    .celebrations.milestoneQueue.filter((event) => event.type === 'result');

/** The guided first delivery is behind the player: its order goes by another id. */
function pastTheGuide() {
  useOperationsCampaignStore.setState((state) => ({
    orders: state.orders.map((order) =>
      order.id === 'order-001' ? { ...order, id: 'order-004' } : order
    ),
    activeOrderId: state.activeOrderId === 'order-001' ? 'order-004' : state.activeOrderId,
  }));
}
/** What the plant's meters have read so far on the contract running, or the offer measured. */
function meter(work: Partial<Booking['work']>) {
  const { shiftMetrics } = campaign();
  const read = (booking: Booking) => ({ ...booking, work: { ...booking.work, ...work } });
  const now = shiftMetrics.book!;
  useOperationsCampaignStore.setState({
    shiftMetrics: {
      ...shiftMetrics,
      book: {
        ...now,
        ...(now.active ? { active: read(now.active) } : {}),
        ...(now.watched ? { watched: now.watched.map(read) } : {}),
      },
    },
  });
}

function start(gameTime?: number) {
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
  if (gameTime !== undefined) useGameSimulationStore.setState({ gameTime });
  useProductionStore.setState({ ...useProductionStore.getInitialState(), machines: [] });
  usePartnerProposalStore.getState().reset();
  usePartnerProposalStore.getState().setDelegation('capacity', 'ask');
  useUIStore.setState({ alerts: [] });
  tick();
}

beforeEach(() => start());
afterEach(() => {
  endReplayClock();
  setLocale('en');
  window.history.replaceState(null, '', '/');
});

describe('a buyer’s contract as a card', () => {
  it('never comes during the guided first delivery', () => {
    tickUntil(minute() + 30);
    expect(cards()).toEqual([]);
  });

  it('is raised once the guide is over, with a bell row in either language', () => {
    pastTheGuide();
    tick();
    const [card] = cards();
    expect(card).toMatchObject({
      status: 'open',
      defaultOptionId: 'sign-contract',
      facts: { buyer: 'grid', targetKg: 4000, fee: 205, penalty: 95 },
    });
    const row = () =>
      alertText(
        useUIStore.getState().alerts.find((alert) => alert.id === `partner-proposal-${card.id}`)!
      ).message;
    expect(row()).toContain(
      'Grid operator: Dispatch 4,000 kg in 120 min. Pays £205, a miss costs £95. Partner: sign.'
    );
    setLocale('pt-BR');
    expect(row()).toContain(
      'Operador da rede elétrica: Expedir 4.000 kg em 120 min. Paga £205; se não cumprir, multa de £95. Parceiro: assinar.'
    );
  });

  it('stops advising it, card and bell, once nothing can leave in time', () => {
    pastTheGuide();
    tick();
    const [card] = cards();
    expect(card.defaultOptionId).toBe('sign-contract');
    // The laboratory holds dispatch: no truck leaves until somebody clears it.
    useQCLabStore.getState().triggerContaminationAlert({ sourceLotIds: ['lot-under-question'] });
    tick();
    expect(byId(card.id)).toMatchObject({ status: 'open', defaultOptionId: 'no-contract' });
    const rows = useUIStore
      .getState()
      .alerts.filter((alert) => alert.id === `partner-proposal-${card.id}`);
    expect(rows).toHaveLength(1);
    expect(alertText(rows[0]).message).toContain('Partner: sign nothing.');
  });

  it('signed, runs the contract and is compared at its end on what the meters read', () => {
    pastTheGuide();
    tick();
    const [card] = cards();
    expect(answerPartnerProposal(card.id, 'sign-contract')).toBe(true);
    const { start: signedAt } = book()!.active!;
    expect(book()!.active).toMatchObject({ buyer: 'grid', repeat: false });
    tickUntil(signedAt + 119);
    expect(byId(card.id).comparison).toBeUndefined();
    meter({ shipped: 4500, power: 300 });
    tickUntil(signedAt + 121);
    expect(book()!.active).toBeUndefined();
    expect(byId(card.id).comparison).toMatchObject({
      chosenOptionId: 'sign-contract',
      bestOptionId: 'sign-contract',
    });
    expect(describeProposalRecord(byId(card.id), 'en')).toBe(
      'You signed with Grid operator and earned £205.'
    );
    // One settlement, one row in the bell and one line on the HUD.
    tickUntil(signedAt + 130);
    expect(notices()).toHaveLength(1);
    expect(results()).toHaveLength(1);
    expect(alertText(notices()[0])).toMatchObject({
      title: 'Capacity contract met',
      message: 'Grid operator paid £205. Next offer: £325 for 5,000 kg.',
    });
    setLocale('pt-BR');
    expect(alertText(notices()[0]).message).toBe(
      'Operador da rede elétrica: pagamento de £205. Próxima oferta: £325 por 5.000 kg.'
    );
  });

  it('left alone, signs nothing, and its record says what signing would have paid, across a shift change', () => {
    // The Morning ends an hour after the card comes.
    start(13);
    pastTheGuide();
    tick();
    const [card] = cards();
    const before = { ...campaign().economics };
    tickUntil(card.raisedAtMinute + 25);
    expect(byId(card.id).resolution).toMatchObject({
      optionId: 'no-contract',
      decidedBy: 'nobody',
      ran: true,
    });
    expect(book()?.active).toBeUndefined();
    const watchedAt = book()!.watched![0].start;
    tickUntil(watchedAt + 100);
    expect(campaign().reports).toHaveLength(1);
    expect(campaign().reports[0].metrics.book?.watched).toBeUndefined();
    const watched = () => book()!.watched!.find((booking) => booking.start === watchedAt)!;
    expect(watched()).toBeDefined();
    meter({ shipped: 4500, power: 300 });
    expect(byId(card.id).comparison).toBeUndefined();
    tickUntil(watchedAt + 121);
    expect(byId(card.id).comparison).toMatchObject({ bestOptionId: 'sign-contract' });
    expect(describeProposalRecord(byId(card.id), 'en')).toBe(
      'No answer to Grid operator. Signing would have earned £205.'
    );
    expect(describeProposalRecord(byId(card.id), 'pt-BR')).toBe(
      'Operador da rede elétrica: sem resposta. Assinar teria rendido £205.'
    );
    // Nothing was signed, so nothing settled and no money moved.
    expect(book()!.closed).toEqual([]);
    expect(notices()).toEqual([]);
    expect(campaign().economics.revenue).toBe(before.revenue);
  });

  it('told to decide, signs on the partner’s own advice and rings the bell', () => {
    usePartnerProposalStore.getState().setDelegation('capacity', 'decide');
    pastTheGuide();
    tick();
    const [card] = cards();
    expect(card.resolution).toMatchObject({ optionId: 'sign-contract', decidedBy: 'partner' });
    expect(book()?.active?.buyer).toBe('grid');
    expect(
      useUIStore.getState().alerts.find((alert) => alert.id === `partner-decided-${card.id}`)
        ?.message
    ).toContain('The partner signed with Grid operator: Dispatch 4,000 kg in 120 min.');
  });

  it('is answered by signing in the contracts book', () => {
    pastTheGuide();
    tick();
    const [card] = cards();
    expect(signCapacity('grid')).toBe(true);
    tick();
    expect(byId(card.id).resolution).toMatchObject({
      optionId: 'sign-contract',
      decidedBy: 'operator',
    });
  });

  it('keeps an unsigned offer’s measurement in a save, and loads a save without one', () => {
    pastTheGuide();
    tick();
    const [card] = cards();
    answerPartnerProposal(card.id, 'no-contract');
    tick();
    const owners = REQUIRED_REPLAY_PARTICIPANTS.map((id) =>
      registerReplayParticipant(id, { capture: () => ({ phase: 'waiting' }), restore: () => {} })
    );
    try {
      const text = encodePhysicalSession(capturePhysicalSession());
      expect(decodePhysicalSession(text).operations.shiftMetrics.book?.watched).toEqual(
        book()!.watched
      );
      const old = JSON.parse(text);
      delete old.operations.shiftMetrics.book.watched;
      expect(
        decodePhysicalSession(JSON.stringify(old)).operations.shiftMetrics.book?.watched
      ).toBeUndefined();
      const broken = JSON.parse(text);
      broken.operations.shiftMetrics.book.watched[0].work.power = -1;
      expect(
        decodePhysicalSession(JSON.stringify(broken)).operations.shiftMetrics.book
      ).toMatchObject({ closed: [] });
    } finally {
      owners.forEach((dispose) => dispose());
    }
  });

  it('is never raised in a benchmark run', () => {
    pastTheGuide();
    window.history.replaceState(null, '', '/?benchmark=1');
    for (let i = 0; i < 8; i++) tick();
    expect(cards()).toEqual([]);
  });
});

describe('a contract that settles', () => {
  /** A contract with this much on its meters, one tick from its end. */
  const almostDone = (work: Partial<Booking['work']>, at = minute()) => {
    const { shiftMetrics } = campaign();
    const active = offer('grid', at, false);
    useOperationsCampaignStore.setState({
      elapsedMinutes: at + 119.9,
      shiftMetrics: {
        ...shiftMetrics,
        book: {
          mandate: 'balanced',
          invitations: [],
          closed: [],
          active: { ...active, work: { ...active.work, ...work } },
        },
      },
    });
  };

  it('names the limit missed and by how much, in both languages, once', () => {
    almostDone({ shipped: 2500, power: 622 });
    tick();
    tick();
    expect(notices()).toHaveLength(1);
    expect(results()).toHaveLength(1);
    expect(results()[0].win).not.toBe(true);
    expect(alertText(notices()[0])).toMatchObject({
      title: 'Capacity contract missed',
      message: expect.stringMatching(
        /^Grid operator: £95 penalty, 1,500 kg short and 1\d kWh over the limit\.$/
      ),
    });
    setLocale('pt-BR');
    expect(alertText(notices()[0]).message).toMatch(
      /^Operador da rede elétrica: multa de £95, faltaram 1\.500 kg e 1\d kWh acima do limite\.$/
    );
  });

  it('tells nothing as a save is restored, in a replay, or in a benchmark run', () => {
    // A restore writes a settled contract before any tick runs.
    const settled = { ...offer('grid', 0, false) };
    const { shiftMetrics } = campaign();
    useOperationsCampaignStore.setState({
      elapsedMinutes: 130,
      shiftMetrics: {
        ...shiftMetrics,
        book: { mandate: 'balanced', invitations: [], closed: [settled] },
      },
    });
    tick();
    expect(notices()).toEqual([]);

    // A replay re-runs the plant for as long as its handoff lasts.
    useWorkplaceStore.setState({
      workplace: { ...createWorkplace(), phase: 'active', minute: 0, durationMinutes: 60 },
    });
    beginReplayClock(1, 0);
    almostDone({ shipped: 4500 });
    tick();
    endReplayClock();
    useWorkplaceStore.setState({ workplace: createWorkplace() });
    expect(book()?.closed.length).toBeGreaterThan(0);
    expect(notices()).toEqual([]);

    window.history.replaceState(null, '', '/?benchmark=1');
    announceSettledContract(settled);
    expect(notices()).toEqual([]);
    expect(results()).toEqual([]);
  });
});
