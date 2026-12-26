/**
 * WHAT STANDS AT THE KERB IN THE VILLAGE (endLife): two parked cars, and the pickup
 * that fetches from the quay, which waits by the south green through the working day.
 *
 * Each keeps close to the kerb on the side where the wheels of a parked
 * car belong, clear of the bicycle's lane and the courier's handcart (`villageRounds.ts`).
 * Working if `villageLife.test.ts` finds nobody's way through any of them.
 */
import { VILLAGE_X } from '../constants/marketLayout';
import { artOn } from '../runtime/artSwitches';
import { VEHICLE_SIZE } from './vehicles/valleyTraffic';

export interface VillageCar {
  readonly kind: 'sedan' | 'hatchback' | 'pickup';
  /** Its middle, in the world. */
  readonly x: number;
  readonly z: number;
  /** The bonnet points along +x at 0, and to the north at a quarter turn. */
  readonly turn: number;
  readonly paint: string;
  readonly seed: number;
}
const NORTH = Math.PI / 2;
const SOUTH = -NORTH;

export const VILLAGE_CARS: readonly VillageCar[] = [
  { kind: 'hatchback', x: VILLAGE_X + 11.45, z: -22.5, turn: SOUTH, paint: '#c79a3a', seed: 91 },
  { kind: 'sedan', x: VILLAGE_X - 11.3, z: -31, turn: NORTH, paint: '#4f7f8f', seed: 94 },
];
/** Beside the green's hedge, opposite the school, and the hours it stands there. */
export const QUAY_PICKUP: VillageCar = {
  kind: 'pickup',
  x: VILLAGE_X + 9.85,
  z: 38,
  turn: SOUTH,
  paint: '#3f6b57',
  seed: 97,
};
export const PICKUP_HOURS = [7.5, 17.6] as const;

/** Half of what one takes up, across the road and along it. */
export function halfOf({ kind }: VillageCar) {
  const { front, back, half } = VEHICLE_SIZE[kind];
  return { x: half, z: (front + back) / 2 };
}
const boxOf = (car: VillageCar) => {
  const half = halfOf(car);
  return {
    minX: car.x - half.x,
    maxX: car.x + half.x,
    minZ: car.z - half.z,
    maxZ: car.z + half.z,
  };
};
/** The two that are always there, as walls to somebody on foot. */
export const VILLAGE_CAR_SOLIDS = artOn('endLife')
  ? VILLAGE_CARS.map((car, i) => ({ id: `village-car-${i}`, ...boxOf(car) }))
  : [];

const PICKUP = boxOf(QUAY_PICKUP);
/** Written by whoever draws it: it comes and goes while nobody looks. */
export const pickupStands = { here: false };
export const villagePickupBlocks = (x: number, z: number, radius: number): boolean =>
  pickupStands.here &&
  x + radius > PICKUP.minX &&
  x - radius < PICKUP.maxX &&
  z + radius > PICKUP.minZ &&
  z - radius < PICKUP.maxZ;
