import { describe, expect, it } from 'vitest';
import { SEATED_EYE } from '../../stores/wheelchairMode';
import { walkingCollides } from '../../utils/firstPersonSpawn';
import { moveWalkingPosition } from '../../utils/stepFreeNavigation';
import { ARRIVAL, LINES, MILL_STAND, WAIT, liftInTheWay, type Lift, type Spot } from './welcomeWay';
import { Welcomer, type Visitor } from './welcomer';

const flat = () => 0;
const DT = 1 / 60;

/** A newcomer who walks after the welcomer, and stops where told. */
function follow(
  pace: (seconds: number, visitor: Visitor) => number,
  seconds: number,
  see?: (guide: Welcomer, visitor: Visitor, second: number) => void,
  keeps = 0.7,
  held?: (second: number) => boolean,
  still = false
) {
  const guide = new Welcomer(false, flat);
  const visitor: Visitor = { active: true, x: ARRIVAL[0], z: ARRIVAL[1] };
  const way = [...LINES.outside.points.slice(0, -6), ...LINES.inside.points.slice(8)];
  let next = 0;
  for (let s = 0; s < seconds; s += DT) {
    let step = pace(s, visitor) * DT;
    const [gx, gz] = [guide.state.x, guide.state.z];
    while (step > 0 && next < way.length) {
      const [dx, dz] = [way[next][0] - visitor.x, way[next][1] - visitor.z];
      const long = Math.hypot(dx, dz);
      if (long < 0.05) {
        next++;
        continue;
      }
      const go = Math.min(step, long);
      const [nx, nz] = [visitor.x + (dx / long) * go, visitor.z + (dz / long) * go];
      // Personal space, or more for the shy: nobody walks through them.
      if (Math.hypot(nx - gx, nz - gz) < keeps && Math.hypot(gx - visitor.x, gz - visitor.z) > 0.6)
        break;
      visitor.x = nx;
      visitor.z = nz;
      step -= go;
    }
    guide.step(DT, visitor, held?.(s), false, still);
    see?.(guide, visitor, s);
  }
  return { guide, visitor };
}
const hall = (z: number) => (z < 50 ? 1.4 : 2.7);

describe('the way the welcomer shows (C16)', () => {
  it('is clear of every wall, post and machine, on foot and on wheels', () => {
    for (const { points } of Object.values(LINES)) {
      const blocked = points.filter(([x, z]) => walkingCollides(x, z));
      expect(blocked).toEqual([]);
      const chair = { x: points[0][0], y: SEATED_EYE, z: points[0][1] };
      for (const [x, z] of points)
        moveWalkingPosition(
          chair,
          x - chair.x,
          z - chair.z,
          128,
          true,
          SEATED_EYE,
          walkingCollides,
          1.4,
          true
        );
      const [x, z] = points[points.length - 1];
      expect(Math.hypot(chair.x - x, chair.z - z)).toBeLessThan(0.8);
    }
  });

  it('keeps out of the forklift at work, and lets one go by that turns', () => {
    const at = (x: number, dirX: number, dirZ: number): Lift => ({ x, z: 42, dirX, dirZ });
    // Standing or driving on its lane, wherever on it, its body is never met.
    for (const lift of [at(-16, -1, 0), at(-12, 1, 0), at(-6, 1, 0), at(8, -1, 0)])
      for (const [x, z] of LINES.inside.points)
        expect(liftInTheWay(x, z, -Math.PI / 2, lift, true)).toBe(false);
    expect(liftInTheWay(3, 43.35, -Math.PI / 2, at(0, 0, 1), false)).toBe(true);
    expect(liftInTheWay(3, 43.35, -Math.PI / 2, at(0, 0, 1), true)).toBe(true);
    expect(liftInTheWay(-1.5, 43.35, -Math.PI / 2, at(0, 0, 1), false)).toBe(false);
  });
});

describe('the welcomer', () => {
  it('waits for a newcomer, and only for one on foot', () => {
    const guide = new Welcomer(false, flat);
    for (let s = 0; s < 20; s += DT) guide.step(DT, { active: false, x: 0, z: 0 });
    expect([guide.stage, guide.gesture]).toEqual(['waiting', 'none']);
    expect([guide.state.x, guide.state.z]).toEqual([...WAIT]);
  });

  it('waves, leads to the first mill holding the door, and is met once', () => {
    const seen: string[] = [];
    let behind = 0;
    let steps = 0;
    const { guide } = follow(
      (s, v) => (s < 3 ? 0 : hall(v.z)),
      190,
      ({ stage, gesture, state, walker, distance }) => {
        const now = `${stage}:${gesture}`;
        if (seen[seen.length - 1] !== now) seen.push(now);
        if (stage === 'leading' && walker.travelling) {
          steps++;
          if (distance > 11) behind++;
        }
        expect(Number.isFinite(state.x + state.z + state.yaw)).toBe(true);
      }
    );
    expect(seen.slice(0, 3)).toEqual(['waiting:none', 'waiting:wave', 'leading:way']);
    expect(seen).toContain('door:door');
    expect(seen).toContain('mill:mill');
    expect(seen.indexOf('door:door')).toBeLessThan(seen.indexOf('mill:mill'));
    expect(behind / steps).toBeLessThan(0.05);
    expect(guide.met).toBe(true);
  });

  it('points with one hand until it comes down, though they turn to go', () => {
    let side = 0;
    follow(
      (s, v) => (s < 3 ? 0 : hall(v.z)),
      12,
      ({ gesture, gestureAt, gestureTurn }) => {
        if (gesture !== 'way' || gestureAt > 2) side = 0;
        else {
          side ||= Math.sign(gestureTurn);
          expect(Math.sign(gestureTurn)).toBe(side);
        }
      }
    );
  });

  it('stops within a few steps when the newcomer stops, turns, and goes on with them', () => {
    let stoodAt: Spot | null = null;
    let facing = 0;
    const { guide } = follow(
      (s, v) => (s < 3 || (s > 9 && s < 22) ? 0 : hall(v.z)),
      34,
      (g, v, s) => {
        if (s < 14 || s > 21.9) return;
        stoodAt ??= [g.state.x, g.state.z];
        expect(Math.hypot(g.state.x - stoodAt[0], g.state.z - stoodAt[1])).toBeLessThan(0.02);
        facing = Math.cos(g.state.yaw - Math.atan2(v.x - g.state.x, v.z - g.state.z));
      }
    );
    expect(stoodAt).not.toBeNull();
    expect(facing).toBeGreaterThan(0.75);
    expect(Math.hypot(guide.state.x - stoodAt![0], guide.state.z - stoodAt![1])).toBeGreaterThan(8);
  });

  it('never slides a planted boot or jumps, through every stop and change of pace', () => {
    let before: { x: number; z: number; feet: { x: number; z: number; swing: number }[] } | null =
      null;
    let slid = 0;
    let jumped = 0;
    follow(
      (s, v) => (s < 3 || s % 17 > 13 ? 0 : hall(v.z) * (s % 11 > 6 ? 0.6 : 1)),
      150,
      ({ state }) => {
        const feet = state.feet.map(({ x, z, swing }) => ({ x, z, swing }));
        if (before) {
          jumped = Math.max(jumped, Math.hypot(state.x - before.x, state.z - before.z));
          feet.forEach((foot, i) => {
            const was = before!.feet[i];
            const moved = Math.hypot(foot.x - was.x, foot.z - was.z);
            if (foot.swing === 0 && was.swing === 0) slid = Math.max(slid, moved);
            else jumped = Math.max(jumped, moved / 2.6);
          });
        }
        before = { x: state.x, z: state.z, feet };
      }
    );
    expect(slid).toBeLessThan(0.004);
    expect(jumped).toBeLessThan(0.06);
  });

  it('lets a newcomer wander off, and is by the front door afterwards', () => {
    const guide = new Welcomer(false, flat);
    const visitor = { active: true, x: 33, z: 97 };
    for (let s = 0; s < 40; s += DT) {
      if (s > 3) visitor.z = Math.max(60, visitor.z - 2.2 * DT);
      guide.step(DT, visitor);
    }
    visitor.x = -40;
    for (let s = 0; s < 90; s += DT) guide.step(DT, visitor, false, true);
    expect([guide.stage, guide.met]).toEqual(['home', true]);
    // Known again: one hand up for each coming, not a second wave at the gate.
    const hellos: number[] = [];
    let was = 'none';
    for (let s = 0; s < 200; s += DT) {
      visitor.x = s % 100 < 80 ? 0 : 33.4;
      visitor.z = 58;
      guide.step(DT, visitor);
      if (guide.gesture === 'hello' && was !== 'hello') hellos.push(s);
      was = guide.gesture;
    }
    expect(hellos).toHaveLength(2);
    expect(guide.stage).toBe('home');
  });

  it('shows somebody the mill who always keeps three metres behind, past a forklift or two', () => {
    const passes = (s: number) => s % 40 > 20 && s % 40 < 24;
    const { guide } = follow((s, v) => (s < 3 ? 0 : hall(v.z)), 240, undefined, 3, passes);
    expect([guide.leg, guide.met]).toEqual(['inside', true]);
  });

  it('still shows the way after a long stop in their sight', () => {
    const { guide } = follow((s, v) => (s < 3 || (s > 9 && s < 90) ? 0 : hall(v.z)), 260);
    expect([guide.leg, guide.met]).toEqual(['inside', true]);
  });

  it('ends there with less motion too, for somebody close or shy', () => {
    for (const keeps of [0.7, 3]) {
      const pace = (s: number, v: Visitor) => (s < 3 ? 0 : hall(v.z));
      const { guide } = follow(pace, 260, undefined, keeps, undefined, true);
      expect([keeps, guide.leg, guide.met]).toEqual([keeps, 'inside', true]);
    }
  });

  it('ends at the first mill for somebody slow as well', () => {
    const { guide } = follow((s) => (s < 6 ? 0 : 0.7), 240);
    expect(guide.leg === 'inside' && guide.met).toBe(true);
    expect(LINES.inside.points[LINES.inside.points.length - 1]).toEqual(MILL_STAND);
  });
});
