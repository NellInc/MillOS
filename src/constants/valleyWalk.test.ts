/**
 * The walk round the valley (art entry E9), walked by the game's own mover: the
 * loop closes, no step leaves a path, no step is a climb, the lorries' ground is met
 * at one zebra only, and each fingerpost stands within sight of the next.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => window.history.replaceState({}, '', '/?terms=E9'));
vi.mock('../utils/critterAudio', () => ({ playCritterSound: vi.fn() }));

import { CANAL_WEST_PATH } from '../components/FactoryExterior';
import { VILLAGE_PAVED_AREAS } from '../components/VillageArea';
import { onLakesideWalk } from '../components/exterior/LandscapeDressing';
import { crossingTactilePads, padNormalY } from '../components/accessibility/accessGeometry';
import { railwayRoadCrossing } from '../components/exterior/railwayRoadGeometry';
import { valleyBorders } from '../components/scenery/valleyBorders';
import { shippingLaneDistance } from '../components/truckbay/yardGroundLayout';
import { FIRST_PERSON_EYE_HEIGHT } from '../utils/cameraNavigation';
import { moveWalkingPosition, sampleWalkingGroundHeight } from '../utils/stepFreeNavigation';
import { WALKING_OBSTACLES, walkingObstacleBlocks } from '../utils/walkingObstacles';
import {
  canalBypassHeight,
  FRONT_POND_APPROACH,
  FRONT_POND_RING,
  inRealmPatch,
  inRealmPath,
  LAKE_APPROACH_PATH,
  MEADOW_CROSSING,
  onRealmWalk,
  WORLD_REALM_PATCHES,
  WORLD_REALM_PATHS,
} from './publicRealmLayout';
import { SITE_LAYOUT } from './siteLayout';
import {
  STATION_MOUTH_WALK,
  VALLEY_WALK,
  VALLEY_WALK_PATHS,
  VALLEY_WALK_SOLIDS,
  VALLEY_ZEBRA,
  WALK_POSTS,
} from './valleyWalk';

interface Leg {
  start: readonly number[];
  end: readonly number[];
  width: number;
}
const onLeg = (x: number, z: number, { start, end, width }: Leg) =>
  inRealmPath(x, z, {
    start: [start[0], start.at(-1)!],
    end: [end[0], end.at(-1)!],
    width,
  });

/** What a foot can stand on along the walk: every one of these is drawn as a made surface. */
const SURFACES: Readonly<Record<string, (x: number, z: number) => boolean>> = {
  'a paved walk': (x, z) =>
    onRealmWalk(x, z) || WORLD_REALM_PATCHES.some((p) => inRealmPatch(x, z, p)),
  'the village street': (x, z) => {
    const [vx, , vz] = SITE_LAYOUT.landmarks.village.position;
    return VILLAGE_PAVED_AREAS.some((p) => inRealmPatch(x - vx, z - vz, p));
  },
  'the pond ring': (x, z) =>
    FRONT_POND_APPROACH.some((p) => onLeg(x, z, p)) ||
    FRONT_POND_RING.some(({ position, radius, radiusZ, width }) => {
      if (Math.sign(x - position[0] || 1) !== (radius === radiusZ ? 1 : -1)) return false;
      const [u, v] = [(x - position[0]) / radius, (z - position[2]) / radiusZ];
      const r = Math.hypot(u, v);
      return Math.abs(r - 1) * Math.min(radius, radiusZ) <= width / 2;
    }),
  'the lake walk': (x, z) => onLakesideWalk(x, z) || onLeg(x, z, LAKE_APPROACH_PATH),
  'the canal path': (x, z) => onLeg(x, z, CANAL_WEST_PATH),
  'the main path': (x, z) => onLeg(x, z, { start: [-95, 85], end: [-128.75, 85], width: 3 }),
  // `waySurfaces.ts`: the pavement by the side road and its spur to the bus stop.
  'the bus stop pavement': (x, z) =>
    (x >= 33.3 && x <= 35.22 && z >= 95.09 && z <= 136.09) ||
    (x >= 29.3 && x <= 33.3 && z >= 133.92 && z <= 136.09),
  // The hall's concrete, outside its south fence (z 85) and inside the kerb.
  'the mill front': (x, z) => Math.abs(x) <= 100.4 && z >= 85.3 && z <= 90.56,
  // `farmRealm`: the gravel shoulder between the working track and the barn court.
  'the barn shoulder': (x, z) => x >= 68.6 && x <= 74.05 && z >= 127.5 && z <= 129.3,
  'the canal ramps': (x, z) => canalBypassHeight(x, z) !== null,
  'a zebra': (x, z) => {
    const { minX, maxX, z: at, halfWidth } = VALLEY_ZEBRA;
    return (
      (x >= minX && x <= maxX && Math.abs(z - at) <= halfWidth) ||
      onLeg(x, z, STATION_MOUTH_WALK) ||
      // The Meadow walk's own, over the petrol station's road.
      (Math.abs(x - MEADOW_CROSSING.x) <= MEADOW_CROSSING.width / 2 && z > 135 && z < 145)
    );
  },
};
const surfaceAt = (x: number, z: number) =>
  Object.entries(SURFACES).find(([, on]) => on(x, z))?.[0] ?? null;

const PLAYER = 0.4;
const EYE = FIRST_PERSON_EYE_HEIGHT;

/** Every substep of the mover along `points`, and where it was refused one. */
function walk(points: readonly (readonly [number, number])[]) {
  let [px, pz] = points[0];
  const steps: [number, number, number][] = [];
  const stalls: string[] = [];
  const took = () => steps.push([px, sampleWalkingGroundHeight(px, pz, 128), pz]);
  const body = {
    y: sampleWalkingGroundHeight(px, pz, 128) + EYE,
    get x() {
      return px;
    },
    set x(v: number) {
      px = v;
      took();
    },
    get z() {
      return pz;
    },
    set z(v: number) {
      pz = v;
      took();
    },
  };
  for (const [x, z] of points.slice(1)) {
    for (let left = Math.hypot(x - px, z - pz); left > 1e-6; ) {
      const step = Math.min(0.2, left);
      const [ux, uz] = [(x - px) / left, (z - pz) / left];
      moveWalkingPosition(body, ux * step, uz * step, 128, true, EYE, (a, b) =>
        walkingObstacleBlocks(a, b, PLAYER)
      );
      const now = Math.hypot(x - px, z - pz);
      if (now > left - step + 1e-6) {
        stalls.push(`(${px.toFixed(2)}, ${pz.toFixed(2)}) on the way to (${x}, ${z})`);
        [px, pz] = [x, z];
        break;
      }
      left = now;
    }
  }
  return { steps, stalls };
}

describe('the walk round the valley', () => {
  let round: ReturnType<typeof walk>;
  beforeAll(() => {
    round = walk(VALLEY_WALK);
  });

  it('is one loop, open to a visitor both ways', () => {
    expect(VALLEY_WALK.at(-1)).toEqual(VALLEY_WALK[0]);
    expect(round.stalls).toEqual([]);
    expect(walk([...VALLEY_WALK].reverse()).stalls).toEqual([]);
  });

  it('never leaves a path, and never climbs a step', () => {
    const off = new Set<string>();
    let climb = 0;
    round.steps.forEach(([x, y, z], i) => {
      if (!surfaceAt(x, z)) off.add(`${x.toFixed(1)}, ${z.toFixed(1)}`);
      if (i) climb = Math.max(climb, Math.abs(y - round.steps[i - 1][1]));
    });
    expect([...off].join(' | ')).toBe('');
    // The steepest thing on it is a ramp of the canal crossing: 0.12 m of it at a time.
    expect(climb).toBeLessThan(0.02);
  });

  it('meets the lorries at its zebra and nowhere else', () => {
    const { minX, maxX, z: at, halfWidth } = VALLEY_ZEBRA;
    for (const [x, , z] of round.steps) {
      if (x > minX && x < maxX && z > 100) expect(Math.abs(z - at)).toBeLessThan(halfWidth);
      else expect(shippingLaneDistance(x, z), `${x}, ${z}`).toBeGreaterThan(-1e-6);
    }
  });

  it('has its next fingerpost in sight from every one, all the way round', () => {
    // A house or a hall in between hides a post; hedges, rails and trunks do not.
    const walls = WALKING_OBSTACLES.filter(
      ({ id, minX, maxX, minZ, maxZ }) =>
        !id.includes('hedge') && maxX - minX > 2.5 && maxZ - minZ > 2.5
    );
    // The way home from the lake passes the three posts at the zebra a second time.
    const at = (x: number) => WALK_POSTS.findIndex((p) => p.x === x);
    const [row, stop, gap, mouth] = [at(-0.6), at(6.8), at(36), at(35.2)];
    const way = [
      ...WALK_POSTS.slice(0, mouth + 1),
      WALK_POSTS[gap],
      WALK_POSTS[stop],
      WALK_POSTS[row],
      ...WALK_POSTS.slice(mouth + 1),
    ];
    way.forEach((a, i) => {
      const b = way[(i + 1) % way.length];
      const far = Math.hypot(b.x - a.x, b.z - a.z);
      const name = `(${a.x}, ${a.z}) to (${b.x}, ${b.z})`;
      expect(far, name).toBeLessThan(66);
      for (let t = 0; t < far; t += 0.25) {
        const [x, z] = [a.x + ((b.x - a.x) * t) / far, a.z + ((b.z - a.z) * t) / far];
        const wall = walls.find((w) => x > w.minX && x < w.maxX && z > w.minZ && z < w.maxZ);
        expect(wall?.id, name).toBeUndefined();
      }
    });
  });

  it('keeps every new thing off the paving, the roads and the drainage mill', () => {
    for (const { id, minX, maxX, minZ, maxZ } of VALLEY_WALK_SOLIDS) {
      const [x, z] = [(minX + maxX) / 2, (minZ + maxZ) / 2];
      expect(x > VALLEY_ZEBRA.minX && x < VALLEY_ZEBRA.maxX, id).toBe(false);
      expect(x > -181 && x < -157 && z > -81 && z < -69, id).toBe(false);
      for (const { start, end, width } of WORLD_REALM_PATHS) {
        const inside = [x, z].every((v, k) => {
          const along = start[k] !== end[k];
          const half = along ? 0 : width / 2;
          return v > Math.min(start[k], end[k]) - half && v < Math.max(start[k], end[k]) + half;
        });
        expect(inside, `${id} on the walk at ${start}`).toBe(false);
      }
    }
    for (const pad of crossingTactilePads()) expect(padNormalY(pad)).toBeGreaterThan(0);
    expect(crossingTactilePads()).toHaveLength(6);
  });

  it("has none of the avenue's flowers growing through its paths", () => {
    const beds = valleyBorders();
    const at = beds.getAttribute('position');
    const index = beds.getIndex()!;
    const hits = new Set<string>();
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      const x = (at.getX(a) + at.getX(b) + at.getX(c)) / 3;
      const z = (at.getZ(a) + at.getZ(b) + at.getZ(c)) / 3;
      for (const { start, end, width } of VALLEY_WALK_PATHS) {
        const inside = [x, z].every((v, k) => {
          const half = start[k] === end[k] ? width / 2 : 0;
          return v > Math.min(start[k], end[k]) - half && v < Math.max(start[k], end[k]) + half;
        });
        if (inside) hits.add(`${start} to ${end}`);
      }
    }
    expect([...hits]).toEqual([]);
    // The beds themselves are still there, but for the stalks on the weighbridge's island (A15).
    expect(index.count / 3).toBeGreaterThan(24_000);
    beds.dispose();
  });

  it('lays its paths up to the side road, square, and leaves the kerb to the crossing', () => {
    const { before, after } = railwayRoadCrossing(STATION_MOUTH_WALK);
    const south = VALLEY_WALK_PATHS.find((p) => p.start[0] === 34.1)!;
    const north = VALLEY_WALK_PATHS.find((p) => p.start[1] === 150.2)!;
    expect(before.end[2]).toBeCloseTo(north.start[1] + north.width / 2, 1);
    expect(after.start[2]).toBeCloseTo(south.start[1], 1);
  });
});

describe('with the entry off', () => {
  it('lays, stands and paints nothing', async () => {
    vi.resetModules();
    window.history.replaceState({}, '', '/?terms=-E9');
    const layout = await import('./publicRealmLayout');
    const solids = await import('../utils/walkingObstacles');
    const pads = await import('../components/accessibility/accessGeometry');
    expect(layout.WORLD_REALM_PATHS.at(-1)).toBe(layout.MEADOW_APRON);
    expect(solids.WALKING_OBSTACLES.some(({ id }) => id.startsWith('valley-walk'))).toBe(false);
    expect(pads.crossingTactilePads()).toHaveLength(2);
  });
});
