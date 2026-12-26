/**
 * What stands still in the front yard (art entry D7): the flat trailer and its
 * load, and the crew's own cars, nose in to the wheel stops of the marked bays.
 * Close by they are made in full; from the opening view all of it is one plain
 * shape in one draw.
 */
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { EXTERIOR_LAYERS, RENDER_ORDER } from '../../constants/renderLayers';
import { FLAT_TRAILER, YARD_CARS, YARD_CAR_NOSE_Z } from '../../constants/yardLifeLayout';
import { VEHICLE_SIZE } from '../../simulation/vehicles/valleyTraffic';
import { DistanceLod } from '../performance/DistanceLod';
import { footprint, tyreShade } from '../scenery/vehicleFootprint';
import {
  DECK_STACKS,
  flatTrailerGeometry,
  FLAT_TRAILER_Z,
  strapGeometry,
  TRAILER_WHEEL,
} from './flatTrailer';
import { farPalletStacksGeometry, palletStacksGeometry } from './palletStacks';
import { CAR_PLANS, carPlates, farShape, paintShape } from './valleyCars';
import { useCarShapes, type CarShapes } from './valleyCarShapes';
import { COACHWORK, GLASS, YARD_GOODS } from './valleyMaterials';
import { joined } from './yardPaint';

const GROUND = EXTERIOR_LAYERS.ground;
/** Between the trailer and the cars, where the distance is measured from. */
const MIDDLE = [-32.5, 0, 65.5] as const;
const TRAILER = [FLAT_TRAILER.x, 0, FLAT_TRAILER_Z] as const;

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

function carsAt({ cars, wheel }: CarShapes) {
  const near: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  const far: THREE.BufferGeometry[] = [];
  const place = new THREE.Matrix4();
  const on = new THREE.Matrix4();
  const size = new THREE.Vector3();
  YARD_CARS.forEach(({ x, kind, paint }, i) => {
    const { closed, windows, far: rough } = cars[kind];
    // The bonnet points at the hall, so the rear axle is this far short of the nose.
    place.makeRotationY(Math.PI).setPosition(x, 0, YARD_CAR_NOSE_Z + VEHICLE_SIZE[kind].front);
    const { radius, x: track, front } = CAR_PLANS[kind].wheel;
    size.setScalar(radius / CAR_PLANS.hatchback.wheel.radius);
    for (const side of [1, -1])
      for (const z of [0, front]) {
        on.makeRotationY(side > 0 ? 0 : Math.PI)
          .scale(size)
          .setPosition(side * track, radius, z)
          .premultiply(place);
        near.push(plain(wheel).applyMatrix4(on));
      }
    near.push(plain(paintShape(closed, paint)).applyMatrix4(place));
    near.push(plain(carPlates(kind, 40 + i * 3)).applyMatrix4(place));
    glass.push(windows.clone().applyMatrix4(place));
    far.push(plain(paintShape(rough, paint)).applyMatrix4(place));
  });
  return { near, glass, far };
}

/** Soft dark under each car, and under the trailer: its tyres, its legs and its belly. */
const shades = () =>
  footprint(
    ...YARD_CARS.flatMap(({ x, kind }) => {
      const { front, back, half } = VEHICLE_SIZE[kind];
      const z = YARD_CAR_NOSE_Z + (front + back) / 2;
      return [
        [x, z, half * 1.24, (front + back) * 0.62, 0.62] as const,
        [x, z, half * 0.95, (front + back) * 0.48, 0.42] as const,
      ];
    }),
    ...(
      [
        [0, 0, 1.75, 4.9, 0.4],
        ...TRAILER_WHEEL.axles.flatMap((z) =>
          ([-0.93, 0.93] as const).map((x) => [x, z, 0.5, 0.42, 0.72] as const)
        ),
        [-0.72, 2.35, 0.34, 0.34, 0.6],
        [0.72, 2.35, 0.34, 0.34, 0.6],
      ] as const
    ).map(
      ([x, z, across, along, dark]) =>
        [x + TRAILER[0], z + TRAILER[2], across, along, dark] as const
    )
  );

export function YardStanding() {
  const kinds = useCarShapes();
  const shapes = useMemo(() => {
    const cars = carsAt(kinds);
    const trailer = flatTrailerGeometry();
    return {
      trailer,
      load: joined([palletStacksGeometry(DECK_STACKS), strapGeometry()], 'yard-deck-load'),
      cars: whole(cars.near, 'yard-cars'),
      glass: whole(cars.glass, 'yard-cars-glass'),
      far: whole(
        [
          ...cars.far,
          ...[
            farShape([[trailer, 0, 0, 0]], 0.17, 'flat-trailer-far'),
            farPalletStacksGeometry(DECK_STACKS),
          ].map((part) => plain(part).translate(...TRAILER)),
        ],
        'yard-standing-far'
      ),
      shade: shades(),
    };
  }, [kinds]);
  useEffect(() => () => Object.values(shapes).forEach((shape) => shape.dispose()), [shapes]);

  return (
    // Kept out of the static batches, which would merge both shapes and draw them together for good.
    <group
      name="yard-standing"
      position={[MIDDLE[0], GROUND, MIDDLE[2]]}
      userData={{ noStaticBatch: true }}
    >
      <DistanceLod distances={[0, 52]} hysteresis={0.08}>
        <group position={[-MIDDLE[0], 0, -MIDDLE[2]]}>
          <group position={TRAILER}>
            <mesh geometry={shapes.trailer} material={YARD_GOODS} castShadow receiveShadow />
            <mesh geometry={shapes.load} material={YARD_GOODS} castShadow receiveShadow />
          </group>
          <mesh geometry={shapes.cars} material={COACHWORK} castShadow receiveShadow />
          <mesh geometry={shapes.glass} material={GLASS} renderOrder={RENDER_ORDER.vehicleGlass} />
          <mesh
            position-y={EXTERIOR_LAYERS.groundOverlay - GROUND}
            geometry={shapes.shade}
            material={tyreShade}
            renderOrder={RENDER_ORDER.floorDeposits}
          />
        </group>
        <mesh
          position={[-MIDDLE[0], 0, -MIDDLE[2]]}
          geometry={shapes.far}
          material={YARD_GOODS}
          castShadow
          receiveShadow
        />
      </DistanceLod>
    </group>
  );
}
