import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setLocale } from '../i18n';
import { compareProposal, resolveProposal, type PlantWorld } from '../simulation/partnerProposals';
import { useOperationsCampaignStore } from '../stores/operationsCampaignStore';
import { usePartnerProposalStore } from '../stores/partnerProposalStore';
import { expectAccessible } from '../test/axe';
import { openQuestion } from '../test/openQuestion';
import { PartnerProposalCards } from './PartnerProposalCards';

const store = () => usePartnerProposalStore.getState();
const settled = () => {
  const question = openQuestion();
  const anHourOn: PlantWorld = {
    sessionId: question.sessionId,
    minute: 65,
    programme: { canAccept: false, programmeCount: 0, lastAcceptedBy: null, offer: null },
    units: [],
    intakeOutcome: { base: 99, openMinimums: [95] },
  };
  return compareProposal(
    resolveProposal(question, 'refuse', 'operator', 5, true),
    anHourOn,
    anHourOn.minute
  );
};

beforeEach(() => {
  setLocale('en');
  useOperationsCampaignStore.getState().resetCampaign();
  store().reset();
});
afterEach(() => {
  cleanup();
  store().reset();
});

describe("the partner's cards, by axe", () => {
  it('passes a question open, with each thing it can be asked, and with a route booked', async () => {
    store().setProposals([openQuestion()], 1);
    render(<PartnerProposalCards />);
    const card = screen.getByRole('article');
    await expectAccessible(screen.getByTestId('partner-proposals'));
    const questions = within(card).getByTestId('partner-questions');
    for (const question of within(questions).getAllByRole('button')) {
      fireEvent.click(question);
      expect(question.getAttribute('aria-expanded')).toBe('true');
      await expectAccessible(questions);
    }
    act(() =>
      store().setProposals(
        [{ ...openQuestion(), bookedIntake: { optionId: 'blend', decidedBy: 'operator' } }],
        1
      )
    );
    expect(within(card).getByRole('button', { pressed: true })).toBeTruthy();
    await expectAccessible(card);
  });

  it('passes the record of an answered one', async () => {
    store().setProposals([settled()], 1);
    render(<PartnerProposalCards />);
    const record = screen.getByTestId('partner-hindsight-ledger');
    expect(within(record).getByRole('listitem')).toBeTruthy();
    await expectAccessible(record);
  });

  // The gate itself: the same card with one answer's words gone must fail, or
  // none of these scans says anything.
  it('fails a copy of the card whose answer has lost its name', async () => {
    store().setProposals([openQuestion()], 1);
    render(<PartnerProposalCards />);
    const copy = screen.getByTestId('partner-proposals').cloneNode(true) as HTMLElement;
    cleanup();
    document.body.append(copy);
    try {
      await expectAccessible(copy);
      copy.querySelector('button[data-option]')!.replaceChildren();
      await expect(expectAccessible(copy)).rejects.toThrow(/button-name.*[\s\S]*data-option/);
    } finally {
      copy.remove();
    }
  });
});
