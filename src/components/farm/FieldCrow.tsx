import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { CreatureBody, type CreatureRigHandle } from '../models/RiggedCreatureModel';
import { HeartParticle } from '../effects/HeartParticle';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { creatureForageWeight, creaturePerchLook } from '../../simulation/creatureMotion';
import {
  createCrow,
  createCrowPose,
  CROW_PERCH,
  sampleCrow,
  settleCrow,
  stepCrow,
} from '../../simulation/crowFlight';
import { firstPersonPose } from '../../utils/firstPersonPose';
import { playCritterSound } from '../../utils/critterAudio';
import { createCrowWings } from './crowWings';

const WING_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'crow-open-wings',
  color: '#1c1e24',
  roughness: 0.78,
  metalness: 0,
  side: THREE.DoubleSide,
  flatShading: true,
});
/** Half the width of a combine's cutter bar: that is the part the crow minds. */
const COMBINE_REACH = 1.6;
/** As for the other animals (`useFarmLife`): past this it waits, and is put right on the way back. */
const OUT_OF_SIGHT = 190;
const setPointer = () => {
  document.body.style.cursor = 'pointer';
};
const clearPointer = () => {
  document.body.style.cursor = 'auto';
};

const point = new THREE.Vector3();
const nearest = { gap: Infinity, bearing: 0, walker: Infinity, walkerBearing: 0 };

/**
 * The crow on the scarecrow's hat. It looks about and pecks at the straw as
 * before, watches a walker come, and goes up and round when a combine or a
 * walker is close, until they have gone. Mounted in the scarecrow's frame.
 */
export const FieldCrow: React.FC<{ rotation?: number; fallback: React.ReactNode }> = ({
  rotation = 0,
  fallback,
}) => {
  const reducedMotion = useReducedMotion();
  const root = useRef<THREE.Group>(null);
  const tilt = useRef<THREE.Group>(null);
  const wing = useRef<THREE.Mesh>(null);
  const rig = useRef<CreatureRigHandle>(null);
  const wings = useMemo(createCrowWings, []);
  useEffect(() => () => wings.geometry.dispose(), [wings]);
  const crow = useMemo(createCrow, []);
  const pose = useMemo(createCrowPose, []);
  const live = useRef({
    time: 0,
    hour: Number.NaN,
    calm: false,
    machines: [] as THREE.Object3D[],
    search: 0,
    petted: 0,
    rig: null as CreatureRigHandle | null,
  });

  const [hearts, setHearts] = useState<number[]>([]);
  const nextHeart = useRef(0);
  const pet = useCallback((event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    live.current.petted = 0.8;
    playCritterSound('crow');
    setHearts((all) => [...all, nextHeart.current++]);
  }, []);
  useEffect(() => clearPointer, []);

  useFrame((state, delta) => {
    const body = root.current;
    const parent = body?.parent;
    if (!body || !parent || !tilt.current) return;
    const own = live.current;
    const { isTabVisible, gameSpeed, gameTime, gameDay } = useGameSimulationStore.getState();
    if (!isTabVisible) return;
    point.setFromMatrixPosition(body.matrixWorld);
    if (state.camera.position.distanceTo(point) > OUT_OF_SIGHT) return;
    const hour = gameDay * 24 + gameTime;
    // Asked for no motion while it is up, it is put on its hat, not left hanging there.
    const jumped = !(Math.abs(hour - own.hour) < 0.25) || (reducedMotion && !own.calm);
    const held = reducedMotion || gameSpeed <= 0;
    const fresh = rig.current !== own.rig;
    if (held && !jumped && !fresh) return;
    own.hour = hour;
    own.calm = reducedMotion;
    own.rig = rig.current;
    const seconds = held ? 0 : Math.min(Math.max(0, delta), 0.1);
    own.time += seconds;

    // The combines come and go with their fields, so look for them again now and then.
    own.search -= seconds;
    if (own.search <= 0 || jumped) {
      own.search = 4;
      own.machines.length = 0;
      state.scene.traverse((o) => {
        if (o.name === 'field-combine') own.machines.push(o);
      });
    }
    nearest.gap = nearest.walker = Infinity;
    const measure = (reach: number) => {
      parent.worldToLocal(point);
      const gap = Math.hypot(point.x - CROW_PERCH.x, point.z - CROW_PERCH.z) - reach;
      if (gap >= nearest.gap) return gap;
      nearest.gap = gap;
      nearest.bearing = Math.atan2(point.x - CROW_PERCH.x, point.z - CROW_PERCH.z);
      return gap;
    };
    for (const machine of own.machines) {
      machine.getWorldPosition(point);
      measure(COMBINE_REACH);
    }
    if (firstPersonPose.active) {
      point.set(firstPersonPose.x, 0, firstPersonPose.z);
      nearest.walker = measure(0);
      nearest.walkerBearing = Math.atan2(point.x - CROW_PERCH.x, point.z - CROW_PERCH.z);
    }

    if (reducedMotion) settleCrow(crow, Infinity, 0);
    else if (jumped) settleCrow(crow, nearest.gap, Math.floor(hour));
    else {
      const sat = crow.mode === 'perch';
      stepCrow(crow, seconds, nearest.gap, nearest.bearing);
      if (sat && crow.mode === 'up' && nearest.walker === nearest.gap) playCritterSound('crow');
    }
    sampleCrow(crow, rotation, pose);
    own.petted = Math.max(0, own.petted - seconds);
    const hop = own.petted > 0 ? Math.abs(Math.sin(own.petted * 8)) * 0.07 : 0;
    body.position.set(pose.x, pose.y + hop, pose.z);
    body.rotation.set(-pose.climb, pose.yaw, -pose.bank, 'YXZ');
    // In the air it lies along its flight, legs trailing.
    tilt.current.rotation.x = pose.open * 0.62;
    if (wing.current) {
      wing.current.visible = pose.open > 0.02;
      if (wing.current.visible) wings.write(pose.flap, pose.flap * 0.55 - 0.08, pose.open);
    }

    const bird = rig.current;
    if (!bird?.setPose) return;
    if (pose.open > 0) {
      bird.setPose({ graze: 0.1 * pose.open, look: 0, lift: 0.75 * pose.open });
      return;
    }
    const { time } = own;
    let look = creaturePerchLook(time, 601) * 1.6;
    if (nearest.walker < 14) {
      const side = nearest.walkerBearing - pose.yaw;
      look = THREE.MathUtils.clamp(Math.atan2(Math.sin(side), Math.cos(side)), -1.2, 1.2);
    }
    if (own.petted > 0) look = Math.sin(own.petted * 18) * 0.35;
    const pecks =
      Math.abs(look) > 0.01
        ? 0
        : THREE.MathUtils.smoothstep(Math.sin(time * 4.2 + 0.34), 0.62, 1) *
          creatureForageWeight(time, 601);
    bird.setPose({ graze: pecks * 0.8, look, lift: 0 });
  });

  return (
    <group
      ref={root}
      name="scarecrow-crow"
      position={[CROW_PERCH.x, CROW_PERCH.y, CROW_PERCH.z]}
      rotation={[0, rotation, 0]}
      userData={{ dynamic: true }}
      onClick={pet}
      onPointerOver={setPointer}
      onPointerOut={clearPointer}
    >
      {/* Tipped about the shoulders, so the wings stay where the body is. */}
      <group position={[0, 0.18, 0]}>
        <group ref={tilt}>
          <group position={[0, -0.18, 0]}>
            <CreatureBody creature="crow" lively ref={rig} fallback={fallback} />
          </group>
        </group>
        <mesh
          ref={wing}
          visible={false}
          geometry={wings.geometry}
          material={WING_MATERIAL}
          castShadow
          dispose={null}
        />
      </group>
      {hearts.map((id) => (
        <HeartParticle
          key={id}
          position={[0, 1, 0]}
          onComplete={() => setHearts((all) => all.filter((h) => h !== id))}
        />
      ))}
    </group>
  );
};
