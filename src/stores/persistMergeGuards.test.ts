import { describe, expect, it } from 'vitest';
import { useOperationsCampaignStore } from './operationsCampaignStore';
import { adoptSavedSpeedZones } from './safetyStore';
import { useChronicleStore } from './chronicleStore';
import { useAIConfigStore } from './aiConfigStore';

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

  // One empty entry refused a whole good save: the restore reads the older
  // shift reviews from this record.
  it('operationsCampaignStore merge passes over list entries that are no record', () => {
    const merge = useOperationsCampaignStore.persist.getOptions().merge!;
    const current = useOperationsCampaignStore.getInitialState();
    const lists = [
      'incidents',
      'reports',
      'logbook',
      'constraints',
      'utilityAssets',
      'challengeHistory',
    ] as const;
    const kept = { id: 'kept', metrics: {} };
    const merged = merge(
      Object.fromEntries(lists.map((list) => [list, [null, kept, 'text', 7]])),
      current
    );
    for (const list of lists)
      expect(
        merged[list].map((entry) => entry.id),
        list
      ).toEqual(['kept']);
  });

  // The plant reads the last review's figures on every update.
  it('operationsCampaignStore merge passes over a shift review without its figures', () => {
    const merge = useOperationsCampaignStore.persist.getOptions().merge!;
    const current = useOperationsCampaignStore.getInitialState();
    const reports = [{ id: 'whole', metrics: {} }, { id: 'bare' }, { id: 'odd', metrics: 'text' }];
    expect(merge({ reports }, current).reports.map((report) => report.id)).toEqual(['whole']);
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

  it('adoptSavedSpeedZones drops malformed entries, clamps negative radii, and preserves empty or custom arrays', () => {
    expect(adoptSavedSpeedZones([])).toEqual([]);
    const result = adoptSavedSpeedZones([
      null,
      'corrupt',
      { id: 'bad-nan', name: 'Bad', x: Number.NaN, z: 0, radius: 5 },
      { id: 'bad-name', name: 123, x: 1, z: 2, radius: 3 },
      { id: 'neg-radius', name: 'Dock', x: 4, z: -6, radius: -3, nameKey: 999 },
      { id: 'ok', name: 'Yard', x: 10, z: 20, radius: 5, nameKey: 'zoneWestWalkway' },
    ]);
    expect(result).toEqual([
      { id: 'neg-radius', name: 'Dock', x: 4, z: -6, radius: 0 },
      { id: 'ok', name: 'Yard', x: 10, z: 20, radius: 5, nameKey: 'zoneWestWalkway' },
    ]);
  });

  it('chronicleStore merge survives null trials/forecasts, non-string notes, and non-finite governance reserve/streaks', () => {
    const merge = useChronicleStore.persist.getOptions().merge!;
    const current = useChronicleStore.getInitialState();
    const merged = merge(
      {
        chronicle: {
          ...current.chronicle,
          status: 'active',
          charter: {
            seed: 42,
            grain: 'cooperative',
            plant: 'working',
            customers: 'loyal',
            fortune: 'even',
            mode: 'historical',
          },
          trials: [null, 'bad', { id: 'wet_harvest', phase: 'active' }],
          forecasts: [
            null,
            42,
            { id: 'fc-1', kind: 'severe_rain', status: 'pending', paidFund: Number.NaN },
          ],
          unlockedNotes: [null, 123, 'history-rochdale'],
          readNotes: ['history-rochdale', null],
          seenNotes: [undefined, 'history-rochdale'],
          governance: {
            reserve: { balance: Number.NaN, autofill: 'yes', drawn: -5 },
            streaks: {
              outOfAusterity: Number.POSITIVE_INFINITY,
              runToFailure: -2,
              offRunToFailure: 3,
              stockedUp: 'bad',
            },
          },
        },
      },
      current
    );

    expect(merged.chronicle.trials).toHaveLength(1);
    expect(merged.chronicle.trials[0].id).toBe('wet_harvest');
    expect(merged.chronicle.forecasts).toHaveLength(1);
    expect(merged.chronicle.forecasts[0].paidFund).toBe(0);
    expect(merged.chronicle.unlockedNotes).toEqual(['history-rochdale']);
    expect(merged.chronicle.readNotes).toEqual(['history-rochdale']);
    expect(merged.chronicle.seenNotes).toEqual(['history-rochdale']);
    expect(merged.chronicle.governance?.reserve).toEqual({
      balance: 0,
      autofill: false,
      drawn: 0,
    });
    expect(merged.chronicle.governance?.streaks).toEqual({
      outOfAusterity: 0,
      runToFailure: 0,
      offRunToFailure: 3,
      stockedUp: 0,
    });
  });

  it('aiConfigStore guards updateSystemStatus against non-finite values and clamps negative priority weights', () => {
    const store = useAIConfigStore.getState();
    store.updateSystemStatus({ decisions: 12, successRate: 85 });
    store.updateSystemStatus({ decisions: Number.NaN, successRate: Number.POSITIVE_INFINITY });
    expect(useAIConfigStore.getState().systemStatus).toEqual({ decisions: 12, successRate: 85 });
    store.updateSystemStatus({ decisions: -4, successRate: 140 });
    expect(useAIConfigStore.getState().systemStatus).toEqual({ decisions: 0, successRate: 100 });

    const prevPriorities = useAIConfigStore.getState().strategic.priorities;
    useAIConfigStore.setState((state) => ({
      strategic: {
        ...state.strategic,
        priorities: [
          {
            id: 'sp-neg',
            priority: 'Bad weight',
            weight: -10,
            machineAffinities: ['rm-101'],
            createdAt: Date.now(),
            expiresAt: Date.now() + 60_000,
          },
        ],
      },
    }));
    expect(useAIConfigStore.getState().getActiveWeight('rm-101')).toBe(0);
    useAIConfigStore.setState((state) => ({
      strategic: { ...state.strategic, priorities: prevPriorities },
    }));
  });
});
