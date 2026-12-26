/**
 * What gives in the staff's rooms (`endHall`): cushions that have been sat on, a
 * gathered curtain, painted chairs worn to the wood, a coat, a jug of flowers.
 * Shapes only, in metres; `facilityGeometry.ts` bakes them into the rooms. A
 * `tint` per corner darkens a fold and pales a worn place.
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bar, bentBar, lathe, ring, softBox, steady, turned, type V3 } from './roomCraft';
import { leaf } from './roomLeaves';

type Key = 'oak' | 'satin' | 'metal' | 'fabric' | 'foliage';
type Draw = (key: Key, geometry: THREE.BufferGeometry, colour: string, glow?: number) => void;

const { clamp, lerp, smoothstep } = THREE.MathUtils;

/** Smooth normals across every edge, and a uv for the builder to overwrite. */
function smooth(g: THREE.BufferGeometry, tint: (x: number, y: number, z: number) => number) {
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const one = mergeVertices(g, 1e-4);
  one.computeVertexNormals();
  const p = one.getAttribute('position');
  const shade = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) shade[i] = tint(p.getX(i), p.getY(i), p.getZ(i));
  one.setAttribute('tint', new THREE.BufferAttribute(shade, 1));
  one.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(p.count * 2), 2));
  return one;
}

/**
 * A stuffed cushion lying flat: full in the middle, thin at its sewn edge, its
 * corners standing out. `sat` is how deep somebody has left it.
 */
export function cushion(
  [w, h, d]: V3,
  { sat = 0, edge = 0.5, seed = 0, cells = [6, 6] as readonly [number, number] } = {}
): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(w, h, d, cells[0], 2, cells[1]);
  const p = box.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [u, v, t] = [(p.getX(i) / w) * 2, (p.getY(i) / h) * 2, (p.getZ(i) / d) * 2];
    const [eu, et] = [1 - Math.abs(u) ** 4, 1 - Math.abs(t) ** 4];
    const full = edge + (1 - edge) * Math.sqrt(Math.max(0, eu * et));
    // The sides bow in between the corners, and the middle of the seam stands out.
    const bow = 1 - 0.035 * (v * v - 1);
    const pull = 0.03;
    const x = u * (1 - pull * (1 - Math.abs(t) ** 3) * Math.abs(u) ** 3) * bow;
    const z = t * (1 - pull * (1 - Math.abs(u) ** 3) * Math.abs(t) ** 3) * bow;
    const dent =
      v > 0
        ? sat *
          Math.exp(-(((u - 0.12) / 0.62) ** 2) - ((t + 0.08) / 0.6) ** 2) *
          (1 + 0.25 * steady(i, seed))
        : 0;
    const crease =
      0.004 * Math.sin(7 * u + 3 * t + seed) * Math.sin(5 * t - 2 * u) * (v > 0 ? 1 : 0);
    p.setXYZ(i, (x * w) / 2, (v * full * h) / 2 - dent + crease, (z * d) / 2);
  }
  return smooth(box, (x, y, z) => {
    const [u, t] = [Math.abs(x / w) * 2, Math.abs(z / d) * 2];
    const rim = Math.max(u, t);
    const seam = smoothstep(rim, 0.82, 1) * (1 - Math.min(1, Math.abs(y / h) * 2.4));
    const worn = y > 0 ? 0.1 * (1 - smoothstep(Math.hypot(u, t), 0.2, 0.8)) : 0;
    return 1 - 0.3 * seam + worn + 0.05 * (steady(Math.round(x * 90), Math.round(z * 90)) - 0.5);
  });
}

/** The cord sewn round a cushion's edge. */
function piping([w, , d]: V3): THREE.BufferGeometry {
  const at: V3[] = [];
  for (let i = 0; i < 16; i++) {
    const a = ((i + 0.5) / 16) * Math.PI * 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    at.push([
      (Math.sign(c) * Math.abs(c) ** 0.3 * w) / 2,
      0,
      (Math.sign(s) * Math.abs(s) ** 0.3 * d) / 2,
    ]);
  }
  return bentBar(at, 0.006, 20, 3, true);
}

type Put = (g: THREE.BufferGeometry) => THREE.BufferGeometry;
const placed =
  (at: V3, x = 0, y = 0, z = 0): Put =>
  (g) =>
    g
      .applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x, y, z, 'YXZ')))
      .translate(...at);

/** An arm: a padded roll over an upright side, its front closed by a facing. */
function arm(
  draw: Draw,
  long: number,
  tall: number,
  wide: number,
  put: Put,
  colour: string,
  dark: string
) {
  const r = wide / 2;
  const outline = new THREE.Shape();
  outline.moveTo(-r * 0.86, 0);
  outline.lineTo(r * 0.86, 0);
  outline.lineTo(r * 0.86, tall - r * 1.5);
  outline.absarc(0, tall - r, r, -0.5, Math.PI + 0.5, false);
  outline.closePath();
  const side = new THREE.ExtrudeGeometry(outline, {
    depth: long - 0.03,
    bevelEnabled: true,
    bevelSize: 0.012,
    bevelThickness: 0.015,
    bevelOffset: -0.012,
    bevelSegments: 1,
    curveSegments: 6,
  }).translate(0, 0, 0.015);
  const base = side.getAttribute('position');
  side.setAttribute(
    'tint',
    new THREE.BufferAttribute(
      Float32Array.from({ length: base.count }, (_, i) => {
        const up = base.getY(i) / tall;
        // Paler where hands and elbows have been, darker towards the floor.
        return 0.84 + 0.2 * up + (up > 0.93 ? 0.09 * smoothstep(base.getZ(i) / long, 0.4, 0.9) : 0);
      }),
      1
    )
  );
  draw('fabric', put(side), colour);
  draw(
    'fabric',
    put(
      new THREE.TorusGeometry(r - 0.012, 0.0055, 3, 12, Math.PI + 1)
        .rotateZ(-0.5)
        .translate(0, tall - r, long - 0.004)
    ),
    dark
  );
}

/**
 * An upholstered seat in its own frame, facing +z with the back of it at z = 0:
 * `places` cushions side by side between two arms. Its seat is `SEAT` high.
 */
const SEAT = 0.525;
export function drawSettee(
  draw: Draw,
  put: Put,
  { wide, deep, places, floor }: { wide: number; deep: number; places: number; floor: number },
  [body, seat, back, cord]: readonly [string, string, string, string]
) {
  const armWide = 0.15;
  const inner = wide - 2 * armWide;
  const soft = (g: THREE.BufferGeometry, colour: string) => draw('fabric', put(g), colour);
  // The carcase: a front rail, and a skirt that shows a line of shadow under the cushions.
  soft(softBox([wide - 0.06, 0.26, deep - 0.05], [0, 0.245, deep / 2 - 0.01], 0.02), body);
  soft(softBox([wide - 0.1, 0.44, 0.13], [0, 0.6, 0.075], 0.05), body);
  for (const s of [-1, 1])
    arm(
      draw,
      deep - 0.035,
      0.53,
      armWide,
      (g) => put(g.translate(s * (wide / 2 - armWide / 2), 0.13, 0.005)),
      body,
      cord
    );
  const each = inner / places;
  for (let k = 0; k < places; k++) {
    const x = (k - (places - 1) / 2) * each;
    const size: V3 = [each - 0.006, 0.165, deep - 0.2];
    const lie = placed([x, SEAT - 0.077, deep / 2 + 0.085]);
    soft(lie(cushion(size, { sat: 0.03, edge: 0.62, seed: k * 3 + 1 })), seat);
    soft(lie(piping([size[0] * 0.985, 0, size[2] * 0.985])), cord);
    const tall: V3 = [each - 0.012, 0.18, 0.42];
    // Its middle pressed in, and leaning a little to one side of straight.
    const stand = placed([x, 0.7, 0.215], Math.PI / 2 - 0.2, 0, k % 2 ? 0.022 : -0.015);
    soft(stand(cushion(tall, { sat: 0.022, edge: 0.42, seed: k * 5 + 2 })), back);
    soft(stand(piping([tall[0] * 0.985, 0, tall[2] * 0.985])), cord);
  }
  for (const sx of [-1, 1])
    for (const z of [0.07, deep - 0.09]) {
      const foot: V3 = [sx * (wide / 2 - 0.08), floor + 0.015, z];
      draw('oak', put(turned(foot, 0.015, 0.024, 0.11, 8)), '#6a4a2e');
      draw('metal', put(turned([foot[0], floor, z], 0.016, 0.015, 0.018, 8)), '#b08d57');
    }
}

/** A loose cushion thrown on a seat: dented along its top edge where it was plumped. */
export function drawScatter(draw: Draw, put: Put, size: number, colour: string, cord: string) {
  const all: V3 = [size, 0.13, size];
  draw('fabric', put(cushion(all, { edge: 0.12, sat: 0.012, seed: 4, cells: [6, 6] })), colour);
  draw('fabric', put(piping([size * 0.985, 0, size * 0.985])), cord);
}

/**
 * A curtain drawn back along z under a rail at `rail`, about its own middle: cut
 * wide, so it hangs in deep folds of unequal width, held in by a tie and open
 * again below. Seen from both sides.
 */
export function drawGatheredCurtain(
  draw: Draw,
  { at: [cx, floor, cz], rail, wide }: { at: V3; rail: number; wide: number },
  [cloth, tie]: readonly [string, string]
) {
  const FOLDS = 7;
  const ACROSS = FOLDS * 5;
  const TIE = 1.12;
  const HEM = floor + 0.07;
  const top = rail - 0.05;
  const heights = [
    HEM,
    HEM + 0.035,
    HEM + 0.045,
    0.36,
    0.7,
    0.96,
    TIE - 0.03,
    TIE + 0.03,
    1.24,
    1.5,
    1.9,
    top,
  ];
  /** Where along the gathering a thread is, and how far round its fold. */
  const fold = (s: number) => s * FOLDS + 0.32 * Math.sin(s * 9.1 + 0.5) + 0.2 * Math.sin(s * 17.3);
  const at = (s: number, y: number): V3 => {
    const below = clamp((TIE - y) / (TIE - HEM), 0, 1);
    const above = clamp((y - TIE) / (top - TIE), 0, 1);
    const drawn =
      y < TIE ? lerp(0.4, 0.94, below ** 0.62) : lerp(0.4, 1, smoothstep(above, 0, 0.62));
    const phase = fold(s) * Math.PI * 2;
    const size = 0.7 + 0.6 * steady(Math.floor(fold(s) + 0.25), 3);
    const deep = (y < TIE ? lerp(0.034, 0.07, below ** 0.7) : lerp(0.034, 0.066, above)) * size;
    // Each fold wanders a little as it falls.
    const sway = 0.012 * Math.sin(y * 3.1 + s * 6) * (1 - above);
    return [
      cx + deep * Math.sin(phase) + (y < TIE ? 0.35 : 0.2) * 0.02 * Math.sin(phase * 2 + y * 4),
      y,
      cz + (s - 0.5) * wide * drawn + sway,
    ];
  };
  const position: number[] = [];
  const tint: number[] = [];
  const index: number[] = [];
  const row = ACROSS + 1;
  for (const face of [1, -1])
    for (const [r, y] of heights.entries())
      for (let i = 0; i <= ACROSS; i++) {
        const s = i / ACROSS;
        const [x, h, z] = at(s, y);
        const out = Math.sin(fold(s) * Math.PI * 2) * face;
        position.push(x + face * 0.0012, h, z);
        // Light hardly reaches the bottom of a fold; the hem's two rows are its stitching.
        tint.push(
          (0.86 + 0.2 * out) * (r === 1 || r === 2 ? 0.8 : 1) * (r === 6 || r === 7 ? 0.8 : 1)
        );
      }
  for (const [n, face] of [1, -1].entries())
    for (let r = 0; r < heights.length - 1; r++)
      for (let i = 0; i < ACROSS; i++) {
        const a = n * row * heights.length + r * row + i;
        const [b, c, d] = [a + 1, a + row, a + row + 1];
        // +x is the outside of the first sheet: z runs along, y up.
        if (face > 0) index.push(a, c, b, b, c, d);
        else index.push(a, b, c, b, d, c);
      }
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 1));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((position.length / 3) * 2), 2));
  g.computeVertexNormals();
  draw('fabric', g, cloth);
  // A glider and its hook at the crest of every fold.
  for (let k = 0; k < FOLDS; k++) {
    let s = 0;
    for (let i = 0; i <= ACROSS; i++) if (fold(i / ACROSS) <= k + 0.25) s = i / ACROSS;
    const [, , z] = at(s, top);
    draw(
      'satin',
      new THREE.BoxGeometry(0.016, 0.018, 0.012).translate(cx, rail - 0.025, z),
      '#f1f1ec'
    );
    draw('metal', bar([cx, rail - 0.03, z], [cx, top - 0.012, z], 0.0022, 4, true), '#c4ccd2');
  }
  // The tie, a soft band pulled round it, and its tail.
  const band = Array.from({ length: 12 }, (_, i): V3 => {
    const a = (i / 12) * Math.PI * 2;
    return [
      cx + 0.045 * Math.cos(a),
      TIE + 0.012 * Math.cos(a),
      cz + (wide * 0.21 + 0.012) * Math.sin(a),
    ];
  });
  const loop = bentBar(band, 0.012, 16, 5, true);
  const p = loop.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setY(i, TIE + (p.getY(i) - TIE) * 1.9);
  loop.computeVertexNormals();
  draw('fabric', loop, tie);
}

/** Paint worn through to the wood along a chair's shell: bare ply at every edge. */
function backLeaf(w: number, h: number, thick: number, hollow: number, grow: number) {
  const g = new THREE.BoxGeometry(w + grow, h + grow, thick, 6, 2, 1);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [u, v] = [p.getX(i) / ((w + grow) / 2), p.getY(i) / ((h + grow) / 2)];
    const corner = Math.max(0, Math.abs(u) - 0.72) / 0.28;
    p.setY(i, p.getY(i) * (1 - 0.13 * corner * corner * Math.abs(v)));
    p.setX(i, p.getX(i) * (1 - 0.05 * v * v));
    p.setZ(i, p.getZ(i) - hollow * (1 - u * u));
  }
  g.computeVertexNormals();
  return g;
}

/** An uneven patch, flat, of `n` corners. */
function patch(rx: number, ry: number, seed: number, n = 8): THREE.BufferGeometry {
  const at: number[] = [0, 0, 0];
  const index: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = 0.62 + 0.5 * steady(i, seed);
    at.push(rx * r * Math.cos(a), ry * r * Math.sin(a), 0);
    index.push(0, i + 1, ((i + 1) % n) + 1);
  }
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((n + 1) * 2), 2));
  g.computeVertexNormals();
  return g;
}

/**
 * The painted shells of a dining chair (its frame is `drawDiningChair`'s): moulded
 * ply, the paint gone from its edges and from where a hand takes hold of the back,
 * and a flat cushion that has been sat on.
 */
export function drawWornChairShells(draw: Draw, shell: string, seed: number) {
  // Pale as raw birch is: under these lamps a yellow one is an orange line round the chair.
  const PLY = '#d8cbb6';
  draw('oak', softBox([0.444, 0.024, 0.424], [0, 0.4585, 0.004], 0.011), PLY);
  draw('satin', softBox([0.432, 0.036, 0.412], [0, 0.4585, 0.004], 0.012), shell);
  const pad = cushion([0.4, 0.05, 0.38], { sat: 0.009, edge: 0.4, seed, cells: [4, 4] });
  draw('fabric', placed([0, 0.492, 0.012], 0, 0.02 * (steady(seed, 1) - 0.5) * 6)(pad), '#e4d8c2');
  const lean = placed([0, 0.705, -0.193], -0.215);
  draw('oak', lean(backLeaf(0.43, 0.27, 0.012, 0.026, 0.002)), PLY);
  draw('satin', lean(backLeaf(0.43, 0.27, 0.02, 0.026, -0.006)), shell);
  // Where the back is pulled out by: one side of the top edge, front and behind.
  const hand = (steady(seed, 7) - 0.5) * 0.2;
  const set = (x: number) => -0.026 * (1 - (x / 0.215) ** 2);
  for (const [x, y, rx, ry, k] of [
    [hand, 0.122, 0.055, 0.012, 1],
    [hand + 0.07, 0.126, 0.03, 0.007, 2],
    [-0.19, -0.03, 0.009, 0.04, 3],
    [0.192, 0.05, 0.008, 0.03, 4],
  ])
    for (const face of [1, -1]) {
      const mark = patch(rx, ry, seed * 7 + k + face);
      const p = mark.getAttribute('position');
      for (let i = 0; i < p.count; i++) p.setZ(i, set(p.getX(i) + x));
      if (face < 0) {
        const order = mark.index!;
        for (let i = 0; i < order.count; i += 3) {
          const keep = order.getX(i + 1);
          order.setX(i + 1, order.getX(i + 2));
          order.setX(i + 2, keep);
        }
      }
      mark.computeVertexNormals();
      draw('oak', lean(mark.translate(x, Math.min(y, 0.1265 - ry * 0.5), face * 0.0106)), PLY);
    }
}

/** Paint worn off a cupboard's door: down its opening edge, round its pull, along its foot. */
export function drawDoorWear(
  draw: Draw,
  {
    x0,
    x1,
    y0,
    y1,
    z,
    pull,
  }: { x0: number; x1: number; y0: number; y1: number; z: number; pull: readonly [number, number] },
  seed: number
) {
  // The undercoat, not the board: oak's own print is orange, and read as chips stuck to the door.
  const under = '#a6b5a0';
  const mark = (x: number, y: number, rx: number, ry: number, k: number) =>
    draw('satin', patch(rx, ry, seed * 11 + k).translate(x, y, z), under);
  const edge = pull[0] > (x0 + x1) / 2 ? x1 - 0.004 : x0 + 0.004;
  const inward = edge > pull[0] ? -1 : 1;
  mark(edge + inward * 0.003, pull[1] - 0.02, 0.005, 0.07 + 0.03 * steady(seed, 1), 1);
  mark(edge + inward * 0.002, y0 + 0.05, 0.0035, 0.04, 2);
  for (let i = 0; i < 2; i++)
    mark(
      lerp(x0 + 0.05, x1 - 0.05, steady(seed, 3 + i)),
      y0 + 0.0065,
      0.03 + 0.02 * steady(seed, i),
      0.0045,
      4 + i
    );
  mark(edge + inward * 0.004, y1 - 0.008, 0.007, 0.006, 8);
}

/** A work jacket hung over the back of a dining chair, in the chair's own frame. */
export function drawJacket(draw: Draw, colour: string, lining: string) {
  const COLS = 10;
  // Down the front of the back, over its top, and down behind: distance along, forward, height.
  const line: readonly [number, number, number][] = [
    [0, -0.137, 0.56],
    [0.35, -0.158, 0.66],
    [0.7, -0.183, 0.78],
    [0.95, -0.206, 0.86],
    [1, -0.247, 0.875],
    [1.05, -0.291, 0.86],
    [1.35, -0.282, 0.74],
    [1.7, -0.262, 0.6],
    [2, -0.256, 0.46],
    [2.2, -0.262, 0.36],
  ];
  const sheet = (out: number, colourOf: string, flip: boolean) => {
    const at: number[] = [];
    const tint: number[] = [];
    const index: number[] = [];
    for (const [k, [, z, y]] of line.entries())
      for (let i = 0; i <= COLS; i++) {
        const u = (i / COLS) * 2 - 1;
        const over = clamp((k - 4) / 5, 0, 1);
        const half = lerp(0.225, 0.262, over) * (k < 4 ? lerp(0.86, 1, k / 4) : 1);
        const folds = 0.011 * over * Math.sin(u * 8.5 + k * 0.5) + 0.006 * Math.sin(u * 15 + 1 + k);
        const hollow = 0.024 * (1 - u * u) * (k < 9 ? 1 : 0.7);
        at.push(
          u * half,
          y - 0.02 * u * u - (k === 9 ? 0.012 * Math.sin(u * 7) : 0),
          z - hollow + (k < 4 ? 1 : -1) * (folds + 0.006) + out
        );
        tint.push(0.92 + 9 * folds + 0.08 * steady(i, k));
      }
    for (let k = 0; k < line.length - 1; k++)
      for (let i = 0; i < COLS; i++) {
        const a = k * (COLS + 1) + i;
        const [b, c, d] = [a + 1, a + COLS + 1, a + COLS + 2];
        if (flip) index.push(a, c, b, b, c, d);
        else index.push(a, b, c, b, d, c);
      }
    const g = new THREE.BufferGeometry().setIndex(index);
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 1));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((at.length / 3) * 2), 2));
    g.computeVertexNormals();
    draw('fabric', g, colourOf);
  };
  sheet(0, colour, false);
  sheet(0, lining, true);
  // The collar stands along the top; the sleeves hang down behind.
  draw(
    'fabric',
    bentBar(
      [
        [-0.1, 0.862, -0.268],
        [-0.05, 0.884, -0.284],
        [0.05, 0.884, -0.284],
        [0.1, 0.862, -0.268],
      ],
      0.015,
      8,
      6
    ),
    '#35454f'
  );
  for (const s of [-1, 1]) {
    const sleeve = bentBar(
      [
        [s * 0.215, 0.835, -0.272],
        [s * 0.262, 0.76, -0.292],
        [s * 0.272, 0.6, -0.3],
        [s * 0.258, 0.42, -0.306],
        [s * 0.25, 0.32, -0.298],
      ],
      0.041,
      8,
      6
    );
    const p = sleeve.getAttribute('position');
    const tint = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) {
      // Flat with nobody in it, and rumpled at the elbow.
      p.setZ(i, -0.293 + (p.getZ(i) + 0.293) * 0.62);
      const rumple = Math.sin(p.getY(i) * 95 + s) * Math.exp(-(((p.getY(i) - 0.6) / 0.09) ** 2));
      p.setX(i, p.getX(i) + 0.005 * rumple);
      tint[i] = 0.93 + 0.12 * rumple;
    }
    sleeve.setAttribute('tint', new THREE.BufferAttribute(tint, 1));
    sleeve.computeVertexNormals();
    draw('fabric', sleeve, colour);
    draw(
      'fabric',
      ring([0, 0, 0], 0.03, 0.008, 10)
        .scale(1.25, 1.6, 0.75)
        .translate(s * 0.25, 0.318, -0.295),
      lining
    );
  }
}

/** An enamel jug on `at`, white with a blue rim, and what was picked for it this morning. */
export function drawJugOfFlowers(draw: Draw, at: V3) {
  const [x, y, z] = at;
  const enamel = '#f3efe4';
  const rim = '#2f4f7d';
  draw(
    'satin',
    lathe(
      at,
      [
        [0, 0],
        [0.05, 0],
        [0.054, 0.006],
        [0.058, 0.035],
        [0.056, 0.075],
        [0.044, 0.115],
        [0.041, 0.135],
        [0.047, 0.158],
        [0.044, 0.158],
        [0.038, 0.135],
        [0.036, 0.12],
        [0, 0.12],
      ],
      14
    ),
    enamel
  );
  draw('satin', ring([x, y + 0.158, z], 0.0465, 0.0032, 14), rim);
  draw('satin', ring([x, y + 0.004, z], 0.0515, 0.0026, 14), rim);
  draw(
    'satin',
    bentBar(
      [
        [x + 0.044, y + 0.146, z],
        [x + 0.078, y + 0.142, z],
        [x + 0.088, y + 0.1, z],
        [x + 0.058, y + 0.052, z],
      ],
      0.005,
      10,
      6
    ),
    rim
  );
  // The lip it pours from.
  draw(
    'satin',
    new THREE.ConeGeometry(0.018, 0.03, 8, 1, true).rotateZ(2.5).translate(x - 0.05, y + 0.15, z),
    enamel
  );
  const kinds = [
    { petal: '#f6f1e2', eye: '#dda52c', petals: 9, long: 0.026, wide: 0.0115, cup: 0.12 },
    { petal: '#e2b13a', eye: '#7a4a22', petals: 8, long: 0.023, wide: 0.0135, cup: 0.3 },
    { petal: '#c9563f', eye: '#33241d', petals: 6, long: 0.026, wide: 0.026, cup: 0.7 },
  ];
  const up = new THREE.Vector3(0, 1, 0);
  for (let k = 0; k < 9; k++) {
    const a = k * 2.39996 + 0.4;
    const lean = k === 0 ? 0.1 : 0.34 + 0.4 * steady(k, 5);
    const long = 0.21 + 0.075 * steady(k, 9) - 0.05 * lean;
    const from: V3 = [x + 0.018 * Math.cos(a), y + 0.122, z + 0.018 * Math.sin(a)];
    const reach = long * Math.sin(lean);
    const tip = new THREE.Vector3(
      x + (0.02 + reach) * Math.cos(a),
      y + 0.12 + long * Math.cos(lean) * 0.8,
      z + (0.02 + reach) * Math.sin(a)
    );
    const middle: V3 = [
      x + (0.026 + reach * 0.32) * Math.cos(a),
      lerp(from[1], tip.y, 0.55),
      z + (0.026 + reach * 0.32) * Math.sin(a),
    ];
    draw('foliage', bentBar([from, middle, [tip.x, tip.y, tip.z]], 0.0019, 4, 3), '#55793a');
    const kind = kinds[k % 3];
    const face = new THREE.Quaternion().setFromUnitVectors(
      up,
      new THREE.Vector3(Math.cos(a) * lean * 1.3, 1, Math.sin(a) * lean * 1.3).normalize()
    );
    const seat = (g: THREE.BufferGeometry) =>
      g.applyQuaternion(face).translate(tip.x, tip.y, tip.z);
    for (let n = 0; n < kind.petals; n++) {
      const turn = (n / kind.petals) * Math.PI * 2 + 0.2 * steady(n, k);
      const petal = leaf(
        kind.long * (0.9 + 0.2 * steady(n, k + 2)),
        kind.wide,
        0.1 - kind.cup * 0.2,
        0.12,
        2
      )
        .rotateZ(kind.cup)
        .translate(0.004, 0, 0)
        .rotateY(turn);
      draw('foliage', seat(petal), kind.petal);
    }
    draw(
      'foliage',
      seat(new THREE.IcosahedronGeometry(1, 0).scale(0.008, 0.0055, 0.008).translate(0, 0.0015, 0)),
      kind.eye
    );
    // One leaf partway up most stems, and some at the mouth.
    if (k % 3 !== 1)
      draw(
        'foliage',
        leaf(0.052, 0.017, 0.4, 0.3)
          .rotateZ(0.5)
          .rotateY(-a + 0.9)
          .translate(...middle),
        '#5f9445'
      );
    if (k % 2 === 0)
      draw(
        'foliage',
        leaf(0.068, 0.026, 0.55, 0.3)
          .rotateZ(0.35)
          .rotateY(-a + 2)
          .translate(x + 0.03 * Math.cos(a - 2), y + 0.155, z + 0.03 * Math.sin(a - 2)),
        '#4a7d3a'
      );
  }
}
