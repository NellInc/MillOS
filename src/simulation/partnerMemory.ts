/**
 * What the player and the partner remember of deciding together (findings GW2
 * and FE6): for each kind of card, how its judged comparisons came out, the one
 * matter the partner may raise at a shift's end, and what the two agreed.
 *
 * - Filed once, when a card's comparison is written (partnerProposalRuntime);
 *   a compared card is never compared again, so a reload files nothing twice.
 * - Only records that can name a better answer count (`recordNamesBest`). A
 *   kind whose record states costs alone is left out, or the total would claim
 *   more than the game knows.
 * - It reads only answers given on cards and what the plant then did. It holds
 *   no rating of the player, shows all it holds, and can be wiped.
 * - A matter comes from a run: comparisons one after another that say the same.
 *   Raising a matter, and answering it, both start its kind's run again, so an
 *   offer declined or let lapse waits for new evidence.
 *
 * Bounded by the number of kinds: at most about 320 characters for each,
 * whatever the length of the game. Pure: no store, no clock.
 */
import {
  compareAnswers,
  partnersMark,
  PROPOSAL_KIND_IDS,
  PROPOSAL_KINDS,
  recordNamesBest,
  type PartnerProposal,
  type PricedOption,
  type ProposalKind,
} from './partnerProposals';

/**
 * mistaken: the partner decided alone and its record found another answer better.
 * regretted: the agreed answer ran and the partner's own would have been better.
 * overruled: the player gave another answer than the marked one, and it was better.
 * together: the player took the marked answer, and nothing beat it.
 */
export const MATTERS = ['mistaken', 'regretted', 'overruled', 'together'] as const;
export type MatterId = (typeof MATTERS)[number];
/** Comparisons running that a matter needs. */
export const MATTER_RUN: Record<MatterId, number> = {
  mistaken: 2,
  regretted: 2,
  overruled: 3,
  together: 5,
};

export interface EvidenceRun {
  matter: MatterId;
  /** The answer it is about, for `overruled` and `regretted`: another answer starts another run. */
  option?: string;
  count: number;
}

/** The last judged comparison of a kind, for "How did the last one turn out?". */
export interface LastRecord {
  /** The partner's own answer; the marked one where the player's instruction set it. */
  marked: string;
  chosen: string;
  /** The answer the record ranked above the partner's; null where none was. */
  best: string | null;
  /** What that answer netted more than the partner's, in the ledger's money. */
  ahead: number;
  /** The player's standing instruction marked the card, so the partner judged nothing. */
  instructed?: boolean;
}

export interface KindRecord {
  settled: number;
  /** Cards where the player's own answer ran and was judged better than the partner's, and worse. */
  better: number;
  worse: number;
  /** What the player's own answers netted against the partner's, in hundredths. */
  pence: number;
  run?: EvidenceRun;
  last: LastRecord;
}

/** What was agreed on a kind by answering a matter. */
export interface Agreement {
  setting?: 'ask' | 'decide';
  /** The answer the partner marks from now on. */
  answer?: string;
}

export interface OpenMatter {
  matter: MatterId;
  kind: ProposalKind;
  option?: string;
  count: number;
}

export interface PartnerMemory {
  /** The plant session it belongs to; another session's is dropped. */
  session: string;
  /** The shift windows of the first and the latest comparison filed ("day-0-morning"). */
  from: string;
  to: string;
  /** The newest closed shift already looked at, by report id. */
  reviewed: string | null;
  kinds: Partial<Record<ProposalKind, KindRecord>>;
  agreements: Partial<Record<ProposalKind, Agreement>>;
  matter?: OpenMatter;
}

/** When and where a comparison is filed. */
export interface FiledAt {
  session: string;
  shiftKey: string;
  latestReport: string | null;
}

/** An answer's worth in the ledger's money: its net where it is priced in one, else what it costs. */
const worth = ({ price }: PricedOption): number => {
  const value = price.net ?? -price.currency;
  return Number.isFinite(value) ? value : 0;
};

interface Judged {
  chosen: PricedOption;
  /** The partner's own answer; null where the player's instruction marked the card. */
  own: PricedOption | null;
  marked: PricedOption;
  /** The best answer by the record. */
  best: PricedOption;
}

/** A compared card as its record judged it; null when it says nothing of which answer was better. */
function judgedCard(proposal: PartnerProposal): Judged | null {
  const { comparison, resolution } = proposal;
  if (!comparison || !resolution?.ran || !recordNamesBest(proposal)) return null;
  const priced = (id: string | null | undefined) =>
    comparison.prices.find((option) => option.id === id) ?? null;
  const chosen = priced(comparison.chosenOptionId);
  const marked = priced(proposal.defaultOptionId);
  if (!chosen || !marked) return null;
  const best = comparison.prices.reduce((leader, option) =>
    compareAnswers(proposal.kind, option, leader) < 0 ? option : leader
  );
  return { chosen, marked, own: priced(partnersMark(proposal)), best };
}

/** The run a judged card belongs to; null when it breaks every run. */
function runOf(proposal: PartnerProposal, judged: Judged): Omit<EvidenceRun, 'count'> | null {
  const { chosen, marked, own, best } = judged;
  const by = proposal.resolution!.decidedBy;
  // An instructed card tests the instruction; silence and an agent are nobody's judgement here.
  if (!own || by === 'agent' || by === 'nobody') return null;
  const beaten = compareAnswers(proposal.kind, best, chosen) < 0;
  if (proposal.agreed !== undefined && chosen.id === marked.id)
    return compareAnswers(proposal.kind, own, chosen) < 0
      ? { matter: 'regretted', option: chosen.id }
      : null;
  if (by === 'partner')
    // Decided the moment it was raised: a window left to run out was asked, not decided alone.
    return beaten && proposal.resolution!.atMinute <= proposal.raisedAtMinute + 1e-6
      ? { matter: 'mistaken' }
      : null;
  if (chosen.id === marked.id) return beaten ? null : { matter: 'together' };
  return compareAnswers(proposal.kind, chosen, marked) < 0
    ? { matter: 'overruled', option: chosen.id }
    : null;
}

/** The memory with one newly compared card filed; unchanged when its record names no better answer. */
export function fileComparison(
  memory: PartnerMemory | undefined,
  proposal: PartnerProposal,
  at: FiledAt
): PartnerMemory | undefined {
  const judged = judgedCard(proposal);
  if (!judged) return memory;
  const { chosen, marked, own, best } = judged;
  const kept = memory?.session === at.session ? memory : undefined;
  const before = kept?.kinds[proposal.kind];
  const by = proposal.resolution!.decidedBy;
  // The player's own answer: one they gave, or the one they agreed the partner goes by.
  const yours =
    by === 'operator' || (by === 'partner' && proposal.agreed !== undefined && chosen === marked);
  const against = yours && own && own.id !== chosen.id ? own : null;
  const verdict = against ? compareAnswers(proposal.kind, chosen, against) : 0;
  const run = runOf(proposal, judged);
  const same =
    run && before?.run?.matter === run.matter && before.run.option === run.option
      ? before.run
      : null;
  const partners = own ?? marked;
  const beaten = compareAnswers(proposal.kind, best, partners) < 0;
  const record: KindRecord = {
    settled: (before?.settled ?? 0) + 1,
    better: (before?.better ?? 0) + (verdict < 0 ? 1 : 0),
    worse: (before?.worse ?? 0) + (verdict > 0 ? 1 : 0),
    pence:
      (before?.pence ?? 0) + (against ? Math.round((worth(chosen) - worth(against)) * 100) : 0),
    ...(run ? { run: { ...run, count: (same?.count ?? 0) + 1 } } : {}),
    last: {
      marked: partners.id,
      chosen: chosen.id,
      best: beaten ? best.id : null,
      ahead: beaten ? Math.round((worth(best) - worth(partners)) * 100) / 100 : 0,
      ...(own ? {} : { instructed: true }),
    },
  };
  return {
    session: at.session,
    from: kept?.from ?? at.shiftKey,
    to: at.shiftKey,
    reviewed: kept ? kept.reviewed : at.latestReport,
    kinds: { ...kept?.kinds, [proposal.kind]: record },
    agreements: kept?.agreements ?? {},
    ...(kept?.matter ? { matter: kept.matter } : {}),
  };
}

/**
 * How each kind is settled: asked first, decided alone, or either, card by card
 * (an incident nobody has set, whose default follows the incident).
 */
export type KindSettings = Readonly<Record<ProposalKind, 'ask' | 'decide' | 'either'>>;

function supported(
  memory: PartnerMemory,
  settings: KindSettings,
  matter: MatterId,
  kind: ProposalKind
): OpenMatter | null {
  const run = memory.kinds[kind]?.run;
  if (run?.matter !== matter || run.count < MATTER_RUN[matter]) return null;
  const agreed = memory.agreements[kind]?.answer;
  const stands =
    matter === 'mistaken'
      ? settings[kind] !== 'ask'
      : matter === 'regretted'
        ? agreed === run.option
        : settings[kind] !== 'decide' && (matter === 'together' || agreed !== run.option);
  if (!stands) return null;
  return { matter, kind, count: run.count, ...(run.option ? { option: run.option } : {}) };
}

/** A kind's evidence starts again; the tally and the last record stay. */
function startAgain(memory: PartnerMemory, kind: ProposalKind): PartnerMemory['kinds'] {
  const record = memory.kinds[kind];
  if (!record?.run) return memory.kinds;
  const { run: _used, ...rest } = record;
  return { ...memory.kinds, [kind]: rest };
}

/**
 * At a shift's end: the last shift's matter goes, and the record's strongest
 * takes its place, if any. The partner's own mistakes come first. Unchanged
 * while the newest closed shift has been looked at already.
 */
export function reviewShift(
  memory: PartnerMemory,
  latestReport: string | null,
  settings: KindSettings
): PartnerMemory {
  if (latestReport === memory.reviewed) return memory;
  const { matter: _lapsed, ...rest } = memory;
  const next: PartnerMemory = { ...rest, reviewed: latestReport };
  for (const matter of MATTERS)
    for (const kind of PROPOSAL_KIND_IDS) {
      const found = supported(next, settings, matter, kind);
      if (found) return { ...next, kinds: startAgain(next, kind), matter: found };
    }
  return next;
}

function withAgreement(
  memory: PartnerMemory,
  kind: ProposalKind,
  change: Agreement
): PartnerMemory['agreements'] {
  const { setting, answer } = { ...memory.agreements[kind], ...change };
  const { [kind]: _before, ...others } = memory.agreements;
  if (setting === undefined && answer === undefined) return others;
  return {
    ...others,
    [kind]: { ...(setting ? { setting } : {}), ...(answer !== undefined ? { answer } : {}) },
  };
}

/** The player's answer to the open matter, and the setting it changes, if it does. */
export function answerOpenMatter(
  memory: PartnerMemory,
  yes: boolean
): { memory: PartnerMemory; setting?: { kind: ProposalKind; value: 'ask' | 'decide' } } {
  const { matter: open, ...rest } = memory;
  if (!open) return { memory };
  const { kind, matter, option } = open;
  const settled: PartnerMemory = { ...rest, kinds: startAgain(memory, kind) };
  if (!yes) return { memory: settled };
  if (matter === 'overruled' || matter === 'regretted')
    return {
      memory: {
        ...settled,
        agreements: withAgreement(memory, kind, {
          answer: matter === 'overruled' ? option : undefined,
        }),
      },
    };
  const value = matter === 'mistaken' ? 'ask' : 'decide';
  return {
    memory: { ...settled, agreements: withAgreement(memory, kind, { setting: value }) },
    setting: { kind, value },
  };
}

/** The player set a kind themselves: a different setting agreed before no longer stands, nor an offer about it. */
export function settingChanged(
  memory: PartnerMemory,
  kind: ProposalKind,
  value: string
): PartnerMemory {
  const agreed = memory.agreements[kind]?.setting;
  const moot = memory.matter?.kind === kind && memory.matter.matter !== 'regretted';
  if (!moot && (agreed === undefined || agreed === value)) return memory;
  const { matter, ...rest } = memory;
  return {
    ...rest,
    agreements:
      agreed !== undefined && agreed !== value
        ? withAgreement(memory, kind, { setting: undefined })
        : memory.agreements,
    ...(matter && !moot ? { matter } : {}),
  };
}

/** The agreed answer is dropped: the partner goes back to its own judgement on this kind. */
export function dropAgreedAnswer(memory: PartnerMemory, kind: ProposalKind): PartnerMemory {
  if (memory.agreements[kind]?.answer === undefined) return memory;
  const { matter, ...rest } = memory;
  const moot = matter?.kind === kind && matter.matter === 'regretted';
  return {
    ...rest,
    kinds: startAgain(memory, kind),
    agreements: withAgreement(memory, kind, { answer: undefined }),
    ...(matter && !moot ? { matter } : {}),
  };
}

/** The answers agreed, by kind, as a new card marks them (PlantWorld.agreements). */
export function agreedAnswers(
  memory: PartnerMemory | undefined
): Partial<Record<ProposalKind, string>> | undefined {
  if (!memory) return undefined;
  const answers = Object.entries(memory.agreements).flatMap(([kind, agreement]) =>
    agreement?.answer !== undefined ? [[kind, agreement.answer] as const] : []
  );
  return answers.length > 0 ? Object.fromEntries(answers) : undefined;
}

/** The table's rows, in the order the settings list the kinds, and the money in all. */
export function tallyRows(memory: PartnerMemory): {
  rows: { kind: ProposalKind; record: KindRecord }[];
  pence: number;
} {
  const rows = PROPOSAL_KIND_IDS.flatMap((kind) => {
    const record = memory.kinds[kind];
    return record ? [{ kind, record }] : [];
  });
  return { rows, pence: rows.reduce((sum, { record }) => sum + record.pence, 0) };
}

// ---------------------------------------------------------------------------
// The saved memory: tolerant reading
// ---------------------------------------------------------------------------

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const isShiftKey = (value: unknown): value is string =>
  typeof value === 'string' && /^day-\d{1,7}-(morning|afternoon|night)$/.test(value);
const isOption = (kind: ProposalKind, value: unknown): value is string =>
  typeof value === 'string' && PROPOSAL_KINDS[kind].optionIds.includes(value);

/** A run or a matter: its evidence, its answer where it is about one, and its count. */
function readRun(kind: ProposalKind, value: unknown): EvidenceRun | null {
  if (!isRecord(value) || !isCount(value.count) || value.count === 0) return null;
  const matter = MATTERS.find((id) => id === value.matter);
  if (!matter) return null;
  if (matter !== 'overruled' && matter !== 'regretted') return { matter, count: value.count };
  return isOption(kind, value.option) ? { matter, option: value.option, count: value.count } : null;
}

function readKind(kind: ProposalKind, value: unknown): KindRecord | null {
  if (!isRecord(value) || !isRecord(value.last)) return null;
  const { settled, better, worse, pence, last } = value;
  if (!isCount(settled) || !isCount(better) || !isCount(worse)) return null;
  if (settled === 0 || better + worse > settled || !Number.isSafeInteger(pence)) return null;
  if (!isOption(kind, last.marked) || !isOption(kind, last.chosen)) return null;
  const run = readRun(kind, value.run);
  return {
    settled,
    better,
    worse,
    pence: pence as number,
    ...(run ? { run } : {}),
    last: {
      marked: last.marked,
      chosen: last.chosen,
      best: isOption(kind, last.best) ? last.best : null,
      ahead: typeof last.ahead === 'number' && Number.isFinite(last.ahead) ? last.ahead : 0,
      ...(last.instructed === true ? { instructed: true } : {}),
    },
  };
}

/** A saved memory; undefined when there is none, or this build cannot read it. */
export function readPartnerMemory(value: unknown): PartnerMemory | undefined {
  if (!isRecord(value) || typeof value.session !== 'string') return undefined;
  if (!isShiftKey(value.from) || !isShiftKey(value.to)) return undefined;
  const memory: PartnerMemory = {
    session: value.session,
    from: value.from,
    to: value.to,
    reviewed: typeof value.reviewed === 'string' ? value.reviewed : null,
    kinds: {},
    agreements: {},
  };
  for (const kind of PROPOSAL_KIND_IDS) {
    const record = isRecord(value.kinds) ? readKind(kind, value.kinds[kind]) : null;
    if (record) memory.kinds[kind] = record;
    const agreement = isRecord(value.agreements) ? value.agreements[kind] : undefined;
    if (!isRecord(agreement)) continue;
    const setting =
      agreement.setting === 'ask' || agreement.setting === 'decide' ? agreement.setting : undefined;
    const answer = isOption(kind, agreement.answer) ? agreement.answer : undefined;
    memory.agreements = withAgreement(memory, kind, { setting, answer });
  }
  const matter = value.matter;
  if (isRecord(matter)) {
    const kind = PROPOSAL_KIND_IDS.find((id) => id === matter.kind);
    const run = kind ? readRun(kind, matter) : null;
    if (kind && run) memory.matter = { ...run, kind };
  }
  return memory;
}
