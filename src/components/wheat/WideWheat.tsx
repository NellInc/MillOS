/** The valley's open wheat fields (E7). World frame; follows the mill's year. */
import React, { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { getTerrainGridSegments } from '../terrain/terrainTypes';
import { ploughed } from './harvestRest';
import { wheatTint } from './wheatPlants';
import { wideFieldEdges } from './wideFields';
import { createWideSeason } from './wideSeason';
import { wideWheatGeometry } from './wideWheatGeometry';
import { WIDE_SEASON, wideWheatMaterial } from './wideWheatMaterial';
import { WideWheatNear } from './WideWheatNear';

/** Fields that are looked at together share a draw. */
const DRAWS = [['silo', 'lane'], ['railway']] as const;

export const WideWheat = React.memo(() => {
  const segments = useGraphicsStore((state) => getTerrainGridSegments(state.graphics.quality));
  const fields = useMemo(
    () =>
      DRAWS.map((ids) =>
        wideWheatGeometry(
          wideFieldEdges().filter(({ field }) => (ids as readonly string[]).includes(field.id)),
          segments
        )
      ),
    [segments]
  );
  useEffect(() => () => fields.forEach((field) => field.dispose()), [fields]);
  const wideSeason = useMemo(() => createWideSeason(), []);
  useFrame(({ camera }) => {
    const season = wideSeason(camera);
    const { wheat, turned } = season;
    const { uWideCrop, uWideEarly, uWideLate } = WIDE_SEASON;
    uWideCrop.value.set(wheat.height, wheat.state === 'stubble' ? 1 : 0, ploughed(season));
    if (wheat.state === 'ploughed') uWideCrop.value.y = 1;
    if (wheat.state === 'green') uWideCrop.value.z = 0;
    // A change that somebody watches: the cut, or the seed bed, comes through bit by bit.
    if (turned > 0 && wheat.state === 'gold') uWideCrop.value.y = turned;
    else if (turned > 0) uWideCrop.value.set(wheat.height, 0, 1 - turned);
    wheatTint(uWideEarly.value, wheat, 0);
    wheatTint(uWideLate.value, wheat, 1);
  });
  return (
    <>
      {fields.map((geometry, i) => (
        <mesh
          key={DRAWS[i][0]}
          name={`wide-wheat-${DRAWS[i][0]}`}
          geometry={geometry}
          material={wideWheatMaterial()}
          receiveShadow
          dispose={null}
        />
      ))}
      <WideWheatNear segments={segments} season={wideSeason} />
    </>
  );
});
WideWheat.displayName = 'WideWheat';
