import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WayBack } from '../../utils/savedGame';

const saved = vi.hoisted(() => ({
  copyThisGame: vi.fn<() => string | null>(),
  downloadCopy: vi.fn<(text: string) => void>(),
  wayBack: vi.fn<() => WayBack | null>(),
}));
vi.mock('../../utils/savedGame', () => saved);
import { PageTroubleCard } from '../PageTroubleCard';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { showPageTrouble, usePageTrouble } from '../../stores/pageTroubleStore';
import { useLocaleStore } from '../../i18n';

// jsdom has no dialog methods; these keep the browser's rule that `open`
// follows them and that 'close' arrives afterwards.
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    if (!this.open) return;
    this.open = false;
    queueMicrotask(() => this.dispatchEvent(new Event('close')));
  };
  usePageTrouble.setState({ trouble: null, unsaved: false });
  saved.copyThisGame.mockReturnValue('the game');
  saved.wayBack.mockReturnValue(null);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  act(() => useLocaleStore.getState().setLocale('en'));
});

describe('PageTroubleCard', () => {
  it('shows nothing until there is trouble', () => {
    render(<PageTroubleCard />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('names a lost view and offers one button, Reload', () => {
    const reload = vi.fn();
    render(<PageTroubleCard reload={reload} />);
    act(() => showPageTrouble('viewLost'));
    expect(screen.getByRole('dialog', { name: 'The browser dropped the 3D view' })).toBeVisible();
    expect(screen.getAllByRole('button')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(reload).toHaveBeenCalledOnce();
  });

  it('offers Low graphics when the view keeps going', () => {
    useGraphicsStore.getState().setGraphicsQuality('high');
    const reload = vi.fn(() => useGraphicsStore.getState().graphics.quality);
    render(<PageTroubleCard reload={reload} />);
    act(() => showPageTrouble('viewUnsteady'));
    expect(
      screen.getByRole('dialog', { name: 'The browser keeps dropping the 3D view' })
    ).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(reload).toHaveLastReturnedWith('high');
    fireEvent.click(screen.getByRole('button', { name: 'Reload on Low graphics' }));
    expect(reload).toHaveLastReturnedWith('low');
  });

  it('puts a copy of the mill before a reload that would lose it', () => {
    render(<PageTroubleCard />);
    act(() => showPageTrouble('viewLost', true));
    expect(screen.getByRole('dialog')).toHaveAccessibleDescription(
      /could not be saved, so a reload loses what came after the last save/
    );
    const names = () => screen.getAllByRole('button').map((button) => button.textContent);
    expect(names()).toEqual(['Save a copy', 'Reload']);
    fireEvent.click(screen.getByRole('button', { name: 'Save a copy' }));
    expect(saved.downloadCopy.mock.calls).toEqual([['the game']]);
    cleanup();
    // A mill that cannot be copied either has nothing to press.
    saved.copyThisGame.mockReturnValue(null);
    render(<PageTroubleCard />);
    expect(names()).toEqual(['Reload']);
  });

  it('has the ways on from a game error, not from a lost view', () => {
    const take = vi.fn(() => true);
    saved.wayBack.mockReturnValue({
      losing: () => false,
      previous: { clock: { day: 2, hour: 6.5 }, take },
      startAgain: () => true,
      copy: () => 'the game',
      startWithout: () => true,
    });
    const reload = vi.fn();
    render(<PageTroubleCard reload={reload} />);
    act(() => showPageTrouble('viewLost'));
    expect(screen.getAllByRole('button')).toHaveLength(1);
    act(() => showPageTrouble('gameError'));
    expect(
      screen.getByRole('button', { name: 'Set this game aside and start a new one' })
    ).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /^Go back to .*, the Chronicle too$/ }));
    expect(take).toHaveBeenCalledOnce();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('reads in Brazilian Portuguese', () => {
    render(<PageTroubleCard />);
    act(() => useLocaleStore.getState().setLocale('pt-BR'));
    act(() => showPageTrouble('viewLost'));
    expect(screen.getByRole('dialog', { name: 'O navegador perdeu a visão 3D' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Recarregar' })).toBeInTheDocument();
  });

  it('stays up for a lost view when Escape closes the dialog', async () => {
    render(<PageTroubleCard />);
    act(() => showPageTrouble('viewLost'));
    const dialog = screen.getByRole<HTMLDialogElement>('dialog');
    await act(async () => dialog.close());
    expect(dialog.open).toBe(true);
    expect(usePageTrouble.getState().trouble).toBe('viewLost');
  });

  // A saved shift that itself fails would meet the same card after every
  // reload; Settings (Reset Simulation) has to stay in reach.
  it('lets a game error be closed', () => {
    render(<PageTroubleCard />);
    act(() => showPageTrouble('gameError'));
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps the second trouble up when one gives way to another', async () => {
    render(<PageTroubleCard />);
    act(() => showPageTrouble('viewLost'));
    await act(async () => showPageTrouble('gameError'));
    expect(screen.getByRole('dialog', { name: 'The game hit an error' })).toBeVisible();
  });

  it('keeps its key presses from the game behind it', () => {
    const game = vi.fn();
    window.addEventListener('keydown', game);
    render(<PageTroubleCard />);
    act(() => showPageTrouble('viewLost'));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Reload' }), { key: ' ' });
    window.removeEventListener('keydown', game);
    expect(game).not.toHaveBeenCalled();
  });
});
