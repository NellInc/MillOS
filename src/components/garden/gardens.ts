/**
 * Every planted bed in the valley, wherever its component sits in the scene
 * (art entry E3). `PlantedBeds` puts them in; `GardenPlants` draws them all.
 */
import type * as THREE from 'three';

export interface Garden {
  /** From the marks' frame to the world, as it stood when the bed was found. */
  readonly place: THREE.Matrix4;
  readonly marks: Float32Array;
}

const gardens = new Set<Garden>();
let version = 0;

export function addGarden(garden: Garden): () => void {
  gardens.add(garden);
  version++;
  return () => {
    if (gardens.delete(garden)) version++;
  };
}
export const allGardens = (): ReadonlySet<Garden> => gardens;
/** Changes whenever a bed comes or goes. */
export const gardensVersion = () => version;
