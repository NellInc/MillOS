import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { shiftGate, useWalkShift, startWalkShift, shiftGoal, watchWalkShift } from './walkShift';
import { MiniMap } from '../components/game/MiniMap';
import { destinations } from '../components/game/walkDirections';
import { ShiftDebrief } from '../components/ui-new/onboarding/PlayableShift';
import { playableShiftMessages as headings } from '../components/ui-new/onboarding/PlayableShift.messages';
import { MEADOW_HOME_START } from '../constants/meadowWay';
import { SITE_LAYOUT } from '../constants/siteLayout';
import { useRoomConsole } from '../hooks/useWalkLesson';
import { setLocale, translate } from '../i18n';
import { describeShiftFindings } from '../simulation/shiftReview';
import {
  registerReplayParticipant,
  REQUIRED_REPLAY_PARTICIPANTS,
} from '../simulation/workplaceReplayRuntime';
import { MachineType, type MachineData } from '../types';
import { clearFirstPersonPose, writeFirstPersonPose } from '../utils/firstPersonPose';
import {
  capturePhysicalSession,
  decodePhysicalSession,
  encodePhysicalSession,
} from '../utils/physicalSession';
import { useBreakdownStore } from './breakdownStore';
import { useMaterialFlowStore } from './materialFlowStore';
import {
  buildShiftReport,
  selectProvisionalShiftReport,
  useOperationsCampaignStore,
} from './operationsCampaignStore';
import { useProductionStore } from './productionStore';
import { useUIStore } from './uiStore';

vi.mock('../components/knowledge/LearningNote', () => ({ LearningNote: () => null }));

const campaign = () => useOperationsCampaignStore.getState();
const walk = () => useWalkShift.getState();
const wear = (levels: Record<string, number>) =>
  useProductionStore.setState({
    machines: SITE_LAYOUT.machines.rollerMills.map(
      ({ id, position }) =>
        ({
          id,
          name: `R.M. ${id.slice(3)}`,
          type: MachineType.ROLLER_MILL,
          position,
          size: [1, 1, 1],
          rotation: 0,
          status: 'running',
          metrics: {
            rpm: 1400,
            temperature: 45,
            vibration: 2,
            load: 80,
            wear: levels[id] ?? 0,
            efficiency: 90,
          },
          lastMaintenance: '',
          nextMaintenance: '',
        }) as unknown as MachineData
    ),
  });
const stand = (x: number, z: number) =>
  act(() => {
    writeFirstPersonPose(x, z, 0);
    vi.advanceTimersByTime(200);
  });
const card = () => document.querySelector<HTMLElement>('[data-walk-guide]');

const NOTE = 'Checked the mill before the shift ended.';

/** Sample, compare, recheck at the mill and hand over, as the console publishes them. */
function walkTheReadings(name: string) {
  const session = useMaterialFlowStore.getState().sessionId;
  const e = { tagId: `${name}.FT001.PV`, timestamp: 1500, session };
  const floorSample = { ...e, unit: 't/h', value: 4 };
  const publish = (kind: 'sample' | 'investigate' | 'handover') =>
    act(() => useRoomConsole.setState({ floorSample, shiftEvidence: { ...e, kind } }));
  publish('sample');
  publish('investigate');
  const pair = (value: number) => ({ tagId: `${name}.IT001.PV`, unit: 'A', value });
  act(() =>
    useWalkShift.setState({
      stage: 'followMill',
      check: { site: 'mill', before: { timestamp: 1600, value: 4, companion: pair(10) } },
    })
  );
  const followed = shiftGoal(walk());
  act(() =>
    useWalkShift.setState({
      stage: 'handover',
      check: {
        site: 'mill',
        before: { timestamp: 1600, value: 4, companion: pair(10) },
        after: { timestamp: 1700, value: 3, companion: pair(12) },
      },
    })
  );
  // The console saves the player's own note, then says the shift is handed over.
  campaign().addLogEntry('Nia', 'operation', NOTE, e.tagId, 'operator');
  publish('handover');
  return followed;
}
const closeShift = () => {
  const state = campaign();
  return buildShiftReport({
    id: 'period-report-0100',
    shiftKey: state.currentShiftKey!,
    shiftLabel: 'Morning',
    startedAtMinute: state.shiftStartedAtMinute,
    endedAtMinute: state.elapsedMinutes + 1,
    metrics: state.shiftMetrics,
    orders: state.orders,
    logbook: state.logbook,
    risks: [],
    incidents: [],
  });
};

const initial = {
  production: useProductionStore.getState(),
  breakdown: useBreakdownStore.getState(),
};
// A save is read back only with the moving scene's own records in it.
let removeOwners: (() => void)[] = [];
beforeEach(() => {
  vi.useFakeTimers();
  removeOwners = REQUIRED_REPLAY_PARTICIPANTS.map((id) =>
    registerReplayParticipant(id, { capture: () => ({ phase: 'waiting' }), restore: () => {} })
  );
  useOperationsCampaignStore.setState(useOperationsCampaignStore.getInitialState(), true);
  campaign().initializeCampaign();
  // The plant's first tick names the shift; no tick runs here.
  useOperationsCampaignStore.setState({ currentShiftKey: 'day-0-morning' });
  writeFirstPersonPose(...shiftGate, 0);
});
afterEach(() => {
  cleanup();
  removeOwners.forEach((remove) => remove());
  vi.useRealTimers();
  clearFirstPersonPose();
  act(() => {
    useRoomConsole.setState({ floorSample: undefined, shiftEvidence: undefined });
    useWalkShift.setState(useWalkShift.getInitialState(), true);
    useUIStore.setState({ fpsMode: false, showMiniMap: false });
    useProductionStore.setState(initial.production, true);
    useBreakdownStore.setState(initial.breakdown, true);
    useOperationsCampaignStore.setState(useOperationsCampaignStore.getInitialState(), true);
    setLocale('en');
  });
});

it('sends a new shift to the worn mill, and leaves what was found there in the shift review', () => {
  wear({ 'rm-101': 46, 'rm-103': 61.2 });
  useUIStore.setState({ fpsMode: true, showMiniMap: false });
  expect(startWalkShift()).toBe(true);
  expect(walk().mill).toBe('rm-103');
  render(<MiniMap />);
  // Decided as the shift starts: wear that changes on the way does not move it.
  act(() => wear({ 'rm-104': 90 }));
  act(() => useWalkShift.setState({ stage: 'sampleMill', spawn: false }));
  stand(...destinations.hall);
  expect(card()).toHaveTextContent(
    'Is the mill holding steady? Sample RM103 feed, current or bearing temperature.'
  );
  // 28 m along the front of the mills, to RM103's own screen.
  expect(card()).toHaveTextContent('28 m');
  act(() => setLocale('pt-BR'));
  expect(card()).toHaveTextContent('ou temperatura do mancal do RM103.');
  act(() => setLocale('en'));

  expect(walkTheReadings('RM103')).toBe('mill:rm-103');
  expect(walk()).toMatchObject({ stage: 'returnBus', mill: 'rm-103' });
  act(() => useWalkShift.setState({ stage: 'walkHome' }));
  stand(...MEADOW_HOME_START);
  expect(walk().stage).toBe('shiftDone');
  const en =
    'Mill · RM103.FT001.PV: 4.00 → 3.00 t/h. RM103.IT001.PV: 10.00 → 12.00 A. ' +
    'Less grain, more current. Check the roll gap and compare the next scan before adjusting feed.';
  expect(card()).toHaveTextContent(en);

  // Dismissed at home, and the plant saved and loaded: it is still in this shift's review.
  act(() => useUIStore.getState().setFpsMode(false));
  expect(walk().stage).toBeNull();
  act(() => useOperationsCampaignStore.setState({ elapsedMinutes: campaign().elapsedMinutes + 5 }));
  const reload = () => {
    const saved = decodePhysicalSession(encodePhysicalSession(capturePhysicalSession()));
    useOperationsCampaignStore.setState(useOperationsCampaignStore.getInitialState(), true);
    useOperationsCampaignStore.setState(saved.operations as never);
  };
  act(reload);
  const open = selectProvisionalShiftReport(campaign())!;
  expect(describeShiftFindings(open, 'en')).toEqual([en]);
  const report = closeShift();
  expect(report.findings).toHaveLength(1);
  // The player's own note is kept as written, once, and still ends the logbook.
  expect(campaign().logbook.at(-1)).toMatchObject({ source: 'Nia', message: NOTE });
  expect(report.choices?.filter(({ message }) => message === NOTE)).toHaveLength(1);
  expect(report.narration?.some((line) => line.includes('RM103'))).toBe(false);
  act(() => useOperationsCampaignStore.setState({ reports: [report] }));
  act(reload);
  expect(campaign().reports).toHaveLength(1);
  cleanup();
  render(<ShiftDebrief />);
  const found = () =>
    screen
      .getAllByRole('heading', { name: translate(headings, 'findingsHeading') })
      .map((heading) => within(heading.nextElementSibling as HTMLElement).getByRole('listitem'));
  expect(found().at(-1)).toHaveTextContent(en);
  act(() => setLocale('pt-BR'));
  expect(found().at(-1)).toHaveTextContent(
    'Moinho · RM103.FT001.PV: 4,00 → 3,00 t/h. RM103.IT001.PV: 10,00 → 12,00 A. Menos grãos e mais corrente.'
  );
});

it('asks about RM101 when the mills are alike, and about one with a wear warning first', () => {
  wear({});
  startWalkShift();
  expect(walk().mill).toBe('rm-101');
  expect(shiftGoal({ stage: 'sampleMill', mill: walk().mill })).toBe('hall');
  useWalkShift.setState(useWalkShift.getInitialState(), true);

  wear({ 'rm-101': 46, 'rm-102': 20 });
  const alert = {
    id: 'p1',
    machineId: 'rm-102',
    machineName: 'R.M. 102',
    predictedFailureType: 'mechanical',
    confidence: 80,
    predictedTimeToFailure: 8,
    basedOnMetrics: { vibration: 2, temperature: 45, load: 80 },
    acknowledged: false,
    createdAt: 0,
    windowFromWear: true,
  };
  const warn = (change: object) =>
    useBreakdownStore.setState({ predictiveAlerts: [{ ...alert, ...change }] as never });
  warn({});
  startWalkShift();
  expect(walk().mill).toBe('rm-102');
  // A closed warning, or one not about wear, sends nobody.
  for (const change of [{ acknowledged: true }, { windowFromWear: undefined }]) {
    useWalkShift.setState(useWalkShift.getInitialState(), true);
    warn(change);
    startWalkShift();
    expect(walk().mill).toBe('rm-101');
  }
});

it('finishes a shift put away half-way through before it had a mill of its own', () => {
  const release = watchWalkShift(true);
  try {
    useWalkShift.setState({
      parked: {
        session: useMaterialFlowStore.getState().sessionId,
        stage: 'sampleMill',
        spawn: false,
      },
    });
    useUIStore.setState({ fpsMode: true });
    render(<MiniMap />);
    act(() => useUIStore.setState({ showMiniMap: true }));
    act(() => screen.getByRole('button', { name: /Resume shift walk/ }).click());
    stand(destinations.hall[0] + 5, destinations.hall[1]);
    expect(walk().mill).toBeUndefined();
    expect(card()).toHaveTextContent('Sample RM101 feed');
    // It is still free to sample another mill, and is sent back to that one.
    expect(walkTheReadings('RM104')).toBe('mill:rm-104');
    expect(walk().stage).toBe('returnBus');
    act(() => useWalkShift.setState({ stage: 'walkHome' }));
    stand(...MEADOW_HOME_START);
    expect(walk().stage).toBe('shiftDone');
  } finally {
    release();
  }
});

it('records nothing for a walk that took no second reading, and refuses a broken record', () => {
  const release = watchWalkShift();
  try {
    const before = campaign().logbook.length;
    const e = {
      tagId: 'RM101.FT001.PV',
      timestamp: 9,
      session: useMaterialFlowStore.getState().sessionId,
    };
    useWalkShift.setState({ stage: 'sampleMill' });
    for (const kind of ['sample', 'investigate', 'handover'] as const)
      useRoomConsole.setState({
        floorSample: { ...e, unit: 't/h', value: 4 },
        shiftEvidence: { ...e, kind },
      });
    expect(walk().stage).toBe('returnBus');
    expect(campaign().logbook).toHaveLength(before);
    expect(closeShift().findings).toBeUndefined();
    expect(describeShiftFindings({}, 'en')).toEqual([]);
    expect(describeShiftFindings({ findings: [null, { tagId: 4 }] }, 'en')).toEqual([]);
  } finally {
    release();
  }
});
