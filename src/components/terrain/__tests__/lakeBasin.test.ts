import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  cutLakeBasinFromTerrain,
  LAKE_BANK_Y,
  LAKE_BASIN,
  sampleLakeBasinHeight,
} from '../lakeBasin';
import { createLakeShoreRing } from '../lakeShoreRing';
import { createDisplacedGeometry } from '../TerrainGround';
import {
  getRiverHeightfield,
  MILLOS_RIVER_CONFIG,
  sampleTerrainGroundHeight,
  sampleTerrainGridHeight,
} from '../splatMapGenerator';
import { TERRAIN_BOUNDS } from '../terrainTypes';
import { SITE_LAYOUT } from '../../../constants/siteLayout';
import {
  createOrganicLakeBedGeometry,
  createOrganicLakeBankGeometry,
} from '../../exterior/organicLakeGeometry';

describe('actual lake basin and original terrain assembly', () => {
  it.each([64, 128])(
    'grounds the submerged bank strip as well as the basin at tier%i',
    (segments) => {
      const bank = createOrganicLakeBankGeometry(19, 14, 21.2, 16.2);
      const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(bank, material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(120, LAKE_BANK_Y, 120);
      mesh.updateMatrixWorld();
      const x = 138.618493,
        z = 120;
      const hit = new THREE.Raycaster(
        new THREE.Vector3(x, 3, z),
        new THREE.Vector3(0, -1, 0)
      ).intersectObject(mesh)[0];
      expect(hit).toBeDefined();
      expect(sampleTerrainGroundHeight(x, z, segments) + SITE_LAYOUT.datum.terrain).toBeCloseTo(
        hit.point.y,
        5
      );
      bank.dispose();
      material.dispose();
    }
  );
  it.each([64, 128])(
    'cuts only the lake footprint on the %i grid and samples the actual bed',
    (segments) => {
      const field = getRiverHeightfield();
      const ground = createDisplacedGeometry(
        1200,
        1200,
        segments,
        field.data,
        field.resolution,
        MILLOS_RIVER_CONFIG.depth,
        TERRAIN_BOUNDS
      );
      const oldPosition = ground.getAttribute('position').array.slice(),
        oldNormal = ground.getAttribute('normal').array.slice();
      const oldTriangles = ground.index!.count / 3;
      cutLakeBasinFromTerrain(ground);
      expect(ground.getAttribute('position').array.slice(0, oldPosition.length)).toEqual(
        oldPosition
      );
      expect(ground.getAttribute('normal').array.slice(0, oldNormal.length)).toEqual(oldNormal);
      // The bank is part of the ground now (art entry E4): 2,880 triangles of it.
      expect(ground.index!.count / 3).toBeLessThan(oldTriangles + 3300);
      const bed = createOrganicLakeBedGeometry(
        LAKE_BASIN.radiusX,
        LAKE_BASIN.radiusZ,
        LAKE_BASIN.depth
      );
      const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(ground, material),
        bedMesh = new THREE.Mesh(bed, material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = SITE_LAYOUT.datum.terrain;
      mesh.updateMatrixWorld();
      bedMesh.rotation.x = -Math.PI / 2;
      bedMesh.position.set(LAKE_BASIN.x, LAKE_BASIN.waterLevel, LAKE_BASIN.z);
      bedMesh.updateMatrixWorld();
      const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
      let checked = 0;
      for (let x = -17; x <= 17; x += 3.4)
        for (let z = -12; z <= 12; z += 2.4) {
          const wx = LAKE_BASIN.x + x,
            wz = LAKE_BASIN.z + z;
          const height = sampleLakeBasinHeight(wx, wz);
          if (height === undefined) continue;
          ray.ray.origin.set(wx, 4, wz);
          expect(ray.intersectObject(mesh)).toHaveLength(0);
          const hit = ray.intersectObject(bedMesh)[0];
          expect(hit).toBeDefined();
          expect(height).toBeCloseTo(hit.point.y, 5);
          expect(
            sampleTerrainGroundHeight(wx, wz, segments) + SITE_LAYOUT.datum.terrain
          ).toBeCloseTo(hit.point.y, 5);
          checked++;
        }
      expect(checked).toBeGreaterThan(70);
      for (const [x, z] of [
        [95, 120],
        [145, 120],
        [120, 100],
        [120, 140],
        [34, -118],
        [0, 0],
      ]) {
        expect(sampleLakeBasinHeight(x, z)).toBeUndefined();
        expect(sampleTerrainGroundHeight(x, z, segments)).toBe(
          sampleTerrainGridHeight(x, z, segments)
        );
      }
      const area = (g: THREE.BufferGeometry, from = 0, to = g.index!.count) => {
        const p = g.getAttribute('position'),
          index = g.index!;
        let sum = 0;
        for (let i = from; i < to; i += 3) {
          const a = index.getX(i),
            b = index.getX(i + 1),
            c = index.getX(i + 2);
          sum +=
            Math.abs(
              (p.getX(b) - p.getX(a)) * (p.getY(c) - p.getY(a)) -
                (p.getY(b) - p.getY(a)) * (p.getX(c) - p.getX(a))
            ) / 2;
        }
        return sum;
      };
      // The lawn stops exactly at the bank's outer edge (art entry E4): with the
      // ground inside that edge it is the whole plane, without a gap or a lap.
      const { outline, points } = createLakeShoreRing();
      const inside =
        outline.reduce((sum, [x, y], i) => {
          const [nextX, nextY] = outline[(i + 1) % outline.length];
          return sum + x * nextY - nextX * y;
        }, 0) / 2;
      const bank = ground.index!.count - 2880 * 3;
      expect(Math.abs(area(ground, 0, bank) + inside - 1200 * 1200)).toBeLessThan(0.1);
      // The bank reaches 0.3 m under the lawn and in under the water's edge, where
      // the strip that joins it to the bed begins: no ray falls between them.
      const rows = points.length / 3 / outline.length;
      const water = createOrganicLakeBankGeometry(19, 14, 21.2, 16.2).getAttribute('position');
      outline.forEach(([x, y], i) => {
        const at = (row: number) =>
          Math.hypot(points[(i * rows + row) * 3], points[(i * rows + row) * 3 + 1]);
        expect(at(rows - 1) - Math.hypot(x, y)).toBeCloseTo(0.3, 5);
        const edge = Math.hypot(water.getX(i * 5 + 1), water.getY(i * 5 + 1));
        expect(at(0)).toBeLessThan(edge);
        expect(at(0)).toBeGreaterThan(Math.hypot(water.getX(i * 5), water.getY(i * 5)));
      });
      ground.dispose();
      bed.dispose();
      material.dispose();
    }
  );
});
