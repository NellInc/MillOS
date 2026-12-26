// The neighbours and the cars with endLife on, among everybody else in the village.
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() =>
  window.history.replaceState(
    null,
    '',
    '/?terms=endLife,C12,C2,C15,C10,C13,C8,F2,F4,F8,finStreets,C11,D7,endYard'
  )
);
const { COMMUNITY_ROSTER, createCommunityPose, sampleCommunityPerson } =
  await import('./communityLife');
const { outAt, STATION_NEIGHBOURS, strollOf, VILLAGE_NEIGHBOURS } = await import('./villageLife');
const { halfOf, PICKUP_HOURS, pickupStands, QUAY_PICKUP, VILLAGE_CARS } =
  await import('./villageCars');
const { walkingObstacleAt, walkingObstacleBlocks } = await import('../utils/walkingObstacles');
const { WET_ANSWERS } = await import('../components/wetDay/wetDayPlan');
const { neighbour } = await import('../components/rareDays/guests');
const { getWorkerAppearance } = await import('../components/workers/workerTypes');
const { walkStyleOf } = await import('./walkStyles');
const { COUNTER, MARKET_STALLS, VILLAGE_X } = await import('../constants/marketLayout');
const { RAILWAY_STATION } = await import('../constants/railwayLayout');

const EVERYBODY = [...VILLAGE_NEIGHBOURS, ...STATION_NEIGHBOURS];
const CARS = [...VILLAGE_CARS, QUAY_PICKUP];

describe('people about (endLife)', () => {
  it('are on nobody’s roster, and each is somebody of their own', () => {
    const ids = EVERYBODY.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const { id } of COMMUNITY_ROSTER) expect(ids).not.toContain(id);
  });

  it('are out at noon, fewer at tea time, and nearly all at home by ten', () => {
    const out = (hour: number) => VILLAGE_NEIGHBOURS.filter((who) => outAt(who, hour)).length;
    expect(out(12)).toBeGreaterThanOrEqual(22);
    expect(out(17.5)).toBeLessThan(out(12));
    expect(out(20)).toBeLessThan(out(17.5));
    expect(out(22)).toBeLessThanOrEqual(3);
    expect(out(3) + STATION_NEIGHBOURS.filter((who) => outAt(who, 3)).length).toBe(0);
  });

  it('keep clear of walls, of cars, of the bicycle and of each other all day', () => {
    const pose = createCommunityPose();
    const near: string[] = [];
    const roster = COMMUNITY_ROSTER.filter(({ district }) => district === 'village');
    for (let hour = 7; hour < 23; hour += 1 / 240) {
      const at = VILLAGE_NEIGHBOURS.filter((who) => outAt(who, hour)).map((who) => {
        const [x, , z] = who.walk
          ? strollOf(who.walk, hour, pose).position
          : [who.at[0], 0, who.at[1]];
        return { who, x, z };
      });
      for (const { who, x, z } of at)
        if (!who.seated && walkingObstacleAt(x, z, 0.3))
          near.push(`${who.id} in ${walkingObstacleAt(x, z, 0.3)?.id} at ${hour}`);
      const all = at.map(({ who, x, z }) => ({ id: who.id, x, z }));
      for (const person of roster) {
        sampleCommunityPerson(person, hour, pose);
        if (pose.visible) all.push({ id: person.id, x: pose.position[0], z: pose.position[2] });
      }
      for (const { id, x, z } of all)
        for (const car of CARS) {
          const half = halfOf(car);
          const away = Math.hypot(
            Math.max(0, Math.abs(x - car.x) - half.x),
            Math.max(0, Math.abs(z - car.z) - half.z)
          );
          if (away < 0.6) near.push(`${id} by the ${car.kind} at ${hour}`);
        }
      for (let i = 0; i < at.length; i++)
        for (let j = i + 1; j < all.length; j++)
          if (Math.hypot(all[i].x - all[j].x, all[i].z - all[j].z) < 0.7)
            near.push(`${all[i].id} and ${all[j].id} at ${hour}`);
    }
    expect(near.slice(0, 4).join('\n')).toBe('');
  }, 60_000);

  it('stand half a metre from a stall’s boards, and not in who is served there', () => {
    const near: string[] = [];
    for (const { id, at, seated, walk } of VILLAGE_NEIGHBOURS) {
      if (seated || walk) continue;
      for (const { x, z, customer } of MARKET_STALLS) {
        const away = Math.hypot(
          Math.max(0, Math.abs(at[0] - VILLAGE_X - x) - COUNTER.halfAcross),
          Math.max(0, Math.abs(at[1] - z) - COUNTER.halfAlong)
        );
        if (away < 0.5) near.push(`${id} at the ${x}, ${z} stall`);
        if (Math.hypot(at[0] - VILLAGE_X - customer[0], at[1] - customer[1]) < 1)
          near.push(`${id} in whoever is served`);
      }
    }
    expect(near).toEqual([]);
  });

  it('have a waterproof cut for their own body where no roof is over them, as the yard has', () => {
    const said = Object.entries(WET_ANSWERS).filter(([, { body }]) => body);
    expect(said).toHaveLength(11);
    const waiting = new Map(STATION_NEIGHBOURS.map((who) => [who.id, who]));
    for (const [id, { body, umbrella }] of said) {
      const who = waiting.get(id);
      const look = who ? neighbour(who.look, id) : getWorkerAppearance('Operator', '', id);
      expect(body, id).toBe(look.bodyType);
      expect(umbrella, id).toBeUndefined();
    }
  });

  it('swing their arms at least as widely as most of the crew', () => {
    for (const { id, walk } of EVERYBODY)
      if (walk) expect(walkStyleOf(id).arms, id).toBeGreaterThan(0.83);
  });

  it('walk without a jump, over and over', () => {
    const pose = createCommunityPose();
    for (const { id, walk } of EVERYBODY) {
      if (!walk) continue;
      let last = [...strollOf(walk, 30, pose).position];
      for (let hour = 30; hour < 33; hour += 1 / 1200) {
        const { position } = strollOf(walk, hour, pose);
        expect(Math.hypot(position[0] - last[0], position[2] - last[2]), id).toBeLessThan(0.2);
        last = [...position];
      }
    }
  });

  it('wait on the platform, never over its edge', () => {
    const { platform1 } = RAILWAY_STATION;
    for (const { id, at, walk } of STATION_NEIGHBOURS)
      for (const [x, z] of [at, ...(walk?.stops ?? []).map(({ position: [a, , b] }) => [a, b])]) {
        expect(x, id).toBeLessThan(platform1.maxX - 0.7);
        expect(x, id).toBeGreaterThan(platform1.minX);
        expect(z, id).toBeGreaterThan(platform1.minZ);
        expect(z, id).toBeLessThan(platform1.maxZ);
      }
  });

  it('has a pickup that is only in the way while it is there', () => {
    const { x, z } = QUAY_PICKUP;
    pickupStands.here = false;
    expect(walkingObstacleBlocks(x, z, 0.35)).toBe(false);
    pickupStands.here = true;
    expect(walkingObstacleBlocks(x, z, 0.35)).toBe(true);
    pickupStands.here = false;
    expect(PICKUP_HOURS[1]).toBeLessThan(18);
  });
});
