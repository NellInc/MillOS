import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=none,E8,E8boat,A25'));

import { CANAL_BOAT_BUILT } from '../../constants/canalBoatShape';
import {
  canalGateState,
  canalLockBlocks,
  canalLockWalkingHeight,
} from '../../constants/canalLockLayout';
import {
  CANAL_SAILINGS,
  CANAL_VOYAGE_SECONDS,
  createCanalVoyageSample,
  sampleCanalVoyage,
} from '../../simulation/canalVoyage';
import {
  CANAL_HANDS,
  TRAY,
  createCanalCargo,
  createCrewPose,
  sampleCanalCargo,
  sampleCanalCrew,
} from '../../simulation/canalWork';
import { createShade } from '../shade/MoverShade';
import { createFlourTestState } from '../workers/flourTest';
import { crewHands } from './canalCrewHands';
import { canalCargoDrawn, canalCargoNow } from './canalVoyageNow';
import { createNarrowboatBody } from './narrowboat';

const SAILING = CANAL_SAILINGS[1];
const hourAt = (second: number) => SAILING + second / 120;

describe('the boat, her crew and her load (E8boat)', () => {
  const pose = createCrewPose();
  const voyage = createCanalVoyageSample();
  const gatesAt = (second: number) => {
    sampleCanalVoyage(hourAt(second), voyage);
    canalGateState.lower = voyage.lower;
    canalGateState.upper = voyage.upper;
  };

  it('keeps everybody on stone or on a shut gate, clear of the beams', () => {
    expect(CANAL_BOAT_BUILT).toBe(true);
    const wrong: string[] = [];
    for (let second = 0; second < CANAL_VOYAGE_SECONDS; second += 0.5) {
      gatesAt(second);
      for (const who of ['west', 'east'] as const) {
        const { walk } = sampleCanalCrew(who, hourAt(second), pose);
        if (walk.z > 74) continue;
        if (
          canalLockWalkingHeight(walk.x, walk.z) === null ||
          canalLockBlocks(walk.x, walk.z, walk.y, 0.2)
        )
          wrong.push(`${who} ${second} ${walk.x.toFixed(2)}, ${walk.z.toFixed(2)}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('has a hand on every beam while it moves, within an arm’s reach', () => {
    const hands = createFlourTestState();
    let moved = 0;
    let last = [0, 0];
    for (let second = 0; second < CANAL_VOYAGE_SECONDS; second += 0.25) {
      gatesAt(second);
      const now = [voyage.lower, voyage.upper];
      const gate = now.findIndex((open, i) => Math.abs(open - last[i]) > 1e-4);
      last = now;
      if (gate < 0) continue;
      moved++;
      for (const who of ['west', 'east'] as const) {
        sampleCanalCrew(who, hourAt(second), pose);
        expect(['push', 'draw'], `${who} at ${second}`).toContain(pose.act);
        expect(pose.gate).toBe(gate);
        crewHands(who, pose, voyage, 0, hourAt(second), hands);
        if (pose.grip < 1) continue;
        for (const hand of [hands.left, hands.right]) {
          expect(Math.hypot(hand.x, hand.z), `${who} at ${second}`).toBeLessThan(0.68);
          expect(hand.z).toBeGreaterThan(0.2);
        }
      }
    }
    expect(moved).toBeGreaterThan(80);
  });

  it('walks at a human pace and never leaps', () => {
    for (const who of CANAL_HANDS) {
      let last: { x: number; z: number; aboard: boolean } | null = null;
      for (let second = -60; second < CANAL_VOYAGE_SECONDS; second += 0.1) {
        const { walk, aboard } = sampleCanalCrew(who, hourAt(second), pose);
        if (last && !aboard && !last.aboard)
          expect(Math.hypot(walk.x - last.x, walk.z - last.z), `${who} ${second}`).toBeLessThan(
            0.2
          );
        last = { x: walk.x, z: walk.z, aboard };
      }
    }
  });

  it('takes one tray up on each voyage, and loses none', () => {
    const cargo = createCanalCargo();
    const count = (hour: number) => {
      sampleCanalCargo(hour, cargo);
      return ['wharf', 'hook', 'boat', 'landing'].map(
        (on) => cargo.trays.filter((tray) => tray.on === on).length
      );
    };
    expect(count(3)).toEqual([TRAY.count, 0, 0, 0]);
    CANAL_SAILINGS.forEach((hour, i) => {
      expect(count(hour)).toEqual([TRAY.count - 1 - i, 0, 1, i]);
      expect(count(hour + CANAL_VOYAGE_SECONDS / 120)).toEqual([TRAY.count - 1 - i, 0, 0, i + 1]);
    });
    // The same hour always shows the same, whichever way the clock came to it.
    const there = JSON.stringify(sampleCanalCargo(hourAt(-30), cargo));
    sampleCanalCargo(22, cargo);
    expect(JSON.stringify(sampleCanalCargo(hourAt(-30), cargo))).toBe(there);
  });

  it('fits the lock, and her sides stay whole', () => {
    const body = createNarrowboatBody();
    body.computeBoundingBox();
    const { min, max } = body.boundingBox!;
    expect(max.x - min.x).toBeLessThan(2.4);
    expect(max.z - min.z).toBeLessThan(13.2);
    expect((body.index?.count ?? body.getAttribute('position').count) / 3).toBeLessThan(12000);
    for (const v of body.getAttribute('position').array as Float32Array)
      if (!Number.isFinite(v)) throw new Error('a corner nowhere');
  });

  it('shades the ground under standing trays, and nothing before they have a place', () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 500);
    const shade = createShade();
    const lookAt = (x: number, z: number) => {
      camera.position.set(x, 6, z + 6);
      camera.lookAt(x, 0, z);
      camera.updateMatrixWorld(true);
      return shade.update(scene, camera, 1, 64);
    };
    // Every tray starts at the world's middle, which is the hall's floor.
    expect(lookAt(0, 0)).toBe(0);
    sampleCanalCargo(3, canalCargoNow);
    canalCargoDrawn.current = true;
    // Two stacks of two at the wharf: only the lower trays touch the ground.
    expect(lookAt(-152.9, 15.6)).toBe(2);
    expect(lookAt(0, 0)).toBe(0);
    canalCargoDrawn.current = false;
    shade.dispose();
  });
});
