/** F13: the two screws of slush, turning on the render clock. Mounted with the shop's near kit only. */
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { slushScrewPlace } from './shopMachines';

/** Radians a second: slow, and the blue a little behind the red. */
const TURN = [-0.95, -0.8] as const;

export function TurningSlush({
  screws,
  material,
}: {
  screws: readonly THREE.BufferGeometry[];
  material: THREE.Material;
}) {
  const group = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const turning = group.current;
    if (!turning?.parent?.visible) return;
    for (let i = 0; i < turning.children.length; i++)
      turning.children[i].rotation.z = (clock.elapsedTime * TURN[i]) % (Math.PI * 2);
  });
  return (
    <group ref={group} name="station-slush-screws">
      {screws.map((shape, i) => (
        <mesh
          key={shape.name}
          geometry={shape}
          material={material}
          position={slushScrewPlace(i as 0 | 1)}
          receiveShadow
          dispose={null}
        />
      ))}
    </group>
  );
}
