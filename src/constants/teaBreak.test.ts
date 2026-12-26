import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  FORKLIFT_MOBILITY_EXTRA_CLEARANCE,
  FORKLIFT_PEDESTRIAN_CORRIDOR,
} from '../simulation/vehicles/forkliftWork';

async function load(...switches: string[]) {
  vi.resetModules();
  const terms = await import('../runtime/visualTerms');
  await import('../runtime/artSwitches');
  // The values outlive the modules, so each is said every time.
  for (const name of ['B18', 'C1', 'C4'])
    terms.setVisualTerm(`art${name}`, switches.includes(name) ? 1 : 0);
  return {
    tea: await import('./teaBreak'),
    life: await import('../simulation/communityLife'),
    site: await import('./siteLayout'),
  };
}
type Loaded = Awaited<ReturnType<typeof load>>;
const LOOP = 4;
const SECOND = 30 / 3600;

const toSegment = (x: number, z: number, a: readonly number[], b: readonly number[]) => {
  const dx = b[0] - a[0],
    dz = b[2] - a[2];
  const t = Math.max(
    0,
    Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1))
  );
  return Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t);
};

describe('the tea break, switched off', () => {
  it('leaves the three at the benches by the west wall, at their old hours', async () => {
    // Without the round table it is off, whatever C4 says.
    for (const switches of [[], ['B18'], ['C4']]) {
      const { tea, life } = await load(...switches);
      expect(tea.TEA_BREAK_ON).toBe(false);
      const phases = ['mill-operator-west', 'mill-operator-east', 'mill-engineer'].map((id) => {
        const person = life.COMMUNITY_ROSTER.find((p) => p.id === id)!;
        expect(person.stops.some(({ position }) => position[0] === -34)).toBe(true);
        return person.phase;
      });
      expect(phases).toEqual([0, 2.3, 4.2]);
    }
  }, 60_000);
});

describe('the tea break, switched on', () => {
  let on: Loaded;
  let party: Loaded['life']['COMMUNITY_ROSTER'][number][];
  beforeAll(async () => {
    on = await load('B18', 'C1', 'C4');
    party = Object.values(on.tea.TEA_PARTY).map(
      (id) => on.life.COMMUNITY_ROSTER.find((p) => p.id === id)!
    );
  }, 60_000);
  const where = (person: (typeof party)[number], hour: number) =>
    on.life.sampleCommunityPerson(person, hour, on.life.createCommunityPose());

  it('has all four at the table together for a minute and more of every loop', () => {
    let together = 0;
    for (let hour = 0; hour < LOOP; hour += SECOND / 2)
      if (party.every((p) => where(p, hour).seated && where(p, hour).activity === 'break'))
        together += 0.5;
    expect(together).toBeGreaterThan(65);
  }, 60_000);

  it('leaves the west side of the table to a wheelchair, with no chair on it', () => {
    expect(on.tea.TEA_CHAIRS.map(({ id }) => id)).toEqual(['e', 'n', 's']);
    expect(on.tea.TEA_CHAIRS.every(({ dx }) => dx >= 0)).toBe(true);
  });

  it('keeps everybody clear of each other on the way there and back', () => {
    const mill = on.life.COMMUNITY_ROSTER.filter((p) => p.district === 'mill');
    for (let hour = 0; hour < LOOP; hour += SECOND / 2) {
      const at = mill.map((p) => where(p, hour).position);
      for (const guest of party) {
        const i = mill.indexOf(guest);
        for (let j = 0; j < mill.length; j++)
          if (j !== i)
            expect(
              Math.hypot(at[i][0] - at[j][0], at[i][2] - at[j][2]),
              `${guest.id} and ${mill[j].id} at ${hour.toFixed(3)}`
            ).toBeGreaterThan(0.6);
      }
    }
  }, 120_000);

  it('never has a forklift wait for one of them', () => {
    const least = FORKLIFT_PEDESTRIAN_CORRIDOR + FORKLIFT_MOBILITY_EXTRA_CLEARANCE;
    for (const person of party)
      for (let hour = 0; hour < LOOP; hour += SECOND) {
        const [x, , z] = where(person, hour).position;
        for (const { points } of Object.values(on.site.SITE_LAYOUT.routes.forklifts))
          points.forEach((point, i) =>
            expect(toSegment(x, z, point, points[(i + 1) % points.length])).toBeGreaterThan(least)
          );
      }
  }, 120_000);
});
