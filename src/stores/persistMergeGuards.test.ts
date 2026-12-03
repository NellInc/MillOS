import { describe, expect, it } from 'vitest';
import { useOperationsCampaignStore } from './operationsCampaignStore';

describe('persisted store merge corruption guards', () => {
  it('operationsCampaignStore merge preserves actions and required collections on corrupt saves', () => {
    const merge = useOperationsCampaignStore.persist.getOptions().merge!;
    const current = useOperationsCampaignStore.getInitialState();
    const merged = merge(
      {
        tickCampaign: 'clobbered',
        orders: null,
        incidents: 'not-an-array',
        reports: 123,
        logbook: {},
        constraints: false,
        utilityAssets: null,
        economics: 'broken',
        execution: null,
        shiftMetrics: 'broken',
        elapsedMinutes: Number.NaN,
        programmeCount: -5,
        creditedBatchKg: 'corrupt',
      },
      current
    );
    expect(typeof merged.tickCampaign).toBe('function');
    expect(Array.isArray(merged.orders)).toBe(true);
    expect(Array.isArray(merged.incidents)).toBe(true);
    expect(Array.isArray(merged.reports)).toBe(true);
    expect(Array.isArray(merged.logbook)).toBe(true);
    expect(Array.isArray(merged.constraints)).toBe(true);
    expect(Array.isArray(merged.utilityAssets)).toBe(true);
    expect(merged.economics).toEqual(current.economics);
    expect(merged.execution).toEqual(current.execution);
    expect(merged.elapsedMinutes).toBe(current.elapsedMinutes);
    expect(merged.programmeCount).toBe(current.programmeCount);
    expect(merged.creditedBatchKg).toEqual({});
  });

  it('operationsCampaignStore merge handles non-object persisted payloads safely', () => {
    const merge = useOperationsCampaignStore.persist.getOptions().merge!;
    const current = useOperationsCampaignStore.getInitialState();
    for (const bad of [null, undefined, 'corrupt', 42, ['array']]) {
      const merged = merge(bad, current);
      expect(typeof merged.tickCampaign).toBe('function');
      expect(merged.orders).toEqual(current.orders);
      expect(merged.economics).toEqual(current.economics);
      expect(merged.execution).toEqual(current.execution);
    }
  });

  it('operationsCampaignStore merge sanitizes non-finite economics/shiftMetrics, malformed orders, and corrupt dispatchLoad', () => {
    const merge = useOperationsCampaignStore.persist.getOptions().merge!;
    const current = useOperationsCampaignStore.getInitialState();
    const validOrder = current.orders[0];
    const merged = merge(
      {
        orders: [
          null,
          'bad',
          { id: 'broken-no-recipe' },
          {
            id: 'broken-nan',
            customer: 'X',
            status: 'active',
            recipe: { id: 'strong_white' },
            requiredKg: Number.NaN,
            shippedKg: 0,
          },
          validOrder,
        ],
        economics: {
          revenue: Number.NaN,
          energyCost: -10,
          wasteCost: 'corrupt',
          grainCost: 420,
          stockHeld: -125,
        },
        shiftMetrics: {
          revenue: 500,
          dispatchedKg: Number.POSITIVE_INFINITY,
          commitmentMinutes: -3,
          oee: {
            unitMinutes: 60,
            downUnitMinutes: Number.NaN,
            packedKg: 100,
            ratedKg: 'bad',
            conformingKg: 95,
          },
        },
        execution: {
          lineSetpointPercent: Number.NaN,
          remainingKg: -50,
          dispatchLoad: 'corrupt-load',
        },
      },
      current
    );

    expect(merged.orders).toHaveLength(1);
    expect(merged.orders[0].id).toBe(validOrder.id);
    expect(merged.economics.revenue).toBe(0);
    expect(merged.economics.energyCost).toBe(0);
    expect(merged.economics.wasteCost).toBe(0);
    expect(merged.economics.grainCost).toBe(420);
    expect(merged.economics.stockHeld).toBe(-125);
    expect(merged.shiftMetrics.revenue).toBe(500);
    expect(merged.shiftMetrics.dispatchedKg).toBe(0);
    expect(merged.shiftMetrics.commitmentMinutes).toBe(0);
    expect(merged.shiftMetrics.oee).toEqual({
      unitMinutes: 60,
      downUnitMinutes: 0,
      packedKg: 100,
      ratedKg: 0,
      conformingKg: 95,
    });
    expect(merged.execution.lineSetpointPercent).toBe(current.execution.lineSetpointPercent);
    expect(merged.execution.remainingKg).toBe(current.execution.remainingKg);
    expect(merged.execution.dispatchLoad).toEqual(current.execution.dispatchLoad);
  });
});
