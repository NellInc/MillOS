import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ANKLE_BACK } from '../../simulation/footsteps';
import { GRATE } from './grainIntakeParts';
import {
  createMoundGeometry,
  createSheetGeometry,
  heapIsFed,
  KERNELS,
  leftOnBars,
  wheatFalls,
  writeMound,
  writeSheet,
} from './grainPour';
import {
  LONG_AGO,
  restGrainTip,
  showGrainIntake,
  TIPPER,
  visitAt,
  type GrainIntakeNow,
} from './grainTipMotion';
import { BACK_OFF, createSweeperSteps, standsOff, stepOff, sweepsAfter } from './sweeperWork';
import { createLoadGeometry, gateAngle, TIPPER_GATE, writeLoad } from './tipperBody';
import { createTruckController } from './truckController';

const docked = createTruckController('receiving', true, 'docked');
/** The visit played on the plant's clock up to `seconds` after the stop. */
function played(seconds: number): GrainIntakeNow {
  const now = { ...restGrainTip(), pit: 0, belt: 0, travel: 0, dust: 0, seconds: 0 };
  for (let t = 0; t < seconds; t += 0.05) showGrainIntake(now, visitAt(docked, t), 0.05);
  return now;
}
/** The most any corner of a row of the fall still covers, 0 at the lip to 1 at the foot. */
function cover(now: GrainIntakeNow): number[] {
  const g = createSheetGeometry();
  writeSheet(g, now);
  const colour = g.getAttribute('color');
  const across = 45;
  return Array.from({ length: colour.count / across }, (_, j) =>
    Math.max(...Array.from({ length: across }, (__, i) => colour.getW(j * across + i)))
  );
}
/** The heap's height from the ground in the middle, and the highest anywhere. */
function heap(now: GrainIntakeNow) {
  const g = createMoundGeometry();
  writeMound(g, now);
  const p = g.getAttribute('position');
  let top = -1;
  for (let i = 0; i < p.count; i += 1) top = Math.max(top, p.getY(i));
  return { middle: p.getY(0), top };
}

describe('the wheat comes down soft at both ends (D6)', () => {
  it('starts as a tongue that has not reached the ground, and ends from the lip down', () => {
    expect(wheatFalls(played(1.8))).toBe(false);
    const first = cover(played(2.25));
    expect(first[0]).toBeGreaterThan(0.6);
    expect(first[first.length - 1]).toBe(0);
    const middle = cover(played(5));
    expect(Math.min(...middle)).toBeGreaterThan(0.95);
    const last = cover(played(8.85));
    expect(last[0]).toBeLessThan(last[last.length - 1]);
    expect(wheatFalls(played(9.2))).toBe(true);
    expect(wheatFalls(played(10))).toBe(false);
    expect(wheatFalls({ ...played(0), ran: LONG_AGO })).toBe(false);
  });

  it('comes out under the tailgate, never through it', () => {
    const g = createSheetGeometry();
    const p = g.getAttribute('position');
    const { height, y, z } = TIPPER_GATE;
    for (let t = 2; t < 9; t += 0.1) {
      const now = played(t);
      writeSheet(g, now);
      const a = gateAngle(now) - now.tilt;
      const c = Math.cos(now.tilt);
      const s = Math.sin(now.tilt);
      const top = TIPPER.pivotY + y * c + z * s;
      const back = TIPPER.pivotZ + z * c - y * s;
      for (let i = 0; i < p.count; i += 1) {
        const down = top - p.getY(i);
        if (down < height * Math.cos(a))
          expect(p.getZ(i), `${t.toFixed(1)} s`).toBeGreaterThan(back - down * Math.tan(a));
      }
    }
  });

  it('keeps the load below the top of the tailgate, and never hangs it out over a shut one', () => {
    const g = createLoadGeometry();
    const p = g.getAttribute('position');
    for (const [fill, tilt, open] of [
      [1, 0, 0],
      [1, 0.2, 0],
      [1, 0.3, 0.1],
      [0.95, 0.5, 0.3],
    ]) {
      writeLoad(g, fill, tilt, open);
      for (let i = 0; i < p.count; i += 1)
        if (p.getZ(i) < TIPPER.tailZ + 0.03) {
          expect(p.getY(i)).toBeLessThan(TIPPER.floorY + TIPPER.sideHeight - 0.05);
          if (open < 0.2) expect(p.getZ(i)).toBeGreaterThan(TIPPER.tailZ);
        }
    }
  });

  it('is drawn down through the bars from the middle, and leaves none of it standing', () => {
    const fed = played(8);
    expect(heapIsFed(fed)).toBe(true);
    expect(heap(fed).middle).toBeCloseTo(heap(fed).top, 5);
    const later = played(16);
    expect(heap(later).middle).toBeLessThan(GRATE.barTop);
    expect(heap(later).top).toBeGreaterThan(GRATE.barTop + 0.08);
    const end = { ...later, pit: 0.013 };
    expect(heap(end).top).toBeLessThan(GRATE.barTop);
    // It neither jumps when it is no longer fed, nor when the lorry pulls away.
    const at = heap(played(8.4)).top;
    expect(Math.abs(heap(played(8.6)).top - at)).toBeLessThan(0.03);
    expect(heap({ ...later, ran: 0 })).toEqual(heap(later));
  });

  it('leaves its few kernels on the bars, not between them', () => {
    const at = new THREE.Vector3();
    const pitch = (2 * GRATE.halfLength) / GRATE.bars;
    for (let k = KERNELS.falling; k < KERNELS.count; k += 1) {
      leftOnBars(k, at);
      expect(Math.abs(at.x)).toBeLessThan(GRATE.halfWidth);
      const along = (at.z - GRATE.z + GRATE.halfLength) / pitch;
      expect(along).toBeGreaterThan(0);
      expect(along).toBeLessThan(GRATE.bars);
      expect(Math.abs((along % 1) - 0.5) * pitch).toBeLessThan(0.01);
    }
  });
});

describe('the yard hand stands off while a body goes up (D6)', () => {
  it('steps back one foot at a time, each planted while the other goes', () => {
    const steps = createSweeperSteps();
    let last = [-ANKLE_BACK, -ANKLE_BACK];
    for (let back = 0; back <= 1.0001; back += 0.02) {
      const body = stepOff(steps, Math.min(1, back));
      const ground = steps.feet.map((foot) => foot.z - body);
      const moved = ground.map((z, i) => Math.abs(z - last[i]) > 1e-6);
      expect(moved[0] && moved[1]).toBe(false);
      last = ground;
    }
    for (const z of last) expect(z).toBeCloseTo(-BACK_OFF - ANKLE_BACK, 5);
    expect(steps.feet[0].lift).toBeCloseTo(0, 5);
  });

  it('comes back after the last grain, for three strokes and no more', () => {
    expect(standsOff(0, 0)).toBe(false);
    expect(standsOff(0.3, 0)).toBe(true);
    expect(standsOff(0.7, 1)).toBe(false);
    expect(sweepsAfter(1)).toBe(false);
    expect(sweepsAfter(4)).toBe(true);
    expect(sweepsAfter(9)).toBe(false);
  });
});
