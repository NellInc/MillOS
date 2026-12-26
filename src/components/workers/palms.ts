/** Where the middle of a palm has really come to, once a person is posed (C4, `sip.ts`). */
import * as THREE from 'three';

export type PalmBones = readonly [
  left: readonly THREE.Object3D[],
  right: readonly THREE.Object3D[],
];
const other = new THREE.Vector3();

/** The bones of both hands under this body, or null while it has none. */
export function palmBones(body: THREE.Object3D): PalmBones | null {
  const [left, right] = ['L', 'R'].map((side) =>
    ['Middle1', 'Middle2'].flatMap((name) => body.getObjectByName(name + side) ?? [])
  );
  return left.length === 2 && right.length === 2 ? [left, right] : null;
}
/** In the frame of `root`, whose world matrix is up to date. */
export function palmIn(
  root: THREE.Object3D,
  [a, b]: readonly THREE.Object3D[],
  out: THREE.Vector3
) {
  b.updateWorldMatrix(true, false);
  out.setFromMatrixPosition(a.matrixWorld).lerp(other.setFromMatrixPosition(b.matrixWorld), 0.5);
  return root.worldToLocal(out);
}
export function isUnder(node: THREE.Object3D, root: THREE.Object3D) {
  for (let up: THREE.Object3D | null = node; up; up = up.parent) if (up === root) return true;
  return false;
}
