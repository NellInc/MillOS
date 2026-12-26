import { afterEach, beforeEach, expect, it } from 'vitest';
import { answerPartnerProposal, stepPartnerProposals } from '../partnerProposalRuntime';
import { temperWorld } from '../temperRuntime';
import { usePartnerProposalStore } from '../../stores/partnerProposalStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { useChronicleStore } from '../../stores/chronicleStore';
import { DEFAULT_CHARTER } from '../../chronicle/charter';
import { createInitialState } from '../../chronicle/engine';
import type { CropAttributes } from '../../chronicle/types';
import { PROPOSAL_KIND_IDS, raiseProposals } from '../../simulation/partnerProposals';
import type { IntakeFacts } from '../../simulation/intakeProposal';

// A second Chronicle signed in the same game counts its deliveries and shifts from
// nothing again. Its first loads and drying questions carried subjects the first
// Chronicle had already settled, so they were dropped: the wheat never reached a silo.
// Working if both are asked again, and a game saved before the fix still loads.
const lot: IntakeFacts = {
  deliveryIndex: 0,
  amountKg: 1000,
  supplier: null,
  cropYear: 0,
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
};
const inputs = {
  qualityOf: () => 99,
  wearPace: () => 0,
  wearMultiplier: 1,
  qualityPenalty: 0,
  intakeBase: 99,
};
const wheat: CropAttributes = {
  cropYear: 0,
  kind: 'wet',
  moisturePct: 15.6,
  proteinPct: 11.2,
  fallingNumberS: 260,
};
const cards = (subject: string) =>
  usePartnerProposalStore.getState().proposals.filter((p) => p.subject === subject);

beforeEach(() => {
  useMaterialFlowStore.getState().resetMaterialFlow();
  useOperationsCampaignStore.getState().resetCampaign();
  useChronicleStore.setState({ chronicle: createInitialState(), temperAnswers: [] });
  usePartnerProposalStore.getState().reset();
  for (const kind of PROPOSAL_KIND_IDS)
    usePartnerProposalStore.getState().setDelegation(kind, 'ask');
});
afterEach(() => {
  usePartnerProposalStore.getState().reset();
  useChronicleStore.setState({ chronicle: createInitialState(), temperAnswers: [] });
});

it('asks about the first load of a second Chronicle, and not twice about one load', () => {
  stepPartnerProposals({ ...inputs, arrivedLot: lot });
  const [first] = cards('intake-0');
  expect(answerPartnerProposal(first.id, 'accept')).toBe(true);
  stepPartnerProposals(inputs);
  expect(cards('intake-0')).toHaveLength(1);
  stepPartnerProposals({ ...inputs, arrivedLot: { ...lot, amountKg: 900 } });
  const second = cards('intake-0').filter((p) => p.id !== first.id);
  expect(second).toHaveLength(1);
  expect(second[0].facts).toMatchObject({ amountKg: 900 });
});

it('asks about drying again in a second Chronicle, and keeps an older save as it was', () => {
  const subject = () => {
    const temper = temperWorld(
      {
        grain: [{ lotId: 'lot-wet', amount: 1000 }],
        context: {
          crop: useChronicleStore.getState().chronicle.crop!,
          relieved: [],
          otherPenalty: 0,
          cropOf: () => wheat,
        },
      },
      99
    );
    expect(temper?.raise).toBeTruthy();
    const world = {
      sessionId: 's',
      minute: 600,
      programme: { canAccept: false, programmeCount: 0, lastAcceptedBy: null, offer: null },
      units: [],
      temper,
    } as unknown as Parameters<typeof raiseProposals>[0];
    return raiseProposals(world, [], () => 'p')[0].subject;
  };
  const signAt = (minute: number) => {
    useChronicleStore.setState({ chronicle: createInitialState(), temperAnswers: [] });
    useOperationsCampaignStore.setState({ elapsedMinutes: minute });
    useChronicleStore.getState().sign(DEFAULT_CHARTER, 21);
    useChronicleStore.setState((s) => ({
      chronicle: { ...s.chronicle, crop: { index: 0, kind: 'wet', treated: false } },
    }));
  };
  signAt(100);
  const first = subject();
  signAt(4000);
  expect(subject()).not.toBe(first);

  // A save from before the charter kept its minute reads the subject it always had.
  const { signedAtMinute, ...older } = useChronicleStore.getState().chronicle;
  expect(signedAtMinute).toBe(4000);
  const merge = useChronicleStore.persist.getOptions().merge!;
  useChronicleStore.setState(
    merge({ chronicle: older }, useChronicleStore.getState()) as ReturnType<
      typeof useChronicleStore.getState
    >
  );
  expect(useChronicleStore.getState().chronicle.status).toBe('active');
  expect(subject()).toMatch(/^temper-\d+-\d+$/);
});
