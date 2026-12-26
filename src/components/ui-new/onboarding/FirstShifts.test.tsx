import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '../../../i18n';
import { createWorkplace } from '../../../simulation/bilateralWorkplace';
import { offer, terms, type Booking, type Buyer } from '../../../simulation/millTerms';
import { useChronicleStore } from '../../../stores/chronicleStore';
import {
  useOperationsCampaignStore as campaign,
  type ShiftCampaignReport,
} from '../../../stores/operationsCampaignStore';
import { useWorkplaceStore } from '../../../stores/workplaceStore';
import { DEFAULT_CHARTER } from '../../../chronicle/charter';
import { expectAccessible } from '../../../test/axe';
import { firstShiftsMessages } from './FirstShifts.messages';
import { ShiftDebrief } from './PlayableShift';
vi.mock('../../knowledge/LearningNote', () => ({ LearningNote: () => null }));

const { en, 'pt-BR': pt } = firstShiftsMessages;
const paid = (buyer: Buyer): Booking => {
  const b = offer(buyer, 0, false);
  b.work[terms(b).metric] = terms(b).target;
  return b;
};
/** Shifts closed so far, one delivery and the given contracts in each. */
function closeShifts(...books: Booking[][]) {
  const { shiftMetrics } = campaign.getState();
  campaign.setState({
    reports: books.map(
      (closed, i): ShiftCampaignReport => ({
        id: `shift-${i}`,
        shiftKey: `day-${i}-morning`,
        shiftLabel: 'Morning',
        startedAtMinute: i * 480,
        endedAtMinute: (i + 1) * 480,
        metrics: {
          ...shiftMetrics,
          revenue: 1500,
          book: { mandate: 'balanced', invitations: [], closed },
        },
        completedOrderIds: [`order-${i}`],
        openRisks: [],
        grade: 'A',
        summary: '',
      })
    ),
  });
}
const charterButtons = () => screen.queryAllByRole('button', { name: 'Chronicle charter' });

beforeEach(() => {
  setLocale('en');
  useWorkplaceStore.setState({ workplace: createWorkplace() });
  useChronicleStore.setState(useChronicleStore.getInitialState(), true);
  campaign.getState().resetCampaign();
  campaign.getState().initializeCampaign();
});
afterEach(() => {
  setLocale('en');
  cleanup();
});

describe('the first shifts on the shift review', () => {
  it('marks the aims met and the next one', async () => {
    closeShifts([]);
    render(<ShiftDebrief />);
    const list = screen.getByText(en.title).parentElement!;
    const items = within(list).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      `${en.delivery}, ${en.met}`,
      en.contract,
      en.buyer,
    ]);
    expect(items.map((item) => item.getAttribute('aria-current'))).toEqual([null, 'step', null]);
    expect(charterButtons()).toHaveLength(1);
    await expectAccessible(list);
  });

  // Working if the way on stands with what the shifts came to, and once.
  it('says what they came to and offers the Chronicle, once all are met', async () => {
    closeShifts([paid('grid')], [paid('growers')]);
    render(<ShiftDebrief />);
    const card = screen.getByText(en.titleDone).parentElement!;
    // The joiner (U+2060) keeps the sign on the amount's line.
    expect(
      within(card).getByText('2 deliveries, 2 buyers, +\u2060£3,000 net margin')
    ).toBeVisible();
    expect(within(card).getByRole('button', { name: 'Chronicle charter' })).toBeVisible();
    expect(charterButtons()).toHaveLength(1);
    await expectAccessible(card);
    act(() => setLocale('pt-BR'));
    expect(screen.getByText(pt.titleDone)).toBeVisible();
    expect(
      screen.getByText('2 entregas, 2 compradores, resultado líquido de +\u2060£3.000')
    ).toBeVisible();
  });

  it('gives way to a signed charter', () => {
    closeShifts([paid('grid')], [paid('growers')]);
    act(() => useChronicleStore.getState().sign({ ...DEFAULT_CHARTER }, 21));
    render(<ShiftDebrief />);
    expect(screen.queryByText(en.titleDone)).not.toBeInTheDocument();
    expect(screen.queryByText(en.title)).not.toBeInTheDocument();
    expect(charterButtons()).toHaveLength(0);
  });
});
