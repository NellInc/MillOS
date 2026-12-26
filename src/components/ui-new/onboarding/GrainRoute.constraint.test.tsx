import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import {
  type OrderExecutionState,
  useOperationsCampaignStore as campaign,
} from '../../../stores/operationsCampaignStore';
import { useCameraStore } from '../../CameraController';
import { ConstraintView } from './GrainRoute';

beforeEach(() => campaign.getState().resetCampaign());
afterEach(() => {
  cleanup();
  useCameraStore.setState(useCameraStore.getInitialState(), true);
});

function constraint(change: Partial<OrderExecutionState>) {
  const { orders, execution } = campaign.getState();
  return (
    <ConstraintView
      order={orders[0]}
      execution={{ ...execution, orderId: orders[0].id, ...change }}
    />
  );
}

it('flies to a quality hold at packing and returns to the view the player had', () => {
  useCameraStore.getState().setPreset(1);
  render(constraint({ stage: 'quality_hold' }));
  fireEvent.click(screen.getByRole('button', { name: 'Find the constraint · Packing' }));
  expect(useCameraStore.getState().activePreset).toBe(4);
  fireEvent.click(screen.getByRole('button', { name: 'Return to previous view' }));
  expect(useCameraStore.getState().activePreset).toBe(1);
});

it('points to the bay when the line has already packed the balance and releases the pointer on return', () => {
  useCameraStore.getState().setPreset(0);
  render(
    constraint({
      stage: 'milling',
      sourceInventoryKg: 0,
      remainingKg: 1000,
      finishedAvailableKg: 1000,
    })
  );
  fireEvent.click(screen.getByRole('button', { name: 'Find the constraint · Shipping' }));
  const view = useCameraStore.getState();
  expect(view.constraintFlight).toBe(view.targetPosition);
  expect(view.activePreset).toBe(5);
  fireEvent.click(screen.getByRole('button', { name: 'Return to previous view' }));
  expect(useCameraStore.getState().activePreset).toBe(0);
  expect(useCameraStore.getState().constraintFlight).toBeNull();
});
