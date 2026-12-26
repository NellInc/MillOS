import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { POLYGON_OFFSET, RENDER_ORDER } from '../../constants/renderLayers';
import { getPackingFlour } from '../../textures/packingFlour';
import { createPackingFlourGeometry } from './packingFlourGeometry';

/**
 * Flour on the packing floor (B4), in the place of the packers' old dust rings:
 * one flat mesh, one draw, lit like the floor it lies on, never written to depth.
 */
export function PackingFlour() {
  const geometry = useMemo(createPackingFlourGeometry, []);
  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        name: 'packing-floor-flour',
        map: getPackingFlour(),
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        roughness: 1,
        metalness: 0,
        envMapIntensity: 0.8,
        polygonOffset: true,
        polygonOffsetFactor: POLYGON_OFFSET.standard.factor,
        polygonOffsetUnits: POLYGON_OFFSET.standard.units,
      }),
    []
  );
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material]
  );
  return (
    <mesh
      name="packing-floor-flour"
      geometry={geometry}
      material={material}
      matrixAutoUpdate={false}
      renderOrder={RENDER_ORDER.floorDeposits}
      receiveShadow
      raycast={() => null}
    />
  );
}
