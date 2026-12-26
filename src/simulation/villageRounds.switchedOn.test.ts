// The courier's and the cyclist's rounds with C12 on, among everybody else in the village.
// ART C12: goes when C12 is on for good, but for the ways kept clear.
import { expect, it, vi } from 'vitest';

vi.hoisted(() => window.history.replaceState(null, '', '/?terms=C12,C2,C15,C10,C13,F2'));
const {
  COMMUNITY_ROSTER,
  communityStillHour,
  createCommunityPose,
  sampleCommunityCyclist,
  sampleCommunityDelivery,
  sampleCommunityPerson,
} = await import('./communityLife');
const rounds = await import('./villageRounds');
const { walkingObstacleBlocks } = await import('../utils/walkingObstacles');
const { fromRoads, ROAD_BANDS } = await import('../constants/villageStreets');

const VILLAGE = COMMUNITY_ROSTER.filter(({ district }) => district === 'village' || !district);
const SECOND = 1 / 120;
const between = (a: { x: number; z: number }, [x, , z]: readonly number[]) =>
  Math.hypot(a.x - x, a.z - z);

it('takes the cyclist through the whole village, at one pace and never by a jump', () => {
  const parts = new Set<string>();
  let last = sampleCommunityCyclist(11);
  for (let hour = 11; hour < 18; hour += SECOND / 10) {
    const now = sampleCommunityCyclist(hour);
    parts.add(rounds.partOfVillage(now));
    expect(Math.hypot(now.x - last.x, now.z - last.z)).toBeLessThan(rounds.RIDE_SPEED / 9.9);
    expect(Math.abs(Math.sin(now.rotation - last.rotation))).toBeLessThan(0.09);
    if (now.z < 55) expect(fromRoads(now.x + 190, now.z)).toBeLessThan(ROAD_BANDS.kerb + 0.35);
    expect(walkingObstacleBlocks(now.x, now.z, 0.35)).toBe(false);
    last = now;
  }
  expect(parts.size).toBeGreaterThanOrEqual(3);
  expect(sampleCommunityCyclist(10.99).visible || sampleCommunityCyclist(18.01).visible).toBe(
    false
  );
});

it('stops at the bakery every hour with a foot down, and waves to the gardener', () => {
  for (const { arrives, leaves } of rounds.cyclistRide().stops) {
    const stood = sampleCommunityCyclist(11 + ((arrives + leaves) / 2) * SECOND);
    expect(between(stood, [rounds.BAKERY_STOP[0], 0, rounds.BAKERY_STOP[1]])).toBeLessThan(0.01);
    expect(stood.down).toBe(1);
  }
  const answer = { wave: 0, waved: 0, look: 0 };
  let met = 0;
  for (let hour = 12.8; hour < 12.9; hour += SECOND / 10)
    met = Math.max(met, rounds.gardenerWave(hour, answer).wave * sampleCommunityCyclist(hour).wave);
  expect(met).toBeGreaterThan(0.9);
});

it('has the cart full at nine and lighter by ten, with no flour and no delivery', () => {
  const aboard = [9, 9.25, 9.6, 10].map((hour) => sampleCommunityDelivery(hour).round!.aboard);
  expect(aboard).toEqual([4, 3, 2, 1]);
  for (let hour = 8.5; hour < 11.5; hour += SECOND) {
    const { loaded, delivered, round } = sampleCommunityDelivery(hour);
    expect(loaded || delivered).toBe(false);
    if (!round) continue;
    // Each thing is in one place: on the cart, in her hands or at a door.
    expect(round.aboard + (round.held < 0 ? 0 : 1) + round.left).toBe(rounds.ROUND_ITEMS.length);
  }
  expect(rounds.courierGone()).toBeLessThan(11);
  expect([8.9, 10.9, 17.7, 23].map(rounds.atTheDoors)).toEqual([0, 4, 3, 0]);
});

it('leaves every parcel off the ways, and walks the courier through nothing', () => {
  for (const { step, stand } of rounds.DROPS) {
    expect(walkingObstacleBlocks(step[0], step[1], 0.05)).toBe(false);
    expect(walkingObstacleBlocks(stand[0], stand[1], 0.2)).toBe(false);
  }
  const courier = COMMUNITY_ROSTER.find(({ id }) => id === 'village-courier')!;
  const pose = createCommunityPose();
  for (let hour = 9; hour < rounds.courierGone(); hour += SECOND / 4) {
    sampleCommunityPerson(courier, hour, pose);
    expect(walkingObstacleBlocks(pose.position[0], pose.position[2], 0.2)).toBe(false);
    const still = communityStillHour(courier, hour);
    expect(still).toBeLessThanOrEqual(hour + 1e-6);
  }
});

it('keeps both of them and the cart clear of everybody', () => {
  const others = VILLAGE.filter(({ id }) => id !== 'village-courier' && id !== 'village-cyclist');
  const courier = COMMUNITY_ROSTER.find(({ id }) => id === 'village-courier')!;
  const [pose, own] = [createCommunityPose(), createCommunityPose()];
  for (let hour = 9; hour < 18; hour += SECOND / 2) {
    const ride = sampleCommunityCyclist(hour);
    const cart = sampleCommunityDelivery(hour);
    if (!ride.visible && !cart.visible) continue;
    if (cart.visible) sampleCommunityPerson(courier, hour, own);
    for (const person of others) {
      sampleCommunityPerson(person, hour, pose);
      if (!pose.visible) continue;
      const near = `${person.id} at ${hour.toFixed(3)}`;
      if (ride.visible) expect(between(ride, pose.position), near).toBeGreaterThan(0.95);
      if (!cart.visible) continue;
      expect(between({ x: cart.cartX, z: cart.cartZ }, pose.position), near).toBeGreaterThan(0.9);
      expect(between(cart, pose.position), near).toBeGreaterThan(0.6);
    }
  }
});
