import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group } from 'three';
import { BAKERY, MEADOW_HOME_START, MEADOW_ROW } from '../../constants/meadowWay';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { artOn } from '../../runtime/artSwitches';
import { visualTerm } from '../../runtime/visualTerms';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { servingZ, useLoafPlace } from '../../stores/meadowLoaf';
import { firstPersonPose } from '../../utils/firstPersonPose';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';
import { WorkerModel } from '../models/WorkerModel';
import { getWorkerAppearance, type WorkerMotionState } from '../workers/workerTypes';
import { BakerySacks } from './BakerySacks';
import { LampLitPerson } from './lampLitPerson';
import { makeBakehouse } from './meadowBakehouse';

const light = visualTerm('journeyLight');
let fixtures: ReturnType<typeof makeBakehouse> | undefined;
const bakerX = BAKERY.counter - 1;
/** With F7 the shop window is as open to the eye as the doorway. */
const WINDOWED = artOn('F7');
const seenTo = WINDOWED ? BAKERY.end : BAKERY.right;

export function BakeryCounter() {
  const staff = useRef<Group>(null);
  const shop = useRef<Group>(null);
  const bakehouse = (fixtures ??= makeBakehouse());
  const reduced = useReducedMotion();
  const place = useLoafPlace();
  useLayoutEffect(() => {
    bakehouse.setLoaf(place === 'tray');
  }, [bakehouse, place]);
  const appearance = useMemo(() => getWorkerAppearance('Baker', '#b57d48', 'daily-loaf'), []);
  const motion = useMemo<WorkerMotionState>(
    () => ({
      activity: 'working',
      phase: 2.1,
      enabled: false,
      groundSpeed: 0,
      seated: false,
      animationInterval: 1 / 24,
    }),
    []
  );
  const lampLit = useMemo(() => (WINDOWED ? new LampLitPerson(14, 0.42) : null), []);
  useFrame(({ camera, scene }) => {
    if (!staff.current || !shop.current) return;
    const { x, y, z } = camera.position;
    // Only the open doorway can see into the bakehouse from outside.
    const dx = x - bakerX;
    const sight =
      dx > 0 ? servingZ + ((z - servingZ) * (MEADOW_ROW.front - bakerX)) / dx : servingZ;
    const near =
      dx * dx + (z - servingZ) ** 2 < 900 &&
      y < 5 &&
      (x <= MEADOW_ROW.front || (sight > BAKERY.left - 1 && sight < seenTo + 1));
    // The full length of the dresser is visible through the same opening
    // from a wider angle than the baker alone. Keep it until both ends clear.
    const spread = x <= MEADOW_ROW.front ? 0 : (3 * (x - MEADOW_ROW.front)) / dx;
    shop.current.visible =
      x >= MEADOW_ROW.back &&
      (x <= MEADOW_ROW.front ||
        // The bread stands out over the pavement, so nobody in the lane is beside it.
        (WINDOWED
          ? Math.hypot(x - MEADOW_ROW.front, z - servingZ) < 130
          : sight + spread > BAKERY.left - 1 && sight - spread < BAKERY.right + 1));
    bakehouse.material.lightMapIntensity = 6.2 * light.value;
    staff.current.visible = near;
    if (!near) {
      motion.enabled = false;
      return;
    }
    lampLit?.update(staff.current, scene, EXTERIOR_LAMP_LEVEL.value);
    const game = useGameSimulationStore.getState();
    motion.enabled =
      !reduced &&
      game.gameSpeed > 0 &&
      game.isTabVisible &&
      !game.emergencyActive &&
      !game.emergencyDrillMode;
    const customer = firstPersonPose;
    const serving =
      customer.active &&
      customer.x > bakerX &&
      customer.x < MEADOW_ROW.front &&
      customer.z > BAKERY.left &&
      customer.z < BAKERY.end;
    const dxCustomer = customer.x - bakerX;
    const dzCustomer = servingZ - customer.z;
    const distance = Math.hypot(dxCustomer, dzCustomer);
    // Lower and slide the tray when tending the counter. Offer it once the
    // customer reaches the display, then return to work after the handoff.
    motion.workVariant = serving && distance < 2.6 && place === 'tray' ? 'serve' : undefined;
    motion.encounterPitch = serving
      ? Math.max(-0.44, Math.min(0.44, Math.atan2(1.59 * appearance.heightScale - y, distance)))
      : 0;
    motion.encounterId = serving ? (place === 'bag' ? 'loaf-picked-up' : 'loaf-customer') : null;
    motion.attentionYaw = serving
      ? Math.max(-0.88, Math.min(0.88, Math.atan2(dzCustomer, dxCustomer)))
      : 0;
  });
  return (
    <group name="daily-loaf" userData={{ noStaticBatch: true }}>
      <group ref={shop}>
        <mesh
          name="bakery-fittings"
          geometry={bakehouse.geometry}
          material={bakehouse.material}
          receiveShadow
        />
        {WINDOWED && <BakerySacks />}
        <group ref={staff} position={[bakerX, 0, servingZ]} rotation-y={Math.PI / 2}>
          <WorkerModel appearance={appearance} motion={motion} />
        </group>
      </group>
      {place === 'home' && (
        <group
          name="bread-parcel"
          position={[MEADOW_ROW.front + 0.079, 0.103, MEADOW_HOME_START[1] + 1.1]}
        >
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.146, 0.2, 0.45]} />
            <meshStandardMaterial color="#cba367" />
          </mesh>
          <mesh>
            <boxGeometry args={[0.15, 0.206, 0.08]} />
            <meshStandardMaterial color="#235a57" />
          </mesh>
        </group>
      )}
    </group>
  );
}
