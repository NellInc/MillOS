import React, { useEffect, useLayoutEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGraphicsStore } from '../../../stores/graphicsStore';
import { GENERATED_ASSET_PATHS, useDracoGLTF } from '../../../utils/modelLoader';
import { WindDriver } from '../WindDriver';
import { TREE_KINDS, type BakedTree, type TreeKind } from './treeKinds';
import { shapeFromBark } from './treeShape';
import { treeStands, treeStandsVersion } from './treeStands';
import {
  FOREST_TIERS,
  growTreeShape,
  hasTreeShape,
  KINDS,
  setTreeShape,
  ValleyForest,
} from './ValleyForest';

/** Bark and leaf cards of a baked tree, told apart as `ProcFloraDressing` does. */
export function bakedParts(scene: THREE.Object3D) {
  let bark: THREE.BufferGeometry | null = null,
    leaves: THREE.BufferGeometry | null = null;
  scene.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const material = Array.isArray(node.material) ? node.material[0] : node.material;
    const cut = material.alphaTest > 0 || /_leaf_/i.test(material.name);
    if (cut) leaves ??= node.geometry;
    else bark ??= node.geometry;
  });
  return bark && leaves ? { bark, leaves } : null;
}

/** Reads a kind's shape out of the model the valley ships for it. */
const BakedShape: React.FC<{ kind: TreeKind; baked: BakedTree }> = ({ kind, baked }) => {
  const { scene } = useDracoGLTF(GENERATED_ASSET_PATHS[baked]);
  useLayoutEffect(() => {
    if (hasTreeShape(kind)) return;
    const parts = bakedParts(scene);
    if (parts) setTreeShape(kind, shapeFromBark(parts.bark, parts.leaves).shape);
    else growTreeShape(kind);
  }, [scene, kind]);
  return null;
};
const GrownShape: React.FC<{ kind: TreeKind }> = ({ kind }) => {
  useLayoutEffect(() => growTreeShape(kind), [kind]);
  return null;
};

/** What stands in for a model that could not be loaded: a lime. Suspense waits with nothing. */
class ModelOrLime extends React.Component<
  { kind: TreeKind; children: React.ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? <GrownShape kind={this.props.kind} /> : this.props.children;
  }
}

/**
 * Every branching tree in the valley, drawn together (art entry E2). Mount it
 * once, in the scene's own frame, beside the ground cover.
 */
export const ValleyTrees: React.FC = () => {
  const quality = useGraphicsStore((state) => state.graphics.quality);
  const tier = FOREST_TIERS[quality] ?? FOREST_TIERS.medium;
  const forest = useMemo(() => new ValleyForest(), []);
  const planted = React.useRef(-1);
  useEffect(() => {
    planted.current = -1;
    return () => forest.dispose();
  }, [forest]);
  useLayoutEffect(() => forest.refresh(), [forest, tier]);
  useFrame(({ camera }) => {
    if (planted.current !== treeStandsVersion()) {
      planted.current = treeStandsVersion();
      forest.plant(treeStands());
    }
    camera.updateMatrixWorld();
    forest.update(camera, tier);
  });
  return (
    <>
      <WindDriver />
      {KINDS.map((kind) => {
        const { baked } = TREE_KINDS[kind];
        return baked ? (
          <ModelOrLime key={kind} kind={kind}>
            <React.Suspense fallback={null}>
              <BakedShape kind={kind} baked={baked} />
            </React.Suspense>
          </ModelOrLime>
        ) : (
          <GrownShape key={kind} kind={kind} />
        );
      })}
      <primitive object={forest.group} dispose={null} />
    </>
  );
};
