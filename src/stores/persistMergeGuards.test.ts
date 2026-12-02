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
});
