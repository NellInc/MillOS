import { beforeEach, describe, expect, it } from 'vitest';
import { useTruckScheduleStore, type TruckDock } from '../../stores/truckScheduleStore';
import {
  createTruckController,
  getTruckControllerPose,
  stepTruckController,
  type TruckControllerState,
} from './truckController';
import { leaveYard, lorryToStartWith } from './yardLeftOff';

const schedule = () => useTruckScheduleStore.getState();
const ON_ITS_WAY_OUT = new Set(['pulling_out', 'turning_out', 'accelerating', 'leaving']);
let loads = 0;

/** Steps a lorry and tells the schedule what TruckBay tells it, counting loads as the plant's tick books them. */
function drive(
  dock: TruckDock,
  from: TruckControllerState,
  until: (lorry: TruckControllerState) => boolean
): TruckControllerState {
  let lorry = from;
  for (let step = 0; step < 60 * 400 && !until(lorry); step++) {
    const result = stepTruckController(lorry, {
      deltaSeconds: 1 / 60,
      arrivalReady: false,
      safetyHold: false,
      serviceComplete: true,
      speedMultiplier: 1,
    });
    lorry = result.state;
    const pose = getTruckControllerPose(lorry);
    const docked = pose.active && (pose.phase === 'docked' || pose.phase === 'preparing_to_leave');
    const ready = docked && pose.servicePhase === 'transfer' && pose.doorsOpen;
    const before = schedule().truckSchedule[dock];
    if (result.departedThisStep) schedule().recordTruckDeparture(dock, step / 60);
    else if (docked !== before.truckDocked) schedule().setTruckDocked(dock, docked);
    if (ready !== before.transferReady) schedule().setTruckTransferReady(dock, ready);
    const visit = !pose.active
      ? 'scheduled'
      : docked
        ? ready
          ? 'servicing'
          : 'docked'
        : ON_ITS_WAY_OUT.has(pose.phase)
          ? 'departing'
          : 'approaching';
    if (visit !== schedule().truckSchedule[dock].lifecyclePhase)
      schedule().setTruckLifecycle(dock, visit);
    if (ready && !before.transferReady) loads += 1;
  }
  expect(until(lorry)).toBe(true);
  return lorry;
}
const gone = (lorry: TruckControllerState) => !lorry.active;

describe('a yard that comes back into the scene', () => {
  beforeEach(() => {
    schedule().resetTruckSchedule();
    loads = 0;
  });

  it.each([
    ['receiving', 'docked'],
    ['receiving', 'pulling_out'],
    ['shipping', 'docked'],
    ['shipping', 'leaving'],
  ] as const)(
    'goes on with the lorry of the %s dock that was %s, and books its load once',
    (dock, phase) => {
      const served = drive(
        dock,
        lorryToStartWith(dock),
        (lorry) => loads === 1 && lorry.phase === phase && lorry.servicePhase !== 'transfer'
      );
      leaveYard(dock, served);
      schedule().tickArrivals(1);
      drive(dock, lorryToStartWith(dock), gone);
      expect(loads).toBe(1);
      expect(schedule().truckSchedule[dock].departureCount).toBe(1);
    }
  );

  it('lets a lorry that was still on its way in drive in again', () => {
    leaveYard(
      'receiving',
      drive('receiving', lorryToStartWith('receiving'), (lorry) => lorry.phase === 'positioning')
    );
    expect(lorryToStartWith('receiving')).toEqual(createTruckController('receiving', true));
  });

  it('brings no lorry while none is due', () => {
    leaveYard('receiving', drive('receiving', lorryToStartWith('receiving'), gone));
    schedule().tickArrivals(1);
    expect(lorryToStartWith('receiving').active).toBe(false);
  });

  it('starts a new game with both lorries on their way in, wherever the last ones stood', () => {
    schedule().setTruckDocked('receiving', true);
    leaveYard('receiving', createTruckController('receiving', true, 'docked'));
    schedule().setTruckLifecycle('shipping', 'departing');
    leaveYard('shipping', createTruckController('shipping', true, 'turning_out'));
    schedule().resetTruckSchedule();
    for (const dock of ['receiving', 'shipping'] as const)
      expect(lorryToStartWith(dock)).toEqual(createTruckController(dock, true, 'entering'));
  });
});
