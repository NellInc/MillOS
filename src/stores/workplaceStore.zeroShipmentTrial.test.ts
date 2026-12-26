import { afterEach, beforeEach, expect, it } from 'vitest';
import { useWorkplaceStore } from './workplaceStore';
import { useOperationsCampaignStore } from './operationsCampaignStore';
import { useMaterialFlowStore } from './materialFlowStore';
import { useGameSimulationStore } from './gameSimulationStore';
import { createWorkplace, restoreWorkplace, saveWorkplace } from '../simulation/bilateralWorkplace';
import { handoffHoldsClock, improvementReviewWinner } from '../simulation/workplaceImprovement';
import { fulfilFirstDelivery } from '../test/firstDelivery';

// A handoff trial whose order shipped nothing is stopped by the rules, but under the
// team charter the crew's own ballots still said "adopt". No answer the player could
// give then agreed with them, and the review holds the plant clock: the plant stayed
// paused for good, after a reload too.
// Working if the trial ends, and a game saved in that state ends it on the next vote.
//
// The same trap the other way round: the trial shipped, the crew would adopt it, and
// the player says no. Working if the crew then says what the player says, each time.
const ws = () => useWorkplaceStore.getState();

beforeEach(() => {
  useMaterialFlowStore.setState(useMaterialFlowStore.getInitialState(), true);
  useOperationsCampaignStore.setState(useOperationsCampaignStore.getInitialState(), true);
  useOperationsCampaignStore.getState().initializeCampaign();
  fulfilFirstDelivery();
  useGameSimulationStore.getState().setGameSpeed(0);
  useWorkplaceStore.setState({
    workplace: createWorkplace('game', 17),
    participationMode: 'solo',
    turn: null,
    completedCampaigns: [],
    leftCampaigns: [],
  });
});
afterEach(() => useWorkplaceStore.setState({ workplace: createWorkplace() }));

function review(shippedKg: number) {
  expect(ws().beginImprovement('team', ws().workplace.revision).changed).toBe(true);
  expect(ws().proposeImprovement('briefing', 'packing').changed).toBe(true);
  ws().acknowledgeImprovement();
  for (const member of ws().workplace.members) {
    ws().understand(member.id);
    ws().vote(member.id, true);
  }
  expect(ws().activate(ws().workplace.revision).changed).toBe(true);
  for (let i = 0; i < 200 && ws().workplace.phase === 'active'; i++) ws().tick(1, 0, false);
  expect(ws().workplace.phase).toBe('review');
  expect(ws().workplace.shippedKg).toBe(0);
  if (shippedKg) useWorkplaceStore.setState({ workplace: { ...ws().workplace, shippedKg } });
  ws().acknowledgeImprovementReview();
}
const stopIt = () => {
  ws().voteImprovementReview('packing', 'stop');
  expect(improvementReviewWinner(ws().workplace)).toBe('stop');
  expect(ws().finishImprovementReview(ws().workplace.revision).changed).toBe(true);
  expect(ws().workplace.improvement?.verdict).toBe('stop');
  expect(handoffHoldsClock(ws().workplace)).toBe(false);
};

it('can be stopped under the team charter', () => {
  review(0);
  expect(handoffHoldsClock(ws().workplace)).toBe(true);
  stopIt();
});

it('ends a trial saved with its crew still set on adopting it', () => {
  review(0);
  const saved = JSON.parse(JSON.stringify(saveWorkplace(ws().workplace)));
  for (const id of Object.keys(saved.improvement.ballots))
    if (saved.improvement.ballots[id] === 'stop' && id !== 'packing' && id !== 'quality')
      saved.improvement.ballots[id] = 'adopt';
  const loaded = restoreWorkplace(saved);
  expect(loaded.improvement).not.toBeNull();
  useWorkplaceStore.setState({ workplace: loaded });
  stopIt();
});

it.each(['stop', 'amend', 'adopt'] as const)(
  'ends on the player’s "%s" when it shipped',
  (said) => {
    review(120);
    const { voteImprovementReview, finishImprovementReview } = ws();
    // The crew's own ballots stand first, and a second thought counts as the first did.
    for (const verdict of said === 'adopt' ? (['stop', said] as const) : ([said] as const))
      expect(voteImprovementReview('packing', verdict).changed).toBe(true);
    expect(improvementReviewWinner(ws().workplace)).toBe(said);
    expect(finishImprovementReview(ws().workplace.revision).changed).toBe(true);
    expect(ws().workplace.improvement?.verdict).toBe(said);
    expect(handoffHoldsClock(ws().workplace)).toBe(false);
  }
);
