/**
 * What the place remembers of the player's time here (art entry B25), worked out
 * from what the save already holds. Nothing new is saved, and nothing here reads
 * or shows a person's score (D-008, D-100): the marks are of the mill's work.
 *
 * Pure: no store, no clock, no three. `millMemoryNow.ts` reads the stores.
 *
 * The lists a save keeps are short (12 reports, about 33 orders), so every mark
 * but the mended plates also follows from something that never rolls off: the
 * campaign's minutes, the programme count or a milestone. No mark is ever lost
 * by playing on.
 */

/** Campaign minutes in a full shift. The first one closes at 240: play starts at ten. */
const SHIFT_MINUTES = 480;
const DAY_MINUTES = 1440;
const FIRST_CLOSE = 240;
/** Shifts in one crop year of a full Chronicle, and so to one harvest home. */
const HARVEST_SHIFTS = 9;
/** The soonest a first programme is delivered: the tree's age when its orders are no longer kept. */
const SOONEST_PROGRAMME = 570;

/** The shape of the save this reads: a part of what the stores hold. */
export interface MillHistory {
  elapsedMinutes: number;
  programmeCount: number;
  orders: readonly { id: string; status: string; completedAtMinute: number | null }[];
  reports: readonly { grade: string | null; metrics: { dispatchedKg: number } }[];
  /** Milestones reached, by id. */
  milestones: ReadonlySet<string>;
  /** Machines that broke down and were mended, newest first. */
  mended: readonly string[];
  /** Crop years closed in the Chronicles played, if any. */
  seasonsKept: number;
}

/**
 * The photographs, in the order the mill earns them as a rule. Each has its own
 * nail on the wall, so a new one never moves those already hanging.
 */
export const PHOTOGRAPHS = [
  'first-load',
  'good-shift',
  'first-programme',
  'first-harvest',
  'mended',
  'a-week',
  'village',
  'a-month',
] as const;
export type Photograph = (typeof PHOTOGRAPHS)[number];

export interface MillMemory {
  photographs: readonly Photograph[];
  /** Days since the first programme was delivered, or null while it is not. */
  treeDays: number | null;
  /** Machine to how often it was mended, of the repairs the save still lists. */
  mended: ReadonlyMap<string, number>;
  /** Shifts the mill has worked: a stroke of chalk each. */
  shifts: number;
  /** Harvests brought home: an ear of wheat each. */
  harvests: number;
}

export const NOTHING_YET: MillMemory = {
  photographs: [],
  treeDays: null,
  mended: new Map(),
  shifts: 0,
  harvests: 0,
};

/** Accepted programmes carry their number in the id; the guided first one's orders do not. */
const isFirstProgramme = (id: string) => !/^programme-\d+-order-\d+$/.test(id);

/** The campaign minute the first programme was delivered, or null. */
function firstProgrammeAt({ orders, programmeCount, milestones }: MillHistory): number | null {
  const first = orders.filter((order) => isFirstProgramme(order.id));
  if (first.length > 0) {
    if (first.some(({ status }) => status !== 'fulfilled' && status !== 'cancelled')) return null;
    const done = first.flatMap((order) =>
      order.status === 'fulfilled' ? [order.completedAtMinute ?? SOONEST_PROGRAMME] : []
    );
    // Every order of it was called off: nothing was delivered, and nothing is planted.
    if (done.length === 0) return milestones.has('first-programme') ? SOONEST_PROGRAMME : null;
    return Math.max(...done);
  }
  return programmeCount > 0 || milestones.has('first-programme') ? SOONEST_PROGRAMME : null;
}

export function millMemory(history: MillHistory): MillMemory {
  const { milestones, orders, reports, programmeCount } = history;
  const elapsed = Number.isFinite(history.elapsedMinutes) ? Math.max(0, history.elapsedMinutes) : 0;
  const shifts = Math.floor((elapsed + SHIFT_MINUTES - FIRST_CLOSE) / SHIFT_MINUTES);
  const harvests = Math.max(Math.floor(shifts / HARVEST_SHIFTS), history.seasonsKept);
  const planted = firstProgrammeAt(history);
  const mended = new Map<string, number>();
  for (const id of history.mended) mended.set(id, (mended.get(id) ?? 0) + 1);

  const earned: Record<Photograph, boolean> = {
    'first-load':
      programmeCount > 0 ||
      milestones.has('first-on-time-delivery') ||
      orders.some(({ status }) => status === 'fulfilled'),
    // The grade is the report's; the photograph is of the hall, and names nobody.
    'good-shift':
      milestones.has('first-a-shift') ||
      programmeCount > 1 ||
      reports.some(({ grade, metrics }) => grade === 'A' && metrics.dispatchedKg > 0),
    'first-programme': planted !== null,
    'first-harvest': harvests > 0 || milestones.has('first-season'),
    mended:
      mended.size > 0 ||
      milestones.has('first-hold-resolved') ||
      milestones.has('maintenance-master'),
    'a-week': shifts >= 21,
    village: milestones.has('first-hand-delivery') || milestones.has('first-meadow-shift'),
    'a-month': shifts >= 90,
  };
  return {
    photographs: PHOTOGRAPHS.filter((kind) => earned[kind]),
    treeDays: planted === null ? null : Math.max(0, elapsed - planted) / DAY_MINUTES,
    mended,
    shifts,
    harvests,
  };
}

/**
 * A mill of a given age as its save would hold it, for a picture or a test: a
 * programme every day and a half, a repair every fourth day, nothing by hand.
 */
export function sampleHistory(days: number): MillHistory {
  const elapsedMinutes = Math.max(0, days) * DAY_MINUTES;
  const delivered = days >= 0.5;
  const programmeCount = Math.max(0, Math.floor(days / 1.5));
  const kept = programmeCount < 10;
  const machines = ['rm-102', 'packer-0', 'rm-104', 'packer-1', 'rm-101', 'packer-2'];
  return {
    elapsedMinutes,
    programmeCount,
    orders: kept
      ? [240, 400, 600].map((minute, i) => ({
          id: `order-00${i + 1}`,
          status: delivered ? 'fulfilled' : 'planned',
          completedAtMinute: delivered ? minute : null,
        }))
      : [],
    reports: delivered ? [{ grade: 'A', metrics: { dispatchedKg: 6000 } }] : [],
    milestones: new Set([
      ...(delivered ? ['first-on-time-delivery', 'first-programme', 'first-a-shift'] : []),
      ...(days >= 12 ? ['first-hand-delivery'] : []),
    ]),
    mended: Array.from(
      { length: Math.min(20, Math.floor(days / 4)) },
      (_, i) => machines[i % machines.length]
    ),
    seasonsKept: 0,
  };
}
