import * as THREE from 'three';
import {
  RAILWAY_CONSIST,
  RAILWAY_LEVELS,
  type RailwayTrainPose,
  type RailwayVehiclePose,
} from '../../constants/railwayLayout';
import { isBenchmarkRuntime } from '../../runtime/runtimeMode';
import { registerWorldInteractable } from '../../utils/worldInteractables';
import { boardCarriage } from './riverside/boarding';

/** Half a coach's width over its footboards, m. */
const COACH_HALF_WIDTH = 1.41;
/** From the doors to a little back from the platform edge; the far track is out of it. */
const COACH_REACH = 3.5;
/** The height of the doors above the platform. */
const DOOR_HEIGHT = 2.4;

// One box over the three coaches while they stand, and an empty one, which no
// view ray meets, whenever they are moving or away.
const coaches = new THREE.Box3();

/**
 * Follow the train: called where the scene places it. Writes in place, so it
 * may run every frame.
 */
export function placeCoachDoors(
  { visible, phase }: Pick<RailwayTrainPose, 'visible' | 'phase'>,
  vehicles: readonly RailwayVehiclePose[]
): void {
  coaches.makeEmpty();
  if (!visible || phase !== 'standing') return;
  const { min, max } = coaches;
  min.y = RAILWAY_LEVELS.platformTop;
  max.y = min.y + DOOR_HEIGHT;
  for (let i = 0; i < RAILWAY_CONSIST.length; i++) {
    const { kind, length } = RAILWAY_CONSIST[i];
    if (kind !== 'coach') continue;
    const { x, z } = vehicles[i];
    min.x = Math.min(min.x, x - COACH_HALF_WIDTH);
    max.x = Math.max(max.x, x + COACH_HALF_WIDTH);
    min.z = Math.min(min.z, z - length / 2);
    max.z = Math.max(max.z, z + length / 2);
  }
}

/**
 * E or a click boards at the standing coaches, as with every other usable
 * object. Returns the way to take it off again. Working if someone on the
 * platform is offered the dining car only while a train stands at it.
 */
export function offerCoachBoarding(): () => void {
  if (isBenchmarkRuntime()) return () => {};
  const withdraw = registerWorldInteractable({
    id: 'riverside-coach',
    prompt: 'boardTrain',
    centre: new THREE.Vector3(),
    radius: 0,
    reach: COACH_REACH,
    casing: coaches,
    activate: () => {
      boardCarriage();
      return true;
    },
  });
  return () => {
    coaches.makeEmpty();
    withdraw();
  };
}
