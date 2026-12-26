/**
 * Windows and a lighter coat for the yard's telemetry hut (art entry B10).
 *
 * The hut was a dark box: four near-black walls and a screen, with nothing to say
 * that anybody works in it. Its yard side now has a window either side of the
 * screen, with a room behind the glass, and all four walls wear ribbed panels in
 * a pale grey under a gutter with two downpipes. The panels are 2 cm thick, so
 * every fitting already bolted to the walls stands in front of them.
 *
 * Frame: the hut's own metres, its yard side facing +z (walls at x +-4, z +-3).
 */
import * as THREE from 'three';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';

export const HUT_WINDOW = {
  x: [-2.75, 2.75],
  y: [1.08, 2.5],
  width: 1.84,
  /** Face of the glass: 1 cm in front of the wall panel. */
  glass: 3.034,
} as const;

const PANEL = '#a7afaa';
const RIB = '#959e99';
const FRAME = '#e0ddd1';
const DARK = '#2b3437';
const GUTTER = '#6c777a';
const BLIND = '#cfcabb';
const BLIND_SHADE = '#bdb8a9';
const INDOORS = '#20282b';

/**
 * What stands in the two windows. The glass is one opaque sheet with the room
 * drawn on it, so these lie flat on its face: a slatted blind let
 * down to a different height in each, a desk screen, a lamp and a mug.
 */
function addHutRoom(g: PlotGeometry): void {
  const { width, x, y, glass } = HUT_WINDOW;
  const [sill, head] = y;
  const slat = 0.052;
  x.forEach((centre, pane) => {
    const drawn = pane === 0 ? 11 : 6;
    for (let i = 0; i < drawn; i += 1) {
      g.add(
        new THREE.PlaneGeometry(width - 0.04, slat * 0.86)
          .rotateX(-0.22)
          .translate(centre, head - 0.03 - (i + 0.5) * slat, glass + 0.012),
        i % 2 ? BLIND : BLIND_SHADE
      );
    }
    g.box([width - 0.04, 0.026, 0.012], [centre, head - 0.04 - drawn * slat, glass + 0.012], RIB);
  });
  const on = glass + 0.004;
  const flat = (w: number, h: number, cx: number, cy: number, colour: string) =>
    g.add(new THREE.PlaneGeometry(w, h).translate(cx, cy, on), colour);
  const [left, right] = x;
  // A screen seen from behind on its foot, beside a mug.
  flat(0.52, 0.33, left + 0.52, sill + 0.34, INDOORS);
  flat(0.06, 0.16, left + 0.52, sill + 0.11, INDOORS);
  flat(0.26, 0.03, left + 0.52, sill + 0.015, INDOORS);
  flat(0.085, 0.11, left + 0.72, sill + 0.055, '#8a4436');
  // A row of box files, and a jointed desk lamp.
  [0.36, 0.4, 0.33, 0.39, 0.37].forEach((tall, i) =>
    flat(
      0.074,
      tall,
      right - 0.78 + i * 0.082,
      sill + tall / 2,
      ['#7c4a3a', '#3f5d62', '#8b8468', '#3f5d62', '#59626a'][i]
    )
  );
  const lamp = right + 0.5;
  flat(0.18, 0.025, lamp, sill + 0.0125, INDOORS);
  g.beam([lamp, sill + 0.02, on], [lamp + 0.12, sill + 0.34, on], 0.016, INDOORS);
  g.beam([lamp + 0.12, sill + 0.34, on], [lamp - 0.13, sill + 0.52, on], 0.016, INDOORS);
  g.add(
    new THREE.CylinderGeometry(0.03, 0.085, 0.11, 8)
      .scale(1, 1, 0.05)
      .rotateZ(-0.35)
      .translate(lamp - 0.17, sill + 0.49, on),
    INDOORS
  );
}

/** Panels, frames, sills, blinds, gutter and downpipes. */
export function addHutWindows(g: PlotGeometry): void {
  const [low, high] = [0.24, 3.98];
  const tall = high - low;
  const middle = (low + high) / 2;
  for (const side of [-1, 1]) {
    g.box([8.03, tall, 0.03], [0, middle, side * 3.007], PANEL);
    g.box([0.03, tall, 6.0], [side * 4.007, middle, 0], PANEL);
    // Pressed laps between sheets, a flat strip proud of each joint, clear of the fittings' own standoffs.
    for (let i = 0; i < 8; i += 1) {
      const lap = () => new THREE.PlaneGeometry(0.045, tall);
      const out = side > 0 ? 0 : Math.PI;
      g.add(
        lap()
          .rotateY(out)
          .translate(-3.5 + i, middle, side * 3.03),
        RIB
      );
      if (i < 6) {
        g.add(
          lap()
            .rotateY((side * Math.PI) / 2)
            .translate(side * 4.03, middle, -2.5 + i),
          RIB
        );
      }
    }
    for (const z of [-1, 1]) {
      // Folded corner flashing.
      g.box([0.12, tall, 0.12], [side * 3.985, middle, z * 2.985], GUTTER);
    }
  }
  const { width, y, glass } = HUT_WINDOW;
  const [sill, head] = y;
  const mid = (sill + head) / 2;
  const height = head - sill;
  for (const x of HUT_WINDOW.x) {
    // Dark reveal behind, frame in front, one mullion and a transom light.
    g.box([width + 0.16, height + 0.16, 0.02], [x, mid, glass - 0.016], DARK);
    for (const side of [-1, 1]) {
      g.box(
        [0.075, height + 0.15, 0.09],
        [x + side * (width / 2 + 0.03), mid, glass + 0.03],
        FRAME
      );
    }
    g.box([width + 0.13, 0.075, 0.09], [x, head + 0.035, glass + 0.03], FRAME);
    g.box([0.05, height, 0.06], [x + 0.18, mid, glass + 0.02], FRAME);
    g.box(
      [width * 0.5 + 0.18, 0.045, 0.055],
      [x - width * 0.25 + 0.09, sill + 0.98, glass + 0.02],
      FRAME
    );
    // Sill with a drip, and a folded head flashing that throws a line of shade.
    g.box([width + 0.3, 0.05, 0.2], [x, sill - 0.03, glass + 0.075], '#c3c4bb');
    g.box([width + 0.3, 0.03, 0.17], [x, head + 0.1, glass + 0.06], GUTTER);
  }
  addHutRoom(g);
  // Gutter under the yard eave, broken by nothing, with a pipe at each end.
  g.box([8.5, 0.1, 0.11], [0, 3.95, 3.355], GUTTER);
  for (const side of [-1, 1]) {
    const x = side * 3.9;
    g.add(
      new THREE.CylinderGeometry(0.04, 0.04, 0.36, 8)
        .rotateX(Math.PI / 2 - 0.5)
        .translate(x, 3.82, 3.22),
      GUTTER
    );
    g.add(new THREE.CylinderGeometry(0.04, 0.04, 3.5, 8).translate(x, 2.0, 3.09), GUTTER);
    for (const py of [0.6, 2.0, 3.4]) g.box([0.13, 0.035, 0.1], [x, py, 3.07], DARK);
    g.add(
      new THREE.CylinderGeometry(0.04, 0.045, 0.2, 8)
        .rotateX(Math.PI / 2 - 0.6)
        .translate(x, 0.24, 3.15),
      GUTTER
    );
  }
}

/** Both panes, and any `more` as [x, y, width, height, z], as one mesh. Each keeps its own 0..1 uv: the room is drawn from it. */
export function createHutGlass(
  more: readonly (readonly [number, number, number, number, number])[] = []
): THREE.BufferGeometry {
  const { x, y, width, glass } = HUT_WINDOW;
  const height = y[1] - y[0];
  const position: number[] = [];
  const uv: number[] = [];
  const normal: number[] = [];
  const index: number[] = [];
  const middle = y[0] + height / 2;
  const all = [...x.map((cx) => [cx, middle, width, height, glass] as const), ...more];
  all.forEach(([cx, cy, w, h, z], pane) => {
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      position.push(cx + (u - 0.5) * w, cy + (v - 0.5) * h, z);
      uv.push(u, v);
      normal.push(0, 0, 1);
    }
    const base = pane * 4;
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
  const panes = new THREE.BufferGeometry().setIndex(index);
  panes.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  panes.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  panes.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  panes.name = 'telemetry-hut-glass';
  panes.computeBoundingBox();
  panes.computeBoundingSphere();
  return panes;
}
