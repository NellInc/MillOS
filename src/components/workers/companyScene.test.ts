import { Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { FORKLIFT_CREW_SITES } from '../../constants/forkliftCrewLayout';
import { COMMUNITY_ROSTER, createCommunityPose } from '../../simulation/communityLife';
import { forkliftCrewLive } from '../../stores/forkliftCrewStore';
import { createCompanyScene, type CompanyFrame } from './companyScene';
import { getWorkerAppearance, type WorkerMotionState } from './workerTypes';

const [site] = FORKLIFT_CREW_SITES;
function hall() {
  const ids = ['mill-packer', 'mill-west-round', site.operatorId];
  const residents = ids.map((id) => {
    const person = COMMUNITY_ROSTER.find((one) => one.id === id)!;
    const motion: WorkerMotionState = {
      activity: 'idle',
      groundSpeed: 0,
      seated: false,
      phase: 0,
      enabled: true,
    };
    const appearance = getWorkerAppearance(person.role, '#596e72', id);
    const pose = { ...createCommunityPose(), visible: true };
    return { person, pose, motion, appearance, hour: 12, rain: null };
  });
  const roots = [new Object3D(), new Object3D(), new Object3D()];
  roots[1].position.set(0, 0, 6);
  roots[2].position.set(0, 0, 0.5);
  roots[0].position.set(30, 0, 0);
  const frame: CompanyFrame = {
    delta: 1 / 30,
    moving: true,
    stopped: false,
    cut: false,
    eye: { x: 60, y: 20, z: 60 },
    coach: { visible: false, doorsOpen: false, x: 0, z: 0 },
    machineId: null,
    machines: [
      { id: 'rm-101', position: [20, 0, 0] },
      { id: 'rm-102', position: [30, 0, 8] },
    ],
  };
  return { residents, roots, frame };
}

describe('the residents company', () => {
  it('has the driver who gives way raise a hand, and the walker answer it', () => {
    const { residents, roots, frame } = hall();
    const [, walker, driver] = residents;
    walker.motion.activity = 'walking';
    driver.motion.drive = {
      wheelX: 0,
      wheelY: 1,
      wheelZ: 0.4,
      radius: 0.2,
      tilt: 0.4,
      rimTurn: 0,
      lookYaw: 0,
    };
    const live = forkliftCrewLive(site.forkliftId);
    live.vehicle = { x: 0, y: 0, z: 0, heading: 0 };
    live.controls = { steer: 0, reversing: false, giving: false };
    const scene = createCompanyScene(residents, { manners: true, stops: false });
    frame.cut = true;
    scene.step(frame, roots);
    frame.cut = false;
    const up = [0, 0, 0];
    const first = [0, 0, 0];
    for (let k = 0; k < 120; k++) {
      live.controls.giving = k > 5;
      residents.forEach((_, i) => scene.release(i));
      scene.step(frame, roots);
      residents.forEach(({ motion }, i) => {
        const share = motion.labTest?.right ?? 0;
        if (share > 0.5 && !first[i]) first[i] = k;
        up[i] = Math.max(up[i], share);
      });
    }
    expect(up[0]).toBeLessThan(0.99);
    expect(up[2]).toBeGreaterThan(0.95);
    expect(up[1]).toBeGreaterThan(0.95);
    expect(first[1]).toBeGreaterThan(first[2] + 9);
    live.vehicle = live.controls = null;
  });

  it('looks at the machine that is named, or else at the nearest, and lets go of all of it', () => {
    const { residents, roots, frame } = hall();
    const scene = createCompanyScene(residents, { manners: false, stops: true });
    Object.assign(frame, { moving: false, stopped: true, machineId: 'rm-102' });
    scene.step(frame, roots);
    expect(scene.all[0].now.stoppedAt).toMatchObject({ x: 30, z: 8 });
    expect(scene.all[1].now.stoppedAt).toMatchObject({ x: 30, z: 8 });
    expect(scene.all[1].now.colleague).toMatchObject({ x: 0, z: 0.5 });
    Object.assign(frame, { moving: true, stopped: false });
    scene.step(frame, roots);
    Object.assign(frame, { moving: false, stopped: true, machineId: 'E-STOP' });
    scene.step(frame, roots);
    expect(scene.all[1].now.stoppedAt).toMatchObject({ x: 20, z: 0 });
    // Smoke under the hall's roof (B7) is what the hall looks at, and nobody outside it.
    const inside = residents.map(({ person }) => person.district === 'mill');
    expect(new Set(inside).size).toBe(2);
    Object.assign(frame, { sight: { x: -6, y: 17, z: 18 } });
    scene.step(frame, roots);
    scene.all.forEach(({ now }, i) => expect(now.stoppedAt?.y === 17).toBe(inside[i]));
    // Nobody was moved, and off again nothing of it is left on them.
    expect(roots[1].position.toArray()).toEqual([0, 0, 6]);
    scene.clear();
    for (const { motion } of residents) {
      expect(motion.bearing).toBeUndefined();
      expect(motion.labTest).toBeUndefined();
    }
  });
});
