import * as THREE from 'three';
import {
  ALLOTMENT_ATLAS_SIZE,
  ALLOTMENT_TILES,
  getAllotmentTextures,
  type AllotmentSurface,
} from '../../textures/scenerySurfaceMaps';

export { ALLOTMENT_TILES, getAllotmentTextures, type AllotmentSurface };
const SIZE = ALLOTMENT_ATLAS_SIZE;
export const ALLOTMENT_TEXTURES = getAllotmentTextures();

export const ALLOTMENT_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'allotment-vegetables-and-joinery',
  vertexColors: true,
  map: ALLOTMENT_TEXTURES.map,
  roughnessMap: ALLOTMENT_TEXTURES.detail,
  bumpMap: ALLOTMENT_TEXTURES.detail,
  bumpScale: 0.00065,
  roughness: 1,
  metalness: 0,
});

/** Preserve native leaf/root UV orientation, then isolate it inside its island.
 * Working if the returned plot still merges as one material, with no plant draws.
 */
export function finishAllotmentSurface(geometry: THREE.BufferGeometry, kind: AllotmentSurface) {
  const uv = geometry.getAttribute('uv'),
    [left, bottom, right, top] = ALLOTMENT_TILES[kind];
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(
      i,
      (left + THREE.MathUtils.clamp(uv.getX(i), 0, 1) * (right - left) + 0.5) / SIZE,
      (bottom + THREE.MathUtils.clamp(uv.getY(i), 0, 1) * (top - bottom) + 0.5) / SIZE
    );
  }
  geometry.userData.allotmentSurface = kind;
}

export function neutralAllotmentSurface(geometry: THREE.BufferGeometry) {
  if (geometry.userData.allotmentSurface) return;
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 32 / SIZE, 32 / SIZE);
}
