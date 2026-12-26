/**
 * THE BUCKET ELEVATOR'S RUN (art entry B12): how far its belt has gone and which
 * buckets hold wheat, worked out from the pit under the receiving grate.
 *
 * It only shows. The pit (`GRAIN_INTAKE_NOW`) is written by the truck's own
 * clock and read here, and nothing goes back: no stock, no rate, no time.
 *
 * The belt starts with the conveyor under the pit. The wheat has the covered
 * trough to come along first, so a few empty buckets go up ahead of it; and the
 * belt runs on after the pit is empty until the last full bucket is over the top.
 *
 * Metres up are the elevator's own: 0 at the yard.
 */

/** What the elevator needs to know of the intake. */
export interface IntakeRun {
  /** Wheat standing in the pit, 0..1. */
  readonly pit: number;
  /** How fast the conveyor under the pit runs, 0..1. */
  readonly belt: number;
  /** Seconds of the plant's clock, counted by the intake. */
  readonly seconds: number;
}

export const BUCKETS = {
  /** Metres from one bucket to the next, and what the belt does in a second. */
  pitch: 1,
  speed: 2.4,
  /** The lowest bucket of a strand, inside the boot; and how many reach the head house. */
  firstY: 2.35,
  count: 42,
} as const;

/** Seconds the wheat is on its way from the grate to the elevator's foot. */
export const TROUGH_SECONDS = 5;
/** Belt metres from the boot to the head pulley: after that a bucket is empty. */
export const LIFT_METRES = BUCKETS.count * BUCKETS.pitch;

export interface ElevatorRun {
  /** How fast the belt runs, 0..1. */
  run: number;
  /** Metres it has gone. Never backwards. */
  travel: number;
  /** Belt metres that carry wheat: from the first full bucket to the last. */
  wheatFrom: number;
  wheatTo: number;
  /** Seconds the pit has been feeding, and seconds since it last did. */
  fed: number;
  dry: number;
  /** The intake's clock at the last step. */
  seconds: number;
}

export const restElevator = (): ElevatorRun => ({
  run: 0,
  travel: 0,
  wheatFrom: 0,
  wheatTo: 0,
  fed: 0,
  dry: TROUGH_SECONDS + 1,
  seconds: 0,
});

/** The elevator as it is drawn now. One stands in the yard. */
export const ELEVATOR_NOW: ElevatorRun = restElevator();

/** Whether a full bucket is still on its way up. */
const carries = (now: ElevatorRun): boolean =>
  now.wheatTo > now.wheatFrom && now.travel - now.wheatTo < LIFT_METRES;

function slice(now: ElevatorRun, intake: IntakeRun, dt: number): void {
  const feeding = intake.belt > 0.4 && intake.pit > 0.002;
  if (feeding) {
    if (now.dry > TROUGH_SECONDS) now.fed = 0;
    now.fed += dt;
    now.dry = 0;
  } else now.dry += dt;
  const wanted =
    intake.belt > 0 || (now.fed > 0 && now.dry < TROUGH_SECONDS) || carries(now) ? 1 : 0;
  // A geared motor and a long belt: a slow start, and a longer run down.
  now.run += Math.max(-dt / 2.8, Math.min(dt / 1.8, wanted - now.run));
  const went = dt * now.run * BUCKETS.speed;
  const before = now.travel;
  now.travel += went;
  const arrives = now.fed > TROUGH_SECONDS && now.dry < TROUGH_SECONDS;
  if (arrives && went > 0) {
    if (!carries(now)) now.wheatFrom = before;
    now.wheatTo = now.travel;
  }
}

/** Brings the elevator to the intake's moment. A clock that went back starts it afresh. */
export function stepElevator(now: ElevatorRun, intake: IntakeRun): void {
  let left = intake.seconds - now.seconds;
  if (left < 0) {
    Object.assign(now, restElevator());
    left = intake.seconds;
  }
  now.seconds = intake.seconds;
  left = Math.min(left, 90);
  while (left > 1e-6) {
    const dt = Math.min(left, 0.1);
    left -= dt;
    slice(now, intake, dt);
  }
}

/** How far each strand stands on from its rest place: 0 up to one pitch. */
export const strandShift = (travel: number): number => travel % BUCKETS.pitch;

/** The run of full buckets on the way up: its lowest slot, and how many there are. */
export function fullBuckets(now: ElevatorRun, out: { first: number; count: number }): void {
  const turns = Math.floor(now.travel / BUCKETS.pitch);
  // The bucket in slot k passed the boot when the belt had gone (turns - k) pitches.
  const last = Math.min(BUCKETS.count - 1, turns - Math.ceil(now.wheatFrom / BUCKETS.pitch));
  const first = Math.max(0, turns - Math.floor(now.wheatTo / BUCKETS.pitch));
  out.first = first;
  out.count = now.wheatTo > now.wheatFrom ? Math.max(0, last - first + 1) : 0;
}
