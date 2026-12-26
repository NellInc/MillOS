/**
 * The joinery and the glass of the Meadow shops' windows (F7, F10). Three of them stand out over
 * their stall boards under the awning, as a shop of 1900 had them: turned corner posts, three
 * tall lights with rounded heads, a row of coloured quarries above. The fruiterer keeps an open
 * stall, with the window behind it. Every bar runs from a rail to a rail.
 */
import * as THREE from 'three';
import { SHOP_CASE, windowMiddle } from '../../constants/meadowBakery';
import { MEADOW_ROW } from '../../constants/meadowWay';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';

const X = MEADOW_ROW.front;
const { half, back, front, board, transom, head } = SHOP_CASE;
const LIGHTS = 3;
const cream = '#e8d9b4';
/** The fruiterer's sill, clear of the fruit piled before it. */
export const STALL_SILL = 1.16;

/** The bars between two lights, along z from the window's middle. */
const bars = Array.from({ length: LIGHTS - 1 }, (_, i) => -half + (2 * half * (i + 1)) / LIGHTS);
const lights = Array.from({ length: LIGHTS }, (_, i) => [
  -half + (2 * half * i) / LIGHTS,
  -half + (2 * half * (i + 1)) / LIGHTS,
]);

/** A quarter of a circle filled into the corner of a light, in the plane z, y. */
function spandrel(
  b: PlotGeometry,
  x: number,
  z: number,
  y: number,
  to: 1 | -1,
  r: number,
  paint: string
) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(to * r, 0);
  for (let i = 1; i <= 5; i++) {
    const a = (Math.PI / 2) * (i / 5);
    s.lineTo(to * (r - r * Math.sin(a)), -r + r * Math.cos(a));
  }
  s.lineTo(0, 0);
  // Shape x runs along -z once it faces the street.
  b.add(
    new THREE.ExtrudeGeometry(s, { depth: 0.026, bevelEnabled: false })
      .rotateY(Math.PI / 2)
      .translate(x - 0.013, y, z),
    paint
  );
}

/** The wood of one projecting window. */
export function shopCase(b: PlotGeometry, i: number, paint: string) {
  const m = windowMiddle(i);
  const mid = (back + front) / 2,
    deep = front - back;
  const post = 0.075;
  for (const s of [-1, 1]) {
    const z = m + s * (half - post / 2);
    // Corner posts with a foot and a cap, and the plain ones on the wall.
    b.box([post, head - board, post], [X + front - post / 2, (head + board) / 2, z], paint);
    b.box([post + 0.026, 0.15, post + 0.026], [X + front - post / 2, board + 0.075, z], paint);
    b.box([post + 0.024, 0.035, post + 0.024], [X + front - post / 2, transom + 0.002, z], cream);
    b.box(
      [0.05, head - board, 0.05],
      [X + back + 0.015, (head + board) / 2, m + s * (half - 0.025)],
      paint
    );
    for (const [y, h] of [
      [board + 0.045, 0.09],
      [transom, 0.06],
      [head - 0.03, 0.06],
    ] as const)
      b.box([deep - 0.06, h, 0.05], [X + mid - 0.02, y, m + s * (half - 0.03)], paint);
  }
  for (const [y, h, d] of [
    [board + 0.045, 0.09, 0.055],
    [transom, 0.06, 0.055],
    [head - 0.03, 0.06, 0.06],
  ] as const)
    b.box([d, h, 2 * half - 0.1], [X + front - d / 2, y, m], paint);
  b.box([0.012, 0.014, 2 * half - 0.16], [X + front + 0.002, transom + 0.024, m], cream);
  for (const u of bars)
    b.box([0.045, head - board, 0.042], [X + front - 0.028, (head + board) / 2, m + u], paint);
  for (const [u0, u1] of lights) {
    // rotateY carries the shape's x to -z.
    spandrel(b, X + front - 0.024, m + u1 - 0.02, transom - 0.03, 1, 0.17, paint);
    spandrel(b, X + front - 0.024, m + u0 + 0.02, transom - 0.03, -1, 0.17, paint);
  }
  // A lead flat with a moulded edge, under the awning.
  b.box([front - 0.02, 0.03, 2 * half + 0.06], [X + front / 2 + 0.02, head + 0.012, m], '#4d5a60');
  b.box([0.03, 0.05, 2 * half + 0.08], [X + front + 0.012, head - 0.004, m], cream);
}

/** The fruiterer's window, flush with the wall behind the open stall. */
export function stallWindow(b: PlotGeometry, i: number, paint: string) {
  const m = windowMiddle(i);
  const [x, wide] = [X + back + 0.03, 2 * half - 0.06];
  for (const [y, h, d] of [
    [STALL_SILL - 0.04, 0.09, 0.1],
    [transom, 0.05, 0.05],
    [head + 0.05, 0.08, 0.06],
  ] as const)
    b.box([d, h, wide], [x, y, m], paint);
  b.box([0.12, 0.022, wide], [x + 0.004, STALL_SILL + 0.012, m], cream);
  for (const u of [-half + 0.05, ...bars, half - 0.05])
    b.box(
      [0.05, head - STALL_SILL + 0.05, 0.045],
      [x, (head + STALL_SILL) / 2 + 0.025, m + u],
      paint
    );
}

/** Lead between the coloured quarries: as thin as wire, so only near to. */
export function cames(b: PlotGeometry, i: number, stall = false) {
  const m = windowMiddle(i);
  const x = X + (stall ? back + 0.03 : front - 0.026);
  const [y0, y1] = [transom + 0.03, head - 0.06];
  for (const [u0, u1] of lights)
    for (let k = 1; k < 5; k++)
      b.box([0.012, y1 - y0, 0.011], [x, (y0 + y1) / 2, m + u0 + ((u1 - u0) * k) / 5], '#23282a');
  for (const [u0, u1] of lights)
    b.box([0.012, 0.011, u1 - u0 - 0.05], [x, (y0 + y1) / 2 + 0.03, m + (u0 + u1) / 2], '#23282a');
}

/** Two tints a shop, for the row of small panes. */
const QUARRIES: readonly (readonly [string, string])[] = [
  ['#c08a2e', '#a8562a'],
  ['#8d2f2a', '#c7b58a'],
  ['#3f7a4a', '#c08a2e'],
  ['#2e6d62', '#b9a24e'],
];

/** All the glass of the chosen shops in one shape: colour and, as its fourth number, how much it hides. */
export function shopPanes(shops: readonly number[]): THREE.BufferGeometry {
  const at: number[] = [],
    out: number[] = [],
    rgba: number[] = [],
    index: number[] = [];
  const c = new THREE.Color();
  const pane = (
    a: number[],
    b: number[],
    d: number[],
    e: number[],
    n: readonly number[],
    colour: string,
    hides: number
  ) => {
    const first = at.length / 3;
    at.push(...a, ...b, ...d, ...e);
    c.set(colour);
    for (let k = 0; k < 4; k++) {
      out.push(...n);
      rgba.push(c.r, c.g, c.b, hides);
    }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  };
  const CLEAR = '#0a0d0e';
  for (const i of shops) {
    const m = windowMiddle(i);
    const stall = i === 2;
    const x = X + (stall ? back + 0.032 : front - 0.028);
    const low = stall ? STALL_SILL + 0.01 : board + 0.08;
    // Seen from the street +z is on the left.
    const face = (
      u0: number,
      u1: number,
      y0: number,
      y1: number,
      colour: string,
      hides: number,
      lean = 0
    ) =>
      pane(
        [x, y0, m + u1],
        [x, y0, m + u0],
        [x, y1, m + u0],
        [x, y1, m + u1],
        [Math.cos(lean), 0.004, Math.sin(lean)],
        colour,
        hides
      );
    lights.forEach(([u0, u1], k) => {
      // No two sheets of old glass stand quite alike.
      face(u0, u1, low, transom, CLEAR, 0.06, 0.012 * (k - 1) + 0.006 * i);
      for (let q = 0; q < 5; q++) {
        const [a, b] = [u0 + ((u1 - u0) * q) / 5, u0 + ((u1 - u0) * (q + 1)) / 5];
        const middle = (transom + head) / 2 + 0.015;
        face(a, b, transom, middle, QUARRIES[i][(q + k) % 2], 0.55);
        face(a, b, middle, head, QUARRIES[i][(q + k + 1) % 2], 0.55);
      }
    });
    if (stall) continue;
    for (const s of [-1, 1] as const) {
      const z = m + s * (half - 0.02);
      const [near, far] = s > 0 ? [X + back, X + front - 0.03] : [X + front - 0.03, X + back];
      for (const [y0, y1, colour, hides] of [
        [low, transom, CLEAR, 0.06],
        [transom, head, QUARRIES[i][0], 0.5],
      ] as const)
        pane([near, y0, z], [far, y0, z], [far, y1, z], [near, y1, z], [0, 0, s], colour, hides);
    }
  }
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(out, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(rgba, 4));
  g.computeBoundingSphere();
  return g;
}

/**
 * Plate glass: what it reflects is added to what is behind it, more at a slant. The small panes
 * over it are coloured right through, so the lamps inside shine in their own colours: the glow is
 * the pane's colour, and the clear panes, which are nearly black, have none.
 */
export function shopPaneMaterial() {
  const m = new THREE.MeshStandardMaterial({
    name: 'meadow-shop-glass',
    vertexColors: true,
    roughness: 0.05,
    metalness: 0,
    envMapIntensity: 0.6,
    emissive: '#ffdba6',
    emissiveIntensity: 0,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
	totalEmissiveRadiance *= vColor.rgb;`
    );
  };
  m.customProgramCacheKey = () => 'meadow-shop-glass-1';
  return m;
}
