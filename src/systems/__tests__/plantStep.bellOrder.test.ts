import { beforeEach, describe, expect, it } from 'vitest';
import { useUIStore } from '../../stores/uiStore';
import { commitPlantStep } from '../plantStep';

/**
 * A plant step holds its notices back until every ledger has accepted it. What a
 * step does to a notice it filed itself must wait in the same line: a contract card
 * can ring with new advice and be settled in one step (partnerProposalRuntime), and
 * its row would otherwise come back unread for a question that is over.
 */
const row = (id: string) => ({
  id,
  type: 'info' as const,
  title: 'A question',
  message: 'Sign or leave it',
  timestamp: new Date('2026-12-26T05:00:00Z'),
  acknowledged: false,
});
const bell = (id: string) => useUIStore.getState().alerts.find((alert) => alert.id === id);

describe('the bell keeps the order of a plant step', () => {
  beforeEach(() => useUIStore.setState({ alerts: [] }));

  it('leaves a notice read when the step that filed it also settled it', () => {
    commitPlantStep(() => {
      useUIStore.getState().addAlert(row('asked'));
      useUIStore.getState().acknowledgeAlert('asked');
    });
    expect(bell('asked')?.acknowledged).toBe(true);
  });

  it('leaves no notice that the step that filed it also took away', () => {
    commitPlantStep(() => {
      useUIStore.getState().addAlert(row('restart'));
      useUIStore.getState().dismissAlert('restart');
    });
    expect(bell('restart')).toBeUndefined();
  });

  it('changes nothing in the bell when the step fails', () => {
    useUIStore.getState().addAlert(row('standing'));
    expect(() =>
      commitPlantStep(() => {
        useUIStore.getState().acknowledgeAlert('standing');
        useUIStore.getState().dismissAlert('standing');
        throw new Error('broken step');
      })
    ).toThrow('broken step');
    expect(bell('standing')?.acknowledged).toBe(false);
  });
});
