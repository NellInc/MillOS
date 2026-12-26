import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { DOCK_DECK } from '../../constants/dockLoading';
import { DOCK_PAINT_MATERIAL } from './dockPaint';
import { DOCK_NOW, type DockId } from './dockServiceMotion';
import {
  DOCK_PLATE,
  DOCK_SHUTTER,
  DOCK_V,
  buildDockLip,
  buildDockPlate,
  buildShutterLights,
  buildShutterPanel,
  lipPitch,
  placeShutterPanel,
  platePitch,
} from './dockDoorParts';
import { SECTIONAL_DOOR_MATERIAL } from './sectionalDoor';

/** Both docks draw the same shapes, made when the first of them is mounted and kept. */
const once = <T,>(make: () => T): (() => T) => {
  let made: T | undefined;
  return () => (made ??= make());
};
const panelShape = once(buildShutterPanel);
const lightsShape = once(buildShutterLights);
const plateShape = once(buildDockPlate);
const lipShape = once(buildDockLip);
const MOVES = { noStaticBatch: true, dynamic: true };
const STEP = 1e-5;
const place = new THREE.Object3D();

/**
 * The rolling door, in a TruckBay dock group. Seven panels ride the track one
 * after another; nothing is left across the doorway when they are up. It is
 * drawn from `DOCK_NOW`, and its matrices are written only while it moves.
 */
export function DockShutter({ dock }: { dock: DockId }) {
  const leaf = useRef<THREE.InstancedMesh>(null);
  const lights = useRef<THREE.Mesh>(null);
  const shown = useRef(-1);
  const draw = useMemo(
    () => (open: number) => {
      const mesh = leaf.current;
      if (!mesh) return;
      shown.current = open;
      for (let i = 0; i < DOCK_SHUTTER.panels; i++) {
        placeShutterPanel(i, open, place);
        mesh.setMatrixAt(i, place.matrix);
        if (i === DOCK_SHUTTER.lightPanel && lights.current) {
          lights.current.position.copy(place.position);
          lights.current.quaternion.copy(place.quaternion);
        }
      }
      // A thicker foot rail, under the bottom panel's lower edge.
      placeShutterPanel(0, open, place);
      place.translateY(-DOCK_SHUTTER.pitch / 2 + 0.04);
      place.scale.set(1.004, 0.13, 1.5);
      place.updateMatrix();
      mesh.setMatrixAt(DOCK_SHUTTER.panels, place.matrix);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingBox();
      mesh.computeBoundingSphere();
    },
    []
  );
  useLayoutEffect(() => draw(DOCK_NOW[dock].shutter), [dock, draw]);
  useFrame(() => {
    const open = DOCK_NOW[dock].shutter;
    if (Math.abs(open - shown.current) > STEP) draw(open);
  });
  return (
    <group name={`dock-shutter-${dock}`} position={[0, 0, -DOCK_V]}>
      <instancedMesh
        ref={leaf}
        args={[panelShape(), SECTIONAL_DOOR_MATERIAL, DOCK_SHUTTER.panels + 1]}
        castShadow
        receiveShadow
        userData={MOVES}
        dispose={null}
      />
      <mesh
        ref={lights}
        geometry={lightsShape()}
        material={DOCK_PAINT_MATERIAL}
        userData={MOVES}
        dispose={null}
      />
    </group>
  );
}

/** The dock plate and its lip: up, out, down on the trailer's floor (`DOCK_NOW`). */
export function DockPlate({ dock }: { dock: DockId }) {
  const plate = useRef<THREE.Mesh>(null);
  const lip = useRef<THREE.Mesh>(null);
  const shown = useRef({ tip: NaN, lip: NaN });
  const draw = useMemo(
    () => (tip: number, out: number) => {
      if (!plate.current || !lip.current) return;
      shown.current.tip = tip;
      shown.current.lip = out;
      const pitch = platePitch(tip);
      plate.current.rotation.x = pitch;
      lip.current.rotation.x = lipPitch(out, pitch);
    },
    []
  );
  useLayoutEffect(() => draw(DOCK_NOW[dock].plateTip, DOCK_NOW[dock].lip), [dock, draw]);
  useFrame(() => {
    const now = DOCK_NOW[dock];
    if (now.plateTip !== shown.current.tip || now.lip !== shown.current.lip)
      draw(now.plateTip, now.lip);
  });
  return (
    <mesh
      ref={plate}
      name={`dock-plate-${dock}`}
      geometry={plateShape()}
      material={DOCK_PAINT_MATERIAL}
      position={[0, DOCK_DECK.topY, DOCK_PLATE.hingeU]}
      receiveShadow
      userData={MOVES}
      dispose={null}
    >
      <mesh
        ref={lip}
        geometry={lipShape()}
        material={DOCK_PAINT_MATERIAL}
        position={[0, 0, DOCK_PLATE.length]}
        receiveShadow
        userData={MOVES}
        dispose={null}
      />
    </mesh>
  );
}
