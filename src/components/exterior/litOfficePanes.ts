/**
 * SOMEBODY IS IN (art step endYard): what the high windows of the two offices by the gate show
 * after dark. A warm room behind a drawn blind, a shelf of files, a plant on the sill, a head
 * bent over a desk; and a few windows left dark, because the room behind them is empty.
 *
 * Flat paint a finger before the glass, in the building's own frame. No React.
 */
import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { addHutRooms } from './hutRooms';
import {
  addSecurityOfficeWalls,
  addSmallOfficeWalls,
  panesOf,
  type Pane,
} from './outbuildingWalls';

/** Between the blind's paint (0.07) and the glazing bars' faces (0.09). */
const OUT = 0.074;

const WALL_TOP = new THREE.Color('#f7d59c');
const WALL_LOW = new THREE.Color('#d79f5c');
const BLIND_TOP = new THREE.Color('#d9a866');
const BLIND_LOW = new THREE.Color('#f0c27c');
const SLAT = '#b98949';
const TUBE = '#fff3d6';
const DARK = '#4a3524';
const HALF_DARK = '#8a6036';
const LEAF = '#4b4f2c';

type Sight = 'desk' | 'files' | 'plant' | 'lamp';

/** One lit window. `sight` is what stands in it. */
function litPane(g: PlotGeometry, pane: Pane, sight: Sight): void {
  const { wide, high, blind } = pane;
  const place = new THREE.Matrix4()
    .makeTranslation(...pane.at)
    .multiply(new THREE.Matrix4().makeRotationY(pane.yaw));
  const lay = (part: THREE.BufferGeometry, layer: number, colour: string) =>
    g.add(part.translate(0, 0, OUT + layer * 0.002).applyMatrix4(place), colour);
  /** A sheet that goes from one colour at its head to another at its foot. */
  const sheet = (y0: number, y1: number, layer: number, foot: THREE.Color, head: THREE.Color) => {
    const part = new THREE.PlaneGeometry(wide, y1 - y0).translate(0, (y0 + y1) / 2, 0);
    lay(part, layer, '#ffffff');
    const paint = part.getAttribute('color');
    // The plane's first two corners are its head.
    [head, head, foot, foot].forEach((c, i) => paint.setXYZ(i, c.r, c.g, c.b));
  };
  const bar = (x: number, y: number, w: number, h: number, layer: number, colour: string) =>
    lay(new THREE.PlaneGeometry(w, h).translate(x, y, 0), layer, colour);
  const [half, foot, head] = [wide / 2, -high / 2, high / 2];
  sheet(foot, head, 0, WALL_LOW, WALL_TOP);
  // The tube on the ceiling, and the line where wall meets ceiling.
  if (blind < 0.3) {
    bar(0.1 * wide, head - 0.13, 0.52 * wide, 0.045, 1, TUBE);
    bar(0, head - 0.24, wide, 0.012, 1, HALF_DARK);
  }
  if (sight === 'files') {
    const w = 0.42 * wide;
    bar(-half + w / 2 + 0.05, foot + 0.3 * high, w, 0.6 * high, 1, HALF_DARK);
    for (let row = 0; row < 3; row++)
      for (let i = 0; i < 6; i++)
        bar(
          -half + 0.1 + (i * (w - 0.08)) / 6,
          foot + (0.1 + row * 0.19) * high,
          0.05,
          (0.13 + 0.02 * ((i * 5 + row) % 3)) * high,
          2,
          ['#a4472f', '#39605a', '#c9a55e', '#6d4a34'][(i * 3 + row) % 4]
        );
  }
  if (sight === 'desk') {
    // Head, shoulders, and the screen that lights them.
    const x = 0.17 * wide;
    lay(new THREE.CircleGeometry(0.105, 14).translate(x, foot + 0.44, 0), 2, DARK);
    lay(
      new THREE.CircleGeometry(0.23, 16, 0, Math.PI).scale(1, 1.15, 1).translate(x, foot + 0.08, 0),
      2,
      DARK
    );
    bar(x, foot + 0.34, 0.075, 0.14, 2, DARK);
    bar(-0.24 * wide, foot + 0.22, 0.34, 0.24, 2, '#2f3b40');
    bar(-0.24 * wide, foot + 0.225, 0.3, 0.2, 3, '#b9d9d3');
    bar(0, foot + 0.045, wide, 0.09, 4, HALF_DARK);
  }
  if (sight === 'plant') {
    const x = 0.24 * wide;
    bar(x, foot + 0.09, 0.17, 0.18, 2, '#8d4f34');
    for (let i = 0; i < 7; i++)
      lay(
        new THREE.CircleGeometry(0.05, 6)
          .scale(0.6, 3, 1)
          .translate(0, 0.15, 0)
          .rotateZ((i - 3) * 0.36)
          .translate(x, foot + 0.17, 0),
        2,
        LEAF
      );
  }
  if (sight === 'lamp') {
    const x = -0.22 * wide;
    bar(x, foot + 0.14, 0.025, 0.28, 2, DARK);
    lay(new THREE.CircleGeometry(0.15, 12, 0, Math.PI).translate(x, foot + 0.26, 0), 2, TUBE);
    bar(0.26 * wide, foot + 0.2, 0.3 * wide, 0.4, 1, HALF_DARK);
  }
  if (blind > 0) {
    const y = head - high * blind;
    sheet(y, head, 5, BLIND_LOW, BLIND_TOP);
    for (let at = head - 0.06; at > y + 0.03; at -= 0.075) bar(0, at, wide, 0.01, 6, SLAT);
    bar(0, y, wide, 0.03, 6, SLAT);
  }
}

/** Which window shows what, in the order the walls list them; the rest stay dark. */
const OFFICE: Readonly<Record<number, Sight>> = {
  0: 'files',
  1: 'desk',
  3: 'plant',
  5: 'lamp',
  6: 'plant',
};
const SECURITY: Readonly<Record<number, Sight>> = { 0: 'lamp', 1: 'files', 3: 'plant' };

export const OFFICE_AT = [-45, 0, 110] as const;
export const SECURITY_AT = [-25, 0, 115] as const;

/** Every lit window of both offices and of the telemetry hut, in the world's own metres. */
export function officeWindowLight(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const none = new PlotGeometry();
  for (const [walls, shown, at] of [
    [() => addSmallOfficeWalls(none), OFFICE, OFFICE_AT],
    [() => addSecurityOfficeWalls(none, none), SECURITY, SECURITY_AT],
  ] as const)
    panesOf(walls).forEach((pane, i) => {
      if (!shown[i]) return;
      const [x, y, z] = pane.at;
      litPane(g, { ...pane, at: [x + at[0], y + at[1], z + at[2]] }, shown[i]);
    });
  // The security office's wide front window: files on one side, the watch at the desk on the other.
  for (const [x, sight] of [
    [-1, 'files'],
    [1, 'desk'],
  ] as const) {
    const [dx, , dz] = SECURITY_AT;
    const front = 2.546 - OUT;
    litPane(
      g,
      { at: [dx + x, 2.2, dz + front], yaw: 0, wide: 2, high: 2, blind: x < 0 ? 0.3 : 0 },
      sight
    );
  }
  addHutRooms(g);
  for (const part of none.parts) part.dispose();
  const made = g.finish({ keepIndices: true });
  made.name = 'office-windows-lit';
  return made;
}
