/** What the valley's keepers hold (art entry C10): small vertex-coloured shapes, metres. */
import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import type { KeeperThing } from './keepers';

type V3 = [number, number, number];
const finish = (b: PlotGeometry, name: string) => {
  const geometry = b.finish({ keepIndices: true });
  geometry.name = `keeper-${name}`;
  return geometry;
};
const rod = (b: PlotGeometry, from: V3, to: V3, radius: number, colour: string, sides = 8) => {
  const a = new THREE.Vector3(...from);
  const c = new THREE.Vector3(...to);
  const along = c.clone().sub(a);
  const g = new THREE.CylinderGeometry(radius, radius, along.length(), sides);
  g.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.normalize())
  );
  b.add(g.translate(...a.add(c).multiplyScalar(0.5).toArray()), colour);
};

/**
 * A thing on a handle has the hand at its origin and the handle along +z, the
 * way the thumb points; +y is the back of the fingers.
 */
const MAKE: Readonly<Record<KeeperThing, (b: PlotGeometry) => void>> = {
  taco(b) {
    // A tortilla folded over its filling, open side up.
    for (const side of [-1, 1]) {
      const half = new THREE.CircleGeometry(0.075, 18, Math.PI, Math.PI);
      if (side < 0) half.rotateY(Math.PI);
      b.add(half.rotateX(side * 0.28).translate(0, 0.045, side * 0.021), '#e3b765');
      const inside = new THREE.CircleGeometry(0.074, 18, Math.PI, Math.PI);
      if (side > 0) inside.rotateY(Math.PI);
      b.add(inside.rotateX(side * 0.28).translate(0, 0.045, side * 0.019), '#d6a452');
    }
    for (let i = 0; i < 9; i++) {
      const x = -0.056 + i * 0.014;
      b.round(
        [x, 0.048 + 0.006 * (i % 2), (i % 3) * 0.008 - 0.008],
        [0.013, 0.011, 0.012],
        ['#9a4a26', '#69a044', '#f0e6cd', '#c43a2c'][i % 4]
      );
    }
  },
  cup(b) {
    b.add(new THREE.CylinderGeometry(0.042, 0.031, 0.085, 16, 1, true), '#f3ecdc');
    b.add(new THREE.CylinderGeometry(0.031, 0.031, 0.004, 14).translate(0, -0.041, 0), '#e2d9c4');
    const inner = new THREE.CylinderGeometry(0.029, 0.04, 0.083, 16, 1, true).rotateX(Math.PI);
    const { index } = inner;
    for (let i = 0; index && i < index.count; i += 3) {
      const keep = index.getX(i + 1);
      index.setX(i + 1, index.getX(i + 2));
      index.setX(i + 2, keep);
    }
    b.add(inner, '#d9cfb9');
    b.add(
      new THREE.CylinderGeometry(0.0425, 0.0425, 0.008, 16, 1, true).translate(0, 0.03, 0),
      '#3f7a74'
    );
  },
  cloth(b) {
    b.rolled([0.12, 0.02, 0.1], [0, 0, 0.02], '#e9e4d6', 0.008);
    for (const [x, z, turn] of [
      [-0.03, 0.05, 0.3],
      [0.03, 0.045, -0.35],
      [0, 0.06, 0.05],
    ] as const) {
      const fold = new THREE.PlaneGeometry(0.075, 0.13, 3, 4);
      const p = fold.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, 0.012 * Math.sin(p.getX(i) * 70 + x * 40));
      fold.computeVertexNormals();
      b.add(fold.rotateY(turn).translate(x, -0.07, z), '#dcd6c4');
      b.box([0.07, 0.012, 0.004], [x, -0.115, z], '#b1493f', turn);
    }
  },
  hammer(b) {
    rod(b, [0, 0, -0.09], [0, 0, 0.27], 0.0145, '#a9794a');
    b.rolled([0.044, 0.09, 0.044], [0, 0.012, 0.27], '#3a4046', 0.006);
    b.add(new THREE.CylinderGeometry(0.026, 0.024, 0.03, 12).translate(0, -0.046, 0.27), '#7e868c');
    b.beam([0, 0.05, 0.27], [0, 0.098, 0.27], 0.024, '#565e64');
  },
  tongs(b) {
    for (const side of [-1, 1]) {
      rod(b, [side * 0.02, side * 0.012, -0.12], [side * 0.006, 0, 0.22], 0.0068, '#2c3135', 6);
      rod(b, [side * 0.006, 0, 0.22], [-side * 0.016, side * 0.006, 0.31], 0.008, '#2c3135', 6);
    }
    rod(b, [0, -0.012, 0.22], [0, 0.012, 0.22], 0.014, '#474e53');
    b.box([0.024, 0.017, 0.16], [0, 0, 0.36], '#4a2f2a');
  },
  heat(b) {
    // The end of the bar in the tongs, white-yellow at the tip and red toward the hand.
    const colours = ['#7a1a08', '#d1390c', '#ff7a1a', '#ffb347'];
    colours.forEach((colour, i) => b.box([0.026, 0.019, 0.045], [0, 0, 0.455 + i * 0.044], colour));
  },
  books(b) {
    const covers = ['#3f6f8c', '#b5503c', '#4f7d4f', '#d0a13f', '#6a567f'];
    let y = -0.03;
    covers.forEach((colour, i) => {
      const high = 0.014 + 0.006 * (i % 3);
      const at: V3 = [-0.05 + 0.005 * (i % 2), y + high / 2, 0.03 - 0.004 * (i % 3)];
      b.box([0.236, high, 0.178], at, colour, 0.05 * ((i % 3) - 1));
      b.box(
        [0.239, high - 0.005, 0.172],
        [at[0], at[1], at[2] + 0.004],
        '#ece5d3',
        0.05 * ((i % 3) - 1)
      );
      y += high + 0.001;
    });
  },
  windlass(b) {
    // An L of iron: the grip in the hand, the arm hanging from it, the square eye below.
    rod(b, [0, 0, -0.07], [0, 0, 0.1], 0.0135, '#8a6a45');
    rod(b, [0, 0, 0.1], [0.012, -0.33, 0.12], 0.0125, '#4c5459');
    b.rolled([0.05, 0.05, 0.062], [0.012, -0.35, 0.115], '#3a4146', 0.008);
    b.box([0.024, 0.024, 0.064], [0.012, -0.35, 0.115], '#14171a');
  },
  keys(b) {
    // An iron ring in the fist and six old keys fanned out under it.
    b.add(new THREE.TorusGeometry(0.062, 0.0055, 7, 24).translate(0, -0.045, 0), '#4b5358');
    for (let i = 0; i < 6; i++) {
      const [turn, long, colour] = [
        (i - 2.5) * 0.24,
        0.125 + 0.018 * (i % 3),
        ['#6d6455', '#3d4449', '#a5803f'][i % 3],
      ];
      const [s, c] = [Math.sin(turn), Math.cos(turn)];
      const z = (i % 2) * 0.012 - 0.006;
      const on = (r: number, off = 0): V3 => [
        (0.05 + r) * s + off * c,
        -0.045 - (0.05 + r) * c + off * s,
        z,
      ];
      const bow = new THREE.TorusGeometry(0.0165, 0.0042, 6, 12);
      b.add(bow.translate(...on(0.02)), colour);
      rod(b, on(0.036), on(long), 0.0046, colour, 6);
      for (const r of [long - 0.006, long - 0.024]) rod(b, on(r), on(r, 0.024), 0.0048, colour, 5);
    }
  },
  case(b) {
    // Standing on its end by the left foot; the hand is on its pulled-out handle.
    const [x, z] = [0.36, 0.02];
    b.rolled([0.24, 0.54, 0.38], [x, 0.33, z], '#7d3f36', 0.035);
    for (const e of [-0.12, 0.12]) b.box([0.246, 0.5, 0.022], [x, 0.33, z + e], '#5f2d27');
    for (const [dx, dz] of [
      [-0.08, -0.14],
      [0.08, -0.14],
      [-0.08, 0.14],
      [0.08, 0.14],
    ])
      b.add(
        new THREE.CylinderGeometry(0.03, 0.03, 0.03, 12)
          .rotateZ(Math.PI / 2)
          .translate(x + dx, 0.03, z + dz),
        '#1d1f21'
      );
    for (const e of [-0.07, 0.07]) rod(b, [x, 0.58, z + e], [x, 0.93, z + e], 0.007, '#b7bcbe', 6);
    rod(b, [x, 0.935, z - 0.082], [x, 0.935, z + 0.082], 0.014, '#23272a');
    b.box([0.05, 0.075, 0.003], [x + 0.03, 0.42, z + 0.192], '#e9dfc4');
  },
};

export function keeperThing(kind: KeeperThing): THREE.BufferGeometry {
  const b = new PlotGeometry();
  MAKE[kind](b);
  return finish(b, kind);
}
