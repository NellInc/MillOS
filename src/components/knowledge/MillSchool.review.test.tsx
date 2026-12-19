import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { setLocale } from '../../i18n';
import { useKnowledgeStore } from '../../stores/knowledgeStore';
import { Datalinks } from './Datalinks';
import { MillSchool } from './MillSchool';
import { schoolCopy } from './MillSchool.messages';
import { cases, figures, practiceRun, transferRun } from './millPractice';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  setLocale('en');
  useKnowledgeStore.setState({ completedChecks: new Set() });
});

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

it('retains the first diagnosis across retries, compares transfer, then discards the review', () => {
  const t = schoolCopy.en;
  const clock = vi.spyOn(performance, 'now').mockReturnValue(100);
  render(<MillSchool openNote={() => {}} />);
  const optIn = screen.getByRole('checkbox', { name: t.instructor }) as HTMLInputElement;
  expect(optIn.checked).toBe(false);
  fireEvent.click(optIn);
  click(/The Noisy Control Room/);
  click(t.noiseA);
  clock.mockReturnValue(3200);
  click(t.noiseX);
  expect(screen.getByText(t.noiseCost)).toBeTruthy();
  click(t.retry);
  for (const label of [t.noiseA, t.noiseB, t.noiseC]) click(label);
  click(t.noiseY);
  click(t.transfer);
  for (const label of [t.noiseA, t.noiseB, t.noiseC]) click(label);
  clock.mockReturnValue(7900);
  click(t.noiseY);
  expect(screen.getByText(t.noiseTransfer)).toBeTruthy();
  click(t.back);
  expect(screen.getByText(/First decision · 3.1 s/)).toBeTruthy();
  expect(screen.getByText(/Transfer exercise · 4.7 s/)).toBeTruthy();
  expect(screen.getByText(/contradicts.*Unverified: Ten-minute log, Operator clock/)).toBeTruthy();
  expect(screen.getByText(t.right)).toBeTruthy();
  act(() => setLocale('pt-BR'));
  expect(screen.getByText(/Primeira decisão · 3,1 s/)).toBeTruthy();
  fireEvent.click(screen.getByRole('checkbox'));
  expect(screen.queryByText(/Primeira decisão/)).toBeNull();
  fireEvent.click(screen.getByRole('checkbox'));
  expect(screen.queryByText(/Primeira decisão/)).toBeNull();
});

it.each(cases)('reserves distinct evidence for the %s transfer', (id) => {
  const r = transferRun(id);
  if (id === 'mass') {
    expect(r.balance?.byproductKg).toBeGreaterThan(1);
    expect(r.balance?.errorKg).toBeCloseTo(0, 3);
  }
  const v = figures(r);
  const t = schoolCopy.en;
  const evidence = {
    grey: v.rest,
    wheat: v.hours,
    bakers: v.protein,
    partner: v.damage,
    energy: v.out,
    noise: v.ten,
    mass: v.missing,
    near: t.nearTransfer3,
  };
  for (const second of [false, true]) {
    const normal = figures(practiceRun(id, second));
    expect(evidence[id]).not.toBe(
      {
        grey: normal.rest,
        wheat: normal.hours,
        bakers: normal.protein,
        partner: normal.damage,
        energy: normal.out,
        noise: normal.ten,
        mass: normal.missing,
        near: second ? t.later : t.near3,
      }[id]
    );
  }
});

it('clears instructor consent when switching guide sections', () => {
  render(<Datalinks isOpen onClose={() => {}} />);
  click(schoolCopy.en.school);
  fireEvent.click(screen.getByRole('checkbox', { name: schoolCopy.en.instructor }));
  click('Operating guide');
  click(schoolCopy.en.school);
  expect(screen.getByRole('checkbox', { name: schoolCopy.en.instructor })).not.toBeChecked();
});
