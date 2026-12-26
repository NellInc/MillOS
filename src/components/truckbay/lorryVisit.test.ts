import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RIVER_WALK } from '../../constants/stepFreePaths';
import {
  RIVER_FOOTBRIDGE_DECK,
  RIVER_FOOTBRIDGE_LANDINGS,
  RIVER_FOOTBRIDGE_STEPS,
} from '../../constants/siteLayout';
import {
  advanceCommunityBusClock,
  sampleCommunityBus,
  STANDARD_HOURS_PER_REAL_SECOND,
} from '../../simulation/communityLife';
import { stagingBounds } from '../../simulation/layoutPlanning';
import {
  busHoldsTruckArrival,
  busHoldsTruckDeparture,
  truckHoldsBusApproach,
  truckHoldsBusDeparture,
} from '../../simulation/vehicles/southRoadTraffic';
import { artTerm } from '../../runtime/artSwitches';
import { positionRegistry } from '../../utils/positionRegistry';
import { armWanted, createGateArms, GATE_ARMS } from '../exterior/gateArms';
import { WEIGHBRIDGE_DECK, weighbridgeReadingKg } from '../exterior/Weighbridge';
import { GLOOM_END } from '../scenery/roadTunnelGloom';
import { COMMUNITY_BUS_LAYOUT } from '../scenery/CommunityTransit';
import { dockDressingFootprints } from './dockYardDressingLayout';
import { LORRY_NOW, LORRY_VISIT_DRAWN, manualForkliftBeforeDrawnLorry, seeLorry } from './lorryNow';
import {
  lorryPlan,
  planBeat,
  planPose,
  visitSecond,
  type LorryPlan,
  type LorryPose,
} from './lorryVisitPlan';
import { STAGING_LAYOUT } from './palletStagingLayout';
import { createStackSmoke, STACK_SMOKE, stepStackSmoke } from './stackSmoke';
import {
  createTruckController,
  getTruckControllerPose,
  stepTruckController,
  TRACTOR_FRONT_OVERHANG,
  TRAILER_REAR_OVERHANG,
  type TruckControllerState,
} from './truckController';
import { buildYardWearLayout, TRUCK_WHEEL_LINES, wheelLineContact } from './yardWear';

type Rect = { id: string; minX: number; maxX: number; minZ: number; maxZ: number };
const rect = (id: string, minX: number, maxX: number, minZ: number, maxZ: number): Rect => ({
  id,
  minX,
  maxX,
  minZ,
  maxZ,
});
const grown = (r: Omit<Rect, 'id'>, by: number, id: string) =>
  rect(id, r.minX - by, r.maxX + by, r.minZ - by, r.maxZ + by);

const PLANS = [
  ['shipping', true],
  ['receiving', true],
  ['receiving', false],
] as const;
const DT = 1 / 30;
const poseAt = (plan: LorryPlan, t: number): LorryPose => planPose(plan, t, {} as LorryPose);

/** The two bodies' plan boxes: middle, heading, half width and half length. */
const bodies = (p: LorryPose) => [
  [p.x + Math.sin(p.yaw) * 2.05, p.z + Math.cos(p.yaw) * 2.05, p.yaw, 1.35, 3.05],
  [
    p.x - Math.sin(p.trailerYaw) * 5.98,
    p.z - Math.cos(p.trailerYaw) * 5.98,
    p.trailerYaw,
    1.3,
    5.78,
  ],
];
const boxesMeet = (a: number[], b: number[]) => {
  const across = ([, , yaw, w, l]: number[], ax: number, az: number) =>
    l * Math.abs(Math.sin(yaw) * ax + Math.cos(yaw) * az) +
    w * Math.abs(Math.cos(yaw) * ax - Math.sin(yaw) * az);
  return [a[2], a[2] + Math.PI / 2, b[2], b[2] + Math.PI / 2].every((angle) => {
    const [ax, az] = [Math.sin(angle), Math.cos(angle)];
    return (
      Math.abs((b[0] - a[0]) * ax + (b[1] - a[1]) * az) < across(a, ax, az) + across(b, ax, az)
    );
  });
};
const boxOf = (r: Rect) => [
  (r.minX + r.maxX) / 2,
  (r.minZ + r.maxZ) / 2,
  0,
  (r.maxX - r.minX) / 2,
  (r.maxZ - r.minZ) / 2,
];
const hits = (plan: LorryPlan, solids: readonly Rect[]) => {
  const met = new Set<string>();
  for (let t = 0; t < plan.gone; t += DT)
    for (const body of bodies(poseAt(plan, t)))
      for (const solid of solids) if (boxesMeet(body, boxOf(solid))) met.add(solid.id);
  return [...met];
};
const turned = (r: Rect) => rect(r.id, -r.maxX, -r.minX, -r.maxZ, -r.minZ);

/** One visit of the controller, held for `hold` seconds at `at` if asked, step by step. */
function* visit(dock: 'shipping' | 'receiving', at = Infinity, hold = 0) {
  let truck = createTruckController(dock, true);
  for (let i = 0; i < 60 * 300 && truck.active; i += 1) {
    const t = i / 60;
    truck = stepTruckController(truck, {
      deltaSeconds: 1 / 60,
      arrivalReady: false,
      safetyHold: t >= at && t < at + hold,
      serviceComplete: true,
      speedMultiplier: 1,
    }).state;
    yield { t: t + 1 / 60, truck };
  }
}

describe("the lorry's visit as it is drawn (D4, A23)", () => {
  it.each(PLANS)('is at the %s dock in the same second as the plant (stops: %s)', (dock, stops) => {
    const plan = lorryPlan(dock, stops);
    const clock = { seconds: 0, rate: 0 };
    let checked = 0;
    let before = -1;
    for (const { t, truck } of visit(dock)) {
      visitSecond(truck, clock);
      // Its clock is the visit's own, and never runs back.
      expect(clock.seconds).toBeGreaterThanOrEqual(before - 1e-6);
      before = clock.seconds;
      const p = poseAt(plan, clock.seconds);
      if (truck.phase !== 'docked' && truck.phase !== 'preparing_to_leave') {
        expect(Math.abs(clock.seconds - t)).toBeLessThan(0.05);
        continue;
      }
      checked += 1;
      expect(Math.hypot(p.x - truck.x, p.z - truck.z)).toBeLessThan(0.02);
      expect(Math.abs(Math.sin(p.yaw - truck.tractorYaw))).toBeLessThan(0.002);
      expect(Math.abs(p.trailerYaw - p.yaw)).toBeLessThan(0.02);
    }
    expect(checked).toBeGreaterThan(900);
  });

  it('leaves both docks, and is out of the valley when the plant says it is', () => {
    const clock = { seconds: 0, rate: 0 };
    for (const [dock, stops] of PLANS) {
      const plan = lorryPlan(dock, stops);
      let was = 62.28;
      let furthest = 0;
      for (const { truck } of visit(dock)) {
        const { seconds } = visitSecond(truck, clock);
        if (!truck.active || seconds < plan.pulls + 0.1) continue;
        const p = poseAt(plan, seconds);
        expect(p.z).toBeGreaterThan(was - 1e-3);
        was = p.z;
        furthest = Math.max(furthest, p.z);
        // Shipping's is the plant's own way out; only its last step, in the tunnel, is 0.2 m off.
        if (dock === 'shipping')
          expect(Math.hypot(p.x - truck.x, p.z - truck.z)).toBeLessThan(0.21);
      }
      expect(furthest).toBeGreaterThan(230);
    }
  });

  it('comes out of the dark of the tunnel and rolls on into it, past the last lamp', () => {
    /** The road tunnel's mouth, 220 m out on both roads, and its black end. */
    const black = 220 + GLOOM_END;
    for (const dock of ['shipping', 'receiving'] as const) {
      const plan = lorryPlan(dock, true);
      expect(poseAt(plan, 0).z - TRACTOR_FRONT_OVERHANG, dock).toBeGreaterThan(black);
      expect(poseAt(plan, plan.lost).z - TRAILER_REAR_OVERHANG, dock).toBeGreaterThan(black);
      const terms = [LORRY_VISIT_DRAWN, artTerm('D4'), artTerm('A23')];
      const were = terms.map((term) => term.value);
      terms.forEach((term) => (term.value = 1));
      try {
        const now = LORRY_NOW[dock];
        let truck = createTruckController(dock, true);
        let was = Infinity;
        let rolled = 0;
        for (let i = 0; i < 60 * 140; i += 1) {
          truck = stepTruckController(truck, {
            deltaSeconds: 1 / 60,
            arrivalReady: false,
            safetyHold: false,
            serviceComplete: true,
            speedMultiplier: 1,
          }).state;
          const seen = getTruckControllerPose(truck);
          const wheels = seeLorry(dock, truck, seen, false, false, 1 / 60);
          const z = Math.abs(seen.z);
          if (truck.active) {
            expect(now.rolling).toBe(false);
          } else if (now.rolling) {
            // At the road's own pace, without a stop, and nobody's lorry but the eye's.
            rolled += 1;
            // The table's last step is cut off where the way ends, in the black.
            expect(z - was).toBeGreaterThan(now.seconds < plan.lost - 0.1 ? 12.3 / 60 : 0);
            expect(z - was).toBeLessThan(18.4 / 60);
            expect(wheels).toBeGreaterThan(0);
            expect(now.beat).toBeNull();
            expect(seen.active).toBe(false);
          } else expect(wheels).toBeNull();
          was = z;
        }
        expect(rolled / 60).toBeGreaterThan(2.5);
        expect(rolled / 60).toBeLessThan(4.5);
        // Gone for good: nothing is left standing there until the next one comes.
        expect(now.rolling).toBe(false);
        expect(now.seconds).toBeLessThan(0.1);
      } finally {
        terms.forEach((term, i) => (term.value = were[i]));
      }
    }
  });

  it('stands still while the plant holds the lorry, and goes on where it was', () => {
    const plan = lorryPlan('shipping', true);
    const clock = { seconds: 0, rate: 0 };
    let held = 0;
    let last: LorryPose | null = null;
    for (const { t, truck } of visit('shipping', 60, 20)) {
      visitSecond(truck, clock);
      const p = poseAt(plan, clock.seconds);
      if (last) {
        const moved = Math.hypot(p.x - last.x, p.z - last.z);
        expect(moved).toBeLessThan(18.1 / 60);
        if (t > 66 && t < 79) {
          held += 1;
          expect(moved).toBeLessThan(1e-3);
        }
      }
      last = p;
    }
    expect(held).toBeGreaterThan(500);
  });

  it.each(PLANS)(
    'moves %s without a jump, a skid or a folded trailer (stops: %s)',
    (dock, stops) => {
      const plan = lorryPlan(dock, stops);
      let was = poseAt(plan, 0);
      // Out of the shipping dock it drives the plant's own way, up to the plant's 18 m/s.
      const top = (t: number) => (dock === 'shipping' && t > plan.pulls ? 18.1 : 12.6);
      for (let t = DT; t < plan.gone; t += DT) {
        const p = poseAt(plan, t);
        const [dx, dz] = [p.x - was.x, p.z - was.z];
        expect(Math.hypot(dx, dz)).toBeLessThan(top(t) * DT);
        expect(Math.abs(p.acceleration)).toBeLessThan(2.4);
        expect(Math.abs(p.speed - was.speed)).toBeLessThan(2.5 * DT);
        // Its wheels go where they point.
        expect(Math.abs(dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw))).toBeLessThan(0.01);
        expect(Math.abs(Math.sin(p.yaw - p.trailerYaw))).toBeLessThan(Math.sin(0.65));
        expect(Math.abs(p.steer)).toBeLessThan(0.5);
        expect(Math.abs(p.trailerYaw - was.trailerYaw)).toBeLessThan(0.05);
        was = p;
      }
    }
  );

  it('stops at the closed arm, then with every axle on the scale, and says what it weighs', () => {
    const plan = lorryPlan('shipping', true);
    const names = plan.beats.map((b) => b.beat);
    expect(names).toEqual([
      'road',
      'braking',
      'at-arm',
      'onto-scale',
      'on-scale',
      'turning',
      'changing',
      'backing',
      'docked',
      'leaving',
    ]);
    const middle = (name: string) => {
      const b = plan.beats.find((beat) => beat.beat === name)!;
      expect(b.to - b.from).toBeGreaterThan(4.5);
      return poseAt(plan, (b.from + b.to) / 2);
    };
    const arm = middle('at-arm');
    expect(arm.speed).toBe(0);
    // Its nose is short of the painted stop line (z 115), and near it.
    expect(arm.z - TRACTOR_FRONT_OVERHANG).toBeGreaterThan(115.2);
    expect(arm.z - TRACTOR_FRONT_OVERHANG).toBeLessThan(117);
    const scale = middle('on-scale');
    expect(scale.speed).toBe(0);
    const trailer = { x: scale.x, z: scale.z + 5.75, dirX: 0, dirZ: -1 };
    expect(weighbridgeReadingKg(scale, trailer)).toBe(14820);
    expect(scale.z - 3.7).toBeGreaterThan(WEIGHBRIDGE_DECK.minZ);
    expect(scale.z + 9).toBeLessThan(WEIGHBRIDGE_DECK.maxZ);
  });

  it.each([true, false])('sweeps clear of the footbridge and its ramp (stops: %s)', (stops) => {
    const plan = lorryPlan('receiving', stops);
    const half = RIVER_FOOTBRIDGE_DECK.size[0] / 2;
    // In the world, then turned into the plan's frame. The rails stand 0.2 m outside
    // the way, and the lorry keeps at least 0.6 m from all of it.
    const steps = [...RIVER_FOOTBRIDGE_STEPS, ...RIVER_FOOTBRIDGE_LANDINGS].map((s, i) =>
      grown({ minX: -half, maxX: half, minZ: s.minZ, maxZ: s.maxZ }, 0.8, `steps-${i}`)
    );
    const ramp = RIVER_WALK.map((slab, i) => {
      const end = [slab.x + slab.u * slab.length, slab.z + slab.v * slab.length];
      return grown(
        {
          minX: Math.min(slab.x, end[0]) - slab.halfWidth,
          maxX: Math.max(slab.x, end[0]) + slab.halfWidth,
          minZ: Math.min(slab.z, end[1]),
          maxZ: Math.max(slab.z, end[1]),
        },
        0.8,
        `ramp-${i}`
      );
    });
    expect(hits(plan, [...steps, ...ramp].map(turned))).toEqual([]);
    // The check can see: the controller's own path goes through the steps. The ramp ends behind the lane (endYard).
    const today = new Set<string>();
    for (const { truck } of visit('receiving'))
      for (const body of bodies({ ...truck, yaw: truck.tractorYaw } as unknown as LorryPose))
        for (const solid of [...steps, ...ramp].map(turned))
          if (boxesMeet(body, boxOf(solid))) today.add(solid.id.split('-')[0]);
    expect([...today].sort()).toEqual(['steps']);
  });

  it.each(PLANS)('touches nothing that stands in the %s yard (stops: %s)', (dock, stops) => {
    const both = [
      ...[-3.5, -1.75, 0, 1.75, 3.5].map((x) => rect(`bumper${x}`, x - 0.4, x + 0.4, 49.9, 50.5)),
      rect('platform-left', -4.5, -2, 48.3, 54.1),
      rect('platform-right', 2, 4.5, 48.3, 54.1),
      ...[-5.5, 5.5].flatMap((x) =>
        [52, 55].map((z) => rect(`bollard${x}:${z}`, x - 0.2, x + 0.2, z - 0.2, z + 0.2))
      ),
      ...[-6.62, 6.62].map((x) => rect(`mirror${x}`, x - 0.2, x + 0.2, 54.8, 55.2)),
    ];
    const origin =
      dock === 'shipping' ? STAGING_LAYOUT.shippingOrigin : STAGING_LAYOUT.receivingOrigin;
    const staging = { id: 'staging', ...stagingBounds(dock, [...origin]) };
    const yard =
      dock === 'shipping'
        ? [
            staging,
            rect('old-scale', -18.1, -13.9, 92.75, 107.25),
            rect('access-node', 17.9, 18.2, 99.3, 100.7),
            // The wash and its waiting place (D8), the feed bin and its lane (D19).
            rect('wash', -15.5, -9.4, 69, 96),
            rect('feed-lane', -20, -11.8, 54, 66),
            ...dockDressingFootprints().map((r, i) => grown(r, 0.5, `dressing${i}`)),
          ]
        : [
            staging,
            rect('old-scale', 13.9, 18.1, -107.25, -92.75),
            rect('fuel-island', 20, 30, -88, -82),
            rect('access-node', -18.2, -17.9, -102.7, -101.3),
            rect('tyre-posts', -24.04, -23.96, -87.24, -82.76),
            rect('booth', -10.5, -6, -112, -108),
          ]
            .map(turned)
            .map((r) => (r.id === 'staging' ? turned(staging) : r));
    expect(hits(lorryPlan(dock, stops), [...both, ...yard])).toEqual([]);
  });

  it('never meets the village bus, which gives way by the plant’s own steps', () => {
    const plan = lorryPlan('shipping', true);
    const clock = { seconds: 0, rate: 0 };
    let truck: TruckControllerState = createTruckController('shipping', false);
    let hour = 6;
    let bus = sampleCommunityBus(hour);
    let visits = 0;
    let met = 0;
    for (let i = 0; i < (16 / STANDARD_HOURS_PER_REAL_SECOND) * 60; i += 1) {
      const step = stepTruckController(truck, {
        deltaSeconds: 1 / 60,
        arrivalReady: !busHoldsTruckArrival(bus.road),
        safetyHold:
          truck.active && truck.phase === 'preparing_to_leave' && busHoldsTruckDeparture(bus.road),
        serviceComplete: true,
        speedMultiplier: 1,
      });
      truck = step.state;
      visits += step.dockedThisStep ? 1 : 0;
      const phase = truck.active ? truck.phase : undefined;
      hour = advanceCommunityBusClock(
        hour,
        STANDARD_HOURS_PER_REAL_SECOND / 60,
        truckHoldsBusDeparture(phase),
        truckHoldsBusApproach(phase)
      );
      bus = sampleCommunityBus(hour);
      if (!truck.active || !bus.visible) continue;
      const body = [
        bus.x,
        bus.z,
        bus.rotation,
        COMMUNITY_BUS_LAYOUT.width / 2 + 0.25,
        COMMUNITY_BUS_LAYOUT.length / 2 + 0.25,
      ];
      const p = poseAt(plan, visitSecond(truck, clock).seconds);
      if (bodies(p).some((b) => boxesMeet(b, body))) met += 1;
    }
    expect(met).toBe(0);
    expect(visits).toBeGreaterThan(10);
  });

  it('is drawn, the yard wears under it, and a forklift before it holds it', () => {
    expect(LORRY_VISIT_DRAWN.value).toBe(1);
    const terms = [LORRY_VISIT_DRAWN, artTerm('D4'), artTerm('A23')];
    const were = terms.map((term) => term.value);
    terms.forEach((term) => (term.value = 1));
    try {
      const plan = lorryPlan('shipping', true);
      const wheels = new Set<string>();
      const cell = (x: number, z: number) => `${Math.round(x * 2)},${Math.round(z * 2)}`;
      for (let t = 0; t < plan.gone; t += 1 / 120) {
        const p = poseAt(plan, t);
        const pose = { x: p.x, z: p.z, rotation: p.yaw, trailerAngle: p.trailerYaw - p.yaw };
        for (const line of TRUCK_WHEEL_LINES) {
          const at = wheelLineContact(pose, line);
          for (const dx of [-0.25, 0.25])
            for (const dz of [-0.25, 0.25]) wheels.add(cell(at.x + dx, at.z + dz));
        }
      }
      const marks = buildYardWearLayout('shipping').tracks.flatMap((track) => track.samples);
      expect(marks.length).toBeGreaterThan(400);
      expect(marks.filter((mark) => !wheels.has(cell(mark.x, mark.z)))).toEqual([]);

      let truck = createTruckController('shipping', true);
      for (const step of visit('shipping')) if (step.t < 25) truck = step.truck;
      const p = poseAt(plan, visitSecond(truck, { seconds: 0, rate: 0 }).seconds);
      const forklift = (z: number) => {
        positionRegistry.register('left-here', p.x, z, 0, 1, true, 0, 'forklift');
        positionRegistry.get('left-here')!.manual = true;
        return manualForkliftBeforeDrawnLorry('shipping', truck);
      };
      expect(forklift(p.z - 8)).toBe(true);
      expect(forklift(p.z - 30)).toBe(false);
    } finally {
      positionRegistry.unregister('left-here');
      terms.forEach((term, i) => (term.value = were[i]));
    }
  });
});

describe('the gate arms, each for its own lane (D4)', () => {
  const show = (dock: 'shipping' | 'receiving', p: LorryPose) => {
    const sign = dock === 'shipping' ? 1 : -1;
    const put = (id: string, x: number, z: number, yaw: number) =>
      positionRegistry.register(
        `${dock}-truck-${id}`,
        sign * x,
        sign * z,
        sign * Math.sin(yaw),
        sign * Math.cos(yaw),
        p.speed === 0,
        0,
        'truck'
      );
    put('cab', p.x, p.z, p.yaw);
    put(
      'trailer',
      p.x - Math.sin(p.trailerYaw) * 5.75,
      p.z - Math.cos(p.trailerYaw) * 5.75,
      p.trailerYaw
    );
  };
  const clear = () => {
    for (const dock of ['shipping', 'receiving'] as const) {
      positionRegistry.unregister(`${dock}-truck-cab`);
      positionRegistry.unregister(`${dock}-truck-trailer`);
      LORRY_NOW[dock].beat = null;
    }
  };
  beforeEach(clear);
  afterEach(clear);

  /** Every body that is under an arm which is not up. */
  const under = (p: LorryPose, up: { in: number; out: number }) =>
    bodies(p).some(
      (b) =>
        (up.in < 0.9 && boxesMeet(b, [24, GATE_ARMS.inZ, 0, 3.9, 0.15])) ||
        (up.out < 0.9 && boxesMeet(b, [16, GATE_ARMS.outZ, 0, 3.9, 0.15]))
    );

  it.each(['shipping', 'receiving'] as const)(
    'keeps the %s arm down until the lorry has stood, and drops it behind the tail',
    (dock) => {
      const plan = lorryPlan(dock, true);
      const arms = createGateArms(dock);
      const waiting = plan.beats.find((b) => b.beat === 'at-arm')!;
      let downWhileDocked = true;
      for (let t = 0; t < plan.gone; t += DT) {
        const p = poseAt(plan, t);
        show(dock, p);
        const beat = planBeat(plan, t);
        LORRY_NOW[dock].beat = beat;
        LORRY_NOW[dock].since = t - (plan.beats.find((b) => b.beat === beat)?.from ?? 0);
        const up = arms(DT);
        expect(under(p, up)).toBe(false);
        if (t < waiting.from + GATE_ARMS.papers) expect(up.in).toBe(0);
        if (beat === 'on-scale' && t > plan.beats.find((b) => b.beat === beat)!.from + 2)
          expect(up.in).toBe(0);
        if (beat === 'docked') downWhileDocked &&= up.in === 0 && up.out === 0;
      }
      expect(downWhileDocked).toBe(true);
    }
  );

  it.each(['shipping', 'receiving'] as const)(
    'is up in time for the %s lorry as it drives today, and down while it is docked',
    (dock) => {
      const arms = createGateArms(dock);
      for (const { truck } of visit(dock)) {
        const p = {
          ...truck,
          yaw: truck.tractorYaw,
          speed: truck.motion.speed,
        } as unknown as LorryPose;
        show(dock, p);
        const up = arms(1 / 60);
        expect(under(p, up)).toBe(false);
        if (truck.phase === 'docked') expect(up.in + up.out).toBe(0);
      }
    }
  );

  it('opens for the feed tanker in either lane, and only near it', () => {
    let at: { x: number; z: number } | undefined = { x: 22.5, z: 124 };
    const arms = createGateArms('shipping', () => at);
    expect(arms(DT)).toMatchObject({ in: 1, out: 0 });
    at = { x: 17.5, z: 100 };
    for (let i = 0; i < 90; i += 1) arms(DT);
    expect(arms(DT)).toMatchObject({ in: 0, out: 1 });
    at = undefined;
    for (let i = 0; i < 90; i += 1) arms(DT);
    expect(arms(DT)).toMatchObject({ in: 0, out: 0 });
    expect(armWanted('in', 150, 160)).toBe(false);
  });
});

it('smokes when it pulls away, and at no other time (D4)', () => {
  const plan = lorryPlan('receiving', true);
  const smoke = createStackSmoke();
  const out = new Float32Array(STACK_SMOKE.count * 4);
  let pulling = 0;
  let docked = 0;
  for (let t = 0; t < plan.gone; t += DT) {
    const p = poseAt(plan, t);
    const lorry = { x: p.x, z: p.z, rotation: p.yaw, speed: p.speed, active: true };
    stepStackSmoke(smoke, lorry, DT, out);
    const thick = out.reduce((n, v, i) => n + (i % 4 === 3 ? v : 0), 0);
    if (t > plan.pulls + 1 && t < plan.pulls + 3) pulling = Math.max(pulling, thick);
    if (t > plan.docked + 4 && t < plan.pulls) docked = Math.max(docked, thick);
  }
  expect(pulling).toBeGreaterThan(4);
  expect(docked).toBe(0);
});
