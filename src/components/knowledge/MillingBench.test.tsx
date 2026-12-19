import { afterEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { millingBench, grainCards } from '../../simulation/millingBench';
import { MillingBench } from './MillingBench';

afterEach(cleanup);
it('conserves the original dry mass and every output under mixed restrictions', () => {
  for (const card of Object.keys(grainCards) as (keyof typeof grainCards)[]) {
    for (const fault of ['empty', 'gap', 'wear', 'clear', 'blind', 'heat'] as const) {
      const m = millingBench(card, 18, 4, 1, fault, false);
      expect(m.conditioned * 0.82).toBeCloseTo(880);
      expect(m.waiting + m.coProduct + m.screened + m.waste + m.backlog).toBeCloseTo(
        1000 + m.water
      );
      if (fault === 'empty') expect(m.productC).toBeNull();
      if (fault === 'heat') expect(m.limited).toBe(true);
    }
  }
});
it('compares screen and roll faults with their controls', () => {
  render(<MillingBench />);
  fireEvent.click(screen.getByText('One tonne on the test line'));
  const select = screen.getByLabelText('Simulated condition');
  fireEvent.change(select, { target: { value: 'gap' } });
  expect(screen.getByText(/Extraction: 68.0%/)).toBeTruthy();
  fireEvent.click(screen.getByRole('checkbox'));
  expect(screen.getByText(/Extraction: 72.0%/)).toBeTruthy();
  fireEvent.change(select, { target: { value: 'blind' } });
  expect(screen.getByText(/At the screen: 185.3 kg waiting/)).toBeTruthy();
  fireEvent.click(screen.getByRole('checkbox'));
  expect(screen.getByText(/At the screen: 0.0 kg waiting/)).toBeTruthy();
});
