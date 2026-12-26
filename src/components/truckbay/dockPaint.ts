import * as THREE from 'three';
import { applyWorldSurface } from '../../utils/worldSurface';

/**
 * Paint on the dock's iron, steel and joinery, colours in the vertices: the
 * frontage's own finish, less glossy. Its plane is flat: the 18 mm of relief
 * meant for walls bent the sky's reflection into clouds on the tall doors.
 */
export const DOCK_PAINT_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'dock-end-paint',
    vertexColors: true,
    roughness: 0.6,
    metalness: 0.112,
  }),
  'painted',
  { reliefMetres: 0.0012 }
);
