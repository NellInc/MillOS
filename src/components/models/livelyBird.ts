import * as THREE from 'three';
import { createChickenWalk } from './chickenWalk';

/**
 * The whole pose of a hen or a crow in one write, on the delivered skeleton:
 * the body tips at the hips so the beak meets the ground, the head turns and
 * nods on the neck, and a hen's feet follow her stride or her run.
 *
 * Unlike the older channels it starts from every joint's rest, so nothing winds
 * up, and it measures the axes once: a bird in a turned farm poses the same.
 */
export interface BirdPose {
  /** 0 head up, 1 beak on the ground. */
  graze: number;
  look: number;
  lift: number;
  phase: number;
  stride: number;
  /** 0 a walk, 1 a scuttle with long low steps and the neck out. */
  run: number;
}

export const createBirdPose = (): BirdPose => ({
  graze: 0,
  look: 0,
  lift: 0,
  phase: 0,
  stride: 0,
  run: 0,
});

/** Share of the whole bend at the hips, the back, each half of the neck and the head. */
export const BIRD_REACH = {
  chicken: { hips: 0.7, back: 0.25, neck: 0.42, nape: 0.42, head: -0.15 },
  crow: { hips: 0.7, back: 0.2, neck: 0.3, nape: 0.3, head: -0.3 },
} as const;
export type BirdId = keyof typeof BIRD_REACH;

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);

export function createLivelyBird(model: THREE.Group, bird: BirdId) {
  model.updateMatrixWorld(true);
  const inverse = model.getWorldQuaternion(new THREE.Quaternion()).invert();
  const joint = (name: string) => {
    const bone = model.getObjectByName(name);
    if (!(bone as THREE.Bone | undefined)?.isBone) return null;
    const above = bone!.parent!.getWorldQuaternion(new THREE.Quaternion()).premultiply(inverse);
    const toParent = above.invert();
    return {
      bone: bone!,
      rest: bone!.quaternion.clone(),
      pitch: X.clone().applyQuaternion(toParent),
      yaw: Y.clone().applyQuaternion(toParent),
    };
  };
  const hips = joint('Waist'),
    back = joint('Spine02'),
    neck = joint('NeckTwist01'),
    nape = joint('NeckTwist02'),
    head = joint('Head');
  if (!hips || !back || !neck || !nape || !head) return null;
  const walk = bird === 'chicken' ? createChickenWalk(model) : null;
  const reach = BIRD_REACH[bird];
  const turn = new THREE.Quaternion();
  const bend = (j: NonNullable<ReturnType<typeof joint>>, pitch: number, yaw: number) => {
    j.bone.quaternion.copy(j.rest).premultiply(turn.setFromAxisAngle(j.pitch, pitch));
    if (yaw) j.bone.quaternion.premultiply(turn.setFromAxisAngle(j.yaw, yaw));
  };
  return {
    apply(pose: BirdPose) {
      const down = THREE.MathUtils.clamp(pose.graze, 0, 1);
      const pace = THREE.MathUtils.clamp(pose.stride, 0, 1);
      const run = THREE.MathUtils.clamp(pose.run, 0, 1) * pace;
      // A walking hen holds her head still in the world, then throws it forward:
      // twice a stride, once for each foot.
      const beat = Math.sin(pose.phase * 2);
      const nod = (beat + 0.35 * Math.sin(pose.phase * 4)) * 0.16 * pace * (1 - run * 0.6);
      bend(hips, reach.hips * down + run * 0.22, 0);
      bend(back, reach.back * down, 0);
      bend(neck, reach.neck * down + nod + run * 0.2 - pose.lift * 0.3, pose.look * 0.3);
      bend(nape, reach.nape * down + nod * 0.6 - pose.lift * 0.3, pose.look * 0.3);
      bend(head, reach.head * down - nod * 1.6 - run * 0.35 - pose.lift * 0.4, pose.look * 0.4);
      walk?.apply(pose.phase, pace, run);
    },
    dispose() {
      walk?.dispose();
      for (const j of [hips, back, neck, nape, head]) j.bone.quaternion.copy(j.rest);
    },
  };
}
export type LivelyBird = NonNullable<ReturnType<typeof createLivelyBird>>;
