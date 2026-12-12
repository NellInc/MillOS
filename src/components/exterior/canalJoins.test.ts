import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { CANAL_OUTLET_STONES, CANAL_WATER_Y } from '../FactoryExterior';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { EXTERIOR_LAYERS } from '../../constants/renderLayers';
import {
  CANAL_OUTLET,
  CANAL_WALL_STAIN,
  canalClosedEndSpec,
  canalEastBankSections,
  canalFootingRects,
  canalHeads,
  createCanalFootingGeometry,
  createCanalOutletSurface,
  createCanalWallStainGeometry,
} from './canalOutletGeometry';

// 2026-11-07, Nell: "Canal end near river, end is fucked", "Z-fighting here
// also", "The other end of the canal isn't flush either." The canal ran 1 m past
// the outlet to an open end whose water hung over the grass, a 1 m bank stub
// shared a plane with the outlet wall's end, and the closed head stood 0.5 m
// proud of the banks. These pin the assembled ring of stone and water in world
// space, at a millimetre.
const MM = 1e-3;
const canal = SITE_LAYOUT.exteriorFeatures.canal;
const [cx, , cz] = canal.position;
const heads = canalHeads(canal.length, cz);
const box = (min: [number, number, number], max: [number, number, number]) =>
  new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(...max));
const centred = (position: readonly number[], size: readonly number[]) =>
  new THREE.Box3().setFromCenterAndSize(
    new THREE.Vector3(...(position as [number, number, number])),
    new THREE.Vector3(...(size as [number, number, number]))
  );

// The main canal's own stone, as the Canal component places it.
const westBank = box(
  [cx - canal.width / 2 - 0.5, -0.45, cz + heads.north],
  [cx - canal.width / 2 + 0.5, 1.05, cz + heads.south]
);
const eastBanks = canalEastBankSections(canal.length, cz).map(([start, end]) =>
  box([cx + canal.width / 2 - 0.5, -0.45, cz + start], [cx + canal.width / 2 + 0.5, 1.05, cz + end])
);
const closed = canalClosedEndSpec(canal.width, canal.length);
const closedHead = centred([cx, closed.position[1], cz + closed.position[2]], closed.size);
const stones = CANAL_OUTLET_STONES.map(({ position, size, coping }) => ({
  bounds: centred(position, size),
  coping: coping === true,
}));
const walls = stones.filter((s) => !s.coping && s.bounds.max.y > CANAL_OUTLET.wallTop - MM);
const copings = stones.filter((s) => s.coping).map((s) => s.bounds);
const southWall = walls.find((w) => w.bounds.min.z > CANAL_OUTLET.south - MM)!.bounds;
const northWall = walls.find(
  (w) => Math.abs(w.bounds.max.z - (CANAL_OUTLET.south - CANAL_OUTLET.width)) < MM
)!.bounds;
const water = {
  minX: cx - (canal.width - 1) / 2,
  maxX: cx + (canal.width - 1) / 2,
  minZ: cz + heads.north,
  maxZ: cz + heads.south,
};

describe('main canal ring of walls and water', () => {
  it('closes both heads at the banks height, with no stone volume shared', () => {
    const ring = [westBank, ...eastBanks, closedHead, southWall, northWall];
    for (const piece of [westBank, ...eastBanks, closedHead]) {
      expect(piece.max.y).toBeCloseTo(CANAL_OUTLET.wallTop, 6);
      expect(piece.max.x - piece.min.x).toBeCloseTo(piece === closedHead ? canal.width + 1 : 1, 6);
    }
    for (let a = 0; a < ring.length; a++)
      for (let b = a + 1; b < ring.length; b++) {
        const overlap = ring[a].clone().intersect(ring[b]);
        if (overlap.isEmpty()) continue;
        const size = overlap.getSize(new THREE.Vector3());
        expect(size.x * size.y * size.z, `pieces ${a} and ${b}`).toBeLessThan(1e-9);
      }
  });

  it('meets every corner within a millimetre', () => {
    // Closed head: outer face flush with the bank ends; spans both outer faces.
    expect(Math.abs(closedHead.max.z - (cz + canal.length / 2))).toBeLessThan(MM);
    expect(Math.abs(closedHead.min.z - westBank.max.z)).toBeLessThan(MM);
    expect(Math.abs(closedHead.min.x - westBank.min.x)).toBeLessThan(MM);
    expect(Math.abs(closedHead.max.x - eastBanks[0].max.x)).toBeLessThan(MM);
    expect(Math.abs(closedHead.min.z - eastBanks[0].max.z)).toBeLessThan(MM);
    // North head is the outlet's north wall, carried to the west bank's outer face.
    expect(Math.abs(northWall.min.x - westBank.min.x)).toBeLessThan(MM);
    expect(Math.abs(northWall.max.z - westBank.min.z)).toBeLessThan(MM);
    // East bank butts the outlet's south wall, which spans the bank's thickness.
    expect(eastBanks).toHaveLength(1);
    expect(Math.abs(eastBanks[0].min.z - southWall.max.z)).toBeLessThan(MM);
    expect(Math.abs(southWall.min.x - eastBanks[0].min.x)).toBeLessThan(MM);
  });

  it('keeps the water inside the wall faces and meets the outlet water at one edge', () => {
    expect(Math.abs(water.minX - westBank.max.x)).toBeLessThan(MM);
    expect(Math.abs(water.maxX - eastBanks[0].min.x)).toBeLessThan(MM);
    expect(Math.abs(water.minZ - northWall.max.z)).toBeLessThan(MM);
    expect(Math.abs(water.maxZ - closedHead.min.z)).toBeLessThan(MM);
    // Outlet water starts at the canal's east water edge, at the same level.
    const surface = createCanalOutletSurface();
    surface.computeBoundingBox();
    // Shape XY maps to world X, -Z under the -PI/2 X rotation.
    expect(Math.abs(surface.boundingBox!.min.x - water.maxX)).toBeLessThan(MM);
    expect(CANAL_OUTLET.upperLevel).toBeCloseTo(0.15, 6);
    surface.dispose();
    // Nothing beyond the heads: a point 5 cm past either one is stone, not water.
    for (const z of [water.minZ - 0.05, water.maxZ + 0.05]) {
      const p = new THREE.Vector3(cx, 0.15, z);
      expect(northWall.containsPoint(p) || closedHead.containsPoint(p)).toBe(true);
    }
  });

  it('butts every outlet coping onto its neighbour within a millimetre', () => {
    // Each north-running coping ends on a cross coping's face, flush outside.
    const runners = copings.filter((c) => c.max.z - c.min.z > c.max.x - c.min.x);
    const cross = copings.filter((c) => c.max.x - c.min.x > c.max.z - c.min.z);
    expect(runners).toHaveLength(2);
    for (const runner of runners) {
      const host = cross.find(
        (c) => Math.abs(c.min.z - runner.max.z) < MM && c.min.x <= runner.min.x + MM
      );
      expect(host, 'cross coping under the runner end').toBeDefined();
      expect(
        Math.min(Math.abs(host!.max.x - runner.max.x), Math.abs(host!.min.x - runner.min.x))
      ).toBeLessThan(MM);
    }
    for (const c of copings) expect(c.min.y).toBeCloseTo(CANAL_OUTLET.wallTop, 6);
  });
});

/** Each triangle's face normal, from its winding. */
const faceNormals = (geometry: THREE.BufferGeometry) => {
  const index = geometry.getIndex()!;
  const p = geometry.getAttribute('position');
  const normals: THREE.Vector3[] = [];
  for (let t = 0; t < index.count; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) =>
      new THREE.Vector3().fromBufferAttribute(p, index.getX(t + k))
    );
    normals.push(new THREE.Vector3().crossVectors(b.sub(a), c.sub(a)).normalize());
  }
  return normals;
};

// 2026-12-12, Nell's screenshot of the canal's south-east corner: the bank read
// as a box set on the lawn, the towpath was missing (it wrote no depth, and the
// terrain draws last), and the water looked brim-full. The water stood 0.9 m
// under the wall top all along; these pin that, the head stain and the footing
// that now meets the lawn.
describe('main canal freeboard, stain and footing', () => {
  it('holds the water 0.9 m under the wall top, its wet band well below it', () => {
    expect(CANAL_WATER_Y).toBe(CANAL_OUTLET.upperLevel);
    const freeboard = CANAL_OUTLET.wallTop - CANAL_WATER_Y;
    expect(freeboard).toBeCloseTo(0.9, 6);
    // Above the lawn datum: the canal reads full, not a dry ditch.
    expect(CANAL_WATER_Y).toBeGreaterThan(EXTERIOR_LAYERS.ground);
    // The waterline stain's highest top leaves dry stone under the top.
    expect(CANAL_WALL_STAIN.height[1]).toBeLessThan(freeboard - 0.3);
  });

  it('stains the heads across the water, facing the water', () => {
    const tint = new THREE.Color('#34372a');
    const stain = createCanalWallStainGeometry(
      [
        [heads.south, -5.5, 5.5, -1, 'z'],
        [heads.north, -5.5, 5.5, 1, 'z'],
      ],
      CANAL_WATER_Y,
      tint
    );
    const normals = faceNormals(stain);
    const half = normals.length / 2;
    normals.forEach((n, i) => expect(n.z).toBeCloseTo(i < half ? -1 : 1, 6));
    stain.computeBoundingBox();
    // Float32 positions: 0.1 mm against a 4 mm standoff.
    expect(stain.boundingBox!.min.z).toBeCloseTo(heads.north + CANAL_WALL_STAIN.standoff, 4);
    expect(stain.boundingBox!.max.z).toBeCloseTo(heads.south - CANAL_WALL_STAIN.standoff, 4);
    stain.dispose();
  });

  it('lays the footing against every outer face, facing up, writing depth', () => {
    const eastStart = canalEastBankSections(canal.length, cz)[0][0];
    const [towpath, strip, headStrip] = canalFootingRects(canal.width, canal.length, eastStart);
    // Each meets a wall's outer face.
    const face = canal.width / 2 + 0.5;
    expect(towpath[1]).toBeCloseTo(-face, 9);
    expect(strip[0]).toBeCloseTo(face, 9);
    expect(strip[2]).toBe(eastStart);
    expect(headStrip[2]).toBeCloseTo(canal.length / 2, 9);
    // The head strip wraps both, from the towpath's outer edge to the strip's,
    // and the three meet edge to edge (one mesh: an overlap would fight).
    expect([headStrip[0], headStrip[1]]).toEqual([towpath[0], strip[1]]);
    expect(strip[3]).toBe(headStrip[2]);
    expect(towpath[3]).toBe(headStrip[2]);
    const footing = createCanalFootingGeometry(canal.width, canal.length, eastStart);
    for (const n of faceNormals(footing)) expect(n.y).toBeCloseTo(1, 9);
    footing.dispose();
    // Draped: every vertex on the ground it is given, none more than a metre
    // from the next (held flat it hung 0.3 m over the dip at the north head).
    const ground = (x: number, z: number) => 0.2 * Math.sin(x * 0.7) + 0.003 * z;
    const draped = createCanalFootingGeometry(canal.width, canal.length, eastStart, ground);
    const p = draped.getAttribute('position');
    for (let i = 0; i < p.count; i++)
      expect(p.getY(i)).toBeCloseTo(ground(p.getX(i), p.getZ(i)), 5);
    const index = draped.index!;
    for (let t = 0; t < index.count; t += 3)
      for (let k = 0; k < 3; k++) {
        const [a, b] = [index.getX(t + k), index.getX(t + ((k + 1) % 3))];
        expect(Math.hypot(p.getX(a) - p.getX(b), p.getZ(a) - p.getZ(b))).toBeLessThanOrEqual(1.5);
      }
    for (const n of faceNormals(draped)) expect(n.y).toBeGreaterThan(0);
    draped.dispose();
    // Terrain draws last (TERRAIN_OPAQUE_RENDER_ORDER): opaque ground that
    // writes no depth is painted over, as the towpath was.
    const source = readFileSync('src/components/FactoryExterior.tsx', 'utf8');
    const start = source.indexOf('name="canal-footing"');
    const mesh = source.slice(start, source.indexOf('</mesh>', start));
    expect(mesh).toContain('depthWrite');
    expect(mesh).not.toContain('depthWrite={false}');
    expect(mesh).toContain('POLYGON_OFFSET.exteriorTop');
  });
});
