import { describe, expect, it } from 'vitest';
import { createRoundedForkliftRoute } from '../../simulation/forkliftRoute';
import { currentLogisticsLayout, planningRouteActions } from '../../simulation/layoutPlanning';
import { quietRoomSolids } from '../../constants/quietRoomLayout';
import {
  COMMUNITY_ROSTER,
  createCommunityPose,
  sampleCommunityPerson,
} from '../../simulation/communityLife';
import { STANDARD_GAME_SPEED } from '../../simulation/pace';
import {
  FACILITY_CEILING,
  FACILITY_FITTINGS,
  facilityWalkingSolids,
} from '../facilities/facilityLayout';
import {
  createTruckController,
  stepTruckController,
  truckWorldFrame,
} from '../truckbay/truckController';
import {
  clearReach,
  inTunnel,
  rideSolids,
  shareInside,
  VEILS,
  type CameraSolid,
} from './cameraSolids';
import { createChase } from './rideChase';
import { RIDE_SPECS } from './rideSubjects';
import { ROOM_PANES } from './roomSolids';

const inside = (eye: readonly number[], s: CameraSolid) =>
  eye[0] > s.minX &&
  eye[0] < s.maxX &&
  eye[1] > s.minY &&
  eye[1] < s.maxY &&
  eye[2] > s.minZ &&
  eye[2] < s.maxZ;

describe('the camera behind a moving thing (H3)', () => {
  it.each(['shipping', 'receiving'] as const)(
    'follows the %s truck from the gate to the dock and away without a wall between',
    (dock) => {
      const solids = rideSolids();
      const chase = createChase(RIDE_SPECS.truck, solids, () => 0);
      let truck = createTruckController(dock, true);
      const at = { x: 0, z: 0, tractorYaw: 0, trailerYaw: 0 };
      const phases = new Set<string>();
      const delta = 1 / 30;
      let bearing: number | null = null;
      for (let t = 0; t < 400 && truck.active; t += delta) {
        truck = stepTruckController(truck, {
          deltaSeconds: delta,
          arrivalReady: false,
          safetyHold: false,
          serviceComplete: true,
          speedMultiplier: 1,
        }).state;
        phases.add(truck.phase);
        truckWorldFrame(truck, at);
        // It comes out of one tunnel and goes away into it again.
        if (inTunnel(at.x, at.z)) continue;
        const { eye, look } = chase.step(delta, at.x, 0, at.z, at.tractorYaw);
        expect(solids.find((s) => inside(eye, s))).toBeUndefined();
        expect(clearReach(look, eye, solids, 0)).toBe(1);
        const next = Math.atan2(eye[0] - look[0], eye[2] - look[2]);
        // It swings round, and never whips: 45 degrees a second at the most.
        if (bearing !== null) expect(Math.abs(Math.sin(next - bearing))).toBeLessThan(0.8 * delta);
        bearing = next;
        // One joined while it stands at the dock is seen from outside the canopy.
        if (truck.phase === 'docked') {
          const joined = createChase(RIDE_SPECS.truck, solids, () => 0);
          const from = joined.step(delta, at.x, 0, at.z, at.tractorYaw);
          for (const veil of VEILS)
            expect(shareInside(from.look, from.eye, veil)).toBeLessThan(0.15);
        }
      }
      expect(phases).toContain('docked');
      expect(phases).toContain('leaving');
      expect(truck.active).toBe(false);
    }
  );

  it.each(['shipping', 'receiving'] as const)(
    'finds a place round the %s forklift that is never up against it',
    (dock) => {
      const solids = rideSolids();
      const chase = createChase(RIDE_SPECS.forklift, solids, () => 0);
      const { path } = createRoundedForkliftRoute(
        currentLogisticsLayout().routes[dock],
        planningRouteActions(dock)
      );
      let [x, , z] = path[0];
      const delta = 1 / 30;
      for (const [toX, , toZ] of [...path, ...path]) {
        while (Math.hypot(toX - x, toZ - z) > 0.12) {
          const facing = Math.atan2(toX - x, toZ - z);
          x += Math.sin(facing) * 3 * delta;
          z += Math.cos(facing) * 3 * delta;
          const { eye, look } = chase.step(delta, x, 0, z, facing);
          expect(solids.find((s) => inside(eye, s))).toBeUndefined();
          expect(Math.hypot(eye[0] - look[0], eye[1] - look[1], eye[2] - look[2])).toBeGreaterThan(
            3
          );
        }
      }
    }
  );

  // The rooms as somebody walking meets them, and not as the camera's own list has them.
  const low = new Set(FACILITY_FITTINGS.map(({ id }) => `facility-${id}`));
  const roomWalls: CameraSolid[] = [
    ...facilityWalkingSolids().filter(({ id }) => !low.has(id) && !id.endsWith('-leaf')),
    ...quietRoomSolids().filter(({ id }) => !id.includes('south')),
  ].map((s) => ({ ...s, minY: 0, maxY: 2.5 }));
  const poseOf = (id: string, hour: number) => {
    const person = COMMUNITY_ROSTER.find((r) => r.id === id)!;
    const pose = createCommunityPose();
    sampleCommunityPerson(person, hour, pose);
    return pose;
  };

  it.each([
    ['mill-quality-bench', 13, [-15.3, -31]],
    ['mill-packing-quiet', 10.2, [-27, 10.25]],
  ] as const)('sees %s sit in their own room, with no wall or roof between', (id, hour, seat) => {
    const { position, rotation } = poseOf(id, hour);
    expect(Math.hypot(position[0] - seat[0], position[2] - seat[1])).toBeLessThan(0.7);
    const chase = createChase(RIDE_SPECS.person, [...rideSolids(), ...ROOM_PANES], () => 0);
    // It keeps its place for as long as they sit: a swing across the room passes close by them.
    for (let t = 0; t < 60; t += 0.1) {
      const { eye, look } = chase.step(0.1, position[0], position[1], position[2], rotation);
      expect(clearReach(look, eye, roomWalls, 0), `${eye}`).toBe(1);
      expect(eye[1]).toBeLessThan(FACILITY_CEILING);
      expect(Math.hypot(eye[0] - look[0], eye[2] - look[2])).toBeGreaterThan(3);
    }
  });

  it('goes with her into the staff room and out, and is not left up against her at the door', () => {
    const chase = createChase(RIDE_SPECS.person, [...rideSolids(), ...ROOM_PANES], () => 0);
    const delta = 0.05;
    let close = 0;
    let longest = 0;
    let inside = false;
    for (let hour = 12.45; hour < 13.55; hour += (delta * STANDARD_GAME_SPEED) / 3600) {
      const { position, rotation } = poseOf('mill-quality-bench', hour);
      inside ||= position[2] < -30;
      const { eye, look } = chase.step(delta, position[0], position[1], position[2], rotation);
      expect(clearReach(look, eye, roomWalls, 0), `at ${hour}`).toBe(1);
      const away = Math.hypot(eye[0] - look[0], eye[1] - look[1], eye[2] - look[2]);
      close = away < 0.9 ? close + delta : 0;
      longest = Math.max(longest, close);
    }
    expect(inside).toBe(true);
    expect(longest).toBeLessThan(0.5);
  });

  it('is not swung about by a forklift that backs off its pallet', () => {
    const chase = createChase(RIDE_SPECS.forklift, [], () => 0, undefined, false);
    let z = 0;
    const drive = (speed: number, seconds: number) => {
      for (let t = 0; t < seconds; t += 1 / 60) {
        z += speed / 60;
        chase.step(1 / 60, 0, 0, z, 0);
      }
      const { eye, look } = chase.frame;
      return (Math.atan2(eye[0] - look[0], eye[2] - look[2]) * 180) / Math.PI;
    };
    const before = drive(1.5, 6);
    expect(Math.abs(drive(-0.6, 2.6) - before)).toBeLessThan(2);
  });

  it('moves in when a wall comes between, and stays above rising ground', () => {
    const wall: CameraSolid = { minX: -20, maxX: 20, minY: 0, maxY: 9, minZ: -2.6, maxZ: -2 };
    const boxedIn = [
      wall,
      { ...wall, minZ: 2, maxZ: 2.6 },
      { minX: -2.6, maxX: -2, minY: 0, maxY: 9, minZ: -20, maxZ: 20 },
      { minX: 2, maxX: 2.6, minY: 0, maxY: 9, minZ: -20, maxZ: 20 },
    ];
    const near = createChase(RIDE_SPECS.person, boxedIn, () => 0).step(1 / 60, 0, 0, 0, 0);
    expect(boxedIn.some((s) => inside(near.eye, s))).toBe(false);
    expect(Math.hypot(near.eye[0], near.eye[2])).toBeLessThan(2);
    const bank = createChase(RIDE_SPECS.cyclist, [], () => 6).step(1 / 60, 0, 3, 0, 0);
    expect(bank.eye[1]).toBeGreaterThanOrEqual(7);
  });
});
