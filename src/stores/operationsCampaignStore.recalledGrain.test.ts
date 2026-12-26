/**
 * A recall in the books. Scrapped flour was charged only its disposal, and the
 * grain in it stayed in stock held, so the net after a recall was about £0.67 a
 * kg too high. Working if stock held stays the grain cost of what is on site.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { useOperationsCampaignStore, type CampaignTickContext } from './operationsCampaignStore';
import { useMaterialFlowStore } from './materialFlowStore';
import { FINISHED_YIELD, GRAIN_PRICE_PER_KG, grainValueOnSite } from '../simulation/grainPrice';
import { shiftMargin } from '../simulation/shiftReview';

const campaign = () => useOperationsCampaignStore.getState();
const flow = () => useMaterialFlowStore.getState();

function tick(overrides: Partial<CampaignTickContext> = {}) {
  campaign().tickCampaign(60, {
    shiftKey: 'day-0-morning',
    shiftLabel: 'Morning',
    manifests: [],
    productionBatches: [],
    totalEnergyKw: 0,
    averageQuality: 99,
    wasteKg: flow().wasteKg,
    recalledGrainCost: flow().recalledGrainCost,
    materialSessionId: flow().sessionId,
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
  });
}
/** A packed batch in stock, recalled; the kg scrapped. */
function recall(): number {
  const batch = flow().productionBatches.find((b) => b.availableKg > 0)!;
  const kg = batch.availableKg;
  flow().setBatchDisposition([batch.id], 'recalled', 'Confirmed foreign material');
  return kg;
}

/** The session starts with an empty warehouse: mill and pack for a while. */
const pack = () => flow().tickMaterialFlow(4, 1);

beforeEach(() => {
  campaign().resetCampaign();
  flow().resetMaterialFlow();
  pack();
});

describe('recalled flour leaves stock held', () => {
  it('takes the grain in it off once, so stock held is what is on site', () => {
    tick({ openingStockValue: grainValueOnSite(flow()) });
    const before = campaign().economics;
    const kg = recall();
    tick();
    const after = campaign().economics;
    const type = flow().productionBatches.find((b) => (b.writtenOffKg ?? 0) > 0)!.materialType;
    const grain =
      type === 'semolina'
        ? (kg / FINISHED_YIELD.semolina) * GRAIN_PRICE_PER_KG.corn_grain
        : (kg / FINISHED_YIELD.flour) * GRAIN_PRICE_PER_KG.wheat_grain;
    expect(grain).toBeGreaterThan(0);
    expect((before.stockHeld ?? 0) - (after.stockHeld ?? 0)).toBeCloseTo(grain, 2);
    expect(after.stockHeld).toBeCloseTo(grainValueOnSite(flow()), 1);
    expect(campaign().shiftMetrics.stockHeld).toBeCloseTo(after.stockHeld ?? 0, 6);
    // The shift pays for the grain and for being rid of the flour.
    expect(shiftMargin(before) - shiftMargin(after)).toBeGreaterThan(grain);
    tick();
    expect(campaign().economics.stockHeld).toBeCloseTo(after.stockHeld ?? 0, 6);
  });

  it('starts a new material session’s total from nothing', () => {
    tick({ openingStockValue: grainValueOnSite(flow()) });
    recall();
    tick();
    flow().resetMaterialFlow();
    pack();
    const value = grainValueOnSite(flow());
    const held = campaign().economics.stockHeld ?? 0;
    tick({ openingStockValue: value });
    expect(campaign().economics.stockHeld).toBeCloseTo(held + value, 2);
    const kg = recall();
    expect(kg).toBeGreaterThan(0);
    tick();
    expect(campaign().economics.stockHeld).toBeLessThan(held + value);
  });

  it('charges a save from before this for no earlier recall', () => {
    tick({ openingStockValue: grainValueOnSite(flow()) });
    const { lastRecalledGrainCost: _absent, ...old } = campaign();
    const merge = useOperationsCampaignStore.persist.getOptions().merge!;
    const restored = merge(JSON.parse(JSON.stringify(old)), campaign());
    expect(restored.lastRecalledGrainCost).toBe(0);
    useOperationsCampaignStore.setState(restored);
    const held = campaign().economics.stockHeld;
    tick();
    expect(campaign().economics.stockHeld).toBeCloseTo(held ?? 0, 6);
  });
});
