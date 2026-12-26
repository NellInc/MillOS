import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { setLocale } from '../../../i18n';
import { useLookSettings } from '../../../stores/lookSettings';
import { LookSettings } from './LookSettings';

afterEach(() => {
  cleanup();
  setLocale('en');
  useLookSettings.setState({ speed: 1, invertVertical: false });
});

it('sets the look speed from 0.5 to 2 and turns the vertical over', () => {
  render(<LookSettings />);
  const speed = screen.getByRole('slider', { name: 'Look speed in first person' });
  expect(speed).toHaveAttribute('min', '0.5');
  expect(speed).toHaveAttribute('max', '2');
  expect(speed).toHaveValue('1');
  fireEvent.change(speed, { target: { value: '1.5' } });
  expect(useLookSettings.getState().speed).toBe(1.5);
  expect(speed).toHaveAttribute('aria-valuetext', '1.5×');

  const invert = screen.getByRole('checkbox', { name: 'Invert vertical look' });
  expect(invert).not.toBeChecked();
  fireEvent.click(invert);
  expect(useLookSettings.getState().invertVertical).toBe(true);
});

it('reads in Portuguese, with its decimal comma', () => {
  render(<LookSettings />);
  act(() => setLocale('pt-BR'));
  expect(
    screen.getByRole('slider', { name: 'Velocidade do olhar em primeira pessoa' })
  ).toHaveAttribute('aria-valuetext', '1,0×');
  expect(screen.getByRole('checkbox', { name: 'Inverter o olhar na vertical' })).toBeVisible();
});
