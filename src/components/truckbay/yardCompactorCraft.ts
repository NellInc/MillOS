/**
 * The yard's cardboard baler, modelled (art entry B10).
 *
 * It was one box in signal green with its door, ribs and feed mouth painted on.
 * This is a vertical baler in dull bottle green: ribbed sides, a chamber you can
 * see into with the last load lying in it, a hinged bale door with a wheel latch,
 * a guard gate, a hydraulic cylinder on a crosshead over the ram, and its power
 * pack and hoses on top. Beside it stand a tied bale on its pallet and flattened
 * cartons with a real thickness, in place of three brown squares on the ground.
 *
 * Frame: metres about the machine's centre on the ground, its door facing +z. The
 * body keeps the old footprint (2.7 x 2.1 m); the cylinder reaches y 3.2.
 */
import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { artOn } from '../../runtime/artSwitches';
import { addBalerPad } from './yardCompactorPad';
import { block, leaf, type Parts, pinHinge, rod, stud } from '../machines/machineDoorCraft';

const PAINT = {
  green: '#35594a',
  rib: '#2d4e41',
  shade: '#223a31',
  inside: '#1a2320',
  worn: '#7b847f',
  steel: '#a7b0b2',
  dark: '#252b2d',
  yellow: '#c99a2a',
  hose: '#1d1f20',
  box: '#b9bcb2',
  red: '#a93328',
} as const;

const BOARD = ['#b48a5a', '#a87d4e', '#bd9566', '#9d7348'] as const;

/** Opening the board goes in by, and how far the platen travels inside it. */
export const BALER = {
  mouth: { x: 0.98, y: [1.34, 2.02] },
  door: { x: [-1.06, 1.06], y: [0.22, 1.26], face: 1.03 },
  /** Centre of the platen at the ends of its stroke. */
  ram: { top: 1.94, bottom: 1.56 },
  load: 1.36,
} as const;

/** Where the platen stands: a slow press and return, then a rest, once in 16 s. */
export function balerRamHeight(seconds: number): number {
  const { top, bottom } = BALER.ram;
  const t = (((seconds % 16) + 16) % 16) / 8;
  if (t >= 1) return top;
  const press = t < 0.55 ? t / 0.55 : 1 - (t - 0.55) / 0.45;
  return THREE.MathUtils.lerp(top, bottom, press * press * (3 - 2 * press));
}

/** A small repeatable scatter: the yard looks the same on every visit. */
const scatter = (i: number, salt: number): number => {
  const n = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return n - Math.floor(n);
};

function put(g: PlotGeometry, colour: string, build: (parts: Parts) => void): void {
  const parts: Parts = [];
  build(parts);
  for (const part of parts) g.add(part, colour);
}

/**
 * A carton folded flat: two walls of board with air between them, its four flaps
 * still attached and each lying a little differently. Lies in the xz plane.
 */
export function foldedCarton(
  g: PlotGeometry,
  size: readonly [number, number],
  colour: string,
  seed: number,
  place: (part: THREE.BufferGeometry) => THREE.BufferGeometry
): void {
  const [w, d] = size;
  const flap = d * 0.24;
  const body = d - flap * 2;
  const thick = 0.007;
  for (const [layer, y] of [0, 0.017].entries()) {
    const shift = layer * 0.012;
    g.add(place(new THREE.BoxGeometry(w, thick, body).translate(shift, y + thick / 2, 0)), colour);
    for (const end of [-1, 1]) {
      const lift = layer === 1 ? 0.12 + 0.4 * scatter(seed, end + 2) : 0.03;
      const part = new THREE.BoxGeometry(w - 0.012, thick, flap - 0.006)
        .translate(0, 0, (end * flap) / 2)
        .rotateX(-end * lift)
        .translate(shift, y + thick / 2, (end * body) / 2);
      g.add(place(part), layer === 1 ? '#c39d70' : colour);
    }
  }
}

/** Layers of crushed board tied with four straps, on a pallet. */
function bale(g: PlotGeometry, cx: number, cz: number): void {
  for (const z of [-0.42, 0, 0.42]) g.box([1.0, 0.09, 0.1], [cx, 0.055, cz + z], '#7c5f3f');
  for (let i = 0; i < 5; i += 1) {
    g.box([0.14, 0.022, 1.02], [cx - 0.42 + i * 0.21, 0.111, cz], '#8f7049');
  }
  const layers = 11;
  const pitch = 0.074;
  for (let i = 0; i < layers; i += 1) {
    const w = 0.86 + scatter(i, 1) * 0.08;
    const d = 0.98 + scatter(i, 2) * 0.09;
    const slump = 1 - 0.05 * Math.abs(i / (layers - 1) - 0.5);
    g.box(
      [w * slump, pitch - 0.012, d * slump],
      [cx + (scatter(i, 3) - 0.5) * 0.05, 0.16 + i * pitch, cz + (scatter(i, 4) - 0.5) * 0.05],
      BOARD[i % BOARD.length],
      (scatter(i, 5) - 0.5) * 0.05
    );
  }
  const height = layers * pitch;
  for (const z of [-0.33, -0.11, 0.11, 0.33]) {
    g.box([0.97, 0.004, 0.016], [cx, 0.13 + height, cz + z], '#2b2f31');
    for (const side of [-1, 1]) {
      g.box([0.004, height, 0.016], [cx + side * 0.483, 0.13 + height / 2, cz + z], '#2b2f31');
    }
  }
}

export function createYardCompactorGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const { mouth, door, load } = BALER;

  put(g, PAINT.dark, (parts) => {
    for (const x of [-1.02, 1.02]) block(parts, [x, 0.06, 0], [0.2, 0.12, 2.06]);
    // Anchor feet.
    for (const x of [-1.02, 1.02])
      for (const z of [-0.9, 0.9]) block(parts, [x * 1.13, 0.012, z], [0.16, 0.024, 0.16]);
  });

  // Chamber: three plates seen from both sides, darker within.
  put(g, PAINT.green, (parts) => {
    for (const side of [-1, 1]) block(parts, [side * 1.19, 1.27, -0.02], [0.06, 2.3, 1.94]);
    block(parts, [0, 1.27, -0.96], [2.44, 2.3, 0.06]);
    block(parts, [0, 2.44, 0], [2.5, 0.08, 2.0]);
    // Corner posts at the front carry the door, the gate and the crosshead.
    for (const side of [-1, 1]) block(parts, [side * 1.14, 1.3, 0.92], [0.18, 2.36, 0.18]);
    // Header over the mouth.
    block(parts, [0, 2.24, 0.96], [2.1, 0.36, 0.08]);
  });
  put(g, PAINT.rib, (parts) => {
    // Hollow-section ribs, welded on: these were stripes of paint.
    for (const side of [-1, 1]) {
      for (const y of [0.36, 0.9, 1.44, 1.98]) {
        block(parts, [side * 1.255, y, -0.03], [0.07, 0.1, 1.74]);
      }
      for (const z of [-0.86, 0.8]) block(parts, [side * 1.25, 1.27, z], [0.06, 2.3, 0.12]);
    }
    for (const y of [0.5, 1.2, 1.9]) block(parts, [0, y, -1.015], [2.2, 0.1, 0.05]);
  });
  put(g, PAINT.inside, (parts) => {
    block(parts, [0, 1.3, -0.925], [2.3, 2.2, 0.012]);
    for (const side of [-1, 1]) block(parts, [side * 1.155, 1.3, -0.05], [0.012, 2.2, 1.76]);
    block(parts, [0, 2.394, -0.02], [2.3, 0.012, 1.86]);
    block(parts, [0, 0.16, 0], [2.3, 0.05, 1.9]);
  });
  // What was fed in last, sagging under its own weight below the platen's stroke.
  const heap = [
    [-0.42, 0.3, 1.0, 0.8, 0.16, 0.05],
    [0.45, 0.34, 0.95, 0.9, -0.22, -0.06],
    [0.02, 0.42, 1.2, 0.7, 0.42, 0.08],
    [-0.5, -0.3, 0.9, 0.8, -0.1, 0.04],
    [0.5, -0.36, 1.1, 0.8, 0.12, -0.05],
  ] as const;
  heap.forEach(([x, z, w, d, yaw, tilt], i) => {
    foldedCarton(g, [w, d], BOARD[i % BOARD.length], i, (part) =>
      part
        .rotateZ(tilt)
        .rotateY(yaw)
        .translate(x, load - 0.1 - (i % 3) * 0.05, z)
    );
  });

  // Bale door: a stiffened leaf hung on the left post, latched by a wheel on the right.
  put(g, PAINT.green, (parts) => leaf(parts, door.x, door.y, door.face, 0.06, { corner: 0.03 }));
  put(g, PAINT.rib, (parts) => {
    for (const y of [0.42, 0.74, 1.06]) {
      block(parts, [0, y, door.face + 0.028], [1.96, 0.09, 0.06]);
    }
    for (const x of [-0.93, 0.93]) block(parts, [x, 0.74, door.face + 0.02], [0.09, 0.98, 0.045]);
  });
  put(g, PAINT.inside, (parts) => {
    // Slots the bale wire is threaded through.
    for (const x of [-0.6, -0.2, 0.2, 0.6])
      for (const y of [0.58, 0.9]) block(parts, [x, y, door.face + 0.001], [0.05, 0.17, 0.008]);
  });
  put(g, PAINT.steel, (parts) => {
    for (const y of [0.4, 1.08]) {
      // The strap crosses the leaf's own stiffener.
      pinHinge(parts, [-1.09, y, door.face + 0.074], 1, {
        length: 0.26,
        radius: 0.036,
        strap: 0.26,
        face: door.face + 0.042,
      });
    }
    // Latch: hooked bar, screw, handwheel.
    block(parts, [1.05, 0.74, door.face + 0.05], [0.3, 0.12, 0.05]);
    rod(parts, [1.08, 0.74, door.face + 0.13], 0.026, 0.16, 'z', 8);
  });
  g.add(
    new THREE.TorusGeometry(0.15, 0.016, 6, 16).translate(1.08, 0.74, door.face + 0.2),
    PAINT.red
  );
  for (const turn of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
    g.add(
      new THREE.BoxGeometry(0.29, 0.022, 0.014)
        .rotateZ(turn)
        .translate(1.08, 0.74, door.face + 0.2),
      PAINT.red
    );
  }

  // Sill of the mouth: bright where board has been dragged over it, then hazard paint.
  g.box([mouth.x * 2, 0.04, 0.16], [0, 1.3, 0.96], PAINT.worn);
  for (let i = 0; i < 10; i += 1) {
    g.box(
      [0.196, 0.055, 0.01],
      [-0.882 + i * 0.196, 1.268, 1.046],
      i % 2 === 0 ? PAINT.yellow : PAINT.dark
    );
  }
  // Guard gate, slid up behind the header: its bottom rail and bars show below it.
  put(g, PAINT.yellow, (parts) => {
    block(parts, [0, 1.99, 0.9], [mouth.x * 2, 0.04, 0.035]);
    for (let i = 0; i < 9; i += 1) {
      rod(parts, [-0.86 + i * 0.215, 2.04, 0.9], 0.008, 0.1, 'y', 5, true);
    }
  });
  put(g, PAINT.steel, (parts) => {
    for (const side of [-1, 1]) block(parts, [side * 1.03, 1.7, 0.9], [0.03, 0.8, 0.05]);
    // Bolts of the sign plate on the header.
    for (const x of [-0.72, 0.72]) stud(parts, [x, 2.24, 1.012], 0.016, 0.008);
  });
  g.box([1.52, 0.2, 0.012], [0, 2.24, 1.006], PAINT.shade);

  // Crosshead and cylinder: what drives the platen.
  put(g, PAINT.rib, (parts) => {
    block(parts, [0, 2.57, 0], [2.34, 0.2, 0.3]);
    for (const x of [-0.55, 0.55]) block(parts, [x, 2.57, 0], [0.03, 0.18, 0.42]);
    block(parts, [0, 2.7, 0], [0.46, 0.06, 0.46]);
    rod(parts, [0, 2.95, 0], 0.115, 0.5, 'y', 14);
  });
  put(g, PAINT.steel, (parts) => {
    rod(parts, [0, 2.76, 0], 0.15, 0.06, 'y', 14);
    rod(parts, [0, 3.2, 0], 0.13, 0.05, 'y', 14);
    for (let i = 0; i < 4; i += 1) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      rod(parts, [Math.cos(a) * 0.185, 2.75, Math.sin(a) * 0.185], 0.018, 0.05, 'y', 6);
    }
  });

  // Power pack: tank, motor, filler cap; two hoses to the cylinder's ports.
  put(g, PAINT.shade, (parts) => {
    block(parts, [-0.72, 2.63, -0.55], [0.72, 0.3, 0.5]);
    rod(parts, [-0.72, 2.89, -0.55], 0.12, 0.4, 'x', 12);
  });
  put(g, PAINT.steel, (parts) => {
    rod(parts, [-0.47, 2.8, -0.38], 0.03, 0.05, 'y', 8);
    rod(parts, [-0.94, 2.89, -0.55], 0.127, 0.03, 'x', 12);
  });
  for (const [from, to, sway] of [
    [[-0.4, 2.82, -0.55], [-0.1, 3.13, -0.04], 0.12],
    [[-0.4, 2.76, -0.45], [-0.1, 2.83, 0.03], 0.05],
  ] as const) {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const bend = a.clone().lerp(b, 0.45);
    bend.y += sway;
    bend.x -= 0.02;
    bend.z += 0.1;
    g.add(
      new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, bend, b), 8, 0.02, 6, false),
      PAINT.hose
    );
  }

  // Control box on the right-hand post, its conduit, and the three lamps it had.
  put(g, PAINT.box, (parts) => {
    const at = parts.length;
    leaf(parts, [-0.17, 0.17], [1.24, 1.76], 0.15, 0.15, { corner: 0.025, fold: 0.01 });
    for (const part of parts.slice(at)) part.rotateY(Math.PI / 2).translate(1.23, 0, 0.72);
  });
  g.add(new THREE.CylinderGeometry(0.018, 0.018, 0.72, 6).translate(1.3, 2.1, 0.66), PAINT.steel);
  for (const [y, colour] of [
    [1.64, '#3f9a5c'],
    [1.54, '#d6a32c'],
  ] as const) {
    g.add(
      new THREE.CylinderGeometry(0.026, 0.026, 0.024, 10)
        .rotateZ(Math.PI / 2)
        .translate(1.39, y, 0.72),
      colour
    );
  }
  g.add(
    new THREE.CylinderGeometry(0.036, 0.036, 0.006, 12)
      .rotateZ(Math.PI / 2)
      .translate(1.383, 1.36, 0.72),
    PAINT.yellow
  );
  g.add(
    new THREE.CylinderGeometry(0.046, 0.03, 0.05, 12)
      .rotateZ(-Math.PI / 2)
      .translate(1.405, 1.36, 0.72),
    PAINT.red
  );

  // Beside it: the last bale, and cartons folded flat and stood against the side.
  bale(g, -2.05, 0.1);
  for (let i = 0; i < 5; i += 1) {
    const w = 0.86 + scatter(i, 7) * 0.34;
    const h = 1.0 + scatter(i, 8) * 0.35;
    foldedCarton(g, [w, h], BOARD[(i + 1) % BOARD.length], i + 11, (part) =>
      part
        .rotateX(Math.PI / 2)
        .rotateY(Math.PI / 2)
        .rotateZ(-0.16 - i * 0.012)
        .translate(1.47 + i * 0.045, h / 2 + 0.002, -0.38 + (scatter(i, 9) - 0.5) * 0.2)
    );
  }
  // Two that missed, lying on the ground by the door.
  foldedCarton(g, [0.62, 0.82], BOARD[0], 21, (part) =>
    part.rotateY(0.5).translate(0.62, 0.03, 1.62)
  );
  foldedCarton(g, [0.5, 0.7], BOARD[2], 22, (part) =>
    part.rotateX(0.05).rotateY(-0.7).translate(0.34, 0.068, 1.78)
  );
  if (artOn('finPaving')) addBalerPad(g, foldedCarton);
  const body = g.finish({ keepIndices: true });
  body.name = 'yard-baler';
  return body;
}

/** The platen, its stiffeners and the bright rod that follows it out of the cylinder. */
export function createBalerRamGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  g.box([2.22, 0.07, 1.74], [0, -0.1, 0], PAINT.worn);
  for (const z of [-0.6, 0, 0.6]) g.box([2.14, 0.12, 0.08], [0, 0, z], PAINT.shade);
  for (const x of [-0.8, 0.8]) g.box([0.08, 0.12, 1.6], [x, 0, 0], PAINT.shade);
  g.add(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 12).translate(0, 0.08, 0), PAINT.dark);
  g.add(new THREE.CylinderGeometry(0.065, 0.065, 1.05, 12).translate(0, 0.6, 0), '#c9d0d2');
  const ram = g.finish({ keepIndices: true });
  ram.name = 'yard-baler-ram';
  return ram;
}
