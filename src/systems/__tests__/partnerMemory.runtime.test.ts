import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { answerPartnerProposal, stepPartnerProposals } from '../partnerProposalRuntime';
import { openQuestions, usePartnerProposalStore } from '../../stores/partnerProposalStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { PROPOSAL_KIND_IDS } from '../../simulation/partnerProposals';
import type { IntakeFacts } from '../../simulation/intakeProposal';

// Finding GW2 and FE6 on the runtime the tick calls: a scripted player who is
// right to blend is offered it once, and the record files each card once.
const store = () => usePartnerProposalStore.getState();
const campaign = () => useOperationsCampaignStore.getState();
const lot = (deliveryIndex: number): IntakeFacts => ({
  deliveryIndex,
  amountKg: 1000,
  supplier: null,
  cropYear: 1,
  cropKind: 'wet',
  moisturePct: 18,
  proteinPct: 12.5,
  fallingNumberS: 200,
  siloId: 'silo-0',
  blendSiloId: 'silo-1',
  base: 99,
  straightPenalty: 2,
  blendPenalty: 0,
  refusePenalty: 0,
  openMinimums: [95],
  refusalFee: 40,
  shortMinutes: 0,
});
const inputs = {
  qualityOf: () => 99,
  wearPace: () => 0,
  wearMultiplier: 1,
  qualityPenalty: 0,
  // The hour measures a weaker line: straight, the grain then misses 95.
  intakeBase: 96,
};
const wait = (minutes: number) => {
  useOperationsCampaignStore.setState((s) => ({ elapsedMinutes: s.elapsedMinutes + minutes }));
  stepPartnerProposals(inputs);
};
let delivery = 0;
/** A lot docks, is answered, clears its slot, and an hour later is compared. */
function decide(option: string) {
  delivery += 1;
  stepPartnerProposals({ ...inputs, arrivedLot: lot(delivery) });
  const card = store().proposals.find((p) => p.subject === `intake-${delivery}`)!;
  expect(answerPartnerProposal(card.id, option)).toBe(true);
  wait(10.5);
  wait(61);
  return store().proposals.find((p) => p.id === card.id);
}
const closeShift = (id: string) => {
  useOperationsCampaignStore.setState((s) => ({
    reports: [...s.reports, { id, metrics: {} } as (typeof s.reports)[number]],
  }));
  stepPartnerProposals(inputs);
};

beforeEach(() => {
  delivery = 0;
  useMaterialFlowStore.getState().resetMaterialFlow();
  campaign().resetCampaign();
  store().reset();
  // Only the grain is asked about here.
  for (const kind of PROPOSAL_KIND_IDS)
    store().setDelegation(kind, kind === 'intake' ? 'ask' : 'decide');
  useOperationsCampaignStore.setState({ currentShiftKey: 'day-0-morning' });
});
afterEach(() => store().reset());

describe('the partner remembers', () => {
  it('offers to go by an answer that was right three times running, once, and then marks it', () => {
    for (let i = 0; i < 3; i++) expect(decide('blend')?.comparison?.bestOptionId).toBe('blend');
    expect(store().memory?.kinds.intake).toMatchObject({ settled: 3, better: 3, worse: 0 });
    expect(store().memory?.matter).toBeUndefined();
    closeShift('shift-1');
    expect(store().memory?.matter).toMatchObject({ matter: 'overruled', kind: 'intake' });
    // It is a question that can wait: no card, and nothing the HUD counts.
    expect(openQuestions(store().proposals)).toEqual([]);
    wait(5);
    expect(store().memory?.matter?.count).toBe(3);

    store().answerMatter(true);
    stepPartnerProposals({ ...inputs, arrivedLot: lot(++delivery) });
    expect(store().proposals.find((p) => p.subject === `intake-${delivery}`)).toMatchObject({
      defaultOptionId: 'blend',
      agreed: 'accept',
    });
    closeShift('shift-2');
    expect(store().memory?.matter).toBeUndefined();
  });

  it('declined, it is not raised again on the same evidence', () => {
    for (let i = 0; i < 3; i++) decide('blend');
    closeShift('shift-1');
    store().answerMatter(false);
    expect(store().memory?.agreements).toEqual({});
    for (const report of ['shift-2', 'shift-3']) {
      closeShift(report);
      expect(store().memory?.matter).toBeUndefined();
    }
  });

  it('files a comparison once: a reload files nothing twice, and a reset plant keeps nothing', () => {
    decide('blend');
    const saved = structuredClone(store().memory);
    store().restoreSaved(JSON.parse(JSON.stringify(store())));
    wait(1);
    wait(120);
    expect(store().memory).toEqual(saved);
    useMaterialFlowStore.getState().resetMaterialFlow();
    stepPartnerProposals(inputs);
    expect(store().memory).toBeUndefined();
  });

  it('raises nothing for a player with no pattern', () => {
    for (const option of ['blend', 'accept', 'blend', 'accept']) decide(option);
    closeShift('shift-1');
    expect(store().memory?.matter).toBeUndefined();
  });
});
