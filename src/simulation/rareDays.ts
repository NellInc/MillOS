/**
 * RARE DAYS (art E18): which days of the valley are special, and what happens on them.
 *
 * A pure function of the game day, so the same saved game always has the same rare
 * days and nothing about them is saved. No rate, order or sum of money reads it, and
 * nothing in the interface tells of it. About one day in six is special: a harvest
 * supper in the square, a balloon at dawn, a fair, wild geese going south.
 *
 * The days run in windows. Each window has one kind, in turn, and takes the first of
 * its days whose weather and season suit; if none does, the next kind has a try.
 */
import { sampleValleySeason, type ValleySeason } from './valleySeason';
import { dayChance, dayKind, type DayKind } from './weatherCalendar';

export type RareDay = 'supper' | 'balloon' | 'fair' | 'geese';

/** The order they come in. The parish board promises the first. */
export const RARE_ROUND: readonly RareDay[] = ['supper', 'balloon', 'fair', 'geese'];
/** The first window opens on day 1; each is `days` long, and the next opens `every` days later. */
export const RARE_WINDOW = { first: 1, every: 6, days: 4 } as const;

const DRY: ReadonlySet<DayKind> = new Set(['fair', 'broken', 'greyMorning']);
const SKY: Readonly<Record<RareDay, ReadonlySet<DayKind>>> = {
  // Benches in the open want a dry day before them, and a dry evening.
  supper: DRY,
  // Nobody flies into cloud: the first hours have to be clear.
  balloon: new Set(['fair', 'broken', 'wetEvening']),
  fair: DRY,
  geese: new Set(['fair', 'broken', 'greyMorning', 'wetMorning']),
};

/** Years since the charter in the middle of a day, or null while the valley stays in late summer. */
export type YearOn = (day: number) => number | null;
const ALWAYS_LATE_SUMMER: YearOn = () => null;

/** The supper waits until the wheat is in; geese go over from autumn until the winter is out. */
function inSeason(kind: RareDay, season: ValleySeason | null): boolean {
  if (!season) return true;
  switch (kind) {
    case 'supper':
      return season.season === 'autumn' && season.wheat.state !== 'gold';
    case 'balloon':
      return season.season !== 'winter';
    case 'fair':
      return season.season === 'spring' || season.season === 'summer';
    case 'geese':
      return season.season === 'autumn' || season.season === 'winter';
  }
}

/** What is special about a day, if anything is. */
export function rareDayOn(day: number, yearOn: YearOn = ALWAYS_LATE_SUMMER): RareDay | null {
  if (!Number.isFinite(day)) return null;
  const { first, every, days } = RARE_WINDOW;
  const into = Math.floor(day) - first;
  if (into < 0 || into % every >= days) return null;
  const window = Math.floor(into / every);
  const opens = first + window * every;
  const from = Math.floor(dayChance(window, 181) * days);
  for (let turn = 0; turn < RARE_ROUND.length; turn++) {
    const kind = RARE_ROUND[(window + turn) % RARE_ROUND.length];
    for (let i = 0; i < days; i++) {
      const on = opens + ((from + i) % days);
      const year = yearOn(on);
      const season = year === null ? null : sampleValleySeason(year);
      if (!SKY[kind].has(dayKind(on)) || !inSeason(kind, season)) continue;
      return on === Math.floor(day) ? kind : null;
    }
  }
  return null;
}
