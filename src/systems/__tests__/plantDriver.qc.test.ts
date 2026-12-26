import { expect, it } from 'vitest';
import {
  BENCH_CONTROL_SOURCE,
  MAX_TEST_HISTORY,
  OPERATOR_CONTROL_SOURCE,
  useQCLabStore,
} from '../../stores/qcLabStore';
import { measureLabTests } from './plantDriver';

it('counts tests past both retention limits, with separate operator credit across closes', () => {
  const lab = useQCLabStore.getState();
  lab.resetQCLab();
  const measurement = measureLabTests();
  const run = (controlSource: string, passed = true) =>
    lab.completeQCTest({
      machineId: 'lab',
      controlSource,
      grade: passed ? 'A' : 'FAIL',
      passed,
      moistureContent: 14,
      proteinLevel: 12,
      ashContent: 0.5,
      particleSize: 120,
      batchOnly: true,
    });
  try {
    for (let i = 0; i < MAX_TEST_HISTORY; i++) {
      run(BENCH_CONTROL_SOURCE);
      run(OPERATOR_CONTROL_SOURCE);
    }
    expect(measurement.closeShift().qcTests).toBe(MAX_TEST_HISTORY * 2);
    run(BENCH_CONTROL_SOURCE, false);
    run(OPERATOR_CONTROL_SOURCE);
    run('Agent');
    expect(useQCLabStore.getState().qcLab.testHistory).toHaveLength(MAX_TEST_HISTORY * 2);
    expect(measurement.closeShift()).toEqual({
      qcTests: 3,
      qcFailed: 1,
      qcBench: 1,
      qcOperator: 1,
      qcOther: 1,
    });
  } finally {
    measurement.stop();
    lab.resetQCLab();
  }
});
