import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_CHARTER } from '../../chronicle/charter';
import { EVENT_DECK } from '../../chronicle/eventDeck';
import { setLocale } from '../../i18n';
import { useChronicleStore } from '../../stores/chronicleStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { useUIStore } from '../../stores/uiStore';
import { expectAccessible } from '../../test/axe';
import { ChronicleEventHost } from './ChronicleEventHost';
import { ChroniclePanel } from './ChroniclePanel';
import { messages } from './ChroniclePanel.messages';
import { closeShifts } from './__tests__/closeShifts';

const store = () => useChronicleStore.getState();
const sign = () => store().sign({ ...DEFAULT_CHARTER, length: 'short' }, 21);

beforeEach(() => {
  setLocale('en');
  useOperationsCampaignStore.getState().resetCampaign();
  useGameSimulationStore.getState().resetGameState();
  useChronicleStore.setState(useChronicleStore.getInitialState(), true);
  useUIStore.setState({ alerts: [] });
});
afterEach(cleanup);

describe('the Chronicle workspace, by axe', () => {
  it('passes the charter', async () => {
    render(<ChroniclePanel />);
    screen.getByRole('radio', { name: /Cooperative growers/ });
    await expectAccessible(screen.getByTestId('chronicle-panel'));
  });

  it.each(['m0', 'm1', 'm7', 'm2', 'm8', 'm3', 'm4', 'm5'] as const)(
    'passes tab %s with a charter some shifts old',
    async (label) => {
      sign();
      closeShifts(1, 5);
      expect(store().chronicle.status).toBe('active');
      render(<ChroniclePanel />);
      const tab = screen.getByRole('tab', { name: new RegExp(`^${messages.en[label]}`) });
      fireEvent.click(tab);
      expect(tab).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByRole('tabpanel').textContent).not.toBe('');
      await expectAccessible(screen.getByTestId('chronicle-panel'));
    }
  );
});

describe('the Chronicle in the mill, by axe', () => {
  it('passes a decision, one answer out of reach', async () => {
    sign();
    const event = EVENT_DECK.find((entry) => entry.choices.some((c) => (c.cost?.fund ?? 0) > 0))!;
    act(() =>
      useChronicleStore.setState((s) => ({
        chronicle: {
          ...s.chronicle,
          ledger: { ...s.chronicle.ledger, fund: { ...s.chronicle.ledger.fund, charter: 0 } },
          pendingEvents: [
            { instanceId: 'event-x', eventId: event.id, appearedShift: 0, lapsesShift: 3 },
          ],
        },
      }))
    );
    render(<ChronicleEventHost />);
    await expectAccessible(screen.getByRole('dialog', { name: event.title }));
  });

  it('passes the ending, and the score it leaves behind', async () => {
    sign();
    closeShifts(1, 27);
    render(<ChronicleEventHost />);
    await expectAccessible(screen.getByRole('dialog', { name: /Mill/ }));
    cleanup();
    render(<ChroniclePanel />);
    fireEvent.click(screen.getByRole('tab', { name: messages.en.m5 }));
    await expectAccessible(screen.getByTestId('chronicle-panel'));
  });
});
