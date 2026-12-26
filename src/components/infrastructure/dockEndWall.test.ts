import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DOCK_DOORWAY } from '../truckbay/dockDoorParts';
import {
  DOCK_END_PLANS,
  DOCK_WALL,
  buildDockBrick,
  buildDockDoors,
  buildDockInside,
  buildDockIron,
  dockLeaves,
  dockPanes,
} from './dockEndWall';

/** Which points of a grid across the wall any of the shapes stand in front of, seen square on. */
const STEP = 0.05;
function covered(half: number, shapes: readonly THREE.BufferGeometry[]) {
  const columns = Math.ceil((2 * half) / STEP);
  const rows = Math.ceil(DOCK_WALL.top / STEP);
  const grid = new Uint8Array(columns * rows);
  // Off the round numbers, so no point falls exactly along an edge.
  const xAt = (i: number) => -half + (i + 0.5137) * STEP;
  const yAt = (j: number) => (j + 0.4871) * STEP;
  for (const shape of shapes) {
    const p = shape.getAttribute('position');
    const index = shape.index!;
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      const [ax, ay, bx, by, cx, cy] = [a, b, c].flatMap((k) => [p.getX(k), p.getY(k)]);
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (Math.abs(area) < 1e-9) continue;
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) + half) / STEP) - 1);
      const i1 = Math.min(columns - 1, Math.ceil((Math.max(ax, bx, cx) + half) / STEP));
      const j0 = Math.max(0, Math.floor(Math.min(ay, by, cy) / STEP) - 1);
      const j1 = Math.min(rows - 1, Math.ceil(Math.max(ay, by, cy) / STEP));
      for (let row = j0; row <= j1; row += 1)
        for (let col = i0; col <= i1; col += 1) {
          const [x, y] = [xAt(col), yAt(row)];
          const u = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / area;
          const v = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / area;
          if (u >= 0 && v >= 0 && u + v <= 1) grid[row * columns + col] = 1;
        }
    }
  }
  const points: { x: number; y: number; solid: boolean }[] = [];
  for (let row = 0; row < rows; row += 1)
    for (let col = 0; col < columns; col += 1)
      points.push({ x: xAt(col), y: yAt(row), solid: grid[row * columns + col] === 1 });
  return points;
}

describe.each(['shipping', 'receiving'] as const)('the %s dock end', (dock) => {
  const plan = DOCK_END_PLANS[dock];
  const shapes = {
    brick: buildDockBrick(plan),
    inside: buildDockInside(plan),
    iron: buildDockIron(plan),
    doors: buildDockDoors(plan),
  };
  const points = covered(plan.half - 0.03, Object.values(shapes));
  const panes = dockPanes(plan);
  const inPane = (x: number, y: number) =>
    panes.some(
      ({ position, size }) =>
        Math.abs(x - position[0]) <= size[0] / 2 + 0.02 &&
        Math.abs(y - position[1]) <= size[1] / 2 + 0.02
    );

  it('shows no sky anywhere but through glass and the truck door', () => {
    const holes = points.filter(
      ({ x, y, solid }) =>
        !solid &&
        !inPane(x, y) &&
        !(Math.abs(x) < DOCK_DOORWAY.half && y < DOCK_DOORWAY.height) &&
        y > 0.02
    );
    expect(holes.map(({ x, y }) => `${x.toFixed(2)}, ${y.toFixed(2)}`)).toEqual([]);
    // And the glass is really open to the light: the windows are holes in the brick.
    expect(points.filter(({ x, y, solid }) => !solid && inPane(x, y)).length).toBeGreaterThan(2000);
  });

  it('keeps the truck door’s way clear, deck to head', () => {
    const inTheWay = points.filter(
      ({ x, y, solid }) => solid && Math.abs(x) < 1.3 && y > 0.8 && y < DOCK_DOORWAY.height - 0.05
    );
    expect(inTheWay).toEqual([]);
  });

  it('puts nothing in the forklift’s channel but the plate’s own frame, below the deck', () => {
    const p = shapes.doors.getAttribute('position');
    for (let i = 0; i < p.count; i += 1)
      if (Math.abs(p.getX(i)) < 1.9 && p.getY(i) > 0.72 && p.getY(i) < 4)
        expect(Math.abs(p.getX(i)), `at z ${p.getZ(i)}, y ${p.getY(i)}`).toBeGreaterThan(1.35);
  });

  it('spans its half of the bay with folding leaves, edge to edge', () => {
    const leaves = dockLeaves(plan).filter((leaf) => leaf.x > 0);
    expect(leaves).toHaveLength(plan.leaves);
    const width = leaves.reduce((sum, { width: w, yaw }) => sum + w * Math.cos(yaw), 0);
    expect(plan.pier - plan.middle - width).toBeLessThan(0.05);
  });

  it('keeps the door controls’ back plates 4 mm behind their boxes', () => {
    // hall shell: interlock boxes with their backs on world z 47.525, up to y 4.62.
    const p = shapes.iron.getAttribute('position');
    let face = Infinity;
    for (let i = 0; i < p.count; i += 1)
      if (Math.abs(p.getX(i) - plan.endColumn) < 0.27 && p.getY(i) > 1.4 && p.getY(i) < 4.8)
        face = Math.min(face, p.getZ(i));
    expect(48 + face).toBeCloseTo(47.525, 2);
  });

  it('stays inside a mesh’s limits', () => {
    let triangles = 0;
    for (const [name, shape] of Object.entries(shapes)) {
      expect(shape.getAttribute('position').count, name).toBeLessThanOrEqual(32_767);
      expect(shape.index!.count, name).toBeLessThanOrEqual(24_000);
      for (const need of ['color', 'normal', 'position', 'uv'])
        expect(shape.hasAttribute(need), `${name} ${need}`).toBe(true);
      triangles += shape.index!.count / 3;
    }
    expect(triangles).toBeLessThan(26_000);
  });
});
