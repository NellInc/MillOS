import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { setLocale } from '../../../i18n';
import { useGameSimulationStore as game } from '../../../stores/gameSimulationStore';
import { SafetyPanel } from './SafetyPanel';

afterEach(() => {
  cleanup();
  game.getState().endEmergencyDrill();
  game.setState(game.getInitialState(), true);
  setLocale('en');
});

it('keeps the forecast with its own drill and reports the alternative across panel closes', () => {
  render(<SafetyPanel />);
  fireEvent.change(screen.getByRole('combobox', { name: /Which route/ }), {
    target: { value: 'front' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'START DRILL' }));
  cleanup();
  game.getState().recordDrillZoneCheck({
    zoneId: 'front',
    result: 'alternative',
    alternative: 'west',
    blockedBy: ['FL-2'],
  });
  game.getState().endEmergencyDrill();
  render(<SafetyPanel />);
  expect(screen.getByText(/^Your prediction/)).toHaveTextContent(
    /Front Service Egress.*West Service Egress.*FL-2/
  );
  act(() => setLocale('pt-BR'));
  expect(screen.getByText(/^Sua previsão/)).toHaveTextContent(/frontal.*oeste.*FL-2/);
  act(() => game.getState().startEmergencyDrill());
  expect(screen.queryByText(/^Sua previsão/)).toBeNull();
});

it('never calls an interrupted drill all clear', () => {
  render(<SafetyPanel />);
  fireEvent.change(screen.getByRole('combobox', { name: /Which route/ }), {
    target: { value: 'none' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'START DRILL' }));
  fireEvent.click(screen.getByRole('button', { name: 'END DRILL' }));
  expect(screen.getByText(/^Your prediction/)).toHaveTextContent('Check incomplete.');
});
