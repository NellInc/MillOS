/**
 * LEAVES FOR THE STAFF ROOMS' PLANTS (`finRooms`).
 *
 * The plants were heaps of faceted lumps and flat boards, and read as folded
 * card. Every one is now made of one leaf: two halves meeting in a creased
 * midrib, broadest a third of the way along, arching over under its own weight.
 * The bushes, the standard trees, the palms and the herbs differ only in how
 * many there are, how long and how they stand. The leaf has one side; its
 * material draws both.
 */
import * as THREE from 'three';
import { steady } from './roomCraft';

type V3 = readonly [number, number, number];
type Put = (geometry: THREE.BufferGeometry, colour: string) => void;

const _turn = new THREE.Matrix4();
const _euler = new THREE.Euler();

/**
 * One leaf from the origin along +x, `long` by `wide`. `arch` is how far its tip
 * falls, `fold` how deep the crease is. `tint` darkens its foot and pales its rib.
 */
export function leaf(long: number, wide: number, arch: number, fold = 0.35, steps = 4) {
  const at: number[] = [],
    tint: number[] = [],
    index: number[] = [];
  for (const side of [-1, 1]) {
    const base = at.length / 3;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const half = (wide / 2) * Math.sin(Math.PI * t ** 0.72) ** 0.7 * (i === steps ? 0 : 1);
      const x = long * t * (1 - 0.18 * arch * t),
        y = long * (0.24 * Math.sin(t * Math.PI * 0.5) - arch * t * t);
      at.push(x, y, 0, x, y + half * fold, side * half);
      tint.push(0.92 + 0.3 * t, 0.72 + 0.4 * t);
    }
    for (let i = 0; i < steps; i++) {
      const k = base + i * 2;
      if (side > 0) index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      else index.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  const geometry = new THREE.BufferGeometry().setIndex(index);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((at.length / 3) * 2), 2));
  geometry.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 1));
  geometry.computeVertexNormals();
  return geometry;
}

/** Turns a leaf up by `lift` and round by `yaw`, rolls it, and moves its foot to `at`. */
function stand(geometry: THREE.BufferGeometry, at: V3, yaw: number, lift: number, roll = 0) {
  return geometry
    .applyMatrix4(_turn.makeRotationFromEuler(_euler.set(roll, -yaw, lift, 'YZX')))
    .translate(...at);
}

const GREENS = ['#4a7d3a', '#5f9445', '#3c6b34', '#74a552'];
const GOLDEN = 2.39996;

/** A bushy pot plant: leaves from the soil's middle, the outer ones lying lower. */
export function bush(put: Put, at: V3, size: number, seed: number) {
  const count = Math.round(18 + 8 * size);
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const yaw = i * GOLDEN + seed;
    const wild = steady(i, seed);
    const long = (0.24 * size + 0.075) * (0.72 + 0.4 * wild) * (1 - 0.22 * t);
    const lift = 0.12 + 1.15 * t + 0.25 * (wild - 0.5);
    put(
      stand(
        leaf(long, long * 0.72, 0.3 + 0.3 * wild, 0.22),
        [at[0] + 0.014 * Math.cos(yaw), at[1] + 0.05 * size * t, at[2] + 0.014 * Math.sin(yaw)],
        yaw,
        lift,
        0.4 * (steady(i, seed + 2.2) - 0.5)
      ),
      GREENS[(i + seed) % GREENS.length]
    );
  }
}

/** A round head of leaves on a trunk: `at` is the middle of the head. */
export function crown(put: Put, at: V3, size: number, seed: number) {
  const count = 46;
  for (let i = 0; i < count; i++) {
    const wild = steady(i, seed);
    const high = 1 - (2 * (i + 0.5)) / count;
    const yaw = i * GOLDEN + seed;
    const out = Math.sqrt(1 - high * high);
    const r = 0.13 * size * (0.55 + 0.45 * wild);
    const long = (0.17 * size + 0.02) * (0.8 + 0.35 * steady(i, seed + 4));
    put(
      stand(
        leaf(long, long * 0.5, 0.35 + 0.25 * wild),
        [at[0] + r * out * Math.cos(yaw), at[1] + r * high * 0.85, at[2] + r * out * Math.sin(yaw)],
        yaw,
        Math.max(-0.55, 0.15 + high * 0.95),
        0.5 * (wild - 0.5)
      ),
      GREENS[(i * 3 + seed) % GREENS.length]
    );
  }
}

/** A parlour palm: arching ribs with narrow leaflets down both sides. */
export function palm(put: Put, at: V3, reach: number, seed: number) {
  const fronds = 11;
  for (let n = 0; n < fronds; n++) {
    const wild = steady(n, seed);
    const yaw = n * GOLDEN + seed;
    const upright = n / (fronds - 1);
    const long = reach * (0.72 + 0.28 * wild) * (0.86 + 0.2 * upright);
    const lift = 0.8 + 0.55 * upright;
    // Along the rib: out by the cosine, up by the sine, and over by its weight.
    const rib = (t: number): V3 => {
      const along = long * t * Math.cos(lift) + 0.24 * long * t * t;
      return [
        at[0] + (0.02 + along) * Math.cos(yaw),
        at[1] + long * t * Math.sin(lift) - 0.34 * long * t * t * t,
        at[2] + (0.02 + along) * Math.sin(yaw),
      ];
    };
    const curve = new THREE.CatmullRomCurve3(
      [0, 0.25, 0.5, 0.75, 1].map((t) => new THREE.Vector3(...rib(t)))
    );
    const stem = new THREE.TubeGeometry(curve, 6, 0.0055, 4);
    put(stem, '#56793a');
    const pairs = 9;
    for (let k = 0; k <= pairs; k++) {
      const t = 0.3 + (0.7 * k) / pairs;
      const spread = k === pairs ? 0 : 0.95 - 0.35 * t;
      const wide = Math.sin(Math.PI * (0.16 + 0.8 * ((t - 0.3) / 0.7)));
      const size = long * (0.12 + 0.2 * wide);
      for (const side of k === pairs ? [0] : [-1, 1])
        put(
          stand(
            leaf(size, 0.024 + 0.008 * wide, 0.5, 0.25, 3),
            rib(t),
            yaw + side * spread,
            0.5 - 0.75 * t,
            side * 0.35
          ),
          GREENS[(n + (k % 2) * 2) % GREENS.length]
        );
    }
  }
}

/** Where a lump of green stood: one leaf if it was a leaf's size, a small spray if larger. */
export function sprig(r: V3, seed: number): THREE.BufferGeometry[] {
  const size = Math.max(...r);
  if (size < 0.045)
    return [leaf(size * 2.5, Math.max(r[0], r[2]) * 1.5, 0.35).translate(-size, 0, 0)];
  return Array.from({ length: 5 }, (_, i) => {
    const wild = steady(i, seed);
    return stand(
      leaf(size * (1.25 + 0.5 * wild), size * 1.05, 0.35, 0.2),
      [0, -r[1] * 0.4, 0],
      i * GOLDEN + seed,
      0.35 + 0.5 * wild
    );
  });
}

/** Whether a small leaf at `c` hangs in a strand from the one at `over`. */
export const hangsFrom = (over: V3, c: V3): boolean =>
  over[1] - c[1] > 0.02 &&
  over[1] - c[1] < 0.13 &&
  Math.hypot(over[0] - c[0], over[2] - c[2]) < 0.095;

/** A length of trailing vine: its stem from the leaf above, and leaves hanging face out from it. */
export function trail(over: V3, c: V3, size: number): THREE.BufferGeometry[] {
  const from = new THREE.Vector3(...over),
    to = new THREE.Vector3(...c);
  const middle = from.clone().lerp(to, 0.5);
  middle.y -= 0.012;
  const stem = new THREE.TubeGeometry(
    new THREE.QuadraticBezierCurve3(from, middle, to),
    3,
    0.0022,
    4
  );
  const hung = (at: THREE.Vector3, left: boolean, long: number) =>
    leaf(long, long * 0.86, 0.3, 0.18)
      .applyMatrix4(
        _turn.makeRotationFromEuler(
          left ? _euler.set(1.15, Math.PI, 0.75, 'XZY') : _euler.set(1.15, 0, -0.75, 'XZY')
        )
      )
      .translate(at.x, at.y, at.z);
  const left = Math.round(c[0] * 100) % 2 === 0;
  return [stem, hung(to, left, size * 1.9), hung(middle, !left, size * 1.6)];
}

/** Whether a colour is a leaf's rather than a flower's. */
export function isGreen(colour: string): boolean {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));
  return g > r * 1.08 && g > b * 1.08;
}
