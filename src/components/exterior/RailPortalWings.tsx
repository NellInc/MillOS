import React, { useMemo } from 'react';
import type * as THREE from 'three';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import { createRailWings } from './earthFoot';

let wings: ReturnType<typeof createRailWings> | null = null;

/** ART E1. Brick wing walls that hold the earth beside a railway portal. In the portal's frame. */
export const RailPortalWings: React.FC<{ brick: THREE.Material; stone: THREE.Material }> =
  React.memo(({ brick, stone }) => {
    const on = useArtSwitch('E1');
    const built = useMemo(() => (on ? (wings ??= createRailWings()) : null), [on]);
    if (!built) return null;
    return (
      <>
        <mesh
          name={built.brick.name}
          geometry={built.brick}
          material={brick}
          castShadow
          receiveShadow
          dispose={null}
        />
        <mesh
          name={built.cap.name}
          geometry={built.cap}
          material={stone}
          castShadow
          receiveShadow
          dispose={null}
        />
      </>
    );
  });
RailPortalWings.displayName = 'RailPortalWings';
