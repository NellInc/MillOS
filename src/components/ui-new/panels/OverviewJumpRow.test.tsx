import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../../ui/PredictiveMaintenancePanel', () => ({
  PredictiveMaintenancePanel: () => <h3>Predictive Maintenance</h3>,
}));
vi.mock('../../knowledge/LearningNote', () => ({ LearningNote: () => null }));
const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => motion.reduced }));
import { setLocale } from '../../../i18n';
import { useOperationsCampaignStore } from '../../../stores/operationsCampaignStore';
import { OverviewPanel } from './OverviewPanel';
import { OVERVIEW_SECTIONS } from './OverviewJumpRow';

const scrolled = vi.fn();
const original = Element.prototype.scrollIntoView;
beforeEach(() => {
  motion.reduced = false;
  scrolled.mockClear();
  Element.prototype.scrollIntoView = function (this: Element, options) {
    scrolled(this.getAttribute('data-overview-section'), options);
  };
  useOperationsCampaignStore.getState().resetCampaign();
  useOperationsCampaignStore.getState().initializeCampaign();
});
afterEach(() => {
  cleanup();
  Element.prototype.scrollIntoView = original;
  act(() => setLocale('en'));
});

const EN = [
  'Your shift commitment',
  'Shift debrief',
  'Machine Status',
  'Power & Tariff',
  'Dock Status',
  'Predictive maintenance',
];
const PT = [
  'Seu compromisso do turno',
  'Balanço do turno',
  'Status das máquinas',
  'Energia e tarifa',
  'Status das docas',
  'Manutenção preditiva',
];

describe.each([
  ['en', 'Overview sections', EN],
  ['pt-BR', 'Seções da Visão geral', PT],
] as const)('the jump row (%s)', (locale, name, labels) => {
  it('lands each button on its own heading, with focus', () => {
    setLocale(locale);
    render(<OverviewPanel />);
    const row = screen.getByRole('navigation', { name });
    const buttons = within(row).getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual([...labels]);
    buttons.forEach((button, index) => {
      fireEvent.click(button);
      const target = document.activeElement as HTMLElement;
      expect(target).toHaveAttribute('data-overview-section', OVERVIEW_SECTIONS[index]);
      // Maintenance lands on its section, whose panel loads after the column.
      if (index < 5) expect(target).toHaveTextContent(labels[index]);
      expect(scrolled).toHaveBeenLastCalledWith(OVERVIEW_SECTIONS[index], {
        block: 'start',
        behavior: 'smooth',
      });
    });
  });
});

it('jumps without animation under reduced motion', () => {
  motion.reduced = true;
  render(<OverviewPanel />);
  fireEvent.click(screen.getByRole('button', { name: 'Dock Status' }));
  expect(scrolled).toHaveBeenLastCalledWith('docks', { block: 'start', behavior: 'instant' });
});

it('stands outside the scroll box, so it stays in view and covers no heading', () => {
  render(<OverviewPanel />);
  const row = screen.getByRole('navigation', { name: 'Overview sections' });
  const column = row.nextElementSibling as HTMLElement;
  expect(column).toHaveClass('overflow-y-auto', 'min-h-0', 'flex-1');
  expect(column).not.toContainElement(row);
  // Nothing is folded away: every heading is mounted, in the row's order.
  const sections = [...column.querySelectorAll('[data-overview-section]')].map((heading) =>
    heading.getAttribute('data-overview-section')
  );
  expect(sections).toEqual([...OVERVIEW_SECTIONS]);
  expect(
    within(column).getByRole('heading', { name: 'Batch genealogy and quality' })
  ).toBeVisible();
});
