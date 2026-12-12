import React, { useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { POLYGON_OFFSET, RENDER_ORDER } from '../../constants/renderLayers';
import { onVisualTerm, visualTerm } from '../../runtime/visualTerms';
import { createSiloApronWearGeometry } from './siloApronWearGeometry';

const WEAR = createSiloApronWearGeometry();
const MARK_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'silo-apron-wear-marks',
  color: '#ffffff',
  vertexColors: true,
  transparent: true,
  roughness: 0.8,
  metalness: 0,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: POLYGON_OFFSET.exteriorOverlay.factor,
  polygonOffsetUnits: POLYGON_OFFSET.exteriorOverlay.units,
});
const COVER_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'silo-apron-covers',
  color: '#ffffff',
  vertexColors: true,
  roughness: 0.55,
  metalness: 0.6,
});
visualTerm('frmSiloApronWear');

/**
 * Replaced slabs, covers, oil, damp and silt on the apron east of the silos
 * (`siloApronWear.ts`), behind `frmSiloApronWear`. Kept out of static
 * batching so the term reaches what is drawn.
 */
export const SiloApronWear: React.FC = React.memo(() => {
  const group = useRef<THREE.Group>(null);
  useLayoutEffect(
    () =>
      onVisualTerm('frmSiloApronWear', (value) => {
        if (group.current) group.current.visible = value > 0.5;
      }),
    []
  );
  return (
    <group ref={group} name="silo-apron-wear" userData={{ noStaticBatch: true }}>
      <mesh
        name="silo-apron-wear-marks"
        geometry={WEAR.marks}
        material={MARK_MATERIAL}
        renderOrder={RENDER_ORDER.floorMarkings + 1}
        receiveShadow
      />
      <mesh
        name="silo-apron-covers"
        geometry={WEAR.covers}
        material={COVER_MATERIAL}
        receiveShadow
      />
    </group>
  );
});
SiloApronWear.displayName = 'SiloApronWear';
