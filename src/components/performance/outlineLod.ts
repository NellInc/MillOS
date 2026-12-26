import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { DISTANCE_LOD } from './DistanceLod';

/**
 * An instanced mesh that takes a plainer cut of its own shape as the eye goes
 * away from it. It stays one mesh with one material, so unlike
 * `useInstanceDistanceLod` it adds no draw: the whole mesh goes by its nearest
 * instance. For shapes that are many and small, like the mill's sacks
 * (`millSackCuts`).
 */
export interface OutlineCut {
  readonly geometry: THREE.BufferGeometry;
  /** Metres by which its skin may miss the finest cut's. */
  readonly stray: number;
}

/** The most a skin may miss by, in pixels of the picture. */
const MISS = 0.5;
/** Share of its distance at which a cut in use gives way, so an eye on the line does not flicker it. */
const HOLD = 0.9;

/**
 * Which of `cuts`, finest first, will do at `distance` metres: the plainest
 * that misses by less than half a pixel. `focal` is the length of the lens in
 * pixels, so a finer picture and a longer lens keep the fine cut farther out.
 * `now` is the cut in use.
 */
export function outlineCut(
  cuts: readonly OutlineCut[],
  distance: number,
  focal: number,
  now = 0
): number {
  let cut = cuts.length - 1;
  while (cut > 0) {
    const from = (cuts[cut].stray * focal) / MISS;
    if (distance >= (now >= cut ? from * HOLD : from)) break;
    cut -= 1;
  }
  return cut;
}

const eye = new THREE.Vector3();
const at = new THREE.Vector3();

/** Metres from a place to the middle of the nearest instance. */
export function nearestInstance(mesh: THREE.InstancedMesh, from: THREE.Vector3): number {
  let nearest = Infinity;
  for (let i = 0; i < mesh.count; i += 1) {
    at.fromArray(mesh.instanceMatrix.array, i * 16 + 12).applyMatrix4(mesh.matrixWorld);
    nearest = Math.min(nearest, at.distanceToSquared(from));
  }
  return Math.sqrt(nearest);
}

/** Gives a mesh the cut that will do for this camera, on a picture `rows` pixels high. */
export function takeOutlineCut(
  mesh: THREE.InstancedMesh,
  cuts: readonly OutlineCut[],
  camera: THREE.Camera,
  rows: number
) {
  let cut = 0;
  if (DISTANCE_LOD.enabled && (camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
    for (let i = 1; i < cuts.length; i += 1) if (cuts[i].geometry === mesh.geometry) cut = i;
    const focal = (rows / 2) * camera.projectionMatrix.elements[5];
    cut = outlineCut(cuts, nearestInstance(mesh, camera.getWorldPosition(eye)), focal, cut);
  }
  mesh.geometry = cuts[cut].geometry;
}

/** Keeps each of the meshes `mesh(0)`, `mesh(1)`... at the right one of its own cuts. */
export function useOutlineLod(
  mesh: (index: number) => THREE.InstancedMesh | null | undefined,
  cuts: readonly (readonly OutlineCut[])[]
) {
  useFrame(({ camera, gl }) => {
    for (let i = 0; i < cuts.length; i += 1) {
      const one = mesh(i);
      if (one?.visible) takeOutlineCut(one, cuts[i], camera, gl.domElement.height);
    }
  });
}
