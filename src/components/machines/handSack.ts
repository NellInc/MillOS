import * as THREE from 'three';
import { layUprightSackPrint, type MillSackProduct } from '../../utils/millSack';

/**
 * THE SACK AT A HAND PACKER (`endHall`): full and broad, its mouth pulled up over
 * the spout, gathered in pleats and held by a clamp band, the free edge standing
 * out above it. In metres about its foot; the drawn one is in the unit frame of
 * `HAND_SACK_SIZE`, centred, like the sack it stands in for.
 */
export const HAND_SACK_SIZE = [0.54, 0.78, 0.32] as const;
/** Where the clamp band sits above the foot, and the radius the paper is drawn in to. */
export const HAND_SACK_BAND = { y: 0.79, high: 0.034, radius: 0.1 } as const;

/** Height, half width, half depth, how square its outline is, how deep the pleats are. */
type Ring = readonly [number, number, number, number, number];
const BODY: readonly Ring[] = [
  [0, 0.2, 0.09, 0.62, 0],
  [0.022, 0.24, 0.128, 0.62, 0],
  [0.12, 0.266, 0.158, 0.62, 0],
  [0.3, 0.27, 0.162, 0.64, 0],
  [0.46, 0.262, 0.15, 0.64, 0],
  [0.58, 0.25, 0.132, 0.66, 0],
];
const NECK: readonly Ring[] = [
  [0.63, 0.236, 0.122, 0.7, 0.004],
  [0.685, 0.196, 0.112, 0.78, 0.014],
  [0.735, 0.142, 0.103, 0.88, 0.017],
  [0.772, 0.107, 0.097, 1, 0.01],
  [0.808, 0.105, 0.098, 1, 0.009],
  [0.85, 0.137, 0.13, 1, 0.022],
  // Over the edge and down inside, to the spout.
  [0.842, 0.127, 0.12, 1, 0.022],
  [0.805, 0.092, 0.088, 1, 0.004],
];
const ROUND = 24;

/** Pleats of unequal width: eleven, crowded and spread by a slower swing. */
const pleat = (a: number) =>
  0.72 * Math.cos(11 * a + 1.3 * Math.sin(2 * a + 0.6)) + 0.28 * Math.cos(17 * a + 2.1);

function outline(): THREE.BufferGeometry {
  const at: number[] = [];
  const index: number[] = [];
  const row = ([y, w, d, square, deep]: Ring, sides: number) => {
    const first = at.length / 3;
    for (let i = 0; i <= sides; i++) {
      const a = ((i % sides) / sides) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const out = 1 + (deep * pleat(a)) / Math.max(w * Math.abs(c), d * Math.abs(s), 0.08);
      at.push(
        w * Math.sign(c) * Math.abs(c) ** square * out,
        // The free edge of the mouth is not level, and the foot is.
        y + (y > 0.82 ? 0.007 * Math.sin(3 * a + 0.8) : 0),
        d * Math.sign(s) * Math.abs(s) ** square * out
      );
    }
    return first;
  };
  const join = (a: number, b: number, sides: number) => {
    for (let i = 0; i < sides; i++)
      index.push(a + i, b + i, a + i + 1, a + i + 1, b + i, b + i + 1);
  };
  let below = row(BODY[0], ROUND);
  for (const ring of BODY.slice(1)) {
    const above = row(ring, ROUND);
    join(below, above, ROUND);
    below = above;
  }
  // Twice as many corners from here up, for the pleats.
  let last = row(NECK[0], ROUND * 2);
  for (let i = 0; i < ROUND; i++) {
    const [a, b] = [below + i, last + 2 * i];
    index.push(a, b, b + 1, a, b + 1, a + 1, a + 1, b + 1, b + 2);
  }
  for (const ring of NECK.slice(1)) {
    const above = row(ring, ROUND * 2);
    join(last, above, ROUND * 2);
    last = above;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  // The seam up the side is one edge of paper, not two.
  const normal = g.getAttribute('normal');
  for (let i = 0, n = 0; i < BODY.length + NECK.length; i++) {
    const sides = i < BODY.length ? ROUND : ROUND * 2;
    const [a, b] = [n, n + sides];
    const v = new THREE.Vector3(
      normal.getX(a) + normal.getX(b),
      normal.getY(a) + normal.getY(b),
      normal.getZ(a) + normal.getZ(b)
    ).normalize();
    normal.setXYZ(a, v.x, v.y, v.z);
    normal.setXYZ(b, v.x, v.y, v.z);
    n += sides + 1;
  }
  return g;
}

const sacks = new Map<MillSackProduct, THREE.BufferGeometry>();

export function getHandSack(product: MillSackProduct): THREE.BufferGeometry {
  const known = sacks.get(product);
  if (known) return known;
  const [w, h, d] = HAND_SACK_SIZE;
  const shape = outline()
    .scale(1 / w, 1 / h, 1 / d)
    .translate(0, -0.5, 0);
  const sack = layUprightSackPrint(shape, HAND_SACK_SIZE, product);
  shape.dispose();
  // Above the shoulders the paper is bare: every pleat takes the blank strip over the mark,
  // whose wheel and grain stand a hand's breadth up the shoulders.
  const position = sack.getAttribute('position');
  const uv = sack.getAttribute('uv');
  let blank = -1;
  for (let i = 0; i < position.count; i++)
    if (position.getY(i) > 0.27 && position.getZ(i) > 0.3 && blank < 0) blank = i;
  const [u, v] = [uv.getX(blank), uv.getY(blank)];
  for (let i = 0; i < position.count; i += 3) {
    const low = Math.min(position.getY(i), position.getY(i + 1), position.getY(i + 2));
    if (low > 0.37) for (let k = i; k < i + 3; k++) uv.setXY(k, u, v);
  }
  sack.name = `hand-packer-sack-${product}`;
  sack.computeBoundingBox();
  sack.computeBoundingSphere();
  sacks.set(product, sack);
  return sack;
}
