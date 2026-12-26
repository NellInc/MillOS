import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { PartnerProposalCards } from './PartnerProposalCards';
import { DEFAULT_CHARTER } from '../chronicle/charter';
import { createInitialState, signCharter } from '../chronicle/engine';
import { EVENT_DECK } from '../chronicle/eventDeck';
import { setLocale } from '../i18n';
import type { PartnerMemory } from '../simulation/partnerMemory';
import { useOperationsCampaignStore } from '../stores/operationsCampaignStore';
import { usePartnerProposalStore } from '../stores/partnerProposalStore';
import { useChronicleStore } from '../stores/chronicleStore';

const last = { marked: 'accept', chosen: 'blend', best: 'blend', ahead: 12.5 };
const memory = (over: Partial<PartnerMemory> = {}): PartnerMemory => ({
  session: 's',
  from: 'day-0-morning',
  to: 'day-3-night',
  reviewed: 'shift-1',
  kinds: {
    commitment: { settled: 14, better: 1, worse: 2, pence: -12050, last },
    intake: { settled: 6, better: 3, worse: 0, pence: 3725, last },
  },
  agreements: {},
  matter: { matter: 'overruled', kind: 'intake', option: 'blend', count: 3 },
  ...over,
});
const store = () => usePartnerProposalStore.getState();
beforeEach(() => {
  store().reset();
  useOperationsCampaignStore.getState().resetCampaign();
  store().setMemory(memory());
});
afterEach(() => {
  cleanup();
  store().reset();
  useChronicleStore.setState({ chronicle: createInitialState() });
  setLocale('en');
});

it('raises the matter in words with two answers; yes lists what was agreed and can be undone there', () => {
  render(<PartnerProposalCards />);
  const matter = screen.getByTestId('partner-matter');
  expect(matter).toHaveTextContent(
    'You were right about grain lots three times running. Shall I go by your answer, “Blend”, from now on?'
  );
  expect(within(matter).getAllByRole('button')).toHaveLength(2);
  fireEvent.click(within(matter).getByRole('button', { name: 'Go by my answer' }));
  expect(within(matter).getByRole('status')).toHaveTextContent('Agreed.');
  expect(matter).toHaveFocus();
  const intake = screen.getByRole('group', { name: 'Grain intake' });
  expect(intake).toHaveTextContent('We agreed to go by “Blend”.');
  fireEvent.click(within(intake).getByRole('button', { name: 'Use your own judgement' }));
  expect(intake).not.toHaveTextContent('We agreed');
  expect(store().memory?.agreements).toEqual({});
});

it('declined, it changes no setting', () => {
  const before = store().delegation;
  render(<PartnerProposalCards show="delegation" />);
  fireEvent.click(screen.getByRole('button', { name: 'Keep your own choice' }));
  expect(store().delegation).toEqual(before);
  expect(store().memory?.matter).toBeUndefined();
  expect(screen.getByText('Then nothing changes.')).toBeVisible();
});

it('says each matter in both languages', () => {
  render(<PartnerProposalCards />);
  const says = (matter: PartnerMemory['matter'], en: string, pt: string) => {
    act(() => store().setMemory(memory({ matter })));
    expect(screen.getByTestId('partner-matter')).toHaveTextContent(en);
    act(() => setLocale('pt-BR'));
    expect(screen.getByTestId('partner-matter')).toHaveTextContent(pt);
    act(() => setLocale('en'));
  };
  says(
    { matter: 'mistaken', kind: 'dispatch', count: 2 },
    'I got the last two decisions on trucks at the dock wrong. I would rather ask first.',
    'Errei as duas últimas decisões sobre caminhões na doca. Prefiro perguntar antes.'
  );
  says(
    { matter: 'regretted', kind: 'intake', option: 'blend', count: 2 },
    'Going by “Blend” on grain lots came out worse the last two times. Shall I go back to my own judgement?',
    'saiu pior nas duas últimas vezes. Volto a usar o meu próprio critério?'
  );
  says(
    { matter: 'together', kind: 'commitment', count: 5 },
    'We have agreed on the last five decisions on early programmes. Shall I settle those and tell you?',
    'Concordamos nas cinco últimas decisões sobre programas antecipados.'
  );
});

it('raises its level in the Chronicle in the same place, after a matter about the cards', () => {
  const event = EVENT_DECK.find(({ routine }) => routine)!;
  const choiceId = event.choices.find(({ aiRecommended }) => aiRecommended)!.id;
  const baseline = { reportId: null, qcTestIds: [], challengeIds: [], orders: [] };
  const signed = signCharter(createInitialState(), DEFAULT_CHARTER, 3, baseline).state;
  const eventHistory = [1, 2, 4, 5, 7].map((shift) => ({
    ...{ eventId: event.id, choiceId, shift },
    actor: 'player' as const,
  }));
  useChronicleStore.setState({ chronicle: { ...signed, eventHistory, shift: 8 } });
  const { unmount } = render(<PartnerProposalCards />);
  expect(screen.getByTestId('partner-matter')).toHaveTextContent('You were right about grain lots');
  fireEvent.click(screen.getByRole('button', { name: 'Keep your own choice' }));
  expect(screen.getByTestId('partner-matter')).toHaveTextContent('Then nothing changes.');
  unmount();
  render(<PartnerProposalCards />);
  const matter = screen.getByTestId('partner-matter');
  expect(matter).toHaveTextContent(
    'You took my advice on the last five routine events in the Chronicle. Shall I settle those and tell you? They would then earn half the know-how.'
  );
  act(() => setLocale('pt-BR'));
  expect(matter).toHaveTextContent(
    'Você seguiu a minha recomendação nos cinco últimos eventos rotineiros da Crônica.'
  );
  act(() => setLocale('en'));
  fireEvent.click(within(matter).getByRole('button', { name: 'Settle those and tell me' }));
  expect(useChronicleStore.getState().chronicle.delegation).toBe(1);
  expect(within(matter).getByRole('status')).toHaveTextContent('Agreed.');
  expect(matter).toHaveFocus();
  // A later offer is a new question.
  const step = (shift: number) => ({
    ...{ id: `initiative-${shift}`, shift, targetId: `forecast-${shift}`, summary: '', reason: '' },
    ...{ kind: 'mitigation' as const, reversible: true, reversed: true, reversedShift: shift },
  });
  act(() =>
    useChronicleStore.setState(({ chronicle }) => ({
      chronicle: { ...chronicle, delegation: 2, initiatives: [step(9), step(11)], shift: 12 },
    }))
  );
  expect(matter).toHaveTextContent(
    'You reversed my last two initiatives in the Chronicle. I would rather ask first.'
  );
  fireEvent.click(within(matter).getByRole('button', { name: 'Carry on deciding' }));
  expect(useChronicleStore.getState().chronicle).toMatchObject({
    delegation: 2,
    levelAnsweredShift: 12,
  });
});

it('shows the whole record, says which shifts it covers, and gives no rating', () => {
  render(<PartnerProposalCards />);
  const table = within(screen.getByTestId('partner-record')).getByRole('table', {
    name: 'Your answers against mine, day 1 morning to day 4 night',
  });
  const rows = within(table).getAllByRole('row');
  expect(rows.map((row) => row.textContent)).toEqual([
    'CardsSettledBetterWorseDifference',
    'Next programme early1412−£120.50',
    'Grain intake630+£37.25',
    'All2042−£83.25',
  ]);
  expect(table).not.toHaveTextContent('%');
  act(() => setLocale('pt-BR'));
  expect(
    screen.getByRole('table', {
      name: 'Suas respostas comparadas às minhas, dia 1 (manhã) a dia 4 (noite)',
    })
  ).toHaveTextContent('−£120,50');
});

it('wipes the record after asking once, and never by the first press', () => {
  render(<PartnerProposalCards />);
  fireEvent.click(screen.getByRole('button', { name: 'Wipe the record' }));
  expect(store().memory).toBeDefined();
  expect(screen.getByRole('button', { name: 'Keep it' })).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
  expect(screen.getByRole('button', { name: 'Wipe the record' })).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: 'Wipe the record' }));
  fireEvent.click(screen.getByRole('button', { name: 'Wipe it' }));
  expect(store().memory).toBeUndefined();
  expect(screen.queryByTestId('partner-record')).toBeNull();
  expect(screen.getByTestId('partner-proposals')).toHaveFocus();
});

it('keeps the standing instruction with the settings, and the grain ones out of a mill that buys no lots', () => {
  render(<PartnerProposalCards show="delegation" />);
  const select = screen.getByRole('combobox', { name: 'Partner instructions for new offers' });
  const offered = () =>
    within(select)
      .getAllByRole('option')
      .map((option) => option.textContent);
  expect(offered()).toEqual(['Deadlines first, then net', 'Profit before deadlines']);
  fireEvent.change(select, { target: { value: 'surplus' } });
  expect(useOperationsCampaignStore.getState().shiftMetrics.book?.mandate).toBe('surplus');
  // Under a charter both are offered; one that was chosen stays when it ends.
  const before = useChronicleStore.getState().chronicle;
  act(() => useChronicleStore.setState({ chronicle: { ...before, status: 'active' } as never }));
  expect(offered()).toEqual(expect.arrayContaining(['Blend for grade', 'Keep every lot']));
  fireEvent.change(select, { target: { value: 'growers' } });
  act(() => useChronicleStore.setState({ chronicle: before }));
  expect(offered()).toContain('Keep every lot');
  expect(offered()).not.toContain('Blend for grade');
  expect(select).toHaveValue('growers');
});
