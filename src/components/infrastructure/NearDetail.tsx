/**
 * Small parts drawn only when the camera is near enough to make them out
 * (B18, B19): bolts, rollers, chain, jars, the things on a bench. The body they
 * belong to is drawn at every distance and casts the shadow; these do neither.
 */
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface NearDetailProps {
  name: string;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  /** Metres from the camera to the nearest side of the parts' own box. */
  within: number;
}

const _box = new THREE.Box3();

export function NearDetail({ name, geometry, material, within }: NearDetailProps) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ camera }) => {
    const mesh = ref.current;
    if (!mesh) return;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    // It lets go a little later than it takes hold, so a camera on the line does not flicker it.
    const away = _box
      .copy(geometry.boundingBox!)
      .applyMatrix4(mesh.matrixWorld)
      .distanceToPoint(camera.position);
    const near = away < within + (mesh.visible ? 1 : 0);
    if (near === mesh.visible) return;
    mesh.visible = near;
  });
  return (
    <mesh
      ref={ref}
      name={name}
      geometry={geometry}
      material={material}
      visible={false}
      receiveShadow
      userData={NOT_BATCHED}
      dispose={null}
    />
  );
}
const NOT_BATCHED = { noStaticBatch: true };
