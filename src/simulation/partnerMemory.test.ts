import { beforeEach, describe, expect, it } from 'vitest';
import {
  agreedAnswers,
  answerOpenMatter,
  fileComparison,
  readPartnerMemory,
  reviewShift,
  settingChanged,
  tallyRows,
  type FiledAt,
  type KindSettings,
  type PartnerMemory,
} from './partnerMemory';
import {
  PROPOSAL_KIND_IDS,
  type OptionPrice,
  type PartnerProposal,
  type ProposalKind,
} from './partnerProposals';
import {
  captureSavedProposals,
  readSavedProposals,
  usePartnerProposalStore,
} from '../stores/partnerProposalStore';

const at = (over: Partial<FiledAt> = {}): FiledAt => ({
  session: 's',
  shiftKey: 'day-0-morning',
  latestReport: null,
  ...over,
});
const settings = (over: Partial<KindSettings> = {}): KindSettings => ({
  ...(Object.fromEntries(PROPOSAL_KIND_IDS.map((kind) => [kind, 'ask'])) as KindSettings),
  ...over,
});
const price = (over: Partial<OptionPrice>): OptionPrice => ({
  currency: 0,
  parts: {},
  kg: 0,
  minutes: null,
  quality: null,
  gradeRisk: false,
  ...over,
});

let sequence = 0;
/** A compared card, its answers priced as given: `net` for a kind ranked on it, else what each costs. */
function card(
  over: {
    kind?: ProposalKind;
    marked?: string;
    chosen?: string;
    by?: 'operator' | 'agent' | 'partner' | 'nobody';
    /** The partner decided it alone, at the minute it was raised. */
    alone?: boolean;
    cost?: Record<string, number>;
    net?: Record<string, number>;
    ran?: boolean;
  } & Pick<Partial<PartnerProposal>, 'instruction' | 'agreed'> = {}
): PartnerProposal {
  const { kind = 'intake', marked = 'accept', by = 'operator', alone, ran = true } = over;
  const chosen = over.chosen ?? marked;
  const priced = over.net
    ? Object.entries(over.net).map(([id, net]) => ({ id, price: price({ net, lateOrders: 0 }) }))
    : Object.entries(over.cost ?? { accept: 0, blend: 0, refuse: 40 }).map(([id, currency]) => ({
        id,
        price: price({ currency }),
      }));
  sequence += 1;
  return {
    id: `proposal-${String(sequence).padStart(5, '0')}`,
    kind,
    subject: `${kind}-${sequence}`,
    raisedAtMinute: 0,
    windowMinutes: 10,
    options: priced,
    defaultOptionId: marked,
    ...(over.instruction ? { instruction: over.instruction } : {}),
    ...(over.agreed ? { agreed: over.agreed } : {}),
    facts: {} as PartnerProposal['facts'],
    sessionId: 's',
    status: 'resolved',
    resolution: { optionId: chosen, decidedBy: by, atMinute: alone ? 0 : 5, ran },
    comparison: { atMinute: 65, prices: priced, chosenOptionId: chosen, bestOptionId: null },
  };
}
const fileAll = (cards: PartnerProposal[], memory?: PartnerMemory, when = at()) =>
  cards.reduce<PartnerMemory | undefined>((kept, one) => fileComparison(kept, one, when), memory);
const times = (count: number, make: () => PartnerProposal) => Array.from({ length: count }, make);

/** The player blends where the partner marked accept, and it costs less. */
const right = () => card({ chosen: 'blend', cost: { accept: 30, blend: 0, refuse: 40 } });
const wrong = () => card({ chosen: 'blend', cost: { accept: 0, blend: 30, refuse: 40 } });

describe('the tally', () => {
  it('counts the player’s own answers against the partner’s, and the money between them', () => {
    const memory = fileAll([right(), right(), wrong(), card()])!;
    expect(memory.kinds.intake).toMatchObject({ settled: 4, better: 2, worse: 1, pence: 3000 });
    // Money is what the player's answer netted over the partner's, whichever the kind is priced in.
    const signed = fileAll([
      card({
        kind: 'capacity',
        marked: 'no-contract',
        chosen: 'sign-contract',
        net: { 'sign-contract': 120.35, 'no-contract': 0 },
      }),
      card({
        kind: 'capacity',
        marked: 'no-contract',
        chosen: 'sign-contract',
        net: { 'sign-contract': -60.1, 'no-contract': 0 },
      }),
    ])!;
    expect(signed.kinds.capacity).toMatchObject({ settled: 2, better: 1, worse: 1, pence: 6025 });
  });

  it('leaves out a kind whose record states costs only, an answer that never ran, and claims no answer of the player’s from an agent or silence', () => {
    for (const kind of ['programme', 'service', 'forfeit'] as const)
      expect(
        fileComparison(undefined, card({ kind, marked: 'a', cost: { a: 0, b: 5 } }), at())
      ).toBeUndefined();
    expect(fileComparison(undefined, card({ ran: false }), at())).toBeUndefined();
    for (const by of ['agent', 'nobody', 'partner'] as const) {
      const memory = fileComparison(
        undefined,
        { ...right(), resolution: { ...right().resolution!, decidedBy: by } },
        at()
      );
      expect(memory?.kinds.intake).toMatchObject({ settled: 1, better: 0, worse: 0, pence: 0 });
    }
  });

  it('over ten shifts totals exactly the stored differences, however short the list of cards', () => {
    const store = usePartnerProposalStore.getState();
    store.reset();
    let memory: PartnerMemory | undefined;
    let expected = 0;
    const shifts = ['morning', 'afternoon', 'night'];
    for (let shift = 0; shift < 10; shift++) {
      const shiftKey = `day-${Math.floor(shift / 3)}-${shifts[shift % 3]}`;
      for (let i = 0; i < 5; i++) {
        const [mine, partners] = [(shift * 7 + i * 13.13) % 50, (shift * 11 + i * 3.7) % 50];
        const one =
          i % 2 === 0
            ? card({ chosen: 'blend', cost: { accept: partners, blend: mine } })
            : card({
                kind: 'commitment',
                marked: 'wait',
                chosen: 'take',
                net: { take: partners - mine, wait: 0 },
              });
        const [mark, own] = one.comparison!.prices;
        // The stored difference, to the penny, as a reader of the cards would add it.
        expected += Math.round(
          (i % 2 === 0 ? mark.price.currency - own.price.currency : (mark.price.net ?? 0)) * 100
        );
        memory = fileComparison(memory, one, at({ shiftKey }));
        usePartnerProposalStore
          .getState()
          .setProposals([...usePartnerProposalStore.getState().proposals, one]);
      }
    }
    usePartnerProposalStore.getState().setMemory(memory);
    expect(usePartnerProposalStore.getState().proposals).toHaveLength(12);
    const { rows, pence } = tallyRows(usePartnerProposalStore.getState().memory!);
    expect(rows.reduce((sum, { record }) => sum + record.settled, 0)).toBe(50);
    expect(pence).toBe(expected);
    expect(pence).not.toBe(0);
    expect(memory).toMatchObject({ from: 'day-0-morning', to: 'day-3-morning' });
  });
});

describe('the one matter', () => {
  const ends = (memory: PartnerMemory | undefined, report: string, over?: Partial<KindSettings>) =>
    reviewShift(memory!, report, settings(over));

  it('three overrulings in a row, each better, bring one offer, and only at a shift’s end', () => {
    const memory = fileAll([right(), right(), right()])!;
    expect(memory.matter).toBeUndefined();
    // No shift has closed since the record began.
    expect(reviewShift(memory, null, settings()).matter).toBeUndefined();
    const raised = ends(memory, 'shift-1');
    expect(raised.matter).toEqual({
      matter: 'overruled',
      kind: 'intake',
      option: 'blend',
      count: 3,
    });
    // The same closed shift is looked at once.
    expect(ends(raised, 'shift-1')).toBe(raised);
    // Let lapse, it goes at the next shift's end and nothing was agreed.
    const lapsed = ends(raised, 'shift-2');
    expect(lapsed.matter).toBeUndefined();
    expect(lapsed.agreements).toEqual({});
  });

  it('declined, waits for three more, and agreed, marks the answer', () => {
    const raised = ends(fileAll([right(), right(), right()]), 'shift-1');
    const declined = answerOpenMatter(raised, false).memory;
    expect(agreedAnswers(declined)).toBeUndefined();
    expect(ends(declined, 'shift-2').matter).toBeUndefined();
    const two = fileAll([right(), right()], declined);
    expect(ends(two, 'shift-2').matter).toBeUndefined();
    expect(ends(fileAll([right()], two), 'shift-3').matter?.matter).toBe('overruled');

    const agreed = answerOpenMatter(raised, true);
    expect(agreed.setting).toBeUndefined();
    expect(agreedAnswers(agreed.memory)).toEqual({ intake: 'blend' });
  });

  it.each([
    ['two of three', () => [right(), right()]],
    ['a worse one between', () => [right(), right(), wrong(), right()]],
    [
      'another answer between',
      () => [
        right(),
        right(),
        card({ chosen: 'refuse', cost: { accept: 50, blend: 45, refuse: 0 } }),
      ],
    ],
    ['silence between', () => [right(), right(), card({ by: 'partner' }), right()]],
    ['four agreements', () => times(4, () => card())],
    [
      'an instruction’s own marks',
      () => times(5, () => ({ ...right(), instruction: 'quality' as const })),
    ],
    ['one mistake', () => [card({ by: 'partner', alone: true, cost: { accept: 9, blend: 0 } })]],
  ])('raises nothing on %s', (_name, make) => {
    expect(ends(fileAll(make()), 'shift-1', { intake: 'either' }).matter).toBeUndefined();
  });

  it('raises its own mistakes first, and asks to be put back to asking', () => {
    const alone = () =>
      card({
        kind: 'dispatch',
        marked: 'send',
        by: 'partner',
        alone: true,
        cost: { send: 9, hold: 0 },
      });
    const memory = fileAll([right(), right(), right(), alone(), alone()]);
    const raised = ends(memory, 'shift-1', { dispatch: 'decide' });
    expect(raised.matter).toEqual({ matter: 'mistaken', kind: 'dispatch', count: 2 });
    // Two in one shift is two questions; the other waits its turn.
    expect(ends(raised, 'shift-2', { dispatch: 'decide' }).matter?.matter).toBe('overruled');
    const yes = answerOpenMatter(raised, true);
    expect(yes.setting).toEqual({ kind: 'dispatch', value: 'ask' });
    expect(yes.memory.agreements).toEqual({ dispatch: { setting: 'ask' } });
    // Already asked first: there is nothing to put right.
    expect(ends(memory, 'shift-1').matter?.matter).toBe('overruled');
  });

  it('after five agreed answers offers to settle the kind', () => {
    const raised = ends(fileAll(times(5, () => card())), 'shift-1');
    expect(raised.matter).toEqual({ matter: 'together', kind: 'intake', count: 5 });
    expect(answerOpenMatter(raised, true).setting).toEqual({ kind: 'intake', value: 'decide' });
    expect(
      ends(fileAll(times(5, () => card())), 'shift-1', { intake: 'decide' }).matter
    ).toBeUndefined();
  });

  it('an agreed answer that comes out worse twice is raised, and can be dropped', () => {
    const agreed = answerOpenMatter(
      ends(fileAll([right(), right(), right()]), 'shift-1'),
      true
    ).memory;
    const regret = () =>
      card({ marked: 'blend', agreed: 'accept', by: 'partner', cost: { accept: 0, blend: 30 } });
    const once = fileAll([regret()], agreed);
    expect(once!.kinds.intake).toMatchObject({ worse: 1, pence: 6000 });
    expect(ends(once, 'shift-2').matter).toBeUndefined();
    const twice = ends(fileAll([regret()], once), 'shift-2');
    expect(twice.matter).toEqual({
      matter: 'regretted',
      kind: 'intake',
      option: 'blend',
      count: 2,
    });
    expect(answerOpenMatter(twice, false).memory.agreements).toEqual({
      intake: { answer: 'blend' },
    });
    expect(agreedAnswers(answerOpenMatter(twice, true).memory)).toBeUndefined();
  });

  it('a setting the player changes themselves ends what was agreed about it', () => {
    const decided = answerOpenMatter(ends(fileAll(times(5, () => card())), 'shift-1'), true).memory;
    expect(settingChanged(decided, 'intake', 'decide')).toBe(decided);
    expect(settingChanged(decided, 'dispatch', 'ask')).toBe(decided);
    expect(settingChanged(decided, 'intake', 'ask').agreements).toEqual({});
  });
});

describe('the saved memory', () => {
  beforeEach(() => usePartnerProposalStore.getState().reset());

  const full = () => reviewShift(fileAll([right(), right(), right()])!, 'shift-1', settings());

  it('round-trips, and wiping removes all of it and puts agreed settings back', () => {
    const store = usePartnerProposalStore;
    store.getState().setProposals([right()], 1);
    store
      .getState()
      .setMemory(reviewShift(fileAll(times(5, () => card()))!, 'shift-1', settings()));
    store.getState().answerMatter(true);
    expect(store.getState().delegation.intake).toBe('decide');
    const saved = JSON.parse(JSON.stringify(captureSavedProposals()));
    expect(readSavedProposals(saved).memory).toEqual(store.getState().memory);

    store.getState().wipeMemory();
    const after = captureSavedProposals();
    expect(after).not.toHaveProperty('memory');
    expect(after.proposals).toEqual([]);
    expect(after.delegation).toEqual(readSavedProposals(null).delegation);
    expect(after.delegationChosen).toEqual([]);
    expect(after.settledSubjects).toHaveLength(1);
  });

  it('loads a save from before it, and never keeps another game’s', () => {
    usePartnerProposalStore.getState().setMemory(full());
    usePartnerProposalStore.getState().restoreSaved({ proposals: [], sequence: 3 });
    expect(usePartnerProposalStore.getState().memory).toBeUndefined();
    // A new plant session starts its own.
    const other = fileComparison(full(), right(), at({ session: 'another' }))!;
    expect(other.kinds.intake?.settled).toBe(1);
    expect(other.matter).toBeUndefined();
  });

  it('drops what it cannot read and keeps the rest', () => {
    const memory = full();
    expect(readPartnerMemory(JSON.parse(JSON.stringify(memory)))).toEqual(memory);
    for (const damaged of [
      null,
      7,
      [],
      {},
      { ...memory, from: 'yesterday' },
      { ...memory, session: 1 },
    ])
      expect(readPartnerMemory(damaged)).toBeUndefined();
    const read = readPartnerMemory({
      ...memory,
      kinds: { ...memory.kinds, dispatch: { settled: -1 }, toString: {} },
      agreements: { intake: { answer: 'sell', setting: 'never' } },
      matter: { ...memory.matter, option: 'sell' },
    })!;
    expect(read.kinds).toEqual(memory.kinds);
    expect(read.agreements).toEqual({});
    expect(read.matter).toBeUndefined();
  });

  it('stays small: every kind full, with an agreement and a matter, under 3,400 characters', () => {
    const run = { matter: 'overruled' as const, option: 'sign-contract', count: 999 };
    const memory: PartnerMemory = {
      session: 'material-session-0123456789abcdef',
      from: 'day-1000-afternoon',
      to: 'day-9999-afternoon',
      reviewed: 'shift-report-day-9999-afternoon',
      kinds: Object.fromEntries(
        PROPOSAL_KIND_IDS.map((kind) => [
          kind,
          {
            settled: 9999,
            better: 4999,
            worse: 4999,
            pence: -123456789,
            run,
            last: {
              marked: 'sign-contract',
              chosen: 'no-contract',
              best: 'sign-contract',
              ahead: 12345.67,
            },
          },
        ])
      ),
      agreements: Object.fromEntries(
        PROPOSAL_KIND_IDS.map((kind) => [kind, { setting: 'decide', answer: 'sign-contract' }])
      ),
      matter: { ...run, kind: 'commitment' },
    };
    expect(JSON.stringify(memory).length).toBeLessThan(3_400);
  });
});
