/**
 * A forklift left in the front yard finds its way home by itself, with the
 * yard's trailer, cars and beds standing there (D7, D20) and beside the gate,
 * and past the bran hopper on the hall's east side (B24).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => window.history.replaceState({}, '', '/?terms=D7,D20,B24'));

import {
  createTruckController,
  getTruckControllerPose,
} from '../../components/truckbay/truckController';
import { valleyTrafficNow } from '../../components/yardLife/valleyTrafficNow';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { STACK_HALF, STACK_SLOTS } from '../../constants/yardLifeLayout';
import { sampleWalkingGroundHeight } from '../../utils/castleNavigation';
import { positionRegistry } from '../../utils/positionRegistry';
import { drivenLogisticsRoute } from '../logisticsRuntime';
import {
  createLaneReturnState,
  createManualForkliftState,
  stepLaneReturn,
  type LaneReturnState,
} from './forkliftManualDrive';
import {
  createManualWorldBlocked,
  dockPlatformDetour,
  manualStaticBlocked,
} from './forkliftManualWorld';
import { aimAcrossFrontYard } from './frontYardWay';

const SEGMENTS = 128;
const CORNER_Z = 56.4;
const { plan } = drivenLogisticsRoute('shipping', SITE_LAYOUT.routes.forklifts.shipping.points);
const TRUCK = ['shipping-truck-cab', 'shipping-truck-trailer'];

/** Seconds until it is back on its lane, or null when it had to be fetched. */
function secondsHome(x: number, z: number, heading: number): number | null {
  let vehicle = createManualForkliftState({ x, z, heading });
  let laneReturn: LaneReturnState = createLaneReturnState();
  for (let seconds = 0; seconds < 330; seconds += 1 / 20) {
    const step = stepLaneReturn(plan, vehicle, laneReturn, {
      loaded: false,
      deltaSeconds: 1 / 20,
      blocked: createManualWorldBlocked('forklift-1', {
        originGround: sampleWalkingGroundHeight(vehicle.x, vehicle.z, SEGMENTS),
        segments: SEGMENTS,
      }),
      halted: false,
      detour: dockPlatformDetour,
    });
    ({ vehicle, laneReturn } = step);
    if (step.rejoinDistance !== null) return step.towed ? null : seconds;
  }
  return null;
}

/** The mill's lorry backed up to the shipping dock: nothing passes east of it. */
function dockTheLorry(): void {
  const pose = getTruckControllerPose(createTruckController('shipping', true, 'docked'));
  const yaw = pose.rotation + pose.articulation;
  positionRegistry.register(
    TRUCK[0],
    pose.x,
    pose.z,
    Math.sin(pose.rotation),
    Math.cos(pose.rotation),
    true,
    0,
    'truck'
  );
  positionRegistry.register(
    TRUCK[1],
    pose.x - Math.sin(yaw) * 5.75,
    pose.z - Math.cos(yaw) * 5.75,
    Math.sin(yaw),
    Math.cos(yaw),
    true,
    0,
    'truck'
  );
}

describe('the way home across the front yard', () => {
  afterEach(() => TRUCK.forEach((id) => positionRegistry.unregister(id)));

  it('goes from point to point along ground a forklift can drive', () => {
    for (const side of [-1, 1]) {
      const corner = side * (SITE_LAYOUT.factory.bounds.maxX + 5.5);
      // From behind the dock, from the middle of the yard and from by the gate.
      for (const [startX, startZ] of [
        [side * 8, 64],
        [side * 24, 72],
        [side * 30, 76],
      ]) {
        const at = { x: startX, z: startZ };
        const aim = { x: 0, z: 0 };
        for (let leg = 0; leg < 5 && Math.hypot(at.x - corner, at.z - CORNER_Z) > 0.01; leg += 1) {
          aimAcrossFrontYard(at.x, at.z, corner, CORNER_Z, aim);
          const length = Math.hypot(aim.x - at.x, aim.z - at.z);
          for (let d = 0; d <= length; d += 0.25) {
            const x = at.x + ((aim.x - at.x) * d) / length;
            const z = at.z + ((aim.z - at.z) * d) / length;
            const ground = sampleWalkingGroundHeight(x, z, SEGMENTS);
            expect(
              manualStaticBlocked(x, z, 0.85, ground, SEGMENTS),
              `from (${startX}, ${startZ}) at (${x.toFixed(1)}, ${z.toFixed(1)})`
            ).toBe(false);
          }
          at.x = aim.x;
          at.z = aim.z;
        }
        expect(Math.hypot(at.x - corner, at.z - CORNER_Z)).toBeLessThan(0.01);
      }
    }
  });

  it('gets home from beside the trailer, and past it when a lorry stands in the way east', () => {
    expect(secondsHome(-27, 60, 0)).not.toBeNull();
    dockTheLorry();
    expect(secondsHome(-10, 66, Math.PI / 2)).not.toBeNull();
  }, 60_000);

  it('gets home from between the stacks of empty pallets', () => {
    valleyTrafficNow.yard = Object.values(STACK_SLOTS).map(({ x, z }) => ({
      x,
      z,
      yaw: Math.PI / 2,
      halfLength: STACK_HALF.along,
      halfWidth: STACK_HALF.across,
      present: true,
      speed: 0,
    }));
    try {
      for (const [x, z, heading] of [
        [-36, 58, 0],
        [-34, 61.5, -Math.PI / 2],
        [-37, 52.5, 0],
        [-30.5, 52, 0],
      ])
        expect(secondsHome(x, z, heading), `from ${x}, ${z}`).not.toBeNull();
    } finally {
      valleyTrafficNow.yard = [];
    }
  }, 60_000);

  it('gets home from beside the gate, round the telemetry hub', () => {
    expect(secondsHome(33, 74, 0)).not.toBeNull();
  }, 60_000);

  it('gets home down the east side, past the legs of the bran hopper', () => {
    for (const [x, z, heading] of [
      [43.4, 50, Math.PI],
      [42.4, 38, Math.PI / 2],
      [47.5, 41, 0],
    ])
      expect(secondsHome(x, z, heading), `from ${x}, ${z}`).not.toBeNull();
  }, 60_000);
});
