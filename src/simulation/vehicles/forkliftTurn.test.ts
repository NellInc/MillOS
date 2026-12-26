import { describe, expect, it } from 'vitest';
import { useLogisticsLayoutStore } from '../../stores/logisticsLayoutStore';
import { drivenLogisticsRoute } from '../logisticsRuntime';
import {
  createInitialForkliftMotion,
  forkliftRouteHeading,
  stepForkliftMotion,
} from './forkliftController';
import { manualStaticBlocked } from './forkliftManualWorld';
import {
  createForkliftSway,
  forkliftDipLimit,
  forkliftForkRise,
  forkliftLiftRoom,
  stepForkliftSway,
} from './forkliftSway';
import {
  chooseForkliftTurn,
  createForkliftPivot,
  createForkliftTurnPose,
  drawForkliftDeparture,
  drawForkliftPivot,
  drawForkliftWork,
  FORKLIFT_FRONT_AXLE,
  planForkliftTurn,
  sampleForkliftHandling,
  sampleForkliftTurn,
  type ForkliftTurnPlan,
  type ForkliftTurnState,
} from './forkliftTurn';
import { FORKLIFT_REVERSE_METRES, isSpurMarker, markerArrivalHeading } from './forkliftWork';
import { sampleArcLengthPath, shortestVehicleAngle } from './vehicleKinematics';

const STEP = 1 / 60;
const markers = (['shipping', 'receiving'] as const).flatMap((dock) => {
  const { plan } = drivenLogisticsRoute(
    dock,
    useLogisticsLayoutStore.getState().layout.routes[dock]
  );
  return plan.markers
    .filter(({ action }) => action.type !== 'none')
    .map((marker) => {
      const heading = markerArrivalHeading(plan, marker.distance);
      const spur = isSpurMarker(plan, marker.distance);
      const resume = spur ? marker.distance + FORKLIFT_REVERSE_METRES : marker.distance;
      const at = sampleArcLengthPath(plan.path, marker.distance);
      return {
        name: `${dock} ${marker.action.type}`,
        plan,
        action: marker.action.type as 'pickup' | 'dropoff',
        duration: marker.action.duration,
        resume,
        spur,
        x: at.x,
        z: at.z,
        heading,
        turn: shortestVehicleAngle(heading, forkliftRouteHeading(plan, resume)),
      };
    });
});
const blocked = (x: number, z: number) => manualStaticBlocked(x, z, 0.03, 0, 64);
const planned = (marker: (typeof markers)[number]): ForkliftTurnPlan =>
  chooseForkliftTurn(marker, marker, blocked)!;

describe('the drawn departure from a pick or a drop (art D3)', () => {
  it('takes at least five seconds over a loaded half turn, easing in and out', () => {
    const loaded = markers.filter(({ action, turn }) => action === 'pickup' && Math.abs(turn) > 3);
    expect(loaded).toHaveLength(2);
    for (const marker of loaded) {
      const plan = planned(marker);
      expect(plan.turnEnd - plan.turnStart).toBeGreaterThanOrEqual(5);
      const pose = createForkliftTurnPose();
      let peak = 0;
      for (let t = 0; t < plan.turnEnd + 1; t += STEP)
        peak = Math.max(peak, Math.abs(sampleForkliftTurn(plan, t, pose).yawRate));
      // Under a real truck's laden turn, and nowhere near the old 1.2 rad/s.
      expect(peak).toBeLessThan(0.9);
      sampleForkliftTurn(plan, plan.turnStart + 0.15, pose);
      expect(Math.abs(pose.yawRate)).toBeLessThan(peak * 0.1);
      sampleForkliftTurn(plan, plan.turnEnd - 0.15, pose);
      expect(Math.abs(pose.yawRate)).toBeLessThan(peak * 0.1);
      expect(Math.abs(pose.yaw)).toBeCloseTo(Math.PI, 1);
    }
  });

  it.each(markers)('keeps the front wheels on their own line: $name', (marker) => {
    const plan = planned(marker);
    const pose = createForkliftTurnPose();
    const axle = (t: number) => {
      sampleForkliftTurn(plan, t, pose);
      return {
        along: pose.along + FORKLIFT_FRONT_AXLE * Math.cos(pose.yaw),
        side: pose.side + FORKLIFT_FRONT_AXLE * Math.sin(pose.yaw),
        yaw: pose.yaw,
      };
    };
    let last = axle(0);
    let held = 0;
    for (let t = STEP; t < plan.turnEnd; t += STEP) {
      const now = axle(t);
      const along = now.along - last.along;
      const side = now.side - last.side;
      const yaw = (now.yaw + last.yaw) / 2;
      // Across its own heading the axle never moves: tyres roll, they do not skate.
      expect(Math.abs(side * Math.cos(yaw) - along * Math.sin(yaw))).toBeLessThan(5e-4);
      if (t > plan.reverseEnd) held = Math.max(held, Math.hypot(along, side));
      last = now;
    }
    // Backed out, it stands still while the rest swings round it.
    expect(held).toBeLessThan(1e-6);
    expect(plan.turnEnd - plan.reverseEnd).toBeGreaterThan(marker.action === 'pickup' ? 3.4 : 1.4);
    sampleForkliftTurn(plan, plan.turnEnd, pose);
    expect(pose.along).toBeCloseTo(-FORKLIFT_REVERSE_METRES, 2);
    expect(Math.abs(pose.side)).toBeLessThan(0.7);
  });

  it.each(markers)('swings clear of the walls and the dock: $name', (marker) => {
    const plan = planned(marker);
    const pose = createForkliftTurnPose();
    const sin = Math.sin(marker.heading);
    const cos = Math.cos(marker.heading);
    for (let t = plan.turnStart; t < plan.turnEnd; t += 0.05) {
      sampleForkliftTurn(plan, t, pose);
      for (const x of [-0.45, 0.45])
        for (const z of [-1.22, -0.4, 0.5]) {
          const along = pose.along + z * Math.cos(pose.yaw) - x * Math.sin(pose.yaw);
          const side = pose.side + z * Math.sin(pose.yaw) + x * Math.cos(pose.yaw);
          expect(
            blocked(marker.x + sin * along + cos * side, marker.z + cos * along - sin * side)
          ).toBe(false);
        }
    }
  });

  it.each(markers)('comes back onto the plant’s forklift without a jump: $name', (marker) => {
    const plan = planned(marker);
    const rest = marker.spur ? -FORKLIFT_REVERSE_METRES : 0;
    const state: ForkliftTurnState = {
      plan,
      clock: 0,
      x: marker.x,
      z: marker.z,
      heading: marker.heading,
      rest,
      departed: Number.NaN,
    };
    const pose = createForkliftTurnPose();
    const drawn = { x: 0, z: 0, heading: 0 };
    drawForkliftWork(state, pose, drawn);
    let last = { ...drawn };
    const start = sampleArcLengthPath(marker.plan.path, marker.resume);
    let motion = {
      ...createInitialForkliftMotion(marker.plan, [start.x, 0, start.z]),
      routeDistance: marker.resume,
      x: start.x,
      z: start.z,
      heading: marker.heading,
    };
    state.departed = motion.wheelTravel;
    let running = true;
    let seconds = 0;
    while (running && seconds < 30) {
      seconds += STEP;
      state.clock += STEP;
      if (state.clock <= marker.duration) drawForkliftWork(state, pose, drawn);
      else {
        motion = stepForkliftMotion(motion, marker.plan, {
          targetSpeed: 3,
          stopReason: 'none',
          loaded: marker.action === 'pickup',
          deltaSeconds: STEP,
        });
        running = drawForkliftDeparture(state, motion, pose, drawn);
      }
      expect(Math.hypot(drawn.x - last.x, drawn.z - last.z)).toBeLessThan(0.075);
      expect(Math.abs(shortestVehicleAngle(last.heading, drawn.heading))).toBeLessThan(0.03);
      last = { ...drawn };
    }
    expect(running).toBe(false);
    expect(Math.hypot(drawn.x - motion.x, drawn.z - motion.z)).toBeLessThan(0.02);
    expect(Math.abs(shortestVehicleAngle(drawn.heading, motion.heading))).toBeLessThan(0.03);
  });

  it('has no plan where there is no time for one', () => {
    expect(planForkliftTurn({ action: 'pickup', duration: 3, turn: 0 })).toBeNull();
    expect(planForkliftTurn({ action: 'pickup', duration: 7, turn: Number.NaN })).toBeNull();
  });
});

describe('any other turn made standing (art D3)', () => {
  /** The plant drives up, spins half round on its middle, and drives back. */
  const trip = (room: boolean) => {
    const state = createForkliftPivot();
    const out = { x: 0, z: 0, heading: 0 };
    const rows: {
      turning: boolean;
      plantZ: number;
      axleX: number;
      axleZ: number;
      x: number;
      z: number;
      heading: number;
    }[] = [];
    let z = 0;
    let heading = 0;
    let wheelTravel = 0;
    for (let i = 0; i < 700; i += 1) {
      const turning = i >= 60 && heading < Math.PI;
      if (turning) heading = Math.min(Math.PI, heading + 1.2 * STEP);
      else {
        z += Math.cos(heading) * 1.4 * STEP;
        wheelTravel += 1.4 * STEP;
      }
      drawForkliftPivot(state, { x: 0, z, heading, wheelTravel }, () => !room, STEP, out);
      rows.push({
        turning,
        plantZ: z,
        axleX: out.x + Math.sin(out.heading) * FORKLIFT_FRONT_AXLE,
        axleZ: out.z + Math.cos(out.heading) * FORKLIFT_FRONT_AXLE,
        ...out,
      });
    }
    return rows;
  };

  it('keeps the front axle where it stood, eases round, and drives back onto the lane', () => {
    const rows = trip(true);
    const turn = rows.filter(({ turning }) => turning);
    for (const { axleX, axleZ } of turn) {
      expect(Math.abs(axleX)).toBeLessThan(0.002);
      expect(Math.abs(axleZ - turn[0].axleZ)).toBeLessThan(0.002);
    }
    expect(turn[3].heading - turn[2].heading).toBeLessThan(1.2 * STEP * 0.5);
    rows.slice(1).forEach((row, i) => {
      expect(Math.hypot(row.x - rows[i].x, row.z - rows[i].z)).toBeLessThan(0.05);
    });
    const last = rows[rows.length - 1];
    expect(Math.hypot(last.x, last.z - last.plantZ)).toBeLessThan(1e-6);
    expect(Math.cos(last.heading)).toBeCloseTo(-1, 6);
  });

  it('stays on the plant where the tail has no room to swing', () => {
    for (const { x, z, plantZ } of trip(false)) expect([x, z]).toEqual([0, plantZ]);
  });
});

describe('the body on its tyres (art D3)', () => {
  const strip = (action: 'pickup' | 'dropoff') => {
    const marker = markers.find((entry) => entry.action === action && entry.name.includes('ship'))!;
    const plan = planned(marker);
    const sway = createForkliftSway();
    const pose = createForkliftTurnPose();
    const hands = { forkHeight: 0, mastTilt: 0, weight: 0, inserted: 0 };
    const rows: {
      t: number;
      pitch: number;
      settle: number;
      clear: number;
      limit: number;
      weight: number;
    }[] = [];
    for (let t = 0; t < plan.turnEnd; t += STEP) {
      sampleForkliftTurn(plan, t, pose);
      sampleForkliftHandling(action, t, plan.duration, 0, 0.32, hands);
      const clearance =
        hands.forkHeight + (action === 'pickup' ? forkliftLiftRoom(hands.weight) : 0);
      stepForkliftSway(sway, {
        x: pose.side,
        z: pose.along,
        heading: pose.yaw,
        steer: pose.steer,
        weight: hands.weight,
        clearance,
        inserted: hands.inserted,
        deltaSeconds: STEP,
      });
      rows.push({
        t,
        pitch: sway.pitch,
        settle: sway.settle,
        clear: hands.forkHeight + forkliftForkRise(sway.pitch, hands.weight, hands.forkHeight),
        limit: forkliftDipLimit(hands.weight, clearance, hands.inserted),
        weight: hands.weight,
      });
    }
    return { rows, sway, plan };
  };

  it('dips its nose as the load lifts, and never puts the pallet through the floor', () => {
    const { rows } = strip('pickup');
    const lifting = rows.filter(({ t }) => t > 2.8 && t < 3.9);
    const dip = Math.max(...lifting.map(({ pitch }) => pitch));
    // Nearly two degrees: the tail comes up five centimetres, as a loaded truck's does (endCars).
    expect(dip).toBeGreaterThan(0.028);
    for (const row of rows) {
      expect(row.pitch).toBeLessThanOrEqual(row.limit + 1e-6);
      // The pallet's far edge, 1.06 m ahead of the axle the body tips about.
      if (row.weight > 0.99) expect(row.clear - row.pitch * 1.06).toBeGreaterThan(-1e-6);
    }
    // One dip, then it rides a little nose heavy.
    const after = rows.filter(({ t }) => t > 9);
    expect(Math.max(...after.map(({ pitch }) => pitch))).toBeLessThan(0.03);
    // The sacks sink once and come back to rest.
    expect(Math.max(...rows.map(({ settle }) => settle))).toBeGreaterThan(0.4);
    expect(Math.min(...rows.map(({ settle }) => settle))).toBeGreaterThan(-0.12);
    expect(Math.abs(rows[rows.length - 1].settle)).toBeLessThan(0.02);
  });

  it('dips when it brakes and sits back when it pulls away', () => {
    const sway = createForkliftSway();
    let z = 0;
    let speed = 0;
    const seen: number[] = [];
    for (let t = 0; t < 6; t += STEP) {
      speed = t < 1.5 ? t * 1.4 : t < 4 ? 2.1 : Math.max(0, 2.1 - (t - 4) * 1.8);
      z += speed * STEP;
      stepForkliftSway(sway, {
        x: 0,
        z,
        heading: 0,
        steer: 0,
        weight: 1,
        clearance: 0.32,
        inserted: 0,
        deltaSeconds: STEP,
      });
      seen.push(sway.pitch);
    }
    expect(Math.min(...seen.slice(0, 90))).toBeLessThan(-0.015);
    expect(Math.max(...seen.slice(240))).toBeGreaterThan(0.03);
    expect(Math.abs(seen[seen.length - 1])).toBeLessThan(0.03);
  });

  it('rolls the front wheels opposite ways and the back ones round, hard over', () => {
    const { sway, plan } = strip('pickup');
    void plan;
    // Backing out turns every wheel back; the swing then parts the front pair.
    expect(sway.rolled[1] - sway.rolled[0]).toBeGreaterThan(2);
    const pose = createForkliftTurnPose();
    sampleForkliftTurn(plan, plan.reverseEnd + 0.4, pose);
    // The back wheels lock at 45 degrees (endCars).
    expect(Math.abs(pose.steer)).toBeGreaterThan(0.7);
  });

  it('ignores a held frame and a jump across the site', () => {
    const sway = createForkliftSway();
    const input = {
      x: 0,
      z: 0,
      heading: 0,
      steer: 0,
      weight: 0,
      clearance: 0,
      inserted: 0,
      deltaSeconds: STEP,
    };
    stepForkliftSway(sway, input);
    const before = JSON.stringify(sway);
    stepForkliftSway(sway, { ...input, z: 1, deltaSeconds: 0 });
    expect(JSON.stringify(sway)).toBe(before);
    stepForkliftSway(sway, { ...input, z: 40 });
    expect(sway.rolled).toEqual([0, 0, 0, 0]);
    expect(Math.abs(sway.pitch)).toBeLessThan(1e-6);
  });
});
