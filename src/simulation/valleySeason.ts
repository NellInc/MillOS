/**
 * The valley's year (E7, E17): where the mill's crop year stands in the round of
 * the seasons, and what the wheat looks like there.
 *
 * One crop year of the Chronicle is one year of the valley, so every crop year
 * opens on a new harvest. Position 0 is the first of August and the year runs
 * round to 1. A mill without a charter stays at position 0 for good: late
 * summer, with the wheat gold. So does one whose Chronicle has ended.
 *
 * Pure: no store and no clock of its own. `runtime/valleyYear.ts` reads the
 * stores and hands out the season of the moment.
 */
import { cropYearAt, cropYearShifts, cropYearStart } from '../chronicle/schedule';
import type { Charter } from '../chronicle/types';

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export type WheatState = 'gold' | 'stubble' | 'ploughed' | 'green' | 'turning';

export interface ValleySeason {
  /** Whole years since the charter; 0 without one. */
  year: number;
  /** 0 to 1 round the year, from 1 August to 1 August. */
  position: number;
  season: Season;
  /** 0 to 1 through that season. */
  within: number;
  wheat: {
    state: WheatState;
    /** 0 to 1 through that state. */
    within: number;
    /** Height of the standing crop as a share of the ripe crop. 0 when none stands. */
    height: number;
    /** 0 a green crop, 1 a ripe one. */
    ripeness: number;
    /** 0 leaf only, 1 every ear out. */
    ears: number;
  };
}

const month = 1 / 12;

/** Where each season starts: 1 September, December, March and June. */
export const SEASON_STARTS = {
  autumn: month,
  winter: 4 * month,
  spring: 7 * month,
  summer: 10 * month,
} as const;

/**
 * Where each state of the wheat starts. The gold starts late in one year and
 * runs into the next, so a charter is signed into the harvest that a new game
 * opens on, and every crop year turns in the middle of one.
 */
export const WHEAT_STARTS = {
  stubble: 0.1,
  ploughed: 0.23,
  green: 0.33,
  turning: 0.86,
  gold: 0.93,
} as const;

/** A new game: the first of August. */
export const LATE_SUMMER = 0;

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const ease = (n: number, from: number, to: number) => {
  const t = clamp((n - from) / (to - from));
  return t * t * (3 - 2 * t);
};

/** What the calendar needs to know about the Chronicle. */
export interface ChronicleClock {
  status: 'unsigned' | 'active' | 'ended';
  charter: Pick<Charter, 'length'> | null;
  /** Shifts closed since the charter. */
  shift: number;
}

/**
 * Years since the charter, whole and part. `progress` is how far the open shift
 * has run, 0 to 1. It never passes the next shift's start, so the year cannot
 * run on and then step back when the shift closes late.
 */
export function valleyYearsAt(chronicle: ChronicleClock, progress = 0): number {
  if (chronicle.status !== 'active' || !chronicle.charter) return LATE_SUMMER;
  const shift = Number.isFinite(chronicle.shift) ? Math.max(0, chronicle.shift) : 0;
  const year = cropYearAt(chronicle.charter, shift);
  const done = shift - cropYearStart(chronicle.charter, year);
  const part = Number.isFinite(progress) ? clamp(progress) : 0;
  return year + Math.min(0.9999, (done + part) / cropYearShifts(chronicle.charter, year));
}

/** An empty season to fill again and again, for a frame loop. */
export function createValleySeason(): ValleySeason {
  return {
    year: 0,
    position: 0,
    season: 'summer',
    within: 0,
    wheat: { state: 'gold', within: 0, height: 1, ripeness: 1, ears: 1 },
  };
}

function seasonAt(p: number, out: ValleySeason) {
  const { autumn, winter, spring, summer } = SEASON_STARTS;
  const from =
    p >= summer ? summer : p >= spring ? spring : p >= winter ? winter : p >= autumn ? autumn : -1;
  out.season =
    from === autumn ? 'autumn' : from === winter ? 'winter' : from === spring ? 'spring' : 'summer';
  // Summer runs over the turn of the year; July ends where August begins.
  out.within = clamp((from < 0 ? p + 1 - summer : p - from) / (3 * month));
}

function wheatAt(p: number, wheat: ValleySeason['wheat']) {
  const { stubble, ploughed, green, turning, gold } = WHEAT_STARTS;
  if (p < stubble || p >= gold) {
    wheat.state = 'gold';
    wheat.within = (p >= gold ? p - gold : p + 1 - gold) / (stubble + 1 - gold);
  } else if (p < ploughed) {
    wheat.state = 'stubble';
    wheat.within = (p - stubble) / (ploughed - stubble);
  } else if (p < green) {
    wheat.state = 'ploughed';
    wheat.within = (p - ploughed) / (green - ploughed);
  } else if (p < turning) {
    wheat.state = 'green';
    wheat.within = (p - green) / (turning - green);
  } else {
    wheat.state = 'turning';
    wheat.within = (p - turning) / (gold - turning);
  }
  const standing = wheat.state !== 'stubble' && wheat.state !== 'ploughed';
  // Autumn-sown wheat: it comes up in weeks, sits at a hand's height through the
  // winter, shoots up from April and is in ear by the middle of June.
  const { spring } = SEASON_STARTS;
  wheat.height =
    !standing || wheat.state === 'gold'
      ? Number(standing)
      : 0.025 + 0.105 * ease(p, green, green + 0.09) + 0.87 * ease(p, spring + 0.05, turning);
  wheat.ripeness =
    wheat.state === 'gold' ? 1 : wheat.state === 'turning' ? ease(p, turning, gold) : 0;
  wheat.ears = !standing || wheat.state === 'gold' ? Number(standing) : ease(p, 0.785, turning);
}

/** The season and the wheat at a number of years since the charter. */
export function sampleValleySeason(years: number, out = createValleySeason()): ValleySeason {
  const safe = Number.isFinite(years) ? Math.max(0, years) : LATE_SUMMER;
  out.year = Math.floor(safe);
  out.position = safe - out.year;
  seasonAt(out.position, out);
  wheatAt(out.position, out.wheat);
  return out;
}

/** Whether a combine is at work in the fields: only in ripe wheat. */
export function harvestIsOn(years: number): boolean {
  const p = years - Math.floor(years);
  return p < WHEAT_STARTS.stubble || p >= WHEAT_STARTS.gold;
}
