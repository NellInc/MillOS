/**
 * Every stand of branching trees in the valley, wherever its component sits in
 * the scene (art entry E2). `TreeStand` puts one in; `ValleyTrees` draws them
 * all together, so that a wood, a garden and a canal bank share their draws.
 */

import type * as THREE from 'three';
import type { StandTree } from './placing';

export interface Stand {
  /** Holds the stand's place in the scene; its frame is the trees' frame. */
  readonly anchor: THREE.Object3D;
  readonly trees: readonly StandTree[];
}

const stands = new Set<Stand>();
let version = 0;

export function addStand(stand: Stand): () => void {
  stands.add(stand);
  version++;
  return () => {
    if (stands.delete(stand)) version++;
  };
}
export const treeStands = (): ReadonlySet<Stand> => stands;
/** Changes whenever a stand comes or goes. */
export const treeStandsVersion = () => version;
