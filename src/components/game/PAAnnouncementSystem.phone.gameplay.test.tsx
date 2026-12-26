import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAnnouncementsStore } from '../../stores/announcementsStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useMobileControlStore } from '../../stores/mobileControlStore';
import { useSafetyStore } from '../../stores/safetyStore';
import { captionShowMs, PAAnnouncementSystem } from './PAAnnouncementSystem';

const phone = vi.hoisted(() => ({ isMobile: true, isUpright: false }));
vi.mock('../../utils/audioManager', () => ({ audioManager: { muted: false } }));
vi.mock('./shared', () => ({ useEventAnnouncementScheduler: vi.fn() }));
vi.mock('../../hooks/useMobileDetection', () => ({
  useMobileDetection: () => ({ isCompactLayout: true, ...phone }),
}));
vi.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }));
vi.mock('../../hooks/useAudioState', () => ({ useAudioMuted: () => false }));

const LINE = 'Simulado encerrado antes da hora. A linha espera ser religada.';

const show = async () => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10_001);
  });
  act(() =>
    useAnnouncementsStore.getState().addAnnouncement({
      type: 'info',
      message: LINE,
      priority: 2,
      channel: 'operational',
      cooldownMs: 0,
    })
  );
};
const bar = () => document.querySelector<HTMLElement>('[data-pa-line]');
/** The last row of the column under the clock and the bell, placed over nothing. */
const inTheColumn = () => {
  expect(bar()).toHaveClass('relative', 'order-last');
  expect(bar()).not.toHaveClass('fixed');
  expect(bar()!.getAttribute('style') ?? '').toBe('');
};

// IA7: on a phone the line ran the width of the screen at the top, over the
// bell and the view buttons, for as long as it showed, and scrolled; so it did
// in a small window with a mouse. Working if it is still, whole, and ends before
// the clock and the bell, or stands under them, so a press on the bell opens it.
describe('the public address line on a phone', () => {
  // The compact bar as the page holds it: centred, the clock then the bell.
  const row = document.createElement('div');
  let clockLeft = 361.5;
  const height = window.innerHeight;
  beforeEach(() => {
    vi.useFakeTimers();
    phone.isMobile = true;
    phone.isUpright = false;
    window.innerHeight = 390;
    clockLeft = 361.5;
    row.innerHTML = '<div data-compact-hud=""><button data-testid="hud-clock"></button></div>';
    row.querySelector('button')!.getBoundingClientRect = () => ({ left: clockLeft }) as DOMRect;
    document.body.append(row);
    useAnnouncementsStore.setState({
      announcements: [],
      lastAnnouncementTime: {},
      mode: 'focused',
      captionsEnabled: true,
    });
    useGameSimulationStore.setState((state) => ({
      emergencyActive: false,
      emergencyDrillMode: false,
      crisisState: { ...state.crisisState, active: false },
    }));
    useSafetyStore.setState({ forkliftEmergencyStop: false });
    useMobileControlStore.setState({ mobilePanelVisible: false });
  });
  afterEach(() => {
    cleanup();
    row.remove();
    window.innerHeight = height;
    document.documentElement.style.fontSize = '';
    vi.useRealTimers();
  });

  it('ends where the clock begins in landscape, wherever a named pause puts it', async () => {
    render(<PAAnnouncementSystem />);
    await show();
    expect(bar()!.style.right).toBe('calc(100% - 361px)');
    expect(bar()).not.toHaveClass('right-0');
    clockLeft = 290;
    act(() => void window.dispatchEvent(new Event('resize')));
    expect(bar()!.style.right).toBe('calc(100% - 290px)');
  });

  // It lay over the folded player, which through an alarm is the pause button.
  it('starts after the folded music player, or joins the column where that leaves too little', async () => {
    const player = document.createElement('section');
    player.dataset.musicPlayer = '';
    player.dataset.folded = '';
    player.getBoundingClientRect = () => ({ right: 62 }) as DOMRect;
    row.append(player);
    render(<PAAnnouncementSystem />);
    await show();
    expect(bar()!.style.left).toBe('62px');
    clockLeft = 280;
    act(() => void window.dispatchEvent(new Event('resize')));
    inTheColumn();
  });

  // 700 px and 390 px wide, the clock and bell centred, with a mouse.
  it('ends where the clock begins in a small window, and joins the column in a narrow one', async () => {
    phone.isMobile = false;
    clockLeft = 289.5;
    render(<PAAnnouncementSystem />);
    await show();
    expect(bar()!.style.right).toBe('calc(100% - 289px)');
    expect(bar()).toHaveClass('fixed');
    clockLeft = 134.5;
    act(() => void window.dispatchEvent(new Event('resize')));
    inTheColumn();
  });

  // The room needed grows with the interface text, as the line's words do.
  it('joins the column at large text, where the same room holds fewer words', async () => {
    clockLeft = 290;
    document.documentElement.style.fontSize = '24px';
    render(<PAAnnouncementSystem />);
    await show();
    inTheColumn();
  });

  it('goes with one press anywhere on it', async () => {
    render(<PAAnnouncementSystem />);
    await show();
    fireEvent.click(within(bar()!).getByRole('button', { name: 'Dismiss announcement' }));
    expect(useAnnouncementsStore.getState().announcements[0].dismissed).toBe(true);
  });

  it('keeps short of the middle until the clock has been measured', async () => {
    row.remove();
    render(<PAAnnouncementSystem />);
    await show();
    expect(bar()!.style.right).toBe('calc(50% + 4rem)');
  });

  // In a low window the sheet reaches the top edge: the line stood on its title.
  it('leaves an open sheet its title and its close button', async () => {
    useMobileControlStore.setState({ mobilePanelVisible: true });
    render(<PAAnnouncementSystem />);
    await show();
    expect(bar()!.style.left).toBe('calc(50% - 1rem)');
    // Its middle on the close button's: three rows at large text reached the sheet's body.
    expect(bar()!.style.top).toBe('calc(16px + 2.125rem)');
    expect(bar()!.getAttribute('style')).toContain('translate: 0 -50%');
    act(() => useMobileControlStore.setState({ mobilePanelVisible: false }));
    expect(bar()!.style.left).not.toBe('calc(50% - 1rem)');
    expect(bar()!.style.right).toBe('calc(100% - 361px)');
  });

  it('keeps the whole width over an open sheet in a tall window, where the top is free', async () => {
    phone.isMobile = false;
    window.innerHeight = 844;
    useMobileControlStore.setState({ mobilePanelVisible: true });
    render(<PAAnnouncementSystem />);
    await show();
    expect(bar()!.style.left).not.toContain('50%');
    expect(bar()!.style.right).not.toContain('5rem');
  });

  it('stands in the column upright, last, and is not placed over anything', async () => {
    phone.isUpright = true;
    render(<PAAnnouncementSystem />);
    await show();
    inTheColumn();
  });

  it.each([false, true])(
    'is still text, up for its reading time (upright: %s)',
    async (upright) => {
      phone.isUpright = upright;
      render(<PAAnnouncementSystem />);
      await show();
      const [text] = screen.getAllByText(LINE).filter((node) => bar()!.contains(node));
      expect(text).toHaveClass('line-clamp-3');
      expect(text).not.toHaveClass('whitespace-nowrap');
      const live = () => useAnnouncementsStore.getState().announcements.filter((a) => !a.dismissed);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(captionShowMs(LINE) - 100);
      });
      expect(live()).toHaveLength(1);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(200);
      });
      expect(live()).toHaveLength(0);
    }
  );
});
