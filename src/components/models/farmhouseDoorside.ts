/**
 * The farmhouse's front, beside its door (ART F8).
 *
 * The delivered model has a shutter with its own lintel and sill and no window,
 * right of the door, and the real window's shutters run up to the door frame.
 * This takes the orphan out and folds the window's two shutters back against the
 * wall, each half the window's width, with the lintel and the sill cut to match.
 * The delivered wall is cut away behind the wide shutters, so plaster closes it.
 */
import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import { solids } from './villageRoomLayout';

/** The delivered model's own scale and lift; everything below is in metres. */
const SCALE = 6.001156;
const LIFT = 2.615858;
/** The front wall looks along +X; z runs left to right along it. */
const WALL = 2.29;
const WINDOW = { left: 0.708, right: 1.584 } as const;
/** The orphan's parts and the window's, as delivered. */
const ORPHAN_PARTS = 7;
const SHUTTER_PARTS = 5;

export const FARMHOUSE_FRONT = {
  /** Clear of the door frame, whose near edge is at 0.03. */
  shutterFold: 0.62,
  ledgeOverrun: 0.05,
} as const;

/**
 * Plaster beside the window, where the wall was cut away and stained behind the
 * wide shutters: a low swelling over the torn edges, behind the shutters' faces.
 * Each panel runs from and to along z; its rim sinks into the wall.
 */
const PLASTER = {
  face: 2.326,
  wall: 2.3,
  foot: 0.89,
  head: 1.97,
  rim: 0.07,
  panels: [
    { from: 0.13, to: 0.704, rimFrom: 0.085, rimTo: 0.704 },
    { from: 1.588, to: 2.28, rimFrom: 1.588, rimTo: 2.4 },
  ],
  /** Bare wall over the window, whose finish the panels take. */
  like: { y: 2.3, z: 0.9 },
} as const;

/** The wall's own triangle at a height and a place along it, or -1. */
function wallTriangle(geometry: THREE.BufferGeometry, y: number, z: number): number {
  const index = geometry.index!;
  const at = geometry.getAttribute('position');
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const point = new THREE.Vector3(0, y, z);
  const face = new THREE.Triangle(a, b, c);
  for (let t = 0; t < index.count / 3; t++) {
    [a, b, c].forEach((v, k) => v.fromBufferAttribute(at, index.getX(t * 3 + k)));
    if ([a, b, c].some((v) => Math.abs(v.x * SCALE - 2.307) > 0.01)) continue;
    [a, b, c].forEach((v) => v.setX(0));
    if (face.getArea() > 0 && face.containsPoint(point)) return t;
  }
  return -1;
}

/** The geometry with the wall made good beside the window, finished as at the `donor` corners. */
function plastered(geometry: THREE.BufferGeometry, donor: number[]): THREE.BufferGeometry {
  const { face, wall, foot, head, rim, panels } = PLASTER;
  const first = geometry.getAttribute('position').count;
  // The face's four corners, then the rim's, each foot-left, head-left, head-right, foot-right.
  const corners = panels.flatMap(({ from, to, rimFrom, rimTo }) => [
    ...[
      [foot, from],
      [head, from],
      [head, to],
      [foot, to],
    ].map(([y, z]) => [face, y, z]),
    ...[
      [foot - rim, rimFrom],
      [head + rim, rimFrom],
      [head + rim, rimTo],
      [foot - rim, rimTo],
    ].map(([y, z]) => [wall, y, z]),
  ]);

  // The picture on the plaster is the donor triangle's own, drawn small enough to stay inside it.
  const at = geometry.getAttribute('position');
  const triangle = new THREE.Triangle(
    ...(donor.map((i) => new THREE.Vector3().fromBufferAttribute(at, i).setX(0)) as [
      THREE.Vector3,
      THREE.Vector3,
      THREE.Vector3,
    ])
  );
  const heart = triangle.getMidpoint(new THREE.Vector3());
  const shares = (small: number) =>
    corners.map(([, y, z], i) => {
      const { from, to } = panels[Math.floor(i / 8)];
      const point = new THREE.Vector3(0, y - (foot + head) / 2, z - (from + to) / 2);
      point.multiplyScalar(small / SCALE).add(heart);
      return triangle.getBarycoord(point, new THREE.Vector3())!.toArray();
    });
  let small = 1;
  while (small > 0.05 && shares(small).some((share) => Math.min(...share) < 0.08)) small *= 0.85;
  const share = shares(small);

  for (const [name, old] of Object.entries(geometry.attributes)) {
    const values = new Float32Array((first + corners.length) * old.itemSize);
    for (let i = 0; i < first; i++)
      for (let c = 0; c < old.itemSize; c++) values[i * old.itemSize + c] = old.getComponent(i, c);
    corners.forEach(([x, y, z], i) => {
      const slot = (first + i) * old.itemSize;
      if (name === 'position') values.set([x / SCALE, (y - LIFT) / SCALE, z / SCALE], slot);
      else
        for (let c = 0; c < old.itemSize; c++)
          values[slot + c] = share[i].reduce(
            (sum, part, k) => sum + part * old.getComponent(donor[k], c),
            0
          );
    });
    geometry.setAttribute(name, new THREE.BufferAttribute(values, old.itemSize));
  }
  const kept = Array.from(geometry.index!.array);
  panels.forEach((_, panel) => {
    const [a, b, c, d, ...outer] = Array.from({ length: 8 }, (_, k) => first + panel * 8 + k);
    // Foot, then up, then along: seen from outside the wall (+X).
    kept.push(a, b, c, a, c, d);
    [a, b, c, d].forEach((inner, k, ring) => {
      const next = (k + 1) % 4;
      kept.push(inner, outer[k], outer[next], inner, outer[next], ring[next]);
    });
  });
  geometry.setIndex(kept);
  return geometry;
}

/** The front with its shutters put right, or the same geometry if it is another export. */
export function createFarmhouseDoorsideGeometry(
  source: THREE.BufferGeometry
): THREE.BufferGeometry {
  if (!source.index || !source.getAttribute('uv')) return source;
  const z = (value: number) => value * SCALE;
  const y = (value: number) => value * SCALE + LIFT;
  // Everything fixed to the front wall between the sills and the lintels.
  const parts = solids(source, 0.0002).filter(
    ({ box }) => box.min.x * SCALE > WALL && y(box.min.y) > 0.9 && y(box.max.y) < 1.95
  );
  const orphan = parts.filter(({ box }) => z(box.min.z) > -1.8 && z(box.max.z) < -1.1);
  const board = parts.filter(
    ({ box }) => z(box.min.z) > 0 && z(box.max.z) < 2.3 && z(box.max.z) - z(box.min.z) > 1.5
  );
  const right = parts.filter(({ box }) => z(box.min.z) > 0.05 && z(box.max.z) < WINDOW.left + 0.02);
  const left = parts.filter(({ box }) => z(box.min.z) > WINDOW.right - 0.02 && z(box.max.z) < 2.3);
  if (
    orphan.length !== ORPHAN_PARTS ||
    board.length !== 2 ||
    right.length !== SHUTTER_PARTS ||
    left.length !== SHUTTER_PARTS
  )
    return source;
  const wall = wallTriangle(source, (PLASTER.like.y - LIFT) / SCALE, PLASTER.like.z / SCALE);
  if (wall < 0) return source;

  const index = source.index;
  const geometry = source.clone();
  const from = source.getAttribute('position');
  const moved = new Float32Array(from.count * 3);
  for (let i = 0; i < from.count; i++) moved.set([from.getX(i), from.getY(i), from.getZ(i)], i * 3);
  const slide = (part: (typeof parts)[number], to: (at: number) => number) => {
    const corners = new Set(
      part.triangles.flatMap((t) => [0, 1, 2].map((k) => index.getX(t * 3 + k)))
    );
    for (const i of corners) moved[i * 3 + 2] = to(moved[i * 3 + 2] * SCALE) / SCALE;
  };
  const { shutterFold, ledgeOverrun } = FARMHOUSE_FRONT;
  right.forEach((part) => slide(part, (at) => WINDOW.left - (WINDOW.left - at) * shutterFold));
  left.forEach((part) => slide(part, (at) => WINDOW.right + (at - WINDOW.right) * shutterFold));
  // The lintel and the sill keep to the window: the shutters clear them.
  const middle = (WINDOW.left + WINDOW.right) / 2;
  const half = (WINDOW.right - WINDOW.left) / 2 + ledgeOverrun;
  board.forEach((part) => {
    const reach = z(part.box.max.z - part.box.min.z) / 2;
    const centre = z(part.box.max.z + part.box.min.z) / 2;
    slide(part, (at) => middle + ((at - centre) / reach) * half);
  });
  geometry.setAttribute('position', new THREE.BufferAttribute(moved, 3));
  const gone = new Set(orphan.flatMap((part) => part.triangles));
  const kept: number[] = [];
  for (let t = 0; t < index.count / 3; t++)
    if (!gone.has(t)) kept.push(index.getX(t * 3), index.getX(t * 3 + 1), index.getX(t * 3 + 2));
  geometry.setIndex(kept);
  // The kitchen door's round knob, as big as a fist, goes flat behind the boards set before it.
  if (artOn('endFarm'))
    for (let i = 0; i < from.count; i++) {
      const [mx, my, mz] = [moved[i * 3] * SCALE, y(moved[i * 3 + 1]), z(moved[i * 3 + 2])];
      if (mz < -2.32 && mx > 0.1 && mx < 0.4 && my > 0.8 && my < 1.1)
        moved[i * 3 + 2] = -2.3 / SCALE;
    }
  return plastered(
    geometry,
    [0, 1, 2].map((k) => index.getX(wall * 3 + k))
  );
}
