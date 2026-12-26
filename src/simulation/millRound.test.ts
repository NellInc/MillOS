import { expect, it } from 'vitest';
import { SITE_LAYOUT } from '../constants/siteLayout';
import { getTagById } from '../scada/tagDatabase';
import {
  FIRST_MILL,
  millGoal,
  millOfTag,
  millStand,
  millTagName,
  millToCheck,
  pairedInstrument,
} from './millRound';

const mills = SITE_LAYOUT.machines.rollerMills.map(({ id }) => id);

it('pairs feed with current, and bearing temperature with feed, on every mill', () => {
  expect(mills).toHaveLength(4);
  for (const id of mills) {
    const name = millTagName(id);
    for (const [read, beside] of [
      ['FT001', 'IT001'],
      ['IT001', 'FT001'],
      ['TT001', 'FT001'],
    ]) {
      const pair = pairedInstrument(`${name}.${read}.PV`);
      expect(pair).toBe(`${name}.${beside}.PV`);
      // Both are real instruments, on the same machine.
      expect(getTagById(pair!)?.machineId).toBe(id);
      expect(getTagById(`${name}.${read}.PV`)?.machineId).toBe(id);
      expect(millOfTag(pair!)).toBe(id);
    }
  }
  for (const other of [
    'SIFTER_A.IT001.PV',
    'PACKER_1.FT001.PV',
    'RM103.ST001.SP',
    'RM1030.FT001.PV',
  ])
    expect(pairedInstrument(other), other).toBeUndefined();
  expect(millOfTag('SIFTER_A.IT001.PV')).toBeUndefined();
});

it('checks the mill with a wear warning, then the most worn, and the first when they are alike', () => {
  const plant = (wear: number[], warned: string[] = []) =>
    mills.map((id, i) => ({ id, wear: wear[i], warned: warned.includes(id) }));
  expect(millToCheck(plant([0, 0, 0, 0]))).toBe('rm-101');
  expect(millToCheck(plant([46, 0, 0, 0]))).toBe('rm-101');
  expect(millToCheck(plant([46, 12, 61, 30]))).toBe('rm-103');
  // A warning outranks more wear that carries none.
  expect(millToCheck(plant([46, 12, 58, 30], ['rm-102']))).toBe('rm-102');
  expect(millToCheck(plant([46, 70, 80, 30], ['rm-102', 'rm-103']))).toBe('rm-103');
  // Alike as the player reads them, to one decimal.
  expect(millToCheck(plant([46.01, 46.02, 46.04, 46]))).toBe('rm-101');
  expect(millToCheck([])).toBe('rm-101');
  expect(millToCheck(plant([Number.NaN, 0, 0, 0]))).toBe('rm-101');
  // Whatever order the store keeps its machines in.
  expect(millToCheck(plant([0, 0, 0, 0]).reverse())).toBe('rm-101');
});

it('goes to a mill’s own screen, and to the marked mill floor for the first or none', () => {
  expect(millGoal(undefined)).toBe('hall');
  expect(millGoal(FIRST_MILL)).toBe('hall');
  expect(millGoal('silo-0')).toBe('hall');
  expect(millGoal('rm-103')).toBe('mill:rm-103');
  for (const { id, position } of SITE_LAYOUT.machines.rollerMills) {
    const [x, z] = millStand(`mill:${id}`);
    expect(Math.hypot(x - position[0], z - position[2])).toBeLessThan(3.5);
  }
  expect(millTagName('rm-104')).toBe('RM104');
  expect(millTagName(undefined)).toBe('RM101');
});
