import type * as THREE from 'three';
import {
  createColorDataTexture,
  createLinearDataTexture,
  getTexture,
  hash,
} from '../utils/textureGenerator';

/**
 * THE MILL'S BRICK AT LIFE SIZE: an English mill's wall of 1900.
 *
 * Rows of stretchers (24 cm with the joint) and rows of headers (12 cm) take
 * turns, 8 cm a course, in 10 mm lime joints. One picture is 1.92 m wide and
 * 1.28 m high: eight stretchers by sixteen courses. Neighbours are a shade
 * apart, one brick in twenty is dark plum, and a few are pale.
 *
 * Any wall may use it: divide metres along the wall by `MILL_BRICK_SHEET.width`
 * and metres up it by `MILL_BRICK_SHEET.height`. Even courses (from the bottom)
 * are stretchers, with a joint at 0; the headers' joints lie 6 cm to its side.
 *
 * Free of React, materials and DOM: the startup bake worker draws it
 * (`sceneTextureRecipes.ts`).
 */
export const MILL_BRICK_SHEET = {
  width: 1.92,
  height: 1.28,
  courses: 16,
  stretcher: 0.24,
  header: 0.12,
} as const;

const SIZE = 512;
const RELIEF = 256;
const JOINT = 0.0095;

type Rgb = readonly [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as never;
const BASE = rgb('#956857');
const WARM = rgb('#a5765a');
const COOL = rgb('#845c55');
const PLUM = rgb('#5f4742');
const PALE = rgb('#b08a70');
const LIME = rgb('#a49a88');

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const step = (from: number, to: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
/** Smooth noise that meets itself at the sheet's edges: `nu` by `nv` cells to a sheet, -0.5 to 0.5. */
function cells(u: number, v: number, nu: number, nv: number, seed: number): number {
  const [x, y] = [u * nu, v * nv];
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [fx, fy] = [step(0, 1, x - i), step(0, 1, y - j)];
  const at = (a: number, b: number) =>
    hash((((a % nu) + nu) % nu) + seed * 57, (((b % nv) + nv) % nv) + seed * 131);
  return mix(mix(at(i, j), at(i + 1, j), fx), mix(at(i, j + 1), at(i + 1, j + 1), fx), fy) - 0.5;
}

interface Spot {
  /** Which brick. */
  readonly id: number;
  readonly row: number;
  /** Metres from the brick's edge: negative in the joint. */
  readonly inside: number;
  /** Metres below the lower edge of the course above: what shades a joint. */
  readonly under: number;
  readonly header: boolean;
}

/** What lies at (`u`, `v`) of the sheet, 0 to 1 across and up. */
export function millBrickAt(u: number, v: number): Spot {
  const { width, height, courses, stretcher, header } = MILL_BRICK_SHEET;
  const course = height / courses;
  const y = v * height;
  const row = Math.floor(y / course) % courses;
  const short = row % 2 === 1;
  const long = short ? header : stretcher;
  const x = (u * width + (short ? header / 2 : 0) + width) % width;
  const id = Math.floor(x / long) % Math.round(width / long);
  // Hand-made: no edge is quite straight, and the corners are a little round.
  const wave = cells(u, v, 96, 64, 3) * 0.0036;
  const [px, py] = [x - (id + 0.5) * long, y - (Math.floor(y / course) + 0.5) * course];
  const [hx, hy] = [(long - JOINT) / 2, (course - JOINT) / 2];
  const round = 0.005;
  const [dx, dy] = [Math.abs(px) - hx + round, Math.abs(py) - hy + round];
  const outside = Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0);
  return { id, row, inside: round - outside + wave, under: hy + JOINT - py, header: short };
}

/** The colours. */
export function millBrickMap(): THREE.DataTexture {
  return getTexture('mill-brick', () => {
    const data = new Uint8Array(SIZE * SIZE * 4);
    const texel = MILL_BRICK_SHEET.width / SIZE;
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const [u, v] = [(x + 0.5) / SIZE, (y + 0.5) / SIZE];
        const spot = millBrickAt(u, v);
        const at = (k: number) => hash(spot.id * 7 + k * 31, spot.row * 13 + k * 17);
        const grain = cells(u, v, 170, 128, 1) * 0.07 + cells(u, v, 58, 40, 2) * 0.07;
        // The firing: each brick its own shade, a little to orange or to plum.
        const hue = at(1);
        const plum = at(2) > (spot.header ? 0.945 : 0.965) ? 0.66 : 0;
        const pale = at(3) > 0.955 ? 0.3 : 0;
        const shade = 1 + (at(4) - 0.5) * 0.17 + grain;
        // Soot settles along the lower half of a face; the arris is worn paler.
        const soot = 1 - 0.07 * step(0.03, 0.075, spot.under);
        const worn = 1 + 0.05 * (1 - step(0.002, 0.008, spot.inside));
        const pit = cells(u, v, 230, 170, 5) > 0.41 ? 0.8 : 1;
        const face = step(-0.5 * texel, 0.6 * texel, spot.inside);
        // Lime, struck back a few millimetres, so the brick above shades its top.
        const lime =
          (0.93 + cells(u, v, 120, 90, 4) * 0.22) * mix(0.62, 1, step(0, JOINT * 0.8, spot.under));
        const i = (y * SIZE + x) * 4;
        for (const c of [0, 1, 2] as const) {
          const toned =
            hue < 0.5
              ? mix(BASE[c], WARM[c], (0.5 - hue) * 1.1)
              : mix(BASE[c], COOL[c], (hue - 0.5) * 1.3);
          const fired = mix(mix(toned, PALE[c], pale), PLUM[c], plum);
          const value = mix(LIME[c] * lime, fired * shade * soot * worn * pit, face);
          data[i + c] = Math.min(255, Math.max(0, Math.round(value)));
        }
        data[i + 3] = 255;
      }
    return createColorDataTexture(data, SIZE, SIZE);
  });
}

/** The faces' relief: joints 4 mm back, round arrises, no two bricks quite in one plane. */
export function millBrickNormal(): THREE.DataTexture {
  return getTexture('mill-brick-normal', () => {
    const n = RELIEF;
    const height = new Float32Array(n * n);
    const tilt = new Float32Array(n * n * 2);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const [u, v] = [(x + 0.5) / n, (y + 0.5) / n];
        const spot = millBrickAt(u, v);
        const k = y * n + x;
        height[k] = 0.004 * step(-0.003, 0.006, spot.inside) + 0.0011 * cells(u, v, 110, 76, 6);
        tilt[2 * k] = (hash(spot.id + 3, spot.row + 41) - 0.5) * 0.09;
        tilt[2 * k + 1] = (hash(spot.id + 29, spot.row + 7) - 0.5) * 0.09;
      }
    const data = new Uint8Array(n * n * 4);
    const [dx, dy] = [(2 * MILL_BRICK_SHEET.width) / n, (2 * MILL_BRICK_SHEET.height) / n];
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const at = (i: number, j: number) => height[((y + j + n) % n) * n + ((x + i + n) % n)];
        const k = y * n + x;
        const a = tilt[2 * k] - (at(1, 0) - at(-1, 0)) / dx;
        const b = tilt[2 * k + 1] - (at(0, 1) - at(0, -1)) / dy;
        const long = Math.hypot(a, b, 1);
        data[4 * k] = Math.round((a / long / 2 + 0.5) * 255);
        data[4 * k + 1] = Math.round((b / long / 2 + 0.5) * 255);
        data[4 * k + 2] = Math.round((1 / long / 2 + 0.5) * 255);
        data[4 * k + 3] = 255;
      }
    return createLinearDataTexture(data, n, n);
  });
}

const toLight = Float32Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
const toByte = (c: number) =>
  Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055));

/**
 * The picture's smaller copies, for a wall 15 m off and more. Where a course is
 * only two to four texels high its joints beat against the screen's own lines and
 * the wall fills with rings. So those copies are smoothed over one course: bricks
 * and patches keep their tone, and the ruled lines fade out before they can beat.
 */
export function quietMips(texture: THREE.DataTexture): THREE.DataTexture {
  if (texture.mipmaps.length) return texture;
  const { data, width } = texture.image as { data: Uint8Array; width: number };
  const colour = texture.colorSpace !== '';
  const read = (b: number) => (colour ? toLight[b] : b / 255);
  const write = (c: number) => (colour ? toByte(c) : Math.round(c * 255));
  let level = Float32Array.from({ length: width * width * 3 }, (_, i) =>
    read(data[Math.floor(i / 3) * 4 + (i % 3)])
  );
  const mipmaps = [{ data, width, height: width }];
  for (let n = width / 2; n >= 1; n /= 2) {
    const half = new Float32Array(n * n * 3);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++)
        for (let c = 0; c < 3; c++) {
          const at = (i: number, j: number) => level[((2 * y + j) * 2 * n + 2 * x + i) * 3 + c];
          half[(y * n + x) * 3 + c] = (at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1)) / 4;
        }
    level = half;
    const course = n / MILL_BRICK_SHEET.courses;
    const calm = course > 4 ? 0 : course > 2 ? 0.7 : 1;
    const out = new Uint8Array(n * n * 4);
    const span = Math.max(1, Math.round(course));
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        for (let c = 0; c < 3; c++) {
          let v = half[(y * n + x) * 3 + c];
          if (calm && span > 1) {
            let sum = 0;
            // A window one course wide, its two end texels counted half.
            for (let j = -span / 2; j <= span / 2; j++)
              for (let i = -span / 2; i <= span / 2; i++) {
                const weight =
                  (Math.abs(i) === span / 2 ? 0.5 : 1) * (Math.abs(j) === span / 2 ? 0.5 : 1);
                sum += weight * half[(((y + j + n) % n) * n + ((x + i + n) % n)) * 3 + c];
              }
            v = mix(v, sum / span ** 2, calm);
          }
          out[(y * n + x) * 4 + c] = Math.min(255, Math.max(0, write(v)));
        }
        out[(y * n + x) * 4 + 3] = 255;
      }
    mipmaps.push({ data: out, width: n, height: n });
  }
  texture.mipmaps = mipmaps as never;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

/** Both, for a material. */
export const millBrickMaps = () => ({
  map: quietMips(millBrickMap()),
  normalMap: quietMips(millBrickNormal()),
});
