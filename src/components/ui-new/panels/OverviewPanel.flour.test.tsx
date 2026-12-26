import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { setLocale } from '../../../i18n';
import { customerFit, flourProfile } from '../../../simulation/flourProfile';
import { useMaterialFlowStore, type ProductionBatch } from '../../../stores/materialFlowStore';
import { BENCH_TEST_MINUTES, stepLabBench, useQCLabStore } from '../../../stores/qcLabStore';
import { BatchGenealogySection } from './OverviewPanel';

const initialFlow = useMaterialFlowStore.getState();
const initialLab = useQCLabStore.getState();
afterEach(() => {
  cleanup();
  setLocale('en');
  useMaterialFlowStore.setState(initialFlow, true);
  useQCLabStore.setState(initialLab, true);
});

const nominal = { rate: 1, sieveEfficiency: 95, restHours: 12 };

it('distinguishes customer briefs and tracks the milling conditions', () => {
  const grain = { moisturePct: 12, proteinPct: 13 };
  const strong = flourProfile({ ...grain, ...nominal });
  const soft = flourProfile({ moisturePct: 14, proteinPct: 10.5, ...nominal });
  expect(customerFit(strong, 'bread')).toBe(true);
  expect(customerFit(strong, 'biscuit')).toBe(false);
  expect(customerFit(soft, 'bread')).toBe(false);
  expect(customerFit(soft, 'biscuit')).toBe(true);
  expect(customerFit(soft, 'noodle')).toBe(true);
  expect(customerFit(strong, 'artisan')).toBe(true);
  expect(customerFit(strong, 'community')).toBe(true);
  const rushed = flourProfile({ ...grain, rate: 1.5, sieveEfficiency: 85, restHours: 4 });
  expect(rushed.ashContent).toBeGreaterThan(strong.ashContent);
  expect(rushed.particleSize).toBeGreaterThan(strong.particleSize);
  expect(rushed.damagedStarch).toBeGreaterThan(strong.damagedStarch);
  expect(customerFit(rushed, 'bread')).toBe(false);
});

it('compares released flour on bench and operator readings without allocating stock', () => {
  const processSample = { ...nominal, rate: 1.2 };
  const batch: ProductionBatch = {
    id: 'sample',
    disposition: 'released',
    packerId: 'packer-1',
    materialType: 'flour',
    producedKg: 50,
    availableKg: 50,
    simulationTime: 1,
    sourceContributions: [{ lotId: 'grain', amount: 50, path: [] }],
    dispositionReason: null,
    qcTestIds: [],
    dispatchManifestIds: [],
    sealed: true,
    qualityScore: 97,
    awaitingTest: true,
    processSample,
  };
  const grain = { moisturePct: 12, proteinPct: 13 };
  useMaterialFlowStore.setState({
    productionBatches: [batch],
    sourceLots: new Map([
      [
        'grain',
        {
          id: 'grain',
          materialType: 'wheat_grain',
          origin: 'receiving',
          sourceManifestId: null,
          supplier: 'farm',
          receivedKg: 50,
          simulationTime: 0,
          disposition: 'released',
          dispositionReason: null,
          crop: { ...grain, cropYear: 1, kind: 'dry', fallingNumberS: 320 },
        },
      ],
    ]),
  });
  useQCLabStore.getState().resetQCLab();
  stepLabBench(BENCH_TEST_MINUTES, [], () => false);
  const { ashContent, particleSize, damagedStarch } = flourProfile({ ...grain, ...processSample });
  const history = () => useQCLabStore.getState().qcLab.testHistory;
  expect(history()[0]).toMatchObject({ ashContent, particleSize, damagedStarch, grade: 'A' });
  render(<BatchGenealogySection />);
  fireEvent.click(screen.getByRole('button', { name: /^Test batch/ }));
  act(() => stepLabBench(BENCH_TEST_MINUTES, [], () => false));
  expect(history()[1]).toMatchObject({ ashContent, particleSize, damagedStarch, grade: 'A' });
  fireEvent.click(screen.getByText('Indicative fit: Bread bakery · 50.0 kg'));
  fireEvent.change(screen.getByRole('combobox', { name: 'Customer brief' }), {
    target: { value: 'biscuit' },
  });
  expect(screen.getByText('Indicative fit: Biscuit maker · 0.0 kg')).toBeInTheDocument();
  expect(useMaterialFlowStore.getState().productionBatches[0].availableKg).toBe(50);
  cleanup();
  setLocale('pt-BR');
  render(<BatchGenealogySection />);
  expect(screen.getByText('Estimativa de adequação: Padaria · 50,0 kg')).toBeInTheDocument();
});
