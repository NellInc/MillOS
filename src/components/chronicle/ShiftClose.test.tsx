import { act, cleanup, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_CHARTER } from '../../chronicle/charter';
import { createInitialState, signCharter } from '../../chronicle/engine';
import { setLocale } from '../../i18n';
import { useGameSimulationStore as clock } from '../../stores/gameSimulationStore';
import { ChronicleOverview } from './ChronicleOverview';
import { ShiftClose } from './ShiftClose';

const original = clock.getState();
const at = (gameTime: number) => act(() => clock.setState({ gameTime }));
afterEach(() => {
  cleanup();
  clock.setState(original);
  setLocale('en');
});

describe('when the next shift closes', () => {
  it.each([
    [10, 'Shift closes at 14:00, in 4h'],
    [10 + 40 / 60, 'Shift closes at 14:00, in 3h 20m'],
    [13 + 59 / 60, 'Shift closes at 14:00, in 1m'],
    // On the stroke the next shift has begun.
    [14, 'Shift closes at 22:00, in 8h'],
    [23.5, 'Shift closes at 06:00, in 6h 30m'],
    [2, 'Shift closes at 06:00, in 4h'],
    [6, 'Shift closes at 14:00, in 8h'],
  ])('at hour %d reads "%s"', (hour, text) => {
    clock.setState({ gameTime: hour });
    const { container } = render(<ShiftClose />);
    expect(container.textContent).toBe(text);
  });

  it('follows the clock as it runs and stands while it is held', () => {
    clock.setState({ gameTime: 10 });
    const { container } = render(<ShiftClose />);
    at(10.5);
    expect(container.textContent).toBe('Shift closes at 14:00, in 3h 30m');
    act(() => clock.getState().holdClock('tour'));
    expect(container.textContent).toBe('Shift closes at 14:00, in 3h 30m');
  });

  it('reads the clock, not a shift name the tick has yet to write', () => {
    clock.setState({ gameTime: 14.5, currentShift: 'morning' });
    const { container } = render(<ShiftClose />);
    expect(container.textContent).toBe('Shift closes at 22:00, in 7h 30m');
  });

  it('is on the overview of a running Chronicle only, in Portuguese too', () => {
    setLocale('pt-BR');
    clock.setState({ gameTime: 10 + 40 / 60 });
    const running = signCharter(createInitialState(), DEFAULT_CHARTER, 7, {
      reportId: null,
      qcTestIds: [],
      challengeIds: [],
      orders: [],
    }).state;
    const { rerender } = render(<ChronicleOverview state={running} />);
    expect(screen.getByRole('region', { name: 'Estado da crônica' })).toHaveTextContent(
      'O turno fecha às 14:00, daqui a 3h 20min'
    );
    rerender(<ChronicleOverview state={{ ...running, status: 'ended' }} />);
    expect(screen.queryByText(/O turno fecha/)).toBeNull();
  });
});
