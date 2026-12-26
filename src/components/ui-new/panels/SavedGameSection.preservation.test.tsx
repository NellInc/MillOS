import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useSavedShiftStore } from '../../../stores/savedShiftStore';
import { LOADING_UNDO_KEY, PHYSICAL_SESSION_KEY, SET_ASIDE_KEY } from '../../../stores/storage';
import {
  REQUIRED_REPLAY_PARTICIPANTS,
  registerReplayParticipant,
} from '../../../simulation/workplaceReplayRuntime';
import { capturePhysicalSession, encodePhysicalSession } from '../../../utils/physicalSession';
import { storedGame } from '../../../utils/gameCopy';
import { usableStorage } from '../../../utils/savedGame';
import { SavedGameSection } from './SavedGameSection';

afterEach(() => {
  cleanup();
  localStorage.clear();
  useSavedShiftStore.setState({ saveNow: null, ownsSave: null });
});

it('leaves an unfinished replacement to recovery', () => {
  localStorage.setItem(LOADING_UNDO_KEY, SET_ASIDE_KEY);
  expect(usableStorage()).toBeNull();
});

it.each(['quota', 'other tab'])(
  'requires a new decision if the last save misses progress (%s)',
  async (reason) => {
    const owners = REQUIRED_REPLAY_PARTICIPANTS.map((id) =>
      registerReplayParticipant(id, { capture: () => ({ value: 17 }), restore: () => {} })
    );
    const plant = encodePhysicalSession(capturePhysicalSession());
    owners.forEach((remove) => remove());
    localStorage.setItem(PHYSICAL_SESSION_KEY, plant);
    localStorage.setItem(SET_ASIDE_KEY, storedGame(localStorage));
    const saveNow = vi.fn(() => true);
    useSavedShiftStore.setState({
      saveNow,
      ownsSave: () => localStorage.getItem(PHYSICAL_SESSION_KEY) === plant,
    });
    const reload = vi.fn();
    render(<SavedGameSection reload={reload} />);
    fireEvent.click(screen.getByRole('button', { name: /Bring back the game set aside/ }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('The game running now is set aside');
    if (reason === 'quota') saveNow.mockReturnValue(false);
    else localStorage.setItem(PHYSICAL_SESSION_KEY, plant + ' ');
    const before = { ...localStorage };
    fireEvent.click(within(dialog).getByRole('button', { name: 'Bring it back' }));
    expect(reload).not.toHaveBeenCalled();
    expect({ ...localStorage }).toEqual(before);
    const warning = await screen.findByRole('dialog');
    expect(warning).toHaveTextContent(/unsaved progress/i);
    if (reason === 'other tab') {
      fireEvent.click(within(warning).getByRole('button', { name: 'Bring it back' }));
      expect(reload).toHaveBeenCalledTimes(1);
      expect(localStorage.getItem(SET_ASIDE_KEY + '-2')).toBe(
        storedGame({ getItem: (key) => before[key] ?? null })
      );
    }
  }
);
