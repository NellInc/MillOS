import * as THREE from 'three';
import { MEADOW_CELL_PAD, MEADOW_CELLS } from '../../textures/foliage';
import { lawnDrawnAt, meadowClumpTint } from '../terrain/meadowColour';
import { encodeFoliageDepth } from './leafCloud';

/**
 * A tuft of the lawn's own grass, grown long (art E4). It takes the place of
 * one lime tuft stamped over every lawn: the grass is the ground cover's
 * (`GroundCover.tsx`), so a page draws one kind of long grass, and each tuft
 * is tinted by the turf it stands in and stands in one of four forms.
 */

/** Yaw, half width, height, foot x and z, lean outward, and the part of the plant drawn on it. */
const BLADES = [
  [0.2, 0.5, 1, 0, 0, 0.05, 0, 1],
  [1.3, 0.42, 0.84, 0.1, 0.05, 0.14, 1, 0.15],
  [2.35, 0.46, 0.7, -0.08, 0.09, 0.2, 0.1, 0.95],
  [0.75, 0.3, 0.52, 0.24, -0.13, 0.26, 0.55, 1],
  [1.9, 0.27, 0.6, -0.25, -0.1, 0.24, 0.45, 0],
  [2.9, 0.33, 0.44, 0.04, 0.27, 0.3, 0.3, 0.85],
] as const;

/** Six cards of different size, lean and picture round one root, in unit space. */
export function createLawnTuft(): THREE.BufferGeometry {
  const inset = MEADOW_CELL_PAD / 512;
  const cell = MEADOW_CELLS.longGrass;
  const u0 = (cell % 2) * 0.5 + inset;
  const v0 = (cell >> 1) * 0.5 + inset;
  const span = 0.5 - 2 * inset;
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (const [yaw, half, height, x, z, lean, from, to] of BLADES) {
    const across = [Math.cos(yaw) * half, Math.sin(yaw) * half];
    // The head leans away from the root, square to the card.
    const side = x * -Math.sin(yaw) + z * Math.cos(yaw) < 0 ? -1 : 1;
    const over = [-Math.sin(yaw) * lean * height * side, Math.cos(yaw) * lean * height * side];
    const first = position.length / 3;
    for (const [s, up] of [
      [-1, 0],
      [1, 0],
      [1, 1],
      [-1, 1],
    ]) {
      // Splayed a little: a tuft is narrower at its foot than its head.
      const spread = up ? 1 : 0.72;
      position.push(
        x + across[0] * s * spread + over[0] * up,
        height * up,
        z + across[1] * s * spread + over[1] * up
      );
      uv.push(u0 + span * (s < 0 ? from : to), v0 + span * up);
    }
    // A card seen from behind is lit from below: every other one faces the other
    // way, or a tuft is pale from one side and a dark blot from the other.
    index.push(
      ...((first / 4) % 2
        ? [first, first + 2, first + 1, first, first + 3, first + 2]
        : [first, first + 1, first + 2, first, first + 2, first + 3])
    );
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  // Lit as the turf is: normals straight up.
  const up = position.map((_, k) => (k % 3 === 1 ? 1 : 0));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(up, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  encodeFoliageDepth(geometry, (_x, y) => 0.45 * Math.max(0, 1 - y * 1.3));
  geometry.computeBoundingSphere();
  return geometry;
}

const hash2 = (x: number, z: number): number => {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Width, height, lean (radians) of each form: a low tussock, grass left
 * standing, a clump gone over in the wind, a seedling. */
const FORMS = [
  [1.12, 0.3, 0.06],
  [0.66, 0.56, 0.05],
  [0.92, 0.44, 0.34],
  [0.5, 0.22, 0.12],
] as const;

export function lawnTuftForm(x: number, z: number): 0 | 1 | 2 | 3 {
  const pick = hash2(x * 3.1, z * 2.3);
  return pick < 0.42 ? 0 : pick < 0.64 ? 1 : pick < 0.82 ? 2 : 3;
}

/** Stands `object` as the tuft placed at `p`. */
export function poseLawnTuft(
  object: THREE.Object3D,
  p: { x: number; y: number; z: number; s: number; rot: number; tint: number }
): void {
  const [width, height, lean] = FORMS[lawnTuftForm(p.x, p.z)];
  const size = 0.75 + 0.35 * p.s;
  // A finger's depth in the ground, so no card ends on top of the turf.
  object.position.set(p.x, p.y - 0.04, p.z);
  object.rotation.set(lean * Math.sin(p.rot * 3), p.rot, lean * Math.cos(p.rot * 3));
  object.scale.set(
    width * size * (0.85 + 0.3 * p.tint),
    height * size * (0.85 + 0.35 * hash2(p.z, p.x)),
    width * size
  );
}

const _root = new THREE.Vector3();
const _turf = new THREE.Color();

/** The tint of a tuft at `p` in the space of `parent`: the turf it stands in, as it is drawn. */
export function lawnTuftTint(
  p: { x: number; y: number; z: number; tint: number },
  parent: THREE.Matrix4,
  target: THREE.Color
): THREE.Color {
  _root.set(p.x, p.y, p.z).applyMatrix4(parent);
  const [r, g, b] = meadowClumpTint(lawnDrawnAt(_root.x, _root.z, _turf));
  // Standing blades catch more light than the turf they grow from: take it back.
  const tone = 0.84 + 0.16 * p.tint;
  return target.setRGB(r * tone * 0.86, g * tone, b * tone);
}
