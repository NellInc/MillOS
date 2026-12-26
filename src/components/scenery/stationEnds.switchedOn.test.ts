import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';

// The station's ends, the track and the front with endStation on.
vi.hoisted(() =>
  window.history.replaceState(
    null,
    '',
    '/?terms=none,endStation,endPeople,F6,finStation,finForecourt,A22'
  )
);

let layout: typeof import('../../constants/railwayLayout');
let plan: typeof import('../../constants/stationEndsLayout');
let ends: typeof import('./stationEnds');
let station: typeof import('./RailwayStation');
let track: typeof import('./RailwayTrack');
let way: typeof import('./permanentWay');
let sites: typeof import('./linesideSites');
beforeAll(async () => {
  layout = await import('../../constants/railwayLayout');
  plan = await import('../../constants/stationEndsLayout');
  ends = await import('./stationEnds');
  station = await import('./RailwayStation');
  track = await import('./RailwayTrack');
  way = await import('./permanentWay');
  sites = await import('./linesideSites');
}, 120_000);

const RADIUS = 0.4;
const triangles = (g: THREE.BufferGeometry) =>
  (g.index ? g.index.count : g.getAttribute('position').count) / 3;
const floor = (x: number, z: number) => layout.railwayStationWalkingHeight(x, z) ?? -0.02;
const clear = (x: number, z: number) => !layout.railwayStationBlocks(x, z, floor(x, z), RADIUS);

describe("the station's ends (endStation)", () => {
  it('keeps both platforms, all four ramps and the foot crossing open, four metres wide', () => {
    const { platform1: p1, platform2: p2, crossingZ } = layout.RAILWAY_STATION;
    for (const [from, to] of [
      [150.9, 154.2],
      [162.6, 165.8],
    ])
      for (let z = -11; z <= 111; z += 0.25) {
        // Lamps, benches and the canopy's columns are the level's own; the ramps are free from side to side.
        if (z > p1.minZ && z < p1.maxZ) continue;
        for (let x = from; x <= to; x += 0.2)
          expect(clear(x, z), `${x.toFixed(2)}, ${z}`).toBe(true);
      }
    for (let x = 152; x <= p2.maxX - 1.5; x += 0.2)
      for (const z of [crossingZ - 0.7, crossingZ, crossingZ + 0.7])
        expect(clear(x, z), `crossing ${x.toFixed(2)}, ${z}`).toBe(true);
  });

  it('draws no rain down the panelling indoors, though the window bay lies outside the roof box', async () => {
    const { HALL_MATERIAL } = await import('./stationHallLight');
    expect(HALL_MATERIAL.userData.millosWorldSurface.uSurfAge.value.x).toBe(0);
  });

  it('leaves every floor at the height it had', () => {
    const { platform1: p1, platform2: p2 } = layout.RAILWAY_STATION;
    for (const x of [p1.minX + 1, 149, 152, p2.minX + 1])
      for (const [start, a, end, b] of layout.STATION_GRADES)
        expect(floor(x, (start + end) / 2)).toBeCloseTo((a + b) / 2, 6);
  });

  it('stops a walker at every fence, on the slope as on the level', () => {
    for (const { from, to } of plan.END_FENCES)
      for (const t of [0.05, 0.35, 0.65, 0.95]) {
        const [x, z] = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
        expect(clear(x, z), `${x}, ${z}`).toBe(false);
      }
  });

  it('lays its grass on the floor a walker stands on', () => {
    const lawn = ends.createStationLawn();
    const at = lawn.getAttribute('position');
    let worst = 0;
    for (let i = 0; i < at.count; i++)
      worst = Math.max(worst, Math.abs(at.getY(i) - floor(at.getX(i), at.getZ(i))));
    expect(worst).toBeLessThan(0.06);
    expect(triangles(lawn)).toBeLessThan(6500);
    lawn.dispose();
  });

  it('stands the lineside things on the floor, clear of the flags', () => {
    const at = sites.linesideSites(true);
    for (const [x, y, z] of [at.mile, at.verge, at.lamp, at.table]) {
      expect(y).toBeCloseTo(floor(x, z), 3);
      expect(x).toBeLessThan(plan.STATION_ENDS.rampInner - 0.3);
    }
    for (const [x] of [at.cabinet, at.southMile, at.rockery])
      expect(x).toBeLessThan(plan.STATION_ENDS.rampInner - 0.3);
  });

  it('is built of finite faces within its share', () => {
    const on = station.buildRailwayStationGeometry(true, true);
    let total = 0;
    for (const [name, g] of Object.entries(on)) {
      if (!g) continue;
      const values = g.getAttribute('position').array;
      let finite = true;
      for (let i = 0; i < values.length && finite; i++) finite = Number.isFinite(values[i]);
      expect(finite, name).toBe(true);
      total += triangles(g);
    }
    expect(total).toBeLessThan(75_000);
  });
});

describe('the track (endStation)', () => {
  it('fills the cribs to just under the sleepers and costs little from afar', () => {
    const bed = track.createBallastGeometry();
    const top = bed.boundingBox!.max.y;
    expect(top).toBeLessThan(layout.RAILWAY_LEVELS.sleeperTop - 0.01);
    expect(top).toBeGreaterThan(layout.RAILWAY_LEVELS.sleeperTop - 0.05);
    expect(bed.boundingBox!.min.y).toBeLessThan(layout.RAILWAY_LEVELS.ground);
    const normal = bed.getAttribute('normal');
    for (let i = 0; i < normal.count; i++) expect(normal.getY(i)).toBeGreaterThan(0.3);
    expect(triangles(bed) + triangles(track.createRailGeometry())).toBeLessThan(16_000);
  });

  it('seats two chairs on a sleeper and keeps the loose stone out of the wheels', () => {
    const chairs = way.createSleeperChairs(0.836);
    const stone = way.createLooseStone();
    const { sleeperTop, railTop } = layout.RAILWAY_LEVELS;
    expect(chairs.boundingBox!.min.y).toBeCloseTo(sleeperTop, 5);
    expect(chairs.boundingBox!.max.y).toBeLessThan(railTop - 0.035);
    expect(stone.boundingBox!.max.y).toBeLessThan(sleeperTop + 0.05);
    expect(triangles(chairs) + triangles(stone)).toBeLessThan(450);
  });
});
