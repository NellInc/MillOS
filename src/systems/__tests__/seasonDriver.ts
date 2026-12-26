/**
 * The default cooperative season on the plant driver's real tick, started and
 * stepped as the game does it: WorkplaceAutoplayStatus's admission rule
 * (defaultSeasonMayStart), then the runner's own 400 ms interval.
 */
import { vi } from 'vitest';
import {
  runPolicy,
  TICK_SECONDS,
  type ArmResult,
  type extractDockPredicates,
  type extractRoster,
  type Policy,
} from './plantDriver';
import { selectClockHolder, useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { useWorkplaceStore } from '../../stores/workplaceStore';
import { defaultSeasonMayStart, useWorkplaceAutoplay } from '../../simulation/workplaceAutoplay';

const RUNNER_STEP_MS = 400;
/** The season's roles act in well under this many steps; more means they are stuck. */
const MAX_HELD_STEPS = 400;

export interface SeasonRun {
  result: ArmResult;
  /** Minutes at which each season began and at which its runner finished it. */
  started: number[];
  ended: number[];
}

export function runWithDefaultSeason(
  policy: Policy,
  pace: number,
  wholeShifts: number,
  sources: [ReturnType<typeof extractRoster>, ReturnType<typeof extractDockPredicates>],
  options: {
    /** A player who archives each season as it ends, so the next arrives by itself. */
    archive?: boolean;
    /** Called after every central tick and the runner steps that follow it. */
    onTick?: () => void;
  } = {}
): SeasonRun {
  const started: number[] = [];
  const ended: number[] = [];
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  useWorkplaceAutoplay.setState({ manual: false, resumeProfile: null });
  try {
    const result = runPolicy(policy, pace, wholeShifts, ...sources, () => {
      const minute = useOperationsCampaignStore.getState().elapsedMinutes;
      const runner = useWorkplaceAutoplay.getState();
      if (
        !runner.running &&
        !runner.manual &&
        useWorkplaceStore.getState().workplace.phase === 'idle' &&
        defaultSeasonMayStart()
      ) {
        runner.start('toe-dip');
        started.push(minute);
      }
      vi.advanceTimersByTime(TICK_SECONDS * 1000);
      // The season's own hold stops the clock in the app while its roles act.
      for (let step = 0; ; step++) {
        const holder = selectClockHolder(useGameSimulationStore.getState());
        if (holder !== 'workplace' && holder !== 'handoff') break;
        if (step >= MAX_HELD_STEPS)
          throw new Error(`The season held the clock from minute ${minute} and never let go`);
        vi.advanceTimersByTime(RUNNER_STEP_MS);
      }
      if (started.length > ended.length && !useWorkplaceAutoplay.getState().running) {
        ended.push(minute);
        if (options.archive) {
          const store = useWorkplaceStore.getState();
          const archived = store.archiveCampaign(store.workplace.revision);
          if (!archived.changed) throw new Error(`Season not archived: ${archived.reason}`);
        }
      }
      options.onTick?.();
    });
    return { result, started, ended };
  } finally {
    useWorkplaceAutoplay.getState().pause();
    useWorkplaceAutoplay.setState(useWorkplaceAutoplay.getInitialState(), true);
    useWorkplaceStore.setState(useWorkplaceStore.getInitialState(), true);
    vi.useRealTimers();
  }
}
