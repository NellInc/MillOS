import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PERSONNEL_DOOR, PERSONNEL_DOORS } from '../../constants/accessibilityLayout';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { meshPieces } from '../../test/meshPieces';
import { millFrontageMaps } from '../../textures/brick';
import { courses, HALL_BRICK, HALL_SIDES, HALL_WALL, hallBrickMap } from './hallMasonry';
import {
  alongHall,
  buildHallInside,
  glazingOverWalls,
  hallDoorways,
  HALL_FIXTURES,
  hallGlassFoot,
  hallLowWindows,
  hallRuns,
  LOW_WINDOW,
  lowWindowGlass,
} from './hallWalls';
import { buildMillFrontage } from './MillFrontage';
import { buildFactoryGlazing } from './OptimizedFactoryInfrastructure';

const off = { whole: false, lifted: false, walls: false };
const was = buildMillFrontage(undefined, off);
const now = buildMillFrontage(undefined, { ...off, walls: true });
const panes = glazingOverWalls(buildFactoryGlazing());
const inside = buildHallInside();
const triangles = (g: THREE.BufferGeometry) =>
  (g.index?.count ?? g.getAttribute('position').count) / 3;

const both = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
const solid = [now.brick, inside].flatMap((g) => meshPieces(g, both));

function touches(volume: THREE.Box3, geometries: THREE.BufferGeometry[]): boolean {
  const t = new THREE.Triangle();
  return geometries.some((g) => {
    const p = g.getAttribute('position');
    const count = g.index?.count ?? p.count;
    for (let i = 0; i < count; i += 3) {
      const at = (j: number) => g.index?.getX(i + j) ?? i + j;
      t.a.fromBufferAttribute(p, at(0));
      t.b.fromBufferAttribute(p, at(1));
      t.c.fromBufferAttribute(p, at(2));
      if (volume.intersectsTriangle(t)) return true;
    }
    return false;
  });
}

describe('the hall in one masonry', () => {
  it('lays whole courses, solid at the back and west, waist high elsewhere', () => {
    expect(HALL_BRICK.tile / HALL_BRICK.course).toBe(16);
    expect(HALL_SIDES.filter((s) => s.solid).map((s) => s.id)).toEqual(['back', 'west']);
    expect(HALL_WALL.top).toBeCloseTo(4, 6);
    expect(HALL_WALL.baseSill).toBeLessThanOrEqual(1.1);
    for (const y of [LOW_WINDOW.sill, LOW_WINDOW.spring, HALL_WALL.dadoTop])
      expect((y / courses(1)) % 1).toBeCloseTo(0, 6);
  });

  it('keeps the walls inside the old plinth, so what stops a walker has not moved', () => {
    for (const side of HALL_SIDES) {
      const runs = hallRuns(side);
      expect(runs[0].from).toBeCloseTo(-side.half - HALL_WALL.half, 6);
      expect(runs[runs.length - 1].to).toBeCloseTo(side.half + HALL_WALL.half, 6);
    }
    expect(HALL_WALL.thickness).toBe(0.55);
  });
});

describe('ways through the walls (B15)', () => {
  it.each(Object.values(SITE_LAYOUT.portals))(
    'leaves $id open through the whole wall',
    ({ centre, normal, halfWidth, height }) => {
      const size = new THREE.Vector3(
        normal[0] ? 4 : 2 * halfWidth,
        height,
        normal[2] ? 4 : 2 * halfWidth
      );
      const middle = new THREE.Vector3(centre[0], height / 2, centre[2]);
      const volume = new THREE.Box3().setFromCenterAndSize(middle, size);
      expect(touches(volume, [now.brick, now.trim, now.lamps, inside])).toBe(false);
    }
  );

  it.each(PERSONNEL_DOORS)('leaves the $id door and its whole landing open', (door) => {
    const { openingHalfWidth, clearHeight, landing, openingTop } = PERSONNEL_DOOR;
    const through = new THREE.Box3().setFromCenterAndSize(
      new THREE.Vector3(door.x, clearHeight / 2, door.wallZ),
      new THREE.Vector3(2 * openingHalfWidth - 0.002, clearHeight, 4)
    );
    expect(touches(through, [now.brick, now.trim, inside])).toBe(false);
    const outside = new THREE.Box3().setFromCenterAndSize(
      new THREE.Vector3(door.x, openingTop / 2, door.wallZ + (door.outward * landing.depth) / 2),
      new THREE.Vector3(landing.width, openingTop, landing.depth)
    );
    expect(touches(outside, [now.brick, now.trim, now.lamps])).toBe(false);
  });

  it('stands nothing in the walk beside the walls', () => {
    // From head height down, nothing is further off the painted face than a
    // fire bucket on its hook.
    const { bounds } = SITE_LAYOUT.factory;
    const walk = new THREE.Box3(
      new THREE.Vector3(-bounds.maxX + 0.62, 0.01, -bounds.maxZ + 0.62),
      new THREE.Vector3(bounds.maxX - 0.62, 3, bounds.maxZ - 0.62)
    );
    expect(touches(walk, [inside])).toBe(false);
  });
});

describe('the walls from inside', () => {
  const ray = new THREE.Raycaster();
  /** Whether a level look from the hall at a place on a wall is stopped by the wall. */
  function stopped(side: (typeof HALL_SIDES)[number], u: number, y: number): boolean {
    const front = Math.abs(Math.cos(side.yaw)) > 0.5;
    const out = new THREE.Vector3(Math.sin(side.yaw), 0, Math.cos(side.yaw)).round();
    const from = out.clone().multiplyScalar(side.reach - 0.6);
    from.y = y;
    if (front) from.x = alongHall(side, u);
    else from.z = alongHall(side, u);
    ray.set(from, out);
    ray.far = 1.2;
    return ray.intersectObjects(solid).length > 0;
  }

  it('has no gap in them but the doors and the low windows', () => {
    for (const side of HALL_SIDES) {
      const doors = hallDoorways(side);
      const windows = hallLowWindows(side);
      for (let u = -side.half + 0.4; u <= side.half - 0.4; u += 0.47)
        for (const y of side.solid ? [0.07, 0.5, 0.94, 1.7, 2.3, 3.3, 3.97] : [0.07, 0.5, 0.94]) {
          const door = doors.some((d) => Math.abs(d.u - u) < d.half + 0.03 && y < d.head + 0.03);
          const nearWindow = windows.some(
            (w) => Math.abs(w - u) < LOW_WINDOW.half + LOW_WINDOW.splay + 0.03
          );
          if (door || (nearWindow && y > LOW_WINDOW.sill && y < 3)) continue;
          expect(stopped(side, u, y), `${side.id} at ${u.toFixed(2)}, ${y}`).toBe(true);
        }
    }
  }, 60_000);

  it('puts low windows beside the walks, clear of the columns, alarms, doors and posts', () => {
    const west = HALL_SIDES.find((s) => s.id === 'west')!,
      back = HALL_SIDES.find((s) => s.id === 'back')!;
    expect(hallLowWindows(west)).toHaveLength(14);
    expect(hallLowWindows(back)).toHaveLength(8);
    expect(hallLowWindows(HALL_SIDES.find((s) => s.id === 'front')!)).toEqual([]);
    const things: Record<'west' | 'back', number[]> = {
      west: [-50, -30, -10, 10, 30, 50, -30, -6, 18, 34],
      back: [-40, -20, 20, 40, -28, 28],
    };
    for (const side of [west, back])
      for (const u of hallLowWindows(side)) {
        for (const at of things[side.id as 'west' | 'back'])
          expect(Math.abs(alongHall(side, u) - at)).toBeGreaterThan(LOW_WINDOW.half + 0.1);
        for (const door of hallDoorways(side))
          expect(Math.abs(door.u - u)).toBeGreaterThan(door.half + LOW_WINDOW.half + 0.3);
      }
  });
});

describe('the glass over the walls', () => {
  const sideOf = (p: { position: readonly number[]; scale: readonly number[] }) => {
    const front = p.scale[0] > p.scale[2];
    const id = front ? (p.position[2] > 0 ? 'front' : 'back') : p.position[0] < 0 ? 'west' : 'east';
    return HALL_SIDES.find((s) => s.id === id)!;
  };

  it('starts at the top of the masonry on every side and never behind it', () => {
    expect(panes.length).toBeGreaterThan(60);
    for (const pane of panes) {
      const side = sideOf(pane);
      expect(pane.position[1] - pane.scale[1] / 2).toBeGreaterThanOrEqual(
        hallGlassFoot(side) - 1e-6
      );
    }
    // The frame under each lowest pane is let into the stone it stands on.
    for (const side of HALL_SIDES) {
      const top = side.solid ? HALL_WALL.copingTop : HALL_WALL.baseSill;
      expect(hallGlassFoot(side) - 0.14).toBeLessThan(top);
      expect(hallGlassFoot(side)).toBeGreaterThan(top);
    }
  });

  it('glazes each low window inside the wall', () => {
    const glass = lowWindowGlass();
    expect(glass).toHaveLength(22);
    for (const { position, scale } of glass) {
      const across = scale[0] > scale[2] ? 2 : 0;
      const reach = across === 2 ? 50 : 40;
      expect(Math.abs(Math.abs(position[across]) - reach)).toBeLessThan(HALL_WALL.half);
      expect(position[1] - scale[1] / 2).toBeGreaterThan(LOW_WINDOW.sill);
    }
  });
});

it('hangs its boards and buckets on bare wall, clear of windows, columns and doors', () => {
  for (const { side: id, along } of HALL_FIXTURES) {
    const side = HALL_SIDES.find((s) => s.id === id)!;
    const columns = id === 'back' ? [-40, -20, 20, 40] : [-50, -30, -10, 10, 30, 50];
    for (const column of columns) expect(Math.abs(column - along)).toBeGreaterThan(1.02 + 0.21);
    for (const u of hallLowWindows(side))
      expect(Math.abs(alongHall(side, u) - along)).toBeGreaterThan(
        1.02 + LOW_WINDOW.half + LOW_WINDOW.splay
      );
    for (const door of hallDoorways(side))
      expect(Math.abs(alongHall(side, door.u) - along)).toBeGreaterThan(1.02 + door.half);
  }
});

it('adds less than half the triangles one view may gain', () => {
  const added =
    triangles(now.brick) -
    triangles(was.brick) +
    triangles(now.trim) -
    triangles(was.trim) +
    triangles(inside);
  expect(added).toBeGreaterThan(0);
  expect(added).toBeLessThan(20000);
  expect(triangles(now.lamps)).toBe(triangles(was.lamps));
});

it('lifts the darkest bricks of the wall and leaves the rest and the joints alone', () => {
  const [from, to] = [millFrontageMaps().map, hallBrickMap()].map((m) => m.image.data!);
  const face = (d: ArrayLike<number>, x: number, y: number) => d[(y * 256 + x) * 4];
  let lifted = 0;
  for (let row = 0; row < 16; row++)
    for (let brick = 0; brick < 8; brick++) {
      const [x, y] = [(brick * 32 + (row % 2 ? 0 : 16)) % 256, row * 16 + 8];
      expect(face(to, x, y)).toBeGreaterThanOrEqual(face(from, x, y));
      if (face(to, x, y) > face(from, x, y)) lifted++;
    }
  expect(lifted / 128).toBeGreaterThan(0.1);
  expect(lifted / 128).toBeLessThan(0.45);
  // The joint along the foot of a course.
  for (let x = 0; x < 256; x++) expect(face(to, x, 0)).toBe(face(from, x, 0));
});
