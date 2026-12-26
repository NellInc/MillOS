import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { OperationsPlayCard } from './PlayableShift';
import { useUIStore } from '../../../stores/uiStore';
import { useOperationsCampaignStore } from '../../../stores/operationsCampaignStore';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { useWorkplaceStore } from '../../../stores/workplaceStore';
import { useMaterialFlowStore } from '../../../stores/materialFlowStore';
import { createWorkplace } from '../../../simulation/bilateralWorkplace';
import { fulfilFirstDelivery } from '../../../test/firstDelivery';
vi.mock('../../knowledge/LearningNote', () => ({ LearningNote: () => null }));

beforeEach(() => {
  useWorkplaceStore.setState({ workplace: createWorkplace() });
  useMaterialFlowStore.setState(useMaterialFlowStore.getInitialState(), true);
  useUIStore.setState(useUIStore.getInitialState(), true);
  useGameSimulationStore.setState({ gameSpeed: 30, clockHolds: [] });
  useOperationsCampaignStore.setState(useOperationsCampaignStore.getInitialState(), true);
  useOperationsCampaignStore.getState().initializeCampaign();
});
afterEach(cleanup);

// With a season running, the programme's last order going out turns the focused
// next-action button into 'Accept next delivery programme'. The season keeps
// no hold on it: the same button, still focused, takes the next programme.
// Working if a keyboard player accepts it mid-season without leaving the button.
it('takes the next programme from the focused button when one completes during a season', () => {
  fulfilFirstDelivery();
  expect(useWorkplaceStore.getState().startMission('team').changed).toBe(true);
  render(<OperationsPlayCard />);
  // The next-action button follows its 'Next:' line; what it does is said after the buttons.
  const next = screen.getByText(/^Next: /).nextElementSibling as HTMLElement;
  expect(next.tagName).toBe('BUTTON');
  next.focus();
  expect(next).toHaveFocus();
  act(() => {
    const state = useOperationsCampaignStore.getState();
    useOperationsCampaignStore.setState({
      orders: state.orders.map((order) => ({
        ...order,
        status: 'fulfilled' as const,
        shippedKg: order.requiredKg,
      })),
      activeOrderId: null,
    });
  });
  const accept = screen.getByRole('button', { name: 'Accept next delivery programme' });
  expect(accept).toBe(next);
  expect(accept).toHaveFocus();
  expect(accept).not.toBeDisabled();
  expect(accept).not.toHaveAttribute('aria-disabled');
  const { programmeCount } = useOperationsCampaignStore.getState();
  const season = useWorkplaceStore.getState().workplace;
  fireEvent.click(accept);
  expect(useOperationsCampaignStore.getState().programmeCount).toBe(programmeCount + 1);
  // What the season measures is untouched.
  expect(useWorkplaceStore.getState().workplace).toBe(season);
});

// A handoff trial's shift is forecast from the plant as it stands, so the next
// programme waits for it; the press says so rather than doing nothing.
it('keeps the button inert, with its reason, while a handoff shift is measured', () => {
  fulfilFirstDelivery();
  const store = useWorkplaceStore.getState();
  expect(store.beginImprovement('team', store.workplace.revision, undefined, 'game').changed).toBe(
    true
  );
  useOperationsCampaignStore.setState((state) => ({
    orders: state.orders.map((order) => ({ ...order, status: 'fulfilled' as const })),
    activeOrderId: null,
  }));
  render(<OperationsPlayCard />);
  const accept = screen.getByRole('button', { name: 'Accept next delivery programme' });
  expect(accept).toHaveAttribute('aria-disabled', 'true');
  expect(accept).toHaveAccessibleDescription(/handoff shift/);
  const before = useOperationsCampaignStore.getState();
  fireEvent.click(accept);
  expect(useOperationsCampaignStore.getState()).toBe(before);
});
