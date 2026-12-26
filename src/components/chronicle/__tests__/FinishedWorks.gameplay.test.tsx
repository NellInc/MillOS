/**
 * GW8: a plan finished on the real engine is told once, is listed on the cards
 * of the machines it changed and on no other, and can be gone and seen.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CHARTER } from '../../../chronicle/charter';
import { recordFund, recordKnowHow } from '../../../chronicle/ledger';
import type { ImprovementProgress } from '../../../chronicle/types';
import { workApproach, workSight } from '../../../chronicle/workSites';
import { setLocale } from '../../../i18n';
import { alertText } from '../../../i18n/alertCopy';
import { announceChronicleResults } from '../../../stores/chronicleResults';
import { useChronicleStore } from '../../../stores/chronicleStore';
import {
  sanitizeCelebrationEvent,
  useGameSimulationStore,
} from '../../../stores/gameSimulationStore';
import { useIncidentReplayStore } from '../../../stores/incidentReplayStore';
import { useOperationsCampaignStore } from '../../../stores/operationsCampaignStore';
import { useProcessInspectionStore } from '../../../stores/processInspectionStore';
import { useUIStore } from '../../../stores/uiStore';
import { clearFirstPersonPose, writeFirstPersonPose } from '../../../utils/firstPersonPose';
import { MILLOS_NAV_EVENTS } from '../../../utils/millosNavigation';
import { MachineType, type MachineData } from '../../../types';
import { useCameraStore } from '../../CameraController';
import { MiniMap } from '../../game/MiniMap';
import { HudResult } from '../../ui-new/hud/HudResult';
import { MachineInspector } from '../../ui-new/sidebar/MachineInspector';
import { FinishedWorks } from '../../ui-new/widgets/FinishedWorks';
import { WalkInspectionCard } from '../../ui-new/widgets/ProcessInspectionCard';
import { WorldCard } from '../../worldCard/WorldCard';
import { useWorldCardStore } from '../../worldCard/worldCardStore';
import { closeShifts, reloadChronicle } from './closeShifts';

const runtime = vi.hoisted(() => ({ benchmark: false }));
vi.mock('../../../runtime/runtimeMode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../runtime/runtimeMode')>()),
  isBenchmarkRuntime: () => runtime.benchmark,
}));

const store = () => useChronicleStore.getState();
const progress = (id: string) => store().chronicle.improvements.find((p) => p.id === id);
const rows = () =>
  useUIStore.getState().alerts.filter((alert) => alert.id.startsWith('chronicle-work-'));
const chip = () => screen.queryByTestId('hud-result');
/** The line, once whatever the earlier closes told has had its turn. */
function line(text: string): HTMLElement {
  for (let i = 0; i < 80 && !chip()?.textContent?.includes(text); i++)
    act(() => vi.advanceTimersByTime(500));
  expect(chip()).toHaveTextContent(text);
  return chip()!;
}
const machine = (id: string, type: MachineType, name: string): MachineData => ({
  id,
  name,
  type,
  position: [0, 0, 0],
  size: [1, 1, 1],
  rotation: 0,
  status: 'running',
  metrics: { rpm: 100, temperature: 45, vibration: 1, load: 60, wear: 10, efficiency: 85 },
  lastMaintenance: '2026-09-01',
  nextMaintenance: '2026-10-01',
});
const cards = (id: string) => {
  const view = render(<FinishedWorks machineId={id} />);
  const text = view.container.textContent;
  view.unmount();
  return text;
};
const installed = (id: string, completesShift: number): ImprovementProgress => ({
  id,
  phase: 'installed',
  contractorId: null,
  startedShift: completesShift - 1,
  completesShift,
  paidFund: 0,
  effectScale: 1,
  initiatedBy: 'player',
});

let shift = 0;
/** Plan it, install it and close shifts until it is in, snags and all. */
function finish(id: string): number {
  act(() => {
    store().plan(id);
    store().install(id);
  });
  expect(progress(id)?.phase, id).toBe('installing');
  for (let i = 0; i < 12 && progress(id)?.phase !== 'installed'; i++) {
    shift += 1;
    act(() => closeShifts(shift, shift));
  }
  expect(progress(id)?.phase, id).toBe('installed');
  return store().chronicle.shift;
}
/** The vibration sensors need the second era and the parts store: open both. */
function openVibrationMonitoring() {
  const { chronicle } = store();
  useChronicleStore.setState({
    chronicle: {
      ...chronicle,
      era: 'cooperative',
      improvements: [...chronicle.improvements, installed('spare-parts-store', chronicle.shift)],
    },
  });
}

beforeEach(() => {
  shift = 0;
  runtime.benchmark = false;
  setLocale('en');
  useOperationsCampaignStore.getState().resetCampaign();
  useGameSimulationStore.getState().resetGameState();
  useGameSimulationStore.getState().discardCelebrations();
  useChronicleStore.setState(useChronicleStore.getInitialState(), true);
  useUIStore.setState({ alerts: [], fpsMode: false, showMiniMap: false });
  vi.useFakeTimers();
  store().sign({ ...DEFAULT_CHARTER }, 21);
  // What earlier shifts would have saved for the plans; it counts towards no era.
  const { chronicle } = store();
  useChronicleStore.setState({
    chronicle: {
      ...chronicle,
      ledger: recordFund(
        recordKnowHow(chronicle.ledger, 'plans', 200, false),
        'charter',
        2000,
        false
      ),
    },
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  clearFirstPersonPose();
  setLocale('en');
  useWorldCardStore.getState().close();
  useIncidentReplayStore.setState({ replayMode: false });
  useUIStore.setState({ alerts: [], fpsMode: false, showMiniMap: false });
});

describe('a finished work', () => {
  it('is on the card of every machine it changed, with its shift, and on no other', () => {
    openVibrationMonitoring();
    expect(cards('rm-101')).toBe('');
    const done = finish('vibration-monitoring');
    for (const id of ['rm-101', 'rm-102', 'rm-103', 'rm-104'])
      expect(cards(id)).toBe(`Vibration monitoring · shift ${done}`);
    for (const id of ['silo-0', 'sifter-a', 'packer-0', 'henhouse']) expect(cards(id)).toBe('');

    render(<MachineInspector machine={machine('rm-103', MachineType.ROLLER_MILL, 'R.M. 103')} />);
    expect(screen.getAllByText(`Vibration monitoring · shift ${done}`)).toHaveLength(1);
    act(() => setLocale('pt-BR'));
    expect(screen.getByRole('list', { name: 'Projetos concluídos' })).toHaveTextContent(
      `Monitoramento de vibração · turno ${done}`
    );
    cleanup();
    render(<MachineInspector machine={machine('packer-0', MachineType.PACKER, 'Line 1')} />);
    expect(screen.queryByTestId('finished-works')).toBeNull();
  });

  it('is on the cards a player opens on foot', () => {
    openVibrationMonitoring();
    const done = finish('vibration-monitoring');
    const subject = { id: 'rm-102', kind: 'mill' as const, name: 'R.M. 102' };
    const release = useProcessInspectionStore.getState().register(subject);
    act(() => useProcessInspectionStore.getState().start(subject.id, 'walk'));
    try {
      render(<WalkInspectionCard subject={subject} />);
      expect(screen.getByTestId('finished-works')).toHaveTextContent(
        `Vibration monitoring · shift ${done}`
      );
    } finally {
      cleanup();
      act(() => release());
    }
    const metered = finish('moisture-meters');
    act(() => useWorldCardStore.getState().show({ kind: 'silo', siloId: 'silo-2' }));
    render(<WorldCard />);
    expect(screen.getByTestId('silo-card')).toHaveTextContent(
      `Grain moisture meters · shift ${metered}`
    );
    expect(screen.getByTestId('silo-card')).not.toHaveTextContent('Vibration');
  });

  it('is told once, on one line and one bell row, and a press goes to its machine', () => {
    openVibrationMonitoring();
    render(<HudResult />);
    const done = finish('vibration-monitoring');
    line('Vibration monitoring finished at the roller mills');
    expect(rows()).toHaveLength(1);
    expect(alertText(rows()[0]).message).toBe(`Shift ${done}, upkeep 1 a shift.`);
    act(() => setLocale('pt-BR'));
    expect(chip()).toHaveTextContent(
      'Projeto concluído nos moinhos de rolos: Monitoramento de vibração'
    );
    const focused = vi.fn();
    window.addEventListener(MILLOS_NAV_EVENTS.focusMachine, focused);
    fireEvent.click(chip()!);
    window.removeEventListener(MILLOS_NAV_EVENTS.focusMachine, focused);
    expect(focused).toHaveBeenCalledTimes(1);
    expect((focused.mock.calls[0][0] as CustomEvent).detail).toEqual({ machineId: 'rm-101' });
    expect(chip()).toBeNull();
    // Later closes do not tell it again.
    shift += 1;
    act(() => closeShifts(shift, shift));
    expect(rows()).toHaveLength(1);
  });

  it('flies the camera to a place that is no machine', () => {
    const focusOn = vi.spyOn(useCameraStore.getState(), 'focusOn').mockImplementation(() => {});
    render(<HudResult />);
    finish('drainage-works');
    fireEvent.click(line('Yard drainage works finished in the truck yard'));
    const sight = workSight('drainage-works')!;
    if (!('view' in sight)) throw new Error('the yard has a view');
    expect(focusOn).toHaveBeenCalledWith(sight.view.position, sight.view.target);
  });

  it('opens the Chronicle for a work with nothing to go and see', () => {
    render(<HudResult />);
    finish('members-library');
    const told = line('Members’ library finished');
    const opened = vi.fn();
    window.addEventListener(MILLOS_NAV_EVENTS.openWorkspace, opened);
    fireEvent.click(told);
    window.removeEventListener(MILLOS_NAV_EVENTS.openWorkspace, opened);
    expect((opened.mock.calls[0][0] as CustomEvent).detail).toBe('chronicle');
  });

  it('shows several finished at one close in turn, with a bell row each', () => {
    render(<HudResult />);
    const { chronicle } = store();
    const works = ['moisture-meters', 'drainage-works', 'members-library'];
    act(() =>
      announceChronicleResults(chronicle, {
        ...chronicle,
        improvements: works.map((id) => installed(id, 3)),
      })
    );
    const told: string[] = [];
    for (let i = 0; i < 40 && told.length < works.length; i++) {
      const line = chip()?.textContent ?? '';
      if (line && !told.includes(line)) told.push(line);
      act(() => vi.advanceTimersByTime(500));
    }
    expect(told).toEqual([
      'Grain moisture meters finished at the silos',
      'Yard drainage works finished in the truck yard',
      'Members’ library finished',
    ]);
    expect(rows()).toHaveLength(3);
  });
});

describe('on foot', () => {
  const options = () =>
    [...screen.getByRole<HTMLSelectElement>('combobox', { name: 'Destination' }).options].map(
      (option) => option.textContent
    );
  const box = () => screen.getByRole<HTMLSelectElement>('combobox', { name: 'Destination' });

  beforeEach(() => {
    writeFirstPersonPose(20, 4, 0);
    useUIStore.setState({ fpsMode: true, showMiniMap: true });
  });

  it('a press sets the walking map to the work and stays on foot', () => {
    const focused = vi.fn();
    window.addEventListener(MILLOS_NAV_EVENTS.focusMachine, focused);
    render(
      <>
        <HudResult />
        <MiniMap />
      </>
    );
    expect(options()).not.toContain('Grain moisture meters');
    finish('moisture-meters');
    expect(options()).toContain('Grain moisture meters');
    fireEvent.click(line('Grain moisture meters finished at the silos'));
    window.removeEventListener(MILLOS_NAV_EVENTS.focusMachine, focused);
    expect(box().value).toBe('work:moisture-meters');
    expect(useUIStore.getState().fpsMode).toBe(true);
    expect(focused).not.toHaveBeenCalled();
    act(() => setLocale('pt-BR'));
    expect(screen.getByRole('option', { name: 'Medidores de umidade dos grãos' })).toBeTruthy();
  });

  it('the map leaves out a work with no place, and ending the charter clears map and card', () => {
    render(<MiniMap />);
    const before = options();
    finish('moisture-meters');
    fireEvent.change(box(), { target: { value: 'work:moisture-meters' } });
    expect(box().value).toBe('work:moisture-meters');
    finish('members-library');
    expect(options()).not.toContain('Members’ library');
    act(() => store().abandon());
    expect(box().value).toBe('');
    expect(options()).toEqual(before);
    expect(cards('silo-0')).toBe('');
  });

  it('leads there and names it', () => {
    finish('moisture-meters');
    const [x, z] = workApproach('work:moisture-meters')!.path.at(-1)!;
    writeFirstPersonPose(x, z - 6, 0);
    render(<MiniMap />);
    fireEvent.change(box(), { target: { value: 'work:moisture-meters' } });
    act(() => useUIStore.getState().setShowMiniMap(false));
    act(() => vi.advanceTimersByTime(400));
    expect(screen.getByRole('status')).toHaveTextContent('Grain moisture meters');
  });
});

describe('what stays as it was', () => {
  it('tells nothing on a reload, and lists the work with the shift it was finished', () => {
    const done = finish('moisture-meters');
    cleanup();
    useUIStore.setState({ alerts: [] });
    act(() => useGameSimulationStore.getState().discardCelebrations());
    act(() => reloadChronicle());
    render(<HudResult />);
    act(() => store().observe(false));
    expect(chip()).toBeNull();
    expect(rows()).toHaveLength(0);
    expect(cards('silo-3')).toBe(`Grain moisture meters · shift ${done}`);
  });

  it('shows nothing in a benchmark, in a replay or after the last shift', () => {
    finish('moisture-meters');
    expect(cards('silo-0')).not.toBe('');
    runtime.benchmark = true;
    expect(cards('silo-0')).toBe('');
    runtime.benchmark = false;
    useIncidentReplayStore.setState({ replayMode: true });
    expect(cards('silo-0')).toBe('');
    useIncidentReplayStore.setState({ replayMode: false });
    const { chronicle } = store();
    useChronicleStore.setState({ chronicle: { ...chronicle, status: 'ended' } });
    expect(cards('silo-0')).toBe('');
  });

  it('keeps the work on a saved line, and drops one that is not text', () => {
    const event = { id: 'x', type: 'result', timestamp: 1, work: 'moisture-meters' };
    expect(sanitizeCelebrationEvent(event)).toMatchObject({ work: 'moisture-meters' });
    expect(sanitizeCelebrationEvent({ ...event, work: 7 })?.work).toBeUndefined();
  });
});
