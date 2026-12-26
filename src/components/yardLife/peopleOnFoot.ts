/**
 * Putting D7's own people on the ground: a place and a task in, the body's root
 * and the cues its animation reads out. What `CommunityLife` does for the
 * neighbours, without a routine, a name or a meeting to keep.
 */
import type * as THREE from 'three';
import { forwardTransfer } from '../workers/workerPose';
import type { WorkerAppearance, WorkerMotionState } from '../workers/workerTypes';
import type { PresentedClock } from '../../simulation/presentedClock';
import type { CrewPose } from '../../simulation/yardCrew';

export interface Extra {
  readonly appearance: WorkerAppearance;
  readonly motion: WorkerMotionState;
  readonly pose: CrewPose;
}

export function createMotion(phase: number): WorkerMotionState {
  return { activity: 'idle', groundSpeed: 0, seated: false, phase, enabled: false };
}

/** Seconds a body goes on settling into its stance after a stop. */
const SETTLE = 0.4;
let settling = 0;
let wasEmergency = false;
/** Once a frame, before anybody is placed. */
export function stepSettling(clock: PresentedClock, delta: number) {
  if (clock.emergency && !wasEmergency) settling = SETTLE;
  wasEmergency = clock.emergency;
  settling = clock.emergency ? Math.max(0, settling - Math.min(delta, 0.1)) : 0;
}

/**
 * Whether anything this small is worth drawing from here: not past `most`
 * metres, and not across the yard from inside the hall, through its glass.
 */
export function inSight(eye: THREE.Vector3, x: number, z: number, most: number): boolean {
  const away = Math.hypot(eye.x - x, eye.y, eye.z - z);
  return away < (inTheHall(eye) ? Math.min(most, 45) : most);
}
const inTheHall = (eye: THREE.Vector3) =>
  Math.abs(eye.x) < 40 && Math.abs(eye.z) < 48 && eye.y < 16;

/** A car or a tractor is a few pixels here, and is not drawn beyond. */
export const FLEET_FAR = 240;
/** Past this somebody on a bicycle is a speck, and is not drawn. */
export const RIDER_FAR = 100;

/** Metres to where a body's sun shadow is under a pixel or two, and is not cast. */
const SHADOW_FAR = 60;
/** The far body is only made on the way out, so this looks again now and then. */
const LOOK_AGAIN = 40;
export function castUpClose(root: THREE.Object3D, far: boolean) {
  const { userData } = root;
  userData.look = userData.far === far ? (userData.look ?? 0) - 1 : 0;
  if (userData.look > 0 || (!far && userData.far === far)) return;
  userData.look = LOOK_AGAIN;
  userData.far = far;
  root.traverse((part) => {
    if (far && part.castShadow) {
      part.castShadow = false;
      part.userData.castsUpClose = true;
    } else if (!far && part.userData.castsUpClose) part.castShadow = true;
  });
}

/** Writes the root and the motion for one person. `y` is the ground's height. */
export function placeExtra(
  root: THREE.Object3D,
  { pose, motion }: Extra,
  y: number,
  clock: PresentedClock,
  eye: THREE.Vector3,
  reducedMotion: boolean,
  most = 110,
  shadowFar = SHADOW_FAR
) {
  const fromX = root.position.x;
  const fromZ = root.position.z;
  root.position.set(pose.x, y, pose.z);
  root.rotation.y = pose.yaw;
  const going = clock.moving && !clock.cut && !reducedMotion;
  const grip = pose.task === 'push' || pose.task === 'pull';
  motion.activity = pose.speed > 0.03 ? 'walking' : pose.task === 'work' ? 'working' : 'idle';
  motion.cartGrip = grip ? (pose.task as 'push' | 'pull') : undefined;
  motion.gaitScale = clock.pace;
  motion.groundSpeed = going && pose.speed > 0.03 ? pose.speed * clock.pace : 0;
  motion.forwardTransfer =
    motion.groundSpeed > 0 && !grip ? forwardTransfer(pose.x - fromX, pose.z - fromZ, pose.yaw) : 0;
  const far = eye.distanceToSquared(root.position);
  root.visible = inSight(eye, pose.x, pose.z, most);
  // Through the hall's glass the west yard's people are seen, but not their shadows on the ground.
  const noShadow = most < 110 && inTheHall(eye);
  castUpClose(root, noShadow || far > shadowFar * shadowFar);
  motion.animationInterval = far < 18 * 18 ? 1 / 60 : far < 50 * 50 ? 1 / 30 : 1 / 15;
  motion.enabled =
    ((clock.moving && clock.elapsed > 0) || settling > 0) && !reducedMotion && far < 110 * 110;
}
