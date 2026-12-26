import { afterEach, expect, it } from 'vitest';
import {
  registerReplayParticipant,
  REQUIRED_REPLAY_PARTICIPANTS,
} from '../simulation/workplaceReplayRuntime';
import { useMaterialFlowStore } from '../stores/materialFlowStore';
import { useOperationsCampaignStore } from '../stores/operationsCampaignStore';
import { openQuestions, usePartnerProposalStore } from '../stores/partnerProposalStore';
import { stepPartnerProposals } from '../systems/partnerProposalRuntime';
import {
  capturePhysicalSession,
  decodePhysicalSession,
  encodePhysicalSession,
} from '../utils/physicalSession';
import { withOpenQuestion } from './openQuestion';

let owners: (() => void)[] = [];
afterEach(() => {
  owners.forEach((remove) => remove());
  usePartnerProposalStore.getState().reset();
  useOperationsCampaignStore.getState().resetCampaign();
});

// The browser scan of a question card loads this save. Working if the game
// reads the question out of it and the tick leaves it open.
it('puts a question into a saved plant that the game loads and keeps open', () => {
  owners = REQUIRED_REPLAY_PARTICIPANTS.map((id) =>
    registerReplayParticipant(id, { capture: () => ({ phase: 'waiting' }), restore: () => {} })
  );
  useMaterialFlowStore.getState().resetMaterialFlow();
  useOperationsCampaignStore.getState().resetCampaign();
  useOperationsCampaignStore.setState({ elapsedMinutes: 31.4 });
  const saved = decodePhysicalSession(
    withOpenQuestion(encodePhysicalSession(capturePhysicalSession()))
  );
  usePartnerProposalStore.getState().restoreSaved(saved.proposals);
  useOperationsCampaignStore.setState({ elapsedMinutes: 100 });
  stepPartnerProposals({
    qualityOf: () => 99,
    wearPace: () => 0,
    wearMultiplier: 1,
    qualityPenalty: 0,
  });
  expect(openQuestions(usePartnerProposalStore.getState().proposals)).toMatchObject([
    { kind: 'intake', status: 'open', raisedAtMinute: 31.4 },
  ]);
});
