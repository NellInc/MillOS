/**
 * What is special about today, read from the game's clock and the Chronicle's year.
 *
 * `rareDayNow()` is for a frame loop. A page can have any of them for a picture, with
 * `__MILLOS_RUNTIME__.setVisualTerm('rareDay', 1)`: 1 the supper, 2 the balloon, 3 the
 * fair, 4 the geese, 0 an ordinary day. Below 0, as it starts, the calendar decides;
 * a benchmark page then has ordinary days only, so its pictures stay the same.
 */
import { cropYearShifts } from '../chronicle/schedule';
import { RARE_ROUND, rareDayOn, type RareDay, type YearOn } from '../simulation/rareDays';
import { useChronicleStore } from '../stores/chronicleStore';
import { useGameSimulationStore } from '../stores/gameSimulationStore';
import { isBenchmarkRuntime } from './runtimeMode';
import { valleyYears } from './valleyYear';
import { visualTerm } from './visualTerms';

export const RARE_DAY = visualTerm('rareDay');
RARE_DAY.value = -1;
/** Held for a picture: whatever belongs to the day is put there at once. */
export const rareDayIsHeld = (): boolean => RARE_DAY.value >= 0;

const SHIFTS_A_DAY = 3;

/** The year in the middle of another day, if the mill goes on as it does now. */
function yearsAhead(): YearOn {
  const { chronicle } = useChronicleStore.getState();
  if (chronicle.status !== 'active' || !chronicle.charter) return () => null;
  const { gameDay, gameTime } = useGameSimulationStore.getState();
  const years = valleyYears();
  const shifts = Math.max(1, cropYearShifts(chronicle.charter, Math.floor(years)));
  const now = gameDay + gameTime / 24;
  return (day) => Math.max(0, years + ((day + 0.5 - now) * SHIFTS_A_DAY) / shifts);
}

let decided: { day: number; charter: unknown; kind: RareDay | null } | null = null;

export function rareDayNow(): RareDay | null {
  if (rareDayIsHeld()) return RARE_ROUND[Math.round(RARE_DAY.value) - 1] ?? null;
  if (isBenchmarkRuntime()) return null;
  const { gameDay } = useGameSimulationStore.getState();
  const { charter } = useChronicleStore.getState().chronicle;
  // Decided once a day: a year that turns at noon does not take the evening away.
  if (!decided || decided.day !== gameDay || decided.charter !== charter)
    decided = { day: gameDay, charter, kind: rareDayOn(gameDay, yearsAhead()) };
  return decided.kind;
}
