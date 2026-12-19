import { afterEach, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useAIConfigStore } from '../../stores/aiConfigStore';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { setLocale } from '../../i18n';
import { airBalance } from '../../simulation/airBalance';
import { EnergyDashboard } from './EnergyDashboard';

const show = useAIConfigStore.getState().showEnergyDashboard;
afterEach(() => {
  cleanup();
  setLocale('en');
  useAIConfigStore.setState({ showEnergyDashboard: show });
  useMaterialFlowStore.getState().resetMaterialFlow();
});

it('regulates up to the fan limit, then loses throughput at full draw', () => {
  expect(airBalance(0, 1)).toEqual({ fanKw: 0, deliveredTph: 0 });
  expect(airBalance(10, 0)).toEqual({ fanKw: 12, deliveredTph: 10 });
  expect(airBalance(10, 0.4)).toEqual({ fanKw: 18, deliveredTph: 10 });
  expect(airBalance(10, 0.7).deliveredTph).toBeCloseTo(5);
  expect(airBalance(10, 1)).toEqual({ fanKw: 18, deliveredTph: 0 });
});

it('uses actual roller feed per game hour and keeps a choked trial off the bill', () => {
  useMaterialFlowStore.getState().resetMaterialFlow();
  useAIConfigStore.setState({ showEnergyDashboard: true });
  render(<EnergyDashboard />);
  const specific = screen.getByText('Site energy per tonne').nextElementSibling!;
  expect(specific.textContent).toBe('No flow');
  act(() => useMaterialFlowStore.getState().tickMaterialFlow(1, 1));
  const feed =
    ['rm-101', 'rm-102', 'rm-103', 'rm-104'].reduce(
      (sum, id) => sum + useMaterialFlowStore.getState().getMachineFeedRate(id),
      0
    ) * 0.12;
  expect(feed).toBeGreaterThan(0);
  expect(screen.getByText('Grain feed').nextElementSibling?.textContent).toBe(
    feed.toFixed(2) + ' t/h'
  );
  const demand = screen.getByText('Current demand').previousElementSibling!;
  const kw = parseFloat(demand.textContent!);
  expect(parseFloat(specific.textContent!)).toBeCloseTo(kw / feed, 0);
  fireEvent.change(screen.getByRole('slider', { name: 'Duct restriction' }), {
    target: { value: 100 },
  });
  expect(screen.getByText('Choked').closest('tr')?.lastElementChild?.textContent).toBe('No flow');
  expect(parseFloat(demand.textContent!)).toBe(kw);
  act(() => setLocale('pt-BR'));
  expect(screen.getByRole('slider', { name: 'Restrição no duto' })).toBeTruthy();
  expect(screen.getByText('Obstruído').closest('tr')?.lastElementChild?.textContent).toBe(
    'Sem fluxo'
  );
});
