/**
 * One hand on one thing (art entry D7). Runs after a `WorkerModel` has posed its
 * body and takes the right arm from there to a place in the world, so whoever
 * holds the nozzle really holds it. What the clip wrote is kept and taken up
 * again next time, so a held or a skipped frame never winds the arm on.
 */
import * as THREE from 'three';

interface Bone {
  readonly bone: THREE.Object3D;
  /** What the body's own animation had here, and what was last written over it. */
  readonly from: THREE.Quaternion;
  readonly mine: THREE.Quaternion;
}
export interface RightArm {
  readonly root: THREE.Object3D;
  readonly upper: Bone;
  readonly lower: Bone;
  readonly wrist: Bone;
  readonly fingers: readonly Bone[];
  /** From the wrist to the middle of the palm. */
  readonly palm: number;
}

const hold = (bone: THREE.Object3D): Bone => ({
  bone,
  from: bone.quaternion.clone(),
  mine: new THREE.Quaternion(0, 0, 0, 0),
});

/** Null until the model is in. */
export function findRightArm(root: THREE.Object3D): RightArm | null {
  const find = (name: string) => root.getObjectByName(name);
  const [upper, lower, wrist] = ['UpperArmR', 'LowerArmR', 'WristR'].map(find);
  if (!upper || !lower || !wrist) return null;
  const fingers = ['Index', 'Middle', 'Ring', 'Pinky'].flatMap((name) =>
    [1, 2, 3].flatMap((k) => find(`${name}${k}R`) ?? [])
  );
  return {
    root,
    upper: hold(upper),
    lower: hold(lower),
    wrist: hold(wrist),
    fingers: fingers.map(hold),
    palm: 0.085,
  };
}

const a = new THREE.Vector3();
const b = new THREE.Vector3();
const c = new THREE.Vector3();
const to = new THREE.Vector3();
const axis = new THREE.Vector3();
const bend = new THREE.Vector3();
const elbow = new THREE.Vector3();
const side = new THREE.Vector3();
const back = new THREE.Vector3();
const basis = new THREE.Matrix4();
const world = new THREE.Quaternion();
const turn = new THREE.Quaternion();
const parent = new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0);

const at = (bone: THREE.Object3D, out: THREE.Vector3) =>
  out.setFromMatrixPosition(bone.matrixWorld);

/** Turns a bone in the world so that `from` points along `along`. */
function swing(bone: THREE.Object3D, from: THREE.Vector3, along: THREE.Vector3) {
  turn.setFromUnitVectors(from.normalize(), along.normalize());
  bone.parent!.getWorldQuaternion(parent);
  // World turn, seen from the parent: p⁻¹ · t · p · q.
  bone.quaternion.premultiply(parent).premultiply(turn).premultiply(parent.invert());
  bone.updateWorldMatrix(false, true);
}

/** The body's own pose back where it was, if nobody has posed it since. */
const settle = ({ bone, from, mine }: Bone) => {
  if (bone.quaternion.equals(mine)) bone.quaternion.copy(from);
  else from.copy(bone.quaternion);
};
const keep = ({ bone, from, mine }: Bone, weight: number) => {
  if (weight < 1) bone.quaternion.slerpQuaternions(from, turn.copy(bone.quaternion), weight);
  mine.copy(bone.quaternion);
};

/**
 * Puts the palm on `grip`, fingers along `fingers`, the palm looking along
 * `palm`; all in the world. `weight` 0 leaves the body's own pose.
 */
export function holdWithRightHand(
  { root, upper, lower, wrist, fingers: digits, palm: palmLength }: RightArm,
  grip: THREE.Vector3,
  fingers: THREE.Vector3,
  palm: THREE.Vector3,
  weight: number
) {
  for (const one of [upper, lower, wrist]) settle(one);
  digits.forEach(settle);
  root.updateWorldMatrix(true, true);
  if (weight > 0) {
    at(upper.bone, a);
    const long = a.distanceTo(at(lower.bone, b));
    const short = b.distanceTo(at(wrist.bone, c));
    to.copy(grip).addScaledVector(fingers, -palmLength).addScaledVector(palm, -0.022);
    axis.subVectors(to, a);
    const reach = Math.min(axis.length(), (long + short) * 0.995);
    axis.normalize();
    to.copy(a).addScaledVector(axis, reach);
    const along = (long * long + reach * reach - short * short) / (2 * reach);
    const out = Math.sqrt(Math.max(0, long * long - along * along));
    // The elbow hangs down and a little out from the body.
    bend.set(-0.45, -1, -0.35).transformDirection(root.matrixWorld);
    bend.addScaledVector(axis, -bend.dot(axis)).normalize();
    elbow.copy(a).addScaledVector(axis, along).addScaledVector(bend, out);
    swing(upper.bone, b.sub(a), elbow.sub(a));
    at(lower.bone, b);
    swing(lower.bone, at(wrist.bone, c).sub(b), to.sub(b));
    // The hand's own axes: fingers along y, its back along z.
    back.copy(palm).addScaledVector(fingers, -palm.dot(fingers)).normalize().negate();
    side.crossVectors(fingers, back);
    world.setFromRotationMatrix(basis.makeBasis(side, fingers, back));
    wrist.bone.parent!.getWorldQuaternion(parent);
    wrist.bone.quaternion.copy(parent.invert()).multiply(world);
    digits.forEach(({ bone }, i) =>
      bone.quaternion.multiply(turn.setFromAxisAngle(X, i % 3 ? -1.05 : -0.7))
    );
  }
  for (const one of [upper, lower, wrist]) keep(one, weight);
  for (const one of digits) keep(one, weight);
  upper.bone.updateWorldMatrix(false, true);
}
