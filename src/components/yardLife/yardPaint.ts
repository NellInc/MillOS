/**
 * The front yard's painted ways (art entry D7): a worn green strip between
 * cream lines, a walking figure where each begins, and corner marks where the
 * empties stand. One transparent shape, laid flat on the yard.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  COMMUTER_WALKWAY,
  CREW_WALKWAY,
  DISPATCH_WALKWAY,
  DISPATCH_X,
  FLAT_TRAILER_RECT,
  STACK_HALF,
  STACK_SLOTS,
  WALKWAY_WIDTH,
  type PlanPoint,
} from '../../constants/yardLifeLayout';
import { artOn } from '../../runtime/artSwitches';
import { laneOf } from '../../simulation/vehicles/roadPath';
import { wearHash } from '../props/wornPaint';

const CREAM = '#d9d3bd';
const GREEN = '#3f6b55';
const YELLOW = '#cf9f2e';

export class Paint {
  readonly position: number[] = [];
  readonly colour: number[] = [];
  readonly index: number[] = [];
  private readonly tint = new THREE.Color();

  private vertex(x: number, z: number, alpha: number) {
    this.position.push(x, 0, z);
    this.colour.push(this.tint.r, this.tint.g, this.tint.b, alpha);
    return this.position.length / 3 - 1;
  }
  /** The band between two lines of the same corners, worn in patches. */
  band(left: readonly PlanPoint[], right: readonly PlanPoint[], hex: string, alpha: number) {
    this.tint.set(hex);
    let last: number[] | undefined;
    const across = Math.max(
      1,
      Math.round(Math.hypot(left[0][0] - right[0][0], left[0][1] - right[0][1]) / 0.36)
    );
    for (let i = 1; i < left.length; i++) {
      const length = Math.hypot(left[i][0] - left[i - 1][0], left[i][1] - left[i - 1][1]);
      const steps = Math.max(1, Math.ceil(length / 0.42));
      for (let k = i === 1 ? 0 : 1; k <= steps; k++) {
        const t = k / steps;
        const row: number[] = [];
        for (let j = 0; j <= across; j++) {
          const side = j / across;
          const mix = (axis: 0 | 1) => {
            const a = left[i - 1][axis] + (left[i][axis] - left[i - 1][axis]) * t;
            const b = right[i - 1][axis] + (right[i][axis] - right[i - 1][axis]) * t;
            return a + (b - a) * side;
          };
          const [x, z] = [mix(0), mix(1)];
          // Broad scuffs from boots and wheels over a fine speckle of flaking.
          const scuff = wearHash(Math.floor(x / 1.7), Math.floor(z / 1.7), 3);
          const flake = wearHash(x * 3.1, z * 2.7, j);
          row.push(this.vertex(x, z, alpha * (0.5 + 0.28 * scuff + 0.34 * flake)));
        }
        if (last)
          for (let j = 1; j <= across; j++) {
            const [a, b, c, d] = [last[j - 1], last[j], row[j - 1], row[j]];
            this.index.push(a, b, c, c, b, d);
          }
        last = row;
      }
    }
  }
  /** A walkway along `points`. */
  way(points: readonly PlanPoint[]) {
    const at = (offset: number) => laneOf(points, offset).map(([x, z]) => [x, z] as const);
    const half = WALKWAY_WIDTH / 2;
    this.band(at(-half + 0.13), at(half - 0.13), GREEN, 0.5);
    for (const s of [-1, 1] as const) {
      const [a, b] = s < 0 ? [half, half - 0.1] : [-(half - 0.1), -half];
      this.band(at(-a), at(-b), CREAM, 0.92);
    }
  }
  /** A filled outline, given anticlockwise as seen from above with +z down. */
  shape(points: readonly PlanPoint[], hex: string, alpha: number) {
    this.tint.set(hex);
    const contour = points.map(([x, z]) => new THREE.Vector2(x, z));
    if (THREE.ShapeUtils.isClockWise(contour)) contour.reverse();
    const first = this.position.length / 3;
    contour.forEach(({ x, y }) =>
      this.vertex(x, y, alpha * (0.75 + 0.3 * wearHash(x * 5, y * 5, 1)))
    );
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(contour, []))
      this.index.push(first + a, first + c, first + b);
  }
  finish(name: string) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(
        this.position.map((_, i) => (i % 3 === 1 ? 1 : 0)),
        3
      )
    );
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colour, 4));
    g.setIndex(this.index);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    g.name = name;
    return g;
  }
}

/** A walking figure in profile, 1.1 m tall, feet at the origin, head toward -v. */
const FIGURE: readonly (readonly PlanPoint[])[] = [
  // Body and the leg behind it.
  [
    [-0.11, -0.83],
    [0.1, -0.84],
    [0.12, -0.48],
    [0.03, -0.3],
    [-0.13, 0],
    [-0.24, 0],
    [-0.1, -0.32],
    [-0.08, -0.5],
  ],
  // The leg in front.
  [
    [0.0, -0.5],
    [0.12, -0.5],
    [0.17, -0.27],
    [0.27, 0],
    [0.16, 0],
    [0.06, -0.24],
  ],
  // Arms, swung.
  [
    [0.07, -0.83],
    [0.13, -0.8],
    [0.21, -0.64],
    [0.31, -0.55],
    [0.27, -0.49],
    [0.15, -0.58],
  ],
  [
    [-0.09, -0.83],
    [-0.02, -0.76],
    [-0.14, -0.62],
    [-0.21, -0.47],
    [-0.27, -0.5],
    [-0.2, -0.67],
  ],
  // Head.
  Array.from({ length: 12 }, (_, i): PlanPoint => {
    const a = (i / 12) * Math.PI * 2;
    return [0.03 + 0.095 * Math.cos(a), -0.98 + 0.105 * Math.sin(a)];
  }),
];

export function yardPaintGeometry(): THREE.BufferGeometry {
  const paint = new Paint();
  /** `up` is the way the figure's head points: read by somebody walking that way. */
  const figure = (x: number, z: number, up: PlanPoint) => {
    for (const part of FIGURE)
      paint.shape(
        part.map(([u, v]): PlanPoint => [x - up[1] * u - up[0] * v, z + up[0] * u - up[1] * v]),
        CREAM,
        0.95
      );
  };
  // The brick path lies where the commuters' painted way was. ART B23: that way, and
  // the two figures on it, go when B23 is on for good.
  const bricked = artOn('B23');
  // The way past the bays starts and ends at the bricks' edge.
  const [first, ...turns] = DISPATCH_WALKWAY;
  const dispatch = bricked
    ? [
        [29.86, first[1]] as const,
        ...turns.slice(0, -1),
        [34.9, turns[turns.length - 1][1]] as const,
      ]
    : DISPATCH_WALKWAY;
  for (const way of [CREW_WALKWAY, ...(bricked ? [] : [COMMUTER_WALKWAY]), dispatch])
    paint.way(way);
  figure(CREW_WALKWAY[0][0], 69.5, [0, -1]);
  figure(-31.2, CREW_WALKWAY[1][1], [-1, 0]);
  if (!bricked) {
    figure(37, 62.2, [0, 1]);
    figure(30.8, 84.8, [0, -1]);
  }
  figure(DISPATCH_X, 81.4, [0, -1]);
  // Corner marks round each place for a stack: forks' way is x.
  for (const { x, z } of Object.values(STACK_SLOTS))
    for (const sx of [-1, 1] as const)
      for (const sz of [-1, 1] as const) {
        const cx = x + sx * (STACK_HALF.along + 0.13);
        const cz = z + sz * (STACK_HALF.across + 0.13);
        const bar = (x0: number, z0: number, x1: number, z1: number) =>
          paint.shape(
            [
              [x0, z0],
              [x1, z0],
              [x1, z1],
              [x0, z1],
            ],
            YELLOW,
            0.8
          );
        bar(cx, cz, cx - sx * 0.32, cz - sz * 0.075);
        bar(cx, cz - sz * 0.075, cx - sx * 0.075, cz - sz * 0.32);
      }
  // The trailer's bay: two long lines and a stop bar at its tail.
  const { minX, maxX, minZ, maxZ } = FLAT_TRAILER_RECT;
  for (const x of [minX - 0.42, maxX + 0.42])
    paint.band(
      [
        [x + 0.05, minZ - 0.4],
        [x + 0.05, maxZ - 0.2],
      ],
      [
        [x - 0.05, minZ - 0.4],
        [x - 0.05, maxZ - 0.2],
      ],
      CREAM,
      0.75
    );
  return paint.finish('front-yard-paint');
}

/** Joins shapes that share attributes, letting the parts go. */
export function joined(parts: THREE.BufferGeometry[], name: string): THREE.BufferGeometry {
  const plain = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  const whole = mergeGeometries(plain, false);
  if (!whole) throw new Error(`${name}: its parts carry different attributes`);
  new Set([...parts, ...plain]).forEach((g) => g.dispose());
  whole.name = name;
  whole.computeBoundingBox();
  whole.computeBoundingSphere();
  return whole;
}
