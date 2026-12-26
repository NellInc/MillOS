/**
 * The clipboard somebody carries, as one painted mesh (art step endYard): board, clip, paper,
 * four lines and a pen were nine draws for a thing a hand wide. Same shapes, same places
 * (`WorkerTools.tsx`), their colours in the vertices.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SHARED_WORKER_MATERIALS } from './SharedWorkerMaterials';

interface ClipboardShapes {
  readonly board: THREE.BufferGeometry;
  readonly clip: THREE.BufferGeometry;
  readonly paper: THREE.BufferGeometry;
  readonly line: THREE.BufferGeometry;
  readonly pen: THREE.BufferGeometry;
}

/** The lines written on the sheet: height, and how much of its width each fills. */
const LINES = [
  [0.032, 0.92],
  [0.008, 1],
  [-0.016, 0.78],
  [-0.04, 0.62],
] as const;

let made: { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial } | null = null;

export function heldClipboard(shapes: ClipboardShapes) {
  if (made) return made;
  const { clipboardBrown, chrome, white, darkGray, mediumGray } = SHARED_WORKER_MATERIALS;
  const parts: THREE.BufferGeometry[] = [];
  const put = (
    shape: THREE.BufferGeometry,
    { color }: { color: THREE.Color },
    by?: THREE.Matrix4
  ) => {
    const part = shape.index ? shape.toNonIndexed() : shape.clone();
    if (by) part.applyMatrix4(by);
    const count = part.getAttribute('position').count;
    const paint = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) color.toArray(paint, i * 3);
    part.setAttribute('color', new THREE.BufferAttribute(paint, 3));
    parts.push(part);
  };
  const at = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z);
  put(shapes.board, clipboardBrown);
  put(shapes.clip, chrome, at(0, 0.07, 0.01));
  put(shapes.paper, white, at(0, -0.01, 0.0085));
  LINES.forEach(([y, wide], i) =>
    put(
      shapes.line,
      i ? mediumGray : darkGray,
      at(-0.035 * (1 - wide), y, 0.01).scale(new THREE.Vector3(wide, 1, 1))
    )
  );
  put(
    shapes.pen,
    darkGray,
    at(0.048, -0.004, 0.011).multiply(new THREE.Matrix4().makeRotationZ(-0.06))
  );
  const geometry = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  if (!geometry) throw new Error('A clipboard needs matching attributes');
  geometry.name = 'held-clipboard';
  geometry.computeBoundingSphere();
  made = {
    geometry,
    material: new THREE.MeshStandardMaterial({
      name: 'held-clipboard',
      vertexColors: true,
      roughness: 0.7,
      metalness: 0,
    }),
  };
  return made;
}
