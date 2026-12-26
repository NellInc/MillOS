/**
 * Clay pavers in a herringbone between two header courses (art entry B23): the
 * brick path from the coach stop to the mill's front door. One sheet spans the
 * path's whole width, so a course follows the path round a bend.
 *
 * Colour, relief and roughness come from one height field, so a joint is dark,
 * sunk and rough in the same place. Free of React, materials and scene.
 */
import * as THREE from 'three';
import {
  createColorDataTexture,
  createLinearDataTexture,
  getTexture,
} from '../utils/textureGenerator';

/** Pixels across the path and along it; metres of each. */
const ACROSS = 512,
  ALONG = 1024;
export const BRICK_PATH_SHEET = { width: 1.92, length: 3.84 } as const;
/** 16 half bricks across: two for each header course and twelve of herringbone. */
const CELL = ACROSS / 16;

const cell = (x: number, y: number, seed: number): number => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const wrap = (v: number, n: number) => ((v % n) + n) % n;
/** Value noise that wraps on the sheet, features `size` pixels wide, drawn once for the whole of it. */
function noiseSheet(size: number, seed: number): Float32Array {
  const [nx, ny] = [ACROSS / size, ALONG / size];
  const lattice = new Float32Array(nx * ny);
  for (let i = 0; i < lattice.length; i++) lattice[i] = cell(i % nx, Math.floor(i / nx), seed);
  const out = new Float32Array(ACROSS * ALONG);
  for (let y = 0; y < ALONG; y++) {
    const gy = Math.floor(y / size),
      ty = y / size - gy,
      fy = ty * ty * (3 - 2 * ty);
    const [here, below] = [gy * nx, ((gy + 1) % ny) * nx];
    for (let x = 0; x < ACROSS; x++) {
      const gx = Math.floor(x / size),
        tx = x / size - gx,
        fx = tx * tx * (3 - 2 * tx),
        next = (gx + 1) % nx;
      const top = lattice[here + gx] + (lattice[here + next] - lattice[here + gx]) * fx;
      const foot = lattice[below + gx] + (lattice[below + next] - lattice[below + gx]) * fx;
      out[y * ACROSS + x] = top + (foot - top) * fy;
    }
  }
  return out;
}

/** Fired clays as display colours: mostly warm reds, a few plum and straw ones. */
const CLAYS = [
  [168, 92, 66],
  [178, 101, 70],
  [158, 82, 60],
  [186, 112, 78],
  [150, 78, 62],
  [172, 96, 74],
  [134, 74, 64],
  [192, 126, 88],
] as const;

/** The header courses: harder-fired and darker, so the path's edge reads from the gate. */
const HEADERS = [
  [122, 66, 56],
  [110, 60, 54],
  [132, 72, 58],
] as const;

/** The paver of each cell of the sheet: its box in cells, its number, and whether it is a header. */
interface Paver {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly foot: number;
  readonly colour: readonly number[];
  readonly tone: number;
  readonly lift: number;
}
function paverOf(cx: number, cy: number): Paver {
  const header = cx < 2 || cx > 13;
  let [left, top, wide, high] = [cx, cy, 1, 1];
  if (header) [left, wide] = [cx < 2 ? 0 : 14, 2];
  else {
    const turn = wrap(cx - cy, 4);
    if (turn < 2) [left, wide] = [cx - turn, 2];
    else [top, high] = [cy - (turn === 2 ? 1 : 0), 2];
  }
  const id = left * 131 + wrap(top, ALONG / CELL) + (wide > high ? 4096 : 0);
  const clays = header ? HEADERS : CLAYS;
  return {
    // A herringbone brick that runs under the header course is cut there.
    left: (header ? left : Math.max(2, left)) * CELL,
    right: (header ? left + 2 : Math.min(14, left + wide)) * CELL,
    top: top * CELL,
    foot: (top + high) * CELL,
    colour: clays[Math.floor(cell(id, 5, 11) * clays.length)],
    tone: 0.92 + (cell(id, 9, 23) - 0.5) * 0.2,
    lift: 1 + (cell(id, 3, 31) - 0.5) * 0.24,
  };
}

export function paintBrickPath() {
  const height = new Float32Array(ACROSS * ALONG);
  const colour = new Uint8Array(ACROSS * ALONG * 4);
  const rough = new Uint8Array(ACROSS * ALONG * 4);
  const normal = new Uint8Array(ACROSS * ALONG * 4);
  const [grains, edges, blotches, mosses] = [
    noiseSheet(4, 7),
    noiseSheet(8, 3),
    noiseSheet(32, 19),
    noiseSheet(64, 41),
  ];
  const pavers = Array.from({ length: (ACROSS / CELL) * (ALONG / CELL) }, (_, i) =>
    paverOf(i % (ACROSS / CELL), Math.floor(i / (ACROSS / CELL)))
  );
  const byte = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);
  for (let y = 0; y < ALONG; y++)
    for (let x = 0; x < ACROSS; x++) {
      const i = y * ACROSS + x;
      const paver = pavers[Math.floor(y / CELL) * (ACROSS / CELL) + Math.floor(x / CELL)];
      const edge = Math.min(
        x + 0.5 - paver.left,
        paver.right - x - 0.5,
        y + 0.5 - paver.top,
        paver.foot - y - 0.5
      );
      const grain = grains[i],
        blotch = blotches[i];
      // Edges a little uneven, corners a little worn.
      const inside = (edge - 1.5 - edges[i] * 1.6) / 2.4;
      const body = inside < 0 ? 0 : inside > 1 ? 1 : inside;
      // The path is trodden along its middle, and moss keeps to its edges.
      const middle = 1 - Math.abs((x + 0.5) / ACROSS - 0.5) * 2;
      const speck = grain > 0.86 ? -0.12 : grain < 0.1 ? 0.07 : (grain - 0.5) * 0.07;
      const tone = paver.tone + (blotch - 0.5) * 0.14 + middle * 0.05 + speck;
      const moss = Math.max(0, mosses[i] - 0.35 - middle * 0.55) * 1.5;
      const dark = (0.8 + grain * 0.3) * (1 - body),
        light = tone * body;
      colour[i * 4] = byte((118 - moss * 70) * dark + paver.colour[0] * light);
      colour[i * 4 + 1] = byte((104 - moss * 24) * dark + paver.colour[1] * light);
      colour[i * 4 + 2] = byte((84 - moss * 58) * dark + paver.colour[2] * light);
      height[i] = body * paver.lift + (grain - 0.5) * 0.12;
      const ro = 255 * (0.95 - body * (0.17 + middle * 0.07 + (blotch - 0.5) * 0.1));
      rough[i * 4] = rough[i * 4 + 1] = rough[i * 4 + 2] = ro;
      colour[i * 4 + 3] = rough[i * 4 + 3] = normal[i * 4 + 3] = 255;
    }
  for (let y = 0; y < ALONG; y++) {
    const [up, here, down] = [(y + ALONG - 1) % ALONG, y, (y + 1) % ALONG].map((v) => v * ACROSS);
    for (let x = 0; x < ACROSS; x++) {
      const i = (here + x) * 4;
      const dx =
        (height[here + ((x + ACROSS - 1) % ACROSS)] - height[here + ((x + 1) % ACROSS)]) * 0.9;
      const dy = (height[up + x] - height[down + x]) * 0.9;
      const long = 127.5 / Math.sqrt(dx * dx + dy * dy + 1);
      normal[i] = 127.5 + dx * long;
      normal[i + 1] = 127.5 + dy * long;
      normal[i + 2] = 127.5 + long;
    }
  }
  return { colour, normal, rough };
}

export function brickPathMaps() {
  let painted: ReturnType<typeof paintBrickPath> | undefined;
  const sheet = () => (painted ??= paintBrickPath());
  const finish = (texture: THREE.DataTexture) => {
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.anisotropy = 8;
    return texture;
  };
  return {
    map: getTexture('brick-path-v1', () =>
      finish(createColorDataTexture(sheet().colour, ACROSS, ALONG))
    ),
    normalMap: getTexture('brick-path-normal-v1', () =>
      finish(createLinearDataTexture(sheet().normal, ACROSS, ALONG))
    ),
    roughnessMap: getTexture('brick-path-rough-v1', () =>
      finish(createLinearDataTexture(sheet().rough, ACROSS, ALONG))
    ),
  };
}
