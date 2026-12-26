/**
 * TOOLS AT THEIR REAL SIZE (art entry C5): a clipboard that takes a full page, a tablet
 * with a lit screen, and a tester's carrier of sample jars.
 *
 * The first ones were 12 by 16 cm, the size of the hand that held them, so from in front
 * they went out of sight behind the fingers. Each is one vertex-coloured piece in the
 * workers' own enamel; only the tablet has a second, its screen, which gives its own light.
 *
 * A board's frame: +x to the reader's right, +y to its top, +z out of its face, the middle
 * at 0. The carrier hangs from its handle: +z ahead of the walker, +y up, the grip at 0.
 */
import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import type { ToolType } from './workerTypes';

export type CarriedTool = Extract<ToolType, 'clipboard' | 'tablet' | 'sample-kit'>;
/** Width, height and thickness in metres; for the carrier, how far its foot is below the grip. */
export const TOOL_SIZE = {
  clipboard: [0.235, 0.325, 0.006],
  tablet: [0.19, 0.262, 0.012],
  'sample-kit': [0.13, 0.268, 0.27],
} as const satisfies Record<CarriedTool, readonly [number, number, number]>;

/** A rod from a to b with a round section, `sides` faces about. */
function rod(shape: PlotGeometry, a: THREE.Vector3, b: THREE.Vector3, r: number, colour: string) {
  const along = b.clone().sub(a);
  const g = new THREE.CylinderGeometry(r, r, along.length(), 8, 1);
  g.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.normalize())
  );
  const middle = a.clone().add(b).multiplyScalar(0.5);
  shape.add(g.translate(middle.x, middle.y, middle.z), colour);
}
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function clipboard(pen = true) {
  const shape = new PlotGeometry();
  const [w, h, t] = TOOL_SIZE.clipboard;
  shape.rolled([w, h, t], [0, 0, 0], '#8a5a33', 0.0024);
  // Two sheets, the upper one a little askew, and a rounds list on it.
  const face = t / 2;
  shape.box([0.209, 0.279, 0.0014], [0.001, -0.014, face + 0.0004], '#d9d4c4');
  const sheet = (x: number, y: number, wide: number, high: number, colour: string, up = 0) =>
    shape.add(
      new THREE.PlaneGeometry(wide, high)
        .translate(x, y - 0.012, 0)
        .rotateZ(0.012)
        .translate(0, 0, face + 0.0022 + up),
      colour
    );
  sheet(0, 0, 0.206, 0.276, '#fffbee');
  sheet(-0.02, 0.099, 0.142, 0.017, '#2f5d74', 0.0008);
  const rows = [0.15, 0.128, 0.156, 0.11, 0.142, 0.12, 0.09] as const;
  rows.forEach((wide, k) => {
    const y = 0.066 - k * 0.027;
    sheet(-0.078, y, 0.0115, 0.0115, k < 4 ? '#3c8a5b' : '#9aa1a6', 0.0008);
    sheet(-0.06 + wide / 2, y + 0.002, wide, 0.0052, k < 4 ? '#4a5560' : '#a6adb2', 0.0008);
  });
  // The clip: a sprung plate over the page and a rolled bar at the head.
  shape.rolled([0.108, 0.034, 0.006], [0, h / 2 - 0.021, face + 0.004], '#b9c1c6', 0.002);
  rod(
    shape,
    v(-0.056, h / 2 - 0.004, face + 0.005),
    v(0.056, h / 2 - 0.004, face + 0.005),
    0.0065,
    '#d5dade'
  );
  // The pen in the clip.
  if (!pen) return shape.finish({ keepIndices: true });
  rod(
    shape,
    v(0.074, h / 2 - 0.026, face + 0.008),
    v(0.082, h / 2 - 0.158, face + 0.007),
    0.0046,
    '#24476b'
  );
  return shape.finish({ keepIndices: true });
}

/** The same pen in a writer's hand: its nib at the origin, its cap up +Y. */
function pen() {
  const shape = new PlotGeometry();
  rod(shape, v(0, 0.013, 0), v(0, 0.142, 0), 0.0046, '#24476b');
  rod(shape, v(0, 0, 0), v(0, 0.014, 0), 0.0021, '#c9ced2');
  return shape.finish({ keepIndices: true });
}

function tablet() {
  const shape = new PlotGeometry();
  const [w, h, t] = TOOL_SIZE.tablet;
  shape.rolled([w, h, t], [0, 0, 0], '#23292e', 0.004);
  // Rubber on the corners, as on any tablet that is dropped in a mill.
  for (const x of [-1, 1])
    for (const y of [-1, 1])
      shape.rolled(
        [0.04, 0.04, t + 0.005],
        [x * (w / 2 - 0.016), y * (h / 2 - 0.016), 0],
        '#e08a2c',
        0.005
      );
  return shape.finish({ keepIndices: true });
}

/** What the tablet shows: the mill's flow in three tiles, a trend and a row of bars. */
function tabletScreen() {
  const shape = new PlotGeometry();
  const [w, h, t] = TOOL_SIZE.tablet;
  const lit = (x: number, y: number, wide: number, high: number, colour: string, up = 0) =>
    shape.add(
      new THREE.PlaneGeometry(wide, high).translate(x, y, t / 2 + 0.0034 + up * 0.0007),
      colour
    );
  lit(0, 0, w - 0.026, h - 0.034, '#1d4b63');
  lit(0, 0.1, w - 0.026, 0.019, '#79c4dd', 1);
  for (const [k, colour] of ['#5fd08a', '#5fd08a', '#f2b64a'].entries()) {
    lit(-0.05 + k * 0.05, 0.063, 0.042, 0.036, '#2c6a86', 1);
    lit(-0.05 + k * 0.05, 0.063, 0.024, 0.01, colour, 2);
  }
  // The trend: a stepped line, one short rise to a piece.
  const trend = [0, 0.012, 0.006, 0.02, 0.026, 0.018, 0.031, 0.035];
  trend.forEach((y, k) => lit(-0.063 + k * 0.018, -0.012 + y, 0.017, 0.0055, '#bfeaf5', 1));
  const bars = [0.034, 0.046, 0.027, 0.052, 0.04, 0.03];
  bars.forEach((high, k) =>
    lit(-0.06 + k * 0.024, -0.1 + high / 2, 0.015, high, k === 3 ? '#f2b64a' : '#5fd08a', 1)
  );
  return shape.finish({ keepIndices: true });
}

/** An open crate on a handle, six jars of what the mill has made since the last round. */
function sampleCarrier() {
  const shape = new PlotGeometry();
  const [w, drop, long] = TOOL_SIZE['sample-kit'];
  const foot = -drop;
  const BLUE = '#2f6f97';
  shape.rolled([w, 0.014, long], [0, foot + 0.007, 0], BLUE, 0.004);
  for (const x of [-1, 1])
    for (const y of [0.034, 0.066])
      shape.rolled([0.006, 0.014, long], [x * (w / 2 - 0.003), foot + y, 0], BLUE, 0.002);
  for (const z of [-1, 1]) {
    const end = z * (long / 2 - 0.004);
    shape.rolled([w, 0.082, 0.008], [0, foot + 0.045, end], BLUE, 0.003);
    // Two stays run up to the handle's ends.
    for (const x of [-1, 1])
      rod(
        shape,
        v(x * (w / 2 - 0.012), foot + 0.08, end),
        v(0, -0.004, z * 0.078),
        0.0052,
        '#c3cacf'
      );
  }
  rod(shape, v(0, 0, -0.08), v(0, 0, 0.08), 0.0115, '#333b42');
  const inside = ['#f3ead2', '#c98f3d', '#e6d3a3', '#a8733a', '#f7f1e0', '#d8b36a'];
  inside.forEach((colour, k) => {
    const x = (k % 2 ? 1 : -1) * 0.031;
    const z = (Math.floor(k / 2) - 1) * 0.082;
    const at = (g: THREE.BufferGeometry, y: number) => g.translate(x, foot + y, z);
    shape.add(at(new THREE.CylinderGeometry(0.0275, 0.026, 0.088, 12), 0.059), colour);
    shape.add(at(new THREE.CylinderGeometry(0.0245, 0.0275, 0.01, 12), 0.108), '#dfe7ea');
    shape.add(
      at(new THREE.CylinderGeometry(0.0262, 0.0262, 0.017, 12), 0.1215),
      k % 3 ? '#e9ecec' : '#c5533f'
    );
  });
  return shape.finish({ keepIndices: true });
}

const made = new Map<string, THREE.BufferGeometry>();
const once = (name: string, make: () => THREE.BufferGeometry) => {
  let geometry = made.get(name);
  if (!geometry) {
    geometry = make();
    geometry.name = `tool-${name}`;
    made.set(name, geometry);
  }
  return geometry;
};
export const toolBody = (tool: CarriedTool) =>
  once(tool, tool === 'clipboard' ? () => clipboard() : tool === 'tablet' ? tablet : sampleCarrier);
/** The board while its pen is in the hand, and that pen. */
export const boardInUse = () => once('clipboard-in-use', () => clipboard(false));
export const toolPen = () => once('pen', pen);
export const toolScreen = () => once('tablet-screen', tabletScreen);

/** The screen gives its own light: it keeps its brightness when the hall lamps go down. */
export const TOOL_SCREEN = new THREE.MeshBasicMaterial({
  name: 'tool-screen',
  vertexColors: true,
});
