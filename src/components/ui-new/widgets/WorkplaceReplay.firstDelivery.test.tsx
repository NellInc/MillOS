import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkplaceLab } from './WorkplaceLab';
import { useWorkplaceStore } from '../../../stores/workplaceStore';
import { useWorkplaceReplayStore } from '../../../stores/workplaceReplayStore';
import { useOperationsCampaignStore } from '../../../stores/operationsCampaignStore';
import { useMaterialFlowStore } from '../../../stores/materialFlowStore';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { useSafetyStore } from '../../../stores/safetyStore';
import { createWorkplace } from '../../../simulation/bilateralWorkplace';
import {
  REQUIRED_REPLAY_PARTICIPANTS,
  endReplayClock,
  registerReplayParticipant,
} from '../../../simulation/workplaceReplayRuntime';
import { fulfilFirstDelivery } from '../../../test/firstDelivery';
import { setLocale } from '../../../i18n';

vi.mock('../../../agent/client/executeOperatorCommand', () => ({
  executeOperatorCommand: vi.fn(),
}));

let unregister: Array<() => void> = [];
beforeEach(() => {
  setLocale('en');
  endReplayClock();
  useWorkplaceReplayStore.setState(useWorkplaceReplayStore.getInitialState());
  useSafetyStore.setState(useSafetyStore.getInitialState());
  useMaterialFlowStore.setState(useMaterialFlowStore.getInitialState(), true);
  useOperationsCampaignStore.setState(useOperationsCampaignStore.getInitialState(), true);
  useOperationsCampaignStore.getState().initializeCampaign();
  useGameSimulationStore.setState(useGameSimulationStore.getInitialState(), true);
  useWorkplaceStore.setState({
    workplace: createWorkplace('game', 17),
    participationMode: 'solo',
    turn: null,
  });
  const actor = { at: 1 };
  unregister = REQUIRED_REPLAY_PARTICIPANTS.map((id) =>
    registerReplayParticipant(id, {
      capture: () => ({ ...actor }),
      restore: (saved) => Object.assign(actor, saved),
    })
  );
});
afterEach(() => {
  cleanup();
  unregister.forEach((fn) => fn());
  unregister = [];
  endReplayClock();
  useWorkplaceReplayStore.setState(useWorkplaceReplayStore.getInitialState());
  setLocale('en');
});

// A run starts a season, and none starts before the first delivery (D4). The
// run was tried all the same, so the plant was rewound and put back, and the
// player read "Restoration failed" of a mill nothing was wrong with.
// Working if a replay asked for too early names the delivery and changes nothing.
describe('the guided plant replay and the first delivery', () => {
  it.each([
    ['en', 'Experiment', 'Start guided plant replay', 'A replay starts after the first delivery.'],
    [
      'pt-BR',
      'Experimento',
      'Iniciar a reprodução guiada do moinho',
      'A reprodução começa depois da primeira entrega.',
    ],
  ] as const)('names the delivery it waits for (%s)', (locale, tab, start, reason) => {
    setLocale(locale);
    useGameSimulationStore.getState().setGameSpeed(60);
    const orders = structuredClone(useOperationsCampaignStore.getState().orders);
    const { workplace } = useWorkplaceStore.getState();
    render(<WorkplaceLab />);
    fireEvent.click(screen.getByRole('button', { name: tab }));
    fireEvent.click(screen.getByRole('button', { name: start }));

    expect(screen.getByText(reason)).toBeTruthy();
    const replay = useWorkplaceReplayStore.getState();
    expect(replay).toMatchObject({ checkpoint: null, activeRunId: null, guided: false });
    expect(useWorkplaceStore.getState().workplace).toBe(workplace);
    expect(useOperationsCampaignStore.getState().orders).toEqual(orders);
    // The clock it held to look at the plant runs on.
    expect(useGameSimulationStore.getState().gameSpeed).toBe(60);
  });

  it('starts once the delivery is made', () => {
    fulfilFirstDelivery();
    render(<WorkplaceLab />);
    fireEvent.click(screen.getByRole('button', { name: 'Experiment' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start guided plant replay' }));
    expect(screen.getByRole('heading', { name: 'Guided replay: Shift' })).toBeTruthy();
    expect(useWorkplaceReplayStore.getState().guided).toBe(true);
  });
});
