import * as THREE from 'three';
import {
  PACKER_BASE_PLATE_SCALE,
  PROCESS_MACHINE_INSTALL_SCALE,
  SITE_LAYOUT,
} from '../../constants/siteLayout';
import { FLOUR_MARKS, SPILL, spillPatch, type FlourPatch } from '../../textures/packingFlourPaint';
import { VACUUM_AT } from '../../constants/packingVacuum';
import { PROCESS_PAD_TOP } from './hallDressingLayout';

/**
 * WHERE THE FLOUR LIES (B4): flat pieces of the one painted sheet, laid on the
 * packers' mats, the pad and the floor before it, all in one mesh. Only floors:
 * the ledges and the machines' tops are kept clean, as a mill keeps them.
 */
const PLATE = {
  x: (PACKER_BASE_PLATE_SCALE[0] * PROCESS_MACHINE_INSTALL_SCALE.packer) / 2,
  z: (PACKER_BASE_PLATE_SCALE[2] * PROCESS_MACHINE_INSTALL_SCALE.packer) / 2,
} as const;
/** The rubber mat under each packer: its middle, half-size and top, from the packer's own place. */
const MAT = { x: 0.34, z: 0.32, halfX: 2.36, halfZ: 1.99, top: 0.1755 } as const;
const PAD = { halfX: 13, front: -7.5 } as const;
/** Clear of what it lies on by a hair; the rest is the material's polygon offset. */
const LIFT = 0.004;

export interface FlourPiece {
  readonly patch: FlourPatch;
  /** The part of the patch that is used, in its own metres. */
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
  /** World place of the patch's own (0, 0), its turn about y, and the floor it lies on. */
  readonly at: readonly [number, number];
  readonly turn: number;
  readonly floor: number;
  readonly strength: number;
}

const chance = (n: number, salt: number) => {
  const s = Math.sin(n * 12.9898 + salt * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

/** One sole, its middle at (x, z), its toe pointing `turn` from +z. */
function step(x: number, z: number, turn: number, right: boolean, strength: number): FlourPiece {
  const patch = FLOUR_MARKS.sole[(right ? 0 : 1) + (strength < 0.5 ? 2 : 0)];
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  const mx = patch.width / 2;
  const mz = patch.depth / 2;
  return {
    patch,
    from: [0, 0],
    to: [patch.width, patch.depth],
    at: [x - (mx * c + mz * s), z - (-mx * s + mz * c)],
    turn,
    floor: z > PAD.front ? 0 : PROCESS_PAD_TOP,
    strength,
  };
}

/** Boots that have come off the pad and go on along a way, a little paler at each step. */
function trail(points: readonly (readonly [number, number])[], carried: number, seed: number) {
  const steps: FlourPiece[] = [];
  let total = 0;
  for (let i = 1; i < points.length; i++)
    total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  let gone = 0;
  let count = seed;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1];
    const dx = points[i][0] - ax;
    const dz = points[i][1] - az;
    const length = Math.hypot(dx, dz);
    const turn = Math.atan2(dx, dz);
    for (let d = 0.3; d < length; d += 0.64) {
      const right = count % 2 === 0;
      const across = (right ? -0.1 : 0.1) + (chance(count, 1) - 0.5) * 0.05;
      const t = (gone + d) / total;
      const x = ax + (dx * d) / length + Math.cos(turn) * across;
      const z = az + (dz * d) / length - Math.sin(turn) * across;
      count++;
      // Never half over the pad's own edge.
      if (Math.abs(z - PAD.front) < 0.2) continue;
      steps.push(
        step(
          x,
          z,
          turn + (right ? -0.12 : 0.12) + (chance(count, 2) - 0.5) * 0.2,
          right,
          carried * (1 - t) ** 0.8
        )
      );
    }
    gone += length;
  }
  return steps;
}

export function packingFlourPieces(): FlourPiece[] {
  const pieces: FlourPiece[] = [];
  SITE_LAYOUT.machines.packers.forEach(({ position: [x, , z] }, i) => {
    const face = z + PLATE.z;
    const front = z + MAT.z + MAT.halfZ;
    const patch = spillPatch(i);
    const at = [x - SPILL.width / 2, face] as const;
    // Over the mat, then over the pad in front of it.
    for (const [from, to, floor] of [
      [0, front - face, MAT.top],
      [front - face, SPILL.depth, PROCESS_PAD_TOP + LIFT],
    ] as const)
      pieces.push({
        patch,
        from: [0, from],
        to: [SPILL.width, to],
        at,
        turn: 0,
        floor,
        strength: 1,
      });
    // Along the foot of the plinth on either side, where a broom does not reach.
    const drift = FLOUR_MARKS.drift;
    const run = 2 * PLATE.z - 0.1;
    for (const side of [-1, 1])
      pieces.push({
        patch: drift,
        from: [side < 0 ? 0 : drift.width - run, 0],
        to: [side < 0 ? run : drift.width, 0.6],
        // The wall's foot is the patch's own near edge; it reaches out from there.
        at:
          side > 0
            ? [x + PLATE.x, face - 0.05 + (drift.width - run)]
            : [x - PLATE.x, face - 0.05 - run],
        turn: side > 0 ? Math.PI / 2 : -Math.PI / 2,
        floor: MAT.top,
        strength: 0.8,
      });
  });
  // A little spilt by the sack stands and the scale, on the pad.
  const { dusting } = FLOUR_MARKS;
  for (const [x, z, turn, strength] of [
    [-3.85, -11.25, 0.55, 0.6],
    [4.2, -11.3, Math.PI + 0.35, 0.55],
    [-11.6, -10.55, -0.5, 0.5],
    [11.7, -10.6, Math.PI - 0.6, 0.45],
  ] as const) {
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    pieces.push({
      patch: dusting,
      from: [0, 0],
      to: [dusting.width, dusting.depth],
      at: [
        x - ((dusting.width / 2) * c + (dusting.depth / 2) * s),
        z - (-(dusting.width / 2) * s + (dusting.depth / 2) * c),
      ],
      turn,
      floor: PROCESS_PAD_TOP + LIFT,
      strength,
    });
  }
  // The shade the vacuum's drum stands in: on the painted sheet it costs nothing.
  const { shade } = FLOUR_MARKS;
  pieces.push({
    patch: shade,
    from: [0, 0],
    to: [shade.width, shade.depth],
    at: [VACUUM_AT.x - shade.width / 2, VACUUM_AT.z - shade.depth / 2],
    turn: 0,
    floor: PROCESS_PAD_TOP + LIFT,
    strength: 1,
  });
  // Out along the two lanes the packing crew walk.
  pieces.push(
    ...trail(
      [
        [-9.1, -8.0],
        [-9.5, -6.4],
        [-15.5, -6.3],
      ],
      0.85,
      3
    ),
    ...trail(
      [
        [0.72, -8.0],
        [0.7, -5.95],
        [-4.6, -5.85],
      ],
      0.9,
      40
    ),
    ...trail(
      [
        [7.6, -8.0],
        [7.4, -6.3],
        [2.6, -5.3],
      ],
      0.7,
      71
    )
  );
  return pieces;
}

/** Every piece in one mesh; the paint's strength rides in the colour's fourth part. */
export function createPackingFlourGeometry(): THREE.BufferGeometry {
  const pieces = packingFlourPieces();
  const position = new Float32Array(pieces.length * 12);
  const normal = new Float32Array(pieces.length * 12);
  const uv = new Float32Array(pieces.length * 8);
  const colour = new Float32Array(pieces.length * 16).fill(1);
  const index = new Uint16Array(pieces.length * 6);
  pieces.forEach(({ patch, from, to, at, turn, floor, strength }, i) => {
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    const corners = [
      [from[0], from[1]],
      [from[0], to[1]],
      [to[0], to[1]],
      [to[0], from[1]],
    ];
    corners.forEach(([a, b], k) => {
      const n = i * 4 + k;
      position.set([at[0] + a * c + b * s, floor + LIFT, at[1] - a * s + b * c], n * 3);
      normal[n * 3 + 1] = 1;
      uv[n * 2] = patch.u0 + (a / patch.width) * (patch.u1 - patch.u0);
      uv[n * 2 + 1] = patch.v0 + (b / patch.depth) * (patch.v1 - patch.v0);
      colour[n * 4 + 3] = strength;
    });
    index.set(
      [0, 1, 2, 0, 2, 3].map((k) => k + i * 4),
      i * 6
    );
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(colour, 4));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeBoundingSphere();
  g.name = 'packing-floor-flour';
  return g;
}
