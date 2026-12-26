import { act, cleanup, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAnnouncementsStore, type Announcement } from '../../stores/announcementsStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useSafetyStore } from '../../stores/safetyStore';
import { notesTop } from './captionPlace';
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

  // The notes (HudResult) hold the partner's question and the last result, and stand
  // under a stop's title: the caption is their next row. It used to guess their height,
  // and a result of three rows ended under it. That it also keeps clear of a panel and
  // of a Chronicle decision is src/index.css, which `npm run validate:layout` measures.
  it('starts where the notes do, after their height, with a stop or without', async () => {
    const notes = document.createElement('div');
    notes.dataset.hudNotes = '';
    let height = 0;
    notes.getBoundingClientRect = () => ({ height }) as DOMRect;
    document.body.append(notes);
    enqueueAnnouncement();
    render(<PAAnnouncementSystem />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    const caption = () => document.querySelector<HTMLElement>('[data-safety-offset]')!;
    expect(caption().style.getPropertyValue('--notes-height')).toBe('');
    expect(caption()).toHaveClass(...notesTop(false).split(' '));
    height = 107.5;
    act(() => void window.dispatchEvent(new Event('resize')));
    expect(caption().style.getPropertyValue('--notes-height')).toBe('calc(108px + 0.375rem)');
    act(() => useGameSimulationStore.setState({ emergencyActive: true }));
    enqueueAnnouncement();
    expect(caption()).toHaveClass(...notesTop(true).split(' '));
    notes.remove();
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
