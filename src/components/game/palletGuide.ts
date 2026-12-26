import type { RealmPoint } from '../../constants/publicRealmLayout';
import { FORKLIFT_STATION_KIND } from '../../simulation/forkliftCargoStations';
import { FRONT_WALK, PALLET_WALKS } from '../../constants/hallWalks';
import type { Translator } from '../../i18n';
import type { palletMessages } from './PalletJob.messages';

/**
 * A followed forklift's job, for someone finding their way to it: its one line
 * and where it is now. Pure: no store, no clock.
 */
export type FollowedJob = {
  /** The bay the player chose, by its forklift, until a pickup settles it. */
  prediction?: string;
  forklift?: string;
  phase: 'waiting' | 'carrying' | 'delivered' | 'returned';
};

type Words = Translator<(typeof palletMessages)['en']>;

/** A followed job as somewhere to walk to. */
export type PalletGoal = 'pallet';

export const jobActive = (job: FollowedJob | undefined): boolean =>
  job?.phase === 'waiting' || job?.phase === 'carrying';

/** What the job is doing now, after its forklift, or the bay chosen for it. */
export function jobLine(job: FollowedJob, tags: Readonly<Record<string, string>>, t: Words) {
  const { forklift, prediction, phase } = job;
  const subject = forklift
    ? tags[forklift]
    : prediction && t(FORKLIFT_STATION_KIND[prediction].pickup);
  return subject ? `${subject} · ${t(phase)}` : t(phase);
}

export type JobPlace = { forklift: string; at: 'forklift' | 'pickup' | 'dropoff' };

/** A waiting forklift this near its pickup is at it, for someone walking there. */
export const PICKUP_NEAR_METRES = 8;

/**
 * Where the job is: the forklift while it is on its way to the pickup, then the
 * pickup, then the drop, and nowhere once the pallet is set down. From the cab
 * it is always the station the driver has to line up at.
 */
export function jobPlace(
  job: FollowedJob | undefined,
  /** Metres from the job's forklift to its pickup; undefined when not known. */
  toPickup: number | undefined,
  driving: boolean
): JobPlace | null {
  const forklift = job?.forklift ?? job?.prediction;
  if (!job || !forklift || !FORKLIFT_STATION_KIND[forklift]) return null;
  if (job.phase === 'carrying') return { forklift, at: 'dropoff' };
  if (job.phase !== 'waiting') return null;
  // A chosen bay has no forklift of its own until one picks up there.
  const coming = !driving && !!job.forklift && (toPickup ?? 0) > PICKUP_NEAR_METRES;
  return { forklift, at: coming ? 'forklift' : 'pickup' };
}

/** The place's own name: the forklift's tag, or the station's. */
export function placeName(place: JobPlace, tags: Readonly<Record<string, string>>, t: Words) {
  return place.at === 'forklift'
    ? tags[place.forklift]
    : t(FORKLIFT_STATION_KIND[place.forklift][place.at]);
}

// Beside the forklifts' runs, never on one: each stand is at least 4 m from the
// lane that serves it (palletGuide.test.ts measures them against the lanes, and
// walks every path here both ways with the foot and wheel solvers).
const STANDS: Readonly<Record<string, Readonly<Record<'pickup' | 'dropoff', RealmPoint>>>> = {
  'forklift-1': { pickup: PALLET_WALKS.collection, dropoff: FRONT_WALK.dock },
  'forklift-2': { pickup: [4.5, -42], dropoff: PALLET_WALKS.packingStore },
};
export const stationStand = (id: string, at: 'pickup' | 'dropoff'): RealmPoint => STANDS[id][at];

/** Paths the walk's own runs do not have: to the stands, and along the lanes. */
export const PALLET_PATHS = PALLET_WALKS.paths;

/** Where someone may stand to meet a forklift on the move: indoors, off its lane. */
const WATCHING = PALLET_WALKS.watching;

/** Half a metre: finer than anyone reads, so a rolling forklift asks for few new routes. */
const STEP = 0.5;
const snap = (value: number) => Math.round(value / STEP) * STEP;
const clamp = (value: number, a: number, b: number) =>
  Math.max(Math.min(a, b), Math.min(Math.max(a, b), value));

/** The nearest of those places to the forklift, on a half-metre step along its path. */
export function meetingPoint(x: number, z: number): RealmPoint {
  let best: RealmPoint = WATCHING[0][0];
  let least = Infinity;
  for (const [a, b] of WATCHING) {
    // Every one runs along an axis, so the nearest point is a clamp.
    const at: RealmPoint =
      a[0] === b[0] ? [a[0], clamp(snap(z), a[1], b[1])] : [clamp(snap(x), a[0], b[0]), a[1]];
    const distance = Math.hypot(at[0] - x, at[1] - z);
    if (distance < least) {
      least = distance;
      best = at;
    }
  }
  return best;
}

/** How far a place is from the cab, and which way: 0 ahead, positive to the right. */
export function fromCab(
  cab: { readonly x: number; readonly z: number; readonly dirX: number; readonly dirZ: number },
  to: RealmPoint
): { metres: number; turn: number } {
  const x = to[0] - cab.x;
  const z = to[1] - cab.z;
  const turn = Math.atan2(cab.dirX * z - cab.dirZ * x, cab.dirX * x + cab.dirZ * z);
  return { metres: Math.hypot(x, z), turn };
}
