import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import { LOW_SUN_PLASTER, lowSunOn } from '../infrastructure/lowSunWalls';

const SURFACE = 'castle-surface';

/** The castle's one material, once its model is there. */
export function castleSurface(castle: THREE.Object3D | null): THREE.MeshStandardMaterial | null {
  let found: THREE.MeshStandardMaterial | null = null;
  castle?.traverse((part) => {
    const material = (part as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (material?.name === SURFACE) found = material;
  });
  return found;
}

/** ART endView: the castle's white walls give back part of a low sun, as the mill's do. */
export function CastleLowSun() {
  const here = useRef<THREE.Group>(null);
  const surface = useRef<THREE.MeshStandardMaterial | null>(null);
  useFrame(() => {
    surface.current ??= castleSurface(here.current?.parent ?? null);
    if (surface.current) lowSunOn(surface.current.color.setScalar(1), LOW_SUN_PLASTER);
  });
  return <group ref={here} />;
}
