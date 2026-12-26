/**
 * The rooks and gulls behind the first field's combine (art entry G2): two
 * instanced draws in the field's own metres, driven by the hours the combine
 * has worked. `FarmHarvester` mounts them and tells them those hours.
 */
import * as THREE from 'three';
import { EXTERIOR_LAYERS } from '../../constants/renderLayers';
import { firstPersonPose } from '../../utils/firstPersonPose';
import { clamp01, createBirdPose } from './birdAir';
import { createFieldMood, FIELD_FLOCK, fieldBirdPose, FRIGHT, type FieldKind } from './fieldFlock';
import { createBirdMaterial, createFlockMesh } from './flockMesh';

/** Seconds in which the flock comes in from the wood, or goes back to it. */
const COMES = 9;
const SEEN = 150;
/** Metres at which a walker puts them up, and seconds they stay up. */
const WALKER = { near: 6, stays: 6 };
const DAY = { from: 6.2, to: 19.5 };
const LEAP = 0.25;
const KINDS: readonly FieldKind[] = ['rook', 'gull'];

export function makeFieldBirds() {
  const material = createBirdMaterial();
  const group = new THREE.Group();
  group.name = 'field-birds';
  const flocks = KINDS.map((kind) =>
    createFlockMesh(kind, FIELD_FLOCK[kind], material, `field-${kind}s`)
  );
  for (const { mesh } of flocks) group.add(mesh);
  const pose = createBirdPose();
  const eye = new THREE.Vector3(),
    walker = new THREE.Vector3();
  const mood = createFieldMood();
  mood.here = 0;
  let hour = Number.NaN,
    wings = 0,
    minds = 0;

  return {
    group,
    /**
     * `worked` are the hours that place the combine, `world` the clock on the
     * wall; `wanted` is false while it rains, stands or is put away.
     */
    sample(
      worked: number,
      world: number,
      seconds: number,
      wanted: boolean,
      still: boolean,
      camera: THREE.Camera
    ): void {
      const leapt = !(Math.abs(world - hour) < LEAP);
      hour = world;
      const clock = ((world % 24) + 24) % 24;
      const come = wanted && clock > DAY.from && clock < DAY.to ? 1 : 0;
      const step = Math.min(Math.max(0, seconds), 0.1);
      mood.change = 0;
      if (still) mood.here = 0;
      else if (leapt) mood.here = come;
      else if (mood.here !== come && step > 0) {
        mood.change = (come ? 1 : -1) / COMES;
        mood.here = clamp01(mood.here + mood.change * step);
        if (mood.here === come) mood.change = 0;
      }
      minds = leapt ? 0 : Math.max(0, minds - step);
      mood.rising = minds > 0;
      mood.fright = leapt
        ? 0
        : clamp01(mood.fright + (mood.rising ? step / FRIGHT.up : -step / FRIGHT.down));
      wings += step;
      eye.setFromMatrixPosition(camera.matrixWorld);
      group.parent?.worldToLocal(eye);
      const walks = firstPersonPose.active;
      if (walks) {
        walker.set(firstPersonPose.x, 0, firstPersonPose.z);
        group.parent?.worldToLocal(walker);
      }
      const shows = mood.here > 0 && Math.hypot(eye.x, eye.y, eye.z) < SEEN;
      for (let k = 0; k < KINDS.length; k++) {
        const kind = KINDS[k];
        flocks[k].begin(camera);
        if (shows)
          for (let i = 0; i < FIELD_FLOCK[kind]; i++) {
            fieldBirdPose(kind, i, worked, mood, EXTERIOR_LAYERS.ground, pose, wings);
            flocks[k].add(pose, i);
            if (
              walks &&
              pose.stand > 0.5 &&
              Math.hypot(pose.x - walker.x, pose.z - walker.z) < WALKER.near
            )
              minds = WALKER.stays;
          }
        flocks[k].end();
      }
    },
    dispose() {
      for (const flock of flocks) flock.dispose();
      material.dispose();
    },
  };
}
export type FieldBirds = ReturnType<typeof makeFieldBirds>;
