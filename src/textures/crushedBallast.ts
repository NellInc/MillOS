import type * as THREE from 'three';
import {
  createColorDataTexture,
  createLinearDataTexture,
  getTexture,
  hash,
} from '../utils/textureGenerator';
import { markSurfaceSubstrate } from '../utils/worldSurface';

/**
 * CRUSHED STONE BALLAST (endStation), at life size: angular lumps of 3 to 6 cm
 * thrown down in two layers, each a plate broken at its own slant, the higher
 * lying over the lower. The first sheet laid them edge to edge, and read as cobbles.
 */
export const BALLAST_SHEET = 1.6;

const SIZE = 512;
const ACROSS = 30;

interface Stone {
  x: number;
  y: number;
  /** Sides as outward direction and distance, in cells. */
  sides: Float32Array;
  top: number;
  tiltX: number;
  tiltY: number;
  tint: number;
}

function stones(across: number, seed: number, lift: number): Stone[] {
  return Array.from({ length: across * across }, (_, k) => {
    const [i, j] = [k % across, Math.floor(k / across)];
    const h = (n: number) => hash(i * 3 + n * 71 + seed, j * 5 + n * 29 + seed * 3);
    const count = 4 + Math.floor(h(1) * 3);
    const size = 0.5 + 0.3 * h(2);
    const long = 0.68 + 0.42 * h(3);
    const turn = h(4) * Math.PI * 2;
    const sides = new Float32Array(count * 3);
    for (let s = 0; s < count; s++) {
      const a = turn + ((s + (h(10 + s) - 0.5) * 0.55) * Math.PI * 2) / count;
      const lean = Math.abs(Math.cos(a - turn));
      sides.set(
        [Math.cos(a), Math.sin(a), size * (0.78 + 0.3 * h(20 + s)) * (1 + (long - 1) * lean)],
        s * 3
      );
    }
    return {
      x: i + 0.5 + (h(5) - 0.5) * 0.7,
      y: j + 0.5 + (h(6) - 0.5) * 0.7,
      sides,
      top: lift + 0.5 * h(7),
      tiltX: (h(8) - 0.5) * 0.9,
      tiltY: (h(9) - 0.5) * 0.9,
      tint: h(30),
    };
  });
}

interface Bed {
  height: Float32Array;
  tint: Float32Array;
}
let bed: Bed | null = null;

function lay(): Bed {
  if (bed) return bed;
  const height = new Float32Array(SIZE * SIZE).fill(-0.35);
  const tint = new Float32Array(SIZE * SIZE).fill(-1);
  for (const [across, seed, lift] of [
    [ACROSS + 12, 11, -0.12],
    [ACROSS, 47, 0.18],
  ] as const) {
    const all = stones(across, seed, lift);
    for (const s of all) {
      const cell = SIZE / across;
      const reach = Math.ceil(cell * 1.15);
      const [cx, cy] = [s.x * cell, s.y * cell];
      for (let y = Math.floor(cy - reach); y <= cy + reach; y++)
        for (let x = Math.floor(cx - reach); x <= cx + reach; x++) {
          const dx = (x + 0.5 - cx) / cell;
          const dy = (y + 0.5 - cy) / cell;
          let inside = 9;
          for (let k = 0; k < s.sides.length; k += 3)
            inside = Math.min(inside, s.sides[k + 2] - dx * s.sides[k] - dy * s.sides[k + 1]);
          if (inside <= 0) continue;
          const h = s.top + dx * s.tiltX + dy * s.tiltY - 0.3 * Math.max(0, 1 - inside / 0.13);
          const at = ((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE);
          if (h <= height[at]) continue;
          height[at] = h;
          tint[at] = s.tint;
        }
    }
  }
  return (bed = { height, tint });
}

// Grey-brown whinstone and granite, with a pale lump here and there. sRGB, 0 to 255.
const STONES = [
  [122, 112, 100],
  [106, 98, 89],
  [137, 126, 112],
  [116, 101, 86],
  [94, 90, 86],
  [128, 113, 95],
  [158, 149, 136],
] as const;

export const crushedBallastMap = (): THREE.DataTexture =>
  getTexture('railway-crushed-ballast', () => {
    const { height, tint } = lay();
    const data = new Uint8Array(SIZE * SIZE * 4);
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const at = y * SIZE + x;
        const h = height[at];
        // What stands over a point keeps the sky off it.
        let over = 0;
        for (const [ox, oy] of [
          [5, 0],
          [-5, 0],
          [0, 5],
          [0, -5],
          [3, 3],
          [-3, 3],
          [3, -3],
          [-3, -3],
        ]) {
          const n = height[((y + oy + SIZE) % SIZE) * SIZE + ((x + ox + SIZE) % SIZE)];
          over += Math.max(0, n - h);
        }
        const open = 1 / (1 + over * 0.42);
        const t = tint[at];
        const c = t < 0 ? [70, 60, 50] : STONES[Math.floor(t * STONES.length * 0.9999)];
        const grain = 0.93 + 0.14 * hash(x, y);
        const own = 0.88 + 0.24 * ((t * 37) % 1);
        const k = grain * (t < 0 ? 0.6 : own) * (0.36 + 0.72 * open);
        const i = at * 4;
        for (let q = 0; q < 3; q++) data[i + q] = Math.max(0, Math.min(255, Math.round(c[q] * k)));
        data[i + 3] = 255;
      }
    const texture = markSurfaceSubstrate(createColorDataTexture(data, SIZE, SIZE), 'paving');
    texture.anisotropy = 8;
    return texture;
  });

export const crushedBallastNormal = (): THREE.DataTexture =>
  getTexture('railway-crushed-ballast-normal', () => {
    const { height } = lay();
    const data = new Uint8Array(SIZE * SIZE * 4);
    // One unit of height is about 2.6 cm of stone.
    const steep = 0.026 / ((2 * BALLAST_SHEET) / SIZE);
    const at = (x: number, y: number) => height[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const a = Math.max(-1.6, Math.min(1.6, (at(x - 1, y) - at(x + 1, y)) * steep));
        const b = Math.max(-1.6, Math.min(1.6, (at(x, y - 1) - at(x, y + 1)) * steep));
        const long = Math.hypot(a, b, 1);
        const i = 4 * (y * SIZE + x);
        data[i] = Math.round((a / long / 2 + 0.5) * 255);
        data[i + 1] = Math.round((b / long / 2 + 0.5) * 255);
        data[i + 2] = Math.round((1 / long / 2 + 0.5) * 255);
        data[i + 3] = 255;
      }
    // Both sheets are drawn, one after the other; the bed they came from is done with.
    bed = null;
    const texture = createLinearDataTexture(data, SIZE, SIZE);
    texture.anisotropy = 8;
    return texture;
  });
