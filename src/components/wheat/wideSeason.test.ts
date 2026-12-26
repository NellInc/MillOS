// @vitest-environment node
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { WHEAT_STARTS } from '../../simulation/valleySeason';
import { BEFORE_THE_EYE, createWideSeason, PATIENCE } from './wideSeason';

const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.5, 600);
const look = (x: number) => {
  camera.position.set(0, 20, 0);
  camera.lookAt(x, 0, -20);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
};
const [FIELDS, AWAY] = [120, -120];
const { stubble, green } = WHEAT_STARTS;

describe('the harvest and the seed bed of the wide fields', () => {
  const start = (year: number, pinned = false) => {
    const clock = { year };
    const season = createWideSeason(
      () => clock.year,
      () => pinned
    );
    season(camera);
    return (at: number) => {
      clock.year = at;
      return season(camera).wheat;
    };
  };

  it.each([
    ['gold', stubble, 'stubble'],
    ['ploughed', green, 'green'],
  ] as const)(
    'keeps the %s while a field is in view, and changes behind the back',
    (was, at, is) => {
      look(FIELDS);
      const wheat = start(3 + at - 0.001);
      const { state, height, ripeness } = wheat(3 + at + 0.001);
      expect(state).toBe(was);
      expect([height, ripeness]).toEqual(was === 'gold' ? [1, 1] : [0, 0]);
      look(AWAY);
      expect(wheat(3 + at + 0.001).state).toBe(is);
      look(FIELDS);
      expect(wheat(3 + at + 0.002).state).toBe(is);
    }
  );

  it('does not wait for ever, nor for a year put in place by hand, nor over a loaded game', () => {
    look(FIELDS);
    const done = PATIENCE + BEFORE_THE_EYE + 0.0001;
    expect(start(stubble - 0.001)(stubble + done).state).toBe('stubble');
    expect(start(stubble - 0.001, true)(stubble + 0.001).state).toBe('stubble');
    expect(start(stubble - 0.001)(0.5).state).toBe('green');
    expect(start(stubble + 0.001)(stubble + 0.001).state).toBe('stubble');
  });

  it.each([
    ['gold', stubble],
    ['ploughed', green],
  ] as const)('comes over the %s without a leap for somebody who never looks away', (was, at) => {
    look(FIELDS);
    const wheat = start(at - 0.001);
    let last = wheat(at + PATIENCE).height;
    expect(last).toBe(was === 'gold' ? 1 : 0);
    for (let i = 1; i <= 50; i++) {
      const { height, state } = wheat(at + PATIENCE + (i / 49.9) * BEFORE_THE_EYE);
      // The last step is from straw as short as stubble to the stubble itself.
      expect(Math.abs(height - last)).toBeLessThan(i < 50 ? 0.02 : 0.18);
      if (i < 50) expect(state).toBe(was);
      else expect(state).not.toBe(was);
      last = height;
    }
  });
});
