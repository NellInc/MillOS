import React, { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { MILL_SACK_PRODUCTS, type MillSackProduct } from '../../textures/millSackPrint';
import { getFlourPalletGeometry } from '../../utils/flourSacks';
import {
  getMillSackGeometry,
  getMillSackMaterial,
  MILL_LOAD_SCALE,
  MILL_PALLET_LAYOUT,
  millSackCuts,
} from '../../utils/millSack';
import { floorOn } from '../../constants/floorFinish';
import { useOutlineLod, type OutlineCut } from '../performance/outlineLod';
import { getClingFilmGeometry, getClingFilmMaterial } from '../props/clingFilm';
import { getPalletWoodMaterial, palletWood } from './palletTimber';
import { hallLoads, type HallLoad } from './hallSackPlan';

/** The unit pallet's height, and its lift so that its feet stand on the floor. */
const PALLET_HEIGHT = 0.12 * MILL_LOAD_SCALE;
const PALLET_LIFT = PALLET_HEIGHT / 2;
const UP = new THREE.Vector3(0, 1, 0);

/** Repeatable -1 to 1 for a load's own small wander off square. */
const wander = (index: number, salt: number): number => {
  const n = Math.sin(index * 91.7 + salt * 47.3) * 24634.63;
  return (n - Math.floor(n)) * 2 - 1;
};

export interface StoredSackMatrices {
  readonly pallets: THREE.Matrix4[];
  readonly sacks: Readonly<Record<MillSackProduct, THREE.Matrix4[]>>;
  /** The film round each load that has it. */
  readonly films: THREE.Matrix4[];
}

// ART finFloor: stacks where every sack lies as the forklifts carry it go when finFloor is on for good
const LOOSE = floorOn(5);
const FLAT = new THREE.Vector3();
/**
 * How sack `index` of load `load` lies, beyond its place in the shared stack: turned
 * and shifted a little and not quite level, one in ten well askew. Only for loads that
 * stay where they are; what a forklift lifts is the same on its forks as on the floor.
 */
function lie(load: number, index: number, position: THREE.Vector3, turn: THREE.Quaternion) {
  const w = (salt: number) => wander(load * 12 + index, salt);
  const askew = Math.abs(w(4)) < 0.1;
  const yaw = askew ? Math.sign(w(5)) * 0.135 : w(5) * 0.06;
  position.x += w(6) * 0.0075;
  position.z += w(7) * 0.0075;
  FLAT.set(w(8) * 0.014, 1, w(9) * 0.02).normalize();
  turn.premultiply(tip.setFromAxisAngle(UP, yaw)).premultiply(tip.setFromUnitVectors(UP, FLAT));
}
const tip = new THREE.Quaternion();

/** World matrices for every pallet and every sack of the plan. */
export function buildStoredSacks(loads: readonly HallLoad[] = hallLoads()): StoredSackMatrices {
  const pallets: THREE.Matrix4[] = [];
  const films: THREE.Matrix4[] = [];
  const sacks: Record<MillSackProduct, THREE.Matrix4[]> = {
    strong: [],
    community: [],
    cornmeal: [],
    bran: [],
  };
  const turn = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const palletScale = new THREE.Vector3(MILL_LOAD_SCALE, MILL_LOAD_SCALE, MILL_LOAD_SCALE);
  loads.forEach((load, index) => {
    const placePallet = (level: number, loose: boolean) => {
      // Empties are thrown on a pile; a load was set down by a forklift.
      const slip = loose ? 0.022 : 0.012;
      return new THREE.Matrix4().compose(
        new THREE.Vector3(
          load.x + wander(index * 12 + level, 1) * slip,
          load.baseY + PALLET_LIFT + level * PALLET_HEIGHT,
          load.z + wander(index * 12 + level, 2) * slip
        ),
        turn.setFromAxisAngle(UP, load.rotation + wander(index * 12 + level, 3) * 0.02),
        palletScale
      );
    };
    if ('empty' in load.stock) {
      for (let level = 0; level < load.stock.empty; level++) pallets.push(placePallet(level, true));
      return;
    }
    const pallet = placePallet(0, false);
    pallets.push(pallet);
    const list = sacks[load.stock.product];
    // A half turn sends the next load's odd sacks to the other corner.
    const half = index % 2 ? Math.PI : 0;
    const face = new THREE.Matrix4().makeRotationY(half);
    if (load.wrapped) films.push(pallet.clone());
    MILL_PALLET_LAYOUT.slice(0, load.stock.sacks).forEach(({ position, rotationY, press }, i) => {
      const place = new THREE.Vector3(...position);
      turn.setFromAxisAngle(UP, rotationY);
      if (LOOSE && !load.wrapped) lie(index, i, place, turn);
      const sack = new THREE.Matrix4().compose(
        place,
        turn,
        one.set(...press).multiplyScalar(1 / MILL_LOAD_SCALE)
      );
      list.push(pallet.clone().multiply(face).multiply(sack));
    });
  });
  return { pallets, sacks, films };
}

const StillSet: React.FC<{
  name: string;
  geometry: THREE.BufferGeometry;
  /** `geometry` and plainer cuts of it for the distance, if it has them. */
  cuts?: readonly OutlineCut[];
  material: THREE.Material;
  matrices: readonly THREE.Matrix4[];
  /** A colour for each one, by its number. */
  colour?: (index: number, out: THREE.Color) => THREE.Color;
  film?: boolean;
}> = ({ name, geometry, cuts, material, matrices, colour, film = false }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  useOutlineLod(() => ref.current, cuts ? [cuts] : []);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
    if (colour) {
      const shade = new THREE.Color();
      matrices.forEach((_, i) => mesh.setColorAt(i, colour(i, shade)));
      mesh.instanceColor!.needsUpdate = true;
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
  }, [matrices, colour]);
  return (
    <instancedMesh
      ref={ref}
      name={name}
      args={[geometry, material, matrices.length]}
      matrixAutoUpdate={false}
      castShadow={!film}
      receiveShadow={!film}
      renderOrder={film ? 2 : 0}
      dispose={null}
    />
  );
};

/** Every stored load in the hall: the pallets, then one set of sacks to each flour. */
export const HallStoredSacks: React.FC<{ palletMaterial: THREE.Material }> = ({
  palletMaterial,
}) => {
  const { pallets, sacks, films } = useMemo(() => buildStoredSacks(), []);
  return (
    <group name="hall-stored-sacks">
      <StillSet
        name="hall-pallets"
        geometry={getFlourPalletGeometry().pallet}
        material={LOOSE ? getPalletWoodMaterial() : palletMaterial}
        matrices={pallets}
        colour={LOOSE ? palletWood : undefined}
      />
      {films.length > 0 && (
        <StillSet
          name="hall-load-film"
          geometry={getClingFilmGeometry()}
          material={getClingFilmMaterial()}
          matrices={films}
          film
        />
      )}
      {MILL_SACK_PRODUCTS.map((product) => (
        <StillSet
          key={product}
          name={`hall-sacks-${product}`}
          geometry={getMillSackGeometry(product, true)}
          cuts={millSackCuts(product, true)}
          material={getMillSackMaterial()}
          matrices={sacks[product]}
        />
      ))}
    </group>
  );
};
