import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { sampleSceneryGroundHeight } from '../environment/foothillGround';
import {
  denseWoodland,
  FRONT_PARKLAND_TREES,
  MAIN_EXTERIOR_TREES,
  PARKLAND_TREES,
  treeSiteClear,
} from '../exterior/ExteriorVegetation';
import { meadowSiteClear, publicRealmHardstandClear } from '../exterior/LandscapeDressing';
import { buildMillOSProcFloraPlacements } from '../exterior/ProcFloraDressing';
import {
  FARM_PLOTS,
  inFarmPlot,
  insideField,
  inWideWheat,
  STEP,
  STRAY,
  wideFieldEdges,
} from './wideFields';
import { FIELD_CENTRE_Z } from '../../simulation/farmHarvest';
import { SOUTH_FIELD_OFFSET_Z } from '../scenery/WorldPublicRealm';
import { FOOT_UV, SHEET_UV, wideWheatGeometry } from './wideWheatGeometry';

const edges = wideFieldEdges();

describe('where the wide wheat is sown', () => {
  it('keeps off the yard, the roads, the water, the railway and every walk', () => {
    for (const edge of edges) {
      let area = 0;
      const { minX, maxX, minZ, maxZ } = edge.bounds;
      for (let x = minX - 1; x < maxX + 1; x += 1.5)
        for (let z = minZ - 1; z < maxZ + 1; z += 1.5) {
          const d = insideField(edge, x, z);
          if (d > 0) area += 2.25;
          if (d < 0) continue;
          const at = `${edge.field.id} ${x.toFixed(1)}, ${z.toFixed(1)}`;
          expect(meadowSiteClear(x, z, 0.5), at).toBe(true);
          expect(treeSiteClear(x, z, 0.5), at).toBe(true);
          expect(publicRealmHardstandClear(x, z, 0.65), at).toBe(true);
          expect(Math.hypot(x, z), at).toBeLessThan(SITE_LAYOUT.world.radius - 4);
        }
      expect(area, edge.field.id).toBeGreaterThan(350);
    }
  });

  it('leaves every tree and planted flower standing in grass', () => {
    for (const tree of [
      ...MAIN_EXTERIOR_TREES,
      ...PARKLAND_TREES,
      ...FRONT_PARKLAND_TREES,
      ...denseWoodland(),
    ])
      expect(inWideWheat(tree.position[0], tree.position[2], 2)).toBe(false);
    for (const list of Object.values(buildMillOSProcFloraPlacements(64, 1)))
      for (const { position } of list) expect(inWideWheat(position[0], position[2], 0)).toBe(false);
  });

  it('knows where the farm keeps its own two plots', () => {
    const [x, , z] = SITE_LAYOUT.landmarks.farm.position;
    [0, SOUTH_FIELD_OFFSET_Z].forEach((offset, i) => {
      expect(FARM_PLOTS[i][0]).toBeCloseTo(x - 0.075, 1);
      expect(FARM_PLOTS[i][1]).toBeCloseTo(z - (offset - 42 + FIELD_CENTRE_Z), 5);
    });
    expect(inFarmPlot(75, 170)).toBe(true);
    expect(inFarmPlot(75, 180)).toBe(false);
  });

  it('walks an edge that closes and is nowhere straight for long', () => {
    for (const { points } of edges) {
      const n = points.length / 2;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const step = Math.hypot(
          points[j * 2] - points[i * 2],
          points[j * 2 + 1] - points[i * 2 + 1]
        );
        expect(step).toBeLessThan(STEP + STRAY);
      }
    }
  });
});

describe('the sheet of a wide field', () => {
  it.each([64, 128])('lies on the valley at a grid of %i, in few triangles', (segments) => {
    let triangles = 0;
    for (const edge of edges) {
      const g = wideWheatGeometry([edge], segments);
      triangles += g.index!.count / 3;
      const p = g.getAttribute('position'),
        crop = g.getAttribute('aCrop'),
        uv = g.getAttribute('uv');
      for (const [name, { array }] of Object.entries(g.attributes))
        expect(Array.from(array).every(Number.isFinite), name).toBe(true);
      for (let i = 0; i < p.count; i += 7) {
        const ground = sampleSceneryGroundHeight(p.getX(i), p.getZ(i), segments);
        expect(Math.abs(p.getY(i) - ground)).toBeLessThan(1e-3);
        // Only sheaves and the sheet rise; the foot is on the ground.
        if (uv.getX(i) === FOOT_UV) expect(crop.getX(i)).toBe(0);
        if (uv.getX(i) === SHEET_UV) expect(crop.getX(i)).toBeGreaterThan(0.4);
      }
      // The sheet looks up, but for the odd sliver folded into a tight corner.
      let up = 0,
        folded = 0;
      const a = new THREE.Vector3(),
        b = new THREE.Vector3(),
        c = new THREE.Vector3();
      for (let i = 0; i < g.index!.count; i += 3) {
        const [ia, ib, ic] = [0, 1, 2].map((k) => g.index!.getX(i + k));
        if (uv.getX(ia) >= 0) continue;
        a.fromBufferAttribute(p, ia);
        b.fromBufferAttribute(p, ib).sub(a);
        c.fromBufferAttribute(p, ic).sub(a);
        const area = b.cross(c).y / 2;
        if (area > 0) up += area;
        else folded -= area;
      }
      expect(folded).toBeLessThan(up / 1000);
      g.dispose();
    }
    expect(triangles).toBeLessThan(24000);
  });
});
