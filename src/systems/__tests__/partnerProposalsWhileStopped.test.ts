import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createWorkplace } from '../../simulation/bilateralWorkplace';
import { STANDARD_GAME_SPEED } from '../../simulation/pace';
import { PROPOSAL_KIND_IDS, type ProposalKind } from '../../simulation/partnerProposals';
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
import { signCapacity } from '../millBook';
import { answerPartnerProposal } from '../partnerProposalRuntime';
import { setPauseForQuestions } from '../playRhythm';
import { resetUnifiedTickState, unifiedGameTick } from '../UnifiedGameTick';

/*
 * The tick settles the partner's cards, and it does not run while the clock is
 * held. Working if a card whose matter was settled meanwhile goes, a pause for
 * it ends, and no card on the panel takes an answer that does nothing.
 */

const sim = () => useGameSimulationStore.getState();
const campaign = () => useOperationsCampaignStore.getState();
const cards = () => usePartnerProposalStore.getState().proposals;
const last = (kind: ProposalKind) =>
  cards()
    .filter((card) => card.kind === kind)
    .at(-1);
/** The game's loop: each tick runs at the pace the clock has now. */
const tick = (n = 1): void => {
  for (let i = 0; i < n; i++)
    unifiedGameTick({
      deltaSeconds: 0.5,
      gameTime: sim().gameTime,
      gameSpeed: sim().gameSpeed,
      elapsedTime: 0,
      tickCount: i,
    });
};
const settled = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** The running programme delivered and the next one taken: its size is asked on the next tick. */
function takeProgramme() {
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
}
/** The guided first delivery is behind the player: its order goes by another id. */
function pastTheGuide() {
  useOperationsCampaignStore.setState((state) => ({
    orders: state.orders.map((order) =>
      order.id === 'order-001' ? { ...order, id: 'order-004' } : order
    ),
    activeOrderId: state.activeOrderId === 'order-001' ? 'order-004' : state.activeOrderId,
  }));
}
function startTrial() {
  const w = useWorkplaceStore.getState();
  expect(w.beginImprovement('cooperative', w.workplace.revision).changed).toBe(true);
}
function runTrial() {
  const w = useWorkplaceStore.getState();
  expect(w.proposeImprovement('buffer', 'maintenance').changed).toBe(true);
  w.acknowledgeImprovement();
  for (const member of useWorkplaceStore.getState().workplace.members) {
    w.understand(member.id);
    w.vote(member.id, true);
  }
  expect(w.activate(useWorkplaceStore.getState().workplace.revision).changed).toBe(true);
  sim().setGameSpeed(STANDARD_GAME_SPEED);
}

const reset = () => {
  window.history.replaceState(null, '', '/');
  resetUnifiedTickState();
  useWorkplaceStore.setState({ workplace: createWorkplace() });
  useLogisticsLayoutStore.getState().restoreSaved(defaultSavedLogisticsLayout());
  useMaterialFlowStore.getState().resetMaterialFlow();
  campaign().resetCampaign();
  useTruckScheduleStore.getState().resetTruckSchedule();
  useBreakdownStore.getState().resetBreakdownStore();
  useQCLabStore.getState().resetQCLab();
  sim().resetGameState();
  useProductionStore.setState({ ...useProductionStore.getInitialState(), machines: [] });
  usePartnerProposalStore.getState().reset();
  for (const kind of PROPOSAL_KIND_IDS)
    usePartnerProposalStore.getState().setDelegation(kind, 'ask');
  setPauseForQuestions(false);
  useUIStore.setState({ alerts: [] });
};
beforeEach(() => {
  reset();
  tick();
});
afterEach(reset);

describe('a card answered elsewhere while the clock is held', () => {
  it('ends the pause it asked for: a contract signed in the book', async () => {
    setPauseForQuestions(true);
    // The early programme would be a second question on the same pause.
    usePartnerProposalStore.getState().setDelegation('commitment', 'decide');
    pastTheGuide();
    tick();
    expect(last('capacity')).toMatchObject({ status: 'open' });
    expect(sim().gameSpeed).toBe(0);
    expect(signCapacity('grid')).toBe(true);
    await settled();
    expect(last('capacity')).toMatchObject({ status: 'resolved' });
    expect(sim().gameSpeed).toBe(STANDARD_GAME_SPEED);
  });

  it('goes when another card’s answer overtakes it', async () => {
    takeProgramme();
    tick();
    for (let i = 0; i < 2000 && last('commitment')?.status !== 'open'; i++) tick();
    expect([last('size')?.status, last('commitment')?.status]).toEqual(['open', 'open']);
    sim().setGameSpeed(0);
    const taken = last('commitment')!;
    expect(answerPartnerProposal(taken.id, 'take')).toBe(true);
    await settled();
    expect(last('commitment')!.resolution).toMatchObject({ optionId: 'take' });
    expect(last('size')!.status).toBe('withdrawn');
  });
});

describe('cards open when a handoff trial begins', () => {
  it('one a trial forbids goes at once, not taking an answer that does nothing', async () => {
    takeProgramme();
    tick();
    const size = last('size')!;
    expect(size.status).toBe('open');
    startTrial();
    await settled();
    expect(last('size')!.status).toBe('withdrawn');
    expect(answerPartnerProposal(size.id, 'larger')).toBe(false);
  });

  it('every other keeps the minutes it had, and still takes its answer', async () => {
    pastTheGuide();
    tick();
    const card = last('capacity')!;
    const left = () => {
      const now = last('capacity')!;
      return now.raisedAtMinute + now.windowMinutes - campaign().elapsedMinutes;
    };
    startTrial();
    runTrial();
    const [before, minute] = [left(), campaign().elapsedMinutes];
    for (let i = 0; i < 400 && useWorkplaceStore.getState().workplace.phase === 'active'; i++)
      tick();
    expect(campaign().elapsedMinutes - minute).toBeGreaterThan(5);
    expect(last('capacity')!.status).toBe('open');
    expect(left()).toBeCloseTo(before, 6);
    expect(answerPartnerProposal(card.id, card.options[0].id)).toBe(true);
  });
});
