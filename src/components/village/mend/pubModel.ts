/**
 * The inn, mended as it is loaded (ART finPub, village-9): a new, steeper coat of
 * thatch, the same stack higher up over it, and wall timbers that meet.
 *
 * As delivered the sill beam stopped 12 cm short of the door post and 7 cm above the
 * footing, the uprights by the door hung through it, every timber stood 15 cm off the
 * wall, and six stripes of the wood picture ran across a post 20 cm wide.
 */
import * as THREE from 'three';
import { INN_STACK_RISE } from '../../../constants/pubFinish';
import { solids, type Part } from '../../models/villageRoomLayout';
import { cross, MeshMend, sheetUv, unit, type Vec } from './meshMend';
import { thatchPub } from './pubThatch';

/** Slots of the inn's picture sheet. */
const TIMBER = 7;
const STONE = 1;
/** Straw in two rows of the sheet and its cut ends: nothing else on the inn draws with these. */
const STRAW = new Set([2, 3, 4, 5, 9]);
const SILL = [0.335, 0.555] as const;
const NEAR = 0.012;
const near = (a: number, b: number) => Math.abs(a - b) < NEAR;

const slotOf = (uv: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number[]) => {
  const [u, v] = [0, 1].map((k) => i.reduce((sum, c) => sum + uv.getComponent(c, k) / 3, 0));
  return Math.floor(u * 4) + 4 * (3 - Math.floor(v * 4));
};

/** Which wall a timber lies on, if it is one of the frame's: its axis, side and depth. */
function onWall({ box }: Part) {
  for (const [axis, wall] of [
    ['z', 3],
    ['x', 4],
  ] as const) {
    const out = box.max[axis] + box.min[axis] > 0 ? 1 : -1;
    const back = Math.min(box.min[axis] * out, box.max[axis] * out);
    const front = Math.max(box.min[axis] * out, box.max[axis] * out);
    // Window bars start at the wall or in front of it; the frame's timbers behind it.
    if (back > wall - 0.06 && back < wall + 0.03 && front > wall + 0.1 && front < wall + 0.16)
      return { axis, out, wall, front, depth: front - back } as const;
  }
  return null;
}

/** The wood's grain along a timber, and only as much of it across as the timber is wide. */
function grain(mesh: MeshMend, corners: readonly number[], seed: number) {
  const at = corners.map((i) => mesh.place(i));
  const middle = [0, 1, 2].map((k) => at.reduce((sum, p) => sum + p[k] / at.length, 0));
  // The long way of a box, square or leaning: its spread, followed a few times round.
  let way: Vec = [0.31, 0.83, 0.47];
  for (let pass = 0; pass < 12; pass += 1) {
    const next = [0, 0, 0];
    for (const p of at) {
      const d = [0, 1, 2].map((k) => p[k] - middle[k]);
      const by = d[0] * way[0] + d[1] * way[1] + d[2] * way[2];
      for (let k = 0; k < 3; k += 1) next[k] += d[k] * by;
    }
    way = unit(next as unknown as Vec);
  }
  const off = (p: Vec, w: Vec) =>
    (p[0] - middle[0]) * w[0] + (p[1] - middle[1]) * w[1] + (p[2] - middle[2]) * w[2];
  const long = Math.max(...at.map((p) => off(p, way)));
  corners.forEach((i, k) => {
    const n = mesh.facing(i);
    const end = Math.abs(n[0] * way[0] + n[1] * way[1] + n[2] * way[2]) > 0.7;
    const side = end ? unit(cross(way, [0.6, 0.1, 0.79])) : unit(cross(n, way));
    const u = 0.2 + 0.6 * seed + off(at[k], side) * 0.55;
    const v = end ? 0.5 : 0.5 + (off(at[k], way) / long) * 0.5;
    mesh.picture(i, sheetUv(TIMBER, Math.min(1, Math.max(0, u)), v));
  });
}

export function mendPub(source: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!source.index || !source.getAttribute('uv')) return source;
  const parts = solids(source);
  const stack = parts.find(
    ({ slot, box }) => slot === STONE && box.min.y > 5 && box.max.y < 7.75 && box.min.x > 2
  );
  // Another export than the one this knows is left as it is.
  if (!stack) return source;

  const mesh = new MeshMend(source);
  const { index, attributes } = source;
  const straw: number[] = [];
  for (let t = 0; t < index.count / 3; t += 1)
    if (
      STRAW.has(
        slotOf(
          attributes.uv as THREE.BufferAttribute,
          [0, 1, 2].map((k) => index.getX(t * 3 + k))
        )
      )
    )
      straw.push(t);

  let seed = 0;
  for (const part of parts) {
    const { box, slot, triangles } = part;
    const corners = () => mesh.corners(triangles);
    if (slot !== TIMBER) continue;
    const size = box.getSize(new THREE.Vector3());
    const post = triangles.length === 32;
    const wall = post ? null : onWall(part);
    if (!post && (!wall || wall.depth < 0.11 || Math.max(size.x, size.y, size.z) < 1)) continue;
    const rail = !post && size.y < 0.3;
    const top = rail && box.min.y > 4.5;
    const sill = rail && box.max.y < 1;
    for (const i of corners()) {
      const at = mesh.place(i);
      let [x, y, z] = at;
      if (post) {
        x -= Math.sign(x) * 0.06;
        z -= Math.sign(z) * 0.06;
      } else if (wall) {
        // Its upper edge goes up into the thatch: left under it, a hand's width of lit wall
        // showed as a bright line below the eave at night.
        if (top && near(y, box.max.y)) y = 5.07;
        const back = wall.out * (top ? 0.045 : 0.075);
        if (wall.axis === 'z') z -= back;
        else x -= back;
        if (sill) {
          y = near(y, box.min.y) ? SILL[0] : SILL[1];
          // Up to the door's own post, on both faces of the house.
          if (wall.axis === 'z' && near(Math.abs(x), 0.9)) x = Math.sign(x) * 0.75;
        }
        // Uprights by the door stood through the sill; those at the ends just over it.
        if (!rail && box.min.y < 0.7 && near(y, box.min.y)) y = SILL[1] - 0.01;
      }
      mesh.move(i, [x, y, z]);
    }
    seed = (seed + 0.618) % 1;
    grain(mesh, corners(), seed);
  }
  // The shaft, its cap and its pot. The shaft's foot stays down in the straw.
  for (const { slot, box, triangles } of parts) {
    if (slot !== STONE || box.min.y < 5 || box.min.x < 2 || box.max.x > 4) continue;
    for (const i of mesh.corners(triangles)) {
      const [x, y, z] = mesh.place(i);
      mesh.move(i, [x, y + INN_STACK_RISE - (y < 6 ? 0.35 : 0), z]);
    }
  }
  mesh.drop(straw);
  thatchPub(mesh, { x: 3, half: 0.37 });
  return mesh.finish(source);
}
