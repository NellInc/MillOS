import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { useMaterialFlowStore } from '../../../stores/materialFlowStore';
import { useOperationsCampaignStore } from '../../../stores/operationsCampaignStore';
import { BatchGenealogySection } from './OverviewPanel';

afterEach(cleanup);
it('reports a stock shortfall, releases the snapshot and leaves the campaign untouched', () => {
  const before = useMaterialFlowStore.getState().productionBatches;
  const orders = useOperationsCampaignStore.getState().orders;
  render(<BatchGenealogySection />);
  fireEvent.click(screen.getByText(/Indicative fit:/));
  fireEvent.change(screen.getByLabelText('Order (kg)'), { target: { value: '750' } });
  fireEvent.change(screen.getByLabelText('Due in (h)'), { target: { value: '4' } });
  fireEvent.click(screen.getByRole('button', { name: 'Trial contract' }));
  expect(screen.getByText(/Stock shortfall: 750.0 kg/)).toBeInTheDocument();
  expect(screen.getByText(/Projected sales £0.00 of £615.00/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Release trial loads' }));
  expect(screen.getByText(/Trial closed/)).toBeInTheDocument();
  expect(useMaterialFlowStore.getState().productionBatches).toBe(before);
  expect(useOperationsCampaignStore.getState().orders).toBe(orders);
});
