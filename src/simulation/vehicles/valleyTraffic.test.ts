import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  createTruckController,
  stepTruckController,
} from '../../components/truckbay/truckController';
import type { TruckPhase } from '../../components/truckbay/useTruckPhysics';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { PUMPS_IN_Z, valleyRoutes } from '../../constants/valleyTrafficLayout';
import { walkingObstacleAt } from '../../utils/walkingObstacles';
import {
  advanceCommunityBusClock,
  sampleCommunityBus,
  STANDARD_HOURS_PER_REAL_SECOND,
} from '../communityLife';
import { LORRY_UP, readBigRoad } from './bigRoadOutlook';
import { createRoadPose, sampleRoad, whereRoad } from './roadPath';
import {
  busHoldsTruckArrival,
  busHoldsTruckDeparture,
  truckHoldsBusApproach,
  truckHoldsBusDeparture,
} from './southRoadTraffic';
import {
  CLEAR_ROAD,
  createValleyTraffic,
  createVehiclePose,
  stepValleyTraffic,
  valleyTrafficAt,
  vehiclePose,
  VEHICLE_SIZE,
  type TrafficBody,
  type ValleyVehicle,
  type VehiclePose,
} from './valleyTraffic';

const DT = 1 / 30;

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

const bodyOf = ({ size }: ValleyVehicle, pose: VehiclePose): TrafficBody => {
  const middle = (size.front - size.back) / 2;
  return {
    x: pose.x + Math.sin(pose.yaw) * middle,
    z: pose.z + Math.cos(pose.yaw) * middle,
    yaw: pose.yaw,
    halfLength: (size.front + size.back) / 2,
    halfWidth: size.half,
    speed: pose.speed,
  };
};

const busStopCamera = () => {
  const { position, target } = SITE_LAYOUT.cameras.busstop;
  const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.5, 400);
  camera.position.set(position[0], position[1], position[2]);
  camera.lookAt(target[0], target[1], target[2]);
  camera.updateMatrixWorld(true);
  const point = new THREE.Vector3();
  return (x: number, z: number) => {
    point.set(x, 0.8, z).project(camera);
    return Math.abs(point.x) < 1 && Math.abs(point.y) < 1 && point.z < 1;
  };
};

describe('the valley road (art entry D7)', () => {
  it('runs four hours with the real lorry and coach, and nobody meets anybody', () => {
    const traffic = createValleyTraffic(29);
    const poses = traffic.vehicles.map(createVehiclePose);
    const outlook = { ...CLEAR_ROAD };
    let truck = createTruckController('shipping', false);
    let bus = 6;
    let gap = 20;
    const met = new Set<string>();
    const out = new Set<string>();
    for (let k = 0; k < (4 * 120) / DT; k += 1) {
      const before = sampleCommunityBus(bus).road;
      if (!truck.active) gap -= DT;
      const was = truck.active;
      truck = stepTruckController(truck, {
        deltaSeconds: DT,
        arrivalReady: gap <= 0 && !busHoldsTruckArrival(before),
        safetyHold: was && truck.phase === 'preparing_to_leave' && busHoldsTruckDeparture(before),
        serviceComplete: true,
        speedMultiplier: 1,
      }).state;
      if (was && !truck.active) gap = 45;
      const phase = truck.active ? truck.phase : undefined;
      bus = advanceCommunityBusClock(
        bus,
        DT * STANDARD_HOURS_PER_REAL_SECOND,
        truckHoldsBusDeparture(phase),
        truckHoldsBusApproach(phase)
      );
      const coach = sampleCommunityBus(bus);
      if (k % 30 === 0)
        readBigRoad(
          {
            lorryPhase: phase,
            lorryZ: truck.z,
            lorryIn: Math.max(0, gap),
            coach: coach.road,
            coachZ: coach.z,
            hour: bus,
          },
          outlook
        );
      const big: TrafficBody[] = [];
      if (truck.active) {
        const { x, z, tractorYaw: cab, trailerYaw: box } = truck;
        big.push(
          {
            x: x + Math.sin(cab) * 2,
            z: z + Math.cos(cab) * 2,
            yaw: cab,
            halfWidth: 1.35,
            halfLength: 3,
            speed: 0,
          },
          {
            x: x - Math.sin(box) * 5.98,
            z: z - Math.cos(box) * 5.98,
            yaw: box,
            halfWidth: 1.3,
            halfLength: 5.78,
            speed: 0,
          }
        );
      }
      if (coach.visible)
        big.push({
          x: coach.x,
          z: coach.z,
          yaw: coach.rotation,
          halfWidth: 1.25,
          halfLength: 4.6,
          speed: 0,
        });
      stepValleyTraffic(traffic, DT, { outlook, bodies: big, walkers: [] });
      const small = traffic.vehicles
        .filter((v, i) => vehiclePose(traffic, v, poses[i]).visible)
        .map((v) => ({ id: v.id, body: bodyOf(v, poses[v.index]) }));
      small.forEach((a, i) => {
        out.add(a.id);
        if (big.some((b) => touch(a.body, b, 0.1))) met.add(`${a.id} and the lorry or coach`);
        for (const b of small.slice(i + 1))
          if (touch(a.body, b.body, 0.1)) met.add(`${a.id} and ${b.id}`);
      });
    }
    expect([...met]).toEqual([]);
    expect(out.size).toBe(traffic.vehicles.length);
  });

  /** The road with the lorry at the dock, waiting for a load or with it on board. */
  const lorryDocked = (lorryWaits: boolean) =>
    readBigRoad(
      {
        lorryPhase: 'docked',
        lorryWaits,
        lorryZ: 53,
        lorryIn: Infinity,
        coach: 'none',
        coachZ: 0,
        hour: 3,
      },
      { ...CLEAR_ROAD }
    );

  it('goes on while the lorry stands at the dock without its load', () => {
    const outlook = lorryDocked(true);
    // It may set off at any moment all the same.
    expect(outlook.upJunction).toBe(LORRY_UP.docked![0]);
    for (const hour of [10, 15, 20]) {
      const traffic = valleyTrafficAt(hour);
      let still = 0;
      let longest = 0;
      for (let t = 0; t < 240; t += DT) {
        stepValleyTraffic(traffic, DT, { outlook, bodies: [], walkers: [] });
        still = traffic.vehicles.some(({ v }) => v > 0.05) ? 0 : still + DT;
        longest = Math.max(longest, still);
      }
      expect(longest, `from ${hour}`).toBeLessThan(40);
    }
  });

  it('is clear of the lorry when its load comes ready just after a cyclist set off', () => {
    for (const later of [0, 4, 9]) {
      const traffic = valleyTrafficAt(10);
      const cyclist = traffic.vehicles.find(({ kind }) => kind === 'bicycle')!;
      const pose = createVehiclePose();
      let truck = createTruckController('shipping', true, 'docked');
      let since = -1;
      let left = false;
      for (let t = 0; t < 400 && !left; t += DT) {
        const ready = since >= later;
        truck = stepTruckController(truck, {
          deltaSeconds: DT,
          arrivalReady: false,
          safetyHold: false,
          serviceComplete: ready,
          speedMultiplier: 1,
        }).state;
        left = !truck.active;
        const outlook = lorryDocked(!ready);
        const up = LORRY_UP[truck.phase];
        if (up && truck.phase !== 'docked') [outlook.upJunction, outlook.upTunnel] = up;
        stepValleyTraffic(traffic, DT, { outlook, bodies: [], walkers: [] });
        const { x, z, visible } = vehiclePose(traffic, cyclist, pose);
        // Over the line and on its way up to the tunnel.
        const going = visible && z > 150 && x < 20 && cyclist.v > 1 && cyclist.s > 600;
        if (since >= 0 || going) since += since < 0 ? 1 : DT;
        for (const [yaw, middle, halfLength, halfWidth] of [
          [truck.tractorYaw, 2, 3, 1.35],
          [truck.trailerYaw, -5.98, 5.78, 1.3],
        ]) {
          const lorry = {
            x: truck.x + Math.sin(yaw) * middle,
            z: truck.z + Math.cos(yaw) * middle,
            yaw,
            halfLength,
            halfWidth,
            speed: 0,
          };
          if (visible) expect(touch(bodyOf(cyclist, pose), lorry, 0.5), `at ${t}`).toBe(false);
        }
      }
      expect(left, 'the lorry got away').toBe(true);
    }
  });

  it('shows four moving things in any seventy seconds at the bus stop', () => {
    const seen = busStopCamera();
    for (const hour of [7.5, 12, 17.25, 22]) {
      const traffic = valleyTrafficAt(hour);
      const poses = traffic.vehicles.map(createVehiclePose);
      const movers = new Set<string>();
      for (let t = 0; t < 70; t += DT) {
        stepValleyTraffic(traffic, DT, { outlook: CLEAR_ROAD, bodies: [], walkers: [] });
        traffic.vehicles.forEach((v, i) => {
          const pose = vehiclePose(traffic, v, poses[i]);
          if (pose.visible && v.v > 0.5 && seen(pose.x, pose.z)) movers.add(v.id);
        });
      }
      expect(movers.size, `at ${hour}`).toBeGreaterThanOrEqual(4);
    }
  });

  it('stops for somebody standing in the road, and goes on when they have gone', () => {
    const traffic = valleyTrafficAt(12);
    const pose = createVehiclePose();
    const free = { outlook: CLEAR_ROAD, bodies: [], walkers: [] };
    const cruising = () => traffic.vehicles.find((v) => v.route && v.v > 6 && v.s > 30);
    let car = cruising();
    for (let t = 0; !car && t < 60; t += DT) {
      stepValleyTraffic(traffic, DT, free);
      car = cruising();
    }
    if (!car) throw new Error('nobody drove for a minute');
    vehiclePose(traffic, car, pose);
    const { road } = valleyRoutesLeg(car);
    const spot = sampleRoad(road, car.s + 22, createRoadPose());
    const walkers = [{ x: spot.x, z: spot.z, vx: 0, vz: 0 }];
    let nearest = Infinity;
    for (let t = 0; t < 12; t += DT) {
      stepValleyTraffic(traffic, DT, { ...free, walkers });
      const { x, z, yaw } = vehiclePose(traffic, car, pose);
      const nose = car.size.front;
      nearest = Math.min(
        nearest,
        Math.hypot(spot.x - x - Math.sin(yaw) * nose, spot.z - z - Math.cos(yaw) * nose)
      );
    }
    expect(car.v).toBeLessThan(0.05);
    expect(nearest).toBeGreaterThan(0.8);
    const stood = car.s;
    stepValleyTraffic(traffic, 5, free);
    expect(car.s).toBeGreaterThan(stood + 5);
  });

  it('stops for somebody beside the middle of its lane where the road runs east to west', () => {
    const { road } = valleyRoutes().pumps.legs[0];
    const s = whereRoad(road, (x) => x < -20);
    for (const aside of [-0.8, 0.5, 0.8]) {
      const traffic = createValleyTraffic(29);
      const pickup = traffic.vehicles.find(({ kind }) => kind === 'pickup')!;
      for (const v of traffic.vehicles) v.away = Infinity;
      Object.assign(pickup, { route: 'pumps', leg: 0, s, v: 7 });
      const walkers = [{ x: -40, z: PUMPS_IN_Z + aside, vx: 0, vz: 0 }];
      stepValleyTraffic(traffic, 15, { outlook: CLEAR_ROAD, bodies: [], walkers });
      const { x } = vehiclePose(traffic, pickup, createVehiclePose());
      expect(pickup.v, `${aside} m aside`).toBeLessThan(0.05);
      expect(x - pickup.size.front, `${aside} m aside`).toBeGreaterThan(-39);
      expect(x).toBeLessThan(-30);
    }
  });

  it('keeps every route off everything a walker cannot walk through', () => {
    const { station, pumps, tractorOut, tractorHome, bicycle } = valleyRoutes();
    const pose = createRoadPose();
    const hits = new Set<string>();
    for (const [route, size] of [
      [station[0], VEHICLE_SIZE.pickup],
      [station[1], VEHICLE_SIZE.pickup],
      [pumps, VEHICLE_SIZE.pickup],
      [tractorOut, VEHICLE_SIZE.tractor],
      [tractorHome, VEHICLE_SIZE.tractor],
      [bicycle, VEHICLE_SIZE.bicycle],
    ] as const)
      for (const { road, reverse } of route.legs)
        for (let s = 0; s <= road.length; s += 0.5) {
          sampleRoad(road, s, pose);
          const yaw = reverse ? pose.yaw + Math.PI : pose.yaw;
          for (const along of [-size.back, 0, size.front / 2, size.front])
            for (const over of [-size.half, size.half]) {
              const x = pose.x + Math.sin(yaw) * along + Math.cos(yaw) * over;
              const z = pose.z + Math.cos(yaw) * along - Math.sin(yaw) * over;
              const solid = walkingObstacleAt(x, z, 0.05);
              if (solid) hits.add(`${solid.id} at ${x.toFixed(1)}, ${z.toFixed(1)}`);
            }
        }
    expect([...hits]).toEqual([]);
  });

  /** The road outlook promises gaps from these; a faster lorry would break them. */
  it('never credits the lorry with more time to the junction than it takes', () => {
    let truck = createTruckController('shipping', false);
    const began = new Map<TruckPhase, number>();
    const took: Partial<Record<TruckPhase, number>> = {};
    for (let t = 0; t < 240; t += DT) {
      truck = stepTruckController(truck, {
        deltaSeconds: DT,
        arrivalReady: t < 1,
        safetyHold: false,
        serviceComplete: true,
        speedMultiplier: 1,
      }).state;
      if (!truck.active) continue;
      if (!began.has(truck.phase)) began.set(truck.phase, t);
      const leaving = began.has('docked') && Math.cos(truck.tractorYaw) > 0.9;
      // Its nose is five metres ahead of its fifth wheel; the junction starts at z 145.
      if (leaving && truck.z + 5 > 145) for (const [phase, at] of began) took[phase] ??= t - at;
    }
    for (const phase of ['docked', 'preparing_to_leave', 'pulling_out'] as const)
      expect(took[phase], phase).toBeGreaterThanOrEqual(LORRY_UP[phase]![0]);
  });
});

function valleyRoutesLeg(vehicle: ValleyVehicle) {
  const routes = valleyRoutes();
  const route = {
    'station-0': routes.station[0],
    'station-1': routes.station[1],
    'station-2': routes.station[2],
    pumps: routes.pumps,
    tractorOut: routes.tractorOut,
    tractorHome: routes.tractorHome,
    bicycle: routes.bicycle,
  }[vehicle.route!];
  return route.legs[vehicle.leg];
}
