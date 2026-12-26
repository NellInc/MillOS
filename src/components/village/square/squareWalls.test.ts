import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CIVIC_LAMPS } from '../../../constants/civicSquareLighting';
import { COMMUNITY_ANCHORS, COMMUNITY_PATHS } from '../../../constants/communityLayout';
import { MEADOW_YARD_SOLIDS } from '../../../constants/meadowYards';
import { MEADOW_ROW_SOLIDS } from '../../../constants/meadowWay';
import {
  inRealmPath,
  inRealmPatch,
  VILLAGE_REALM_PATCHES,
  VILLAGE_REALM_PATHS,
} from '../../../constants/publicRealmLayout';
import { SITE_LAYOUT, VILLAGE_ALLOTMENT } from '../../../constants/siteLayout';
import { artTerm } from '../../../runtime/artSwitches';
import { PlotGeometry } from '../../../utils/authoredPlotGeometry';
import { VILLAGE_TREES } from '../../exterior/landmarkTreePositions';
import { meadowRow } from '../../scenery/meadowRow';
import { LAMP_POSITIONS } from '../InstancedVillageComponents';
import { squareLightSheet } from './squareLight';
import { SQUARE_NEW_SOLIDS, SQUARE_PASSAGE } from './squarePlan';
import { CHURCH_RAILING, SQUARE_WALL_SOLIDS, WHARF_GATEWAY } from './squareWallsPlan';
import { squareWalls } from './squareWalls';

const F2 = artTerm('F2');
const before = F2.value;
beforeAll(() => {
  F2.value = 1;
});
afterAll(() => {
  F2.value = before;
});

const [vx] = SITE_LAYOUT.landmarks.village.position;
interface Box {
  readonly id: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}
const gap = (b: Box, x: number, z: number) =>
  Math.max(b.minX - x, x - b.maxX, b.minZ - z, z - b.maxZ);
/** How far a village point stands outside every new wall, and which is nearest. */
const nearest = (x: number, z: number) =>
  SQUARE_WALL_SOLIDS.map((b) => ({ id: b.id, gap: gap(b, x, z) })).reduce((a, b) =>
    b.gap < a.gap ? b : a
  );

/** The first point at walking height that no solid holds. */
function unheld(g: THREE.BufferGeometry, solids: readonly Box[], slack: number) {
  const at = g.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
    if (y > 0.05 && y < 1.9 && !solids.some((b) => gap(b, x, z) < slack))
      return [x, y, z].map((v) => v.toFixed(2)).join(', ');
  }
  return null;
}

describe('the walls round the square', () => {
  it('leave every way that people use open', () => {
    const clear = (x: number, z: number, room: number, what: string) => {
      const { id, gap: free } = nearest(x, z);
      expect(free, `${what} at ${x.toFixed(2)}, ${z.toFixed(2)} meets ${id}`).toBeGreaterThan(room);
    };
    for (const [x, z] of LAMP_POSITIONS) clear(x, z, 0.35, 'lamp');
    for (const { id, position } of CIVIC_LAMPS) clear(position[0], position[2], 0.2, id);
    for (const { position } of VILLAGE_TREES) clear(position[0], position[2], 0.8, 'tree');
    for (const [name, { position }] of Object.entries(COMMUNITY_ANCHORS))
      clear(position[0] - vx, position[2], 0.45, name);
    for (const [name, path] of Object.entries(COMMUNITY_PATHS))
      path.forEach(([x, , z], i) => {
        const [nx, , nz] = path[Math.min(i + 1, path.length - 1)];
        for (let t = 0; t < 1; t += 0.05)
          clear(x + (nx - x) * t - vx, z + (nz - z) * t, 0.45, name);
      });
    const plot = VILLAGE_ALLOTMENT;
    for (let x = -34; x <= 34; x += 0.25)
      for (let z = -34; z <= 36; z += 0.25) {
        if (
          VILLAGE_REALM_PATHS.some((p) => inRealmPath(x, z, p, 0)) ||
          inRealmPatch(x, z, VILLAGE_REALM_PATCHES[0], 0)
        )
          clear(x, z, 0, 'paving');
        if (Math.abs(x - plot.x) < plot.halfX && Math.abs(z - plot.z) < plot.halfZ)
          // The garden wall stands on the plot's edge, outside its picket fence.
          clear(x, z, x > -18.4 ? -0.24 : 0, 'allotment');
      }
  });

  it('are solid where they are drawn, and stay off the houses', () => {
    const { trim, brick, print } = squareWalls();
    const place = new THREE.Matrix4();
    for (const [layer, slack] of [
      [trim, 0.27], // roses may lean out over the setts
      [brick, 0.06],
      [print, 0.06],
    ] as const) {
      const g = layer.finish(place)!;
      for (const attribute of Object.values(g.attributes))
        expect(attribute.array.every(Number.isFinite)).toBe(true);
      expect(unheld(g, SQUARE_WALL_SOLIDS, slack)).toBeNull();
    }
    expect(new Set(SQUARE_WALL_SOLIDS.map(({ id }) => id)).size).toBe(SQUARE_WALL_SOLIDS.length);
    expect(SQUARE_NEW_SOLIDS.some(({ id }) => SQUARE_WALL_SOLIDS.some((b) => b.id === id))).toBe(
      false
    );
  });

  it('stop the player with the switch on, and only then', async () => {
    const walk = async (address: string) => {
      window.history.replaceState({}, '', address);
      vi.resetModules();
      const { WALKING_OBSTACLES, walkingObstacleAt } =
        await import('../../../utils/walkingObstacles');
      return {
        at: walkingObstacleAt,
        mine: WALKING_OBSTACLES.filter(({ id }) => /^(village-wall-|meadow-yards)/.test(id)).length,
      };
    };
    const off = await walk('/?terms=none');
    const on = await walk('/?terms=F2');
    window.history.replaceState({}, '', '/');
    vi.resetModules();
    expect(off.mine).toBe(0);
    expect(on.mine).toBe(SQUARE_WALL_SOLIDS.length + MEADOW_YARD_SOLIDS.length);
    // On wheels through the wharf arch, the allotment's gate and up to the church.
    for (let x = 14; x < 24; x += 0.1)
      expect(on.at(x + vx, WHARF_GATEWAY.middle, 0.5), `wharf ${x}`).toBeNull();
    for (let x = -20; x < -15; x += 0.1) expect(on.at(x + vx, 9, 0.5), `gate ${x}`).toBeNull();
    for (let z = -8; z > -20; z -= 0.1) expect(on.at(vx, z, 0.5), `church ${z}`).toBeNull();
    expect(on.at(vx + 5, CHURCH_RAILING.z, 0.3)?.id).toMatch(/^village-wall-church/);
  });
});

it('keeps the Meadow yards, and all that stands in them, behind their walls', () => {
  const trim = new PlotGeometry();
  const shell = meadowRow(trim);
  const solids = [...MEADOW_ROW_SOLIDS, ...MEADOW_YARD_SOLIDS];
  for (const g of [shell, trim.finish({ keepIndices: true })])
    expect(unheld(g, solids, 0.02)).toBeNull();
});

it('lays the shops’ light flat on the paving, and the rest on the brick under the post office', () => {
  const { geometry, material } = squareLightSheet();
  const { position, color } = geometry.attributes;
  let onBrick = 0;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    if (Math.abs(y) < 0.02) expect(color.getX(i)).toBeLessThan(0.5);
    else {
      // The passage's own lantern (finShops): up its walls and over its vault.
      onBrick++;
      expect(y).toBeGreaterThanOrEqual(0.05 - 1e-6);
      expect(y).toBeLessThan(SQUARE_PASSAGE.height);
      expect(color.getX(i)).toBeLessThan(1.2);
    }
  }
  expect(onBrick).toBeLessThan(300);
  expect(material.opacity).toBe(0);
  expect(geometry.index!.count / 3).toBeLessThan(4500);
});
