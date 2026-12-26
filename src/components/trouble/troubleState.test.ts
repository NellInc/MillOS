import { describe, expect, it } from 'vitest';
import type { BreakdownType } from '../../stores/breakdownStore';
import {
  FLOUR_FALL,
  buildPuffSheet,
  createPlumeGeometry,
  createPlumeWriter,
  createPuff,
  plumeAlive,
  plumeSource,
  samplePuff,
} from './plume';
import { BEARING_SMOKE, doorSource, sampleDoorSmoke } from './doorPlumes';
import {
  COVER_HANG,
  createTroubleRun,
  SHAKE,
  settleTrouble,
  stepTrouble,
  troubleBlink,
  troubleSeed,
  troubleShows,
  troubleSigns,
} from './troubleState';
import * as THREE from 'three';

const CAUSES: BreakdownType[] = ['mechanical', 'electrical', 'overheating', 'vibration_failure'];
const running = troubleSigns('running');

describe('what a machine in trouble shows', () => {
  it('leaves a machine that runs, or only stands idle, with nothing on it', () => {
    for (const status of ['running', 'idle', 'offline'])
      expect(troubleShows(troubleSigns(status)), status).toBe(false);
    expect(running.lamp).toBe('green');
    expect(running.page).toBe('process');
    expect(troubleSigns('idle').lamp).toBe('amber');
  });

  it('shows every kind of failure from across the hall, each in its own way', () => {
    const looks = CAUSES.map((cause) => troubleSigns('critical', cause));
    for (const look of looks) {
      expect(look).toMatchObject({ lamp: 'red', page: 'fault', cover: 'hanging', flash: true });
      expect(look.smoke).toBeGreaterThan(0.5);
      expect(look.spill).toBeGreaterThan(0);
    }
    expect(new Set(looks.map((l) => `${l.smoke}/${l.dust}/${l.spill}`)).size).toBe(4);
    expect(troubleSigns('critical')).toBe(troubleSigns('critical', 'mechanical'));
    expect(troubleSigns('warning')).toMatchObject({ lamp: 'amber', shake: 1, cover: 'loose' });
  });

  it('clears as the repair goes on: the cover comes off, goes back, and the lamp turns', () => {
    const at = (phase: Parameters<typeof troubleSigns>[2]) =>
      troubleSigns('critical', 'mechanical', phase);
    expect(at('diagnosed')).toBe(at(null));
    expect(at('repairing')).toMatchObject({ page: 'repair', cover: 'off', smoke: 0, flash: false });
    expect(at('verification')).toMatchObject({ lamp: 'amber', cover: 'shut' });
    expect(at('ready_to_restart')).toMatchObject({ page: 'ready', spill: 0 });
  });

  it('grows from nothing and settles where a machine found broken already is', () => {
    const look = troubleSigns('critical', 'vibration_failure');
    const run = createTroubleRun();
    stepTrouble(run, look, 1 / 60, 0.3);
    expect(run.spill).toBeLessThan(0.01);
    for (let i = 0; i < 60 * 25; i++) stepTrouble(run, look, 1 / 60, 0.3);
    const found = createTroubleRun(look);
    expect(run.spill).toBe(found.spill);
    expect(run.smoke).toBe(found.smoke);
    expect(run.swing).toBeCloseTo(found.swing, 1);
    expect(Math.abs(run.joltX) + Math.abs(run.joltY) + Math.abs(run.joltZ)).toBe(0);
  });

  it('shakes a warned machine on its bolts, and holds still when the plant or the visitor asks', () => {
    const look = troubleSigns('warning');
    const run = createTroubleRun();
    let most = 0;
    let least = Infinity;
    for (let i = 0; i < 600; i++) {
      stepTrouble(run, look, 1 / 60, 0.4);
      most = Math.max(most, Math.hypot(run.joltX, run.joltZ));
      least = Math.min(least, run.swing);
    }
    expect(most).toBeGreaterThan(0.02);
    expect(most).toBeLessThan(SHAKE.sway * 1.5);
    expect(least).toBeGreaterThanOrEqual(0);
    const held = { ...run };
    stepTrouble(run, look, 0, 0.4);
    expect(run).toEqual(held);
    const calm = createTroubleRun();
    for (let i = 0; i < 200; i++) {
      stepTrouble(calm, troubleSigns('critical', 'mechanical'), 1 / 60, 0.4, true);
      expect(Math.hypot(calm.joltX, calm.joltY, calm.joltZ)).toBe(0);
    }
    expect(calm.swing).toBe(COVER_HANG);
  });

  it('never swings the cover through its own casing, at any frame rate', () => {
    for (const dt of [1 / 144, 1 / 60, 1 / 20, 0.25]) {
      const run = createTroubleRun();
      for (let t = 0; t < 12; t += dt) {
        stepTrouble(run, troubleSigns('critical', 'mechanical'), dt, 0.7);
        expect(run.swing).toBeGreaterThanOrEqual(0);
        expect(run.swing).toBeLessThan(3.05);
      }
      expect(run.swing).toBeCloseTo(COVER_HANG, 1);
    }
  });

  it('blinks under once a second, well below anything that could harm', () => {
    let turns = 0;
    for (let t = 1 / 60; t < 60; t += 1 / 60)
      if (troubleBlink(t, 0.2) !== troubleBlink(t - 1 / 60, 0.2)) turns++;
    expect(turns / 2 / 60).toBeLessThan(1);
    expect(turns).toBeGreaterThan(60);
    const seeds = ['rm-101', 'rm-102', 'rm-103', 'rm-104', 'sifter-a'].map(troubleSeed);
    expect(new Set(seeds).size).toBe(5);
  });
});

describe('a plume', () => {
  const plume = (time: number) =>
    Object.assign(doorSource(BEARING_SMOKE, 0.3), { y: 2, strength: 1, time });

  it('is the same picture at the same moment, whoever looked in between', () => {
    const a = createPuff();
    const b = createPuff();
    const source = plume(31.4);
    for (let i = 0; i < BEARING_SMOKE.puffs; i++) {
      sampleDoorSmoke(plume(5), i, a);
      sampleDoorSmoke(source, i, a);
      expect(sampleDoorSmoke(plume(31.4), i, b)).toEqual(a);
    }
  });

  it('climbs well over the machine, thins out, and flour falls to the floor', () => {
    const puff = createPuff();
    let top = 0;
    for (let i = 0; i < BEARING_SMOKE.puffs; i++) {
      sampleDoorSmoke(plume(50), i, puff);
      top = Math.max(top, puff.y);
      if (puff.age > 0.98) expect(puff.alpha).toBeLessThan(0.1);
      expect(Math.hypot(puff.x, puff.z)).toBeLessThan(3.4);
    }
    expect(top).toBeGreaterThan(9);
    const fall = Object.assign(plumeSource(FLOUR_FALL), { y: 8.65, strength: 1, time: 50 });
    let low = Infinity;
    for (let i = 0; i < FLOUR_FALL.puffs; i++) low = Math.min(low, samplePuff(fall, i, puff).y);
    expect(low).toBeGreaterThan(-0.8);
    expect(low).toBeLessThan(1.2);
  });

  it('leaves its source when it starts and is gone a life after it stops', () => {
    const source = plume(10);
    source.from = 9;
    const puff = createPuff();
    let highest = 0;
    for (let i = 0; i < source.style.puffs; i++)
      if (sampleDoorSmoke(source, i, puff).alive) highest = Math.max(highest, puff.y);
    expect(highest).toBeLessThan(2 + 1.7);
    source.to = 12;
    source.time = 12 + source.style.life - 0.1;
    expect(plumeAlive(source)).toBe(true);
    source.time += 0.2;
    expect(plumeAlive(source)).toBe(false);
  });

  it('writes finite quads, far ones first, and nothing at all when idle', () => {
    const geometry = createPlumeGeometry(60);
    const writer = createPlumeWriter(60);
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(3, 2, 12);
    camera.lookAt(0, 3, 0);
    const source = plume(20);
    const count = writer.write(geometry, [source, plume(23)], camera);
    expect(count).toBe(60);
    const p = geometry.attributes.position.array;
    expect(p.every(Number.isFinite)).toBe(true);
    const near = (q: number) => {
      const v = new THREE.Vector3();
      for (let k = 0; k < 4; k++)
        v.add(
          new THREE.Vector3().fromBufferAttribute(
            geometry.attributes.position as THREE.BufferAttribute,
            q * 4 + k
          )
        );
      return v.multiplyScalar(0.25).applyMatrix4(camera.matrixWorldInverse).z;
    };
    camera.updateMatrixWorld();
    for (let q = 1; q < count; q++) expect(near(q)).toBeGreaterThanOrEqual(near(q - 1) - 1e-3);
    source.strength = 0;
    expect(writer.write(geometry, [source], camera)).toBe(0);
    expect(geometry.drawRange.count).toBe(0);
  });

  it('has soft puffs that end before the edge of their picture', () => {
    const size = 32;
    const sheet = buildPuffSheet(size);
    for (let i = 0; i < size * 2; i++) expect(sheet[i * 4 + 3]).toBeLessThan(12);
    expect(Math.max(...sheet.filter((_, i) => i % 4 === 3))).toBeGreaterThan(200);
  });

  it('settles when it is put straight into a look', () => {
    const run = createTroubleRun();
    settleTrouble(run, troubleSigns('critical', 'overheating'));
    expect(run.smokeTo).toBe(Infinity);
    settleTrouble(run, running);
    expect([run.smoke, run.spill, run.swing]).toEqual([0, 0, 0]);
  });
});
