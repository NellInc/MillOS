// The hands of whoever sits and reads, and of whoever only sits (endLife).
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { createFlourTestState } from '../workers/flourTest';
import { createReader, fromSheet, HOLD, restingHands, type Reading } from './readers';

const HALF: Record<Reading, readonly [wide: number, high: number]> = {
  newspaper: [0.3, 0.4],
  book: [0.136, 0.2],
};
it.each(['newspaper', 'book'] as const)('holds a %s by its edges, print to the eyes', (kind) => {
  const [wide, high] = HALF[kind];
  for (const tall of [0.94, 1, 1.06]) {
    const reader = createReader(kind, tall, 0.3);
    const state = createFlourTestState();
    for (let t = 0; t < 50; t += 0.5) {
      reader.hands(state, t);
      reader.hold(t, 5);
      reader.paper.updateMatrix();
      const back = reader.paper.matrix.clone().invert();
      for (const { x, y, z } of [state.left, state.right]) {
        const palm = new THREE.Vector3(x, y, z).applyMatrix4(back);
        expect(Math.abs(palm.x)).toBeLessThan(wide);
        expect(palm.y).toBeGreaterThan(0);
        expect(palm.y).toBeLessThan(high / 2);
        // Behind it, by the thickness of a hand.
        expect(palm.z).toBeGreaterThan(-0.06);
        expect(palm.z).toBeLessThan(0);
      }
      expect(state.right.x).toBeLessThan(0);
      expect(state.left.x).toBe(-state.right.x);
    }
    // While reading, not while the paper has sunk.
    reader.hold(0, 5);
    reader.paper.updateMatrix();
    const middle = new THREE.Vector3(0, high / 2, 0).applyMatrix4(reader.paper.matrix);
    const toEyes = new THREE.Vector3(0, 1.19 * tall, 0.1).sub(middle).normalize();
    const print = new THREE.Vector3(...fromSheet([0, 0, 1], HOLD[kind].lean));
    expect(print.dot(toEyes)).toBeGreaterThan(0.9);
    reader.dispose();
  }
});

it('moves nobody’s hands by a jump', () => {
  const state = createFlourTestState();
  const reader = createReader('newspaper', 1, 0.8);
  for (const hands of [
    reader.hands,
    ...(['lap', 'knees', 'folded'] as const).map((how) => restingHands(how, 1, 1, 0.4)),
  ]) {
    hands(state, 0);
    for (let t = 1 / 30; t < 100; t += 1 / 30) {
      const { x, y, z } = state.right;
      const yaw = state.lookYaw;
      hands(state, t);
      expect(Math.hypot(state.right.x - x, state.right.y - y, state.right.z - z)).toBeLessThan(
        0.01
      );
      expect(Math.abs(state.lookYaw - yaw)).toBeLessThan(0.05);
    }
  }
  reader.dispose();
});
