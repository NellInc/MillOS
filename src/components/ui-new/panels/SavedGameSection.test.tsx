import {
  act,
  cleanup,
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SetAsideSave } from '../../../utils/savedGame';

const saved = vi.hoisted(() => ({
  copyThisGame: vi.fn<() => string | null>(),
  readCopy: vi.fn(),
  loadCopy: vi.fn<() => boolean>(),
  downloadCopy: vi.fn<(text: string) => void>(),
  bringBackSetAside: vi.fn<(save: SetAsideSave) => boolean>(),
  readableSetAsides: vi.fn<() => SetAsideSave[]>(),
  saveThisMill: vi.fn<() => boolean>(),
  usableStorage: vi.fn<() => object | null>(),
  wayBack: vi.fn<(onScreen?: boolean) => object | null>(),
}));
vi.mock('../../../utils/savedGame', () => saved);

import { SavedGameSection } from './SavedGameSection';
import { savedGameMessages } from './SavedGameSection.messages';
import { wayBackMessages } from '../../WayBackButton.messages';
import { GameCopyError } from '../../../utils/gameCopy';
import { useSavedShiftStore } from '../../../stores/savedShiftStore';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { setLocale } from '../../../i18n';

// Dialogs load and fade; on a busy machine that takes longer than the usual one second.
configure({ asyncUtilTimeout: 10_000 });

const en = savedGameMessages.en;
const COPY = { records: new Map(), day: 2, hour: 6.5, chronicleShift: 5, whole: true };
const FIRST: SetAsideSave = { key: 'aside', clock: { day: 1, hour: 14.5 }, text: 'one' };
const SECOND: SetAsideSave = { key: 'aside-2', clock: { day: 2, hour: 6 }, text: 'two' };
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const choose = (text = '{}') =>
  fireEvent.change(screen.getByLabelText(en.copyFile), {
    target: { files: [new File([text], 'millos-game.json', { type: 'application/json' })] },
  });

beforeEach(() => {
  saved.copyThisGame.mockReturnValue('the game');
  saved.readCopy.mockReturnValue(COPY);
  saved.loadCopy.mockReturnValue(true);
  saved.bringBackSetAside.mockReturnValue(true);
  saved.readableSetAsides.mockReturnValue([]);
  saved.saveThisMill.mockReturnValue(true);
  saved.usableStorage.mockReturnValue({});
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  setLocale('en');
  useSavedShiftStore.setState({ refused: null, failing: false });
  useGameSimulationStore.setState({ gameSpeed: 30, clockHolds: [] });
  vi.restoreAllMocks();
});

describe('Settings, Saved game', () => {
  it('downloads the copy, or says why there is none', () => {
    render(<SavedGameSection reload={vi.fn()} />);
    fireEvent.click(button(en.saveCopy));
    expect(saved.downloadCopy.mock.calls).toEqual([['the game']]);
    expect(screen.queryByRole('alert')).toBeNull();
    saved.copyThisGame.mockReturnValue(null);
    fireEvent.click(button(en.saveCopy));
    expect(saved.downloadCopy).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert')).toHaveTextContent(en.cannotCopy);
  });

  it('asks before a copy replaces the game, naming where it stands, then reloads', async () => {
    const reload = vi.fn();
    render(<SavedGameSection reload={reload} />);
    choose();
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Chronicle shift 5');
    expect(dialog).toHaveTextContent('replaces the mill, the orders, the money and the Chronicle');
    expect(saved.loadCopy).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: en.replaceGame }));
    expect(saved.loadCopy).toHaveBeenCalledWith(COPY);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(useGameSimulationStore.getState().gameSpeed).toBe(0);
  });

  it.each([
    [new GameCopyError('notACopy'), en.notACopy],
    [new GameCopyError('damaged'), en.damaged],
    [new GameCopyError('otherVersion', '9.9'), '(9.9), and this one cannot read it'],
  ])('refuses a file in a plain sentence and changes nothing: %s', async (error, sentence) => {
    saved.readCopy.mockImplementation(() => {
      throw error;
    });
    const reload = vi.fn();
    render(<SavedGameSection reload={reload} />);
    choose();
    expect(await screen.findByRole('alert')).toHaveTextContent(sentence);
    expect(screen.getByRole('alert')).toHaveTextContent('Your game is unchanged.');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(saved.loadCopy).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('says so when the copy does not fit, and plays on', async () => {
    saved.loadCopy.mockReturnValue(false);
    const reload = vi.fn();
    render(<SavedGameSection reload={reload} />);
    choose();
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: en.replaceGame })
    );
    expect(screen.getByRole('alert')).toHaveTextContent(en.noRoom);
    expect(reload).not.toHaveBeenCalled();
    expect(useGameSimulationStore.getState().gameSpeed).toBe(30);
  });

  it('says a copy cannot be loaded where the browser blocks storage', async () => {
    saved.usableStorage.mockReturnValue(null);
    render(<SavedGameSection reload={vi.fn()} />);
    choose();
    expect(await screen.findByRole('alert')).toHaveTextContent(en.storageBlocked);
    expect(saved.readCopy).not.toHaveBeenCalled();
  });

  it('offers every game set aside that this build reads, and says what goes back', async () => {
    const { unmount } = render(<SavedGameSection reload={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /Bring back/ })).toBeNull();
    unmount();
    saved.readableSetAsides.mockReturnValue([FIRST, SECOND]);
    const reload = vi.fn();
    render(<SavedGameSection reload={reload} />);
    const [first, second] = screen.getAllByRole('button', { name: /Bring back the game set/ });
    expect(first).toHaveTextContent('14:30');
    expect(second).toHaveTextContent('06:00');
    fireEvent.click(first);
    let dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('its money and the Chronicle go back to');
    expect(dialog).toHaveTextContent('14:30');
    expect(dialog).toHaveTextContent('The game running now is set aside in its place.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    // A mill that cannot be saved goes aside as it last was.
    saved.saveThisMill.mockReturnValue(false);
    fireEvent.click(second);
    dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('it is set aside as it last was and what came after is lost');
    expect(saved.bringBackSetAside).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: en.bringBackConfirm }));
    expect(saved.bringBackSetAside.mock.calls).toMatchObject([[SECOND]]);
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  });

  it('says so when another tab has brought the same game back, and offers what is left', async () => {
    saved.readableSetAsides.mockReturnValue([FIRST, SECOND]);
    render(<SavedGameSection reload={vi.fn()} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Bring back the game set/ })[0]);
    const dialog = await screen.findByRole('dialog');
    // And a third game stands under the key it left.
    saved.readableSetAsides.mockReturnValue([{ ...SECOND, key: FIRST.key }]);
    saved.bringBackSetAside.mockReturnValue(false);
    fireEvent.click(within(dialog).getByRole('button', { name: en.bringBackConfirm }));
    expect(screen.getByRole('alert')).toHaveTextContent(en.asideGone);
    expect(screen.getAllByRole('button', { name: /Bring back the game set/ })).toHaveLength(1);
    // The other is still there, so for that one it is the room that is missing.
    fireEvent.click(button(/Bring back the game set/));
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: en.bringBackConfirm })
    );
    expect(screen.getByRole('alert')).toHaveTextContent(en.noRoom);
  });

  it('offers to set a refused save aside, and then the last good one that goes with it', () => {
    const setAside = vi.fn(() => void saved.readableSetAsides.mockReturnValue([SECOND]));
    useSavedShiftStore.setState({ refused: { setAside, previous: null } });
    render(<SavedGameSection reload={vi.fn()} />);
    fireEvent.click(button(en.setSaveAside));
    expect(setAside).toHaveBeenCalledTimes(1);
    expect(button(/Bring back the game set aside/)).toBeInTheDocument();
    // Not while part of the scene is missing: no mill can be saved then.
    cleanup();
    useSavedShiftStore.setState({ refused: { setAside: null, previous: null } });
    render(<SavedGameSection reload={vi.fn()} />);
    expect(screen.queryByRole('button', { name: en.setSaveAside })).toBeNull();
  });

  // A save that fails after every reload told the player to reload, and no more.
  it('offers the ways back from a mill that is no longer being saved', () => {
    const startAgain = vi.fn(() => true);
    saved.wayBack.mockReturnValue({ losing: () => false, previous: null, startAgain });
    const reload = vi.fn();
    render(<SavedGameSection reload={reload} />);
    const away = { name: wayBackMessages.en.startAgain };
    expect(screen.queryByRole('button', away)).toBeNull();
    act(() => useSavedShiftStore.setState({ failing: true }));
    // The mill is still being played here, so it is the one to keep.
    expect(saved.wayBack).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole('button', away));
    expect(startAgain).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reads in Brazilian Portuguese, with every control a full-size target', () => {
    setLocale('pt-BR');
    saved.readableSetAsides.mockReturnValue([SECOND]);
    useSavedShiftStore.setState({ refused: { setAside: vi.fn(), previous: null } });
    render(<SavedGameSection reload={vi.fn()} />);
    const pt = savedGameMessages['pt-BR'];
    for (const name of [
      pt.saveCopy,
      pt.loadCopy,
      pt.setSaveAside,
      /Trazer de volta o jogo separado/,
    ])
      expect(button(name)).toHaveClass('min-h-11');
    for (const control of screen.getAllByRole('button'))
      expect(control).not.toHaveAttribute('title');
  });
});
