import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { useSavedShiftStore } from '../../../stores/savedShiftStore';
import { paceMessages } from '../../../simulation/pace.messages';
import { PHYSICAL_SESSION_KEY } from '../../../stores/storage';
import { wayBackMessages } from '../../WayBackButton.messages';
import { GameSpeedControls } from './OverviewPanel';
import { TeachingPace } from '../onboarding/PlayableShift';

const en = paceMessages.en;

// D21: a pace button follows P's rule. Under a hold another feature placed it
// names the hold, as an error where the button is, and the clock stays held.
describe('pace controls under a feature hold', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    useSavedShiftStore.setState({ refused: null });
    useGameSimulationStore.setState({ gameSpeed: 30, clockHolds: [] });
  });

  it('refuses 2x during the tour, names the tour, and keeps the clock held', () => {
    useGameSimulationStore.setState({
      gameSpeed: 0,
      clockHolds: [{ holder: 'tour', resumeSpeed: 30 }],
    });
    render(<GameSpeedControls />);
    fireEvent.click(screen.getByRole('button', { name: 'Fast, 2x' }));
    expect(useGameSimulationStore.getState()).toMatchObject({
      gameSpeed: 0,
      clockHolds: [{ holder: 'tour', resumeSpeed: 30 }],
    });
    expect(screen.getByRole('alert')).toHaveTextContent(en.heldBy_tour);
  });

  it('refuses a Shift pace choice under the layout planner the same way', () => {
    useGameSimulationStore.setState({
      gameSpeed: 0,
      clockHolds: [{ holder: 'layout', resumeSpeed: 30 }],
    });
    render(<TeachingPace />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '60' } });
    expect(useGameSimulationStore.getState().gameSpeed).toBe(0);
    expect(screen.getByRole('alert')).toHaveTextContent(en.heldBy_layout);
  });

  it.each([
    ['restoreFailed', en.continueWithoutSave],
    ['scada', en.resumeClock],
  ] as const)('offers a way out of the %s hold, which runs the clock again', (holder, label) => {
    useGameSimulationStore.setState({
      gameSpeed: 0,
      clockHolds: [{ holder, resumeSpeed: 60 }],
    });
    render(<GameSpeedControls />);
    fireEvent.click(screen.getByRole('button', { name: label }));
    expect(useGameSimulationStore.getState()).toMatchObject({ gameSpeed: 60, clockHolds: [] });
  });

  // PL1: a refused save was a dead end beside Reset, which erased everything.
  it('offers a refused save its three ways on, each named for what it does', () => {
    const setAside = vi.fn();
    const load = vi.fn();
    useGameSimulationStore.setState({
      gameSpeed: 0,
      clockHolds: [{ holder: 'restoreFailed', resumeSpeed: 60 }],
    });
    useSavedShiftStore.setState({
      refused: { setAside, previous: { clock: { day: 2, hour: 6.5 }, load } },
    });
    render(<GameSpeedControls />);
    fireEvent.click(screen.getByRole('button', { name: /^Go back to .+, the Chronicle too$/ }));
    expect(load).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: en.setSaveAside }));
    expect(setAside).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: en.continueWithoutSave })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: en.playUnsaved }));
    expect(useGameSimulationStore.getState()).toMatchObject({ gameSpeed: 60, clockHolds: [] });
  });

  // D-170: with no room to set the save aside, it is offered as a file.
  it('offers the way back by a file once there was no room', () => {
    useGameSimulationStore.setState({
      gameSpeed: 0,
      clockHolds: [{ holder: 'restoreFailed', resumeSpeed: 60 }],
    });
    localStorage.setItem(PHYSICAL_SESSION_KEY, '{}');
    useSavedShiftStore.setState({
      refused: { setAside: vi.fn(), previous: null, noRoom: true },
    });
    render(<GameSpeedControls />);
    expect(screen.queryByRole('button', { name: en.setSaveAside })).toBeNull();
    expect(screen.getByRole('button', { name: wayBackMessages.en.startAgain })).toBeVisible();
  });

  it('says when the plant came back and a record beside it did not', () => {
    useGameSimulationStore.setState({
      gameSpeed: 0,
      clockHolds: [{ holder: 'restoreFailed', resumeSpeed: 60 }],
    });
    useSavedShiftStore.setState({
      refused: { setAside: vi.fn(), previous: null, recordUnread: true },
    });
    render(<GameSpeedControls />);
    expect(screen.getByText(en.recordUnread)).toBeVisible();
    expect(screen.queryByText(en.heldBy_restoreFailed)).toBeNull();
  });

  it('offers the ways on of the failure cards where no mill can be saved at all', () => {
    localStorage.setItem(PHYSICAL_SESSION_KEY, '{}');
    useGameSimulationStore.setState({
      gameSpeed: 0,
      clockHolds: [{ holder: 'restoreFailed', resumeSpeed: 60 }],
    });
    useSavedShiftStore.setState({ refused: { setAside: null, previous: null } });
    render(<GameSpeedControls />);
    expect(screen.queryByRole('button', { name: en.setSaveAside })).toBeNull();
    expect(screen.getByRole('button', { name: wayBackMessages.en.startAgain })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: en.playUnsaved }));
    expect(useGameSimulationStore.getState()).toMatchObject({ gameSpeed: 60, clockHolds: [] });
  });

  it('offers no such exit for a hold that has its own (the tour)', () => {
    useGameSimulationStore.setState({
      gameSpeed: 0,
      clockHolds: [{ holder: 'tour', resumeSpeed: 30 }],
    });
    render(<GameSpeedControls />);
    expect(screen.queryByRole('button', { name: en.continueWithoutSave })).toBeNull();
    expect(screen.queryByRole('button', { name: en.resumeClock })).toBeNull();
  });
});
