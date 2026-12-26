import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { setLocale } from '../../i18n';
import { useStepRhythm } from '../../stores/stepRhythm';
import { StepRhythmSwitch } from './StepRhythmSwitch';

afterEach(() => {
  setLocale('en');
  useStepRhythm.setState({ on: true });
});

it('lets the player still the view, in either language', () => {
  const { unmount } = render(<StepRhythmSwitch />);
  const box = screen.getByRole('checkbox', { name: 'View moves with each step' });
  expect(box).toBeChecked();
  fireEvent.click(box);
  expect(useStepRhythm.getState().on).toBe(false);
  unmount();
  setLocale('pt-BR');
  render(<StepRhythmSwitch />);
  expect(screen.getByRole('checkbox', { name: 'A visão acompanha os passos' })).not.toBeChecked();
});
