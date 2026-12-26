import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FORKLIFT_COMPACT_LIFT, FORKLIFT_SEAT_VIEW } from '../../constants/forkliftSeatView';
import type { ForkliftCabTier } from '../../constants/forkliftCab';
import { forkliftRimTurn } from '../../simulation/forkliftCrew';
import { manualForkliftInput } from '../../stores/forkliftDriveStore';
import { ELBOW_PAST, getDriverKit } from './driverKit';
import { createForkliftDash, createForkliftLever } from './forkliftDash';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';
import { DIAL_SWEEP, getForkliftDials, lightForkliftDials } from './forkliftDials';
import { leverAngle, poseDriverArm, type ArmPose } from './forkliftDriverPose';

/** Seconds the hand stays on the lever after the forks have stopped. */
const LEVER_HOLD_SECONDS = 0.45;
/** A trip from the wheel to the lever, or back. */
const HAND_TRIP_SECONDS = 0.3;
/** Fork and mast rates that move a lever all the way, m/s and rad/s. */
const FULL_LIFT_RATE = 0.35;
const FULL_TILT_RATE = 0.12;
/** The speed dial's end, m/s, and what is in the tank. */
const DIAL_SPEED = 5.5;
const FUEL = 0.72;

const joined = (make: () => THREE.BufferGeometry[]) => {
  let geometry: THREE.BufferGeometry | null = null;
  return (): THREE.BufferGeometry => {
    if (geometry) return geometry;
    const parts = make().map((part) => (part.index ? part.toNonIndexed() : part));
    geometry = mergeGeometries(parts, false);
    parts.forEach((part) => part.dispose());
    if (!geometry) throw new Error("Could not build the forklift's dash");
    return geometry;
  };
};
const getLever = joined(createForkliftLever);
const getDash = joined(() => createForkliftDash(false));

/** The panel's middle, on the face the dash's rounded edge brings 4 mm out toward the driver. */
const panelFace = (() => {
  const { y, z, lean } = FORKLIFT_SEAT_VIEW.dash.panel;
  return [0, y + Math.sin(lean) * 0.0045, z - Math.cos(lean) * 0.0045] as const;
})();

const dialAngle = (t: number) =>
  DIAL_SWEEP.from + (DIAL_SWEEP.to - DIAL_SWEEP.from) * Math.max(0, Math.min(1, t));
const follow = (now: number, wanted: number, rate: number, dt: number) =>
  now + (wanted - now) * (1 - Math.exp(-dt * rate));

/**
 * The player in the seat (art entry D2): their own gloves on the wheel, arms,
 * lap and boots, the two levers and the dials. Mounted only in the forklift
 * they drive, in the body's group, so it rocks with the cab. The dash itself
 * is part of the guard; the low tier has no such guard and hands in the
 * material for one here.
 */
export const ForkliftDriverSeat: React.FC<{
  tier: ForkliftCabTier;
  dashMaterial?: THREE.Material;
  steeringAngleRef?: React.MutableRefObject<number>;
  forkHeightRef?: React.MutableRefObject<number>;
  mastTiltRef?: React.MutableRefObject<number>;
}> = ({ tier, dashMaterial, steeringAngleRef, forkHeightRef, mastTiltRef }) => {
  const kit = getDriverKit();
  const dials = getForkliftDials();
  const groupRef = useRef<THREE.Group>(null);
  const parts = useRef<(THREE.Object3D | null)[]>([]);
  const leverRefs = useRef<(THREE.Object3D | null)[]>([]);
  const speedNeedle = useRef<THREE.Mesh>(null);
  const arrow = useRef<THREE.Mesh>(null);
  const [state] = useState(() => ({
    fork: Number.NaN,
    tilt: Number.NaN,
    lift: 0,
    lean: 0,
    onLever: 0,
    rested: 9,
    speed: 0,
    at: new THREE.Vector3(Number.NaN, 0, 0),
    now: new THREE.Vector3(),
    ahead: new THREE.Vector3(),
  }));
  const arms = useMemo<[ArmPose | null, ArmPose | null]>(() => [null, null], []);
  useLayoutEffect(() => {
    for (const i of [0, 1]) {
      const [hand, upper, fore] = parts.current.slice(i * 3, i * 3 + 3);
      arms[i] = hand && upper && fore ? { hand, upper, fore } : null;
    }
  }, [arms]);
  useFrame((_, delta) => {
    const group = groupRef.current;
    if (!group || !arms[0] || !arms[1]) return;
    const dt = Math.min(Math.max(delta, 0), 0.1);
    const turn = forkliftRimTurn(steeringAngleRef?.current ?? 0);
    const fork = forkHeightRef?.current ?? 0;
    const tilt = mastTiltRef?.current ?? 0;
    if (dt > 0) {
      const rising = Number.isFinite(state.fork) ? (fork - state.fork) / dt : 0;
      const leaning = Number.isFinite(state.tilt) ? (tilt - state.tilt) / dt : 0;
      const pull = manualForkliftInput.lift || rising / FULL_LIFT_RATE;
      const wanted = Math.abs(pull) < 0.05 ? 0 : THREE.MathUtils.clamp(pull, -1, 1);
      // The hand has to be there before the lever moves.
      const held = state.onLever > 0.85 || manualForkliftInput.lift === 0 ? wanted : 0;
      state.lift = follow(state.lift, held, 16, dt);
      state.lean = follow(
        state.lean,
        THREE.MathUtils.clamp(-leaning / FULL_TILT_RATE, -1, 1),
        12,
        dt
      );
      state.rested = wanted ? 0 : state.rested + dt;
      const over = state.rested < LEVER_HOLD_SECONDS ? 1 : 0;
      state.onLever = THREE.MathUtils.clamp(
        state.onLever + (over ? dt : -dt) / HAND_TRIP_SECONDS,
        0,
        1
      );
      state.fork = fork;
      state.tilt = tilt;
      group.getWorldPosition(state.now);
      group.getWorldDirection(state.ahead);
      const step = state.now.distanceTo(state.at);
      if (step < 2) {
        const way = state.at.sub(state.now).dot(state.ahead) > 0 ? -1 : 1;
        state.speed = follow(state.speed, (way * step) / dt, 7, dt);
      }
      state.at.copy(state.now);
    }
    poseDriverArm(arms[0], 'left', turn, 0, 0, ELBOW_PAST);
    poseDriverArm(arms[1], 'right', turn, state.onLever, state.lift, ELBOW_PAST);
    const [lift, mast] = leverRefs.current;
    if (lift) lift.rotation.x = leverAngle(state.lift);
    if (mast) mast.rotation.x = leverAngle(state.lean);
    if (speedNeedle.current)
      speedNeedle.current.rotation.z = dialAngle(Math.abs(state.speed) / DIAL_SPEED);
    lightForkliftDials(EXTERIOR_LAMP_LEVEL.value);
    if (arrow.current) {
      arrow.current.visible = Math.abs(state.speed) > 0.08;
      arrow.current.rotation.z = state.speed < 0 ? Math.PI : 0;
    }
  });

  const { panel, dials: at } = FORKLIFT_SEAT_VIEW.dash;
  const { xs, y, z } = FORKLIFT_SEAT_VIEW.levers;
  return (
    <group
      ref={groupRef}
      name="forklift-driver-seat"
      position={
        tier === 'compact' ? [0, FORKLIFT_COMPACT_LIFT.y, FORKLIFT_COMPACT_LIFT.z] : undefined
      }
      dispose={null}
    >
      <mesh geometry={kit.body} material={kit.cloth} receiveShadow />
      {dashMaterial && <mesh geometry={getDash()} material={dashMaterial} receiveShadow />}
      {[0, 1].map((side) =>
        [kit.gloves[side], kit.upperArm, kit.forearm].map((geometry, i) => (
          <mesh
            key={`${side}${i}`}
            ref={(node) => {
              parts.current[side * 3 + i] = node;
            }}
            geometry={geometry}
            material={kit.cloth}
            receiveShadow
            // Posed each frame about the wheel; the bounds of a scaled sleeve are its own.
            frustumCulled={false}
          />
        ))
      )}
      {xs.map((x, i) => (
        <mesh
          key={x}
          ref={(node) => {
            leverRefs.current[i] = node;
          }}
          name={i ? 'forklift-tilt-lever' : 'forklift-lift-lever'}
          position={[x, y, z]}
          geometry={getLever()}
          material={dials.leverMaterial}
          receiveShadow
        />
      ))}
      <group position={panelFace} rotation={[-panel.lean, Math.PI, 0, 'YXZ']}>
        <mesh geometry={dials.furniture} material={dials.furnitureMaterial} receiveShadow />
        <mesh geometry={dials.marks} material={dials.marksMaterial} />
        <mesh
          ref={speedNeedle}
          geometry={dials.needle}
          material={dials.needleMaterial}
          position={[-at.x, 0, 0.0045]}
        />
        <mesh
          geometry={dials.needle}
          material={dials.needleMaterial}
          position={[at.x, 0, 0.0045]}
          rotation={[0, 0, dialAngle(FUEL)]}
        />
        <mesh
          ref={arrow}
          geometry={dials.arrow}
          material={dials.arrowMaterial}
          position={[0, 0.012, 0.0024]}
          visible={false}
        />
      </group>
    </group>
  );
};
