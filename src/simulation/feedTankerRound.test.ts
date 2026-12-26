/**
 * The feed tanker (art entry D19): it meets nobody, it counts every kilo the
 * plant made and no other, its driver stands clear while it loads, and it has
 * room to drive where it drives.
 */
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => window.history.replaceState({}, '', '/?terms=D7,D8,D19,D20'));

import { LORRY } from '../components/truckbay/millLorryBody';
import { createTruckController, stepTruckController } from '../components/truckbay/truckController';
import {
  createWashRound,
  lorryAtRest,
  WASH_FIRST_SECONDS,
  washRound,
} from '../components/truckbay/truckWashMotion';
import { feedBin, SLEEVE } from '../components/yardLife/feedBinShape';
import { feedTankerShapes, FILL_LID } from '../components/yardLife/feedTankerShape';
import {
  FEED_BAY,
  FEED_BIN,
  FEED_BIN_SOLIDS,
  FEED_TANKER,
  feedTankerRoads,
} from '../constants/feedTankerLayout';
import { TRUCK_WASH } from '../constants/truckWashLayout';
import { walkingObstacleAt } from '../utils/walkingObstacles';
import {
  advanceCommunityBusClock,
  sampleCommunityBus,
  STANDARD_HOURS_PER_REAL_SECOND,
} from './communityLife';
import {
  createFeedDriver,
  createFeedPose,
  FEED_LOAD_KG,
  feedPose,
  feedRoad,
  feedRoundAt,
  holdsWash,
  inBin,
  legOf,
  OPEN_ROAD,
  sampleFeedDriver,
  sleeveDown,
  stepFeedRound,
  tellOutlook,
  type FeedRound,
} from './feedTankerRound';
import { readBigRoad } from './vehicles/bigRoadOutlook';
import { frontYardLineClear } from './vehicles/frontYardWay';
import { createRoadPose, sampleRoad } from './vehicles/roadPath';
import {
  busHoldsTruckArrival,
  busHoldsTruckDeparture,
  truckHoldsBusApproach,
  truckHoldsBusDeparture,
} from './vehicles/southRoadTraffic';
import {
  createValleyTraffic,
  createVehiclePose,
  stepValleyTraffic,
  vehiclePose,
  type TrafficBody,
} from './vehicles/valleyTraffic';

const DT = 1 / 30;
const MIDDLE = (FEED_TANKER.front - FEED_TANKER.back) / 2;
const LONG = (FEED_TANKER.front + FEED_TANKER.back) / 2;
const box = (
  x: number,
  z: number,
  yaw: number,
  middle: number,
  halfLength: number,
  halfWidth: number,
  speed = 0
): TrafficBody => ({
  x: x + Math.sin(yaw) * middle,
  z: z + Math.cos(yaw) * middle,
  yaw,
  halfLength,
  halfWidth,
  speed,
});
/** Whether two bodies on the ground are within `gap` of each other. */
function touch(a: TrafficBody, b: TrafficBody, gap: number): boolean {
  const reach = (q: TrafficBody, x: number, z: number) =>
    q.halfLength * Math.abs(Math.sin(q.yaw) * x + Math.cos(q.yaw) * z) +
    q.halfWidth * Math.abs(Math.cos(q.yaw) * x - Math.sin(q.yaw) * z);
  return [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2].every((yaw) => {
    const x = Math.sin(yaw);
    const z = Math.cos(yaw);
    return Math.abs((b.x - a.x) * x + (b.z - a.z) * z) < reach(a, x, z) + reach(b, x, z) + gap;
  });
}
const onBoard = ({ stage, board }: FeedRound) =>
  stage === 'away' || stage === 'called' ? 0 : board;

describe('the feed tanker', () => {
  it('meets no lorry, coach or car all day, nor the one in the truck wash, and every kilo is somewhere', () => {
    const cadence = [20, 14, 26, 17];
    const traffic = createValleyTraffic(29);
    const cars = traffic.vehicles.map(createVehiclePose);
    const round = feedRoundAt(0);
    const pose = createFeedPose();
    const outlook = { down: Infinity, upJunction: Infinity, upTunnel: Infinity };
    const road = { in: false, out: false };
    let truck = createTruckController('shipping', false);
    let bus = 6;
    let gap = 30;
    let lorries = 0;
    let age = 0;
    let made = 0;
    let filled = 0;
    let last: string | undefined;
    // The mill's own lorry as `MillTruckWash` drives it, at a moment of its round
    // that brings both to the lane together unless each waits for the other.
    const wash = createWashRound();
    let washed = WASH_FIRST_SECONDS + 100;
    let rate = 1;
    const met: string[] = [];
    for (let k = 0; k < (24 * 120) / DT; k += 1) {
      made += 15 * DT;
      let coach = sampleCommunityBus(bus);
      if (!truck.active) gap -= DT;
      const { state } = stepTruckController(truck, {
        deltaSeconds: DT,
        arrivalReady: gap <= 0 && !busHoldsTruckArrival(coach.road),
        safetyHold: truck.phase === 'preparing_to_leave' && busHoldsTruckDeparture(coach.road),
        serviceComplete: true,
        speedMultiplier: 1,
      });
      if (truck.active && !state.active) gap = cadence[lorries++ % 4] * 2;
      truck = state;
      const phase = truck.active ? truck.phase : undefined;
      bus = advanceCommunityBusClock(
        bus,
        DT * STANDARD_HOURS_PER_REAL_SECOND,
        truckHoldsBusDeparture(phase),
        truckHoldsBusApproach(phase)
      );
      coach = sampleCommunityBus(bus);
      age = phase === last ? age + DT : 0;
      last = phase;
      const lorryIn = Math.max(0, gap);
      if (k % 7 === 0) {
        const now = { lorryPhase: phase, lorryZ: truck.z, lorryIn, coach: coach.road, hour: bus };
        readBigRoad({ ...now, coachZ: coach.z }, outlook);
        tellOutlook(round, outlook);
        const washBusy = !lorryAtRest(wash);
        feedRoad({ ...now, lorryAge: age, lorrySeen: true, washBusy }, road);
      }
      const big: TrafficBody[] = [];
      if (truck.active)
        big.push(
          box(truck.x, truck.z, truck.tractorYaw, 2, 3, 1.35),
          box(truck.x, truck.z, truck.trailerYaw, -5.98, 5.78, 1.3)
        );
      if (coach.visible) big.push(box(coach.x, coach.z, coach.rotation, 0, 4.6, 1.25));
      feedPose(round, pose);
      const me = box(pose.x, pose.z, pose.yaw, MIDDLE, LONG, FEED_TANKER.half, pose.speed);
      const free = wash.driving === 0 || !holdsWash(round);
      rate += ((free ? 1 : 0) - rate) * (1 - Math.exp(-5 * DT));
      if (!free && rate < 0.02) rate = 0;
      washed += rate * DT;
      const { x: laneX, z: laneZ } = TRUCK_WASH;
      const lane = laneZ + washRound(washed, wash).lorryZ;
      const mill = box(laneX, lane, 0, 0, LORRY.halfLength, LORRY.halfWidth);
      const small = traffic.vehicles.flatMap((vehicle, i) => {
        const at = vehiclePose(traffic, vehicle, cars[i]);
        const { front, back, half } = vehicle.size;
        return at.visible
          ? [box(at.x, at.z, at.yaw, (front - back) / 2, (front + back) / 2, half, at.speed)]
          : [];
      });
      if (pose.visible)
        for (const [who, others] of [
          ['big', big],
          ['mill lorry', [mill]],
          ['car', small],
        ] as const)
          if (others.some((other) => touch(me, other, 0.1))) met.push(`${who} ${round.stage}`);
      stepValleyTraffic(traffic, DT, {
        outlook,
        bodies: pose.visible ? [...big, me] : big,
        walkers: [],
      });
      const was = round.stage;
      stepFeedRound(round, DT, { made, road, bodies: [...big, mill, ...small], walkers: [] });
      if (was === 'fill' && round.stage === 'leave') filled += 1;
      expect(
        Math.abs(made - round.trips * FEED_LOAD_KG - onBoard(round) - inBin(round))
      ).toBeLessThan(1e-3);
    }
    expect(met).toEqual([]);
    expect(filled).toBeGreaterThanOrEqual(3);
  }, 60_000);

  it('pulls out before a docked lorry only where that cannot catch it up, however soon it is loaded', () => {
    const gone: number[] = [];
    for (let stood = 0; stood < 24; stood += 0.5) {
      let truck = createTruckController('shipping', true);
      const drive = (serviceComplete: boolean) => {
        truck = stepTruckController(truck, {
          deltaSeconds: DT,
          arrivalReady: false,
          safetyHold: false,
          serviceComplete,
          speedMultiplier: 1,
        }).state;
      };
      while (truck.phase !== 'docked') drive(false);
      for (let t = 0; t < stood; t += DT) drive(false);
      const now = { lorryPhase: truck.phase, lorryAge: stood, lorrySeen: true, lorryZ: truck.z };
      const road = feedRoad(
        { ...now, lorryIn: 0, coach: 'none', hour: 12.2, washBusy: false },
        { in: false, out: false }
      );
      if (!road.out) continue;
      gone.push(stood);
      const round = Object.assign(feedRoundAt(0), { stage: 'ready', board: FEED_LOAD_KG });
      const pose = createFeedPose();
      for (let t = 0; t < 90 && round.stage !== 'away' && truck.active; t += DT) {
        drive(true);
        const lorry = [
          box(truck.x, truck.z, truck.tractorYaw, 2, 3, 1.35),
          box(truck.x, truck.z, truck.trailerYaw, -5.98, 5.78, 1.3),
        ];
        stepFeedRound(round, DT, { made: 0, road, bodies: lorry, walkers: [] });
        feedPose(round, pose);
        const me = box(pose.x, pose.z, pose.yaw, MIDDLE, LONG, FEED_TANKER.half, pose.speed);
        if (pose.visible) expect(lorry.some((part) => touch(me, part, 1))).toBe(false);
      }
    }
    expect(gone.length).toBeGreaterThan(0);
  });

  it('takes nothing while the mills stand, and starts from the ledger of the day it is given', () => {
    const round = feedRoundAt(9500);
    expect([round.trips, round.board]).toEqual([2, 1500]);
    const world = { made: 9500, road: OPEN_ROAD, bodies: [], walkers: [] };
    stepFeedRound(round, 120, world);
    expect([round.stage, round.board, round.pouring]).toEqual(['fill', 1500, false]);
    stepFeedRound(round, 60, { ...world, made: 9900 });
    expect(round.board).toBeCloseTo(1900, 6);
    // An earlier save.
    stepFeedRound(round, 1, { ...world, made: 300 });
    expect([round.trips, round.board]).toEqual([0, 300]);
  });

  it('has its driver on the ground and well clear from before the sleeve is down', () => {
    const round = Object.assign(feedRoundAt(0), { stage: 'back', s: 0, board: 0 });
    const driver = createFeedDriver();
    const seen = new Set<string>();
    let made = 0;
    for (let k = 0; k < 280 / DT && round.stage !== 'out'; k += 1) {
      made += 25 * DT;
      stepFeedRound(round, DT, { made, road: OPEN_ROAD, bodies: [], walkers: [] });
      sampleFeedDriver(round, driver);
      seen.add(round.stage);
      // Never moves with anybody out of the cab, the door open or the sleeve on it.
      if (legOf(round.stage)) {
        expect([driver.driving, driver.door, sleeveDown(round)]).toEqual([true, 0, 0]);
        continue;
      }
      if (sleeveDown(round) < 0.05) continue;
      expect(driver.driving).toBe(false);
      expect(driver.x - (FEED_BAY.x + FEED_TANKER.half)).toBeGreaterThan(2.5);
    }
    expect([...seen]).toEqual(['back', 'arrive', 'fill', 'leave', 'ready', 'out']);
  });

  it('stops for somebody standing in its way', () => {
    const round = Object.assign(feedRoundAt(0), { stage: 'in', v: 8 });
    const walkers = [{ x: 22.5, z: 120, vx: 0, vz: 0 }];
    stepFeedRound(round, 90, { made: 0, road: OPEN_ROAD, bodies: [], walkers });
    const { z } = feedPose(round, createFeedPose());
    expect(round.v).toBe(0);
    expect(z - FEED_TANKER.front).toBeGreaterThan(121);
    expect(z - FEED_TANKER.front).toBeLessThan(126);
  });

  it('stops for whoever stands beside its line, whichever way the road runs', () => {
    for (const [x, z, halfLength, halfWidth] of [
      [23.5, 120, 0.3, 0.35],
      [-5, 77, 0.3, 0.35],
      // A forklift across its way in, whose end is all that is in it.
      [-5, 78.4, 1.6, 1.6],
    ]) {
      const other = box(x, z, 0, 0, halfLength, halfWidth);
      const onFoot = halfLength < 1;
      const round = Object.assign(feedRoundAt(0), { stage: 'in', v: 8 });
      stepFeedRound(round, 90, {
        made: 0,
        road: OPEN_ROAD,
        bodies: onFoot ? [] : [other],
        walkers: onFoot ? [{ x, z, vx: 0, vz: 0 }] : [],
      });
      const pose = feedPose(round, createFeedPose());
      const me = box(pose.x, pose.z, pose.yaw, MIDDLE, LONG, FEED_TANKER.half);
      expect([round.stage, round.v], `at ${x}, ${z}`).toEqual(['in', 0]);
      expect(touch(me, other, 0.5), `at ${x}, ${z}`).toBe(false);
      expect(touch(me, other, 6), `at ${x}, ${z}`).toBe(true);
    }
  });

  it('drives where there is room, and the bin stands in nobody else’s way', () => {
    const at = createRoadPose();
    const hits = new Set<string>();
    for (const [name, road] of Object.entries(feedTankerRoads()))
      for (let s = 0; s <= road.length; s += 0.25) {
        sampleRoad(road, s, at);
        const yaw = name === 'back' ? at.yaw + Math.PI : at.yaw;
        for (let a = -FEED_TANKER.back; a <= FEED_TANKER.front; a += 0.6)
          for (const o of [-FEED_TANKER.half, 0, FEED_TANKER.half]) {
            const x = at.x + Math.sin(yaw) * a + Math.cos(yaw) * o;
            const z = at.z + Math.cos(yaw) * a - Math.sin(yaw) * o;
            const hit = walkingObstacleAt(x, z, 0.3);
            if (hit) hits.add(`${name} ${hit.id}`);
          }
      }
    expect([...hits]).toEqual([]);
    for (const { minX, maxX, minZ, maxZ } of FEED_BIN_SOLIDS)
      expect(walkingObstacleAt((minX + maxX) / 2, (minZ + maxZ) / 2, 0.1)).not.toBeNull();
    // A forklift left in the yard still gets home by the west, behind the crew's cars.
    expect(frontYardLineClear(-45.5, 76.6, -27.4, 76.6)).toBe(true);
    expect(frontYardLineClear(-27.4, 76.6, -8, 72)).toBe(true);
  });

  it('is drawn the size it drives, and passes under the bin', () => {
    const shapes = feedTankerShapes();
    const limits = (key: 'body' | 'bright' | 'bodyFar') => {
      shapes[key].computeBoundingBox();
      return shapes[key].boundingBox!;
    };
    for (const key of ['body', 'bright', 'bodyFar'] as const) {
      const { min, max } = limits(key);
      expect(max.z).toBeLessThanOrEqual(FEED_TANKER.front + 0.01);
      expect(min.z).toBeGreaterThanOrEqual(-FEED_TANKER.back - 0.01);
      // Its mirrors, the widest of it, pass between the legs.
      expect(max.x).toBeLessThan(FEED_BIN.postX - 0.24 - 0.4);
    }
    expect(limits('bright').max.y).toBeLessThan(SLEEVE.up - 0.4);
    expect(SLEEVE.down).toBeGreaterThanOrEqual(FILL_LID.y);
    expect(SLEEVE.down - FILL_LID.y).toBeLessThan(0.05);
    const bin = feedBin();
    // No part of the bin hangs into the space the tanker drives through.
    const { position } = bin.attributes;
    for (let i = 0; i < position.count; i += 1)
      if (Math.abs(position.getX(i)) < 1.6 && position.getZ(i) > -4)
        expect(position.getY(i)).toBeGreaterThan(4);
  });
});
