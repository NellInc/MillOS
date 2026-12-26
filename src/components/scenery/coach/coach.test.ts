import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildPanelledCoach, COACH_OPENINGS } from './coachBody';
import { COACH } from './coachLayout';
import { saloonLight } from './coachLight';
import {
  gatherCompany,
  JOINTS,
  poseSitter,
  seatPassenger,
  type PassengerBody,
} from './passengerBodies';
import { LUGGAGE, PASSENGERS, sitterRoot } from './passengerPlan';
import { buildSaloon } from './saloon';
import { createFlourTestState } from '../../workers/flourTest';

const UP = new THREE.Vector3(0, 1, 0);

describe('the coaches with real windows (D15)', () => {
  it('can be seen through at every window, and nowhere between them', () => {
    const { body, trim } = buildPanelledCoach();
    const paint = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const shell = [new THREE.Mesh(body, paint), new THREE.Mesh(trim, paint)];
    const clear = (y: number, z: number) =>
      new THREE.Raycaster(new THREE.Vector3(4, y, z), new THREE.Vector3(-1, 0, 0)).intersectObjects(
        shell
      ).length === 0;
    for (const { z, sill, head } of COACH_OPENINGS) {
      expect(clear((sill + head) / 2, z), `opening at ${z}`).toBe(true);
      expect(clear(sill - 0.2, z)).toBe(false);
    }
    for (const z of COACH.bays.slice(1)) expect(clear(2.6, z - COACH.bay / 2)).toBe(false);
  });

  it('stays inside the coach it replaces', () => {
    const { body, trim } = buildPanelledCoach();
    for (const { boundingBox } of [body, trim]) {
      const { min, max } = boundingBox!;
      expect(Math.max(-min.x, max.x)).toBeLessThan(1.42);
      expect(max.y).toBeLessThan(3.95);
      expect(Math.max(-min.z, max.z)).toBeLessThan(14.5 / 2 + 0.03);
    }
    const inside = new THREE.Box3().setFromBufferAttribute(
      buildSaloon().getAttribute('position') as THREE.BufferAttribute
    );
    expect(inside.max.x).toBeLessThanOrEqual(COACH.wall + 1e-6);
    expect(inside.max.z).toBeLessThan(COACH.end);
  });

  it('seats everybody at a place of their own, head at the glass, differently in each coach', () => {
    const places = PASSENGERS.map((p) => [p.coach, p.bay, p.side, p.ahead].join());
    expect(new Set(places).size).toBe(PASSENGERS.length);
    const plans = [0, 1, 2].map((coach) => {
      const aboard = PASSENGERS.filter((p) => p.coach === coach);
      // Somebody at a window on the platform's side in every coach.
      expect(aboard.some((p) => p.side === 1)).toBe(true);
      return aboard.map((p) => [p.bay, p.side, p.ahead].join()).join(' ');
    });
    expect(new Set(plans).size).toBe(3);
    for (const p of PASSENGERS) {
      const { x, y } = sitterRoot(p);
      expect(Math.abs(x)).toBeGreaterThan(COACH.seat.x0);
      expect(Math.abs(x)).toBeLessThan(COACH.seat.x1);
      const eyes = y + 1.3;
      expect(eyes).toBeGreaterThan(COACH.window.sill);
      expect(eyes).toBeLessThan(COACH.window.head);
    }
  });

  it('keeps the luggage on the racks and apart', () => {
    const reach = { case: 0.31, trunk: 0.41, bag: 0.26, hatbox: 0.18, basket: 0.24, rods: 0.75 };
    for (const a of LUGGAGE) {
      expect(Math.abs(a.z) + reach[a.what]).toBeLessThan(COACH.partition);
      for (const b of LUGGAGE)
        if (a !== b && a.coach === b.coach && a.side === b.side)
          expect(Math.abs(a.z - b.z)).toBeGreaterThan(reach[a.what] + reach[b.what]);
    }
  });

  it('is lightest by the lamps and the windows', () => {
    const table = new THREE.Vector3(COACH.lamp.x, COACH.table.top, COACH.bays[2] + 0.12);
    const aisle = new THREE.Vector3(0, COACH.floor, COACH.bays[2]);
    const [lampByTable, skyByTable] = saloonLight(table, UP);
    const [lampOnFloor, skyOnFloor] = saloonLight(aisle, UP);
    expect(lampByTable).toBeGreaterThan(2 * lampOnFloor);
    expect(skyByTable).toBeGreaterThan(skyOnFloor);
  });

  it('gives each passenger two joints, and the luggage one that never turns', () => {
    const body = (): PassengerBody => ({
      position: new Float32Array([0, 0.5, 0, 0.1, 0.5, 0, 0, 1.4, 0]),
      normal: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      color: new Float32Array(9).fill(0.5),
      head: new Float32Array([0, 0, 1]),
      index: [0, 1, 2],
      neck: new THREE.Vector3(0, 1.2, 0),
      hands: [new THREE.Vector3(0.1, 0.9, 0.3), new THREE.Vector3(-0.1, 0.9, 0.3)],
    });
    const seated = PASSENGERS.map((who) => seatPassenger(who, body()));
    for (const coach of [0, 1, 2]) {
      const { geometry, joints } = gatherCompany(coach, seated);
      expect(joints).toHaveLength(PASSENGERS.filter((p) => p.coach === coach).length);
      const last = joints.length * JOINTS;
      const bones = geometry.getAttribute('skinIndex');
      let highest = 0;
      for (let i = 0; i < bones.count; i++) highest = Math.max(highest, bones.getX(i));
      expect(highest).toBe(last);
      expect(geometry.getAttribute('uv1').count).toBe(geometry.getAttribute('position').count);
    }
  });

  it('puts every hand within an arm of its own shoulder', () => {
    for (const p of PASSENGERS) {
      const state = createFlourTestState();
      poseSitter(p, state);
      for (const [hand, side] of [
        [state.left, 1],
        [state.right, -1],
      ] as const)
        expect(Math.hypot(hand.x - side * 0.17, hand.y - 1.02, hand.z)).toBeLessThan(0.62);
    }
  });
});
