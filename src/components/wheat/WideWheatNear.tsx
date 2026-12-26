/**
 * The stalks of a wide field, close to (E7). Round the camera, where it comes
 * within a few strides of the crop, real patches stand up through the field's
 * sheet: modelled ears in reach of a hand, sheaves beyond, thinner and lower
 * as they go, until the sheet alone carries on. After harvest it sets the cut
 * straws instead, and in winter the seedlings in their drills. Away from the
 * fields it draws nothing and does nothing but look.
 */
import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { ValleySeason } from '../../simulation/valleySeason';
import { hash } from '../../utils/textureGenerator';
import { sampleSceneryGroundHeight } from '../environment/foothillGround';
import {
  edgeWays,
  rasterField,
  sampleRaster,
  STEP,
  wideFieldEdges,
  type FieldRaster,
} from './wideFields';
import { wideLateness } from './wheatNoise';
import { drilledStubble } from './wheatFields';
import { WHEAT_SWAY, wheatMaterial } from './wheatMaterial';
import {
  fringeGeometry,
  fringeRise,
  PATCH,
  wheatGeometry,
  wheatStage,
  wheatTint,
} from './wheatPlants';
import type { WideSeason } from './wideSeason';
import { swell } from './wideWheatGeometry';
import { WIDE_EYE } from './wideWheatMaterial';

const { smoothstep } = THREE.MathUtils;

/** Metres from the eye to the last modelled ears, the last sheaves, and the last stragglers. */
const EARS_TO = 6.5,
  SHEAVES_TO = 20,
  STRAYS_TO = 16,
  STUBBLE_TO = 18;
const NEAR_MOST = 260,
  FAR_MOST = 2200,
  STRAY_MOST = 110,
  STUBBLE_MOST = 640;
/** The sheet lies this far off the soil (its vertex shader), and low plants stand on it. */
const LOW_LIFT = 0.05;
/** Metres from a camera to the ground under it where a walker begins, and is wholly one. */
const FLYING = 7,
  WALKING = 4.5;
/** The camera turns this far, or walks this far, before the stalks are set again. */
const TURN = 0.2,
  WALK = 0.9;

type Wheat = ValleySeason['wheat'];
interface Planted {
  readonly raster: FieldRaster;
  readonly ways: ReturnType<typeof edgeWays>;
  readonly cos: number;
  readonly sin: number;
}
interface Eye {
  x: number;
  z: number;
  /** Which way it looks, level. */
  yaw: number;
}

const node = new THREE.Object3D();
const tint = new THREE.Color();
const look = new THREE.Vector3();
const counts = [0, 0, 0, 0];
const cutStraw = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
let cutDrills: THREE.BufferGeometry | undefined;

/** The slot of the cut straws among the meshes. */
const STUBBLE = 3;

/** Beside the camera or before it. What stands behind is not set. */
const inSight = (eye: Eye, dx: number, dz: number, distance: number) =>
  Math.cos(eye.yaw) * dx + Math.sin(eye.yaw) * dz > 0.3 * distance - 2.5;

function set(
  mesh: THREE.InstancedMesh,
  slot: number,
  most: number,
  x: number,
  z: number,
  wheat: Wheat
) {
  if (counts[slot] >= most) return;
  node.updateMatrix();
  mesh.setMatrixAt(counts[slot], node.matrix);
  if (slot === STUBBLE) tint.setScalar(1.06 - 0.24 * wideLateness(x, z));
  else wheatTint(tint, wheat, wideLateness(x, z));
  mesh.setColorAt(counts[slot]++, tint);
}

/** Stand the patches of one field round the eye, and the stragglers along its edge. */
function stand(
  { raster, ways, cos, sin }: Planted,
  eye: Eye,
  meshes: THREE.InstancedMesh[],
  wheat: Wheat,
  scale: number
) {
  const { height, ears } = wheat;
  const cut = height === 0;
  // The mesh is squeezed to the season's height, and its roots must not go with it.
  const rooted = (x: number, z: number) =>
    (sampleRaster(raster, x, z, 1) + lift) / (cut ? 1 : scale);
  const lift = LOW_LIFT * (1 - smoothstep(height, 0.15, 0.4));
  // Along the drills and across them, on the field's own lattice.
  const along = eye.x * cos + eye.z * sin,
    across = eye.z * cos - eye.x * sin;
  const reach = cut ? STUBBLE_TO : SHEAVES_TO;
  for (let j = Math.floor((across - reach) / PATCH.x); j <= (across + reach) / PATCH.x; j++) {
    // The sprayer's wheels: twelve drills of patches to a pass, and two of them stand aside.
    const lane = (((j % 12) + 12) % 12) - (j - Math.floor(j / 12) * 12 > 5 ? 12 : 0) + 0.5;
    const wheel = Math.abs(lane) === 1.5;
    for (let i = Math.floor((along - reach) / PATCH.z); i <= (along + reach) / PATCH.z; i++) {
      const seed = hash(i + 4000, j + 4000);
      const a = (i + 0.5 + (seed - 0.5) * 0.2) * PATCH.z,
        c =
          (j + 0.5 + (wheel ? Math.sign(lane) * 0.2 : (hash(j + 4000, i + 900) - 0.5) * 0.12)) *
          PATCH.x;
      const x = a * cos - c * sin,
        z = a * sin + c * cos;
      const distance = Math.hypot(x - eye.x, z - eye.z);
      if (distance > reach || !inSight(eye, x - eye.x, z - eye.z, distance)) continue;
      // Past ten metres the sheet comes back up between them, and fewer will do.
      if (seed > 1 - 0.85 * smoothstep(distance, cut ? 5 : 9, reach)) continue;
      const inside = sampleRaster(raster, x, z, 0);
      if (inside < 0.4) continue;
      node.position.set(x, rooted(x, z) - (cut ? 0 : 0.12 * smoothstep(distance, 14, reach)), z);
      node.rotation.y = Math.PI / 2 - Math.atan2(sin, cos) + (seed > 0.5 ? Math.PI : 0);
      node.scale.set(
        wheel ? 0.6 : 1,
        swell(x, z) * (0.95 + 0.1 * seed) * (0.84 + 0.16 * smoothstep(inside, 0.4, 1.4)),
        1
      );
      if (cut) {
        node.scale.y = 0.8 + 0.4 * seed;
        set(meshes[STUBBLE], STUBBLE, STUBBLE_MOST, x, z, wheat);
        continue;
      }
      const close = Number(distance > EARS_TO);
      set(meshes[close], close, close ? FAR_MOST : NEAR_MOST, x, z, wheat);
    }
  }
  if (cut) return;
  // Thin and leaning, out of the crop's edge.
  for (let i = 0; i < ways.length; i++) {
    const [ex, ez, ox, oz] = ways[i];
    if (Math.abs(ex - eye.x) > STRAYS_TO || Math.abs(ez - eye.z) > STRAYS_TO) continue;
    for (const half of [0, 1]) {
      const id = i * 2 + half;
      const seed = hash(id, 1931);
      const slip = (half - 0.25) * STEP + (seed - 0.5) * 0.2,
        out = 0.12 - 0.35 * hash(id, 1933);
      const x = ex - oz * slip + ox * out,
        z = ez + ox * slip + oz * out;
      const distance = Math.hypot(x - eye.x, z - eye.z);
      if (seed < 0.12 || distance > STRAYS_TO) continue;
      if (!inSight(eye, x - eye.x, z - eye.z, distance)) continue;
      node.position.set(x, rooted(x, z), z);
      node.rotation.y = -Math.atan2(oz, ox) + (hash(id, 1937) - 0.5) * 0.9;
      node.scale.setScalar(0.86 + 0.26 * seed);
      node.scale.y = (0.74 + 0.36 * hash(id, 1939)) * fringeRise(ears);
      set(meshes[2], 2, STRAY_MOST, x, z, wheat);
    }
  }
}

interface WideWheatNearProps {
  segments: number;
  season: WideSeason;
}
export const WideWheatNear = React.memo(({ segments, season }: WideWheatNearProps) => {
  const near = useRef<THREE.InstancedMesh>(null),
    far = useRef<THREE.InstancedMesh>(null),
    strays = useRef<THREE.InstancedMesh>(null),
    stubble = useRef<THREE.InstancedMesh>(null);
  const fields = useMemo<Planted[]>(
    () =>
      wideFieldEdges().map((edge) => ({
        raster: rasterField(edge, (x, z) => sampleSceneryGroundHeight(x, z, segments)),
        ways: edgeWays(edge),
        cos: Math.cos(edge.field.bearing),
        sin: Math.sin(edge.field.bearing),
      })),
    [segments]
  );
  const last = useRef({ x: Infinity, z: Infinity, yaw: 0, stage: '', ripeness: -1, height: -1 });
  const sphere = useMemo(() => new THREE.Sphere(new THREE.Vector3(), SHEAVES_TO + 2), []);
  useLayoutEffect(() => {
    const meshes = [near.current, far.current, strays.current, stubble.current];
    for (const mesh of meshes) {
      if (!mesh) continue;
      mesh.instanceColor = new THREE.InstancedBufferAttribute(
        new Float32Array(mesh.instanceMatrix.count * 3),
        3
      );
      mesh.boundingSphere = sphere;
    }
    last.current.x = Infinity;
    return () => {
      WIDE_EYE.uWideEye.value.z = 0;
      meshes.forEach((mesh) => mesh?.dispose());
    };
  }, [fields, sphere]);
  useFrame(({ camera }) => {
    if (!near.current || !far.current || !strays.current || !stubble.current) return;
    const eye = WIDE_EYE.uWideEye.value;
    const { x, y, z } = camera.position;
    const { wheat } = season(camera);
    const state = last.current;
    let ground = Infinity;
    // Once it is ploughed there is nothing to stand but the sheet's own soil.
    if (wheat.state !== 'ploughed')
      for (const { raster } of fields) {
        const { x0, z0, cols, rows } = raster;
        const px = THREE.MathUtils.clamp(x, x0, x0 + cols - 1.01),
          pz = THREE.MathUtils.clamp(z, z0, z0 + rows - 1.01);
        if (Math.abs(px - x) < SHEAVES_TO && Math.abs(pz - z) < SHEAVES_TO)
          ground = Math.min(ground, y - sampleRaster(raster, px, pz, 1));
      }
    const walker = 1 - smoothstep(ground, WALKING, FLYING);
    eye.set(x, z, walker);
    const cut = wheat.height === 0;
    near.current.visible = far.current.visible = walker > 0 && !cut;
    stubble.current.visible = walker > 0 && cut;
    strays.current.visible = walker > 0 && wheat.ears > 0.02;
    if (walker === 0) {
      state.x = Infinity;
      return;
    }
    const { stage, scale } = wheatStage(wheat.height, wheat.ears);
    near.current.scale.y = far.current.scale.y = strays.current.scale.y = scale;
    camera.getWorldDirection(look);
    const yaw = Math.atan2(look.z, look.x);
    if (
      Math.hypot(x - state.x, z - state.z) < WALK &&
      Math.cos(yaw - state.yaw) > Math.cos(TURN) &&
      Math.abs(wheat.ripeness - state.ripeness) < 0.02 &&
      Math.abs(scale - state.height) < 0.02 * state.height
    )
      return;
    if (stage !== state.stage) {
      near.current.geometry = wheatGeometry(stage, true);
      far.current.geometry = wheatGeometry(stage, false);
      state.stage = stage;
    }
    Object.assign(state, { x, z, yaw, ripeness: wheat.ripeness, height: scale });
    const meshes = [near.current, far.current, strays.current, stubble.current];
    counts.fill(0);
    for (const field of fields) stand(field, state, meshes, wheat, scale);
    meshes.forEach((mesh, i) => {
      mesh.count = counts[i];
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    });
    sphere.center.set(x, y - ground, z);
    sphere.radius = SHEAVES_TO + 3 + WHEAT_SWAY;
  });
  return (
    <group dispose={null}>
      <instancedMesh
        ref={near}
        name="wide-wheat-ears"
        args={[wheatGeometry('eared', true), wheatMaterial(), NEAR_MOST]}
        count={0}
        visible={false}
        receiveShadow
      />
      <instancedMesh
        ref={far}
        name="wide-wheat-sheaves"
        args={[wheatGeometry('eared', false), wheatMaterial(), FAR_MOST]}
        count={0}
        visible={false}
        receiveShadow
      />
      <instancedMesh
        ref={strays}
        name="wide-wheat-strays"
        args={[fringeGeometry(), wheatMaterial(), STRAY_MOST]}
        count={0}
        visible={false}
        receiveShadow
      />
      <instancedMesh
        ref={stubble}
        name="wide-wheat-stubble"
        args={[(cutDrills ??= drilledStubble()), cutStraw, STUBBLE_MOST]}
        count={0}
        visible={false}
        receiveShadow
      />
    </group>
  );
});
WideWheatNear.displayName = 'WideWheatNear';
