/** One walk, planned whole (C2): prints stay put, nothing jumps, any order of asking. */
import { describe, expect, it } from 'vitest';
import {
  createWalkState,
  turnBetween,
  turnSeconds,
  WALK_SPEED,
  WalkPlan,
  type Standing,
  type WalkOptions,
  type WalkState,
  type WayPoint,
} from '../footsteps';
import { WALK_STYLES, walkStyleOf } from '../walkStyles';

const styled = (id = 'mill-supervisor') => walkStyleOf(id);
/** A timetable at the walking speed through these corners. */
function timetable(
  corners: readonly (readonly [number, number])[],
  speed = WALK_SPEED
): WayPoint[] {
  let at = 0;
  return corners.map(([x, z], i) => {
    if (i) at += Math.hypot(x - corners[i - 1][0], z - corners[i - 1][1]) / speed;
    return { x, y: 0, z, at };
  });
}
const plan = (
  corners: readonly (readonly [number, number])[],
  from: Standing,
  to: Standing,
  more: Partial<WalkOptions> = {}
) => new WalkPlan({ points: timetable(corners), from, to, style: styled(), ...more });

const WAYS: Record<string, WalkPlan> = {
  'desk to bench, about turn': plan(
    [
      [0, 0],
      [0, 0.85],
      [-21, 0.85],
      [-21, -46],
      [-23.4, -46],
    ],
    { yaw: Math.PI },
    { yaw: Math.PI / 2, seat: true }
  ),
  'three metres': plan(
    [
      [0, 0],
      [3, 0],
    ],
    { yaw: -Math.PI / 2 },
    { yaw: 0 }
  ),
  'nine tenths': plan(
    [
      [0, 0],
      [0, 0.9],
    ],
    { yaw: 1 },
    { yaw: 2 }
  ),
  'a turn alone': plan(
    [
      [0, 0],
      [0, 0],
    ],
    { yaw: 0 },
    { yaw: 2.4 }
  ),
  'out of a door': plan(
    [
      [0, 0],
      [4, 0],
      [4, 6],
    ],
    { yaw: null },
    { yaw: 0.4 }
  ),
  'off the bus': plan(
    [
      [0, 0],
      [2, 0],
      [2, 9],
    ],
    { yaw: null, through: true },
    { yaw: 0.4 }
  ),
  'to a fault': plan(
    [
      [0, 0],
      [0, 5],
      [7, 5],
    ],
    { yaw: Math.PI },
    { yaw: 0 },
    { free: true }
  ),
};

function each(walk: WalkPlan, visit: (state: WalkState, t: number) => void, dt = 1 / 240) {
  const state = createWalkState();
  for (let t = 0; t <= walk.seconds + 0.2; t += dt) visit(walk.sample(t, state), t);
}

describe('footsteps', () => {
  for (const [name, walk] of Object.entries(WAYS)) {
    it(`keeps every planted boot still: ${name}`, () => {
      const at = [
        { x: NaN, z: NaN, yaw: NaN },
        { x: NaN, z: NaN, yaw: NaN },
      ];
      let planted = 0;
      let swings = 0;
      each(walk, ({ feet }) => {
        const down = feet.map(({ swing }) => swing === 0);
        expect(down[0] || down[1], 'one boot is always down').toBe(true);
        feet.forEach((foot, i) => {
          if (foot.swing > 0) {
            if (!Number.isNaN(at[i].x)) swings += 1;
            at[i].x = NaN;
            return;
          }
          if (Number.isNaN(at[i].x)) Object.assign(at[i], { x: foot.x, z: foot.z, yaw: foot.yaw });
          planted += 1;
          expect(Math.hypot(foot.x - at[i].x, foot.z - at[i].z)).toBeLessThan(1e-9);
          expect(Math.abs(foot.yaw - at[i].yaw)).toBeLessThan(1e-9);
        });
      });
      expect(planted).toBeGreaterThan(100);
      expect(swings).toBeGreaterThanOrEqual(2);
    });

    it(`never jumps, and stands squarely at the end: ${name}`, () => {
      const last = createWalkState();
      let first = true;
      let fastest = 0;
      each(walk, (now, t) => {
        if (!first) {
          const dt = 1 / 240;
          expect(Math.hypot(now.x - last.x, now.z - last.z) / dt, `body ${t}`).toBeLessThan(2.2);
          expect(Math.abs(turnBetween(last.yaw, now.yaw)) / dt, `turn ${t}`).toBeLessThan(4.5);
          expect(now.stride).toBeGreaterThanOrEqual(last.stride - 1e-6);
          for (const i of [0, 1]) {
            const a = last.feet[i];
            const b = now.feet[i];
            const speed = Math.hypot(b.x - a.x, b.y + b.lift - a.y - a.lift, b.z - a.z) / dt;
            fastest = Math.max(fastest, speed);
            expect(speed, `boot ${i} at ${t}`).toBeLessThan(6.5);
            expect(Math.abs(b.pitch - a.pitch) / dt, `ankle ${t}`).toBeLessThan(16);
          }
        }
        first = false;
        Object.assign(last, now, { feet: now.feet.map((foot) => ({ ...foot })) });
      });
      expect(last.speed).toBe(0);
      const { to } = walk.options;
      if (to.yaw !== null) expect(turnBetween(last.yaw, to.yaw)).toBeCloseTo(0, 6);
      const goal = walk.options.points.at(-1)!;
      expect(Math.hypot(last.x - goal.x, last.z - goal.z)).toBeLessThan(1e-6);
      // Side by side, a foot each way of the body.
      const [l, r] = last.feet;
      expect(Math.hypot(l.x - r.x, l.z - r.z)).toBeGreaterThan(0.12);
      expect(Math.hypot(l.x - r.x, l.z - r.z)).toBeLessThan(0.32);
      expect(Math.abs((l.x + r.x) / 2 - last.x)).toBeLessThan(0.06);
    });
  }

  it('gathers way and stops gently', () => {
    for (const [name, walk] of Object.entries(WAYS)) {
      const speeds: number[] = [];
      each(walk, ({ speed }) => void speeds.push(speed), 1 / 120);
      const top = Math.max(...speeds);
      if (top < 0.3 || walk.options.from.through) continue;
      const set = speeds.findIndex((speed) => speed > 0.02);
      const full = speeds.findIndex((speed) => speed > top * 0.95);
      expect((full - set) / 120, name).toBeGreaterThan(0.3);
      const stopping = speeds.length - 1 - [...speeds].reverse().findIndex((s) => s > top * 0.95);
      const stopped = speeds.length - 1 - [...speeds].reverse().findIndex((s) => s > 0.02);
      expect((stopped - stopping) / 120, name).toBeGreaterThan(0.3);
    }
  });

  it('gives the same body in whatever order the moments are asked for', () => {
    const walk = WAYS['desk to bench, about turn'];
    const shown = (t: number) => JSON.stringify(walk.sample(t, createWalkState()));
    const times = Array.from({ length: 60 }, (_, i) => (i * walk.seconds) / 59);
    const forward = times.map(shown);
    const back = [...times].reverse().map(shown).reverse();
    expect(back).toEqual(forward);
    expect(JSON.stringify(new WalkPlan(walk.options).sample(9.3, createWalkState()))).toBe(
      shown(9.3)
    );
  });

  it('keeps the timetable: only the turns are outside it', () => {
    const walk = WAYS['desk to bench, about turn'];
    const basis = walk.options.points.at(-1)!.at;
    expect(walk.seconds).toBeCloseTo(basis + walk.early + walk.late, 6);
    const state = createWalkState();
    // Half way along, within a step of where a steady walker would be.
    const middle = walk.way.at(basis / 2, { x: 0, y: 0, z: 0, yaw: 0 });
    walk.sample(walk.early + basis / 2, state);
    expect(Math.hypot(state.x - middle.x, state.z - middle.z)).toBeLessThan(0.1);
    // A dwell with nothing to lend: the other one lends the turn instead.
    const corners = walk.options.points.map(({ x, z }) => [x, z] as const);
    const held = plan(corners, { yaw: Math.PI, spare: false }, { yaw: Math.PI / 2 });
    expect(held.early).toBeCloseTo(0, 9);
    expect(held.late).toBeCloseTo(walk.early + walk.late, 6);
  });

  it('opens a turn with the foot on that side, and crosses no legs', () => {
    for (const by of [-3, -1.5, 1.5, 3]) {
      const walk = plan(
        [
          [0, 0],
          [0, 0],
        ],
        { yaw: 0.3 },
        { yaw: 0.3 + by }
      );
      expect(walk.seconds).toBeCloseTo(turnSeconds(by), 6);
      let first = -1;
      each(walk, ({ feet, yaw, x, z }) => {
        if (first < 0) first = feet.findIndex(({ swing }) => swing > 0);
        // Each boot stays on its own side of the body.
        const side = (i: number) =>
          (feet[i].x - x) * Math.cos(yaw) - (feet[i].z - z) * Math.sin(yaw);
        expect(side(0) - side(1)).toBeGreaterThan(0.02);
      });
      expect(first).toBe(by > 0 ? 0 : 1);
    }
  });

  it('cuts a walk short without moving a step already taken', () => {
    const out = WAYS['to a fault'];
    const stop = 5;
    const short = plan(
      [
        [0, 0],
        [0, 5],
        [1.6, 5],
      ],
      { yaw: Math.PI },
      { yaw: -Math.PI / 2 },
      { free: true, walked: stop }
    );
    const a = createWalkState();
    const b = createWalkState();
    for (let t = 0; t <= stop; t += 0.1) {
      out.sample(t, a);
      short.sample(t, b);
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(1e-3);
      expect(Math.abs(a.stride - b.stride)).toBeLessThan(1e-4);
    }
  });

  it('gives everybody a walk of their own, the same every day', () => {
    const steps = new Set<number>();
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];
    for (const id of ids) {
      const style = walkStyleOf(id);
      expect(walkStyleOf(id)).toBe(style);
      steps.add(style.step);
      // Shorter than the old shared stride at the same speed: 0.77 m.
      expect(style.step).toBeLessThan(0.75);
      expect(style.step).toBeGreaterThan(0.56);
    }
    expect(steps.size).toBe(ids.length);
    expect(new Set(ids.map((id) => walkStyleOf(id).name)).size).toBeGreaterThan(2);
    expect(Object.keys(WALK_STYLES)).toHaveLength(4);
  });
});
