/**
 * The cut straws of the corn's headland (endFarm). The ground out to the hedges was one
 * painted sheet with nothing standing on it, a blur from a walker's height. Round the
 * camera the same cut drills stand as in the plots, thinning out within a stone's throw
 * and trodden down where the wheels ran. From the air, or away from the field, it draws
 * nothing. One draw, in the farm's own frame.
 */
import React, { useLayoutEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { onCornGround } from '../../constants/farmFields';
import { EXTERIOR_LAYERS } from '../../constants/renderLayers';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { HALF_CROP } from '../../simulation/farmHarvest';
import { hash } from '../../utils/textureGenerator';
import { GROUND, LEFT, RIGHT } from './soilPicture';
import { wideNoiseAt } from './wheatNoise';
import { drilledStubble } from './wheatFields';
import { PATCH } from './wheatPlants';
import { TILLAGE } from './wheatSoil';

const { smoothstep } = THREE.MathUtils;
/** Metres to the last of them, and how many patches there may be. */
const REACH = 15,
  MOST = 320;
/** Height of a camera over the field where a walker begins, and is wholly one. */
const FLYING = 6;
/** The camera walks this far, or turns this far, before they are set again. */
const WALK = 0.8,
  TURN = 0.2;

const node = new THREE.Object3D();
const look = new THREE.Vector3();
const tone = new THREE.Color();
let drills: THREE.BufferGeometry | undefined;
let straw: THREE.MeshLambertMaterial | undefined;

/** Between a plot's outer drills it has stubble of its own. */
const inPlot = (x: number, z: number, offsets: readonly number[]) =>
  x - GROUND.x > LEFT - 0.3 &&
  x - GROUND.x < RIGHT + 0.3 &&
  offsets.some((middle) => Math.abs(z - GROUND.z - middle) < HALF_CROP + 0.4);

export const CornStraws = React.memo(({ offsets }: { offsets: readonly number[] }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const last = useRef({ x: Infinity, z: Infinity, yaw: 0 });
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3);
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), REACH + 1);
    last.current.x = Infinity;
    return () => void mesh.dispose();
  }, []);
  useFrame(({ camera }) => {
    const mesh = ref.current;
    if (!mesh) return;
    const [fx, fy, fz] = SITE_LAYOUT.landmarks.farm.position;
    // The farm stands turned half round.
    const x = fx - camera.position.x,
      z = fz - camera.position.z;
    const state = last.current;
    const near =
      camera.position.y - fy < FLYING &&
      camera.position.x > 51 - REACH &&
      camera.position.x < 99 + REACH &&
      camera.position.z > 149 - REACH &&
      camera.position.z < 181 + REACH &&
      TILLAGE.value.z < 0.5;
    if (!near) {
      mesh.visible = false;
      state.x = Infinity;
      return;
    }
    camera.getWorldDirection(look);
    const yaw = Math.atan2(-look.z, -look.x);
    if (Math.hypot(x - state.x, z - state.z) < WALK && Math.cos(yaw - state.yaw) > Math.cos(TURN))
      return;
    Object.assign(state, { x, z, yaw });
    const [ahead, aside] = [Math.cos(yaw), Math.sin(yaw)];
    let count = 0;
    for (let i = Math.floor((x - REACH) / PATCH.x); i <= (x + REACH) / PATCH.x; i++)
      for (let j = Math.floor((z - REACH) / PATCH.z); j <= (z + REACH) / PATCH.z; j++) {
        const seed = hash(i + 7000, j + 7000);
        const px = (i + 0.5) * PATCH.x,
          pz = (j + 0.5 + (seed - 0.5) * 0.12) * PATCH.z;
        const dx = px - x,
          dz = pz - z;
        const distance = Math.hypot(dx, dz);
        if (distance > REACH || ahead * dx + aside * dz < 0.35 * distance - 1.2) continue;
        // They thin out by whole drills, a few strides long, or what is left lies about anyhow.
        const kept = 0.35 * seed + 0.65 * hash(i + 7000, Math.floor(j / 6) + 9000);
        if (count >= MOST || kept > 1 - 0.9 * smoothstep(distance, 4.5, REACH)) continue;
        if (!onCornGround(fx - px, fz - pz) || inPlot(px, pz, offsets)) continue;
        // Bare patches, and the lanes the wheels took: `cornStubble.ts` paints them.
        const thick = wideNoiseAt(px / 1.7 + 31, pz / 1.7 + 11);
        if (thick < 0.2) continue;
        const lane = (((px - GROUND.x + 1.425) % 3) + 3) % 3;
        const trodden = Math.abs(Math.abs(lane - 1.5) - 1.02) < 0.3;
        node.position.set(px, EXTERIOR_LAYERS.ground, pz);
        node.rotation.y = seed > 0.5 ? Math.PI : 0;
        node.scale.set(1, (trodden ? 0.35 : 0.66) * (0.7 + 0.5 * thick), 1);
        node.updateMatrix();
        mesh.setMatrixAt(count, node.matrix);
        mesh.setColorAt(count++, tone.setScalar(0.72 + 0.28 * thick));
      }
    mesh.count = count;
    mesh.visible = count > 0;
    mesh.boundingSphere!.center.set(x, 0, z);
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
  });
  return (
    <instancedMesh
      ref={ref}
      name="corn-headland-stubble"
      args={[
        (drills ??= drilledStubble()),
        (straw ??= new THREE.MeshLambertMaterial({
          name: 'corn-headland-stubble',
          vertexColors: true,
          side: THREE.DoubleSide,
        })),
        MOST,
      ]}
      count={0}
      visible={false}
      receiveShadow
      dispose={null}
      userData={{ noStaticBatch: true }}
    />
  );
});
CornStraws.displayName = 'CornStraws';
