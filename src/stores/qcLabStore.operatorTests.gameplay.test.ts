import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useAchievementTracker } from '../hooks/useAchievementTracker';
import { shipmentOrdersFrom } from '../simulation/shipmentPlan';
import { provideCrewAvailability } from '../simulation/workplaceCrew';
import { useAchievementsStore } from './achievementsStore';
import { useMaterialFlowStore, type ProductionBatch } from './materialFlowStore';
import { useOperationsCampaignStore } from './operationsCampaignStore';
import {
  BENCH_TEST_MINUTES,
  OPERATOR_CONTROL_SOURCE,
  operatorBenchTests,
  requestBenchTest,
  stepLabBench,
  useQCLabStore,
} from './qcLabStore';

// GP3. Retest was instant: a held batch read "conforming" the moment it was
// pressed. It is a test like any other: first on the bench, its own six game
// minutes, and the hold settles on what it reads.

const batch = (
  id: string,
  qualityScore: number,
  overrides: Partial<ProductionBatch> = {}
): ProductionBatch => ({
  id,
  disposition: 'released',
  packerId: 'packer-0',
  materialType: 'flour',
  producedKg: 1000,
  availableKg: 1000,
  simulationTime: 1,
  sourceContributions: [{ lotId: 'lot-00001', amount: 1000, path: ['silo-0', 'packer-0'] }],
  dispositionReason: null,
  qcTestIds: [],
  dispatchManifestIds: [],
  sealed: true,
  qualityScore,
  ...overrides,
});
const step = (minutes: number) =>
  stepLabBench(
    minutes,
    shipmentOrdersFrom(useOperationsCampaignStore.getState().orders),
    () => false
  );
const lab = () => useQCLabStore.getState().qcLab;
const find = (id: string) =>
  useMaterialFlowStore.getState().productionBatches.find((candidate) => candidate.id === id)!;
/** Hold `held` for an investigation, with `waiting` queued for its first test. */
function holdOne(score = 97): string {
  useMaterialFlowStore.setState({
    productionBatches: [
      batch('batch-00001', score, { awaitingTest: true }),
      batch('batch-00002', 97, { awaitingTest: true }),
    ],
  });
  return useQCLabStore.getState().triggerContaminationAlert({ batchIds: ['batch-00001'] });
}

beforeEach(() => {
  useMaterialFlowStore.getState().resetMaterialFlow();
  useQCLabStore.getState().resetQCLab();
  useOperationsCampaignStore.getState().resetCampaign();
  useAchievementsStore.getState().resetAchievements();
});
afterEach(() => provideCrewAvailability(null));

describe('a retest on the bench', () => {
  it('goes first and keeps the batch held for the bench’s six minutes while another waits', () => {
    const alertId = holdOne();
    expect(requestBenchTest('batch-00001', 'retest')).toBe(true);
    // Pressed twice, it is one test.
    expect(requestBenchTest('batch-00001', 'retest')).toBe(false);
    expect(BENCH_TEST_MINUTES).toBe(6);
    for (let minute = 1; minute < BENCH_TEST_MINUTES; minute++) {
      step(1);
      expect(lab().bench?.batchId).toBe('batch-00001');
      expect(find('batch-00001').disposition).toBe('hold');
      expect(find('batch-00002').awaitingTest).toBe(true);
      expect(lab().testHistory).toHaveLength(0);
    }
    step(1);
    expect(lab().testHistory.at(-1)).toMatchObject({
      batchId: 'batch-00001',
      testType: 'retest',
      controlSource: OPERATOR_CONTROL_SOURCE,
      disposition: 'released',
    });
    expect(find('batch-00001').disposition).toBe('released');
    expect(lab().contaminationAlerts.find((alert) => alert.id === alertId)).toMatchObject({
      resolved: true,
      resolution: 'released',
    });
    expect(lab().operatorTests).toBeUndefined();
    step(1);
    expect(lab().bench?.batchId).toBe('batch-00002');
  });

  it('that fails keeps the batch held and its investigation open', () => {
    const alertId = holdOne(40);
    requestBenchTest('batch-00001', 'retest');
    step(BENCH_TEST_MINUTES);
    expect(lab().testHistory.at(-1)).toMatchObject({ grade: 'FAIL', disposition: 'hold' });
    expect(find('batch-00001').disposition).toBe('hold');
    expect(lab().contaminationAlerts.find((alert) => alert.id === alertId)?.resolved).toBe(false);
    // Settled as a test: it can be asked for again.
    expect(requestBenchTest('batch-00001', 'retest')).toBe(true);
  });

  it('waits while Quality is away', () => {
    holdOne();
    let away = 30;
    provideCrewAvailability((role) => (role === 'quality' ? away : 0));
    requestBenchTest('batch-00001', 'retest');
    step(20);
    expect(lab().bench ?? null).toBeNull();
    expect(find('batch-00001').disposition).toBe('hold');
    away = 0;
    step(BENCH_TEST_MINUTES);
    expect(find('batch-00001').disposition).toBe('released');
  });

  it('is dropped when its batch is recalled first', () => {
    const alertId = holdOne();
    requestBenchTest('batch-00001', 'retest');
    step(2);
    useQCLabStore
      .getState()
      .resolveContaminationAlert(alertId, 'recalled', OPERATOR_CONTROL_SOURCE, '', ['batch-00001']);
    step(1);
    expect(lab().operatorTests).toBeUndefined();
    expect(lab().bench?.batchId).toBe('batch-00002');
    expect(lab().testHistory).toHaveLength(0);
  });

  it('earns Hold Cleared and Batch Detective when the bench finishes it, not when it is asked', () => {
    const earned = (id: string) =>
      useAchievementsStore.getState().getAchievement(id)?.unlocked === true;
    const hook = renderHook(() => useAchievementTracker());
    holdOne();
    requestBenchTest('batch-00001', 'retest');
    step(BENCH_TEST_MINUTES - 1);
    expect(earned('first-hold-resolved')).toBe(false);
    expect(earned('batch-detective')).toBe(false);
    step(1);
    expect(earned('first-hold-resolved')).toBe(true);
    expect(earned('batch-detective')).toBe(true);
    hook.unmount();
  });
});

describe('another test of a batch already tested', () => {
  it('takes the bench’s time too, and refuses one whose first test is still to come', () => {
    useMaterialFlowStore.setState({
      productionBatches: [
        batch('batch-00001', 97),
        batch('batch-00002', 97, { awaitingTest: true }),
      ],
    });
    expect(requestBenchTest('batch-00002', 'initial')).toBe(false);
    expect(requestBenchTest('batch-00001', 'retest')).toBe(false);
    expect(requestBenchTest('gone', 'initial')).toBe(false);
    expect(requestBenchTest('batch-00001', 'initial')).toBe(true);
    step(BENCH_TEST_MINUTES - 1);
    expect(lab().testHistory).toHaveLength(0);
    step(1);
    expect(lab().testHistory.at(-1)).toMatchObject({
      batchId: 'batch-00001',
      testType: 'initial',
      controlSource: OPERATOR_CONTROL_SOURCE,
    });
  });
});

it('checks a saved list entry by entry, and an older save has none', () => {
  holdOne();
  const { productionBatches } = useMaterialFlowStore.getState();
  expect(operatorBenchTests({}, productionBatches)).toEqual([]);
  expect(operatorBenchTests({ operatorTests: 'x' as never }, productionBatches)).toEqual([]);
  const good = { batchId: 'batch-00001', testType: 'retest' as const };
  expect(
    operatorBenchTests(
      {
        operatorTests: [
          null,
          { batchId: 7 },
          { batchId: 'batch-00001', testType: 'other' },
          good,
          good,
          { batchId: 'gone', testType: 'retest' },
        ] as never,
      },
      productionBatches
    )
  ).toEqual([good]);
});
