import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { WindDriver } from '../scenery/WindDriver';
import { GARDEN_TIERS, GardenField } from './GardenField';
import { allGardens, gardensVersion } from './gardens';

/**
 * Every garden plant in the valley, drawn together (art entry E3). Mount it
 * once, in the scene's own frame.
 */
export const GardenPlants: React.FC = () => {
  const quality = useGraphicsStore((state) => state.graphics.quality);
  const tier = GARDEN_TIERS[quality] ?? GARDEN_TIERS.medium;
  const field = useMemo(() => new GardenField(), []);
  const planted = useRef(-1);
  useEffect(() => {
    planted.current = -1;
    return () => field.dispose();
  }, [field]);
  useLayoutEffect(() => field.refresh(), [field, tier]);
  useFrame(({ camera }) => {
    if (planted.current !== gardensVersion()) {
      planted.current = gardensVersion();
      field.plant(allGardens());
    }
    camera.updateMatrixWorld();
    field.update(camera, tier);
  });
  return (
    <>
      <WindDriver />
      <primitive object={field.group} dispose={null} />
    </>
  );
};
