/**
 * Smaller copies of a printed sheet, for `texture.mipmaps`. The card makes its
 * own by averaging four pixels to one, again and again, which leaves small
 * letters soft long before they are too small to read. These are filtered with
 * a longer curve that keeps an edge an edge, in linear light, and each copy is
 * sharpened a little as it is stored. They cost the drawing nothing.
 */
import type { StampSheet } from './millStamps';

/** Three lobes of a sinc over twelve pixels, for exactly half the size. */
const HALF = (() => {
  const sinc = (x: number) => Math.sin(Math.PI * x) / (Math.PI * x);
  const raw = Array.from({ length: 12 }, (_, k) => {
    const x = (k - 5.5) / 2;
    return sinc(x) * sinc(x / 3);
  });
  const sum = raw.reduce((a, b) => a + b, 0);
  return Float32Array.from(raw, (v) => v / sum);
})();
const SHARPEN = 0.35;

const LINEAR = Float32Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
const STEPS = 8191;
const BYTE = Uint8Array.from({ length: STEPS + 1 }, (_, i) => {
  const c = i / STEPS;
  return Math.round((c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055) * 255);
});
const toByte = (light: number) => BYTE[Math.max(0, Math.min(STEPS, (light * STEPS + 0.5) | 0))];

/** Half as many pixels along one side; the other side stays. */
function halve(
  from: Float32Array,
  lines: number,
  count: number,
  lineStep: number,
  pixelStep: number,
  to: Float32Array,
  toLineStep: number,
  toPixelStep: number
) {
  const half = Math.max(1, count >> 1);
  for (let line = 0; line < lines; line++)
    for (let p = 0; p < half; p++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let k = 0; k < 12; k++) {
        const pixel = Math.max(0, Math.min(count - 1, p * 2 + k - 5));
        const at = line * lineStep + pixel * pixelStep;
        const weight = HALF[k];
        r += from[at] * weight;
        g += from[at + 1] * weight;
        b += from[at + 2] * weight;
      }
      const at = line * toLineStep + p * toPixelStep;
      to[at] = r;
      to[at + 1] = g;
      to[at + 2] = b;
    }
}

export function printMipmaps({ data, width, height }: StampSheet): StampSheet[] {
  const levels: StampSheet[] = [{ data, width, height }];
  let light = new Float32Array(width * height * 3);
  for (let i = 0, j = 0; i < data.length; i += 4)
    for (let c = 0; c < 3; c++) light[j++] = LINEAR[data[i + c]];
  let [w, h] = [width, height];
  while (w > 1 || h > 1) {
    const [nw, nh] = [Math.max(1, w >> 1), Math.max(1, h >> 1)];
    const across = new Float32Array(nw * h * 3);
    halve(light, h, w, w * 3, 3, across, nw * 3, 3);
    const next = new Float32Array(nw * nh * 3);
    halve(across, nw, h, 3, nw * 3, next, 3, nw * 3);
    const bytes = new Uint8Array(nw * nh * 4).fill(255);
    for (let y = 0; y < nh; y++) {
      const up = Math.max(0, y - 1) * nw;
      const down = Math.min(nh - 1, y + 1) * nw;
      for (let x = 0; x < nw; x++) {
        const left = Math.max(0, x - 1);
        const right = Math.min(nw - 1, x + 1);
        for (let c = 0; c < 3; c++) {
          const here = next[(y * nw + x) * 3 + c];
          const round =
            next[(up + x) * 3 + c] +
            next[(down + x) * 3 + c] +
            next[(y * nw + left) * 3 + c] +
            next[(y * nw + right) * 3 + c];
          bytes[(y * nw + x) * 4 + c] = toByte(here + SHARPEN * (here - round / 4));
        }
      }
    }
    levels.push({ data: bytes, width: nw, height: nh });
    [light, w, h] = [next, nw, nh];
  }
  return levels;
}
