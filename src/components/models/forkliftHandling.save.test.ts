import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { drivenLogisticsRoute } from '../../simulation/logisticsRuntime';
import { isSpurMarker, markerArrivalHeading } from '../../simulation/vehicles/forkliftWork';
import { useLogisticsLayoutStore } from '../../stores/logisticsLayoutStore';
import { encodePhysicalSession } from '../../utils/physicalSession';
import {
  createForkliftHandling,
  handleForkliftDeparture,
  handleForkliftWork,
  leaveForkliftWork,
  restoreForkliftTurn,
  saveForkliftTurn,
  type ForkliftHandling,
} from './forkliftHandling';

const markers = (['shipping', 'receiving'] as const).flatMap((dock) => {
  const { plan } = drivenLogisticsRoute(
    dock,
    useLogisticsLayoutStore.getState().layout.routes[dock]
  );
  return plan.markers
    .filter(({ action }) => action.type !== 'none')
    .map((marker) => ({
      name: `${dock} ${marker.action.type}`,
      plan,
      action: marker.action.type as 'pickup' | 'dropoff',
      duration: marker.action.duration,
      work: {
        markerDistance: marker.distance,
        heading: markerArrivalHeading(plan, marker.distance),
        spur: isSpurMarker(plan, marker.distance),
      },
    }));
});

/** The drawn turn as the plant's save writes it and a later page reads it. */
const saved = (handling: ForkliftHandling) => {
  const session = {
    participants: [{ id: 'forklift:forklift-1', value: { drawnTurn: saveForkliftTurn(handling) } }],
  };
  return JSON.parse(encodePhysicalSession(session as never)).participants[0].value.drawnTurn;
};

const poseOf = ({ position, rotation }: THREE.Object3D) => [position.x, position.z, rotation.y];

describe('a forklift saved while it works', () => {
  it.each(markers)('never stops the save, and goes on as it was: $name', (marker) => {
    const work = (handling: ForkliftHandling, vehicle: THREE.Object3D, seconds: number) =>
      handleForkliftWork(handling, vehicle, marker.plan, {
        action: marker.action,
        seconds,
        duration: marker.duration,
        surface: 0,
        carryHeight: 0.15,
        swing: true,
        work: marker.work,
      });
    const handling = createForkliftHandling();
    const vehicle = new THREE.Group();
    const again = createForkliftHandling();
    const other = new THREE.Group();

    for (const share of [0, 0.25, 0.5, 0.75, 1]) {
      work(handling, vehicle, marker.duration * share);
      const turn = saved(handling);
      expect(turn.departed).toBeNull();
      restoreForkliftTurn(again, turn);
      // Restored, it still works: nothing draws it as driving off.
      expect(again.turn?.departed).toBeNaN();
    }

    work(again, other, marker.duration);
    expect(poseOf(other)).toEqual(poseOf(vehicle));
    leaveForkliftWork(handling, 12);
    leaveForkliftWork(again, 12);
    const [x, , z] = vehicle.position.toArray();
    const plant = { x, z, heading: vehicle.rotation.y, wheelTravel: 12 };
    handleForkliftDeparture(handling, vehicle, plant, 0.5);
    const leaving = saved(handling);
    expect(leaving.departed).toBe(12);
    restoreForkliftTurn(again, leaving);
    handleForkliftDeparture(handling, vehicle, plant, 0.5);
    handleForkliftDeparture(again, other, plant, 0.5);
    expect(poseOf(other)).toEqual(poseOf(vehicle));
  });
});
