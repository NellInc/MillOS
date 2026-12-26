import { describe, expect, it } from 'vitest';
import { STAFF_TEA_TABLE } from '../../constants/flourLab';
import { TEA_ROOTS, TEA_SEATS, type TeaSeat } from '../../constants/teaBreak';
import { createFlourTestState } from '../workers/flourTest';
import { mugPose, type MugPose } from '../workers/sip';
import { TEAPOT } from './staffTeaSizes';
import {
  partyMoment,
  potAt,
  TEA_DRINKERS,
  TEA_POURS,
  TEA_SCRIPT_SECONDS,
  teaLevel,
  teaMoment,
} from './teaParty';

const ALL = { w: true, n: true, e: true, s: true };
const world = (seat: TeaSeat, x: number, z: number) => {
  const { x: rx, z: rz, yaw } = TEA_ROOTS[seat];
  return [rx + x * Math.cos(yaw) + z * Math.sin(yaw), rz - x * Math.sin(yaw) + z * Math.cos(yaw)];
};
const at = (seat: TeaSeat, t: number, who = ALL) => {
  const moment = teaMoment(createFlourTestState());
  partyMoment(moment, seat, t, who);
  return moment;
};

describe('tea at the round table', () => {
  it('has somebody drink in every half minute of it', () => {
    for (let from = 0; from + 30 <= TEA_SCRIPT_SECONDS; from += 1) {
      let drinks = 0;
      for (const seat of TEA_SEATS)
        for (let t = from; t < from + 30; t += 0.25) {
          const { mug } = at(seat, t);
          if (Math.abs(mug.y + 0.092 - TEA_DRINKERS[seat].lips.y) < 0.05) drinks++;
        }
      expect(drinks, `from ${from} s`).toBeGreaterThan(4);
    }
  });

  it('pours over the mug that is held under the spout', () => {
    const pot: MugPose = mugPose();
    for (const [seat, [from, to]] of Object.entries(TEA_POURS) as [TeaSeat, [number, number]][])
      for (let t = from + 0.1; t < to - 0.1; t += 0.2) {
        potAt(pot, t);
        const [out, up] = TEAPOT.tip;
        const spout = world(
          's',
          pot.x - pot.hx * out + pot.ux * up,
          pot.z - pot.hz * out + pot.uz * up
        );
        const { mug } = at(seat, t);
        const [mx, mz] = world(seat, mug.x, mug.z);
        expect(Math.hypot(spout[0] - mx, spout[1] - mz), `${seat} at ${t}`).toBeLessThan(0.03);
        expect(pot.y - pot.hy * out + pot.uy * up).toBeGreaterThan(mug.y + 0.1);
      }
  });

  it('keeps every mug on the table and clear of the others while it stands', () => {
    const [cx, , cz] = STAFF_TEA_TABLE.centre;
    for (let t = -5; t < TEA_SCRIPT_SECONDS + 5; t += 0.5) {
      const standing = TEA_SEATS.flatMap((seat) => {
        const { mug } = at(seat, t);
        return mug.y < STAFF_TEA_TABLE.height + 0.001 ? [world(seat, mug.x, mug.z)] : [];
      });
      standing.forEach(([x, z], i) => {
        expect(Math.hypot(x - cx, z - cz) + 0.04).toBeLessThan(STAFF_TEA_TABLE.radius);
        for (const [ox, oz] of standing.slice(i + 1))
          expect(Math.hypot(x - ox, z - oz)).toBeGreaterThan(0.1);
      });
    }
  });

  it('has no laugh without the teller and full mugs without the pourer', () => {
    expect(at('e', 29).smile).toBeGreaterThan(0.9);
    expect(at('e', 29, { ...ALL, n: false }).smile).toBe(0);
    expect(teaLevel('w', 0, ALL)).toBeLessThan(0.1);
    expect(teaLevel('w', 0, { ...ALL, s: false })).toBeGreaterThan(0.9);
  });
});
