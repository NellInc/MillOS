import { describe, expect, it } from 'vitest';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { beaconAt } from '../../shaders/hallAlarmLight';
import { MachineType } from '../../types';
import {
  BEARING_SMOKE,
  doorSource,
  POURS,
  pourSource,
  sampleDoorSmoke,
  samplePour,
} from './doorPlumes';
import { createPuff } from './plume';
import { troubleAnchors } from './troubleAnchors';
import { HATCH } from './troubleGeometry';

const { rollerMills, packers } = SITE_LAYOUT.machines;
const puff = createPuff();

describe('what comes out of an open door', () => {
  it('starts in the mouth itself, whichever way the door faces', () => {
    for (const yaw of [0, -Math.PI / 2, -1.629]) {
      const source = Object.assign(doorSource(BEARING_SMOKE, 0.4), { yaw, strength: 1 });
      let young = 0;
      for (source.time = 20; source.time < 32; source.time += 0.1)
        for (let i = 0; i < source.style.puffs; i++) {
          if (!sampleDoorSmoke(source, i, puff).alive || puff.age > 0.02) continue;
          young++;
          const across = puff.x * Math.cos(yaw) - puff.z * Math.sin(yaw);
          const ahead = puff.x * Math.sin(yaw) + puff.z * Math.cos(yaw);
          expect(Math.abs(across)).toBeLessThan(HATCH.width / 2 + 0.05);
          expect(ahead).toBeGreaterThan(0);
          expect(ahead).toBeLessThan(0.35);
          expect(Math.abs(puff.y)).toBeLessThan(HATCH.height / 2 + 0.1);
        }
      expect(young).toBeGreaterThan(20);
    }
  });

  it('climbs past the beacon of its machine without hiding it', () => {
    const cases = [
      ...rollerMills.map((unit, i) => [unit, MachineType.ROLLER_MILL, i] as const),
      ...packers.map((unit, i) => [unit, MachineType.PACKER, rollerMills.length + i] as const),
    ];
    for (const [{ id, position }, type, k] of cases) {
      const { hatch, lean } = troubleAnchors(type, id)!;
      const [bx, by, bz] = beaconAt(k);
      const source = Object.assign(doorSource(BEARING_SMOKE, 0.4), {
        x: position[0] + hatch.at[0],
        y: position[1] + hatch.at[1],
        z: position[2] + hatch.at[2],
        yaw: hatch.yaw,
        leanX: lean[0],
        leanZ: lean[1],
        strength: 1,
      });
      let [near, over] = [0, 0];
      for (source.time = 20; source.time < 44; source.time += 0.5)
        for (let i = 0; i < source.style.puffs; i++) {
          sampleDoorSmoke(source, i, puff);
          if (Math.abs(puff.y - by) > 0.5) continue;
          near++;
          if (Math.hypot(puff.x - bx, puff.z - bz) < puff.size) over++;
        }
      expect(near, id).toBeGreaterThan(50);
      expect(over / near, id).toBeLessThan(0.05);
    }
  });

  it('pours from the lip to the heap and no farther', () => {
    const source = Object.assign(pourSource(POURS.meal, 0.2), { y: 1.5, drop: 1.1, strength: 1 });
    let [low, high] = [Infinity, -Infinity];
    for (source.time = 5; source.time < 7; source.time += 0.03)
      for (let i = 0; i < source.style.puffs; i++) {
        samplePour(source, i, puff);
        low = Math.min(low, puff.y);
        high = Math.max(high, puff.y);
        expect(Math.hypot(puff.x, puff.z)).toBeLessThan(0.36);
      }
    expect(high).toBeLessThanOrEqual(1.5);
    expect(low).toBeGreaterThan(0.39);
    expect(low).toBeLessThan(0.5);
  });
});
