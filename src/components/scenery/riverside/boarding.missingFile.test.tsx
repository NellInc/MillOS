import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { CarriageHost, useBoarded } from './boarding';

// The journey is a file of its own, fetched when the player boards. A release
// made since the page opened may have replaced it.
vi.mock('./Riverside', () => {
  throw new Error('Failed to fetch dynamically imported module');
});

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  useBoarded.setState(false);
});
afterEach(cleanup);

it('offers a reload when the journey’s file is gone, and lets the player off the train', async () => {
  render(<CarriageHost />);
  act(() => useBoarded.setState(true));
  expect(useGameSimulationStore.getState().clockHolds.at(-1)?.holder).toBe('tour');

  expect(await screen.findByRole('button', { name: 'Reload' }, { timeout: 20_000 })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Close panel' }));

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(useGameSimulationStore.getState().clockHolds).toEqual([]);
}, 60_000);
