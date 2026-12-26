import type * as THREE from 'three';
import {
  createColorDataTexture,
  fbmNoiseSigned,
  getTexture,
  hash,
} from '../utils/textureGenerator';
import { millFrontageMaps } from './brick';

/**
 * The hall's own brick pictures: the frontage's brick with its burnt bricks
 * lifted, and the same bricks under many coats of paint. `hallMasonry.ts` makes
 * the materials. Free of React, materials and DOM: the startup bake worker
 * draws them (`sceneTextureRecipes.ts`).
 */

/** A brick darker than `below` (its mean red, 0 to 255) goes `by` of the way to `to`. */
const LIFT = { below: 128, to: [150, 72, 50], by: 0.45 } as const;

/**
 * The frontage's brick picture with its burnt bricks lifted. On the gables, 20 m
 * up, a near-black brick gives the wall depth; beside a path it reads as a hole.
 */
export function hallBrickMap(): THREE.DataTexture {
  return getTexture('hall-brick', () => {
    const from = millFrontageMaps().map.image as unknown as { data: Uint8Array; width: number };
    const size = from.width,
      data = new Uint8Array(from.data),
      [across, up] = [32, 16];
    for (let row = 0; row < size / up; row++)
      for (let start = 0; start < size; start += across) {
        // The face inside the one-pixel joint; every other course is half a brick on.
        const face: number[] = [];
        for (let y = 1; y < up - 1; y++)
          for (let x = 1; x < across - 1; x++) {
            const along = (start + x + size - ((row % 2) * across) / 2) % size;
            face.push(((row * up + y) * size + along) * 4);
          }
        const mean = [0, 1, 2].map((c) => face.reduce((n, i) => n + data[i + c], 0) / face.length);
        if (mean[0] >= LIFT.below) continue;
        for (const i of face)
          for (const c of [0, 1, 2])
            data[i + c] = Math.min(255, data[i + c] + LIFT.by * (LIFT.to[c] - mean[c]));
      }
    return createColorDataTexture(data, size, size);
  });
}

/**
 * Many coats of paint over the same bricks: near white, so the vertex colours
 * give the paint. The joints read a little darker where the brush missed them,
 * and here and there a brick shows through thinner paint.
 */
export function hallPaintedBrickMap(): THREE.DataTexture {
  const size = 256,
    [across, up] = [32, 16];
  return getTexture('hall-painted-brick', () => {
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const row = Math.floor(y / up);
        const along = (x + (row % 2) * (across / 2)) % size;
        const [bx, by] = [along % across, y % up];
        const edge = Math.min(bx, across - 1 - bx, by, up - 1 - by);
        const brickAt = hash(Math.floor(along / across), row);
        const brush = fbmNoiseSigned((x / size) * 9 + 5, (y / size) * 34, 3) * 0.035;
        const joint = edge < 1 ? 0.12 : edge < 2 ? 0.035 : 0;
        const face = 0.965 + (brickAt - 0.5) * 0.05 - (brickAt > 0.93 ? 0.06 : 0);
        const i = (y * size + x) * 4;
        const v = face + brush - joint * (0.75 + brickAt * 0.4);
        // The brick's red comes through where the paint is thin.
        const warm = joint * 0.12 + (brickAt > 0.93 ? 0.015 : 0);
        data[i] = Math.round(255 * Math.min(1, v + warm));
        data[i + 1] = Math.round(255 * Math.min(1, v));
        data[i + 2] = Math.round(255 * Math.min(1, v - warm));
        data[i + 3] = 255;
      }
    return createColorDataTexture(data, size, size);
  });
}
