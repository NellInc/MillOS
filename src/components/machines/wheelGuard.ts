import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';

/**
 * THE GUARD OVER A MILL BANK'S BELT WHEELS (`endHall`): a sheet-steel case shut
 * against the end cheek, its face slotted from top to bottom so that wheels and
 * belt are seen turning and no hand gets in. A bent tube round nothing stood there.
 */
export const WHEEL_GUARD = artOn('endHall');

interface Wheel {
  readonly y: number;
  readonly z: number;
  readonly radius: number;
}
interface Paint {
  readonly sheet: string;
  readonly edge: string;
  readonly bolt: string;
  readonly dark: string;
}

const CLEAR = 0.075;
const SLOT = { pitch: 0.062, bar: 0.036 } as const;

/** How high and how low the case reaches at `z`: the hull of the two wheels. */
export function guardSpan(z: number, a: Wheel, b: Wheel): [number, number] | null {
  let low = Infinity;
  let high = -Infinity;
  // The hull of two discs is every disc between them.
  for (let i = 0; i <= 48; i++) {
    const t = i / 48;
    const r = a.radius + (b.radius - a.radius) * t + CLEAR;
    const off = z - (a.z + (b.z - a.z) * t);
    if (Math.abs(off) >= r) continue;
    const y = a.y + (b.y - a.y) * t;
    const half = Math.sqrt(r * r - off * off);
    low = Math.min(low, y - half);
    high = Math.max(high, y + half);
  }
  return high > low ? [low, high] : null;
}

/**
 * Drawn in the plane `face` metres along x, its case running back to `wall`.
 * Nothing on it is thicker than a sheet: a bar is its one outer face.
 */
export function addWheelGuard(
  g: PlotGeometry,
  face: number,
  wall: number,
  drive: Wheel,
  motor: Wheel,
  paint: Paint
) {
  const s = Math.sign(face - wall);
  const quads = (corners: readonly (readonly [number, number, number])[][], n: THREE.Vector3[]) => {
    const position: number[] = [];
    const normal: number[] = [];
    const index: number[] = [];
    corners.forEach((quad, q) => {
      const at = position.length / 3;
      quad.forEach((p, i) => {
        position.push(...p);
        normal.push(...n[q * 4 + i].toArray());
      });
      index.push(at, at + 1, at + 2, at, at + 2, at + 3);
    });
    const geometry = new THREE.BufferGeometry().setIndex(index);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    geometry.setAttribute(
      'uv',
      new THREE.BufferAttribute(new Float32Array((position.length / 3) * 2), 2)
    );
    return geometry;
  };
  const out = new THREE.Vector3(s, 0, 0);
  const from = Math.min(drive.z - drive.radius, motor.z - motor.radius) - CLEAR;
  const to = Math.max(drive.z + drive.radius, motor.z + motor.radius) + CLEAR;

  // The face: bars between the slots.
  const bars: [number, number, number][][] = [];
  const count = Math.floor((to - from) / SLOT.pitch);
  const first = (from + to) / 2 - ((count - 1) / 2) * SLOT.pitch;
  for (let i = 0; i < count; i++) {
    const [z0, z1] = [-1, 1].map((k) => first + i * SLOT.pitch + (k * SLOT.bar) / 2);
    const a = guardSpan(z0, drive, motor);
    const b = guardSpan(z1, drive, motor);
    if (!a || !b) continue;
    bars.push(
      s > 0
        ? [
            [face, a[0], z0],
            [face, a[1], z0],
            [face, b[1], z1],
            [face, b[0], z1],
          ]
        : [
            [face, b[0], z1],
            [face, b[1], z1],
            [face, a[1], z0],
            [face, a[0], z0],
          ]
    );
  }
  g.add(
    quads(
      bars,
      bars.flatMap((bar) => bar.map(() => out))
    ),
    paint.sheet
  );

  // The case round the edge, and the yellow rim folded over it.
  const axis = Math.atan2(motor.y - drive.y, motor.z - drive.z);
  const open = Math.acos(
    (drive.radius - motor.radius) / Math.hypot(motor.y - drive.y, motor.z - drive.z)
  );
  const rim: { y: number; z: number; ny: number; nz: number }[] = [];
  const arc = (wheel: Wheel, a0: number, a1: number, steps: number) => {
    for (let i = 0; i <= steps; i++) {
      const a = a0 + ((a1 - a0) * i) / steps;
      const r = wheel.radius + CLEAR;
      rim.push({
        y: wheel.y + Math.sin(a) * r,
        z: wheel.z + Math.cos(a) * r,
        ny: Math.sin(a),
        nz: Math.cos(a),
      });
    }
  };
  arc(drive, axis + open, axis + 2 * Math.PI - open, 22);
  arc(motor, axis - open, axis + open, 9);
  // It is dark in there: what is seen through the slots stands out of it.
  const floor = wall + s * 0.004;
  g.add(
    quads(
      rim.slice(1, -1).map((p, i) => {
        const q = rim[i + 2];
        const at = (c: typeof p): [number, number, number] => [floor, c.y, c.z];
        const fan = [at(rim[0]), at(p), at(q), at(q)];
        return s < 0 ? fan : fan.reverse();
      }),
      rim.slice(1, -1).flatMap(() => [out, out, out, out])
    ),
    paint.dark
  );

  const band = (x0: number, x1: number, colour: string, grow: number) => {
    const sides: [number, number, number][][] = [];
    const normals: THREE.Vector3[] = [];
    rim.forEach((p, i) => {
      const q = rim[(i + 1) % rim.length];
      const corner = (x: number, c: typeof p): [number, number, number] => [
        x,
        c.y + c.ny * grow,
        c.z + c.nz * grow,
      ];
      const [near, far] = x0 < x1 ? [x0, x1] : [x1, x0];
      sides.push([corner(near, p), corner(far, p), corner(far, q), corner(near, q)]);
      const np = new THREE.Vector3(0, p.ny, p.nz);
      const nq = new THREE.Vector3(0, q.ny, q.nz);
      normals.push(np, np, nq, nq);
    });
    g.add(quads(sides, normals), colour);
  };
  band(wall, face, paint.sheet, 0);
  band(face - s * 0.035, face + s * 0.012, paint.edge, 0.008);
  const lip: [number, number, number][][] = [];
  rim.forEach((p, i) => {
    const q = rim[(i + 1) % rim.length];
    const corner = (c: typeof p, grow: number): [number, number, number] => [
      face + s * 0.012,
      c.y + c.ny * grow,
      c.z + c.nz * grow,
    ];
    const ring = [corner(p, 0.008), corner(p, -0.026), corner(q, -0.026), corner(q, 0.008)];
    lip.push(s > 0 ? ring : ring.reverse());
  });
  g.add(
    quads(
      lip,
      lip.flatMap((quad) => quad.map(() => out))
    ),
    paint.edge
  );

  // Two straps across that hold the bars, and the brackets that hold the case.
  for (const y of [drive.y + drive.radius * 0.42, motor.y + 0.06]) {
    let z0 = Infinity;
    let z1 = -Infinity;
    for (let z = from; z <= to; z += 0.01) {
      const span = guardSpan(z, drive, motor);
      if (!span || y < span[0] + 0.02 || y > span[1] - 0.02) continue;
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    g.box([0.012, 0.045, z1 - z0 - 0.05], [face + s * 0.007, y, (z0 + z1) / 2], paint.sheet);
  }
  for (const i of [2, 8, 14, 20, 26, 30]) {
    const { y, z, ny, nz } = rim[i];
    const tab = new THREE.BoxGeometry(0.022, 0.07, 0.075)
      .rotateX(-Math.atan2(ny, nz))
      .translate(wall + s * 0.012, y + ny * 0.034, z + nz * 0.034);
    g.add(tab, paint.sheet);
    g.box([0.02, 0.024, 0.024], [wall + s * 0.028, y + ny * 0.044, z + nz * 0.044], paint.bolt);
  }
}
