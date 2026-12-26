import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { ForkliftCabTier } from '../../constants/forkliftCab';
import { DECAL_OFFSET } from '../../constants/renderLayers';
import { artOn } from '../../runtime/artSwitches';
import { FORKLIFT_FLEET_TAGS } from '../../stores/forkliftDriveStore';
import { applyWorldSurface } from '../../utils/worldSurface';
import { forkliftNumberGeometry } from './forkliftDigits';

let paint: THREE.MeshStandardMaterial | null = null;
const getPaint = () =>
  (paint ??= applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'forklift-number-paint',
      // ART D14: the badge's colours are in the shape; so is the number's ink with it on.
      color: artOn('D14') ? '#ffffff' : '#1c2023',
      vertexColors: artOn('D14'),
      roughness: 0.55,
      polygonOffset: true,
      polygonOffsetFactor: DECAL_OFFSET.forklift.factor,
      polygonOffsetUnits: DECAL_OFFSET.forklift.units,
    }),
    'vehicle'
  ));

/** The number at the end of its fleet tag (`FLT01`), painted on both flanks and the tail (art B8). */
export const ForkliftNumber: React.FC<{ id: string; tier: ForkliftCabTier }> = ({ id, tier }) => {
  const text = /\d+$/.exec(FORKLIFT_FLEET_TAGS[id] ?? '')?.[0];
  const geometry = useMemo(
    () => (text ? forkliftNumberGeometry(text, tier, artOn('D14')) : null),
    [text, tier]
  );
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (!geometry) return null;
  return (
    <mesh
      name="forklift-number"
      geometry={geometry}
      material={getPaint()}
      receiveShadow
      dispose={null}
    />
  );
};
