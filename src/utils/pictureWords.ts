/**
 * The words on a result picture (finding FH7): what an ended Chronicle or a
 * closed shift came to, for somebody who has never played. Every fact is read
 * from the ended Chronicle or the saved report, in the language active now; a
 * fact the record does not hold is left out, never guessed.
 *
 * Pure. resultPicture.ts sets these words, and the same words go with the
 * picture as text when it is shared.
 * Working if a reader can say from them what the player did, or that the AI
 * partner did it all.
 */
import {
  EPILOGUE_SECTIONS,
  epilogueSlides,
  GOVERNANCE_EPILOGUE_SECTIONS,
  readEpilogueSlide,
  SEASON_EPILOGUE_SECTIONS,
} from '../chronicle/epilogue';
import type { ChronicleState } from '../chronicle/engine';
import {
  conditionMet,
  ENGINE_MARKS,
  isFiledOutcome,
  localizedMarkLabel,
  localizedMillCharacter,
  recordEntries,
} from '../chronicle/record';
import type { DecisionMark } from '../chronicle/types';
import {
  createTranslator,
  formatFixed,
  formatGrouped,
  getLocale,
  upperFirst,
  type Locale,
  type Translator,
} from '../i18n';
import { buyerName } from '../simulation/capacityProposal.messages';
import { recordNamesBest, type PartnerProposal } from '../simulation/partnerProposals';
import { optionName, proposalSubject } from '../simulation/partnerProposalText';
import {
  hasNoCommitment,
  nothingDueYet,
  proposalRecordText,
  shiftMargin,
} from '../simulation/shiftReview';
import type { ProposalRecord, ShiftOrderOutcome } from '../simulation/shiftReview';
import { customerDisplayName } from '../stores/customerNames';
import type { ShiftCampaignReport, ShiftChoice } from '../stores/operationsCampaignStore';
import { pictureWordsMessages } from './pictureWords.messages';

/** One thing done, and how it turned out where the record says. */
export interface PictureDeed {
  did: string;
  then?: string;
}

export interface PictureWords {
  /** What this is, in one line. */
  intro: string;
  /** The result: the largest words on the picture. */
  headline: string;
  /** The facts under it, the first the most prominent. */
  lines: string[];
  /** Whose deeds the last lines are; absent when they say so themselves. */
  heading?: string;
  /** At most MAX_DEEDS, the most telling first. The picture sets what fits, whole. */
  deeds: PictureDeed[];
  site: string;
}

const MAX_DEEDS = 3;
/** An epilogue line longer than this is told by its first sentence, which stands alone. */
const LONG_LINE = 150;

/** The picture's words as text, for sharing beside it. */
export function pictureText(words: PictureWords): string {
  return [
    words.intro,
    words.headline,
    ...words.lines,
    ...(words.heading ? [`${words.heading}:`] : []),
    ...words.deeds.map(({ did, then }) => (then ? `${closed(did)} ${then}` : closed(did))),
    words.site,
  ].join('\n');
}

const closed = (line: string) => (/[.!?”]$/.test(line) ? line : `${line}.`);

const told = (text: string) =>
  text.length <= LONG_LINE ? text : (/^.*?[.!?](?=\s|$)/.exec(text)?.[0] ?? text);

// ---------------------------------------------------------------------------
// An ended Chronicle
// ---------------------------------------------------------------------------

/**
 * The player's own rulings with what the epilogue says came of each, then those
 * it does not mention. Where the standby cover stood is told last: it is the
 * least of them. A ruling the partner made, one that lapsed and one the engine
 * filed are nobody's choice here.
 */
function chronicleDeeds(state: ChronicleState, locale: Locale): PictureDeed[] {
  const own = recordEntries(state).filter(
    (mark) => mark.actor === 'player' && !ENGINE_MARKS.includes(mark.id) && !isFiledOutcome(mark)
  );
  if (own.length === 0) return [];
  const slides = epilogueSlides(state);
  const outcomes = new Map<DecisionMark['id'], string>();
  const sections = [
    ...EPILOGUE_SECTIONS.filter((section) => section.id !== 'cover'),
    ...GOVERNANCE_EPILOGUE_SECTIONS,
    ...SEASON_EPILOGUE_SECTIONS,
    ...EPILOGUE_SECTIONS.filter((section) => section.id === 'cover'),
  ];
  for (const section of sections) {
    const shown = slides.find((slide) => slide.id === section.id);
    const met = section.slides.find((slide) => conditionMet(state, slide.when));
    if (!shown || !met) continue;
    const named = [...(met.when.marks?.all ?? []), ...(met.when.marks?.any ?? [])];
    const mark = own.find((entry) => named.includes(entry.id));
    if (mark && !outcomes.has(mark.id))
      outcomes.set(mark.id, told(readEpilogueSlide(shown, locale).text));
  }
  return [
    ...[...outcomes].map(([id, then]) => ({ did: localizedMarkLabel(id), then })),
    ...own
      .filter((mark) => !outcomes.has(mark.id))
      .map((mark) => ({ did: localizedMarkLabel(mark.id) })),
  ].slice(0, MAX_DEEDS);
}

/** An ended Chronicle. `result` is its score and rank, worded as the ending words them. */
export function chroniclePictureWords(state: ChronicleState, result: string): PictureWords {
  const locale = getLocale();
  const t = createTranslator(pictureWordsMessages, locale);
  const deeds = chronicleDeeds(state, locale);
  // Nothing was the player's: who decided instead, and how far the mill grew.
  const others = epilogueSlides(state)
    .filter((slide) => slide.id === 'partner' || slide.id === 'era')
    .map((slide) => ({ did: told(readEpilogueSlide(slide, locale).text) }));
  return {
    intro: t('intro'),
    headline: upperFirst(localizedMillCharacter(state).title),
    lines: [
      t('valleyName', { shifts: formatFixed(state.shift, 0, locale), n: state.shift }),
      result,
    ],
    ...(deeds.length ? { heading: t('choices') } : {}),
    deeds: deeds.length ? deeds : others,
    site: t('site'),
  };
}

// ---------------------------------------------------------------------------
// A closed shift
// ---------------------------------------------------------------------------

type Say = Translator<(typeof pictureWordsMessages)['en']>;
type PlainKey = {
  [K in keyof (typeof pictureWordsMessages)['en']]: (typeof pictureWordsMessages)['en'][K] extends string
    ? K
    : never;
}[keyof (typeof pictureWordsMessages)['en']];

const hasWords = (key: string): key is PlainKey =>
  Object.prototype.hasOwnProperty.call(pictureWordsMessages.en, key);
const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const text = (value: unknown) => (typeof value === 'string' ? value : '');

/** An answered question, whether or not its hour's comparison is in yet. */
type Answer = Pick<ProposalRecord, 'kind' | 'resolution'> & {
  facts: ProposalRecord['facts'] | PartnerProposal['facts'];
};

/** What an answer comes to in money: its net, or what it costs. As decisionAtStake reads it. */
const worth = (price: { net?: number; currency: number }) => price.net ?? -price.currency;

/** How far apart the answers to one question were in money: the larger, the more it mattered. */
function stake(record: ProposalRecord): number {
  const values = record.comparison.prices.map(({ price }) => worth(price)).filter(finite);
  return values.length ? Math.max(...values) - Math.min(...values) : 0;
}

/** What the player answered, in plain words. */
function didText(record: Answer, t: Say, locale: Locale): string {
  const { kind, resolution } = record;
  const facts = record.facts as unknown as Record<string, unknown>;
  const option = optionName(kind, resolution.optionId, locale);
  const key = `${kind}:${resolution.optionId}`;
  if (hasWords(key))
    return t(key, {
      machine: text(facts.machineName),
      customer: customerDisplayName(text(facts.customer)),
      buyer: buyerName(text(facts.buyer), locale),
    });
  const subject = proposalSubject(record as unknown as PartnerProposal, locale);
  return t(kind === 'incident' ? 'incident' : 'other', { option, subject });
}

/**
 * How an answer turned out, from the record's own comparison an hour on, or
 * null where the record names no better answer. An amount is given only when the
 * money agrees with the verdict: some kinds put lateness or quality first.
 */
function thenText(record: ProposalRecord, t: Say, locale: Locale): string | undefined {
  const { kind, resolution, comparison } = record;
  if (!resolution.ran) return t('couldNot');
  const price = (id: string | null) => comparison.prices.find((priced) => priced.id === id)?.price;
  const amountText = (amount: number) => formatGrouped(Math.round(amount), undefined, locale);
  if (kind === 'capacity') {
    const net = price('sign-contract')?.net;
    if (!finite(net)) return undefined;
    const signed = resolution.optionId === 'sign-contract';
    return t(
      net > 0
        ? signed
          ? 'contractPaid'
          : 'contractWouldPay'
        : signed
          ? 'contractMissed'
          : 'contractWouldMiss',
      { amount: amountText(Math.abs(net)) }
    );
  }
  const best = comparison.bestOptionId;
  const proposal = record as unknown as PartnerProposal;
  const chosen = price(resolution.optionId);
  if (best === null || !chosen || !recordNamesBest(proposal)) return undefined;
  const won = best === resolution.optionId;
  if (won && comparison.prices.length > 2) return t('best');
  const otherId = won
    ? comparison.prices.find((priced) => priced.id !== resolution.optionId)?.id
    : best;
  const other = otherId && price(otherId);
  if (!otherId || !other) return undefined;
  const gain = (won ? 1 : -1) * (worth(chosen) - worth(other));
  const params = { other: optionName(kind, otherId, locale) };
  return gain >= 1
    ? t(won ? 'betterBy' : 'worseBy', { ...params, amount: amountText(gain) })
    : t(won ? 'better' : 'worse', params);
}

/** A choice that reached the log without a question: a repair, a hold, a stop. */
function loggedDeed(choice: ShiftChoice, answers: readonly Answer[], t: Say): string | null {
  switch (choice.wording?.key) {
    // Told from its question above, or a setting of the clock, not of the mill.
    case 'proposalRecord':
      return null;
    case 'operatorAction': {
      const { action } = choice.wording;
      if (action.kind === 'pace') return null;
      // A service asked for on its card is logged as done as well: told once.
      if (
        'machine' in action &&
        answers.some(({ facts }) => 'machineName' in facts && facts.machineName === action.machine)
      )
        return null;
      break;
    }
    case 'logProgrammeAccepted':
      return answers.some(({ kind }) => kind === 'programme' || kind === 'commitment')
        ? null
        : t('programme:accept');
    case 'logProgrammeLarger':
      return answers.some(({ kind }) => kind === 'size') ? null : t('size:larger-programme');
  }
  return choice.message.replace(/\.$/, '') || null;
}

function shiftDeeds(
  report: ShiftCampaignReport,
  settled: readonly PartnerProposal[],
  t: Say,
  locale: Locale
): Pick<PictureWords, 'heading' | 'deeds'> {
  const records = (Array.isArray(report.proposals) ? report.proposals : []).filter(
    // The review's own reader: a record it cannot word is left out here too.
    (record) => proposalRecordText(record, locale) !== null
  );
  const answered = records.filter((record) => record.resolution.decidedBy === 'operator');
  // Answered in the shift's last hour, so its comparison falls in the next one's
  // report: still the player's answer, with nothing yet to say of how it went.
  const waiting: Answer[] = settled.flatMap((proposal) =>
    proposal.resolution?.decidedBy === 'operator' &&
    !proposal.comparison &&
    proposal.resolution.atMinute > report.startedAtMinute &&
    proposal.resolution.atMinute <= report.endedAtMinute
      ? { kind: proposal.kind, facts: proposal.facts, resolution: proposal.resolution }
      : []
  );
  const choices = Array.isArray(report.choices) ? report.choices : [];
  const answers: Answer[] = [...answered, ...waiting];
  const logged = choices
    .filter((choice) => choice.actor === 'operator')
    .flatMap((choice) => loggedDeed(choice, answers, t) ?? []);
  const deeds: PictureDeed[] = [
    ...[...answered]
      .sort((a, b) => stake(b) - stake(a))
      .map((record) => {
        const then = thenText(record, t, locale);
        return { did: didText(record, t, locale), ...(then ? { then } : {}) };
      }),
    ...waiting.map((answer) => ({
      did: didText(answer, t, locale),
      ...(answer.resolution.ran ? {} : { then: t('couldNot') }),
    })),
    ...[...new Set(logged)].map((did) => ({ did })),
  ].slice(0, MAX_DEEDS);
  if (deeds.length) return { heading: t('choices'), deeds };
  // A report from before choices were kept apart cannot say who decided.
  if (!Array.isArray(report.choices)) return { deeds: [] };
  const agent =
    records.some((record) => record.resolution.decidedBy === 'agent') ||
    choices.some((choice) => choice.actor === 'agent');
  return {
    deeds: [
      { did: t(agent ? 'agentRan' : 'partnerRan') },
      ...(report.findings?.length ? [{ did: t('walked') }] : []),
    ],
  };
}

const onTime = (order: ShiftOrderOutcome) =>
  order.completedAtMinute !== null && order.completedAtMinute <= order.dueAtMinute + 1e-6;

/** The orders in one line: how many, for whom, and whether on time. */
function orderLines(report: ShiftCampaignReport, t: Say, locale: Locale): string[] {
  const outcomes = report.orderOutcomes ?? [];
  const done = outcomes.filter((order) => !order.forfeit && order.completedAtMinute !== null);
  const lost = outcomes.filter((order) => order.forfeit).length;
  const overdue = outcomes.filter(
    (order) =>
      !order.forfeit &&
      order.completedAtMinute === null &&
      report.endedAtMinute > order.dueAtMinute + 1e-6
  ).length;
  const lines: string[] = [];
  if (done.length) {
    const buyers = [...new Set(done.map((order) => customerDisplayName(order.customer)))];
    const late = done.filter((order) => !onTime(order)).length;
    lines.push(
      done.length === 1
        ? t('oneOrder', { customer: buyers[0], late })
        : t('orders', {
            orders: formatFixed(done.length, 0, locale),
            buyers: formatFixed(buyers.length, 0, locale),
            customer: buyers.length === 1 ? buyers[0] : '',
            late,
            all: done.length,
          })
    );
  } else if (
    report.gradeBasis &&
    (hasNoCommitment(report.gradeBasis) || nothingDueYet(report.gradeBasis))
  )
    lines.push(t('noneDue'));
  else if (outcomes.length && !lost && !overdue) lines.push(t('noneFinished'));
  const missed = [
    ...(lost ? [t('lost', { count: lost })] : []),
    ...(overdue ? [t('overdue', { count: overdue })] : []),
  ];
  if (missed.length) lines.push(missed.join(', '));
  return lines;
}

/**
 * The newest closed shift, from its saved report. `settled` is the partner's
 * record as it stands (partnerProposalStore), which alone knows of an answer
 * whose comparison is still to come: without it a shift the player answered in
 * its last hour would read as the partner's.
 */
export function shiftPictureWords(
  report: ShiftCampaignReport,
  settled: readonly PartnerProposal[] = []
): PictureWords {
  const locale = getLocale();
  const t = createTranslator(pictureWordsMessages, locale);
  const kg = Math.round(report.metrics?.dispatchedKg);
  const window = /^day-(\d+)-(morning|afternoon|night)$/.exec(report.shiftKey);
  const net =
    report.metrics && finite(report.metrics.revenue)
      ? Math.round(shiftMargin(report.metrics))
      : null;
  const facts = [
    window
      ? t('dayShift', { day: formatFixed(Number(window[1]) + 1, 0, locale), shift: window[2] })
      : report.shiftLabel,
    ...(report.grade ? [t('grade', { grade: report.grade })] : []),
    ...(net === null
      ? []
      : [
          t(net > 0 ? 'netMade' : net < 0 ? 'netLost' : 'netEven', {
            amount: formatGrouped(Math.abs(net), undefined, locale),
          }),
        ]),
  ];
  return {
    intro: t('intro'),
    headline:
      kg > 0 ? t('delivered', { kg: formatGrouped(kg, undefined, locale) }) : t('deliveredNothing'),
    // The dot stays with the word before it, so no line starts with one.
    lines: [...orderLines(report, t, locale), facts.join('\u00a0· ')],
    ...shiftDeeds(report, settled, t, locale),
    site: t('site'),
  };
}
