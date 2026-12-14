import { expect, it } from 'vitest';
import { HARVEST_CIRCUIT, sampleFarmHarvest } from '../farmHarvest';

it('cuts eight strips in order, clears the scarecrow and returns continuously on the headland', () => {
  const passes = new Set<number>();
  let last = sampleFarmHarvest(9.5);
  let clearance = Infinity;
  let maxStep = 0;
  let maxZ = -Infinity;
  let minGain = Infinity;
  for (let i = 1; i < 2400; i++) {
    const p = sampleFarmHarvest(9.5 + i / 1200);
    if (p.cutting) passes.add(p.pass);
    maxStep = Math.max(maxStep, Math.hypot(p.x - last.x, p.z - last.z));
    minGain = Math.min(minGain, p.fraction - last.fraction);
    for (const x of [-1.53, 1.53]) {
      const edgeX = p.x + x * Math.cos(p.yaw) + 2.26 * Math.sin(p.yaw);
      const edgeZ = p.z - x * Math.sin(p.yaw) + 2.26 * Math.cos(p.yaw);
      maxZ = Math.max(maxZ, edgeZ);
      clearance = Math.min(clearance, Math.hypot(edgeX, edgeZ));
    }
    last = p;
  }
  expect([...passes]).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  expect(maxStep).toBeLessThan(0.14);
  expect(minGain).toBeGreaterThanOrEqual(0);
  expect(maxZ).toBeLessThan(13.3);
  expect(clearance).toBeGreaterThan(1.2);
  expect(last.distance).toBeCloseTo(HARVEST_CIRCUIT, 0);
  expect(last.growth).toBe(1);
  const start = sampleFarmHarvest(11.5);
  expect(Math.hypot(last.x - start.x, last.z - start.z)).toBeLessThan(0.1);
  expect(start.fraction).toBe(0);
});

it('separates the last cut from the return, new shoots and the next completion across midnight', () => {
  expect(sampleFarmHarvest(10)).toMatchObject({ cutting: true, pass: 3, completedAt: 9.25 });
  expect(sampleFarmHarvest(11.249)).toMatchObject({ fraction: 1, growth: 0, completedCycle: 4 });
  expect(sampleFarmHarvest(11.25)).toMatchObject({ fraction: 1, growth: 0, completedCycle: 5 });
  expect(sampleFarmHarvest(11.375).growth).toBeCloseTo(0.44, 1);
  expect(sampleFarmHarvest(24).completedCycle).toBe(sampleFarmHarvest(23.999).completedCycle);
  expect(sampleFarmHarvest(34).completedCycle).toBe(16);
});

it('only labels the headland return as regrowth, including when reusing a sample', () => {
  const field = sampleFarmHarvest(10);
  expect(field).toMatchObject({ pass: 3, returning: false });
  expect(sampleFarmHarvest(11 + 22 / 60, field).returning).toBe(true);
  expect(sampleFarmHarvest(11.5, field)).toMatchObject({ pass: 1, returning: false });
});
