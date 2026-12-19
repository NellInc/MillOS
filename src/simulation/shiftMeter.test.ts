import { expect, it } from 'vitest';
import { createMaterialFlowStore } from '../stores/materialFlowStore';
import {
  useOperationsCampaignStore,
  type CampaignTickContext,
} from '../stores/operationsCampaignStore';
import { meterFlow, stepMeter, validMeter } from './shiftMeter';
function context(overrides: Partial<CampaignTickContext> = {}): CampaignTickContext {
  return {
    shiftKey: 'day-1-morning',
    shiftLabel: 'Morning',
    manifests: [],
    productionBatches: [],
    totalEnergyKw: 450,
    averageQuality: 99,
    wasteKg: 0,
    storageUtilization: 0.5,
    shippingDocked: false,
    receivingDocked: false,
    dispatchReleased: true,
    sourceInventoryKg: 50000,
    finishedAvailableKg: 0,
    releasedFinishedKg: 0,
    dispatchLoad: {
      cycleId: 'shipping-0',
      status: 'away',
      loadedKg: 0,
      capacityKg: 5000,
      materialType: 'flour',
      blockReason: null,
      lastDispatchKg: 0,
    },
    openWorkOrders: 0,
    ...overrides,
  };
}

it('meters both stages independently, integrates each price and excludes the fan trial from billing', () => {
  const flow = createMaterialFlowStore();
  const before = flow.getState();
  before.tickMaterialFlow(1, 1);
  const now = flow.getState();
  const parcel = meterFlow(before, now)!;
  expect(parcel.grainKg).toBe(200);
  expect(parcel.millFlourKg / parcel.wheatKg).toBeCloseTo(0.72);
  expect(parcel.screenedKg / parcel.sieveFeedKg).toBeCloseTo(0.95);
  expect(parcel.coProductKg + parcel.millFlourKg).toBeCloseTo(parcel.wheatKg);
  expect(parcel.siftLossKg + parcel.screenedKg).toBeCloseTo(parcel.sieveFeedKg);
  expect(meterFlow(now, now)?.grainKg).toBe(0);
  expect(meterFlow(now, before)).toBeUndefined();
  const first = stepMeter(undefined, parcel, 0.5, 100, 0.1);
  const second = stepMeter(first, parcel, 0.5, 100, 0.3);
  expect(first.cost).toBe(5);
  expect(second.cost).toBe(20);
  expect(second.fanCost).toBeGreaterThan(0);
  expect(validMeter(JSON.parse(JSON.stringify(second)))).toBe(true);
  expect(validMeter({ ...first, kwh: NaN })).toBe(false);
  const get = useOperationsCampaignStore.getState;
  get().resetCampaign();
  get().initializeCampaign();
  get().tickCampaign(8, context({ meterFlow: parcel }));
  expect(get().shiftMetrics.meter?.kwh).toBeCloseTo(1);
  get().tickCampaign(8, context({ meterFlow: parcel, shiftKey: 'night' }));
  expect(get().reports[0].metrics.meter?.grainKg).toBe(400);
  expect(get().shiftMetrics.meter).toBeUndefined();
});
