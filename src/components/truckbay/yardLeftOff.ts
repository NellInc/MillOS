import { useTruckScheduleStore, type TruckDock } from '../../stores/truckScheduleStore';
import { createTruckController, type TruckControllerState } from './truckController';

/**
 * WHERE THE LORRIES WERE WHEN THE YARD LAST LEFT THE SCENE.
 *
 * The plant's schedule outlives the picture. When the yard fails and comes back,
 * the schedule still knows whether a lorry is here and how many have left, but a
 * lorry used to drive in at both docks all the same, and one that had tipped
 * already brought its 15 t a second time.
 */
const leftOff = new Map<TruckDock, { lorry: TruckControllerState; visit: string | null }>();

/** The visit the schedule has at a dock: null until a lorry stands there, for one on its way in has brought nothing yet. */
const visitAt = (dock: TruckDock): string | null => {
  const { lifecyclePhase, departureCount } = useTruckScheduleStore.getState().truckSchedule[dock];
  return lifecyclePhase === 'scheduled' || lifecyclePhase === 'approaching'
    ? null
    : `${lifecyclePhase} ${departureCount}`;
};

export function leaveYard(dock: TruckDock, lorry: TruckControllerState): void {
  leftOff.set(dock, { lorry, visit: visitAt(dock) });
}

/**
 * The lorry a yard starts with: the one it left at the dock or on its way out,
 * while the schedule still has that visit (a new game or an opened save does
 * not), else one on its way in if the schedule has one here. Reads only: React
 * may ask twice for one start.
 */
export function lorryToStartWith(dock: TruckDock): TruckControllerState {
  const last = leftOff.get(dock);
  if (last?.visit && last.visit === visitAt(dock)) return last.lorry;
  return createTruckController(
    dock,
    useTruckScheduleStore.getState().truckSchedule[dock].truckActive
  );
}
