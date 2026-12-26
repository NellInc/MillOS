import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setLocale } from '../../../i18n';
import { LINE_RESTART_ALERT_ID, useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { useOperationsCampaignStore } from '../../../stores/operationsCampaignStore';
import { usePartnerProposalStore } from '../../../stores/partnerProposalStore';
import { useUIStore } from '../../../stores/uiStore';
import { expectAccessible } from '../../../test/axe';
import { openQuestion } from '../../../test/openQuestion';
import type { AlertData } from '../../../types';
import { HudQuestion } from './HudQuestion';
import { HudResult } from './HudResult';
import { StatusHUD } from './StatusHUD';

const alerts = (
  [
    ['critical', 'silo-1', 'rm-101'],
    ['warning', LINE_RESTART_ALERT_ID],
    ['safety', 'near-miss'],
    ['success', 'medal'],
    ['info', 'partner-proposal-proposal-00001'],
  ] as [AlertData['type'], string, string?][]
).map(([type, id, machineId]) => ({
  id,
  type,
  machineId,
  title: `A ${type} notice`,
  message: 'What happened.',
  timestamp: new Date(),
  acknowledged: false,
}));

beforeEach(() => {
  setLocale('en');
  useOperationsCampaignStore.getState().resetCampaign();
  useGameSimulationStore.getState().resetGameState();
  usePartnerProposalStore.getState().setProposals([openQuestion()], 1);
  useUIStore.setState({ alerts });
});
afterEach(() => {
  cleanup();
  usePartnerProposalStore.getState().reset();
  useUIStore.setState({ alerts: [] });
});

describe('the HUD, by axe', () => {
  it('passes the waiting question', async () => {
    render(
      <HudResult compact={false}>
        <HudQuestion covered={false} />
      </HudResult>
    );
    await expectAccessible(screen.getByTestId('hud-question').parentElement!);
  });

  describe.each([
    ['desktop', false],
    ['phone', true],
  ] as const)('on the %s bar', (_name, compact) => {
    it('passes the bell list with one notice of each kind', async () => {
      render(<StatusHUD compact={compact} />);
      fireEvent.click(screen.getByRole('button', { name: /^Notifications/ }));
      const list = screen.getByRole('dialog', { name: 'Notifications' });
      expect(list.querySelectorAll('[data-alert-row]')).toHaveLength(alerts.length);
      await expectAccessible(list);
    });

    it('passes the clock menu, refused under a hold', async () => {
      useGameSimulationStore.getState().holdClock('layout');
      render(<StatusHUD compact={compact} />);
      fireEvent.click(screen.getByTestId('hud-clock'));
      fireEvent.click(screen.getByRole('menuitemradio', { name: 'Fast, 2x' }));
      expect(screen.getByRole('alert')).toBeTruthy();
      await expectAccessible(screen.getByRole('menu').parentElement!);
    });
  });
});
