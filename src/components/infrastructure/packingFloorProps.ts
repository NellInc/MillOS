/**
 * What stands on the packing floor, made so that a stranger can name it
 * (`finFloor`, part 8): the fire point by the pad's corner, and the two benches
 * of empty sacks between the packers. They join the packing pad's own mesh, so
 * none of them is a draw of its own.
 */
import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';
import {
  bar,
  bentBar,
  lathe,
  openBox,
  place,
  rolled,
  turned,
  type V3,
} from '../facilities/roomCraft';

const RED = '#b3251f';
const DARK = '#2d3740';
const BLACK = '#1b1e20';
const STEEL = '#9eaab0';
const BRASS = '#b08a3e';
const CREAM = '#ece3cb';
const WHITE = '#f4f2ec';
const INK = '#4c4a45';
const STRING = '#a98a58';

/** Where the packing floor's fire point stands: on the pad, behind the crash hoop at its west corner. */
export const PACKING_FIRE_POINT = { x: -12.3, y: 0.16, z: -8.25, half: 0.17 } as const;

type Put = (geometry: THREE.BufferGeometry, colour: string) => void;
const standing =
  (plot: PlotGeometry, [x, y, z]: V3, yaw = 0): Put =>
  (geometry, colour) =>
    plot.add(geometry.rotateY(yaw).translate(x, y, z), colour);

/** A strip of a cylinder's side, facing +z: a label stuck round a bottle. */
const wrapped = (radius: number, height: number, half: number, at: V3) =>
  new THREE.CylinderGeometry(radius, radius, height, 8, 1, true, -half, 2 * half).translate(...at);

/** Sheet steel bent along `[z, y]` points, `wide` across x: a lever. Its ends are round enough at 9 mm. */
function bentSheet(points: readonly (readonly [number, number])[], wide: number, thick: number) {
  const edge = (side: number) =>
    points.map(([z, y], i) => {
      const [z0, y0] = points[Math.max(0, i - 1)];
      const [z1, y1] = points[Math.min(points.length - 1, i + 1)];
      const long = Math.hypot(z1 - z0, y1 - y0);
      const off = (side * thick) / 2 / long;
      return new THREE.Vector2(z - (y1 - y0) * off, y + (z1 - z0) * off);
    });
  return new THREE.ExtrudeGeometry(new THREE.Shape([...edge(-1), ...edge(1).reverse()]), {
    depth: wide,
    bevelEnabled: false,
  })
    .rotateY(-Math.PI / 2)
    .translate(wide / 2, 0, 0);
}

/**
 * The extinguisher's head (`endFloor`), its neck at `[0, 0.975, z]`: one cast valve. The lower
 * handle grows out of it, the upper lever turns on a pin at its back, and the safety pin with
 * its ring goes through both.
 */
function valveHead(put: Put, z: number) {
  put(turned([0, 0.972, z], 0.03, 0.03, 0.016, 12), BRASS);
  put(turned([0, 0.988, z], 0.021, 0.021, 0.014, 10), BRASS);
  put(rolled([0.034, 0.05, 0.062], [0, 1.026, z + 0.002], 0.006), DARK);
  // Handle and lever, as the hand that lifts it and squeezes would find them.
  const lower: [number, number][] = [
    [0.02, 1.031],
    [0.06, 1.033],
    [0.125, 1.024],
    [0.158, 1.012],
    [0.166, 1.0],
  ];
  const upper: [number, number][] = [
    [-0.03, 1.05],
    [-0.012, 1.066],
    [0.045, 1.078],
    [0.12, 1.104],
    [0.156, 1.112],
    [0.17, 1.106],
  ];
  const ahead = ([a, y]: [number, number]): [number, number] => [a + z, y];
  put(bentSheet(lower.map(ahead), 0.026, 0.008), BLACK);
  put(bentSheet(upper.map(ahead), 0.028, 0.008), BLACK);
  // Two cheeks carry the lever's pin; the safety pin sits ahead of it.
  for (const side of [-1, 1])
    put(rolled([0.005, 0.05, 0.05], [side * 0.0185, 1.05, z - 0.004], 0.002), DARK);
  put(bar([-0.026, 1.062, z - 0.018], [0.026, 1.062, z - 0.018], 0.0055, 8), STEEL);
  put(bar([-0.03, 1.052, z + 0.028], [0.032, 1.052, z + 0.028], 0.003, 6), STEEL);
  put(new THREE.TorusGeometry(0.0145, 0.0022, 5, 14).translate(0.044, 1.044, z + 0.028), STEEL);
  put(rolled([0.004, 0.024, 0.013], [0.031, 1.034, z + 0.034], 0.001), '#c9a53a');
  // The gauge looks out to the front, under the handle.
  put(bar([0, 1.008, z + 0.03], [0, 1.008, z + 0.047], 0.0165, 14), BRASS);
  put(bar([0, 1.008, z + 0.047], [0, 1.008, z + 0.0485], 0.0135, 14), WHITE);
  put(rolled([0.014, 0.005, 0.002], [0, 1.015, z + 0.0492], 0.0005), '#3f8a4c');
  put(rolled([0.002, 0.012, 0.002], [0.002, 1.008, z + 0.0496], 0.0005), INK);
}

/** The bottle's label (`endFloor`): a printed band nearly all the way round. */
function bottleLabel(put: Put, z: number) {
  const print = (colour: string, y: number, height: number, half: number, turn = 0, out = 0) =>
    put(
      new THREE.CylinderGeometry(
        0.0812 + out,
        0.0812 + out,
        height,
        Math.max(2, Math.ceil(half * 8)),
        1,
        true,
        turn - half,
        2 * half
      ).translate(0, y, z),
      colour
    );
  print(CREAM, 0.735, 0.24, 2.5);
  print('#9b8655', 0.832, 0.036, 2.5, 0, 0.0014);
  print(INK, 0.796, 0.016, 0.62, 0, 0.0014);
  for (const [i, half] of [0.72, 0.66, 0.74, 0.5].entries())
    print(INK, 0.774 - i * 0.0135, 0.005, half, 0, 0.0014);
  // Three pictures of what it may be used on, and small print round the sides.
  for (const turn of [-0.46, 0, 0.46]) {
    print(INK, 0.684, 0.032, 0.18, turn, 0.0014);
    print(CREAM, 0.684, 0.017, 0.09, turn, 0.0024);
  }
  for (const side of [-1, 1])
    for (let i = 0; i < 7; i++)
      print(INK, 0.8 - i * 0.019, 0.004, 0.42 + 0.05 * (i % 3), side * 1.65, 0.0014);
}

/**
 * A six-litre extinguisher hung on a post under its sign, facing +z. The bottle
 * has a round shoulder, a valve with two levers and a gauge, a hose that comes
 * down its side, and a cream label.
 */
export function addFirePoint(plot: PlotGeometry, at: V3, yaw = 0) {
  const put = standing(plot, at, yaw);
  // The floor's dark round a foot lies 3 cm up (`FLOOR_LAYERS.wornSecondary`): a thinner plate
  // went under it and was one black square. ART endFloor: 0.018 goes when endFloor is on for good
  const plate = artOn('endFloor') ? 0.038 : 0.018;
  put(rolled([0.34, plate, 0.34], [0, plate / 2, 0], 0.005), DARK);
  for (const x of [-0.13, 0.13])
    for (const z of [-0.13, 0.13]) put(turned([x, plate, z], 0.012, 0.012, 0.012, 6), STEEL);
  put(bar([0, 0.018, -0.05], [0, 2.06, -0.05], 0.024, 10), RED);
  // The sign: a white bottle, its hose and a flame on red.
  put(rolled([0.3, 0.42, 0.012], [0, 1.82, -0.02], 0.004), WHITE);
  put(rolled([0.28, 0.4, 0.012], [0, 1.82, -0.015], 0.004), RED);
  const face = -0.007;
  put(rolled([0.066, 0.17, 0.008], [-0.03, 1.79, face], 0.003), WHITE);
  put(rolled([0.03, 0.03, 0.008], [-0.03, 1.893, face], 0.003), WHITE);
  put(rolled([0.085, 0.014, 0.008], [-0.012, 1.917, face], 0.003), WHITE);
  put(bar([0.03, 1.915, face], [0.055, 1.8, face], 0.0065, 6), WHITE);
  const flame = new THREE.Shape();
  flame.moveTo(0.085, 1.7);
  flame.quadraticCurveTo(0.035, 1.735, 0.078, 1.81);
  flame.quadraticCurveTo(0.088, 1.785, 0.098, 1.775);
  flame.quadraticCurveTo(0.128, 1.73, 0.085, 1.7);
  const flameSolid = new THREE.ExtrudeGeometry(flame, {
    depth: 0.004,
    bevelEnabled: false,
    curveSegments: 4,
  });
  put(flameSolid.translate(0, 0, face), WHITE);

  // The bottle, its foot 0.46 m up so that the levers are at 1.05 m.
  const z = 0.07;
  put(
    lathe(
      [0, 0.46, z],
      [
        [0, 0.012],
        [0.066, 0],
        [0.078, 0.012],
        [0.08, 0.03],
        [0.08, 0.4],
        [0.077, 0.43],
        [0.066, 0.46],
        [0.045, 0.482],
        [0.026, 0.492],
        [0.024, 0.52],
      ],
      18
    ),
    RED
  );
  put(turned([0, 0.455, z], 0.0825, 0.0825, 0.03, 18), BLACK);
  if (artOn('endFloor')) {
    bottleLabel(put, z);
    valveHead(put, z);
  } else {
    // ART endFloor: goes when endFloor is on for good, with `wrapped`
    put(wrapped(0.0812, 0.2, 0.95, [0, 0.72, z]), CREAM);
    put(wrapped(0.0818, 0.034, 0.95, [0, 0.79, z]), '#9b8655');
    for (const [i, half] of [0.6, 0.72, 0.5, 0.66].entries())
      put(wrapped(0.0818, 0.008, half, [0, 0.755 - i * 0.026, z]), INK);
    // Valve, levers, gauge.
    put(turned([0, 0.975, z], 0.023, 0.02, 0.05, 10), BRASS);
    put(place(rolled([0.02, 0.012, 0.15], [0, 0, 0], 0.004), [0, 1.03, z + 0.035], 0, -0.1), BLACK);
    put(
      place(rolled([0.022, 0.012, 0.17], [0, 0, 0], 0.004), [0, 1.066, z + 0.03], 0, -0.3),
      BLACK
    );
    put(bar([0.02, 1.0, z], [0.047, 1.0, z], 0.017, 10), BRASS);
    put(bar([0.047, 1.0, z], [0.05, 1.0, z], 0.014, 10), WHITE);
  }
  // The hose, out of the valve and down the side to a clip near the foot.
  put(
    bentBar(
      [
        [-0.018, 0.995, z],
        [-0.075, 1.0, z + 0.01],
        [-0.112, 0.93, z + 0.02],
        [-0.108, 0.75, z + 0.02],
        [-0.1, 0.6, z + 0.02],
      ],
      0.0085,
      14,
      7
    ),
    BLACK
  );
  put(turned([-0.1, 0.52, z + 0.02], 0.014, 0.01, 0.085, 8), BLACK);
  put(rolled([0.045, 0.016, 0.02], [-0.082, 0.6, z + 0.02], 0.004), STEEL);
  // The hook it hangs on and the strap round its waist.
  put(rolled([0.05, 0.1, 0.02], [0, 0.95, -0.02], 0.004), STEEL);
  put(rolled([0.03, 0.014, 0.08], [0, 0.985, 0.015], 0.004), STEEL);
  put(turned([0, 0.6, z], 0.0815, 0.0815, 0.018, 18, true), STEEL);
}

const steady = (a: number, b: number) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s) - 0.5;
};

/**
 * A bundle of flat empty sacks tied with string: five or so lifts of paper whose
 * edges don't quite meet, the top one with the mill's band across it.
 */
function bundle(
  put: Put,
  [x, y, z]: V3,
  height: number,
  seed: number,
  paper: string,
  band: string
) {
  const lifts = Math.max(2, Math.round(height / 0.021));
  const thick = height / lifts;
  const shades = [paper, '#d9ceb4', '#efe6d1'];
  for (let i = 0; i < lifts; i++) {
    const top = i === lifts - 1;
    const size: V3 = [0.405, thick * 0.94, 0.6];
    put(
      place(
        // Only the top one shows its edge.
        top ? rolled(size, [0, 0, 0], thick * 0.3) : openBox(size, [0, 0, 0], [0, 1, 2, 4, 5]),
        [
          x + (top ? 0 : steady(seed, i) * 0.022),
          y + (i + 0.5) * thick,
          z + (top ? 0 : steady(i, seed) * 0.026),
        ],
        top ? 0 : steady(seed + i, 3) * 0.05
      ),
      shades[(i + seed) % 3]
    );
  }
  put(rolled([0.407, 0.004, 0.15], [x, y + height - 0.0005, z + 0.09], 0.001), band);
  // One turn of string each way, sunk a little in the paper, and its knot.
  const r = 0.0035;
  const [hx, hz] = [0.206, 0.304];
  const up = y + height + r * 0.6;
  put(bar([x - hx, up, z - 0.06], [x + hx, up, z - 0.06], r, 3), STRING);
  put(bar([x + 0.02, up, z - hz], [x + 0.02, up, z + hz], r, 3), STRING);
  for (const s of [-1, 1]) {
    put(bar([x + s * hx, y, z - 0.06], [x + s * hx, up, z - 0.06], r, 3), STRING);
    put(bar([x + 0.02, y, z + s * hz], [x + 0.02, up, z + s * hz], r, 3), STRING);
  }
  put(rolled([0.022, 0.01, 0.016], [x + 0.02, up + 0.002, z - 0.06], 0.004), STRING);
}

/**
 * A bench of empty sacks between two packers, its front towards +z; `at` is on
 * the pad under its middle. The tidy one has two full piles, whose tops are where
 * the hands of whoever works there reach (`EMPTY_PILES`); the other is half used,
 * with a clipboard and a mug on it.
 */
export function addSackBench(
  plot: PlotGeometry,
  at: V3,
  { tidy, paper, band }: { tidy: boolean; paper: string; band: string }
) {
  const put = standing(plot, at);
  for (const x of [-0.46, 0.46])
    for (const z of [-0.34, 0.34]) {
      put(rolled([0.045, 0.92, 0.045], [x, 0.47, z], 0.004), DARK);
      put(turned([x, 0, z], 0.034, 0.026, 0.014, 10), BLACK);
    }
  for (const z of [-0.34, 0.34]) put(rolled([0.9, 0.045, 0.03], [0, 0.9, z], 0.004), DARK);
  for (const x of [-0.46, 0.46]) put(rolled([0.03, 0.045, 0.66], [x, 0.9, 0], 0.004), DARK);
  put(rolled([0.94, 0.02, 0.7], [0, 0.23, 0], 0.004), STEEL);
  put(rolled([1.04, 0.035, 0.8], [0, 0.9575, 0], 0.008), STEEL);
  const top = 0.975;

  // A shelf at the back for the cones of sewing thread, standing on their pegs.
  for (const x of [-0.46, 0.46]) put(bar([x, top, -0.34], [x, top + 0.52, -0.34], 0.014, 8), DARK);
  put(rolled([0.98, 0.016, 0.13], [0, top + 0.5, -0.34], 0.004), STEEL);
  put(rolled([0.98, 0.03, 0.01], [0, top + 0.515, -0.275], 0.003), STEEL);
  const shelf = top + 0.508;
  for (const [i, x] of (tidy ? [-0.34, -0.17, 0, 0.17] : [-0.3, 0.12]).entries()) {
    put(bar([x, shelf, -0.345], [x, shelf + 0.2, -0.345], 0.005, 6), STEEL);
    put(turned([x, shelf, -0.345], 0.048, 0.022, 0.165, 14), i === 1 ? '#c9b48a' : WHITE);
    put(turned([x, shelf + 0.165, -0.345], 0.016, 0.014, 0.012, 10), '#8a6a45');
  }

  if (tidy) {
    for (const [side, x] of [-0.24, 0.24].entries())
      for (let i = 0; i < 3; i++)
        bundle(put, [x, top + i * 0.112, 0], 0.112, side * 3 + i, paper, band);
    bundle(put, [-0.22, 0.24, 0], 0.12, 7, paper, band);
    bundle(put, [0.23, 0.24, 0], 0.12, 9, paper, band);
  } else {
    bundle(put, [-0.25, top, -0.02], 0.112, 11, paper, band);
    bundle(put, [-0.245, top + 0.112, -0.02], 0.112, 12, paper, band);
    // An opened bundle, its last sheets pushed askew, the string beside it.
    for (let i = 0; i < 3; i++)
      put(
        place(
          rolled([0.405, 0.006, 0.6], [0, 0, 0], 0.002),
          [0.235 + i * 0.012, top + 0.004 + i * 0.0065, -0.045 + i * 0.01],
          -0.05 + i * 0.045
        ),
        i === 1 ? '#d9ceb4' : paper
      );
    put(
      place(rolled([0.405, 0.002, 0.15], [0, 0, 0], 0.0008), [0.256, top + 0.0215, 0.064], 0.04),
      band
    );
    put(
      bentBar(
        [
          [0.05, top + 0.006, 0.34],
          [0.11, top + 0.006, 0.31],
          [0.19, top + 0.006, 0.35],
          [0.3, top + 0.006, 0.325],
          [0.37, top + 0.006, 0.36],
        ],
        0.0035,
        12,
        5
      ),
      STRING
    );
    // Clipboard with a sheet, leaning lines of writing, and somebody's tea.
    const paperY = top + 0.03;
    const board = (size: V3, dx: number, dy: number, dz: number, colour: string) =>
      put(place(rolled(size, [dx, dy, dz], 0.002), [0.2, paperY, -0.1], 0.3), colour);
    board([0.23, 0.006, 0.32], 0, 0, 0, '#8a6a45');
    board([0.205, 0.004, 0.27], 0, 0.004, 0.015, WHITE);
    board([0.07, 0.014, 0.025], 0, 0.009, -0.14, STEEL);
    for (let i = 0; i < 6; i++)
      board([0.13 - (i % 3) * 0.02, 0.002, 0.005], -0.01, 0.0066, -0.07 + i * 0.03, INK);
    put(
      lathe(
        [0.44, top, 0.26],
        [
          [0, 0.004],
          [0.034, 0],
          [0.039, 0.006],
          [0.04, 0.09],
          [0.0365, 0.09],
          [0.0355, 0.072],
          [0, 0.072],
        ],
        14
      ),
      '#2f6c78'
    );
    put(turned([0.44, top + 0.0725, 0.26], 0.0355, 0.0355, 0.001, 14), '#6b4326');
    put(
      bentBar(
        [
          [0.44, top + 0.075, 0.298],
          [0.44, top + 0.07, 0.325],
          [0.44, top + 0.035, 0.325],
          [0.44, top + 0.024, 0.297],
        ],
        0.005,
        8,
        6
      ),
      '#2f6c78'
    );
    bundle(put, [-0.2, 0.24, 0.02], 0.12, 14, paper, band);
    // The carton the thread comes in, its flaps up.
    put(rolled([0.34, 0.2, 0.3], [0.24, 0.341, 0], 0.004), '#a98458');
    put(
      place(rolled([0.33, 0.006, 0.13], [0, 0, 0.065], 0.002), [0.24, 0.441, 0.15], 0, -0.7),
      '#b8946a'
    );
    put(
      place(rolled([0.33, 0.006, 0.13], [0, 0, -0.065], 0.002), [0.24, 0.441, -0.15], 0, 0.7),
      '#b8946a'
    );
  }
}
