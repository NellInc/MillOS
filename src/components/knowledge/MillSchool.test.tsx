import { afterEach, expect, it } from 'vitest';
import { act, cleanup, render, screen, fireEvent } from '@testing-library/react';
import { setLocale } from '../../i18n';
import { cases, practiceRun, figures } from './millPractice';
import { Datalinks } from './Datalinks';
import {
  cloneMaterialFlowData,
  useMaterialFlowStore,
  createMaterialFlowStore,
} from '../../stores/materialFlowStore';
import { batchReadings } from '../../stores/qcLabStore';
import { schoolCopy } from './MillSchool.messages';
import { useKnowledgeStore } from '../../stores/knowledgeStore';
import { MillSchool } from './MillSchool';

afterEach(() => {
  cleanup();
  useKnowledgeStore.setState({ completedChecks: new Set() });
  setLocale('en');
});
const click = (name: string | RegExp) =>
  fireEvent.click(screen.getByText(name, { selector: 'button,button span' }).closest('button')!);
it.each(cases)(
  'runs two distinguishable shifts for %s without committing practice to the mill',
  (id) => {
    const live = cloneMaterialFlowData(useMaterialFlowStore.getState());
    const t = schoolCopy.en;
    const a = practiceRun(id, false);
    const b = practiceRun(id, true);
    expect(a.answer).not.toBe(b.answer);
    if (id === 'mass')
      for (const r of [a, b]) {
        expect(Number(figures(r).missing)).toBeGreaterThan(0);
        expect(figures(r).bran).not.toBe(figures(r).transit);
        expect(Math.abs(r.balance!.errorKg)).toBeLessThan(0.01);
      }
    render(<MillSchool openNote={() => {}} />);
    click(new RegExp(t[id]));
    for (const run of [a, b]) {
      for (const k of ['A', 'B', 'C'] as const) click(t[`${id}${k}`]);
      click(t[run.answer === 0 ? `${id}X` : `${id}Y`]);
      expect(screen.getByText(t.right)).toBeTruthy();
      expect(document.body.textContent).not.toMatch(/NaN|undefined|\{\w+\}/);
      if (id === 'bakers' || id === 'partner') {
        fireEvent.click(screen.getByText(t.trial));
        expect(screen.getByLabelText('Rest: 12 h')).toBeTruthy();
        expect(screen.getByText(run.second ? /Biscuits: fits/ : /Bread: fits/)).toBeTruthy();
      }
      if (id === 'wheat') {
        fireEvent.click(screen.getByText(t.trial));
        expect(screen.getByText(/Biscuits: outside brief/)).toBeTruthy();
        fireEvent.change(screen.getByLabelText('Rest: 2 h'), { target: { value: 12 } });
        expect(screen.getByText(/Biscuits: fits/)).toBeTruthy();
      }
      if (!run.second) click(t.variant);
    }
    click(t.back);
    expect(screen.getByText('Solved 1/8')).toBeTruthy();

    expect(cloneMaterialFlowData(useMaterialFlowStore.getState())).toEqual(live);
  }
);
it('retains a partial trail through language changes and opens the related article', () => {
  render(<Datalinks isOpen onClose={() => {}} />);
  fireEvent.click(screen.getByText('Mill School', { selector: 'button' }));
  click(/The Confident Partner/);
  click('Partner’s sample');
  click('Confirm C on the retest');
  expect(screen.getByText(/Unverified:/)).toBeTruthy();
  act(() => setLocale('pt-BR'));
  expect(screen.getByText(/Sem verificar:/)).toBeTruthy();
  click('Tentar de novo');
  expect(document.activeElement?.textContent).toBe('A confiança do parceiro');
  click('Novo ensaio independente');
  click('Contestar a destinação');
  click('Ler o estudo de caso');
  expect(document.querySelector('[data-entry-card-back]')).toBeTruthy();
});
it('mass-weights process readings on private packing ticks and preserves earlier samples', () => {
  const plant = createMaterialFlowStore();
  const tick = (rate: number) =>
    plant.getState().tickMaterialFlow(0.5, 1, undefined, undefined, {
      labBench: true,
      processSample: { rate, restHours: 2, sieveEfficiency: 95 },
    });
  for (let i = 0; i < 80 && !plant.getState().productionBatches.length; i++) tick(1);
  const first = plant.getState().productionBatches.find((b) => b.materialType === 'flour')!;
  const before = batchReadings(first);
  expect(first.processSample?.rate).toBe(1);
  for (let i = 0; i < 4; i++) tick(2);
  const next = plant.getState().productionBatches.find((b) => b.id === first.id)!;
  expect(next.processSample!.rate).toBeCloseTo(2 - first.producedKg / next.producedKg);
  expect(next.processSample!.rate).toBeGreaterThan(1);
  expect(batchReadings(first)).toEqual(before);
});
