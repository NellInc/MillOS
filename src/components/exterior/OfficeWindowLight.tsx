import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { EXTERIOR_LAMP_LEVEL } from './ExteriorLighting';
import { officeWindowLight } from './litOfficePanes';

/** Unlit on purpose: these are lit rooms seen through glass. It comes up with the lamps. */
const ROOMS = new THREE.MeshBasicMaterial({
  name: 'office-windows-lit',
  vertexColors: true,
  transparent: true,
  opacity: 0,
  depthWrite: false,
});

/** The two offices by the gate after dark (art endYard): one draw at night, none by day. */
export function OfficeWindowLight() {
  const geometry = useMemo(officeWindowLight, []);
  const panes = useRef<THREE.Mesh>(null);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame(() => {
    if (!panes.current) return;
    const level = THREE.MathUtils.clamp(EXTERIOR_LAMP_LEVEL.value, 0, 1);
    panes.current.visible = level > 0.02;
    ROOMS.opacity = level;
  });
  return (
    <mesh
      ref={panes}
      name="office-windows-lit"
      geometry={geometry}
      material={ROOMS}
      visible={false}
      userData={{ noStaticBatch: true, dynamic: true }}
    />
  );
}
