import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { HALL_RUNS, HALL_SHELL, runPanes } from '../../constants/stationHallLayout';
import { FLAG_FACE, FLAG_SHEET, platformFlagAt, ROOF_SHEET } from '../../textures/stationSurfaces';
import { buildRailwayStationGeometry } from './RailwayStation';
import {
  CANOPY_ROOF_X,
  CANOPY_WALL_X,
  canopyBeamStart,
  castSpandrel,
  COPING_STONE,
} from './stationFinish';

/** ART finStation: the station's joinery, castings, boards and stones. */
const old = buildRailwayStationGeometry(true, false);
const fin = buildRailwayStationGeometry(true, true);
const count = (g: THREE.BufferGeometry) => (g.index?.count ?? g.attributes.position.count) / 3;
const total = (s: object) =>
  (Object.values(s) as THREE.BufferGeometry[]).reduce((sum, g) => sum + count(g), 0);

/** The station's skin near a stretch of wall, by batch. */
function skin(box: THREE.Box3) {
  const [a, b, c] = [0, 0, 0].map(() => new THREE.Vector3());
  return (['paint', 'render', 'brick', 'panes'] as const).map((name) => {
    const { position } = (fin[name] as THREE.BufferGeometry).attributes;
    const near: number[] = [];
    for (let i = 0; i < position.count; i += 3) {
      [a, b, c].forEach((v, k) => v.fromBufferAttribute(position, i + k));
      if (box.intersectsBox(new THREE.Box3().setFromPoints([a, b, c])))
        near.push(...a.toArray(), ...b.toArray(), ...c.toArray());
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(near, 3));
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
    mesh.name = name;
    return mesh;
  });
}

describe('the finished station', () => {
  it('keeps the same batches, every number finite, for a few thousand triangles', () => {
    expect(Object.keys(fin).sort()).toEqual(Object.keys(old).sort());
    for (const g of Object.values(fin) as THREE.BufferGeometry[])
      for (const name of ['position', 'normal', 'uv', 'color'])
        expect(g.attributes[name].array.every(Number.isFinite), `${g.name} ${name}`).toBe(true);
    // 11,400 of these are the platforms' ends, fences and wear (endStation).
    expect(total(fin) - total(old)).toBeLessThan(27_500);
  });

  it('fills a light with frame, bars and glass: no plaster and no gap in any of it', () => {
    for (const side of ['bay', 'platform'] as const) {
      const run = HALL_RUNS.find((r) => r.side === side)!;
      const out = side === 'bay' ? -1 : 1;
      const wall = side === 'bay' ? 140 : HALL_SHELL.maxX;
      for (const hole of runPanes(run).slice(0, 2)) {
        const walls = skin(
          new THREE.Box3(
            new THREE.Vector3(wall - 0.35, hole.y0 - 0.1, hole.a0 - 0.1),
            new THREE.Vector3(wall + 0.35, hole.y1 + 0.1, hole.a1 + 0.1)
          )
        );
        const seen = new Set<string | undefined>();
        for (let i = 0; i <= 14; i++)
          for (let j = 0; j <= 14; j++) {
            const z = hole.a0 - 0.02 + ((hole.a1 - hole.a0 + 0.04) * i) / 14 + 0.0007;
            const y = hole.y0 - 0.02 + ((hole.y1 - hole.y0 + 0.04) * j) / 14 + 0.0007;
            const ray = new THREE.Raycaster(
              new THREE.Vector3(wall + out * 0.4, y, z),
              new THREE.Vector3(-out, 0, 0),
              0,
              0.7
            );
            seen.add(ray.intersectObjects(walls)[0]?.object.name);
          }
        expect([...seen].sort(), `${side} ${hole.a0}`).toEqual(['paint', 'panes']);
      }
    }
  });

  it('casts every spandrel whole, on the canopy and on the shelter', () => {
    for (const [span, rise] of [
      [1.15, 0.72],
      [0.8, 0.5],
    ]) {
      const shape = castSpandrel(span, rise);
      const edge = shape.getPoints(24);
      for (const hole of shape.holes) {
        const box = new THREE.Box2().setFromPoints(hole.getPoints(16));
        const middle = box.getCenter(new THREE.Vector2());
        const radius = box.getSize(new THREE.Vector2()).x / 2;
        const nearest = Math.min(
          ...edge.map((a, i) => {
            const b = edge[(i + 1) % edge.length];
            const ab = b.clone().sub(a);
            const long = ab.lengthSq() || 1;
            const t = THREE.MathUtils.clamp(middle.clone().sub(a).dot(ab) / long, 0, 1);
            return a.clone().addScaledVector(ab, t).distanceTo(middle);
          })
        );
        expect(nearest - radius, `${span} hole at ${middle.x.toFixed(2)}`).toBeGreaterThan(0.012);
      }
    }
  });

  it('ends every canopy beam on the hall, or in the roof of the wing', () => {
    expect(canopyBeamStart(53)).toBe(CANOPY_WALL_X);
    expect(CANOPY_WALL_X - HALL_SHELL.maxX).toBeLessThan(0.06);
    // The wing's roof climbs at 47 degrees from 149.45 at 4.3 m; a beam lies at 4.88 to 5.1 m.
    const roof = (x: number) => 4.3 + (149.45 - x) * Math.tan(THREE.MathUtils.degToRad(47));
    expect(roof(canopyBeamStart(35))).toBeGreaterThan(5.08);
    expect(roof(CANOPY_ROOF_X)).toBeGreaterThan(5.4);
  });

  it('lays the floor in slabs that never line up, and stones cut from one slab each', () => {
    // No joint runs up the whole sheet, so none crosses the platform.
    for (let x = 0.005; x < FLAG_SHEET; x += 0.01) {
      let joints = 0;
      let rows = 0;
      for (let y = 0.02; y < FLAG_SHEET; y += 0.05) {
        const slab = platformFlagAt(x, y);
        rows++;
        if (slab.inside < 0.004) joints++;
      }
      expect(joints / rows, `joint at ${x.toFixed(2)}`).toBeLessThan(0.45);
    }
    for (let i = 0; i <= 20; i++)
      for (let j = 0; j <= 20; j++) {
        const at = platformFlagAt(
          FLAG_FACE.u + (FLAG_FACE.wide * i) / 20,
          FLAG_FACE.v + (FLAG_FACE.high * j) / 20
        );
        expect(at.inside).toBeGreaterThan(0.02);
      }
    expect(COPING_STONE).toBeGreaterThan(0.85);
    expect(COPING_STONE).toBeLessThan(0.95);
    // Small tiles: 16.5 cm wide, 11 cm to the course.
    expect(ROOF_SHEET.width / ROOF_SHEET.across).toBeCloseTo(0.165, 3);
    expect(ROOF_SHEET.height / ROOF_SHEET.up).toBeCloseTo(0.11, 3);
  });
});
