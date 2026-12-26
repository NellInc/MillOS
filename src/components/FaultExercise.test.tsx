import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getSCADAService, initializeSCADA, shutdownSCADA } from '../scada/SCADAService';
import { endFaultExercise, useFaultExercise } from '../scada/faultExercise';
import { getTagById } from '../scada/tagDatabase';
import { useProductionStore } from '../stores/productionStore';
import { expectAccessible } from '../test/axe';
import { MachineType, type MachineData } from '../types';
import { FaultExercise } from './FaultExercise';

/** Working if the card names the machine only, until the player answers or asks to be shown. */
const card = (busy = false) => (
  <FaultExercise
    enabled
    busy={busy}
    values={
      new Map(
        getSCADAService()
          .getAllValues()
          .map((value) => [value.tagId, value])
      )
    }
    format={(value, tag) => `${value.value} ${tag.engUnit}`}
  />
);
const start = () => fireEvent.click(screen.getByRole('button', { name: 'Find a hidden fault' }));
const answer = (tagId: string, faultType: string) => {
  fireEvent.change(screen.getByLabelText('Instrument'), { target: { value: tagId } });
  fireEvent.change(screen.getByLabelText('Fault'), { target: { value: faultType } });
  fireEvent.click(screen.getByRole('button', { name: 'Answer' }));
};
const hidden = () => useFaultExercise.getState().exercise!;

describe('FaultExercise', () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    useProductionStore.setState({
      machines: [
        { id: 'rm-102', name: 'R.M. 102', type: MachineType.ROLLER_MILL, status: 'running' },
      ] as MachineData[],
    });
    await initializeSCADA({ mode: 'simulation', connection: { type: 'simulation' } });
    vi.advanceTimersByTime(2000);
  });
  afterEach(async () => {
    cleanup();
    endFaultExercise();
    await shutdownSCADA();
    useProductionStore.setState({ machines: [] });
    vi.useRealTimers();
  });

  it('names the machine, then says what was wrong once answered, and clears', async () => {
    render(card());
    start();
    const title = screen.getByRole('heading', { name: 'One instrument on R.M. 102 is wrong' });
    expect(document.activeElement).toBe(title);
    await expectAccessible(title.parentElement!);
    const { tagId, faultType } = hidden();
    const { name } = getTagById(tagId)!;
    // Listed among the choices, and nowhere else.
    expect(screen.getAllByText(name).every((node) => node.tagName === 'OPTION')).toBe(true);

    act(() => void vi.advanceTimersByTime(5000));
    answer(tagId, faultType);
    const verdict = screen.getByRole('heading', { name: 'Right' });
    expect(document.activeElement).toBe(verdict);
    await expectAccessible(verdict.parentElement!);
    expect(screen.getByText(new RegExp(`^${name}: `))).toBeTruthy();
    expect(screen.getByText(/^Panel .+, true .+/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Clear the fault' }));
    expect(useFaultExercise.getState().exercise).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Find a hidden fault' })
    );
  });

  it('says a wrong answer is wrong, and only shows the fault when asked to', () => {
    render(card());
    start();
    const { tagId, faultType } = hidden();
    answer(tagId, faultType === 'drift' ? 'noise' : 'drift');
    expect(screen.getByRole('heading', { name: 'Wrong' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear the fault' }));

    start();
    fireEvent.click(screen.getByRole('button', { name: 'Show me' }));
    expect(screen.queryByRole('heading', { name: /^(Right|Wrong)$/ })).toBeNull();
    expect(screen.getByText(/^Panel .+, true .+/)).toBeTruthy();
  });

  it('cannot start beside a fault injected by name, or with no machine reading well', () => {
    const { rerender } = render(card(true));
    const button = () =>
      screen.getByRole<HTMLButtonElement>('button', { name: 'Find a hidden fault' });
    expect(button().disabled).toBe(true);
    rerender(card());
    expect(button().disabled).toBe(false);
    act(() => useProductionStore.setState({ machines: [] }));
    expect(button().disabled).toBe(true);
  });
});
