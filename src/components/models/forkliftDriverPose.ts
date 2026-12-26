import * as THREE from 'three';
import { FORKLIFT_CAB_WHEEL } from '../../constants/forkliftCab';
import { FORKLIFT_SEAT_VIEW } from '../../constants/forkliftSeatView';
import { DRIVER_BODY, GLOVE_CUFF } from './driverKit';

/**
 * Where a driving player's hands and arms are (art entry D2), in the authored
 * cab's metres. Both hands ride the rim, sliding back along it through a big
 * turn; the right one goes over to the lift lever while the forks move.
 *
 * Worked out for the left side only and mirrored for the right. Nothing here
 * allocates once the pose exists.
 */
export interface ArmPose {
  hand: THREE.Object3D;
  upper: THREE.Object3D;
  fore: THREE.Object3D;
}

/** Where on the rim each hand holds: past a quarter to, from the top. */
const GRIP_ANGLE = 1.83;
/** The share of the wheel's turn the hands go with; the rest slides through them. */
const HAND_FOLLOW = 0.62;
/** The elbow hangs out and down. */
const ELBOW = new THREE.Vector3(0.86, -0.5, -0.12).normalize();
const REACH_FORWARD = 0.045;
/** Lifted this far clear on the way from the wheel to the lever. */
const LIFT_CLEAR = 0.035;

const wheel = FORKLIFT_CAB_WHEEL.authored;
const lean = -wheel.tilt;
const [cosLean, sinLean] = [Math.cos(lean), Math.sin(lean)];
const cuff = new THREE.Vector3(...GLOVE_CUFF);
const barAxis = new THREE.Vector3();
const backAxis = new THREE.Vector3();
const wristAxis = new THREE.Vector3();
const basis = new THREE.Matrix4();
const holdRotation = new THREE.Quaternion();
const holdPoint = new THREE.Vector3();
const leverPoint = new THREE.Vector3();
const shoulder = new THREE.Vector3();
const wrist = new THREE.Vector3();
const elbow = new THREE.Vector3();
const along = new THREE.Vector3();
const pole = new THREE.Vector3();
const FORWARD = new THREE.Vector3(0, 0, 1);

/** On the lever's knob from above: the wrist straight back toward the elbow. */
const leverRotation = (() => {
  const flat = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(
      new THREE.Vector3(-1, 0, 0),
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, 0, -1)
    )
  );
  const from = cuff.clone().normalize().applyQuaternion(flat);
  const to = new THREE.Vector3(0.24, -0.1, -0.96).normalize();
  return new THREE.Quaternion().setFromUnitVectors(from, to).multiply(flat);
})();

/** The lever's knob, for a lever moved `level` of its throw (pulled back is positive). */
export function leverKnob(index: 0 | 1, level: number, out: THREE.Vector3): THREE.Vector3 {
  const { xs, y, z, length } = FORKLIFT_SEAT_VIEW.levers;
  const angle = leverAngle(level);
  return out.set(xs[index], y + Math.cos(angle) * length, z + Math.sin(angle) * length);
}
export const leverAngle = (level: number): number =>
  FORKLIFT_SEAT_VIEW.levers.lean - FORKLIFT_SEAT_VIEW.levers.throw * level;

/** The point of the rim `angle` round from its top, toward the driver's left. */
export function rimPoint(angle: number, out: THREE.Vector3): THREE.Vector3 {
  const up = Math.cos(angle) * wheel.radius;
  return out.set(Math.sin(angle) * wheel.radius, wheel.y + up * cosLean, wheel.z + up * sinLean);
}

/** A sleeve from `a` to `b`, running `past` metres on at one end. */
function layTube(
  part: THREE.Object3D,
  a: THREE.Vector3,
  b: THREE.Vector3,
  before: number,
  after: number
) {
  along.copy(b).sub(a);
  const length = along.length() || 1e-6;
  along.divideScalar(length);
  part.quaternion.setFromUnitVectors(FORWARD, along);
  part.position.copy(a).addScaledVector(along, -before);
  part.scale.set(1, 1, length + before + after);
}

/**
 * Poses one arm. `rimTurn` is the wheel's (`forkliftRimTurn`), `onLever` how
 * far the hand has gone over to the lift lever, and `level` the lever's own.
 */
export function poseDriverArm(
  arm: ArmPose,
  side: 'left' | 'right',
  rimTurn: number,
  onLever: number,
  level: number,
  elbowPast: number
): void {
  const sign = side === 'left' ? 1 : -1;
  const angle = GRIP_ANGLE + sign * rimTurn * HAND_FOLLOW;
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  // The bar runs down the rim, thumb first; the back of the hand faces the driver.
  barAxis.set(cos, -sin * cosLean, -sin * sinLean);
  backAxis.set(0, sinLean, -cosLean);
  wristAxis.crossVectors(barAxis, backAxis);
  holdRotation.setFromRotationMatrix(basis.makeBasis(barAxis, backAxis, wristAxis));
  rimPoint(angle, holdPoint);
  if (onLever > 0) {
    const t = onLever * onLever * (3 - 2 * onLever);
    leverKnob(0, level, leverPoint);
    leverPoint.x = Math.abs(leverPoint.x);
    holdPoint.lerp(leverPoint, t);
    holdPoint.y += Math.sin(t * Math.PI) * LIFT_CLEAR;
    holdRotation.slerp(leverRotation, t);
  }
  wrist.copy(cuff).applyQuaternion(holdRotation).add(holdPoint);
  shoulder.set(...DRIVER_BODY.shoulder);
  // The shoulder goes a little with the hand that reaches for the lever.
  shoulder.z += REACH_FORWARD * onLever;
  const { upperArm, forearm } = DRIVER_BODY;
  along.copy(wrist).sub(shoulder);
  const reach = Math.min(along.length(), upperArm + forearm - 0.002);
  along.normalize();
  const near = (upperArm * upperArm - forearm * forearm + reach * reach) / (2 * reach);
  const out = Math.sqrt(Math.max(0, upperArm * upperArm - near * near));
  pole.copy(ELBOW).addScaledVector(along, -ELBOW.dot(along)).normalize();
  elbow.copy(shoulder).addScaledVector(along, near).addScaledVector(pole, out);
  layTube(arm.upper, shoulder, elbow, 0.02, elbowPast * 0.6);
  layTube(arm.fore, elbow, wrist, elbowPast, 0.016);
  arm.hand.position.copy(holdPoint);
  arm.hand.quaternion.copy(holdRotation);
  if (sign < 0)
    for (const part of [arm.hand, arm.upper, arm.fore]) {
      part.position.x *= -1;
      part.quaternion.y *= -1;
      part.quaternion.z *= -1;
    }
}
