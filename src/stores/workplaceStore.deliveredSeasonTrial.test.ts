import { beforeEach, expect, it } from 'vitest';
import { useWorkplaceStore } from './workplaceStore';
import { useOperationsCampaignStore } from './operationsCampaignStore';
import { useMaterialFlowStore } from './materialFlowStore';
import { buildProgramme } from '../simulation/programmes';
import { createWorkplace, restoreWorkplace, saveWorkplace } from '../simulation/bilateralWorkplace';
import { requiredChecks, WORKPLACE_CHECKS } from '../simulation/workplaceCampaign';

// A handoff trial opened from a season ran on the season's own order. Once that
// order was delivered nothing more could ship on it, so the trial of a player
// whose season went well always measured 0 kg.
// Working if it measures the mill's next open order, and a reload keeps it.
const SEASON = 'programme-2-order-1';
const NEXT = 'programme-2-order-2';
const ws = () => useWorkplaceStore.getState();
const must = (result: { changed: boolean; reason: string | null }) =>
  expect(result.changed, result.reason ?? '').toBe(true);
const orders = () => useOperationsCampaignStore.getState().orders;

const ship = (orderId: string, kg: number, manifest: string) =>
  useOperationsCampaignStore.setState((s) => ({
    orders: s.orders.map((o) =>
      o.id === orderId
        ? { ...o, shippedKg: o.shippedKg + kg, manifestIds: [...o.manifestIds, manifest] }
        : o
    ),
  }));

beforeEach(() => {
  useMaterialFlowStore.setState(useMaterialFlowStore.getInitialState(), true);
  const initial = useOperationsCampaignStore.getInitialState();
  useOperationsCampaignStore.setState(initial, true);
  useOperationsCampaignStore.setState({
    orders: buildProgramme(initial.orders, 2, 'morning', 0),
    activeOrderId: SEASON,
  });
  useWorkplaceStore.setState({
    workplace: createWorkplace('game', 17),
    participationMode: 'solo',
    turn: null,
    completedCampaigns: [],
    leftCampaigns: [],
  });
});

/** One season shift that delivers the season's whole order; the mill moves on to the next. */
function seasonDelivered() {
  must(ws().startMission('team', 17));
  for (const actor of ['packing', 'mind'])
    for (const id of requiredChecks(actor))
      ws().answerCheck(actor, id, WORKPLACE_CHECKS.find((c) => c.id === id)!.correct);
  must(ws().understand('packing'));
  must(ws().vote('packing', true));
  ws().simulateResponses();
  must(ws().activate(ws().workplace.revision));
  ws().tick(5, 0, false);
  const order = orders().find((o) => o.id === SEASON)!;
  ship(SEASON, order.requiredKg - order.shippedKg, 'manifest-season');
  for (let i = 0; i < 40 && ws().workplace.phase === 'active'; i++) ws().tick(5, 0, false);
  expect(ws().workplace.phase).toBe('review');
  useOperationsCampaignStore.setState((s) => ({
    orders: s.orders.map((o) => (o.id === SEASON ? { ...o, status: 'fulfilled' as const } : o)),
    activeOrderId: NEXT,
  }));
}

it('runs on the next open order once the season’s own is delivered', () => {
  seasonDelivered();
  must(ws().beginImprovement('team', ws().workplace.revision));
  expect(ws().workplace.improvement?.mission).toMatchObject({ orderId: NEXT, creditedKg: 0 });
  must(ws().proposeImprovement('briefing', 'packing'));
  ws().acknowledgeImprovement();
  for (const member of ws().workplace.members) {
    ws().understand(member.id);
    ws().vote(member.id, true);
  }
  must(ws().activate(ws().workplace.revision));
  ship(NEXT, 900, 'manifest-trial');
  ws().tick(5, 0, false);
  expect(ws().workplace.shippedKg).toBeCloseTo(900, 6);
  const loaded = restoreWorkplace(JSON.parse(JSON.stringify(saveWorkplace(ws().workplace))));
  expect(loaded.improvement?.mission).toMatchObject({ orderId: NEXT, creditedKg: 900 });
  expect(loaded.improvement?.origin.campaign?.mission?.orderId).toBe(SEASON);
});

it('says to wait when the mill has no other order to ship', () => {
  seasonDelivered();
  useOperationsCampaignStore.setState((s) => ({
    orders: s.orders.map((o) => ({ ...o, status: 'fulfilled' as const, shippedKg: o.requiredKg })),
  }));
  const refused = ws().beginImprovement('team', ws().workplace.revision);
  expect(refused.changed).toBe(false);
  expect(refused.reasonCopy?.key).toBe('trialNeedsOpenOrder');
  expect(ws().workplace.improvement ?? null).toBeNull();
});
