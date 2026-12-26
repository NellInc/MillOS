/**
 * The grass beside the road tunnels' mouths (endFarm). It was planted with
 * twelve-sided lumps, bare golden balls and firs made of three cones, one of
 * them through the post of the headroom sign. What grows on a road's dry bank is
 * gorse in flower, heather and bramble round a few stones that were dug out of the
 * cutting, and nothing stands before a sign.
 */
import type { GardenPlot } from '../garden/gardenPlot';
import { fieldStone } from '../garden/fieldStone';
import { SPECIES } from '../garden/plantMarks';
import { roadRidgeAt } from '../../constants/roadRidge';

/** Metres out from the road's middle, metres out from the portal, size. */
const GORSE = [
  [11.1, 4.4, 0.95],
  [12.9, 5.9, 1.2],
  [14.2, 8.3, 1.3],
  [11.9, 10.4, 1.0],
  [13.1, 12.9, 1.15],
  [11.0, 14.2, 0.8],
  [12.4, 16.6, 0.95],
] as const;
const HEATHER = [
  [12.2, 7.9, 0.9],
  [10.9, 11.7, 0.8],
  [11.6, 12.6, 1],
  [12.0, 14.9, 0.9],
  [11.0, 17.4, 1],
  [9.3, 18.3, 0.8],
  [13.9, 14.4, 1.1],
] as const;
const STONES = [
  [11.6, 6.4, 0.42],
  [12.9, 9.4, 0.6],
  [10.7, 12.7, 0.34],
  [12.9, 14.8, 0.5],
  [10.3, 16.2, 0.4],
  [10.75, 16.75, 0.22],
  [13.6, 10.3, 0.3],
] as const;

const chance = (n: number, k: number) => {
  const v = Math.sin(n * 91.7 + k * 47.3) * 43758.5453;
  return v - Math.floor(v);
};

/** Plants both banks before the portal that stands at `portalX`, `portalZ` and looks along `faces`. */
export function plantTunnelVerge(
  g: GardenPlot,
  portalX: number,
  portalZ: number,
  faces: 1 | -1,
  lawn: (x: number, z: number) => number
) {
  // Where the banks of the cutting come out over the lawn, on those.
  const ground = (x: number, z: number) => Math.max(lawn(x, z), (roadRidgeAt(x, z) ?? -1) - 0.04);
  for (const side of [-1, 1]) {
    const spot = (out: number, along: number, n: number): [number, number] => [
      portalX + side * (out + 0.5 * (chance(n, side + 5) - 0.5)),
      portalZ + faces * (along + 0.5 * (chance(n, side + 9) - 0.5)),
    ];
    GORSE.forEach(([out, along, size], n) => {
      const [x, z] = spot(out, along, n);
      const y = ground(x, z);
      // A bush is three heads of one plant, the middle one tallest.
      for (let k = 0; k < 3; k++) {
        const a = n * 1.9 + k * 2.1 + side;
        const off = k === 0 ? 0 : 0.42 * size;
        const wide = (k === 0 ? 0.56 : 0.4) * size,
          tall = (k === 0 ? 0.5 : 0.33) * size;
        const at = [x + Math.cos(a) * off, y + tall * 0.72, z + Math.sin(a) * off] as const;
        const half = [wide, tall, wide] as const;
        g.leaves(at, half, k === 1 ? '#5a6f35' : '#495f2e', SPECIES.box);
        for (let f = 0; f < 3; f++) {
          const b = f * 2.4 + n + k;
          const up = 0.35 + 0.5 * chance(n * 3 + k, f);
          const r = Math.sqrt(1 - up * up);
          g.flowers(
            at,
            half,
            [at[0] + Math.cos(b) * r * wide, at[1] + up * tall, at[2] + Math.sin(b) * r * wide],
            0.045,
            f === 1 ? '#e2b93a' : '#ecc62f',
            3
          );
        }
      }
    });
    HEATHER.forEach(([out, along, size], n) => {
      const [x, z] = spot(out, along, n + 20);
      const y = ground(x, z);
      const half = [0.3 * size, 0.15 * size, 0.3 * size] as const;
      g.leaves([x, y + 0.1 * size, z], half, '#5d6b45', SPECIES.herb);
      for (let k = 0; k < 7; k++) {
        const a = k * 2.4 + n,
          r = 0.24 * size * Math.sqrt((k + 0.5) / 7);
        g.spike(
          [x + Math.cos(a) * r, y + 0.22 * size, z + Math.sin(a) * r],
          0.17 + 0.06 * chance(n, k),
          k % 3 ? '#94679f' : '#a87fb0',
          [Math.cos(a) * r * 1.6, 1, Math.sin(a) * r * 1.6]
        );
      }
    });
    STONES.forEach(([out, along, size], n) => {
      const [x, z] = spot(out, along, n + 40);
      // Two thirds of it is in the ground.
      g.parts.push(
        fieldStone(
          [x, ground(x, z) + size * 0.12, z],
          [size, size * 0.62, size * (0.7 + 0.2 * chance(n, 3))],
          n % 2 ? '#8b8576' : '#7c776b',
          n * 1.3 + side
        )
      );
    });
  }
}
