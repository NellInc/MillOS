import { describe, expect, it } from 'vitest';
import { CAMERA_PRESETS } from '../CameraController';
import {
  HALL_SHELL,
  HALL_SOLIDS,
  isIndoors,
  YARD_BY_HALL,
  YARD_SOLIDS,
  type CameraSolid,
  type Point,
} from './cameraSolids';
import { createFlightFrame, planFlight, type CameraPose, type FlightPlan } from './flightPlan';

const views = CAMERA_PRESETS.map((p) => ({
  name: p.name,
  pose: { eye: p.position, target: p.target, fov: p.fov ?? 65 } satisfies CameraPose,
}));
const routes = views.flatMap((from) =>
  views
    .filter((to) => to !== from)
    .map((to) => ({ from, to, plan: planFlight(from.pose, to.pose) }))
);
const inside = ([x, y, z]: Point, s: CameraSolid) =>
  x > s.minX && x < s.maxX && y > s.minY && y < s.maxY && z > s.minZ && z < s.maxZ;
const pitch = (eye: Point, target: Point) =>
  (Math.atan2(target[1] - eye[1], Math.hypot(target[0] - eye[0], target[2] - eye[2])) * 180) /
  Math.PI;

describe('the way between the seven views (H1)', () => {
  it('has no frame inside a wall, a roof, a machine or a silo, and none that looks down', () => {
    expect(routes).toHaveLength(42);
    const frame = createFlightFrame();
    for (const { from, to, plan } of routes) {
      const name = `${from.name} to ${to.name}`;
      const steepest = Math.min(
        pitch(from.pose.eye, from.pose.target),
        pitch(to.pose.eye, to.pose.target)
      );
      for (let t = 0; t <= plan.seconds; t += 1 / 120) {
        const { eye, target } = plan.sample(t, frame);
        // On its way to a pane it comes nearer the wall than a flight over the yard does.
        const yard = plan.kind === 'through' ? YARD_BY_HALL : YARD_SOLIDS;
        const solids = [...HALL_SHELL, ...(isIndoors(...eye) ? HALL_SOLIDS : yard)];
        expect(
          solids.find((s) => inside(eye, s)),
          name
        ).toBeUndefined();
        expect(eye[1], name).toBeGreaterThan(3);
        // Level: never steeper than the steeper of the two views.
        expect(pitch(eye, target), name).toBeGreaterThan(steepest - 0.1);
      }
    }
  });

  it('starts at one view and ends at the other, and changes sides only while the glass melts', () => {
    const frame = createFlightFrame();
    const near = (a: Point, b: Point) => Math.hypot(...a.map((v, i) => v - b[i]));
    for (const { from, to, plan } of routes) {
      const name = `${from.name} to ${to.name}`;
      expect(near(plan.sample(0, frame).eye, from.pose.eye)).toBeLessThan(1e-6);
      expect(near(plan.sample(plan.seconds, frame).eye, to.pose.eye)).toBeLessThan(1e-6);
      expect(near(frame.target, to.pose.target)).toBeLessThan(1e-6);
      const inside = isIndoors(...from.pose.eye);
      if (inside === isIndoors(...to.pose.eye)) {
        expect(plan.kind, name).not.toBe('through');
        continue;
      }
      expect(plan.kind, name).not.toBe('fly');
      for (let t = 0; t <= plan.seconds; t += 1 / 60)
        expect(isIndoors(...plan.sample(t, frame).eye), name).toBe(t < plan.cutAt === inside);
    }
  });

  it('goes through a pane without a jolt: one place, one heading, one speed on both sides', () => {
    const through = routes.filter(({ plan }) => plan.kind === 'through');
    // The three yards nearest and the three floors, but for the ways the silos and the length shut.
    expect(through.length).toBeGreaterThanOrEqual(18);
    const at = (plan: FlightPlan, t: number) => {
      const { eye, target } = plan.sample(t, createFlightFrame());
      return { eye, yaw: Math.atan2(target[0] - eye[0], target[2] - eye[2]) };
    };
    const step = 1e-3;
    for (const { from, to, plan } of through) {
      const name = `${from.name} to ${to.name}`;
      const [a, b, c, d] = [-2, -1, 0, 1].map((n) => at(plan, plan.cutAt + n * step));
      const gone = c.eye.map((v, i) => v - b.eye[i]);
      expect(Math.hypot(...gone), name).toBeLessThan(6);
      expect(Math.abs(Math.sin(c.yaw - b.yaw)), name).toBeLessThan(0.01);
      const before = b.eye.map((v, i) => (v - a.eye[i]) / step);
      const after = d.eye.map((v, i) => (v - c.eye[i]) / step);
      expect(Math.hypot(...after) / Math.hypot(...before), name).toBeCloseTo(1, 1);
      // It goes on the way it was going.
      const dot = before.reduce((sum, v, i) => sum + v * gone[i], 0);
      expect(dot / Math.hypot(...before) / Math.hypot(...gone), name).toBeGreaterThan(0.99);
    }
  });

  it('takes longer over a longer way', () => {
    const over = (distance: number) =>
      planFlight(
        { eye: [-70, 40, 130], target: [-70, 30, 90], fov: 50 },
        { eye: [-70 + distance, 40, 130], target: [-70 + distance, 30, 90], fov: 50 }
      );
    expect(over(30).kind).toBe('fly');
    expect(over(90).seconds).toBeGreaterThan(over(30).seconds + 0.5);
  });
});
