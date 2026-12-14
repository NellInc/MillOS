import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useUIStore } from '../../../stores/uiStore';
import { useOperationsCampaignStore } from '../../../stores/operationsCampaignStore';
import { FirstDeliveryJourney } from './PlayableShift';

afterEach(cleanup);

it('retires a forfeited lesson and shows the actual shortfall and next customer in both layouts', () => {
  const store = useOperationsCampaignStore;
  store.getState().initializeCampaign();
  const [first, next] = store.getState().orders;
  useUIStore.getState().startDeliveryJourney(first.id);
  store.setState({
    elapsedMinutes: first.dueAtMinute + 30,
    orders: store.getState().orders.map((o) => (o.id === first.id ? { ...o, shippedKg: 1500 } : o)),
  });
  expect(store.getState().forfeitOrder(first.id)).toBe(true);
  store.setState({ activeOrderId: next.id });
  const saved = store.getState();
  render(<FirstDeliveryJourney selectedMachine={null} onOpenWorkspace={vi.fn()} />);
  expect(screen.getByText(/1,500 of 6,000 kg, forfeited 30m late/)).toBeVisible();
  for (const mode of ['Compact', 'Expand']) {
    expect(screen.getByRole('heading', { name: 'Order forfeited' })).toBeVisible();
    expect(screen.getByText(/^Now: Community Polenta Kitchen/)).toBeVisible();
    expect(screen.queryByText('Inspect the line')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: mode + ' delivery guide' }));
  }
  expect(store.getState()).toBe(saved);
});
