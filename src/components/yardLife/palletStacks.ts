/**
 * Empty pallets, for the front yard (art entry D7): block pallets on the plan of
 * the mill's own (`LoadingProps`), built from the faces a stack shows. A pallet
 * inside a stack is a sixth of the model that carries a load, so a loaded
 * trailer of them costs less than one car.
 */
import * as THREE from 'three';
import { wearHash } from '../props/wornPaint';

/** Metres: across the forks, high, along the forks. */
export const EMPTY_PALLET = { width: 1.26, height: 0.168, length: 1.12 } as const;

/** Weathered board to fresh, and the painted pool pallets that turn up among them. */
const TIMBER = ['#8a7760', '#9b8263', '#a88a62', '#7d7366', '#93806b', '#b0956b'] as const;
const POOL = ['#2f5f96', '#9c3f33'] as const;
const NAIL_DARK = 0.62;

/** The colour of one pallet, from its place in the yard. */
export function palletTone(seed: number, out = new THREE.Color()): THREE.Color {
  const pick = wearHash(seed, 3.1, 0.7);
  const list = pick > 0.84 ? POOL : TIMBER;
  return out
    .set(list[Math.floor(wearHash(seed, 1.7, 5.3) * list.length) % list.length])
    .multiplyScalar(0.9 + 0.2 * wearHash(seed, 9.2, 2.2));
}

class Faces {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly colour: number[] = [];
  readonly uv: number[] = [];
  /** An upright or level rectangle: middle, half extents, the axis it faces. */
  face(
    at: readonly [number, number, number],
    half: readonly [number, number, number],
    axis: 0 | 1 | 2,
    sign: 1 | -1,
    tone: THREE.Color,
    gain: number
  ) {
    const u = ((axis + 1) % 3) as 0 | 1 | 2;
    const v = ((axis + 2) % 3) as 0 | 1 | 2;
    const corner = (a: number, b: number) => {
      const p = [at[0], at[1], at[2]];
      p[axis] += sign * half[axis];
      p[u] += a * half[u];
      p[v] += b * half[v];
      return p;
    };
    const order: [number, number][] =
      sign > 0
        ? [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, -1],
            [1, 1],
            [-1, 1],
          ]
        : [
            [-1, -1],
            [1, 1],
            [1, -1],
            [-1, -1],
            [-1, 1],
            [1, 1],
          ];
    for (const [a, b] of order) {
      this.position.push(...corner(a, b));
      this.normal.push(axis === 0 ? sign : 0, axis === 1 ? sign : 0, axis === 2 ? sign : 0);
      this.colour.push(tone.r * gain, tone.g * gain, tone.b * gain);
      this.uv.push(0, 0);
    }
  }
  finish(name: string): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colour, 3));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    g.name = name;
    return g;
  }
}

const BOARDS = [-0.518, -0.252, 0, 0.252, 0.518] as const;
const BOARD_HALF = 0.112;
const BLOCK_X = [-0.511, 0, 0.511] as const;
const BLOCK_Z = [-0.49, 0, 0.49] as const;

/** One pallet's visible faces, standing on y 0; `covered` when another stands on it. */
function addPallet(
  faces: Faces,
  tone: THREE.Color,
  covered: boolean,
  seed: number,
  place: (p: readonly [number, number, number]) => [number, number, number]
) {
  const at = (x: number, y: number, z: number) => place([x, y, z]);
  // Runners along x, on the ground or on the deck below.
  for (const z of BLOCK_Z) {
    const g = 0.8 + 0.12 * wearHash(seed, z, 1);
    faces.face(at(0, 0.0175, z), [0.63, 0.0175, 0.07], 2, z < 0 ? -1 : 1, tone, g);
    for (const s of [-1, 1] as const)
      faces.face(at(0, 0.0175, z), [0.63, 0.0175, 0.07], 0, s, tone, g * NAIL_DARK);
  }
  // Blocks: the outside eight, each on the sides that can be seen.
  for (const x of BLOCK_X)
    for (const z of BLOCK_Z) {
      if (x === 0 && z === 0) continue;
      const half = [x === 0 ? 0.084 : 0.119, 0.042, 0.07] as const;
      const g = 0.7 + 0.18 * wearHash(seed + x, z, 2);
      for (const s of [-1, 1] as const) {
        if (z !== 0) faces.face(at(x, 0.077, z), half, 2, s, tone, s * z > 0 ? g : g * 0.4);
        faces.face(at(x, 0.077, z), half, 0, s, tone, s * x > 0 ? g * NAIL_DARK : g * 0.4);
      }
    }
  // Deck boards along z, the way the forks go in.
  BOARDS.forEach((x, i) => {
    const half = [BOARD_HALF, 0.0245, 0.56] as const;
    const g = 0.88 + 0.24 * wearHash(seed, i, 3);
    faces.face(at(x, 0.1435, 0), half, 1, 1, tone, covered ? g * 0.5 : g);
    for (const s of [-1, 1] as const) {
      faces.face(at(x, 0.1435, 0), half, 2, s, tone, g * 0.74);
      if (!covered || s * x > 0.4) faces.face(at(x, 0.1435, 0), half, 0, s, tone, g * 0.86);
    }
  });
}

/** One uncovered pallet in white timber, for an instance colour to tint. */
export function singlePalletGeometry(): THREE.BufferGeometry {
  const faces = new Faces();
  addPallet(faces, new THREE.Color('#ffffff'), false, 1, ([x, y, z]) => [x, y, z]);
  return faces.finish('yard-empty-pallet');
}

export interface PlacedStack {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly count: number;
  readonly seed: number;
}

/** Whole stacks in one shape, their forks' way along z. */
export function palletStacksGeometry(stacks: readonly PlacedStack[]): THREE.BufferGeometry {
  const faces = new Faces();
  for (const { x, y, z, count, seed } of stacks)
    for (let i = 0; i < count; i++) {
      // Nobody stacks a dozen pallets dead true.
      const dx = 0.022 * Math.sin(seed + i * 2.3);
      const dz = 0.022 * Math.cos(seed * 1.7 + i * 1.9);
      addPallet(faces, palletTone(seed * 13 + i), i < count - 1, seed + i, (p) => [
        x + dx + p[0],
        y + i * EMPTY_PALLET.height + p[1],
        z + dz + p[2],
      ]);
    }
  return faces.finish('yard-pallet-stacks');
}

/** The same stacks from a distance: a board and a shadow for each pallet. */
export function farPalletStacksGeometry(stacks: readonly PlacedStack[]): THREE.BufferGeometry {
  const faces = new Faces();
  const { width, height, length } = EMPTY_PALLET;
  for (const { x, y, z, count, seed } of stacks) {
    const dark = new THREE.Color('#3b342b');
    const top = y + count * height;
    const block = [width / 2 - 0.02, (count * height) / 2, length / 2 - 0.02] as const;
    for (const s of [-1, 1] as const) {
      faces.face([x, y + (count * height) / 2, z], block, 0, s, dark, 1);
      faces.face([x, y + (count * height) / 2, z], block, 2, s, dark, 1);
    }
    for (let i = 0; i < count; i++) {
      const tone = palletTone(seed * 13 + i);
      const half = [width / 2, 0.042, length / 2] as const;
      const at = [x, y + (i + 1) * height - 0.042, z] as const;
      for (const s of [-1, 1] as const) {
        faces.face(at, half, 0, s, tone, 0.82);
        faces.face(at, half, 2, s, tone, 0.82);
      }
    }
    faces.face(
      [x, top - 0.02, z],
      [width / 2, 0.02, length / 2],
      1,
      1,
      palletTone(seed * 13 + count - 1),
      1
    );
  }
  return faces.finish('yard-pallet-stacks-far');
}
