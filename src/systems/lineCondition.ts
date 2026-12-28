import { lineOverdrive, OVERDRIVE_WEAR_SLOPE } from '../simulation/machineLoad';
import { calculateEfficiency, getWearConfig } from '../stores/productionStore';
import type { MachineData } from '../types';
import { expectedFailureWear } from './unsettledRuntime';

/**
 * Product quality from the product path: every mill, sifter and packer. Silos
 * store grain and cannot lower it. Each point of average efficiency lost costs
 * 0.2 quality points, so a line whose units sit just short of their warnings
 * (~80% efficiency) still makes Strong White (95) and only a line run well
 * past its warnings drops below it.
 * A unit that is down (broken, stopped or offline for service) stays in the
 * mean at the efficiency it left with: a broken unit's last running figure
 * (its wear's efficiency just short of its breakdown threshold, or its wear's
 * own for a fault raised below it), any other its recorded efficiency. When a
 * stopped unit dropped out, a breakdown lifted the stamp on everything still
 * packed, so breaking a worn mill beat servicing it (plan item 3.3).
 * Working if a breakdown leaves the stamp where it was, never higher, and a
 * fully worn line still fails.
 */
const PRODUCT_PATH_TYPES: ReadonlySet<string> = new Set(['ROLLER_MILL', 'PLANSIFTER', 'PACKER']);
const QUALITY_PER_EFFICIENCY_POINT = 0.2;
const PRISTINE_QUALITY = 99.5;
/** A broken unit's efficiency as it last ran: its wear's, capped just short of the breakdown. */
function lastRunningEfficiency(machine: MachineData): number {
  const wear = Number.isFinite(machine.metrics.wear) ? machine.metrics.wear : 0;
  return calculateEfficiency(
    Math.min(wear, getWearConfig(machine.type).breakdownThreshold - 0.01),
    machine.type
  );
}
export function productPathQuality(machines: readonly MachineData[]): number {
  let sum = 0;
  let count = 0;
  for (const machine of machines) {
    if (!PRODUCT_PATH_TYPES.has(machine.type)) continue;
    const efficiency =
      machine.status === 'critical'
        ? lastRunningEfficiency(machine)
        : Number.isFinite(machine.metrics.efficiency)
          ? machine.metrics.efficiency
          : 100;
    sum += Math.max(0, Math.min(100, efficiency));
    count += 1;
  }
  if (count === 0) return PRISTINE_QUALITY;
  const quality = PRISTINE_QUALITY - (100 - sum / count) * QUALITY_PER_EFFICIENCY_POINT;
  return Math.round(Math.max(0, Math.min(PRISTINE_QUALITY, quality)) * 10) / 10;
}

// Every unit on a line used to start unworn at one rate, so all four mills (or
// all three packers) warned in the same minute. Later units run a gentler duty:
// the first unit of each line keeps the documented one-warning-per-game-day
// pace and nothing wears faster than before. Working if a line's warnings
// arrive one machine at a time and no breakdown comes earlier than it did.
const WEAR_PACE: Readonly<Record<string, number>> = {
  'rm-102': 0.88,
  'rm-103': 0.78,
  'rm-104': 0.7,
  'sifter-b': 0.88,
  'sifter-c': 0.78,
  'packer-1': 0.88,
  'packer-2': 0.78,
};
export const machineWearPace = (machineId: string): number =>
  Object.prototype.hasOwnProperty.call(WEAR_PACE, machineId) ? WEAR_PACE[machineId] : 1;

/** Lowest load of a unit that is working (machineLoad.ts targets 50 + line rate * 30). */
const WORKING_LOAD = 50;
/**
 * A working unit's wear multiplier at this line rate (machineLoad.ts
 * lineOverdrive); a unit easing to idle with nothing to work is not overdriven.
 */
export const unitOverdrive = (load: number, lineRate: number): number =>
  Number.isFinite(load) && load >= WORKING_LOAD ? lineOverdrive(lineRate, OVERDRIVE_WEAR_SLOPE) : 1;

/**
 * Game minutes until wear reaches the breakdown threshold at the current load.
 * `wearMultiplier` is the Chronicle's, so the forecast matches the wear the
 * tick actually applies.
 */
export function gameMinutesToWearBreakdown(
  machineId: string,
  machineType: string,
  wear: number,
  load: number,
  wearMultiplier = 1,
  lineRate = 1
): number {
  const wearConfig = getWearConfig(machineType);
  const ratePerGameSecond =
    wearConfig.wearRatePerSecond *
    machineWearPace(machineId) *
    (0.5 + (Number.isFinite(load) ? load : 0) / 100) *
    unitOverdrive(load, lineRate) *
    (wearMultiplier > 0 ? wearMultiplier : 1);
  if (!(ratePerGameSecond > 0)) return Number.POSITIVE_INFINITY;
  const failsAt = expectedFailureWear(machineId, wearConfig.breakdownThreshold, wear);
  return Math.max(0, failsAt - wear) / ratePerGameSecond / 60;
}
