import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '../../../i18n';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { useOperationsCampaignStore } from '../../../stores/operationsCampaignStore';
import { usePlayRhythmStore } from '../../../stores/playRhythmStore';
import { useUIStore } from '../../../stores/uiStore';
import { setPauseForQuestions, setStopAfterShift } from '../../../systems/playRhythm';
import { GameSpeedControls } from '../panels/OverviewPanel';
import { StatusHUD } from './StatusHUD';

const sim = () => useGameSimulationStore.getState();
const reset = () => {
  setLocale('en');
  useOperationsCampaignStore.getState().resetCampaign();
  sim().resetGameState();
  setPauseForQuestions(false);
  setStopAfterShift(false);
  useUIStore.setState({ alerts: [] });
};
beforeEach(reset);
afterEach(() => {
  cleanup();
  reset();
});

const clock = () => screen.getByTestId('hud-clock');
const openMenu = () => {
  fireEvent.click(clock());
  return screen.getByRole('menu', { name: 'Clock and pace' });
};

describe.each([
  ['desktop', false],
  ['phone', true],
] as const)('the clock on the %s bar', (_name, compact) => {
  it('changes the pace in one press on the clock and one on a pace', () => {
    render(<StatusHUD compact={compact} />);
    expect(clock()).toHaveAccessibleName('Clock and pace: 10:00, 1x');
    fireEvent.click(within(openMenu()).getByRole('menuitemradio', { name: 'Fast, 2x' }));
    expect(sim().gameSpeed).toBe(60);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(clock()).toHaveFocus();
    expect(clock()).toHaveAccessibleName('Clock and pace: 10:00, 2x');
    fireEvent.click(
      within(openMenu()).getByRole('menuitemradio', { name: 'Paused, inspect freely' })
    );
    expect(sim().gameSpeed).toBe(0);
    expect(within(clock().closest('header')!).getByText('Paused')).toBeInTheDocument();
  });

  it('is drawn outside the bar, which cuts off what overflows it', () => {
    render(<StatusHUD compact={compact} />);
    expect(screen.getByRole('banner')).not.toContainElement(openMenu());
  });

  it('refuses a pace and Run on under a feature hold, names it, and stays open', () => {
    act(() => sim().holdClock('layout'));
    render(<StatusHUD compact={compact} />);
    const menu = openMenu();
    fireEvent.click(within(menu).getByRole('menuitemradio', { name: 'Standard, 1x' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Paused for the layout planner/);
    fireEvent.click(within(menu).getByRole('menuitemcheckbox', { name: /Run on/ }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Paused for the layout planner/);
    expect(sim().clockHolds.map((hold) => hold.holder)).toEqual(['layout']);
    expect(usePlayRhythmStore.getState().runOnFrom).toBeNull();
    expect(menu).toBeInTheDocument();
  });
});

describe('the clock menu by keyboard', () => {
  it('takes focus at the pace in use, moves with the arrows and leaves the keys to itself', () => {
    render(<StatusHUD />);
    const camera = vi.fn();
    window.addEventListener('keydown', camera);
    try {
      const menu = openMenu();
      expect(clock()).toHaveAttribute('aria-expanded', 'true');
      expect(within(menu).getByRole('menuitemradio', { name: 'Standard, 1x' })).toHaveFocus();
      const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
      press('ArrowRight');
      expect(within(menu).getByRole('menuitemradio', { name: 'Fast, 2x' })).toHaveFocus();
      press('End');
      expect(
        within(menu).getByRole('menuitemcheckbox', { name: 'Pause for questions' })
      ).toHaveFocus();
      press('ArrowDown');
      expect(
        within(menu).getByRole('menuitemradio', { name: 'Paused, inspect freely' })
      ).toHaveFocus();
      press('ArrowUp');
      expect(document.activeElement).toHaveAccessibleName('Pause for questions');
      press('Home');
      expect(document.activeElement).toHaveAccessibleName('Paused, inspect freely');
      expect(camera).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('keydown', camera);
    }
  });

  it('closes on Escape, gives focus back, and keeps the Escape from what is behind', () => {
    render(<StatusHUD />);
    const behind = vi.fn();
    document.addEventListener('keydown', behind);
    try {
      openMenu();
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
      expect(screen.queryByRole('menu')).toBeNull();
      expect(clock()).toHaveFocus();
      expect(behind).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener('keydown', behind);
    }
  });

  it('closes on Tab and on a press outside', () => {
    render(<StatusHUD />);
    openMenu();
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
    expect(screen.queryByRole('menu')).toBeNull();
    openMenu();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});

describe('the clock menu over what appears by itself', () => {
  it('lies above the PA caption, which opens at mid screen too', () => {
    render(<StatusHUD />);
    // The caption is z-[60] (PAAnnouncementSystem); it hid the last two choices.
    expect(openMenu().parentElement).toHaveClass('z-[61]');
  });
});

describe('the three choices', () => {
  it('stay in view as they are pressed, say they are on, and agree with Overview', () => {
    render(
      <>
        <StatusHUD />
        <GameSpeedControls />
      </>
    );
    const menu = openMenu();
    const box = (name: string | RegExp) => within(menu).getByRole('menuitemcheckbox', { name });
    fireEvent.click(box('Stop after this shift'));
    fireEvent.click(box('Pause for questions'));
    fireEvent.click(box("Run on until I'm needed"));
    expect(sim().gameSpeed).toBe(120);
    for (const name of [
      'Stop after this shift',
      'Pause for questions',
      "Run on until I'm needed",
    ]) {
      expect(box(name)).toHaveAttribute('aria-checked', 'true');
      expect(screen.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
    }
    fireEvent.click(screen.getByRole('button', { name: "Run on until I'm needed" }));
    expect(sim().gameSpeed).toBe(30);
    expect(box("Run on until I'm needed")).toHaveAttribute('aria-checked', 'false');
  });

  it('follow the language', () => {
    render(<StatusHUD />);
    act(() => setLocale('pt-BR'));
    fireEvent.click(clock());
    const menu = screen.getByRole('menu', { name: 'Relógio e ritmo' });
    expect(
      within(menu)
        .getAllByRole('menuitemcheckbox')
        .map((item) => item.textContent)
    ).toEqual([
      'Adiantar até precisarem de mim',
      'Parar depois deste turno',
      'Pausar quando houver perguntas',
    ]);
  });
});
