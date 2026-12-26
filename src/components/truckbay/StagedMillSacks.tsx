import React, { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { MillSackProduct } from '../../textures/millSackPrint';
import { useMaterialFlowStore, type ProductionBatch } from '../../stores/materialFlowStore';
import { MILL_RECIPES } from '../../stores/operationsCampaignStore';
import {
  getMillSackMaterial,
  MILL_PALLET_LAYOUT,
  MILL_PALLET_SACK_SCALE,
  millSackCuts,
} from '../../utils/millSack';
import { artOn } from '../../runtime/artSwitches';
import { useOutlineLod } from '../performance/outlineLod';
import { stagedPalletSettle } from './stagedSettle';
import {
  getStagedFlourBagCount,
  stagedPalletPosition,
  STAGING_BAG_CAPACITY,
  STAGING_LAYOUT,
} from './palletStagingLayout';

/**
 * How many of the staged sacks are printed strong white: released flour whose
 * stamp meets that recipe's minimum. The rest is packed as community flour. The
 * two always add up to the plant's own count.
 */
export function stagedStrongSacks(batches: readonly ProductionBatch[]): number {
  const strong = batches.filter(
    (batch) => (batch.qualityScore ?? 100) >= MILL_RECIPES.strong_white.minimumQuality
  );
  return Math.min(getStagedFlourBagCount(batches), getStagedFlourBagCount(strong));
}

const matrix = new THREE.Matrix4();
const place = new THREE.Vector3();
const turn = new THREE.Quaternion();
const size = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** Sack `index` of the dispatch box, in its own metres. */
export function stagedSackMatrix(index: number, target: THREE.Matrix4): THREE.Matrix4 {
  const pallet = stagedPalletPosition(Math.floor(index / STAGING_LAYOUT.bagsPerPallet));
  const { position, rotationY, press } = MILL_PALLET_LAYOUT[index % STAGING_LAYOUT.bagsPerPallet];
  const scale = STAGING_LAYOUT.scale;
  place.set(...position).multiplyScalar(scale);
  let yaw = rotationY;
  // ART finYard: the sacks go round with their pallet.
  if (artOn('finYard')) {
    const settle = stagedPalletSettle(Math.floor(index / STAGING_LAYOUT.bagsPerPallet));
    place.applyAxisAngle(UP, settle.turn);
    place.x += settle.dx;
    place.z += settle.dz;
    yaw += settle.turn;
  }
  return target.compose(
    place.set(pallet[0] + place.x, pallet[1] + place.y, pallet[2] + place.z),
    turn.setFromAxisAngle(UP, yaw),
    size.set(...press).multiplyScalar(MILL_PALLET_SACK_SCALE * scale)
  );
}

const StagedSet: React.FC<{ product: MillSackProduct; from: number; to: number }> = ({
  product,
  from,
  to,
}) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const cuts = useMemo(() => [millSackCuts(product, true)], [product]);
  useOutlineLod(() => ref.current, cuts);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    for (let i = from; i < to; i++) mesh.setMatrixAt(i - from, stagedSackMatrix(i, matrix));
    mesh.count = to - from;
    mesh.visible = to > from;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
  }, [from, to]);
  return (
    <instancedMesh
      ref={ref}
      name={`staged-sacks-${product}`}
      args={[cuts[0][0].geometry, getMillSackMaterial(), STAGING_BAG_CAPACITY]}
      castShadow
      receiveShadow
      dispose={null}
    />
  );
};

/** The released sacks waiting in the dispatch box, each in the print of its flour. */
export const StagedMillSacks: React.FC<{ count: number }> = ({ count }) => {
  const graded = useMaterialFlowStore((state) => stagedStrongSacks(state.productionBatches));
  const strong = Math.min(count, graded);
  return (
    <>
      <StagedSet product="strong" from={0} to={strong} />
      <StagedSet product="community" from={strong} to={count} />
    </>
  );
};
