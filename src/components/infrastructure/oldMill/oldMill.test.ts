import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { FLYWHEEL, LINE_SHAFT, MILLSTONES, STAIR } from '../../../constants/oldMillLayout';
import { GALLERY_DECK_TOP, LIFT_HALF_ENTRY, LIFT_X } from '../../../constants/galleryLayout';
import { buildProcessGallery } from '../OptimizedFactoryInfrastructure';
import { Ironwork } from './ironwork';
import {
  addOldIron,
  addOldStone,
  addOldTimber,
  buildFlywheel,
  buildLineShaft,
  stoneLands,
} from './oldMachineryGeometry';
import {
  addStairFrame,
  buildStairTread,
  openStairGate,
  stairTreadMatrices,
} from './spiralStairGeometry';
import {
  LINE_TURNS,
  MOTOR_BELT,
  WHEEL_BELT,
  WHEEL_BELT_FEED,
  wheelSpeedAfter,
  wheelTurn,
} from './turning';

const work = (fine: boolean, ...add: ((g: Ironwork) => void)[]) => {
  const g = new Ironwork(fine);
  add.forEach((one) => one(g));
  return g.finish({ keepIndices: true });
};
const triangles = (g: THREE.BufferGeometry) => g.index!.count / 3;

describe('the spiral stair', () => {
  it('rises in even steps from the hall floor to the deck', () => {
    const at = stairTreadMatrices().map((m) => new THREE.Vector3().setFromMatrixPosition(m));
    expect(at).toHaveLength(44);
    expect(at[0].y).toBeCloseTo(STAIR.rise);
    at.slice(1).forEach((p, i) => expect(p.y - at[i].y).toBeCloseTo(STAIR.rise));
    // One more of the same rise is the landing, level with the gallery.
    expect(at[43].y + STAIR.rise).toBeCloseTo(GALLERY_DECK_TOP);
    expect(STAIR.rise).toBeGreaterThan(0.17);
    expect(STAIR.rise).toBeLessThan(0.21);
  });

  it('clears a tall head under the turn above', () => {
    const turn = (2 * Math.PI) / STAIR.step;
    expect(turn * STAIR.rise - STAIR.rise).toBeGreaterThan(2.3);
  });

  it('cuts its own gate in the west rail and touches no other', () => {
    const { rails } = buildProcessGallery();
    const opened = openStairGate(rails);
    const inGate = (list: typeof rails) =>
      list.filter(
        ({ position: [x, , z], scale: [, , d] }) =>
          Math.abs(x + 21.35) < 0.1 && z - d / 2 < 20.5 && z + d / 2 > 19.6
      );
    expect(inGate(rails)).toHaveLength(3);
    expect(inGate(opened)).toEqual([]);
    const elsewhere = (list: typeof rails) => list.filter(({ position: [x] }) => x > -21);
    expect(elsewhere(opened)).toEqual(elsewhere(rails));
    // The rest of the west rail is all still there.
    const run = (list: typeof rails) =>
      list
        .filter(({ position: [x], scale: [w] }) => x < -21.3 && w < 0.2)
        .reduce((sum, { scale: [, , d] }) => sum + d, 0);
    expect(run(rails) - run(opened)).toBeCloseTo(3 * (STAIR.treadRadius - 0.06));
    // And the lift's door is as wide as it was.
    const lift = opened.filter(
      ({ position: [x, , z], scale: [w] }) =>
        z < 15 && x + w / 2 > LIFT_X - LIFT_HALF_ENTRY + 0.02 && x - w / 2 < LIFT_X + 0.6
    );
    expect(lift).toEqual([]);
  });
});

describe('the old machinery', () => {
  it('keeps each piece small enough to share a draw, and the far view cheap', () => {
    const pieces = [
      work(true, addStairFrame),
      work(true, addOldIron),
      work(true, addOldStone),
      work(true, addOldTimber),
      buildFlywheel(),
      buildLineShaft(),
      buildStairTread(true),
    ];
    const far = work(false, addStairFrame, addOldIron, addOldTimber, addOldStone);
    for (const g of [...pieces, far, buildStairTread(false)]) {
      expect(g.index!.count).toBeLessThanOrEqual(24_000);
      expect(g.getAttribute('position').count).toBeLessThanOrEqual(32_767);
      for (const name of ['position', 'normal', 'color']) {
        const a = g.getAttribute(name).array as Float32Array;
        expect(a).toBeInstanceOf(Float32Array);
        expect(a.every(Number.isFinite), name).toBe(true);
      }
    }
    const across =
      triangles(far) +
      triangles(buildFlywheel(false)) +
      triangles(buildLineShaft(false)) +
      44 * triangles(buildStairTread(false));
    expect(across).toBeLessThan(12_000);
  });

  it('never lets anything of the wheel meet its stand, the floor or the beam', () => {
    const { boundingBox } = buildFlywheel();
    const { x, y } = boundingBox!.max;
    expect(FLYWHEEL.y - Math.max(x, y)).toBeGreaterThan(0.15);
    expect(FLYWHEEL.y + y).toBeLessThan(LINE_SHAFT.y);
    // The rim passes the line shaft's column and the rail.
    expect(FLYWHEEL.x + x).toBeLessThan(LINE_SHAFT.columnX - 0.3);
  });

  it('dresses the stones in ten harps of four lands that never touch', () => {
    const lands = stoneLands(MILLSTONES.radius, 0.125);
    expect(lands).toHaveLength(40);
    const middles = lands.map((land) => {
      const n = land.length;
      return [land.reduce((s, p) => s + p[0], 0) / n, land.reduce((s, p) => s + p[1], 0) / n];
    });
    middles.forEach((a, i) =>
      middles.slice(i + 1).forEach((b) => {
        expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(0.05);
      })
    );
  });

  it('runs each belt round both its pulleys without a jump', () => {
    for (const belt of [WHEEL_BELT, MOTOR_BELT]) {
      const a = { x: 0, y: 0, heading: 0 },
        b = { x: 0, y: 0, heading: 0 };
      for (let s = 0; s < belt.length; s += 0.02) {
        belt.at(s, a);
        belt.at(s + 0.02, b);
        const gone = Math.hypot(b.x - a.x, b.y - a.y);
        expect(gone).toBeGreaterThan(0.015);
        expect(gone).toBeLessThan(0.022);
      }
    }
  });

  it('turns the shafts by the ratio of their pulleys, so that no belt slips', () => {
    expect(LINE_TURNS * LINE_SHAFT.driving.radius).toBeCloseTo(FLYWHEEL.pulley.radius);
    expect(WHEEL_BELT_FEED).toBeCloseTo(FLYWHEEL.pulley.radius);
  });
});

describe('what the wheel answers to', () => {
  it('stands dead still while the game is paused, and never spins up with the pace', () => {
    expect(wheelTurn(1, 0, 0.016)).toBe(0);
    expect(wheelTurn(1, 1, 1)).toBeCloseTo(FLYWHEEL.speed);
    expect(wheelTurn(1, 4, 1)).toBeLessThanOrEqual(2.2);
  });
  it('runs down when the plant is stopped and comes back up as gently', () => {
    let speed = 1;
    for (let i = 0; i < 30; i++) speed = wheelSpeedAfter(speed, true, 0.1);
    expect(speed).toBeGreaterThan(0.2);
    for (let i = 0; i < 30; i++) speed = wheelSpeedAfter(speed, true, 0.1);
    expect(speed).toBe(0);
    speed = wheelSpeedAfter(speed, false, 0.1);
    expect(speed).toBeGreaterThan(0);
    expect(speed).toBeLessThan(0.1);
  });
});
