import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { CustomerOrder } from '../stores/operationsCampaignStore';

const MINUTES = 60;
const order = (completedAtMinute: number | null, change: Partial<CustomerOrder> = {}) =>
  ({
    id: `order-${completedAtMinute}`,
    customer: "Riverside Bakers' Cooperative",
    recipe: { finishedMaterial: 'flour' },
    requiredKg: 6000,
    shippedKg: 6000,
    qualityFailureKg: 0,
    status: 'fulfilled',
    manifestIds: ['dispatch-real'],
    completedAtMinute,
    ...change,
  }) as CustomerOrder;

/** The modules that read their switches once, loaded again with these on. */
async function load(...on: string[]) {
  vi.resetModules();
  const terms = await import('../runtime/visualTerms');
  const { ART_ENTRIES } = await import('../runtime/artSwitches');
  for (const id of ART_ENTRIES) terms.setVisualTerm(`art${id}`, on.includes(id) ? 1 : 0);
  return {
    trail: await import('./loafTrail'),
    places: await import('../constants/loafPlaces'),
    walls: await import('../utils/walkingObstacles'),
    life: await import('./communityLife'),
    round: await import('./sampleRound'),
    doors: await import('./doorways'),
  };
}
type Loaded = Awaited<ReturnType<typeof load>>;

it('changes nobody’s day while it is off', async () => {
  const { life, places, round } = await load('C1', 'B18');
  expect(places.LOAF_ON).toBe(false);
  expect(round.SAMPLE_ROUND_ON).toBe(false);
  const baker = life.COMMUNITY_ROSTER.find(({ id }) => id === 'village-baker')!;
  expect(baker.stops).toHaveLength(4);
  const tester = life.COMMUNITY_ROSTER.find(({ id }) => id === 'mill-quality')!;
  expect(tester.stops.some(({ position }) => position === round.SAMPLE_STAND)).toBe(false);
}, 60_000);

describe('following a loaf', () => {
  let on: Loaded;
  /** The delivery the square shows at an hour of day 0, the campaign having begun at midnight. */
  const at = (hour: number, ...orders: CustomerOrder[]) =>
    on.trail.deliveryAt(orders, hour * MINUTES, hour, { order: null, arrival: 0 });
  beforeAll(async () => {
    on = await load('C13', 'F2', 'C10', 'C2', 'C1', 'B18', 'A21');
  }, 60_000);

  it('begins only with an order that has really gone', () => {
    const { stepLoafTrail, LOAF_NOW, flourHasCome, breadIsOut } = on.trail;
    const never = [
      order(600, { status: 'active' }),
      order(600, { manifestIds: [] }),
      order(600, { shippedKg: 5000 }),
      order(600, { customer: 'County School Meals' }),
    ];
    expect(at(12, ...never).order).toBeNull();
    stepLoafTrail(never, 12 * MINUTES, 12, 12, false);
    expect([LOAF_NOW.order, LOAF_NOW.second]).toEqual([null, -1]);
    expect(flourHasCome() || breadIsOut()).toBe(false);
    stepLoafTrail([order(600)], 12 * MINUTES, 12, 12, false);
    expect(LOAF_NOW.second).toBeCloseTo((12 - LOAF_NOW.arrival) * 120, 6);
    expect(flourHasCome() && breadIsOut()).toBe(true);
    stepLoafTrail([order(600)], 9.9 * MINUTES, 9.9, 9.9, false);
    expect(LOAF_NOW.order).toBeNull();
  });

  it('comes a little after the lorry left, in the bakery’s hours, and for one day', () => {
    expect(at(10, order(600)).arrival).toBeCloseTo(10.2, 9);
    expect(at(5, order(3 * MINUTES)).arrival).toBeCloseTo(7.45, 9);
    const late = order(18 * MINUTES);
    expect(at(19, late).arrival).toBeCloseTo(24 + 7.45, 9);
    // It is sold right through the day it came; one that came at once goes a day after it left.
    expect(at(47.9, late).order).toBe(late.id);
    expect(at(48.1, late).order).toBeNull();
    expect(at(33.9, order(600)).order).toBe('order-600');
    expect(at(34.1, order(600)).order).toBeNull();
    // A second load waits until the first has been sold, and is shown once it is there.
    const both = [order(600), order(610)];
    expect(at(11, ...both).order).toBe('order-600');
    expect(at(14.3, ...both)).toEqual({ order: 'order-610', arrival: expect.closeTo(14.2, 9) });
  });

  it('is the same moment whoever asks, forwards or back', () => {
    const { stepLoafTrail, LOAF_NOW, loafStory } = on.trail;
    const seen = [10.3, 11, 12, 11, 10.3].map((hour) => {
      stepLoafTrail([order(600)], hour * MINUTES, hour, hour, false);
      return LOAF_NOW.second;
    });
    expect(seen[0]).toBe(seen[4]);
    expect(seen[1]).toBe(seen[3]);
    // For somebody who has asked for less motion: held at moments worth seeing.
    stepLoafTrail([order(600)], 10.7 * MINUTES, 10.7, 10.7, true);
    expect(loafStory().stills).toContain(LOAF_NOW.second);
  });

  it('tells it in order, with no more bread than was baked', () => {
    const story = on.trail.loafStory();
    expect(story.lifts).toHaveLength(on.places.SACK_PILE.count);
    expect(Math.min(...story.lifts)).toBeGreaterThan(story.delivered);
    // The top sack goes first, and each is in the shop before the next is lifted.
    for (let i = 1; i < story.lifts.length; i++)
      expect(story.lifts[i - 1]).toBeGreaterThan(story.putBys[i]);
    expect(story.sacksIn).toBeGreaterThan(Math.max(...story.putBys));
    expect(story.trays[0]).toBeGreaterThan(story.sacksIn);
    expect(story.breadOut).toBeGreaterThan(story.slides + on.trail.SLIDE_SECONDS);
    expect(story.customers[0].sale).toBeGreaterThan(story.breadOut);
    const loaves = story.customers.map(({ loaf }) => loaf);
    expect(new Set(loaves).size).toBe(loaves.length);
    // Nobody is served when the shop would be shut.
    expect(on.trail.isServed(story.customers[0].sale, 16.2)).toBe(true);
    expect(on.trail.isServed(story.customers[0].sale, 17)).toBe(false);
  });

  it('walks nobody through a wall, a hedge or somebody else', () => {
    const { loafStory, sampleLoafPerson, createLoafPose, loafDoor } = on.trail;
    const story = loafStory();
    const poses = story.people.map(() => createLoafPose());
    const met: string[] = [];
    for (let t = 0; t < story.until; t += 0.1) {
      story.people.forEach((person, i) => {
        const { present, steps, does } = sampleLoafPerson(person, t, poses[i]);
        if (!present) return;
        // A customer steps out of the tea rooms' own door, and leans over its table.
        const wall = on.walls.walkingObstacleAt(steps.x, steps.z, 0.2)?.id;
        if (!wall || wall.startsWith('village-square-tearooms')) return;
        if (person.id === 'loaf-hand' && wall === 'village-baker-walls')
          // The bakery's hand goes in and out by its door, which stands open for it.
          expect(loafDoor(t), `${does} at ${t.toFixed(1)}`).toBeGreaterThan(
            steps.x < on.doors.DOORWAYS.baker.foot[0] + 0.5 ? 0.6 : -1
          );
        else met.push(`${person.id} ${wall} at ${t.toFixed(1)}`);
      });
      for (let a = 0; a < poses.length; a++)
        for (let b = a + 1; b < poses.length; b++)
          if (poses[a].present && poses[b].present) {
            const apart = Math.hypot(
              poses[a].steps.x - poses[b].steps.x,
              poses[a].steps.z - poses[b].steps.z
            );
            if (apart < 0.6) met.push(`${a} meets ${b} at ${t.toFixed(1)}`);
          }
    }
    expect(met).toEqual([]);
    expect(loafDoor(-1)).toBe(0);
    expect(loafDoor(story.until + 1)).toBe(0);
  });

  it('has the technician at the bench when the tin comes, and the tester meets nobody', () => {
    const { COMMUNITY_ROSTER, sampleCommunityPerson, createCommunityPose, MILL_ROUTINE_HOURS } =
      on.life;
    expect(on.round.SAMPLE_ROUND_ON).toBe(true);
    const crew = COMMUNITY_ROSTER.filter(({ district }) => district === 'mill');
    const tester = crew.find(({ id }) => id === 'mill-quality')!;
    const technician = crew.find(({ id }) => id === 'mill-quality-bench')!;
    const [mine, theirs] = [createCommunityPose(), createCommunityPose()];
    const [x, , z] = on.round.SAMPLE_STAND;
    let given = 0;
    let least = Infinity;
    for (let hour = 0; hour < MILL_ROUTINE_HOURS; hour += 1 / 1200) {
      sampleCommunityPerson(tester, hour, mine);
      if (Math.hypot(mine.position[0] - x, mine.position[2] - z) < 0.05) {
        given++;
        expect(sampleCommunityPerson(technician, hour, theirs).activity).toBe('working');
      }
      for (const other of crew) {
        if (other === tester || !sampleCommunityPerson(other, hour, theirs).visible) continue;
        least = Math.min(
          least,
          Math.hypot(mine.position[0] - theirs.position[0], mine.position[2] - theirs.position[2])
        );
      }
    }
    expect(given / 10).toBeGreaterThan(on.round.SAMPLE_SECONDS - 1);
    expect(least).toBeGreaterThan(0.6);
  });

  it('tips the tin into the sieve held out for it, and that flour is what is tested', async () => {
    const { loafTester, technicianVisit, SAMPLE_TIN, VISIT } =
      await import('../components/loaf/loafTester');
    const { createFlourTestState, stepFlourTest } = await import('../components/workers/flourTest');
    const { FLOUR_LAB } = await import('../constants/flourLab');
    const { COMMUNITY_ROSTER, sampleCommunityPerson, createCommunityPose, MILL_ROUTINE_HOURS } =
      on.life;
    const { POURS, SAMPLE_SECONDS, TIN_DOWN, TIN_SPOT } = on.round;
    const tester = COMMUNITY_ROSTER.find(({ id }) => id === 'mill-quality')!;
    const works = loafTester(tester)!;
    const pose = createCommunityPose();
    const cue = { state: createFlourTestState(), seconds: 5, weight: 1 };
    const dt = 1 / 60;
    const was = { x: 0.38, y: 0.776, z: 0.47, load: 0, at: 5 };
    let poured = 0;
    let sifted = 0;
    let visits = 0;
    for (let hour = 0; hour < MILL_ROUTINE_HOURS + 1; hour += dt / 120) {
      sampleCommunityPerson(tester, hour, pose);
      works(pose, hour, pose.rotation);
      const visit = technicianVisit(cue.seconds, false);
      stepFlourTest({ delta: dt, working: true, cut: false, ...visit }, cue);
      const { second } = VISIT;
      const { sieve, load } = cue.state;
      // Nothing of the technician's jumps because somebody comes or goes.
      const moved = Math.hypot(sieve.x - was.x, sieve.y - was.y, sieve.z - was.z) / dt;
      if (moved > 2 || Math.abs(load - was.load) > 0.09)
        throw new Error(`The sieve jumps ${second.toFixed(2)} s into the visit`);
      const on = (cue.seconds - was.at + 12) % 12;
      expect(on, `${second.toFixed(2)} s into the visit`).toBeLessThan(dt * 1.75);
      Object.assign(was, { x: sieve.x, y: sieve.y, z: sieve.z, load, at: cue.seconds });
      if (SAMPLE_TIN.runs > 0) {
        poured++;
        const over = Math.hypot(
          SAMPLE_TIN.lip.x - FLOUR_LAB.post[0] - sieve.x,
          SAMPLE_TIN.lip.z - FLOUR_LAB.post[2] - sieve.z
        );
        expect(over).toBeLessThan(0.08);
        expect(SAMPLE_TIN.lip.y - sieve.y).toBeGreaterThan(0.03);
        expect(SAMPLE_TIN.lip.y - sieve.y).toBeLessThan(0.15);
      }
      if (second > POURS.until && second < SAMPLE_SECONDS && cue.state.sifted > 0.9) sifted++;
      if (second > TIN_DOWN && second < TIN_DOWN + dt) {
        visits++;
        expect(SAMPLE_TIN.foot.toArray()).toEqual([...TIN_SPOT]);
      }
    }
    expect(visits).toBeGreaterThan(0);
    expect(poured / visits).toBeGreaterThan(0.9 / dt);
    expect(sifted / visits).toBeGreaterThan(0.5 / dt);
  });

  it('has the bread at the pub eaten only once it lies there, and torn by a hand that reaches it', async () => {
    const { helpingsOf, createPubBread, pubBreadAt, PUB_SITTER, PIECES, TEAR } =
      await import('./pubBread');
    const { loafEater, PUB_BREAD, PUB_SPOT } = await import('../components/loaf/loafEater');
    const { COMMUNITY_ROSTER, sampleCommunityPerson, createCommunityPose } = on.life;
    const sitter = COMMUNITY_ROSTER.find(({ id }) => id === PUB_SITTER)!;
    const { loafStory, stepLoafTrail, LOAF_NOW } = on.trail;
    const eats = loafEater(sitter)!;
    const [pose, bread] = [createCommunityPose(), createPubBread()];
    const set = (hour: number) => {
      stepLoafTrail([order(600)], hour * MINUTES, hour, hour, false);
      return pubBreadAt(hour, bread);
    };
    const story = loafStory();
    set(12);
    const laid =
      LOAF_NOW.arrival + story.laid[story.people.find((p) => p.id === 'loaf-pub')!.loaf] / 120;
    let torn = 0;
    for (let hour = laid - 1; hour < 23.9; hour += 1 / 240) {
      set(hour);
      if (hour < laid) expect([bread.torn, bread.second]).toEqual([0, -1]);
      expect(bread.torn).toBeGreaterThanOrEqual(torn);
      torn = bread.torn;
    }
    expect(torn).toBeGreaterThan(1);
    expect(torn).toBeLessThanOrEqual(PIECES);
    for (const { from } of helpingsOf(sitter).filter((helping) => helping.from > laid)) {
      const hour = from + (TEAR.comes + 0.01) / 120;
      set(hour);
      sampleCommunityPerson(sitter, hour, pose);
      expect(eats(pose, hour, pose.rotation)).toBeDefined();
      expect(PUB_BREAD.piece).toBeGreaterThan(0.9);
      // The piece comes from the loaf, and the shoulder is no more than an arm away from it.
      expect(Math.hypot(PUB_BREAD.x - PUB_SPOT.x, PUB_BREAD.z - PUB_SPOT.z)).toBeLessThan(0.3);
      expect(
        Math.hypot(PUB_BREAD.x - pose.position[0], PUB_BREAD.z - pose.position[2])
      ).toBeLessThan(0.8);
    }
  });
});
