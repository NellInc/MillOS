/**
 * Loaves for the market's and the baker's baskets (finShops): round and long, dark below
 * and paler above, with a split that shows the crumb, tumbled against each other.
 */
import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';

export const BASKETS_HOLD_BREAD = artOn('finShops');

interface Plot {
  add(geometry: THREE.BufferGeometry, colour: string): unknown;
}
const BAKED = [
  ['#8f5224', '#c98a45'],
  ['#a0622d', '#dba45c'],
  ['#7c4420', '#b97838'],
] as const;

/**
 * One loaf `long` by `wide` metres lying at `at`, turned by `turn` and tipped by `tip`.
 * `at` is its middle.
 */
export function basketLoaf(
  plot: Plot,
  at: readonly [number, number, number],
  long: number,
  wide: number,
  turn: number,
  tip = 0,
  bake = 0
) {
  const [under, over] = BAKED[bake % BAKED.length];
  const lay = (g: THREE.BufferGeometry, colour: string) =>
    plot.add(
      g
        .rotateX(tip)
        .rotateY(turn)
        .translate(...at),
      colour
    );
  const high = Math.min(long, wide) * 0.72;
  const part = (from: number, to: number, rows: number) =>
    new THREE.SphereGeometry(0.5, 10, rows, 0, Math.PI * 2, from, to - from).scale(
      wide,
      high * 1.1,
      long
    );
  lay(part(0, 1.02, 2), over);
  lay(part(1.02, 2.5, 2), under);
  const splits = long > wide * 1.4 ? 3 : 1;
  for (let i = 0; i < splits; i++)
    lay(
      new THREE.CapsuleGeometry(wide * 0.085, wide * (splits > 1 ? 0.3 : 0.34), 2, 6)
        .scale(1, 1, 0.8)
        .rotateX(Math.PI / 2)
        .rotateY(splits > 1 ? 1.05 : 0.4)
        .translate(
          0,
          high * 0.5 - (i === 1 || splits === 1 ? 0 : high * 0.09),
          (i - (splits - 1) / 2) * long * 0.24
        ),
      '#dfbd83'
    );
}

/** A basket's worth, heaped in a round of radius `rad` whose rim is at `y`. */
export function basketOfLoaves(plot: Plot, x: number, y: number, z: number, rad: number, seed = 0) {
  for (let i = 0; i < 5; i++) {
    const a = seed * 1.7 + i * 1.57,
      out = i < 4 ? rad * 0.46 : rad * 0.08;
    const cob = (i + seed) % 2 === 0;
    basketLoaf(
      plot,
      [x + Math.cos(a) * out, y + (i < 4 ? 0.02 + 0.012 * (i % 2) : 0.085), z + Math.sin(a) * out],
      cob ? rad * 0.82 : rad * 1.02,
      cob ? rad * 0.8 : rad * 0.56,
      a + (cob ? 0 : 1.2),
      i < 4 ? 0.22 * (i % 2 ? 1 : -1) : 0.1,
      i + seed
    );
  }
}
