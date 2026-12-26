/**
 * THE GRAIN INTAKE (art entry D6): what stands at the receiving dock whether a
 * lorry is there or not (the floor grate, the mill's store of sacks and film at
 * the dock door, and the hand who sweeps up), and the wheat and dust while one tips.
 *
 * Put at the docked lorry's own place, so everything here is in its metres.
 */
import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { MILL_LIVERY } from '../../constants/millLivery';
import { RENDER_ORDER } from '../../constants/renderLayers';
import { forkliftCargoStation } from '../../stores/forkliftCargoStore';
import { getFlourPalletGeometry } from '../../utils/flourSacks';
import { applyWorldSurface } from '../../utils/worldSurface';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';
import { lampsLightGround } from '../exterior/ValleyLamps';
import { packerSuppliesGeometry } from '../models/packerSupplies';
import { SceneText } from '../shared/SceneText';
import { DOCK_PAINT_MATERIAL } from './dockPaint';
import { useDrawnFromTheStart } from './drawnFromTheStart';
import {
  GOODS_STORE,
  goodsStoreGeometry,
  goodsStoreLining,
  GRATE,
  grateGeometry,
  RECEIVING_STAND,
} from './grainIntakeParts';
import {
  createMoundGeometry,
  createSheetGeometry,
  DUST,
  KERNELS,
  landingZ,
  poseDust,
  poseKernels,
  wheatFalls,
  writeMound,
  writeSheet,
} from './grainPour';
import { GRAIN_INTAKE_NOW } from './grainTipMotion';
import { IntakeSweeper, type LorryNow } from './IntakeSweeper';
import {
  HOLLOW_TRAILER,
  TRAILER_FORK_SLOT_Z,
  trailerDoorLeaf,
  trailerDoorMatrix,
} from './hollowTrailerParts';
import { inboundPalletShown } from './trailerCargo';
import {
  createDustMaterial,
  createHeapMaterial,
  createSheetMaterial,
  lampLightWheat,
} from './wheatFinish';

const GRATE_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'grain-intake-grate',
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.7,
    metalness: 0,
  }),
  'metal',
  { weatherWet: true }
);
const LINING_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'goods-store-lining',
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.82,
    metalness: 0,
  }),
  'vehicle'
);
const KERNEL_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'grain-intake-kernels',
  color: '#f0bd5c',
  emissive: '#c98a3a',
  emissiveIntensity: 0,
  roughness: 0.7,
  metalness: 0,
});

/** Past this the loose kernels and the dust are not worth their draws. */
const NEAR_METRES = 75;
/** Past this the grains left on the bars cannot be made out. */
const GRAINS_METRES = 32;
/** Past this the grate is a few dark pixels on a dark apron. */
const GRATE_METRES = 130;
/** Past this the store's inside cannot be made out. */
const INSIDE_METRES = 60;
const PALLET_LIFT = HOLLOW_TRAILER.floorY + 0.002 + 0.06;

export interface GrainIntakeProps {
  readonly stateRef: MutableRefObject<LorryNow & { readonly doorOpenAmount: number }>;
}

/**
 * The yard's lamps light the ground with a sheet of glow 0.1 m up, which would
 * gild the mound's foot and stop. Drawn after it, the mound is lit as one.
 */
const overTheLampPool = (material: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial => {
  material.transparent = true;
  return material;
};

/** The wheat over the grate and in it. */
function Pour() {
  const root = useRef<THREE.Group>(null);
  const waiting = useDrawnFromTheStart(root);
  const sheet = useRef<THREE.Mesh>(null);
  const mound = useRef<THREE.Mesh>(null);
  const kernels = useRef<THREE.InstancedMesh>(null);
  const dust = useRef<THREE.InstancedMesh>(null);
  const made = useMemo(
    () => ({
      sheet: createSheetGeometry(),
      mound: createMoundGeometry(),
      sheetMaterial: createSheetMaterial(),
      heap: overTheLampPool(createHeapMaterial('grain-intake-mound')),
      dust: createDustMaterial(),
      facing: new THREE.Quaternion(),
      parent: new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 1, 0),
        -RECEIVING_STAND.yaw
      ),
      reach: new THREE.Sphere(new THREE.Vector3(0, 0.9, GRATE.z), 3.4),
    }),
    []
  );
  const flew = useRef(true);
  useLayoutEffect(
    () => () => {
      made.sheet.dispose();
      made.mound.dispose();
      made.dust.dispose();
      for (const material of [made.sheetMaterial, made.heap]) {
        material.map?.dispose();
        material.normalMap?.dispose();
        material.dispose();
      }
    },
    [made]
  );
  useFrame(({ camera }) => {
    const now = GRAIN_INTAKE_NOW;
    const night = EXTERIOR_LAMP_LEVEL.value;
    const theirOwn = lampsLightGround();
    lampLightWheat(made.sheetMaterial, night, night, theirOwn);
    lampLightWheat(made.heap, night, night, theirOwn);
    lampLightWheat(KERNEL_MATERIAL, night, night, theirOwn);
    const away = Math.hypot(
      camera.position.x,
      camera.position.y,
      camera.position.z - RECEIVING_STAND.z
    );
    const far = away > NEAR_METRES;
    const falls = wheatFalls(now);
    if (sheet.current) {
      if (falls) {
        writeSheet(made.sheet, now);
        if (made.sheetMaterial.map) made.sheetMaterial.map.offset.y = (now.seconds * 2.6) % 1;
      }
      sheet.current.visible = falls || waiting.current;
    }
    if (mound.current) {
      const stands = now.pit > 0.012;
      if (stands) writeMound(made.mound, now);
      // Drawn once under the bars with the first picture, out of sight.
      mound.current.scale.setScalar(stands ? 1 : 0.001);
      mound.current.visible = stands || waiting.current;
    }
    if (kernels.current) {
      const flying = falls && !far;
      // Once more after the last has landed, which leaves the ones on the bars.
      if (flying || flew.current) poseKernels(kernels.current, now.seconds, now);
      flew.current = flying;
      kernels.current.visible = flying || away < GRAINS_METRES || waiting.current;
    }
    if (dust.current) {
      const hangs = now.dust > 0.015 && !far;
      if (hangs) {
        made.facing.copy(made.parent).multiply(camera.quaternion);
        poseDust(dust.current, now.seconds, now.dust, made.facing);
      }
      made.dust.opacity = 0.42 * now.dust;
      dust.current.visible = hangs || waiting.current;
    }
  });
  return (
    <group ref={root} userData={{ noStaticBatch: true, dynamic: true }}>
      <mesh
        ref={sheet}
        name="grain-intake-sheet"
        geometry={made.sheet}
        material={made.sheetMaterial}
        castShadow
        receiveShadow
      />
      <mesh
        ref={mound}
        name="grain-intake-mound"
        geometry={made.mound}
        material={made.heap}
        position={[0, 0, landingZ()]}
        receiveShadow
        renderOrder={RENDER_ORDER.steamPlume - 0.5}
      />
      <instancedMesh
        ref={(mesh) => {
          kernels.current = mesh;
          if (mesh) mesh.boundingSphere = made.reach.clone();
        }}
        name="grain-intake-kernels"
        args={[KERNELS.shape, KERNEL_MATERIAL, KERNELS.count]}
      />
      <instancedMesh
        ref={(mesh) => {
          dust.current = mesh;
          if (mesh) mesh.boundingSphere = made.reach.clone();
        }}
        name="grain-intake-dust"
        args={[DUST.shape, made.dust, DUST.count]}
        receiveShadow
        renderOrder={RENDER_ORDER.steamPlume}
      />
    </group>
  );
}

const SIDES = [-1, 1] as const;
/** The dock's store: its doors follow the ones the dock used to open on the trailer. */
function GoodsStore({ stateRef }: GrainIntakeProps) {
  const moving = useRef<THREE.Group>(null);
  const waiting = useDrawnFromTheStart(moving);
  const doors = useRef<(THREE.Group | null)[]>([null, null]);
  const inside = useRef<THREE.Group>(null);
  const boards = useRef<(THREE.Group | null)[]>([null, null]);
  const store = useRef<THREE.Mesh>(null);
  const next = useRef<THREE.Group>(null);
  const live = useMemo(
    () => ({
      angle: Number.NaN,
      memory: { taken: false },
      station: forkliftCargoStation('forklift-2', 'pickup'),
    }),
    []
  );
  useFrame(({ camera }) => {
    const open = stateRef.current.doorOpenAmount;
    const angle = open * 1.32;
    if (angle !== live.angle) {
      live.angle = angle;
      SIDES.forEach((side, index) => {
        const door = doors.current[index];
        if (!door) return;
        trailerDoorMatrix(side, angle, door.matrix);
        door.matrixWorldNeedsUpdate = true;
      });
    }
    if (inside.current) {
      const mouth = RECEIVING_STAND.z - HOLLOW_TRAILER.mouthZ;
      const dz = camera.position.z - mouth;
      // The doorway faces the hall: from the yard there is nothing to see in it.
      inside.current.visible =
        waiting.current ||
        (open > 0.002 && dz > -5 && Math.hypot(camera.position.x, dz) < INSIDE_METRES);
      // Shut, the doors have the dock's shelter round them and its shutter in front.
      for (const door of doors.current) if (door) door.visible = inside.current.visible;
    }
    // One board faces the camera at a time.
    const away = Math.hypot(camera.position.x, camera.position.z - RECEIVING_STAND.z);
    SIDES.forEach((side, index) => {
      const board = boards.current[index];
      // The stand is turned about, so its +x looks to the world's -x.
      if (board) board.visible = waiting.current || -side * camera.position.x > 1;
    });
    if (store.current) store.current.castShadow = away < NEAR_METRES;
    if (next.current)
      next.current.visible =
        waiting.current ||
        (live.station !== null &&
          inboundPalletShown(live.memory, open > 0.002, live.station.station));
  });
  const { pallets } = GOODS_STORE;
  return (
    <>
      <mesh
        ref={store}
        name="goods-store"
        geometry={goodsStoreGeometry()}
        material={DOCK_PAINT_MATERIAL}
        castShadow
        receiveShadow
      />
      {SIDES.map((side, index) => (
        <group
          key={side}
          ref={(group) => {
            boards.current[index] = group;
          }}
          position={[
            side * (GOODS_STORE.halfWidth + 0.024),
            GOODS_STORE.board.y,
            GOODS_STORE.board.z,
          ]}
          rotation={[0, (side * Math.PI) / 2, 0]}
        >
          <SceneText
            fontSize={0.35}
            letterSpacing={0.03}
            lineHeight={1.2}
            textAlign="center"
            color={MILL_LIVERY.greenDeep}
            anchorX="center"
            anchorY="middle"
            surface="painted"
          >
            {'SACKS\nAND FILM'}
          </SceneText>
        </group>
      ))}
      <group ref={moving} userData={{ noStaticBatch: true, dynamic: true }}>
        {SIDES.map((side, index) => {
          const leaf = trailerDoorLeaf(side);
          return (
            <group
              key={side}
              ref={(group) => {
                doors.current[index] = group;
                if (group)
                  trailerDoorMatrix(side, stateRef.current.doorOpenAmount * 1.32, group.matrix);
              }}
              matrixAutoUpdate={false}
            >
              <mesh
                name="goods-store-door"
                geometry={leaf.panel}
                material={DOOR_MATERIAL}
                castShadow
                receiveShadow
              />
              <mesh
                name="goods-store-door-iron"
                geometry={leaf.hardware}
                material={LINING_MATERIAL}
                receiveShadow
              />
            </group>
          );
        })}
        <group ref={inside} name="goods-store-inside">
          <mesh
            name="goods-store-lining"
            geometry={goodsStoreLining()}
            material={LINING_MATERIAL}
            receiveShadow
          />
          <instancedMesh
            ref={(mesh) => {
              if (mesh) placePallets(mesh, 0.62);
            }}
            name="goods-store-pallets"
            args={[getFlourPalletGeometry().pallet, PALLET_MATERIAL, pallets.length]}
          />
          <instancedMesh
            ref={(mesh) => {
              if (mesh) placePallets(mesh, 0.62, 0.06);
            }}
            name="goods-store-supplies"
            args={[packerSuppliesGeometry(), LINING_MATERIAL, pallets.length]}
          />
          <group ref={next} position={[0, PALLET_LIFT, TRAILER_FORK_SLOT_Z]}>
            <mesh
              geometry={getFlourPalletGeometry().pallet}
              material={PALLET_MATERIAL}
              receiveShadow
            />
            <mesh
              geometry={packerSuppliesGeometry()}
              material={LINING_MATERIAL}
              position={[0, 0.06, 0]}
              receiveShadow
            />
          </group>
        </group>
      </group>
    </>
  );
}
const DOOR_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'goods-store-door',
    color: MILL_LIVERY.green,
    roughness: 0.6,
    metalness: 0,
  }),
  'vehicle',
  { weatherWet: true }
);
const PALLET_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'goods-store-pallet',
    color: '#90704b',
    vertexColors: true,
    roughness: 0.88,
  }),
  'vehicle'
);
const matrix = new THREE.Matrix4();
const tone = new THREE.Color();
/** Four pallets at the back, in the shade the store's own depth gives them. */
function placePallets(mesh: THREE.InstancedMesh, shade: number, lift = 0): void {
  GOODS_STORE.pallets.forEach(([x, z], i) => {
    mesh.setMatrixAt(
      i,
      matrix.makeRotationY(i % 2 ? Math.PI : 0).setPosition(x, PALLET_LIFT + lift, z)
    );
    mesh.setColorAt(i, tone.setScalar(shade - (i < 2 ? 0.1 : 0)));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
}

/** Everything the receiving dock gains, at the docked lorry's place. */
export function GrainIntake({ stateRef }: GrainIntakeProps) {
  const grate = useRef<THREE.Mesh>(null);
  const waiting = useDrawnFromTheStart(grate);
  useFrame(({ camera }) => {
    if (grate.current)
      grate.current.visible =
        waiting.current ||
        Math.hypot(camera.position.x, camera.position.y, camera.position.z - RECEIVING_STAND.z) <
          GRATE_METRES;
  });
  return (
    <group
      name="grain-intake"
      position={[RECEIVING_STAND.x, 0, RECEIVING_STAND.z]}
      rotation={[0, RECEIVING_STAND.yaw, 0]}
    >
      <mesh
        ref={grate}
        name="grain-intake-grate"
        geometry={grateGeometry()}
        material={GRATE_MATERIAL}
        receiveShadow
      />
      <Pour />
      <GoodsStore stateRef={stateRef} />
      <IntakeSweeper stateRef={stateRef} wheat={KERNEL_MATERIAL} />
    </group>
  );
}
