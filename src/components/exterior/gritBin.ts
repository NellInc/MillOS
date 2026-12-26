/**
 * The grit bin by the mill's bus stop (finishing round, station 12): a moulded tub that
 * narrows to its foot, a dark seam, and a lid that sheds the rain over the front. It was
 * a yellow block. The plate with the word on it stays where it was, at x -0.405.
 */
import * as THREE from 'three';

type AddPart = (geometry: THREE.BufferGeometry, colour: string) => unknown;

const TUB = '#b4851a';
const LID = '#c29321';
const DARK = '#24262a';
/** Half sizes of the tub at its rim, x and z, and its rim's height. */
const RIM = [0.385, 0.485, 0.655] as const;
const PITCH = 0.1;

/** A box whose foot is drawn in by these parts of its size. */
function tapered(wide: number, high: number, deep: number, inX: number, inZ: number) {
  const g = new THREE.BoxGeometry(wide, high, deep).toNonIndexed();
  const at = g.getAttribute('position');
  for (let i = 0; i < at.count; i++)
    if (at.getY(i) < 0) at.setXYZ(i, at.getX(i) * inX, at.getY(i), at.getZ(i) * inZ);
  g.computeVertexNormals();
  return g;
}

export function addGritBin(add: AddPart, [x, z]: readonly [number, number]): void {
  const put = (g: THREE.BufferGeometry, at: readonly [number, number, number], colour: string) =>
    add(g.translate(x + at[0], at[1], z + at[2]), colour);
  const box = (...size: [number, number, number]) => new THREE.BoxGeometry(...size);
  const [halfX, halfZ, top] = RIM;
  const foot = 0.075;
  for (const side of [-1, 1]) put(box(0.6, 0.07, 0.13), [0, 0.06, side * 0.3], DARK);
  put(tapered(halfX * 2, top - foot, halfZ * 2, 0.88, 0.9), [0, (top + foot) / 2, 0], TUB);
  // A rolled rim, the seam above it, and the lid.
  put(box(halfX * 2 + 0.05, 0.05, halfZ * 2 + 0.05), [0, top - 0.035, 0], LID);
  put(box(halfX * 2 - 0.05, 0.05, halfZ * 2 - 0.05), [0, top + 0.008, 0], DARK);
  const lid = (g: THREE.BufferGeometry, at: readonly [number, number, number], colour: string) =>
    put(g.translate(...at).rotateZ(PITCH), [0, top + 0.05, 0], colour);
  // Its cheeks close the wedge that the slope leaves over the seam.
  const cheek = new THREE.Shape();
  cheek.moveTo(-halfX, 0);
  cheek.lineTo(halfX, 0);
  cheek.lineTo(halfX, 0.08);
  put(
    new THREE.ExtrudeGeometry(cheek, { depth: halfZ * 2 + 0.03, bevelEnabled: false }).translate(
      0,
      0,
      -0.015 - halfZ
    ),
    [0, top + 0.024, 0],
    LID
  );
  lid(box(0.9, 0.03, 1.07), [-0.02, 0.018, 0], LID);
  lid(box(0.72, 0.022, 0.88), [-0.02, 0.043, 0], LID);
  lid(box(0.026, 0.075, 1.07), [-0.458, -0.006, 0], LID);
  lid(box(0.03, 0.028, 0.26), [-0.478, -0.012, 0], DARK);
  for (const side of [-1, 1]) lid(box(0.09, 0.03, 0.12), [0.42, 0.04, side * 0.3], DARK);
  // What holds the plate to the sloping front.
  put(box(0.05, 0.17, 0.52), [-0.382, 0.42, 0], DARK);
}
