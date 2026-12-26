import { vi, describe, expect, it } from 'vitest';
// The farm's fields, plants, bales and combine with their switch on.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=E1,E3,E6,E7,E14,E15,G1,finFields'));
import * as THREE from 'three';
import '../test/blankPictures';
import { groundCoverPlacements, onAnyWalk } from '../components/exterior/GroundCover';
import { roundBale } from '../components/farm/farmStraw';
import { COMBINE_BODY } from '../components/scenery/FarmHarvester';
import { COMBINE_STATION } from '../components/scenery/combineGeometry';
import { batterHat, FIGURE, FIGURE_TOP } from '../components/scenery/ScarecrowCraft';
import { artOn } from '../runtime/artSwitches';
import { WALKING_OBSTACLES } from '../utils/walkingObstacles';
import { FARM_FIELD_SOLIDS, FARM_HEDGES, onCornGround, type FieldLine } from './farmFields';
import { SHEEP_FIELD_SOLIDS } from './sheepField';
import { VALLEY_WALK } from './valleyWalk';

const distance = (x: number, z: number, { start, end }: FieldLine) => {
  const [dx, dz] = [end[0] - start[0], end[1] - start[1]];
  const t = Math.min(
    1,
    Math.max(0, ((x - start[0]) * dx + (z - start[1]) * dz) / (dx * dx + dz * dz))
  );
  return Math.hypot(x - start[0] - dx * t, z - start[1] - dz * t);
};

describe('the farm closed into fields (finFields)', () => {
  it('leaves no way out of the corn or the pasture wider than a gate', () => {
    // The flock's own rails close the pasture when they are there (G4).
    const flock = artOn('G4') ? SHEEP_FIELD_SOLIDS : [];
    const lines: FieldLine[] = [
      ...FARM_HEDGES,
      ...FARM_FIELD_SOLIDS,
      ...flock.map((r): FieldLine => ({ start: [r.minX, r.minZ], end: [r.maxX, r.maxZ] })),
    ];
    for (const [cx, cz] of [
      [75, 164],
      [84, 140],
    ]) {
      const open: number[] = [];
      let gap = 0,
        first = 0;
      for (let a = 0; a < 720; a++) {
        const [s, c] = [Math.sin((a * Math.PI) / 360), Math.cos((a * Math.PI) / 360)];
        let shut = false,
          r = 0;
        while (!shut && r < 40) {
          r += 0.25;
          shut = lines.some((line) => distance(cx + s * r, cz + c * r, line) < 0.8);
        }
        if (shut) {
          if (gap) open.push(gap);
          else if (!open.length) first ||= a;
          gap = 0;
        } else gap++;
      }
      // Counted in half degrees: about eight metres at the hedge, and only at a gate or the track.
      expect(Math.max(0, ...open, gap)).toBeLessThan(50);
    }
  });
  it('keeps the valley walk clear of every new hedge, rail and gate', () => {
    for (let i = 1; i < VALLEY_WALK.length; i++) {
      const [a, b] = [VALLEY_WALK[i - 1], VALLEY_WALK[i]];
      const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.3);
      for (let k = 0; k <= steps; k++) {
        const x = a[0] + ((b[0] - a[0]) * k) / steps,
          z = a[1] + ((b[1] - a[1]) * k) / steps;
        for (const line of FARM_FIELD_SOLIDS) expect(distance(x, z, line)).toBeGreaterThan(0.6);
        for (const row of FARM_HEDGES)
          expect(distance(x, z, row)).toBeGreaterThan(row.width / 2 + 0.4);
      }
    }
  });
  it('stops a walker at every rail and gate', () => {
    const solids = new Set(WALKING_OBSTACLES.map((o) => o.id));
    for (const { id } of FARM_FIELD_SOLIDS) expect(solids).toContain(`farm-${id}`);
  });
  it('sows nothing on a path or among the corn', () => {
    const sown = groundCoverPlacements(128);
    let onPath = 0,
      inCorn = 0;
    for (const kind of ['longGrass', 'wildflowers', 'fern'] as const) {
      const p = sown[kind];
      for (let i = 0; i < p.length; i += 9) {
        if (onAnyWalk(p[i], p[i + 2], 0)) onPath++;
        // Ferns grow at the hedges' feet, half on the field.
        const atHedge = FARM_HEDGES.some((row) => distance(p[i], p[i + 2], row) < 2);
        if (!atHedge && onCornGround(p[i], p[i + 2])) inCorn++;
      }
    }
    expect({ onPath, inCorn }).toEqual({ onPath: 0, inCorn: 0 });
  });
});

describe('what stands on the farm (finFields)', () => {
  it('stands the straw bale where the old one stood, under the sleeping cat', () => {
    const g = roundBale();
    g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    expect(min.y).toBeCloseTo(0, 1);
    expect(max.y).toBeGreaterThan(1.27);
    expect(max.y).toBeLessThan(1.42);
    expect(max.z - min.z).toBeGreaterThan(1.4);
  });
  it('makes the scarecrow no taller than a person, with the crow on its hat', () => {
    expect(FIGURE_TOP[1]).toBeGreaterThan(1.6);
    expect(FIGURE_TOP[1]).toBeLessThan(1.85);
    const hat = batterHat(new THREE.SphereGeometry(0.2, 12, 8));
    hat.computeBoundingBox();
    expect(FIGURE.hat + hat.boundingBox!.max.y * FIGURE.brim).toBeLessThan(1.85);
  });
  it("shows the driver's eyes under the visor from ahead and a little above", () => {
    // The head's middle over the seat for this driver's scale.
    const [x, y, z] = COMBINE_STATION.seat;
    const eyes = new THREE.Vector3(x, y + 0.86 * COMBINE_STATION.scale, z + 0.1);
    const from = new THREE.Vector3(0.7, 2.7, 3);
    const ray = new THREE.Raycaster(
      from,
      eyes.clone().sub(from).normalize(),
      0,
      from.distanceTo(eyes) - 0.15
    );
    const body = new THREE.Mesh(
      COMBINE_BODY,
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
    );
    expect(ray.intersectObject(body)).toEqual([]);
  });
});
