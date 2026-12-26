import { describe, expect, it } from 'vitest';
import {
  createCrow,
  createCrowPose,
  CROW_NEAR,
  CROW_PERCH,
  sampleCrow,
  settleCrow,
  stepCrow,
} from '../crowFlight';

const REST = 0.5;
const DT = 1 / 60;

/** A combine that passes at `reach` metres and goes on its way. */
function flight(reach = 3, seconds = 60) {
  const crow = createCrow(),
    pose = createCrowPose();
  const places: { t: number; mode: string; x: number; y: number; z: number; yaw: number }[] = [];
  for (let t = 0; t < seconds; t += DT) {
    const along = -14 + t * 1.2;
    stepCrow(crow, DT, Math.hypot(along, reach), Math.atan2(along, reach));
    const { x, y, z, yaw } = sampleCrow(crow, REST, pose);
    places.push({ t, mode: crow.mode, x, y, z, yaw });
  }
  return places;
}

describe('the crow on the scarecrow', () => {
  it('sits until a combine is close, flies round while it is there and comes back to the hat', () => {
    const places = flight();
    const modes = places.map((p) => p.mode).filter((mode, i, all) => mode !== all[i - 1]);
    expect(modes).toEqual(['perch', 'up', 'round', 'down', 'perch']);
    const left = places.find((p) => p.mode === 'up')!;
    expect(Math.hypot(-14 + left.t * 1.2, 3)).toBeCloseTo(CROW_NEAR, 1);
    const last = places[places.length - 1];
    expect(last).toMatchObject(CROW_PERCH);
    expect(last.yaw).toBeCloseTo(REST);
  });

  it('never jumps: every move between frames is one a crow could fly', () => {
    const places = flight();
    let fastest = 0,
      turn = 0,
      lowest = Infinity;
    for (let i = 1; i < places.length; i += 1) {
      const a = places[i - 1],
        b = places[i];
      fastest = Math.max(fastest, Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / DT);
      turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw))));
      if (b.mode === 'round') lowest = Math.min(lowest, b.y);
    }
    expect(fastest).toBeLessThan(10);
    expect(turn).toBeLessThan(0.35);
    expect(lowest).toBeGreaterThan(7);
  });

  it('never jumps when somebody comes back as it glides down', () => {
    let steps = 0;
    for (let turn = 6; turn < 20; turn += 0.35) {
      const crow = createCrow(),
        pose = createCrowPose();
      const last = { ...pose };
      let glided = 0;
      for (let t = 0; t < 40; t += DT) {
        // Close, then gone, and close again once it has glided for a while.
        const back = glided > (turn - 6) * 0.3;
        stepCrow(crow, DT, t < turn || back ? 3 : 20, 0.4);
        if (crow.mode === 'down') glided += DT;
        sampleCrow(crow, REST, pose);
        const step = Math.hypot(pose.x - last.x, pose.y - last.y, pose.z - last.z);
        expect(step, `left at ${turn} s, ${crow.mode} ${crow.age}`).toBeLessThan(0.17);
        Object.assign(last, pose);
        steps += 1;
      }
      expect(glided).toBeGreaterThan(3);
    }
    expect(steps).toBeGreaterThan(1000);
  });

  it('clears the scarecrow and its hat on the way up and on the way down', () => {
    for (const p of flight())
      if (p.mode !== 'perch' && Math.hypot(p.x, p.z) < 0.9 && Math.hypot(p.x - 0.2, p.z) > 0.25)
        expect(p.y).toBeGreaterThan(2.75);
  });

  it('stays where it is on the wing while no time passes', () => {
    const crow = createCrow();
    for (let n = 0; n < 200; n += 1) stepCrow(crow, DT, 2, 0);
    const held = { ...sampleCrow(crow, REST, createCrowPose()) };
    for (let n = 0; n < 200; n += 1) stepCrow(crow, 0, 2, 0);
    expect(sampleCrow(crow, REST, createCrowPose())).toEqual(held);
  });

  it('takes no notice of a machine that keeps its distance', () => {
    expect(new Set(flight(CROW_NEAR + 0.5).map((p) => p.mode))).toEqual(new Set(['perch']));
  });

  it('is put straight where the moment has it after a jump in time', () => {
    const crow = createCrow();
    settleCrow(crow, 2, 9);
    expect(crow.mode).toBe('round');
    expect(Number.isFinite(crow.age)).toBe(true);
    settleCrow(crow, 40, 9);
    expect(crow.mode).toBe('perch');
  });
});
