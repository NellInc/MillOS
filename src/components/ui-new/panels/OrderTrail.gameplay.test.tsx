import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { setLocale } from '../../../i18n';
import { shipmentOrdersFrom } from '../../../simulation/shipmentPlan';
import {
  useMaterialFlowStore as flow,
  type ProductionBatch,
} from '../../../stores/materialFlowStore';
import { useOperationsCampaignStore as campaign } from '../../../stores/operationsCampaignStore';
import { BENCH_TEST_MINUTES, stepLabBench, useQCLabStore } from '../../../stores/qcLabStore';
import { useProductionStore } from '../../../stores/productionStore';
import { MachineType } from '../../../types';
import { MILLOS_NAV_EVENTS } from '../../../utils/millosNavigation';
import { OrderTrail } from './OrderTrail';

const batch: ProductionBatch = {
  id: 'batch-001',
  packerId: 'packer-0',
  materialType: 'flour',
  producedKg: 100,
  availableKg: 100,
  simulationTime: 10,
  sourceContributions: [
    {
      lotId: 'lot-opening-silo-0',
      amount: 100,
      path: ['silo-0', 'rm-101', 'sifter-a', 'packer-0'],
    },
  ],
  disposition: 'released',
  dispositionReason: null,
  qcTestIds: [],
  dispatchManifestIds: [],
  sealed: true,
  qualityScore: 93,
};
const start = campaign.getState();
const material = flow.getState();
const production = useProductionStore.getState();
const lab = useQCLabStore.getState();
afterEach(() => {
  cleanup();
  campaign.setState(start);
  flow.setState(material);
  useQCLabStore.setState(lab);
  useProductionStore.setState(production);
  setLocale('en');
});
it('puts the traced batch next without interrupting the sample already being tested', () => {
  const pending = { ...batch, awaitingTest: true };
  flow.setState({ productionBatches: [pending, { ...pending, id: 'in-lab' }] });
  useQCLabStore.setState({ qcLab: { ...lab.qcLab, bench: { batchId: 'in-lab', progress: 0.5 } } });
  show();
  fireEvent.click(screen.getByRole('button', { name: 'Test first' }));
  expect(useQCLabStore.getState().qcLab.benchFirst).toBe(batch.id);
  expect(useQCLabStore.getState().qcLab.bench).toEqual({ batchId: 'in-lab', progress: 0.5 });
  expect(screen.getByText('Next on the lab bench')).toBeVisible();
  act(() => stepLabBench(BENCH_TEST_MINUTES / 2, shipmentOrdersFrom(start.orders), () => false));
  act(() => stepLabBench(BENCH_TEST_MINUTES / 2, shipmentOrdersFrom(start.orders), () => false));
  expect(useQCLabStore.getState().qcLab.bench).toEqual({ batchId: batch.id, progress: 0.5 });
  expect(useQCLabStore.getState().qcLab.benchFirst).toBeNull();
});
function show() {
  render(<OrderTrail />);
  fireEvent.click(screen.getByRole('button', { name: 'Follow an order' }));
  return screen.getByRole('combobox', { name: 'Order to trace' });
}

it('traces a real bench release to the customer whose minimum it meets without switching production', () => {
  flow.setState({ productionBatches: [{ ...batch, awaitingTest: true }] });
  const picker = show();
  expect(screen.getByText('100 kg below minimum')).toBeVisible();
  fireEvent.change(picker, { target: { value: 'order-003' } });
  expect(screen.getByText('100 kg awaiting the lab')).toBeVisible();
  expect(screen.getByText('Load plan: 0 kg for this order')).toBeVisible();
  act(() => stepLabBench(BENCH_TEST_MINUTES, shipmentOrdersFrom(start.orders), () => false));
  expect(screen.getByText('Load plan: 100 kg for this order')).toBeVisible();
  expect(screen.getByText(/Lab .* · /)).toBeVisible();
  expect(screen.getByText(/lot-opening-silo-0/)).toBeVisible();
  expect(screen.getByText('rm-101')).toBeVisible();
  expect(campaign.getState().activeOrderId).toBe('order-001');
  act(() => setLocale('pt-BR'));
  expect(screen.getByText('Carga prevista: 100 kg para este pedido')).toBeVisible();
  expect(screen.getByRole('combobox', { name: 'Pedido a rastrear' })).toHaveValue('order-003');
});

it('shows only the retained manifest share, never inferring the route from a reused batch ID', () => {
  campaign.setState({
    orders: start.orders.map((o) => ({
      ...o,
      status: 'fulfilled',
      shippedKg: o.requiredKg,
      manifestIds: ['shipping-1'],
      batchIds: [batch.id],
    })),
  });
  flow.setState({
    productionBatches: [{ ...batch, qualityScore: 96, availableKg: 0, disposition: 'shipped' }],
    manifests: [
      {
        id: 'shipping-1',
        kind: 'shipping',
        dock: 'shipping',
        requestedKg: 100,
        actualKg: 100,
        materials: [{ type: 'flour', amount: 100 }],
        sourceLots: batch.sourceContributions,
        productBatches: [{ batchId: batch.id, amount: 100 }],
        simulationTime: 55,
        orderLoads: [
          { batchId: batch.id, orderId: 'order-001', kg: 70 },
          { batchId: batch.id, orderId: 'order-003', kg: 30 },
        ],
      },
    ],
  });
  const picker = show();
  expect(screen.getByText('shipping-1 · batch-001 · 70 kg')).toBeInTheDocument();
  expect(screen.getByText('No batch record for this shipment')).toBeVisible();
  expect(screen.queryByText(/lot-opening/)).toBeNull();
  act(() =>
    flow.setState({
      productionBatches: [
        { ...flow.getState().productionBatches[0], dispatchManifestIds: ['shipping-1'] },
      ],
    })
  );
  fireEvent.change(picker, { target: { value: 'order-003' } });
  expect(screen.getByText('shipping-1 · batch-001 · 30 kg')).toBeInTheDocument();
  expect(screen.getByText('100 kg packed in this batch')).toBeVisible();
  fireEvent.change(picker, { target: { value: 'order-002' } });
  expect(screen.queryByText(/lot-opening/)).toBeNull();
});

it('does not reuse a departed truck’s product or show a stale hold on the next plan', () => {
  flow.setState({ productionBatches: [{ ...batch, qualityScore: 97 }] });
  const truck = {
    ...start.execution.dispatchLoad,
    loadedKg: 500,
    materialType: 'semolina' as const,
    blockReason: 'Dock locked',
  };
  campaign.setState({
    execution: { ...start.execution, dispatchLoad: { ...truck, status: 'held' } },
  });
  show();
  expect(screen.getByText('Dock locked')).toBeVisible();
  expect(screen.getByText('Load plan: 0 kg for this order')).toBeVisible();
  act(() =>
    campaign.setState({
      execution: { ...start.execution, dispatchLoad: { ...truck, status: 'departed' } },
    })
  );
  expect(screen.queryByText('Dock locked')).toBeNull();
  expect(screen.getByText('Load plan: 100 kg for this order')).toBeVisible();
});

it('visits a real matching silo before packing and returns to the same customer for this session only', () => {
  production.setMachines([
    {
      id: 'silo-1',
      name: 'Silo Beta',
      type: MachineType.SILO,
      position: [0, 0, 0],
      size: [1, 1, 1],
      rotation: 0,
      status: 'running',
      metrics: { rpm: 0, temperature: 20, vibration: 0, load: 0, wear: 0, efficiency: 100 },
      lastMaintenance: '',
      nextMaintenance: '',
    },
  ]);
  const picker = show();
  expect(screen.queryByRole('button', { name: 'Inspect Silo Beta' })).toBeNull();
  fireEvent.change(picker, { target: { value: 'order-002' } });
  expect(screen.getByText('40,000 kg of corn grain in silos')).toBeVisible();
  let target = '';
  window.addEventListener(
    MILLOS_NAV_EVENTS.focusMachine,
    (e) => {
      target = (e as CustomEvent).detail.machineId;
    },
    { once: true }
  );
  fireEvent.click(screen.getByRole('button', { name: 'Inspect Silo Beta' }));
  expect(target).toBe('silo-1');
  cleanup();
  render(<OrderTrail />);
  expect(screen.getByRole('combobox', { name: 'Order to trace' })).toHaveValue('order-002');
  act(() => flow.setState({ sessionId: 'new-session' }));
  expect(screen.queryByRole('combobox')).toBeNull();
});

it('lets a player inspect either mill in one mixed batch without assigning either input to a specific despatch', () => {
  const mix = {
    ...batch,
    qualityScore: 97,
    sourceContributions: [
      { ...batch.sourceContributions[0], amount: 64 },
      {
        lotId: 'lot-opening-silo-0',
        amount: 36,
        path: ['silo-0', 'rm-102', 'sifter-b', 'packer-0'],
      },
    ],
  };
  flow.setState({ productionBatches: [mix] });
  show();
  const route = screen.getByRole('combobox', { name: 'Input route' });
  expect(screen.getByText('rm-101')).toBeVisible();
  const second = Array.from((route as HTMLSelectElement).options).find((o) =>
    o.text.includes('36 kg')
  )!;
  fireEvent.change(route, { target: { value: second.value } });
  expect(screen.getByText('rm-102')).toBeVisible();
  expect(screen.queryByText('rm-101')).toBeNull();
  expect(screen.getByText('100 kg packed in this batch')).toBeVisible();
  act(() =>
    flow.setState({
      productionBatches: [{ ...mix, sourceContributions: [...mix.sourceContributions].reverse() }],
    })
  );
  act(() => setLocale('pt-BR'));
  expect(screen.getByRole('combobox', { name: 'Trajeto de origem' })).toHaveValue(second.value);
  expect(screen.getByText('sifter-b')).toBeVisible();
  expect(campaign.getState().activeOrderId).toBe(start.activeOrderId);
});
