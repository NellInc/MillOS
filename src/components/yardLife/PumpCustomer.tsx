/**
 * Whoever has stopped for petrol (art entry D7): out of the car, the nozzle
 * across, in to pay, back, and away (`pumpVisit.ts`). Runs on the traffic's own
 * seconds at the pump, so a stop or a pause holds them with everything else.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { EXTERIOR_LAYERS } from '../../constants/renderLayers';
import type { PresentedClock } from '../../simulation/presentedClock';
import {
  createPumpVisit,
  FILLER,
  PUMP_NOZZLE,
  PUMP_SWIVEL,
  PUMP_VISIT_TIMES,
  samplePumpVisit,
} from '../../simulation/pumpVisit';
import { VALLEY_FLEET } from '../../simulation/vehicles/valleyTraffic';
import { createCrewPose } from '../../simulation/yardCrew';
import { WorkerModel } from '../models/WorkerModel';
import { getWorkerAppearance } from '../workers/workerTypes';
import { dressKey, useWinterDress, winterDress } from '../workers/winterDress';
import { createMotion, placeExtra, type Extra } from './peopleOnFoot';
import { findRightArm, holdWithRightHand, type RightArm } from './oneHand';
import { bendHose, cradleGeometry, fillerGeometry, hoseGeometry, nozzleGeometry } from './pumpHose';
import { CAR_PLANS, type CarKind } from './valleyCars';
import type { ValleyNow } from './ValleyTraffic';

const GROUND = EXTERIOR_LAYERS.ground;
/** Close enough to see a hose. */
const SEEN = 70;
const PUMP_METAL = new THREE.MeshStandardMaterial({
  name: 'valley-pump-metal',
  vertexColors: true,
  roughness: 0.5,
  metalness: 0.25,
});
const PUMP_RUBBER = new THREE.MeshStandardMaterial({
  name: 'valley-pump-hose',
  color: '#1b1d1d',
  roughness: 0.62,
});
/** The nozzle in its cradle: spout down. In the car: spout into the filler. */
const STOWED = new THREE.Quaternion().setFromEuler(new THREE.Euler(1.05, 0, 0));
const FILLING = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, Math.PI, 0, 'YXZ'));
/** The same two as whoever carries it has them: about their own feet, before them and after. */
const [TAKEN, SET_DOWN] = [PUMP_VISIT_TIMES.takes + 1, PUMP_VISIT_TIMES.fills + 1].map((t) => {
  const { x, z, yaw } = samplePumpVisit(t, createPumpVisit());
  return { x, z, turn: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)) };
});
const inHand = (at: THREE.Vector3, how: THREE.Quaternion, body: typeof TAKEN) => {
  const undo = body.turn.clone().invert();
  return {
    at: at
      .clone()
      .sub(new THREE.Vector3(body.x, 0, body.z))
      .applyQuaternion(undo),
    how: undo.clone().multiply(how),
  };
};
const REST = new THREE.Vector3(PUMP_NOZZLE.x, PUMP_NOZZLE.y, PUMP_NOZZLE.z);
/** The grip, a spout's length off the car's side. */
const IN_CAR = new THREE.Vector3(FILLER.x, FILLER.y + 0.07, FILLER.z + 0.24);
const FROM_PUMP = inHand(REST, STOWED, TAKEN);
const TO_WING = inHand(IN_CAR, FILLING, SET_DOWN);
const tail = new THREE.Vector3();
const grip = new THREE.Vector3();
const fingers = new THREE.Vector3();
const palm = new THREE.Vector3();
const facing = new THREE.Quaternion();
const Y = new THREE.Vector3(0, 1, 0);
const smooth = THREE.MathUtils.smoothstep;

export function PumpCustomer({
  clock,
  now,
  people,
  reducedMotion,
}: {
  clock: PresentedClock;
  now: { current: ValleyNow };
  people: boolean;
  reducedMotion: boolean;
}) {
  const visit = useMemo(createPumpVisit, []);
  const extra = useMemo<Extra>(
    () => ({
      appearance: {
        ...getWorkerAppearance('Passenger', '#7a5a48', 'valley-motorist'),
        tool: 'none',
      },
      motion: {
        ...createMotion(4.2),
        seat: { amount: 0, support: 0, x: 0, z: 0, yaw: 0 },
      },
      pose: createCrewPose(),
    }),
    []
  );
  const seat = useRef(extra.motion.seat!).current;
  const shapes = useMemo(
    () => ({
      hose: hoseGeometry(),
      nozzle: nozzleGeometry(),
      filler: fillerGeometry(),
      cradle: cradleGeometry(
        [PUMP_SWIVEL.x, PUMP_SWIVEL.y, PUMP_SWIVEL.z],
        [PUMP_NOZZLE.x, PUMP_NOZZLE.y, PUMP_NOZZLE.z]
      ),
    }),
    []
  );
  useEffect(() => () => Object.values(shapes).forEach((g) => g.dispose()), [shapes]);
  const root = useRef<THREE.Group>(null);
  const kit = useRef<THREE.Group>(null);
  const nozzle = useRef<THREE.Mesh>(null);
  const filler = useRef<THREE.Mesh>(null);
  const arm = useRef<RightArm | null>(null);
  /** E17: a coat and a hat in winter, on another body with another arm. */
  const cold = useWinterDress();
  const worn = cold ? winterDress('valley-motorist', extra.appearance, true) : extra.appearance;
  useEffect(() => {
    arm.current = null;
  }, [worn]);
  /** Where the hose was last bent to; nothing is worked out while it hangs still. */
  const bent = useRef(NaN);
  const holding = useRef(false);

  useFrame(({ camera }) => {
    const { poses } = now.current;
    const index = poses.findIndex((pose) => pose.visible && pose.atPump >= 0);
    const seconds = index < 0 ? -1 : poses[index].atPump;
    if (index >= 0) samplePumpVisit(seconds, visit);
    now.current.pumpDoor = index < 0 ? 0 : visit.door;
    now.current.pumpDriver = index < 0 || visit.driving || !people;

    const person = root.current;
    if (person) {
      person.visible = index >= 0 && !visit.driving;
      if (person.visible) {
        const { motion, pose } = extra;
        pose.x = visit.x;
        pose.z = visit.z;
        pose.yaw = visit.yaw;
        pose.speed = visit.speed;
        pose.task = visit.busy ? 'work' : 'stand';
        placeExtra(person, extra, GROUND, clock, camera.position, reducedMotion);
        // Out of the driver's seat, or into it: the seat is to their right.
        const sitting = visit.sitting > 0;
        motion.seated = sitting;
        motion.seat = sitting ? seat : undefined;
        if (sitting) {
          // Out from under the roof first, then up on to their feet.
          const risen = 1 - visit.sitting;
          const beside = smooth(risen, 0, 0.55);
          const { cabin } = CAR_PLANS[VALLEY_FLEET[index].kind as CarKind];
          motion.activity = 'break';
          motion.groundSpeed = 0;
          seat.amount = 1 - smooth(risen, 0.4, 0.92);
          seat.support = 1 - smooth(risen, 0.85, 1);
          seat.x = (0.36 - (visit.z - poses[index].z)) * (1 - beside);
          seat.z = (cabin.seatZ - (poses[index].x - visit.x)) * (1 - beside);
        }
      }
    }

    const shown = kit.current;
    if (!shown || !nozzle.current) return;
    shown.visible = Math.hypot(camera.position.x - REST.x, camera.position.z - REST.z) < SEEN;
    if (!shown.visible) return;
    const carried = index < 0 || !people ? 0 : visit.carried;
    if (filler.current) {
      filler.current.visible = index >= 0 && people && visit.flap;
      if (filler.current.visible)
        filler.current.position.z =
          poses[index].z + CAR_PLANS[VALLEY_FLEET[index].kind as CarKind].door.hinge[0];
    }
    // In between it moves with whoever has it.
    const walking = carried > 0 && carried < 1;
    if (carried === bent.current && !walking) return;
    bent.current = carried;
    const held = nozzle.current;
    if (walking) {
      facing.setFromAxisAngle(Y, visit.yaw);
      held.position
        .lerpVectors(FROM_PUMP.at, TO_WING.at, carried)
        .applyQuaternion(facing)
        .add(tail.set(visit.x, 0, visit.z));
      held.quaternion.slerpQuaternions(FROM_PUMP.how, TO_WING.how, carried).premultiply(facing);
    } else {
      held.position.copy(carried ? IN_CAR : REST);
      held.quaternion.copy(carried ? FILLING : STOWED);
    }
    tail.set(0, 0, -0.13).applyQuaternion(held.quaternion).add(held.position);
    bendHose(
      shapes.hose,
      [PUMP_SWIVEL.x, PUMP_SWIVEL.y, PUMP_SWIVEL.z],
      [tail.x, tail.y, tail.z],
      GROUND
    );
  }, -1.5);

  // After the body has its pose: the right hand goes to the nozzle and stays on it.
  useFrame(() => {
    const person = root.current;
    const held = nozzle.current;
    if (!person?.visible || !held || !kit.current?.visible) return;
    if (!arm.current?.wrist.bone.parent) arm.current = findRightArm(person);
    if (!arm.current || (visit.hand === 0 && !holding.current)) return;
    holding.current = visit.hand > 0;
    // From in front at the cradle; from above, like a case, once it is off.
    const off = smooth(visit.carried, 0, 0.3);
    facing.setFromAxisAngle(Y, visit.yaw);
    fingers
      .set(0, -0.35, 1)
      .applyQuaternion(facing)
      .lerp(tail.set(0.1, -1, 0.35).applyQuaternion(held.quaternion), off)
      .normalize();
    palm.set(1, -0.2, 0).applyQuaternion(facing);
    // The middle of the grip, not its tail.
    grip.set(0, -0.012, 0.02).applyQuaternion(held.quaternion).add(held.position);
    const frame = person.parent?.matrixWorld;
    if (frame) {
      grip.applyMatrix4(frame);
      fingers.transformDirection(frame);
      palm.transformDirection(frame);
    }
    holdWithRightHand(arm.current, grip, fingers, palm, visit.hand);
  });

  return (
    <>
      <group ref={kit} name="pump-second-hose" userData={{ noStaticBatch: true }}>
        <mesh geometry={shapes.cradle} material={PUMP_METAL} castShadow receiveShadow />
        <mesh ref={nozzle} geometry={shapes.nozzle} material={PUMP_METAL} castShadow />
        <mesh geometry={shapes.hose} material={PUMP_RUBBER} castShadow />
        <mesh
          ref={filler}
          geometry={shapes.filler}
          material={PUMP_METAL}
          position={[FILLER.x, FILLER.y, FILLER.z]}
          visible={false}
        />
      </group>
      {people && (
        <group ref={root} name="yard-person" visible={false} userData={{ noStaticBatch: true }}>
          <WorkerModel key={dressKey(worn)} appearance={worn} motion={extra.motion} />
        </group>
      )}
    </>
  );
}
