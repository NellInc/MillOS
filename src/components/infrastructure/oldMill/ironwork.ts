/**
 * The few shapes the old mill's castings are made of (art report B20), on the
 * shared vertex-coloured builder. `fine` is the version a visitor stands next
 * to; without it the same parts keep their outline and lose nuts, mouldings and
 * sides, for everyone more than a few strides away.
 */
import * as THREE from 'three';
import { PlotGeometry } from '../../../utils/authoredPlotGeometry';

export type Point = readonly [number, number, number];
/** Radius and height. A point given twice makes a hard edge. */
export type Profile = readonly (readonly [number, number])[];

export const TAU = Math.PI * 2;
const UP = new THREE.Vector3(0, 1, 0);

export class Ironwork extends PlotGeometry {
  constructor(readonly fine: boolean) {
    super();
  }
  /** Turned about y, heights rising. */
  lathe(points: Profile, sides: number, at: Point, colour: string) {
    this.add(
      lathe(points, this.fine ? sides : Math.max(6, Math.round(sides * 0.6))).translate(...at),
      colour
    );
  }
  /** A round bar between two points. */
  bar(a: Point, b: Point, radius: number, colour: string, sides = 8) {
    const from = new THREE.Vector3(...a),
      way = new THREE.Vector3(...b).sub(from),
      length = way.length();
    this.add(
      new THREE.CylinderGeometry(radius, radius, length, this.fine ? sides : 4, 1, true)
        .translate(0, length / 2, 0)
        .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, way.normalize()))
        .translate(...a),
      colour
    );
  }
  /** A hexagon nut. Only worth drawing up close. */
  nut(at: Point, size: number, axis: 'y' | 'z' | '-z', colour: string) {
    if (!this.fine) return;
    const n = new THREE.CylinderGeometry(size, size, size * 1.1, 6);
    // The face against the casting is never seen.
    n.setIndex(Array.from(n.index!.array).slice(0, 6 * 6 + 6 * 3));
    if (axis !== 'y') n.rotateX(axis === 'z' ? Math.PI / 2 : -Math.PI / 2);
    this.add(n.translate(...at), colour);
  }
}

/** A lathe that spends no triangles on its doubled points or on the axis. */
export function lathe(points: Profile, sides: number) {
  const g = new THREE.LatheGeometry(
    points.map(([r, h]) => new THREE.Vector2(r, h)),
    sides
  );
  const p = g.getAttribute('position'),
    old = g.index!,
    kept: number[] = [];
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3();
  for (let i = 0; i < old.count; i += 3) {
    a.fromBufferAttribute(p, old.getX(i));
    b.fromBufferAttribute(p, old.getX(i + 1)).sub(a);
    c.fromBufferAttribute(p, old.getX(i + 2)).sub(a);
    if (b.cross(c).lengthSq() > 1e-14) kept.push(old.getX(i), old.getX(i + 1), old.getX(i + 2));
  }
  g.setIndex(kept);
  return g;
}
/** The same about z, `points` as radius and z, z rising. */
export const turned = (points: Profile, sides: number) => lathe(points, sides).rotateX(Math.PI / 2);

/** A plain round bar along z with flat ends. */
export const rod = (radius: number, from: number, to: number, sides = 10) =>
  turned(
    [
      [0, from],
      [radius, from],
      [radius, from],
      [radius, to],
      [radius, to],
      [0, to],
    ],
    sides
  );
