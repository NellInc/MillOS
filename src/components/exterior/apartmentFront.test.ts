import * as THREE from 'three';
import { afterAll, describe, expect, it, vi } from 'vitest';

const load = async (address: string) => {
  window.history.replaceState({}, '', address);
  vi.resetModules();
  const { createApartmentDressing } = await import('./apartmentDressing');
  const { APARTMENT_FRONT, apartmentFacadeLayout } = await import('./apartmentFacadeLayout');
  return { createApartmentDressing, APARTMENT_FRONT, apartmentFacadeLayout };
};
/** How far out over the front any stone on the storeys above the porch reaches. */
const reach = (stone: THREE.BufferGeometry, from: number, to: number) => {
  const at = stone.getAttribute('position');
  let z = -Infinity;
  for (let i = 0; i < at.count; i++)
    if (at.getY(i) > from && at.getY(i) < to) z = Math.max(z, at.getZ(i));
  return z;
};

afterAll(() => {
  window.history.replaceState({}, '', '/');
  vi.resetModules();
});

describe('the front corners of the flats (A14)', () => {
  it.each([3, 4] as const)('ends every beam of the %s-storey block at its wall', async (floors) => {
    const on = await load('/?terms=A14flats');
    const { band, cornice, wall } = on.APARTMENT_FRONT;
    const { gallery, shell } = on.apartmentFacadeLayout(floors);
    const { stone } = on.createApartmentDressing(floors);
    const eaves = floors === 4 ? 13.8 : 10.3;
    // Within a hand's breadth of the front's own face at that height.
    expect(reach(stone, 4, eaves) - band).toBeLessThan(0.1);
    expect(reach(stone, eaves, 99) - cornice).toBeLessThan(0.1);
    expect(gallery.maxZ - wall).toBeLessThan(0.1);
    const off = await load('/?terms=none');
    expect(off.apartmentFacadeLayout(floors).gallery.maxZ).toBeCloseTo(shell.maxZ - 0.35, 9);
    expect(reach(off.createApartmentDressing(floors).stone, 4, eaves) - band).toBeGreaterThan(1.5);
  });
});
