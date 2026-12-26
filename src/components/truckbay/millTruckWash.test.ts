/**
 * The truck wash and the mill's own lorry (art entry D8): the lorry fits its
 * lane, the brushes meet it, nothing else in the yard does, and the round is
 * one unbroken movement.
 */
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { TRUCK_WASH, TRUCK_WASH_SOLIDS, WASH_SCALE_SHIFT_Z } from '../../constants/truckWashLayout';
import { artOn } from '../../runtime/artSwitches';
import { stagingBounds } from '../../simulation/layoutPlanning';
import { WALKING_OBSTACLES, walkingObstacleBlocks } from '../../utils/walkingObstacles';
import { STAGING_LAYOUT } from './palletStagingLayout';
import {
  APRON_CAR_BAYS,
  APRON_STAGING_BAYS,
  SHIPPING_STAGING_LETTERING,
  TRUCK_STAGING_LETTERING,
  dockDressingFootprints,
} from './dockYardDressingLayout';
import {
  LORRY,
  LORRY_PROFILE,
  LORRY_SIDE_PANEL,
  LORRY_WHEELS,
  millLorryBody,
  millLorryFar,
  millLorryWheel,
} from './millLorryBody';
import { createTruckController, stepTruckController } from './truckController';
import { truckWashShapes } from './truckWashBody';
import {
  SIDE_BRUSH,
  TOP_BRUSH,
  WASH_FIRST_SECONDS,
  WASH_TIMES,
  createWashRound,
  inLorryWay,
  topBrushHeight,
  washRound,
} from './truckWashMotion';
import { millLorryBlocks, millLorryNow } from './truckWashNow';
import { YARD_BEDS, shippingLaneDistance } from './yardGroundLayout';
import { createShuntPose, shuntPose, shuntRoundSeconds } from './yardShunt';
import { metresToMovingShunt } from './yardShuntNow';

const W = TRUCK_WASH;
interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}
const meet = (a: Rect, b: Rect) =>
  a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;

/** Everything the wash and its lorry ever cover, mirrors included. */
const LANE: Rect = {
  minX: W.x - LORRY.mirrorHalfWidth,
  maxX: W.x + LORRY.mirrorHalfWidth,
  minZ: W.z + W.startZ - LORRY.halfLength,
  maxZ: W.z + W.restZ + LORRY.halfLength,
};
const PAD: Rect = {
  minX: W.x + W.pad.minX - 0.07,
  maxX: W.x + W.pad.maxX + 0.07,
  minZ: W.z + W.pad.minZ - 0.07,
  maxZ: W.z + W.pad.maxZ + 0.07,
};
const CLAIMED = [LANE, PAD];

/** Drawn width of the staging words at one metre of type, measured from the plan. */
const WORDS_WIDTH = 8;
const letteringBounds = (at: { x: number; z: number; fontSize: number }): Rect => ({
  minX: at.x - (at.fontSize * WORDS_WIDTH) / 2,
  maxX: at.x + (at.fontSize * WORDS_WIDTH) / 2,
  minZ: at.z - at.fontSize / 2,
  maxZ: at.z + at.fontSize / 2,
});

const eachMoment = (step: number, visit: (t: number, at: ReturnType<typeof washRound>) => void) => {
  const out = createWashRound();
  for (let t = 0; t < WASH_TIMES.round; t += step) visit(t, washRound(t, out));
};

describe('where the truck wash stands', () => {
  it('is on the front yard, clear of the staging bays, the car bays and the lettering', () => {
    for (const area of CLAIMED) {
      expect(area.minZ).toBeGreaterThan(50);
      expect(area.maxZ).toBeLessThan(110);
      const lastBay = Math.max(...APRON_STAGING_BAYS.xs);
      expect(area.minX).toBeGreaterThan(lastBay + 1);
      expect(area.minX).toBeGreaterThan(
        APRON_CAR_BAYS.x0 + APRON_CAR_BAYS.pitch * APRON_CAR_BAYS.count
      );
      for (const solid of dockDressingFootprints()) expect(meet(area, solid)).toBe(false);
      for (const bed of YARD_BEDS) expect(meet(area, bed)).toBe(false);
      expect(meet(area, stagingBounds('shipping', [...STAGING_LAYOUT.shippingOrigin]))).toBe(false);
    }
  });

  it('is clear of the painted words, which move out from under it', () => {
    // D8 is off here, so the words lie where they did, and the wash would cover them.
    const old = letteringBounds(TRUCK_STAGING_LETTERING);
    if (!artOn('D8')) {
      expect(SHIPPING_STAGING_LETTERING).toBe(TRUCK_STAGING_LETTERING);
      expect(CLAIMED.some((area) => meet(area, old))).toBe(true);
      return;
    }
    const words = letteringBounds(SHIPPING_STAGING_LETTERING);
    for (const area of CLAIMED) expect(meet(area, words)).toBe(false);
    for (const bed of YARD_BEDS) expect(meet(words, bed)).toBe(false);
    for (const solid of dockDressingFootprints()) expect(meet(words, solid)).toBe(false);
  });

  it('has tarmac under every wheel of the lorry, in and out', () => {
    if (!artOn('D8') || !artOn('D20')) return;
    const onPad = (z: number) => z > PAD.minZ && z < PAD.maxZ;
    for (let z = LANE.minZ; z <= LANE.maxZ; z += 0.5)
      for (const x of [W.x - 1.2, W.x + 1.2])
        if (!onPad(z)) expect(shippingLaneDistance(x, z), `${x}, ${z}`).toBeLessThan(0);
  });

  it('leaves the second weighbridge and its booth clear once they move up', () => {
    const deck = {
      minX: -18.1,
      maxX: -13.9,
      minZ: 92.75 + WASH_SCALE_SHIFT_Z,
      maxZ: 107.25 + WASH_SCALE_SHIFT_Z,
    };
    expect(deck.maxZ).toBeLessThan(110.3);
    for (const area of CLAIMED) expect(meet(area, deck)).toBe(false);
  });

  it('is never touched by the shipping lorry, whose sweep stays metres to the east', () => {
    let state = createTruckController('shipping');
    let west = Infinity;
    for (let frame = 0; frame < 30 * 240; frame += 1) {
      const step = stepTruckController(state, {
        deltaSeconds: 1 / 30,
        arrivalReady: false,
        safetyHold: false,
        serviceComplete: true,
        speedMultiplier: 1,
      });
      state = step.state;
      const { pose } = step;
      for (const [yaw, from, to, half] of [
        [pose.rotation, -1, 5, 1.35],
        [pose.rotation + pose.articulation, -11.76, -0.2, 1.3],
      ])
        for (const along of [from, (from + to) / 2, to])
          for (const across of [-half, half]) {
            const z = pose.z + Math.cos(yaw) * along - Math.sin(yaw) * across;
            if (z < LANE.minZ - 1 || z > LANE.maxZ + 1) continue;
            west = Math.min(west, pose.x + Math.sin(yaw) * along + Math.cos(yaw) * across);
          }
      if (step.departedThisStep) break;
    }
    expect(west).toBeGreaterThan(PAD.maxX + 1);
  });

  it('is nowhere near the yard tractor’s round', () => {
    const pose = createShuntPose();
    let nearest = Infinity;
    for (let t = 0; t < shuntRoundSeconds(); t += 1) {
      shuntPose(t, pose);
      for (const z of [LANE.minZ, W.z, LANE.maxZ])
        nearest = Math.min(nearest, metresToMovingShunt(W.x, z, pose));
    }
    expect(nearest).toBeGreaterThan(10);
  });
});

describe('the lorry in the wash', () => {
  it('fits between the wheel rails and the columns, mirrors and all', () => {
    const outerTyre = Math.max(...LORRY_WHEELS.map(([x]) => Math.abs(x))) + LORRY.wheelWidth / 2;
    expect(outerTyre).toBeLessThan(W.laneHalfWidth - 0.05);
    for (const solid of TRUCK_WASH_SOLIDS) expect(meet(LANE, solid)).toBe(false);
    // Under the beams and the lifted top brush.
    expect(LORRY.height).toBeLessThan(TOP_BRUSH.idleY - TOP_BRUSH.radius * 0.8);
    // Between the side brushes at rest.
    expect(SIDE_BRUSH.idleX - SIDE_BRUSH.radius * 0.8).toBeGreaterThan(LORRY.mirrorHalfWidth);
  });

  it('is touched by all three brushes on its way out, and never run into', () => {
    let sides = 0;
    let roof = 0;
    eachMoment(0.1, (_, at) => {
      const beside = at.lorryZ + 1.5 > W.sideBrushZ && at.lorryZ - 3.3 < W.sideBrushZ;
      // The shaft and the core round it keep well off the paint.
      expect(at.sideX).toBeGreaterThan(LORRY.halfWidth + 0.3);
      if (beside && at.sideX - SIDE_BRUSH.radius < LORRY.halfWidth) sides += 1;
      const under = topBrushHeight(at.lorryZ);
      if (under > 0) {
        expect(at.topY).toBeGreaterThan(under - 0.35);
        if (at.spin > 0.9 && at.topY < under + 0.12) roof += 1;
      }
    });
    expect(sides).toBeGreaterThan(80);
    expect(roof).toBeGreaterThan(80);
  });

  it('moves without a jump, comes home where it left, and is held out of any rush', () => {
    const before = washRound(0, createWashRound());
    const after = washRound(WASH_TIMES.round - 1e-6, createWashRound());
    expect(after.lorryZ).toBeCloseTo(before.lorryZ, 3);
    expect(Math.cos(after.brushAngle)).toBeCloseTo(Math.cos(before.brushAngle), 3);
    let last: { z: number; side: number; top: number; angle: number } | null = null;
    eachMoment(0.05, (_, at) => {
      if (last) {
        expect(Math.abs(at.lorryZ - last.z)).toBeLessThan(0.056);
        expect(Math.abs(at.sideX - last.side)).toBeLessThan(0.05);
        expect(Math.abs(at.topY - last.top)).toBeLessThan(0.05);
        expect(at.brushAngle - last.angle).toBeGreaterThan(-1e-6);
        expect(at.brushAngle - last.angle).toBeLessThan(0.5);
      }
      last = { z: at.lorryZ, side: at.sideX, top: at.topY, angle: at.brushAngle };
    });
  });

  it('goes in dirty, comes out clean on a wet floor, and rests first and longest', () => {
    const start = washRound(WASH_TIMES.forward, createWashRound());
    expect(start.dirt).toBeGreaterThan(0.95);
    const end = washRound(WASH_TIMES.done, createWashRound());
    expect(end.dirt).toBeLessThan(0.1);
    expect(end.floor).toBeGreaterThan(0.9);
    expect(end.lorryZ).toBeCloseTo(W.restZ, 5);
    const opening = washRound(WASH_FIRST_SECONDS, createWashRound());
    expect(opening.speed).toBe(0);
    expect(opening.spin).toBe(0);
    expect(WASH_TIMES.warn / WASH_TIMES.round).toBeGreaterThan(0.6);
  });

  it('waits for anyone in its way, whichever way it is going', () => {
    const back = washRound(WASH_TIMES.reverse + 5, createWashRound());
    expect(back.speed).toBeLessThan(0);
    expect(inLorryWay(back, W.x, W.z + back.lorryZ - 6)).toBe(true);
    expect(inLorryWay(back, W.x + 4, W.z + back.lorryZ - 6)).toBe(false);
    const on = washRound(WASH_TIMES.forward + 20, createWashRound());
    expect(on.speed).toBeGreaterThan(0);
    expect(inLorryWay(on, W.x, W.z + on.lorryZ + 6)).toBe(true);
    // Somebody in among the turning brushes holds it too.
    expect(inLorryWay(on, W.x, W.z)).toBe(true);
    const rest = washRound(20, createWashRound());
    expect(inLorryWay(rest, W.x, W.z)).toBe(false);
  });
});

describe('what a walker meets', () => {
  afterEach(() => {
    millLorryNow.present = false;
  });

  it('changes nothing while D8 is off', () => {
    if (artOn('D8')) return;
    expect(WALKING_OBSTACLES.some(({ id }) => id.startsWith('truck-wash'))).toBe(false);
    expect(walkingObstacleBlocks(W.x, W.z + W.restZ, 0.4)).toBe(false);
  });

  it('can walk the lane when the lorry is out of it, and not through the lorry', () => {
    const inColumns = (x: number, z: number) =>
      TRUCK_WASH_SOLIDS.some((s) => x > s.minX && x < s.maxX && z > s.minZ && z < s.maxZ);
    expect(inColumns(W.x, W.z)).toBe(false);
    expect(inColumns(W.x + W.columnX, W.z)).toBe(true);
    Object.assign(millLorryNow, {
      present: true,
      minX: W.x - 1.15,
      maxX: W.x + 1.15,
      minZ: 88,
      maxZ: 95,
    });
    expect(millLorryBlocks(W.x, 91, 0.4)).toBe(true);
    expect(millLorryBlocks(W.x + 1.5, 91, 0.4)).toBe(true);
    expect(millLorryBlocks(W.x + 1.6, 91, 0.4)).toBe(false);
    expect(millLorryBlocks(W.x, 95.5, 0.4)).toBe(false);
  });
});

describe('the shapes', () => {
  const shapes: Record<string, () => THREE.BufferGeometry> = {
    'frame, painted': () => truckWashShapes.frame().paint,
    'frame, matt': () => truckWashShapes.frame().matt,
    brush: truckWashShapes.brush,
    pad: truckWashShapes.pad,
    'wash from afar': truckWashShapes.far,
    'lorry, painted': () => millLorryBody().paint,
    'lorry, matt': () => millLorryBody().matt,
    wheel: millLorryWheel,
    'lorry from afar': millLorryFar,
  };
  it.each(Object.entries(shapes))('%s is sound and small enough to pack', (_, make) => {
    const geometry = make();
    const position = geometry.getAttribute('position');
    expect((position.array as Float32Array).every(Number.isFinite)).toBe(true);
    expect(geometry.getAttribute('normal').count).toBe(position.count);
    expect(geometry.getAttribute('color')).toBeDefined();
    expect(position.count).toBeLessThanOrEqual(32767);
    expect(geometry.index!.count).toBeLessThanOrEqual(24000);
  });

  it('are cheap from across the yard', () => {
    const triangles = [truckWashShapes.pad(), truckWashShapes.far(), millLorryFar()].reduce(
      (sum, g) => sum + g.index!.count / 3,
      0
    );
    expect(triangles).toBeLessThan(6000);
  });

  it('keep the lorry inside the size everything else is told, wheels on the ground', () => {
    const box = new THREE.Box3();
    for (const g of [millLorryBody().paint, millLorryBody().matt, millLorryBody().glass]) {
      g.computeBoundingBox();
      box.union(g.boundingBox!);
    }
    expect(box.max.y).toBeLessThan(LORRY.height + 0.03);
    expect(Math.max(-box.min.x, box.max.x)).toBeLessThan(LORRY.mirrorHalfWidth + 0.03);
    expect(Math.max(-box.min.z, box.max.z)).toBeLessThan(LORRY.halfLength + 0.12);
    for (const [, y] of LORRY_PROFILE) expect(y).toBeLessThanOrEqual(LORRY.height + 1e-6);
    expect(LORRY_SIDE_PANEL.x).toBe(LORRY.halfWidth);
    const wheel = millLorryWheel();
    wheel.computeBoundingBox();
    expect(wheel.boundingBox!.min.y).toBeCloseTo(-LORRY.wheelRadius, 2);
  });
});
