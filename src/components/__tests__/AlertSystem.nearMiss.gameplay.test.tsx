import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AlertSystem } from '../AlertSystem';
import { useSafetyStore } from '../../stores/safetyStore';
import { useUIStore } from '../../stores/uiStore';

vi.mock('../../utils/audioManager', () => ({ audioManager: { playAlert: vi.fn() } }));

describe('AlertSystem near-miss announcements', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useSafetyStore.setState({
      safetyMetrics: {
        nearMisses: 0,
        safetyStops: 0,
        routeConflicts: 0,
        lastIncidentTime: null,
        daysSinceIncident: 127,
      },
      forkliftEmergencyStop: false,
    });
    useUIStore.setState({ alerts: [] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // One wording for every stop, and an alert region whose text does not change
  // is not read. Working if every stop filed in the bell is also read out.
  it('reads a second blocked forklift worded like the first', async () => {
    render(<AlertSystem />);
    await act(async () => vi.advanceTimersByTimeAsync(100));
    const region = () => document.querySelector('[role="alert"]')!;
    await act(async () => {
      useSafetyStore.getState().recordSafetyStop();
      await vi.advanceTimersByTimeAsync(100);
    });
    const first = region().textContent;
    expect(first).toContain('Forklift route blocked');
    await act(async () => {
      useSafetyStore.getState().recordSafetyStop();
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(useUIStore.getState().alerts.filter((a) => a.type === 'safety')).toHaveLength(2);
    expect(region().textContent?.trimEnd()).toBe(first?.trimEnd());
    expect(region().textContent).not.toBe(first);
  });

  // The bell keeps near misses (and a reload restores them) but they were filed
  // as text only. Working if a near miss reads in Portuguese after a switch.
  it('files a near miss with keys, so the bell follows the language', async () => {
    const { alertText } = await import('../../i18n/alertCopy');
    const { setLocale } = await import('../../i18n');
    render(<AlertSystem />);
    await act(async () => vi.advanceTimersByTimeAsync(100));
    await act(async () => {
      useSafetyStore.getState().recordSafetyStop();
      await vi.advanceTimersByTimeAsync(100);
    });
    const notice = useUIStore.getState().alerts.find((a) => a.type === 'safety')!;
    setLocale('pt-BR');
    try {
      expect(alertText(notice).title).toBe('Rota da empilhadeira bloqueada');
      expect(alertText(notice).message).toBe('Empilhadeira parou: a rota está bloqueada');
      // A bell saved before this wording still reads: its keys are kept.
      expect(
        alertText({
          ...notice,
          copy: { catalog: 'alertSystem', title: 'nearMissTitle', message: 'nearMissProximity' },
        }).title
      ).toBe('Quase acidente');
    } finally {
      setLocale('en');
    }
  });
});
