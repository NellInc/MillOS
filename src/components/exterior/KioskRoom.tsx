import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { kioskRoom } from './kioskRoomShapes';

/** Unlit on purpose: its light is in its colours, as its own lamps leave it. */
const ROOM = new THREE.MeshBasicMaterial({ name: 'kiosk-room', vertexColors: true });
/** Metres past which the hatch is a dark line. */
const SEEN = 60;
const at = new THREE.Vector3();

/** The lit room behind the Pondside Cafe's hatch (art entry C10): one draw, close by. */
export function KioskRoom() {
  const mesh = useRef<THREE.Mesh>(null);
  const room = useMemo(kioskRoom, []);
  useEffect(() => () => room.dispose(), [room]);
  useFrame(({ camera }) => {
    if (mesh.current)
      mesh.current.visible = camera.position.distanceTo(mesh.current.getWorldPosition(at)) < SEEN;
  });
  return (
    <mesh
      ref={mesh}
      name="kiosk-room"
      geometry={room}
      material={ROOM}
      userData={{ noStaticBatch: true }}
      dispose={null}
    />
  );
}
