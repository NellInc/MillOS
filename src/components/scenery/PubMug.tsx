/** The one mug that is drunk from outside the pub (C4), wherever `mugAtPub.ts` has it. */
import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { COMMUNITY_ANCHORS as A } from '../../constants/communityLayout';
import { PUB_MUG } from './mugAtPub';

/** It is under two pixels tall past this. */
const SEEN_WITHIN = 30;

export const PubMug: React.FC<{ build: () => THREE.BufferGeometry; material: THREE.Material }> = ({
  build,
  material,
}) => {
  const mesh = useRef<THREE.Mesh>(null);
  const geometry = useMemo(build, [build]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame(({ camera }) => {
    const mug = mesh.current;
    if (!mug) return;
    const [x, , z] = A.pubSeatSouth.position;
    mug.visible = Math.hypot(camera.position.x - x, camera.position.z - z) < SEEN_WITHIN;
    if (!mug.visible) return;
    mug.matrix.copy(PUB_MUG);
    mug.matrixWorldNeedsUpdate = true;
  });
  return (
    <mesh
      ref={mesh}
      name="pub-mug"
      geometry={geometry}
      material={material}
      matrixAutoUpdate={false}
      userData={{ noStaticBatch: true }}
      castShadow
      receiveShadow
    />
  );
};
