/**
 * The drivers' way in to the yard hut (art entry finYard).
 *
 * The middle of its yard side was a black opening with twelve bars of light in it. A boarded
 * screen now closes it, with a steel door, a small wired pane, a hatch where drivers hand in
 * their papers, a lamp over the door and one that lights the hut's name.
 *
 * Frame: the hut's own metres, its yard side facing +z. The dark model behind reaches z 3.16.
 */
import * as THREE from 'three';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';

const FACE = 3.18;
const PANEL = '#b3b8ae';
const RIB = '#9ba198';
const DOOR = '#2f5a50';
const DOOR_LIP = '#274b43';
const FRAME = '#e0ddd1';
const DARK = '#232c2f';
const STEEL = '#98a2a5';

/** The door's pane, as [middle x, middle y, width, height, z]. */
export const HUT_DOOR_PANE = [-0.62, 1.78, 0.4, 0.52, FACE + 0.052] as const;
/** The clerk's window over the hatch. */
export const HUT_HATCH_PANE = [0.74, 1.72, 0.86, 0.66, FACE + 0.012] as const;

export function addHutFront(g: PlotGeometry, lens: PlotGeometry): void {
  g.box([2.84, 2.68, 0.03], [0, 1.55, FACE - 0.015], PANEL);
  for (let x = -1.32; x < 1.4; x += 0.22)
    g.add(new THREE.PlaneGeometry(0.014, 2.66).translate(x, 1.55, FACE + 0.002), RIB);
  // The door: frame, leaf in two pressed panels, wired pane, push plate, lever, kick plate.
  const x = HUT_DOOR_PANE[0];
  for (const s of [-1, 1]) g.box([0.07, 2.12, 0.1], [x + s * 0.505, 1.27, FACE + 0.03], FRAME);
  g.box([1.08, 0.08, 0.1], [x, 2.33, FACE + 0.03], FRAME);
  g.box([0.94, 2.07, 0.04], [x, 1.25, FACE + 0.02], DOOR);
  g.box([0.66, 0.62, 0.014], [x, 0.82, FACE + 0.044], DOOR_LIP);
  g.box([0.6, 0.56, 0.014], [x, 0.82, FACE + 0.05], DOOR);
  g.box([0.84, 0.2, 0.01], [x, 0.36, FACE + 0.045], STEEL);
  const [px, py, pw, ph, pz] = HUT_DOOR_PANE;
  for (const s of [-1, 1]) {
    g.box([0.035, ph + 0.07, 0.03], [px + (s * (pw + 0.035)) / 2, py, pz], DOOR_LIP);
    g.box([pw, 0.035, 0.03], [px, py + (s * (ph + 0.035)) / 2, pz], DOOR_LIP);
  }
  for (let i = 1; i < 8; i++)
    g.box([0.004, ph, 0.004], [px - pw / 2 + (i * pw) / 8, py, pz + 0.004], '#8d9492');
  for (let i = 1; i < 10; i++)
    g.box([pw, 0.004, 0.004], [px, py - ph / 2 + (i * ph) / 10, pz + 0.004], '#8d9492');
  g.box([0.05, 0.2, 0.012], [x + 0.37, 1.2, FACE + 0.046], STEEL);
  g.box([0.13, 0.025, 0.035], [x + 0.33, 1.24, FACE + 0.075], STEEL);
  for (const y of [0.5, 1.25, 2.05])
    g.add(
      new THREE.CylinderGeometry(0.014, 0.014, 0.11, 8).translate(x - 0.47, y, FACE + 0.055),
      STEEL
    );
  // A step and a bristle mat.
  g.box([1.3, 0.12, 0.5], [x, 0.18, FACE + 0.22], '#99958a');
  g.box([0.86, 0.022, 0.34], [x, 0.25, FACE + 0.22], '#4a3b2b');
  // The hatch: a sliding window half open over a shelf worn bright, with a tray under it.
  const [hx, hy, hw, hh] = HUT_HATCH_PANE;
  for (const s of [-1, 1]) {
    g.box([0.055, hh + 0.12, 0.08], [hx + s * (hw / 2 + 0.02), hy, FACE + 0.035], FRAME);
    g.box([hw + 0.1, 0.055, 0.08], [hx, hy + s * (hh / 2 + 0.02), FACE + 0.035], FRAME);
  }
  g.box([0.035, hh, 0.045], [hx + 0.06, hy, FACE + 0.03], FRAME);
  g.box([1.12, 0.03, 0.34], [hx, hy - hh / 2 - 0.07, FACE + 0.17], STEEL);
  for (const s of [-1, 1])
    g.beam(
      [hx + s * 0.45, hy - hh / 2 - 0.36, FACE],
      [hx + s * 0.45, hy - hh / 2 - 0.09, FACE + 0.3],
      0.028,
      DARK
    );
  // Delivery notes under a stone on the shelf, a pen on a chain, and a board of notices beneath.
  g.box([0.21, 0.014, 0.28], [hx + 0.26, hy - hh / 2 - 0.047, FACE + 0.17], '#efe9da');
  g.round([hx + 0.25, hy - hh / 2 - 0.02, FACE + 0.17], [0.05, 0.028, 0.04], '#7d7a72');
  g.beam(
    [hx - 0.3, hy - hh / 2 - 0.045, FACE + 0.1],
    [hx - 0.18, hy - hh / 2 - 0.045, FACE + 0.2],
    0.012,
    '#2c4a7a'
  );
  g.box([0.9, 0.52, 0.02], [hx, 0.68, FACE + 0.012], '#7a5a3a');
  for (const [dx, dy, w, h, colour] of [
    [-0.3, 0.06, 0.2, 0.28, '#efe9da'],
    [-0.06, 0.02, 0.21, 0.3, '#e9e2cc'],
    [0.2, 0.08, 0.17, 0.22, '#d9c46a'],
    [0.3, -0.13, 0.2, 0.14, '#efe9da'],
  ] as const)
    g.box([w, h, 0.006], [hx + dx, 0.68 + dy, FACE + 0.026], colour);
  // A bulkhead lamp over the door, and a trough under the awning that shines on the name.
  g.box([0.3, 0.05, 0.16], [x, 2.62, FACE + 0.07], DARK);
  lens.box([0.24, 0.05, 0.11], [x, 2.575, FACE + 0.07], '#ffffff');
  g.box([2.5, 0.05, 0.07], [0, 3.835, 3.27], DARK);
  lens.box([2.4, 0.016, 0.04], [0, 3.805, 3.27], '#ffffff');
}
