import { describe, expect, it } from 'vitest';
import { curtainSwing } from './sackCurtain';
import {
  entryDistance,
  LIFT_TAKES_X,
  LINE_END,
  LINE_PITCH,
  LINE_SACK,
  LINE_SLOTS,
  LINE_START,
  packerOfSlot,
  sackLie,
  sackPlace,
  SHIPPING_END_X,
  slotDistance,
  slotTrip,
  SLIP_ALONG,
  SPUR_X,
} from './sackPath';
import { sackLineSolids } from '../../constants/sackLineLayout';
import { FORKLIFT_CREW_SITES } from '../../constants/forkliftCrewLayout';
import { CONVEYOR_LAYOUT, SITE_LAYOUT } from '../../constants/siteLayout';

const place = () => ({ x: 0, z: 0, heading: 0 });

describe('the way a sack goes (B2)', () => {
  it('runs from inside each packer to behind the lift curtain with no jump and no sharp turn', () => {
    for (const packer of [0, 1, 2]) {
      const a = place();
      const b = place();
      expect(sackPlace(packer, entryDistance(packer) - 0.01, 0, a)).toBe(false);
      let along = entryDistance(packer) + 0.001;
      expect(sackPlace(packer, along, 0, a)).toBe(true);
      const { position } = SITE_LAYOUT.machines.packers[packer];
      expect(Math.abs(a.x - position[0])).toBeLessThan(0.6);
      expect(a.z + LINE_SACK.length / 2).toBeLessThan(position[2]);
      expect(a.z).toBeGreaterThan(position[2] - 1.035);
      while (along < LINE_END - 0.05) {
        along += 0.05;
        sackPlace(packer, along, 0, b);
        expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeLessThan(0.0501);
        const turned = Math.abs(((b.heading - a.heading + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
        expect(turned).toBeLessThan(0.08);
        Object.assign(a, b);
      }
      // It is all inside the lift when it goes.
      sackPlace(packer, LINE_END, 0, b);
      expect(b.x).toBeCloseTo(LIFT_TAKES_X, 5);
      expect(b.x + LINE_SACK.length / 2).toBeLessThan(SHIPPING_END_X + 0.75);
    }
  });

  it('spaces the sacks unevenly, and never lets two meet', () => {
    const lie = { along: 0, across: 0, yaw: 0 };
    const gaps: number[] = [];
    for (const travel of [0, 7.3, 151, 4_002.4]) {
      const at = Array.from({ length: LINE_SLOTS }, (_, slot) => {
        sackLie(slot, slotTrip(slot, travel), lie);
        return slotDistance(slot, travel) + lie.along;
      }).sort((a, b) => a - b);
      for (let i = 1; i < at.length; i++) gaps.push(at[i] - at[i - 1]);
    }
    expect(Math.min(...gaps)).toBeGreaterThan(LINE_SACK.length + 0.2);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(SLIP_ALONG * 2);
  });

  it('gives the two packers on this belt every other place, so a stopped one leaves gaps', () => {
    expect(LINE_SLOTS % 2).toBe(0);
    // PACK LINE 1 fills for the pallet line (B1).
    for (let slot = 0; slot < 9; slot++) expect(packerOfSlot(slot)).toBe(1 + (slot % 2));
    expect(LINE_PITCH).toBeGreaterThan(1.45);
    expect(LINE_PITCH).toBeLessThan(1.6);
    expect(slotDistance(0, 0)).toBe(LINE_START);
  });

  it('lies each sack the same way for the whole of its trip', () => {
    const a = { along: 0, across: 0, yaw: 0 };
    const b = { along: 0, across: 0, yaw: 0 };
    expect(sackLie(4, 2, a)).toEqual(sackLie(4, 2, b));
    expect(sackLie(4, 3, b)).not.toEqual(a);
  });

  it('lifts a curtain over a sack and lets it settle, following the sack and no clock', () => {
    expect(curtainSwing(-LINE_SACK.length)).toBe(0);
    expect(curtainSwing(0)).toBeGreaterThan(0.7);
    expect(Math.abs(curtainSwing(2))).toBeLessThan(0.01);
    for (let past = -1; past < 1.5; past += 0.01)
      expect(Math.abs(curtainSwing(past + 0.01) - curtainSwing(past))).toBeLessThan(0.13);
  });
});

describe('what the sack line stands on the floor (B2)', () => {
  it('is nothing at all with B2 off', () => {
    expect(sackLineSolids(false)).toEqual([]);
  });

  it('keeps the walkway beside the belt, the crew points and the forklift lane open', () => {
    const solids = sackLineSolids(true);
    expect(solids).toHaveLength(13);
    const { shipping } = CONVEYOR_LAYOUT;
    for (const solid of solids.slice(0, 3)) {
      // No wider than the belt they end.
      expect(solid.maxZ).toBeLessThan(shipping.position[2] + shipping.width / 2 + 0.01);
      expect(solid.minZ).toBeGreaterThan(shipping.position[2] - shipping.width / 2 - 0.01);
    }
    for (const [x, , z] of FORKLIFT_CREW_SITES.flatMap(({ crewPoint, stand }) => [
      crewPoint,
      stand,
    ])) {
      for (const solid of solids)
        expect(
          x > solid.maxX + 0.5 ||
            x < solid.minX - 0.5 ||
            z > solid.maxZ + 0.5 ||
            z < solid.minZ - 0.5
        ).toBe(true);
    }
  });
});
