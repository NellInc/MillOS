/**
 * The solids a player meets in the hall, against the hall that is drawn (A24):
 * nothing a player can stand inside, and no invisible wall on bare floor.
 *
 * Mounted once, as the game mounts it. `jobs/on-foot/inventory.tsx` does the
 * same for any set of switches and writes the whole list.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  window.history.replaceState({}, '', '/?terms=A21,A24');
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
vi.mock('../components/shared/SceneText', async (original) => ({
  ...(await original<object>()),
  SceneText: () => null,
}));
vi.mock('../components/models/WorkerModel', async (original) => ({
  ...(await original<object>()),
  WorkerModel: () => null,
  default: () => null,
}));

import { hallParts, picturesArriveAtOnce } from '../test/hallParts';
import { mountSolids, type RouteSolids } from '../test/routeWalk';
import { buildSafetyStations } from '../components/infrastructure/OptimizedFactoryInfrastructure';
import { walkingCollides } from '../utils/firstPersonSpawn';
import { hallWalkingSolids } from './hallWalkingSolids';

const CELL = 0.1;
const [LEFT, TOP, WIDE, DEEP] = [-40, -50, 800, 1000];
/** What reaches from the knee to the shoulder, by 10 cm squares of floor. */
let drawn: Uint8Array;
/** The same from the ankle: forks and turntables are low, and seen. */
let seen: Uint8Array;

function raster(solids: RouteSolids, low: number): Uint8Array {
  const cells = new Uint8Array(WIDE * DEEP);
  const { data } = solids.triangles;
  for (let t = 0; t < data.length; t += 10) {
    const [y0, y1, y2] = [data[t + 2], data[t + 5], data[t + 8]];
    if (Math.max(y0, y1, y2) < low || Math.min(y0, y1, y2) > 1.5) continue;
    const [ax, az, bx, bz, cx, cz] = [
      data[t + 1],
      data[t + 3],
      data[t + 4],
      data[t + 6],
      data[t + 7],
      data[t + 9],
    ];
    // Points no further apart than half a square, over the whole triangle.
    const longest = Math.max(
      Math.hypot(ax - bx, y0 - y1, az - bz),
      Math.hypot(bx - cx, y1 - y2, bz - cz),
      Math.hypot(cx - ax, y2 - y0, cz - az)
    );
    const n = Math.max(1, Math.ceil(longest / (CELL / 2)));
    if (n > 1200) continue;
    for (let i = 0; i <= n; i += 1)
      for (let j = 0; j <= n - i; j += 1) {
        const [u, v] = [i / n, j / n];
        const w = 1 - u - v;
        const y = y0 * w + y1 * u + y2 * v;
        if (y < low || y > 1.5) continue;
        const col = Math.floor((ax * w + bx * u + cx * v - LEFT) / CELL);
        const row = Math.floor((az * w + bz * u + cz * v - TOP) / CELL);
        if (col >= 0 && row >= 0 && col < WIDE && row < DEEP) cells[row * WIDE + col] = 1;
      }
  }
  return cells;
}

beforeAll(async () => {
  picturesArriveAtOnce();
  const { solids } = await mountSolids(await hallParts());
  drawn = raster(solids, 0.3);
  seen = raster(solids, 0.07);
}, 400_000);

const drawnWithin = (minX: number, maxX: number, minZ: number, maxZ: number, cells = drawn) => {
  let count = 0;
  for (let j = Math.floor((minZ - TOP) / CELL); j <= Math.floor((maxZ - TOP) / CELL); j += 1)
    for (let i = Math.floor((minX - LEFT) / CELL); i <= Math.floor((maxX - LEFT) / CELL); i += 1)
      if (i >= 0 && j >= 0 && i < WIDE && j < DEEP) count += cells[j * WIDE + i];
  return count;
};

/** Small things a player is meant to be able to brush past or draw up to. */
const LEFT_OUT: readonly (readonly [string, number, number, number, number])[] = [
  ['the staff rooms: chairs drawn up to their tables, cubicle doors', -25, 25, -37, -28],
  ['the quiet room’s glass door, which slides aside', -27.5, -26.5, 8.2, 8.5],
  [
    'thin posts on the marked walk before the mills; with banks (B11) they stand back',
    -27,
    21,
    32.9,
    33.2,
  ],
];

describe('what stops a player in the hall', () => {
  it('has something drawn inside every solid', () => {
    const bare = hallWalkingSolids()
      .filter(({ id }) => id !== 'first-aid-corner' && !id.startsWith('landing-bollard'))
      .filter(({ minX, maxX, minZ, maxZ }) => drawnWithin(minX, maxX, minZ, maxZ) === 0)
      .map(({ id }) => id);
    expect(bare.join('\n')).toBe('');
  });

  it('has no solid much larger than what is drawn there', () => {
    // An edge with nothing within 25 cm of it is a wall nobody can see.
    const loose = hallWalkingSolids()
      .filter(({ id }) => id !== 'first-aid-corner' && !id.startsWith('landing-bollard'))
      .flatMap(({ id, minX, maxX, minZ, maxZ }) => {
        const near = 0.25;
        const edges: [string, number][] = [
          ['west', drawnWithin(minX - 0.1, minX + near, minZ, maxZ, seen)],
          ['east', drawnWithin(maxX - near, maxX + 0.1, minZ, maxZ, seen)],
          ['south', drawnWithin(minX, maxX, minZ - 0.1, minZ + near, seen)],
          ['north', drawnWithin(minX, maxX, maxZ - near, maxZ + 0.1, seen)],
        ];
        return edges.filter(([, n]) => n === 0).map(([edge]) => `${id} ${edge}`);
      });
    expect(loose.join('\n')).toBe('');
  });

  it('lets nobody stand inside a barrier, a desk, a stack or a rack', () => {
    const inside: string[] = [];
    for (let row = 5; row < DEEP - 5; row += 1)
      for (let col = 5; col < WIDE - 5; col += 1) {
        if (!drawn[row * WIDE + col]) continue;
        const [x, z] = [LEFT + (col + 0.5) * CELL, TOP + (row + 0.5) * CELL];
        if (Math.abs(x) > 38.6 || Math.abs(z) > 48.6 || walkingCollides(x, z)) continue;
        if (LEFT_OUT.some(([, a, b, c, d]) => x > a && x < b && z > c && z < d)) continue;
        inside.push(`${x.toFixed(1)}, ${z.toFixed(1)}`);
      }
    expect(inside.join('\n')).toBe('');
  });

  it('has its fire points where they are drawn', () => {
    for (const { position, scale } of buildSafetyStations()) {
      const solid = hallWalkingSolids().find(
        ({ minX, maxX, minZ, maxZ }) =>
          minX < position[0] && maxX > position[0] && minZ < position[2] && maxZ > position[2]
      )!;
      expect(solid.maxX - solid.minX).toBeCloseTo(scale[0], 1);
      expect(solid.maxZ - solid.minZ).toBeCloseTo(scale[2], 1);
    }
  });
});
