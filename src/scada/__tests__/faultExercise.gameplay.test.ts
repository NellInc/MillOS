import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STANDARD_GAME_SPEED } from '../../simulation/pace';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useProductionStore } from '../../stores/productionStore';
import { MachineType, type MachineData } from '../../types';
import { getSCADAService, initializeSCADA, shutdownSCADA } from '../SCADAService';
import {
  FAULT_TYPES,
  answerFaultExercise,
  chooseFault,
  endFaultExercise,
  instrumentsOf,
  startFaultExercise,
  useExerciseReadings,
  useFaultExercise,
} from '../faultExercise';
import type { TagValue } from '../types';

/**
 * The Simulation Lab's hidden fault. Working if one seed hides one fault, the panel shows it, and
 * nothing outside the panel (readings, alarms, history, injected faults) ever holds it.
 */
const MILLS = ['rm-101', 'rm-102', 'rm-103', 'rm-104'];
const exercise = () => useFaultExercise.getState().exercise!;
const live = () =>
  new Map(
    getSCADAService()
      .getAllValues()
      .map((v) => [v.tagId, v])
  );
const run = (seconds: number) => vi.advanceTimersByTime(seconds * 1000);
const seedFor = (faultType: string) => {
  for (let seed = 1; seed < 500; seed++)
    if (chooseFault(seed, live(), MILLS)?.faultType === faultType) return seed;
  throw new Error(`no seed hides ${faultType}`);
};

describe('the hidden instrument fault', () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(1_000_000);
    useGameSimulationStore.setState({ gameSpeed: STANDARD_GAME_SPEED });
    useProductionStore.setState({
      machines: MILLS.map(
        (id) => ({ id, name: id, type: MachineType.ROLLER_MILL, status: 'running' }) as MachineData
      ),
    });
    await initializeSCADA({ mode: 'simulation', connection: { type: 'simulation' } });
    run(3);
  });
  afterEach(async () => {
    endFaultExercise();
    await shutdownSCADA();
    useProductionStore.setState({ machines: [] });
    vi.useRealTimers();
  });

  it('is the same for the same seed, and every mill and kind comes up', () => {
    const drawn = Array.from({ length: 200 }, (_, seed) => chooseFault(seed, live(), MILLS)!);
    expect(chooseFault(7, live(), MILLS)).toEqual(drawn[7]);
    expect(new Set(drawn.map((fault) => fault.machineId))).toEqual(new Set(MILLS));
    expect(new Set(drawn.map((fault) => fault.faultType))).toEqual(new Set(FAULT_TYPES));
    for (const { machineId, tagId } of drawn)
      expect(instrumentsOf(machineId).map((tag) => tag.id)).toContain(tagId);
  });

  it('is never hidden on a machine with a doubtful instrument', () => {
    const values = live();
    for (const id of MILLS.slice(1)) {
      const { id: tagId } = instrumentsOf(id)[0];
      values.set(tagId, { ...values.get(tagId)!, quality: 'UNCERTAIN' });
    }
    for (let seed = 0; seed < 40; seed++)
      expect(chooseFault(seed, values, MILLS)?.machineId).toBe('rm-101');
    values.clear();
    expect(chooseFault(1, values, MILLS)).toBeNull();
  });

  it.each(FAULT_TYPES)('shows a %s on the panel and nowhere else', async (faultType) => {
    const readings = async (hide: boolean) => {
      await shutdownSCADA();
      vi.setSystemTime(1_000_000);
      await initializeSCADA({ mode: 'simulation', connection: { type: 'simulation' } });
      run(3);
      if (hide) startFaultExercise(seedFor(faultType));
      const seen: TagValue[][] = [];
      for (let i = 0; i < 90; i++) {
        run(1);
        seen.push(getSCADAService().getAllValues());
      }
      return {
        seen,
        alarms: getSCADAService()
          .getActiveAlarms()
          .map((alarm) => alarm.tagId),
      };
    };
    const without = await readings(false);
    const hidden = await readings(true);
    expect(hidden).toEqual(without);
    expect(getSCADAService().getActiveFaults()).toEqual([]);

    const { tagId, shown, log } = exercise();
    const actual = getSCADAService().getValue(tagId)!;
    expect(log.length).toBeGreaterThan(80);
    expect([shown.value, shown.quality]).not.toEqual([actual.value, actual.quality]);
    // The trend keeps what was true before, and the panel's own reading from then on.
    const history = async () => without.seen.flat().filter((value) => value.tagId === tagId);
    const { result } = renderHook(() => useExerciseReadings(live(), history as never, true));
    expect(result.current.values.get(tagId)).toEqual(shown);
    const trend = await result.current.getHistory(tagId, 3_600_000);
    expect(trend.at(-1)).toEqual({
      timestamp: shown.timestamp,
      value: shown.value,
      quality: shown.quality,
    });
    expect(trend.filter((point) => point.timestamp >= exercise().startedAt)).toEqual(log);
  });

  it('holds with the clock, and lets the reading go when it ends', () => {
    startFaultExercise(seedFor('drift'));
    run(20);
    const drifted = exercise().shown.value;
    useGameSimulationStore.setState({ gameSpeed: 0 });
    run(30);
    expect(exercise().shown.value).toBe(drifted);

    const values = live();
    const getHistory = async () => [];
    const { result } = renderHook(() => useExerciseReadings(values, getHistory, true));
    const { tagId } = exercise();
    expect(result.current.values.get(tagId)?.value).toBe(drifted);
    act(() => endFaultExercise());
    expect(result.current.values).toBe(values);
    run(5);
    expect(useFaultExercise.getState().exercise).toBeNull();
  });

  it('marks the answer once, on the instrument and the kind together', () => {
    const wrongKind = FAULT_TYPES.find((type) => type !== 'drift')!;
    for (const [answer, result] of [
      [{ faultType: 'drift' }, 'right'],
      [{ faultType: wrongKind }, 'wrong'],
      [{ tagId: 'RM101.NOTHING' }, 'wrong'],
      [null, 'shown'],
    ] as const) {
      startFaultExercise(seedFor('drift'));
      run(10);
      const { tagId, faultType, shown } = exercise();
      answerFaultExercise(answer && { tagId, faultType, ...answer });
      expect(exercise().verdict).toMatchObject({ result, shown });
      expect(exercise().verdict?.actual).toEqual(getSCADAService().getValue(tagId));
      const { verdict } = exercise();
      answerFaultExercise({ tagId, faultType });
      expect(exercise().verdict).toBe(verdict);
    }
  });
});
