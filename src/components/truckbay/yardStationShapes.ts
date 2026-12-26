/**
 * Three stations of the back yard drawn again (art entry D18): the drivers' keypad
 * on a steel post with its cable, the tyre check on steel chequer plate, and the
 * diesel shelter's deep roof edge with lamps under it.
 *
 * Shapes only, in the frames of the models they follow (`YardAccessNode`,
 * `TireInspectionArea`, `FuelIsland`); `YardStations.tsx` draws them.
 */
import * as THREE from 'three';
import { MILL_LIVERY } from '../../constants/millLivery';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { MILL_SIGN_GLYPHS } from './millSignGlyphs';
import { wheatBadge } from './millSigns';
import { lettering } from './truckWashBody';

const { green, greenDeep, cream, gold, ink } = MILL_LIVERY;
/** Hot-dip zinc, weathered. */
const ZINC = '#8d9899';
const ZINC_DARK = '#5f6a6c';
const RUBBER = '#1b2022';
const YELLOW = '#e2ae22';
const RED = '#b5302a';
const PAD = '#8e8b82';

type P3 = readonly [number, number, number];

function tube(g: PlotGeometry, points: readonly P3[], radius: number, colour: string, steps = 20) {
  const curve = new THREE.CatmullRomCurve3(
    points.map((p) => new THREE.Vector3(...p)),
    false,
    'centripetal'
  );
  g.add(new THREE.TubeGeometry(curve, steps, radius, 7), colour);
}
/** A plate on the ground with a bolt near each corner. */
function footPlate(g: PlotGeometry, x: number, z: number, y: number, size: number, colour: string) {
  g.box([size, 0.024, size], [x, y + 0.004, z], colour);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      g.add(
        new THREE.CylinderGeometry(0.016, 0.016, 0.03, 6).translate(
          x + sx * size * 0.36,
          y + 0.026,
          z + sz * size * 0.36
        ),
        ZINC_DARK
      );
}
const words = (
  g: PlotGeometry,
  text: string,
  height: number,
  at: P3,
  colour: string,
  tilt = 0,
  weight = 34
) => {
  for (const letter of lettering(text, height, 0, 110, weight, MILL_SIGN_GLYPHS))
    g.add(letter.rotateX(tilt).translate(...at), colour);
};

/** The face is raked back so that a driver reads it from his cab and a walker from his feet. */
const KEY_FACE = { y: 1.4, z: 0.15, rake: -0.16 } as const;

export function keypadGeometry(): { body: THREE.BufferGeometry; lit: THREE.BufferGeometry } {
  const g = new PlotGeometry();
  const lit = new PlotGeometry();
  // A cast pad in the ground, a plate bolted to it, and a square steel post.
  g.rolled([0.52, 0.14, 0.52], [0, 0.05, 0], PAD, 0.03);
  footPlate(g, 0, 0, 0.12, 0.27, ZINC);
  g.box([0.1, 1.06, 0.1], [0, 0.66, 0], ZINC);
  for (const [x, z, sx, sz] of [
    [0.085, 0, 0.07, 0.012],
    [-0.085, 0, 0.07, 0.012],
    [0, -0.085, 0.012, 0.07],
    [0, 0.085, 0.012, 0.07],
  ] as const)
    g.box([sx, 0.13, sz], [x, 0.2, z], ZINC);
  g.box([0.108, 0.05, 0.108], [0, 1.02, 0], gold);
  g.box([0.26, 0.05, 0.2], [0, 1.15, 0], ZINC_DARK);

  // The cabinet, leaning back a little, under a hood.
  const box = new PlotGeometry();
  box.rolled([0.5, 0.64, 0.2], [0, 0, -0.1], green, 0.03);
  box.rolled([0.43, 0.56, 0.02], [0, -0.005, 0.004], cream, 0.008);
  // Screen in its frame, over the keys.
  box.box([0.35, 0.15, 0.016], [0, 0.175, 0.014], ink);
  box.box([0.31, 0.11, 0.008], [0, 0.175, 0.022], '#0c1f1c');
  box.box([0.2, 0.25, 0.016], [-0.075, -0.045, 0.014], ink);
  for (let row = 0; row < 4; row += 1)
    for (let col = 0; col < 3; col += 1)
      box.rolled(
        [0.048, 0.044, 0.018],
        [-0.075 + (col - 1) * 0.059, 0.043 - row * 0.058, 0.028],
        row === 3 && col !== 1 ? (col ? green : RED) : '#d8d3c2',
        0.006
      );
  // Card slot, call button and speaker.
  box.box([0.085, 0.09, 0.022], [0.125, 0.025, 0.014], ink);
  box.box([0.062, 0.008, 0.008], [0.125, 0.036, 0.026], gold);
  box.add(
    new THREE.CylinderGeometry(0.034, 0.038, 0.016, 18)
      .rotateX(Math.PI / 2)
      .translate(0.125, -0.075, 0.02),
    ink
  );
  box.add(
    new THREE.CylinderGeometry(0.023, 0.025, 0.02, 18)
      .rotateX(Math.PI / 2)
      .translate(0.125, -0.075, 0.032),
    gold
  );
  for (let i = 0; i < 4; i += 1)
    box.box([0.08, 0.007, 0.004], [0.125, -0.136 - i * 0.016, 0.0145], ink);
  words(box, 'DRIVERS', 0.036, [0, -0.225, 0.0165], greenDeep);
  // The hood keeps rain and sun off the screen.
  box.add(
    new THREE.BoxGeometry(0.58, 0.022, 0.4).rotateX(0.14).translate(0, 0.35, -0.02),
    greenDeep
  );
  for (const x of [-1, 1])
    box.add(
      new THREE.ExtrudeGeometry(
        new THREE.Shape([
          new THREE.Vector2(0.21, 0.34),
          new THREE.Vector2(0.21, -0.26),
          new THREE.Vector2(-0.01, -0.26),
          new THREE.Vector2(-0.05, 0.08),
          new THREE.Vector2(-0.16, 0.315),
        ]),
        { depth: 0.016, bevelEnabled: false }
      )
        .rotateY(Math.PI / 2)
        .translate(x > 0 ? 0.25 : -0.266, 0, 0),
      greenDeep
    );
  const face = new THREE.Matrix4()
    .makeTranslation(0, KEY_FACE.y, KEY_FACE.z)
    .multiply(new THREE.Matrix4().makeRotationX(KEY_FACE.rake));
  g.parts.push(...box.parts.map((part) => part.applyMatrix4(face)));

  const glow = new PlotGeometry();
  words(glow, 'WELCOME', 0.036, [0, 0.196, 0.0285], '#a8f0bd');
  words(glow, 'ENTER BOOKING NO', 0.0185, [0, 0.146, 0.0285], '#7fd79b');
  lit.parts.push(...glow.parts.map((part) => part.applyMatrix4(face)));

  // The cable: out of the cabinet's back, clipped down the post, into the ground in a conduit.
  tube(
    g,
    [
      [0.13, 1.2, -0.04],
      [0.13, 1.09, -0.06],
      [0.075, 1.0, -0.035],
      [0.068, 0.86, 0],
      [0.068, 0.5, 0],
    ],
    0.012,
    RUBBER
  );
  for (const y of [0.88, 0.7]) g.box([0.034, 0.02, 0.045], [0.067, y, 0], ZINC_DARK);
  g.add(new THREE.CylinderGeometry(0.02, 0.02, 0.42, 10).translate(0.074, 0.33, 0), ZINC_DARK);
  g.add(new THREE.CylinderGeometry(0.026, 0.026, 0.035, 10).translate(0.074, 0.54, 0), RUBBER);
  const made = { body: g.finish({ keepIndices: true }), lit: lit.finish({ keepIndices: true }) };
  made.body.name = 'yard-keypad';
  made.lit.name = 'yard-keypad-screen';
  return made;
}
/** The lamp under the keypad's hood. */
export const KEYPAD_LAMP = { at: [0, 1.68, 0.2], size: [0.4, 0.014, 0.05] } as const;

export const TYRE_DECK = { width: 4, length: 8, top: 0.1, ramp: 0.62 } as const;
/** Metres of plate that one tile of the chequer covers. */
const CHEQUER = 0.24;

/** The deck: steel plates of chequer, welded down in two rows with a ramp at each end. */
export function tyreDeckGeometry(): THREE.BufferGeometry {
  const { width, length, top, ramp } = TYRE_DECK;
  const g = new PlotGeometry();
  const plate = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number) => {
    const w = x1 - x0;
    const run = Math.hypot(z1 - z0, y1 - y0);
    const part = new THREE.BoxGeometry(w, 0.02, run);
    const at = part.getAttribute('position');
    const uv = part.getAttribute('uv');
    for (let i = 0; i < at.count; i += 1)
      uv.setXY(i, (at.getX(i) + x0) / CHEQUER, (at.getZ(i) + z0) / CHEQUER);
    g.add(
      part
        .rotateX(-Math.atan2(y1 - y0, z1 - z0))
        .translate((x0 + x1) / 2, (y0 + y1) / 2 - 0.01, (z0 + z1) / 2),
      '#ffffff'
    );
  };
  const half = length / 2;
  const flat = half - ramp;
  const gap = 0.014;
  for (const [x0, x1] of [
    [-width / 2, -gap],
    [gap, width / 2],
  ]) {
    plate(x0, x1, -half, -flat - gap, 0.016, top);
    plate(x0, x1, flat + gap, half, top, 0.016);
    const rows = 4;
    for (let i = 0; i < rows; i += 1) {
      const z = -flat + (i * 2 * flat) / rows;
      plate(x0, x1, z + (i ? gap : 0), z + (2 * flat) / rows - (i < rows - 1 ? gap : 0), top, top);
    }
  }
  const deck = g.finish({ keepIndices: true });
  deck.name = 'yard-tyre-deck';
  return deck;
}

export const CHEQUER_SIZE = 128;
/** Raised lozenges set crosswise, two to a tile each way: brightness in colour, height in alpha. */
export function chequerPicture(): Uint8Array {
  const n = CHEQUER_SIZE;
  const data = new Uint8Array(n * n * 4);
  const bars = [
    [0.25, 0.25, 1],
    [0.75, 0.75, 1],
    [0.75, 0.25, -1],
    [0.25, 0.75, -1],
  ] as const;
  for (let j = 0; j < n; j += 1)
    for (let i = 0; i < n; i += 1) {
      let high = 0;
      for (const [x, y, lean] of bars) {
        let dx = (i + 0.5) / n - x;
        let dy = (j + 0.5) / n - y;
        dx -= Math.round(dx);
        dy -= Math.round(dy);
        const along = (dx + dy * lean) * Math.SQRT1_2;
        const across = (dx - dy * lean) * Math.SQRT1_2;
        const edge = 0.055 * (1 - (along / 0.21) ** 2) - Math.abs(across);
        if (Math.abs(along) < 0.21) high = Math.max(high, Math.min(1, edge / 0.02));
      }
      const at = (j * n + i) * 4;
      // Boots polish the lozenges; grime lies between them.
      const tone = Math.round(150 + 105 * Math.max(0, high));
      data[at] = tone;
      data[at + 1] = tone;
      data[at + 2] = tone;
      data[at + 3] = Math.round(255 * Math.max(0, high));
    }
  return data;
}

/** Everything round the deck: its frame, the rails, the tyre pump. The sign stands at `TYRE_SIGN_AT`. */
export const TYRE_SIGN_AT = [3, 1.95, 0] as const;
export function tyreStationGeometry(): THREE.BufferGeometry {
  const { width, length, top, ramp } = TYRE_DECK;
  const g = new PlotGeometry();
  const half = length / 2;
  const flat = half - ramp;
  // Frame channels, and yellow angle along both sides so that a wheel is seen to be on.
  for (const s of [-1, 1]) {
    g.box([0.05, top - 0.01, 2 * flat], [s * (width / 2 + 0.026), top / 2 - 0.004, 0], ZINC_DARK);
    g.box([0.07, 0.035, 2 * flat], [s * (width / 2 + 0.036), top + 0.012, 0], YELLOW);
  }
  g.box([width - 0.06, 0.05, 2 * flat], [0, 0.03, 0], RUBBER);
  // Rails: posts, a hand rail that turns down at both ends, and a knee rail.
  for (const s of [-1, 1]) {
    const x = s * 2.2;
    tube(
      g,
      [
        [x, 0.02, -3.5],
        [x, 0.84, -3.5],
        [x, 0.97, -3.45],
        [x, 1.02, -3.3],
        [x, 1.02, 0],
        [x, 1.02, 3.3],
        [x, 0.97, 3.45],
        [x, 0.84, 3.5],
        [x, 0.02, 3.5],
      ],
      0.032,
      YELLOW,
      46
    );
    g.add(
      new THREE.CylinderGeometry(0.022, 0.022, 7, 7).rotateX(Math.PI / 2).translate(x, 0.55, 0),
      YELLOW
    );
    for (const z of [-3.5, -1.17, 1.17, 3.5]) {
      if (Math.abs(z) < 3)
        g.add(new THREE.CylinderGeometry(0.03, 0.03, 1, 8).translate(x, 0.52, z), YELLOW);
      footPlate(g, x, z, 0, 0.17, ZINC);
    }
  }
  // The sign's post.
  footPlate(g, TYRE_SIGN_AT[0], 0, 0, 0.24, ZINC);
  g.add(new THREE.CylinderGeometry(0.045, 0.05, 2.5, 12).translate(3, 1.25, -0.09), greenDeep);
  g.add(new THREE.SphereGeometry(0.07, 12, 8).translate(3, 2.54, -0.09), gold);
  for (const y of [1.72, 2.18]) g.box([0.13, 0.04, 0.05], [3, y, -0.055], ZINC_DARK);

  // The tyre pump: a red cabinet with a dial, a coin-less lever and its hose on a hook.
  const px = -3;
  g.rolled([0.72, 0.1, 0.56], [px, 0.04, 0], PAD, 0.02);
  g.rolled([0.52, 1.18, 0.38], [px, 0.68, 0], RED, 0.05);
  g.rolled([0.58, 0.07, 0.44], [px, 1.29, 0], greenDeep, 0.025);
  g.box([0.36, 0.2, 0.012], [px, 0.42, 0.193], cream);
  words(g, 'AIR', 0.11, [px, 0.42, 0.202], RED);
  g.add(
    new THREE.CylinderGeometry(0.15, 0.16, 0.05, 24).rotateX(Math.PI / 2).translate(px, 0.95, 0.2),
    ZINC_DARK
  );
  g.add(new THREE.CircleGeometry(0.128, 24).translate(px, 0.95, 0.229), '#f3eedd');
  for (let i = 0; i <= 8; i += 1) {
    const a = Math.PI * (1.25 - (i / 8) * 1.5);
    g.add(
      new THREE.PlaneGeometry(0.007, i % 2 ? 0.018 : 0.03)
        .rotateZ(a - Math.PI / 2)
        .translate(px + Math.cos(a) * 0.105, 0.95 + Math.sin(a) * 0.105, 0.231),
      i > 6 ? RED : ink
    );
  }
  g.add(
    new THREE.PlaneGeometry(0.01, 0.1)
      .translate(0, 0.04, 0)
      .rotateZ(0.7)
      .translate(px, 0.95, 0.233),
    RED
  );
  // Four turns of hose on a hook at the side, and its end hung up.
  g.box([0.12, 0.05, 0.08], [px + 0.31, 1.04, 0], ZINC_DARK);
  for (let i = 0; i < 4; i += 1)
    g.add(
      new THREE.TorusGeometry(0.19 + i * 0.006, 0.016, 6, 22)
        .scale(1, 1.25, 1)
        .rotateY(Math.PI / 2)
        .translate(px + 0.285 + i * 0.03, 0.83, 0),
      RUBBER
    );
  tube(
    g,
    [
      [px + 0.36, 0.62, 0.05],
      [px + 0.38, 0.45, 0.16],
      [px + 0.34, 0.62, 0.23],
      [px + 0.3, 0.8, 0.22],
    ],
    0.014,
    RUBBER
  );
  g.box([0.03, 0.12, 0.03], [px + 0.295, 0.86, 0.215], gold);
  const made = g.finish({ keepIndices: true });
  made.name = 'yard-tyre-station';
  return made;
}

/** The shelter's roof: the old slab is 6 by 10 m and 0.2 m thick about y 4.5. */
export const SHELTER = { x: 6, z: 10, low: 4.2, high: 4.9, board: 0.07 } as const;
export const SHELTER_LAMPS: readonly P3[] = [-3.3, 0, 3.3].flatMap((z) =>
  [-1.55, 1.55].map((x) => [x, 4.345, z] as const)
);
export const SHELTER_LAMP_SIZE = [0.34, 0.03, 1.5] as const;

/** A deep moulded edge round the roof, a gutter lip on it, and the lamp trays under it. */
export function dieselShelterGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const { x, z, low, high, board } = SHELTER;
  const middle = (low + high) / 2;
  const tall = high - low;
  const ring = (y: number, height: number, out: number, thick: number, colour: string) => {
    for (const s of [-1, 1]) {
      g.box([thick, height, z + 2 * out], [s * (x / 2 + out - thick / 2), y, 0], colour);
      g.box([x + 2 * (out - thick), height, thick], [0, y, s * (z / 2 + out - thick / 2)], colour);
    }
  };
  ring(middle, tall, 0.12, board, greenDeep);
  ring(high + 0.02, 0.07, 0.19, 0.16, cream);
  ring(low + 0.02, 0.064, 0.15, 0.12, cream);
  ring(low + 0.105, 0.022, 0.134, 0.03, gold);
  ring(high - 0.07, 0.022, 0.134, 0.03, gold);
  // Inside the old roof slab, for the sun: that model casts no shadow, and the edge alone cast a frame.
  g.box([x - 0.06, 0.1, z - 0.06], [0, 4.5, 0], greenDeep);
  // The mill's badge in the middle of each side.
  for (const [turn, out] of [
    [0, z / 2 + 0.12],
    [Math.PI / 2, x / 2 + 0.12],
    [Math.PI, z / 2 + 0.12],
    [-Math.PI / 2, x / 2 + 0.12],
  ] as const)
    wheatBadge(
      g,
      0.25,
      new THREE.Matrix4()
        .makeRotationY(turn)
        .multiply(new THREE.Matrix4().makeTranslation(0, middle, out + 0.012)),
      0.03
    );
  // Green sleeves on the four corner posts, a gilt collar at the top and a plinth at the foot.
  for (const px of [-2.5, 2.5])
    for (const pz of [-4, 4]) {
      g.add(
        new THREE.CylinderGeometry(0.125, 0.125, 4.1, 14, 1, true).translate(px, 2.2, pz),
        greenDeep
      );
      g.add(new THREE.CylinderGeometry(0.15, 0.15, 0.05, 14).translate(px, 3.98, pz), gold);
      g.add(new THREE.CylinderGeometry(0.15, 0.19, 0.24, 14).translate(px, 0.12, pz), greenDeep);
    }
  for (const [lx, ly, lz] of SHELTER_LAMPS) {
    g.box(
      [SHELTER_LAMP_SIZE[0] + 0.1, 0.07, SHELTER_LAMP_SIZE[2] + 0.1],
      [lx, ly + 0.045, lz],
      cream
    );
  }
  const made = g.finish({ keepIndices: true });
  made.name = 'yard-diesel-shelter';
  return made;
}
