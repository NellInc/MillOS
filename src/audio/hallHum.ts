import { MachineType, type MachineData } from '../types';

/**
 * A trial (SL8): the hall's shared hum falls with the share of roller mills,
 * sifters and packers that are stopped. To take it out, delete this file and
 * `setHallHum` with its one caller in PAAnnouncementSystem.tsx.
 */

const HALL_UNITS: ReadonlySet<MachineType> = new Set([
  MachineType.ROLLER_MILL,
  MachineType.PLANSIFTER,
  MachineType.PACKER,
]);
/** How much of the hum goes when every one of them is stopped; the rest stays. */
const HALL_HUM_FALL = 0.8;

export function hallHumLevel(
  machines: readonly Pick<MachineData, 'type' | 'status'>[] | undefined
): number {
  let units = 0;
  let stopped = 0;
  for (const { type, status } of machines ?? []) {
    if (!HALL_UNITS.has(type)) continue;
    units += 1;
    if (status !== 'running' && status !== 'warning') stopped += 1;
  }
  return units === 0 ? 1 : 1 - HALL_HUM_FALL * (stopped / units);
}
