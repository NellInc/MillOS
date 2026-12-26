import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, expect, it } from 'vitest';
import { PartnerProposalCards } from './PartnerProposalCards';
import { useOperationsCampaignStore as campaign } from '../stores/operationsCampaignStore';
import {
  captureSavedProposals,
  usePartnerProposalStore as cards,
} from '../stores/partnerProposalStore';
import { answerPartnerProposal, stepPartnerProposals } from '../systems/partnerProposalRuntime';
import { useUIStore } from '../stores/uiStore';

const inputs = { qualityOf: () => 99, wearPace: () => 0, wearMultiplier: 1, qualityPenalty: 0 };
const lot = {
  deliveryIndex: 7,
  amountKg: 1000,
  supplier: null,
  cropYear: 1,
  cropKind: 'sprouted' as const,
  moisturePct: 14.6,
  proteinPct: 11,
  fallingNumberS: 190,
  siloId: 'silo-2',
  blendSiloId: 'silo-0',
  base: 99.2,
  straightPenalty: 9,
  blendPenalty: 0,
  refusePenalty: 0,
  openMinimums: [95],
  refusalFee: 120,
  shortMinutes: 0,
};

afterEach(() => {
  cleanup();
  cards.getState().reset();
  campaign.getState().resetCampaign();
});

it.each([null, 0, 9])('the same lot clears at minute ten when confirmed at %s', (at) => {
  campaign.getState().resetCampaign();
  cards.getState().reset();
  stepPartnerProposals({
    ...inputs,
    arrivedLot: { ...lot, blendSiloId: null, blendPenalty: null },
  });
  const offer = () => cards.getState().proposals.find((p) => p.kind === 'intake')!;
  const { id, defaultOptionId } = offer();
  expect(defaultOptionId).toBe('refuse');
  const fee = () => campaign.getState().economics.demurrageCost;
  const initial = fee();
  if (at !== null) {
    campaign.setState({ elapsedMinutes: at });
    expect(answerPartnerProposal(id, defaultOptionId)).toBe(true);
    expect(answerPartnerProposal(id, defaultOptionId)).toBe(false);
  }
  campaign.setState({ elapsedMinutes: 9.99 });
  stepPartnerProposals(inputs);
  expect(fee()).toBe(initial);
  campaign.setState({ elapsedMinutes: 10 });
  stepPartnerProposals(inputs);
  expect(offer().resolution).toEqual({
    optionId: 'refuse',
    decidedBy: at === null ? 'partner' : 'operator',
    atMinute: 10,
    ran: true,
  });
  expect(fee()).toBe(initial + lot.refusalFee);
});

it('books one intake slot through pause, revision, delegation and reload, charging only the final route', () => {
  campaign.getState().resetCampaign();
  cards.getState().reset();
  stepPartnerProposals({ ...inputs, arrivedLot: lot });
  const offer = () => cards.getState().proposals.find((p) => p.kind === 'intake')!;
  const { id, defaultOptionId } = offer();
  expect(defaultOptionId).toBe('blend');
  render(<PartnerProposalCards show="cards" />);
  const fee = () => campaign.getState().economics.demurrageCost;
  const initial = fee();
  fireEvent.click(screen.getByRole('button', { name: /Blend/ }));
  fireEvent.click(screen.getByRole('button', { name: /Refuse the lot/ }));
  expect(screen.getByRole('button', { name: /Refuse the lot/ })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  expect(answerPartnerProposal(id, 'accept', 'agent')).toBe(false);
  act(() => {
    cards.getState().setDelegation('intake', 'decide');
    const save = captureSavedProposals();
    cards.getState().reset();
    cards.getState().restoreSaved(save);
    stepPartnerProposals(inputs);
    stepPartnerProposals(inputs);
  });
  expect(offer().status).toBe('open');
  expect(fee()).toBe(initial);
  act(() => {
    campaign.setState({ elapsedMinutes: 10 });
    expect(answerPartnerProposal(id, 'accept')).toBe(false);
    stepPartnerProposals(inputs);
    stepPartnerProposals(inputs);
  });
  expect(offer().resolution).toEqual({
    optionId: 'refuse',
    decidedBy: 'operator',
    atMinute: 10,
    ran: true,
  });
  expect(offer().bookedIntake).toBeUndefined();
  expect(fee()).toBe(initial + lot.refusalFee);
  expect(
    useUIStore.getState().alerts.find((a) => a.id === `partner-decided-${id}`)?.message
  ).toContain('Refuse the lot');
});

it.each([
  { penalty: 0, blend: true, asks: false, refusePenalty: 0, option: 'accept' },
  { penalty: 9, blend: true, asks: true, refusePenalty: 0, option: 'blend' },
  { penalty: 9, blend: false, asks: true, refusePenalty: 0, option: 'refuse' },
  { penalty: 9, blend: false, asks: true, option: 'accept', refusePenalty: 9 },
])(
  'only silences an acceptance forecast to meet grade, $option / $penalty',
  ({ penalty, blend, asks, option, refusePenalty }) => {
    useUIStore.setState({ alerts: [] });
    cards.getState().reset();
    campaign.getState().resetCampaign();
    render(<PartnerProposalCards />);
    const grade = screen.getByRole('button', { name: /Accept if the forecast/ });
    fireEvent.click(grade);
    act(() => {
      const saved = captureSavedProposals();
      cards.getState().reset();
      cards.getState().restoreSaved(saved);
      stepPartnerProposals({
        ...inputs,
        arrivedLot: {
          ...lot,
          straightPenalty: penalty,
          refusePenalty,
          blendSiloId: blend ? lot.blendSiloId : null,
          blendPenalty: blend ? 0 : null,
        },
      });
    });
    expect(grade).toHaveAttribute('aria-pressed', 'true');
    const offer = cards.getState().proposals.find((p) => p.kind === 'intake')!;
    expect(offer.defaultOptionId).toBe(option);
    expect(offer.status).toBe('open');
    expect(useUIStore.getState().alerts.some((a) => a.id === 'partner-proposal-' + offer.id)).toBe(
      asks
    );
    fireEvent.click(within(grade.parentElement!).getByRole('button', { name: 'Ask me' }));
    expect(captureSavedProposals().delegation.intake).toBe('ask');
  }
);
