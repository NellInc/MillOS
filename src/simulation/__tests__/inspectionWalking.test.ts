/** A round to a fault, a recall and the way home, on planned steps (C2). */
import { vi } from 'vitest';
vi.hoisted(() => {
  window.history.replaceState(null, '', '/?terms=A21,C2');
});
import { describe, expect, it } from 'vitest';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { artTerm } from '../../runtime/artSwitches';
import {
  COMMUNITY_ROSTER,
  communityStillHour,
  COMMUNITY_COURIER_SCHEDULE,
  createCommunityPose,
  followInspection,
  MILL_ROUTINE_HOURS,
  sampleCommunityDelivery,
  sampleCommunityPerson,
  STANDARD_HOURS_PER_REAL_SECOND as SECOND,
  type CommunityOperationsSnapshot,
  type CommunityPose,
} from '../communityLife';
import { turnBetween } from '../footsteps';
import { boardingWalkHours, placeOperatorOnFoot } from '../operatorWalking';
import { CART_REACH } from '../villageRounds';

artTerm('C2').value = 1;
const engineer = COMMUNITY_ROSTER.find((p) => p.id === 'mill-engineer')!;
const courier = COMMUNITY_ROSTER.find((p) => p.id === 'village-courier')!;
const { rollerMills, sifters, packers } = SITE_LAYOUT.machines;
const machines = [...rollerMills, ...sifters, ...packers].filter(
  ({ id }) => id !== engineer.machineId
);
const DT = 1 / 30;

/** Watches a body from frame to frame: no jump, no spin, no sliding boot. */
function watcher() {
  let last: { x: number; z: number; yaw: number; feet: number[]; down: boolean[] } | null = null;
  return (pose: CommunityPose, where: string) => {
    const [x, , z] = pose.position;
    const feet = pose.steps!.feet;
    if (last) {
      expect(Math.hypot(x - last.x, z - last.z) / DT, where).toBeLessThan(1.5);
      expect(Math.abs(turnBetween(last.yaw, pose.rotation)) / DT, where).toBeLessThan(4.6);
      for (const i of [0, 1])
        if (last.down[i] && feet[i].swing === 0)
          expect(
            Math.hypot(feet[i].x - last.feet[i * 2], feet[i].z - last.feet[i * 2 + 1]),
            where
          ).toBeLessThan(0.012);
    }
    last = {
      x,
      z,
      yaw: pose.rotation,
      feet: [feet[0].x, feet[0].z, feet[1].x, feet[1].z],
      down: feet.map(({ swing }) => swing === 0),
    };
  };
}

/** The engineer is back at the post here, with a whole stretch of work before the break. */
const START = MILL_ROUTINE_HOURS - (engineer.phase % MILL_ROUTINE_HOURS);

function round() {
  const pose = createCommunityPose();
  const operations: CommunityOperationsSnapshot = {
    machines: [],
    workOrders: [],
    batches: [],
    bakeryStocked: false,
  };
  let hour = START;
  const watch = watcher();
  const step = (id?: string, seconds = DT) => {
    hour += seconds * SECOND;
    operations.workOrders = id ? [{ machineId: id, phase: 'verification' }] : [];
    sampleCommunityPerson(engineer, hour, pose);
    followInspection(engineer, pose, operations, hour, seconds * SECOND);
    if (seconds > 0 && seconds <= DT) watch(pose, `${id ?? 'home'} ${hour.toFixed(5)}`);
  };
  return { pose, step, hour: () => hour, into: () => hour - START };
}

describe('a round to a fault on foot', () => {
  it.each(machines)('walks to $id, stands facing it and walks home', ({ id, position }) => {
    const { pose, step } = round();
    step();
    const home = [...pose.position];
    // Out and home again within one stretch at the post, which is 206 s; the farthest is 91 s away.
    for (let t = 0; t < 98; t += DT) step(id);
    expect(pose.activity).toBe('working');
    expect(pose.steps!.stepping).toBe(false);
    expect(Math.hypot(pose.position[0] - position[0], pose.position[2] - position[2])).toBeLessThan(
      6.5
    );
    for (let t = 0; t < 98; t += DT) step();
    expect(pose.inspectionTrip).toBeUndefined();
    expect(pose.position[0]).toBeCloseTo(home[0], 6);
    expect(pose.position[2]).toBeCloseTo(home[2], 6);
    expect(pose.activity).toBe('working');
  });

  // Forty-one whole walks: some seconds of work on a busy machine.
  it('stops, turns round and comes home whenever it is called off', () => {
    const id = packers[1].id;
    for (let after = 0.4; after < 95; after += 2.3) {
      const { pose, step } = round();
      step();
      for (let t = 0; t < after; t += DT) step(id);
      let away = 0;
      for (; pose.inspectionTrip && away < 220; away += DT) step();
      // Never longer to come back than it had been out, but for the turning round.
      expect(away, `after ${after}`).toBeLessThan(after + 10);
    }
  }, 30_000);

  it('stands still while the clock is held, and picks up a saved walk', () => {
    const { pose, step } = round();
    const id = packers[1].id;
    for (let t = 0; t < 20; t += DT) step(id);
    const shown = JSON.stringify(pose);
    step(id, 0);
    step(id, 0);
    expect(JSON.stringify(pose)).toBe(shown);
    // An older pose kept only the metres.
    pose.inspectionTrip = { id, metres: pose.inspectionTrip!.metres };
    const [x, , z] = pose.position;
    step(id, 0);
    expect(Math.hypot(pose.position[0] - x, pose.position[2] - z)).toBeLessThan(0.02);
  });

  it('is home before the duty is let go, whatever is still broken', () => {
    const { pose, step, into } = round();
    const post = engineer.stops[0];
    while (into() < post.hours - 4.2 * SECOND) step(packers[2].id);
    expect(pose.inspectionTrip).toBeUndefined();
    expect(pose.position[2]).toBeCloseTo(post.position[2], 6);
  });
});

describe('the courier and the operators on foot', () => {
  it('walks the courier round the cart without a slide, the cart never leaving the hands', () => {
    const s = COMMUNITY_COURIER_SCHEDULE;
    const watch = watcher();
    const pose = createCommunityPose();
    let cart = NaN;
    for (let hour = s.start + 1e-6; hour < s.gone; hour += DT * SECOND) {
      sampleCommunityPerson(courier, hour, pose);
      const drop = sampleCommunityDelivery(hour);
      watch(pose, `courier ${hour.toFixed(4)}`);
      // At arm's length behind the bar she pushes, a little nearer to one she pulls (C12).
      if (drop.cartGrip)
        expect(drop.cartZ + CART_REACH[drop.cartGrip]).toBeCloseTo(pose.position[2], 6);
      if (Number.isFinite(cart)) expect(Math.abs(drop.cartZ - cart) / DT).toBeLessThan(1.5);
      cart = drop.cartZ;
      const still = communityStillHour(courier, hour);
      expect(still).toBeLessThanOrEqual(hour);
      if (pose.activity === 'walking' && hour > s.parked)
        expect(sampleCommunityDelivery(still).moving).toBe(false);
    }
  });

  it('brings a displaced operator to the cab in steps', () => {
    const from = { x: 0, z: 0, rotation: 0, routeDistance: 0 };
    const to = { x: 3, z: -2, rotation: -2.5, routeDistance: 0 };
    const hours = boardingWalkHours('mill-forklift-a', from, to);
    const walk = { fromX: 0, fromZ: 0, fromRotation: 0, hours };
    const pose = createCommunityPose();
    const watch = watcher();
    placeOperatorOnFoot('x', { phase: 'displaced', timer: 0, handover: from }, from, pose);
    watch(pose, 'waiting');
    for (let timer = 0; timer < hours + SECOND; timer += DT * SECOND) {
      const on = placeOperatorOnFoot(
        'mill-forklift-a',
        { phase: 'boarding', timer, handover: to, walk },
        to,
        pose
      );
      expect(on).toBe(timer < hours - 1e-9);
      watch(pose, `boarding ${timer}`);
    }
    expect(pose.position[0]).toBeCloseTo(3, 6);
    expect(Math.abs(turnBetween(pose.rotation, -2.5))).toBeLessThan(1e-6);
  });
});
