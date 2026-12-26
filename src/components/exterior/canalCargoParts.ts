/** The hand cranes of the wharf and the landing, and a tray for six sacks (ART E8boat). */
import * as THREE from 'three';
import { CRANE, TRAY } from '../../simulation/canalWork';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';

type Vec = readonly [number, number, number];
const PAINT = '#2f5a4c';
const PAINT_LIGHT = '#3b6b5a';
const IRON = '#3a4245';
const BRIGHT = '#838d8f';
const RED = '#96362a';
const HEMP = '#b59c6c';

export class Ironwork extends PlotGeometry {
  rod(a: Vec, b: Vec, radius: number, colour: string, sides = 8, end = radius) {
    const from = new THREE.Vector3(...a);
    const along = new THREE.Vector3(...b).sub(from);
    const g = new THREE.CylinderGeometry(end, radius, along.length(), sides);
    g.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        along.clone().normalize()
      )
    );
    this.add(g.translate(...from.addScaledVector(along, 0.5).toArray()), colour);
  }
  lathe(profile: readonly (readonly [number, number])[], colour: string, sides = 14) {
    this.add(
      new THREE.LatheGeometry(
        profile.map(([r, y]) => new THREE.Vector2(r, y)),
        sides
      ),
      colour
    );
  }
}

/** Where the crank turns, north of the pillar: its plane, and the length of its arm. */
export const CRANK = { off: 0.5, arm: 0.25 } as const;

/** What does not turn: the foot, the post and the winch on it. Its own foot at 0. */
export function createCranePost(): THREE.BufferGeometry {
  const t = new Ironwork();
  t.lathe(
    [
      [0.25, 0],
      [0.25, 0.05],
      [0.2, 0.075],
      [0.135, 0.13],
      [0.118, 0.22],
      [0.105, 1.5],
      [0.12, 1.53],
      [0.12, 1.6],
      [0.098, 1.63],
      [0.088, 2.5],
      [0.115, 2.54],
      [0.115, 2.6],
      [0.05, 2.68],
      [0.045, 2.72],
      [0.075, 2.76],
      [0.05, 2.83],
      [0, 2.85],
    ],
    PAINT
  );
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.26;
    t.rod(
      [0.205 * Math.cos(a), 0.04, 0.205 * Math.sin(a)],
      [0.205 * Math.cos(a), 0.085, 0.205 * Math.sin(a)],
      0.02,
      BRIGHT,
      6
    );
  }
  // The winch on the post's north side: two cheeks, a drum of rope, a wheel and its pinion.
  const y = CRANE.crank;
  // The cheeks are open A frames, so that whoever turns the handle is seen to turn it.
  for (const x of [-0.17, 0.17]) {
    const foot = y - 0.2,
      apex = y + 0.15;
    for (const z of [-0.12, -0.37]) t.rod([x, foot, z], [x, apex, -0.24], 0.017, PAINT_LIGHT, 7);
    t.rod([x, foot + 0.12, -0.16], [x, foot + 0.12, -0.33], 0.012, PAINT_LIGHT, 6);
    t.rod([x - 0.022, y + 0.12, -0.24], [x + 0.022, y + 0.12, -0.24], 0.036, PAINT_LIGHT, 12);
    // Its foot is a bar carried out from the post.
    t.box([0.04, 0.03, 0.34], [x, foot, -0.22], PAINT_LIGHT);
  }
  for (const z of [-0.09, -0.36]) t.box([0.38, 0.035, 0.04], [0, y - 0.215, z], PAINT_LIGHT);
  for (const x of [-0.05, 0.05]) t.rod([x, y - 0.42, -0.09], [x, y - 0.22, -0.34], 0.013, IRON, 6);
  t.rod([-0.16, y + 0.12, -0.24], [0.16, y + 0.12, -0.24], 0.078, HEMP, 14);
  for (let i = 0; i < 6; i++)
    t.add(
      new THREE.TorusGeometry(0.081, 0.011, 4, 14)
        .rotateY(Math.PI / 2)
        .translate(-0.125 + i * 0.05, y + 0.12, -0.24),
      i % 2 ? '#a48b5d' : HEMP
    );
  // The wheel: a rim and five spokes.
  t.add(
    new THREE.TorusGeometry(0.187, 0.017, 5, 22)
      .rotateY(Math.PI / 2)
      .translate(0.22, y + 0.12, -0.24),
    IRON
  );
  t.rod([0.195, y + 0.12, -0.24], [0.245, y + 0.12, -0.24], 0.036, RED, 12);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    t.rod(
      [0.22, y + 0.12, -0.24],
      [0.22, y + 0.12 + 0.18 * Math.sin(a), -0.24 + 0.18 * Math.cos(a)],
      0.014,
      RED,
      6
    );
  }
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2;
    t.add(
      new THREE.BoxGeometry(0.03, 0.02, 0.022)
        .rotateX(-a)
        .translate(0.22, y + 0.12 + 0.206 * Math.sin(a), -0.24 + 0.206 * Math.cos(a)),
      IRON
    );
  }
  t.rod([0, y, -0.1], [0, y, -CRANK.off], 0.021, BRIGHT, 8);
  t.rod([0.0, y, -0.36], [0.0, y, -0.4], 0.06, IRON, 12);
  return finish(t, 'canal-crane-posts');
}

/** What turns on the post: strut, ties and the wheel at the head, reaching along +x. */
export function createCraneJib(): THREE.BufferGeometry {
  const t = new Ironwork();
  const head: Vec = [CRANE.reach, CRANE.head, 0];
  for (const z of [-0.055, 0.055]) {
    t.rod([0.1, 1.56, z], [head[0] - 0.02, head[1] - 0.05, z * 0.7], 0.034, PAINT_LIGHT, 8, 0.026);
    t.rod([0.08, 2.56, z], [head[0] - 0.02, head[1] + 0.03, z * 0.8], 0.015, IRON, 6);
  }
  for (const s of [0.28, 0.55, 0.8]) {
    const x = 0.1 + (head[0] - 0.12) * s;
    const y = 1.56 + (head[1] - 1.61) * s;
    t.box([0.05, 0.03, 0.14 - 0.035 * s], [x, y, 0], IRON);
    if (s < 0.8) t.rod([x, y, 0], [x + 0.06, 2.57 + (x / head[0]) * 0.01, 0], 0.014, IRON, 6);
  }
  t.lathe(
    [
      [0.135, 1.5],
      [0.135, 1.62],
    ],
    RED
  );
  t.lathe(
    [
      [0.128, 2.52],
      [0.128, 2.6],
    ],
    RED
  );
  // The sheave between its cheeks, and the fall that runs back to the post.
  t.rod([head[0], head[1], -0.018], [head[0], head[1], 0.018], 0.1, RED, 18);
  for (const z of [-0.04, 0.04]) t.box([0.2, 0.11, 0.012], [head[0] - 0.05, head[1], z], IRON);
  t.rod([head[0], head[1], -0.06], [head[0], head[1], 0.06], 0.02, BRIGHT, 8);
  t.rod([0.03, 2.66, 0], [head[0] - 0.02, head[1] + 0.1, 0], 0.0105, HEMP, 5);
  return finish(t);
}

/** The crank: its arm hangs down at rest, the handle toward whoever turns it. */
export function createCrank(): THREE.BufferGeometry {
  const t = new Ironwork();
  t.rod([0, 0.05, 0], [0, -CRANK.arm - 0.03, 0], 0.017, IRON, 6);
  t.rod([0, 0, 0.03], [0, 0, -0.03], 0.034, IRON, 10);
  t.rod([0, -CRANK.arm, 0.01], [0, -CRANK.arm, -0.17], 0.017, '#8a6a45', 8);
  return finish(t);
}

/** One metre of the fall, from the wheel down. */
export function createFall(): THREE.BufferGeometry {
  const t = new Ironwork();
  t.rod([0, 0, 0], [0, -1, 0], 0.0115, HEMP, 5);
  return finish(t);
}

/** The hook under its block. Its eye is where the slings meet. */
export function createHook(): THREE.BufferGeometry {
  const t = new Ironwork();
  t.rod([0, 0.22, 0], [0, 0.1, 0], 0.045, IRON, 10, 0.03);
  t.rod([0, 0.1, 0], [0, 0.055, 0], 0.014, BRIGHT, 6);
  t.add(
    new THREE.TorusGeometry(0.045, 0.014, 6, 12, Math.PI * 1.45)
      .rotateZ(-Math.PI * 0.95)
      .translate(0, 0.012, 0),
    BRIGHT
  );
  return finish(t);
}

const TRAY_SIZE = [1.2, 1.14] as const;
/** The slings as they hold a tray, from its corners to the ring: foot of the tray at 0. */
export function createSlings(): THREE.BufferGeometry {
  const t = new Ironwork();
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      const foot: Vec = [(x * TRAY_SIZE[0]) / 2, 0.07, (z * TRAY_SIZE[1]) / 2 - z * 0.12];
      const top: Vec = [x * 0.6, TRAY.high + 0.02, z * 0.4];
      t.rod(foot, top, 0.012, HEMP, 5);
      t.rod(top, [0, TRAY.ring, 0], 0.012, HEMP, 5);
    }
  t.add(new THREE.TorusGeometry(0.035, 0.01, 5, 10).translate(0, TRAY.ring - 0.01, 0), BRIGHT);
  return finish(t);
}

/** Boards on two bearers, with a rope eye at each corner. Its foot at 0. */
export function createTray(): THREE.BufferGeometry {
  const t = new Ironwork();
  const [wide, deep] = TRAY_SIZE;
  const oak = ['#8f7450', '#83694a', '#9a7f58', '#8a6f4d'];
  // The outer bearers stand right under the edge, so a tray on the ground is seen to rest.
  for (const z of [-1, 0, 1])
    t.box([wide - 0.02, 0.052, 0.09], [0, 0.025, z * (deep / 2 - 0.055)], '#6f5a3e');
  for (const x of [-1, 1])
    t.box([0.07, 0.05, deep - 0.2], [x * (wide / 2 - 0.05), 0.026, 0], '#64513a');
  for (let i = 0; i < 7; i++)
    t.box(
      [wide / 7 - 0.012, 0.028, deep],
      [(i - 3) * (wide / 7), 0.064, (i % 3) * 0.006],
      oak[(i * 3) % 4]
    );
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      t.add(
        new THREE.TorusGeometry(0.028, 0.008, 4, 8).translate(
          (x * wide) / 2,
          0.075,
          z * (deep / 2 - 0.12)
        ),
        IRON
      );
  return finish(t);
}

function finish(t: Ironwork, name = '') {
  const g = t.finish();
  g.name = name;
  return g;
}
