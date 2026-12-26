import type * as THREE from 'three';
import type { WorkerMotionState } from '../workers/workerTypes';

/**
 * The people `CommunityLife` moves, for the shade under their feet (art entry
 * A25). It lends its own lists while the entry is on; nobody copies them.
 */
export const residentsNow: {
  roots: readonly (THREE.Object3D | null)[];
  people: readonly { motion: WorkerMotionState }[];
} = { roots: [], people: [] };
