import { afterEach, describe, expect, it } from 'vitest';
import { SITE_LAYOUT } from '../constants/siteLayout';
import { setLocale } from '../i18n';
import type { ImprovementProgress } from './types';
import { IMPROVEMENTS } from './plans';
import {
  finishedWorks,
  isWorkGoal,
  workApproach,
  workGoal,
  workName,
  workOfGoal,
  worksFinishedBetween,
  WORKS_WITHOUT_A_SITE,
  workSight,
  workSite,
  WORK_SITES,
} from './workSites';

const units = Object.values(SITE_LAYOUT.machines)
  .flat()
  .map((unit) => unit.id);
const work = (id: string, over: Partial<ImprovementProgress> = {}): ImprovementProgress => ({
  id,
  phase: 'installed',
  contractorId: null,
  startedShift: 1,
  completesShift: 3,
  paidFund: 0,
  effectScale: 1,
  initiatedBy: 'player',
  ...over,
});

afterEach(() => setLocale('en'));

describe('where a finished work is', () => {
  it('has every plan on exactly one of the two lists, and nothing else on either', () => {
    const listed = [...Object.keys(WORK_SITES), ...WORKS_WITHOUT_A_SITE];
    expect([...listed].sort()).toEqual(IMPROVEMENTS.map((plan) => plan.id).sort());
    expect(new Set(listed).size).toBe(listed.length);
  });

  it('names only machines that stand in the hall, and a sight and a way to each place', () => {
    for (const [id, { machines }] of Object.entries(WORK_SITES)) {
      for (const machine of machines) expect(units, id).toContain(machine);
      const sight = workSight(id)!;
      if ('machine' in sight) expect(machines, id).toContain(sight.machine);
      else expect([...sight.view.position, ...sight.view.target].every(Number.isFinite)).toBe(true);
      const goal = workGoal(id);
      expect(isWorkGoal(goal)).toBe(true);
      expect(workOfGoal(goal)).toBe(id);
      expect(workApproach(goal), id).not.toBeNull();
    }
  });

  it('has no place for a work on the second list, nor for a name that is not a plan', () => {
    for (const id of [...WORKS_WITHOUT_A_SITE, 'constructor', 'gone']) {
      expect(workSite(id)).toBeNull();
      expect(workSight(id)).toBeNull();
      expect(workApproach(workGoal(id))).toBeNull();
    }
  });

  it('names a work in the language in use', () => {
    expect(workName('vibration-monitoring')).toBe('Vibration monitoring');
    setLocale('pt-BR');
    expect(workName('vibration-monitoring')).toBe('Monitoramento de vibração');
    expect(workName('gone')).toBe('');
  });
});

describe('which works are finished', () => {
  const improvements = [
    work('blending-bins', { completesShift: 9 }),
    work('moisture-meters', { completesShift: 4 }),
    work('drainage-works', { phase: 'installing' }),
    work('members-library', { phase: 'planned', completesShift: null }),
    work('gone'),
  ];

  it('lists the installed ones in the order they were finished, under a running charter only', () => {
    expect(finishedWorks({ status: 'active', improvements })).toEqual([
      { id: 'moisture-meters', shift: 4 },
      { id: 'blending-bins', shift: 9 },
    ]);
    expect(finishedWorks({ status: 'ended', improvements })).toEqual([]);
    expect(finishedWorks({ status: 'unsigned', improvements })).toEqual([]);
  });

  it('keeps a work whose save does not say when', () => {
    const old = [work('moisture-meters', { completesShift: null })];
    expect(finishedWorks({ status: 'active', improvements: old })).toEqual([
      { id: 'moisture-meters', shift: null },
    ]);
  });

  it('counts as new only what a close finished', () => {
    const before = improvements.map((p) =>
      p.id === 'blending-bins' ? { ...p, phase: 'installing' as const } : p
    );
    const active = { status: 'active' as const };
    expect(
      worksFinishedBetween({ ...active, improvements: before }, { ...active, improvements })
    ).toEqual([{ id: 'blending-bins', shift: 9 }]);
    expect(worksFinishedBetween({ ...active, improvements }, { ...active, improvements })).toEqual(
      []
    );
  });
});
