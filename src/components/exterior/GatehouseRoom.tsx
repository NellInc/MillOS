import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RENDER_ORDER } from '../../constants/renderLayers';
import { EXTERIOR_LAMP_LEVEL } from './ExteriorLighting';
import { gatehouseGlass, gatehouseRoom } from './gatehouse';

/** Unlit on purpose: its light is in its colours, as its windows and its lamps leave it. */
const ROOM = new THREE.MeshBasicMaterial({ name: 'gatehouse-room', vertexColors: true });
/** From here on, in metres, a mug on the desk is about a pixel. */
const FAR = 95;
const middle = new THREE.Vector3();
const GLASS = new THREE.MeshStandardMaterial({
  name: 'gatehouse-glass',
  color: '#263c48',
  transparent: true,
  opacity: 0.3,
  metalness: 0.1,
  roughness: 0.06,
  envMapIntensity: 1.5,
  depthWrite: false,
});

/** The gatekeeper's room and its glass (art finYard), in the booth's own frame. */
export function GatehouseRoom() {
  const room = useMemo(gatehouseRoom, []);
  const glass = useMemo(gatehouseGlass, []);
  const shown = useRef(-1);
  const inside = useRef<THREE.Mesh>(null);
  useEffect(
    () => () => {
      room.geometry.dispose();
      glass.dispose();
    },
    [room, glass]
  );
  useFrame(({ camera }) => {
    if (inside.current) {
      const away = middle.setFromMatrixPosition(inside.current.matrixWorld);
      const far = away.distanceToSquared(camera.position) > FAR * FAR;
      room.geometry.setDrawRange(0, far ? room.lining : Infinity);
    }
    // The colours are mixed again only when the lamps have changed enough to be seen.
    const level = Math.round(THREE.MathUtils.clamp(EXTERIOR_LAMP_LEVEL.value, 0, 1) * 24) / 24;
    if (level === shown.current) return;
    shown.current = level;
    const colour = room.geometry.getAttribute('color') as THREE.BufferAttribute;
    const { day, night } = room;
    const left = (1 - level) * (1 - level);
    for (let i = 0; i < day.length; i++) colour.array[i] = day[i] * left + night[i] * level;
    colour.needsUpdate = true;
  });
  return (
    <>
      <mesh
        ref={inside}
        name="gatehouse-room"
        geometry={room.geometry}
        material={ROOM}
        userData={{ noStaticBatch: true, dynamic: true }}
      />
      <mesh
        name="gatehouse-glass"
        geometry={glass}
        material={GLASS}
        renderOrder={RENDER_ORDER.vehicleGlass}
        userData={{ noStaticBatch: true }}
      />
    </>
  );
}
