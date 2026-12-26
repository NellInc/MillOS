import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { createLooseStone, createSleeperChairs, nearTrackMaterial } from './permanentWay';

/** Metres from the eye to the last sleeper that has its chairs, and how far it walks before they follow. */
const REACH = 30;
const STRIDE = 2.5;
/** An eye higher than this looks down on the line from the air (the water view does), and sees no chair. */
const ALOFT = 9;
/** Sleepers of two tracks, 0.7 m apart, inside that reach. */
const MOST = 2 * Math.ceil((2 * (REACH + STRIDE)) / 0.7) + 4;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _p = new THREE.Vector3();
const _one = new THREE.Vector3(1, 1, 1);
const NOT_BATCHED = { noStaticBatch: true };

/**
 * Chairs and loose stone on the sleepers round the camera (endStation), and on no
 * others: from the hill or the mill the track costs what it did.
 */
export const TrackNearParts: React.FC<{
  sleepers: readonly { x: number; z: number; yaw: number }[];
  rail: number;
}> = React.memo(({ sleepers, rail }) => {
  const chairsRef = useRef<THREE.InstancedMesh>(null);
  const stoneRef = useRef<THREE.InstancedMesh>(null);
  const last = useRef(new THREE.Vector3(Infinity, 0, 0));
  const parts = useMemo(
    () => ({
      chairs: createSleeperChairs(rail),
      stone: createLooseStone(),
      material: nearTrackMaterial(),
    }),
    [rail]
  );
  useEffect(
    () => () => {
      parts.chairs.dispose();
      parts.stone.dispose();
      parts.material.dispose();
    },
    [parts]
  );
  useFrame(({ camera }) => {
    const [chairs, stone] = [chairsRef.current, stoneRef.current];
    const eye = camera.position;
    if (!chairs || !stone || last.current.distanceToSquared(eye) < STRIDE * STRIDE) return;
    last.current.copy(eye);
    let n = 0;
    const most = eye.y > ALOFT ? 0 : (REACH + STRIDE) ** 2 - eye.y * eye.y;
    for (let i = 0; i < sleepers.length && n < MOST && most > 0; i++) {
      const { x, z, yaw } = sleepers[i];
      const [dx, dz] = [x - eye.x, z - eye.z];
      if (dx * dx + dz * dz > most) continue;
      _p.set(x, 0, z);
      chairs.setMatrixAt(n, _m.compose(_p, _q.setFromAxisAngle(_up, yaw), _one));
      // Turned about on every other sleeper or so, that no heap is met twice running.
      const turn = (i * 7) % 5 < 2 ? Math.PI : 0;
      stone.setMatrixAt(n, _m.compose(_p, _q.setFromAxisAngle(_up, yaw + turn), _one));
      n++;
    }
    chairs.visible = stone.visible = n > 0;
    chairs.count = stone.count = n;
    if (!n) return;
    chairs.instanceMatrix.needsUpdate = stone.instanceMatrix.needsUpdate = true;
    chairs.computeBoundingSphere();
    stone.computeBoundingSphere();
  });
  return (
    <>
      <instancedMesh
        name="railway-chairs"
        ref={chairsRef}
        args={[parts.chairs, parts.material, MOST]}
        visible={false}
        receiveShadow
        userData={NOT_BATCHED}
        dispose={null}
      />
      <instancedMesh
        name="railway-loose-stone"
        ref={stoneRef}
        args={[parts.stone, parts.material, MOST]}
        visible={false}
        receiveShadow
        userData={NOT_BATCHED}
        dispose={null}
      />
    </>
  );
});
TrackNearParts.displayName = 'TrackNearParts';
