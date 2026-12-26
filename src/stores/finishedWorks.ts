import { useMemo } from 'react';
import {
  finishedWorks,
  workGoal,
  workSite,
  type FinishedWork,
  type WorkGoal,
} from '../chronicle/workSites';
import { isBenchmarkRuntime } from '../runtime/runtimeMode';
import { isWorkplaceReplayActive } from '../simulation/workplaceReplayRuntime';
import { useChronicleStore } from './chronicleStore';
import { useIncidentReplayStore } from './incidentReplayStore';

const NONE: readonly FinishedWork[] = [];

/** The running charter's finished works; none in a benchmark, a capture or a replay. */
export function useFinishedWorks(): readonly FinishedWork[] {
  const status = useChronicleStore((s) => s.chronicle.status);
  const improvements = useChronicleStore((s) => s.chronicle.improvements);
  const replaying = useIncidentReplayStore((s) => s.replayMode) || isWorkplaceReplayActive();
  const hidden = replaying || isBenchmarkRuntime();
  return useMemo(
    () => (hidden ? NONE : finishedWorks({ status, improvements })),
    [hidden, status, improvements]
  );
}

/** Those a walk can be directed to, as goals. */
export function useWorkGoals(): readonly WorkGoal[] {
  const works = useFinishedWorks();
  return useMemo(
    () => works.filter(({ id }) => workSite(id)).map(({ id }) => workGoal(id)),
    [works]
  );
}
