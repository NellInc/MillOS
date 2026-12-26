import type * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PERSONNEL_DOOR, PERSONNEL_DOORS } from './accessibilityLayout';
import {
  DOOR_REACH,
  doorDistance,
  ENTRANCE_BEDS,
  ENTRANCE_SOLIDS,
  ENTRANCE_TREES,
  ENTRANCE_TUBS,
  FRONT_DOOR,
  GREETER_SPOT,
  PATH_FORK,
  PATH_WIDTH,
  pathDistance,
  pathPoints,
  stepDoors,
  type EntranceRect,
} from './frontEntrance';
import { COMMUTER_WALKWAY, DISPATCH_WALKWAY, WALKWAY_WIDTH } from './yardLifeLayout';
import { KIND_SIZE } from '../components/scenery/valleyTrees/placing';
import { buildBrickPath } from '../components/entrance/pathGeometry';

const door = PERSONNEL_DOORS.find((d) => d.wallZ > 0)!;
const things = [...ENTRANCE_BEDS, ...ENTRANCE_SOLIDS];
const gap = (r: EntranceRect, x: number, z: number) =>
  Math.hypot(Math.max(r.minX - x, 0, x - r.maxX), Math.max(r.minZ - z, 0, z - r.maxZ));

describe('the way in for people (art entry B23)', () => {
  it('lies under the line the commuters walk, from the footway to the landing', () => {
    const line = pathPoints();
    for (const [x, z] of COMMUTER_WALKWAY)
      expect(pathDistance(x, z, line), `${x}, ${z}`).toBeLessThan(PATH_WIDTH / 2 - 0.3);
    const [x, z] = line[line.length - 1];
    expect(x).toBe(door.x);
    expect(z).toBeCloseTo(door.wallZ + 0.28 + PERSONNEL_DOOR.landing.depth, 6);
  });

  it('keeps the path, the landing, the refuge and the greeter clear of what stands there', () => {
    const line = pathPoints();
    for (const thing of things) {
      for (const [x, z] of line)
        expect(gap(thing, x, z), `${thing.id} on the path`).toBeGreaterThan(PATH_WIDTH / 2);
      const [rx, rz] = door.refuge;
      // A wheelchair's 1.2 m square.
      const clear =
        thing.maxX <= rx - 0.6 ||
        thing.minX >= rx + 0.6 ||
        thing.minZ >= rz + 0.6 ||
        thing.maxZ <= rz - 0.6;
      expect(clear, `${thing.id} in the refuge`).toBe(true);
      expect(gap(thing, GREETER_SPOT.x, GREETER_SPOT.z), thing.id).toBeGreaterThan(0.6);
      for (let i = 1; i < DISPATCH_WALKWAY.length; i++)
        for (let t = 0; t <= 1; t += 0.05) {
          const [a, b] = [DISPATCH_WALKWAY[i - 1], DISPATCH_WALKWAY[i]];
          const at = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] as const;
          expect(gap(thing, ...at), `${thing.id} on the way past the bays`).toBeGreaterThan(
            WALKWAY_WIDTH / 2
          );
        }
    }
    expect(pathDistance(GREETER_SPOT.x, GREETER_SPOT.z)).toBeGreaterThan(PATH_WIDTH / 2 + 0.5);
  });

  it('is level all the way, and never a step', () => {
    const p = buildBrickPath(false).getAttribute('position');
    for (let i = 2; i < 2 * 60; i += 2) {
      const along = Math.hypot(p.getX(i) - p.getX(i - 2), p.getZ(i) - p.getZ(i - 2));
      expect(Math.abs(p.getY(i) - p.getY(i - 2)) / along).toBeLessThan(1 / 60);
    }
  });

  it('forks for the walk round the valley, and lays no brick twice', () => {
    const area = (fork: boolean) => {
      const g = buildBrickPath(fork);
      const [p, index] = [g.getAttribute('position'), g.index!];
      let sum = 0;
      for (let i = 0; i < index.count; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => index.getX(i + k));
        const [ux, uz] = [p.getX(b) - p.getX(a), p.getZ(b) - p.getZ(a)];
        const [vx, vz] = [p.getX(c) - p.getX(a), p.getZ(c) - p.getZ(a)];
        // Every brick faces up.
        expect(uz * vx - ux * vz).toBeGreaterThan(0);
        sum += (uz * vx - ux * vz) / 2;
      }
      return sum;
    };
    // The ground between the path's east edge and the fork's straight one, no more.
    const line = pathPoints(0.1);
    let open = 0;
    for (let x = 31; x < PATH_FORK.maxX; x += 0.05)
      for (let z = PATH_FORK.minZ; z < PATH_FORK.maxZ; z += 0.05)
        if (x > 32.6 + (z - PATH_FORK.minZ) * 0.33 && pathDistance(x, z, line) > PATH_WIDTH / 2)
          open += 0.0025;
    expect(Math.abs(area(true) - area(false) - open)).toBeLessThan(0.5);
  });

  it('stays under the camera flights, which come down to 5 m', () => {
    expect(FRONT_DOOR.porch.top).toBeLessThan(4.95);
    for (const { position, scale } of ENTRANCE_TREES)
      expect(position[1] + KIND_SIZE.apple[1] * scale[1]).toBeLessThan(4.95);
  });

  it('opens before somebody arrives, waits, and shuts behind them', () => {
    const state = { open: 0, alone: 60 };
    // Walking in at 1.4 m a second from 6 m away.
    let z = FRONT_DOOR.wallZ + 6;
    for (; z > FRONT_DOOR.wallZ + 1.1; z -= 1.4 / 60)
      stepDoors(state, doorDistance(FRONT_DOOR.x, 1.7, z), 1 / 60);
    expect(state.open).toBe(1);
    for (; z > FRONT_DOOR.wallZ - 6; z -= 1.4 / 60)
      stepDoors(state, doorDistance(FRONT_DOOR.x, 1.7, z), 1 / 60);
    for (let i = 0; i < 60 * 5; i++) stepDoors(state, Infinity, 1 / 60);
    expect(state.open).toBe(0);
    expect(doorDistance(FRONT_DOOR.x, DOOR_REACH.height + 1, FRONT_DOOR.wallZ)).toBe(Infinity);
    expect(doorDistance(GREETER_SPOT.x + 0.2, 0, GREETER_SPOT.z)).toBe(Infinity);
  });
});

describe('with the switch on', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });
  it('lets a walker in over the whole width of the doors, and leaves the back door alone', async () => {
    vi.resetModules();
    window.history.replaceState({}, '', '/?terms=B23,B15,D20,D7');
    const { hallWallSolids, WALKING_OBSTACLES } = await import('../utils/walkingObstacles');
    const { rainReachesPoint } = await import('../simulation/rainShelters');
    window.history.replaceState({}, '', '/');
    const solids = hallWallSolids();
    expect(solids.filter((s) => s.id.startsWith('hall-door-')).every((s) => s.minZ < 0)).toBe(true);
    const inTheWay = (x: number) =>
      WALKING_OBSTACLES.filter(
        (s) =>
          s.minX < x &&
          s.maxX > x &&
          s.minZ < FRONT_DOOR.wallZ + 3 &&
          s.maxZ > FRONT_DOOR.wallZ - 0.4
      ).map((s) => s.id);
    for (const dx of [-0.94, 0, 0.94]) expect(inTheWay(FRONT_DOOR.x + dx)).toEqual([]);
    expect(inTheWay(FRONT_DOOR.x + 1.3)).not.toEqual([]);
    // The wall beside the door is as long as it was.
    expect(inTheWay(25.67)).toEqual(['hall-wall-shipping-1']);
    expect(rainReachesPoint(FRONT_DOOR.x, 1, FRONT_DOOR.wallZ + 1.5)).toBe(false);
    expect(rainReachesPoint(FRONT_DOOR.x, 1, FRONT_DOOR.wallZ + 2.5)).toBe(true);
    for (const { id } of [...ENTRANCE_BEDS, ...ENTRANCE_SOLIDS])
      expect(
        WALKING_OBSTACLES.some((s) => s.id === id),
        id
      ).toBe(true);
  });

  it('gives its tubs to the beds that follow the year, once, where they stand', async () => {
    vi.resetModules();
    window.history.replaceState({}, '', '/?terms=B23,E17');
    const { addFrontPorch } = await import('../components/entrance/frontPorch');
    const { waysideBeds } = await import('../components/scenery/waysideSeason');
    const { PlotGeometry } = await import('../utils/authoredPlotGeometry');
    window.history.replaceState({}, '', '/');
    const build = () => {
      addFrontPorch(new PlotGeometry(), new PlotGeometry(), new PlotGeometry());
      return waysideBeds().children.flatMap((mesh) => mesh.userData.spots as THREE.Sphere[]);
    };
    build();
    const spots = build();
    expect(spots).toHaveLength(ENTRANCE_TUBS.length);
    spots.forEach(({ center }, i) => {
      expect(
        Math.hypot(center.x - ENTRANCE_TUBS[i][0], center.z - ENTRANCE_TUBS[i][1])
      ).toBeLessThan(0.15);
      expect(center.y).toBeGreaterThan(0.4);
      expect(center.y).toBeLessThan(1);
    });
  });
});
