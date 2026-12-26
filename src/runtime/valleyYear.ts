/**
 * The season of the moment, read from the Chronicle and the campaign clock.
 *
 * `valleySeason()` is for frame loops: it returns one shared object and does no
 * work while the clock stands. `useValleyWheat()` and `useValleySeasonName()`
 * are for components that mount something different from one state to the next.
 *
 * A page can be put anywhere in the year for a picture, with
 * `__MILLOS_RUNTIME__.setVisualTerm('valleyYear', 0.4)`: 0 to 1 from the first
 * of August. Below 0, as it starts, the year follows the mill.
 */
import { useCallback, useSyncExternalStore } from 'react';
import {
  createValleySeason,
  LATE_SUMMER,
  sampleValleySeason,
  valleyYearsAt,
  type Season,
  type ValleySeason,
  type WheatState,
} from '../simulation/valleySeason';
import { useChronicleStore } from '../stores/chronicleStore';
import { useOperationsCampaignStore } from '../stores/operationsCampaignStore';
import { isBenchmarkRuntime } from './runtimeMode';
import { onVisualTerm, visualTerm } from './visualTerms';

/** Campaign minutes in a full shift: 8 game hours. */
const SHIFT_MINUTES = 480;

/** Pins the year for a picture. Below 0 it follows the mill. */
export const VALLEY_YEAR = visualTerm('valleyYear');
VALLEY_YEAR.value = -1;

/** Years since the charter at this moment; late summer without one, and in every benchmark. */
export function valleyYears(): number {
  if (VALLEY_YEAR.value >= 0) return VALLEY_YEAR.value;
  if (isBenchmarkRuntime()) return LATE_SUMMER;
  const { chronicle } = useChronicleStore.getState();
  if (chronicle.status !== 'active') return LATE_SUMMER;
  const { elapsedMinutes, shiftStartedAtMinute } = useOperationsCampaignStore.getState();
  // The Chronicle's own mark of the last close moves with its shift count, so
  // the two never disagree for a tick. A charter signed before any close has none.
  const from = chronicle.lastReportEndedAt ?? shiftStartedAtMinute;
  return valleyYearsAt(chronicle, (elapsedMinutes - from) / SHIFT_MINUTES);
}

const now = createValleySeason();
let sampled = NaN;

/** The season of the moment. One shared object: read it, never keep or change it. */
export function valleySeason(): Readonly<ValleySeason> {
  const years = valleyYears();
  if (years !== sampled) {
    sampled = years;
    sampleValleySeason(years, now);
  }
  return now;
}

function useSeasonOf<T extends string>(read: () => T): T {
  const subscribe = useCallback((changed: () => void) => {
    const stops = [
      useChronicleStore.subscribe(changed),
      useOperationsCampaignStore.subscribe(changed),
      onVisualTerm('valleyYear', changed),
    ];
    return () => stops.forEach((stop) => stop());
  }, []);
  return useSyncExternalStore(subscribe, read, read);
}

const wheatNow = (): WheatState => valleySeason().wheat.state;
const seasonNow = (): Season => valleySeason().season;

/** What stands in the wheat fields now. Renders again only when that changes. */
export const useValleyWheat = (): WheatState => useSeasonOf(wheatNow);
/** The season now. Renders again only when it changes. */
export const useValleySeasonName = (): Season => useSeasonOf(seasonNow);
