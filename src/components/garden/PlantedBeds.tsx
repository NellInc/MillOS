import React, { useLayoutEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import { gardenOf } from './gardenPlot';
import { addGarden } from './gardens';
import { stemsOf } from './gardenStems';
import { keepPlantedBed } from '../scenery/waysideSeason';

/** Frames between two looks for beds that arrive late, and how many looks there are. */
const LOOK_EVERY = 12,
  LOOKS = 40;

/** Meshes already looked at, whichever `PlantedBeds` found them. */
const found = new WeakSet<THREE.Object3D>();

/**
 * Finds the planted plots (`GardenPlot`) among its neighbours and everything
 * below them. Put it last inside the group that holds them: it looks as soon as
 * they are mounted, before the still meshes are joined, and a few times after.
 */
const Beds: React.FC = () => {
  const ref = useRef<THREE.Group>(null);
  const known = useRef(new Map<THREE.Object3D, () => void>());
  const frame = useRef(0);
  const look = () => {
    ref.current?.parent?.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || found.has(object)) return;
      const marks = gardenOf(object.geometry);
      if (!marks) return;
      // Copies are set out in effects that may run after this one.
      const copies = object instanceof THREE.InstancedMesh;
      if (copies && frame.current === 0) return;
      found.add(object);
      object.updateWorldMatrix(true, false);
      const places: THREE.Matrix4[] = [];
      if (copies)
        for (let i = 0; i < object.count; i++) {
          const place = new THREE.Matrix4();
          object.getMatrixAt(i, place);
          places.push(place.premultiply(object.matrixWorld));
        }
      else places.push(object.matrixWorld.clone());
      const stops = places.map((place) => addGarden({ place, marks }));
      // The stalks, which only E17 takes out of the plot's own mesh.
      const stems = stemsOf(object.geometry);
      if (stems) for (const place of places) stops.push(keepPlantedBed(stems.clone(), place));
      known.current.set(object, () => stops.forEach((stop) => stop()));
    });
  };
  useLayoutEffect(() => {
    const beds = known.current;
    look();
    return () => {
      beds.forEach((stop, mesh) => {
        stop();
        found.delete(mesh);
      });
      beds.clear();
    };
  }, []);
  useFrame(() => {
    if (frame.current < LOOK_EVERY * LOOKS && ++frame.current % LOOK_EVERY === 0) look();
  });
  return <group ref={ref} name="planted-beds" />;
};
export const PlantedBeds: React.FC = () => (useArtSwitch('E3') ? <Beds /> : null);
