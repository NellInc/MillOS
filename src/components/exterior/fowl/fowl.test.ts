import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { visualTerm } from '../../../runtime/visualTerms';
import { disturbance, updateTide } from '../WaterDisturbance';
import { CANAL_HALF_WATER, CANAL_X } from '../../../constants/canalLockLayout';
import { createFlock } from './Fowl';
import { FOWL_CLOCK } from './fowlClock';
import {
  createFowlPlace,
  fowlAt,
  FOWL_SECONDS_AN_HOUR as HOUR,
  type FowlPlace,
} from './fowlCourse';
import { feastAt, throwBread } from './fowlFeast';
import { FEAST_PLACE, flockOf, fowlFlocks, type FowlWater } from './fowlFlocks';

/**
 * What stands in the water within reach of a course: lily pads, stones and stems, from a
 * plan of the finished scene in squares of 0.2 m (x, z of the square's middle).
 */
const IN_THE_WAY: Partial<Record<FowlWater, readonly (readonly [number, number])[]>> = {
  east: [
    [118.3, -82.9],
    [112.1, -76.7],
  ],
  village: [
    [-172, 23.8],
    [-172.2, 24.8],
    [-168.8, 23.6],
    [-170.8, 26],
    [-174, 25.2],
    [-167.8, 24.6],
  ],
};
/** Half its width, and half its length to the breast. */
const hull = (kind: string) =>
  kind === 'swan' ? [0.3, 0.45] : kind === 'goose' ? [0.27, 0.4] : [0.2, 0.26];
/** Metres of clear water between a bird and a thing beside it. */
function clear(kind: string, p: FowlPlace, x: number, z: number): number {
  const [half, long] = hull(kind);
  const dx = x - p.x,
    dz = z - p.z;
  const along = Math.abs(dx * Math.sin(p.heading) + dz * Math.cos(p.heading)),
    beside = Math.abs(dx * Math.cos(p.heading) - dz * Math.sin(p.heading));
  return Math.hypot(Math.max(0, along - long), Math.max(0, beside - half));
}
const all = () =>
  fowlFlocks().flatMap(({ water, birds }) => birds.map((bird) => ({ water, bird })));

describe('water birds that go somewhere (art entry G5)', () => {
  it('has every swan at least 5 m away a minute later, at any time of its day', () => {
    const now = createFowlPlace(),
      later = createFowlPlace();
    for (const { bird } of all().filter(({ bird }) => bird.kind === 'swan'))
      for (let t = bird.course.rise * HOUR + 5; t < bird.course.bed * HOUR - 65; t += 3) {
        fowlAt(bird, t, now);
        fowlAt(bird, t + 60, later);
        expect(Math.hypot(later.x - now.x, later.z - now.z), `${t / HOUR} h`).toBeGreaterThan(5);
      }
  });

  it('keeps every bird off the pads, the walls and the others, all day', () => {
    for (const { water, birds } of fowlFlocks()) {
      const places = birds.map(createFowlPlace);
      let bump = Infinity,
        meet = Infinity,
        wall = Infinity;
      for (let t = 5 * HOUR; t < 21.2 * HOUR; t += 1.5) {
        birds.forEach((bird, i) => {
          const p = fowlAt(bird, t, places[i]);
          for (const [x, z] of IN_THE_WAY[water] ?? [])
            bump = Math.min(bump, clear(bird.kind, p, x, z));
          if (water === 'canal') wall = Math.min(wall, CANAL_HALF_WATER - Math.abs(p.x - CANAL_X));
          for (let j = 0; j < i; j++)
            meet = Math.min(meet, Math.hypot(p.x - places[j].x, p.z - places[j].z));
        });
      }
      // Half a square of the plan, less its rounding.
      expect(bump, water).toBeGreaterThan(0.09);
      expect(wall, water).toBeGreaterThan(0.6);
      // Two ducks abreast are 0.4 m.
      expect(meet, water).toBeGreaterThan(0.5);
    }
  });

  it('is asleep at 22:00, awake at noon, and one day ends where the next begins', () => {
    const p = createFowlPlace(),
      q = createFowlPlace();
    for (const { bird } of all()) {
      expect(fowlAt(bird, 22 * HOUR, p).act).toBe('sleep');
      expect(fowlAt(bird, 12 * HOUR, p).act).not.toBe('sleep');
      for (const h of [bird.course.rise, bird.course.bed, 24]) {
        fowlAt(bird, h * HOUR + bird.lag - 0.01, p);
        fowlAt(bird, h * HOUR + bird.lag + 0.01, q);
        expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeLessThan(0.02);
        expect(Math.cos(p.heading - q.heading)).toBeGreaterThan(0.999);
      }
    }
  });

  it('lands: the lake ducks stand on the beach and the village ducks on their raft', () => {
    const p = createFowlPlace();
    for (const [water, kind] of [
      ['lake', 'drake'],
      ['village', 'white'],
    ] as const) {
      const bird = flockOf(water).birds.find((b) => b.kind === kind)!;
      let ashore = 0,
        afloat = 0;
      for (let t = 8 * HOUR; t < 14 * HOUR; t += 1) {
        fowlAt(bird, t, p);
        const under = bird.course.ground!(p.x, p.z);
        expect(p.y).toBeGreaterThanOrEqual(p.ashore > 0.99 ? under : bird.course.level);
        if (p.ashore > 0.99) ashore++;
        if (p.ashore < 0.01) afloat++;
      }
      expect(ashore).toBeGreaterThan(60);
      expect(afloat).toBeGreaterThan(ashore);
    }
  });

  it('comes to thrown bread and is on its round again as if nothing had been', () => {
    const { birds } = flockOf('village');
    const at = 12.4 * HOUR;
    const feast = throwBread(birds, FEAST_PLACE, at);
    const p = createFowlPlace(),
      q = createFowlPlace();
    birds.forEach((bird, i) => {
      const way = feast.ways[i]!;
      expect(way.there - at).toBeLessThan(35);
      feastAt(feast, i, bird, (way.there + way.leave) / 2, p);
      expect(p.act).toBe('eat');
      expect(Math.hypot(p.x - FEAST_PLACE.x, p.z - FEAST_PLACE.z)).toBeLessThan(0.7);
      feastAt(feast, i, bird, at, p);
      for (let t = at + 0.1; t < feast.over + 1; t += 0.1) {
        feastAt(feast, i, bird, t, q);
        expect(Math.hypot(q.x - p.x, q.z - p.z)).toBeLessThan(0.12);
        Object.assign(p, q);
      }
      fowlAt(bird, feast.over + 1, q);
      expect(p.x).toBeCloseTo(q.x, 1);
      feastAt(feast, i, bird, feast.over + 1, p);
      expect([p.x, p.z]).toEqual([q.x, q.z]);
    });
    // At night nobody stirs.
    expect(throwBread(birds, FEAST_PLACE, 22 * HOUR).ways.every((way) => !way)).toBe(true);
  });

  it('keeps the geese out of the flowers and the tall grass of their lawn', () => {
    const p = createFowlPlace();
    for (const bird of flockOf('lake').birds.filter(({ kind }) => kind === 'goose'))
      for (let t = 5 * HOUR; t < 21 * HOUR; t += 1) {
        fowlAt(bird, t, p);
        expect(p.ashore).toBeGreaterThan(0.99);
        expect(Math.hypot(p.x - 121.2, p.z - 102.6)).toBeGreaterThan(1.2);
        expect(Math.hypot(p.x - 113.3, p.z - 104.1)).toBeGreaterThan(1.2);
      }
  });

  it('draws a flock in one call, and bends every bone to a finite pose', () => {
    const flock = createFlock('lake');
    flock.pose(12 * HOUR, false);
    flock.mesh.updateMatrixWorld(true);
    expect(flock.mesh.isSkinnedMesh).toBe(true);
    expect(Array.isArray(flock.mesh.material)).toBe(false);
    expect((flock.mesh.geometry.index?.count ?? 0) / 3).toBeLessThan(30000);
    for (const bone of flock.mesh.skeleton.bones)
      expect(bone.matrixWorld.elements.every(Number.isFinite)).toBe(true);
    // For somebody who asked for no motion nothing moves with the seconds.
    flock.pose(12 * HOUR, true);
    const still = flock.rigs.map(({ root }) => root.position.toArray());
    flock.pose(12.2 * HOUR, true);
    expect(flock.rigs.map(({ root }) => root.position.toArray())).toEqual(still);
    flock.dispose();
  });

  it('takes the wakes along when a player walks to another water while the game is paused', () => {
    const term = visualTerm('artG5'),
      old = term.value;
    term.value = 1;
    try {
      FOWL_CLOCK.seconds = 12 * HOUR;
      const same = (a: Uint8Array, b: Uint8Array) => a.every((v, i) => v === b[i]);
      const at = (water: FowlWater) => {
        const p = fowlAt(flockOf(water).birds[0], FOWL_CLOCK.seconds, createFowlPlace());
        updateTide(5, new THREE.Vector3(p.x + 4, 1.7, p.z));
        return new Uint8Array(disturbance.image.data as Uint8Array);
      };
      const lake = at('lake'),
        { version } = disturbance;
      expect(same(at('lake'), lake)).toBe(true);
      expect(disturbance.version).toBe(version);
      expect(same(at('canal'), lake)).toBe(false);
      expect(same(at('lake'), lake)).toBe(true);
    } finally {
      term.value = old;
    }
  });
});
