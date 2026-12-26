import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GALLERY_DECK_TOP } from '../../constants/galleryLayout';
import { useForkliftDriveStore } from '../../stores/forkliftDriveStore';
import { galleryLift } from '../../stores/galleryLift';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { useMotionPreferenceStore } from '../../stores/motionPreferenceStore';
import { useStepRhythm } from '../../stores/stepRhythm';
import { positionRegistry } from '../../utils/positionRegistry';
import { WalkingCompany } from '../../utils/walkingCompany';
import { moveWalkingPosition } from '../../utils/stepFreeNavigation';
import { walkingCollides } from '../../utils/firstPersonSpawn';
import { DEEPEST_DIP, WalkRig } from '../../utils/walkRig';
import { borrowInspectionLens, machineInspectionCamera } from '../machines/machineInspectionCamera';
import { FORKLIFT_GRAB_HANDLE } from '../models/forkliftGuardGeometry';
import { floorUnder, footfallWave } from './footfall';
import { BONES, boneOf, digitBone, DIGITS, getPlayerKit, JOINTS } from './playerKit';
import { PlayerPose } from './playerPose';

const DT = 1 / 60;
const SEGMENTS = 64;

/** Somebody walking, as the controllers walk them: the rig, then the walker's own mover. */
function walker(x: number, z: number, { chair = false, dt = DT } = {}) {
  const eyeHeight = chair ? 1.22 : 1.7;
  const camera = new THREE.PerspectiveCamera(75, 1.6);
  camera.position.set(x, eyeHeight, z);
  const rig = new WalkRig();
  const company = new WalkingCompany();
  const step = new THREE.Vector3();
  const frame = (vx: number, vz: number) => {
    rig.begin(camera);
    const before = camera.position.clone();
    step.set(vx * dt, 0, vz * dt);
    rig.ease(camera.position, step, dt, SEGMENTS, eyeHeight, chair, company);
    moveWalkingPosition(
      camera.position,
      step.x,
      step.z,
      SEGMENTS,
      true,
      eyeHeight,
      walkingCollides,
      chair ? 1.48 : 1.8,
      chair
    );
    const at = camera.position.clone();
    rig.end(camera, dt, eyeHeight, chair, SEGMENTS, true, false);
    return {
      vx: (at.x - before.x) / dt,
      vz: (at.z - before.z) / dt,
      dip: at.y - camera.position.y,
      at,
    };
  };
  const run = (seconds: number, vx: number, vz: number) =>
    Array.from({ length: Math.round(seconds / dt) }, () => frame(vx, vz));
  return { camera, rig, frame, run };
}
/** Open hall floor west of the mills. */
const HALL = [-33, 6] as const;

afterEach(() => {
  galleryLift.reset();
  useStepRhythm.setState({ on: true });
  useMotionPreferenceStore.setState(useMotionPreferenceStore.getInitialState());
});

describe('a walk has weight (H2)', () => {
  it('rises to its pace and falls from it over at least ten frames each', () => {
    const me = walker(...HALL);
    const up = me.run(0.8, 0, -1.4).map(({ vz }) => -vz);
    const down = me.run(0.8, 0, 0).map(({ vz }) => -vz);
    const between = (speeds: number[]) => speeds.filter((v) => v > 0.03 && v < 1.37).length;
    expect(between(up)).toBeGreaterThanOrEqual(10);
    expect(between(down)).toBeGreaterThanOrEqual(10);
    expect(up.at(-1)).toBeCloseTo(1.4, 2);
    expect(down.at(-1)).toBeCloseTo(0, 9);
    for (let i = 1; i < up.length; i += 1) expect(up[i]).toBeGreaterThanOrEqual(up[i - 1] - 1e-6);
    // Not slower to act than it feels: at half pace within a tenth of a second.
    expect(up[6]).toBeGreaterThan(0.7);
  });

  it('covers the same ground at thirty frames a second and at a hundred and twenty', () => {
    const far = [1 / 30, 1 / 120].map((dt) => {
      const me = walker(...HALL, { dt });
      me.run(1, 0, -1.4);
      me.run(1, 0, 0);
      return me.camera.position.z;
    });
    expect(far[0]).toBeCloseTo(far[1], 3);
  });

  it('comes to rest before a barrier, with no jolt and nothing sideways', () => {
    const me = walker(-26.4, -10);
    const trace = me.run(3, -1.4, 0);
    const speeds = trace.map(({ vx }) => -vx);
    const falling = speeds.slice(speeds.indexOf(Math.max(...speeds)));
    expect(speeds.at(-1)).toBeLessThan(0.02);
    expect(falling.filter((v) => v > 0.05 && v < 1.35).length).toBeGreaterThanOrEqual(10);
    for (let i = 1; i < falling.length; i += 1)
      expect(falling[i - 1] - falling[i]).toBeLessThan(0.2);
    for (const { at } of trace) expect(at.z).toBeCloseTo(-10, 6);
  });

  it('keeps its pace along a wall it leans into', () => {
    const me = walker(-26.4, -11.5);
    me.run(1.5, -1, 0);
    const along = me.run(1, -1, 1).at(-1)!;
    expect(along.vz).toBeCloseTo(1, 2);
    expect(Math.abs(along.vx)).toBeLessThan(0.05);
  });

  it('dips the eye a little with each step, and gives it back before the next frame', () => {
    const me = walker(...HALL);
    const dips = me.run(3, 0, -1.4).map(({ dip }) => dip);
    expect(Math.max(...dips)).toBeGreaterThan(0.01);
    expect(Math.max(...dips)).toBeLessThanOrEqual(DEEPEST_DIP);
    expect(Math.min(...dips)).toBeGreaterThanOrEqual(0);
    me.rig.begin(me.camera);
    expect(me.camera.position.y).toBeCloseTo(1.7, 9);
  });

  it('stands as high as before after looks inside opened in mid-step on the gallery', () => {
    // Nothing measures the floor up there: each look left the eye a dip lower, and seven
    // centimetres down the lift no longer knew its passenger.
    const floor = GALLERY_DECK_TOP + 1.7;
    const camera = new THREE.PerspectiveCamera(75, 1.6);
    camera.position.set(-1, floor, 23.8);
    galleryLift.upstairs = true;
    const rig = new WalkRig();
    const frame = (strafe: number) => {
      rig.begin(camera);
      rig.walkUpstairs(camera, strafe, 0, false, DT);
      rig.end(camera, DT, 1.7, false, SEGMENTS, true, false);
    };
    const pose = machineInspectionCamera('sifter', 1, [0, 9, 20], [1, 1, 1]);
    for (const way of [1, -1, 1]) {
      for (let i = 0; i < 90 && (i < 45 || floor - camera.position.y < 0.012); i += 1) frame(way);
      expect(floor - camera.position.y).toBeGreaterThan(0.01);
      const giveBack = borrowInspectionLens(camera, pose, 1280, 720);
      for (let i = 0; i < 3; i += 1) frame(0);
      giveBack();
      for (let i = 0; i < 60; i += 1) frame(0);
      expect(camera.position.y).toBeCloseTo(floor, 9);
    }
  });

  it('has no step rhythm at all with reduced motion, switched off, or in a chair', () => {
    const still = (chair = false) =>
      walker(...HALL, { chair })
        .run(2, 0, -1.4)
        .every(({ dip }) => dip === 0);
    expect(still(true)).toBe(true);
    useStepRhythm.setState({ on: false });
    expect(still()).toBe(true);
    useStepRhythm.setState({ on: true });
    expect(still()).toBe(false);
    useMotionPreferenceStore.getState().setMode('reduce');
    expect(still()).toBe(true);
  });
});

describe('the player has a body (H2)', () => {
  /** A joint of the right hand, in the world. */
  const knuckle = (pose: PlayerPose, digit: number) =>
    pose.mesh.skeleton.bones[digitBone(digit, 1)].getWorldPosition(new THREE.Vector3());
  const bone = (pose: PlayerPose, name: Parameters<typeof boneOf>[0], side: 0 | 1) =>
    pose.mesh.skeleton.bones[boneOf(name, side)];

  it('plants its feet, and its knees join them to its hips', () => {
    const me = walker(...HALL);
    const pose = new PlayerPose(getPlayerKit());
    const last = [new THREE.Vector3(), new THREE.Vector3()];
    const v = new THREE.Vector3();
    const still = [0, 0];
    const longest = [0, 0];
    const thigh = JOINTS.thigh[1] - JOINTS.shin[1];
    const shin = JOINTS.shin[1] - JOINTS.foot[1];
    for (let i = 0; i < 180; i += 1) {
      me.frame(0, i > 10 ? -1.4 : 0);
      pose.update(me.camera, me.rig.now, 0);
      for (const side of [0, 1] as const) {
        const foot = bone(pose, 'foot', side);
        foot.getWorldPosition(v);
        still[side] = v.distanceTo(last[side]) < 0.001 ? still[side] + 1 : 0;
        if (i > 60) longest[side] = Math.max(longest[side], still[side]);
        last[side].copy(v);
        const knee = bone(pose, 'shin', side).position;
        expect(knee.distanceTo(bone(pose, 'thigh', side).position)).toBeCloseTo(thigh, 3);
        expect(Math.abs(knee.distanceTo(foot.position) - shin)).toBeLessThan(0.02);
      }
    }
    // Down and dead still for a good part of every stride, though the body goes on.
    expect(longest[0]).toBeGreaterThanOrEqual(12);
    expect(longest[1]).toBeGreaterThanOrEqual(12);
    pose.dispose();
  });

  it('lays an open hand on the barrier it has stopped at', () => {
    const me = walker(-26.4, -10);
    me.camera.rotation.set(-0.4, Math.PI / 2, 0, 'YXZ');
    const pose = new PlayerPose(getPlayerKit());
    for (let i = 0; i < 200; i += 1) {
      me.frame(-1.4, 0);
      pose.update(me.camera, me.rig.now, 0);
    }
    // The barrier is 18 cm wide about x -28, its top at 1.1 m: every knuckle is over it, and near.
    for (let digit = 3; digit < DIGITS.length; digit += 1) {
      const at = knuckle(pose, digit);
      expect(Math.abs(at.x + 28)).toBeLessThan(0.1);
      expect(at.y).toBeGreaterThan(1.105);
      expect(at.y).toBeLessThan(1.14);
    }
    pose.dispose();
  });

  it('closes its hand round a forklift’s handle, and reaches for none it cannot get to', () => {
    positionRegistry.register('forklift-1', 0, 0, 0, 1);
    useForkliftDriveStore.setState({ inReachId: 'forklift-1' });
    const { x, y, z, lean, radius } = FORKLIFT_GRAB_HANDLE;
    const hold = (away: number) => {
      const me = walker(x - away, z);
      me.camera.rotation.set(-0.4, -Math.PI / 2, 0, 'YXZ');
      const pose = new PlayerPose(getPlayerKit());
      const { bones } = pose.mesh.skeleton;
      const hanging = bones[boneOf('hand', 1)].position.clone();
      for (let i = 0; i < 180; i += 1) {
        me.rig.begin(me.camera);
        me.rig.end(me.camera, DT, 1.7, false, SEGMENTS, true, false);
        pose.update(me.camera, me.rig.now, 0);
        if (i === 0) hanging.copy(bones[boneOf('hand', 1)].position);
      }
      return { me, pose, moved: bones[boneOf('hand', 1)].position.distanceTo(hanging) };
    };
    const near = hold(0.5);
    // Each finger's middle and end joints go round the bar at a finger's thickness from it.
    for (let digit = 4; digit < DIGITS.length; digit += 1) {
      if (digit % 3 === 0) continue;
      const at = knuckle(near.pose, digit);
      const off = Math.hypot(at.x - x, at.z - z - lean * (at.y - y));
      expect(off).toBeGreaterThan(radius + 0.004);
      expect(off).toBeLessThan(radius + 0.034);
    }
    // Let go of as the truck sets off.
    for (let i = 1; i <= 60; i += 1) {
      positionRegistry.register('forklift-1', 0, i / 60, 0, 1);
      near.pose.update(near.me.camera, near.me.rig.now, 0);
      const at = knuckle(near.pose, 7);
      if (i === 60) expect(at.y).toBeLessThan(y - 0.25);
    }
    positionRegistry.register('forklift-1', 0, 0, 0, 1);
    const far = hold(1.2);
    expect(far.moved).toBeLessThan(0.03);
    // The plain truck of the Low setting has no handle to hold.
    const { graphics } = useGraphicsStore.getState();
    useGraphicsStore.setState({ graphics: { ...graphics, quality: 'low' } });
    const low = hold(0.5);
    useGraphicsStore.setState({ graphics });
    expect(low.moved).toBeLessThan(0.03);
    low.pose.dispose();
    near.pose.dispose();
    far.pose.dispose();
    positionRegistry.unregister('forklift-1');
    useForkliftDriveStore.setState({ inReachId: null });
  });

  it('is one mesh whose every corner hangs on its bones', () => {
    const { body } = getPlayerKit();
    const shares = body.getAttribute('skinWeight');
    const bones = body.getAttribute('skinIndex');
    for (let i = 0; i < shares.count; i += 1) {
      expect(shares.getX(i) + shares.getY(i)).toBeCloseTo(1, 5);
      expect(Math.max(bones.getX(i), bones.getY(i))).toBeLessThan(BONES.length);
    }
    expect(body.index!.count / 3).toBeLessThan(60000);
    // The picture draws the first part; the sun's map draws the plain figure after it, and no more.
    const { seen } = getPlayerKit();
    const pose = new PlayerPose(getPlayerKit());
    const pass = [null, null, null, null, body, null, null] as unknown as Parameters<
      THREE.Mesh['onBeforeShadow']
    >;
    pose.mesh.onBeforeShadow(...pass);
    expect(body.drawRange).toEqual({ start: seen, count: body.index!.count - seen });
    expect(body.drawRange.count / 3).toBeLessThan(9000);
    pose.mesh.onAfterShadow(...pass);
    expect(body.drawRange).toEqual({ start: 0, count: seen });
    pose.dispose();
  });

  it('knows what is underfoot, and sounds the same step the same way', () => {
    expect(floorUnder(...HALL, 0)).toBe('concrete');
    expect(floorUnder(0, 23, 9)).toBe('steel');
    expect(floorUnder(-60, 10, 0)).toBe('stone');
    const wave = footfallWave('gravel', 2);
    expect(wave).toEqual(footfallWave('gravel', 2));
    expect(wave).not.toEqual(footfallWave('gravel', 3));
    expect(Math.max(...wave.map(Math.abs))).toBeGreaterThan(0.1);
  });
});
