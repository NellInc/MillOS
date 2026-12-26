/**
 * The boat's load (ART E8boat): four trays of the mill's sacks, a hand crane at the wharf
 * and one at the landing, and the sacks that stay aboard. Where each is follows from the
 * hour (`simulation/canalWork.ts`). Scenery: nothing in the plant counts these sacks.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { STACK_HALF, canalStacks } from '../../constants/canalLockLayout';
import { CRANE, CRANES, SPOT, TRAY, sampleCanalCargo } from '../../simulation/canalWork';
import { MILL_LOAD_SCALE, getMillPalletSacks, getMillSackMaterial } from '../../utils/millSack';
import { applyWorldSurface } from '../../utils/worldSurface';
import { artOn } from '../../runtime/artSwitches';
import {
  CRANK,
  createCraneJib,
  createCranePost,
  createCrank,
  createFall,
  createHook,
  createSlings,
  createTray,
} from './canalCargoParts';
import { canalCargoDrawn, canalCargoNow, canalFollowers, type CanalFrame } from './canalVoyageNow';
import { createCargoSheets } from './cargoSheets';
import { createRigidSet } from './rigidSet';

const SACKS = 6;
/** A load of the same on the old pallet at the wharf's end. It never moves. */
const WAITING = new THREE.Matrix4().makeTranslation(-152.55, 0.032, 6.2);
/** Where the sacks that stay aboard lie, in the boat's frame. */
const STOW = new THREE.Matrix4().makeTranslation(0, -0.2, -0.78);

const _aboard = new THREE.Matrix4();
const OFF_TRAYS = [_aboard, WAITING] as const;
const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const NOWHERE = new THREE.Matrix4().makeScale(0, 0, 0).setPosition(CRANE.x, -2, 60);

const at = (x: number, y: number, z: number, yaw = 0, pitch = 0, stretch = 1) =>
  _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(0, yaw, pitch)), _s.set(1, stretch, 1));

/** The stacks stop a visitor on foot, but never one who already stands where a tray lands. */
function holdGround(camera: THREE.Camera) {
  canalStacks.length = CRANES.length * SPOT.length;
  CRANES.forEach(({ z }, crane) =>
    SPOT.forEach((heading, spot) => {
      const i = crane * SPOT.length + spot;
      const stack = (canalStacks[i] ??= {
        x: CRANE.x + CRANE.reach * Math.cos(heading),
        z: z + CRANE.reach * Math.sin(heading),
        solid: false,
      });
      const here = canalCargoNow.trays.some(
        (tray) =>
          (tray.on === 'wharf' || tray.on === 'landing') &&
          Math.abs(tray.x - stack.x) + Math.abs(tray.z - stack.z) < 0.1
      );
      camera.getWorldPosition(_p);
      stack.solid =
        here && (stack.solid || Math.hypot(_p.x - stack.x, _p.z - stack.z) > STACK_HALF + 0.6);
    })
  );
}

export const CanalCargo: React.FC = () => {
  const root = useRef<THREE.Group>(null);
  const sacks = useRef<THREE.InstancedMesh>(null);
  const parts = useMemo(() => {
    const post = createCranePost();
    const other = post.clone();
    post.translate(CRANE.x, CRANES[0].coping, CRANES[0].z);
    other.translate(CRANE.x, CRANES[1].coping, CRANES[1].z);
    const box = new THREE.Box3(
      new THREE.Vector3(-154, 0, 5),
      new THREE.Vector3(-143, 4.6, CRANES[1].z + 3)
    );
    const crane = [createCraneJib, createCrank, createFall, createHook, createSlings];
    return {
      posts: [post, other],
      // For each crane its five parts, then the four trays.
      set: createRigidSet(
        [
          ...[0, 1].flatMap(() => crane.map((make) => make())),
          ...Array.from({ length: TRAY.count }, createTray),
        ],
        box
      ),
      sack: getMillPalletSacks('strong', SACKS)
        .clone()
        .scale(MILL_LOAD_SCALE, MILL_LOAD_SCALE, MILL_LOAD_SCALE)
        // From the pallet's deck to the tray's.
        .translate(0, 0.078 - 0.06 * MILL_LOAD_SCALE, 0),
      skin: getMillSackMaterial(),
      paint: applyWorldSurface(
        new THREE.MeshStandardMaterial({
          name: 'canal-cargo',
          vertexColors: true,
          roughness: 0.62,
          metalness: 0.06,
        }),
        'vehicle',
        { weatherWet: true }
      ),
      sphere: box.getBoundingSphere(new THREE.Sphere()),
    };
  }, []);
  const sheets = useMemo(
    () => (artOn('endWater') ? createCargoSheets(TRAY.count + 2, parts.sphere) : null),
    [parts]
  );
  useEffect(() => () => sheets?.dispose(), [sheets]);
  useEffect(
    () => () => {
      parts.posts.forEach((post) => post.dispose());
      parts.set.geometry.dispose();
      parts.sack.dispose();
      parts.paint.dispose();
    },
    [parts]
  );
  useEffect(() => {
    let last = NaN;
    const follow = ({ hour, boat, camera }: CanalFrame) => {
      const load = sacks.current;
      if (!load || !root.current) return;
      const { set } = parts;
      const cargo = canalCargoNow;
      boat.updateMatrix();
      // The sacks aboard ride with her even while the hour stands still.
      load.setMatrixAt(TRAY.count, _aboard.multiplyMatrices(boat.matrix, STOW));
      if (hour !== last || cargo.trays.some((tray) => tray.on === 'boat')) {
        last = hour;
        sampleCanalCargo(hour, cargo);
        canalCargoDrawn.current = true;
        cargo.cranes.forEach((crane, i) => {
          const { z, coping } = CRANES[i];
          const [hx, hz] = [
            CRANE.x + CRANE.reach * Math.cos(crane.heading),
            z + CRANE.reach * Math.sin(crane.heading),
          ];
          const k = i * 5;
          set.place(k, at(CRANE.x, coping, z, -crane.heading));
          set.place(
            k + 1,
            at(CRANE.x, coping + CRANE.crank, z - CRANK.off, 0, crane.turns * Math.PI * 2)
          );
          set.place(k + 2, at(hx, coping + CRANE.head, hz, 0, 0, CRANE.head - crane.hook - 0.2));
          set.place(k + 3, at(hx, coping + crane.hook, hz, -crane.heading));
          set.place(
            k + 4,
            crane.tray < 0 ? NOWHERE : at(hx, coping + crane.hook - TRAY.ring, hz, -crane.heading)
          );
        });
        cargo.trays.forEach((tray, i) => {
          at(tray.x, tray.y, tray.z, tray.yaw);
          if (tray.on === 'boat') _m.premultiply(boat.matrix);
          set.place(10 + i, _m);
          load.setMatrixAt(i, _m);
        });
        set.done();
        holdGround(camera);
      }
      load.instanceMatrix.needsUpdate = true;
      sheets?.follow(cargo, boat.matrix, OFF_TRAYS, camera);
    };
    canalFollowers.add(follow);
    return () => {
      canalFollowers.delete(follow);
      canalCargoDrawn.current = false;
    };
  }, [parts, sheets]);
  return (
    <group name="canal-cargo">
      {parts.posts.map((post, i) => (
        <mesh
          key={i}
          name="canal-crane-post"
          geometry={post}
          material={parts.paint}
          castShadow
          receiveShadow
          dispose={null}
        />
      ))}
      <group ref={root} userData={{ dynamic: true, noStaticBatch: true }}>
        <mesh
          name="canal-crane-moving"
          geometry={parts.set.geometry}
          material={parts.paint}
          castShadow
          receiveShadow
          dispose={null}
        />
        <instancedMesh
          ref={(mesh) => {
            sacks.current = mesh;
            if (!mesh) return;
            mesh.boundingSphere = parts.sphere;
            mesh.setMatrixAt(TRAY.count + 1, WAITING);
          }}
          name="canal-cargo-sacks"
          args={[parts.sack, parts.skin, TRAY.count + 2]}
          castShadow
          receiveShadow
          dispose={null}
        />
        {sheets && <primitive object={sheets.mesh} dispose={null} />}
      </group>
    </group>
  );
};
