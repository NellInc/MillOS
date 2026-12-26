/**
 * WHAT THE DOCK'S MOVING PARTS SHOW, AS A FUNCTION OF THE TRUCK'S OWN CLOCK.
 *
 * The truck controller (`truckController.ts`) runs a docked truck through its
 * service steps on the plant's clock, and those times decide when a load may
 * move. Nothing here feeds back into it. The rolling door, the dock plate and
 * the trailer's doors are drawn from the step the truck is on and how long it
 * has been on it, so pause, pace and a held frame need no care of their own
 * (D-122).
 *
 * The controller gives its door 1.5 s and its plate 1.2 s, one after the
 * other. A door of seven panels cannot be believed in that time, so each part
 * is spread over the whole wait:
 *
 *   arriving   trailer doors 0.1-1.5   rolling door 0.8-3.7   plate 2.5-5.2
 *   leaving    plate 0-2.4   trailer doors 2.4-3.9   rolling door 1.5-5.4
 *
 * The rolling door is clear of the opening before the controller first calls
 * the doors open (3.73 s) and starts down only after it calls them shut (1.47 s
 * into the leaving). The truck pulls out at 7 s, with everything put away.
 */
import { SERVICE_DURATION, SERVICE_ORDER, type TruckControllerState } from './truckController';

export type DockId = 'shipping' | 'receiving';

const until = (phase: (typeof SERVICE_ORDER)[number], from = 0): number =>
  SERVICE_ORDER.slice(from, SERVICE_ORDER.indexOf(phase)).reduce(
    (sum, step) => sum + SERVICE_DURATION[step],
    0
  );
const LEAVING = SERVICE_ORDER.indexOf('door-closing');
const STARTS = Object.fromEntries(
  SERVICE_ORDER.map((phase, i) => [phase, i >= LEAVING ? until(phase, LEAVING) : until(phase)])
) as Record<(typeof SERVICE_ORDER)[number], number>;

/** Seconds from the truck's stop to the start of the transfer (5.2). */
export const DOCK_ARRIVING_SECONDS = until('transfer');
/** Seconds from the end of the transfer to the truck being ready to go (5). */
export const DOCK_LEAVING_SECONDS =
  until('departure-ready', LEAVING) + SERVICE_DURATION['departure-ready'];

/** From, to: seconds after the truck stops, and after its transfer ends. */
export const DOCK_MOTION = {
  arriving: { trailerDoors: [0.1, 1.5], shutter: [0.8, 3.7], plate: [2.5, 5.2] },
  leaving: { trailerDoors: [2.4, 3.9], shutter: [1.5, 5.4], plate: [0, 2.4] },
} as const;

/** The dock plate: how far its tip stands over (+) or under (-) the trailer's floor, metres. */
export const DOCK_PLATE_TIP = { stowed: -0.11, raised: 0.5, touch: 0.014 } as const;

/**
 * How far the trailer's doors are asked to open, in the trailer's own measure
 * (1 is 1.32 rad). Square to the trailer, they stand clear of the rising plate;
 * at 1 their feet leaned 0.2 m in over it.
 */
export const TRAILER_DOORS_WIDE = Math.PI / 2 / 1.32;

export interface DockMotion {
  /** 0 shut, 1 clear of the opening. */
  shutter: number;
  /** 0 shut, `TRAILER_DOORS_WIDE` square to the trailer. */
  trailerDoors: number;
  /** Metres of the plate's tip from its working height. */
  plateTip: number;
  /** 0 hanging, 1 lying out on the trailer's floor. */
  lip: number;
}

export const restDockMotion = (): DockMotion => ({
  shutter: 0,
  trailerDoors: 0,
  plateTip: DOCK_PLATE_TIP.stowed,
  lip: 0,
});

const span = (t: number, from: number, to: number): number =>
  Math.max(0, Math.min(1, (t - from) / (to - from)));

/** A motor's run: speeds up over the first 15%, holds its speed, slows over the last 15%. */
export function motorRun(t: number): number {
  const k = 0.15;
  const u = span(t, 0, 1);
  const top = 1 / (1 - k);
  if (u < k) return (top * u * u) / (2 * k);
  if (u > 1 - k) return 1 - (top * (1 - u) * (1 - u)) / (2 * k);
  return top * (u - k / 2);
}

const smooth = (t: number): number => t * t * (3 - 2 * t);
/** Let down on a closing valve: still moving when it touches. */
const comeDown = (t: number): number => t * t * (1.6 - 0.6 * t);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** The plate coming out: up, the lip swings out, down on the trailer, a small touch. */
function plateOut(u: number, out: DockMotion): void {
  const { stowed, raised, touch } = DOCK_PLATE_TIP;
  if (u < 0.42) out.plateTip = mix(stowed, raised, smooth(span(u, 0, 0.42)));
  else if (u < 0.9) out.plateTip = raised * (1 - comeDown(span(u, 0.6, 0.9)));
  else out.plateTip = touch * Math.sin(Math.PI * span(u, 0.9, 1)) * (1 - span(u, 0.9, 1));
  out.lip = smooth(span(u, 0.34, 0.62));
}

/** The plate going home: up off the trailer, the lip drops and swings, down to rest. */
function plateHome(u: number, out: DockMotion): void {
  const { stowed, raised } = DOCK_PLATE_TIP;
  out.plateTip =
    u < 0.5 ? raised * smooth(span(u, 0, 0.34)) : mix(raised, stowed, smooth(span(u, 0.5, 1)));
  const fall = span(u, 0.28, 0.46);
  const swing = span(u, 0.46, 0.8);
  out.lip = u < 0.46 ? 1 - fall * fall : 0.09 * Math.sin(Math.PI * 2 * swing) * (1 - swing);
}

/** Write the dock's look at this moment of the truck's visit into `out`. */
export function readDockMotion(
  truck: Pick<
    TruckControllerState,
    'active' | 'phase' | 'phaseElapsed' | 'servicePhase' | 'serviceElapsed'
  >,
  out: DockMotion
): DockMotion {
  const docked = truck.active && (truck.phase === 'docked' || truck.phase === 'preparing_to_leave');
  const step = SERVICE_ORDER.indexOf(truck.servicePhase);
  if (!docked || step < 0) {
    out.shutter = 0;
    out.trailerDoors = 0;
    out.plateTip = DOCK_PLATE_TIP.stowed;
    out.lip = 0;
    return out;
  }
  const leaving = truck.phase === 'preparing_to_leave' || step >= LEAVING;
  const plan = leaving ? DOCK_MOTION.leaving : DOCK_MOTION.arriving;
  const t =
    truck.phase === 'preparing_to_leave'
      ? DOCK_LEAVING_SECONDS + truck.phaseElapsed
      : STARTS[truck.servicePhase as (typeof SERVICE_ORDER)[number]] + truck.serviceElapsed;
  const run = (part: readonly [number, number]) => motorRun(span(t, part[0], part[1]));
  out.shutter = leaving ? 1 - run(plan.shutter) : run(plan.shutter);
  out.trailerDoors =
    TRAILER_DOORS_WIDE * (leaving ? 1 - run(plan.trailerDoors) : run(plan.trailerDoors));
  const plate = span(t, plan.plate[0], plan.plate[1]);
  if (leaving) plateHome(plate, out);
  else plateOut(plate, out);
  return out;
}

/** What each dock shows now. TruckBay writes it as it steps the trucks; the parts read it. */
export const DOCK_NOW: Readonly<Record<DockId, DockMotion>> = {
  shipping: restDockMotion(),
  receiving: restDockMotion(),
};
