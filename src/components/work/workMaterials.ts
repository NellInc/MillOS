import * as THREE from 'three';
import { applyWorldSurface } from '../../utils/worldSurface';

/** Painted, wooden and woven things at the work posts (art entry C1). */
export const WORK_PAINT = applyWorldSurface(
  new THREE.MeshStandardMaterial({ name: 'work-things', vertexColors: true, roughness: 0.55 }),
  'painted',
  { indoorBounce: 0.85, reliefMetres: 0 }
);
export const WORK_METAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'work-metal',
    vertexColors: true,
    roughness: 0.3,
    metalness: 0.8,
    envMapIntensity: 1.1,
  }),
  'metal',
  { indoorBounce: 0.85 }
);
