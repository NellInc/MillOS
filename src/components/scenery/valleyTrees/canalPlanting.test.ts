import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CANAL_VERGE } from '../../../constants/publicRealmLayout';
import { DRAINAGE_MILL, drainageMillSolids } from '../../../constants/drainageMill';
import { getWindmillAngularSpeed } from '../../../simulation/ambientWorld';
import { WALKING_OBSTACLES } from '../../../utils/walkingObstacles';
import { treeSiteClear } from '../../exterior/ExteriorVegetation';
import { clearOfSightlines } from '../../exterior/floraPlanting';
import { publicRealmHardstandClear } from '../../exterior/LandscapeDressing';
import { getExistingWorldTreeXZ } from '../../exterior/ProcFloraDressing';
import { CANAL_LIMES, CANAL_POLLARDS } from './CanalPlanting';
import {
  buildMillBanks,
  buildMillBody,
  buildMillSails,
  buildMillWater,
  buildScoopWheel,
} from './drainageMillShape';
import { KIND_SIZE } from './placing';

const box = (g: THREE.BufferGeometry) => g.boundingBox!;
const triangles = (g: THREE.BufferGeometry) => g.getAttribute('position').count / 3;
const { position: MILL } = DRAINAGE_MILL;

describe("the canal's limes and pollard willows (art entry E2)", () => {
  it('is a row of one kind and one age', () => {
    expect(CANAL_LIMES).toHaveLength(8);
    for (let i = 1; i < CANAL_LIMES.length; i++) {
      const step = CANAL_LIMES[i].position[2] - CANAL_LIMES[i - 1].position[2];
      expect(step).toBeGreaterThan(8.5);
      expect(step).toBeLessThan(9.5);
    }
    for (const { position, scale } of CANAL_LIMES) {
      expect(Math.abs(position[0] + 133.2)).toBeLessThan(0.2);
      expect(Math.abs(scale![1] - 0.9)).toBeLessThan(0.05);
    }
  });

  it('keeps every trunk off paths, walls, water, fittings, other trees and the set views', () => {
    const others = getExistingWorldTreeXZ();
    for (const { position, kind, scale } of [...CANAL_LIMES, ...CANAL_POLLARDS]) {
      const [x, , z] = position;
      const [reach, height] = KIND_SIZE[kind!];
      const label = `${kind} at ${x}, ${z}`;
      expect(treeSiteClear(x, z, 1), label).toBe(true);
      expect(publicRealmHardstandClear(x, z, 0.8), label).toBe(true);
      expect(clearOfSightlines(x, z, height * scale![1], reach * scale![0]), label).toBe(true);
      for (const o of WALKING_OBSTACLES)
        expect(
          x > o.minX - 0.8 && x < o.maxX + 0.8 && z > o.minZ - 0.8 && z < o.maxZ + 0.8,
          `${label} in ${o.id}`
        ).toBe(false);
      for (const [name, v] of Object.entries(CANAL_VERGE))
        expect(Math.hypot(x - v.x, z - v.z), `${label} by ${name}`).toBeGreaterThan(1.6);
      for (const [ox, oz] of others)
        expect(Math.hypot(x - ox, z - oz), `${label} by a tree`).toBeGreaterThan(5);
    }
  });
});

describe('the drainage mill', () => {
  const body = buildMillBody(),
    sails = buildMillSails(),
    wheel = buildScoopWheel(),
    water = buildMillWater();

  it('stands clear of paths, trees, walls and the set views', () => {
    const solids = drainageMillSolids();
    const others = [
      ...getExistingWorldTreeXZ(),
      ...CANAL_POLLARDS.map((t) => [t.position[0], t.position[2]]),
    ];
    for (const s of solids)
      for (let x = s.minX; x <= s.maxX; x += 0.5)
        for (let z = s.minZ; z <= s.maxZ; z += 0.5) {
          expect(publicRealmHardstandClear(x, z, 0.6), `${s.id} ${x}, ${z}`).toBe(true);
          expect(treeSiteClear(x, z, 0.5), `${s.id} ${x}, ${z}`).toBe(true);
        }
    // With E2 on the mill's own solids are in the list too.
    const standing = WALKING_OBSTACLES.filter((o) => !solids.some((s) => s.id === o.id));
    expect(standing.length).toBeGreaterThan(100);
    for (const s of solids)
      for (const o of standing)
        expect(
          s.maxX + 0.9 > o.minX &&
            s.minX - 0.9 < o.maxX &&
            s.maxZ + 0.9 > o.minZ &&
            s.minZ - 0.9 < o.maxZ,
          `${s.id} by ${o.id}`
        ).toBe(false);
    expect(clearOfSightlines(MILL[0], MILL[2], 11.5, 4.6)).toBe(true);
    for (const [x, z] of others) {
      const drainZ = MILL[2] + DRAINAGE_MILL.wheel.z;
      const onDrain = x > MILL[0] - 16 && x < MILL[0] && Math.abs(z - drainZ) < 2;
      expect(onDrain, `tree ${x}, ${z}`).toBe(false);
      expect(Math.hypot(x - MILL[0], z - MILL[2]), `tree ${x}, ${z}`).toBeGreaterThan(6.4);
    }
  });

  it('turns its sails clear of the ground, the walker and its own tower', () => {
    const { hub, sail } = DRAINAGE_MILL;
    const lowest = hub.y - sail * Math.cos(hub.rise);
    expect(lowest).toBeGreaterThan(2.3);
    // The sweep's plane against the tower's outline, all the way down.
    for (let y = lowest; y < 6; y += 0.2) {
      const sweep = hub.out + (hub.y - y) * Math.tan(hub.rise);
      const p = body.getAttribute('position');
      const [c, s] = [Math.cos(DRAINAGE_MILL.capYaw), Math.sin(DRAINAGE_MILL.capYaw)];
      for (let i = 0; i < p.count; i += 3)
        if (Math.abs(p.getY(i) - y) < 0.15)
          expect(p.getX(i) * c + p.getZ(i) * s, `at ${y}`).toBeLessThan(sweep - 0.16);
    }
    expect(box(sails).max.y).toBeCloseTo(sail, 1);
  });

  it('dips its wheel in the drain and lifts the water', () => {
    const { wheel: w, drain, race } = DRAINAGE_MILL;
    expect(w.y - w.radius * 1.03).toBeLessThan(drain.water - 0.1);
    expect(race.water).toBeGreaterThan(drain.water);
    expect(box(wheel).max.z).toBeLessThan(race.half);
    expect(box(water).max.y).toBeCloseTo(race.water);
    // Whole turns of both when the clock's angle wraps at fifty of the sails'.
    expect((50 * DRAINAGE_MILL.gearing) % 1).toBeCloseTo(0);
    expect(getWindmillAngularSpeed(0)).toBe(0);
  });

  it('is three moving pieces, its banks and a sheet of water, inside what a frame can spare', () => {
    const banks = buildMillBanks();
    expect(triangles(banks)).toBeLessThan(6500);
    expect(triangles(body)).toBeLessThan(9500);
    expect(triangles(sails)).toBeLessThan(2200);
    expect(triangles(wheel)).toBeLessThan(900);
    for (const g of [body, banks, sails, wheel, water]) {
      expect(g.getAttribute('position').count).toBeLessThan(32_767);
      for (const name of ['position', 'normal', 'color'])
        expect(g.getAttribute(name).array.every(Number.isFinite), `${g.name} ${name}`).toBe(true);
    }
    expect(buildMillBody().getAttribute('position').array).toEqual(
      body.getAttribute('position').array
    );
  });

  it('stops a walker only when E2 is on', async () => {
    const obstacles = async (e2: 0 | 1) => {
      vi.resetModules();
      const terms = await import('../../../runtime/visualTerms');
      await import('../../../runtime/artSwitches');
      terms.setVisualTerm('artE2', e2);
      return (await import('../../../utils/walkingObstacles')).WALKING_OBSTACLES;
    };
    const off = await obstacles(0),
      on = await obstacles(1);
    expect(off.some((o) => o.id.startsWith('drainage-mill'))).toBe(false);
    expect(on.filter((o) => o.id.startsWith('drainage-mill'))).toHaveLength(5);
    expect(on.length).toBe(off.length + 5);
  }, 60_000);
});
