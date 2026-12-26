import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { headFrame } from './workerPortrait';

/** Full to the chest, trimmed close to the jaw, or on the chin alone (C8). */
export type WorkerBeard = 'full' | 'short' | 'chin';

interface Cut {
  /** How far round the jaw it goes, degrees from the middle of the face. */
  round: number;
  columns: number;
  /** Millimetres it stands off the jaw, hangs below it, and how deep its locks are. */
  thick: number;
  drop: number;
  lock: number;
  /** Locks from ear to ear. */
  locks: number;
  /** How much the hanging part keeps of the jaw's width at its tip. */
  tip: number;
}

const CUTS: Record<WorkerBeard, Cut> = {
  full: { round: 84, columns: 44, thick: 17, drop: 84, lock: 3.6, locks: 17, tip: 0.6 },
  short: { round: 84, columns: 36, thick: 6.5, drop: 9, lock: 1.1, locks: 23, tip: 0.86 },
  chin: { round: 33, columns: 18, thick: 8, drop: 26, lock: 1.8, locks: 9, tip: 0.42 },
};

const step = THREE.MathUtils.smoothstep;
const mix = THREE.MathUtils.lerp;
/** The middle of the head at the jaw, which the columns stand round, metres behind the lips. */
const CENTRE = 0.03;

/** Upper edge, millimetres: under the lip, up beside the mouth to the moustache, along
 * the cheek and into the sideburn. */
function upperEdge(turn: number, cut: Cut): number {
  if (cut.round < 60) return mix(9, 3, step(turn, 6, 24)) - 22 * step(turn, 22, 33);
  const corner = mix(9, 35, step(turn, 11, 23));
  const cheek = mix(corner, 31, step(turn, 25, 40));
  return mix(cheek, 84, step(turn, 40, 82) ** 1.15);
}

/** Lower edge of the jaw itself, millimetres. */
const jawEdge = (turn: number) => mix(-20, 6, step(turn, 16, 84));

/**
 * A beard grown from the finished face: measured onto the skin from ear to ear, combed
 * down in locks and closed again under the jaw. Head-jointed, in the moustache's own
 * draw. Null on a head it cannot measure.
 */
export function createWorkerBeard(
  skin: THREE.SkinnedMesh,
  donor: THREE.SkinnedMesh,
  head: THREE.Object3D,
  style: WorkerBeard
): THREE.BufferGeometry | null {
  const cut = CUTS[style];
  const index = skin.geometry.index,
    frame = headFrame(skin, head),
    back = headFrame(donor, head);
  const joint = donor.skeleton.bones.indexOf(head as THREE.Bone);
  if (!index || !frame || !back || joint < 0 || joint > 255) return null;
  const position = skin.geometry.getAttribute('position');
  const points = Array.from({ length: position.count }, (_, i) =>
    new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(frame)
  );
  const faces: THREE.Vector3[][] = [];
  for (let i = 0; i < index.count; i += 3) {
    const f = [0, 1, 2].map((c) => points[index.getX(i + c)]);
    if (f.every((p) => p.y > 0.11) || f.every((p) => p.y < -0.06)) continue;
    faces.push(f);
  }
  const ray = new THREE.Ray(),
    hit = new THREE.Vector3();
  // The outermost wall, but not an ear: those stand beyond the jaw at the back.
  const wall = (turn: number, y: number) => {
    ray.origin.set(0, y, CENTRE);
    ray.direction.set(Math.sin(turn), 0, Math.cos(turn));
    let best = -Infinity;
    for (const [a, b, c] of faces)
      if (ray.intersectTriangle(a, b, c, false, hit)) {
        const d = hit.distanceTo(ray.origin);
        if (d > best && d < 0.108) best = d;
      }
    return best;
  };
  const p: number[] = [],
    uv: number[] = [],
    triangles: number[] = [];
  let stride = 0;
  for (let j = 0; j <= cut.columns; j++) {
    const across = (2 * j) / cut.columns - 1;
    const degrees = across * cut.round,
      turn = THREE.MathUtils.degToRad(degrees),
      away = Math.abs(degrees);
    const top = upperEdge(away, cut),
      jaw = Math.min(jawEdge(away), top - 5);
    // Thinner towards the ears, and nothing at the last column.
    const end = Math.sqrt(Math.max(0, 1 - Math.abs(across) ** 7));
    const body = mix(1, 0.62, step(away, 48, cut.round)) * end;
    const wave = Math.cos(across * Math.PI * cut.locks * 0.5 + 0.9 * Math.sin(across * 9 + 0.6));
    const hang = cut.drop * (Math.exp(-((away / (cut.round * 0.68)) ** 4)) * 0.86 + 0.14 * end);
    // Its widest near the edge: under the chin a level ray already meets the throat.
    const jawWall = 1000 * Math.max(...[4, 10, 17, 24].map((up) => wall(turn, (jaw + up) / 1000)));
    if (!Number.isFinite(jawWall)) return null;
    /** Across the face it narrows as it hangs; forward it stays clear of the chest. */
    const column: [radius: number, y: number, narrow?: number][] = [];
    // Down the face: under the skin at the edge, then full by the jaw.
    for (const [k, v] of [0, 0.07, 0.32, 0.64, 1].entries()) {
      const y = mix(top, jaw, v);
      let r = wall(turn, y / 1000) * 1000;
      if (!Number.isFinite(r)) return null;
      // The hollow under the lip and over the chin fills with hair.
      r = Math.max(r, mix(r, jawWall, Math.min(1, 1.2 * v)));
      const stand =
        k === 0
          ? -3.5
          : cut.thick * body * (0.24 + 0.76 * step(v, 0, 0.85)) + cut.lock * wave * v * body;
      column.push([r + stand, y]);
    }
    // Off the jaw: hanging, narrowing, the locks deeper and ending unevenly.
    const full = jawWall + cut.thick * body;
    const ragged = hang * (1 + 0.13 * wave + 0.05 * Math.sin(across * 31));
    for (const s of [0.3, 0.6, 0.86, 1]) {
      column.push([
        full + cut.lock * wave * body * (1 + 0.5 * s) * (1 - 0.6 * s * s) - 9 * s ** 4,
        jaw - ragged * s,
        1 - (1 - cut.tip) * s ** 1.9,
      ]);
    }
    // Back up behind, to close against the throat.
    column.push([full * 0.74, jaw - ragged * 0.7, cut.tip + 0.1]);
    column.push([full * 0.46, jaw + 4]);
    stride = column.length;
    for (const [row, [radius, y, narrow = 1]] of column.entries()) {
      const r = radius / 1000;
      p.push(r * Math.sin(turn) * narrow, y / 1000, CENTRE + r * Math.cos(turn));
      // `groomHair`'s third tile: along a lock, then across it (43 mm a unit).
      uv.push(2 + (top - y) / 300, (jawWall * turn) / 43);
      if (j && row) {
        const b = j * stride + row,
          a = b - stride;
        triangles.push(a - 1, a, b - 1, b - 1, a, b);
      }
    }
  }
  const beard = new THREE.BufferGeometry().setIndex(triangles);
  const count = p.length / 3;
  const joints = new Uint8Array(count * 4),
    weights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    joints[i * 4] = joint;
    weights[i * 4] = 1;
  }
  beard.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  beard.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  beard.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(joints, 4));
  beard.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
  beard.computeVertexNormals();
  beard.applyMatrix4(back.invert());
  beard.name = `worker-beard-${style}`;
  return beard;
}

/** One draw for all the hair on a face. The parts are consumed. */
export function joinWhiskers(
  moustache: THREE.BufferGeometry | null,
  beard: THREE.BufferGeometry
): THREE.BufferGeometry {
  if (!moustache) return beard;
  const both = mergeGeometries([moustache, beard]);
  if (!both) return beard;
  moustache.dispose();
  beard.dispose();
  both.name = beard.name;
  both.computeBoundingBox();
  both.computeBoundingSphere();
  return both;
}
