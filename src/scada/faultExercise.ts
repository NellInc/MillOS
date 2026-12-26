/**
 * A hidden instrument fault to find, in the SCADA panel's Simulation Lab.
 *
 * One instrument of one running machine reads wrong, and only on the panel's own copy of the
 * readings: the plant, its alarms, the PA and the stored history keep the true one. An injected
 * fault can trip a machine; this one cannot reach a shift's result.
 */
import { useCallback, useMemo } from 'react';
import { create } from 'zustand';
import { chronicleChance } from '../chronicle/rng';
import { plantSecondsForRealSeconds } from '../simulation/pace';
import { useGameSimulationStore } from '../stores/gameSimulationStore';
import { useProductionStore } from '../stores/productionStore';
import { faultedReading } from './adapters/SimulationAdapter';
import { getSCADAService } from './SCADAService';
import { getTagById, getTagsByMachine } from './tagDatabase';
import type { FaultType, TagDefinition, TagHistoryPoint, TagValue } from './types';

export const FAULT_TYPES = [
  'sensor_fail',
  'spike',
  'drift',
  'stuck',
  'noise',
  'communication',
] as const satisfies readonly FaultType[];

type Fault = { machineId: string; tagId: string; faultType: FaultType };

export interface FaultExercise extends Fault {
  startedAt: number;
  /** What the panel shows for the instrument now, and has shown since the start. */
  shown: TagValue;
  log: TagHistoryPoint[];
  /** Set once the player answers or asks to be shown. */
  verdict?: { result: 'right' | 'wrong' | 'shown'; shown: TagValue; actual: TagValue };
}

/** Fewer than this is no puzzle; a whole mill's hundred would be a chore. */
const FEWEST_INSTRUMENTS = 4;
/** An hour of samples: longer than a search takes, and bounded. */
const LOG_SAMPLES = 3600;

export const instrumentsOf = (machineId: string): TagDefinition[] =>
  getTagsByMachine(machineId).filter(
    (tag) => tag.accessMode === 'READ' && tag.dataType !== 'BOOL' && !!tag.simulation
  );

/** The same seed hides the same fault, on one of the `units` whose instruments all read well. */
export function chooseFault(
  seed: number,
  values: ReadonlyMap<string, TagValue>,
  units: readonly string[]
): Fault | null {
  const machines = units.filter((machineId) => {
    const own = instrumentsOf(machineId);
    return (
      own.length >= FEWEST_INSTRUMENTS && own.every((tag) => values.get(tag.id)?.quality === 'GOOD')
    );
  });
  if (machines.length === 0) return null;
  const pick = <T>(list: readonly T[], draw: number): T =>
    list[Math.floor(chronicleChance(seed, 'instrument-fault', draw) * list.length)];
  const machineId = pick(machines, 0);
  return {
    machineId,
    tagId: pick(instrumentsOf(machineId), 1).id,
    faultType: pick(FAULT_TYPES, 2),
  };
}

export const useFaultExercise = create<{ exercise: FaultExercise | null }>(() => ({
  exercise: null,
}));

let unsubscribe: (() => void) | undefined;

export function endFaultExercise(): void {
  unsubscribe?.();
  unsubscribe = undefined;
  useFaultExercise.setState({ exercise: null });
}

export function startFaultExercise(seed: number): void {
  endFaultExercise();
  const service = getSCADAService();
  const fault = chooseFault(
    seed,
    new Map(service.getAllValues().map((value) => [value.tagId, value])),
    useProductionStore.getState().machines.map((machine) => machine.id)
  );
  const tag = fault && getTagById(fault.tagId);
  const first = fault && service.getValue(fault.tagId);
  if (!tag || !first) return;
  let last = first.timestamp;
  let samples = 0;
  useFaultExercise.setState({ exercise: { ...fault, startedAt: last, shown: first, log: [] } });
  unsubscribe = service.subscribeToValues((update) => {
    const { exercise } = useFaultExercise.getState();
    if (service.getState().mode !== 'simulation') return endFaultExercise();
    const live = update.find((value) => value.tagId === tag.id);
    if (!live || !exercise) return;
    // A hidden tab's gap counts as one sample, as it does for the plant.
    const plantSeconds = plantSecondsForRealSeconds(
      Math.min(2, (live.timestamp - last) / 1000),
      useGameSimulationStore.getState().gameSpeed
    );
    last = live.timestamp;
    if (plantSeconds > 0) samples += 1;
    const { value, quality } = faultedReading(
      { ...fault, severity: 1 },
      tag,
      Number(exercise.shown.value),
      plantSeconds,
      samples
    );
    useFaultExercise.setState({
      exercise: {
        ...exercise,
        shown: { ...live, value, quality },
        log: [
          ...exercise.log.slice(1 - LOG_SAMPLES),
          { timestamp: live.timestamp, value, quality },
        ],
      },
    });
  });
}

/** The player's answer, or null to be shown it. The exercise stays until it is ended. */
export function answerFaultExercise(answer: Pick<Fault, 'tagId' | 'faultType'> | null): void {
  const { exercise } = useFaultExercise.getState();
  const actual = exercise && getSCADAService().getValue(exercise.tagId);
  if (!exercise || !actual || exercise.verdict) return;
  const right = answer?.tagId === exercise.tagId && answer.faultType === exercise.faultType;
  const result = answer ? (right ? 'right' : 'wrong') : 'shown';
  useFaultExercise.setState({
    exercise: { ...exercise, verdict: { result, shown: exercise.shown, actual } },
  });
}

type History = (tagId: string, duration: number) => Promise<TagHistoryPoint[]>;

/** The panel's readings and trends, with the hidden fault's own in their place while it `applies`. */
export function useExerciseReadings(
  values: Map<string, TagValue>,
  getHistory: History,
  applies: boolean
): { values: Map<string, TagValue>; getHistory: History } {
  const shown = useFaultExercise((state) => (applies ? state.exercise?.shown : undefined));
  return {
    values: useMemo(
      () => (shown ? new Map(values).set(shown.tagId, shown) : values),
      [values, shown]
    ),
    getHistory: useCallback(
      async (tagId, duration) => {
        const points = await getHistory(tagId, duration);
        const { exercise } = useFaultExercise.getState();
        if (!applies || exercise?.tagId !== tagId) return points;
        const from = Date.now() - duration;
        return [
          ...points.filter((point) => point.timestamp < exercise.startedAt),
          ...exercise.log.filter((point) => point.timestamp >= from),
        ];
      },
      [getHistory, applies]
    ),
  };
}
