/**
 * CS1: a medal, a new era and the ending reach the player with the Chronicle
 * panel shut, once, and an ending from before this is not told as news.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CHARTER } from '../../../chronicle/charter';
import { alertText } from '../../../i18n/alertCopy';
import { setLocale } from '../../../i18n';
import { useChronicleStore } from '../../../stores/chronicleStore';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { useIncidentReplayStore } from '../../../stores/incidentReplayStore';
import { useKeptChroniclesStore } from '../../../stores/keptChroniclesStore';
import { useOperationsCampaignStore } from '../../../stores/operationsCampaignStore';
import { useSafetyStore } from '../../../stores/safetyStore';
import { useUIStore } from '../../../stores/uiStore';
import { MILLOS_NAV_EVENTS } from '../../../utils/millosNavigation';
import { ChronicleEventHost } from '../ChronicleEventHost';
import { ScoreTab } from '../ScoreTab';
import { closeShifts, reloadChronicle } from './closeShifts';

const store = () => useChronicleStore.getState();
const kept = () => useKeptChroniclesStore.getState().kept;
const signShort = (seed = 21) => store().sign({ ...DEFAULT_CHARTER, length: 'short' }, seed);
const ending = () => screen.queryByRole('dialog', { name: /Mill/ });
const bell = (prefix: string) =>
  useUIStore.getState().alerts.filter((alert) => alert.id.startsWith(prefix));

beforeEach(() => {
  useOperationsCampaignStore.getState().resetCampaign();
  useGameSimulationStore.getState().resetGameState();
  useChronicleStore.setState(useChronicleStore.getInitialState(), true);
  useKeptChroniclesStore.setState({ kept: [] });
  useUIStore.setState({ alerts: [] });
});
afterEach(() => {
  cleanup();
  setLocale('en');
  useSafetyStore.setState({ forkliftEmergencyStop: false });
  useIncidentReplayStore.setState({ replayMode: false });
  window.history.replaceState(null, '', '/');
});

describe('the ending', () => {
  it('shows the title, the score and the epilogue when the last shift closes, once', () => {
    signShort();
    closeShifts(1, 26);
    render(<ChronicleEventHost />);
    expect(ending()).toBeNull();
    act(() => closeShifts(27, 27));
    const { chronicle } = store();
    expect(chronicle.status).toBe('ended');
    const dialog = ending()!;
    expect(dialog).toHaveTextContent(`Score ${chronicle.finalScore!.total}, as wise as`);
    expect(dialog).toHaveTextContent('Valley 21');
    expect(within(dialog).getByRole('region', { name: 'Epilogue' })).toHaveTextContent(
      'How far the mill grew'
    );
    expect(document.activeElement).toBe(within(dialog).getByRole('heading'));

    // Reloaded without an answer: told already.
    cleanup();
    act(() => reloadChronicle());
    render(<ChronicleEventHost />);
    expect(store().chronicle.status).toBe('ended');
    expect(ending()).toBeNull();

    // The plant works on, and its later shifts neither tell nor file it again.
    act(() => closeShifts(28, 30));
    expect(ending()).toBeNull();
    expect(kept()).toHaveLength(1);
  });

  it('offers a picture of the result, there and in Score, once the Chronicle has ended', () => {
    signShort();
    closeShifts(1, 26);
    const picture = () => screen.queryByRole('button', { name: 'Save picture' });
    const { rerender } = render(<ScoreTab state={store().chronicle} />);
    expect(picture()).toBeNull();
    act(() => closeShifts(27, 27));
    rerender(<ScoreTab state={store().chronicle} />);
    expect(picture()).toBeInTheDocument();
    cleanup();
    render(<ChronicleEventHost />);
    expect(within(ending()!).getByRole('button', { name: 'Save picture' })).toBeInTheDocument();
  });

  it('closes on Escape, and begins again on the charter with the run kept', () => {
    signShort();
    closeShifts(1, 27);
    render(<ChronicleEventHost />);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(ending()).toBeNull();
    cleanup();

    signShort(22);
    closeShifts(28, 54);
    render(<ChronicleEventHost />);
    const opened = vi.fn();
    window.addEventListener(MILLOS_NAV_EVENTS.openWorkspace, opened);
    fireEvent.click(screen.getByRole('button', { name: 'Begin a new chronicle' }));
    window.removeEventListener(MILLOS_NAV_EVENTS.openWorkspace, opened);
    expect((opened.mock.calls[0][0] as CustomEvent).detail).toBe('chronicle');
    expect(store().chronicle.status).toBe('unsigned');
    expect(kept().map((entry) => entry.seed)).toEqual([21, 22]);
    expect(ending()).toBeNull();
  });

  it('waits for a stop, a drill, a forklift stop, a replay and the host, then shows', () => {
    signShort();
    closeShifts(1, 27);
    act(() => useGameSimulationStore.setState({ emergencyActive: true }));
    const { rerender } = render(<ChronicleEventHost />);
    expect(ending()).toBeNull();
    // Held back across a reload, it is still owed.
    act(() => reloadChronicle());
    act(() =>
      useGameSimulationStore.setState({ emergencyActive: false, emergencyDrillMode: true })
    );
    expect(ending()).toBeNull();
    act(() => useGameSimulationStore.setState({ emergencyDrillMode: false }));
    act(() => useSafetyStore.setState({ forkliftEmergencyStop: true }));
    act(() => useSafetyStore.setState({ forkliftEmergencyStop: false }));
    expect(ending()).not.toBeNull();
    // Shown, then a stop: it stands aside and comes back.
    act(() => useSafetyStore.setState({ forkliftEmergencyStop: true }));
    expect(ending()).toBeNull();
    act(() => {
      useSafetyStore.setState({ forkliftEmergencyStop: false });
      useIncidentReplayStore.setState({ replayMode: true });
    });
    expect(ending()).toBeNull();
    act(() => useIncidentReplayStore.setState({ replayMode: false }));
    rerender(<ChronicleEventHost hidden />);
    expect(ending()).toBeNull();
    rerender(<ChronicleEventHost />);
    expect(ending()).not.toBeNull();
  });

  it('leaves a field the player is typing in alone', () => {
    signShort();
    closeShifts(1, 26);
    render(
      <>
        <input aria-label="field" />
        <ChronicleEventHost />
      </>
    );
    screen.getByLabelText('field').focus();
    act(() => closeShifts(27, 27));
    expect(ending()).not.toBeNull();
    expect(document.activeElement).toBe(screen.getByLabelText('field'));
  });

  it('does not tell an ending from before endings were told, but keeps it', () => {
    signShort();
    closeShifts(1, 27);
    useKeptChroniclesStore.setState({ kept: [] });
    act(() =>
      reloadChronicle((saved) => {
        delete saved.endingDue;
      })
    );
    render(<ChronicleEventHost />);
    expect(ending()).toBeNull();
    expect(kept()).toMatchObject([{ seed: 21, score: store().chronicle.finalScore!.total }]);
    // And only once, however often it loads.
    act(() => reloadChronicle());
    expect(kept()).toHaveLength(1);
  });

  it('files, shows and keeps nothing in a benchmark', () => {
    window.history.replaceState(null, '', '/?benchmark=overview');
    signShort();
    closeShifts(1, 27, 26_000);
    render(<ChronicleEventHost />);
    expect(ending()).toBeNull();
    expect(bell('chronicle-')).toEqual([]);
    expect(store().endingDue).toBe(false);
    expect(kept()).toEqual([]);
  });

  // A build from before finished chronicles were kept writes the Chronicle's
  // record back without anything it does not know.
  it('keeps finished chronicles outside the record of the running one', () => {
    signShort();
    closeShifts(1, 27);
    const { partialize } = useChronicleStore.persist.getOptions();
    expect(JSON.stringify(partialize!(store()))).not.toContain('recoveryMedals');
    expect(JSON.stringify(kept())).toContain('recoveryMedals');
    expect(useKeptChroniclesStore.persist.getOptions().name).toBe('millos-kept-chronicles');
    const { merge } = useKeptChroniclesStore.persist.getOptions();
    const saved = JSON.parse(JSON.stringify({ kept: [...kept(), null, { seed: 'x' }] })) as object;
    expect(merge!(saved, { kept: [] })).toEqual({ kept: kept() });
    expect(merge!(undefined, { kept: [] })).toEqual({ kept: [] });
  });

  it('keeps finished chronicles when the running one cannot be read, and no abandoned one', () => {
    signShort();
    closeShifts(1, 27);
    store().sign({ ...DEFAULT_CHARTER, length: 'short' }, 5);
    store().abandon();
    expect(kept()).toHaveLength(1);
    reloadChronicle((saved) => {
      saved.chronicle = { status: 'nonsense' };
    });
    expect(kept()).toMatchObject([{ seed: 21 }]);
  });
});

describe('a medal and a new era', () => {
  it('files one bell row naming the medal, in the language shown, and one HUD line', () => {
    signShort();
    closeShifts(1, 12, 26_000);
    const progress = store().chronicle.trials.find((trial) => trial.id === 'wet_harvest')!;
    expect(progress).toMatchObject({ phase: 'passed', medal: 'gold' });
    const rows = bell('chronicle-medal-21-wet_harvest');
    expect(rows).toHaveLength(1);
    expect(rows[0].type).toBe('success');
    expect(alertText(rows[0])).toEqual({
      title: 'The Wet Harvest: gold medal',
      message: 'Know-how +12.',
    });
    setLocale('pt-BR');
    expect(alertText(rows[0]).title).toBe('A colheita úmida: medalha de ouro');
    const lines = useGameSimulationStore
      .getState()
      .celebrations.milestoneQueue.filter((event) => event.line?.key === 'medal');
    expect(lines.length).toBeGreaterThan(0);
    expect(lines[0]).toMatchObject({ win: true, open: 'chronicle' });

    // Told at the close that won it, and not again at a load.
    useUIStore.setState({ alerts: [] });
    reloadChronicle();
    closeShifts(13, 13);
    expect(bell('chronicle-medal-21-wet_harvest')).toEqual([]);
  });

  it('files one row for a new era', () => {
    signShort();
    closeShifts(1, 2);
    useChronicleStore.setState((s) => ({
      chronicle: {
        ...s.chronicle,
        ledger: { ...s.chronicle.ledger, knowHow: { ...s.chronicle.ledger.knowHow, grades: 60 } },
        improvements: ['moisture-meters', 'spare-parts-store', 'drainage-works'].map((id) => ({
          id,
          phase: 'installed' as const,
          contractorId: null,
          startedShift: 0,
          completesShift: 1,
          paidFund: 0,
          effectScale: 1,
          initiatedBy: 'player' as const,
        })),
      },
    }));
    closeShifts(3, 4);
    expect(store().chronicle.era).toBe('cooperative');
    const rows = bell('chronicle-era-');
    expect(rows).toHaveLength(1);
    expect(alertText(rows[0]).title).toBe('New era: Cooperative mill');
    setLocale('pt-BR');
    expect(alertText(rows[0]).title).toBe('Nova era: Moinho cooperativo');
  });
});
