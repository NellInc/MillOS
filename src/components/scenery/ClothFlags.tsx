import React, { useEffect, useMemo } from 'react';
import type * as THREE from 'three';
import { buildFlags, type FlagSpec } from './clothFlag';
import { WindDriver } from './WindDriver';

/** Mount in the frame the poles are given in. One draw for all the flags of a spec. */
export const ClothFlags: React.FC<{ spec: FlagSpec }> = ({ spec }) => {
  const mesh = useMemo(() => buildFlags(spec), [spec]);
  useEffect(
    () => () => {
      (mesh.material as THREE.Material).dispose();
      mesh.customDepthMaterial?.dispose();
      mesh.geometry.dispose();
      mesh.dispose();
    },
    [mesh]
  );
  return (
    <>
      <WindDriver />
      <primitive object={mesh} dispose={null} />
    </>
  );
};
