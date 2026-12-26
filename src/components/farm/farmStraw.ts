/**
 * The farm's bales in straw (finFields), out of the picture the field's own bales
 * wear (`wheat/balePicture.ts`): the round ones by the barn, and every square bale
 * that was a gold box. The plots that used to box them tell `layBale` where they lie,
 * and all of them are one mesh. Farm-local metres.
 */
import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import { hash, smoothNoise } from '../../utils/textureGenerator';
import { FRINGE, HALF, SIZE } from '../wheat/balePicture';
import { BALE_RADIUS, strawBale } from '../wheat/strawBale';

type Point = readonly [number, number, number];
interface Bale {
  at: Point;
  size: Point;
  yaw: number;
  tied: boolean;
}
const BALES: Bale[] = [];

/** Lay a bale here, middle first, its length along x. False leaves the plot to box it. */
export function layBale(at: Point, size: Point, yaw = 0, tied = true): boolean {
  if (!artOn('finFields')) return false;
  BALES.push({ at, size, yaw, tied });
  return true;
}

/** The round bale stands where the old model stood: its flat on y 0, 1.31 m tall, axis along z. */
const TALL = 1.311 / (1.92 * BALE_RADIUS);
const round: Partial<Record<'field' | 'yard' | 'stacked', THREE.BufferGeometry>> = {};
/** ART endFarm: the field's own bale goes from here when endFarm is on for good. */
export const roundBale = (stacked = false): THREE.BufferGeometry => {
  const lies = !artOn('endFarm') ? 'field' : stacked ? 'stacked' : 'yard';
  return (round[lies] ??= strawBale(lies)
    .translate(0, 0.92 * BALE_RADIUS, 0)
    .scale(1.2, TALL, TALL)
    .rotateY(Math.PI / 2));
};

const ALONG = [-1, -0.9, -0.34, 0.3, 0.9, 1],
  UP = [-1, -0.82, -0.42, 0, 0.42, 0.82, 1],
  ACROSS = [-1, -0.82, 0, 0.82, 1];
/** Where the two strings bite, as a part of the half height. */
const STRINGS = [-0.42, 0.42];

class Straw {
  points: number[] = [];
  normals: number[] = [];
  colours: number[] = [];
  uvs: number[] = [];
  indices: number[] = [];
  bale({ at, size, yaw, tied }: Bale, seed: number) {
    const half = size.map((s) => s / 2) as [number, number, number];
    const edge = tied ? 0.05 : 0.07;
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    const tone = 0.9 + 0.16 * hash(seed, 611);
    const put = (p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, light: number) => {
      this.points.push(at[0] + p.x * c + p.z * s, at[1] + p.y, at[2] - p.x * s + p.z * c);
      this.normals.push(n.x * c + n.z * s, n.y, -n.x * s + n.z * c);
      // It is dark where it lies on the ground or on the bale below.
      const foot = 0.62 + 0.38 * THREE.MathUtils.smoothstep(p.y + half[1], 0, 0.16);
      const l = light * tone * foot;
      this.colours.push(l, l * 0.985, l * 0.95);
      this.uvs.push(u, v);
      return this.points.length / 3 - 1;
    };
    const p = new THREE.Vector3(),
      n = new THREE.Vector3(),
      inner = new THREE.Vector3();
    /** A place on the skin: edges worn round, sides lumpy, waisted where it is tied. */
    const skin = (x: number, y: number, z: number, out: number) => {
      p.set(x * half[0], y * half[1], z * half[2]);
      inner.set(
        THREE.MathUtils.clamp(p.x, edge - half[0], half[0] - edge),
        THREE.MathUtils.clamp(p.y, edge - half[1], half[1] - edge),
        THREE.MathUtils.clamp(p.z, edge - half[2], half[2] - edge)
      );
      n.copy(p).sub(inner).normalize();
      const lump = smoothNoise(p.x * 7 + seed * 5.3, (p.y + p.z * 1.7) * 7 + 31) - 0.5;
      const bite = tied && STRINGS.includes(y) ? 0.011 : 0;
      p.copy(inner).addScaledVector(n, edge + lump * (tied ? 0.03 : 0.07) - bite + out);
      if (y > 0.9) p.y += 0.018 * (1 - x * x) * (1 - z * z) - (tied ? 0 : 0.05 * z * z);
      p.y = Math.max(p.y, -half[1]);
    };
    // Straws stand across the bale's length, in the flakes the baler pressed.
    const fit = Math.min(213 / SIZE, 0.47 / Math.max(size[0], size[2]));
    const from = 0.01 + hash(seed, 613) * (0.48 - fit * Math.max(size[0], size[2]));
    const face = (
      us: readonly number[],
      vs: readonly number[],
      place: (u: number, v: number) => Point,
      flip: boolean,
      light: number,
      side: number
    ) => {
      const first = this.points.length / 3;
      const wide = side < 3 ? half[0] : half[2],
        tall = side === 2 ? half[2] : half[1];
      const start = hash(seed * 7 + side, 617);
      for (const v of vs)
        for (const u of us) {
          skin(...place(u, v), 0);
          put(p, n, from + (u + 1) * wide * fit, start + v * tall * (263 / SIZE), light);
        }
      const row = us.length;
      for (let j = 0; j < vs.length - 1; j++)
        for (let i = 0; i < row - 1; i++) {
          const a = first + j * row + i;
          if (flip) this.indices.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
          else this.indices.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
        }
    };
    face(ALONG, UP, (u, v) => [u, v, 1], false, 1, 0);
    face(ALONG, UP, (u, v) => [u, v, -1], true, 1, 1);
    face(ALONG, ACROSS, (u, v) => [u, 1, v], true, 1.04, 2);
    face(ACROSS, UP, (u, v) => [1, v, u], true, 0.9, 3);
    face(ACROSS, UP, (u, v) => [-1, v, u], false, 0.9, 4);
    if (tied)
      for (const y of STRINGS) {
        // Sisal, a finger's half wide, round both sides and both ends.
        const loop: Point[] = [
          ...ALONG.map((x): Point => [x, y, 1]),
          ...ACROSS.map((z): Point => [1, y, -z]),
          ...ALONG.map((x): Point => [-x, y, -1]),
          ...ACROSS.map((z): Point => [-1, y, z]),
        ];
        const first = this.points.length / 3;
        for (const [x, , z] of loop)
          for (const up of [-1, 1]) {
            skin(x, y, z, 0.004);
            p.y += up * 0.0042;
            put(p, n, 0.02, 0.5 + up * 0.002, 0.42);
          }
        for (let i = 0; i < loop.length - 1; i++) {
          const a = first + i * 2;
          this.indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        }
      }
    // Straws pulled out along the upper edges and round the foot.
    const ruff = (a: Point, b: Point, out: Point, long: number, light: number, i: number) => {
      const strip = hash(seed * 11 + i, 619) * 0.66,
        length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      const first = this.points.length / 3;
      for (const far of [0, 1])
        for (const [end, q] of [a, b].entries()) {
          p.set(q[0] + out[0] * far * long, q[1] + out[1] * far * long, q[2] + out[2] * far * long);
          n.set(out[0], 0.7, out[2]).normalize();
          put(
            p,
            n,
            0.5 + (strip + end * Math.min(0.33, length * 0.8)) * 0.5,
            (HALF + 9 + far * (FRINGE - 2)) / SIZE,
            far ? light : light * 0.7
          );
        }
      this.indices.push(first, first + 1, first + 3, first, first + 3, first + 2);
    };
    const [hx, hy, hz] = half;
    for (const side of [-1, 1])
      for (let i = 0; i < 4; i++) {
        const x = hx * (-0.96 + 0.48 * i),
          far = hx * (-0.96 + 0.48 * (i + 1)),
          k = i + (side > 0 ? 4 : 0);
        const long = 0.05 + 0.07 * hash(seed + k, 621);
        ruff(
          [x, hy - 0.03, side * (hz - 0.02)],
          [far, hy - 0.03, side * (hz - 0.02)],
          [0.1, 0.35, side],
          long,
          1,
          k
        );
        if (at[1] - hy < 0.05)
          ruff(
            [x, -hy + 0.035, side * (hz - 0.02)],
            [far, -hy + 0.035, side * (hz - 0.02)],
            [0, -0.16, side],
            long * 1.9,
            0.85,
            k + 8
          );
      }
    for (const side of [-1, 1])
      for (let i = 0; i < 2; i++) {
        const z = hz * (i - 0.95),
          k = 16 + i + side;
        const long = 0.05 + 0.06 * hash(seed + k, 623);
        ruff(
          [side * (hx - 0.02), hy - 0.03, z],
          [side * (hx - 0.02), hy - 0.03, z + hz * 0.95],
          [side, 0.2, 0],
          long,
          0.95,
          k
        );
      }
  }
  finish() {
    const g = new THREE.BufferGeometry().setIndex(this.indices);
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.points, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colours, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    g.name = 'farm-square-bales';
    return g;
  }
}

let square: THREE.BufferGeometry | null | undefined;
/** Every square bale laid so far, or null if none was. Ask once the farm's plots are made. */
export function squareBales(): THREE.BufferGeometry | null {
  if (square !== undefined) return square;
  if (!BALES.length) return (square = null);
  const straw = new Straw();
  BALES.forEach((bale, i) => straw.bale(bale, i + 1));
  return (square = straw.finish());
}
