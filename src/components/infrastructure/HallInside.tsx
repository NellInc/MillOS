import { useEffect, useMemo } from 'react';
import { hallInsideMaterial } from './hallMasonry';
import { buildHallInside } from './hallWalls';

const noPick = () => {};

/** The painted side of the hall's lower walls, one mesh for all four. */
export function HallInside() {
  const geometry = useMemo(buildHallInside, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh
      name="hall-inside-walls"
      geometry={geometry}
      material={hallInsideMaterial()}
      castShadow
      receiveShadow
      raycast={noPick}
    />
  );
}
