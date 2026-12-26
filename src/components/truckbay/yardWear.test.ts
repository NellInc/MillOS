/**
 * Tyre tracks and oil stains on the truck yards are laid where the trucks
 * are seen to drive and stand (`lorryVisitPlan.ts`), rather than placed by eye.
 * Every check here follows its own visit at 60 Hz, independently of the 30 Hz
 * trace the layout is built from.
 */
import { describe, expect, it } from 'vitest';
import { lorryPlan, planPose, type LorryPose } from './lorryVisitPlan';
import { createTruckController, getTruckControllerPose } from './truckController';
import type { TruckAnimState } from './useTruckPhysics';
import {
  DOCK_CHANNEL_SLAB,
  TRUCK_OIL_DRIP_POINTS,
  TRUCK_WHEEL_LINES,
  YARD_WEAR_PAVING,
  buildYardSpill,
  buildYardWearLayout,
  wheelLineContact,
} from './yardWear';

describe('dock spill', () => {
  it('lies on the paving, thickest at the door and thinning along the route', () => {
    for (const dock of ['shipping', 'receiving'] as const) {
      const patches = buildYardSpill(dock);
      expect(patches.length).toBeGreaterThan(20);
      const sign = dock === 'shipping' ? 1 : -1;
      for (const patch of patches) {
        expect(Math.abs(patch.x) + patch.radius * patch.stretch).toBeLessThan(
          YARD_WEAR_PAVING.maxX
        );
        expect(sign * patch.z).toBeGreaterThan(YARD_WEAR_PAVING.minZ - 1);
        expect(sign * patch.z).toBeLessThan(YARD_WEAR_PAVING.maxZ - 30);
        expect(patch.opacity).toBeGreaterThan(0);
        expect(patch.opacity).toBeLessThanOrEqual(0.55);
      }
      expect(patches[0].opacity + patches[1].opacity).toBeGreaterThan(
        patches[patches.length - 1].opacity + patches[patches.length - 2].opacity
      );
      // Seeded: the same layout every session.
      expect(buildYardSpill(dock)).toEqual(patches);
    }
  });
});

interface VisitStep {
  readonly pose: TruckAnimState;
  readonly speed: number;
}

/** Both docks' visits are in the shipping yard's frame. */
const drawnVisit = (dock: 'shipping' | 'receiving'): VisitStep[] => {
  const plan = lorryPlan(dock, true);
  const steps: VisitStep[] = [];
  for (let t = 0; t < plan.gone; t += 1 / 60) {
    const { x, z, yaw, trailerYaw, speed } = planPose(plan, t, {} as LorryPose);
    const phase = t < plan.docked ? 'entering' : t < plan.pulls ? 'docked' : 'leaving';
    const pose = { x, z, rotation: yaw, trailerAngle: trailerYaw - yaw, phase } as TruckAnimState;
    steps.push({ pose, speed });
  }
  return steps;
};

const shippingVisit = drawnVisit('shipping');
const receivingVisit = drawnVisit('receiving');
const shipping = buildYardWearLayout('shipping');
const receiving = buildYardWearLayout('receiving');

/** Every wheel-line contact point of a visit, bucketed on a 1 m grid. */
const contactGrid = (visit: readonly VisitStep[]) => {
  const grid = new Map<string, { x: number; z: number }[]>();
  for (const { pose } of visit) {
    for (const line of TRUCK_WHEEL_LINES) {
      const point = wheelLineContact(pose, line);
      const key = `${Math.floor(point.x)},${Math.floor(point.z)}`;
      const bucket = grid.get(key) ?? [];
      bucket.push(point);
      grid.set(key, bucket);
    }
  }
  return (x: number, z: number): number => {
    let nearest = Infinity;
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        for (const point of grid.get(`${Math.floor(x) + dx},${Math.floor(z) + dz}`) ?? []) {
          nearest = Math.min(nearest, Math.hypot(point.x - x, point.z - z));
        }
      }
    }
    return nearest;
  };
};

const allSamples = (layout: ReturnType<typeof buildYardWearLayout>) =>
  layout.tracks.flatMap((track) => track.samples);

describe('truck-yard tyre tracks', () => {
  it('lies on the wheel lines a visit is seen to drive', () => {
    const distanceToWheel = contactGrid(shippingVisit);
    const samples = allSamples(shipping);
    expect(samples.length).toBeGreaterThan(400);
    const worst = Math.max(...samples.map((sample) => distanceToWheel(sample.x, sample.z)));
    expect(worst).toBeLessThan(0.35);
  });

  it('covers the U-turn and the back-in lane, and wears the lane hardest', () => {
    const samples = allSamples(shipping);
    // The U-turn's apex: as near the dock as the lorry comes before it changes into reverse.
    const apex = shippingVisit
      .filter(({ pose, speed }) => pose.phase === 'entering' && speed > 0)
      .reduce((near, step) => (step.pose.z < near.pose.z ? step : near)).pose;
    expect(samples.some((s) => Math.hypot(s.x - apex.x, s.z - apex.z) < 1.5)).toBe(true);
    // The back-in lane on the bay centreline, dual tyres either side.
    const lane = samples.filter(
      (s) => s.z > 68 && s.z < 100 && Math.abs(Math.abs(s.x) - 1.19) < 0.3
    );
    expect(lane.length).toBeGreaterThan(40);
    const laneWeight = lane.reduce((sum, s) => sum + s.weight, 0) / lane.length;
    const elsewhere = samples.filter((s) => s.z > 68 && Math.abs(s.x) > 4);
    const elsewhereWeight = elsewhere.reduce((sum, s) => sum + s.weight, 0) / elsewhere.length;
    expect(laneWeight).toBeGreaterThan(elsewhereWeight);
  });

  it('keeps every mark on the yard paving and off the dock channel slab', () => {
    for (const sample of allSamples(shipping)) {
      expect(sample.x).toBeGreaterThanOrEqual(YARD_WEAR_PAVING.minX);
      expect(sample.x).toBeLessThanOrEqual(YARD_WEAR_PAVING.maxX);
      expect(sample.z).toBeGreaterThanOrEqual(YARD_WEAR_PAVING.minZ);
      expect(sample.z).toBeLessThanOrEqual(YARD_WEAR_PAVING.maxZ);
      const onSlab =
        Math.abs(sample.x) <= DOCK_CHANNEL_SLAB.halfWidth + 0.4 &&
        sample.z <= DOCK_CHANNEL_SLAB.maxZ + 0.3;
      expect(onSlab).toBe(false);
      expect(sample.weight).toBeGreaterThan(0);
      expect(sample.weight).toBeLessThanOrEqual(1);
    }
  });
});

describe('truck-yard oil stains', () => {
  const standingPoses = shippingVisit.filter((step) => Math.abs(step.speed) < 0.01);
  const docked = shippingVisit.find((step) => step.pose.phase === 'docked')!.pose;

  it('drips under the docked tractor engine', () => {
    const engine = TRUCK_OIL_DRIP_POINTS[0];
    const engineX =
      docked.x + engine.x * Math.cos(docked.rotation) + engine.z * Math.sin(docked.rotation);
    const engineZ =
      docked.z - engine.x * Math.sin(docked.rotation) + engine.z * Math.cos(docked.rotation);
    expect(
      shipping.stains.some((stain) => Math.hypot(stain.x - engineX, stain.z - engineZ) < 0.3)
    ).toBe(true);
  });

  it('only stains ground a truck stands on', () => {
    expect(shipping.stains.length).toBeGreaterThan(2);
    for (const stain of shipping.stains) {
      const under = standingPoses.some(({ pose }) => {
        const dx = stain.x - pose.x;
        const dz = stain.z - pose.z;
        // Into the tractor's frame: along (sin r, cos r), across (cos r, -sin r).
        const along = dx * Math.sin(pose.rotation) + dz * Math.cos(pose.rotation);
        const across = dx * Math.cos(pose.rotation) - dz * Math.sin(pose.rotation);
        return along > -1 && along < 5 && Math.abs(across) < 1.4;
      });
      expect(under, `stain at ${stain.x.toFixed(2)}, ${stain.z.toFixed(2)}`).toBe(true);
    }
  });
});

describe('receiving yard wear', () => {
  it('lies under the lorry that is drawn there, turned half a revolution into its yard', () => {
    const samples = allSamples(receiving);
    expect(samples.length).toBeGreaterThan(400);
    const distanceToWheel = contactGrid(receivingVisit);
    const worst = Math.max(...samples.map((s) => distanceToWheel(-s.x, -s.z)));
    expect(worst).toBeLessThan(0.35);
  });

  it('matches the pose the controller reports for a docked receiving truck', () => {
    const docked = getTruckControllerPose(createTruckController('receiving', true, 'docked'));
    const engine = TRUCK_OIL_DRIP_POINTS[0];
    const engineX =
      docked.x + engine.x * Math.cos(docked.rotation) + engine.z * Math.sin(docked.rotation);
    const engineZ =
      docked.z - engine.x * Math.sin(docked.rotation) + engine.z * Math.cos(docked.rotation);
    expect(
      receiving.stains.some((stain) => Math.hypot(stain.x - engineX, stain.z - engineZ) < 0.3)
    ).toBe(true);
  });
});
