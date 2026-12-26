import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { RENDER_ORDER } from '../../constants/renderLayers';
import { hallBrickMaterial, hallInsideMaterial } from './hallMasonry';
import { FACTORY_GLASS_MATERIAL } from './OptimizedFactoryInfrastructure';
import {
  DOCK_END_PLANS,
  buildDockBrick,
  buildDockDoors,
  buildDockInside,
  buildDockIron,
  dockPanes,
} from './dockEndWall';
import { buried } from '../truckbay/dockDoorParts';
import { DOCK_PAINT_MATERIAL } from '../truckbay/dockPaint';
import type { DockId } from '../truckbay/dockServiceMotion';

/** Glass, without the edges its frame hides. */
const PANE = buried(new THREE.BoxGeometry(1, 1, 1), 'x', 'y');
const STILL = { noStaticBatch: true };

/**
 * One dock end of the hall (`dockEndWall.ts`): the wall, its columns, folding
 * doors and windows, in the frame of the opening it fills. The rolling door and
 * the plate move with the truck's clock and are drawn by TruckBay.
 */
export function DockEnd({ dock }: { dock: DockId }) {
  const plan = DOCK_END_PLANS[dock];
  const parts = useMemo(
    () => ({
      brick: buildDockBrick(plan),
      inside: buildDockInside(plan),
      iron: buildDockIron(plan),
      doors: buildDockDoors(plan),
    }),
    [plan]
  );
  useEffect(() => () => Object.values(parts).forEach((part) => part.dispose()), [parts]);
  const panes = useMemo(() => dockPanes(plan), [plan]);
  const glass = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = glass.current;
    if (!mesh) return;
    const place = new THREE.Object3D();
    panes.forEach((pane, index) => {
      place.position.set(...pane.position);
      place.rotation.set(0, pane.yaw, 0);
      place.scale.set(...pane.size);
      place.updateMatrix();
      mesh.setMatrixAt(index, place.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
  }, [panes]);
  return (
    <group name={`dock-end-${dock}`}>
      <mesh
        geometry={parts.brick}
        material={hallBrickMaterial()}
        castShadow
        receiveShadow
        userData={STILL}
      />
      <mesh
        geometry={parts.inside}
        material={hallInsideMaterial()}
        receiveShadow
        userData={STILL}
      />
      <mesh
        geometry={parts.iron}
        material={DOCK_PAINT_MATERIAL}
        castShadow
        receiveShadow
        userData={STILL}
      />
      <mesh geometry={parts.doors} material={DOCK_PAINT_MATERIAL} receiveShadow userData={STILL} />
      <instancedMesh
        ref={glass}
        args={[PANE, FACTORY_GLASS_MATERIAL, panes.length]}
        renderOrder={RENDER_ORDER.default}
        userData={STILL}
        dispose={null}
      />
    </group>
  );
}
