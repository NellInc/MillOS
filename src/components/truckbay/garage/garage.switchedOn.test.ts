import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => window.history.replaceState(null, '', '/?terms=D12'));

import { GARAGE, GARAGE_SOLIDS, garageToWorld } from '../../../constants/garageLayout';
import { buildLoad } from './garageCrane';
import { buildGarageLorry, OPEN_HUB } from './garageLorry';
import { buildGarageRoom, buildPit, withoutBayDoors } from './garageRoom';
import {
  CRANE,
  CRANE_ROUND,
  createCrane,
  createGarageCue,
  NUT,
  sampleCrane,
  sampleFitter,
} from './garageWork';

const blocked = (x: number, z: number, radius = 0.3) => {
  const [wx, wz] = garageToWorld(x, z);
  return GARAGE_SOLIDS.find(
    (s) =>
      wx > s.minX - radius && wx < s.maxX + radius && wz > s.minZ - radius && wz < s.maxZ + radius
  )?.id;
};

describe('the garage at work (D12)', () => {
  it('lets somebody walk in beside the lorry and round to the crane, and nowhere else', () => {
    for (const [x, z] of [
      [1.75, 7],
      [1.68, 5.2],
      [1.65, 4.2],
      [1.4, 3.2],
      [0.6, 2.4],
      [0.3, 1.2],
      [-1.2, 1],
      [-2.4, -0.8],
    ])
      expect(blocked(x, z), `${x}, ${z}`).toBeUndefined();
    for (const [x, z] of [
      [3.5, 3.6],
      [3.5, 0],
      [-3, 5.1],
      [0, 5.2],
      [6, 0],
      [0, -5],
    ])
      expect(blocked(x, z), `${x}, ${z}`).toBeDefined();
  });

  it('carries the engine without a jump, over everything in its way, and sets it down on both rests', () => {
    const load = buildLoad();
    load.computeBoundingBox();
    const foot = load.boundingBox!.min.y;
    const now = createCrane();
    let before = { ...sampleCrane(0, createCrane()) };
    const lowest = { cradle: Infinity, stand: Infinity };
    for (let t = 0; t <= CRANE_ROUND; t += 0.05) {
      sampleCrane(t, now);
      if (t > 0) {
        expect(Math.hypot(now.x - before.x, now.z - before.z), `at ${t}`).toBeLessThan(0.03);
        expect(Math.abs(now.hook - before.hook), `at ${t}`).toBeLessThan(0.02);
        expect(Math.abs(now.swing - before.swing), `at ${t}`).toBeLessThan(0.006);
      }
      const bottom = now.hook + foot;
      const near = (p: { x: number }) => Math.abs(now.x - p.x) < 0.02;
      if (near(GARAGE.cradle)) lowest.cradle = Math.min(lowest.cradle, bottom);
      else if (near(GARAGE.stand)) lowest.stand = Math.min(lowest.stand, bottom);
      // Between the two it is over the floor by more than either rest is high.
      else if (Math.min(Math.abs(now.x - GARAGE.cradle.x), Math.abs(now.x - GARAGE.stand.x)) > 0.6)
        expect(bottom).toBeGreaterThan(GARAGE.stand.top + 0.3);
      expect(now.hook).toBeLessThan(CRANE.girder - 0.4);
      before = { ...now };
    }
    expect(lowest.cradle).toBeCloseTo(GARAGE.cradle.top, 1);
    expect(lowest.stand).toBeCloseTo(GARAGE.stand.top, 1);
  });

  it('keeps the fitter’s fists on the ratchet and within reach of the shoulder', () => {
    const cue = createGarageCue();
    const hub = {
      ahead: OPEN_HUB.x - GARAGE.fitter.x,
      height: OPEN_HUB.y - GARAGE.floor,
      studs: OPEN_HUB.studs,
      count: OPEN_HUB.count,
    };
    const at = new THREE.Vector3();
    for (let t = 0; t < NUT * 3; t += 0.1) {
      sampleFitter(cue, t, hub);
      const { tool, state } = cue;
      for (const hand of [state.left, state.right]) {
        at.set(hand.x - tool.x, hand.y - tool.y, hand.z - tool.z);
        const along = at.dot(tool.up);
        expect(along).toBeGreaterThan(0.2);
        expect(along).toBeLessThan(0.62);
        expect(at.addScaledVector(tool.up, -along).length(), `off the bar at ${t}`).toBeLessThan(
          0.14
        );
        // From between the shoulders of somebody bent to it.
        expect(Math.hypot(hand.x, hand.y - 1.25, hand.z - 0.22)).toBeLessThan(0.78);
      }
      // The socket stays before the hub, never in the lorry.
      expect(tool.z).toBeLessThan(hub.ahead);
    }
  });

  it('takes only the painted doors out of the delivered building', () => {
    const wall = new THREE.PlaneGeometry(12, 5).translate(0, 2.5, 4.4);
    const doors = new THREE.PlaneGeometry(4, 5).translate(3, 2.5, 5.15 - 0.519999981);
    const both = new THREE.BufferGeometry();
    both.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [...wall.attributes.position.array, ...doors.attributes.position.array],
        3
      )
    );
    both.setIndex([...wall.index!.array, ...[...doors.index!.array].map((i) => i + 4)]);
    expect(withoutBayDoors(both).index!.count).toBe(6);
  });

  it('is sound to draw, and no heavier than a room should be', () => {
    const room = buildGarageRoom();
    const lorry = buildGarageLorry();
    let triangles = 0;
    for (const g of [
      room.shell,
      room.fittings,
      ...room.glass,
      lorry.body,
      lorry.glass,
      buildPit(),
    ]) {
      for (const name of ['position', 'normal', 'color'])
        expect(
          (g.getAttribute(name).array as Float32Array).every(Number.isFinite),
          `${g.name} ${name}`
        ).toBe(true);
      triangles += (g.index?.count ?? g.attributes.position.count) / 3;
    }
    expect(triangles).toBeLessThan(48_000);
  });
});
