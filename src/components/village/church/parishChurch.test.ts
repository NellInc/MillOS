/**
 * Holds the parish church (ART F4) to its plan: that its shape stays inside
 * what can be drawn in one go, that what looks solid is solid, that its two
 * doors can be reached, and that every piece of the churchyard still stands
 * somewhere sensible round it.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  CHURCH_PATHS,
  CHURCH_STREET_WALLS,
  PARISH_CHURCH,
  PARISH_CHURCH_Z,
  parishChurchSolids,
} from '../../../constants/parishChurchLayout';
import { CHURCH_BANDS, CHURCH_SHEET_HEIGHT } from '../../../textures/parishChurchTextures';
import { arrangeChurchyard, CHURCHYARD_MOVES, CHURCHYARD_POOLS } from './churchyardMoves';
import { parishChurchGeometry, ROSE } from './parishChurchGeometry';
import { parishPorchGeometry } from './parishLychgate';

vi.mock('../../../utils/critterAudio', () => ({ playCritterSound: vi.fn() }));

const { tower, nave, chancel, porch } = PARISH_CHURCH;
const { body, glass } = parishChurchGeometry();
const porchMesh = parishPorchGeometry();
type Triangle = readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3];
function triangles(geometry: THREE.BufferGeometry): Triangle[] {
  const p = geometry.getAttribute('position');
  const count = geometry.index?.count ?? p.count;
  const at = (i: number) =>
    new THREE.Vector3().fromBufferAttribute(p, geometry.index?.getX(i) ?? i);
  return Array.from({ length: count / 3 }, (_, k) => [at(k * 3), at(k * 3 + 1), at(k * 3 + 2)]);
}
/** How far a point is outside the nearest of some boxes; negative is how deep inside. */
const outside = (
  boxes: readonly { minX: number; maxX: number; minZ: number; maxZ: number }[],
  x: number,
  z: number
) => Math.min(...boxes.map((b) => Math.max(b.minX - x, x - b.maxX, b.minZ - z, z - b.maxZ)));

describe('parish church geometry', () => {
  it('stays within packed draws, with clean normals and courses that do not leave their band', () => {
    expect(glass.index!.count / 3).toBeLessThan(400);
    const bands = Object.values(CHURCH_BANDS).map(({ from, to }) => [
      from / CHURCH_SHEET_HEIGHT,
      to / CHURCH_SHEET_HEIGHT,
    ]);
    for (const mesh of [body, porchMesh]) {
      expect(mesh.index!.count).toBeLessThanOrEqual(24_000);
      expect(mesh.getAttribute('position').count).toBeLessThanOrEqual(32_767);
      const [p, n, uv] = ['position', 'normal', 'uv'].map((name) => mesh.getAttribute(name));
      const seen = new Set<number>();
      for (let i = 0; i < p.count; i++) {
        expect(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i))).toBe(true);
        expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1, 4);
        seen.add(bands.findIndex(([from, to]) => uv.getY(i) > from && uv.getY(i) < to));
      }
      expect([...seen].sort()).toEqual([0, 1, 2, 3, 4]);
      // A triangle never straddles two bands, or a wall would show a stripe of slate.
      const index = mesh.index!;
      for (let i = 0; i < index.count; i += 3) {
        const rows = [0, 1, 2].map((k) => {
          const v = uv.getY(index.getX(i + k));
          return bands.findIndex(([from, to]) => v > from && v < to);
        });
        expect(new Set(rows).size).toBe(1);
      }
    }
  });

  it('faces every triangle the way its normal says', () => {
    for (const mesh of [body, porchMesh]) {
      const n = mesh.getAttribute('normal');
      const wrong = triangles(mesh).filter(([a, b, c], k) => {
        const face = b.clone().sub(a).cross(c.clone().sub(a));
        // Slivers under a tenth of a square centimetre have no direction to speak of.
        if (face.length() < 2e-5) return false;
        face.normalize();
        return face.dot(new THREE.Vector3().fromBufferAttribute(n, mesh.index!.getX(k * 3))) < 0.99;
      });
      expect(wrong).toHaveLength(0);
    }
  });

  it('has the shape of a church: the tower over the west door, a long steep nave, a lower chancel', () => {
    const top = (z0: number, z1: number) =>
      Math.max(
        ...triangles(body)
          .flat()
          .filter((p) => p.z > z0 && p.z < z1)
          .map((p) => p.y)
      );
    expect(top(4, 5)).toBeGreaterThan(20);
    expect(top(-5, 0)).toBeLessThan(nave.ridge + 0.5);
    expect(top(-9, -7)).toBeLessThan(nave.ridge - 1.5);
    const pitch = Math.atan2(nave.ridge - nave.eaves, nave.half);
    expect(THREE.MathUtils.radToDeg(pitch)).toBeGreaterThan(50);
    expect(tower.z1 - chancel.z0).toBeGreaterThan(2 * nave.half * 2);
  });
});

describe('parish church solids', () => {
  const stone = [body, porchMesh].flatMap((mesh) => triangles(mesh).flat());
  const walls = parishChurchSolids().filter((s) => !/yard-wall|lychgate/.test(s.id));

  it('stops a body wherever stone stands between knee and shoulder', () => {
    const { x0, x1, z, half, wall } = porch;
    const loose = stone
      // The lychgate stands apart, in the street wall.
      .filter((p) => p.x < 7)
      .filter((p) => p.y > 0.6 && p.y < 1.9)
      // The porch is walked into: its benches and notices are inside it.
      .filter((p) => !(p.x > x0 - 0.3 && p.x < x1 && Math.abs(p.z - z) < half - wall + 0.02))
      .filter((p) => outside(walls, p.x, p.z) > 0.17);
    expect(loose.map((p) => p.toArray().map((v) => v.toFixed(2)))).toEqual([]);
  });

  it('declares no wall where there is none', () => {
    const drawn = stone.filter((p) => p.y < 2.2);
    for (const box of walls)
      for (const [axis, at] of [
        ['x', box.minX],
        ['x', box.maxX],
        ['z', box.minZ],
        ['z', box.maxZ],
      ] as const) {
        const across = axis === 'x' ? 'z' : 'x';
        const [low, high] = axis === 'x' ? [box.minZ, box.maxZ] : [box.minX, box.maxX];
        const near = drawn.some(
          (p) => Math.abs(p[axis] - at) < 0.13 && p[across] > low - 0.13 && p[across] < high + 0.13
        );
        expect(near, `${box.id} ${axis} ${at}`).toBe(true);
      }
  });
});

describe('with F4 on', () => {
  let blocks: (x: number, z: number, radius?: number) => boolean;
  let toWorld: (x: number, z: number) => readonly [number, number];
  let craft: { body: THREE.BufferGeometry; lens: THREE.BufferGeometry };
  let moved: THREE.BufferGeometry;
  beforeAll(async () => {
    const { artTerm } = await import('../../../runtime/artSwitches');
    artTerm('F4').value = 1;
    blocks = (await import('../../../utils/walkingObstacles')).walkingObstacleBlocks;
    const { landmarkLocalToWorld, SITE_LAYOUT } = await import('../../../constants/siteLayout');
    toWorld = (x, z) => {
      const [wx, , wz] = landmarkLocalToWorld(SITE_LAYOUT.landmarks.village, [
        x,
        0,
        z + PARISH_CHURCH_Z,
      ]);
      return [wx, wz];
    };
    craft = (await import('../../VillageArea')).CHURCHYARD_CRAFT;
    moved = arrangeChurchyard(craft.body);
  }, 120_000);

  const walk = (from: readonly [number, number], to: readonly [number, number]) => {
    const steps = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 0.1);
    return Array.from({ length: steps + 1 }, (_, i) => [
      from[0] + ((to[0] - from[0]) * i) / steps,
      from[1] + ((to[1] - from[1]) * i) / steps,
    ]).filter(([x, z]) => blocks(...toWorld(x, z)));
  };

  it('lets a visitor in from the street, through the lychgate, to the porch door', () => {
    expect(walk([13, porch.z], [9.4, PARISH_CHURCH.lychgateZ])).toEqual([]);
    expect(walk([9.4, PARISH_CHURCH.lychgateZ], [nave.half + 0.45, porch.z])).toEqual([]);
    expect(blocks(...toWorld(nave.half + 0.3, porch.z))).toBe(true);
  });

  it('roofs the lychgate over its two walls and leaves headroom under every timber', () => {
    const { side, wallReach } = PARISH_CHURCH.lychgate;
    const gate = triangles(porchMesh)
      .flat()
      .filter((p) => p.x > 7);
    const way = gate.filter((p) => Math.abs(p.z - PARISH_CHURCH.lychgateZ) < CHURCH_PATHS[0].halfZ);
    expect(Math.min(...way.map((p) => p.y))).toBeGreaterThan(1.95);
    const box = new THREE.Box3().setFromPoints(gate);
    expect(box.max.x - 9.4).toBeGreaterThan(wallReach);
    expect(box.max.y).toBeGreaterThan(4);
    // Braces leave the posts above head height only where a head can go.
    for (const hand of [-1, 1])
      expect(blocks(...toWorld(9.4, PARISH_CHURCH.lychgateZ + hand * side))).toBe(true);
  });

  it('lets a visitor up the church walk to the west door, and right round the outside', () => {
    expect(walk([0, 20], [0, tower.z1 + 0.45])).toEqual([]);
    expect(blocks(...toWorld(0, tower.z1 + 0.3))).toBe(true);
    const round = [
      [0, 8.6],
      [-5.2, 8.6],
      [-5.2, -8.6],
      [-3.1, -9.95],
      [3.1, -9.95],
      [5.2, -8.6],
      [5.2, -1.2],
      [7, -1.2],
      [7, 4.2],
      [4, 8.6],
      [0, 8.6],
    ] as const;
    round.slice(1).forEach((to, i) => expect(walk(round[i], to), `leg ${i}`).toEqual([]));
  });

  it('closes the churchyard wall everywhere but its two gates', () => {
    for (let z = -10; z < 10.5; z += 0.25) {
      expect(blocks(...toWorld(-9.4, z))).toBe(true);
      const gate = Math.abs(z - PARISH_CHURCH.lychgateZ);
      if (gate > PARISH_CHURCH.lychgateHalf)
        expect(blocks(...toWorld(9.4, z)), `street wall ${z}`).toBe(true);
      if (gate < 1.2) expect(blocks(...toWorld(9.4, z)), `lychgate ${z}`).toBe(false);
    }
  });

  it('finds every piece it moves, whole', () => {
    const all = triangles(craft.body);
    for (const { piece, from } of CHURCHYARD_MOVES) {
      const [x0, x1, z0, z1, y0 = -1] = from;
      const inside = (p: THREE.Vector3) => p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1 && p.y > y0;
      const touching = all.filter((t) => t.some(inside));
      expect(touching.length, piece).toBeGreaterThan(10);
      expect(
        touching.filter((t) => !t.every(inside)),
        piece
      ).toHaveLength(0);
    }
    const dropped = all.length - triangles(moved).length;
    expect(dropped).toBeGreaterThan(0);
  });

  it('stands nothing in a wall, a doorway or a path', () => {
    const { x0, half } = porch;
    const walls = parishChurchSolids().filter((s) => !/yard-wall|lychgate/.test(s.id));
    const boundary = parishChurchSolids().filter((s) => /yard-wall/.test(s.id));
    const sunk: string[] = [];
    const inTheWay: string[] = [];
    for (const t of triangles(moved)) {
      const p = t[0].clone().add(t[1]).add(t[2]).divideScalar(3);
      const name = p
        .toArray()
        .map((v) => v.toFixed(2))
        .join(' ');
      // Above their first slope the buttresses stand further back, and lanterns hang on them.
      const near = p.y > 2.2 ? walls.filter((s) => !/buttress/.test(s.id)) : walls;
      // Ivy, brackets and the trellis are let into the plinth; nothing goes deeper.
      if (outside(near, p.x, p.z) < -0.16) sunk.push(name);
      if (p.y < 0.6 && outside(boundary, p.x, p.z) < -0.1) sunk.push(name);
      const low = p.y > 0.06 && p.y < 1.95;
      if (low && Math.abs(p.z - porch.z) < 0.9 && p.x > x0 && p.x < 12) inTheWay.push(name);
      if (low && Math.abs(p.x) < 1.15 && p.z > tower.z1 && p.z < 14) inTheWay.push(name);
      if (low && p.x > x0 && p.x < porch.x1 && Math.abs(p.z - porch.z) < half) inTheWay.push(name);
    }
    expect(sunk).toEqual([]);
    expect(inTheWay).toEqual([]);
  });

  it('keeps every lamp over its pool of light', () => {
    const lens = triangles(arrangeChurchyard(craft.lens, 'lens')).flat();
    for (const [x, , z] of CHURCHYARD_POOLS)
      expect(
        lens.some((p) => Math.hypot(p.x - x, p.z - z) < 1),
        `${x} ${z}`
      ).toBe(true);
  });

  it('shows the whole rose window from the church walk, over the yard and through the gap', () => {
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const scene = [moved, body, porchMesh, glass].map((g) => new THREE.Mesh(g, material));
    const eye = new THREE.Vector3(0, 1.7, 17);
    const ray = new THREE.Raycaster();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r = ROSE.radius * 0.9;
      const target = new THREE.Vector3(Math.cos(a) * r, ROSE.y + Math.sin(a) * r, tower.z1 - 0.1);
      ray.set(eye, target.clone().sub(eye).normalize());
      const hit = ray.intersectObjects(scene, false)[0];
      expect(hit.point.z).toBeLessThan(tower.z1 + 0.1);
      expect(hit.point.z).toBeGreaterThan(tower.z1 - 0.5);
    }
  });

  it('opens the street wall for the lychgate and paves the way to it', () => {
    const [back, front] = CHURCH_STREET_WALLS;
    const middle = PARISH_CHURCH_Z + PARISH_CHURCH.lychgateZ;
    expect(front[0][1] - back[1][1]).toBeCloseTo(PARISH_CHURCH.lychgateHalf * 2);
    expect((front[0][1] + back[1][1]) / 2).toBeCloseTo(middle);
    const [way] = CHURCH_PATHS;
    expect(way.x - way.halfX).toBeLessThan(porch.x1 + 0.15);
    // The street's cobbles begin at x 10.5.
    expect(way.x + way.halfX).toBeGreaterThan(10.5);
  });
});
