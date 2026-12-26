/**
 * How long the valley road stays free of the mill's lorry and the coach, for
 * the small traffic that gives way to them (`valleyTraffic.ts`, art entry D7).
 * It only reads: neither is ever asked to wait.
 *
 * The lorry's times are the shortest its own controller takes from the start of
 * a phase, measured and held by `valleyTraffic.test.ts`. The coach is read off
 * its timetable, and off what it is really doing, since it waits for lorries.
 */
import type { TruckPhase } from '../../components/truckbay/useTruckPhysics';
import { sampleCommunityBus, STANDARD_HOURS_PER_REAL_SECOND } from '../communityLife';
import type { BusRoadUse } from './southRoadTraffic';
import type { RoadOutlook } from './valleyTraffic';

/** Seconds from any moment of a phase until the lorry's nose is at the junction, and at the tunnel. */
export const LORRY_UP: Readonly<Partial<Record<TruckPhase, readonly [number, number]>>> = {
  docked: [18, 25],
  preparing_to_leave: [16, 23],
  pulling_out: [9, 16],
  turning_out: [0, 0],
  accelerating: [0, 0],
  leaving: [0, 0],
};
/** From the coach shutting its doors at the stop to the junction, and to the tunnel. */
export const COACH_UP = [24, 36] as const;
/** South of here a southbound lorry or coach is past the junction. */
const PAST_JUNCTION_Z = 120;

export interface BigRoadNow {
  /** Undefined when no lorry is out. */
  lorryPhase: TruckPhase | undefined;
  lorryZ: number;
  /** It is docked and its load is not ready: it may stand there for hours. */
  lorryWaits?: boolean;
  /** Standard seconds until the next one may come out of the tunnel; 0 once it is ready to. */
  lorryIn: number;
  coach: BusRoadUse;
  coachZ: number;
  /** The timetable's hour. */
  hour: number;
}

const HORIZON = 36;
export function readBigRoad(now: BigRoadNow, out: RoadOutlook): RoadOutlook {
  out.down = out.upJunction = out.upTunnel = Infinity;
  const { lorryPhase, coach } = now;
  if (!lorryPhase) out.down = Math.max(0, now.lorryIn);
  else if ((lorryPhase === 'entering' || lorryPhase === 'slowing') && now.lorryZ > PAST_JUNCTION_Z)
    out.down = 0;
  const up = lorryPhase && LORRY_UP[lorryPhase];
  if (up) [out.upJunction, out.upTunnel] = up;
  // Not on its way yet: whoever is slow up to the tunnel need not wait for it to have been and gone.
  if (now.lorryWaits && lorryPhase === 'docked') out.upTunnel = Infinity;

  if (coach === 'southbound' && now.coachZ > PAST_JUNCTION_Z) out.down = 0;
  if (coach === 'turning' || coach === 'northbound') out.upJunction = out.upTunnel = 0;
  // Held at the stop past its time, it may leave at any moment.
  let doorsShut = false;
  for (let t = 0; t <= HORIZON; t += 1) {
    const { road } = sampleCommunityBus(now.hour + t * STANDARD_HOURS_PER_REAL_SECOND);
    if (road === 'southbound' && coach === 'none') out.down = Math.min(out.down, t);
    if (road === 'turning' && coach !== 'none' && !doorsShut) {
      doorsShut = true;
      out.upJunction = Math.min(out.upJunction, t + COACH_UP[0]);
      out.upTunnel = Math.min(out.upTunnel, t + COACH_UP[1]);
    }
    if (road === 'northbound' && coach === 'kerb' && !doorsShut) {
      doorsShut = true;
      out.upJunction = Math.min(out.upJunction, COACH_UP[0]);
      out.upTunnel = Math.min(out.upTunnel, COACH_UP[1]);
    }
  }
  return out;
}
