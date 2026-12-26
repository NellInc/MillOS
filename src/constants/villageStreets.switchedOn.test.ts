import { vi, describe, expect, it } from 'vitest';
// The village's streets with their switch on, and the church and the square they belong to.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=F4,F2,finStreets'));
import * as THREE from 'three';
import {
  ALLOTMENT_STONES,
  fromRoads,
  LEFT_OUT_LAMPS,
  PILLAR_BOX,
  PLOT_HEDGE,
  PLOT_HEDGES,
  PLOT_WALLS,
  PLOT_WALL_HALF,
  ROAD_BANDS,
  STREET_POSTS,
  VILLAGE_ROADS,
  VILLAGE_YARD_WALLS,
  type PlanPoint,
} from './villageStreets';
import { VILLAGE_BUILDING_FOOTPRINTS, VILLAGE_PAVED_AREAS } from '../components/VillageArea';
import { PARISH_CHURCH_Z } from './parishChurchLayout';
import { groundCharacterAt } from '../components/terrain/groundCharacter';
import { CIVIC_POST_POSITIONS } from './civicSquareLighting';
import { SITE_LAYOUT } from './siteLayout';
import { keepsItsPool, withoutLamps } from '../components/village/streetLampClear';
import { HEADSTONES, yardStonesGeometry } from '../components/village/church/yardStones';
import { villageStreetsLay } from '../shaders/villageStreets';

const fromRoad = ([x, z]: PlanPoint) => fromRoads(x, z);
const along = ([a, b]: readonly [PlanPoint, PlanPoint]) => {
  const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.25);
  return Array.from(
    { length: steps + 1 },
    (_, i): PlanPoint => [a[0] + ((b[0] - a[0]) * i) / steps, a[1] + ((b[1] - a[1]) * i) / steps]
  );
};
const paved = ([x, z]: PlanPoint, margin = 0) =>
  VILLAGE_PAVED_AREAS.some(
    (a) => Math.abs(x - a.x) <= a.halfX + margin && Math.abs(z - a.z) <= a.halfZ + margin
  );

describe('the village streets (finStreets)', () => {
  it('lays every road and its kerbs on paving', () => {
    const bare: PlanPoint[] = [];
    for (const road of VILLAGE_ROADS)
      road.slice(1).forEach((to, i) => {
        const from = road[i];
        const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
        const [nx, nz] = [-(to[1] - from[1]) / length, (to[0] - from[0]) / length];
        for (const [x, z] of along([from, to]))
          for (const side of [-ROAD_BANDS.kerb, 0, ROAD_BANDS.kerb]) {
            const at: PlanPoint = [x + nx * side, z + nz * side];
            if (!paved(at, 0.02)) bare.push(at);
          }
      });
    expect(bare).toEqual([]);
  });

  it('keeps the pillar box and the lamp posts it sets off the roadway', () => {
    for (const at of [[PILLAR_BOX.x, PILLAR_BOX.z], ...Object.values(STREET_POSTS)] as PlanPoint[])
      expect(fromRoad(at)).toBeGreaterThan(ROAD_BANDS.kerb);
    // Whoever posts a letter stands on the flags, an arm's length away.
    const [x, z] = PILLAR_BOX.stand;
    expect(Math.hypot(PILLAR_BOX.x - x, PILLAR_BOX.z - z)).toBeLessThan(1.5);
    expect(fromRoad([x, z])).toBeGreaterThan(ROAD_BANDS.kerb);
  });

  it('stands no plot wall or hedge on paving or in a house', () => {
    const runs = [
      ...PLOT_WALLS.map(([a, b]) => ({ run: [a, b] as const, half: PLOT_WALL_HALF })),
      ...PLOT_HEDGES.map((run) => ({ run, half: PLOT_HEDGE.width / 2 })),
    ];
    // The south green's hedge is parted where the lane goes out, and the lane has its own (endStreet).
    expect(runs.length).toBe(16);
    for (const { run, half } of runs)
      for (const at of along(run)) {
        expect(fromRoad(at), `${at}`).toBeGreaterThan(ROAD_BANDS.kerb + half);
        for (const b of VILLAGE_BUILDING_FOOTPRINTS)
          expect(
            Math.max(Math.abs(at[0] - b.x) - b.halfX, Math.abs(at[1] - b.z) - b.halfZ),
            `${at}`
          ).toBeGreaterThan(0);
      }
  });

  it('lays the allotment stones in two straight lines with even gaps', () => {
    for (const alongX of [true, false]) {
      const line = ALLOTMENT_STONES.filter((s) => s[2] === alongX);
      const [across, on] = alongX ? [0, 1] : [1, 0];
      expect(new Set(line.map((s) => s[across])).size).toBe(1);
      for (let i = 1; i < line.length; i++)
        expect(Math.abs((line[i][on] as number) - (line[i - 1][on] as number))).toBeCloseTo(0.66);
    }
  });

  it('takes a listed lamp out of a merged mesh and leaves what stands beside it', () => {
    const [x, z] = LEFT_OUT_LAMPS[0];
    const lamp = new THREE.BoxGeometry(0.1, 1, 0.1).translate(x, 0.5, z);
    const bench = new THREE.BoxGeometry(1, 0.4, 0.4).translate(x + 1.5, 0.2, z);
    const position = [lamp, bench].flatMap((g) => [
      ...g.toNonIndexed().getAttribute('position').array,
    ]);
    const both = new THREE.BufferGeometry();
    both.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    const left = withoutLamps(both, new THREE.Matrix4());
    const drawn = left.toNonIndexed();
    drawn.computeBoundingBox();
    expect(drawn.getAttribute('position').count / 3).toBe(12);
    expect(drawn.boundingBox!.min.x).toBeCloseTo(x + 1);
    // The source is shared with whoever else draws it.
    expect(both.getAttribute('position').count).toBe(72);
  });

  it('keeps the light under every tall post, however near a small one stood', () => {
    // The square's post and the one before the hall stand within a step of a lamp left out.
    for (const [px, pz] of [
      ...Object.values(STREET_POSTS),
      ...CIVIC_POST_POSITIONS.map(([x, , y]) => [x, y]),
    ])
      expect(keepsItsPool(px, pz), `${px}, ${pz}`).toBe(true);
    const [x, z] = LEFT_OUT_LAMPS[0];
    expect(keepsItsPool(x, z)).toBe(false);
  });

  it('stands no grave on paving and builds the walls and graves in one mesh', () => {
    for (const { x, z } of HEADSTONES)
      expect(paved([x, z + PARISH_CHURCH_Z]), `${x}, ${z}`).toBe(false);
    const stones = yardStonesGeometry()!;
    stones.computeBoundingBox();
    expect(stones.boundingBox!.max.y).toBeLessThan(2.2);
    expect(stones.index!.count / 3).toBeLessThan(16000);
  });

  it('leaves no gap in a yard wall: stone on both faces, and a level coping over it', () => {
    const mesh = new THREE.Mesh(yardStonesGeometry()!, new THREE.MeshBasicMaterial());
    const from = new THREE.Vector3();
    const towards = new THREE.Vector3();
    const reach = (x: number, y: number, z: number, dx: number, dy: number, dz: number) =>
      new THREE.Raycaster(from.set(x, y, z), towards.set(dx, dy, dz), 0, 2).intersectObject(mesh)[0]
        ?.distance;
    let open = 0;
    let looked = 0;
    for (const [a, b, height] of VILLAGE_YARD_WALLS) {
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const [ux, uz] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
      for (let s = 0.7; s < length - 0.7; s += 0.53) {
        const [x, z] = [a[0] + ux * s, a[1] + uz * s - PARISH_CHURCH_Z];
        const at = `${x.toFixed(2)}, ${(z + PARISH_CHURCH_Z).toFixed(2)}`;
        for (const side of [-1, 1])
          expect(
            reach(x + uz * side, height * 0.6, z - ux * side, -uz * side, 0, ux * side),
            at
          ).toBeCloseTo(1 - 0.18, 3);
        looked += 1;
        const down = reach(x, 2, z, 0, -1, 0);
        // A joint between two coping stones is 14 mm wide.
        if (down === undefined) open += 1;
        else expect(Math.abs(2 - down - height - 0.145), at).toBeLessThan(0.03);
      }
    }
    expect(looked).toBeGreaterThan(300);
    expect(open / looked).toBeLessThan(0.04);
  });

  it('grows grass between the graves, not worn earth', () => {
    const [ox, , oz] = SITE_LAYOUT.landmarks.village.position;
    for (const { x, z } of HEADSTONES)
      expect(groundCharacterAt(ox + x, oz + z + PARISH_CHURCH_Z).wear, `${x}, ${z}`).toBeLessThan(
        0.2
      );
  }, 120_000);

  it('gives the shader the whole plan', () => {
    const text = villageStreetsLay(VILLAGE_PAVED_AREAS.length);
    expect(text).toContain(`i < ${VILLAGE_PAVED_AREAS.length}`);
    expect(text).not.toMatch(/NaN|undefined/);
  });
});
