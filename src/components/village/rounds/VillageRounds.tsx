/**
 * THE COURIER'S ROUND, drawn (art entry C12): what is on the cart, what is in her hands,
 * and what lies at the doors. Three meshes at most, on a material the market has already.
 *
 * Who is where is `simulation/villageRounds.ts`; `CommunityLife` has set the hour, the
 * courier's place and the cart's by the time this runs.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  atTheDoors,
  courierRound,
  DROPS,
  type CourierRound,
} from '../../../simulation/villageRounds';
import { MARKET_MATERIAL } from '../../market/marketThings';
import type { DeliveryHandcartPose } from '../../scenery/CommunityTransit';
import { heldAt, type Held } from './roundsHands';
import { roundsThings } from './roundsThings';

/** Set by `CommunityLife` each frame: the shown hour, and where the courier stands and faces. */
export interface RoundsNow {
  hour: number;
  x: number;
  z: number;
  yaw: number;
}

/** The first and the last of the doorsteps, and how far off a parcel is still a parcel. */
const MIDDLE = new THREE.Vector3(
  DROPS[0].step[0] + 3,
  0,
  (DROPS[0].step[1] + DROPS[DROPS.length - 1].step[1]) / 2
);
const SEEN = 75;
const NEAR = 30;

export function VillageRounds({ now, cart }: { now: RoundsNow; cart: DeliveryHandcartPose }) {
  const things = useMemo(roundsThings, []);
  const load = useRef<THREE.Mesh>(null);
  const held = useRef<THREE.Mesh>(null);
  const steps = useRef<THREE.Mesh>(null);
  const keeps = useMemo(
    () => ({
      round: {} as CourierRound,
      held: { x: 0, y: 0, z: 0, turn: 0 } as Held,
      eye: new THREE.Vector3(),
      ray: new THREE.Vector3(),
      shown: 0,
      hour: Number.NaN,
    }),
    []
  );
  useFrame(({ camera }) => {
    const { hour } = now;
    const round = courierRound(hour, keeps.round);
    if (load.current) {
      const mesh = load.current;
      mesh.visible = cart.visible && !!round;
      if (mesh.visible && round) {
        mesh.position.set(...(cart.position as [number, number, number]));
        mesh.rotation.set(cart.tilt ?? 0, cart.rotation, 0, 'YXZ');
        things.load.geometry.setDrawRange(0, things.load.upTo[round.aboard]);
      }
    }
    if (held.current) {
      const mesh = held.current;
      mesh.visible = !!round && round.held >= 0;
      if (round && mesh.visible) {
        const { x, y, z, turn } = heldAt(round, round.held, keeps.held);
        const s = Math.sin(now.yaw);
        const c = Math.cos(now.yaw);
        mesh.geometry = things.held[round.held];
        mesh.position.set(now.x + x * c + z * s, y, now.z - x * s + z * c);
        mesh.rotation.y = now.yaw + turn;
      }
    }
    if (steps.current) {
      const mesh = steps.current;
      const eye = camera.getWorldPosition(keeps.eye);
      const lie = atTheDoors(hour);
      // Taken in while nobody is looking: what is in view close by stays until the eye is elsewhere.
      const jumped = !(Math.abs(hour - keeps.hour) < 0.05);
      if (lie >= keeps.shown || jumped || !looksAt(camera, eye, keeps.shown - 1, keeps.ray))
        keeps.shown = lie;
      keeps.hour = hour;
      mesh.visible = keeps.shown > 0 && eye.distanceTo(MIDDLE) < SEEN;
      if (mesh.visible) things.steps.geometry.setDrawRange(0, things.steps.upTo[keeps.shown]);
    }
  });
  const mesh = { material: MARKET_MATERIAL, castShadow: true, receiveShadow: true, dispose: null };
  return (
    <group name="village-rounds" userData={{ noStaticBatch: true, dynamic: true }}>
      <mesh
        ref={load}
        name="courier-cart-load"
        visible={false}
        geometry={things.load.geometry}
        {...mesh}
      />
      <mesh ref={held} name="courier-in-hand" visible={false} geometry={things.held[0]} {...mesh} />
      <mesh
        ref={steps}
        name="courier-doorsteps"
        visible={false}
        geometry={things.steps.geometry}
        {...mesh}
      />
    </group>
  );
}

/** Whether the eye is near a doorstep and turned to it. */
function looksAt(camera: THREE.Camera, eye: THREE.Vector3, index: number, ray: THREE.Vector3) {
  const { step } = DROPS[index];
  const x = step[0] - eye.x;
  const z = step[1] - eye.z;
  const far = Math.hypot(x, z);
  if (far > NEAR) return false;
  camera.getWorldDirection(ray);
  return (ray.x * x + ray.z * z) / (far || 1) > 0.5;
}
