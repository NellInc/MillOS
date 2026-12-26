import type { BreakdownType, WorkOrderPhase } from '../../stores/breakdownStore';

/**
 * WHAT A MACHINE IN TROUBLE SHOWS (B5).
 *
 * Read from what the plant already says of it: its status, the breakdown on
 * record and how far the repair has come. Nothing here writes to a store, so no
 * plant figure can follow from it.
 *
 * `troubleSigns` is the settled look of a state; `stepTrouble` carries one
 * machine towards it, so a cover swings out, a heap grows and smoke gathers.
 */
export type TroubleLamp = 'green' | 'amber' | 'red';
export type TroublePage = 'process' | 'warning' | 'fault' | 'repair' | 'ready' | 'stopped';
/** The front cover: in its place, loose on its bolts, hanging by one, or taken off for the repair. */
export type TroubleCover = 'shut' | 'loose' | 'hanging' | 'off';

export interface TroubleSigns {
  readonly lamp: TroubleLamp;
  /** The lit lens blinks: a fault nobody has put right yet. */
  readonly flash: boolean;
  readonly page: TroublePage;
  /** 0 to 1 each. */
  readonly shake: number;
  readonly smoke: number;
  readonly dust: number;
  readonly spill: number;
  readonly cover: TroubleCover;
}

const signs = (
  lamp: TroubleLamp,
  page: TroublePage,
  more: Partial<Omit<TroubleSigns, 'lamp' | 'page'>> = {}
): TroubleSigns =>
  Object.freeze({
    lamp,
    page,
    flash: false,
    shake: 0,
    smoke: 0,
    dust: 0,
    spill: 0,
    cover: 'shut' as TroubleCover,
    ...more,
  });

const RUNNING = signs('green', 'process');
const STOPPED = signs('amber', 'stopped');
/** Still turning, and not well: shaking, its cover loose, dust and meal getting out. */
const WARNING = signs('amber', 'warning', {
  flash: true,
  shake: 1,
  dust: 1,
  spill: 0.4,
  cover: 'loose',
});

/** Each failure in its own proportions. All of them smoke: that is what a far picture shows. */
const FAILED: Readonly<Record<BreakdownType, TroubleSigns>> = {
  overheating: signs('red', 'fault', { flash: true, smoke: 1, spill: 0.6, cover: 'hanging' }),
  mechanical: signs('red', 'fault', {
    flash: true,
    smoke: 0.9,
    dust: 0.6,
    spill: 1,
    cover: 'hanging',
  }),
  vibration_failure: signs('red', 'fault', {
    flash: true,
    smoke: 0.8,
    dust: 0.8,
    spill: 1,
    cover: 'hanging',
  }),
  electrical: signs('red', 'fault', { flash: true, smoke: 0.95, spill: 0.3, cover: 'hanging' }),
};
const REPAIRING = signs('red', 'repair', { spill: 0.35, cover: 'off' });
const CHECKING = signs('amber', 'repair', { spill: 0.12 });
const READY = signs('amber', 'ready');

/** The settled look of a machine, from the plant's own record of it. */
export function troubleSigns(
  status: string,
  breakdown?: BreakdownType | null,
  phase?: WorkOrderPhase | null
): TroubleSigns {
  if (status === 'critical') {
    if (phase === 'repairing') return REPAIRING;
    if (phase === 'verification') return CHECKING;
    if (phase === 'ready_to_restart' || phase === 'restart_requested') return READY;
    return FAILED[breakdown ?? 'mechanical'] ?? FAILED.mechanical;
  }
  if (status === 'warning') return WARNING;
  return status === 'running' ? RUNNING : STOPPED;
}

/** Whether a look puts anything on or round the machine, beyond its lamp and screen. */
export const troubleShows = (look: TroubleSigns): boolean =>
  look.cover !== 'shut' || look.spill > 0 || look.smoke > 0 || look.dust > 0 || look.shake > 0;

/** One machine on its way between looks. Mutated in place: this runs every frame. */
export interface TroubleRun {
  look: TroubleSigns;
  /** The smoke clock, s: it runs with the plant and holds with it. */
  time: number;
  smoke: number;
  dust: number;
  spill: number;
  /** When each began and ended on `time`, so a plume rises from its source and leaves it. */
  smokeFrom: number;
  smokeTo: number;
  dustFrom: number;
  dustTo: number;
  /** How far the cover has swung open on its last bolts, radians, and how fast it goes. */
  swing: number;
  swingSpeed: number;
  /** How far its free edge has dropped, 0 to 1. */
  lean: number;
  /** Casing travel from the trouble alone, m. */
  joltX: number;
  joltY: number;
  joltZ: number;
  /** Seconds since the machine failed; Infinity when it did so before anyone looked. */
  sinceFault: number;
}

/** Any time before the scene began: a plume that is already up when first seen. */
const LONG_AGO = -1e4;
/** Hanging: open past square, on the two bolts of its left edge. Loose: ajar, and rattling. */
export const COVER_HANG = 1.85;
const COVER_LOOSE = 0.3;
const COVER_STOP = 2.9;

const swingRest = (cover: TroubleCover) =>
  cover === 'hanging' ? COVER_HANG : cover === 'loose' ? COVER_LOOSE : 0;
const leanRest = (cover: TroubleCover) => (cover === 'hanging' ? 1 : cover === 'loose' ? 0.45 : 0);

/** Put a run straight into its settled look, as it would be found by someone walking in. */
export function settleTrouble(run: TroubleRun, look: TroubleSigns): void {
  run.look = look;
  run.smoke = look.smoke;
  run.dust = look.dust;
  run.spill = look.spill;
  run.smokeFrom = run.dustFrom = LONG_AGO;
  run.smokeTo = look.smoke > 0 ? Infinity : LONG_AGO;
  run.dustTo = look.dust > 0 ? Infinity : LONG_AGO;
  run.swing = swingRest(look.cover);
  run.swingSpeed = 0;
  run.lean = leanRest(look.cover);
  run.sinceFault = Infinity;
  run.joltX = run.joltY = run.joltZ = 0;
}

export function createTroubleRun(look: TroubleSigns = RUNNING): TroubleRun {
  const run = { time: 0 } as TroubleRun;
  settleTrouble(run, look);
  return run;
}

const towards = (from: number, to: number, step: number) =>
  from < to ? Math.min(to, from + step) : Math.max(to, from - step);

/** Casing travel at full shake: seen from the aisle, and still a machine on its bolts, m. */
export const SHAKE = { lift: 0.011, sway: 0.05 } as const;
/** The last shudder as a failed machine runs down, s. */
const RUN_DOWN = 1.6;

/**
 * One frame. `delta` is the seconds the plant's own clock allows (0 while it is
 * held). `still` is reduced motion: signs change, nothing shakes or swings.
 */
export function stepTrouble(
  run: TroubleRun,
  look: TroubleSigns,
  delta: number,
  seed: number,
  still = false
): void {
  if (run.look !== look) {
    if (look.lamp === 'red' && run.look.lamp !== 'red') {
      run.sinceFault = 0;
      run.swingSpeed += 1.5;
    }
    if (look.smoke > 0 && !(run.smokeTo > run.time)) run.smokeFrom = run.time;
    if (look.dust > 0 && !(run.dustTo > run.time)) run.dustFrom = run.time;
    run.smokeTo = look.smoke > 0 ? Infinity : Math.min(run.smokeTo, run.time);
    run.dustTo = look.dust > 0 ? Infinity : Math.min(run.dustTo, run.time);
    run.look = look;
  }
  if (!(delta > 0)) return;
  const dt = Math.min(delta, 0.25);
  run.time += dt;
  run.sinceFault += dt;
  // The thickness a plume was given stays with it as it thins out.
  if (look.smoke > 0) run.smoke = towards(run.smoke, look.smoke, dt / 2);
  if (look.dust > 0) run.dust = towards(run.dust, look.dust, dt / 1.5);
  run.spill = towards(run.spill, look.spill, look.spill > run.spill ? dt / 7 : dt / 14);
  run.lean = towards(run.lean, leanRest(look.cover), dt / 0.35);

  const t = run.time + seed * 40;
  // A failing machine shudders hard and runs down; a troubled one shakes in fits.
  const dying = run.sinceFault < 6 ? 1.5 * Math.exp(-run.sinceFault / RUN_DOWN) : 0;
  const fit = 0.45 + 0.55 * Math.max(0, Math.sin(t * 0.83)) ** 2;
  const shake = still ? 0 : Math.max(look.shake * fit, look.lamp === 'red' ? dying : 0);
  run.joltY =
    shake < 0.004 ? 0 : SHAKE.lift * shake * (Math.sin(t * 43) + 0.55 * Math.sin(t * 61 + 1.3));
  run.joltX = shake < 0.004 ? 0 : SHAKE.sway * shake * Math.sin(t * 13.1);
  run.joltZ = shake < 0.004 ? 0 : SHAKE.sway * shake * Math.sin(t * 11.3 + 0.9);

  const rest = swingRest(look.cover);
  if (still) {
    run.swing = rest;
    run.swingSpeed = 0;
    return;
  }
  // A light sheet of steel on worn bolts: it flies open, swings, and rattles with the casing.
  let left = dt;
  while (left > 0) {
    const h = Math.min(left, 1 / 90);
    left -= h;
    const pull = look.cover === 'hanging' ? 12 : 90;
    const drag = look.cover === 'hanging' ? 1.6 : 7;
    const knock = shake * 26 * Math.sin(t * 27 + h);
    run.swingSpeed += (pull * (rest - run.swing) - drag * run.swingSpeed + knock) * h;
    run.swing = Math.max(0, run.swing + run.swingSpeed * h);
    if (run.swing === 0) run.swingSpeed = Math.abs(run.swingSpeed) * 0.3;
    // Flat back against the casing is as far as it goes.
    if (run.swing > COVER_STOP) {
      run.swing = COVER_STOP;
      run.swingSpeed = -Math.abs(run.swingSpeed) * 0.3;
    }
  }
}

/** The blink of a lens, and of a fault on a screen: 1 lit, 0 dark. Under once a second. */
export function troubleBlink(time: number, seed: number): boolean {
  const t = time * 0.9 + seed;
  return t - Math.floor(t) < 0.58;
}

/** A steady number from 0 to 1 for a machine, so no two shake or smoke in step. */
export function troubleSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return ((h >>> 8) & 0xffff) / 0x10000;
}
