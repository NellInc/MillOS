/**
 * Straw dropped on the farmyard, and the sawn timber of the pasture feeder (art report
 * G10). Both join their plot's one mesh.
 *
 * A wisp was one stick, 16 by 24 mm and as straight as a batten; it is a few flat
 * stalks now, a quarter as thick, each bent once where it lies.
 */
import * as THREE from 'three';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';

type Point = readonly [number, number, number];

const chance = (x: number, z: number, n: number) => {
  const s = Math.sin(x * 127.1 + z * 311.7 + n * 74.7) * 43758.5453;
  return s - Math.floor(s);
};

const STALKS = 6;
/** One wisp round (x, z), about `len` long and combed roughly along `yaw`. */
export function looseStraw(x: number, z: number, len: number, yaw: number, shade: string) {
  const position: number[] = [];
  const normal: number[] = [];
  const colour: number[] = [];
  const index: number[] = [];
  const paint = new THREE.Color();
  for (let i = 0; i < STALKS; i++) {
    const c = (n: number) => chance(x, z, i * 9 + n);
    const long = len * (0.45 + 0.6 * c(1));
    const turn = yaw + (c(2) - 0.5) * 1.9;
    const bend = (c(3) - 0.5) * 0.7;
    const half = 0.0032 + 0.0022 * c(4);
    const [mx, mz] = [x + (c(5) - 0.5) * len * 0.7, z + (c(6) - 0.5) * len * 0.7];
    const low = 0.005 + i * 0.0016;
    paint.set(shade).multiplyScalar(0.84 + 0.34 * c(7));
    const base = position.length / 3;
    // From the bend to either tip; one tip may stand up a little.
    for (const [way, up] of [
      [-1, 0.002],
      [0, 0.008 + 0.012 * c(8)],
      [1, 0.03 * c(0) ** 3],
    ] as const) {
      const a = turn + way * bend * 0.5;
      const [ax, az] = [Math.cos(a), -Math.sin(a)];
      const [px, pz] = [mx + (ax * way * long) / 2, mz + (az * way * long) / 2];
      for (const side of [-1, 1]) {
        position.push(px - az * side * half, low + up, pz + ax * side * half);
        normal.push(-az * side * 0.35, 0.93675, ax * side * 0.35);
        colour.push(paint.r, paint.g, paint.b);
      }
    }
    for (const k of [0, 2])
      index.push(base + k, base + k + 1, base + k + 3, base + k, base + k + 3, base + k + 2);
  }
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((position.length / 3) * 2), 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  return g;
}

/**
 * A sawn board or post with its grain: every long face in narrow strips of a lighter
 * and a darker tone, the ends dark where they drink the rain. Its grain runs along its
 * longest side. `turn` stands it in its place.
 */
export function sawnTimber(size: Point, colour: string, seed: number, turn: THREE.Matrix4) {
  const along = size.indexOf(Math.max(...size));
  const strips = size.map((s, axis) =>
    axis === along ? 1 : THREE.MathUtils.clamp(Math.round(s / 0.025), 1, 5)
  );
  const [sx, sy, sz] = strips;
  const g = new THREE.BoxGeometry(...size, sx, sy, sz).toNonIndexed();
  const at = g.getAttribute('position');
  const paint = new THREE.Color(colour);
  const colours = new Float32Array(at.count * 3);
  const middle = new THREE.Vector3();
  const p = new THREE.Vector3();
  for (let t = 0; t < at.count; t += 6) {
    middle.set(0, 0, 0);
    for (let k = 0; k < 6; k++) middle.add(p.fromBufferAttribute(at, t + k));
    middle.divideScalar(6);
    const m = middle.toArray();
    const end = Math.abs(m[along]) > size[along] * 0.49;
    const [u, v] = [0, 1, 2].filter((axis) => axis !== along);
    const streak = chance(Math.round(m[u] * 500) + seed, Math.round(m[v] * 500), 3);
    const tone = end ? 0.52 + 0.2 * streak : 0.74 + 0.5 * streak ** 1.4;
    for (let k = 0; k < 6; k++) {
      // Paler along the length on one side than on the other, never two strips alike.
      const far = at.getComponent(t + k, along) / size[along];
      const l = tone * (1 + far * (chance(seed, streak * 9, 5) - 0.5) * 0.36);
      colours.set([paint.r * l, paint.g * l, paint.b * l * 0.98], (t + k) * 3);
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return g.applyMatrix4(turn);
}

const UP = new THREE.Vector3(0, 1, 0);
/** The pasture feeder's timber, in the plot's own `place`: posts, plates, trough and bars. */
export function feederTimber(
  m: Pick<PlotGeometry, 'parts' | 'add'>,
  place: (x: number, y: number, z: number) => [number, number, number],
  yaw: number,
  tones: { dark: string; warm: string; pale: string; bar: string; stone: string }
) {
  let seed = 1;
  const beam = (size: Point, at: Point, colour: string) =>
    m.parts.push(
      sawnTimber(
        size,
        colour,
        (seed += 1.7),
        new THREE.Matrix4().makeRotationY(yaw).setPosition(...place(...at))
      )
    );
  const strut = (from: Point, to: Point, width: number, colour: string) => {
    const [a, b] = [from, to].map((point) => new THREE.Vector3(...place(...point)));
    const way = b.clone().sub(a);
    const turn = new THREE.Matrix4().makeRotationFromQuaternion(
      new THREE.Quaternion().setFromUnitVectors(UP, way.clone().normalize())
    );
    const middle = a.add(b).multiplyScalar(0.5);
    m.parts.push(
      sawnTimber([width, way.length(), width], colour, (seed += 1.7), turn.setPosition(middle))
    );
  };
  for (const x of [-0.82, 0.82])
    for (const z of [-0.52, 0.52]) {
      // A pad stone, wider at its foot and dressed off round the post.
      for (const [top, foot, high, y] of [
        [0.17, 0.2, 0.1, 0.05],
        [0.11, 0.17, 0.045, 0.1225],
      ])
        m.add(
          new THREE.CylinderGeometry(top, foot, high, 4)
            .rotateY(Math.PI / 4 + yaw)
            .translate(...place(x, y, z)),
          tones.stone
        );
      beam([0.11, 1.58, 0.11], [x, 0.91, z], tones.dark);
      strut([x, 1.32, z], [x - Math.sign(x) * 0.34, 1.66, z], 0.055, tones.bar);
    }
  for (const z of [-0.52, 0.52]) beam([1.86, 0.09, 0.09], [0, 1.68, z], tones.warm);
  for (const x of [-0.82, 0.82]) {
    beam([0.09, 0.09, 1.18], [x, 1.68, 0], tones.warm);
    beam([0.08, 0.48, 0.08], [x, 1.94, 0], tones.dark);
  }
  beam([2.06, 0.09, 0.09], [0, 2.18, 0], tones.dark);
  // The trough: two boards to a side round its dark inside, and a worn rim.
  m.add(
    new THREE.BoxGeometry(1.58, 0.25, 0.7).rotateY(yaw).translate(...place(0, 0.44, 0)),
    '#2f2116'
  );
  for (const y of [0.374, 0.504]) {
    for (const z of [-0.36, 0.36]) beam([1.62, 0.121, 0.028], [0, y, z], tones.pale);
    for (const x of [-0.797, 0.797]) beam([0.028, 0.121, 0.692], [x, y, 0], tones.pale);
  }
  beam([1.66, 0.045, 0.78], [0, 0.5825, 0], tones.dark);
  for (const side of [-1, 1]) {
    beam([1.68, 0.065, 0.065], [0, 1.18, side * 0.46], tones.dark);
    for (let bar = -3; bar <= 3; bar++)
      strut([bar * 0.23, 0.56, side * 0.26], [bar * 0.23, 1.18, side * 0.46], 0.044, tones.bar);
  }
}
