import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { getTruckControllerPose, createTruckController, SERVICE_ORDER } from './truckController';
import { landingZ, moundReach } from './grainPour';
import { DOCK_FLOOR_MARKINGS } from './dockApronLayout';
import {
  clearOfGrate,
  GOODS_STORE,
  goodsStoreLining,
  GRATE,
  RECEIVING_STAND,
} from './grainIntakeParts';
import {
  EARLIEST_LEAVING_SECONDS,
  FULL_DEPTH,
  GRAIN_GONE_SECONDS,
  readGrainTip,
  restGrainTip,
  showGrainIntake,
  stepGrainIntake,
  TIPPER,
  visitAt,
  type GrainIntakeNow,
} from './grainTipMotion';
import { TRAILER_FORK_SLOT_Z } from './hollowTrailerParts';
import {
  createLoadGeometry,
  gateAngle,
  loadDepth,
  TIPPER_GATE,
  tipperBox,
  TIPPER_WHEEL_LAYOUT,
  writeLoad,
} from './tipperBody';

const docked = createTruckController('receiving', true, 'docked');
const at = (seconds: number) => readGrainTip(visitAt(docked, seconds), restGrainTip());
/** A point of the body's frame, in the lorry's. */
const lifted = (y: number, z: number, tilt: number) => ({
  y: TIPPER.pivotY + y * Math.cos(tilt) + z * Math.sin(tilt),
  z: TIPPER.pivotZ + z * Math.cos(tilt) - y * Math.sin(tilt),
});
const still = (): GrainIntakeNow => ({
  ...restGrainTip(),
  pit: 0,
  belt: 0,
  travel: 0,
  dust: 0,
  seconds: 0,
});

describe('the grain lorry tips and leaves empty (D6)', () => {
  it('comes full, runs out before its transfer can end, and only ever loses grain', () => {
    expect(at(0).fill).toBe(1);
    let last = 1;
    for (let t = 0; t <= 9.9; t += 0.1) {
      const { fill } = at(t);
      expect(fill).toBeLessThanOrEqual(last + 1e-9);
      last = fill;
    }
    expect(GRAIN_GONE_SECONDS).toBeLessThan(EARLIEST_LEAVING_SECONDS);
    expect(last).toBe(0);
    for (const phase of ['pulling_out', 'turning_out', 'accelerating', 'leaving'] as const)
      expect(
        readGrainTip({ ...docked, phase, servicePhase: 'approach' }, restGrainTip()).fill
      ).toBe(0);
  });

  it('has its body down and its gate shut before it pulls out', () => {
    // 5 s of leaving steps, then 2 s of starting up.
    for (const t of [14.95, 16, 16.95]) {
      expect(at(t).tilt).toBeCloseTo(0, 5);
      expect(at(t).gate).toBeCloseTo(0, 5);
    }
    expect(at(9.5).tilt).toBeCloseTo(TIPPER.tilt, 5);
  });

  it('brings its empty body down while it waits for the forklift, and leaves without lifting it', () => {
    const now = still();
    const waited = (seconds: number) => ({
      ...docked,
      servicePhase: 'transfer' as const,
      serviceElapsed: seconds,
    });
    for (let t = 0; t < 10; t += 0.05) showGrainIntake(now, visitAt(docked, t), 0.05);
    expect(now.tilt).toBeCloseTo(TIPPER.tilt, 5);
    for (let t = 4.8; t < 20; t += 0.05) {
      const { tilt } = now;
      showGrainIntake(now, waited(t), 0.05);
      expect(now.tilt).toBeLessThanOrEqual(tilt + 1e-9);
    }
    expect(now.gate).toBeCloseTo(0, 5);
    for (let t = 10; t < 17; t += 0.05) {
      showGrainIntake(now, visitAt(docked, t), 0.05);
      expect(now.tilt).toBeCloseTo(0, 5);
      expect(now.gate).toBeCloseTo(0, 5);
    }
  });

  it('never jumps from one step of the visit to the next', () => {
    let last = at(0);
    for (let t = 0.02; t < 17; t += 0.02) {
      const now = at(t);
      expect(Math.abs(now.tilt - last.tilt)).toBeLessThan(0.02);
      expect(Math.abs(now.gate - last.gate)).toBeLessThan(0.05);
      expect(Math.abs(now.fill - last.fill)).toBeLessThan(0.02);
      last = now;
    }
  });

  it('clears the dock canopy and the store behind it', () => {
    // Measured on the canopy model: its front edge hangs over world z -60.6 (here -1.68), 5.65 m up.
    const box = tipperBox();
    const position = box.getAttribute('position');
    for (let tilt = 0; tilt <= TIPPER.tilt + 1e-9; tilt += TIPPER.tilt / 12)
      for (let i = 0; i < position.count; i += 1) {
        const p = lifted(position.getY(i), position.getZ(i), tilt);
        if (p.z < -1.63) expect(p.y).toBeLessThan(5.35);
      }
    for (let t = 0; t < 17; t += 0.1) {
      const now = at(t);
      const hinge = lifted(TIPPER_GATE.y, TIPPER_GATE.z, now.tilt);
      const swing = gateAngle(now) - now.tilt;
      const foot = {
        y: hinge.y - TIPPER_GATE.height * Math.cos(swing),
        z: hinge.z - TIPPER_GATE.height * Math.sin(swing),
      };
      expect(foot.z).toBeGreaterThan(GOODS_STORE.front + 0.5);
      expect(foot.y).toBeGreaterThan(GRATE.barTop + 0.4);
    }
  });

  it('lands the wheat on the grate, with the whole heap inside the kerb', () => {
    for (const tilt of [0.35, 0.5, TIPPER.tilt]) {
      expect(landingZ(tilt)).toBeLessThan(GRATE.z + GRATE.halfLength);
      expect(landingZ(tilt)).toBeGreaterThan(GRATE.z - GRATE.halfLength);
    }
    expect(Math.abs(landingZ() - GRATE.z) + moundReach(1)).toBeLessThan(GRATE.halfLength + 0.2);
    expect(moundReach(1) * 1.18 * 1.1).toBeLessThan(GRATE.halfWidth);
  });

  it('keeps the load in the body, and its volume right while the body is down', () => {
    const geometry = createLoadGeometry();
    const p = geometry.getAttribute('position');
    for (const [fill, tilt] of [
      [1, 0],
      [0.8, 0.45],
      [0.4, TIPPER.tilt],
      [0.05, TIPPER.tilt],
    ]) {
      writeLoad(geometry, fill, tilt, tilt > 0 ? 1 : 0);
      for (let i = 0; i < p.count; i += 1) {
        expect(p.getY(i)).toBeLessThan(TIPPER.floorY + TIPPER.sideHeight + 0.75);
        expect(Number.isFinite(p.getY(i))).toBe(true);
      }
    }
    expect(loadDepth(2, 0.5, 0)).toBeCloseTo(FULL_DEPTH / 2, 5);
    expect(loadDepth(4.5, 0.2, TIPPER.tilt)).toBeLessThan(loadDepth(0, 0.2, TIPPER.tilt));
    geometry.dispose();
  });

  it('fills the pit, starts the elevator once grain stands in it, and stops it when it is empty', () => {
    const now = still();
    let started = -1;
    for (let t = 0; t < 9.2; t += 1 / 60) {
      readGrainTip(visitAt(docked, t), now);
      stepGrainIntake(now, 1 / 60);
      if (now.belt > 0 && started < 0) started = t;
    }
    expect(started).toBeGreaterThan(1.9);
    expect(started).toBeLessThan(5);
    expect(now.pit).toBeGreaterThan(0.6);
    now.pour = 0;
    const before = now.travel;
    stepGrainIntake(now, 40);
    expect(now.pit).toBeLessThan(0.01);
    expect(now.belt).toBe(0);
    expect(now.travel).toBeGreaterThan(before);
    const stopped = now.travel;
    stepGrainIntake(now, 0);
    stepGrainIntake(now, 5);
    expect(now.travel).toBe(stopped);
  });

  it('reads the controller and changes nothing in it', () => {
    for (let t = 0; t < 17; t += 0.5) {
      const truck = visitAt(docked, t);
      const pose = JSON.stringify(getTruckControllerPose(truck));
      Object.freeze(truck);
      readGrainTip(truck, restGrainTip());
      expect(JSON.stringify(getTruckControllerPose(truck))).toBe(pose);
    }
    expect(SERVICE_ORDER).toContain('transfer');
  });

  it('stands its last axle in the chocks, and leaves the forklift its own pallet space', () => {
    // The dock lays its chocks at world z -60 and -61.
    const last = Math.min(...TIPPER_WHEEL_LAYOUT.map(([, , z]) => z));
    expect(RECEIVING_STAND.z - last).toBeCloseTo(-60.5, 1);
    for (const [, z] of GOODS_STORE.pallets)
      expect(z - 0.4).toBeGreaterThan(TRAILER_FORK_SLOT_Z + 0.4);
    const box = new THREE.Box3().setFromBufferAttribute(
      goodsStoreLining().getAttribute('position') as THREE.BufferAttribute
    );
    expect(box.max.z).toBeLessThan(GOODS_STORE.front);
    expect(box.min.y).toBeGreaterThan(0.6);
  });

  it('stops the bay lines at the kerb, and leaves every other mark whole', () => {
    const marks = clearOfGrate(DOCK_FLOOR_MARKINGS);
    const from = -RECEIVING_STAND.z + GRATE.z - GRATE.halfLength - 50;
    const to = from + 2 * GRATE.halfLength;
    for (const mark of marks)
      if (Math.abs(mark.x) - mark.width / 2 < GRATE.halfWidth)
        expect(mark.u1 <= from || mark.u0 >= to).toBe(true);
    expect(marks).toHaveLength(DOCK_FLOOR_MARKINGS.length);
  });
});
