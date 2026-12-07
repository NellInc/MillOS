import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { createNissenHutFallbackGeometries } from './nissenHutFallbackGeometry';

const NISSEN_FALLBACK_GEOS = {
  door: new THREE.PlaneGeometry(1.5, 2),
  base: new THREE.BoxGeometry(1, 1, 1),
};
const NISSEN_FALLBACK_MATERIALS = {
  shell: new THREE.MeshStandardMaterial({
    color: '#6b7280',
    roughness: 0.44,
    metalness: 0.78,
    envMapIntensity: 1.05,
  }),
  caps: new THREE.MeshStandardMaterial({ color: '#5a6268', roughness: 0.66 }),
  door: new THREE.MeshStandardMaterial({ color: '#3e2723', roughness: 0.72 }),
  base: new THREE.MeshStandardMaterial({ color: '#4a4a4a', roughness: 0.8 }),
};

/** Loading/error shell: one set of matched end faces, with the current palette. */
export function NissenHutFallback({ length }: { length: number }) {
  const geometries = useMemo(() => createNissenHutFallbackGeometries(length), [length]);
  useEffect(
    () => () => {
      geometries.shell.dispose();
      geometries.caps.dispose();
    },
    [geometries]
  );
  return (
    <group name="nissen-hut-fallback">
      <mesh material={NISSEN_FALLBACK_MATERIALS.shell} castShadow receiveShadow dispose={null}>
        <primitive object={geometries.shell} attach="geometry" dispose={null} />
      </mesh>
      <mesh material={NISSEN_FALLBACK_MATERIALS.caps} castShadow receiveShadow dispose={null}>
        <primitive object={geometries.caps} attach="geometry" dispose={null} />
      </mesh>
      <mesh
        position={[0, 1, -length / 2 - 0.05]}
        rotation={[0, Math.PI, 0]}
        geometry={NISSEN_FALLBACK_GEOS.door}
        material={NISSEN_FALLBACK_MATERIALS.door}
        dispose={null}
      />
      <mesh
        position={[0, 0.1, 0]}
        scale={[5.2, 0.2, length + 0.4]}
        geometry={NISSEN_FALLBACK_GEOS.base}
        material={NISSEN_FALLBACK_MATERIALS.base}
        receiveShadow
        dispose={null}
      />
    </group>
  );
}
