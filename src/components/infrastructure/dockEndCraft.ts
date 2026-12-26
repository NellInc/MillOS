/**
 * Parts for the dock ends seen from close by (`endFloor`): the flutes of the iron
 * columns, and the braces and strap hinges of the folding doors. They take the places
 * of plainer ones in `dockEndWall.ts` and join the same two meshes.
 */
import * as THREE from 'three';

type Point = readonly [number, number, number];

/** Quads and triangles with a normal at each corner, as one plain geometry. */
class Quads {
  private readonly at: number[] = [];
  private readonly turned: number[] = [];
  add(corners: readonly Point[], normals: readonly Point[]): void {
    for (const i of corners.length > 3 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) {
      this.at.push(...corners[i]);
      this.turned.push(...normals[i]);
    }
  }
  finish(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.at, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.turned, 3));
    g.setAttribute(
      'uv',
      new THREE.Float32BufferAttribute(new Float32Array((this.at.length / 3) * 2), 2)
    );
    return g;
  }
}

export const FLUTES = { count: 12, deep: 0.017, end: 0.07 } as const;

/**
 * A tapering shaft with hollows cut down it, about the y axis. The plain shaft was a
 * twelve-sided tube shaded as a round one: it shadowed itself in thin black streaks and
 * carried one long hard highlight. Here each flute has a lit side and a dark one.
 */
export function flutedShaft(
  [y0, y1]: readonly [number, number],
  [r0, r1]: readonly [number, number]
): THREE.BufferGeometry {
  const out = new Quads();
  const { count, deep, end } = FLUTES;
  const step = (Math.PI * 2) / count;
  const flat = step * 0.3;
  const hollow = step - flat;
  // Round the shaft: a flat, then three faces down into the hollow and up again.
  const round = [0, flat, flat + hollow * 0.27, flat + hollow * 0.73, step] as const;
  const depth = [0, 0, deep, deep, 0] as const;
  const rows = [
    [y0, 0],
    [y0 + end, 1],
    [y1 - end, 1],
    [y1, 0],
  ] as const;
  const point = (i: number, k: number, row: number): Point => {
    const [y, cut] = rows[row];
    const r = r0 + ((r1 - r0) * (y - y0)) / (y1 - y0) - depth[k] * cut;
    const a = i * step + round[k];
    return [Math.sin(a) * r, y, Math.cos(a) * r];
  };
  const radial = (a: number): Point => [Math.sin(a), 0, Math.cos(a)];
  for (let i = 0; i < count; i++)
    for (let k = 0; k < 4; k++) {
      // Faces of the hollow keep their own direction: that is what cuts them in.
      const p = point(i, k, 1);
      const q = point(i, k + 1, 1);
      const long = Math.hypot(q[0] - p[0], q[2] - p[2]);
      const own: Point = [(p[2] - q[2]) / -long, 0, (q[0] - p[0]) / -long];
      const face: Point = own[0] * p[0] + own[2] * p[2] < 0 ? [-own[0], 0, -own[2]] : own;
      const from = k === 0 ? radial(i * step) : face;
      const to = k === 0 ? radial(i * step + flat) : face;
      for (let row = 0; row < 3; row++)
        out.add(
          [point(i, k, row), point(i, k + 1, row), point(i, k + 1, row + 1), point(i, k, row + 1)],
          [from, to, to, from]
        );
    }
  return out.finish();
}

/** Darken paint where dirt gathers: over a collar's shoulder and up under the capital. */
export function sootBetween(part: THREE.BufferGeometry, y0: number, y1: number): void {
  const at = part.getAttribute('position');
  const colour = part.getAttribute('color');
  for (let i = 0; i < at.count; i++) {
    const near = Math.min(at.getY(i) - y0, y1 - at.getY(i));
    const dirt = near < 0.02 ? 0.62 : near < 0.1 ? 0.86 : 1.08;
    colour.setXYZ(i, colour.getX(i) * dirt, colour.getY(i) * dirt, colour.getZ(i) * dirt);
  }
}

/** A flat shape lifted off a leaf's face: its front and its edges. `side` is the face it is on. */
function onFace(
  outline: readonly (readonly [number, number])[],
  side: number,
  z: number,
  thick: number,
  seen: (x: number, y: number, u: number, v: number) => boolean = () => true
) {
  const out = new Quads();
  const front = side * (z + thick);
  const back = side * z;
  let area = 0;
  outline.forEach(([x, y], i) => {
    const [u, v] = outline[(i + 1) % outline.length];
    area += x * v - u * y;
  });
  // Counter-clockwise seen from the side it faces.
  const points = area > 0 === side > 0 ? outline : [...outline].reverse();
  const face: Point = [0, 0, side];
  for (let i = 1; i + 1 < points.length; i += 2)
    out.add(
      [0, i, i + 1, i + 2].slice(0, points.length - i + 1).map((k): Point => [...points[k], front]),
      [face, face, face, face]
    );
  points.forEach(([x, y], i) => {
    const [u, v] = points[(i + 1) % points.length];
    if (!seen(x, y, u, v)) return;
    const long = Math.hypot(u - x, v - y);
    const edge: Point = [(side * (v - y)) / long, (-side * (u - x)) / long, 0];
    out.add(
      [
        [x, y, back],
        [u, v, back],
        [u, v, front],
        [x, y, front],
      ],
      [edge, edge, edge, edge]
    );
  });
  return out.finish();
}

/** A brace let into the corners of its field: `up` 1 rises towards +x. */
export function cornerBrace(
  half: number,
  [y0, y1]: readonly [number, number],
  up: 1 | -1,
  side: 1 | -1
): THREE.BufferGeometry {
  const w = 0.105;
  return onFace(
    [
      [-up * half, y0],
      [-up * (half - w), y0],
      [up * half, y1],
      [up * (half - w), y1],
    ],
    side,
    0.016,
    0.016,
    // Its ends lie against the rails.
    (_, a, __, b) => a !== b
  );
}

/** A strap hinge from the leaf's edge at `x`, running inwards (`way`) to a rounded end. */
export function strapPlate(x: number, y: number, way: 1 | -1, side: 1 | -1, z: number) {
  const long = 0.46;
  return onFace(
    [
      [0, -0.04],
      [long - 0.03, -0.02],
      [long, 0],
      [long - 0.03, 0.02],
      [0, 0.04],
    ].map(([u, v]) => [x + way * u, y + v] as const),
    side,
    z,
    0.01,
    // The end under the knuckle never shows, nor any edge of it from across the yard.
    (a, _, b) => a !== b && side < 0
  );
}

/** Where a strap's four bolts go, from the edge. */
export const STRAP_BOLTS = [0.07, 0.19, 0.31, 0.425] as const;

/** A dome-headed coach bolt on a face, as light as it can be: three sides to a point. */
export function boltHead(x: number, y: number, side: 1 | -1, z: number): THREE.BufferGeometry {
  return new THREE.ConeGeometry(0.0165, 0.013, 3, 1, true)
    .rotateX((side * Math.PI) / 2)
    .translate(x, y, side * (z + 0.0065));
}
