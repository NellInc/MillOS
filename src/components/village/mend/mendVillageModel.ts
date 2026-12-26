import type * as THREE from 'three';
import { pubOn } from '../../../constants/pubFinish';
import { mendForge } from './forgeModel';
import { mendFountain } from './fountainBasin';
import { mendPub } from './pubModel';

/** A delivered building with its faults put right in code, or as it is (ART finPub). */
export function mendVillageModel(asset: string, model: THREE.BufferGeometry): THREE.BufferGeometry {
  if (asset === 'pub' && pubOn('roof')) return mendPub(model);
  if (asset === 'forge' && pubOn('fire')) return mendForge(model);
  if (asset === 'fountain' && pubOn('basin')) return mendFountain(model);
  return model;
}
