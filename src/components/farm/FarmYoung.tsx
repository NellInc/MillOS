import React, { useEffect, useMemo } from 'react';
import type * as THREE from 'three';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { useDracoGLTF } from '../../utils/dracoLoader';
import { CREATURE_ASSET_PATHS } from '../../utils/modelLoader';
import ErrorBoundary from '../ErrorBoundary';
import { createYoungHerd } from '../models/strains/youngHerd';
import type { FarmLife } from './useFarmLife';

const Bodies: React.FC<{ life: FarmLife }> = ({ life }) => {
  const cow = useDracoGLTF(CREATURE_ASSET_PATHS.cow).scene;
  const sheep = useDracoGLTF(CREATURE_ASSET_PATHS.sheep).scene;
  const pig = useDracoGLTF(CREATURE_ASSET_PATHS.pig).scene;
  const herd = useMemo(() => {
    const copy = (scene: THREE.Object3D) => cloneSkeleton(scene) as THREE.Group;
    return createYoungHerd(
      { cow: copy(cow), sheep: copy(sheep), pig: copy(pig) },
      life.young!.which
    );
  }, [cow, sheep, pig, life]);
  useEffect(() => {
    life.young!.adopt(herd);
    return () => {
      life.young!.adopt(null);
      herd.dispose();
    };
  }, [life, herd]);
  return <primitive object={herd.group} dispose={null} />;
};

/** The farm's calf, lambs, piglets and chicks (art entry G7), in the farm's own metres. */
export const FarmYoung: React.FC<{ life: FarmLife }> = ({ life }) => (
  <>
    <primitive object={life.young!.chicks} dispose={null} />
    <ErrorBoundary fallback={null}>
      <React.Suspense fallback={null}>
        <Bodies life={life} />
      </React.Suspense>
    </ErrorBoundary>
  </>
);
