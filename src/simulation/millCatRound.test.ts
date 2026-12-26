import { describe, expect, it } from 'vitest';
import { SITE_LAYOUT } from '../constants/siteLayout';
import { sampleWalkingGroundHeight } from '../utils/castleNavigation';
import { walkingObstacleAt } from '../utils/walkingObstacles';
import {
  CAT_SPOTS,
  SECONDS_PER_HOUR,
  actAt,
  angleBetween,
  millCatDay,
  roundHour,
  stillHour,
  type CatAct,
  type CatPlace,
} from './millCatRound';
import { floorAt, trailPoint } from './millCatTrail';

const day = millCatDay();
const stays = day.filter((act) => act.kind === 'stay');
const first = (act: CatAct): CatPlace => {
  if (act.kind === 'stay') return act.place;
  if (act.kind !== 'trail') return act.from;
  const [x, z] = trailPoint(act.trail, 0, [0, 0]);
  const [bx, bz] = trailPoint(act.trail, 0.1, [0, 0]);
  return { x, y: floorAt(act.trail, 0), z, heading: Math.atan2(bx - x, bz - z) };
};
const last = (act: CatAct): CatPlace => {
  if (act.kind === 'stay') return act.place;
  if (act.kind !== 'trail') return act.to;
  const { trail } = act;
  const [x, z] = trailPoint(trail, trail.metres, [0, 0]);
  const [bx, bz] = trailPoint(trail, trail.metres - 0.1, [0, 0]);
  return { x, y: floorAt(trail, trail.metres), z, heading: Math.atan2(x - bx, z - bz) };
};

describe('the mill cat’s day', () => {
  it('runs from dawn to dawn with no gap', () => {
    expect(day[day.length - 1].end - day[0].start).toBeCloseTo(24, 6);
    day.forEach((act, i) => {
      expect(act.end).toBeGreaterThan(act.start);
      if (i) expect(act.start).toBeCloseTo(day[i - 1].end, 9);
    });
  });

  it('is seen in four places, some minutes of real time in each', () => {
    const long = stays.filter((act) => (act.end - act.start) * SECONDS_PER_HOUR > 180);
    expect(new Set(long.map((act) => act.at))).toEqual(
      new Set(['bakery', 'well', 'yard', 'gatehouse', 'bench'])
    );
    const spots = Object.values(CAT_SPOTS);
    const apart = (a: CatPlace, b: CatPlace) => Math.hypot(a.x - b.x, a.z - b.z);
    expect(apart(spots[0], CAT_SPOTS.yard)).toBeGreaterThan(100);
    expect(apart(CAT_SPOTS.well, CAT_SPOTS.yard)).toBeGreaterThan(100);
    expect(apart(CAT_SPOTS.well, CAT_SPOTS.bakery)).toBeGreaterThan(20);
  });

  it('begins each thing exactly where the last one left it', () => {
    day.forEach((act, i) => {
      const from = last(day[(i + day.length - 1) % day.length]);
      const to = first(act);
      expect(Math.hypot(from.x - to.x, from.z - to.z), `${i} ${act.kind}`).toBeLessThan(0.01);
      expect(Math.abs(from.y - to.y), `${i} ${act.kind}`).toBeLessThan(0.011);
      expect(Math.abs(angleBetween(from.heading, to.heading)), `${i} ${act.kind}`).toBeLessThan(
        0.05
      );
    });
  });

  it('sits on the well in the old cat’s seat at ten and at noon', () => {
    for (const hour of [10, 12, 36]) {
      const act = actAt(hour);
      expect(act.kind === 'stay' && act.at).toBe('well');
      expect(act.kind === 'stay' && act.place).toMatchObject({ x: -200, z: -4.3, heading: 2.5 });
      const now = roundHour(hour);
      const mood = act.kind === 'stay' && act.moods.filter(([at]) => at <= now).pop()?.[1];
      expect(mood).toBe('sit');
    }
  });

  it('never goes into the hall, where the flour is', () => {
    const hall = SITE_LAYOUT.factory.bounds;
    const inside = (x: number, z: number) =>
      x > hall.minX && x < hall.maxX && z > hall.minZ && z < hall.maxZ;
    for (const act of day) {
      if (act.kind !== 'trail') {
        expect(inside(first(act).x, first(act).z)).toBe(false);
        continue;
      }
      for (let s = 0; s <= act.trail.metres; s += 0.5) {
        const [x, z] = trailPoint(act.trail, s, [0, 0]);
        expect(inside(x, z), `${x} ${z}`).toBe(false);
      }
    }
  });

  it('walks where a walker can: nothing solid in its way, and the ground under its paws', () => {
    for (const act of day) {
      if (act.kind !== 'trail') continue;
      for (let s = 0; s <= act.trail.metres; s += 0.2) {
        const [x, z] = trailPoint(act.trail, s, [0, 0]);
        const solid = walkingObstacleAt(x, z, 0.12);
        expect(solid?.id ?? null, `${x.toFixed(1)} ${z.toFixed(1)}`).toBeNull();
        // Paving stands up to 0.2 m over the ground the walker's own height knows.
        const over = floorAt(act.trail, s) - sampleWalkingGroundHeight(x, z, 96);
        expect(Math.abs(over), `${x.toFixed(1)} ${z.toFixed(1)}`).toBeLessThan(0.24);
      }
    }
  });

  it('is shown settled, and in its places, when motion is reduced', () => {
    for (let hour = 0; hour < 24; hour += 0.05) {
      const still = stillHour(hour);
      const act = actAt(still);
      expect(act.kind, `${hour}`).toBe('stay');
      if (act.kind !== 'stay') continue;
      const mood = act.moods.filter(([at]) => at <= roundHour(still)).pop()?.[1];
      expect(['sit', 'loaf', 'curl'], `${hour}`).toContain(mood);
    }
  });

  it('gives an answer for any clock it is handed', () => {
    for (const hour of [-3, 0, 4.9, 24, 1e6 + 0.5, Number.NaN, Infinity])
      expect(actAt(hour)).toBeDefined();
  });
});
