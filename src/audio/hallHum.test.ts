import { describe, expect, it } from 'vitest';
import { MachineType, type MachineData } from '../types';
import { hallHumLevel } from './hallHum';

type Unit = Pick<MachineData, 'type' | 'status'>;
const units = (type: MachineType, statuses: Unit['status'][]): Unit[] =>
  statuses.map((status) => ({ type, status }));

const hall = (mills: Unit['status'][]) => [
  ...units(MachineType.SILO, ['idle', 'idle']),
  ...units(MachineType.ROLLER_MILL, mills),
  ...units(MachineType.PLANSIFTER, ['running', 'running', 'running']),
  ...units(MachineType.PACKER, ['running', 'warning', 'running']),
];

describe('the hall hum', () => {
  it('is whole while every mill, sifter and packer runs, and before the plant is placed', () => {
    expect(hallHumLevel(hall(['running', 'running', 'running', 'running']))).toBe(1);
    expect(hallHumLevel([])).toBe(1);
    expect(hallHumLevel(undefined)).toBe(1);
  });

  it('falls with each unit that stops and never reaches silence', () => {
    const one = hallHumLevel(hall(['critical', 'running', 'running', 'running']));
    const four = hallHumLevel(hall(['critical', 'idle', 'idle', 'idle']));
    const all = hallHumLevel(units(MachineType.PACKER, ['idle', 'critical']));
    expect(one).toBeLessThan(1);
    expect(four).toBeLessThan(one);
    expect(all).toBeLessThan(four);
    expect(all).toBeGreaterThan(0);
  });
});
