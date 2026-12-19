import { afterEach, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { PartnerProposalCards } from './PartnerProposalCards';
import { setLocale } from '../i18n';
import { raiseProposals, type PlantWorld } from '../simulation/partnerProposals';
import { usePartnerProposalStore } from '../stores/partnerProposalStore';

const world: PlantWorld = {
  sessionId: 's',
  minute: 0,
  units: [],
  programme: { canAccept: false, programmeCount: 0, lastAcceptedBy: null, offer: null },
  commitment: {
    canTakeEarly: true,
    dock: {
      orders: [
        {
          remainingKg: 3000,
          dueAtMinute: 400,
          priority: 'normal',
          product: 'flour',
          programme: 'first',
          reachable: true,
          active: true,
        },
      ],
      nextTruckInMinutes: 10,
      cycleMinutes: 81,
      capacityKg: 5000,
      latestProgramme: 'first',
    },
    offer: {
      programmeNumber: 2,
      programmeCount: 1,
      committedKg: 11500,
      revenue: 9000,
      lateMinutes: 0,
      orders: [
        {
          kg: 2500,
          dueInMinutes: 60,
          priority: 'critical',
          product: 'flour',
          latePerKgHour: 0.07,
        },
        { kg: 3000, dueInMinutes: 300, priority: 'high', product: 'semolina', latePerKgHour: 0.03 },
        { kg: 6000, dueInMinutes: 420, priority: 'normal', product: 'flour', latePerKgHour: 0.02 },
      ],
    },
  },
};
afterEach(() => {
  cleanup();
  usePartnerProposalStore.getState().reset();
  setLocale('en');
});

function challenge(snapshot: PlantWorld, legacy = false) {
  const proposals = raiseProposals(snapshot, [], () => 'p');
  if (legacy && 'dock' in proposals[0].facts) delete proposals[0].facts.dock;
  usePartnerProposalStore.getState().setProposals(proposals, 1);
  const before = structuredClone(proposals);
  render(<PartnerProposalCards show="cards" />);
  fireEvent.click(screen.getByRole('button', { name: 'Challenge the recommendation' }));
  expect(usePartnerProposalStore.getState().proposals).toEqual(before);
  return before[0];
}

it('reconsiders after a missed truck, without changing the actual default or answering', () => {
  expect(challenge(world).defaultOptionId).toBe('take');
  expect(screen.getByText(/No stock reading/)).toBeVisible();
  expect(screen.getByText(/switch to “Wait”/)).toBeVisible();
  act(() => setLocale('pt-BR'));
  expect(screen.getByText(/mudaria para “Esperar”/)).toBeVisible();
  expect(screen.getByText(/5.000 kg/)).toBeVisible();
  expect(screen.getByRole('button', { name: /Aceitar já/ })).toHaveAttribute(
    'data-default',
    'true'
  );
});

it('withholds a dock forecast when the saved offer lacks a schedule', () => {
  challenge(world, true);
  expect(screen.getByText(/no dock schedule/)).toBeVisible();
  expect(screen.queryByText(/miss the next truck/)).toBeNull();
});

it('shows the grade objection and reprices the lot against a weaker line', () => {
  expect(
    challenge({
      ...world,
      commitment: undefined,
      intake: {
        deliveryIndex: 1,
        amountKg: 4000,
        supplier: null,
        cropYear: 1,
        cropKind: 'wet',
        moisturePct: 18,
        proteinPct: 12.5,
        fallingNumberS: 200,
        siloId: 'a',
        blendSiloId: 'b',
        base: 97,
        straightPenalty: 3,
        blendPenalty: 2,
        refusePenalty: 0,
        openMinimums: [95],
        refusalFee: 40,
        shortMinutes: 0,
      },
    }).defaultOptionId
  ).toBe('blend');
  expect(screen.getByText(/I’d object/)).toBeVisible();
  expect(screen.getByText(/switch to/)).toBeVisible();
  expect(screen.getByText(/Protein 12.5%/)).toBeVisible();
});
