import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BufferGeometry } from 'three';
import {
  RAILWAY_LEVELS,
  RAILWAY_STATION,
  RAILWAY_STATION_SOLIDS,
  railwayStationBlocks,
  railwayStationObstacles,
  railwayStationWalkingHeight,
} from '../../constants/railwayLayout';
import {
  HALL_BAY,
  HALL_DOOR,
  HALL_FLOOR,
  HALL_ROOMS,
  HALL_SHELL,
  STATION_HALL_SOLIDS,
  WAITING_ARCH,
} from '../../constants/stationHallLayout';
import { artTerm } from '../../runtime/artSwitches';
import { STATION_ROOF } from '../../simulation/rainShelters';
import { SEATED_EYE } from '../../stores/wheelchairMode';
import { FIRST_PERSON_EYE_HEIGHT } from '../../utils/cameraNavigation';
import {
  chairSpawnClear,
  moveWalkingPosition,
  sampleWalkingGroundHeight,
} from '../../utils/stepFreeNavigation';
import { RailwayGeometry } from './railwayGeometry';
import { buildRailwayStationGeometry } from './RailwayStation';
import { buildHallFittings } from './stationHallFittings';
import { wallAround } from './stationHallShell';

/** ART F6: Riverside Station's booking hall. */
const free = () => false;
const z = HALL_DOOR.z;

/** Walks or rolls the whole way; where it ends up. */
function travel(points: readonly (readonly [number, number])[], chair: boolean) {
  const eye = chair ? SEATED_EYE : FIRST_PERSON_EYE_HEIGHT;
  const [x0, z0] = points[0];
  const p = { x: x0, y: sampleWalkingGroundHeight(x0, z0, 128) + eye, z: z0 };
  for (const [x, to] of points.slice(1)) {
    const steps = Math.ceil(Math.hypot(x - p.x, to - p.z) / 0.1);
    const [dx, dz] = [(x - p.x) / steps, (to - p.z) / steps];
    for (let i = 0; i < steps; i++)
      moveWalkingPosition(p, dx, dz, 128, true, eye, free, 1.8, chair);
  }
  return p;
}

const triangles = (g: BufferGeometry) => (g.index?.count ?? g.attributes.position.count) / 3;

describe('Riverside Station with its doors open', () => {
  beforeEach(() => void (artTerm('F6').value = 1));
  afterEach(() => void (artTerm('F6').value = 0));

  it('is walked from the forecourt through the hall to the platform', () => {
    const p = travel(
      [
        [134.5, z],
        [145, z],
        [152, z],
      ],
      false
    );
    expect(p.x).toBeCloseTo(152, 1);
    expect(p.y).toBeCloseTo(RAILWAY_LEVELS.platformTop + FIRST_PERSON_EYE_HEIGHT, 5);
  });

  it('is rolled the same way from the booking ramp, and into the waiting room', () => {
    const through = travel(
      [
        [139.85, 84],
        [139.85, z],
        [152, z],
      ],
      true
    );
    expect(through.x).toBeCloseTo(152, 1);
    const arch = (WAITING_ARCH.minX + WAITING_ARCH.maxX) / 2;
    const waiting = travel(
      [
        [139.85, z],
        [arch, z],
        [arch, 50],
      ],
      true
    );
    expect(waiting.z).toBeCloseTo(50, 1);
    expect(chairSpawnClear(arch, 50, 128)).toBe(true);
  });

  it('keeps its walls, its counters and the shut rooms solid', () => {
    const F = HALL_FLOOR;
    for (const [x, at] of [
      [141, 65],
      [149, 55],
      [145, 66.2],
      [147, 54],
      [145, 58.3],
      [145, 64],
      [140.5, 56],
      [145, 40],
      [145, 44],
    ])
      expect(railwayStationBlocks(x, at, F), `${x}, ${at}`).toBe(true);
    for (const x of [140.95, 143, 145, 147, 149.2])
      for (const dz of [-0.3, 0, 0.3])
        expect(railwayStationBlocks(x, z + dz, F), `${x}, ${z + dz}`).toBe(false);
    // The physics assembly gets the same boxes, and floor under the doorway.
    const boxes = railwayStationObstacles();
    expect(boxes.some((b) => b.id === 'railway-hall-sill')).toBe(true);
    const over = boxes.filter(
      (b) => b.minX < 146 && b.maxX > 145 && b.minZ < z && b.maxZ > z && b.maxY > F + 0.01
    );
    expect(over).toEqual([]);
  });

  it('stands on the building that is there', () => {
    const { building, gable, entranceZ, entranceSteps } = RAILWAY_STATION;
    expect(HALL_FLOOR).toBe(RAILWAY_LEVELS.platformTop);
    expect([HALL_SHELL.minX, HALL_SHELL.maxX, HALL_SHELL.southZ]).toEqual([
      building.minX,
      building.maxX,
      building.maxZ,
    ]);
    expect([HALL_BAY.front, HALL_BAY.minZ, HALL_BAY.maxZ]).toEqual([
      gable.front,
      gable.minZ,
      gable.maxZ,
    ]);
    expect(z).toBe(entranceZ);
    expect(HALL_DOOR.half).toBeLessThan(entranceSteps.halfWidth);
    // The first two solids are the ones the rooms take the place of.
    expect(RAILWAY_STATION_SOLIDS[0][5]).toBe(12);
    expect(RAILWAY_STATION_SOLIDS[1][0]).toBeCloseTo(gable.front - 0.1);
  });

  it('has a roof over every room for the rain to stop at', () => {
    for (const room of Object.values(HALL_ROOMS)) {
      expect(STATION_ROOF.minX).toBeLessThan(room.minX);
      expect(STATION_ROOF.maxX).toBeGreaterThan(room.maxX);
      expect(STATION_ROOF.minZ).toBeLessThan(room.minZ);
      expect(STATION_ROOF.maxZ).toBeGreaterThan(room.maxZ);
    }
    // It ends inside the walls, so their outer faces still weather.
    expect(STATION_ROOF.minX).toBeGreaterThan(HALL_SHELL.minX);
    expect(STATION_ROOF.maxX).toBeLessThan(HALL_SHELL.maxX);
    expect(STATION_ROOF.maxY).toBe(HALL_SHELL.eaves);
  });
});

describe('the rooms', () => {
  it('cuts a wall round its openings and leaves nothing over them', () => {
    const pieces = wallAround(
      [0, 10, 0, 4],
      [
        { a0: 2, a1: 4, y0: 1, y1: 3 },
        { a0: 3, a1: 6, y0: 3.2, y1: 3.6 },
      ]
    );
    const area = pieces.reduce((sum, [a, b, c, d]) => sum + (b - a) * (d - c), 0);
    expect(area).toBeCloseTo(40 - 4 - 1.2);
  });

  it('builds sound geometry inside a close-up budget, and adds no batch when shut', () => {
    const shut = buildRailwayStationGeometry();
    expect(Object.keys(shut)).toHaveLength(7);
    const open = buildRailwayStationGeometry(true);
    const glass = new RailwayGeometry();
    const fittings = buildHallFittings(glass);
    const extra = glass.finish('glass');
    for (const g of [...Object.values(open), fittings, extra]) {
      expect(g!.attributes.position.array.every(Number.isFinite)).toBe(true);
      expect(g!.attributes.normal.array.every(Number.isFinite)).toBe(true);
    }
    expect(fittings.attributes.uv1.array.every((v) => v >= 0.25 && v <= 0.75)).toBe(true);
    expect(triangles(fittings)).toBeLessThan(110000);
    // Every fitting stays inside the building it furnishes.
    const box = fittings.boundingBox!;
    expect(box.min.x).toBeGreaterThan(HALL_BAY.front - 0.01);
    expect(box.max.x).toBeLessThan(HALL_SHELL.maxX + 0.2);
    expect(box.min.z).toBeGreaterThan(32);
    expect(box.max.z).toBeLessThan(HALL_SHELL.southZ);
    // Nothing low stands in the way through that walking does not know about.
    const { position } = fittings.attributes;
    const astray = new Set<string>();
    for (let i = 0; i < position.count; i++) {
      const [x, y, at] = [position.getX(i), position.getY(i), position.getZ(i)];
      if (y < HALL_FLOOR + 0.1 || y > HALL_FLOOR + 1.9 || at < 46.1) continue;
      const known = STATION_HALL_SOLIDS.some(
        ([x0, x1, z0, z1]) => x > x0 - 0.36 && x < x1 + 0.36 && at > z0 - 0.36 && at < z1 + 0.36
      );
      if (!known) astray.add(`${x.toFixed(1)}, ${y.toFixed(1)}, ${at.toFixed(1)}`);
    }
    expect([...astray].join(' | ')).toBe('');
    for (const g of [...Object.values(shut), ...Object.values(open), fittings, extra]) g!.dispose();
  });
});
