import * as THREE from 'three';
import { MILL_BRICK_SHEET, millBrickMap, millBrickNormal } from '../../textures/millBrick';
import {
  FLAG_SHEET,
  platformFlagsMap,
  platformFlagsNormal,
  ROOF_SHEET,
  stationRoofMap,
  stationRoofNormal,
} from '../../textures/stationSurfaces';
import { PROCEDURAL_TEXTURES } from '../../utils/sharedMaterials';
import { createColorDataTexture } from '../../utils/textureGenerator';
import { applyWorldSurface } from '../../utils/worldSurface';
import { metreTiled } from './railwayGeometry';

/**
 * The finished station's five surfaces (finStation). None of them carries rain
 * runs: on a kept building they read as scratches. Dirt lies where the geometry
 * puts it (`weathered` in stationFinish.ts).
 */
export function stationFinishMaterials() {
  const { width, height } = MILL_BRICK_SHEET;
  // The mill's own brick: the railway bought from the same yard.
  const brick = applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'station-brick',
      vertexColors: true,
      map: metreTiled(millBrickMap(), width, height),
      normalMap: metreTiled(millBrickNormal(), width, height),
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughness: 0.86,
      metalness: 0,
    }),
    'masonry',
    { lichen: 0.06, streak: 0, macro: 0.11, meso: 0.04, reliefMetres: 0.004, weatherWet: true }
  );
  // Painted lime render: one even coat, only its trowel marks. Its picture is one
  // white point, so that it is drawn by the brick's program (one pipeline state less).
  const render = applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'station-render',
      vertexColors: true,
      // Over the walls' yellow tint: a warm cream, less yellow than that. Linear.
      color: new THREE.Color(0.88, 0.87, 0.96),
      map: createColorDataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1),
      normalMap: metreTiled(PROCEDURAL_TEXTURES.stuccoNormal, 2.2),
      normalScale: new THREE.Vector2(0.14, 0.14),
      roughness: 0.82,
      metalness: 0,
    }),
    'masonry',
    {
      lichen: 0,
      streak: 0,
      damp: 0,
      grime: 0,
      dust: 0.08,
      macro: 0.045,
      meso: 0.02,
      reliefMetres: 0.003,
    }
  );
  const roof = applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'station-roof',
      vertexColors: true,
      map: metreTiled(stationRoofMap(), ROOF_SHEET.width, ROOF_SHEET.height),
      normalMap: metreTiled(stationRoofNormal(), ROOF_SHEET.width / 2, ROOF_SHEET.height / 2),
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: 0.8,
      metalness: 0,
      // The boards under it hide its back; the open ends of the ridge show theirs.
      side: THREE.DoubleSide,
    }),
    'masonry',
    { lichen: 0.14, streak: 0, macro: 0.13, meso: 0.05, reliefMetres: 0.004, weatherWet: true }
  );
  const paving = applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'station-paving',
      color: '#fff4e4',
      vertexColors: true,
      map: metreTiled(platformFlagsMap(), FLAG_SHEET),
      normalMap: metreTiled(platformFlagsNormal(), FLAG_SHEET),
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughness: 0.84,
      metalness: 0,
    }),
    'paving',
    { lichen: 0, macro: 0.13, weatherWet: true, wetPools: 0.8 }
  );
  const paint = applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'station-paint',
      vertexColors: true,
      roughness: 0.42,
      metalness: 0,
      envMapIntensity: 1.28,
    }),
    'painted',
    { streak: 0, macro: 0.06, meso: 0.045, reliefMetres: 0.004, grime: 0.16, weatherWet: true }
  );
  return { brick, render, roof, paving, paint };
}
