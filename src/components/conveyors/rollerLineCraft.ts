/**
 * THE LONG ROLLER LINE (`endFloor`).
 *
 * It was thirty metres of 30 cm drums between two planks, on six stubs that
 * stopped short of the floor. It is a roller conveyor now: 9 cm zinc rollers
 * between two channels, on legs that are bolted down, with the chain that turns
 * them behind a guard along the walkway and its motor hung underneath. The tops
 * of the rollers and of the channels are where they were, so the sacks and the
 * lane rails that are clamped on (`palletLineCraft.ts`) still meet them.
 *
 * Frame: metres about the line's group, which stands at world y 0.5.
 */
import * as THREE from 'three';
import { RING } from '../../constants/palletLineLayout';
import { applyWorldSurface } from '../../utils/worldSurface';
import { bar, join, plainUv, rolled, solid } from './beltFrameCraft';

const FLOOR = -0.5;
const RADIUS = 0.0445;

export const ROLLER_LINE = {
  radius: RADIUS,
  /** Middle of a roller; its top is at world y 0.9. */
  y: 0.4 - RADIUS,
  from: -14.8,
  /** Two rollers' breadth and a finger: closer, and far off they beat against the screen's rows. */
  pitch: 0.1825,
  count: 161,
  /** Channels: outer face, and their two edges. */
  outer: 1.255,
  web: 1.185,
  rail: [0.175, 0.375],
  half: 14.98,
  legs: Array.from({ length: 15 }, (_, i) => -14.7 + i * 2.1),
  legZ: 1.2,
  /** East end of the driven part: past the packer that feeds it. */
  drivenTo: RING.x + 0.6,
} as const;

const L = ROLLER_LINE;

/** Bright where the sacks run, dull outside: sacks keep to the middle of the bed. */
export function createZincRoller(): THREE.BufferGeometry {
  const end = L.web - 0.03;
  const rows: readonly (readonly [r: number, y: number, tone: number])[] = [
    [0, -end, 0.4],
    [RADIUS, -end, 0.4],
    [RADIUS, -end, 0.62],
    [RADIUS, -0.62, 0.74],
    [RADIUS, -0.42, 1],
    [RADIUS, 0.42, 1],
    [RADIUS, 0.62, 0.74],
    [RADIUS, end, 0.62],
    [RADIUS, end, 0.4],
    [0, end, 0.4],
  ];
  const lathe = new THREE.LatheGeometry(
    rows.map(([r, y]) => new THREE.Vector2(r, y)),
    10
  );
  const count = lathe.getAttribute('position').count;
  const colour = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colour.fill(rows[i % rows.length][2], i * 3, i * 3 + 3);
  lathe.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  // Rows that share a place make quads of no area.
  const index = lathe.index!.array;
  const kept: number[] = [];
  const at = lathe.getAttribute('position');
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < index.length; i += 3) {
    a.fromBufferAttribute(at, index[i]);
    b.fromBufferAttribute(at, index[i + 1]).sub(a);
    c.fromBufferAttribute(at, index[i + 2]).sub(a);
    if (b.cross(c).lengthSq() > 1e-14) kept.push(index[i], index[i + 1], index[i + 2]);
  }
  lathe.setIndex(kept);
  lathe.name = 'zinc-roller';
  return lathe;
}

/** Object space, as the drums before them: they spin (`conveyorSurfaces.ts`). */
export const createZincMaterial = (): THREE.MeshStandardMaterial =>
  applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'conveyor-zinc-roller',
      color: '#b4b9b8',
      vertexColors: true,
      metalness: 0.38,
      roughness: 0.62,
      envMapIntensity: 0.8,
    }),
    'metal',
    { objectSpace: 1, indoorBounce: 0.85 }
  );

type Parts = THREE.BufferGeometry[];
const MOTOR_X = -10.9;

/** A flat hexagon on a face turned along z, `way` out: an axle's end or a bolt's head. */
function hex(parts: Parts, x: number, y: number, z: number, way: number, radius: number) {
  const head = new THREE.CylinderGeometry(radius, radius, 0.012, 6, 1);
  // The end against the channel is never seen.
  const index = Array.from(head.index!.array);
  head.setIndex(index.slice(0, 6 * 6 + 6 * 3));
  parts.push(
    plainUv(
      head
        .rotateX((way * Math.PI) / 2)
        .toNonIndexed()
        .translate(x, y, z + way * 0.006)
    )
  );
}

/** Channels, legs, ties, axle ends and end members, in one paint. */
export function createRollerLineFrame(): THREE.BufferGeometry {
  const parts: Parts = [];
  const [low, high] = L.rail;
  const lip = 0.014;
  for (const side of [1, -1] as const) {
    // Toes outward, so the lip shades the web and the axle ends show in it.
    const channel = (
      [
        [L.web - lip, low],
        [L.outer, low],
        [L.outer, low + lip],
        [L.web, low + lip],
        [L.web, high - lip],
        [L.outer, high - lip],
        [L.outer, high],
        [L.web - lip, high],
      ] as const
    ).map(([z, y]) => [z * side, y] as const);
    rolled(parts, side > 0 ? channel : [...channel].reverse(), -L.half, L.half);
    for (let i = 0; i < L.count; i++)
      hex(parts, L.from + i * L.pitch, L.y - 0.03, side * L.web, side, 0.013);
    for (const x of L.legs) {
      const z = side * L.legZ;
      // An angle: one flange along the line, one across it.
      solid(parts, [x, (FLOOR + low) / 2, z + side * 0.03], [0.07, low - FLOOR, 0.008]);
      solid(parts, [x - 0.031, (FLOOR + low) / 2, z], [0.008, low - FLOOR, 0.06]);
      // Foot plate and its two bolts; a cleat with two more under the channel.
      solid(parts, [x, FLOOR + 0.007, z + side * 0.005], [0.17, 0.014, 0.14]);
      solid(parts, [x, low - 0.006, z + side * 0.005], [0.13, 0.012, 0.1]);
      for (const dx of [-0.06, 0.06])
        parts.push(
          plainUv(
            new THREE.CylinderGeometry(0.013, 0.013, 0.022, 6)
              .toNonIndexed()
              .translate(x + dx, FLOOR + 0.024, z + side * 0.035)
          )
        );
    }
    // Braced along the line in the end bays, where a shunt would push it over.
    for (const [a, b] of [
      [0, 1],
      [14, 13],
      [7, 6],
    ])
      bar(
        parts,
        [L.legs[a], low - 0.02, side * (L.legZ + 0.02)],
        [L.legs[b], FLOOR + 0.12, side * (L.legZ + 0.02)],
        0.04,
        0.01
      );
  }
  for (const x of L.legs) {
    solid(parts, [x, low + 0.03, 0], [0.05, 0.05, 2 * L.web]);
    solid(parts, [x, FLOOR + 0.17, 0], [0.04, 0.045, 2 * L.legZ]);
  }
  for (const x of [-L.half + 0.02, L.half - 0.02])
    solid(parts, [x, (low + high) / 2, 0], [0.03, high - low, 2 * L.web]);
  // The shelf the motor hangs from.
  solid(parts, [MOTOR_X, 0.13, -0.92], [0.42, 0.02, 0.5]);
  return join(parts, 'roller-line-frame');
}

/** The guard over the chain, in lengths, with a cover down to the gearbox. */
export function createRollerLineGuard(): THREE.BufferGeometry {
  const parts: Parts = [];
  const z = -L.outer - 0.028;
  const from = -L.half + 0.05;
  const to = L.drivenTo - 0.05;
  const lengths = 5;
  const each = (to - from) / lengths;
  for (let i = 0; i < lengths; i++) {
    const x = from + (i + 0.5) * each;
    solid(parts, [x, 0.272, z], [each - 0.012, 0.15, 0.056]);
    // Lids stand proud, and each is held by two bolts.
    solid(parts, [x, 0.351, z + 0.003], [each - 0.004, 0.01, 0.074]);
    for (const dx of [-0.42, 0.42]) hex(parts, x + dx * each, 0.27, z - 0.028, -1, 0.012);
  }
  solid(parts, [MOTOR_X, 0.045, z], [0.2, 0.32, 0.056]);
  return join(parts, 'roller-line-guard');
}

/** The geared motor, hung under the driven part from its own plate. */
export function createRollerLineMotor(): THREE.BufferGeometry {
  const parts: Parts = [];
  const y = -0.02;
  solid(parts, [MOTOR_X, y, -1.08], [0.24, 0.27, 0.2]);
  const tube = (radius: number, long: number, z: number, sides = 14) =>
    parts.push(
      plainUv(
        new THREE.CylinderGeometry(radius, radius, long, sides)
          .rotateX(Math.PI / 2)
          .toNonIndexed()
          .translate(MOTOR_X, y, z)
      )
    );
  tube(0.1, 0.03, -0.965);
  // Cooling fins as rings: they catch the light the way a finned case does.
  tube(0.082, 0.34, -0.79);
  for (let i = 0; i < 6; i++) tube(0.097, 0.018, -0.9 + i * 0.045);
  tube(0.095, 0.07, -0.6);
  solid(parts, [MOTOR_X + 0.02, y + 0.105, -0.78], [0.11, 0.05, 0.12]);
  return join(parts, 'roller-line-motor');
}

/** The stop at the closed end: a yellow bar on two posts, over the last roller. */
export function createRollerLineStop(): THREE.BufferGeometry {
  const parts: Parts = [];
  const x = L.half - 0.02;
  const top = L.rail[1];
  solid(parts, [x, top + 0.105, 0], [0.05, 0.09, 2 * L.outer]);
  for (const z of [-0.8, 0.8]) solid(parts, [x, top + 0.03, z], [0.04, 0.06, 0.05]);
  return join(parts, 'roller-line-stop');
}
