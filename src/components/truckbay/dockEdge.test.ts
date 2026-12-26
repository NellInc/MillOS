import { beforeEach, expect, it } from 'vitest';
import { setVisualTerm } from '../../runtime/visualTerms';
import { walkingCollides } from '../../utils/firstPersonSpawn';
import {
  createManualWorldBlocked,
  manualStaticBlocked,
  shutDockDoor,
  type ManualWorldFrame,
} from '../../simulation/vehicles/forkliftManualWorld';
import {
  createManualForkliftState,
  stepManualForklift,
} from '../../simulation/vehicles/forkliftManualDrive';
import { dockEdgeBlocks } from './dockEdge';
import { DOCK_MIRROR } from './dockIronwork';
import { DOCK_SHUTTER } from './dockDoorParts';
import { COMPACT_FORK_LOAD, COMPACT_MAST_Z } from '../models/ForkliftModel';
import { DOCK_NOW, restDockMotion } from './dockServiceMotion';
import {
  createTruckController,
  getTruckControllerPose,
  stepTruckController,
  TRACTOR_FRONT_OVERHANG,
  TRAILER_REAR_OVERHANG,
} from './truckController';

// Each test switches on what it is about, whatever the game ships with.
beforeEach(() => {
  setVisualTerm('artB14', 0);
  setVisualTerm('artA15dock', 0);
  setVisualTerm('artD6', 0);
});

it('changes nothing underfoot with the switches off', () => {
  for (let x = -9; x <= 9; x += 0.5)
    for (let z = 44; z <= 58; z += 0.5) {
      expect(dockEdgeBlocks(x, z, 0.4)).toBe(false);
      expect(dockEdgeBlocks(x, -z, 0.4)).toBe(false);
    }
});

it('stops a walker in front of the rolling door, and leaves the forklift its way to the plate', () => {
  expect(walkingCollides(0, 48.4)).toBe(false);
  const forkliftBefore = manualStaticBlocked(0, 48.2, 0.6, 0, 128);
  setVisualTerm('artB14', 1);
  for (const end of [1, -1]) {
    expect(walkingCollides(0, end * 48.4)).toBe(true);
    // They can come right up to it: the body's edge ends at the leaf's face.
    expect(walkingCollides(0, end * 47.55)).toBe(false);
    expect(walkingCollides(0, end * (48 + DOCK_SHUTTER.v))).toBe(true);
  }
  expect(manualStaticBlocked(0, 48.2, 0.6, 0, 128)).toBe(forkliftBefore);
});

it.each(['shipping', 'receiving'] as const)(
  'stops a driven forklift at the shut %s door, and lets one out that it came down on',
  (dock) => {
    setVisualTerm('artB14', 1);
    const end = dock === 'shipping' ? 1 : -1;
    const now = DOCK_NOW[dock];
    const frame: ManualWorldFrame = { originGround: 0, segments: 128 };
    const blocked = createManualWorldBlocked('door-test', frame);
    let at = createManualForkliftState({ x: 0, z: end * 44, heading: end > 0 ? 0 : Math.PI });
    const drive = (throttle: number) => {
      for (let i = 0; i < 300; i += 1) {
        frame.door = shutDockDoor(at, false);
        const input = { throttle, steer: 0, lift: 0 };
        at = stepManualForklift(at, input, { loaded: false, deltaSeconds: 1 / 60, blocked });
      }
      return at.z * end;
    };
    // Low quality's reach farthest.
    const forkTips = COMPACT_MAST_Z + COMPACT_FORK_LOAD.z + COMPACT_FORK_LOAD.size[2] / 2;
    const leaf = 48 + DOCK_SHUTTER.v - DOCK_SHUTTER.thickness / 2;
    try {
      Object.assign(now, restDockMotion());
      const stopped = drive(1) + forkTips;
      expect(stopped).toBeLessThanOrEqual(leaf);
      expect(stopped).toBeGreaterThan(leaf - 0.1);
      now.shutter = 1;
      expect(drive(1) + forkTips).toBeGreaterThan(leaf + 0.8);
      now.shutter = 0;
      expect(drive(-1)).toBeLessThan(46);
      expect(drive(1) + forkTips).toBeLessThanOrEqual(leaf);
    } finally {
      Object.assign(now, restDockMotion());
    }
  }
);

it('makes the mirror posts solid, and no lorry comes near one', () => {
  setVisualTerm('artA15dock', 1);
  const postZ = 50 + DOCK_MIRROR.u;
  expect(dockEdgeBlocks(DOCK_MIRROR.postX, postZ, 0.4)).toBe(true);
  expect(dockEdgeBlocks(-DOCK_MIRROR.postX, -postZ, 0.4)).toBe(true);

  let state = createTruckController('shipping', true, 'entering');
  let nearest = Infinity;
  const gap = (px: number, pz: number, x: number, z: number, yaw: number, a: number, b: number) => {
    const along = (px - x) * Math.sin(yaw) + (pz - z) * Math.cos(yaw);
    const over = Math.abs((px - x) * Math.cos(yaw) - (pz - z) * Math.sin(yaw)) - 1.3;
    return Math.hypot(Math.max(0, along - a, -b - along), Math.max(0, over));
  };
  for (let i = 0; i < 20 * 400; i += 1) {
    const next = stepTruckController(state, {
      deltaSeconds: 1 / 20,
      arrivalReady: true,
      safetyHold: false,
      serviceComplete: true,
      speedMultiplier: 1,
    });
    state = next.state;
    const at = getTruckControllerPose(state, false);
    for (const x of [-DOCK_MIRROR.postX, DOCK_MIRROR.postX])
      nearest = Math.min(
        nearest,
        gap(x, postZ, at.x, at.z, at.rotation, TRACTOR_FRONT_OVERHANG, 0.6),
        gap(x, postZ, at.x, at.z, at.rotation + at.trailerAngle, 0, TRAILER_REAR_OVERHANG)
      );
    if (next.departedThisStep) break;
  }
  // It has been in, stood at the dock and gone.
  expect(state.phase).toBe('leaving');
  expect(nearest).toBeGreaterThan(1.5);
});

it('walks a visitor round the store at the receiving door, and up to the grate (D6)', () => {
  setVisualTerm('artD6', 1);
  for (const x of [-1.4, 0, 1.4]) expect(dockEdgeBlocks(x, -53, 0.35)).toBe(true);
  // Past its closed end and beside it the yard is open, and shipping is as it was.
  expect(dockEdgeBlocks(0, -55.8, 0.35)).toBe(false);
  expect(dockEdgeBlocks(1.9, -54.6, 0.35)).toBe(false);
  expect(dockEdgeBlocks(0, 53, 0.35)).toBe(false);
});
