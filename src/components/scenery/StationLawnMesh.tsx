import React, { useEffect, useMemo } from 'react';
import { getTerrainGrassTexture } from '../terrain/terrainTextures';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { PROCEDURAL_TEXTURES } from '../../utils/sharedMaterials';
import { createCanalLockLawnMaterial } from '../exterior/canalLockLawn';
import { createStationLawn } from './stationEnds';

/** The grass beside platform 1's flags (endStation), in the picture the ground round it wears. */
export const StationLawnMesh: React.FC = React.memo(() => {
  const low = useGraphicsStore((s) => s.graphics.quality === 'low');
  const lawn = useMemo(() => {
    const map = low ? PROCEDURAL_TEXTURES.grassColor : getTerrainGrassTexture();
    return {
      geometry: createStationLawn(map.repeat.x),
      material: createCanalLockLawnMaterial(map),
    };
  }, [low]);
  useEffect(
    () => () => {
      lawn.geometry.dispose();
      lawn.material.dispose();
    },
    [lawn]
  );
  return (
    <mesh
      name="station-lawn"
      geometry={lawn.geometry}
      material={lawn.material}
      receiveShadow
      dispose={null}
    />
  );
});
StationLawnMesh.displayName = 'StationLawnMesh';
