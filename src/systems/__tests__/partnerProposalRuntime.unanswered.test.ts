import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { STANDARD_GAME_SPEED } from '../../simulation/pace';
import { resetUnifiedTickState, unifiedGameTick } from '../UnifiedGameTick';
import type { TickContext } from '../CentralTickSystem';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { useQCLabStore } from '../../stores/qcLabStore';
import { useTruckScheduleStore } from '../../stores/truckScheduleStore';
import { useUIStore } from '../../stores/uiStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useProductionStore } from '../../stores/productionStore';
import { useBreakdownStore } from '../../stores/breakdownStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import {
  defaultSavedLogisticsLayout,
  useLogisticsLayoutStore,
} from '../../stores/logisticsLayoutStore';
import { usePartnerProposalStore } from '../../stores/partnerProposalStore';
import { answerPartnerProposal } from '../partnerProposalRuntime';
import {
  choiceAtClose,
  decidedAtClose,
  PROPOSAL_KIND_IDS,
  PROPOSAL_KINDS,
  sanitizeProposal,
  type PartnerProposal,
} from '../../simulation/partnerProposals';
import { proposalDeciderText } from '../../simulation/partnerProposalText';
import { setLocale } from '../../i18n';

// A card whose answer commits the mill to something new marks what the partner
// advises, but silence signs nothing, and the record says nobody answered. The
// programme card stands in here for such a kind: the partner advises accepting,
// and for these cases only, silence holds.

const KIND = PROPOSAL_KINDS.programme as { unansweredOptionId?: string };

const tick = (): void =>
  unifiedGameTick({
    deltaSeconds: 0.5,
    gameTime: useGameSimulationStore.getState().gameTime,
    gameSpeed: STANDARD_GAME_SPEED,
    elapsedTime: 0,
    tickCount: 0,
  } satisfies TickContext);
const minute = () => useOperationsCampaignStore.getState().elapsedMinutes;
const programmes = () => useOperationsCampaignStore.getState().programmeCount;
const proposals = () => usePartnerProposalStore.getState().proposals;
const byId = (id: string) => proposals().find((proposal) => proposal.id === id)!;
const openProgramme = () =>
  proposals().find((proposal) => proposal.kind === 'programme' && proposal.status === 'open');
const toldAsDecided = (id: string) =>
  useUIStore.getState().alerts.some((alert) => alert.id === `partner-decided-${id}`);

/** The programme card, raised by the real tick once the running programme is complete. */
function raiseProgrammeCard(): PartnerProposal {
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
  tick();
  return openProgramme()!;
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
  usePartnerProposalStore.getState().reset();
  for (const kind of PROPOSAL_KIND_IDS)
    usePartnerProposalStore.getState().setDelegation(kind, 'ask');
  useUIStore.setState({ alerts: [] });
  tick();
  KIND.unansweredOptionId = 'hold';
});
afterEach(() => {
  delete KIND.unansweredOptionId;
  setLocale('en');
});

describe('a card whose silence leaves things as they are', () => {
  it('advises one answer, runs the other when nobody answers, and says nobody decided', () => {
    const card = raiseProgrammeCard();
    expect(card.defaultOptionId).toBe('accept');
    expect([choiceAtClose(card), decidedAtClose(card)]).toEqual(['hold', 'nobody']);

    while (openProgramme()?.id === card.id) tick();
    expect(byId(card.id).resolution).toMatchObject({
      optionId: 'hold',
      decidedBy: 'nobody',
      ran: true,
    });
    expect(programmes()).toBe(0);
    // Nothing was decided and nothing ran, so there is no decision to tell.
    expect(toldAsDecided(card.id)).toBe(false);

    const closed = minute();
    while (minute() < closed + 61) tick();
    const line = useOperationsCampaignStore
      .getState()
      .logbook.find((entry) => entry.relatedId === card.id);
    expect(line).toMatchObject({ actor: 'controller', source: 'No answer' });
    expect(line?.message).toMatch(
      /^No answer on programme 2\. Hold: .*\. Accept now would have cost: /
    );
    // It reads back from a save as it was written.
    expect(sanitizeProposal(JSON.parse(JSON.stringify(byId(card.id))))?.resolution?.decidedBy).toBe(
      'nobody'
    );
  });

  it('still runs the advice when the player takes it, as the player', () => {
    const card = raiseProgrammeCard();
    expect(answerPartnerProposal(card.id, card.defaultOptionId)).toBe(true);
    expect(byId(card.id).resolution).toMatchObject({ optionId: 'accept', decidedBy: 'operator' });
    expect(programmes()).toBe(1);
  });

  it('lets a partner told to decide follow its own advice, and tells the player', () => {
    usePartnerProposalStore.getState().setDelegation('programme', 'decide');
    raiseProgrammeCard();
    const decided = proposals().find((proposal) => proposal.kind === 'programme')!;
    expect(decided.resolution).toMatchObject({ optionId: 'accept', decidedBy: 'partner' });
    expect(programmes()).toBe(1);
    expect(toldAsDecided(decided.id)).toBe(true);
  });

  it('names nobody in both languages, and leaves every present kind to the partner', () => {
    expect([proposalDeciderText('nobody', 'en'), proposalDeciderText('nobody', 'pt-BR')]).toEqual([
      'No answer',
      'Sem resposta',
    ]);
    delete KIND.unansweredOptionId;
    for (const kind of PROPOSAL_KIND_IDS)
      if (PROPOSAL_KINDS[kind].unansweredOptionId === undefined)
        expect(decidedAtClose({ kind }), kind).toBe('partner');
    expect(PROPOSAL_KINDS.commitment.unansweredOptionId).toBeUndefined();
    expect(PROPOSAL_KINDS.intake.unansweredOptionId).toBeUndefined();
  });
});
