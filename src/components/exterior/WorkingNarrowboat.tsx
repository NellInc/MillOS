/**
 * The mill's narrowboat, drawn (ART E8boat), in the boat's own frame: her body, her
 * tiller, the panes that light up at dusk and the lamp on her cratch. `CanalLockWorks`
 * carries the group about; the tiller here turns with the course.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { CANAL_BOAT_LAMP } from '../../constants/canalBoatShape';
import { canalTillerAngle } from '../../simulation/canalVoyage';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { applyWorldSurface } from '../../utils/worldSurface';
import { CANAL_BOAT_LANTERN_HOUSING, CANAL_BOAT_LANTERN_METAL } from '../scenery/AuthoredPropTrim';
import { canalVoyageNow } from './canalVoyageNow';
import {
  CANAL_BOAT_LANTERN,
  EXTERIOR_LAMP_LENS_MATERIAL,
  EXTERIOR_LAMP_LEVEL,
  ExteriorDownlight,
} from './ExteriorLighting';
import {
  BOAT_LAYOUT,
  createNarrowboatBody,
  createNarrowboatGlass,
  createNarrowboatTiller,
} from './narrowboat';
import { getBoatPaint } from './narrowboatPaint';

const DARK_PANE = new THREE.Color('#24343c');
const LIT_PANE = new THREE.Color('#f8d894');
const LENS = new THREE.BoxGeometry(0.16, 0.235, 0.16);

export const WorkingNarrowboat: React.FC<{
  /** Tells the water's mirror which glass is the boat's lamp. */
  lamp: React.Ref<THREE.Mesh>;
}> = ({ lamp }) => {
  const tiller = useRef<THREE.Group>(null);
  const deckLight = useGraphicsStore(
    ({ graphics }) =>
      graphics.quality !== 'low' &&
      !graphics.perfDebug.disablePunctualLights &&
      !graphics.perfDebug.disableLightingPolish
  );
  const parts = useMemo(
    () => ({
      body: createNarrowboatBody(),
      glass: createNarrowboatGlass(),
      tiller: createNarrowboatTiller(),
      // Enamel over steel and board. The finish keeps to the boat's own frame.
      paint: applyWorldSurface(
        new THREE.MeshStandardMaterial({
          name: 'canal-boat-paint',
          map: getBoatPaint(),
          vertexColors: true,
          roughness: 0.6,
          metalness: 0.04,
        }),
        'vehicle',
        { weatherWet: true }
      ),
      pane: new THREE.MeshStandardMaterial({
        name: 'canal-boat-pane',
        color: DARK_PANE,
        emissive: '#ffb858',
        emissiveIntensity: 0,
        roughness: 0.12,
        envMapIntensity: 1.3,
      }),
    }),
    []
  );
  useEffect(
    () => () => {
      parts.body.dispose();
      parts.glass.dispose();
      parts.tiller.dispose();
      parts.paint.dispose();
      parts.pane.dispose();
    },
    [parts]
  );
  useFrame(() => {
    if (tiller.current) tiller.current.rotation.y = canalTillerAngle(canalVoyageNow);
    const lit = EXTERIOR_LAMP_LEVEL.value;
    parts.pane.emissiveIntensity = 1.2 * lit;
    parts.pane.color.lerpColors(DARK_PANE, LIT_PANE, lit);
  });
  return (
    <group name="canal-working-boat">
      <mesh
        name="canal-boat-body"
        geometry={parts.body}
        material={parts.paint}
        castShadow
        receiveShadow
        dispose={null}
      />
      <mesh name="canal-boat-panes" geometry={parts.glass} material={parts.pane} dispose={null} />
      <group ref={tiller} position={[0, 0, BOAT_LAYOUT.rudder]}>
        <mesh
          name="canal-boat-tiller"
          geometry={parts.tiller}
          material={parts.paint}
          castShadow
          dispose={null}
        />
      </group>
      <group name="canal-boat-bow-lantern" position={[...CANAL_BOAT_LAMP]}>
        <mesh
          geometry={CANAL_BOAT_LANTERN_HOUSING}
          material={CANAL_BOAT_LANTERN_METAL}
          dispose={null}
        />
        <mesh
          ref={lamp}
          position={[0, -0.01, 0]}
          geometry={LENS}
          material={EXTERIOR_LAMP_LENS_MATERIAL}
          dispose={null}
        />
        {deckLight && (
          <group
            position={[...CANAL_BOAT_LANTERN.source]}
            rotation={[CANAL_BOAT_LANTERN.tilt, 0, 0]}
          >
            <ExteriorDownlight
              name="canal-boat-deck-light"
              position={[0, 0, 0]}
              intensity={CANAL_BOAT_LANTERN.intensity}
              distance={CANAL_BOAT_LANTERN.distance}
              color={CANAL_BOAT_LANTERN.color}
            />
          </group>
        )}
      </group>
    </group>
  );
};
