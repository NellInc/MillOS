/**
 * What hangs on the staff room's pegs (`finRooms`): a hi-vis vest and a canvas bag, both
 * pulled up at the peg and falling in folds from it. Shapes only, in metres, about a peg:
 * +x out of the wall, y down from the peg's middle at nought, z along the wall.
 * `facilityGeometry.ts` bakes them into the room; a `tint` per corner darkens a fold.
 */
import * as THREE from 'three';
import { bentBar, type V3 } from './roomCraft';

type Draw = (key: 'fabric' | 'satin', geometry: THREE.BufferGeometry, colour: string) => void;
type Point = readonly [x: number, y: number, z: number, tint: number];

const { lerp, smoothstep } = THREE.MathUtils;

/** A sheet through rows of points; `flip` turns its face the other way. */
function sheet(rows: readonly (readonly Point[])[], flip = false): THREE.BufferGeometry {
  const at: number[] = [];
  const tint: number[] = [];
  const index: number[] = [];
  const n = rows[0].length;
  for (const row of rows)
    for (const [x, y, z, shade] of row) {
      at.push(x, y, z);
      tint.push(shade);
    }
  for (let k = 0; k < rows.length - 1; k++)
    for (let i = 0; i < n - 1; i++) {
      const a = k * n + i;
      const [b, c, d] = [a + 1, a + n, a + n + 1];
      if (flip) index.push(a, c, b, b, c, d);
      else index.push(a, b, c, b, d, c);
    }
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 1));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((at.length / 3) * 2), 2));
  g.computeVertexNormals();
  return g;
}

/** A waistcoat of net on its loop: shoulders fallen in, the front hanging open. */
export function drawPeggedVest(draw: Draw, at: V3, colour: string, inside: string, band: string) {
  const COLS = 26;
  /** `down` 0 at the loop to 1 at the hem; `turn` from one front edge round the back to the other. */
  const point = (down: number, i: number): Point => {
    const turn = (i / COLS) * 2 - 1;
    // The opening is a vee at the neck and widens again towards the hem.
    const open = 0.13 + 0.2 * Math.exp(-((down / 0.16) ** 2)) + 0.12 * down;
    const a = turn * (Math.PI - open);
    // Pulled up to the peg, dropped over the shoulders, straight from there.
    const spread = lerp(0.028, 1, smoothstep(down, 0, 0.17)) * lerp(0.88, 1.06, down);
    const falls = smoothstep(down, 0.12, 0.8);
    const fold = Math.sin(a * 6.5 + 0.8) * 0.6 + Math.sin(a * 11 + 2.1 + down) * 0.4;
    const half = 0.118 * spread * (1 + 0.1 * falls * fold);
    const deep = lerp(0.016, 0.034, smoothstep(down, 0.02, 0.3)) * (1 + 0.38 * falls * fold);
    // The front is `a` near half a turn, the back lies on the wall.
    const out = 0.038 - Math.cos(a) * deep + 0.012 * down;
    const hem = 0.022 * Math.sin(a * 1.5 + 0.7) + 0.008 * fold;
    const sag = 0.03 * smoothstep(down, 0.05, 0.2) * Math.abs(Math.sin(a));
    return [
      at[0] + Math.max(0.006, out),
      at[1] + 0.012 - down * 0.6 - sag * (1 - down) - hem * down,
      at[2] + Math.sin(a) * half,
      0.84 + 0.16 * fold * falls + 0.1 * (1 - down),
    ];
  };
  const strip = (from: number, to: number, rows: number, flip = false) =>
    sheet(
      Array.from({ length: rows + 1 }, (_, k) =>
        Array.from({ length: COLS + 1 }, (_, i) => point(lerp(from, to, k / rows), i))
      ),
      flip
    );
  const bands: readonly (readonly [number, number])[] = [
    [0.47, 0.545],
    [0.74, 0.815],
  ];
  draw('fabric', strip(0, bands[0][0], 7, true), colour);
  draw('fabric', strip(bands[0][1], bands[1][0], 2, true), colour);
  draw('fabric', strip(bands[1][1], 1, 2, true), colour);
  for (const [from, to] of bands) draw('satin', strip(from, to, 1, true), band);
  draw('fabric', strip(0.04, 1, 6), inside);
}

/** A shopping bag with something in the bottom of it, hanging by both straps. */
export function drawSaggingBag(draw: Draw, at: V3, colour: string, foot: string, strap: string) {
  const COLS = 20;
  const MOUTH = 0.165;
  const point = (down: number, i: number): Point => {
    const a = (i / COLS) * Math.PI * 2;
    const belly = smoothstep(down, 0.1, 0.72);
    const round = Math.sqrt(Math.max(0, 1 - Math.max(0, (down - 0.8) / 0.2) ** 2));
    // Creases run down from where the straps are sewn on.
    const sewn = Math.cos(a * 2) * 0.5 + 0.5;
    const fold = Math.sin(a * 5 + 1.2) * (1 - 0.6 * belly);
    const half = lerp(0.092, 0.118, belly) * lerp(0.62, 1, round) * (1 + 0.03 * fold);
    const deep = lerp(0.014, 0.046, belly) * round + 0.003 + 0.004 * fold * (1 - belly);
    const mouth = 0.028 * Math.sin(a) ** 2 * (1 - belly);
    return [
      at[0] + Math.max(0.005, 0.034 + 0.008 * belly - Math.cos(a) * deep),
      at[1] - MOUTH - (0.022 - mouth) * (1 - down) - down * 0.31 - 0.012 * Math.sin(a) * down,
      at[2] + Math.sin(a) * half + 0.008 * down,
      0.86 +
        0.12 * fold * (1 - belly * 0.5) +
        0.05 * sewn -
        0.14 * Math.max(0, down - 0.75) * 4 * 0.5,
    ];
  };
  const strip = (from: number, to: number, rows: number) =>
    sheet(
      Array.from({ length: rows + 1 }, (_, k) =>
        Array.from({ length: COLS + 1 }, (_, i) => point(lerp(from, to, k / rows), i))
      ),
      true
    );
  draw('fabric', strip(0, 0.62, 6), colour);
  draw('fabric', strip(0.62, 1, 5), foot);
  const [x, y, z] = at;
  for (const [out, lean] of [
    [0.022, 0.004],
    [0.05, -0.004],
  ])
    draw(
      'fabric',
      bentBar(
        [
          [x + out, y - MOUTH - 0.045, z - 0.056],
          [x + out + 0.002, y - MOUTH + 0.03, z - 0.05],
          [x + 0.042, y - 0.03, z - 0.018 + lean],
          [x + 0.044, y + 0.013, z + lean],
          [x + 0.042, y - 0.03, z + 0.018 + lean],
          [x + out + 0.002, y - MOUTH + 0.03, z + 0.05],
          [x + out, y - MOUTH - 0.045, z + 0.056],
        ],
        0.0065,
        14,
        5
      ),
      strap
    );
}
