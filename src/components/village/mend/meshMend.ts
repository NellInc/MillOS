/**
 * Mending a delivered building where it is loaded: take some of its solids away, move
 * others, and add new faces that draw with the same material and the same picture
 * sheet, so that the building stays one mesh and one draw (ART finPub).
 *
 * The sheet has four by four pictures. A slot counts from the left and from the bottom,
 * as the building was made; `sheetUv` keeps 3% clear of a picture's edges, as it did.
 */
import * as THREE from 'three';

export type Vec = readonly [x: number, y: number, z: number];
export type Uv = readonly [u: number, v: number];
type Tint = Vec;
export interface Corner {
  at: Vec;
  normal: Vec;
  uv: Uv;
  tint?: Tint;
}

const WHITE: Tint = [1, 1, 1];

/** A place on the picture sheet: `u` along and `v` down a picture, 0 to 1, `span` pictures wide. */
export const sheetUv = (slot: number, u: number, v: number, span = 1): Uv => [
  ((slot % 4) + 0.03 + (span - 0.06) * u) / 4,
  1 - (Math.floor(slot / 4) + 0.03 + 0.94 * v) / 4,
];

export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a: Vec): Vec => {
  const long = Math.hypot(...a) || 1;
  return [a[0] / long, a[1] / long, a[2] / long];
};
export const along = (a: Vec, way: Vec, by: number): Vec => [
  a[0] + way[0] * by,
  a[1] + way[1] * by,
  a[2] + way[2] * by,
];
export const between = (a: Vec, b: Vec, t: number): Vec => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

export class MeshMend {
  private readonly at: number[] = [];
  private readonly normal: number[] = [];
  private readonly uv: number[] = [];
  private readonly tint: number[] = [];
  private index: number[] = [];

  constructor(source: THREE.BufferGeometry) {
    const { position, normal, uv } = source.attributes;
    for (let i = 0; i < position.count; i += 1) {
      this.at.push(position.getX(i), position.getY(i), position.getZ(i));
      this.normal.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      this.uv.push(uv.getX(i), uv.getY(i));
      this.tint.push(1, 1, 1);
    }
    this.index = Array.from(source.index!.array);
  }

  /** Take triangles away, by their number in the source. */
  drop(triangles: Iterable<number>) {
    for (const t of triangles) this.index[t * 3] = -1;
  }

  /** The corners of some triangles, each once. */
  corners(triangles: readonly number[]): number[] {
    return [...new Set(triangles.flatMap((t) => this.index.slice(t * 3, t * 3 + 3)))];
  }
  place(i: number): Vec {
    return [this.at[i * 3], this.at[i * 3 + 1], this.at[i * 3 + 2]];
  }
  facing(i: number): Vec {
    return [this.normal[i * 3], this.normal[i * 3 + 1], this.normal[i * 3 + 2]];
  }
  move(i: number, to: Vec) {
    for (let k = 0; k < 3; k += 1) this.at[i * 3 + k] = to[k];
  }
  picture(i: number, uv: Uv) {
    this.uv[i * 2] = uv[0];
    this.uv[i * 2 + 1] = uv[1];
  }

  /** A flat or bent face of three or more corners, counter-clockwise from outside. */
  face(corners: readonly Corner[]) {
    const first = this.at.length / 3;
    for (const { at, normal, uv, tint = WHITE } of corners) {
      this.at.push(...at);
      this.normal.push(...normal);
      this.uv.push(...uv);
      this.tint.push(...tint);
    }
    for (let k = 2; k < corners.length; k += 1) this.index.push(first, first + k - 1, first + k);
  }

  /** A flat four-sided face with one normal; the picture runs along the first side. */
  quad(a: Vec, b: Vec, c: Vec, d: Vec, slot: number, size: Uv = [1, 1], tint?: Tint) {
    const normal = unit(cross(sub(c, a), sub(d, b)));
    const uv = [[0, 0], [size[0], 0], size, [0, size[1]]] as const;
    this.face(
      [a, b, c, d].map((at, k) => ({ at, normal, uv: sheetUv(slot, uv[k][0], uv[k][1]), tint }))
    );
  }

  finish(source: THREE.BufferGeometry): THREE.BufferGeometry {
    const result = new THREE.BufferGeometry();
    const put = (name: string, values: number[], size: number) =>
      result.setAttribute(name, new THREE.Float32BufferAttribute(values, size));
    put('position', this.at, 3);
    put('normal', this.normal, 3);
    put('uv', this.uv, 2);
    put('color', this.tint, 3);
    const kept: number[] = [];
    for (let i = 0; i < this.index.length; i += 3)
      if (this.index[i] >= 0) kept.push(...this.index.slice(i, i + 3));
    result.setIndex(kept);
    result.name = source.name;
    result.userData = source.userData;
    result.computeBoundingBox();
    result.computeBoundingSphere();
    return result;
  }
}
