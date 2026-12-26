import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FORKLIFT_CAB_WHEEL } from './forkliftCab';
import { FORKLIFT_SEAT_VIEW, SEAT_SIGHT_NEAR } from './forkliftSeatView';
import { DRIVER_BODY, ELBOW_PAST, getDriverKit } from '../components/models/driverKit';
import { createForkliftDash } from '../components/models/forkliftDash';
import { leverKnob, poseDriverArm, rimPoint } from '../components/models/forkliftDriverPose';
import {
  createForkliftCarriageGeometry,
  createForkliftGuardGeometry,
  FORKLIFT_TIER_FOOTPRINT_LIMITS,
  FORKLIFT_TINE,
} from '../components/models/forkliftGuardGeometry';
import { joinForkliftStillParts } from '../components/models/forkliftStillParts';
import { forkliftRimTurn } from '../simulation/forkliftCrew';

const eye = new THREE.Vector3(...FORKLIFT_SEAT_VIEW.eye);
/** The view in the seat: 75 degrees tall. */
const seatCamera = (pitch: number, yaw = 0) => {
  const camera = new THREE.PerspectiveCamera(75, 16 / 9, SEAT_SIGHT_NEAR, 500);
  camera.position.copy(eye);
  camera.rotation.set(pitch, Math.PI + yaw, 0, 'YXZ');
  camera.updateMatrixWorld(true);
  return camera;
};
const arm = () => ({
  hand: new THREE.Object3D(),
  upper: new THREE.Object3D(),
  fore: new THREE.Object3D(),
});
const LOCKS = [-1.1, -0.6, -0.3, 0, 0.3, 0.6, 1.1].map(forkliftRimTurn);

describe('the seat in a driven forklift (D2)', () => {
  it('has the wheel, both hands, the levers and the dials in the picture, looking a little down', () => {
    const camera = seatCamera(-0.35);
    const seen: THREE.Vector3[] = [];
    for (let i = 0; i < 24; i += 1)
      seen.push(rimPoint((i / 24) * Math.PI * 2, new THREE.Vector3()));
    for (const turn of LOCKS)
      for (const side of ['left', 'right'] as const) {
        const posed = arm();
        poseDriverArm(posed, side, turn, 0, 0, ELBOW_PAST);
        seen.push(posed.hand.position.clone());
      }
    for (const lever of [0, 1] as const)
      for (const level of [-1, 0, 1]) seen.push(leverKnob(lever, level, new THREE.Vector3()));
    const { panel, dials } = FORKLIFT_SEAT_VIEW.dash;
    for (const side of [-1, 1]) seen.push(new THREE.Vector3(side * dials.x, panel.y, panel.z));
    for (const point of seen) {
      point.project(camera);
      expect(Math.abs(point.x)).toBeLessThan(0.95);
      expect(Math.abs(point.y)).toBeLessThan(0.95);
      expect(point.z).toBeLessThan(1);
    }
  });

  it('keeps both hands on the rim at every lock, and their arms whole', () => {
    const { radius } = FORKLIFT_CAB_WHEEL.authored;
    const hub = rimPoint(0, new THREE.Vector3()).lerp(rimPoint(Math.PI, new THREE.Vector3()), 0.5);
    for (const turn of LOCKS)
      for (const side of ['left', 'right'] as const) {
        const posed = arm();
        poseDriverArm(posed, side, turn, 0, 0, ELBOW_PAST);
        expect(posed.hand.position.distanceTo(hub)).toBeCloseTo(radius, 3);
        expect(Math.sign(posed.hand.position.x)).toBe(side === 'left' ? 1 : -1);
        // The sleeves meet at the elbow, whichever way the hand has gone.
        const along = new THREE.Vector3(0, 0, 1);
        const upper = along.clone().applyQuaternion(posed.upper.quaternion);
        const fore = along.clone().applyQuaternion(posed.fore.quaternion);
        const shoulder = posed.upper.position.clone().addScaledVector(upper, 0.02);
        const elbow = shoulder.addScaledVector(upper, DRIVER_BODY.upperArm);
        const from = posed.fore.position.clone().addScaledVector(fore, ELBOW_PAST);
        expect(elbow.distanceTo(from)).toBeLessThan(0.004);
        // It hangs outside the body, not through it.
        expect(Math.abs(elbow.x)).toBeGreaterThan(DRIVER_BODY.shoulder[0]);
      }
  });

  it('puts the right hand on the lift lever as it moves, within reach', () => {
    for (const level of [-1, 0, 1]) {
      const posed = arm();
      poseDriverArm(posed, 'right', 0, 1, level, ELBOW_PAST);
      const knob = leverKnob(0, level, new THREE.Vector3());
      expect(posed.hand.position.distanceTo(knob)).toBeLessThan(1e-6);
      expect(posed.fore.scale.z).toBeCloseTo(DRIVER_BODY.forearm + ELBOW_PAST + 0.016, 2);
    }
  });

  it('cuts nothing of the driver, the dash or the guard open, wherever the driver looks', () => {
    // Places all over each, close enough together that a long post cannot slip between them.
    const spots: THREE.Vector3[] = [];
    const kit = getDriverKit();
    const arms = (
      [
        ['left', LOCKS[0], 0, 0],
        ['left', 0, 0, 0],
        ['left', LOCKS[6], 0, 0],
        ['right', LOCKS[0], 0, 0],
        ['right', 0, 0, 0],
        ['right', LOCKS[6], 0, 0],
        ['right', 0, 1, 1],
        ['right', 0, 1, -1],
      ] as const
    ).flatMap(([side, turn, over, level]) => {
      const posed = arm();
      poseDriverArm(posed, side, turn, over, level, ELBOW_PAST);
      return ([posed.upper, posed.fore] as const).map((part, i) => {
        part.updateMatrixWorld(true);
        return (i ? kit.forearm : kit.upperArm).clone().applyMatrix4(part.matrixWorld);
      });
    });
    for (const geometry of [
      kit.body,
      ...arms,
      createForkliftGuardGeometry(true, true, 'driven'),
      ...createForkliftDash(true),
    ]) {
      const flat = geometry.index ? geometry.toNonIndexed() : geometry;
      const position = flat.getAttribute('position');
      const corner = [0, 1, 2].map(() => new THREE.Vector3());
      for (let i = 0; i < position.count; i += 3) {
        corner.forEach((at, k) => at.fromBufferAttribute(position, i + k));
        corner.forEach((from, k) => {
          const to = corner[(k + 1) % 3];
          const steps = Math.ceil(from.distanceTo(to) / 0.04);
          for (let s = 0; s < steps; s += 1) {
            const at = from.clone().lerp(to, s / steps);
            if (at.distanceTo(eye) < SEAT_SIGHT_NEAR * 2.2) spots.push(at);
          }
        });
      }
    }
    expect(spots.length).toBeGreaterThan(0);
    const seen = new THREE.Vector3();
    for (const pitch of [-1.5, -1.2, -0.9, -0.6, -0.3, 0, 0.3])
      for (let yaw = -1.6; yaw <= 1.61; yaw += 0.2) {
        const camera = seatCamera(pitch, yaw);
        const cut = spots.filter((spot) => {
          seen.copy(spot).applyMatrix4(camera.matrixWorldInverse);
          const depth = -seen.z;
          if (depth <= 0 || depth > SEAT_SIGHT_NEAR) return false;
          const half = Math.tan(THREE.MathUtils.degToRad(37.5)) * depth;
          return Math.abs(seen.y) < half && Math.abs(seen.x) < (half * 16) / 9;
        });
        expect(cut, `looking ${pitch.toFixed(1)}, ${yaw.toFixed(1)}`).toHaveLength(0);
      }
  });

  it('adds nothing past the truck the dock and the driver measure', () => {
    const limits = FORKLIFT_TIER_FOOTPRINT_LIMITS;
    for (const dash of ['levers', 'driven'] as const) {
      const box = createForkliftGuardGeometry(true, true, dash).boundingBox!;
      expect(box.max.z).toBeLessThanOrEqual(limits.mastFaceZ);
      expect(box.min.z).toBeGreaterThanOrEqual(limits.rearZ);
      expect(Math.max(-box.min.x, box.max.x)).toBeLessThanOrEqual(limits.halfWidth);
    }
    // The tines lie in the pallet's pockets, off the floor, under the file's own at 0.064.
    expect(FORKLIFT_TINE.bottom).toBeGreaterThan(0.025);
    expect(FORKLIFT_TINE.bottom + FORKLIFT_TINE.thick).toBeLessThan(0.064);
    const plain = createForkliftCarriageGeometry().boundingBox!;
    const tined = createForkliftCarriageGeometry(true).boundingBox!;
    expect(tined.min.x).toBeCloseTo(plain.min.x, 5);
    expect(tined.max.y).toBeCloseTo(plain.max.y, 5);
  });

  it("hides the file's own levers only when the dash brings its own", () => {
    const names = [
      'forklift-handle-pole-01-29',
      'forklift-handle-end-01-30',
      'forklift-handle-pole-02-31',
      'forklift-handle-end-02-32',
      'forklift-hydraulic01-pumps-34',
      'forklift-hydraulic02-pumps-35',
      'forklift-steering-wheel-pole-40',
    ];
    for (const own of [false, true]) {
      const root = new THREE.Group();
      for (const name of names) {
        const part = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
        part.name = name;
        root.add(part);
      }
      root.updateMatrixWorld(true);
      joinForkliftStillParts(root, own);
      const joined = root.children.find(({ name }) => name.startsWith('forklift-still-'));
      expect((joined as THREE.Mesh).geometry.getIndex()!.count).toBe((own ? 3 : 7) * 36);
      expect(names.some((name) => root.getObjectByName(name)!.visible)).toBe(false);
    }
  });
});
