/**
 * THE FORKS AND THEIR CARRIAGE (art entry endCars), in forklift.glb's model space.
 *
 * The file's own tines were 4 mm strips a hand's breadth apart, so from the side the
 * load seemed to hang in front of the truck. These are forks as they are forged: a
 * shank hooked on the carriage, a square heel, a blade flat on top and ground thin
 * below toward its tip, one in the middle of each of the pallet's pockets. Behind the
 * load a rest as wide as the load is stands over the front tyres.
 *
 * Working if `forkliftForks.test.ts` finds the blades inside the pallet's pockets and
 * long enough to carry it, and the rest clear of the tyres with the forks down.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Metres. The pallet's pockets: x 0.06 to 0.28 either side, y 0.025 to 0.085; its back edge at z 0.74. */
export const FORKLIFT_FORKS = {
  x: 0.17,
  width: 0.112,
  backZ: 0.7,
  faceZ: 0.7385,
  tipZ: 1.45,
  /** Blade: the deck's boards lie on its top. */
  top: 0.083,
  heelUnder: 0.034,
  tipUnder: 0.066,
  shankTop: 0.505,
} as const;
/** The rest: over the tyres (0.633 at their highest, further back), as wide as the sacks. */
export const FORKLIFT_LOAD_REST = {
  bottom: 0.655,
  top: 1.2,
  halfWidth: 0.415,
  minZ: 0.72,
  maxZ: 0.7395,
} as const;

const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) =>
  new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate(
    (x0 + x1) / 2,
    (y0 + y1) / 2,
    (z0 + z1) / 2
  );

function join(parts: THREE.BufferGeometry[], name: string): THREE.BufferGeometry {
  const plain = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of plain) g.deleteAttribute('uv');
  const joined = mergeGeometries(plain, false);
  new Set([...parts, ...plain]).forEach((g) => g.dispose());
  if (!joined) throw new Error(`Could not join ${name}`);
  joined.name = name;
  joined.computeBoundingBox();
  joined.computeBoundingSphere();
  return joined;
}

/** One fork, its edges broken so that they catch the light, its tip drawn in. */
function fork(x: number): THREE.BufferGeometry {
  const F = FORKLIFT_FORKS;
  const edge = 0.004;
  const [back, face, top] = [F.backZ + edge, F.faceZ - edge, F.top - edge];
  const under = F.heelUnder + edge;
  const outline = [
    [back, F.shankTop],
    [back, under + 0.05],
    [back + 0.008, under + 0.022],
    [back + 0.022, under + 0.007],
    [back + 0.05, under],
    [F.faceZ + 0.26, under + 0.002],
    [F.tipZ - 0.02, F.tipUnder + edge],
    [F.tipZ - edge, F.tipUnder + edge + 0.003],
    [F.tipZ - edge - 0.012, top],
    [face + 0.016, top],
    [face + 0.004, top + 0.005],
    [face, top + 0.016],
    [face, F.shankTop],
  ] as const;
  const shape = new THREE.Shape(outline.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: F.width - 2 * edge,
    bevelEnabled: true,
    bevelThickness: edge,
    bevelSize: edge,
    bevelSegments: 1,
  })
    .rotateY(-Math.PI / 2)
    .translate(F.width / 2 - edge, 0, 0);
  const at = g.getAttribute('position');
  for (let i = 0; i < at.count; i += 1) {
    const t = THREE.MathUtils.clamp((at.getZ(i) - F.tipZ + 0.1) / 0.1, 0, 1);
    at.setX(i, x + at.getX(i) * (1 - 0.36 * t * t));
  }
  g.computeVertexNormals();
  return g;
}

/** What is bare steel: both forks, and the rest the load leans on. */
export function createForkliftForks(): THREE.BufferGeometry {
  const R = FORKLIFT_LOAD_REST;
  const parts = [fork(FORKLIFT_FORKS.x), fork(-FORKLIFT_FORKS.x)];
  const bar = 0.03;
  for (const y of [R.bottom, R.top - bar])
    parts.push(box(-R.halfWidth, R.halfWidth, y, y + bar, R.minZ, R.maxZ));
  for (const s of [-1, 1]) {
    const [a, b] = [s * (R.halfWidth - bar), s * R.halfWidth].sort((p, q) => p - q);
    parts.push(box(a, b, R.bottom, R.top, R.minZ, R.maxZ));
    // Down to the carriage's upper bar.
    parts.push(box(s * 0.09 - 0.016, s * 0.09 + 0.016, 0.42, R.bottom + bar, R.minZ, R.maxZ));
  }
  for (const x of [-0.29, -0.174, -0.058, 0.058, 0.174, 0.29])
    parts.push(box(x - 0.009, x + 0.009, R.bottom, R.top, R.minZ + 0.004, R.maxZ - 0.003));
  return join(parts, 'forklift-forks');
}

/** What is painted: the carriage they hang on, their hooks and pins, the chains and sheaves. */
export function createForkliftForkCarriage(): THREE.BufferGeometry {
  const F = FORKLIFT_FORKS;
  const parts: THREE.BufferGeometry[] = [
    box(-0.235, 0.235, 0.395, 0.47, 0.69, 0.724),
    box(-0.235, 0.235, 0.13, 0.2, 0.69, 0.724),
    box(-0.235, -0.205, 0.13, 0.47, 0.688, 0.72),
    box(0.205, 0.235, 0.13, 0.47, 0.688, 0.72),
  ];
  for (const s of [-1, 1]) {
    // A hook over the bar, with the pin that locks the fork to its notch.
    const x = s * F.x;
    parts.push(box(x - 0.045, x + 0.045, 0.468, 0.515, 0.69, 0.728));
    parts.push(
      new THREE.CylinderGeometry(0.011, 0.011, 0.05, 8).translate(x, F.shankTop + 0.022, 0.712)
    );
    const chain = s * 0.13;
    parts.push(box(chain - 0.016, chain + 0.016, 0.46, 1.66, 0.688, 0.703));
    parts.push(
      new THREE.CylinderGeometry(0.048, 0.048, 0.035, 14)
        .rotateZ(Math.PI / 2)
        .translate(chain, 1.66, 0.68)
    );
  }
  return join(parts, 'forklift-fork-carriage');
}
