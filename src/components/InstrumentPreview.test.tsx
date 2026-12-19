import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SCADASetpointControl } from './SCADASetpointControl';
import { MILL_TAGS } from '../scada/tagDatabase';

afterEach(cleanup);

it('compares three hypothetical drive and stroke pairs outside the setpoint form', () => {
  const write = vi.fn(async () => true);
  const tag = MILL_TAGS.find((item) => item.id === 'RM101.ST001.SP')!;
  render(<SCADASetpointControl tag={tag} mode="simulation" isConnected writeSetpoint={write} />);
  fireEvent.click(screen.getByText(/Calibration preview/));
  const enter = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
  const ratio = screen.getByLabelText(/Drive turns/);
  expect(ratio.closest('form')).toBeNull();
  enter(ratio, '0');
  expect(screen.queryByText(/Shaft:/)).toBeNull();
  enter(ratio, '2,5');
  const convention = screen.getByRole('combobox');
  enter(convention, 'peak');
  const pairs = [
    ['Idle', 0, 0],
    ['Nominal', 400, 6],
    ['Overdrive', 480, 7],
  ] as const;
  for (const [name, rpm, peak] of pairs) {
    const row = within(screen.getByRole('group', { name: new RegExp(name) }));
    enter(row.getByLabelText('Reference shaft RPM'), String(rpm + 1));
    enter(row.getByLabelText('Indicated mm'), String(peak));
    enter(row.getByLabelText('Reference stroke (mm)'), String(peak * 2));
    expect(row.getByText('Shaft: ' + rpm + '.00 RPM')).toBeTruthy();
    expect(row.getByText('Calculated minus reference: -1.00 RPM')).toBeTruthy();
    expect(row.getByText('Calculated minus reference: 0.00 mm')).toBeTruthy();
  }
  enter(convention, 'stroke');
  expect(screen.getByText('Calculated minus reference: -7.00 mm')).toBeTruthy();
  enter(ratio, '');
  expect(screen.queryByText(/Shaft:/)).toBeNull();
  expect(write).not.toHaveBeenCalled();
});
