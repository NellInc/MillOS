import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { setVisualTerm } from '../../../runtime/visualTerms';
import { MARK_STRIDE, PLANT } from '../../garden/plantMarks';
import { BEE_HOMES, beeAt } from '../beeHomes';
import { BLINK, FIREFLY_SWARMS, glowAt } from '../fireflySwarms';
import { bumbleAt, butterflyAt, findPatches } from '../flowerVisits';
import { insectPose } from '../insectMesh';
import { mothAt, mothsAt } from '../lampMoths';
import {
  BASIN,
  HIDDEN,
  LEAVES,
  RETURNS,
  ROUND,
  roundAt,
  sparrowAt,
  sparrowPose,
  SPARROWS,
} from '../sparrowDay';
import {
  createWingClock,
  SMALL_WINGS,
  sparrowsOut,
  stepWingClock,
  wingsOn,
  wingsOut,
} from '../wingTime';

const HOUR = 120;

describe('small wings (art G9)', () => {
  afterEach(() => {
    setVisualTerm('artG9', 0);
    setVisualTerm('artG9moths', 1);
  });

  it('can be switched off, and each kind has a strength of its own', () => {
    setVisualTerm('artG9', 0);
    expect(SMALL_WINGS.map(wingsOn)).not.toContain(true);
    setVisualTerm('artG9', 1);
    setVisualTerm('artG9moths', 0);
    expect(SMALL_WINGS.filter(wingsOn)).toEqual(['bees', 'butterflies', 'fireflies', 'sparrows']);
  });

  it('keeps the hours, the weather and the year of each kind', () => {
    const day = (kind: 'bees' | 'butterflies' | 'moths' | 'fireflies', hour: number, year = 0) =>
      wingsOut(kind, hour, year, 'clear');
    expect([
      day('bees', 12),
      day('butterflies', 12),
      day('moths', 12),
      day('fireflies', 12),
    ]).toEqual([1, 1, 0, 0]);
    expect([
      day('bees', 22),
      day('butterflies', 22),
      day('moths', 22),
      day('fireflies', 22),
    ]).toEqual([0, 0, 1, 1]);
    expect(day('fireflies', 1)).toBe(1);
    expect(day('fireflies', 4)).toBe(0);
    // Midwinter: nothing flies.
    for (const kind of ['bees', 'butterflies', 'moths', 'fireflies'] as const) {
      expect(Math.max(day(kind, 12, 0.45), day(kind, 22, 0.45))).toBe(0);
      expect(wingsOut(kind, 12, 0, 'rain') + wingsOut(kind, 22, 0, 'storm')).toBe(0);
    }
    expect(sparrowsOut(12, 'clear')).toBe(true);
    expect(sparrowsOut(22, 'clear') || sparrowsOut(12, 'rain')).toBe(false);
  });

  it('runs on the one clock: a pause holds it, a set hour always gives the same second', () => {
    const now = { gameDay: 0, gameTime: 12, gameSpeed: 180, isTabVisible: true };
    const clock = createWingClock();
    stepWingClock(clock, now, 0.016);
    expect(clock).toMatchObject({ leapt: true, seconds: 12 * HOUR });
    stepWingClock(clock, { ...now, gameTime: 12.004 }, 0.016);
    expect(clock.seconds).toBeCloseTo(12 * HOUR + 0.016, 6);
    stepWingClock(clock, { ...now, gameTime: 12.004, gameSpeed: 0 }, 5);
    expect(clock.seconds).toBeCloseTo(12 * HOUR + 0.016, 6);
    // Held at an hour by whoever takes a picture: the second of that hour, however long it takes.
    for (let i = 0; i < 60; i++) stepWingClock(clock, { ...now, gameTime: 12.004 }, 0.033);
    expect(clock.seconds).toBeCloseTo(12.004 * HOUR, 6);
    stepWingClock(clock, { ...now, gameTime: 22, gameSpeed: 0 }, 0.016);
    expect(clock).toMatchObject({ leapt: true, seconds: 22 * HOUR });
  });

  it('has several sparrows in the water at noon and at a quarter past five', () => {
    for (const hour of [12, 17.25]) {
      const { round, phase } = roundAt(hour * HOUR);
      const poses = Array.from({ length: SPARROWS }, (_, i) => {
        const pose = sparrowPose();
        sparrowAt(i, round, phase, 0, pose);
        return pose;
      });
      expect(poses.filter(({ y }) => y < BASIN.water).length).toBeGreaterThanOrEqual(3);
      expect(poses.every(({ shown }) => shown)).toBe(true);
    }
  });

  it('stands the sparrows on the rim or in the water, clear of the spouts, and hides them in the hedge', () => {
    const pose = sparrowPose();
    for (let i = 0; i < SPARROWS; i++)
      for (let round = 0; round < 3; round++)
        for (let phase = 0; phase < ROUND; phase += 0.13) {
          sparrowAt(i, round, phase, 0, pose);
          if (phase > HIDDEN && phase < RETURNS) expect(pose.shown).toBe(false);
          if (phase >= LEAVES || !pose.stand) continue;
          const r = Math.hypot(pose.x, pose.z);
          if (pose.y > BASIN.rim - 0.03) expect(Math.abs(r - BASIN.rimAt)).toBeLessThan(0.13);
          else if (pose.y < BASIN.water) {
            expect(r).toBeGreaterThan(0.6);
            expect(r).toBeLessThan(1.27);
            const spout = Math.abs(((Math.atan2(pose.z, pose.x) / (Math.PI / 2)) % 1) + 1) % 1;
            expect(Math.min(spout, 1 - spout) * (Math.PI / 2)).toBeGreaterThan(0.25);
          }
        }
  });

  it('never moves a sparrow in a jump, put up early or not', () => {
    const a = sparrowPose(),
      b = sparrowPose();
    const step = 1 / 60;
    const from = Array.from({ length: SPARROWS }, (_, i) => {
      const pose = sparrowPose();
      sparrowAt(i, 2, 33, 0, pose);
      return pose;
    });
    const run = (i: number, start: number, end: number, early?: typeof from) => {
      for (let phase = start; phase < end; phase += step) {
        const next = phase + step;
        sparrowAt(i, 2, phase, 0, a, early);
        sparrowAt(i, next >= ROUND ? 3 : 2, next % ROUND, 0, b, early);
        if (!a.shown || !b.shown) continue;
        expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) / step).toBeLessThan(13);
      }
    };
    for (let i = 0; i < SPARROWS; i++) {
      run(i, 0, ROUND);
      run(i, LEAVES, HIDDEN, from);
      sparrowAt(i, 2, LEAVES, 0, a, from);
      expect(Math.hypot(a.x - from[i].x, a.y - from[i].y, a.z - from[i].z)).toBeLessThan(1e-6);
    }
  });

  it('has bees at the door of the skep and of the bug hotel at every second', () => {
    const pose = insectPose();
    for (const home of BEE_HOMES) {
      expect(Math.hypot(...home.out)).toBeCloseTo(1, 6);
      for (let t = 0; t < 40; t += 2.7) {
        let near = 0,
          out = 0;
        for (let i = 0; i < home.bees; i++) {
          if (!beeAt(home, i, t, pose)) continue;
          expect(pose.y).toBeGreaterThan(0.4);
          out++;
          if (home.doors.some((d) => Math.hypot(pose.x - d[0], pose.y - d[1], pose.z - d[2]) < 0.7))
            near++;
        }
        expect(near).toBeGreaterThanOrEqual(home.id === 'skep' ? 10 : 2);
        expect(out).toBeLessThanOrEqual(home.bees);
      }
    }
  });

  it('gathers the fireflies by the water, lit together but never all dark', () => {
    for (const { flies, x, z, water, reach } of FIREFLY_SWARMS) {
      const count = flies.length / 4;
      let most = 0;
      for (let t = 0; t < BLINK * 6; t += 0.1) {
        let lit = 0,
          sum = 0;
        for (let i = 0; i < count; i++) {
          const along = Math.atan2(flies[i * 4 + 2] - z, flies[i * 4] - x) / (Math.PI * 2) + 0.5;
          const glow = glowAt(t, along % 1, flies[i * 4 + 3]);
          sum += glow;
          if (glow > 0.6) lit++;
        }
        most = Math.max(most, lit / count);
        expect(sum / count).toBeGreaterThan(0.08);
      }
      expect(most).toBeGreaterThan(0.6);
      for (let i = 0; i < count; i++) {
        expect(flies[i * 4 + 1]).toBeGreaterThan(water + 0.15);
        expect(Math.hypot(flies[i * 4] - x, flies[i * 4 + 2] - z)).toBeLessThanOrEqual(
          reach + 0.001
        );
      }
    }
    // One glow in three seconds, well under three flashes a second.
    expect(1 / BLINK).toBeLessThan(1);
  });

  it('sends butterflies and bumble bees to flowers that are there', () => {
    const marks = new Float32Array(MARK_STRIDE * 25);
    for (let i = 0; i < 25; i++)
      marks.set(
        [
          i % 10 ? PLANT.bloom : PLANT.far,
          0,
          (i % 8) * 0.2,
          0.3,
          Math.floor(i / 8) * 0.2,
          0.03,
          0.03,
          0,
          0,
          0,
          0,
          0,
          1,
          0,
        ],
        i * MARK_STRIDE
      );
    const place = new THREE.Matrix4().makeTranslation(40, 0, 7);
    const patches = findPatches([{ place, marks } as never]);
    expect(patches.reduce((n, { flowers }) => n + flowers.length, 0)).toBe(22);
    const [patch] = patches;
    expect(patch.x).toBeGreaterThan(39.9);
    const pose = insectPose();
    let sat = 0;
    for (let t = 0; t < 60; t += 0.25) {
      butterflyAt({ ...patch, butterflies: 1 }, 0, t, false, pose);
      if (patch.flowers.some((f) => Math.hypot(pose.x - f.x, pose.y - f.y, pose.z - f.z) < 0.02))
        sat++;
      expect(Math.hypot(pose.x - patch.x, pose.z - patch.z)).toBeLessThan(2.5);
      bumbleAt(patch, 0, t, false, pose);
      expect(Math.hypot(pose.x - patch.x, pose.z - patch.z)).toBeLessThan(2.2);
    }
    expect(sat).toBeGreaterThan(100);
  });

  it('brings moths to street lanterns only, and lights them by the lamp', () => {
    const lamp = { x: 3, y: 3.4, z: 9, glass: 0.16, up: 0.4, candela: 100, sight: null };
    const spots = Array.from({ length: 30 }, (_, i) => ({ ...lamp, x: i * 5 }));
    expect(spots.filter((spot) => mothsAt(spot) > 1).length).toBeGreaterThan(18);
    expect(mothsAt({ ...lamp, y: 9 }) + mothsAt({ ...lamp, up: 0 })).toBe(0);
    expect(mothsAt({ ...lamp, sight: new Float32Array([0.4, 9, 9]) })).toBe(0);
    const pose = insectPose();
    for (let t = 0; t < 20; t += 0.11) {
      mothAt(lamp, 1, t, false, pose);
      const away = Math.hypot(pose.x - lamp.x, pose.y - lamp.y, pose.z - lamp.z);
      expect(away).toBeGreaterThan(0.15);
      expect(away).toBeLessThan(1.1);
      expect(pose.light).toBeCloseTo(Math.min(1.5, 0.05 + 0.32 / away ** 2), 5);
    }
  });
});
