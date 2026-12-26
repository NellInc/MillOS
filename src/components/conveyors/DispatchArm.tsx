import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { SACK_LIFT } from '../../constants/sackLineLayout';
import { useDispatchSackProduct } from '../../hooks/useSackProduct';
import { clampFrameDelta } from '../../simulation/lineFlow';
import { plantTimeScale } from '../../simulation/pace';
import { selectSafetyHoldActive, useGameSimulationStore } from '../../stores/gameSimulationStore';
import { forkliftCargoStation } from '../../stores/forkliftCargoStore';
import {
  getMillSackGeometry,
  getMillSackMaterial,
  MILL_PALLET_SACK_SCALE,
  type MillSackProduct,
} from '../../utils/millSack';
import { applyWorldSurface } from '../../utils/worldSurface';
import { floorOn } from '../../constants/floorFinish';
import { ARM_BONES, createSackArmGeometry, JAW } from './sackArmGeometry';
import {
  ARM,
  createSackArmPose,
  TINED_HANDS,
  pairSack,
  sackArmPose,
  type PalletPose,
  type SackArmPlace,
  type SackArmPose,
} from './sackArmMotion';
import { NO_SACK } from './sackCurtain';
import { CURTAINS, DISPATCH_ARM } from './sackLift';

/** Plant seconds to go from the last course back to waiting over the table. */
const HOME_SECONDS = 1.6;
const UP = new THREE.Vector3(0, 1, 0);
const SIZE = new THREE.Vector3().setScalar(MILL_PALLET_SACK_SCALE);
const frame = new THREE.Matrix4();
const sack = new THREE.Matrix4();
const at = new THREE.Vector3();
const spin = new THREE.Quaternion();
const ONE = new THREE.Vector3(1, 1, 1);

let geometry: THREE.BufferGeometry | null = null;
let paint: THREE.MeshStandardMaterial | null = null;
const armGeometry = () => (geometry ??= createSackArmGeometry());
const armPaint = () =>
  (paint ??= applyWorldSurface(
    new THREE.MeshStandardMaterial({ name: 'sack-arm-paint', vertexColors: true, roughness: 0.4 }),
    'painted',
    { indoorBounce: 0.85, grime: 0 }
  ));

/** Put a course's two sacks round `middle`, and say how many are drawn now. */
function layPair(
  mesh: THREE.InstancedMesh,
  from: number,
  middle: THREE.Vector3,
  yaw: number,
  course: number
): number {
  frame.compose(middle, spin.setFromAxisAngle(UP, yaw), ONE);
  mesh.setMatrixAt(from, pairSack(course, 0, SIZE, sack).premultiply(frame));
  mesh.setMatrixAt(from + 1, pairSack(course, 1, SIZE, sack).premultiply(frame));
  return from + 2;
}

export interface SackArmHandle {
  /** Take up a pose. Allocates nothing. */
  write(pose: SackArmPose): void;
}

/**
 * A palletising arm at `place`, and the four sacks it works with: the pair on
 * the table and the pair in its hand. Two draws. Its owner says where it is in
 * its work by calling `write` from a frame loop.
 */
export const SackArm = React.forwardRef<
  SackArmHandle,
  {
    place: SackArmPlace;
    /** What its own four sacks hold. Left out, its owner draws the sacks. */
    product?: MillSackProduct;
    tableFrom?: number;
  }
>(({ place, product, tableFrom = place.pick[0] }, ref) => {
  const sacks = useRef<THREE.InstancedMesh>(null);
  const { mesh, bones } = useMemo(() => {
    const joints = ARM_BONES.map((name) => {
      const bone = new THREE.Bone();
      bone.name = `sack-arm-${name}`;
      return bone;
    });
    const arm = new THREE.SkinnedMesh(armGeometry(), armPaint());
    arm.name = 'sack-arm';
    arm.castShadow = true;
    arm.receiveShadow = true;
    arm.add(...joints);
    // Each part is drawn about its own joint, so a bone's place is the part's.
    arm.bind(
      new THREE.Skeleton(
        joints,
        joints.map(() => new THREE.Matrix4())
      ),
      new THREE.Matrix4()
    );
    arm.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.8, 0), 4.6);
    arm.position.set(...place.base);
    return { mesh: arm, bones: joints };
  }, [place]);

  React.useImperativeHandle(
    ref,
    () => ({
      write(pose) {
        const [turret, lower, upper, hand, ...jaws] = bones;
        turret.rotation.set(0, pose.turret, 0);
        const sin = Math.sin(pose.turret);
        const cos = Math.cos(pose.turret);
        lower.position.set(sin * ARM.shoulderForward, ARM.shoulderY, cos * ARM.shoulderForward);
        lower.rotation.set(pose.lower, pose.turret, 0, 'YXZ');
        const reach = ARM.shoulderForward + Math.sin(pose.lower) * ARM.lower;
        upper.position.set(
          sin * reach,
          ARM.shoulderY + Math.cos(pose.lower) * ARM.lower,
          cos * reach
        );
        upper.rotation.set(pose.upper, pose.turret, 0, 'YXZ');
        hand.position.set(
          pose.pair.x - place.base[0],
          pose.pair.y + ARM.hand,
          pose.pair.z - place.base[2]
        );
        hand.rotation.set(0, pose.pairYaw, 0);
        if (TINED_HANDS) {
          // Each jaw turns on a shaft over its own sack.
          for (let i = 0; i < jaws.length; i += 1) {
            const side = i ? 1 : -1;
            jaws[i].position.set(
              hand.position.x + side * JAW.x * Math.cos(pose.pairYaw),
              hand.position.y + JAW.y,
              hand.position.z - side * JAW.x * Math.sin(pose.pairYaw)
            );
            jaws[i].rotation.set(0, pose.pairYaw, side * JAW.open * pose.open, 'YXZ');
          }
        }

        const pairs = sacks.current;
        if (!pairs) return;
        let count = 0;
        if (pose.next > 0) {
          at.set(tableFrom + (place.pick[0] - tableFrom) * pose.next, place.pick[1], place.pick[2]);
          count = layPair(pairs, count, at, place.pickHeading, pose.nextCourse);
        }
        if (pose.held) count = layPair(pairs, count, pose.pair, pose.pairYaw, pose.course);
        pairs.count = count;
        pairs.visible = count > 0;
        pairs.instanceMatrix.needsUpdate = true;
      },
    }),
    [bones, place, tableFrom]
  );

  useLayoutEffect(() => {
    if (sacks.current)
      sacks.current.boundingSphere = new THREE.Sphere(
        new THREE.Vector3(place.base[0], 1.2, place.base[2]),
        4.6
      );
  }, [place, product]);

  return (
    <>
      <primitive object={mesh} dispose={null} />
      {product && (
        <instancedMesh
          key={product}
          name="sack-arm-sacks"
          ref={sacks}
          args={[getMillSackGeometry(product, false, true), getMillSackMaterial(), 4]}
          castShadow
          receiveShadow
          dispose={null}
        />
      )}
    </>
  );
});
SackArm.displayName = 'SackArm';

/** A pair starts here, wholly inside the lift. */
const TABLE_FROM = SACK_LIFT.minX + 0.75;

/** ART finFloor: goes, as true, when finFloor is on for good. */
const STAYS_HOME = floorOn(10);

/** Somewhere to stand before the forklift has worked out its route. */
const NO_PALLET: PalletPose = { x: -17.6, y: 0.06, z: 42, heading: Math.PI / 2 };

/**
 * The arm at the end of the belt. It stacks the pallet FLT01 collects, course by
 * course, exactly as that pallet fills: it reads the station and changes
 * nothing. With the pallet built it goes back to wait over the table, clear of
 * the forklift's lane.
 */
export const DispatchArm: React.FC<{
  /** Where it says how far past the table's curtain the pair coming out is. */
  tablePast?: React.RefObject<number>;
}> = ({ tablePast }) => {
  const arm = useRef<SackArmHandle>(null);
  const station = useMemo(() => forkliftCargoStation('forklift-1', 'pickup'), []);
  const product = useDispatchSackProduct();
  const pose = useMemo(createSackArmPose, []);
  /** How far it has gone back to its waiting place, 0 to 1. */
  const home = useRef(1);
  const before = useRef(1);

  useFrame((_, delta) => {
    const progress = station?.pose && station.station.present ? station.station.progress : 0;
    // A pallet put back full was not built here: the arm stays over its table.
    const putBack = STAYS_HOME && progress >= 1 && before.current < 0.8;
    before.current = progress;
    // Over an empty station it is home already, as when a whole pallet is put back there.
    if (progress < 1) home.current = progress > 0 ? 0 : 1;
    else if (putBack) home.current = 1;
    else {
      const game = useGameSimulationStore.getState();
      if (!selectSafetyHoldActive(game))
        home.current = Math.min(
          1,
          home.current + (clampFrameDelta(delta) * plantTimeScale(game.gameSpeed)) / HOME_SECONDS
        );
    }
    sackArmPose(DISPATCH_ARM, station?.pose ?? NO_PALLET, progress, home.current, pose);
    arm.current?.write(pose);
    if (tablePast) {
      const x = TABLE_FROM + (DISPATCH_ARM.pick[0] - TABLE_FROM) * pose.next;
      tablePast.current = pose.next < 1 ? CURTAINS[CURTAINS.length - 1].x - x : NO_SACK;
    }
  });

  return (
    <group name="dispatch-arm" userData={{ noStaticBatch: true }}>
      <SackArm ref={arm} place={DISPATCH_ARM} product={product} tableFrom={TABLE_FROM} />
    </group>
  );
};
