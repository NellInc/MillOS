import {
  GENEALOGY_EPSILON_KG,
  getSpoutTransfer,
  type ConveyorSegment,
} from '../../stores/materialFlowStore';
import { clampFrameDelta } from '../../simulation/lineFlow';
import type { SpoutRoute } from './spoutRoutes';

type Link = Pick<SpoutRoute, 'fromMachineId' | 'toMachineId'>;

// A signal belongs to its own run. A jammed corn lane cannot borrow a
// wheat transfer, nor can a second, modelled branch light the first silo.
export function hasPipeTransfer(route: Link, segments: readonly ConveyorSegment[]): boolean {
  for (const lane of segments) {
    if (
      lane.fromMachineId !== route.fromMachineId ||
      lane.toMachineId !== route.toMachineId ||
      lane.routeProvenance !== 'rendered' ||
      !Number.isFinite(lane.currentLoad) ||
      lane.currentLoad <= GENEALOGY_EPSILON_KG
    )
      continue;
    const pulse = getSpoutTransfer(lane);
    if (pulse && (pulse.sentKg > GENEALOGY_EPSILON_KG || pulse.acceptedKg > GENEALOGY_EPSILON_KG))
      return true;
  }
  return false;
}

// At a half-second simulation tick, one 2x step is exactly one whole
// dash period. Sampling just those instants makes a running line look
// stationary (or backwards at 1.5x). Move on the plant-scaled render delta
// and keep a slow frame below half a pitch, like the conveyor cleats.
export function spoutTravel(delta: number, rate: number): number {
  return rate > 0 && Number.isFinite(rate) ? Math.min(0.24, clampFrameDelta(delta) * rate) : 0;
}

export interface PortReading {
  kgPerSecond: number;
  maizeFraction: number;
}

// The four lift glasses are immediately after the mills. The others are
// immediately before the hopper: count what actually crossed that mouth,
// including a final acceptance which left an empty pipe. All silo branches
// to a given mill converge here, at exactly MILL_PROCESS_PORTS.intake.
export function readSpoutPort(
  route: Link & Pick<SpoutRoute, 'family'>,
  segments: readonly ConveyorSegment[],
  out: PortReading
): void {
  let total = 0,
    maize = 0;
  for (const lane of segments) {
    if (
      lane.toMachineId !== route.toMachineId ||
      (route.family !== 'intake' && lane.fromMachineId !== route.fromMachineId) ||
      lane.routeProvenance === 'unresolved'
    )
      continue;
    const pulse = getSpoutTransfer(lane);
    if (!pulse) continue;
    const kg = route.family === 'pneumatic' ? pulse.sentKg : pulse.acceptedKg;
    if (!(kg > GENEALOGY_EPSILON_KG) || !(pulse.seconds > 0)) continue;
    const rate = kg / pulse.seconds;
    if (!Number.isFinite(rate)) continue;
    total += rate;
    if (lane.fromOutputType === 'corn_grain' || lane.fromOutputType === 'semolina') maize += rate;
  }
  out.kgPerSecond = total;
  out.maizeFraction = total > 0 ? maize / total : 0;
}
