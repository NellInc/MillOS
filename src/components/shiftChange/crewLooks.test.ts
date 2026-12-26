import { describe, expect, it } from 'vitest';
import type { Season } from '../../simulation/valleySeason';
import { TAKER, GIVER, boardAt } from './crewHands';
import { crewLook } from './crewLooks';

const SEASONS: Season[] = ['spring', 'summer', 'autumn', 'winter'];
const looks = (season: Season, atWork = false) =>
  [0, 1, 2].flatMap((crew) =>
    [0, 1, 2, 3, 4].map((place) => crewLook(crew, place, season, atWork))
  );

describe('what the crews wear (C9)', () => {
  it('sends everybody home and to work in a coat with a bag, and dresses warmer in winter', () => {
    for (const season of SEASONS)
      for (const look of looks(season)) {
        expect(look.hasLabCoat && !!look.bag).toBe(true);
        expect(!!look.hasHardHat || !!look.hasVest).toBe(false);
      }
    const covered = (season: Season) => looks(season).filter(({ hat }) => hat).length;
    const scarves = (season: Season) => looks(season).filter(({ kerchief }) => kerchief).length;
    expect(covered('winter')).toBe(15);
    expect(covered('summer')).toBeLessThan(covered('autumn'));
    expect(scarves('summer')).toBeLessThan(scarves('winter'));
  });

  it('has the two at the machine in the hall’s own kit', () => {
    for (const season of SEASONS)
      for (const look of looks(season, true)) expect(look.hasLabCoat || !!look.bag).toBe(false);
  });

  it('passes the board from one to the other without a jump', () => {
    const at = (t: number) =>
      boardAt({ x: 0, y: 0, z: 0, yaw: 0, tilt: 0 }, t, GIVER.yaw, TAKER.yaw);
    let was = at(-14);
    for (let t = -14 + 1 / 60; t < 14; t += 1 / 60) {
      const now = at(t);
      expect(Math.hypot(now.x - was.x, now.y - was.y, now.z - was.z), `at ${t}`).toBeLessThan(0.03);
      was = now;
    }
  });
});
