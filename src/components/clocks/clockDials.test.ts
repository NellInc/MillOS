import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ROOM_CLOCKS } from '../facilities/roomClocks';
import { stationDials } from '../scenery/stationClockCase';
import {
  FACING_YAW,
  dialBatons,
  dialNumerals,
  handMatrix,
  handTurns,
  type ClockDial,
} from './clockDials';

const dials: readonly ClockDial[] = [
  ...ROOM_CLOCKS,
  ...stationDials({ x: 153.4, y: 4.2, z: 55.25, radius: 0.4 }, { x: 162.84, y: 3.8, z: 52.8 }),
];

/** A world point as somebody in front of the dial sees it: right, up, towards them. */
function seen(dial: ClockDial, point: THREE.Vector3) {
  const out = new THREE.Vector3(0, 0, 1).applyAxisAngle(
    new THREE.Vector3(0, 1, 0),
    FACING_YAW[dial.faces]
  );
  const from = point.clone().sub(new THREE.Vector3(...dial.at));
  const rightHand = new THREE.Vector3(0, 1, 0).cross(out);
  return { right: from.dot(rightHand), up: from.y, proud: from.dot(out) };
}

describe('clocks on the plant’s own time (A18)', () => {
  it('counts nine, noon and a quarter past five as a clock does', () => {
    expect(handTurns(9)).toEqual([0.75, 0]);
    expect(handTurns(12)).toEqual([0, 0]);
    expect(handTurns(17.25)).toEqual([5.25 / 12, 0.25]);
    expect(handTurns(NaN)).toEqual([0, 0]);
  });

  it('points every hand the right way for whoever stands in front, on every dial', () => {
    expect(new Set(dials.map((dial) => dial.faces)).size).toBe(4);
    const matrix = new THREE.Matrix4();
    for (const dial of dials)
      for (const hour of [9, 12, 17.25, 22.5]) {
        const turns = handTurns(hour);
        for (const hand of [0, 1] as const) {
          const tip = new THREE.Vector3(0, 1, 0).applyMatrix4(
            handMatrix(dial, hand, turns[hand], matrix)
          );
          const { right, up, proud } = seen(dial, tip);
          const angle = turns[hand] * Math.PI * 2;
          const reach = Math.hypot(right, up);
          expect(right / reach, `${dial.id} at ${hour}`).toBeCloseTo(Math.sin(angle), 5);
          expect(up / reach, `${dial.id} at ${hour}`).toBeCloseTo(Math.cos(angle), 5);
          expect(reach).toBeLessThan(dial.radius);
          expect(proud).toBeGreaterThan(0.005);
        }
      }
  });

  it('keeps its marks on the face, under the hands', () => {
    for (const dial of dials)
      for (const mark of [...dialBatons(dial), ...dialNumerals(dial)]) {
        const p = mark.getAttribute('position');
        for (let i = 0; i < p.count; i++) {
          const { right, up, proud } = seen(dial, new THREE.Vector3().fromBufferAttribute(p, i));
          expect(Math.hypot(right, up)).toBeLessThan(dial.radius);
          expect(proud).toBeGreaterThan(0.002);
          expect(proud).toBeLessThan(0.006);
        }
      }
  });

  it('gives each staff room one clock and the station three with two faces each', () => {
    expect(ROOM_CLOCKS.map(({ id }) => id).sort()).toEqual(
      ['first-aid', 'lockers', 'manager', 'meeting', 'staff-room'].sort()
    );
    expect(dials.length - ROOM_CLOCKS.length).toBe(6);
  });
});
