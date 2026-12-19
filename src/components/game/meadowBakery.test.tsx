import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { BAKERY, MEADOW_HOME_START } from '../../constants/meadowWay';
import { setLocale } from '../../i18n';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { exchangeLoaf, loafAction, servingZ, useLoafPlace } from '../../stores/meadowLoaf';
import { clearFirstPersonPose, writeFirstPersonPose } from '../../utils/firstPersonPose';
import { LoafPrompt } from './LoafPrompt';

const game = useGameSimulationStore.getState();
const sessionId = useMaterialFlowStore.getState().sessionId;
afterEach(() => {
  cleanup();
  clearFirstPersonPose();
  useGameSimulationStore.setState(game, true);
  useMaterialFlowStore.setState({ sessionId });
  setLocale('en');
  vi.useRealTimers();
});

function Stock() {
  return <output>{useLoafPlace()}</output>;
}

it.each([true, false])('moves just one loaf from the tray to No. 42 (compact=%s)', (compact) => {
  vi.useFakeTimers();
  useMaterialFlowStore.setState({ sessionId: 'loaf-' + compact });
  const arrive = (x: number, z: number) =>
    act(() => {
      writeFirstPersonPose(x, z, 0);
      vi.advanceTimersByTime(160);
    });
  const take = () =>
    compact
      ? fireEvent.click(screen.getByRole('button'))
      : fireEvent.keyDown(window, { code: 'KeyJ' });
  render(
    <>
      <Stock />
      <LoafPrompt compact={compact} />
    </>
  );
  arrive(BAKERY.counter + 0.55, servingZ);
  expect(screen.getByText('tray')).toBeTruthy();
  expect(exchangeLoaf('deliver')).toBe(false);
  fireEvent.keyDown(window, { code: 'KeyJ', repeat: true });
  expect(loafAction()).toBe('collect');
  take();
  expect(screen.getByText('bag')).toBeTruthy();
  expect(exchangeLoaf('collect')).toBe(false);
  arrive(...MEADOW_HOME_START);
  act(() => setLocale('pt-BR'));
  expect(screen.getByRole('button').textContent).toContain('Deixar o pão');
  take();
  expect(screen.getByText('home')).toBeTruthy();
  expect(exchangeLoaf('deliver')).toBe(false);
  arrive(BAKERY.counter + 0.55, servingZ);
  expect(loafAction()).toBe('delivered');
  act(() => useGameSimulationStore.setState({ gameDay: game.gameDay + 1 }));
  expect(screen.getByText('tray')).toBeTruthy();
  expect(loafAction()).toBe('collect');
  act(() => useGameSimulationStore.setState({ emergencyActive: true }));
  expect(exchangeLoaf('collect')).toBe(false);
});
