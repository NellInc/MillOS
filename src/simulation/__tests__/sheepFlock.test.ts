import { describe, expect, it } from 'vitest';
import {
  FIELD_TROUGH,
  FOLD,
  FOLD_BEDS,
  GRAZING,
  HURDLE_LINES,
  SHEEP_FENCE,
  SHEEP_FIELD,
} from '../../constants/sheepField';
import { WALKING_OBSTACLES } from '../../utils/walkingObstacles';
import {
  callDog,
  createFlock,
  settleFlock,
  stepFlock,
  type Flock,
  type FlockCaller,
} from '../sheepFlock';

const TICK = 1 / 30;
const settledAt = (hour: number) => {
  const flock = createFlock();
  settleFlock(flock, hour);
  return flock;
};
/** Lives `seconds` of game at pace 30, calling back each step. */
function live(
  flock: Flock,
  hour: number,
  seconds: number,
  each: (hour: number) => void = () => {},
  callers: FlockCaller[] = [],
  tick = TICK
) {
  const steps = Math.round(seconds / tick);
  for (let i = 1; i <= steps; i++) {
    const now = hour + (i * tick) / 120;
    stepFlock(flock, tick, now, callers);
    each(now);
  }
}
/** How far the two circles of one body are inside the two of another. */
function through(flock: Flock) {
  let most = 0;
  for (const a of flock.sheep)
    for (const b of flock.sheep) {
      if (b.index <= a.index) continue;
      for (const e of [-0.27, 0.27])
        for (const f of [-0.27, 0.27])
          most = Math.max(
            most,
            0.29 * (a.scale + b.scale) -
              Math.hypot(
                a.x + Math.sin(a.yaw) * e - b.x - Math.sin(b.yaw) * f,
                a.z + Math.cos(a.yaw) * e - b.z - Math.cos(b.yaw) * f
              )
          );
    }
  return most;
}
const spread = (flock: Flock) => {
  const x = flock.sheep.reduce((sum, s) => sum + s.x, 0) / flock.sheep.length;
  const z = flock.sheep.reduce((sum, s) => sum + s.z, 0) / flock.sheep.length;
  return Math.max(...flock.sheep.map((s) => Math.hypot(s.x - x, s.z - z)));
};

describe('the sheep field', () => {
  it('lies clear of everything else that stands in the valley', () => {
    const { minX, maxX, minZ, maxZ } = SHEEP_FENCE;
    // With the switch on, the field's own rails are among the walker's obstacles.
    const inTheWay = WALKING_OBSTACLES.filter(
      (o) =>
        !o.id.startsWith('sheep-field-') &&
        o.maxX > minX - 0.1 &&
        o.minX < maxX + 0.1 &&
        o.maxZ > minZ - 0.1 &&
        o.minZ < maxZ + 0.1
    );
    expect(inTheWay).toEqual([]);
    for (const [x, z] of GRAZING) {
      expect(x > SHEEP_FIELD.minX + 1 && x < SHEEP_FIELD.maxX - 1).toBe(true);
      expect(z > SHEEP_FIELD.minZ + 1 && z < SHEEP_FIELD.maxZ - 1).toBe(true);
      expect(Math.hypot(x - FIELD_TROUGH.x, z - FIELD_TROUGH.z)).toBeGreaterThan(3);
    }
    for (const [x, z] of FOLD_BEDS) {
      expect(x > FOLD.minX && x < FOLD.maxX && z > FOLD.minZ && z < FOLD.maxZ).toBe(true);
      for (const [[ax, az], [bx, bz]] of HURDLE_LINES) {
        const t = ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2);
        const on = Math.min(1, Math.max(0, t));
        expect(Math.hypot(x - ax - (bx - ax) * on, z - az - (bz - az) * on)).toBeGreaterThan(0.3);
      }
    }
  });

  it('is grazed all day in small steps: nobody runs, leaves, or stands in another', () => {
    const flock = settledAt(12);
    const from = flock.sheep.map(({ x, z }) => ({ x, z }));
    let fastest = 0,
      eating = 0,
      seen = 0,
      worst = 0;
    live(flock, 12, 90, () => {
      for (const s of flock.sheep) {
        fastest = Math.max(fastest, s.speed);
        eating += s.graze > 0.7 ? 1 : 0;
        seen += 1;
        expect(s.x > SHEEP_FENCE.minX && s.x < SHEEP_FENCE.maxX).toBe(true);
        expect(s.z > SHEEP_FENCE.minZ && s.z < SHEEP_FENCE.maxZ).toBe(true);
      }
      worst = Math.max(worst, through(flock));
    });
    // A trot begins at a metre a second.
    expect(fastest).toBeLessThan(1);
    expect(eating / seen).toBeGreaterThan(0.35);
    expect(worst).toBeLessThan(0.1);
    const moved = flock.sheep.filter((s, i) => Math.hypot(s.x - from[i].x, s.z - from[i].z) > 0.5);
    expect(moved.length).toBeGreaterThan(5);
  });

  it('is gathered at dusk: the dog goes round behind them and all twelve are in the fold in half a minute', () => {
    const flock = settledAt(17.1);
    let wide = 0,
      bunched = Infinity,
      sped = 0,
      worst = 0;
    const behind = flock.dog.x;
    live(flock, 17.1, 40, () => {
      wide = Math.max(wide, flock.dog.x - behind);
      if (flock.dog.job === 'drive' && !flock.sheep.some((s) => s.penned))
        bunched = Math.min(bunched, spread(flock));
      for (const s of flock.sheep) sped = Math.max(sped, s.speed);
      worst = Math.max(worst, through(flock));
    });
    expect(flock.sheep.every((s) => s.penned && s.x < FOLD.maxX && s.z < FOLD.maxZ)).toBe(true);
    expect(wide).toBeGreaterThan(6);
    expect(bunched).toBeLessThan(3.2);
    expect(sped).toBeGreaterThan(1.1);
    expect(sped).toBeLessThan(3);
    expect(worst).toBeLessThan(0.2);
    // Its work done, the dog lies down across the gap.
    live(flock, 17.44, 20);
    expect(flock.dog.job).toBe('rest');
    expect(flock.dog.lie).toBeGreaterThan(0.9);
    expect(Math.hypot(flock.dog.x - FOLD.maxX, flock.dog.z - 134)).toBeLessThan(1.5);
  });

  it('looks the same at an hour whether it is lived up to or leapt to', () => {
    const lived = settledAt(17);
    live(lived, 17, 60 * 0.9);
    const leapt = settledAt(17.45);
    for (const flock of [lived, leapt]) expect(flock.sheep.every((s) => s.penned)).toBe(true);
    const night = settledAt(23);
    expect(night.sheep.every((s) => s.penned && s.down === 1)).toBe(true);
    const morning = settledAt(5.98);
    live(morning, 5.98, 55);
    expect(morning.sheep.every((s) => !s.penned && s.x > FOLD.maxX)).toBe(true);
  });

  it('lives the same day at any frame rate, and stands still while the game does', () => {
    const [slow, quick] = [settledAt(17.1), settledAt(17.1)];
    live(slow, 17.1, 12, undefined, [], 1 / 15);
    live(quick, 17.1, 12, undefined, [], 1 / 60);
    for (let i = 0; i < slow.sheep.length; i++)
      expect(
        Math.hypot(slow.sheep[i].x - quick.sheep[i].x, slow.sheep[i].z - quick.sheep[i].z)
      ).toBeLessThan(0.3);
    const before = JSON.stringify(slow);
    stepFlock(slow, 0, 17.2);
    expect(JSON.stringify({ ...slow, voice: '' })).toBe(
      JSON.stringify({ ...JSON.parse(before), voice: '' })
    );
  });

  it('has a dog that comes when it is called, sits by you, and goes back to its gate', () => {
    const flock = settledAt(13);
    const you = { x: 84, z: 130.6, speed: 0 };
    const post = { x: flock.dog.x, z: flock.dog.z };
    expect(callDog(flock)).toBe(true);
    live(flock, 13, 6, undefined, [you]);
    expect(Math.hypot(flock.dog.x - you.x, flock.dog.z - you.z)).toBeLessThan(2.6);
    expect(flock.dog.sit).toBeGreaterThan(0.9);
    live(flock, 13.05, 60, undefined, [{ x: 40, z: 100, speed: 0 }]);
    expect(Math.hypot(flock.dog.x - post.x, flock.dog.z - post.z)).toBeLessThan(0.5);
    // At its work it does not leave the sheep.
    const busy = settledAt(17.16);
    expect(callDog(busy)).toBe(false);
  });
});
