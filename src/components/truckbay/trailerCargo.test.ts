import { describe, expect, it } from 'vitest';
import { TRAILER_CARGO_SLOTS } from './hollowTrailerParts';
import {
  createOutboundMemory,
  inboundPalletShown,
  outboundBlock,
  PALLET_SETTLE_SECONDS,
  palletSettle,
  stepOutboundMemory,
  TRAILER_PALLET_KG,
  trailerPallets,
} from './trailerCargo';

describe('flour aboard a loading trailer', () => {
  it('is the load’s own kilograms in whole pallets', () => {
    expect(TRAILER_PALLET_KG).toBe(300);
    expect(trailerPallets(0)).toBe(0);
    expect(trailerPallets(299)).toBe(0);
    expect(trailerPallets(300)).toBe(1);
    expect(trailerPallets(2400)).toBe(8);
    for (const bad of [Number.NaN, -5, Number.POSITIVE_INFINITY])
      expect(trailerPallets(bad)).toBe(0);
    expect(trailerPallets(1e9)).toBe(TRAILER_CARGO_SLOTS.length);
  });

  it('counts the forklift’s pallet once: one short in the block until it is aboard', () => {
    const memory = createOutboundMemory();
    stepOutboundMemory(memory, true, false);
    expect(outboundBlock(2400) + memory.delivered).toBe(7);
    stepOutboundMemory(memory, true, true);
    expect(memory.delivered).toBe(0);
    stepOutboundMemory(memory, true, false);
    stepOutboundMemory(memory, true, false);
    expect(memory.delivered).toBe(1);
    expect(outboundBlock(2400) + memory.delivered).toBe(trailerPallets(2400));
    stepOutboundMemory(memory, false, false);
    expect(memory.delivered).toBe(0);
  });

  it('never goes back out while the doors are open', () => {
    let held = 0;
    for (const kg of [0, 900, 3000, 2999, 1200, 5400, 0]) {
      const now = outboundBlock(kg, held);
      expect(now).toBeGreaterThanOrEqual(held);
      held = now;
    }
    expect(held).toBe(TRAILER_CARGO_SLOTS.length - 1);
  });

  it('closes each new pallet up to the row ahead and stops there', () => {
    let last = palletSettle(0);
    expect(last).toBeCloseTo(0.8, 6);
    for (let age = 0.05; age <= PALLET_SETTLE_SECONDS + 0.2; age += 0.05) {
      const now = palletSettle(age);
      expect(now).toBeLessThanOrEqual(last);
      expect(last - now).toBeLessThan(0.12);
      last = now;
    }
    expect(last).toBe(0);
  });
});

describe('the supplies pallet in an arriving trailer', () => {
  it('stands there until the dock’s station draws it, and does not come back', () => {
    const memory = { taken: false };
    const none = { present: false, served: false };
    expect(inboundPalletShown(memory, false, none)).toBe(false);
    expect(inboundPalletShown(memory, true, none)).toBe(true);
    expect(inboundPalletShown(memory, true, { present: true, served: false })).toBe(false);
    expect(inboundPalletShown(memory, true, none)).toBe(false);
    expect(inboundPalletShown(memory, false, none)).toBe(false);
    expect(inboundPalletShown(memory, true, none)).toBe(true);
  });
});
