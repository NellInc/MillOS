/** B4: the packer's vacuum, its wand and the floor it goes over. */
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => window.history.replaceState({}, '', '/?terms=B4'));

import {
  VACUUM_AT,
  VACUUM_AWAY_TASK,
  VACUUM_SPELLS,
  VACUUM_START,
  VACUUM_TASK,
  VACUUM_USER,
} from '../../constants/packingVacuum';
import { hallWalkingSolidAt } from '../../constants/hallWalkingSolids';
import {
  COMMUNITY_ROSTER,
  sampleCommunityPerson,
  type CommunityPerson,
} from '../../simulation/communityLife';
import { createVacuumCue, sampleWand, stepVacuum, WAND } from './vacuumWork';

const spot = () => ({ x: 0, y: 0, z: 0 });

describe('the vacuum on the packing floor', () => {
  it('keeps the wand its length, its nozzle on the floor and both hands within reach', () => {
    const cue = createVacuumCue();
    const before = spot();
    for (let t = 0; t < 40; t += 0.05) {
      sampleWand(t, true, cue.nozzle, cue.end);
      const { nozzle, end } = cue;
      expect(Math.hypot(nozzle.x - end.x, nozzle.y - end.y, nozzle.z - end.z)).toBeCloseTo(
        WAND.length,
        5
      );
      expect(nozzle.y).toBe(WAND.joint);
      if (t > 0) expect(Math.hypot(nozzle.x - before.x, nozzle.z - before.z)).toBeLessThan(0.09);
      Object.assign(before, nozzle);
      stepVacuum(cue, {
        task: VACUUM_TASK,
        x: VACUUM_SPELLS[1][0][0],
        z: VACUUM_SPELLS[1][0][2],
        hour: 11 + t / 120,
        walking: false,
        free: true,
        delta: 0.05,
        cut: true,
      });
      const ahead = 0.42 * Math.sin(cue.state.lean);
      for (const side of ['left', 'right'] as const) {
        const { x, y, z } = cue.state[side];
        const far = Math.hypot(x - (side === 'left' ? 0.17 : -0.17), y - 1.4, z - ahead);
        expect(far, `${side} at ${t.toFixed(2)}`).toBeLessThan(0.62);
      }
    }
  });

  it('never runs the floor head into a packer, its posts or a sack', () => {
    const [nozzle, end] = [spot(), spot()];
    for (const [[x, , z], turn] of VACUUM_SPELLS)
      for (let t = 0; t < 40; t += 0.1) {
        sampleWand(t, true, nozzle, end);
        const wx = x + nozzle.x * Math.cos(turn) + nozzle.z * Math.sin(turn);
        const wz = z - nozzle.x * Math.sin(turn) + nozzle.z * Math.cos(turn);
        expect(hallWalkingSolidAt(wx, wz, 0.18)?.id, `${wx.toFixed(2)}, ${wz.toFixed(2)}`).toBe(
          undefined
        );
      }
  });

  it('is taken up and hung back at its drum, and lets the hands go at once on a cut', () => {
    const cue = createVacuumCue();
    const at = { x: VACUUM_START[0], z: VACUUM_START[2], hour: 11, free: true, walking: false };
    let steps = 0;
    while (cue.weight < 1 && steps++ < 400)
      stepVacuum(cue, { ...at, task: VACUUM_TASK, delta: 1 / 60, cut: false });
    expect(steps).toBeGreaterThan(30);
    expect(steps).toBeLessThan(120);
    // An alarm: he stands still with it, the strokes stop.
    const held = cue.seconds;
    stepVacuum(cue, { ...at, hour: 11.1, free: false, task: VACUUM_TASK, delta: 1, cut: false });
    expect(cue.seconds).toBe(held);
    expect(
      stepVacuum(cue, { ...at, task: VACUUM_AWAY_TASK, delta: 1 / 60, cut: false })?.weight
    ).toBeLessThan(1);
    expect(stepVacuum(cue, { ...at, task: 'Tea', delta: 1 / 60, cut: true })).toBeUndefined();
  });

  it('is part of one packer’s day, always beside the drum and never through it', () => {
    const packer = COMMUNITY_ROSTER.find(({ id }) => id === VACUUM_USER) as CommunityPerson;
    let at = 0;
    for (let hour = 0; hour < 24; hour += 1 / 240) {
      const pose = sampleCommunityPerson(packer, hour);
      const [x, , z] = pose.position;
      if (pose.task !== VACUUM_TASK || pose.activity === 'walking') continue;
      at++;
      const far = Math.hypot(x - VACUUM_AT.x, z - VACUUM_AT.z);
      expect(far).toBeGreaterThan(VACUUM_AT.radius + 0.3);
      // The hose is 4.2 m long, and 1.4 m of it hangs.
      expect(far).toBeLessThan(2.3);
    }
    expect(at / 240).toBeGreaterThan(0.3);
  });
});
