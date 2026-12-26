/**
 * The yard gates' two arms, each on its own (art entry D4).
 *
 * The boom used to go up when a lorry was within 48 m and stay up as long as one
 * was at the dock, so it was hardly ever seen down. Now each arm answers for its
 * own lane: it lifts for a vehicle that is coming to it, stays up while any of
 * that vehicle is under it, and comes down behind its tail.
 *
 * A lorry that stops at the arm (`lorryVisitPlan.ts`) waits before it: the arm
 * lifts after the driver has shown his papers.
 *
 * Works in the shipping gate's frame; the receiving gate is that turned half a
 * revolution about the site origin.
 */
import { positionRegistry } from '../../utils/positionRegistry';
import { LORRY_NOW } from '../truckbay/lorryNow';

type Dock = 'shipping' | 'receiving';

export const GATE_ARMS = {
  /** Where each arm lies across its lane, and the road's middle. */
  inZ: 113,
  outZ: 107,
  middleX: 20,
  /** A vehicle's nose this near lifts the arm: about three seconds at yard speed. */
  approach: 24,
  /** And its tail this far past lets it down. */
  clear: 1.2,
  /** Seconds a lorry stands at the arm before it lifts. */
  papers: 2.2,
  /** Seconds, about, for an arm to swing. */
  swing: 1.5,
} as const;

export interface GateLift {
  in: boolean;
  out: boolean;
}

/** Whether a vehicle whose nose and tail are at these z wants an arm up. */
export function armWanted(
  lane: 'in' | 'out',
  nose: number,
  tail: number,
  approach: number = GATE_ARMS.approach
): boolean {
  const { inZ, outZ, clear } = GATE_ARMS;
  // Coming in, z falls; going out it rises. Measure both along the way it goes.
  const toArm = lane === 'in' ? nose - inZ : outZ - nose;
  const past = lane === 'in' ? inZ - tail : tail - outZ;
  return toArm < approach && past < clear;
}

/** Nose, and tail behind the trailer's registered middle, of the mill's lorries. */
const NOSE = 5.05;
const TAIL = 6.05;
/** Half a short vehicle: the bulk tanker that shares the front gate (D19). */
const SHORT = 5;

export function gateLift(
  dock: Dock,
  other: { x: number; z: number } | undefined,
  out: GateLift
): GateLift {
  const { middleX, papers } = GATE_ARMS;
  const turn = dock === 'shipping' ? 1 : -1;
  out.in = out.out = false;
  const cab = positionRegistry.get(`${dock}-truck-cab`);
  const trailer = positionRegistry.get(`${dock}-truck-trailer`);
  if (cab && trailer) {
    const lane = turn * cab.x > middleX ? 'in' : 'out';
    const facing = turn * (cab.dirZ ?? 0);
    const nose = turn * cab.z + facing * NOSE;
    const tail = turn * (trailer.z - (trailer.dirZ ?? 0) * TAIL);
    // Coming in it is on the straight; going out it may still be in its last bend.
    if (lane === 'in' ? facing < -0.9 : facing > 0.4 && turn * cab.x > middleX - 13) {
      const { beat, since } = LORRY_NOW[dock];
      const stops = beat === 'road' || beat === 'braking' || (beat === 'at-arm' && since < papers);
      out[lane] = !stops && armWanted(lane, nose, tail);
    }
  }
  if (other) {
    const x = turn * other.x;
    const z = turn * other.z;
    if (Math.abs(x - middleX) < 7) {
      const lane = x > middleX ? 'in' : 'out';
      const way = lane === 'in' ? -1 : 1;
      if (armWanted(lane, z + way * SHORT, z - way * SHORT, 14)) out[lane] = true;
    }
  }
  return out;
}

export interface GateArmsNow {
  /** 0 down to 1 up, for the arm on the way in and the one on the way out. */
  in: number;
  out: number;
  readonly lift: GateLift;
}

const eased = (t: number) => t * t * (3 - 2 * t);

/** One gate's arms, moved on by a frame. The first call finds them where they belong. */
export function createGateArms(
  dock: Dock,
  also?: () => { x: number; z: number } | undefined
): (delta: number) => { in: number; out: number; lift: GateLift } {
  const now: GateArmsNow = { in: Number.NaN, out: Number.NaN, lift: { in: false, out: false } };
  const shown = { in: 0, out: 0, lift: now.lift };
  return (delta) => {
    gateLift(dock, also?.(), now.lift);
    const step = Math.min(0.1, Math.max(0, delta)) / GATE_ARMS.swing;
    for (const lane of ['in', 'out'] as const) {
      const to = now.lift[lane] ? 1 : 0;
      const at = Number.isNaN(now[lane]) ? to : now[lane];
      now[lane] = at + Math.max(-step, Math.min(step, to - at));
      shown[lane] = eased(now[lane]);
    }
    return shown;
  };
}
