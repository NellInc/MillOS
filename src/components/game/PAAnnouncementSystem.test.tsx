import { act, cleanup, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAnnouncementsStore, type Announcement } from '../../stores/announcementsStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useSafetyStore } from '../../stores/safetyStore';
import { PAAnnouncementSystem, selectAnnouncementForDisplay } from './PAAnnouncementSystem';

const audioState = vi.hoisted(() => ({
  muted: false,
  canSpeak: false,
  pendingSpeech: false,
}));

const layoutState = vi.hoisted(() => ({
  compact: false,
}));

const speakAnnouncement = vi.hoisted(() =>
  vi.fn(() => {
    audioState.pendingSpeech = true;
  })
);

vi.mock('../../utils/audioManager', () => ({
  audioManager: {
    get muted() {
      return audioState.muted;
    },
  },
}));

vi.mock('./shared', () => ({
  useEventAnnouncementScheduler: vi.fn(),
}));

vi.mock('../../hooks/useMobileDetection', () => ({
  useMobileDetection: () => ({ isCompactLayout: layoutState.compact }),
}));

vi.mock('../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => true,
}));

vi.mock('../../hooks/useAudioState', () => ({
  useAudioMuted: () => audioState.muted,
}));

describe('PAAnnouncementSystem caption lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    audioState.muted = false;
    audioState.canSpeak = false;
    audioState.pendingSpeech = false;
    layoutState.compact = false;
    speakAnnouncement.mockClear();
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

  const enqueueAnnouncement = () => {
    useAnnouncementsStore.getState().addAnnouncement({
      type: 'info',
      message: 'Receiving bay is ready for the next scheduled delivery.',
      priority: 2,
      source: 'PA',
      channel: 'operational',
      tone: 'literal',
      cooldownMs: 0,
    });
  };

  const makeAnnouncement = (id: string, overrides: Partial<Announcement> = {}): Announcement => ({
    id,
    type: 'info',
    message: id,
    timestamp: new Date('2026-08-01T08:00:00Z'),
    dismissed: false,
    priority: 2,
    channel: 'operational',
    tone: 'literal',
    audience: 'all',
    cooldownMs: 0,
    ...overrides,
  });

  it('preempts an earlier routine message with a critical safety message', () => {
    const selected = selectAnnouncementForDisplay(
      [
        makeAnnouncement('routine', {
          timestamp: new Date('2026-08-01T08:00:00Z'),
          priority: 1,
        }),
        makeAnnouncement('critical-safety', {
          timestamp: new Date('2026-08-01T08:00:02Z'),
          type: 'emergency',
          priority: 4,
          channel: 'safety',
        }),
      ],
      false
    );

    expect(selected?.id).toBe('critical-safety');
  });

  it('keeps FIFO order within an equal priority and channel class', () => {
    const selected = selectAnnouncementForDisplay(
      [
        makeAnnouncement('later', { timestamp: new Date('2026-08-01T08:00:05Z') }),
        makeAnnouncement('earlier', { timestamp: new Date('2026-08-01T08:00:01Z') }),
      ],
      false
    );

    expect(selected?.id).toBe('earlier');
  });

  it('keeps a readable caption for the full display interval', async () => {
    enqueueAnnouncement();
    render(<PAAnnouncementSystem />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });

    expect(
      screen.getAllByText('Receiving bay is ready for the next scheduled delivery.')
    ).toHaveLength(2);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });

    expect(useAnnouncementsStore.getState().getActiveAnnouncements()).toHaveLength(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(9_500);
    });

    expect(useAnnouncementsStore.getState().getActiveAnnouncements()).toHaveLength(0);
  });

  it('advances the caption queue without an audio-service dependency', async () => {
    enqueueAnnouncement();
    render(<PAAnnouncementSystem />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });

    expect(useAnnouncementsStore.getState().getActiveAnnouncements()).toHaveLength(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(9_999);
    });
    expect(useAnnouncementsStore.getState().getActiveAnnouncements()).toHaveLength(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });

    expect(useAnnouncementsStore.getState().getActiveAnnouncements()).toHaveLength(0);
  });

  it('does not bring back a caption that a more urgent one displaced', async () => {
    enqueueAnnouncement();
    render(<PAAnnouncementSystem />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(13_000);
    });
    act(() => {
      useAnnouncementsStore.getState().addAnnouncement({
        type: 'emergency',
        message: 'Emergency stop activated. Everything is stationary.',
        priority: 4,
        channel: 'safety',
        cooldownMs: 0,
      });
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    // The urgent line has run its interval; the displaced routine line was
    // already on screen for 3 s and is minutes stale by the time a queue drains.
    expect(
      screen.queryAllByText('Receiving bay is ready for the next scheduled delivery.')
    ).toHaveLength(0);
    expect(useAnnouncementsStore.getState().getActiveAnnouncements()).toHaveLength(0);
  });

  it('moves the PA below the primary safety overlay', async () => {
    useGameSimulationStore.setState({ emergencyActive: true });
    enqueueAnnouncement();
    render(<PAAnnouncementSystem />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });

    const container = document.querySelector('[data-safety-offset="true"]');
    expect(container).toBeInTheDocument();
    // The stop's banner sits at top-16 and is about 38 px tall (to ~102 px):
    // top-20 (80 px) put the caption over the banner's title, seen in a
    // headless capture of the X-key stop. top-28 (112 px) clears it.
    expect(container).toHaveClass('top-28');
    expect(container).not.toHaveClass('top-20');
  });

  it('stands beside an open Chronicle decision, not over its title', async () => {
    enqueueAnnouncement();
    render(<PAAnnouncementSystem />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    // The widest is centred and 32rem wide: 16rem of it lie left of the middle.
    const beside = 'lg:[body:has([data-chronicle-card])_&]:';
    expect(document.querySelector('[data-safety-offset]')).toHaveClass(
      `${beside}left-3!`,
      `${beside}translate-x-0!`,
      `${beside}w-[max(16rem,calc(50vw-17.5rem))]!`
    );
  });

  it('keeps the desktop PA below the 48px status bar and caps its width on the container', async () => {
    enqueueAnnouncement();
    render(<PAAnnouncementSystem />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });

    const container = document.querySelector('[data-safety-offset="false"]');
    expect(container).toBeInTheDocument();
    // top-4 put the toast over the status bar's centre readouts.
    expect(container).toHaveClass('top-16');
    expect(container).not.toHaveClass('top-4');
    // The cap sits on the centred container so the card is centred, and it
    // narrows symmetrically while a side panel is open.
    expect(container?.className).toContain('w-[min(32rem,90vw)]');
    expect(container?.className).toContain('[[data-sidebar-visible=true]_&]:');
  });

  it('shows a caption-only notice without reading it a second time', async () => {
    useAnnouncementsStore.getState().addAnnouncement({
      type: 'info',
      message: 'Morning shift closed: grade B. Its review is in Overview.',
      priority: 3,
      source: 'Shift review',
      channel: 'operational',
      cooldownMs: 0,
      captionOnly: true,
    });
    render(<PAAnnouncementSystem />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    // The bell notice it accompanies is what a screen reader hears.
    expect(screen.getByRole('status')).toHaveTextContent('');
    expect(
      screen.getByText('Morning shift closed: grade B. Its review is in Overview.')
    ).toBeVisible();
  });

  it('lets compact safety guidance own the visual hierarchy while retaining the live region', async () => {
    layoutState.compact = true;
    useGameSimulationStore.setState({ emergencyActive: true });
    useAnnouncementsStore.getState().addAnnouncement({
      type: 'emergency',
      message: 'Facility stop active. Follow the emergency response instructions.',
      priority: 4,
      source: 'Safety system',
      channel: 'safety',
      tone: 'literal',
      cooldownMs: 0,
    });
    render(<PAAnnouncementSystem />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });

    expect(document.querySelector('[data-safety-offset]')).not.toBeInTheDocument();
    const liveRegion = screen.getByRole('alert');
    expect(liveRegion).toHaveClass('sr-only');
    expect(liveRegion).toHaveTextContent(
      'Facility stop active. Follow the emergency response instructions.'
    );
  });
});
