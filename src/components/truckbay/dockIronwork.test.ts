import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  DOCK_MIRROR,
  DOCK_WALL_U,
  buildDockFittings,
  buildMirrorDomes,
  floodArm,
  floodHeads,
  manifestAt,
  buildWallGlow,
} from './dockIronwork';
import { DOCK_END_PLANS } from '../infrastructure/dockEndWall';
import { DOCK_HOOD } from './dockDoorParts';
import { DOCK_DOOR_FRAME, DOCK_FLOOD_HEADS, DOCK_PLATFORM_SECTION } from './dockApronLayout';

/** Nearest any corner of the ironwork comes to a point. */
const nearest = (shape: THREE.BufferGeometry, x: number, y: number, z: number): number => {
  const p = shape.getAttribute('position');
  let best = Infinity;
  for (let i = 0; i < p.count; i += 1)
    best = Math.min(best, Math.hypot(p.getX(i) - x, p.getY(i) - y, p.getZ(i) - z));
  return best;
};

describe.each([true, false])('the dock fittings (brick wall %s)', (wall) => {
  const iron = buildDockFittings(wall);

  it('carries each lamp on an arm rooted in the wall or the door frame', () => {
    const head = floodHeads(wall);
    for (const side of [-1, 1] as const) {
      const arm = floodArm(wall, side);
      const root = arm[0];
      const end = arm[arm.length - 1];
      if (wall) expect(root[2]).toBeLessThanOrEqual(DOCK_WALL_U);
      else expect(Math.abs(root[0])).toBeLessThanOrEqual(DOCK_DOOR_FRAME.halfWidth);
      expect(Math.abs(end[0])).toBeCloseTo(Math.abs(head.xs[0]));
      // The housing is 0.3 m tall about the head: the arm ends inside its top.
      expect(end[1] - head.y).toBeGreaterThan(0.1);
      expect(end[1] - head.y).toBeLessThan(0.15);
      expect(end[2]).toBe(head.u);
      expect(nearest(iron, end[0], end[1], end[2])).toBeLessThan(0.1);
    }
  });

  it('stands each mirror on a post in the ground, clear of the platforms', () => {
    const m = DOCK_MIRROR;
    for (const side of [-1, 1]) {
      expect(nearest(iron, side * m.postX, 0, m.u)).toBeLessThan(0.1);
      expect(nearest(iron, side * m.headX, m.y, m.u)).toBeLessThan(m.radius + 0.05);
    }
    expect(m.postX).toBeGreaterThan(DOCK_PLATFORM_SECTION.x + DOCK_PLATFORM_SECTION.width / 2 + 1);
  });

  it('has something under the manifest box', () => {
    const [x, y, u] = manifestAt(wall);
    if (wall) expect(u - DOCK_WALL_U).toBeLessThan(0.05);
    else expect(nearest(iron, x, y, u)).toBeLessThan(0.4);
  });

  it('keeps out of the forklift channel and is one modest mesh', () => {
    const p = iron.getAttribute('position');
    for (let i = 0; i < p.count; i += 1)
      if (p.getY(i) < 4.3) expect(Math.abs(p.getX(i))).toBeGreaterThan(2);
    expect(p.count).toBeLessThan(32_767);
    expect(iron.index!.count).toBeLessThan(24_000);
  });
});

it('leaves the lamp heads where they were without a wall', () => {
  expect(floodHeads(false)).toBe(DOCK_FLOOD_HEADS);
});

it('gives the mirrors a dome, not a disc', () => {
  const domes = buildMirrorDomes();
  domes.computeBoundingBox();
  const p = domes.getAttribute('position');
  // Depth along each mirror's own axis.
  let deep = -Infinity;
  let shallow = Infinity;
  for (let i = 0; i < p.count; i += 1) {
    if (p.getX(i) < 0) continue;
    const x = p.getX(i) - DOCK_MIRROR.headX;
    const z = p.getZ(i) - DOCK_MIRROR.u;
    const depth = -x * Math.sin(DOCK_MIRROR.turn) + z * Math.cos(DOCK_MIRROR.turn);
    deep = Math.max(deep, depth);
    shallow = Math.min(shallow, depth);
  }
  expect(deep - shallow).toBeCloseTo(DOCK_MIRROR.dome, 2);
});

describe.each(['shipping', 'receiving'] as const)('the lamplight on the %s wall', (dock) => {
  const glow = buildWallGlow(dock);
  const p = glow.getAttribute('position');
  const colour = glow.getAttribute('color');

  it('is brightest close under each lamp and gone at the foot of the wall', () => {
    const head = floodHeads(true);
    const best = [-1, 1].map((side) => {
      let [at, most] = [-1, 0];
      for (let i = 0; i < p.count; i += 1)
        if (p.getX(i) * side > 0 && Math.abs(p.getX(i)) < DOCK_END_PLANS[dock].middle)
          if (colour.getX(i) > most) [at, most] = [i, colour.getX(i)];
      return at;
    });
    for (const i of best) {
      expect(Math.abs(Math.abs(p.getX(i)) - head.xs[1])).toBeLessThan(0.2);
      expect(head.y - p.getY(i)).toBeLessThan(1);
    }
    for (let i = 0; i < p.count; i += 1)
      if (p.getY(i) < 0.51) expect(colour.getX(i)).toBeLessThan(1e-6);
  });

  it('lies on the wall, clear of the hood and the doorway', () => {
    for (let i = 0; i < p.count; i += 1) {
      expect(Math.abs(p.getX(i))).toBeGreaterThan(DOCK_HOOD.half);
      expect(p.getZ(i)).toBeLessThan(DOCK_WALL_U + 0.12);
    }
  });
});
