/**
 * Finished chronicles (CS2): a small record of each, kept when the next charter
 * replaces it. It holds ids and figures, never words, so its title, rank and
 * epilogue read in the language shown now. The latest KEPT_CHRONICLES are kept.
 */
import { currentScore, type ChronicleState } from './engine';
import {
  epilogueSlides,
  isEpilogueSection,
  readEpilogueSlide,
  type EpilogueFacts,
  type EpilogueSlideRef,
} from './epilogue';
import { isEpilogueKey } from './epilogue.messages';
import { BRIEFS } from './governance';
import { ERAS, improvementById } from './plans';
import { CHARACTERS, millCharacter } from './record';
import { RANKS } from './scoring';
import { MEDAL_POINTS, TRIALS } from './trials';
import type { BriefId, EraId, Leaning, Medal, TrialId } from './types';
import { readCharterChoice, type CharterChoice } from './valley';

export const KEPT_CHRONICLES = 12;

export interface KeptChronicle {
  /** The valley's number (the charter seed). */
  seed: number;
  /** Campaign minute the last shift closed; with the seed it names the run. */
  endedAt: number | null;
  charter: CharterChoice;
  score: number;
  /** The rank's canonical title (scoring.ts RANKS). */
  rank: string;
  /** What the mill came to be called, as its leaning (record.ts CHARACTERS). */
  character: Leaning | 'steady';
  era: EraId;
  medals: { trial: TrialId; medal: Medal }[];
  /** Recovery-challenge medals, in the order won. */
  recoveryMedals: Medal[];
  epilogue: EpilogueSlideRef[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const has = (table: object, key: unknown): key is string =>
  typeof key === 'string' && Object.prototype.hasOwnProperty.call(table, key);
const isMedal = (value: unknown): value is Medal => has(MEDAL_POINTS, value);
const isTrial = (value: unknown): value is TrialId => TRIALS.some((trial) => trial.id === value);
const isEra = (value: unknown): value is EraId => ERAS.some((era) => era.id === value);
const isCharacter = (value: unknown): value is Leaning | 'steady' => has(CHARACTERS, value);
const isBrief = (value: unknown): value is BriefId => BRIEFS.some((brief) => brief.id === value);
const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

/** The record of an ended chronicle, or null when there is none to keep. */
export function keepChronicle(state: ChronicleState): KeptChronicle | null {
  const charter = readCharterChoice(state.charter);
  if (state.status !== 'ended' || !state.charter || !charter) return null;
  const score = state.finalScore ?? currentScore(state);
  return readKeptChronicle({
    seed: state.charter.seed,
    endedAt: state.lastReportEndedAt,
    charter,
    score: score.total,
    rank: score.rank,
    character: millCharacter(state).leaning,
    era: state.era,
    medals: state.trials.flatMap(({ id, phase, medal }) =>
      phase === 'passed' && medal ? [{ trial: id, medal }] : []
    ),
    recoveryMedals: state.challengeMedals.map(({ medal }) => medal),
    epilogue: epilogueSlides(state),
  });
}

/** Whether the list already holds this ended chronicle. */
export function isKept(kept: readonly KeptChronicle[], state: ChronicleState): boolean {
  return kept.some(
    (entry) => entry.seed === state.charter?.seed && entry.endedAt === state.lastReportEndedAt
  );
}

export function addKept(
  kept: readonly KeptChronicle[],
  entry: KeptChronicle | null
): KeptChronicle[] {
  return entry ? [...kept, entry].slice(-KEPT_CHRONICLES) : [...kept];
}

function readFacts(value: unknown): EpilogueFacts | undefined {
  if (!isRecord(value)) return undefined;
  return {
    ...(isCharacter(value.character) ? { character: value.character } : {}),
    ...(isCount(value.standing) ? { standing: value.standing } : {}),
    ...(value.suspended === true ? { suspended: true } : {}),
    ...(isCount(value.partner) ? { partner: value.partner } : {}),
    ...(isCount(value.total) ? { total: value.total } : {}),
    ...(isBrief(value.brief) ? { brief: value.brief } : {}),
    ...(isEra(value.era) ? { era: value.era } : {}),
    ...(isTrial(value.trial) ? { trial: value.trial } : {}),
    ...(isMedal(value.medal) ? { medal: value.medal } : {}),
    ...(typeof value.plan === 'string' && improvementById(value.plan) ? { plan: value.plan } : {}),
  };
}

/** A saved epilogue line, or null when this build cannot say it in full. */
function readSlide(value: unknown): EpilogueSlideRef | null {
  if (!isRecord(value) || !isEpilogueSection(value.id) || !isEpilogueKey(value.text)) return null;
  const facts = readFacts(value.facts);
  const slide: EpilogueSlideRef = { id: value.id, text: value.text, ...(facts ? { facts } : {}) };
  // A fact the line names and the record lacks would show as a bare {name}.
  return /\{\w+\}/.test(readEpilogueSlide(slide, 'en').text) ? null : slide;
}

/** One saved record, checked field by field, or null when it is not one. */
export function readKeptChronicle(value: unknown): KeptChronicle | null {
  if (!isRecord(value)) return null;
  const charter = readCharterChoice(value.charter);
  if (
    !charter ||
    !isCount(value.seed) ||
    !isCount(value.score) ||
    !RANKS.some((rank) => rank.title === value.rank) ||
    !isCharacter(value.character) ||
    !isEra(value.era)
  )
    return null;
  const list = (field: unknown): unknown[] => (Array.isArray(field) ? field : []);
  return {
    seed: value.seed,
    endedAt:
      typeof value.endedAt === 'number' && Number.isFinite(value.endedAt) ? value.endedAt : null,
    charter,
    score: value.score,
    rank: value.rank as string,
    character: value.character,
    era: value.era,
    medals: list(value.medals).flatMap((entry) =>
      isRecord(entry) && isTrial(entry.trial) && isMedal(entry.medal)
        ? [{ trial: entry.trial, medal: entry.medal }]
        : []
    ),
    recoveryMedals: list(value.recoveryMedals).filter(isMedal),
    epilogue: list(value.epilogue).flatMap((entry) => readSlide(entry) ?? []),
  };
}

/** The saved list: every entry checked, one that is not a record dropped, the latest kept. */
export function readKeptChronicles(value: unknown): KeptChronicle[] {
  return Array.isArray(value)
    ? value.flatMap((entry) => readKeptChronicle(entry) ?? []).slice(-KEPT_CHRONICLES)
    : [];
}
