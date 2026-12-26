import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  PALLET_RUN_TOP,
  PALLET_STORE,
  RING,
  RING_PACKER_ID,
  TURNTABLE,
} from '../../constants/palletLineLayout';
import { lineSackProduct } from '../../hooks/useSackProduct';
import { clampFrameDelta } from '../../simulation/lineFlow';
import { artOn } from '../../runtime/artSwitches';
import { floorOn } from '../../constants/floorFinish';
import { getPalletWoodMaterial, palletWood } from '../infrastructure/palletTimber';
import { RingFillingDust } from './RingFillingDust';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { useProcessInspectionStore } from '../../stores/processInspectionStore';
import { getFlourPalletGeometry } from '../../utils/flourSacks';
import {
  getMillSackMaterial,
  MILL_PALLET_SACK_SCALE,
  MILL_SACK_PRODUCTS,
  millSackCuts,
  type MillSackProduct,
} from '../../utils/millSack';
import { useOutlineLod } from '../performance/outlineLod';
import { PALLET_TIMBER } from '../props/LoadingProps';
import {
  createClingFilm,
  FILM_FOOT,
  FILM_TOP,
  FILM_WEB,
  getClingFilmMaterial,
} from '../props/clingFilm';
import { SackArm, type SackArmHandle } from './DispatchArm';
import {
  createPalletLineGeometry,
  createPalletLineMovingGeometry,
  FILM_ROLL,
  MOVING,
  MOVING_REST,
} from './palletLineCraft';
import {
  ARM_FROM,
  CELL_SACKS,
  cellSack,
  cellState,
  createCellSack,
  createCellState,
  FILL_FROM,
  FILL_TO,
  isSack,
  newestSack,
  oldestSack,
  PALLET_ARM,
  PLACES,
  RIDE,
  RING_STEP,
  SACK_SECONDS,
} from './palletLineMotion';
import { SACK_CELL_MATERIAL } from './sackLift';

/** What the belts' drive tells the pallet line: its packer's own rate, 0 when that is still. */
export interface PalletLineDrive {
  readonly ring: number;
}

/** B4: a little dust at each spout as it fills; none on the low tier. */
const FLOUR_DUST = artOn('B4');

/** It opens with a pallet half built and the one before it half wrapped. */
const OPENS_AT = PLACES * 6 + ARM_FROM + 5.4;

/** Flours packed on this line. Bran leaves in bulk. */
const PACKED: readonly MillSackProduct[] = MILL_SACK_PRODUCTS.filter(
  (product) => product !== 'bran'
);
const REMEMBERED = 64;
const SPHERE = new THREE.Sphere(new THREE.Vector3(-16, 1.6, -16.2), 11);

const matrix = new THREE.Matrix4();
const at = new THREE.Vector3();
const spin = new THREE.Quaternion();
const size = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);
const seen = new THREE.Frustum();
const view = new THREE.Matrix4();
const counts = new Int16Array(PACKED.length);

const PALLETS = PALLET_STORE.stacked + 2;
/** Four woods, with grain, as the hall's store has. ART finFloor: goes when it is on for good. */
const WOODS = floorOn(5);
const wood = new THREE.Color();

function createMoving() {
  const bones = Array.from({ length: MOVING.count }, () => new THREE.Bone());
  const mesh = new THREE.SkinnedMesh(createPalletLineMovingGeometry(), SACK_CELL_MATERIAL);
  mesh.name = 'pallet-line-moving';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.add(...bones);
  mesh.bind(
    new THREE.Skeleton(
      bones,
      MOVING_REST.map(([x, y, z]) => new THREE.Matrix4().makeTranslation(-x, -y, -z))
    ),
    new THREE.Matrix4()
  );
  mesh.boundingSphere = SPHERE.clone();
  bones.forEach((bone, i) => bone.position.set(...MOVING_REST[i]));
  return { mesh, bones };
}

/** The web of film from the roll to the load: four corners, moved in place. */
function createWeb() {
  const geometry = new THREE.BufferGeometry();
  const corners = new THREE.BufferAttribute(new Float32Array(12), 3);
  corners.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', corners);
  geometry.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute([0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1], 3)
  );
  geometry.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute([0, 0, 0, 0.75, 0.7, 0, 0.7, 0.75], 2)
  );
  geometry.setIndex([0, 2, 1, 1, 2, 3, 0, 1, 2, 1, 3, 2]);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(TURNTABLE.x, 1, TURNTABLE.z), 2);
  return geometry;
}

/**
 * PACK LINE 1 FROM THE SPOUT TO THE PALLET (B1). One sack can be followed the
 * whole way: hung empty on the ring, filled, closed, across the bridge, along
 * the rollers, up in the arm, down in its course, round on the turntable. All of
 * it is drawn from `palletLineMotion.ts` by one number that only the packer's
 * own rate moves. It reads the plant and changes nothing.
 */
export const PalletLine: React.FC<{ drive: PalletLineDrive }> = React.memo(({ drive }) => {
  const arm = useRef<SackArmHandle>(null);
  const sacks = useRef<(THREE.InstancedMesh | null)[]>([]);
  const cuts = useMemo(() => PACKED.map((product) => millSackCuts(product, false, true)), []);
  const pallets = useRef<THREE.InstancedMesh>(null);
  const film = useRef<THREE.Mesh>(null);
  const web = useRef<THREE.Mesh>(null);
  const sent = useRef(OPENS_AT);
  const quality = useGraphicsStore((store) => store.graphics.quality);
  const written = useRef(-1);
  const state = useMemo(createCellState, []);
  const sack = useMemo(createCellSack, []);
  const still = useMemo(createPalletLineGeometry, []);
  const { mesh: moving, bones } = useMemo(createMoving, []);
  const wrap = useMemo(() => createClingFilm(true), []);
  const webGeometry = useMemo(createWeb, []);
  /** Which flour each of the last sacks holds, by its number. */
  const holds = useMemo(() => {
    const now = PACKED.indexOf(lineSackProduct(useOperationsCampaignStore.getState()));
    return new Int8Array(REMEMBERED).fill(Math.max(0, now));
  }, []);
  const newest = useRef(newestSack({ ...state, sent: OPENS_AT }));

  const write = (inspected: boolean) => {
    cellState(sent.current, state);
    arm.current?.write(state.arm);

    // The ring, its flour, the table, the carriage and the shutter.
    const ring = bones[MOVING.ring];
    ring.rotation.y = state.ring;
    ring.scale.setScalar(inspected ? 0 : 1);
    const round = Math.floor(state.sent);
    for (let i = 0; i < RING.spouts; i += 1) {
      const k = round + i;
      const place = state.sent - k;
      const falling = isSack(k) && place > FILL_FROM && place < FILL_TO && !inspected;
      const stream = bones[MOVING.stream + i];
      stream.rotation.y = state.ring + k * RING_STEP;
      stream.scale.setScalar(falling ? 1 : 0);
    }
    bones[MOVING.table].rotation.y = state.table;
    const foot = PALLET_RUN_TOP + 0.06 + FILM_FOOT;
    const low = foot + (FILM_TOP - FILM_FOOT - FILM_WEB) * state.carriage;
    bones[MOVING.carriage].position.y = low + FILM_WEB / 2;
    bones[MOVING.shutter].scale.y = 1 - 0.94 * state.shutter;

    // Sacks.
    counts.fill(0);
    const last = newestSack(state);
    for (let k = oldestSack(state); k <= last; k += 1) {
      if (inspected && state.sent - k < 0.2 && state.sent - k > -RIDE - 1) continue;
      if (!cellSack(k, state, sack)) continue;
      const group = holds[k % REMEMBERED];
      const mesh = sacks.current[group];
      if (!mesh || counts[group] >= CELL_SACKS) continue;
      size.set(MILL_PALLET_SACK_SCALE, MILL_PALLET_SACK_SCALE * sack.full, MILL_PALLET_SACK_SCALE);
      mesh.setMatrixAt(counts[group], matrix.compose(sack.position, sack.turn, size));
      counts[group] += 1;
    }
    for (let group = 0; group < counts.length; group += 1) {
      const mesh = sacks.current[group];
      if (!mesh) continue;
      mesh.count = counts[group];
      mesh.visible = counts[group] > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }

    // Timber.
    const timber = pallets.current;
    if (timber) {
      let count = PALLET_STORE.stacked;
      for (const pallet of state.pallets) {
        if (pallet.hidden) continue;
        at.set(pallet.x, pallet.y, pallet.z);
        timber.setMatrixAt(count, matrix.compose(at, spin.setFromAxisAngle(UP, pallet.yaw), ONE));
        if (WOODS) {
          // It keeps its own wood from the magazine to the lift.
          const number = state.first - (pallet === state.pallets[0] ? 0 : 1);
          timber.setColorAt(count, palletWood(40 + number, wood));
          timber.instanceColor!.needsUpdate = true;
        }
        count += 1;
      }
      timber.count = count;
      timber.instanceMatrix.needsUpdate = true;
    }

    // Film, as far as it has been laid, and the web still on its way from the roll.
    const load = state.pallets[1];
    const sleeve = film.current;
    const sheet = web.current;
    if (sleeve) {
      sleeve.visible = !load.hidden && load.film > 0;
      sleeve.position.set(load.x, load.y, load.z);
      sleeve.rotation.y = load.yaw;
      wrap.geometry.setDrawRange(0, wrap.drawn(load.film));
    }
    if (sheet) {
      sheet.visible = !load.hidden && load.film > 0 && load.film < 1;
      if (sheet.visible) {
        const high = low + FILM_WEB;
        const near = load.z - 0.4 - 0.045 * Math.abs(Math.sin(2 * load.yaw));
        const corners = webGeometry.getAttribute('position') as THREE.BufferAttribute;
        corners.setXYZ(0, FILM_ROLL.x, low, FILM_ROLL.z + 0.08);
        corners.setXYZ(1, FILM_ROLL.x, high, FILM_ROLL.z + 0.08);
        corners.setXYZ(2, load.x, low, near);
        corners.setXYZ(3, load.x, high, near);
        corners.needsUpdate = true;
      }
    }
  };

  useLayoutEffect(() => {
    for (const mesh of sacks.current) {
      if (!mesh) continue;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.boundingSphere = SPHERE.clone();
    }
    const timber = pallets.current;
    if (timber) {
      timber.boundingSphere = SPHERE.clone();
      for (let i = 0; i < PALLET_STORE.stacked; i += 1) {
        // None sits quite square on the one below.
        const askew = Math.sin(i * 12.9898) * 0.022;
        at.set(
          PALLET_STORE.x + askew * 0.5,
          PALLET_RUN_TOP + 0.2 + i * 0.122,
          PALLET_STORE.z + Math.sin(i * 7.3) * 0.01
        );
        timber.setMatrixAt(i, matrix.compose(at, spin.setFromAxisAngle(UP, askew), ONE));
        if (WOODS) timber.setColorAt(i, palletWood(i + 3, wood));
      }
    }
    write(false);
  }, []);

  useFrame(({ camera }, delta) => {
    const game = useGameSimulationStore.getState();
    if (!game.isTabVisible) return;
    if (drive.ring > 0) sent.current += (clampFrameDelta(delta) * drive.ring) / SACK_SECONDS;
    // A new sack takes the flour being packed as it goes on its spout.
    const next = Math.floor(sent.current + RIDE + 1);
    if (next !== newest.current) {
      const now = PACKED.indexOf(lineSackProduct(useOperationsCampaignStore.getState()));
      for (let k = newest.current + 1; k <= next; k += 1) holds[k % REMEMBERED] = Math.max(0, now);
      newest.current = next;
    }
    const inspected = useProcessInspectionStore.getState().active?.id === RING_PACKER_ID;
    const key = inspected ? -sent.current : sent.current;
    if (written.current === key) return;
    // Out of sight it keeps count and draws nothing.
    seen.setFromProjectionMatrix(
      view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    );
    if (!seen.intersectsSphere(SPHERE)) return;
    written.current = key;
    write(inspected);
  });
  useOutlineLod((group) => sacks.current[group], cuts);

  return (
    <group name="pallet-line" dispose={null}>
      {/* What stands still goes into the hall's own batches. */}
      <mesh
        name="pallet-line-steel"
        geometry={still}
        material={SACK_CELL_MATERIAL}
        castShadow
        receiveShadow
      />
      <group userData={{ noStaticBatch: true }}>
        <primitive object={moving} />
        {FLOUR_DUST && quality !== 'low' && <RingFillingDust sent={sent} />}
        <SackArm ref={arm} place={PALLET_ARM} />
        {PACKED.map((product, group) => (
          <instancedMesh
            key={product}
            name={`pallet-line-sacks-${product}`}
            ref={(mesh) => {
              sacks.current[group] = mesh;
            }}
            args={[cuts[group][0].geometry, getMillSackMaterial(), CELL_SACKS]}
            castShadow
            receiveShadow
          />
        ))}
        <instancedMesh
          name="pallet-line-pallets"
          ref={pallets}
          args={[
            getFlourPalletGeometry().pallet,
            WOODS ? getPalletWoodMaterial() : PALLET_TIMBER,
            PALLETS,
          ]}
          castShadow
          receiveShadow
        />
        <mesh
          name="pallet-line-film"
          ref={film}
          geometry={wrap.geometry}
          material={getClingFilmMaterial()}
          renderOrder={2}
        />
        <mesh
          name="pallet-line-web"
          ref={web}
          geometry={webGeometry}
          material={getClingFilmMaterial()}
          renderOrder={2}
        />
      </group>
    </group>
  );
});
