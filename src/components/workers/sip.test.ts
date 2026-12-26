import { describe, expect, it } from 'vitest';
import type { TestHand } from './flourTest';
import { gripOf, heldAt, mugPose, raiseMug, SIP_SECONDS, sipAt, standMug, type Side } from './sip';

const hand = (): TestHand => ({
  x: 0,
  y: 0,
  z: 0,
  fx: 0,
  fy: 0,
  fz: 1,
  px: 0,
  py: -1,
  pz: 0,
  curl: 0,
});
const LIPS = { y: 1.2, z: 0.12 };
const sip = { reach: 0, held: 0, lift: 0, tip: 0 };

describe('one sip', () => {
  it('takes the mug from its place to the lips and back to the same place', () => {
    for (const side of [1, -1] as Side[]) {
      const mug = mugPose();
      let nearest = Infinity;
      for (let t = 0; t <= SIP_SECONDS + 0.01; t += 0.05) {
        sipAt(t, sip);
        standMug(mug, side * 0.2, 0.74, 0.5, side);
        raiseMug(mug, LIPS, side, sip.lift, sip.tip);
        // Never through the table, and in nobody's hand before the hand is there.
        expect(mug.y).toBeGreaterThanOrEqual(0.74 - 1e-9);
        if (sip.lift > 0) expect(sip.reach).toBe(1);
        if (sip.held > 0) expect(sip.reach).toBe(1);
        // The nearest point of the rim.
        const y = mug.y + mug.uy * 0.092 + mug.uz * 0.04;
        const z = mug.z + mug.uz * 0.092 - mug.uy * 0.04;
        nearest = Math.min(nearest, Math.hypot(mug.x, y - LIPS.y, z - LIPS.z));
      }
      expect(nearest).toBeLessThan(0.01);
      expect([mug.x, mug.y, mug.z]).toEqual([side * 0.2, 0.74, 0.5]);
    }
  });

  it('draws the mug in the hand that holds it, wherever the hand has come to', () => {
    const mug = mugPose();
    standMug(mug, -0.2, 0.74, 0.5, -1);
    raiseMug(mug, LIPS, -1, 0.7, 0.4);
    const h = hand();
    gripOf(h, mug, -1);
    const before = { ...mug };
    heldAt(mug, h, h, 1);
    for (const key of ['x', 'y', 'z'] as const) expect(mug[key]).toBeCloseTo(before[key], 9);
    // An arm that falls short takes the mug with it.
    heldAt(mug, h, { x: h.x, y: h.y - 0.03, z: h.z - 0.05 }, 1);
    expect(mug.y).toBeCloseTo(before.y - 0.03, 9);
    expect(mug.z).toBeCloseTo(before.z - 0.05, 9);
  });
});
