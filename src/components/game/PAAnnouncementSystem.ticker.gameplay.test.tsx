import { act, cleanup, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAnnouncementsStore } from '../../stores/announcementsStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useSafetyStore } from '../../stores/safetyStore';
import { captionShowMs, PAAnnouncementSystem } from './PAAnnouncementSystem';

vi.mock('../../utils/audioManager', () => ({ audioManager: { muted: false } }));
vi.mock('./shared', () => ({
  useEventAnnouncementScheduler: vi.fn(),
}));
vi.mock('../../hooks/useMobileDetection', () => ({
  useMobileDetection: () => ({ isCompactLayout: true, isMobile: false, isUpright: false }),
}));
vi.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }));
vi.mock('../../hooks/useAudioState', () => ({ useAudioMuted: () => false }));

const LONG =
  'Parada de emergência das empilhadeiras. Todas as empilhadeiras estão paradas na posição; o moinho continua funcionando.';

// In a small window with a mouse this line was a ticker: at first it left before
// its end had scrolled into view, and then it stood for the whole scroll over the
// clock and the bell. Working if the long line is whole and still from the start,
// and goes once it has been up for its reading time.
describe('a long PA line in a small window', () => {
  beforeEach(() => {
    vi.useFakeTimers();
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
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('is whole and still, and stays for its reading time', async () => {
    render(<PAAnnouncementSystem />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_001);
    });
    act(() =>
      useAnnouncementsStore.getState().addAnnouncement({
        type: 'info',
        message: LONG,
        priority: 2,
        channel: 'operational',
        cooldownMs: 0,
      })
    );
    const line = document.querySelector<HTMLElement>('[data-pa-line]')!;
    const words = screen.getAllByText(LONG).filter((node) => line.contains(node));
    expect(words).toHaveLength(1);
    expect(words[0]).toHaveClass('line-clamp-3', 'break-words');
    expect(words[0]).not.toHaveClass('whitespace-nowrap');
    const live = () => useAnnouncementsStore.getState().announcements.filter((a) => !a.dismissed);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(captionShowMs(LONG) - 100);
    });
    expect(live()).toHaveLength(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(live()).toHaveLength(0);
  });
});
