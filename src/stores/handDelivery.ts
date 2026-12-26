/**
 * Pallets the player has set down where they were going, driving the forklift
 * that carried them. The autopilot's trips, a put-back and a replay are not
 * the player's work.
 */
import { create } from 'zustand';
import {
  isWorkplaceReplayActive,
  isWorkplaceReplayRestoring,
} from '../simulation/workplaceReplayRuntime';
import type { CargoStationLive } from './forkliftCargoStore';
import { useForkliftDriveStore } from './forkliftDriveStore';

/** How many this page has seen; never saved, so a reload delivers nothing. */
export const useHandDeliveries = create<{ count: number }>(() => ({ count: 0 }));

/** A pallet has just been released at `entry`'s station (palletJob observePallet). */
export function observeHandDelivery(entry: CargoStationLive): void {
  if (
    entry.action !== 'dropoff' ||
    useForkliftDriveStore.getState().drivenId !== entry.forkliftId ||
    isWorkplaceReplayActive() ||
    isWorkplaceReplayRestoring()
  )
    return;
  useHandDeliveries.setState(({ count }) => ({ count: count + 1 }));
}
