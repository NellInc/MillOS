import type * as THREE from 'three';
import {
  createColorDataTexture,
  createLinearDataTexture,
  getTexture,
  hash,
} from '../utils/textureGenerator';
import { markSurfaceSubstrate } from '../utils/worldSurface';

/**
 * RIVERSIDE STATION'S ROOF AND PLATFORM FLOOR (finStation), at life size.
 *
 * The roof is small plain clay tiles, 16.5 cm wide, eleven to the course, laid
 * close: a course shows by the shade under its tails, never by a gap. The floor
 * is sawn stone in courses of three heights and slabs of four lengths, in sand
 * joints 8 mm wide.
 *
 * The station's walls wear the mill's own brick (`millBrick.ts`).
 */
export const ROOF_SHEET = { width: 4.62, height: 4.4, across: 28, up: 40 } as const;
export const FLAG_SHEET = 3.6;

const FLAG_ROWS: readonly { readonly high: number; readonly slabs: readonly number[] }[] = [
  { high: 0.45, slabs: [0.9, 0.6, 0.45, 0.9, 0.75] },
  { high: 0.6, slabs: [0.6, 0.9, 0.75, 0.45, 0.9] },
  { high: 0.5, slabs: [0.75, 0.45, 0.9, 0.9, 0.6] },
  { high: 0.6, slabs: [0.45, 0.9, 0.6, 0.75, 0.9] },
  { high: 0.45, slabs: [0.9, 0.75, 0.9, 0.6, 0.45] },
  { high: 0.5, slabs: [0.6, 0.45, 0.9, 0.75, 0.9] },
  { high: 0.5, slabs: [0.9, 0.9, 0.45, 0.6, 0.75] },
];
/** Each course starts this far on, so that no two joints meet in a cross. */
const FLAG_START = [0, 0.27, 0.71, 0.36, 0.98, 0.17, 0.55];
const JOINT = 0.008;

/** One slab's own ground, in metres of the sheet and clear of its joints: for a stone cut to measure. */
export const FLAG_FACE = { u: 0.36, v: 0.48, wide: 0.84, high: 0.54 } as const;

type Rgb = readonly [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as never;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const step = (from: number, to: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
/** Smooth noise that meets itself at the sheet's edges, -0.5 to 0.5. */
function cells(u: number, v: number, nu: number, nv: number, seed: number): number {
  const [x, y] = [u * nu, v * nv];
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [fx, fy] = [step(0, 1, x - i), step(0, 1, y - j)];
  const at = (a: number, b: number) =>
    hash((((a % nu) + nu) % nu) + seed * 57, (((b % nv) + nv) % nv) + seed * 131);
  return mix(mix(at(i, j), at(i + 1, j), fx), mix(at(i, j + 1), at(i + 1, j + 1), fx), fy) - 0.5;
}

/** Which slab lies at (`x`, `y`) metres of the sheet, and how far inside it (negative in a joint). */
export function platformFlagAt(x: number, y: number): { id: number; row: number; inside: number } {
  let foot = 0;
  let row = 0;
  while (row < FLAG_ROWS.length - 1 && y >= foot + FLAG_ROWS[row].high)
    foot += FLAG_ROWS[row++].high;
  const { high, slabs } = FLAG_ROWS[row];
  const along = (x + FLAG_START[row]) % FLAG_SHEET;
  let from = 0;
  let id = 0;
  while (id < slabs.length - 1 && along >= from + slabs[id]) from += slabs[id++];
  const inside = Math.min(along - from, from + slabs[id] - along, y - foot, foot + high - y);
  return { id, row, inside: inside - JOINT / 2 };
}

function normals(
  size: number,
  metres: readonly [number, number],
  height: (u: number, v: number) => number
): THREE.DataTexture {
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) h[y * size + x] = height((x + 0.5) / size, (y + 0.5) / size);
  const at = (x: number, y: number) => h[((y + size) % size) * size + ((x + size) % size)];
  const data = new Uint8Array(size * size * 4);
  const [dx, dy] = [(2 * metres[0]) / size, (2 * metres[1]) / size];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const a = (at(x - 1, y) - at(x + 1, y)) / dx;
      const b = (at(x, y - 1) - at(x, y + 1)) / dy;
      const long = Math.hypot(a, b, 1);
      const i = 4 * (y * size + x);
      data[i] = Math.round((a / long / 2 + 0.5) * 255);
      data[i + 1] = Math.round((b / long / 2 + 0.5) * 255);
      data[i + 2] = Math.round((1 / long / 2 + 0.5) * 255);
      data[i + 3] = 255;
    }
  const texture = createLinearDataTexture(data, size, size);
  texture.anisotropy = 8;
  return texture;
}

function colours(size: number, at: (u: number, v: number) => Rgb): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const c = at((x + 0.5) / size, (y + 0.5) / size);
      const i = 4 * (y * size + x);
      for (let k = 0; k < 3; k++) data[i + k] = Math.min(255, Math.max(0, Math.round(c[k])));
      data[i + 3] = 255;
    }
  const texture = createColorDataTexture(data, size, size);
  texture.anisotropy = 8;
  return texture;
}

const CLAY = rgb('#94533f');
const CLAY_WARM = rgb('#a45f43');
const CLAY_COOL = rgb('#7c4a40');

/** Where in its tile a point lies: `x` across, `y` from the tail up, both 0 to 1. */
function tileAt(u: number, v: number, across: number, up: number) {
  const course = v * up;
  const row = Math.floor(course) % up;
  const run = (u * across + (row % 2) / 2) % across;
  const id = Math.floor(run);
  return { id, row, x: run - id, y: course - Math.floor(course) };
}

export const stationRoofMap = (): THREE.DataTexture =>
  getTexture('station-plain-tiles', () => {
    const { across, up } = ROOF_SHEET;
    return colours(512, (u, v) => {
      const t = tileAt(u, v, across, up);
      const at = (k: number) => hash(t.id * 7 + k * 31, t.row * 13 + k * 17);
      const hue = at(1);
      const old = at(2) > 0.95 ? 0.86 : 1;
      const shade =
        (1 + (at(3) - 0.5) * 0.15) *
        old *
        (1 + cells(u, v, 90, 86, 1) * 0.09 + cells(u, v, 7, 7, 2) * 0.1) *
        // The tail of the course above keeps the light off the head of this one.
        mix(1, 0.56, step(0.8, 1, t.y)) *
        (1 + 0.07 * (1 - step(0.04, 0.14, t.y))) *
        // Laid touching: a hair of shade between neighbours.
        mix(0.8, 1, step(0, 0.075, Math.min(t.x, 1 - t.x)));
      return [0, 1, 2].map((c) => {
        const toned =
          hue < 0.5
            ? mix(CLAY[c], CLAY_WARM[c], (0.5 - hue) * 1.2)
            : mix(CLAY[c], CLAY_COOL[c], (hue - 0.5) * 1.4);
        return toned * shade;
      }) as unknown as Rgb;
    });
  });

/** A quarter of the colour sheet: every tile has the same shape. */
export const stationRoofNormal = (): THREE.DataTexture =>
  getTexture('station-plain-tiles-normal', () => {
    const [across, up] = [ROOF_SHEET.across / 2, ROOF_SHEET.up / 2];
    return normals(256, [ROOF_SHEET.width / 2, ROOF_SHEET.height / 2], (u, v) => {
      const t = tileAt(u, v, across, up);
      const side = step(0, 0.09, Math.min(t.x, 1 - t.x));
      return 0.009 * (1 - t.y) + 0.0022 * side + 0.0016 * Math.sin(Math.PI * t.x);
    });
  });

const STONE = rgb('#aba290');
const STONE_BUFF = rgb('#b3a486');
const STONE_GREY = rgb('#9c9a90');
const SAND = rgb('#7d7361');

export const platformFlagsMap = (): THREE.DataTexture =>
  getTexture('station-platform-flags', () =>
    markSurfaceSubstrate(
      colours(512, (u, v) => {
        const s = platformFlagAt(u * FLAG_SHEET, v * FLAG_SHEET);
        const at = (k: number) => hash(s.id * 11 + k * 29, s.row * 19 + k * 7);
        const hue = at(1);
        const shade =
          1 +
          (at(2) - 0.5) * 0.13 +
          cells(u, v, 150, 150, 1) * 0.05 +
          cells(u, v, 41, 29, 2) * 0.07 +
          cells(u, v, 9, 8, 3) * 0.07;
        // Feet keep the middle of a slab clean; dirt lies along its edges.
        const worn = mix(0.93, 1, step(0.004, 0.05, s.inside));
        const face = step(-0.0045, 0.0035, s.inside);
        return [0, 1, 2].map((c) => {
          const stone =
            hue < 0.5
              ? mix(STONE[c], STONE_BUFF[c], (0.5 - hue) * 1.5)
              : mix(STONE[c], STONE_GREY[c], (hue - 0.5) * 1.5);
          return mix(SAND[c] * (1 + cells(u, v, 120, 120, 4) * 0.2), stone * shade * worn, face);
        }) as unknown as Rgb;
      }),
      'paving'
    )
  );

export const platformFlagsNormal = (): THREE.DataTexture =>
  getTexture('station-platform-flags-normal', () =>
    normals(512, [FLAG_SHEET, FLAG_SHEET], (u, v) => {
      const s = platformFlagAt(u * FLAG_SHEET, v * FLAG_SHEET);
      return (
        0.0035 * step(-0.004, 0.008, s.inside) +
        0.0016 * cells(u, v, 60, 60, 5) +
        0.0008 * cells(u, v, 170, 170, 6)
      );
    })
  );
