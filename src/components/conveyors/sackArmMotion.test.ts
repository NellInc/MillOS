import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { MILL_PALLET_LAYOUT } from '../../utils/millSack';
import { createSackArmGeometry, ARM_BONES } from './sackArmGeometry';
import {
  ARM,
  createSackArmPose,
  PALLET_COURSES,
  pairSack,
  sackArmPose,
  sacksLaid,
  type PalletPose,
} from './sackArmMotion';
import { DISPATCH_ARM } from './sackLift';

/** Where FLT01's pickup station stands. */
const PALLET: PalletPose = { x: -17.6, y: 0.084, z: 42, heading: Math.PI / 2 };
const STEPS = 3000;

describe('the palletising arm (B2)', () => {
  it('moves without a jump over a whole pallet and back to where it waits', () => {
    const a = createSackArmPose();
    const b = createSackArmPose();
    sackArmPose(DISPATCH_ARM, PALLET, 0, 0, a);
    const move = (progress: number, home: number, at: string) => {
      sackArmPose(DISPATCH_ARM, PALLET, progress, home, b);
      // A five-hundredth of a course at a time.
      expect(b.pair.distanceTo(a.pair), at).toBeLessThan(0.07);
      for (const key of ['turret', 'lower', 'upper'] as const)
        expect(Math.abs(b[key] - a[key]), `${key} ${at}`).toBeLessThan(0.05);
      Object.assign(a, b, { pair: a.pair.copy(b.pair) });
    };
    for (let i = 1; i <= STEPS; i++) move(i / STEPS, 0, `progress ${i / STEPS}`);
    for (let i = 1; i <= 500; i++) move(1, i / 500, `home ${i / 500}`);
    // Waiting over the table, and out of the forklift's lane.
    expect(b.pair.z).toBeLessThan(39);
    expect(b.pair.y).toBeGreaterThan(1.9);
  });

  it('never has to reach farther than its two links', () => {
    const pose = createSackArmPose();
    for (let i = 0; i <= STEPS; i++) {
      sackArmPose(DISPATCH_ARM, PALLET, i / STEPS, 0, pose);
      const reach =
        ARM.shoulderForward + Math.sin(pose.lower) * ARM.lower + Math.sin(pose.upper) * ARM.upper;
      const height =
        ARM.shoulderY + Math.cos(pose.lower) * ARM.lower + Math.cos(pose.upper) * ARM.upper;
      const [x, , z] = DISPATCH_ARM.base;
      expect(reach).toBeCloseTo(Math.hypot(pose.pair.x - x, pose.pair.z - z), 2);
      expect(height).toBeCloseTo(pose.pair.y + ARM.hand, 2);
    }
  });

  it('carries sacks over the walkway above a person', () => {
    const pose = createSackArmPose();
    let crossed = 0;
    for (let i = 0; i <= STEPS; i++) {
      sackArmPose(DISPATCH_ARM, PALLET, i / STEPS, 0, pose);
      if (!pose.held || pose.pair.z < 39.4 || pose.pair.z > 40.9) continue;
      crossed++;
      // The underside of the sacks.
      expect(pose.pair.y - 0.09).toBeGreaterThan(1.9);
    }
    expect(crossed).toBeGreaterThan(20);
  });

  it('sets each pair down exactly where the pallet then shows it', () => {
    const pose = createSackArmPose();
    const frame = new THREE.Matrix4();
    const laid = new THREE.Matrix4();
    const at = new THREE.Vector3();
    const pallet = new THREE.Matrix4().compose(
      new THREE.Vector3(PALLET.x, PALLET.y, PALLET.z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), PALLET.heading),
      new THREE.Vector3(1, 1, 1)
    );
    for (let course = 0; course < PALLET_COURSES; course++) {
      sackArmPose(DISPATCH_ARM, PALLET, (course + 0.9999) / PALLET_COURSES, 0, pose);
      expect(pose.held).toBe(true);
      frame.compose(
        pose.pair,
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), pose.pairYaw),
        new THREE.Vector3(1, 1, 1)
      );
      for (const side of [0, 1] as const) {
        pairSack(course, side, new THREE.Vector3(1, 1, 1), laid).premultiply(frame);
        at.setFromMatrixPosition(laid);
        const [x, y, z] = MILL_PALLET_LAYOUT[course * 2 + side].position;
        const goal = new THREE.Vector3(x, y, z).applyMatrix4(pallet);
        expect(at.distanceTo(goal), `course ${course} side ${side}`).toBeLessThan(0.012);
      }
    }
  });

  it('counts a course only once it is down', () => {
    expect(sacksLaid(0)).toBe(0);
    expect(sacksLaid(0.99 / PALLET_COURSES)).toBe(0);
    expect(sacksLaid(1 / PALLET_COURSES)).toBe(2);
    expect(sacksLaid(1)).toBe(12);
  });

  it('is one drawing of four rigid parts', () => {
    const geometry = createSackArmGeometry();
    const parts = geometry.getAttribute('skinIndex');
    const weights = geometry.getAttribute('skinWeight');
    const seen = new Set<number>();
    for (let i = 0; i < parts.count; i++) {
      seen.add(parts.getX(i));
      expect(weights.getX(i)).toBe(1);
    }
    expect(seen.size).toBe(ARM_BONES.length);
    expect(geometry.index ? geometry.index.count : parts.count).toBeLessThan(24_000);
  });
});
