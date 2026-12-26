import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { drawSprays, SPRAY_CELL } from '../scenery/valleyTrees/sprayPixels';
import { TREE_KINDS } from '../scenery/valleyTrees/treeKinds';
import { KIND_UNIFORMS, KIND_YEARS, setTreeYear } from '../scenery/valleyTrees/treeSeason';
import { daffodilMesh, drawNearDaffodils } from './daffodils';
import { dryReach, litterDry, litterUnder } from './litterPlaces';

describe('the valley through the year (E17)', () => {
  it('keeps the summer sheet as it was in the first half of the wide one', () => {
    const summer = drawSprays(),
      wide = drawSprays(true);
    expect([wide.width, wide.height]).toEqual([summer.width * 2, summer.height]);
    let differ = 0;
    for (let j = 0; j < summer.height; j++)
      for (let i = 0; i < summer.width; i++) {
        const a = j * summer.width + i,
          b = j * wide.width + i;
        if (summer.tone[a] !== wide.tone[b] || summer.alpha[a] !== wide.alpha[b]) differ++;
      }
    expect(differ).toBe(0);
    // Every winter cell has something in it, and less than the leafy one.
    const cover = (sheet: typeof wide, cell: number) => {
      const columns = sheet.width / SPRAY_CELL;
      let sum = 0;
      for (let j = 0; j < SPRAY_CELL; j++)
        for (let i = 0; i < SPRAY_CELL; i++)
          sum +=
            sheet.alpha[
              (Math.floor(cell / columns) * SPRAY_CELL + j) * sheet.width +
                (cell % columns) * SPRAY_CELL +
                i
            ];
      return sum / SPRAY_CELL ** 2;
    };
    for (const cell of [0, 1, 2, 3, 8, 9, 10]) {
      expect(cover(wide, cell + 4)).toBeGreaterThan(0.015);
      // The leaves are smaller now, with sky between them (endFarm). A willow's bare withies (cell 9)
      // are its whole curtain, nearly as full as in leaf.
      expect(cover(wide, cell + 4)).toBeLessThan(cover(wide, cell) * (cell === 9 ? 0.95 : 0.6));
    }
  });

  it('gives every kind of tree its year, in the order the forest counts them', () => {
    const kinds = Object.keys(TREE_KINDS) as (keyof typeof TREE_KINDS)[];
    expect(new Set(Object.keys(KIND_YEARS))).toEqual(new Set(kinds));
    setTreeYear(0.225);
    const now = KIND_UNIFORMS.uKindNow.value;
    expect(now[kinds.indexOf('birch')].x).toBe(1);
    expect(now[kinds.indexOf('oakOld')].x).toBeLessThan(0.8);
    setTreeYear(0.45);
    for (const kind of now) expect(kind.y).toBe(0);
    setTreeYear(0);
    for (const kind of now) expect(kind.toArray()).toEqual([0, 1, 0, 0]);
  });

  it('draws only the daffodils a walker can see', () => {
    const at = (x: number) => ({ x, y: 0, z: 0, turn: 0, size: 1 });
    const mesh = daffodilMesh([at(0), at(50), at(300)]);
    const eye = new THREE.Vector3(0, 2, 0);
    drawNearDaffodils(mesh, eye);
    expect([mesh.count, mesh.visible]).toEqual([2, true]);
    drawNearDaffodils(mesh, eye.set(290, 2, 0));
    expect(mesh.count).toBe(1);
    expect(mesh.instanceMatrix.array[12]).toBe(300);
    drawNearDaffodils(mesh, eye.set(0, 200, 0));
    expect(mesh.visible).toBe(false);
  });

  it('lets no leaf lie on water or in the hall', () => {
    const { canal, lake } = SITE_LAYOUT.exteriorFeatures;
    expect(litterDry(canal.position[0], canal.position[2])).toBe(false);
    expect(litterDry(lake.position[0], lake.position[2])).toBe(false);
    // Beside the canal the skirt stops at the coping.
    const x = canal.position[0] + canal.width / 2 + 2.5;
    const reach = dryReach(x, 0, 6);
    expect(reach).toBeGreaterThan(0.8);
    expect(x - reach).toBeGreaterThan(canal.position[0] + canal.width / 2);
    expect(litterUnder({ x: 0, y: 0, z: 0, kind: 'oak', crown: 6 }, 64)).toEqual([]);
  });
});
