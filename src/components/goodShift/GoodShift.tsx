/**
 * A good shift, noticed (art entry C14): the mill's flag over the clock, and the two short
 * notes of a lorry worth waving off. The dock hand's thumb is in `market/AtTheirWork.tsx`,
 * the lorry's lamps in the truck bay, and the bread in `MarketLoaves.tsx`.
 */
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { playLorryNotes } from '../../audio/lorryNotes';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { DOCK_THANKS, NOTES } from '../../simulation/goodShift/dockThanks';
import { flagAt } from '../../simulation/goodShift/goodShift';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';
import { buildFlags } from '../scenery/clothFlag';
import { WindDriver } from '../scenery/WindDriver';
import { FLAG_CLIMB, MILL_FLAG } from './millFlag';

const HALL = SITE_LAYOUT.factory.bounds;
/** After dark the open lantern below lights it. */
const LAMPLIGHT = 0.7;
/** Brick on every side: where the cloth is drawn once, before it is wanted, so that it never makes a frame wait. */
const TUCKED = -20;

export function GoodShift() {
  const flag = useMemo(() => {
    const mesh = buildFlags(MILL_FLAG);
    // A shadow some fifty metres below it is not worth a second shader.
    mesh.castShadow = false;
    // Only its own pole could shade it, in a hard dark band wherever a fold lies along the sun.
    mesh.receiveShadow = false;
    const cloth = mesh.material as THREE.MeshStandardMaterial;
    cloth.emissive.set('#ffd9a0');
    cloth.emissiveMap = cloth.map;
    cloth.emissiveIntensity = 0;
    mesh.position.y = TUCKED;
    mesh.userData.drawn = false;
    mesh.onAfterRender = () => {
      mesh.userData.drawn = true;
    };
    return { mesh, cloth, open: cloth.userData.open as { value: number } };
  }, []);
  useEffect(
    () => () => {
      flag.cloth.dispose();
      flag.mesh.customDepthMaterial?.dispose();
      flag.mesh.geometry.dispose();
      flag.mesh.dispose();
    },
    [flag]
  );
  const now = useRef({ climb: 0, open: 0, heard: true });
  const right = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ camera }) => {
    const { mesh, cloth, open } = flag;
    const { orders, elapsedMinutes } = useOperationsCampaignStore.getState();
    const { gameDay, gameTime } = useGameSimulationStore.getState();
    flagAt(orders, elapsedMinutes, gameDay * 24 + gameTime, now.current);
    const { climb } = now.current;
    open.value = now.current.open;
    mesh.visible = climb > 0 || !mesh.userData.drawn;
    mesh.position.y = climb > 0 ? (climb - 1) * FLAG_CLIMB : TUCKED;
    cloth.emissiveIntensity = LAMPLIGHT * EXTERIOR_LAMP_LEVEL.value;

    const { since, x, y, z } = DOCK_THANKS;
    const due = since >= NOTES.at[0];
    if (due && !now.current.heard) {
      const { position } = camera;
      const [dx, dz] = [x - position.x, z - position.z];
      const away = Math.hypot(dx, y - position.y, dz);
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      playLorryNotes({
        distance: away,
        pan: ((dx * right.x + dz * right.z) / Math.max(away, 1)) * 0.7,
        indoors:
          position.y < HALL.maxY &&
          Math.abs(position.x) < HALL.maxX &&
          Math.abs(position.z) < HALL.maxZ,
        apart: NOTES.at[1] - NOTES.at[0],
        long: NOTES.long,
      });
    }
    now.current.heard = due;
  });

  return (
    <group name="good-shift" userData={{ dynamic: true, noStaticBatch: true }}>
      <WindDriver />
      <primitive object={flag.mesh} dispose={null} />
    </group>
  );
}
