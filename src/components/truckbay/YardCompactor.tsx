import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { registerAnimation, unregisterAnimation } from './animationSystem';
import { applyWorldSurface } from '../../utils/worldSurface';
import {
  balerRamHeight,
  createBalerRamGeometry,
  createYardCompactorGeometry,
} from './yardCompactorCraft';

let shared: {
  body: THREE.BufferGeometry;
  ram: THREE.BufferGeometry;
  paint: THREE.MeshStandardMaterial;
} | null = null;

/** Both balers draw one set of parts, made when the first is mounted. */
function balerParts() {
  shared ??= {
    body: createYardCompactorGeometry(),
    ram: createBalerRamGeometry(),
    paint: applyWorldSurface(
      new THREE.MeshStandardMaterial({
        name: 'yard-baler-paint',
        vertexColors: true,
        roughness: 0.66,
        metalness: 0,
      }),
      'painted',
      { grimeHeight: 1.1 }
    ),
  };
  return shared;
}

/** Centre of the sign plate on the header, a hair in front of it. */
export const BALER_LABEL_AT: [number, number, number] = [0, 2.24, 1.016];

/** The yard's cardboard baler (B10), in place of `CardboardCompactor`'s painted box. */
export const YardCompactor: React.FC<{
  position: [number, number, number];
  rotation?: number;
  /** The bay's own lettering, which it hides from afar. */
  label?: React.ReactNode;
}> = ({ position, rotation = 0, label }) => {
  const { body, ram, paint } = balerParts();
  const ramRef = useRef<THREE.Mesh>(null);
  const [x, , z] = position;
  // The yard's own animation clock: it holds with a safety stop and with reduced motion.
  useEffect(() => {
    const id = `yard-baler-${x}-${z}`;
    registerAnimation(id, 'custom', null, {}, (time) => {
      if (ramRef.current) ramRef.current.position.y = balerRamHeight(time);
    });
    return () => unregisterAnimation(id);
  }, [x, z]);
  return (
    <group name="yard-baler" position={position} rotation={[0, rotation, 0]}>
      <mesh geometry={body} material={paint} castShadow receiveShadow dispose={null} />
      <mesh
        ref={ramRef}
        position={[0, balerRamHeight(0), 0]}
        geometry={ram}
        material={paint}
        receiveShadow
        userData={{ noStaticBatch: true }}
        dispose={null}
      />
      {label}
    </group>
  );
};
