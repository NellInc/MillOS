import { raiseProposals, type PartnerProposal } from '../simulation/partnerProposals';
import type { IntakeFacts } from '../simulation/intakeProposal';

/** A sprouted lot at the grain intake, with a blend that rescues it. */
export const SPROUTED_LOT: IntakeFacts = {
  deliveryIndex: 7,
  amountKg: 15000,
  supplier: null,
  cropYear: 1,
  cropKind: 'sprouted',
  moisturePct: 14.6,
  proteinPct: 11,
  fallingNumberS: 190,
  siloId: 'silo-2',
  blendSiloId: 'silo-0',
  base: 99.2,
  straightPenalty: 9,
  blendPenalty: 0,
  refusePenalty: 0,
  openMinimums: [95, 92],
  refusalFee: 120,
  shortMinutes: 0,
};

/** The partner's grain question, raised by the game's own rule. */
export function openQuestion(sessionId = 'session-1', minute = 0): PartnerProposal {
  return raiseProposals(
    {
      sessionId,
      minute,
      programme: { canAccept: false, programmeCount: 0, lastAcceptedBy: null, offer: null },
      units: [],
      intake: SPROUTED_LOT,
    },
    [],
    () => 'proposal-00001'
  )[0];
}

/**
 * A saved plant with that question waiting, for a browser test to load: nothing
 * settles a grain question but its window, which is a whole shift here so a slow
 * start cannot close it. openQuestion.test.ts loads the result as the game does.
 */
export function withOpenQuestion(savedPlant: string): string {
  const record = JSON.parse(savedPlant);
  const question = openQuestion(record.material.sessionId, record.operations.elapsedMinutes);
  record.proposals = { proposals: [{ ...question, windowMinutes: 480 }], sequence: 1 };
  return JSON.stringify(record);
}
