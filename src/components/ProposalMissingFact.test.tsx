import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { DEFAULT_CHARTER } from '../chronicle/charter';
import { useRoomConsole } from '../hooks/useWalkLesson';
import { setLocale } from '../i18n';
import { OPERATION_TAG_IDS } from '../scada/tagDatabase';
import { STANDARD_GAME_SPEED } from '../simulation/pace';
import { partnersMark, PROPOSAL_KIND_IDS } from '../simulation/partnerProposals';
import { roadPace, roadStretch, type RoadPace } from '../simulation/unsettled';
import { cardRoad } from '../simulation/unsettledProposal';
import { useBreakdownStore } from '../stores/breakdownStore';
import { useChronicleStore } from '../stores/chronicleStore';
import { useGameSimulationStore } from '../stores/gameSimulationStore';
import { useMaterialFlowStore } from '../stores/materialFlowStore';
import { useOperationsCampaignStore } from '../stores/operationsCampaignStore';
import { usePartnerProposalStore } from '../stores/partnerProposalStore';
import { getWearConfig, useProductionStore } from '../stores/productionStore';
import { useTruckScheduleStore } from '../stores/truckScheduleStore';
import { resetUnifiedTickState, unifiedGameTick } from '../systems/UnifiedGameTick';
import { expectAccessible } from '../test/axe';
import { MachineType, type MachineData } from '../types';
import { FoundAtMachine, WearReading } from './FoundAtMachine';
import { PartnerProposalCards } from './PartnerProposalCards';
import { MachineInspector } from './ui-new/sidebar/MachineInspector';

const tick = () =>
  unifiedGameTick({
    deltaSeconds: 0.5,
    gameTime: useGameSimulationStore.getState().gameTime,
    gameSpeed: STANDARD_GAME_SPEED,
    elapsedTime: 0,
    tickCount: 0,
  });
const minute = () => useOperationsCampaignStore.getState().elapsedMinutes;
const early = () =>
  usePartnerProposalStore
    .getState()
    .proposals.find((card) => card.kind === 'commitment' && card.status === 'open')!;
const stretchNow = () => {
  const { gameDay, gameTime } = useGameSimulationStore.getState();
  return roadStretch(gameDay * 1440 + gameTime * 60);
};
function signFor(now: RoadPace, next: RoadPace, mill: 'settled' | 'unsettled' = 'unsettled') {
  let seed = 1;
  while (roadPace(seed, stretchNow()) !== now || roadPace(seed, stretchNow() + 1) !== next) seed++;
  useChronicleStore.getState().sign({ ...DEFAULT_CHARTER, mode: 'sandbox', mill }, seed);
}
/** The early-programme card, raised by the real tick with one programme open. */
function raiseEarly() {
  useOperationsCampaignStore.setState((state) => ({
    orders: state.orders.map((order) => ({
      ...order,
      status: 'fulfilled' as const,
      shippedKg: order.requiredKg,
      completedAtMinute: 1,
    })),
    activeOrderId: null,
  }));
  useOperationsCampaignStore.getState().acceptNextProgramme('operator');
  tick();
}
const worn = (wear: number): MachineData =>
  ({
    id: 'rm-101',
    name: 'R.M. 101',
    type: MachineType.ROLLER_MILL,
    position: [0, 0, 0],
    size: [1, 1, 1],
    rotation: 0,
    status: 'running',
    metrics: { rpm: 1, temperature: 40, vibration: 1, load: 80, wear, efficiency: 90 },
    lastMaintenance: '',
    nextMaintenance: '',
  }) as unknown as MachineData;

beforeEach(() => {
  setLocale('en');
  resetUnifiedTickState();
  useMaterialFlowStore.getState().resetMaterialFlow();
  useOperationsCampaignStore.getState().resetCampaign();
  useTruckScheduleStore.getState().resetTruckSchedule();
  useBreakdownStore.getState().resetBreakdownStore();
  useGameSimulationStore.getState().resetGameState();
  useGameSimulationStore.getState().setGameSpeed(STANDARD_GAME_SPEED);
  useProductionStore.setState({ ...useProductionStore.getInitialState(), machines: [] });
  useChronicleStore.setState(useChronicleStore.getInitialState(), true);
  usePartnerProposalStore.getState().reset();
  for (const kind of PROPOSAL_KIND_IDS)
    usePartnerProposalStore.getState().setDelegation(kind, 'ask');
  tick();
});
afterEach(() => {
  cleanup();
  setLocale('en');
  useRoomConsole.setState({ open: false, instrumentOrigin: undefined, shiftEvidence: undefined });
});

describe('the fact a card lacks', () => {
  it('is nowhere on a settled mill’s card', () => {
    signFor('slow', 'slow', 'settled');
    raiseEarly();
    render(<PartnerProposalCards show="cards" />);
    expect(screen.getByTestId(`partner-proposal-${early().id}`)).toBeInTheDocument();
    expect(screen.queryByTestId('proposal-missing-fact')).toBeNull();
    expect(screen.queryByTestId('road-range')).toBeNull();
  });

  it('is named, with a range on each answer, until the haulier rings back', async () => {
    signFor('slow', 'slow');
    raiseEarly();
    render(<PartnerProposalCards show="cards" />);
    const card = screen.getByTestId(`partner-proposal-${early().id}`);
    expect(card).toHaveTextContent('Not known: how the road is running.');
    expect(within(card).getAllByTestId('road-range')[0]).toHaveTextContent(/could be .* to /);
    await expectAccessible(card);

    const ring = within(card).getByRole('button', { name: 'Ring the haulier' });
    expect(ring).toHaveClass('min-h-11');
    ring.focus();
    fireEvent.click(ring);
    // The button is gone; focus is on the line that took its place, never on the body.
    expect(within(card).queryByRole('button', { name: 'Ring the haulier' })).toBeNull();
    expect(document.activeElement).toHaveTextContent('The haulier rings back in 6 min');
    const rung = minute();
    act(() => {
      while (cardRoad(early())?.pace === null && minute() < rung + 30) tick();
    });
    expect(card).toHaveTextContent('The road is slow, before and after');
    expect(card).not.toHaveTextContent('Not known');
    expect(screen.queryByTestId('road-range')).toBeNull();
    expect(within(card).queryByText(/rings back/)).toBeNull();
    const was = cardRoad(early())?.was;
    if (was) expect(card).toHaveTextContent('The partner had marked');
    else expect(card).not.toHaveTextContent('The partner had marked');
  });

  it('says so when the partner changes its mark, in Portuguese too', () => {
    signFor('slow', 'slow');
    raiseEarly();
    const card = early();
    const marked = partnersMark(card)!;
    const other = card.options.find(({ id }) => id !== marked)!.id;
    const facts = card.facts as { dock: { road: object } };
    usePartnerProposalStore.getState().setProposals([
      {
        ...card,
        defaultOptionId: other,
        facts: {
          ...card.facts,
          dock: { ...facts.dock, road: { ...facts.dock.road, pace: 'slow', was: marked } },
        } as typeof card.facts,
      },
    ]);
    setLocale('pt-BR');
    render(<PartnerProposalCards show="cards" />);
    expect(screen.getByTestId('proposal-missing-fact')).toHaveTextContent(
      /A estrada está lenta até \d\d:00\. .*O parceiro tinha marcado “.+”\. Agora marca “.+”\./
    );
  });
});

describe('finding out on foot and at the unit’s panel', () => {
  const { warningThreshold } = getWearConfig(MachineType.ROLLER_MILL);
  const tags = [
    { id: 'RM101.TT001.PV', machineId: 'rm-101' },
    { id: 'RM102.TT001.PV', machineId: 'rm-102' },
  ];

  it('reads a worn unit at its own screen, and keeps the finding', () => {
    signFor('ordinary', 'ordinary');
    useProductionStore.setState({ machines: [worn(warningThreshold + 1)] });
    render(<FoundAtMachine tagIds={['RM101.TT001.PV']} tags={tags} />);
    fireEvent.click(screen.getByRole('button', { name: 'Read the wear' }));
    expect(document.activeElement).toHaveTextContent(
      /^Read at the machine: fails between \d+% and \d+% wear\.$/
    );
    expect(useChronicleStore.getState().chronicle.unsettled?.read).toEqual({ 'rm-101': 'first' });
  });

  it('takes a sample the walk makes at a mill’s own screen as a reading', () => {
    signFor('ordinary', 'ordinary');
    useProductionStore.setState({ machines: [worn(warningThreshold + 1)] });
    render(<FoundAtMachine tagIds={['RM101.TT001.PV']} tags={tags} />);
    const evidence = { kind: 'sample' as const, session: 's', timestamp: 1 };
    const sample = (tagId: string) =>
      act(() =>
        useRoomConsole.setState({
          open: true,
          instrumentOrigin: 'mill',
          shiftEvidence: { ...evidence, tagId },
        })
      );
    sample('RM102.TT001.PV');
    expect(screen.getByRole('button', { name: 'Read the wear' })).toBeInTheDocument();
    sample('RM101.TT001.PV');
    expect(screen.queryByRole('button', { name: 'Read the wear' })).toBeNull();
    expect(useChronicleStore.getState().chronicle.unsettled?.read).toHaveProperty('rm-101');
  });

  it('offers it on the unit’s panel, with the range its limit has become', () => {
    const machine = worn(warningThreshold + 1);
    useProductionStore.setState({ machines: [machine] });
    const settled = render(<MachineInspector machine={machine} />);
    expect(settled.container).toHaveTextContent(/breakdown at \d+%\./);
    expect(screen.queryByRole('button', { name: 'Read the wear' })).toBeNull();
    settled.unmount();
    signFor('ordinary', 'ordinary');
    const { container } = render(<MachineInspector machine={machine} />);
    expect(container).toHaveTextContent(/breakdown at \d+–\d+%\./);
    fireEvent.click(screen.getByRole('button', { name: 'Read the wear' }));
    expect(container).toHaveTextContent('Read at the machine');
  });

  it('asks at the dispatch desk how the road is running, and not from the control room', () => {
    signFor('slow', 'quick');
    const desk = <FoundAtMachine tagIds={[OPERATION_TAG_IDS.lastShipping]} tags={[]} />;
    useRoomConsole.setState({ instrumentOrigin: 'room' });
    const room = render(desk);
    expect(room.container).toBeEmptyDOMElement();
    room.unmount();
    useRoomConsole.setState({ instrumentOrigin: 'other' });
    render(desk);
    fireEvent.click(screen.getByRole('button', { name: 'Ask how the road is running' }));
    expect(document.activeElement).toHaveTextContent(
      /^The road is slow until \d\d:00, then quick\.$/
    );
  });

  it('is not there in a settled mill, for a fresh unit, or on a screen of several', () => {
    useProductionStore.setState({ machines: [worn(warningThreshold + 1)] });
    const { container, rerender } = render(<WearReading machineId="rm-101" />);
    expect(container).toBeEmptyDOMElement();
    rerender(<FoundAtMachine tagIds={[OPERATION_TAG_IDS.lastShipping]} tags={[]} />);
    expect(container).toBeEmptyDOMElement();
    act(() => signFor('slow', 'slow'));
    rerender(<FoundAtMachine tagIds={tags.map(({ id }) => id)} tags={tags} />);
    expect(container).toBeEmptyDOMElement();
    act(() => useProductionStore.setState({ machines: [worn(warningThreshold - 5)] }));
    rerender(<WearReading machineId="rm-101" />);
    expect(container).toBeEmptyDOMElement();
  });
});
