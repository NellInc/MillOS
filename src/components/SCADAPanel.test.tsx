import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Alarm, TagDefinition, TagHistoryPoint, TagValue } from '../scada/types';
import { useRoomConsole, closeWalkSubject } from '../hooks/useWalkLesson';
import { setLocale } from '../i18n';
import { useBreakdownStore } from '../stores/breakdownStore';
import { useGraphicsStore } from '../stores/graphicsStore';
import { useMaterialFlowStore } from '../stores/materialFlowStore';
import { useWalkShift, watchWalkShift } from '../stores/walkShift';
import { useOperationsCampaignStore } from '../stores/operationsCampaignStore';
import { useQCLabStore } from '../stores/qcLabStore';
import { SCADAPanel } from './SCADAPanel';

const testState = vi.hoisted(() => {
  const tags: TagDefinition[] = Array.from({ length: 7 }, (_, index) => ({
    id: `RM101.TT00${index + 1}.PV`,
    name: `Mill temperature ${index + 1}`,
    description: 'Test process temperature',
    dataType: 'FLOAT32',
    accessMode: 'READ',
    engUnit: 'C',
    engLow: 0,
    engHigh: 100,
    machineId: index < 4 ? 'rm-101' : 'silo-0',
    group: 'TEMPERATURE',
  }));
  const values = new Map<string, TagValue>(
    tags.map((tag, index) => [
      tag.id,
      {
        tagId: tag.id,
        value: 40 + index,
        quality: 'GOOD',
        timestamp: Date.now(),
      },
    ])
  );
  return {
    tags,
    values,
    alarms: [] as Alarm[],
    focus: vi.fn(),
    acknowledge: vi.fn(),
    acknowledgeAll: vi.fn(),
    injectFault: vi.fn(),
    clearAllFaults: vi.fn(),
    exportToCSV: vi.fn(),
    exportToJSON: vi.fn(),
    getHistory: vi.fn(async (): Promise<TagHistoryPoint[]> => []),
    getAlarmHistory: vi.fn(async () => []),
    setConnectionConfig: vi.fn(async () => undefined),
    writeSetpoint: vi.fn(async () => true),
  };
});

vi.mock('../scada', () => ({
  useSCADA: () => ({
    isConnected: true,
    linkUp: true,
    mode: 'simulation',
    tagCount: testState.tags.length,
    values: testState.values,
    tags: testState.tags,
    injectFault: testState.injectFault,
    clearAllFaults: testState.clearAllFaults,
    activeFaults: [],
    exportToCSV: testState.exportToCSV,
    exportToJSON: testState.exportToJSON,
    getHistory: testState.getHistory,
    writeSetpoint: testState.writeSetpoint,
  }),
  useSCADAAlarms: () => ({
    alarms: testState.alarms,
    summary: { total: 0, unacknowledged: 0, critical: 0, high: 0 },
    acknowledge: testState.acknowledge,
    acknowledgeAll: testState.acknowledgeAll,
    shelve: vi.fn(),
    suppress: vi.fn(),
    takeOutOfService: vi.fn(),
    suppressed: [],
    unsuppress: vi.fn(),
    hasCritical: false,
  }),
  refreshSharedSCADAStatus: vi.fn(),
  getSCADAService: () => ({
    getConnectionConfig: () => ({ type: 'simulation' }),
    getAlarmHistory: testState.getAlarmHistory,
    setConnectionConfig: testState.setConnectionConfig,
  }),
}));

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: ReactNode }) => (
    <div data-testid="trend-chart">{children}</div>
  ),
  LineChart: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Line: () => null,
  XAxis: () => null,
  YAxis: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
  Legend: () => null,
  Brush: () => null,
}));

describe('SCADAPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useGraphicsStore.getState().setSCADAEnabled(true);
  });

  it('opens the exact machine instruments at a desk without moving the camera', () => {
    render(<SCADAPanel isOpen walkConsole onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Process' }));
    fireEvent.click(screen.getByRole('button', { name: 'rm-101' }));
    expect(screen.getByPlaceholderText('Search tags...')).toHaveValue('rm-101');
    expect(screen.getByRole('button', { name: 'Plot ' + testState.tags[0].id })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Plot ' + testState.tags[4].id })).toBeNull();
    expect(testState.writeSetpoint).not.toHaveBeenCalled();
  });

  it('carries only measured values since sampling from the trend into the alarm draft', async () => {
    const tag = testState.tags[0];
    const room = useRoomConsole.getState();
    const session = useMaterialFlowStore.getState().sessionId;
    const timestamp = Date.now() - 5000;
    const identity = { session, timestamp, tagId: tag.id };
    const select = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    try {
      useRoomConsole.setState({
        open: true,
        floorSample: { ...identity, value: 40, unit: tag.engUnit },
        shiftEvidence: { ...identity, kind: 'sample' },
      });
      testState.alarms.push({
        id: tag.id + '-HI',
        tagId: tag.id,
        tagName: tag.name,
        type: 'HI',
        priority: 'HIGH',
        state: 'UNACK',
        threshold: 41,
        condition: 'HI 41 C',
        value: 42,
        timestamp,
      });
      testState.getHistory.mockResolvedValueOnce([
        { timestamp: timestamp - 1000, quality: 'GOOD', value: 99 },
        { timestamp, quality: 'GOOD', value: 40 },
        { timestamp: timestamp + 1000, quality: 'BAD', value: -300 },
        { timestamp: timestamp + 2000, quality: 'GOOD', value: 42 },
        { timestamp: timestamp + 3000, quality: 'GOOD', value: 41 },
      ]);
      render(<SCADAPanel isOpen walkConsole onClose={vi.fn()} />);
      select('Compare trend');
      await screen.findByText(/Low 40.00 C · High 42.00 C/);
      await waitFor(() =>
        expect(useRoomConsole.getState().shiftEvidence?.kind).toBe('investigate')
      );
      select('Floor sample · ' + tag.id);
      select('Review HI 41 C');
      select('Draft handover for ' + tag.id + ' HI');
      const draft = screen.getByLabelText('Operations log message') as HTMLInputElement;
      expect(draft.value).toContain('Low 40.00 C · High 42.00 C');
      expect(draft.value).toContain(tag.id + ': 40.00 C');
      expect(draft.value).toContain('HI 41 C');
      expect(testState.acknowledge).not.toHaveBeenCalled();
      expect(testState.writeSetpoint).not.toHaveBeenCalled();
    } finally {
      testState.alarms.length = 0;
      useRoomConsole.setState(room, true);
    }
  });

  it('opens the full workspace, traps focus, closes with Escape, and restores focus', async () => {
    render(<SCADAPanel isOpen onClose={vi.fn()} embedded />);

    const openWorkspace = screen.getByRole('button', { name: 'Open full SCADA workspace' });
    openWorkspace.focus();
    fireEvent.click(openWorkspace);

    const dialog = await screen.findByRole('dialog', {
      name: 'Full simulated SCADA workspace',
    });
    const closeButton = within(dialog).getByRole('button', { name: 'Close SCADA panel' });
    await waitFor(() => expect(closeButton).toHaveFocus());

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Full simulated SCADA workspace' })
      ).not.toBeInTheDocument()
    );
    expect(openWorkspace).toHaveFocus();
  });

  it('keeps focus where the operator put it when the docked panel re-renders', async () => {
    // The docked panel hands the workspace a fresh inline onClose on every
    // render (each live tag update). That must not re-run the open-dialog
    // focus effect: it moved focus to Close, so an Enter meant for the
    // setpoint form closed the workspace instead.
    const { rerender } = render(<SCADAPanel isOpen onClose={vi.fn()} embedded />);
    fireEvent.click(screen.getByRole('button', { name: 'Open full SCADA workspace' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Full simulated SCADA workspace',
    });
    const closeButton = within(dialog).getByRole('button', { name: 'Close SCADA panel' });
    await waitFor(() => expect(closeButton).toHaveFocus());

    fireEvent.click(within(dialog).getByRole('tab', { name: 'Tags' }));
    const search = within(dialog).getByPlaceholderText('Search tags...');
    search.focus();
    expect(search).toHaveFocus();

    rerender(<SCADAPanel isOpen onClose={vi.fn()} embedded />);
    expect(search).toHaveFocus();
  });

  it('exposes process, event, simulation, and connection workspaces with scene linking', () => {
    const onFocusMachine = vi.fn();
    render(
      <SCADAPanel
        isOpen
        onClose={vi.fn()}
        selectedMachineId="rm-101"
        onFocusMachine={onFocusMachine}
      />
    );

    expect(screen.getByRole('tab', { name: 'Process' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Events' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Simulation Lab' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Connections' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'rm-101' }));
    expect(onFocusMachine).toHaveBeenCalledWith('rm-101');
    expect(screen.getByRole('heading', { name: 'Live material ledger' })).toBeInTheDocument();
    expect(screen.getByText(/Maintenance stock:/)).toBeInTheDocument();
    expect(screen.getByText('Dispatch quality: hold')).toBeInTheDocument();
  });

  // D-012: the tab's own name says "Simulation"; the banner under it only
  // explained the screen.
  it('opens the Simulation Lab on its fault buttons with no banner above them', () => {
    render(<SCADAPanel isOpen onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Simulation Lab' }));
    expect(screen.getByText('Simulate sensor failure (BAD quality)')).toBeInTheDocument();
    expect(screen.queryByText(/Training simulation only/)).not.toBeInTheDocument();
  });

  it('targets the selected read-only transmitter in the Simulation Lab', () => {
    render(<SCADAPanel isOpen onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Simulation Lab' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Simulation tag' }), {
      target: { value: 'RM101.TT004.PV' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Communication loss/ }));
    expect(testState.injectFault).toHaveBeenCalledWith(
      expect.objectContaining({ tagId: 'RM101.TT004.PV', faultType: 'communication' })
    );
  });

  it('supports roving keyboard focus across the full workspace tabs', async () => {
    render(<SCADAPanel isOpen onClose={vi.fn()} />);
    const processTab = screen.getByRole('tab', { name: 'Process' });
    processTab.focus();

    fireEvent.keyDown(processTab, { key: 'ArrowRight' });
    const tagsTab = screen.getByRole('tab', { name: 'Tags' });
    await waitFor(() => expect(tagsTab).toHaveFocus());
    expect(tagsTab).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(tagsTab, { key: 'End' });
    const connectionsTab = screen.getByRole('tab', { name: 'Connections' });
    await waitFor(() => expect(connectionsTab).toHaveFocus());
    expect(connectionsTab).toHaveAttribute('aria-selected', 'true');
  });

  it('offers an operator setpoint control on a writable tag in the Tags tab', async () => {
    const setpoint: TagDefinition = {
      id: 'RM101.ST001.SP',
      name: 'RM-101 Speed Setpoint',
      description: 'Test speed setpoint',
      dataType: 'FLOAT32',
      accessMode: 'READ_WRITE',
      engUnit: 'RPM',
      engLow: 0,
      engHigh: 2000,
      machineId: 'rm-101',
      group: 'SETPOINT',
    };
    testState.tags.push(setpoint);
    testState.values.set(setpoint.id, {
      tagId: setpoint.id,
      value: 1200,
      quality: 'GOOD',
      timestamp: Date.now(),
    });
    try {
      render(<SCADAPanel isOpen onClose={vi.fn()} />);
      fireEvent.click(screen.getByRole('tab', { name: 'Tags' }));
      fireEvent.click(screen.getByRole('button', { name: /^rm-101/ }));

      // Read-only tags get no control; the writable one does.
      expect(screen.getAllByRole('button', { name: 'Apply' })).toHaveLength(1);
      const input = screen.getByLabelText('New setpoint for RM-101 Speed Setpoint (RPM)');
      fireEvent.change(input, { target: { value: '1500' } });
      fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
      await waitFor(() =>
        expect(testState.writeSetpoint).toHaveBeenCalledWith('RM101.ST001.SP', 1500)
      );
    } finally {
      testState.tags.pop();
      testState.values.delete(setpoint.id);
    }
  });

  it('plots the selected instrument and drafts its reading without writing or discarding a note', async () => {
    const original = useOperationsCampaignStore.getState();
    const tag = testState.tags[0];
    const sample = testState.values.get(tag.id)!;
    try {
      const view = render(<SCADAPanel isOpen onClose={vi.fn()} instrumentTags={[tag.id]} />);
      fireEvent.click(screen.getByRole('button', { name: 'Plot ' + tag.id }));
      await waitFor(() => expect(testState.getHistory).toHaveBeenCalledWith(tag.id, 300000));
      fireEvent.click(screen.getByRole('tab', { name: 'Tags' }));
      const log = 'Draft log entry for ' + tag.id;
      fireEvent.click(screen.getByRole('button', { name: log }));
      const input = screen.getByLabelText('Operations log message') as HTMLInputElement;
      await waitFor(() => expect(input).toHaveFocus());
      expect(input.value).toContain(tag.id + ': 40.0 C');
      expect(useOperationsCampaignStore.getState().logbook).toEqual(original.logbook);
      fireEvent.click(screen.getByRole('tab', { name: 'Tags' }));
      expect(screen.getByRole('button', { name: log })).toBeDisabled();
      fireEvent.click(screen.getByRole('tab', { name: 'Events' }));
      fireEvent.click(screen.getByRole('button', { name: 'Record' }));
      expect(useOperationsCampaignStore.getState().logbook.at(-1)?.message).toContain(
        tag.id + ': 40.0 C'
      );
      testState.values.set(tag.id, { ...sample, quality: 'STALE' });
      fireEvent.click(screen.getByRole('tab', { name: 'Tags' }));
      expect(screen.queryByRole('button', { name: log })).toBeNull();
      expect(testState.writeSetpoint).not.toHaveBeenCalled();
      view.unmount();
    } finally {
      testState.values.set(tag.id, sample);
      useOperationsCampaignStore.setState(original, true);
    }
  });

  it('follows an alarm through its instrument and trend, then drafts a handover without committing it', async () => {
    const tag = testState.tags[1];
    const original = useOperationsCampaignStore.getState().logbook;
    const sample = testState.values.get(tag.id)!;
    testState.alarms.push({
      id: tag.id + '-HI',
      tagId: tag.id,
      tagName: tag.name,
      type: 'HI',
      priority: 'HIGH',
      state: 'UNACK',
      threshold: 39,
      condition: 'HI 39 C',
      value: 40,
      timestamp: 1000,
    });
    try {
      render(<SCADAPanel isOpen onClose={vi.fn()} instrumentTags={[testState.tags[0].id]} />);
      const button = (name: string | RegExp) => screen.getByRole('button', { name });
      const alarms = () => fireEvent.click(screen.getByRole('tab', { name: 'Alarms' }));
      alarms();
      fireEvent.click(button('Inspect tag ' + tag.id));
      expect(screen.getByPlaceholderText('Search tags...')).toHaveValue(tag.id);
      fireEvent.click(button('Plot ' + tag.id));
      await waitFor(() => expect(testState.getHistory).toHaveBeenCalledWith(tag.id, 300000));
      fireEvent.click(button(/HI 39 C.*Unacknowledged/));
      await waitFor(() =>
        expect(document.getElementById('scada-alarm-' + tag.id + '-HI')).toHaveFocus()
      );
      fireEvent.click(button('Acknowledge ' + tag.name + ' alarm'));
      expect(testState.acknowledge).toHaveBeenCalledWith(tag.id + '-HI', expect.any(String), '');
      const draft = 'Draft handover for ' + tag.id + ' HI';
      fireEvent.click(button(draft));
      const input = screen.getByLabelText('Operations log message') as HTMLInputElement;
      expect(input.value).toContain(tag.id + ' · HI 39 C');
      expect(input.value).toContain('41.0 C');
      fireEvent.change(input, { target: { value: 'Preserve draft' } });
      alarms();
      expect(button(draft)).toBeDisabled();
      fireEvent.click(screen.getByRole('tab', { name: 'Events' }));
      fireEvent.change(screen.getByLabelText('Operations log message'), { target: { value: '' } });
      testState.values.set(tag.id, { ...sample, quality: 'STALE' });
      alarms();
      fireEvent.click(button(draft));
      const held = screen.getByLabelText('Operations log message') as HTMLInputElement;
      expect(held.value).toContain('STALE');
      expect(held.value).not.toContain('41.0 C');
      expect(useOperationsCampaignStore.getState().logbook).toEqual(original);
      expect(testState.writeSetpoint).not.toHaveBeenCalled();
    } finally {
      testState.alarms.length = 0;
      testState.values.set(tag.id, sample);
    }
  });

  it('carries a floor sample to the desk, rejects held readings, and compares newer data in the desk language', () => {
    const tag = testState.tags[0];
    const original = testState.values.get(tag.id)!;
    const now = Date.now();
    const instrument = (
      <SCADAPanel isOpen walkConsole onClose={vi.fn()} instrumentTags={[tag.id]} />
    );
    const desk = <SCADAPanel isOpen walkConsole onClose={vi.fn()} />;
    const take = () => screen.getByRole('button', { name: 'Sample ' + tag.id });
    try {
      testState.values.set(tag.id, { ...original, timestamp: now - 10000 });
      const view = render(instrument);
      expect(take()).toBeDisabled();
      testState.values.set(tag.id, { ...original, timestamp: now - 1000 });
      view.rerender(<SCADAPanel isOpen walkConsole onClose={vi.fn()} instrumentTags={[tag.id]} />);
      fireEvent.click(take());
      expect(screen.getByRole('region', { name: 'Floor sample' })).toHaveTextContent(
        'Waiting for a newer reading'
      );
      view.unmount();
      closeWalkSubject('controlRoom');
      setLocale('pt-BR');
      testState.values.set(tag.id, { ...original, value: 999, timestamp: now, quality: 'BAD' });
      const room = render(desk);
      const report = () => screen.getByRole('region', { name: 'Amostra de campo' });
      expect(report()).toHaveTextContent('BAD');
      expect(report()).not.toHaveTextContent('999');
      testState.values.set(tag.id, { ...original, value: 998, timestamp: now, quality: 'STALE' });
      room.rerender(<SCADAPanel isOpen walkConsole onClose={vi.fn()} />);
      expect(report()).toHaveTextContent('STALE');
      expect(report()).not.toHaveTextContent('998');
      testState.values.set(tag.id, { ...original, value: 43.5, timestamp: Date.now() });
      room.rerender(<SCADAPanel isOpen walkConsole onClose={vi.fn()} />);
      expect(report()).toHaveTextContent('Variação: 3,50 C');
      fireEvent.click(within(report()).getByRole('button', { name: 'Preparar passagem de turno' }));
      const draft = screen.getByLabelText('Mensagem do diário de operações') as HTMLInputElement;
      expect(draft.value).toContain(tag.id + ': 40,00 C');
      expect(draft.value).toContain('43,50 C');
      expect(testState.writeSetpoint).not.toHaveBeenCalled();
      room.unmount();
    } finally {
      setLocale('en');
      useRoomConsole.setState({ floorSample: undefined });
      testState.values.set(tag.id, original);
    }
  });

  it('credits a mill sample, a good desk trend and the recorded handover only, in sequence', async () => {
    const tag = testState.tags[0];
    const original = testState.values.get(tag.id)!;
    const campaign = useOperationsCampaignStore.getState();
    const room = useRoomConsole.getState();
    const sampleTime = Date.now() - 1000;
    const instrumentTags = [tag.id];
    const evidence = () => useRoomConsole.getState().shiftEvidence;
    const select = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    try {
      useRoomConsole.setState({ open: true, instrumentOrigin: 'mill', tagIds: instrumentTags });
      testState.values.set(tag.id, { ...original, timestamp: sampleTime });
      const view = render(
        <SCADAPanel isOpen walkConsole onClose={vi.fn()} instrumentTags={instrumentTags} />
      );
      select('Sample ' + tag.id);
      expect(evidence()).toEqual({
        kind: 'sample',
        session: useMaterialFlowStore.getState().sessionId,
        tagId: tag.id,
        timestamp: sampleTime,
      });
      view.unmount();
      closeWalkSubject('controlRoom');
      useRoomConsole.setState({ open: true });
      const desk = render(<SCADAPanel isOpen walkConsole onClose={vi.fn()} />);
      const first = { timestamp: sampleTime, value: 40, quality: 'GOOD' as const };
      testState.getHistory.mockResolvedValueOnce([
        first,
        { timestamp: sampleTime + 200, value: 42, quality: 'BAD' },
      ]);
      select('Compare trend');
      await screen.findByTestId('trend-chart');
      expect(evidence()?.kind).toBe('sample');
      testState.getHistory.mockResolvedValueOnce([
        first,
        { timestamp: sampleTime + 200, value: 42, quality: 'GOOD' },
      ]);
      select('Refresh');
      await waitFor(() => expect(evidence()?.kind).toBe('investigate'));
      select('Floor sample · ' + tag.id);
      select('Draft handover');
      expect(evidence()?.kind).toBe('investigate');
      expect(useOperationsCampaignStore.getState().logbook).toEqual(campaign.logbook);
      const input = screen.getByLabelText('Operations log message') as HTMLInputElement;
      fireEvent.change(input, { target: { value: input.value + ' Check next shift.' } });
      select('Record');
      expect(useOperationsCampaignStore.getState().logbook.at(-1)).toMatchObject({
        actor: 'operator',
        relatedId: tag.id,
        message: expect.stringContaining('Check next shift.'),
      });
      expect(evidence()).toMatchObject({ kind: 'handover', tagId: tag.id, timestamp: sampleTime });
      expect(testState.writeSetpoint).not.toHaveBeenCalled();
      desk.unmount();
    } finally {
      useRoomConsole.setState(room, true);
      testState.values.set(tag.id, original);
      useOperationsCampaignStore.setState(campaign, true);
    }
  });

  it('never credits a cancelled commitment as dispatched', () => {
    const snapshot = useOperationsCampaignStore.getState();
    const order = snapshot.orders[0];
    try {
      useOperationsCampaignStore.setState({
        orders: [{ ...order, status: 'cancelled', shippedKg: 0 }],
        activeOrderId: order.id,
      });
      const view = render(<SCADAPanel isOpen walkConsole onClose={vi.fn()} />);
      fireEvent.click(screen.getByRole('tab', { name: 'Process' }));
      expect(screen.getByText('No open order')).toBeInTheDocument();
      expect(screen.queryByText('All commitments complete')).toBeNull();
      expect(screen.queryByText('100% dispatched')).toBeNull();
      view.unmount();
    } finally {
      useOperationsCampaignStore.setState(snapshot, true);
    }
  });

  it('compares only synchronous good feed samples and saves the two scans with the bearing check', () => {
    // A reading goes stale after five seconds, however slow the machine under test.
    vi.useFakeTimers({ toFake: ['Date'] });
    const tag = testState.tags[0];
    const original = testState.values.get(tag.id)!;
    const campaign = useOperationsCampaignStore.getState();
    const order = campaign.orders[0];
    const room = useRoomConsole.getState();
    const sample = {
      tagId: tag.id,
      session: useMaterialFlowStore.getState().sessionId,
      timestamp: Date.now() - 3000,
    };
    const feed = { ...tag, id: 'RM101.FT001.PV', engUnit: 't/h', group: 'FLOW' as const };
    const release = watchWalkShift();
    const select = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    const panel = () => <SCADAPanel isOpen walkConsole onClose={vi.fn()} />;
    testState.tags.push(feed);
    try {
      useWalkShift.setState({
        stage: 'sampleMill',
        brief: { ...order, minute: campaign.elapsedMinutes },
      });
      useRoomConsole.setState({
        open: true,
        instrumentOrigin: 'room',
        tagIds: undefined,
        floorSample: { ...sample, value: 40, unit: tag.engUnit },
        shiftEvidence: { ...sample, kind: 'sample' },
      });
      const current = { ...original, timestamp: sample.timestamp + 1000, value: 41 };
      const flow = { ...current, tagId: feed.id, value: 3.25 };
      testState.values.set(tag.id, current);
      testState.values.set(feed.id, { ...flow, timestamp: flow.timestamp - 1 });
      const view = render(panel());
      select('Compare readings');
      expect(screen.queryByText(/Grain feed · RM101/)).toBeNull();
      testState.values.set(feed.id, { ...flow, quality: 'UNCERTAIN' });
      view.rerender(panel());
      expect(screen.queryByText(/Grain feed · RM101/)).toBeNull();
      testState.values.set(feed.id, flow);
      view.rerender(panel());
      expect(screen.getByText(/Grain feed · RM101.FT001.PV · 3.25 t\/h/)).toBeInTheDocument();
      select('Watch from the desk');
      const timestamp = Date.now();
      testState.values.set(tag.id, { ...current, timestamp, value: 42 });
      testState.values.set(feed.id, { ...flow, timestamp, value: 0 });
      view.rerender(panel());
      select('Record second reading');
      select('Draft handover');
      select('Record');
      const saved = useOperationsCampaignStore.getState().logbook.at(-1)!;
      expect(saved.message).toContain('Grain feed (RM101.FT001.PV): 3.25 t/h → 0.00 t/h');
      expect(saved.message).toContain('0 kg shipped on watch');
      expect(saved.relatedId).toBe(tag.id);
      expect(testState.writeSetpoint).not.toHaveBeenCalled();
      view.unmount();
    } finally {
      vi.useRealTimers();
      release();
      testState.tags.pop();
      testState.values.delete(feed.id);
      testState.values.set(tag.id, original);
      useRoomConsole.setState(room, true);
      useOperationsCampaignStore.setState(campaign, true);
    }
  });

  it.each(['desk', 'mill'] as const)(
    'verifies a fresh reading at the chosen %s before the shift log',
    (site) => {
      // A reading goes stale after five seconds, however slow the machine under test.
      vi.useFakeTimers({ toFake: ['Date'] });
      const tag = testState.tags[0];
      const original = testState.values.get(tag.id)!;
      const campaign = useOperationsCampaignStore.getState();
      const room = useRoomConsole.getState();
      const sample = {
        tagId: tag.id,
        session: useMaterialFlowStore.getState().sessionId,
        timestamp: Date.now() - 3000,
      };
      const release = watchWalkShift();
      const button = (name: string) => screen.getByRole('button', { name });
      const desk = () => render(<SCADAPanel isOpen walkConsole onClose={vi.fn()} />);
      try {
        useWalkShift.setState({ stage: 'sampleMill' });
        useRoomConsole.setState({
          open: true,
          instrumentOrigin: 'room',
          tagIds: undefined,
          floorSample: { ...sample, value: 40, unit: tag.engUnit },
          shiftEvidence: { ...sample, kind: 'sample' },
        });
        const current = { ...original, timestamp: sample.timestamp + 1000, value: 41 };
        testState.values.set(tag.id, current);
        let view = desk();
        fireEvent.click(button('Compare readings'));
        expect(button('Draft handover')).toBeDisabled();
        fireEvent.click(button(site === 'mill' ? 'Go back to the mill' : 'Watch from the desk'));
        expect(useWalkShift.getState().stage).toBe(site === 'mill' ? 'followMill' : 'followDesk');
        if (site === 'mill') {
          expect(screen.queryByText('Record second reading')).toBeNull();
          view.unmount();
          useRoomConsole.setState({ instrumentOrigin: 'mill', tagIds: [tag.id] });
        }
        const screenProps = {
          isOpen: true,
          walkConsole: true,
          onClose: vi.fn(),
          instrumentTags: useRoomConsole.getState().tagIds,
        };
        if (site === 'mill') view = render(<SCADAPanel {...screenProps} />);
        expect(button('Record second reading')).toBeDisabled();
        const after = { ...current, timestamp: Date.now(), value: 39 };
        testState.values.set(tag.id, { ...after, quality: 'BAD' });
        view.rerender(<SCADAPanel {...screenProps} />);
        expect(button('Record second reading')).toBeDisabled();
        testState.values.set(tag.id, after);
        view.rerender(<SCADAPanel {...screenProps} />);
        fireEvent.click(button('Record second reading'));
        if (site === 'mill') {
          expect(button('Draft handover')).toBeDisabled();
          view.unmount();
          useRoomConsole.setState({ instrumentOrigin: 'room', tagIds: undefined });
          view = desk();
        }
        fireEvent.click(button('Draft handover'));
        fireEvent.click(button('Record'));
        const saved = useOperationsCampaignStore.getState().logbook.at(-1)!;
        expect(saved.relatedId).toBe(tag.id);
        expect(saved.message).toContain(
          site === 'mill' ? 'Mill screen: fell' : 'Control desk: fell'
        );
        expect(saved.message).toMatch(/41\.00 C.*39\.00 C/);
        expect(useWalkShift.getState().stage).toBe('returnBus');
        expect(testState.writeSetpoint).not.toHaveBeenCalled();
        view.unmount();
      } finally {
        vi.useRealTimers();
        release();
        useRoomConsole.setState(room, true);
        testState.values.set(tag.id, original);
        useOperationsCampaignStore.setState(campaign, true);
      }
    }
  );

  // Only RM101 had a pair, its advice and a way back; the other mills had none.
  it('reads RM103’s feed beside its motor current and sends the follow-up back to RM103', () => {
    // A reading goes stale after five seconds, however slow the machine under test.
    vi.useFakeTimers({ toFake: ['Date'] });
    const base = testState.tags[0];
    const campaign = useOperationsCampaignStore.getState();
    const room = useRoomConsole.getState();
    const mill = { ...base, machineId: 'rm-103', group: 'FLOW' as const };
    const feed = { ...mill, id: 'RM103.FT001.PV', engUnit: 't/h' };
    const motor = { ...mill, id: 'RM103.IT001.PV', engUnit: 'A' };
    const sample = {
      tagId: feed.id,
      session: useMaterialFlowStore.getState().sessionId,
      timestamp: Date.now() - 3000,
    };
    const read = (tagId: string, timestamp: number, value: number) =>
      testState.values.set(tagId, { tagId, timestamp, value, quality: 'GOOD' });
    const release = watchWalkShift();
    const select = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    testState.tags.push(feed, motor);
    try {
      useWalkShift.setState({ stage: 'sampleMill', mill: 'rm-103' });
      useRoomConsole.setState({
        open: true,
        instrumentOrigin: 'room',
        tagIds: undefined,
        floorSample: { ...sample, value: 4, unit: 't/h' },
        shiftEvidence: { ...sample, kind: 'sample' },
      });
      read(feed.id, sample.timestamp + 1000, 4);
      read(motor.id, sample.timestamp + 1000, 10);
      const desk = render(<SCADAPanel isOpen walkConsole onClose={vi.fn()} />);
      select('Compare readings');
      expect(screen.getByText(/Motor.* · RM103.IT001.PV · 10.00 A/)).toBeInTheDocument();
      select('Go back to the mill');
      expect(useWalkShift.getState().stage).toBe('followMill');
      expect(screen.getByText('Take the lift down to the RM103 screen.')).toBeInTheDocument();
      setLocale('pt-BR');
      desk.rerender(<SCADAPanel isOpen walkConsole onClose={vi.fn()} />);
      expect(screen.getByText('Desça de elevador até a tela do RM103.')).toBeInTheDocument();
      setLocale('en');
      desk.unmount();

      useRoomConsole.setState({ instrumentOrigin: 'mill', tagIds: [feed.id, motor.id] });
      const timestamp = Date.now();
      read(feed.id, timestamp, 3);
      read(motor.id, timestamp, 12);
      const floor = render(
        <SCADAPanel
          isOpen
          walkConsole
          onClose={vi.fn()}
          instrumentTags={useRoomConsole.getState().tagIds}
        />
      );
      select('Record second reading');
      expect(useWalkShift.getState().check?.after?.companion).toEqual({
        tagId: motor.id,
        value: 12,
        unit: 'A',
      });
      expect(screen.getByText(/Less grain, more current/)).toBeInTheDocument();
      floor.unmount();
    } finally {
      vi.useRealTimers();
      setLocale('en');
      release();
      testState.tags.splice(-2);
      testState.values.delete(feed.id);
      testState.values.delete(motor.id);
      useRoomConsole.setState(room, true);
      useOperationsCampaignStore.setState(campaign, true);
    }
  });

  it('caps trend selection at six tags', () => {
    render(<SCADAPanel isOpen onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Trends' }));
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));

    const tagOptions = screen.getAllByTestId('scada-trend-tag-option');
    tagOptions.slice(0, 6).forEach((option) => fireEvent.click(option));

    expect(screen.getByText('6/6 tags selected')).toBeInTheDocument();
    expect(tagOptions[6]).toHaveAccessibleName(/Mill temperature 7/);
    expect(tagOptions[6]).toBeDisabled();
  });

  it('provides a keyboard-readable trend table and scoped CSV export', async () => {
    testState.getHistory.mockResolvedValueOnce([
      { timestamp: 1_000, value: 42, quality: 'GOOD' },
      { timestamp: 2_000, value: 99, quality: 'BAD' },
    ]);
    render(<SCADAPanel isOpen onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Trends' }));
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    fireEvent.click(screen.getAllByTestId('scada-trend-tag-option')[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));

    await waitFor(() => expect(testState.getHistory).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'table' }));
    expect(
      screen.getByRole('table', {
        name: /SCADA trend samples/,
      })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'CSV' }));
    expect(testState.exportToCSV).toHaveBeenCalledWith(['RM101.TT001.PV'], 5 * 60 * 1000);
  });

  it('renders plant-state values and an English-raised incident in Portuguese', () => {
    const campaign = useOperationsCampaignStore.getState();
    const flow = useMaterialFlowStore.getState();
    const breakdowns = useBreakdownStore.getState();
    const qc = useQCLabStore.getState();
    try {
      setLocale('en');
      campaign.resetCampaign();
      useOperationsCampaignStore.getState().triggerIncident('power_sag');
      setLocale('pt-BR');
      // The QC record goes in first: a QC change re-derives the campaign's
      // stage from the live plant (operationsCampaignStore), which would
      // replace the quality_hold set below.
      useQCLabStore.setState((state) => ({
        qcLab: {
          ...state.qcLab,
          dispositionHistory: [
            { id: 'qd-0003', action: 'hold', referenceId: 'batch-0042' } as never,
          ],
        },
      }));
      useOperationsCampaignStore.setState((state) => ({
        execution: {
          ...state.execution,
          stage: 'quality_hold',
          sourceMaterial: 'wheat_grain',
          finishedMaterial: 'flour',
          dispatchLoad: { ...state.execution.dispatchLoad, status: 'departed', blockReason: null },
        },
      }));
      useMaterialFlowStore.setState({
        productionBatches: [
          {
            ...(flow.productionBatches[0] ?? {}),
            id: 'batch-0042',
            disposition: 'released',
            availableKg: 1234.5,
          } as never,
        ],
      });
      useBreakdownStore.setState({
        workOrders: [{ id: 'wo-0007', phase: 'awaiting_parts' } as never],
      });

      const { container } = render(<SCADAPanel isOpen onClose={vi.fn()} />);
      const text = container.textContent ?? '';

      expect(screen.getByText('Retenção de qualidade')).toBeInTheDocument();
      expect(screen.getByText('Grão de trigo')).toBeInTheDocument();
      expect(screen.getByText('para farinha')).toBeInTheDocument();
      expect(screen.getByText('Saiu')).toBeInTheDocument();
      expect(screen.getByText('Aguardando peças, manutenção autônoma')).toBeInTheDocument();
      expect(screen.getByText(/^Liberado, 1\.234,5 kg$/)).toBeInTheDocument();
      expect(screen.getByText('Retenção, batch-0042')).toBeInTheDocument();
      expect(screen.getByText('Queda de tensão no moinho')).toBeInTheDocument();
      expect(text).not.toMatch(
        /quality hold|wheat grain|\bflour\b|departed|released|awaiting parts|Site power sag/i
      );
      // Portuguese never title-cases: the Overview carries no CSS capitalize.
      expect(container.querySelector('.capitalize')).toBeNull();
    } finally {
      setLocale('en');
      campaign.resetCampaign();
      useMaterialFlowStore.setState({ productionBatches: flow.productionBatches });
      useBreakdownStore.setState({ workOrders: breakdowns.workOrders });
      useQCLabStore.setState({ qcLab: qc.qcLab });
    }
  });
});
