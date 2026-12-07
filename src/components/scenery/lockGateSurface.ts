import * as THREE from 'three';
import { getLockGateTextures } from '../../textures/scenerySurfaceMaps';

export { getLockGateTextures };

/** Seven vertical oak boards and one iron tile, shared by both gate leaves.
 * Working if grain follows each board, the damp band meets y=0.15, and metal
 * samples only the last tile. No new shader, model download or animated work.
 */
export function createLockGateSurface() {
  const { map, bumpMap } = getLockGateTextures();
  return new THREE.MeshStandardMaterial({
    name: 'lock-weathered-oak-and-iron',
    color: '#685848',
    vertexColors: true,
    map,
    bumpMap,
    bumpScale: 0.019,
    roughness: 0.44,
    metalness: 0.08,
    envMapIntensity: 1.48,
  });
}

export const LOCK_GATE_MATERIAL = createLockGateSurface();
