import { beforeAll, describe, expect, it, vi } from 'vitest';

// The docks' plain paint, the lane's own dashes and the drop yard's tarmac, with finPaving on.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=finPaving'));

let apron: typeof import('./dockApronLayout');
let dashes: typeof import('./yardLaneDashes');
let ground: typeof import('./yardGroundLayout');
let wear: typeof import('./yardLaneWear');
let fine: typeof import('./groundFineLayout');
let lettering: typeof import('./dockYardDressingLayout');
let drop: typeof import('./dropYardWear');
beforeAll(async () => {
  apron = await import('./dockApronLayout');
  dashes = await import('./yardLaneDashes');
  ground = await import('./yardGroundLayout');
  wear = await import('./yardLaneWear');
  fine = await import('./groundFineLayout');
  lettering = await import('./dockYardDressingLayout');
  drop = await import('./dropYardWear');
}, 120_000);

describe('paint where lorries stand and drive (finPaving)', () => {
  it('has at most three colours in a dock, and no mark on another', () => {
    const marks = apron.DOCK_PLAIN_MARKINGS;
    expect(new Set([...marks.map((m) => m.color), apron.DOCK_PAINT.red]).size).toBeLessThan(4);
    marks.forEach((a, i) => {
      expect(a.u0).toBeGreaterThanOrEqual(apron.DOCK_PAINT_START_U);
      for (const b of marks.slice(i + 1)) {
        const across =
          Math.min(a.x + a.width / 2, b.x + b.width / 2) -
          Math.max(a.x - a.width / 2, b.x - b.width / 2);
        const along = Math.min(a.u1, b.u1) - Math.max(a.u0, b.u0);
        expect(Math.min(across, along), `${a.id} over ${b.id}`).toBeLessThan(1e-6);
      }
    });
  });

  it('lays every dash on the lane, half a metre and more from any island', () => {
    const all = dashes.yardLaneDashes();
    expect(all.length).toBeGreaterThanOrEqual(8);
    expect(all.length).toBeLessThanOrEqual(10);
    for (const dash of all)
      for (const [x, z] of dash) {
        expect(ground.shippingLaneDistance(x, z), `${x}, ${z}`).toBeLessThan(-0.6);
        // The card reader's island beside the weighbridge.
        const reader = Math.hypot(
          Math.max(0, 17.25 - x, x - 19.55),
          Math.max(0, 97.7 - z, z - 102.3)
        );
        expect(reader).toBeGreaterThan(0.5);
        expect(x > fine.WEIGHED.minX && x < fine.WEIGHED.maxX && z > fine.WEIGHED.minZ).toBe(false);
      }
  });

  it('keeps TRUCK STAGING on one surface, clear of the tarmac', () => {
    for (const [words, shunt] of [
      [lettering.SHIPPING_STAGING_LETTERING, true],
      [lettering.TRUCK_STAGING_LETTERING, false],
    ] as const) {
      const half = (words.text.length * 0.66 * words.fontSize) / 2;
      for (let x = words.x - half; x <= words.x + half; x += 0.25)
        for (const z of [words.z - words.fontSize * 0.45, words.z + words.fontSize * 0.45])
          expect(ground.shippingLaneDistance(x, z, shunt), `${x}, ${z}`).toBeGreaterThan(0.1);
    }
  });

  it('paves the drop yard with the road’s own tarmac, and wears each bay in its own way', () => {
    for (let x = -87.2; x < -68.4; x += 0.5)
      for (let z = 20.5; z < 60; z += 0.5)
        expect(ground.shippingLaneDistance(x, z), `${x}, ${z}`).toBeLessThan(0);
    // Nothing of it reaches the receiving side, which has no drop yard.
    const back = ground.yardLaneLoops('receiving').flat();
    expect(back.every(([, z]) => z < -48)).toBe(true);
    const strips = wear.yardLaneWear('shipping');
    const oil = (x: number) =>
      strips
        .filter(
          (s) =>
            typeof s.tone === 'number' &&
            s.tone < 0.01 &&
            s.points.every(([px, pz]) => Math.abs(px - x) < 2 && pz < 48 && pz > 36)
        )
        .reduce((sum, s) => sum + s.strength, 0);
    const [west, middle, east] = drop.DROP_BAYS.map((bay) => oil(bay.x));
    expect(middle).toBeGreaterThan(east * 1.3);
    expect(east).toBeGreaterThan(west * 1.3);
    expect(
      wear.yardLaneWear('receiving').some((s) => s.points.some(([x, z]) => x < -60 && z < 50))
    ).toBe(false);
  });
});
