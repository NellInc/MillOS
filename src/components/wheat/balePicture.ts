/**
 * The straws of the round bales (`strawBale.ts`) as one small picture: the drum on its
 * left half, a coiled end and a strip of fringe on its right. A startup worker paints it
 * (`utils/startupTextureRecipes.ts`), so keep React, materials and stores out of here.
 */
import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import {
  createColorDataTexture,
  getTexture,
  hash,
  smoothNoise,
} from '../../utils/textureGenerator';

export const SIZE = 512;
export const HALF = SIZE / 2;
/** Rows of twine across the drum. */
const TWINE = 11;
/** Rows of the fringe, above the coiled end in the right half. */
export const FRINGE = 96;
/** ART finFields: the even coil goes when finFields is on for good. Its turns could be counted. */
const RAVELLED = artOn('finFields');

type Clip = readonly [x: number, y: number, w: number, h: number, wrap: boolean];
const DRUM: Clip = [0, 0, HALF, SIZE, true];
const END: Clip = [HALF, 0, HALF, HALF, false];
const TUFTS: Clip = [HALF, HALF + 8, HALF, FRINGE, false];

function paint(): Uint8Array<ArrayBuffer> {
  const light = new Float32Array(SIZE * SIZE).fill(0.3),
    grey = new Float32Array(SIZE * SIZE),
    cover = new Float32Array(SIZE * SIZE).fill(1);
  for (let y = HALF; y < SIZE; y++) for (let x = HALF; x < SIZE; x++) cover[y * SIZE + x] = 0;
  /** One straw, lit along its upper side, with its own thin shade beneath. */
  const lay = (
    [ox, oy, w, h, wrap]: Clip,
    x: number,
    y: number,
    angle: number,
    curl: number,
    length: number,
    wide: number,
    tone: number,
    old: number
  ) => {
    let a = angle;
    for (let step = 0; step < length; step++) {
      x += Math.cos(a);
      y += Math.sin(a);
      a += curl;
      const nx = -Math.sin(a),
        ny = Math.cos(a);
      for (let k = -1; k <= wide; k++) {
        const px = Math.round(x + nx * k);
        let py = Math.round(y + ny * k);
        if (wrap) py = (py + h) % h;
        if (px < 0 || py < 0 || px >= w || py >= h) continue;
        const i = (oy + py) * SIZE + ox + px;
        if (k < 0) light[i] *= 0.72;
        else {
          light[i] = tone * (1 - 0.14 * k);
          grey[i] = old;
          cover[i] = 1;
        }
      }
    }
  };
  const straws = 5200;
  for (let i = 0; i < straws; i++) {
    const front = i / straws;
    const x = hash(i, 901) * HALF,
      y = hash(i, 902) * SIZE;
    // Mostly round the drum, as it was wound, and some of it every way.
    const stray = hash(i, 903) > 0.86 ? 2.2 : 0.42;
    lay(
      DRUM,
      x,
      y,
      Math.PI / 2 + (hash(i, 904) - 0.5) * stray,
      (hash(i, 905) - 0.5) * 0.012,
      14 + 50 * hash(i, 906),
      hash(i, 907) > 0.7 ? 2 : 1,
      (0.36 + 0.42 * front + 0.24 * hash(i, 908)) * (0.84 + 0.32 * smoothNoise(x / 46, y / 90)),
      hash(i, 909)
    );
  }
  // Twine, drawn in tight enough to shade the straw beside it.
  for (let row = 0; row < TWINE; row++) {
    const x0 = ((row + 0.5) / TWINE) * HALF;
    for (let y = 0; y < SIZE; y++) {
      const x = Math.round(x0 + 1.6 * Math.sin((y / SIZE) * Math.PI * 4 + row * 2.3));
      for (let k = -4; k <= 4; k++) {
        const i = y * SIZE + Math.min(HALF - 1, Math.max(0, x + k));
        light[i] *= 0.62 + 0.095 * Math.min(4, Math.abs(k));
      }
      if (hash(row, 911 + (y >> 5)) > 0.16) light[y * SIZE + x] = 0.78 + 0.16 * ((y >> 1) & 1);
    }
  }
  // The end: the coil edge on, its turns a hand apart, round a ravelled heart. Pressed
  // and cut (finFields), the turns run into each other and only the straws still go round.
  const coils = 4600;
  for (let i = 0; i < coils; i++) {
    const front = i / coils;
    const r = Math.sqrt(hash(i, 921)) * HALF * 0.5,
      a = hash(i, 922) * Math.PI * 2;
    const heart = Math.max(0, 1 - r / 26);
    const turn = RAVELLED
      ? 0.25 + 0.65 * smoothNoise(9 + (Math.cos(a) * r) / 15, 9 + (Math.sin(a) * r) / 15)
      : 0.5 + 0.5 * Math.sin(r * 0.52 - a + 2.4 * smoothNoise(a * 2 + 9, r * 0.05));
    lay(
      END,
      HALF / 2 + Math.cos(a) * r,
      HALF / 2 + Math.sin(a) * r,
      a +
        Math.PI / 2 +
        (hash(i, 923) - 0.5) * ((RAVELLED ? 1.5 : 0.8) + heart * 4 + (hash(i, 926) > 0.85 ? 2 : 0)),
      1 / Math.max(14, r),
      5 + 17 * hash(i, 924),
      1,
      (0.22 + 0.3 * front + 0.2 * hash(i, 925)) * (0.4 + 0.74 * turn),
      hash(i, 927)
    );
  }
  for (let i = 0; i < 210; i++)
    lay(
      TUFTS,
      hash(i, 931) * HALF,
      0,
      Math.PI / 2 + (hash(i, 932) - 0.5) * 1.3,
      (hash(i, 933) - 0.5) * 0.03,
      26 + 66 * hash(i, 934) ** 2,
      1,
      0.62 + 0.36 * hash(i, 935),
      hash(i, 936)
    );
  const data = new Uint8Array(SIZE * SIZE * 4);
  // Shade, straw and sunlit straw, as they are seen; weathered straws are greyer.
  const tones = [
    [62, 44, 21],
    [176, 137, 74],
    [240, 212, 148],
  ];
  for (let i = 0; i < SIZE * SIZE; i++) {
    const t = Math.min(1.999, Math.max(0, cover[i] ? light[i] : 0.7) * 2);
    const from = tones[Math.floor(t)],
      to = tones[Math.floor(t) + 1];
    const mean = 0.75 + 0.25 * (1 - grey[i]);
    for (let k = 0; k < 3; k++) {
      const v = from[k] + (to[k] - from[k]) * (t % 1);
      const flat = (from[1] + (to[1] - from[1]) * (t % 1)) * 0.98;
      data[i * 4 + k] = v * mean + flat * (1 - mean);
    }
    data[i * 4 + 3] = cover[i] * 255;
  }
  return data;
}

export const baleTexture = (): THREE.DataTexture =>
  getTexture(RAVELLED ? 'straw-bale-v2' : 'straw-bale-v1', () => {
    const picture = createColorDataTexture(paint(), SIZE, SIZE);
    picture.name = 'straw-bale';
    picture.wrapS = THREE.ClampToEdgeWrapping;
    picture.wrapT = THREE.RepeatWrapping;
    picture.generateMipmaps = true;
    picture.minFilter = THREE.LinearMipmapLinearFilter;
    picture.magFilter = THREE.LinearFilter;
    picture.anisotropy = 8;
    return picture;
  });
