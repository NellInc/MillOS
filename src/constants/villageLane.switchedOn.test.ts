import { vi, describe, expect, it } from 'vitest';
// The village street with endStreet on, among what it belongs to.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=F4,F2,E4,finStreets,endStreet'));
import {
  fromRoads,
  LANE_EARTH,
  LANE_HALF,
  PLOT_HEDGE,
  PLOT_HEDGES,
  PLOT_WALL_HALF,
  ROAD_BANDS,
  VILLAGE_YARD_WALLS,
  type PlanPoint,
} from './villageStreets';
import { SITE_LAYOUT } from './siteLayout';
import {
  VILLAGE_BENCH_POSITIONS,
  VILLAGE_BUILDING_FOOTPRINTS,
  VILLAGE_PAVED_AREAS,
} from '../components/VillageArea';
import { VILLAGE_HOMES } from '../components/scenery/VillageGardens';
import { getMillosSplatData } from '../components/terrain/splatMapGenerator';
import { SPLAT_BOUNDS } from '../components/terrain/terrainTypes';
import { LANDSCAPE_HEDGES } from '../components/exterior/LandscapeDressing';
import { LANDSCAPE_HEDGE_ROWS } from '../utils/walkingObstacles';

const [villageX, , villageZ] = SITE_LAYOUT.landmarks.village.position;
const along = (line: readonly PlanPoint[]) =>
  line.slice(1).flatMap((to, i) =>
    Array.from({ length: 41 }, (_, k): PlanPoint => {
      const t = k / 40;
      return [line[i][0] * (1 - t) + to[0] * t, line[i][1] * (1 - t) + to[1] * t];
    })
  );
const paved = ([x, z]: PlanPoint) =>
  VILLAGE_PAVED_AREAS.some((a) => Math.abs(x - a.x) <= a.halfX && Math.abs(z - a.z) <= a.halfZ);

describe('the village street with endStreet on', () => {
  it('leads a lane out of the high street with room for a cart between its hedges', () => {
    const lane = along(LANE_EARTH);
    expect(paved(LANE_EARTH[0])).toBe(true);
    expect(fromRoads(...LANE_EARTH[0])).toBeLessThan(ROAD_BANDS.setts);
    const [endX, endZ] = LANE_EARTH[LANE_EARTH.length - 1];
    expect(Math.hypot(endX + villageX, endZ + villageZ)).toBeLessThan(SITE_LAYOUT.world.radius);
    for (const at of lane) {
      for (const { x, z, halfX, halfZ } of VILLAGE_BUILDING_FOOTPRINTS)
        expect(Math.max(Math.abs(at[0] - x) - halfX, Math.abs(at[1] - z) - halfZ)).toBeGreaterThan(
          LANE_HALF
        );
      for (const [a, b] of PLOT_HEDGES)
        expect(fromRoads(...at, [[a, b]])).toBeGreaterThan(LANE_HALF + PLOT_HEDGE.width / 2);
      for (const [a, b] of VILLAGE_YARD_WALLS)
        expect(fromRoads(...at, [[a, b]])).toBeGreaterThan(LANE_HALF + PLOT_WALL_HALF);
      for (const { start, end, width } of LANDSCAPE_HEDGES)
        expect(
          fromRoads(at[0] + villageX, at[1] + villageZ, [[start, end]]),
          `${at} at ${start}`
        ).toBeGreaterThan(LANE_HALF + width / 2);
    }
  });

  it('stops a walker at the very hedges that are drawn', () => {
    expect(LANDSCAPE_HEDGES.map(({ start, end, width }) => ({ start, end, width }))).toEqual(
      LANDSCAPE_HEDGE_ROWS
    );
  });

  it('paints the lane as earth with grass on both sides of it', () => {
    const data = getMillosSplatData();
    const earth = (x: number, z: number) => {
      const px = (v: number, min: number, max: number) =>
        Math.floor(((v - min) / (max - min)) * 1024);
      const i =
        px(z + villageZ, SPLAT_BOUNDS.minZ, SPLAT_BOUNDS.maxZ) * 1024 +
        px(x + villageX, SPLAT_BOUNDS.minX, SPLAT_BOUNDS.maxX);
      return data[i * 4 + 3];
    };
    for (const x of [-22, -27, -31]) {
      expect(earth(x, -25.75)).toBeGreaterThan(120);
      expect(earth(x, -24.25)).toBeGreaterThan(120);
      expect(earth(x, -22.2)).toBe(0);
      expect(earth(x, -27.8)).toBe(0);
    }
  });

  it('stands both street benches clear of the roadway, facing it', () => {
    for (const [x, z] of VILLAGE_BENCH_POSITIONS.slice(2))
      expect(fromRoads(x, z)).toBeGreaterThan(ROAD_BANDS.kerb + 0.32);
  });

  it('brings the paving to the foot of the three shops', () => {
    for (const at of [
      [17.6, 2.6],
      [17.6, 7.4],
      [17.6, -12.4],
      [17.6, -7.6],
      [-17.6, 27.6],
      [-17.6, 32.4],
    ] as const)
      expect(paved(at), `${at}`).toBe(true);
  });

  it('covers five houses in slates, straw and lime within their budget', () => {
    let triangles = 0;
    for (const { body } of VILLAGE_HOMES) {
      triangles += (body.index?.count ?? body.attributes.position.count) / 3;
      expect(Object.keys(body.attributes).sort()).toEqual(['color', 'normal', 'position', 'uv']);
      for (const name of ['position', 'normal', 'color'])
        expect(body.getAttribute(name).array.every(Number.isFinite)).toBe(true);
    }
    expect(triangles).toBeGreaterThan(15_000);
    expect(triangles).toBeLessThan(22_000);
  });
});
