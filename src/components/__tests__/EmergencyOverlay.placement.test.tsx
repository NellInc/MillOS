import { act, cleanup, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { EmergencyOverlay } from '../EmergencyOverlay';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useSafetyStore } from '../../stores/safetyStore';
import { useMobileControlStore } from '../../stores/mobileControlStore';

// The capture pass: the forklift-stop and drill banners sat at top-4, over the
// HUD row, hiding the programme and the commitment. Working if the banner sits
// below the row (48 px) on a desktop-width screen.

const reset = () => {
  useGameSimulationStore.setState({
    emergencyActive: false,
    emergencyDrillMode: false,
    emergencyMachineId: null,
  });
  useSafetyStore.setState({ forkliftEmergencyStop: false });
  useMobileControlStore.setState({ mobilePanelVisible: false });
};
beforeEach(reset);
afterEach(() => {
  cleanup();
  reset();
});

it.each([
  ['forklift stop', () => useSafetyStore.setState({ forkliftEmergencyStop: true }), 'FORKLIFT'],
  [
    'drill',
    () =>
      useGameSimulationStore.setState({
        emergencyActive: true,
        emergencyDrillMode: true,
        emergencyMachineId: 'DRILL',
      }),
    'Egress',
  ],
] as const)('places the %s banner below the HUD row', (_name, raise, _title) => {
  render(<EmergencyOverlay />);
  act(() => raise());
  const banner = screen.getByTestId('emergency-banner');
  expect(banner.className).toMatch(/(^|\s)top-16\b/);
});

// On a phone, and in any small window, the words are rows of the column under
// the clock and the bell (src/index.css, data-stop-words): on fixed places the
// guidance hid the red title wherever the title wrapped. The column reads the
// title first, then the rest, so all of them are siblings in one box; the border
// is a box of its own, because it alone lies over what the player opens.
// Working if the way out is never drawn over the title, nor over an open menu.
it('keeps the title, the guidance and Release together, apart from the border', () => {
  const { container } = render(<EmergencyOverlay />);
  act(() => useSafetyStore.setState({ forkliftEmergencyStop: true }));
  const banner = screen.getByTestId('emergency-banner');
  const words = container.querySelector('[data-stop-words]')!;
  expect([...words.children]).toEqual([banner, banner.nextElementSibling]);
  expect(words).toContainElement(screen.getByRole('button', { name: 'Release forklift stop' }));
  // The view keeps the room of a forklift stop's guidance in a low window.
  expect(words).toHaveAttribute('data-stop-words', 'forklifts');
  const layer = (element: Element) => Number(/z-\[(\d+)\]/.exec(element.className)?.[1]);
  const border = [...container.children].find(
    (child) => child !== words && /inset-0/.test(child.className)
  )!;
  expect(border).not.toContainElement(banner);
  expect(layer(border)).toBe(60);
  // Under the dock and its menu (z-50), the inspector (z-40) and the bell's list.
  expect(layer(words)).toBeLessThan(40);
});

// Seen on a landscape phone: STOP FORKLIFTS pressed in the Safety sheet put the
// banner over the sheet's tabs and the guidance and Release over its controls
// (the overlay is z-[60], the sheet z-50). While a sheet is open the sheet is
// what is read: the banner and guidance step aside and return when it closes,
// as they do for a Chronicle dialog; the border and the spoken alert stay.
it('steps the banner and guidance aside while a phone sheet is open', () => {
  useMobileControlStore.setState({ mobilePanelVisible: true });
  render(<EmergencyOverlay />);
  act(() => useSafetyStore.setState({ forkliftEmergencyStop: true }));
  expect(screen.queryByTestId('emergency-banner')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Release forklift stop' })).toBeNull();
  expect(screen.getByRole('alert')).toHaveTextContent('Forklift emergency stop');
  act(() => useMobileControlStore.setState({ mobilePanelVisible: false }));
  expect(screen.getByTestId('emergency-banner')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Release forklift stop' })).toBeInTheDocument();
});

// Under 80rem across the music player's bar reaches the banner's place, so the
// banner starts below it. Counted in rem, which no media query does: large
// interface text takes the room just as a smaller window does.
it('starts below the music player in a window with no room beside it', () => {
  render(<EmergencyOverlay />);
  act(() => useSafetyStore.setState({ forkliftEmergencyStop: true }));
  expect(screen.getByTestId('emergency-banner').className).toContain(
    'top-[clamp(4rem,calc((80rem-100vw)*1000),8rem)]'
  );
});
