import { describe, expect, it } from 'vitest';
import {
  CANAL_CHAMBER_STOP,
  CANAL_HULL,
  CANAL_SAILINGS,
  CANAL_VOYAGE_HOURS,
  CANAL_VOYAGE_SECONDS,
  createCanalVoyageSample,
  nextCanalSailing,
  sampleCanalVoyage,
  type CanalVoyageSample,
} from './canalVoyage';
import {
  CANAL_GATES,
  CANAL_LEVELS,
  CANAL_X,
  canalEdgeX,
  GATE_LEAF_LENGTH,
  lockLeafAngle,
} from '../constants/canalLockLayout';

const HOUR = 1 / 120;
const at = (seconds: number) =>
  sampleCanalVoyage(CANAL_SAILINGS[1] + seconds * HOUR, createCanalVoyageSample());
const steps = (step: number) =>
  Array.from({ length: Math.floor(CANAL_VOYAGE_SECONDS / step) }, (_, i) => i * step);
/** Hull corners in the world, bow toward +z at yaw 0. */
const hull = (s: CanalVoyageSample) =>
  CANAL_HULL.flatMap(([along, half]) =>
    [-half, half].map((off) => ({
      x: s.x + Math.sin(s.yaw) * along + Math.cos(s.yaw) * off,
      z: s.z + Math.cos(s.yaw) * along - Math.sin(s.yaw) * off,
    }))
  );

describe('the narrowboat’s voyage', () => {
  it('is home before the next sailing, and moored at noon and through the small hours', () => {
    expect(CANAL_VOYAGE_HOURS).toBeLessThan(3.6);
    for (const hour of [0, 3, 7.9, 12, 12.1, 23.9]) {
      const s = sampleCanalVoyage(hour, createCanalVoyageSample());
      expect(s.leg, `at ${hour}`).toBe('moored');
      expect([s.lower, s.upper, s.lines, s.speed]).toEqual([0, 0, 0, 0]);
    }
    expect(nextCanalSailing(12)).toBe(12.2);
    expect(nextCanalSailing(47)).toBeCloseTo(48 + 8.2);
  });

  it('is the same boat at the same hour of any day', () => {
    const a = sampleCanalVoyage(13.37, createCanalVoyageSample());
    const b = sampleCanalVoyage(13.37 + 24 * 9, createCanalVoyageSample());
    expect(b.x).toBeCloseTo(a.x, 6);
    expect(b.yaw).toBeCloseTo(a.yaw, 6);
  });

  it('never jumps: place, heading, water, gates and lines all run on', () => {
    let before = at(0);
    for (const s of steps(0.1).slice(1)) {
      const now = at(s);
      const why = `${now.leg} at ${s.toFixed(1)} s`;
      expect(Math.hypot(now.x - before.x, now.z - before.z), why).toBeLessThan(0.16);
      expect(Math.abs(now.yaw - before.yaw), why).toBeLessThan(0.02);
      expect(Math.abs(now.water - before.water), why).toBeLessThan(0.008);
      expect(Math.abs(now.chamber - before.chamber), why).toBeLessThan(0.008);
      expect(Math.abs(now.lower - before.lower), why).toBeLessThan(0.03);
      expect(Math.abs(now.upper - before.upper), why).toBeLessThan(0.03);
      expect(Math.abs(now.lines - before.lines), why).toBeLessThan(0.05);
      expect(Math.abs(now.speed - before.speed), why).toBeLessThan(0.06);
      before = now;
    }
    const end = at(CANAL_VOYAGE_SECONDS - 1e-6);
    const home = at(-5);
    expect(end.x).toBeCloseTo(home.x, 4);
    expect(end.z).toBeCloseTo(home.z, 4);
    expect(Math.cos(end.yaw)).toBeCloseTo(1, 6);
    expect(end.lines).toBeCloseTo(0, 4);
  });

  it('opens a pair of gates only onto level water, and never both pairs', () => {
    for (const s of steps(0.25)) {
      const now = at(s);
      const why = `${now.leg} at ${s} s`;
      expect(now.lower, why).toBeGreaterThanOrEqual(0);
      expect(now.lower, why).toBeLessThanOrEqual(1);
      expect(Math.min(now.lower, now.upper), why).toBe(0);
      if (now.lower > 1e-6) expect(now.chamber, why).toBeCloseTo(CANAL_LEVELS.low, 3);
      if (now.upper > 1e-6) expect(now.chamber, why).toBeCloseTo(CANAL_LEVELS.high, 3);
      if (Math.abs(now.flow) > 1e-3) expect(now.lower + now.upper, why).toBe(0);
    }
  });

  it('keeps the hull off every wall, and the wings and bays clear all round', () => {
    let closest = Infinity;
    for (const s of steps(0.25)) {
      const now = at(s);
      for (const p of hull(now)) {
        const clear = Math.min(p.x - canalEdgeX(-1, p.z), canalEdgeX(1, p.z) - p.x);
        closest = Math.min(closest, clear);
        expect(clear, `${now.leg} t ${now.t.toFixed(2)} z ${p.z.toFixed(2)}`).toBeGreaterThan(0.1);
      }
    }
    expect(closest).toBeLessThan(0.3);
  });

  it('never touches a leaf, whichever way it stands', () => {
    for (const s of steps(0.25)) {
      const now = at(s);
      const points = hull(now);
      CANAL_GATES.heels.forEach((heel, i) => {
        const angle = lockLeafAngle(i ? now.upper : now.lower);
        for (const side of [-1, 1])
          for (let along = 0; along <= 1; along += 0.1) {
            const x =
              CANAL_X + side * (CANAL_GATES.heelX - Math.cos(angle) * GATE_LEAF_LENGTH * along);
            const z = heel + Math.sin(angle) * GATE_LEAF_LENGTH * along;
            // Into the boat's own frame.
            const dx = x - now.x;
            const dz = z - now.z;
            const fore = dx * Math.sin(now.yaw) + dz * Math.cos(now.yaw);
            const across = Math.abs(dx * Math.cos(now.yaw) - dz * Math.sin(now.yaw));
            const inside = Math.abs(fore) < 6.6 && across < 1.355 + 0.45;
            expect(inside, `${now.leg} t ${now.t.toFixed(2)} gate ${i}`).toBe(false);
          }
      });
      expect(points.length).toBe(CANAL_HULL.length * 2);
    }
  });

  it('floats on the water it is in, and rises in the chamber', () => {
    for (const s of steps(0.5)) {
      const now = at(s);
      if (Math.abs(now.z - CANAL_CHAMBER_STOP.z) < 0.01) expect(now.water).toBe(now.chamber);
      if (now.z < 44) expect(now.water).toBe(CANAL_LEVELS.low);
      if (now.z > 74) expect(now.water).toBe(CANAL_LEVELS.high);
    }
  });
});
