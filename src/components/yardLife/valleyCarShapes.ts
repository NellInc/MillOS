/** The four car models taken apart (`valleyCars.ts`), once for everybody who asks. */
import { useMemo } from 'react';
import type * as THREE from 'three';
import { useDracoGLTF } from '../../utils/dracoLoader';
import { GENERATED_ASSET_PATHS } from '../../utils/modelLoader';
import { carWheel, openCar, type CarAnatomy, type CarKind } from './valleyCars';

export interface CarShapes {
  readonly cars: Readonly<Record<CarKind, CarAnatomy>>;
  /** At the origin, axle along x, hub toward +x, sized for the hatchback. */
  readonly wheel: THREE.BufferGeometry;
}

const skinOf = (scene: THREE.Object3D): THREE.BufferGeometry => {
  let found: THREE.BufferGeometry | undefined;
  scene.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!found && mesh.isMesh) found = mesh.geometry;
  });
  if (!found) throw new Error('A car model without a mesh');
  return found;
};

let made: CarShapes | undefined;
/** Suspends until the models are in. They are the parked cars' own, so nothing new loads. */
export function useCarShapes(): CarShapes {
  const sedan = useDracoGLTF(GENERATED_ASSET_PATHS.cuteCarSedan);
  const hatchback = useDracoGLTF(GENERATED_ASSET_PATHS.cuteCarHatchback);
  const suv = useDracoGLTF(GENERATED_ASSET_PATHS.cuteCarSuv);
  const pickup = useDracoGLTF(GENERATED_ASSET_PATHS.cuteCarPickup);
  return useMemo(
    () =>
      (made ??= {
        cars: {
          sedan: openCar('sedan', skinOf(sedan.scene)),
          hatchback: openCar('hatchback', skinOf(hatchback.scene)),
          suv: openCar('suv', skinOf(suv.scene)),
          pickup: openCar('pickup', skinOf(pickup.scene)),
        },
        wheel: carWheel(skinOf(hatchback.scene)),
      }),
    [sedan, hatchback, suv, pickup]
  );
}
