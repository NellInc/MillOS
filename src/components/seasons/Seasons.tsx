import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { valleySeason } from '../../runtime/valleyYear';
import { setSeason } from '../../shaders/seasonShade';
import { createSeasonLook, sampleSeasonLook } from '../../simulation/seasonLook';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { setLeafSeason } from '../scenery/valleyTrees/leafSeason';
import { setTreeYear } from '../scenery/valleyTrees/treeSeason';
import { waysideBeds } from '../scenery/waysideSeason';
import { getTerrainGridSegments } from '../terrain/terrainTypes';
import { DAFFODILS, type OnGrass } from './daffodils';
import { FALLING } from './fallingLeaves';
import { LITTER } from './litterMaterial';
import { UnderTheTrees } from './underTheTrees';

/**
 * The valley's year (E17). Mount it once, in the scene's own frame. It reads the
 * mill's calendar and hands every leaf, field and roof its numbers, and keeps
 * the fallen leaves and the daffodils. Without a charter the year stands at late summer and
 * nothing here changes a colour.
 */
export const Seasons: React.FC<{ onGrass: OnGrass }> = ({ onGrass }) => {
  const segments = useGraphicsStore((state) => getTerrainGridSegments(state.graphics.quality));
  const look = useMemo(createSeasonLook, []);
  const under = useMemo(() => new UnderTheTrees(onGrass), [onGrass]);
  const last = useRef({ position: -1, hour: -1 });
  useEffect(() => {
    // A second mount starts from what the page shows, not from late summer.
    last.current.position = -1;
    return () => under.dispose();
  }, [under]);

  useFrame(({ camera }) => {
    const { position } = valleySeason();
    const hour = useGameSimulationStore.getState().gameTime;
    const { current } = last;
    // A thousandth of a year is nine hours of it; a twentieth of an hour, three minutes.
    if (Math.abs(position - current.position) > 1e-4 || Math.abs(hour - current.hour) > 0.05) {
      current.position = position;
      current.hour = hour;
      sampleSeasonLook(position, hour, look);
      setSeason(look);
      setTreeYear(position);
      // Every leaf has a colour of its own by now; the gardens count their flowers by this.
      setLeafSeason({ density: 1 - look.bare });
      LITTER.value = look.litter;
      FALLING.value = look.litter * (1 - look.bare);
      DAFFODILS.value = look.daffodils;
    }
    under.update(look.litter > 0, look.daffodils > 0, segments, camera.position);
    waysideBeds(camera.position);
  });
  return (
    <>
      <primitive object={under.group} dispose={null} />
      <primitive object={waysideBeds()} dispose={null} />
    </>
  );
};
