import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { POLYGON_OFFSET, RENDER_ORDER } from '../../constants/renderLayers';
import { millFrontageMaps } from '../../textures/brick';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';
import { lampsLightGround } from '../exterior/ValleyLamps';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import { DockLampBoard } from './DockLampBoard';
import { addDockLampBoardCase } from './dockBoardFace';
import { buildDockFittings, buildMirrorDomes, buildWallGlow } from './dockIronwork';
import { DOCK_PAINT_MATERIAL } from './dockPaint';
import type { DockId } from './dockServiceMotion';

let domes: THREE.BufferGeometry | undefined;
/** The same at both docks, so made once and kept. */
const domeShape = () => (domes ??= buildMirrorDomes());
/** Polished stainless gone a little dull: a low sun in it is a glint, not a white disc. */
const MIRROR = new THREE.MeshStandardMaterial({
  name: 'dock-mirror-dome',
  color: '#929da5',
  metalness: 0.95,
  roughness: 0.17,
  envMapIntensity: 0.8,
});
const STILL = { noStaticBatch: true };

/** How strong the lamplight is at full night. */
const GLOW_AT_NIGHT = 1.5;
let glow: THREE.MeshBasicMaterial | undefined;
/** The brick's own picture again, as light: so the joints show in the lamplight. */
const glowMaterial = () =>
  (glow ??= new THREE.MeshBasicMaterial({
    name: 'dock-wall-lamplight',
    map: millFrontageMaps().map,
    color: new THREE.Color().setScalar(GLOW_AT_NIGHT),
    vertexColors: true,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: POLYGON_OFFSET.subtle.factor,
    polygonOffsetUnits: POLYGON_OFFSET.subtle.units,
  }));

/** The two wall floods' light on the brick. Follows the yard's lamps and is not drawn by day. */
function DockWallGlow({ dock }: { dock: DockId }) {
  const mesh = useRef<THREE.Mesh>(null);
  const shape = useMemo(() => buildWallGlow(dock), [dock]);
  useEffect(() => () => shape.dispose(), [shape]);
  useFrame(() => {
    if (!mesh.current) return;
    const level = EXTERIOR_LAMP_LEVEL.value;
    // With E11 the floods light the brick themselves.
    mesh.current.visible = level > 0.002 && !lampsLightGround();
    glowMaterial().opacity = level;
  });
  return (
    <mesh
      ref={mesh}
      name="dock-wall-lamplight"
      geometry={shape}
      material={glowMaterial()}
      visible={false}
      renderOrder={RENDER_ORDER.floorMarkings}
      userData={STILL}
    />
  );
}

/** The brackets, posts and mirrors of one dock (`dockIronwork.ts`), in its TruckBay group. */
export function DockFittings({ dock, wall }: { dock: DockId; wall: boolean }) {
  const lampBoard = useArtSwitch('B8') && wall;
  const iron = useMemo(
    () => buildDockFittings(wall, lampBoard ? addDockLampBoardCase : undefined),
    [wall, lampBoard]
  );
  useEffect(() => () => iron.dispose(), [iron]);
  return (
    <group name="dock-fittings">
      <mesh
        geometry={iron}
        material={DOCK_PAINT_MATERIAL}
        // With a wall behind them they stand in its shade and the truck canopy's.
        castShadow={!wall}
        receiveShadow
        userData={STILL}
      />
      <mesh geometry={domeShape()} material={MIRROR} userData={STILL} dispose={null} />
      {wall && <DockWallGlow dock={dock} />}
      {lampBoard && <DockLampBoard dock={dock} />}
    </group>
  );
}
