/** Where a hand is, for whatever it holds (art entry C10). */
import * as THREE from 'three';

export interface Hand {
  /** The knuckle of the middle finger: `Middle1` lies almost in the wrist. */
  readonly knuckle: THREE.Object3D;
  readonly wrist: THREE.Object3D;
}
const b = new THREE.Vector3();

export function findHand(root: THREE.Object3D, side: 'L' | 'R'): Hand | undefined {
  const knuckle = root.getObjectByName(`Middle2${side}`);
  const wrist = root.getObjectByName(`Wrist${side}`);
  return knuckle && wrist ? { knuckle, wrist } : undefined;
}
/** The hollow of a hand, in the world. */
export function hollow({ knuckle, wrist }: Hand, out: THREE.Vector3) {
  knuckle.updateWorldMatrix(true, false);
  out.setFromMatrixPosition(knuckle.matrixWorld);
  return out.lerp(b.setFromMatrixPosition(wrist.matrixWorld), 0.25);
}
