/**
 * PARKED CARS (art entry D9). Every car of a place in one body, one sheet of
 * glass and one soft shade: the valley's own cars opened up (`valleyCars.ts`),
 * with seats and a wheel behind tinted glass, shaped lamps and plates. From far
 * away the lot is one plain shape.
 */
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { EXTERIOR_LAYERS, RENDER_ORDER } from '../../constants/renderLayers';
import { VEHICLE_SIZE } from '../../simulation/vehicles/valleyTraffic';
import { DistanceLod } from '../performance/DistanceLod';
import { footprint, tyreShade } from '../scenery/vehicleFootprint';
import { CAR_PLANS, carPlates, paintShape, type CarKind } from '../yardLife/valleyCars';
import { useCarShapes, type CarShapes } from '../yardLife/valleyCarShapes';
import { COACHWORK, GLASS, YARD_GOODS } from '../yardLife/valleyMaterials';

export interface ParkedCar {
  readonly kind: CarKind;
  /** Middle of the car. */
  readonly x: number;
  readonly z: number;
  /** As `CuteCar` has it: the bonnet points along +x at 0. */
  readonly turn: number;
  readonly paint: string;
  /** Chooses its number plate. */
  readonly seed: number;
}

/** Paint as cars in the valley wear it: cheerful, and none of it straight from a paint box. */
export const PARKED_PAINTS = [
  '#a63f34', // Brick red
  '#d9cfb4', // Cream
  '#4f7f8f', // Duck-egg blue, deep
  '#c79a3a', // Mustard
  '#55705a', // Sage
  '#dcdcd6', // White
  '#2f4d73', // Navy
  '#8fa3a8', // Silver blue
  '#b8642f', // Burnt orange
  '#6b4152', // Plum
  '#3f6b57', // Racing green
  '#7d868b', // Grey
] as const;

/** The three on the petrol station's lay-by, each in its bay (`laybyKerb.ts`). */
export const LAYBY_CARS: readonly ParkedCar[] = [
  {
    kind: 'hatchback',
    x: -74.1,
    z: 123.68,
    turn: Math.PI * 0.993,
    paint: PARKED_PAINTS[2],
    seed: 71,
  },
  { kind: 'sedan', x: -68.9, z: 123.6, turn: Math.PI * 1.006, paint: PARKED_PAINTS[3], seed: 74 },
  { kind: 'suv', x: -64.15, z: 123.66, turn: 0.012, paint: PARKED_PAINTS[4], seed: 78 },
];

/** What stands in the station's car park, bay by bay: every kind of car, no two alike. */
const LOT_CARS: readonly (readonly [kind: CarKind, paint: number])[] = [
  ['sedan', 0],
  ['hatchback', 7],
  ['pickup', 10],
  ['hatchback', 3],
  ['suv', 1],
  ['sedan', 6],
];
/** The cars for these bays, given as where a car's middle stands and how it is turned. */
export const lotCars = (bays: readonly (readonly [x: number, z: number, turn: number])[]) =>
  bays.map(([x, z, turn], i): ParkedCar => {
    const [kind, paint] = LOT_CARS[i % LOT_CARS.length];
    return { kind, x, z, turn, paint: PARKED_PAINTS[paint], seed: 11 + i * 13 };
  });

/** From this far the lot is one shape: a car's lamp is then a pixel or two. */
const FAR = 52;

/** A batch would freeze whichever shape showed on the day it was made. */
const STILL = { noStaticBatch: true } as const;

/** Only what a plain painted shape needs, so that anything can be joined to anything. */
function plain(shape: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = shape.index ? shape.toNonIndexed() : shape.clone();
  for (const name of Object.keys(g.attributes))
    if (!['position', 'normal', 'color'].includes(name)) g.deleteAttribute(name);
  return g;
}
function whole(parts: THREE.BufferGeometry[], name: string): THREE.BufferGeometry {
  const made = mergeGeometries(parts);
  if (!made) throw new Error(`${name}: its parts carry different attributes`);
  parts.forEach((part) => part.dispose());
  made.name = name;
  return made;
}

/** Where a car's own frame (rear axle, bonnet toward +z) stands. */
export function parkedPlace({ kind, x, z, turn }: ParkedCar, out = new THREE.Matrix4()) {
  const middle = CAR_PLANS[kind].fit[4];
  const yaw = turn + Math.PI / 2;
  return out
    .makeRotationY(yaw)
    .setPosition(x - Math.sin(yaw) * middle, 0, z - Math.cos(yaw) * middle);
}

export function parkedCarShapes(cars: readonly ParkedCar[], { cars: kinds, wheel }: CarShapes) {
  const near: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  const far: THREE.BufferGeometry[] = [];
  const shade: THREE.BufferGeometry[] = [];
  const place = new THREE.Matrix4();
  const on = new THREE.Matrix4();
  const size = new THREE.Vector3();
  for (const car of cars) {
    const { kind, paint, seed } = car;
    const { closed, windows, far: rough, plan } = kinds[kind];
    parkedPlace(car, place);
    const { radius, x: track, front } = plan.wheel;
    size.setScalar(radius / CAR_PLANS.hatchback.wheel.radius);
    for (const side of [1, -1])
      for (const z of [0, front]) {
        on.makeRotationY(side > 0 ? 0 : Math.PI)
          .scale(size)
          .setPosition(side * track, radius, z)
          .premultiply(place);
        near.push(plain(wheel).applyMatrix4(on));
      }
    for (const [list, shape] of [
      [near, paintShape(closed, paint)],
      [near, carPlates(kind, seed)],
      [far, paintShape(rough, paint)],
    ] as const) {
      list.push(plain(shape).applyMatrix4(place));
      shape.dispose();
    }
    glass.push(plain(windows).applyMatrix4(place));
    const { front: nose, back, half } = VEHICLE_SIZE[kind];
    const middle = (nose - back) / 2;
    const long = (nose + back) / 2;
    shade.push(
      footprint(
        [0, middle, half * 1.24, long * 1.24, 0.62],
        [0, middle, half * 0.95, long * 0.96, 0.42],
        ...[0, front].flatMap((z) => [-track, track].map((x) => [x, z, 0.24, 0.4, 0.75] as const))
      ).applyMatrix4(place)
    );
  }
  return {
    body: whole(near, 'parked-cars'),
    glass: whole(glass, 'parked-cars-glass'),
    far: whole(far, 'parked-cars-far'),
    shade: whole(shade, 'parked-cars-shade'),
  };
}

export function ParkedCars({ cars, name }: { cars: readonly ParkedCar[]; name: string }) {
  const kinds = useCarShapes();
  const shapes = useMemo(() => parkedCarShapes(cars, kinds), [cars, kinds]);
  useEffect(() => () => Object.values(shapes).forEach((shape) => shape.dispose()), [shapes]);
  const [x, z] = useMemo(() => {
    const middle = new THREE.Box3()
      .setFromPoints(cars.map((car) => new THREE.Vector3(car.x, 0, car.z)))
      .getCenter(new THREE.Vector3());
    return [middle.x, middle.z];
  }, [cars]);
  const ground = EXTERIOR_LAYERS.ground;
  return (
    <group name={name} position={[x, ground, z]} userData={STILL}>
      <DistanceLod distances={[0, FAR]} hysteresis={0.08}>
        <group position={[-x, 0, -z]}>
          <mesh geometry={shapes.body} material={COACHWORK} castShadow receiveShadow />
          <mesh geometry={shapes.glass} material={GLASS} renderOrder={RENDER_ORDER.vehicleGlass} />
          <mesh
            position-y={EXTERIOR_LAYERS.groundOverlay - ground}
            geometry={shapes.shade}
            material={tyreShade}
            renderOrder={RENDER_ORDER.floorDeposits}
          />
        </group>
        <mesh
          position={[-x, 0, -z]}
          geometry={shapes.far}
          material={YARD_GOODS}
          castShadow
          receiveShadow
        />
      </DistanceLod>
    </group>
  );
}
