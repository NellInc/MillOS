import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { RotateDeviceOverlay } from './RotateDeviceOverlay';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useUIStore } from '../../stores/uiStore';

beforeEach(() => {
  useGameSimulationStore.setState({ gameSpeed: 120, clockHolds: [] });
  useUIStore.setState({ playUpright: false, fpsMode: false });
});
afterEach(cleanup);

it('holds the shift clock while the upright phone blocks play and resumes the pace on rotation', () => {
  const view = render(<RotateDeviceOverlay visible />);
  expect(useGameSimulationStore.getState().gameSpeed).toBe(0);
  expect(useGameSimulationStore.getState().clockHolds.at(-1)?.holder).toBe('orientation');
  view.rerender(<RotateDeviceOverlay visible={false} />);
  expect(useGameSimulationStore.getState().gameSpeed).toBe(120);
  expect(useGameSimulationStore.getState().clockHolds).toEqual([]);
});

it('leaves another holder in place when the phone is rotated', () => {
  const view = render(<RotateDeviceOverlay visible />);
  act(() => useGameSimulationStore.getState().holdClock('tour'));
  view.rerender(<RotateDeviceOverlay visible={false} />);
  const state = useGameSimulationStore.getState();
  expect(state.gameSpeed).toBe(0);
  expect(state.clockHolds.map((hold) => hold.holder)).toEqual(['tour']);
  act(() => useGameSimulationStore.getState().releaseClock('tour'));
  expect(useGameSimulationStore.getState().gameSpeed).toBe(120);
});

it('releases its hold when unmounted while upright', () => {
  const view = render(<RotateDeviceOverlay visible />);
  view.unmount();
  expect(useGameSimulationStore.getState().gameSpeed).toBe(120);
  expect(useGameSimulationStore.getState().clockHolds).toEqual([]);
});

it('never holds the clock while the device is landscape', () => {
  render(<RotateDeviceOverlay visible={false} />);
  expect(useGameSimulationStore.getState().gameSpeed).toBe(120);
});

it('releases the clock at the pace the player had when they carry on upright', () => {
  render(<RotateDeviceOverlay visible />);
  expect(useGameSimulationStore.getState().gameSpeed).toBe(0);
  fireEvent.click(screen.getByRole('button', { name: 'Continue upright' }));
  expect(useGameSimulationStore.getState().gameSpeed).toBe(120);
  expect(useGameSimulationStore.getState().clockHolds).toEqual([]);
});

it('holds the clock again while the walk cover asks for the phone to be turned', () => {
  useUIStore.setState({ playUpright: true });
  render(<RotateDeviceOverlay visible />);
  expect(useGameSimulationStore.getState().gameSpeed).toBe(120);
  act(() => useUIStore.getState().setFpsMode(true));
  expect(useGameSimulationStore.getState().gameSpeed).toBe(0);
  fireEvent.click(screen.getByRole('button', { name: 'Back to the overview' }));
  expect(useGameSimulationStore.getState().gameSpeed).toBe(120);
});
