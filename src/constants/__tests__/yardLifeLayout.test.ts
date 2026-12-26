import { describe, expect, it } from 'vitest';
import {
  createTruckController,
  stepTruckController,
} from '../../components/truckbay/truckController';
import { protectedEgressApproaches } from '../../simulation/layoutPlanning';
import { createPumpVisit, PUMP_VISIT_SECONDS, samplePumpVisit } from '../../simulation/pumpVisit';
import {
  beatOf,
  createCrewPose,
  createPalletTruckPose,
  LOAD_COUNT_STOPS,
  palletLoopSeconds,
  sampleBeat,
  samplePalletTruck,
  stackPlace,
  TRAILER_CHECK_STOPS,
  type CrewPose,
} from '../../simulation/yardCrew';
import { PUMP_STAND } from '../valleyTrafficLayout';
import {
  FLAT_TRAILER_RECT,
  FLOUR_TANKER_RESERVE,
  STACK_HALF,
  STACK_SLOTS,
  YARD_CAR_RECTS,
  type PlanRect,
} from '../yardLifeLayout';

const around = ({ x, z }: { x: number; z: number }, halfX: number, halfZ = halfX): PlanRect => ({
  minX: x - halfX,
  maxX: x + halfX,
  minZ: z - halfZ,
  maxZ: z + halfZ,
});
const meets = (a: PlanRect, b: PlanRect) =>
  a.minX < b.maxX && b.minX < a.maxX && a.minZ < b.maxZ && b.minZ < a.maxZ;
const SLOTS = Object.values(STACK_SLOTS).map((s) => around(s, STACK_HALF.along, STACK_HALF.across));
const STANDING = [FLAT_TRAILER_RECT, ...SLOTS, ...YARD_CAR_RECTS];

/** Every place the three yard workers and the pallet truck are, twice a second. */
function yardRound(visit: (people: readonly CrewPose[], truck: CrewPose, t: number) => void) {
  const truck = createPalletTruckPose();
  const [puller, checker, counter] = [createCrewPose(), createCrewPose(), createCrewPose()];
  const check = beatOf(TRAILER_CHECK_STOPS);
  const count = beatOf(LOAD_COUNT_STOPS);
  // Two rounds and a bit, so that beats of different lengths slide past each other.
  for (let t = 0; t < palletLoopSeconds() * 2.3; t += 0.5) {
    samplePalletTruck(t, truck, puller);
    sampleBeat(check, t, checker);
    sampleBeat(count, t, counter);
    visit([puller, checker, counter], { ...puller, x: truck.x, z: truck.z }, t);
  }
}

describe("the front yard's work (art entry D7)", () => {
  it('stands clear of the tanker lane, the step-free ways and each other', () => {
    const kept = [FLOUR_TANKER_RESERVE, ...protectedEgressApproaches()];
    STANDING.forEach((a, i) => {
      for (const b of kept) expect(meets(a, b)).toBe(false);
      for (const b of STANDING.slice(i + 1)) expect(meets(a, b)).toBe(false);
      // The yard tractor passes the car bays on a lane that begins at z 73.5.
      expect(a.maxZ).toBeLessThanOrEqual(73.5);
    });
  });

  it('is out of the way of a lorry coming in, docking and leaving', () => {
    let truck = createTruckController('shipping', false);
    let nearest = Infinity;
    const people = [
      ...TRAILER_CHECK_STOPS.map((s) => around({ x: s.at[0], z: s.at[1] }, 0.35)),
      ...LOAD_COUNT_STOPS.map((s) => around({ x: s.at[0], z: s.at[1] }, 0.35)),
    ];
    for (let t = 0; t < 200; t += 0.1) {
      truck = stepTruckController(truck, {
        deltaSeconds: 0.1,
        arrivalReady: t < 1,
        safetyHold: false,
        serviceComplete: true,
        speedMultiplier: 1,
      }).state;
      if (!truck.active) continue;
      for (const [yaw, from, to] of [
        [truck.tractorYaw, -1, 5],
        [truck.trailerYaw, -11.8, 0],
      ])
        for (let s = from; s <= to; s += 1)
          for (const side of [-1.35, 0, 1.35]) {
            const x = truck.x + Math.sin(yaw) * s + Math.cos(yaw) * side;
            const z = truck.z + Math.cos(yaw) * s - Math.sin(yaw) * side;
            for (const r of [...STANDING, ...people])
              nearest = Math.min(
                nearest,
                Math.hypot(Math.max(r.minX - x, 0, x - r.maxX), Math.max(r.minZ - z, 0, z - r.maxZ))
              );
          }
    }
    expect(nearest).toBeGreaterThan(0.8);
  });

  it('keeps the three workers apart, and off the trailer and the stacks', () => {
    let closest = Infinity;
    const inside = new Set<string>();
    yardRound((people, truck, t) => {
      people.forEach((a, i) => {
        for (const b of people.slice(i + 1))
          closest = Math.min(closest, Math.hypot(a.x - b.x, a.z - b.z));
        const body = around(a, 0.2);
        if (meets(body, FLAT_TRAILER_RECT)) inside.add(`worker ${i} in the trailer`);
        for (let s = 0; s < 4; s += 1) {
          const slot = STACK_SLOTS[stackPlace(s, t)];
          // The one on the forks travels with them; the truck stands in its slot to lift it.
          if (Math.hypot(slot.x - truck.x, slot.z - truck.z) < 1.4) continue;
          if (meets(body, around(slot, STACK_HALF.along, STACK_HALF.across)))
            inside.add(`worker ${i} in stack ${s}`);
        }
      });
    });
    expect([...inside]).toEqual([]);
    expect(closest).toBeGreaterThan(1);
  });
});

describe('a customer at the pumps (art entry D7)', () => {
  it('gets out, fills up, pays and drives off without a jump or a walk through the car', () => {
    const now = createPumpVisit();
    const last = createPumpVisit();
    let furthest = 0;
    let paid = false;
    samplePumpVisit(0, last);
    expect(last.driving).toBe(true);
    for (let t = 0; t <= PUMP_VISIT_SECONDS; t += 1 / 30) {
      samplePumpVisit(t, now);
      if (!now.driving && !last.driving) {
        furthest = Math.max(furthest, Math.hypot(now.x - last.x, now.z - last.z) * 30);
        // The car's side is a metre from its middle, and they are never inside it on foot.
        if (now.sitting === 0 && now.x > PUMP_STAND.x - 3.4 && now.x < PUMP_STAND.x + 0.7)
          expect(now.z - PUMP_STAND.z).toBeGreaterThan(1);
      }
      // The nozzle leaves its cradle only in a hand, and the flap is open while it is in the car.
      if (now.carried > 0 && now.carried < 1) expect(now.hand).toBeGreaterThan(0);
      if (now.carried === 1) expect(now.flap).toBe(true);
      paid ||= now.busy;
      Object.assign(last, now);
    }
    expect(furthest).toBeLessThan(2.2);
    expect(paid).toBe(true);
    expect(last).toMatchObject({ driving: true, carried: 0, flap: false });
  });
});
