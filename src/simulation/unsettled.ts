/**
 * The unsettled mill (finding GW1): chosen once, when a charter is signed, it
 * leaves two things open that the settled mill fixes, so the partner can
 * honestly be unsure and is sometimes wrong.
 *
 * 1. The road. Shipping trucks are booked on the usual cadence, but the road
 *    has a pace for each shift: on a slow one the booked gap takes longer to
 *    pass, on a quick one less. Nobody at the mill knows it until somebody
 *    asks the haulier or reads the dock.
 * 2. Where a worn unit fails. Its wear is on the screen; the wear it fails at
 *    is drawn afresh after each service, inside a band that starts well past
 *    the warning and ends at the limit every unit in the settled mill has.
 *
 * Both are drawn from the charter's seed on streams of their own (rng.ts), by
 * the shift's index or the service's record, so a reload finds the same road.
 * Pure: the runtime (systems/unsettledRuntime.ts) reads the stores.
 */
import { chronicleChance } from '../chronicle/rng';

const finite = (value: number, fallback = 0) => (Number.isFinite(value) ? value : fallback);

// ---------------------------------------------------------------------------
// The road
// ---------------------------------------------------------------------------

export const ROAD_PACES = ['quick', 'ordinary', 'slow'] as const;
export type RoadPace = (typeof ROAD_PACES)[number];

export const isRoadPace = (value: unknown): value is RoadPace =>
  (ROAD_PACES as readonly unknown[]).includes(value);

/** Game minutes the road keeps one pace: a shift. */
export const ROAD_STRETCH_MINUTES = 480;
/** The minute of the day the first shift starts, so a stretch is a shift. */
const FIRST_SHIFT_MINUTE = 360;

/**
 * How long a booked gap between shipping trucks takes on each road, against the
 * booking. With the yard's own hour, trucks come about 66 minutes apart on a
 * quick road, 81 as booked and 124 on a slow one, just inside a rush order's 125.
 */
export const ROAD_GAP_FACTOR: Readonly<Record<RoadPace, number>> = {
  quick: 0.2,
  ordinary: 1,
  slow: 3.2,
};

/** How many shifts in a hundred have a quick road, and how many a slow one. */
export const ROAD_ODDS = { quick: 35, slow: 35 } as const;

/** Game minutes the haulier takes to ring back. */
export const HAULIER_ANSWER_MINUTES = 6;

/** The stretch a clock minute (day x 1440 + minute of the day) falls in. */
export const roadStretch = (clockMinute: number): number =>
  Math.floor((finite(clockMinute) - FIRST_SHIFT_MINUTE) / ROAD_STRETCH_MINUTES);

/** The clock minute a stretch ends and the next one's pace takes over. */
export const roadStretchEnds = (stretch: number): number =>
  (finite(stretch) + 1) * ROAD_STRETCH_MINUTES + FIRST_SHIFT_MINUTE;

/** The most shifts in a row a road can stay slow; the next one runs as booked. */
export const SLOW_AT_MOST = 3;

/** The road's pace in a stretch, from the charter's seed. */
export function roadPace(seed: number, stretch: number): RoadPace {
  const draw = (at: number) => chronicleChance(seed, 'unsettled-road', at) * 100;
  const slow = (at: number) => draw(at) >= 100 - ROAD_ODDS.slow;
  if (!slow(stretch)) return draw(stretch) < ROAD_ODDS.quick ? 'quick' : 'ordinary';
  // Every road clears: a long run of slow draws lets one shift in four through.
  let run = 1;
  while (slow(stretch - run)) run++;
  return run % (SLOW_AT_MOST + 1) === 0 ? 'ordinary' : 'slow';
}

/**
 * The road as the partner has it when it prices a card: this shift's pace if
 * somebody has found it out, until when that holds, and the next shift's if
 * that is known too. `supposed` prices the part nobody knows on one pace, for
 * a card's range; absent, it is taken as booked. In a settled mill a dock
 * carries no road at all.
 */
export interface DockRoad {
  pace: RoadPace | null;
  /** The campaign minute this shift's pace ends. */
  until: number;
  next?: RoadPace;
  /** The answer the partner marked before the road was found out, where that changed it. */
  was?: string;
  supposed?: RoadPace;
}

/** True while this shift's or the next one's pace is still to be found out. */
export const roadUnknown = (road: DockRoad | undefined): boolean =>
  !!road && (road.pace === null || road.next === undefined);

function paceAt(road: DockRoad, minute: number): RoadPace {
  const supposed = road.supposed ?? 'ordinary';
  if (minute < road.until - 1e-6) return road.pace ?? supposed;
  if (minute < road.until + ROAD_STRETCH_MINUTES - 1e-6) return road.next ?? supposed;
  return supposed;
}

/**
 * Game minutes `booked` takes on the road when it starts at `from`. The truck
 * is on the road for all of it but the last `yard` minutes, its own time in
 * the yard, and the pace changes under it at the end of a shift, as the tick's
 * countdown does.
 */
export function minutesOnRoad(
  road: DockRoad | undefined,
  from: number,
  booked: number,
  yard: number
): number {
  if (!road) return booked;
  let gap = booked - yard;
  if (!(gap > 0)) return booked;
  let at = from;
  // This shift, the next, and everything after.
  for (const end of [road.until, road.until + ROAD_STRETCH_MINUTES]) {
    if (at >= end - 1e-6) continue;
    const factor = ROAD_GAP_FACTOR[paceAt(road, at)];
    if (at + gap * factor <= end) return at + gap * factor + yard - from;
    gap -= (end - at) / factor;
    at = end;
  }
  return at + gap * ROAD_GAP_FACTOR[paceAt(road, at)] + yard - from;
}

/** A saved road, or undefined when it is not one. */
export function readRoad(value: unknown): DockRoad | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { pace, until, next, was } = value as Record<string, unknown>;
  if (typeof until !== 'number' || !Number.isFinite(until)) return undefined;
  if (pace !== null && !isRoadPace(pace)) return undefined;
  return {
    pace,
    until,
    ...(isRoadPace(next) ? { next } : {}),
    ...(typeof was === 'string' ? { was } : {}),
  };
}

// ---------------------------------------------------------------------------
// Where a worn unit fails
// ---------------------------------------------------------------------------

/** How far past its warning, of the way to its limit, a unit is safe in every draw. */
export const FAILURE_BAND_STARTS = 0.45;
/** Wear a unit always has left when it comes back from a service or a repair. */
const FRESH_MARGIN = 5;
/** The parts of the band a reading can tell apart. */
const READING_PARTS = 4;

export interface WearLimits {
  warningThreshold: number;
  breakdownThreshold: number;
}

/** Wear a unit may fail between, and what the partner takes it to be. */
export interface FailureOutlook {
  from: number;
  to: number;
  expected: number;
  /** A reading at the machine has narrowed it. */
  read: boolean;
}

/** The unit's last service or repair: what the draw is keyed by, and the wear it came back at. */
export interface LastService {
  key: string;
  wear: number;
}

const bandStart = (limits: WearLimits) =>
  limits.warningThreshold +
  FAILURE_BAND_STARTS * (limits.breakdownThreshold - limits.warningThreshold);

/** The band this service's draw comes from: a unit back from repair still worn keeps its margin. */
const freshBand = (limits: WearLimits, service: LastService) => {
  const to = limits.breakdownThreshold;
  return {
    from: Math.min(to, Math.max(bandStart(limits), finite(service.wear) + FRESH_MARGIN)),
    to,
  };
};

const failureDraw = (seed: number, machineId: string, service: LastService) =>
  chronicleChance(seed, `unsettled-wear:${machineId}:${service.key}`, 0);

/**
 * The wear this unit fails at after this service. Never at or below the
 * warning, so the warning always comes first, and never past the settled
 * mill's limit, where its output is already gone.
 */
export function failureWear(
  seed: number,
  machineId: string,
  limits: WearLimits,
  service: LastService
): number {
  const { from, to } = freshBand(limits, service);
  return Math.round((from + failureDraw(seed, machineId, service) * (to - from)) * 100) / 100;
}

/**
 * What the partner knows of it: the band, less what the unit has already worn
 * through, and after a reading the quarter of the band the draw is in.
 */
export function failureOutlook(
  seed: number,
  machineId: string,
  limits: WearLimits,
  service: LastService,
  wear: number,
  read: boolean
): FailureOutlook {
  const band = freshBand(limits, service);
  let { from, to } = band;
  // Worn past its draw before the charter was signed: it runs to its limit.
  if (read && wear >= failureWear(seed, machineId, limits, service))
    return { from: to, to, expected: to, read };
  if (read) {
    const part = Math.min(
      READING_PARTS - 1,
      Math.floor(failureDraw(seed, machineId, service) * READING_PARTS)
    );
    const width = (band.to - band.from) / READING_PARTS;
    from = band.from + part * width;
    to = from + width;
  }
  from = Math.min(to, Math.max(from, finite(wear)));
  return { from, to, expected: (from + to) / 2, read };
}

// ---------------------------------------------------------------------------
// What the mill has found out
// ---------------------------------------------------------------------------

/**
 * Saved with the chronicle, whose charter it belongs to: signing another
 * starts it blank. Absent until something is asked. Under 700 bytes at most.
 */
export interface UnsettledKnowledge {
  /** The last shift whose road is known (roadStretch). */
  roadTo?: number;
  /** The campaign minute the haulier rings back. */
  ringAt?: number;
  /** Units read at the machine, each with the service the reading belongs to. */
  read?: Record<string, string>;
}

/** Units whose reading is kept; the newest win. The mill has fourteen. */
export const MAX_READINGS = 16;

/** What a save knew, with anything unreadable dropped; undefined when nothing is left. */
export function readKnowledge(value: unknown): UnsettledKnowledge | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { roadTo, ringAt, read } = value as Record<string, unknown>;
  const kept: UnsettledKnowledge = {};
  if (Number.isInteger(roadTo)) kept.roadTo = roadTo as number;
  if (typeof ringAt === 'number' && Number.isFinite(ringAt)) kept.ringAt = ringAt;
  if (read && typeof read === 'object' && !Array.isArray(read)) {
    const readings = Object.entries(read).filter(
      (entry): entry is [string, string] =>
        typeof entry[1] === 'string' && entry[0].length <= 24 && entry[1].length <= 40
    );
    if (readings.length > 0) kept.read = Object.fromEntries(readings.slice(-MAX_READINGS));
  }
  return Object.keys(kept).length > 0 ? kept : undefined;
}
