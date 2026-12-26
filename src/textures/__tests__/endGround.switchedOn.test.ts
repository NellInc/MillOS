import { beforeAll, describe, expect, it, vi } from 'vitest';

// The relief of the yard's tarmac and the lie of its setts, with endGround on.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=D20,endGround'));

let normal: typeof import('../tarmacNormal');
let paving: typeof import('../yardPaving');
beforeAll(async () => {
  normal = await import('../tarmacNormal');
  paving = await import('../yardPaving');
}, 60_000);

describe('the ground close to (endGround)', () => {
  it('sets flat chippings that lean little and meet across the tile', () => {
    const size = 256;
    const data = normal.generateTarmacNormal(size).image.data as Uint8Array;
    const slope = (x: number, y: number) => {
      const o = (y * size + x) * 4;
      return [data[o] / 127.5 - 1, data[o + 1] / 127.5 - 1];
    };
    let lean = 0;
    let inside = 0;
    let seam = 0;
    for (let y = 0; y < size; y += 1)
      for (let x = 0; x < size; x += 1) {
        const [a, b] = slope(x, y);
        lean += a * a + b * b;
        const [c, d] = slope((x + 1) % size, y);
        const step = Math.hypot(a - c, b - d);
        if (x === size - 1) seam += step / size;
        else inside += step / (size * (size - 1));
      }
    const rms = Math.sqrt(lean / (size * size));
    expect(rms).toBeGreaterThan(0.12);
    expect(rms).toBeLessThan(0.42);
    // No line where one tile meets the next.
    expect(seam).toBeLessThan(inside * 1.35);
  });

  it('lays the setts to a line', () => {
    const { rough } = paving.paintYardPaving();
    const size = Math.sqrt(rough.length / 4);
    const { setts, metres } = paving.YARD_SHEET;
    const px = size / metres;
    for (const course of [6, 14, 22]) {
      const joint = Math.round((setts.from + course * 0.125) * px);
      let sum = 0;
      let square = 0;
      let count = 0;
      for (let x = 0; x < size; x += 8) {
        // The joint is the roughest row near where it should be.
        let [at, most] = [0, -1];
        for (let y = joint - 5; y <= joint + 5; y += 1) {
          const value = rough[(y * size + x) * 4];
          if (value > most) [at, most] = [y - joint, value];
        }
        sum += at;
        square += at * at;
        count += 1;
      }
      const mean = sum / count;
      // Off its line by about a centimetre at most (a texel is under one).
      expect(Math.sqrt(square / count - mean * mean)).toBeLessThan(1.7);
    }
  });
});
