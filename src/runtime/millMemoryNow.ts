/**
 * The mill's past as the save tells it (art entry B25), for the components that
 * draw it. A mill with no past draws nothing, so benchmarks and captures, which
 * start from an empty save, stay as they were.
 *
 * A page can be given a past for a picture: `__MILLOS_RUNTIME__.setVisualTerm(
 * 'millMemory', 21)` is a mill of 21 days. Below 0, as it starts, it is the
 * player's own.
 */
import { useSyncExternalStore } from 'react';
import {
  millMemory,
  NOTHING_YET,
  sampleHistory,
  type MillHistory,
  type MillMemory,
} from '../simulation/millMemory';
import { cropYearAt } from '../chronicle/schedule';
import { CROP_YEARS_PER_CHRONICLE } from '../chronicle/cropYears';
import { useAchievementsStore } from '../stores/achievementsStore';
import { useBreakdownStore } from '../stores/breakdownStore';
import { useChronicleStore } from '../stores/chronicleStore';
import { useKeptChroniclesStore } from '../stores/keptChroniclesStore';
import { useOperationsCampaignStore } from '../stores/operationsCampaignStore';
import { isBenchmarkRuntime } from './runtimeMode';
import { onVisualTerm, visualTerm } from './visualTerms';

/** Days of play a picture asks for. Below 0 the save decides. */
export const MILL_MEMORY = visualTerm('millMemory');
MILL_MEMORY.value = -1;

/** Crop years closed: the running Chronicle's, and all of every one that was finished. */
function seasonsKept(): number {
  const { chronicle } = useChronicleStore.getState();
  const { kept } = useKeptChroniclesStore.getState();
  // An ended one is filed among the kept, and must not count twice.
  const running =
    chronicle.status === 'active' ? cropYearAt(chronicle.charter, chronicle.shift) : 0;
  return running + kept.length * CROP_YEARS_PER_CHRONICLE;
}

/** What the stores hold of the past, as they stand. */
export function millHistory(): MillHistory {
  const { elapsedMinutes, programmeCount, orders, reports } = useOperationsCampaignStore.getState();
  return {
    elapsedMinutes,
    programmeCount,
    orders,
    reports,
    milestones: new Set(
      useAchievementsStore.getState().achievements.flatMap((a) => (a.unlocked ? [a.id] : []))
    ),
    mended: useBreakdownStore.getState().breakdownHistory.map((event) => event.machineId),
    seasonsKept: seasonsKept(),
  };
}

let seen: readonly unknown[] = [];
let remembered: MillMemory = NOTHING_YET;

/**
 * The marks of the moment. The same object until one of them can have changed:
 * the campaign's clock moves with every tick, the marks a few times a day.
 */
export function millMemoryNow(): MillMemory {
  const pinned = MILL_MEMORY.value;
  if (pinned < 0 && isBenchmarkRuntime()) return NOTHING_YET;
  const campaign = useOperationsCampaignStore.getState();
  const now =
    pinned >= 0
      ? [pinned]
      : [
          // A quarter of a day: the tree is the only mark that grows between two shifts.
          Math.floor((campaign.elapsedMinutes + 240) / 360),
          Math.floor((campaign.elapsedMinutes + 240) / 480),
          campaign.programmeCount,
          campaign.orders,
          campaign.reports,
          useAchievementsStore.getState().achievements,
          useBreakdownStore.getState().breakdownHistory,
          seasonsKept(),
        ];
  if (now.length !== seen.length || now.some((value, i) => value !== seen[i])) {
    seen = now;
    remembered = millMemory(pinned >= 0 ? sampleHistory(pinned) : millHistory());
  }
  return remembered;
}

function follow(changed: () => void): () => void {
  const stops = [
    onVisualTerm('millMemory', changed),
    useOperationsCampaignStore.subscribe(changed),
    useAchievementsStore.subscribe(changed),
    useBreakdownStore.subscribe(changed),
    useChronicleStore.subscribe(changed),
    useKeptChroniclesStore.subscribe(changed),
  ];
  return () => stops.forEach((stop) => stop());
}

/** The marks of the moment, for a component: it draws again only when one changes. */
export const useMillMemory = (): MillMemory =>
  useSyncExternalStore(follow, millMemoryNow, millMemoryNow);
