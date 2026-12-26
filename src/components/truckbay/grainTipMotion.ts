/**
 * THE GRAIN LORRY'S VISIT, AS A FUNCTION OF THE TRUCK'S OWN CLOCK (art entry D6).
 *
 * A rigid tipping lorry stands where the box trailer's tractor stood. It lifts
 * its body, its tailgate swings, wheat runs out into a floor grate, and it
 * leaves empty. All of it is drawn from the service step the truck controller
 * is on (`dockServiceMotion.ts` does the same for the door), and nothing here
 * feeds back: the times, the 15,000 kg and the edge it is booked on are the
 * controller's and the tick's, exactly as they were.
 *
 *   after the stop    body up 0.9-5.4   gate 1.6-3.4   grain runs 1.9-9.0
 *   transfer          at least 4 s from 5.2, so the body is empty before 9.2
 *   after it          gate 0-1.6 of the way shut with the body, body down 0-4.7
 *
 * The truck pulls out at 7 s. A lorry that waits longer in its transfer, for
 * the forklift to be out of the way, brings its empty body down while it waits.
 *
 * Lorry-local metres: origin at the truck's own point on the ground, nose +z.
 */
import { DOCK_ARRIVING_SECONDS, DOCK_LEAVING_SECONDS, motorRun } from './dockServiceMotion';
import { visualTerm } from '../../runtime/visualTerms';
import { SERVICE_DURATION, SERVICE_ORDER, type TruckControllerState } from './truckController';

/** The tipping body: its pivot on the chassis, and its box in the pivot's own frame. */
export const TIPPER = {
  pivotY: 1.15,
  pivotZ: -3.5,
  /** Radians the body stands at when it is right up. */
  tilt: (42 * Math.PI) / 180,
  halfWidth: 1.25,
  wall: 0.05,
  /** The floor's top, the tail and the headboard, in the pivot's frame. */
  floorY: 0.2,
  tailZ: -0.2,
  frontZ: 4.6,
  sideHeight: 1.6,
  /** Radians the tailgate swings past hanging straight down. */
  gateThrow: (24 * Math.PI) / 180,
} as const;

/** Mean depth of the wheat when full: 2.38 x 4.72 x 1.7 m of it is 15 t. */
export const FULL_DEPTH = 1.7;

/** From, to: seconds after the truck stops, and after its transfer ends. */
export const GRAIN_TIP = {
  arriving: { body: [0.9, 5.4], gate: [1.6, 3.4], pour: [1.9, 9.0] },
  waiting: { body: [10.8, 16.2], gate: [13.6, 16.4] },
  leaving: { body: [0.2, 4.7], gate: [2.6, 4.9] },
} as const;

export interface GrainTip {
  /** Radians the body is up. */
  tilt: number;
  /** 0 shut on the body, 1 swung right out. */
  gate: number;
  /** Wheat still aboard, 0..1. */
  fill: number;
  /** How hard it is running, 0..1. */
  pour: number;
  /** Seconds since it began to run: 0 before, and `LONG_AGO` on a lorry getting ready to go. */
  ran: number;
}
export const restGrainTip = (): GrainTip => ({ tilt: 0, gate: 0, fill: 1, pour: 0, ran: 0 });
export const LONG_AGO = 1000;

const LEAVING = SERVICE_ORDER.indexOf('door-closing');
const STARTS: readonly number[] = SERVICE_ORDER.map((_, i) =>
  SERVICE_ORDER.slice(i >= LEAVING ? LEAVING : 0, i).reduce(
    (sum, step) => sum + SERVICE_DURATION[step],
    0
  )
);
const span = (t: number, [from, to]: readonly [number, number]): number =>
  Math.max(0, Math.min(1, (t - from) / (to - from)));

/**
 * The run of grain: opens over the first tenth, holds, and dies away over the
 * last third. `gone` is its integral, so what is aboard is what has not run.
 */
const OPEN = 0.1;
const FADE = 0.64;
/** The whole run, in seconds of full flow for each second it lasts. */
const WHOLE = OPEN / 2 + (FADE - OPEN) + (1 - FADE) / 2;
function runAt(u: number): number {
  if (u <= 0 || u >= 1) return 0;
  if (u < OPEN) return u / OPEN;
  if (u < FADE) return 1;
  return (1 - u) / (1 - FADE);
}
export const POUR_SECONDS = GRAIN_TIP.arriving.pour[1] - GRAIN_TIP.arriving.pour[0];
/** How hard the wheat ran at the lip, 0..1, `ran` seconds after it began: what is in the air left then. */
export const pourAt = (ran: number): number => runAt(ran / POUR_SECONDS);
function goneAt(u: number): number {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  let area: number;
  if (u < OPEN) area = (u * u) / (2 * OPEN);
  else if (u < FADE) area = OPEN / 2 + (u - OPEN);
  else {
    const left = 1 - u;
    area = WHOLE - (left * left) / (2 * (1 - FADE));
  }
  return area / WHOLE;
}

/** The phases between the dock and the gate: the lorry is empty in them. */
const LEFT: ReadonlySet<TruckControllerState['phase']> = new Set([
  'pulling_out',
  'turning_out',
  'accelerating',
  'leaving',
] as const);

type TruckClock = Pick<
  TruckControllerState,
  'active' | 'phase' | 'phaseElapsed' | 'servicePhase' | 'serviceElapsed'
>;

const isLeaving = (truck: TruckClock): boolean =>
  truck.phase === 'preparing_to_leave' ||
  SERVICE_ORDER.indexOf(truck.servicePhase as (typeof SERVICE_ORDER)[number]) >= LEAVING;

/** Write the lorry's look at this moment of its visit into `out`. */
export function readGrainTip(truck: TruckClock, out: GrainTip): GrainTip {
  const docked = truck.active && (truck.phase === 'docked' || truck.phase === 'preparing_to_leave');
  const step = SERVICE_ORDER.indexOf(truck.servicePhase as (typeof SERVICE_ORDER)[number]);
  if (!docked || step < 0) {
    out.tilt = 0;
    out.gate = 0;
    out.pour = 0;
    out.ran = 0;
    // Full on the way in; empty once it has pulled away.
    out.fill = truck.active && LEFT.has(truck.phase) ? 0 : 1;
    return out;
  }
  if (isLeaving(truck)) {
    const t =
      truck.phase === 'preparing_to_leave'
        ? DOCK_LEAVING_SECONDS + truck.phaseElapsed
        : STARTS[step] + truck.serviceElapsed;
    out.tilt = TIPPER.tilt * (1 - motorRun(span(t, GRAIN_TIP.leaving.body)));
    out.gate = 1 - motorRun(span(t, GRAIN_TIP.leaving.gate));
    out.fill = 0;
    out.pour = 0;
    out.ran = LONG_AGO;
    return out;
  }
  const t = STARTS[step] + truck.serviceElapsed;
  const u = span(t, GRAIN_TIP.arriving.pour);
  const { arriving, waiting } = GRAIN_TIP;
  out.tilt = TIPPER.tilt * (motorRun(span(t, arriving.body)) - motorRun(span(t, waiting.body)));
  out.gate = motorRun(span(t, arriving.gate)) - motorRun(span(t, waiting.gate));
  out.fill = 1 - goneAt(u);
  out.pour = runAt(u);
  out.ran = Math.max(0, t - arriving.pour[0]);
  return out;
}
/** The latest the wheat can still be running, against the earliest the truck may leave its transfer. */
export const GRAIN_GONE_SECONDS = GRAIN_TIP.arriving.pour[1];
export const EARLIEST_LEAVING_SECONDS = DOCK_ARRIVING_SECONDS + SERVICE_DURATION.transfer;

// ---------------------------------------------------------------------------
// THE PIT AND WHAT CARRIES IT AWAY
// ---------------------------------------------------------------------------

export interface GrainIntakeNow extends GrainTip {
  /** Wheat standing in the pit and over the grate, 0..1. */
  pit: number;
  /** How fast the conveyor under the pit and the elevator's buckets run, 0..1. */
  belt: number;
  /** Metres the elevator's belt has travelled. Never runs backwards. */
  travel: number;
  /** Dust in the air over the grate, 0..1: comes with the wheat and hangs after it. */
  dust: number;
  /** Seconds of the plant's clock, for anything that moves on its own. */
  seconds: number;
}
/** Metres a second the elevator's belt runs at. */
export const ELEVATOR_BELT_SPEED = 2.4;
/** Seconds of full running that fill the pit, and that empty it. */
const PIT_FILL_SECONDS = 4.2;
const PIT_DRAIN_SECONDS = 17;
/** Buckets start once this much stands in the pit, and stop when it has gone. */
const BELT_STARTS_AT = 0.12;

/**
 * The receiving side as it is drawn now. `TruckBay` writes it as it steps the
 * trucks; the lorry, the grate and the elevator read it.
 */
export const GRAIN_INTAKE_NOW: GrainIntakeNow = {
  ...restGrainTip(),
  pit: 0,
  belt: 0,
  travel: 0,
  dust: 0,
  seconds: 0,
};

/** Carries the pit and the belt on by `seconds` of the plant's clock. */
export function stepGrainIntake(now: GrainIntakeNow, seconds: number): void {
  if (!(seconds > 0)) return;
  // A long gap (another tab) settles in slices, so the pit cannot overshoot.
  let left = Math.min(seconds, 60);
  while (left > 1e-6) {
    const dt = Math.min(left, 0.25);
    left -= dt;
    const wanted = now.pit > (now.belt > 0 ? 0.002 : BELT_STARTS_AT) ? 1 : 0;
    now.belt += Math.max(-dt / 2.2, Math.min(dt / 1.6, wanted - now.belt));
    now.pit += (dt * now.pour) / PIT_FILL_SECONDS;
    now.pit -= (dt * now.belt) / PIT_DRAIN_SECONDS;
    now.pit = Math.max(0, Math.min(1, now.pit));
    now.travel += dt * now.belt * ELEVATOR_BELT_SPEED;
    now.dust += (now.pour - now.dust) * Math.min(1, dt / (now.pour > now.dust ? 0.9 : 2.2));
    now.seconds += dt;
  }
}

/**
 * A lorry standing `seconds` into its visit, for a picture taken at one chosen
 * moment: under 10, seconds since it stopped; from 10 on, 10 is the end of its
 * transfer. Read only where the visual term `receivingVisitAt` is set.
 */
export function visitAt(docked: TruckControllerState, seconds: number): TruckControllerState {
  const leaving = seconds >= 10;
  let left = leaving ? seconds - 10 : seconds;
  for (let i = leaving ? LEAVING : 0; i < SERVICE_ORDER.length; i += 1) {
    const phase = SERVICE_ORDER[i];
    if (left < SERVICE_DURATION[phase] || phase === 'transfer')
      return { ...docked, phase: 'docked', servicePhase: phase, serviceElapsed: left };
    left -= SERVICE_DURATION[phase];
  }
  return {
    ...docked,
    phase: 'preparing_to_leave',
    servicePhase: 'departure-ready',
    phaseElapsed: left,
  };
}

/** A development page's hold on the visit: 1 leaves it alone, any other number is a `visitAt` second. */
const HELD_AT = visualTerm('receivingVisitAt');
let held = 1;
/** The truck to draw: the real one, or the one a picture has asked for. */
export function shownVisit(truck: TruckControllerState, docked: () => TruckControllerState) {
  return HELD_AT.value === 1 ? truck : visitAt(docked(), HELD_AT.value);
}

/** The look now, after the one before it: a body that came down while it waited is not lifted again to leave. */
function readOn(now: GrainIntakeNow, truck: TruckClock): void {
  const { tilt, gate } = now;
  readGrainTip(truck, now);
  if (!isLeaving(truck)) return;
  now.tilt = Math.min(now.tilt, tilt);
  now.gate = Math.min(now.gate, gate);
}

/** Brings `now` to this moment. `seconds` is how far the plant's clock went since the last call. */
export function showGrainIntake(now: GrainIntakeNow, truck: TruckClock, seconds: number): void {
  if (HELD_AT.value !== 1) {
    if (held === HELD_AT.value) return;
    held = HELD_AT.value;
    // The pit as the whole visit up to here has left it.
    Object.assign(now, restGrainTip(), { pit: 0, belt: 0, travel: 0, dust: 0, seconds: 0 });
    for (let t = 0; t < held; t += 0.05) {
      readGrainTip(visitAt(truck as TruckControllerState, t), now);
      stepGrainIntake(now, 0.05);
    }
    readGrainTip(truck, now);
    return;
  }
  held = 1;
  readOn(now, truck);
  stepGrainIntake(now, seconds);
}
