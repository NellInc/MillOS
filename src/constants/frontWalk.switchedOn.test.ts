import { beforeAll, describe, expect, it, vi } from 'vitest';

// The front walk beside the shipping forklift's lane, not in it (art endCars).
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=endCars'));

type Point = readonly [number, number];
let walks: typeof import('./hallWalks');
let directions: typeof import('../components/game/walkDirections');
let guide: typeof import('../components/game/palletGuide');
let site: typeof import('./siteLayout');
beforeAll(async () => {
  walks = await import('./hallWalks');
  directions = await import('../components/game/walkDirections');
  guide = await import('../components/game/palletGuide');
  site = await import('./siteLayout');
}, 120_000);

/** A straight line in steps no longer than `long`. */
const steps = (a: Point, b: Point, long: number): Point[] => {
  const count = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / long));
  return Array.from({ length: count + 1 }, (_, k) => [
    a[0] + ((b[0] - a[0]) * k) / count,
    a[1] + ((b[1] - a[1]) * k) / count,
  ]);
};

describe('the front walk (endCars)', () => {
  it('keeps out of the lane, but for the spur to the dock', () => {
    const lane = site.SITE_LAYOUT.routes.forklifts.shipping.points.filter(
      ([x, , z]) => z < 43 && x > -17
    );
    expect(lane.length).toBeGreaterThan(1);
    const { front } = walks.HALL_WALKS;
    for (let i = 1; i < front.length; i += 1)
      for (const [x, z] of steps(front[i - 1], front[i], 0.2))
        for (const [lx, , lz] of lane)
          expect(Math.hypot(x - lx, z - lz), `${x}, ${z}`).toBeGreaterThan(1.3);
  });

  it('can be followed from the gate to the mill, to the dock and to the village', () => {
    const { WALK_ROUTES, canJoin } = directions;
    for (const chair of [false, true])
      for (const run of [
        [directions.destinations.gate, ...walks.HALL_WALKS.front],
        WALK_ROUTES.village.slice(0, 3),
        [
          directions.destinations.gate,
          walks.HALL_WALKS.front[0],
          guide.stationStand('forklift-1', 'dropoff'),
        ],
      ])
        for (let i = 1; i < run.length; i += 1) {
          const line = steps(run[i - 1], run[i], 8);
          for (let k = 1; k < line.length; k += 1)
            for (const [from, to] of [
              [line[k - 1], line[k]],
              [line[k], line[k - 1]],
            ])
              expect(canJoin([...from], [...to], false, chair, 128), `${from} to ${to}`).toBe(true);
        }
  }, 60_000);
});
