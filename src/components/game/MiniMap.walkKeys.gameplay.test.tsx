import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setLocale } from '../../i18n';
import { useUIStore } from '../../stores/uiStore';
import { shiftGate, useWalkShift } from '../../stores/walkShift';
import { clearFirstPersonPose, writeFirstPersonPose } from '../../utils/firstPersonPose';
import { MiniMap } from './MiniMap';

const stage = () => useWalkShift.getState().stage;
const press = (key: string, code: string) => fireEvent.keyDown(window, { key, code });
const j = () => press('j', 'KeyJ');
const stand = (x: number, z: number) =>
  act(() => {
    writeFirstPersonPose(x, z, 0);
    vi.advanceTimersByTime(200);
  });
const map = (name: string) => screen.queryByRole('region', { name });

beforeEach(() => {
  vi.useFakeTimers();
  writeFirstPersonPose(...shiftGate, 0);
  useUIStore.setState({ fpsMode: true, showMiniMap: true });
});
afterEach(() => {
  cleanup();
  clearFirstPersonPose();
  useWalkShift.setState({ stage: null, parked: undefined, spawn: false, brief: undefined });
  useUIStore.setState({ fpsMode: false, showMiniMap: false });
  setLocale('en');
  vi.useRealTimers();
});

// J with the map open ended the shift, brief and all, at the very gate where
// the player was told to press it.
it('clocks in at the gate with the map open, and no press of J ever ends the shift', () => {
  render(<MiniMap />);
  act(() => useWalkShift.setState({ stage: 'clockIn' }));
  stand(...shiftGate);
  const line = screen.getByRole('button', { name: 'Clock in' });
  expect(line).toHaveAttribute('aria-keyshortcuts', 'J');
  const end = screen.getByRole('button', { name: 'End shift walk' });
  expect(end).not.toHaveAttribute('aria-keyshortcuts');
  expect(end.textContent).toBe('End shift walk');

  j();
  expect(stage()).toBe('sampleMill');
  for (const next of ['sampleMill', 'investigate', 'handover', 'returnBus', 'walkHome'] as const) {
    act(() => useWalkShift.setState({ stage: next }));
    j();
    expect(stage()).toBe(next);
  }
  fireEvent.click(screen.getByRole('button', { name: 'End shift walk' }));
  expect(stage()).toBeNull();
});

it('shows how far the gate is until the player is there', () => {
  render(<MiniMap />);
  act(() => useWalkShift.setState({ stage: 'clockIn' }));
  stand(shiftGate[0], shiftGate[1] + 12);
  expect(screen.queryByRole('button', { name: 'Clock in' })).toBeNull();
  expect(screen.getByText('Clock in', { exact: false }).textContent).toMatch(/Clock in\s*\d+ m/);
  j();
  expect(stage()).toBe('clockIn');
});

it('clocks in from the Fleet Map and with no map up', () => {
  render(<MiniMap />);
  act(() => useWalkShift.setState({ stage: 'clockIn' }));
  press(',', 'Comma');
  expect(map('Fleet Map')).toBeVisible();
  j();
  expect(stage()).toBe('sampleMill');
  act(() => useUIStore.setState({ showMiniMap: false }));
  act(() => useWalkShift.setState({ stage: 'clockIn' }));
  j();
  expect(stage()).toBe('sampleMill');
});

// The switch was a button only, so a captured mouse had no way to it.
it('goes to the Fleet Map and back on the comma key', () => {
  render(<MiniMap />);
  expect(map('Step-free map')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Fleet Map' })).toHaveAttribute(
    'aria-keyshortcuts',
    ','
  );
  press(',', 'Comma');
  expect(map('Fleet Map')).toBeVisible();
  // Held Shift is a sprint.
  press('<', 'Comma');
  expect(map('Step-free map')).toBeVisible();

  // From no map straight to the forklifts; closed, the next one is the walk's.
  act(() => useUIStore.setState({ showMiniMap: false }));
  press(',', 'Comma');
  expect(map('Fleet Map')).toBeVisible();
  act(() => useUIStore.setState({ showMiniMap: false }));
  act(() => useUIStore.setState({ showMiniMap: true }));
  expect(map('Step-free map')).toBeVisible();
});

it('leaves the comma alone outside a walk and in a text field', () => {
  const field = document.body.appendChild(document.createElement('input'));
  try {
    render(<MiniMap />);
    fireEvent.keyDown(field, { key: ',', code: 'Comma' });
    expect(map('Step-free map')).toBeVisible();
    act(() => useUIStore.setState({ fpsMode: false, showMiniMap: false }));
    press(',', 'Comma');
    expect(useUIStore.getState().showMiniMap).toBe(false);
  } finally {
    field.remove();
  }
});

it('clocks in on a phone from the sheet’s own button', () => {
  render(<MiniMap compact />);
  act(() => useWalkShift.setState({ stage: 'clockIn' }));
  act(() => setLocale('pt-BR'));
  stand(...shiftGate);
  fireEvent.click(screen.getByRole('button', { name: 'Registrar entrada' }));
  expect(stage()).toBe('sampleMill');
});
