import { afterEach, beforeEach, expect, it } from 'vitest';
import { installMillOSAgentRuntime } from '../agent/adapters/runtime/installAgentRuntime';
import { createWorkplace } from '../simulation/bilateralWorkplace';
import { autoplayWorkplaceStep } from '../simulation/workplaceAutoplay';
import { fulfilFirstDelivery } from '../test/firstDelivery';
import { pendingFollowOn, useWorkplaceStore, workplaceHoldsNow } from './workplaceStore';
import { useOperationsCampaignStore } from './operationsCampaignStore';

const workplace = () => useWorkplaceStore.getState().workplace;
const campaign = () => useOperationsCampaignStore.getState();
const mission = () => workplace().campaign!.mission!;

beforeEach(() => {
  useWorkplaceStore.setState({
    workplace: createWorkplace(),
    participationMode: 'solo',
    turn: null,
    completedCampaigns: [],
    leftCampaigns: [],
  });
  campaign().resetCampaign();
  campaign().initializeCampaign();
  fulfilFirstDelivery();
  expect(useWorkplaceStore.getState().startMission('toe-dip').changed).toBe(true);
});
afterEach(() => campaign().resetCampaign());

function playTo(phase: 'active' | 'review') {
  for (let i = 0; i < 200 && workplace().phase !== phase; i++) {
    autoplayWorkplaceStep('toe-dip');
    if (workplace().phase === 'active' && phase === 'review')
      useWorkplaceStore.getState().tick(5, 0, false);
  }
  expect(workplace().phase).toBe(phase);
}

/** The bound order's last truck leaves: its weight and its receipt. */
function deliverBoundOrder() {
  const id = mission().orderId;
  useOperationsCampaignStore.setState((state) => ({
    orders: state.orders.map((order) =>
      order.id === id
        ? {
            ...order,
            status: 'fulfilled' as const,
            shippedKg: order.requiredKg,
            manifestIds: [...order.manifestIds, 'manifest-last'],
          }
        : order
    ),
  }));
}

it.each(['deliberating', 'active', 'review'] as const)(
  'takes a programme early while the season is %s, and measures what it measured',
  (phase) => {
    if (phase !== 'deliberating') playTo(phase);
    const bound = mission().orderId;
    const before = workplace();
    expect(workplaceHoldsNow()).toEqual({ customer: 'season', programme: null, lineRate: null });
    expect(campaign().acceptNextProgramme('operator', { early: true })).toBe(true);
    // The order in hand keeps the line, so the season's order is still the one worked.
    expect(campaign().activeOrderId).toBe(bound);
    expect(workplace()).toBe(before);
    useWorkplaceStore.getState().tick(1, 0, false);
    expect(mission()).toMatchObject({ orderId: bound, evidence: 'current', creditedKg: 0 });
    expect(workplace().phase).toBe(phase);
  }
);

it('goes on to the new programme at the next shift, and keeps the delivered order after it leaves the book', () => {
  playTo('active');
  const bound = mission().orderId;
  deliverBoundOrder();
  useOperationsCampaignStore.setState((state) => ({
    orders: state.orders.map((order) => ({ ...order, status: 'fulfilled' as const })),
    activeOrderId: null,
  }));
  useWorkplaceStore.getState().tick(1, 0, false);
  const credited = mission().creditedKg;
  expect(credited).toBeGreaterThan(0);
  expect(campaign().acceptNextProgramme('operator')).toBe(true);
  // A season left waiting for days: the book keeps only its last orders.
  useOperationsCampaignStore.setState((state) => ({
    orders: state.orders.filter((order) => order.id !== bound),
  }));
  useWorkplaceStore.getState().tick(1, 0, false);
  expect(workplace().phase).toBe('active');
  expect(mission()).toMatchObject({ evidence: 'current', creditedKg: credited });
  expect(pendingFollowOn(workplace())?.orderId).toBe(campaign().activeOrderId);
});

it('still reports an order that left the book undelivered as missing', () => {
  playTo('active');
  const bound = mission().orderId;
  useOperationsCampaignStore.setState((state) => ({
    orders: state.orders.filter((order) => order.id !== bound),
  }));
  useWorkplaceStore.getState().tick(1, 0, false);
  expect(mission().evidence).toBe('missing');
});

it('refuses an agent the same customer switch it refuses the player', async () => {
  const remove = installMillOSAgentRuntime(window);
  try {
    const api = window.__MILLOS_AGENT__!;
    const other = campaign().orders.find(
      (order) => order.status !== 'fulfilled' && order.id !== campaign().activeOrderId
    )!;
    const targetUri = `millos://order/${other.id}`;
    const preview = () =>
      api.preview(
        api.draft({
          capabilityId: 'operations.activate-order',
          targetUri,
          parameters: { orderUri: targetUri },
          reason: 'Run this order.',
        })
      );
    const refused = await preview();
    expect(refused.status).toBe('denied');
    expect(refused.problems.map((problem) => problem.code)).toContain('PRE.ORDER.NOT_HELD');
    expect(useWorkplaceStore.getState().leaveCampaign(workplace().revision).changed).toBe(true);
    expect((await preview()).status).not.toBe('denied');
  } finally {
    remove();
  }
});
