import type {
  ObjectionKind,
  PracticeId,
  SurplusDestination,
  WorkplaceActions,
  WorkplaceComparison,
  WorkplaceMode,
  WorkplacePlan,
  WorkplaceReadiness,
  WorkplaceState,
  WorkplaceTransitionResult,
  WorkplaceMission,
  WorkplaceMissionObservation,
  WorkplaceSampleReading,
  WorkplaceCampaign,
  WorkplaceCheckId,
  ImprovementId,
} from '../types/workplace';
import {
  CAMPAIGN_SHIFTS,
  WORKPLACE_PROFILES,
  WORKPLACE_CHECKS,
  campaignRecord,
  campaignTotals,
  campaignComplete,
  checksPassed,
  requiredChecks,
  campaignOutcomes,
  campaignStory,
  validWorkplaceMission,
  MANAGEMENT_APPROACHES,
  CAMPAIGN_PRESSURES,
  pressureObjectionText,
  campaignRelationship,
  validRelationshipEvents,
  restoreRelationshipEvents,
  shiftResumable,
  campaignShiftPause,
  campaignDraw,
  campaignPressure,
  mondayMinute,
  mondayHolds,
  validMondaySample,
  seasonDraw,
  validSeasonDraw,
  seasonEnded,
  sobrasSettlement,
  reserveFunds,
  chairBreaksTie,
  reserveLeft,
  qualifiedToCover,
  shiftAbsentee,
  ABSENCE_MINUTES,
  seasonHadOperatingLoss,
  seasonSobrasPool,
  RESERVE_FUND_SHARE,
  FATES_SHARE,
  type AuthoredRefusalKey,
} from './workplaceCampaign';

import {
  HANDOFF_ARRANGEMENTS,
  IMPROVEMENT_CHALLENGES,
  IMPROVEMENT_VERDICTS,
  MAX_IMPROVEMENT_CYCLES,
  freshImprovementTerms,
  improvementTerms,
  improvementArrangement,
  improvementCost,
  improvementCapacity,
  improvementForecast,
  improvementReviewWinner,
  improvementObligations,
  improvementSummary,
  workplaceMission,
  HANDOFF_EPISODES,
  HANDOFF_EPISODE_ANSWERS,
  HANDOFF_EPISODE_CHOICES,
  retainedArrangements,
  validArrangementsInPlace,
  validImprovementEpisode,
} from './workplaceImprovement';
import { displayAdviceText, validPackingAdvice } from './workplaceAdvice';
import {
  LOCALES,
  createTranslator,
  formatFixed,
  formatGrouped,
  getLocale,
  translate,
  type Locale,
  type Translator,
} from '../i18n';
import {
  WORKPLACE_ENGINE_CATALOG,
  bilateralWorkplaceMessages,
} from './bilateralWorkplace.messages';
import { workplaceCampaignMessages } from './workplaceCampaign.messages';
import { LEGACY_PT_RECEIPT_FUNCTIONS, LEGACY_PT_RECEIPTS } from './workplaceLegacyReceipts';
import type { KeyedLine } from '../i18n/alertCopy';

// Copy resolves on read (getters), so a language change reaches every importer.
const wm = bilateralWorkplaceMessages;
/** An engine refusal: a key whose copy takes no params. */
type EngineReasonKey = {
  [K in keyof typeof wm.en]: (typeof wm.en)[K] extends string ? K : never;
}[keyof typeof wm.en];
// Record sentinels stay English in state: workplaceImprovement.ts and
// workplaceFairness.ts match their prefixes. displayEventDetail() renders them
// in the active language.
const BALLOT_DECLINED_DETAIL = wm.en.evBallotDeclined;
const RELOAD_SAFETY_DETAIL = wm.en.evReloadSafety;
// A campaign shift an E-stop, a drill or an objection paused (shiftResumable).
const SAFETY_PAUSE_DETAIL = wm.en.settleEmergencyPaused;
const OBJECTION_PAUSE_DETAIL = wm.en.settleObjectionPaused;
/** A campaign shift pauses where a standalone exercise or a handoff ends. */
const pausesCampaign = (s: WorkplaceState) => !!s.campaign && !s.improvement;

/**
 * Receipts and review reasons are written in the language active when they
 * were recorded. Every fixed sentence (no placeholders) of the two catalogues
 * that write them, in either language, maps back to its key, so a receipt is
 * shown in the language active now. Working if switching language rewrites a
 * recorded "Plan approved; ..." and an archived reload reason.
 */
let recordedSentences: Map<string, { table: 'workplace' | 'campaign'; key: string }> | null = null;
function recordedSentence(detail: string): string | null {
  if (!recordedSentences) {
    recordedSentences = new Map();
    const tables = [
      ['workplace', bilateralWorkplaceMessages],
      ['campaign', workplaceCampaignMessages],
    ] as const;
    for (const [table, catalog] of tables)
      for (const entries of [
        ...LOCALES.map((locale) => Object.entries(catalog[locale])),
        LEGACY_PT_RECEIPTS[table],
      ])
        for (const [key, value] of entries) {
          if (typeof value !== 'string') continue;
          // '{id}: sentence' templates record a machine id, then fixed text.
          const sentence = /^\{\w+\}: ([^{}]+)$/.exec(value)?.[1] ?? value;
          if (sentence.length >= 20 && !sentence.includes('{'))
            recordedSentences.set(sentence, { table, key });
        }
  }
  // A pressure repair or a templated receipt is recorded as `${id}: ${sentence}`.
  const split = /^([\w-]+): (.+)$/s.exec(detail);
  const [head, sentence] = recordedSentences.has(detail)
    ? [null, detail]
    : split && recordedSentences.has(split[2])
      ? [split[1], split[2]]
      : [null, ''];
  const hit = recordedSentences.get(sentence);
  if (!hit) return null;
  const catalog =
    hit.table === 'workplace' ? bilateralWorkplaceMessages : workplaceCampaignMessages;
  const value = (catalog[getLocale()] as Record<string, unknown>)[hit.key];
  if (typeof value !== 'string') return null;
  const text = /^\{\w+\}: ([^{}]+)$/.exec(value)?.[1] ?? value;
  if (head === null) return text;
  const pressure = CAMPAIGN_PRESSURES.find((item) => item.id === head);
  return pressure ? labelledReceipt(pressure.title, text) : `${head}: ${text}`;
}

/** A receipt opened by its label; a question label is followed by its answer. */
function labelledReceipt(label: string, rest: string): string {
  return label.endsWith('?')
    ? `${label} ${rest.charAt(0).toLocaleUpperCase(getLocale())}${rest.slice(1)}`
    : `${label}: ${rest}`;
}

/** A number written in one language, written in another; null when it is not a number. */
function recordedNumber(value: string, from: Locale, to: Locale): string | null {
  const number =
    from === 'en'
      ? /^-?\d+(\.\d+)?$/.test(value)
        ? value
        : null
      : /^-?\d{1,3}(\.\d{3})*(,\d+)?$/.test(value)
        ? value.replace(/\./g, '').replace(',', '.')
        : null;
  return number === null
    ? null
    : formatFixed(Number(number), number.split('.')[1]?.length ?? 0, to);
}

const RECORD_ID_KEYS: Record<string, Record<string, EngineReasonKey>> = {
  decision: {
    'keep-target': 'recordDecisionKeepTarget',
    renegotiate: 'recordDecisionRenegotiate',
    inspect: 'recordDecisionInspect',
    'skip-inspection': 'recordDecisionSkipInspection',
    'protect-refusal': 'recordDecisionProtectRefusal',
    'penalize-refusal': 'recordDecisionPenalizeRefusal',
  },
  verdict: {
    adopt: 'recordVerdictAdopt',
    amend: 'recordVerdictAmend',
    stop: 'recordVerdictStop',
  },
  kind: {
    forecast: 'recordChallengeForecast',
    cost: 'recordChallengeCost',
    qualification: 'recordChallengeQualification',
  },
  destination: {
    members: 'recordDestinationMembers',
    reserve: 'recordDestinationReserve',
    community: 'recordDestinationCommunity',
  },
};
RECORD_ID_KEYS.winner = RECORD_ID_KEYS.verdict;
const RECORD_ID_SLOTS = new Set([
  ...Object.keys(RECORD_ID_KEYS),
  'id',
  'episode',
  'choice',
  'question',
]);

/** The label of a record id, by the placeholder it filled; null for an unknown id. */
function recordIdLabel(slot: string, id: string): string | null {
  const slotMap = Object.prototype.hasOwnProperty.call(RECORD_ID_KEYS, slot)
    ? RECORD_ID_KEYS[slot]
    : undefined;
  const key =
    slotMap && Object.prototype.hasOwnProperty.call(slotMap, id) ? slotMap[id] : undefined;
  if (key) return translate(wm, key);
  if (slot === 'id') return HANDOFF_ARRANGEMENTS.find((a) => a.id === id)?.title ?? null;
  if (slot === 'episode')
    return id === 'ordinary'
      ? translate(wm, 'recordEpisodeOrdinary')
      : (HANDOFF_EPISODES.find((e) => e.id === id)?.title ?? null);
  if (slot === 'choice') return HANDOFF_EPISODE_ANSWERS.find((c) => c.id === id)?.label ?? null;
  if (slot === 'question') return WORKPLACE_CHECKS.find((q) => q.id === id)?.prompt ?? null;
  return null;
}

/**
 * Receipts that open with a record id ('renegotiate: ...', 'members: 12.00
 * ...'). The stored detail keeps the id: saves, replays and prefix matchers
 * read it. The display opens with the id's label in the language active now,
 * whichever language the receipt was recorded in.
 * Working if no receipt opens with a machine id, in either language.
 */
const ID_RECEIPTS = [
  'evProposed',
  'evChallenged',
  'evEpisode',
  'evEpisodeResponse',
  'evReviewBallot',
  'evReviewed',
  'evCheckCorrect',
  'evEpisodeDecision',
  'evSurplusDecided',
  // Review 2: the pre-phase-5 wording, which saved seasons still hold.
  'evSurplusDecidedV1',
] as const;
/**
 * Review 2: wordings an earlier build recorded for a key whose copy has since
 * changed, matched exactly and shown with that key's copy now. English said
 * "FATES" until the glossary's one name, the Assistance Fund.
 */
const LEGACY_ID_RECEIPTS: { key: (typeof ID_RECEIPTS)[number]; locale: Locale; text: string }[] = [
  {
    key: 'evSurplusDecided',
    locale: 'en',
    text: '{destination}: {amount} illustrative credits after {reserve} to the Reserve Fund and {fates} to FATES; members’ shares follow the minutes each worked.',
  },
];
let recordedIdReceipts:
  | { pattern: RegExp; names: string[]; locale: Locale; key: (typeof ID_RECEIPTS)[number] }[]
  | null = null;
function recordedIdReceipt(detail: string): string | null {
  if (!recordedIdReceipts) {
    recordedIdReceipts = [];
    const sources = [
      ...ID_RECEIPTS.flatMap((key) =>
        LOCALES.map((locale) => ({ key, locale, text: wm[locale][key] as string }))
      ),
      ...LEGACY_ID_RECEIPTS,
      ...ID_RECEIPTS.flatMap((key) =>
        LEGACY_PT_RECEIPTS.workplace
          .filter(([k]) => k === key)
          .map(([, text]) => ({ key, locale: 'pt-BR' as Locale, text }))
      ),
    ];
    for (const { key, locale, text } of sources) {
      const names: string[] = [];
      const source = text
        .replace(/[.*+?^$()|[\]\\]/g, '\\$&')
        .replace(/\{(\w+)\}/g, (_, name: string) => {
          names.push(name);
          return RECORD_ID_SLOTS.has(name) ? '([\\w-]+)' : '(.+?)';
        });
      recordedIdReceipts.push({ pattern: new RegExp(`^${source}$`, 's'), names, locale, key });
    }
  }
  const current = getLocale();
  for (const { pattern, names, locale, key } of recordedIdReceipts) {
    const match = pattern.exec(detail);
    if (!match) continue;
    const params = new Map(names.map((name, i) => [name, match[i + 1]]));
    const headerMatch = /^\{(\w+)\}: (.*)$/s.exec(wm[current][key] as string);
    if (!headerMatch) continue;
    const [, slot, template] = headerMatch;
    const rest = template.replace(/\{(\w+)\}/g, (whole, name: string) => {
      const value = params.get(name);
      if (value === undefined) return whole;
      return RECORD_ID_SLOTS.has(name)
        ? (recordIdLabel(name, value) ?? value)
        : (recordedNumber(value, locale, current) ?? value);
    });
    const id = params.get(slot) ?? '';
    const label = recordIdLabel(slot, id);
    return label ? labelledReceipt(label, rest) : `${id}: ${rest}`;
  }
  return null;
}

/**
 * Templated receipts (a resumed minute, a forecast bound, a nested response)
 * recorded in one language, re-rendered in the language active now. Numbers
 * are read in the language they were written in and written in the new one;
 * other values are themselves shown as receipts (ids pass through unchanged).
 * Working if a "Shift resumed at minute 37" receipt reads in Portuguese after
 * a switch, and a receipt in the active language is shown as written.
 */
let recordedTemplates:
  | {
      pattern: RegExp;
      names: string[];
      locale: Locale;
      legacy: boolean;
      template: (locale: Locale) => string;
    }[]
  | null = null;
function recordedTemplate(detail: string): string | null {
  if (!recordedTemplates) {
    recordedTemplates = [];
    const tables = [
      [bilateralWorkplaceMessages, LEGACY_PT_RECEIPTS.workplace],
      [workplaceCampaignMessages, LEGACY_PT_RECEIPTS.campaign],
    ] as const;
    for (const [catalog, old] of tables)
      for (const { locale, legacy, entries } of [
        ...LOCALES.map((l) => ({ locale: l, legacy: false, entries: Object.entries(catalog[l]) })),
        { locale: 'pt-BR' as Locale, legacy: true, entries: old },
      ])
        for (const [key, value] of entries) {
          if (typeof value !== 'string' || !value.includes('{')) continue;
          // Two placeholders with nothing between them cannot be told apart.
          const literal = value.replace(/\{\w+\}/g, '');
          if (literal.length < 10 || /\}\s*\{/.test(value)) continue;
          const names: string[] = [];
          const source = value
            .replace(/[.*+?^$()|[\]\\]/g, '\\$&')
            .replace(/\{(\w+)\}/g, (_, name: string) => {
              names.push(name);
              return '(.+?)';
            });
          recordedTemplates.push({
            pattern: new RegExp(`^${source}$`, 's'),
            names,
            locale,
            legacy,
            template: (to) => {
              const text = (catalog[to] as Record<string, unknown>)[key];
              return typeof text === 'string' ? text : value;
            },
          });
        }
  }
  const current = getLocale();
  for (const { pattern, names, locale, legacy, template } of recordedTemplates) {
    if (locale === current && !legacy) continue;
    const match = pattern.exec(detail);
    if (!match) continue;
    const params = new Map(names.map((name, i) => [name, match[i + 1]]));
    return template(current).replace(/\{(\w+)\}/g, (whole, name: string) => {
      const value = params.get(name);
      if (value === undefined) return whole;
      // An abstention quotes the adviser's missing facts, from its own catalogue.
      return recordedNumber(value, locale, current) ?? displayAdviceText(displayEventDetail(value));
    });
  }
  return null;
}

/**
 * Receipts written by function-valued copy (an objection raised or resolved, a
 * chair or surplus ballot). Their parameters are closed sets of ids, so every
 * rendering in every language maps back to its key and parameters.
 * Working if "Raised a rest objection; ..." reads in Portuguese after a switch.
 */
let recordedFunctions: Map<string, () => string> | null = null;
function recordedFunction(detail: string): string | null {
  if (!recordedFunctions) {
    recordedFunctions = new Map();
    const actors = [...MEMBER_ORDER, 'mind'];
    const variants: [keyof typeof wm.en, Record<string, string>[]][] = [
      ['evObjection', KINDS.map((kind) => ({ kind }))],
      ['objectionResolution', actors.flatMap((actor) => KINDS.map((kind) => ({ actor, kind })))],
      ['evChairBallot', MEMBER_ORDER.map((candidate) => ({ candidate }))],
      ['evSurplusBallot', DESTINATIONS.map((destination) => ({ destination }))],
    ];
    const render = (locale: Locale, key: keyof typeof wm.en, params: Record<string, string>) =>
      (wm[locale][key] as unknown as (p: Record<string, string>) => string)(params);
    for (const [key, list] of variants)
      for (const params of list) {
        const now = () => render(getLocale(), key, params);
        for (const locale of LOCALES) recordedFunctions.set(render(locale, key, params), now);
        const old = LEGACY_PT_RECEIPT_FUNCTIONS[key];
        if (old) recordedFunctions.set(old(params), now);
      }
  }
  return recordedFunctions.get(detail)?.() ?? null;
}

/** Render-time event detail: translates the English sentinels and recorded fixed sentences. */
export function displayEventDetail(detail: string): string {
  if (detail === BALLOT_DECLINED_DETAIL) return translate(wm, 'evBallotDeclined');
  if (detail === RELOAD_SAFETY_DETAIL) return translate(wm, 'evReloadSafety');
  const recorded =
    recordedIdReceipt(detail) ?? recordedSentence(detail) ?? recordedFunction(detail);
  if (recorded) return recorded;
  // A challenged demand is recorded with its English matching key (see
  // CAMPAIGN_PRESSURES); show it in the language active now.
  const pressure = CAMPAIGN_PRESSURES.find((item) => detail === `${item.id}: ${item.objection}`);
  if (pressure) return labelledReceipt(pressure.title, pressureObjectionText(pressure.objection));
  return recordedTemplate(detail) ?? detail;
}
export const PRACTICES: { id: PracticeId; title: string; detail: string }[] = [
  {
    id: 'information',
    get title() {
      return translate(wm, 'practiceInformationTitle');
    },
    get detail() {
      return translate(wm, 'practiceInformationDetail');
    },
  },
  {
    id: 'work-choice',
    get title() {
      return translate(wm, 'practiceWorkChoiceTitle');
    },
    get detail() {
      return translate(wm, 'practiceWorkChoiceDetail');
    },
  },
  {
    id: 'rest',
    get title() {
      return translate(wm, 'practiceRestTitle');
    },
    get detail() {
      return translate(wm, 'practiceRestDetail');
    },
  },
  {
    id: 'remedy',
    get title() {
      return translate(wm, 'practiceRemedyTitle');
    },
    get detail() {
      return translate(wm, 'practiceRemedyDetail');
    },
  },
  {
    id: 'budget',
    get title() {
      return translate(wm, 'practiceBudgetTitle');
    },
    get detail() {
      return translate(wm, 'practiceBudgetDetail');
    },
  },
  {
    id: 'gainsharing',
    get title() {
      return translate(wm, 'practiceGainsharingTitle');
    },
    get detail() {
      return translate(wm, 'practiceGainsharingDetail');
    },
  },
  {
    id: 'cooperative',
    get title() {
      return translate(wm, 'practiceCooperativeTitle');
    },
    get detail() {
      return translate(wm, 'practiceCooperativeDetail');
    },
  },
];

// D4: cooperating is never the slow option. The plant's own rate already
// includes rest, so the steady plan runs the line at it (1.0), as no season
// does, and no legal plan runs below it. Governance grants no capacity bonus:
// resequence and cover keep their credit, cover and recovery terms at 1.0.
// Working if the HUD rate under an active steady shift equals the rate with no season.
export const WORKPLACE_PLANS: WorkplacePlan[] = [
  {
    id: 'steady',
    get title() {
      return translate(wm, 'planSteadyTitle');
    },
    get explanation() {
      return translate(wm, 'planSteadyExplanation');
    },
    capacity: 1,
    budgetCost: 0,
    optionalCoverMinutes: 0,
    compensationPerMinute: 0,
    recoveryMinutes: 0,
    protectedRestMinutes: 15,
    requiredPractices: [],
    illegalReason: null,
  },
  {
    id: 'resequence',
    get title() {
      return translate(wm, 'planResequenceTitle');
    },
    get explanation() {
      return translate(wm, 'planResequenceExplanation');
    },
    capacity: 1,
    budgetCost: 40,
    optionalCoverMinutes: 0,
    compensationPerMinute: 0,
    recoveryMinutes: 0,
    protectedRestMinutes: 15,
    requiredPractices: ['budget'],
    illegalReason: null,
  },
  {
    id: 'cover',
    get title() {
      return translate(wm, 'planCoverTitle');
    },
    get explanation() {
      return translate(wm, 'planCoverExplanation');
    },
    capacity: 1,
    budgetCost: 0,
    optionalCoverMinutes: 10,
    compensationPerMinute: 0.8,
    recoveryMinutes: 10,
    protectedRestMinutes: 15,
    requiredPractices: ['rest', 'remedy'],
    illegalReason: null,
  },
  {
    id: 'rush',
    get title() {
      return translate(wm, 'planRushTitle');
    },
    get explanation() {
      return translate(wm, 'planRushExplanation');
    },
    capacity: 1.1,
    budgetCost: 0,
    optionalCoverMinutes: 15,
    compensationPerMinute: 0,
    recoveryMinutes: 0,
    protectedRestMinutes: 0,
    requiredPractices: [],
    get illegalReason() {
      return translate(wm, 'planRushIllegal');
    },
  },
];
const MODES: WorkplaceMode[] = ['game', 'workshop', 'pilot'];
const KINDS: ObjectionKind[] = ['rest', 'burden', 'privacy', 'authority'];
const DESTINATIONS: SurplusDestination[] = ['members', 'reserve', 'community'];
const WAGE = 0.3;
const REVENUE_PER_KG = 0.5;
const COST_PER_KG = 0.2;
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const validSeed = (n: unknown): n is number =>
  finite(n) && Number.isSafeInteger(n) && n >= 0 && n <= 0xffffffff;
const validReserve = (n: unknown): n is number => finite(n) && n >= 0 && n <= 1e6;
/** A season's place in the order seasons began: 1, 2, 3 ... (review 2). */
const validSeasonNumber = (n: unknown): n is number =>
  Number.isSafeInteger(n) && (n as number) >= 1 && (n as number) <= 1e6;
/**
 * 5.9: "individual" and "team" worker choice did the same thing (only
 * "directed" gates task choice), so they are one setting, "team". An older
 * save or command that says "individual" means it.
 */
const mergedAutonomy = (value: WorkplaceState['workerAutonomy']) =>
  value === 'individual' ? 'team' : value;
const planOf = (s: WorkplaceState) => WORKPLACE_PLANS.find((p) => p.id === s.planId)!;
/** A non-integer interpolated as `${n}`: English keeps String(n) exactly. */
const plainNumber = (n: number) =>
  getLocale() === 'en' ? String(n) : formatGrouped(n, { maximumFractionDigits: 20 });

type WorkplaceTranslator = Translator<(typeof bilateralWorkplaceMessages)['en']>;
/** Public member copy, in member order. Restore accepts either language's copy. */
const memberCopy = (t: WorkplaceTranslator) => [
  {
    role: t('rolePacking'),
    publicBoundary: t('boundaryPacking'),
    preference: t('preferencePacking'),
  },
  {
    role: t('roleQuality'),
    publicBoundary: t('boundaryQuality'),
    preference: t('preferenceQuality'),
  },
  {
    role: t('roleMaintenance'),
    publicBoundary: t('boundaryMaintenance'),
    preference: t('preferenceMaintenance'),
  },
  {
    role: t('roleCoordinator'),
    publicBoundary: t('boundaryCoordinator'),
    preference: t('preferenceCoordinator'),
  },
];

const MEMBER_ORDER = ['packing', 'quality', 'maintenance', 'coordinator'];

const ACTOR_KEYS = {
  packing: 'rolePacking',
  quality: 'roleQuality',
  maintenance: 'roleMaintenance',
  coordinator: 'roleCoordinator',
  mind: 'actorAdviser',
  system: 'actorSystem',
  team: 'actorTeam',
  members: 'actorMembers',
} as const;

/**
 * The name an event receipt shows for its stored actor id, in the language
 * active now; an unknown id is shown as stored. Working if no receipt reads
 * "packing" or "mind" where the rest of the record says Packing or Adviser.
 */
export function workplaceActorName(actorId: string): string {
  return Object.prototype.hasOwnProperty.call(ACTOR_KEYS, actorId)
    ? translate(wm, ACTOR_KEYS[actorId as keyof typeof ACTOR_KEYS])
    : actorId;
}

/**
 * Members store their public copy as text in the language active when it was
 * written. Rewrite it in the language active now, keeping everything else; the
 * state is returned unchanged when there is nothing to rewrite.
 */
export function localizeWorkplaceMembers(s: WorkplaceState): WorkplaceState {
  const copy = memberCopy(createTranslator(bilateralWorkplaceMessages, getLocale()));
  let changed = false;
  const members = s.members.map((m) => {
    const next = copy[MEMBER_ORDER.indexOf(m.id)];
    if (
      !next ||
      (m.role === next.role &&
        m.publicBoundary === next.publicBoundary &&
        m.preference === next.preference)
    )
      return m;
    changed = true;
    return { ...m, ...next };
  });
  return changed ? { ...s, members } : s;
}

/** All identities and preference explanations below are authored fiction. */
export function createWorkplace(mode: WorkplaceMode = 'game', seed = 1): WorkplaceState {
  const copy = memberCopy(createTranslator(bilateralWorkplaceMessages, getLocale()));
  // Task names are logic (eligibility checks, restore comparison) and stay English.
  const roles = [
    {
      id: 'packing',
      ...copy[0],
      willingToCover: true,
      eligibleTasks: ['Packing', 'Pallet checks'],
    },
    {
      id: 'quality',
      ...copy[1],
      willingToCover: false,
      eligibleTasks: ['Quality release', 'Sampling'],
    },
    {
      id: 'maintenance',
      ...copy[2],
      willingToCover: true,
      // Review 2: the cooperative's second member qualified for Quality's
      // release (workplaceCampaign `qualifiedToCover`), so cover on a shift
      // Quality is away can release. Appended: the first task stays its own.
      eligibleTasks: ['Maintenance planning', 'Pallet checks', 'Quality release'],
    },
    {
      id: 'coordinator',
      ...copy[3],
      willingToCover: false,
      eligibleTasks: ['Coordination', 'Packing'],
    },
  ];
  return {
    schemaVersion: 1,
    revision: 1,
    mode: MODES.includes(mode) ? mode : 'game',
    phase: 'idle',
    seed: validSeed(seed) ? seed : 1,
    minute: 0,
    durationMinutes: 90,
    targetKg: 600,
    shippedKg: 0,
    planId: 'steady',
    practices: PRACTICES.map((p) => p.id),
    workerAutonomy: 'team',
    governance: 'member-vote',
    aiAuthority: 'bounded',
    members: roles.map((m) => ({
      ...m,
      sharing: false,
      shareUntilMinute: null,
      understood: false,
      ballot: null,
      coverConsent: null,
      refusalRespected: false,
      extraMinutes: 0,
      restMinutes: 0,
      earnedPay: 0,
      compensationPaid: 0,
      recoveryMinutes: 0,
      recoveryOwedMinutes: 0,
      chosenTask: m.eligibleTasks[0],
    })),
    objections: [],
    events: [],
    finance: {
      cash: 400,
      initialCapital: 400,
      wageReserve: 0,
      compensationReserve: 0,
      operatingRevenue: 0,
      operatingCost: 0,
      wagesPaid: 0,
      compensationPaid: 0,
      improvementSpend: 0,
      distributed: 0,
      communityAllocation: 0,
    },
    chairBallots: {},
    surplusBallots: {},
    electedChair: null,
    distributionComplete: false,
    activeCoverMemberId: null,
    coverRemainingMinutes: 0,
    refusalsRespected: 0,
    promisesKept: 0,
    aiActions: 0,
    reviewReason: null,
    campaign: null,
  };
}

/** Reload expires consent, not already-paid wages and purchases.
 * Working if readiness, public alternatives and activation reserve the same
 * remaining obligations, charging newly selected setup once and retaining sunk costs.
 */
function workplaceFunding(s: WorkplaceState, plan: WorkplacePlan | undefined) {
  const resumed = s.minute > 0;
  const coverDelivered = resumed ? s.members.reduce((n, m) => n + m.extraMinutes, 0) : 0;
  // One member covers a shift: a resumed shift's cover continues only with the
  // member who began it, and only if they consent again (activation's rule).
  // Working if readiness, alternatives and activation agree on what runs.
  const began = resumed ? s.members.find((m) => m.extraMinutes > 0) : undefined;
  const coverLeft =
    began && !(began.coverConsent === true && eligibleCover(began))
      ? 0
      : Math.max(0, (plan?.optionalCoverMinutes ?? 0) - coverDelivered);
  return {
    resumed,
    began,
    wages: WAGE * Math.max(0, s.durationMinutes - s.minute) * s.members.length,
    coverLeft,
    compensation: coverLeft * (plan?.compensationPerMinute ?? 0),
    purchase: Math.max(
      0,
      (plan?.budgetCost ?? 0) + improvementCost(s) - s.finance.improvementSpend
    ),
  };
}

/**
 * Whether this member's cover consent can still decide the cover: on a fresh
 * shift, or on a resumed one whose cover has minutes left and was begun by no
 * one or by this member (workplaceFunding's rule).
 * Working if a card never asks for consent readiness no longer needs.
 */
export function coverConsentDecides(s: WorkplaceState, memberId: string): boolean {
  const plan = planOf(s);
  if (!plan?.optionalCoverMinutes) return false;
  if (s.minute <= 0) return true;
  const delivered = s.members.reduce((n, m) => n + m.extraMinutes, 0);
  if (delivered >= plan.optionalCoverMinutes) return false;
  const began = s.members.find((m) => m.extraMinutes > 0);
  return !began || began.id === memberId;
}

export function workplaceReadiness(s: WorkplaceState): WorkplaceReadiness {
  const p = planOf(s);
  const reasons: string[] = [];
  // Each reason is kept as text and as a keyed line, so a reader that shows it
  // later (an activation refusal on a status line, an automatic-season stop)
  // renders it in the language active then. Working if a refusal filed in
  // English reads in Portuguese after a switch.
  const reasonsCopy: KeyedLine[] = [];
  const push = (key: EngineReasonKey) => {
    reasons.push(translate(wm, key));
    reasonsCopy.push({ catalog: WORKPLACE_ENGINE_CATALOG, key });
  };
  if (s.mode === 'pilot') push('readyPilot');
  if (s.mode === 'game' && s.aiAuthority !== 'bounded') push('readyAdviceOnly');
  if (s.improvement) {
    if (!s.improvement.proposalId) push('readyChooseProposal');
    if (!s.improvement.acknowledged) push('readyHearAdviser');
    if (workplaceMission(s)?.evidence !== undefined && workplaceMission(s)?.evidence !== 'current')
      push('readyMissionEvidence');
    if (s.planId !== 'steady') push('readyNoStacking');
  }
  if (s.phase !== 'deliberating') push('readyBeginScenario');
  if (s.minute >= s.durationMinutes) push('readyConsentExpired');
  // Rush is the one prohibited plan; its reason is planRushIllegal.
  if (!p) push('readyUnknownPlan');
  else if (p.illegalReason) push('planRushIllegal');
  if (p?.requiredPractices.some((id) => !s.practices.includes(id))) push('readyEnablePractices');
  if (s.objections.some((o) => o.status === 'open')) push('readyOpenObjections');
  const campaign = s.campaign;
  if (campaign) {
    if (campaign.mission && campaign.mission.evidence !== 'current') push('readyCampaignMission');
    if (!campaign.adviserAcknowledged || !checksPassed(campaign, 'mind'))
      push('readyAdviserBoundaries');
    if (s.members.some((m) => !checksPassed(campaign, m.id))) push('readyRoleChecks');
    if (campaign.shift !== 1 && campaign.decision === null) push('readyEpisodeResponse');
  }
  if (s.members.some((m) => !m.understood || m.ballot === null)) push('readyUnderstandBallot');
  const yes = s.members.filter((m) => m.ballot === true).length;
  if (
    s.governance === 'team-consent'
      ? yes !== s.members.length
      : s.governance === 'member-vote' && yes < 3
  )
    push(s.governance === 'team-consent' ? 'readyTeamConsent' : 'readyMajority');
  const funding = workplaceFunding(s, p);
  // A resumed shift whose cover is worked out, or declined by the member who
  // began it, has no cover left to volunteer for.
  if (
    p?.optionalCoverMinutes &&
    (!funding.resumed || funding.coverLeft > 0) &&
    !s.members.some((m) => m.coverConsent === true && eligibleCover(m))
  )
    push('readyCoverConsent');
  if (
    !finite(s.finance.cash) ||
    s.finance.cash + 1e-8 < funding.wages + funding.purchase + funding.compensation
  )
    push('readyFunds');
  return { allowed: reasons.length === 0, reasons, reasonsCopy };
}
const eligibleCover = (m: WorkplaceState['members'][number]) =>
  m.eligibleTasks.includes('Packing') || m.eligibleTasks.includes('Pallet checks');

/**
 * Where the members send the sobras left after the statutory funds, and on
 * what basis: three of four ballots; a two-two tie the elected chair breaks
 * (5.9); or, once every member has voted and nothing carried, the law's
 * default (review 2): Lei 5.764/71 art. 4 VII returns the net surplus to the
 * members in proportion to their operations "salvo deliberação em contrário
 * da Assembléia Geral" (quoted at sobrasSettlement's source note), so a split
 * vote is no contrary decision. A charter without shared surplus decides it
 * in its own terms: the rest stays in the Reserve Fund. Null while a member
 * has still to vote.
 * Working if every season whose members have all voted has an outcome.
 */
export function surplusOutcome(
  s: WorkplaceState
): { destination: SurplusDestination; basis: 'majority' | 'chair' | 'default' | 'charter' } | null {
  if (!s.practices.includes('gainsharing')) return { destination: 'reserve', basis: 'charter' };
  const majority = DESTINATIONS.find(
    (d) => Object.values(s.surplusBallots).filter((v) => v === d).length >= 3
  );
  if (majority) return { destination: majority, basis: 'majority' };
  const chair = chairBreaksTie(s, s.surplusBallots);
  if (chair) return { destination: chair, basis: 'chair' };
  return s.members.every((m) => s.surplusBallots[m.id] !== undefined)
    ? { destination: 'members', basis: 'default' }
    : null;
}
export function surplusDestination(s: WorkplaceState): SurplusDestination | null {
  return surplusOutcome(s)?.destination ?? null;
}

/**
 * Review 2: an authored role's sobras ballot follows from its need and what
 * the season did, never from a fixed table, and nothing in it is a number
 * about a member:
 * - Quality approves only on evidence: after a shift that lost money its need
 *   is that the loss is repaired from the reserve first (art. 28 I), so it
 *   votes for the Reserve Fund; otherwise for the members;
 * - the Coordinator pays the team first: its need is a Reserve Fund that pays
 *   a season's wages, so while what the reserve would carry falls short of
 *   that it votes for the Reserve Fund; otherwise for the members;
 * - Maintenance accepts change when pay is reserved: its need is the minutes
 *   each member worked, cover included, paid back, so it votes for the members.
 */
export function authoredSobrasBallot(s: WorkplaceState, memberId: string): SurplusDestination {
  if (memberId === 'quality') return seasonHadOperatingLoss(s) ? 'reserve' : 'members';
  if (memberId === 'coordinator') return reserveThin(s) ? 'reserve' : 'members';
  return 'members';
}
/** What the reserve would carry with only its statutory share falls short of a season's wages. */
function reserveThin(s: WorkplaceState): boolean {
  const carried = reserveLeft(s) + seasonSobrasPool(s) * RESERVE_FUND_SHARE;
  return carried + 1e-8 < WAGE * s.durationMinutes * s.members.length * CAMPAIGN_SHIFTS.length;
}
/** Whether an authored role's need is met by the destination the season settled on. */
function sobrasNeedMet(s: WorkplaceState, memberId: string, destination: SurplusDestination) {
  if (memberId === 'quality') return destination === 'reserve' || !seasonHadOperatingLoss(s);
  if (memberId === 'coordinator') return destination === 'reserve' || !reserveThin(s);
  return destination === 'members';
}
const SOBRAS_NEED_KEYS = {
  quality: ['needQualityMet', 'needQualityOutvoted'],
  maintenance: ['needMaintenanceMet', 'needMaintenanceOutvoted'],
  coordinator: ['needCoordinatorMet', 'needCoordinatorOutvoted'],
} as const;

/** A role covers at most this many minutes in a season before it declines more. */
const SEASON_COVER_LIMIT_MINUTES = 10;

export interface AuthoredResponse {
  ballot: boolean;
  /** Why the member said no, when it did, in its own terms. */
  ballotReason: AuthoredRefusalKey | null;
  /** Null when the plan asks no one to cover. */
  cover: boolean | null;
  coverReason: AuthoredRefusalKey | null;
}

/**
 * 5.3 (D5): how an authored role answers, from its stated values, the way the
 * Chronicle's crew vote (src/chronicle/governance.ts): nothing is rolled and
 * nothing about the member is a number. In a season the player is Packing; the
 * others answer for themselves:
 * - the Coordinator, who values a team that is always paid, refuses a plan
 *   whose own spending (a purchase, cover pay) would leave the books under one
 *   shift's wages; steady spends nothing more, so it is never refused;
 * - Quality, who values release only on evidence, refuses while a quality
 *   investigation is open on the line (the plant says so through `plant`);
 * - of the two authored roles qualified to cover (Maintenance and the
 *   Coordinator), the season's draw names one that will not, and the other
 *   covers until it has covered ten minutes this season.
 * Outside a season the authored preferences answer as before.
 * Working if one plan activates under member vote and is refused under team consent.
 */
export function authoredResponse(
  s: WorkplaceState,
  memberId: string,
  plant: { inspectionOpen?: boolean } = {}
): AuthoredResponse {
  const m = s.members.find((item) => item.id === memberId);
  const plan = planOf(s);
  const response: AuthoredResponse = {
    ballot: s.planId !== 'rush',
    ballotReason: null,
    cover: plan?.optionalCoverMinutes && m ? m.willingToCover && eligibleCover(m) : null,
    coverReason: null,
  };
  if (!s.campaign || !m || !plan) return response;
  if (response.ballot && memberId === 'quality' && plant.inspectionOpen) {
    response.ballot = false;
    response.ballotReason = 'refuseQualityInspection';
  }
  if (response.ballot && memberId === 'coordinator') {
    // Only a plan's own spending is refused: steady costs nothing beyond the
    // wages every plan pays, so the Coordinator never refuses it and team
    // consent always has a plan it can agree.
    const funding = workplaceFunding(s, plan);
    const spend = funding.purchase + funding.compensation;
    const after = s.finance.cash - funding.wages - spend;
    if (spend > 1e-8 && after + 1e-8 < WAGE * s.durationMinutes * s.members.length) {
      response.ballot = false;
      response.ballotReason = 'refuseCoordinatorWages';
    }
  }
  if (response.cover === null) return response;
  if (!eligibleCover(m)) response.cover = false;
  else if (memberId === campaignDraw(s.campaign).decliner) {
    response.cover = false;
    response.coverReason =
      memberId === 'maintenance' ? 'declineCoverMaintenance' : 'declineCoverCoordinator';
  } else if (
    (campaignTotals(s).members.find((t) => t.id === memberId)?.extraMinutes ?? 0) + 1e-8 >=
    SEASON_COVER_LIMIT_MINUTES
  ) {
    response.cover = false;
    response.coverReason =
      memberId === 'coordinator' ? 'declineCoverDoneCoordinator' : 'declineCoverDone';
  } else response.cover = true;
  return response;
}

/**
 * Review 2: who would cover under the cover plan on this shift, as activation
 * chooses (a member qualified for an absent Quality's release first), among
 * those who have not refused and whose authored answer is not a refusal;
 * undefined when no one would.
 */
export function prospectiveCover(s: WorkplaceState): WorkplaceState['members'][number] | undefined {
  const away = shiftAbsentee(s);
  const asCover = { ...s, planId: 'cover' as const };
  const willing = s.members.filter(
    (m) =>
      m.id !== away &&
      eligibleCover(m) &&
      m.coverConsent !== false &&
      (m.id === 'packing' || authoredResponse(asCover, m.id).cover !== false)
  );
  return (
    willing.find((m) => qualifiedToCover(m, away) && m.id !== 'packing') ??
    willing.find((m) => qualifiedToCover(m, away)) ??
    willing[0]
  );
}

/**
 * Review 2: what each plan leaves waiting this shift, in minutes: the bench
 * (no new lab test) and Maintenance's services. Nothing waits on a shift no one
 * is away. Cover releases Quality's bench only by a qualified member, whose own
 * work then waits; cover keeps services going while Maintenance is away.
 */
export function planCrewWaits(
  s: WorkplaceState,
  planId: WorkplaceState['planId']
): { bench: number; service: number } {
  const away = shiftAbsentee(s);
  const left = Math.max(0, ABSENCE_MINUTES - s.minute);
  if (!away || left <= 0) return { bench: 0, service: 0 };
  const cover = planId === 'cover' ? prospectiveCover(s) : undefined;
  const qualifiedCover = cover && qualifiedToCover(cover, away) ? cover : undefined;
  if (away === 'quality')
    return qualifiedCover
      ? { bench: 0, service: qualifiedCover.id === 'maintenance' ? left : 0 }
      : { bench: left, service: 0 };
  return { bench: 0, service: qualifiedCover ? 0 : left };
}

/** Each authored role's stated value, its why-line where it said yes (5.3). */
const AUTHORED_VALUE_KEYS = {
  quality: 'valueQuality',
  maintenance: 'valueMaintenance',
  coordinator: 'valueCoordinator',
  mind: 'valueAdviser',
} as const;
/** Whom each authored role backs for chair, from its value (5.9). */
const AUTHORED_CHAIR: Record<string, string> = {
  quality: 'quality',
  maintenance: 'coordinator',
  coordinator: 'coordinator',
};
/** The calls the season's roles make for themselves, and why (5.3). */
export const AUTHORED_CALL_KEYS = {
  renegotiate: 'callInstallment',
  'protect-refusal': 'callProtectRefusal',
  inspect: 'callInspect',
} as const;

/**
 * Why an authored role answered as it did, in one short line of its own: the
 * refusal it gave this time, else its stated value. Words only (D-008, D-058).
 * Working if every authored row of the role table reads a reason and no number.
 */
export function authoredWhy(s: WorkplaceState, memberId: string): string {
  const valueKey = Object.prototype.hasOwnProperty.call(AUTHORED_VALUE_KEYS, memberId)
    ? AUTHORED_VALUE_KEYS[memberId as keyof typeof AUTHORED_VALUE_KEYS]
    : undefined;
  if (!valueKey) return '';
  const m = s.members.find((item) => item.id === memberId);
  if (m && (m.ballot === false || m.coverConsent === false)) {
    for (let i = s.events.length - 1; i >= 0; i--) {
      const e = s.events[i];
      if (e.kind === 'authored-responses') break;
      if (e.kind === 'authored-refusal' && e.actorId === memberId)
        return displayEventDetail(e.detail);
    }
  }
  return translate(wm, valueKey);
}

/** How an authored role reviews a handoff trial, from its value. */
function authoredVerdict(s: WorkplaceState, memberId: string): 'adopt' | 'stop' {
  const i = s.improvement;
  if (!i || !i.funded || i.stopped || s.minute !== s.durationMinutes) return 'stop';
  // Quality approves only on evidence: something shipped under the trial.
  if (memberId === 'quality' && !(s.shippedKg > 0)) return 'stop';
  // Maintenance accepts a change only once pay and recovery are delivered.
  if (memberId === 'maintenance' && s.members.some((m) => m.recoveryOwedMinutes > 0)) return 'stop';
  return 'adopt';
}

/**
 * 5.3 (D5): the next thing an authored role of a solo season does by itself,
 * if anything: the Coordinator's Friday and Thursday calls when the shift
 * opens, Quality's inspection when Monday holds the line, and the chair,
 * sobras and handoff-verdict ballots the player does not cast. The store
 * applies it in solo play only; the engine still accepts any actor's command,
 * so separate turns and workshops keep every role's own input.
 * Working if the player makes none of these calls and the season still runs.
 */
export function authoredSeasonCommand(s: WorkplaceState): WorkplaceCommand | null {
  if (s.mode !== 'game') return null;
  const authored = s.members.filter((m) => m.id !== 'packing');
  if (s.improvement) {
    const i = s.improvement;
    if (s.phase !== 'review' || !i.reviewAcknowledged || i.verdict) return null;
    // Team consent needs one verdict from everybody, so the crew settles on one: to stop
    // when any of them withholds, else what the player says. A role that has already said
    // something else says it again. Left apart, the ballots could never finish the review,
    // and an undecided review holds the plant's clock for good.
    const verdicts = authored.map((m) => authoredVerdict(s, m.id));
    const together =
      s.governance === 'team-consent'
        ? verdicts.includes('stop')
          ? 'stop'
          : (i.ballots.packing ?? 'adopt')
        : null;
    const next = authored.findIndex((m) =>
      together ? i.ballots[m.id] !== together : !i.ballots[m.id]
    );
    return next < 0
      ? null
      : { type: 'voteImprovementReview', args: [authored[next].id, together ?? verdicts[next]] };
  }
  const c = s.campaign;
  if (!c) return null;
  // An authored role resolves its own objection once its terms are restated
  // (a pressure's challenge), as only a raiser can; any other it raised (an
  // older save's, or the adviser's) it resolves when next asked.
  if (s.phase === 'deliberating' || s.phase === 'review') {
    const raised = s.objections.find((o) => {
      if (o.status !== 'open' || o.actorId === 'packing') return false;
      const pressure = CAMPAIGN_PRESSURES.find((item) => item.objection === o.statement);
      return (
        !pressure ||
        s.events.some(
          (e) => e.kind === 'pressure-protected' && e.detail.startsWith(`${pressure.id}: `)
        )
      );
    });
    if (raised) return { type: 'resolveObjection', args: [raised.id, raised.actorId] };
  }
  if (s.phase === 'deliberating') {
    if (c.shift !== 1 && c.decision === null)
      return {
        type: 'campaignDecision',
        args: [c.shift === 0 ? 'renegotiate' : 'protect-refusal', 'coordinator'],
      };
    if (s.governance === 'member-vote' && s.practices.includes('cooperative')) {
      const voter = authored.find((m) => s.chairBallots[m.id] === undefined);
      const nominee =
        voter && Object.prototype.hasOwnProperty.call(AUTHORED_CHAIR, voter.id)
          ? AUTHORED_CHAIR[voter.id]
          : undefined;
      if (voter && nominee) return { type: 'elect', args: [voter.id, nominee] };
    }
    return null;
  }
  if (s.phase === 'active')
    return c.shift === 1 && mondayHolds(s) && c.decision === null
      ? { type: 'campaignDecision', args: ['inspect', 'quality'] }
      : null;
  if (
    s.phase === 'review' &&
    seasonEnded(s) &&
    !campaignShiftPause(s) &&
    !s.distributionComplete &&
    s.practices.includes('gainsharing')
  ) {
    const voter = authored.find((m) => s.surplusBallots[m.id] === undefined);
    if (voter) return { type: 'voteSurplus', args: [voter.id, authoredSobrasBallot(s, voter.id)] };
  }
  return null;
}

/**
 * 5.2: a check is asked again only when its terms change. Each correct answer
 * is remembered (`understoodChecks`); expiring consent (a plan change, a new
 * shift, a reload) clears the answers, and this puts back the remembered ones.
 * New terms (configure) forget them.
 */
function refillUnderstoodChecks(s: WorkplaceState) {
  const c = s.campaign;
  // Only a deliberation holds answers; a review is saved with none.
  if (!c?.understoodChecks || s.phase !== 'deliberating') return;
  for (const [actor, ids] of Object.entries(c.understoodChecks))
    for (const id of ids ?? []) {
      const check = WORKPLACE_CHECKS.find((q) => q.id === id);
      if (!check) continue;
      c.checks[actor] = {
        ...c.checks[actor],
        [id]: check.correct,
      };
    }
  c.adviserAcknowledged = checksPassed(c, 'mind');
}
function rememberCheck(s: WorkplaceState, actor: string, id: WorkplaceCheckId, known: boolean) {
  const c = s.campaign;
  if (!c) return;
  const ids = new Set(c.understoodChecks?.[actor] ?? []);
  if (known) ids.add(id);
  else ids.delete(id);
  c.understoodChecks = { ...c.understoodChecks, [actor]: [...ids].sort() };
}
/** Carry the arrangements in place onto a fresh workplace (5.9); none is no field. */
function keepArrangements(fresh: WorkplaceState, ids: readonly ImprovementId[] | undefined) {
  if (ids?.length) fresh.arrangementsInPlace = [...ids].sort();
  else delete fresh.arrangementsInPlace;
}
/** A remembered-checks record as saved: known actors and their own check ids only. */
function validUnderstoodChecks(input: unknown): WorkplaceCampaign['understoodChecks'] | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return undefined;
  const out: Partial<Record<string, WorkplaceCheckId[]>> = {};
  for (const [actor, ids] of Object.entries(input)) {
    if (![...MEMBER_ORDER, 'mind'].includes(actor) || !Array.isArray(ids)) return undefined;
    const allowed = requiredChecks(actor);
    if (ids.some((id) => !allowed.includes(id)) || new Set(ids).size !== ids.length)
      return undefined;
    out[actor] = [...ids].sort();
  }
  return out;
}

export function workplaceCapacity(s: WorkplaceState): number {
  if (s.mode !== 'game' || s.phase !== 'active') return 1;
  const improvement = improvementCapacity(s);
  if (improvement !== null) return improvement;
  const p = planOf(s);
  if (!p || p.illegalReason) return 1;
  if (mondayHolds(s)) return 0;
  return p.id === 'cover' && (!s.activeCoverMemberId || s.coverRemainingMinutes <= 0)
    ? WORKPLACE_PLANS[0].capacity
    : p.capacity;
}

/** Time-weighted pacing across cover expiry, inspection and authority expiry.
 * This is a physical pacing input, never permission to release a quality batch.
 * Working if a coarse clock tick gives no production time to a held interval.
 */
export function workplaceTickCapacity(s: WorkplaceState, deltaMinutes: number): number {
  if (s.mode !== 'game' || s.phase !== 'active' || !finite(deltaMinutes) || deltaMinutes <= 0)
    return workplaceCapacity(s);
  const p = planOf(s);
  if (!p || p.illegalReason) return 1;
  const end = Math.min(s.minute + deltaMinutes, s.durationMinutes);
  const boundaries = [s.minute, end];
  const coverEnd = s.minute + s.coverRemainingMinutes;
  const inspectionEnd = s.campaign?.inspectionUntilMinute ?? Infinity;
  // 5.7: a held sample holds until the bench reads it, whatever the minute;
  // the scripted hold (no bench read) ends at its inspection minute.
  const sampled = !!s.campaign?.mondaySample;
  const monday = s.campaign?.mondaySample?.heldAtMinute ?? mondayMinute(s);
  for (const point of [
    coverEnd,
    monday,
    inspectionEnd,
    improvementArrangement(s)?.briefingMinutes ?? Infinity,
  ])
    if (point > s.minute && point < end) boundaries.push(point);
  boundaries.sort((a, b) => a - b);
  let pacedMinutes = Math.max(0, s.minute + deltaMinutes - s.durationMinutes);
  for (let i = 0; i < boundaries.length - 1; i++) {
    const time = (boundaries[i] + boundaries[i + 1]) / 2;
    const held = mondayHolds(s, time) && (sampled || time < inspectionEnd);
    if (held) continue;
    const factor =
      improvementCapacity(s, time) ??
      (p.id === 'cover' && (!s.activeCoverMemberId || time >= coverEnd)
        ? WORKPLACE_PLANS[0].capacity
        : p.capacity);
    pacedMinutes += (boundaries[i + 1] - boundaries[i]) * factor;
  }
  return pacedMinutes / deltaMinutes;
}

export function projectWorkplace(s: WorkplaceState) {
  return {
    schemaVersion: s.schemaVersion,
    improvement: improvementSummary(s),
    synthetic: true,
    mode: s.mode,
    phase: s.phase,
    revision: s.revision,
    minute: s.minute,
    durationMinutes: s.durationMinutes,
    targetKg: s.targetKg,
    shippedKg: s.shippedKg,
    planId: s.planId,
    capacityMultiplier: workplaceCapacity(s),
    practices: [...s.practices],
    workerAutonomy: s.workerAutonomy,
    governance: s.governance,
    aiAuthority: s.aiAuthority,
    members: s.members.map(({ preference, willingToCover: _privateWillingness, ...m }) => ({
      ...m,
      eligibleTasks: [...m.eligibleTasks],
      preference:
        m.sharing &&
        m.shareUntilMinute !== null &&
        m.shareUntilMinute > s.minute &&
        s.phase !== 'review' &&
        s.phase !== 'idle'
          ? preference
          : null,
    })),
    finance: { ...s.finance },
    objections: s.objections.map((o) => ({ ...o })),
    events: s.events.map((e) => ({ ...e })),
    electedChair: s.electedChair,
    distributionComplete: s.distributionComplete,
    relationshipEvidence: {
      refusalsRespected: s.refusalsRespected,
      promisesKept: s.promisesKept,
      objectionsRaised: s.objections.length,
      objectionsResolved: s.objections.filter((o) => o.status === 'resolved').length,
    },
    reviewReason: s.reviewReason,
    campaign: s.campaign
      ? {
          ...structuredClone(s.campaign),
          title: CAMPAIGN_SHIFTS[s.campaign.shift]?.title ?? '',
          totals: campaignTotals(s),
          complete: campaignComplete(s),
          outcomes: campaignOutcomes(s),
          story: campaignStory(s),
          relationship: campaignRelationship(s),
        }
      : null,
    readiness: workplaceReadiness(s),
  };
}

/** Forecast only: same deterministic demand and supply for every arm, no governance multiplier. */
export function compareWorkplacePlans(seed: number): WorkplaceComparison[] {
  const n = validSeed(seed) ? seed : 1;
  const supply = 430 + (((Math.imul(n, 1664525) + 1013904223) >>> 0) % 281);
  return WORKPLACE_PLANS.map((p) => {
    const capacityMinutes =
      p.id === 'cover' ? p.capacity * 10 + WORKPLACE_PLANS[0].capacity * 80 : p.capacity * 90;
    const kg = Math.min(600, supply, capacityMinutes * 8);
    return {
      planId: p.id,
      title: p.title,
      forecastKg: kg,
      netCredits:
        kg * (REVENUE_PER_KG - COST_PER_KG) -
        108 -
        p.budgetCost -
        p.optionalCoverMinutes * p.compensationPerMinute,
      extraMinutes: p.optionalCoverMinutes,
      restMinutes: p.protectedRestMinutes,
      permitted: !p.illegalReason,
    };
  });
}

/** Current public tradeoffs, without guessing willingness or promising dispatch. */
export function workplaceAlternatives(s: WorkplaceState) {
  const totals = campaignTotals(s);
  return WORKPLACE_PLANS.filter((p) => !p.illegalReason).map((p) => {
    // The same figures readiness and activation use (a resumed shift buys only
    // setup it has not already paid for).
    const funding = workplaceFunding(s, p);
    const reserve = funding.wages;
    const maximumCompensation = funding.compensation;
    const missing = p.requiredPractices.filter((id) => !s.practices.includes(id));
    const funded = s.finance.cash + 1e-8 >= reserve + funding.purchase + maximumCompensation;
    // A resumed shift's cover is the member's who began it, or no one's.
    const volunteers = s.members
      .filter(
        (m) =>
          (!funding.began || m === funding.began) && m.coverConsent === true && eligibleCover(m)
      )
      .map((m) => ({
        role: m.role,
        extraMinutes: totals.members.find((t) => t.id === m.id)?.extraMinutes ?? 0,
      }));
    return {
      ...p,
      // What activating now buys, so the reservation line sums to the cash after it.
      budgetCost: funding.purchase,
      // 5.9: the part of that purchase the Reserve Fund brought forward pays.
      fromReserve: reserveFunds(s, funding.purchase),
      reserve,
      maximumCompensation,
      cashAfterReservations: s.finance.cash - reserve - funding.purchase - maximumCompensation,
      available: missing.length === 0 && funded,
      // Name what is actually missing: cover needs rest and remedy, not budget.
      constraint: missing.length
        ? missing.length === 1 && missing[0] === 'budget'
          ? translate(wm, 'altEnableBudget')
          : translate(wm, 'altEnablePractices', {
              practices: missing
                .map((id) => PRACTICES.find((practice) => practice.id === id)?.title ?? id)
                .join(', '),
              count: missing.length,
            })
        : !funded
          ? translate(wm, 'altUnfunded')
          : null,
      volunteers,
    };
  });
}

/** Working if governance changes permissions, while identical plans retain identical forecasts. */
export function compareManagementApproaches(seed: number, planId: WorkplaceState['planId']) {
  const plan = WORKPLACE_PLANS.find((item) => item.id === planId);
  const forecast = compareWorkplacePlans(seed).find((item) => item.planId === planId);
  if (!plan || !forecast) return [];
  return MANAGEMENT_APPROACHES.map((approach) => ({
    id: approach.id,
    title: approach.title,
    detail: approach.detail,
    forecastKg: forecast.forecastKg,
    netCredits: forecast.netCredits,
    permitted:
      forecast.permitted &&
      plan.requiredPractices.every((id) => approach.settings.practices.includes(id)),
    missingPractices: plan.requiredPractices.filter(
      (id) => !approach.settings.practices.includes(id)
    ),
  }));
}

export function exportWorkplace(s: WorkplaceState) {
  const projection = projectWorkplace(s);
  return {
    kind: 'synthetic-workplace-pilot-preparation',
    version: 1,
    practiceProposal: exportPracticeProposal(s),
    scope: translate(wm, 'exScope'),
    charter: {
      practices: [...s.practices],
      minimumProtections: [
        translate(wm, 'exProtRest'),
        translate(wm, 'exProtQualified'),
        translate(wm, 'exProtRefusal'),
        translate(wm, 'exProtCoverConsent'),
        translate(wm, 'exProtObjection'),
      ],
      workerAutonomy: s.workerAutonomy,
      governance: s.governance,
      aiAuthority: s.aiAuthority,
    },
    dataConsent: {
      purpose: translate(wm, 'exDataPurpose'),
      expires: translate(wm, 'exDataExpires'),
      collect: translate(wm, 'exDataCollect'),
      revocation: translate(wm, 'exDataRevocation'),
    },
    boundedAuthority: {
      liveControl: false,
      pilotActivation: false,
      planningOnly: true,
      budgetCeilingCredits: 40,
      maximumCoverMinutes: 10,
      minimumRestMinutes: 15,
    },
    compensation: {
      units: translate(wm, 'exCompUnits'),
      perCoverMinute: 0.8,
      protectedRecoveryMinutes: 10,
      restSchedule: translate(wm, 'exCompRestSchedule'),
      wagesPerMinutePerMember: WAGE,
      terms: translate(wm, 'exCompTerms'),
    },
    acceptanceReview: [
      translate(wm, 'exReviewAgreement'),
      translate(wm, 'exReviewRequirements'),
      translate(wm, 'exReviewMeasures'),
      translate(wm, 'exReviewConsent'),
      translate(wm, 'exReviewRecord'),
      translate(wm, 'exReviewExpansion'),
    ],
    evidence: {
      ...projection,
      members: projection.members.map((m) => ({ ...m, preference: null })),
    },
    forecasts: compareWorkplacePlans(s.seed),
    forecastLabel: translate(wm, 'exForecastLabel'),
  };
}

/** Public planning draft only. No present vote, private reason or live grant. */
export function exportPracticeProposal(s: WorkplaceState) {
  const cover = WORKPLACE_PLANS.find((plan) => plan.id === 'cover') ?? WORKPLACE_PLANS[0];
  return {
    kind: 'reversible-working-agreement-draft',
    version: 1,
    status: 'draft',
    liveControl: false,
    localApprovals: translate(wm, 'prLocalApprovals'),
    purpose: translate(wm, 'prPurpose'),
    scope: translate(wm, 'prScope'),
    authority: translate(wm, 'prAuthority'),
    decisions: [
      translate(wm, 'prDecisionUnderstand'),
      translate(wm, 'prDecisionPolicy'),
      translate(wm, 'prDecisionCover'),
    ],
    data: translate(wm, 'prData'),
    limits: {
      minimumRestMinutes: cover.protectedRestMinutes,
      maximumCoverMinutes: cover.optionalCoverMinutes,
      improvementBudgetCredits: 40,
      units: translate(wm, 'prUnits'),
    },
    repayment: {
      compensationPerMinuteCredits: cover.compensationPerMinute,
      recoveryMinutes: cover.recoveryMinutes,
      funding: translate(wm, 'prFunding'),
      withdrawal: translate(wm, 'prWithdrawal'),
    },
    stopConditions: [
      translate(wm, 'prStopWithdrawal'),
      translate(wm, 'prStopHold'),
      translate(wm, 'prStopUnfunded'),
      translate(wm, 'prStopChangedTerms'),
      translate(wm, 'prStopObjection'),
    ],
    rollback: translate(wm, 'prRollback'),
    review: [
      translate(wm, 'prReviewExplicit'),
      translate(wm, 'prReviewReceipts'),
      translate(wm, 'prReviewRepaid'),
      translate(wm, 'prReviewOwed'),
    ],
    sourceExercise: { profile: s.campaign?.profile ?? null, plan: s.planId, revision: s.revision },
  };
}

export type WorkplaceCommand =
  | {
      [K in Exclude<keyof WorkplaceActions, 'tick'>]: {
        type: K;
        args: Parameters<WorkplaceActions[K]>;
      };
    }[Exclude<keyof WorkplaceActions, 'tick'>]
  | { type: 'tick'; args: Parameters<WorkplaceActions['tick']> };
export interface WorkplaceReduction extends WorkplaceTransitionResult {
  state: WorkplaceState;
}

function record(s: WorkplaceState, actorId: string, kind: string, detail: string) {
  const last = s.events.at(-1);
  const parsed = last ? Number(last.id.slice(2)) : 0;
  const id = Number.isFinite(parsed) && parsed >= 0 ? parsed + 1 : s.events.length + 1;
  s.events.push({ id: `e-${id}`, minute: s.minute, actorId, kind, detail });
  if (s.events.length > 120) s.events.splice(0, s.events.length - 120);
}
function invalidate(s: WorkplaceState) {
  s.revision += 1;
  for (const m of s.members) {
    m.understood = false;
    m.ballot = null;
    m.coverConsent = null;
  }
  if (s.improvement) {
    s.improvement.acknowledged = false;
    if (s.phase === 'deliberating') delete s.improvement.advice;
  }
  if (s.campaign) {
    s.campaign.checks = {};
    s.campaign.adviserAcknowledged = false;
    s.campaign.agreementProved = false;
    refillUnderstoodChecks(s);
  }
}
function releaseCover(s: WorkplaceState) {
  s.finance.compensationReserve = 0;
  s.coverRemainingMinutes = 0;
  s.activeCoverMemberId = null;
}
/** Recovery is delivered by model time, never by settlement or a promise alone. */
function deliverRecovery(
  s: WorkplaceState,
  minutes: number,
  coverMemberId: string | null = null,
  coveredMinutes = 0
) {
  for (const m of s.members) {
    if (m.recoveryOwedMinutes <= 0 || s.activeCoverMemberId === m.id) continue;
    const available = Math.max(0, minutes - (m.id === coverMemberId ? coveredMinutes : 0));
    const recovery = Math.min(available, m.recoveryOwedMinutes);
    m.recoveryMinutes += recovery;
    m.recoveryOwedMinutes = Math.max(0, m.recoveryOwedMinutes - recovery);
    if (recovery > 0 && m.recoveryOwedMinutes <= 1e-8) {
      m.recoveryOwedMinutes = 0;
      m.recoveryMinutes = 10;
      s.promisesKept += 1;
      record(s, m.id, 'recovery-delivered', translate(wm, 'evRecoveryDelivered'));
    }
  }
}
function settle(s: WorkplaceState, reason: string) {
  releaseCover(s);
  // A reload of a handoff deliberation stopped nothing: it was never run, and
  // it resumes with the arrangement its members were deciding (shiftResumable).
  if (
    s.improvement &&
    s.minute < s.durationMinutes &&
    !(reason === RELOAD_SAFETY_DETAIL && s.phase === 'deliberating')
  )
    s.improvement.stopped = true;
  s.finance.wageReserve = 0;
  for (const m of s.members) {
    m.sharing = false;
    m.shareUntilMinute = null;
    m.coverConsent = null;
    m.understood = false;
    m.ballot = null;
  }
  if (s.campaign) {
    s.campaign.checks = {};
    s.campaign.adviserAcknowledged = false;
  }
  s.phase = 'review';
  s.reviewReason = reason;
  record(s, 'system', 'settled', reason);
}

/** Working if unrelated orders, duplicate receipts and a reset material session earn no mission credit. */
/** A bench reading of Monday's sample, as the store sends it; null when malformed. */
function validSampleReading(value: unknown, batchId: string): WorkplaceSampleReading | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const r = value as Record<string, unknown>;
  const score = (n: unknown) => n === null || (finite(n) && n >= 0 && n <= 100);
  return r.batchId === batchId &&
    typeof r.tested === 'boolean' &&
    typeof r.passed === 'boolean' &&
    score(r.quality) &&
    score(r.minimum)
    ? (r as unknown as WorkplaceSampleReading)
    : null;
}

/**
 * 5.7: Monday's sample, as the store reads the lab's bench. Once the bench is
 * read, Monday holds the line only when a real batch of the season's order
 * awaits its test, from Monday's minute on; Quality's inspection puts that
 * batch first on the bench, and the hold ends when the bench has read it:
 * the result is the batch's own stamp against the order's minimum. A sample
 * that leaves the bench untested (shipped, recalled, held) ends the hold too,
 * so nothing here can keep the line held. A scripted inspection a save began
 * before the bench was read finishes on its own terms.
 * Working if Monday holds only with a pending sample, and the record names
 * the real stamp.
 */
function observeMondaySample(
  s: WorkplaceState,
  startMinute: number,
  observation?: WorkplaceMissionObservation
) {
  const c = s.campaign;
  if (
    s.mode !== 'game' ||
    c?.shift !== 1 ||
    c.inspectionComplete ||
    !observation ||
    observation.pendingSampleBatchId === undefined
  )
    return;
  // A Monday this build began before its minute reads the bench; one a save
  // brought back already held (scripted) finishes on the scripted terms.
  if (c.mondaySample === undefined) {
    if (c.decision !== null || c.inspectionUntilMinute !== null || startMinute >= mondayMinute(s))
      return;
    c.mondaySample = null;
  }
  if (c.mondaySample === null) {
    const pending = observation.pendingSampleBatchId;
    if (
      typeof pending === 'string' &&
      pending.length > 0 &&
      pending.length <= 200 &&
      s.minute >= mondayMinute(s)
    ) {
      c.mondaySample = { batchId: pending, heldAtMinute: s.minute };
      record(s, 'quality', 'sample-held', translate(wm, 'evSampleHeld', { batch: pending }));
    }
    return;
  }
  const sample = c.mondaySample;
  const reading = validSampleReading(observation.sampleReading, sample.batchId);
  if (!reading) return;
  if (c.decision === null) {
    // It left the bench before Quality inspected it: the line runs again,
    // and a later sample of the order may hold it.
    if (!reading.tested) {
      c.mondaySample = null;
      record(s, 'quality', 'sample-left', translate(wm, 'evSampleLeft', { batch: sample.batchId }));
    }
    return;
  }
  if (c.inspectionUntilMinute === null || s.minute < c.inspectionUntilMinute) return;
  c.inspectionComplete = true;
  const params = {
    batch: sample.batchId,
    quality: reading.quality === null ? '-' : formatFixed(reading.quality, 1),
    minimum: reading.minimum === null ? '-' : formatFixed(reading.minimum, 0),
  };
  record(
    s,
    'quality',
    'inspection-completed',
    !reading.tested
      ? translate(wm, 'evSampleLeft', { batch: sample.batchId })
      : translate(wm, reading.passed ? 'evSamplePassed' : 'evSampleFailed', params)
  );
}

function observeMission(s: WorkplaceState, observation?: WorkplaceMissionObservation): number {
  return observeLink(workplaceMission(s), observation);
}
function observeLink(
  m: WorkplaceMission | undefined,
  observation?: WorkplaceMissionObservation
): number {
  if (!m) return 0;
  if (!observation || observation.orderId !== m.orderId || observation.cancelled) {
    m.evidence = 'missing';
    return 0;
  }
  if (
    observation.materialSessionId !== m.materialSessionId ||
    !finite(observation.shippedKg) ||
    observation.shippedKg < m.observedShippedKg ||
    !Array.isArray(observation.manifestIds) ||
    observation.manifestIds.length > 1000 ||
    observation.manifestIds.some((id) => typeof id !== 'string' || !id || id.length > 500)
  ) {
    m.evidence = 'stale';
    return 0;
  }
  if (!finite(observation.qualityFailureKg) || observation.qualityFailureKg !== 0) {
    m.evidence = 'quality-failed';
    return 0;
  }
  const delta = observation.shippedKg - m.observedShippedKg;
  if (delta > 1e-6 && !observation.manifestIds.some((id) => !m.manifestIds.includes(id))) {
    m.evidence = 'stale';
    return 0;
  }
  m.evidence = 'current';
  m.observedShippedKg = observation.shippedKg;
  m.creditedKg = observation.shippedKg - m.startingShippedKg;
  m.manifestIds = [...new Set(observation.manifestIds)];
  return delta;
}

/** A rejected command returns the original object, so callers never publish rejected writes. */
export function transitionWorkplace(
  previous: WorkplaceState,
  command: WorkplaceCommand
): WorkplaceReduction {
  // A refusal keeps its key, so a status line that holds it follows a language
  // switch. Working if a refusal shown in English reads in Portuguese after one.
  const reject = (key: EngineReasonKey): WorkplaceReduction => ({
    changed: false,
    reason: translate(wm, key),
    reasonCopy: { catalog: 'engine', key },
    state: previous,
  });
  if (
    previous.mode === 'pilot' &&
    !['start', 'configure', 'selectPlan', 'stop', 'endExercise'].includes(command.type)
  )
    return reject('rejPilot');
  // Fast-reject no-op ticks before structuredClone(previous) so idle / settled
  // review frames do not deep-clone the entire workplace state at tick frequency.
  if (command.type === 'tick') {
    const [delta, shipped, emergency] = command.args;
    if (
      (!['active', 'review'].includes(previous.phase) &&
        !(previous.phase === 'deliberating' && workplaceMission(previous))) ||
      !finite(delta) ||
      delta <= 0 ||
      delta > 1e6 ||
      !finite(shipped) ||
      shipped < 0 ||
      shipped > 1e9 ||
      typeof emergency !== 'boolean'
    )
      return reject('rejNoTick');
    if (
      previous.phase === 'review' &&
      (emergency || !previous.members.some((m) => m.recoveryOwedMinutes > 0))
    ) {
      const observing = !(previous.campaign?.shift === 2 || previous.improvement);
      const hasAnyLink = Boolean(
        workplaceMission(previous) || previous.campaign?.followOn || previous.campaign?.sequenced
      );
      if (!observing || !hasAnyLink) return reject('rejNoRecovery');
    }
  }
  const s = structuredClone(previous);
  const member = (id: string) => s.members.find((m) => m.id === id);
  const deliberating = s.phase === 'deliberating';
  switch (command.type) {
    case 'beginImprovement': {
      const [profile, revision, mission, mode = s.mode] = command.args;
      if (
        revision !== s.revision ||
        !Number.isSafeInteger(revision) ||
        s.improvement ||
        !['idle', 'review'].includes(s.phase) ||
        !WORKPLACE_PROFILES.includes(profile) ||
        !['game', 'workshop'].includes(mode) ||
        (mode !== s.mode && s.phase !== 'idle') ||
        improvementObligations(s).length ||
        (mission && !validWorkplaceMission(mission))
      )
        return reject('rejBeginImprovement');
      const approach = MANAGEMENT_APPROACHES.find((a) => a.id === profile);
      if (s.phase === 'idle' && !approach) return reject('rejBeginImprovement');
      const fresh = createWorkplace(mode, s.seed);
      keepArrangements(fresh, s.arrangementsInPlace);
      fresh.phase = 'deliberating';
      fresh.revision = s.revision + 1;
      Object.assign(
        fresh,
        s.phase === 'idle' && approach
          ? structuredClone(approach.settings)
          : {
              practices: [...s.practices],
              workerAutonomy: s.workerAutonomy,
              governance: s.governance,
              aiAuthority: s.aiAuthority,
            }
      );
      fresh.finance.cash = s.finance.cash;
      fresh.finance.initialCapital = s.finance.cash;
      const linked = mission ?? workplaceMission(s);
      fresh.improvement = {
        version: 1,
        origin: saveWorkplace(
          mode === s.mode ? s : createWorkplace(mode, s.seed)
        ) as WorkplaceState,
        history: [],
        ...freshImprovementTerms(),
        ...(linked ? { mission: structuredClone(linked) } : {}),
      };
      record(fresh, 'packing', 'improvement-opened', translate(wm, 'evImprovementOpened'));
      return { state: fresh, changed: true, reason: null };
    }
    case 'cancelImprovement': {
      // Before funding nothing has been bought or worked, so the honest exit
      // is the origin review exactly as it was. Later cycles carry trial pay
      // and are left through their review. Working if a cancelled first shift
      // restores the origin with a newer revision and spends nothing.
      const [revision] = command.args;
      const i = s.improvement;
      if (
        !i ||
        revision !== s.revision ||
        !Number.isSafeInteger(revision) ||
        i.funded ||
        i.history.length > 0 ||
        !['deliberating', 'review'].includes(s.phase) ||
        improvementObligations(s).length
      )
        return reject('rejCancelImprovement');
      const origin = restoreWorkplace(i.origin, true);
      keepArrangements(origin, s.arrangementsInPlace);
      origin.revision = s.revision + 1;
      record(origin, 'members', 'improvement-cancelled', translate(wm, 'evImprovementCancelled'));
      return { state: origin, changed: true, reason: null };
    }
    case 'proposeImprovement': {
      const [id, actor] = command.args;
      const a = HANDOFF_ARRANGEMENTS.find((item) => item.id === id);
      const i = s.improvement;
      if (
        !i ||
        !deliberating ||
        i.funded ||
        !a ||
        a.author !== actor ||
        !member(actor) ||
        (i.proposalId === id && !i.stopped)
      )
        return reject('rejPropose');
      Object.assign(i, freshImprovementTerms(), { proposalId: id, proposerId: actor });
      invalidate(s);
      i.forecastKg = improvementForecast(s).kg;
      record(s, actor, 'improvement-proposed', translate(wm, 'evProposed', { id }));
      break;
    }
    case 'challengeImprovement': {
      const [actor, kind] = command.args;
      const i = s.improvement;
      if (
        !i ||
        !deliberating ||
        !i.proposalId ||
        (!member(actor) && actor !== 'mind') ||
        !IMPROVEMENT_CHALLENGES.includes(kind) ||
        i.challenges.some((c) => c.actorId === actor && c.kind === kind)
      )
        return reject('rejChallenge');
      i.challenges.push({ actorId: actor, kind });
      invalidate(s);
      record(s, actor, 'improvement-challenged', translate(wm, 'evChallenged', { kind }));
      break;
    }
    case 'acknowledgeImprovement': {
      const i = s.improvement;
      if (!i || !deliberating || !i.proposalId) return reject('rejAckChooseTerms');
      const advice = command.args[0];
      const validated = advice === undefined ? undefined : validPackingAdvice(advice);
      if (
        advice !== undefined &&
        (!validated || validated.arrangement !== (i.stopped ? 'steady' : i.proposalId))
      )
        return reject('rejAckInvalidAdvice');
      if (i.acknowledged && (!validated || validated.fingerprint === i.advice?.fingerprint))
        return reject('rejAckAlready');
      const changedAdvice =
        !!i.advice && !!validated && i.advice.fingerprint !== validated.fingerprint;
      invalidate(s);
      if (validated) i.advice = validated;
      i.acknowledged = true;
      if (changedAdvice)
        record(s, 'mind', 'improvement-advice-changed', translate(wm, 'evAdviceChanged'));
      record(
        s,
        'mind',
        'improvement-response',
        validated
          ? translate(wm, 'evResponse', {
              head: validated.reasonToAbstain
                ? translate(wm, 'evResponseAbstain', { reason: validated.reasonToAbstain })
                : translate(wm, 'evResponseStock', {
                    released: formatGrouped(validated.evidence.releasedPackedKg, {
                      maximumFractionDigits: 0,
                    }),
                    held: formatGrouped(validated.evidence.heldPackedKg, {
                      maximumFractionDigits: 0,
                    }),
                    upper: formatGrouped(validated.dispatchUpperKg, { maximumFractionDigits: 0 }),
                  }),
              cost: formatFixed(improvementCost(s), 0),
            })
          : translate(wm, 'evResponseFacilitated')
      );
      break;
    }
    case 'setImprovementEpisode': {
      const [id] = command.args;
      const i = s.improvement;
      if (
        !i ||
        !deliberating ||
        (id !== null && !HANDOFF_EPISODES.some((e) => e.id === id)) ||
        (i.episode?.id ?? null) === id
      )
        return reject('rejEpisode');
      if (id === null) delete i.episode;
      else i.episode = { id, actorId: null, choice: null };
      invalidate(s);
      record(
        s,
        'team',
        'improvement-episode',
        translate(wm, 'evEpisode', { episode: id ?? 'ordinary' })
      );
      break;
    }
    case 'respondImprovementEpisode': {
      const [actor, choice] = command.args;
      const i = s.improvement;
      if (
        !i?.episode ||
        !deliberating ||
        !member(actor) ||
        !HANDOFF_EPISODE_CHOICES.some((c) => c.id === choice) ||
        (i.episode.actorId === actor && i.episode.choice === choice)
      )
        return reject('rejEpisodeResponse');
      i.episode = { ...i.episode, actorId: actor, choice };
      invalidate(s);
      record(
        s,
        actor,
        'improvement-episode-response',
        translate(wm, 'evEpisodeResponse', { episode: i.episode.id, choice })
      );
      break;
    }
    case 'stopImprovement': {
      const [actor] = command.args;
      const i = s.improvement;
      if (
        !i ||
        !['deliberating', 'active'].includes(s.phase) ||
        i.stopped ||
        !i.proposalId ||
        (!member(actor) && actor !== 'mind')
      )
        return reject('rejStopImprovement');
      i.stopped = true;
      if (deliberating) invalidate(s);
      record(s, actor, 'improvement-stopped', translate(wm, 'evImprovementStopped'));
      break;
    }
    case 'acknowledgeImprovementReview': {
      const i = s.improvement;
      // A deliberation a reload interrupted was never worked: it resumes, and
      // is never reviewed into a cycle against MAX_IMPROVEMENT_CYCLES.
      if (i && shiftResumable(s)) return reject('rejAckReviewResume');
      if (!i || s.phase !== 'review' || i.reviewAcknowledged) return reject('rejAckReview');
      i.reviewAcknowledged = true;
      record(
        s,
        'mind',
        'improvement-forecast-review',
        i.advice
          ? i.advice.reasonToAbstain
            ? translate(wm, 'evReviewAbstained', {
                reason: i.advice.reasonToAbstain,
                shipped: plainNumber(s.shippedKg),
              })
            : translate(wm, 'evReviewBound', {
                upper: plainNumber(i.advice.dispatchUpperKg),
                shipped: plainNumber(s.shippedKg),
              })
          : translate(wm, 'evReviewLegacy', {
              forecast: plainNumber(i.forecastKg ?? 0),
              shipped: plainNumber(s.shippedKg),
            })
      );
      break;
    }
    case 'voteImprovementReview': {
      const [actor, verdict] = command.args;
      const i = s.improvement;
      if (
        !i ||
        s.phase !== 'review' ||
        !i.reviewAcknowledged ||
        i.verdict ||
        !member(actor) ||
        !IMPROVEMENT_VERDICTS.includes(verdict) ||
        i.ballots[actor] === verdict ||
        (verdict === 'adopt' && (!i.funded || i.stopped || s.minute !== s.durationMinutes))
      )
        return reject('rejVoteReview');
      i.ballots[actor] = verdict;
      s.revision += 1;
      record(s, actor, 'improvement-review-ballot', translate(wm, 'evReviewBallot', { verdict }));
      break;
    }
    case 'finishImprovementReview': {
      const i = s.improvement;
      const winner = improvementReviewWinner(s);
      if (
        !i ||
        s.phase !== 'review' ||
        !i.reviewAcknowledged ||
        i.verdict ||
        command.args[0] !== s.revision ||
        !Number.isSafeInteger(command.args[0]) ||
        !winner ||
        improvementObligations(s).length ||
        (winner === 'adopt' && (!i.funded || i.stopped || s.minute !== s.durationMinutes))
      )
        return reject('rejFinishReview');
      i.verdict = winner;
      s.revision += 1;
      record(s, 'members', 'improvement-reviewed', translate(wm, 'evReviewed', { winner }));
      break;
    }
    case 'continueImprovement': {
      const [revision, mission] = command.args;
      const i = s.improvement;
      if (
        !i ||
        s.phase !== 'review' ||
        !i.verdict ||
        revision !== s.revision ||
        !Number.isSafeInteger(revision) ||
        improvementObligations(s).length ||
        i.history.length + 1 >= MAX_IMPROVEMENT_CYCLES ||
        (mission && !validWorkplaceMission(mission))
      )
        return reject('rejContinue');
      const { improvement: _improvement, ...snapshot } = saveWorkplace(s) as WorkplaceState;
      const history = [...i.history, { ...improvementTerms(s), snapshot }];
      const fresh = createWorkplace(s.mode, s.seed === 0xffffffff ? 1 : s.seed + 1);
      keepArrangements(fresh, s.arrangementsInPlace);
      Object.assign(fresh, {
        phase: 'deliberating',
        revision: s.revision + 1,
        practices: [...s.practices],
        workerAutonomy: s.workerAutonomy,
        governance: s.governance,
        aiAuthority: s.aiAuthority,
      });
      fresh.finance.cash = s.finance.cash;
      fresh.finance.initialCapital = s.finance.cash;
      const linked = mission ?? i.mission;
      fresh.improvement = {
        version: 1,
        origin: structuredClone(i.origin),
        history,
        ...freshImprovementTerms(),
        ...(linked ? { mission: structuredClone(linked) } : {}),
      };
      const next =
        i.verdict === 'adopt'
          ? i.proposalId
          : i.verdict === 'amend'
            ? i.proposalId === 'briefing'
              ? 'buffer'
              : 'briefing'
            : null;
      if (next) {
        const arrangement = HANDOFF_ARRANGEMENTS.find((a) => a.id === next);
        if (arrangement) {
          fresh.improvement.proposalId = next;
          fresh.improvement.proposerId = arrangement.author;
          fresh.improvement.forecastKg = improvementForecast(fresh).kg;
        }
      }
      record(fresh, 'members', 'improvement-continued', translate(wm, 'evContinued'));
      return { state: fresh, changed: true, reason: null };
    }
    case 'resumeShift': {
      if (!Number.isSafeInteger(command.args[0]) || command.args[0] !== s.revision)
        return reject('rejStaleRevision');
      if (!shiftResumable(s)) return reject('rejResumeShift');
      const pause = campaignShiftPause(s);
      // Back to deliberation at the minute reached. invalidate() keeps every
      // understanding, ballot and proof expired; checks and cover consent were
      // cleared by the pausing settle, so nothing runs without fresh consent.
      s.phase = 'deliberating';
      s.reviewReason = null;
      if (s.improvement) {
        s.improvement.reviewAcknowledged = false;
        s.improvement.ballots = {};
      }
      invalidate(s);
      // The plant ticks in fractions of a minute; name the whole minute, as the
      // resume note beside this receipt does.
      record(
        s,
        'team',
        'shift-resumed',
        translate(
          wm,
          pause === 'safety'
            ? 'evShiftResumedAfterSafety'
            : pause === 'objection'
              ? 'evShiftResumedAfterObjection'
              : 'evShiftResumed',
          { minute: formatFixed(s.minute, 0) }
        )
      );
      break;
    }
    case 'closeImprovement': {
      // Every handoff shift's honest exit once decided, the first included:
      // nothing owed is dropped and no new shift opens. Cancelling restores the
      // origin only before funding; afterwards pay was paid, so the experiment
      // ends at idle, as leaving a season does. Working if a verdict on any
      // shift, the eighth too, can end the experiment without another shift.
      const [revision] = command.args;
      const i = s.improvement;
      if (
        !i ||
        s.phase !== 'review' ||
        !i.verdict ||
        revision !== s.revision ||
        !Number.isSafeInteger(revision) ||
        improvementObligations(s).length
      )
        return reject('rejCloseImprovement');
      const fresh = createWorkplace(s.mode, s.seed === 0xffffffff ? 1 : s.seed + 1);
      fresh.revision = s.revision + 1;
      // 5.9: what the experiment adopted stays in place after it closes.
      keepArrangements(fresh, retainedArrangements(s, true));
      return { state: fresh, changed: true, reason: null };
    }
    case 'startCampaign': {
      const [profile, seed = 1, mission, reserveBrought = 0, season] = command.args;
      if (
        s.phase !== 'idle' ||
        s.campaign ||
        !WORKPLACE_PROFILES.includes(profile) ||
        !validSeed(seed) ||
        !validReserve(reserveBrought) ||
        (season !== undefined && !validSeasonNumber(season)) ||
        (mission !== undefined &&
          (!validWorkplaceMission(mission) ||
            mission.creditedKg !== 0 ||
            mission.evidence !== 'current'))
      )
        return reject('rejStartCampaign');
      const approach = MANAGEMENT_APPROACHES.find((item) => item.id === profile);
      if (!approach) return reject('rejStartCampaign');
      const fresh = createWorkplace('game', seed);
      keepArrangements(fresh, s.arrangementsInPlace);
      fresh.phase = 'deliberating';
      fresh.revision = s.revision + 1;
      fresh.campaign = {
        version: 1,
        profile,
        shift: 0,
        history: [],
        checks: {},
        decision: null,
        inspectionUntilMinute: null,
        inspectionComplete: false,
        adviserAcknowledged: false,
        repairs: 0,
        agreementProved: false,
        ...(mission ? { mission: structuredClone(mission) } : {}),
        // 5.10: the seed draws this season's order of pressures, who declines
        // cover and Monday's minute.
        draw: seasonDraw(seed),
        // 5.9: the last season's Reserve Fund opens this one's books.
        ...(reserveBrought > 0 ? { reserveBrought } : {}),
        // Review 2: the season's place in the order seasons began.
        ...(season !== undefined ? { season } : {}),
      };
      fresh.finance.cash += reserveBrought;
      fresh.finance.initialCapital += reserveBrought;
      Object.assign(fresh, structuredClone(approach.settings));
      record(fresh, 'system', 'campaign-started', translate(wm, 'evCampaignStarted'));
      if (reserveBrought > 0)
        record(
          fresh,
          'members',
          'reserve-brought',
          translate(wm, 'evReserveBrought', { amount: formatFixed(reserveBrought, 2) })
        );
      return { state: fresh, changed: true, reason: null };
    }
    case 'nextCampaignShift': {
      const [followOn] = command.args;
      // The next order is linked only once the current link is met, so a
      // commitment is never swapped for easier credit. Working if the season's
      // delivery stays the commitment's and later receipts still earn.
      const link = s.campaign?.followOn ?? s.campaign?.mission;
      if (
        !s.campaign ||
        s.campaign.shift >= 2 ||
        s.phase !== 'review' ||
        s.members.some((m) => m.recoveryOwedMinutes > 0) ||
        s.objections.some((o) => o.status === 'open') ||
        (followOn !== undefined &&
          (!s.campaign.mission ||
            s.campaign.mission.evidence !== 'current' ||
            s.campaign.mission.creditedKg + 1e-6 < s.campaign.mission.targetKg ||
            !link ||
            (link.evidence === 'current' && link.creditedKg + 1e-6 < link.targetKg) ||
            !validWorkplaceMission(followOn) ||
            followOn.creditedKg !== 0 ||
            followOn.evidence !== 'current' ||
            followOn.orderId === s.campaign.mission.orderId))
      )
        return reject('rejNextShift');
      const history = [...s.campaign.history, campaignRecord(s)];
      const fresh = createWorkplace('game', (s.seed + 1) >>> 0);
      keepArrangements(fresh, s.arrangementsInPlace);
      fresh.phase = 'deliberating';
      fresh.revision = s.revision + 1;
      fresh.practices = [...s.practices];
      fresh.workerAutonomy = s.workerAutonomy;
      fresh.governance = s.governance;
      fresh.aiAuthority = s.aiAuthority;
      fresh.finance.cash = s.finance.cash;
      fresh.finance.initialCapital = s.finance.cash;
      fresh.campaign = {
        version: 1,
        profile: s.campaign.profile,
        shift: s.campaign.shift + 1,
        history,
        checks: {},
        decision: null,
        inspectionUntilMinute: null,
        inspectionComplete: false,
        adviserAcknowledged: false,
        repairs: 0,
        agreementProved: false,
        ...(s.campaign.mission ? { mission: structuredClone(s.campaign.mission) } : {}),
        ...(s.campaign.draw ? { draw: structuredClone(s.campaign.draw) } : {}),
        ...(s.campaign.reserveBrought !== undefined
          ? { reserveBrought: s.campaign.reserveBrought }
          : {}),
        ...(s.campaign.season !== undefined ? { season: s.campaign.season } : {}),
        ...(s.campaign.understoodChecks
          ? { understoodChecks: structuredClone(s.campaign.understoodChecks) }
          : {}),
      };
      refillUnderstoodChecks(fresh);
      const nextLink = followOn ?? s.campaign.followOn;
      if (nextLink) fresh.campaign.followOn = structuredClone(nextLink);
      record(fresh, 'system', 'campaign-shift-opened', translate(wm, 'evShiftOpened'));
      return { state: fresh, changed: true, reason: null };
    }
    case 'leaveCampaign': {
      // An honest exit: nothing owed is dropped and nothing is presented as a
      // completed review. The store keeps the stopped season as left early.
      // Working if leaving needs a settled, debt-free shift and ends at idle.
      const [revision] = command.args;
      const c = s.campaign;
      if (
        s.mode !== 'game' ||
        !c ||
        s.improvement ||
        revision !== s.revision ||
        !Number.isSafeInteger(revision) ||
        !['deliberating', 'review'].includes(s.phase) ||
        (s.phase === 'review' && c.shift === 2) ||
        improvementObligations(s).length ||
        c.history.some((h) => h.members.some((m) => m.recoveryOwedMinutes > 0))
      )
        return reject('rejLeaveCampaign');
      const fresh = createWorkplace('game', s.seed === 0xffffffff ? 1 : s.seed + 1);
      keepArrangements(fresh, s.arrangementsInPlace);
      fresh.revision = s.revision + 1;
      return { state: fresh, changed: true, reason: null };
    }
    case 'endExercise': {
      // 'start' only reopens the same mode, and every season, mode and
      // participation choice needs idle, so a settled standalone exercise
      // needs its own exit. It owes nothing ('start' would discard it too).
      // Working if a game, workshop or pilot review returns to the setup form.
      const [revision] = command.args;
      if (
        s.campaign ||
        s.improvement ||
        s.phase !== 'review' ||
        revision !== s.revision ||
        !Number.isSafeInteger(revision) ||
        s.members.some((m) => m.recoveryOwedMinutes > 0)
      )
        return reject('rejEndExercise');
      // Idle is the game's setup: the season and the automatic demo start there.
      const fresh = createWorkplace('game', s.seed);
      keepArrangements(fresh, s.arrangementsInPlace);
      fresh.revision = s.revision + 1;
      return { state: fresh, changed: true, reason: null };
    }
    case 'answerCheck': {
      const [actor, question, answer] = command.args;
      const check = WORKPLACE_CHECKS.find((q) => q.id === question);
      if (
        !s.campaign ||
        !deliberating ||
        (!member(actor) && actor !== 'mind') ||
        !check ||
        !requiredChecks(actor).includes(question) ||
        !check.options.some((option) => option.value === answer)
      )
        return reject('rejAnswerCheck');
      const answers = s.campaign.checks[actor] ?? {};
      if (answers[question] === answer) return reject('rejAnswerUnchanged');
      s.campaign.checks[actor] = { ...answers, [question]: answer };
      rememberCheck(s, actor, question, answer === check.correct);
      if (actor === 'mind') s.campaign.adviserAcknowledged = checksPassed(s.campaign, actor);
      else {
        const m = member(actor);
        if (m) {
          m.understood = false;
          m.ballot = null;
          m.coverConsent = null;
        }
      }
      record(
        s,
        actor,
        answer === check.correct ? 'understanding-demonstrated' : 'clarification-needed',
        answer === check.correct
          ? translate(wm, 'evCheckCorrect', { question })
          : check.clarification
      );
      // A clarification kept on a status line follows a language switch.
      return answer === check.correct
        ? { state: s, changed: true, reason: null }
        : {
            state: s,
            changed: true,
            reason: check.clarification,
            reasonCopy: { catalog: 'campaign', key: `${check.id}Clarification` },
          };
    }
    case 'campaignDecision': {
      const [decision, actor] = command.args;
      const c = s.campaign;
      const choice = c && CAMPAIGN_SHIFTS[c.shift]?.choices.find((item) => item.id === decision);
      if (!c || !choice || choice.actorId !== actor || !member(actor))
        return reject('rejDecisionRole');
      if (decision === 'penalize-refusal') return reject('rejPenalizeRefusal');
      if (decision === 'skip-inspection') return reject('rejSkipInspection');
      if (c.shift === 1) {
        if (s.phase !== 'active' || !mondayHolds(s) || c.decision !== null)
          return reject('rejInspectionTiming');
        c.decision = decision;
        c.inspectionUntilMinute = s.minute + 5;
        // 5.7: a real sample goes first on the lab's bench (the store puts it
        // there); the hold lasts until the bench has read it.
        record(
          s,
          actor,
          'inspection-started',
          translate(wm, c.mondaySample ? 'evInspectionStartedSample' : 'evInspectionStarted')
        );
      } else {
        if (!deliberating || c.decision === decision) return reject('rejDifferentResponse');
        c.decision = decision;
        if (c.shift === 0 || c.shift === 2) {
          s.targetKg = decision === 'renegotiate' ? 480 : 600;
          if (c.mission)
            c.mission.targetKg =
              c.mission.originalTargetKg *
              (decision === 'renegotiate' ||
              (c.shift === 2 && c.history[0]?.decision === 'renegotiate')
                ? 0.8
                : 1);
        }
        if (c.shift === 2 && c.repairs === 0) {
          c.repairs = 1;
          record(s, 'mind', 'adviser-correction', translate(wm, 'evAdviserCorrection'));
        }
        invalidate(s);
        record(s, actor, 'episode-decision', translate(wm, 'evEpisodeDecision', { decision }));
      }
      break;
    }
    case 'respondToPressure': {
      const [id, response] = command.args;
      const pressure = campaignPressure(s);
      const reviewRepair =
        response === 'protect-boundary' &&
        s.phase === 'review' &&
        pressure &&
        s.objections.some((o) => o.statement === pressure.objection && o.status === 'open');
      if (
        (!deliberating && !reviewRepair) ||
        !pressure ||
        pressure.id !== id ||
        !['accept-demand', 'protect-boundary'].includes(response)
      )
        return reject('rejPressureCard');
      const prefix = `${id}: `;
      const protectedTerms = s.events.some(
        (event) => event.kind === 'pressure-protected' && event.detail.startsWith(prefix)
      );
      if (
        protectedTerms ||
        (response === 'accept-demand' &&
          s.objections.some((o) => o.statement === pressure.objection))
      )
        return reject('rejPressureReviewed');
      if (response === 'accept-demand') {
        if (s.objections.length >= 32) return reject('rejObjectionRecordFull');
        s.objections.push({
          id: `o-${s.objections.length + 1}`,
          actorId: pressure.challenger,
          kind: pressure.kind,
          statement: pressure.objection,
          status: 'open',
          resolution: null,
        });
        record(s, pressure.challenger, 'pressure-challenged', `${prefix}${pressure.objection}`);
        invalidate(s);
        return {
          state: s,
          changed: true,
          reason: translate(wm, 'reasonDemandBlocked'),
          reasonCopy: { catalog: 'engine', key: 'reasonDemandBlocked' },
        };
      }
      record(s, 'coordinator', 'pressure-protected', `${prefix}${pressure.repair}`);
      invalidate(s);
      return {
        state: s,
        changed: true,
        reason: translate(wm, 'reasonTermsRestated'),
        reasonCopy: { catalog: 'engine', key: 'reasonTermsRestated' },
      };
    }
    case 'start': {
      if (s.improvement) return reject('rejStartDuringImprovement');
      const [mode, seed = 1] = command.args;
      if (!MODES.includes(mode) || !validSeed(seed)) return reject('rejInvalidModeSeed');
      if (s.campaign) return reject('rejCampaignReset');
      if (s.phase === 'active' || s.members.some((m) => m.recoveryOwedMinutes > 0))
        return reject('rejStopActiveFirst');
      const fresh = createWorkplace(mode, seed);
      keepArrangements(fresh, s.arrangementsInPlace);
      fresh.phase = 'deliberating';
      fresh.revision = s.revision + 1;
      record(fresh, 'system', 'started', translate(wm, 'evStarted'));
      return { state: fresh, changed: true, reason: null };
    }
    case 'configure': {
      if (!deliberating) return reject('rejConfigureOnly');
      const [settings] = command.args;
      if (
        !settings ||
        typeof settings !== 'object' ||
        Object.keys(settings).some(
          (k) => !['practices', 'workerAutonomy', 'governance', 'aiAuthority'].includes(k)
        )
      )
        return reject('rejUnknownField');
      const { practices, workerAutonomy, governance, aiAuthority } = settings;
      if (
        practices !== undefined &&
        (!Array.isArray(practices) ||
          practices.some((p) => !PRACTICES.some((known) => known.id === p)) ||
          new Set(practices).size !== practices.length)
      )
        return reject('rejUnknownPractice');
      if (
        workerAutonomy !== undefined &&
        !['directed', 'individual', 'team'].includes(workerAutonomy)
      )
        return reject('rejInvalidAutonomy');
      if (
        governance !== undefined &&
        !['consultative', 'team-consent', 'member-vote'].includes(governance)
      )
        return reject('rejInvalidGovernance');
      if (aiAuthority !== undefined && !['advice', 'bounded'].includes(aiAuthority))
        return reject('rejInvalidAuthority');
      const next = {
        practices: [...(practices ?? s.practices)],
        workerAutonomy: mergedAutonomy(workerAutonomy ?? s.workerAutonomy),
        governance: governance ?? s.governance,
        aiAuthority: aiAuthority ?? s.aiAuthority,
      };
      // Practices are a set: toggling one off and on again reorders the list
      // without changing any term. Working if the same set in another order
      // keeps every recorded check, ballot and consent.
      if (
        JSON.stringify({ ...next, practices: [...next.practices].sort() }) ===
        JSON.stringify({
          practices: [...s.practices].sort(),
          workerAutonomy: s.workerAutonomy,
          governance: s.governance,
          aiAuthority: s.aiAuthority,
        })
      )
        return reject('rejConfigUnchanged');
      if (
        s.objections.some((o) => o.status === 'open') &&
        s.practices.some((p) => !next.practices.includes(p))
      )
        return reject('rejResolveBeforeRemoving');
      Object.assign(s, next);
      // New terms: every check is asked again (5.2).
      if (s.campaign) delete s.campaign.understoodChecks;
      invalidate(s);
      s.chairBallots = {};
      s.electedChair = null;
      record(s, 'team', 'terms-revised', translate(wm, 'evTermsRevised'));
      break;
    }
    case 'selectPlan': {
      const [id] = command.args;
      if (s.improvement && id !== 'steady') return reject('rejNoStacking');
      if (!deliberating || !WORKPLACE_PLANS.some((p) => p.id === id)) return reject('rejKnownPlan');
      if (s.planId === id) return reject('rejPlanUnchanged');
      s.planId = id;
      invalidate(s);
      record(s, 'team', 'plan-revised', translate(wm, 'evPlanRevised'));
      break;
    }
    case 'understand': {
      const m = member(command.args[0]);
      if (!deliberating || !m || m.understood) return reject('rejUnderstand');
      if (s.campaign && !checksPassed(s.campaign, m.id)) return reject('rejUnderstandChecks');
      m.understood = true;
      record(s, m.id, 'understood', translate(wm, 'evUnderstood'));
      break;
    }
    case 'vote': {
      const [id, approve] = command.args;
      const m = member(id);
      if (!deliberating || !m?.understood || typeof approve !== 'boolean' || m.ballot === approve)
        return reject('rejVote');
      m.ballot = approve;
      record(
        s,
        id,
        'ballot',
        approve
          ? translate(wm, 'evBallotApproved')
          : // Kept English: workplaceImprovement.ts and workplaceFairness.ts match this text.
            BALLOT_DECLINED_DETAIL
      );
      break;
    }
    case 'consentToCover': {
      const [id, accept] = command.args;
      const m = member(id);
      if (
        !deliberating ||
        !m?.understood ||
        typeof accept !== 'boolean' ||
        s.planId !== 'cover' ||
        m.coverConsent === accept
      )
        return reject('rejCoverConsent');
      if (accept && !eligibleCover(m)) return reject('rejNotQualified');
      m.coverConsent = accept;
      record(
        s,
        id,
        'cover-consent',
        accept ? translate(wm, 'evCoverAccepted') : translate(wm, 'evCoverDeclined')
      );
      break;
    }
    case 'sharePreference': {
      const [id, share] = command.args;
      const m = member(id);
      if (
        !m ||
        typeof share !== 'boolean' ||
        !['deliberating', 'active'].includes(s.phase) ||
        m.sharing === share
      )
        return reject('rejShare');
      m.sharing = share;
      m.shareUntilMinute = share ? s.durationMinutes : null;
      record(
        s,
        id,
        'privacy-consent',
        share ? translate(wm, 'evPreferenceShared') : translate(wm, 'evPreferenceHidden')
      );
      break;
    }
    case 'chooseTask': {
      const [id, task] = command.args;
      const m = member(id);
      if (
        !deliberating ||
        !s.practices.includes('work-choice') ||
        s.workerAutonomy === 'directed' ||
        !m ||
        !m.eligibleTasks.includes(task) ||
        m.chosenTask === task
      )
        return reject('rejChooseTask');
      m.chosenTask = task;
      invalidate(s);
      record(s, id, 'work-choice', translate(wm, 'evTaskChanged'));
      break;
    }
    case 'simulateResponses': {
      if (!deliberating || s.mode !== 'game') return reject('rejSimulateMode');
      const [plant] = command.args;
      let changed = false;
      const refusals: { actor: string; key: AuthoredRefusalKey }[] = [];
      // 5.3: the adviser is not the player's role either; it answers its own
      // checks from its terms (bounded authority), as the members do.
      if (s.campaign && !checksPassed(s.campaign, 'mind')) {
        for (const question of requiredChecks('mind')) {
          const check = WORKPLACE_CHECKS.find((q) => q.id === question);
          if (!check || s.campaign.checks.mind?.[question] === check.correct) continue;
          s.campaign.checks.mind = { ...s.campaign.checks.mind, [question]: check.correct };
          rememberCheck(s, 'mind', question, true);
        }
        s.campaign.adviserAcknowledged = true;
        changed = true;
      }
      for (const m of s.members) {
        if (s.campaign) {
          // Working if peer simulation never fills any playable Packing decision,
          // even after correct answers or explicit confirmation. Comprehension
          // grants neither a ballot nor individual extra-duty consent.
          if (m.id === 'packing') continue;
          for (const question of requiredChecks(m.id)) {
            if (s.campaign.checks[m.id]?.[question] !== undefined) continue;
            const check = WORKPLACE_CHECKS.find((q) => q.id === question);
            if (!check) continue;
            s.campaign.checks[m.id] = {
              ...s.campaign.checks[m.id],
              [question]: check.correct,
            };
            rememberCheck(s, m.id, question, true);
            changed = true;
          }
          if (!checksPassed(s.campaign, m.id)) continue;
        }
        const answer = authoredResponse(s, m.id, plant ?? {});
        if (!m.understood) {
          m.understood = true;
          changed = true;
        }
        // In a season an authored role owns its answers and gives them afresh
        // each time it is asked (5.3), so a refusal lifts when its reason
        // does. Outside a season a recorded answer stands, as before.
        if (s.campaign ? m.ballot !== answer.ballot : m.ballot === null) {
          m.ballot = answer.ballot;
          changed = true;
        }
        if (
          answer.cover !== null &&
          (s.campaign ? m.coverConsent !== answer.cover : m.coverConsent === null)
        ) {
          m.coverConsent = answer.cover;
          changed = true;
        }
        for (const key of [answer.ballotReason, answer.coverReason])
          if (key) refusals.push({ actor: m.id, key });
      }
      if (!changed) return reject('rejAuthoredAlready');
      record(
        s,
        'simulation',
        'authored-responses',
        s.campaign ? translate(wm, 'evAuthoredCampaign') : translate(wm, 'evAuthoredRoles')
      );
      for (const r of refusals) record(s, r.actor, 'authored-refusal', translate(wm, r.key));
      if (refusals.length > 0)
        return {
          state: s,
          changed: true,
          reason: refusals.map((r) => translate(wm, r.key)).join(' '),
          reasonCopy: {
            catalog: 'engine',
            key: 'readinessRefused',
            params: { reasons: refusals.map((r) => r.key).join(' ') },
          },
        };
      break;
    }
    case 'object': {
      const [id, kind] = command.args;
      if (
        (!member(id) && id !== 'mind') ||
        !KINDS.includes(kind) ||
        !['deliberating', 'active'].includes(s.phase)
      )
        return reject('rejObjectRole');
      if (s.objections.some((o) => o.actorId === id && o.kind === kind && o.status === 'open'))
        return reject('rejObjectionOpen');
      if (s.objections.length >= 32) return reject('rejObjectionFull');
      s.objections.push({
        id: `o-${s.objections.length + 1}`,
        actorId: id,
        kind,
        statement: translate(wm, 'objectionStatement', { kind }),
        status: 'open',
        resolution: null,
      });
      record(s, id, 'objection', translate(wm, 'evObjection', { kind }));
      // Voice never costs the season: a campaign shift pauses, and resumes
      // once the raiser resolves it (shiftResumable).
      if (s.phase === 'active')
        settle(s, pausesCampaign(s) ? OBJECTION_PAUSE_DETAIL : translate(wm, 'settleObjection'));
      break;
    }
    case 'resolveObjection': {
      const [id, actor] = command.args;
      const o = s.objections.find((o) => o.id === id);
      if (
        !['deliberating', 'review'].includes(s.phase) ||
        !o ||
        o.status !== 'open' ||
        o.actorId !== actor
      )
        return reject('rejResolveRaiser');
      const pressure = CAMPAIGN_PRESSURES.find((item) => item.objection === o.statement);
      if (
        pressure &&
        !s.events.some(
          (event) =>
            event.kind === 'pressure-protected' && event.detail.startsWith(`${pressure.id}: `)
        )
      )
        return reject('rejRestateFirst');
      o.status = 'resolved';
      o.resolution = translate(wm, 'objectionResolution', { actor, kind: o.kind });
      record(s, actor, 'objection-resolved', o.resolution);
      break;
    }
    case 'activate': {
      if (!Number.isSafeInteger(command.args[0]) || command.args[0] !== s.revision)
        return reject('rejStaleRevision');
      const readiness = workplaceReadiness(s);
      if (!readiness.allowed)
        return {
          changed: false,
          reason: readiness.reasons.join(' '),
          reasonCopy: {
            catalog: 'engine',
            key: 'readinessRefused',
            params: { reasons: readiness.reasonsCopy.map((line) => line.key).join(' ') },
          },
          state: previous,
        };
      const p = planOf(s);
      // 5.9: a handoff trial the team answered "defer" runs as ordinary paid
      // work and buys nothing, as its outcome says. Working if improvementSpend
      // stays 0 after such a shift is activated.
      if (
        s.improvement &&
        !s.improvement.stopped &&
        !s.improvement.funded &&
        s.improvement.episode?.choice === 'defer'
      ) {
        s.improvement.stopped = true;
        record(s, 'team', 'improvement-stopped', translate(wm, 'evImprovementStopped'));
      }
      // Reloads expire consent. Reserve only unpaid work, retaining the setup
      // already purchased while charging any newly selected setup before work.
      const funding = workplaceFunding(s, p);
      const { resumed, coverLeft } = funding;
      const fromReserve = reserveFunds(s, funding.purchase);
      s.finance.wageReserve = funding.wages;
      s.finance.compensationReserve = funding.compensation;
      s.finance.cash -= funding.purchase;
      s.finance.improvementSpend += funding.purchase;
      // A cancelled proposal authorizes paid steady work, without purchasing
      // the abandoned arrangement. Keep that distinction in its saved receipt.
      if (s.improvement && !s.improvement.stopped) s.improvement.funded = true;
      if (coverLeft > 0) {
        const totals = campaignTotals(s);
        const burden = (id: string) => totals.members.find((m) => m.id === id)?.extraMinutes ?? 0;
        // One member covers a shift: a resumed shift continues with whoever
        // already began, if they consent again; otherwise it has no cover.
        const began = resumed ? s.members.find((m) => m.extraMinutes > 0) : undefined;
        const chosen = began
          ? began.coverConsent === true && eligibleCover(began)
            ? began
            : undefined
          : s.members
              .filter((m) => m.coverConsent === true && eligibleCover(m))
              .sort(
                (a, b) =>
                  // Review 2: on Quality's absence, a member qualified for
                  // release covers first, so cover can release at the bench.
                  Number(qualifiedToCover(b, shiftAbsentee(s))) -
                    Number(qualifiedToCover(a, shiftAbsentee(s))) ||
                  burden(a.id) - burden(b.id) ||
                  a.id.localeCompare(b.id)
              )[0];
        if (chosen) {
          s.activeCoverMemberId = chosen.id;
          s.coverRemainingMinutes = coverLeft;
        } else s.finance.compensationReserve = 0;
      }
      for (const m of s.members)
        if (m.coverConsent === false && !m.refusalRespected) {
          m.refusalRespected = true;
          s.refusalsRespected += 1;
        }
      // One bounded AI action per shift; resuming is the same shift's action,
      // including one re-approved at minute 0 after a reload (restore rejects two).
      if (s.mode === 'game' && s.aiAuthority === 'bounded' && s.aiActions === 0) s.aiActions += 1;
      s.phase = 'active';
      if (s.campaign) s.campaign.agreementProved = true;
      // Review 2: a resequenced shift's deliveries count for the season
      // whichever of its orders the agreed plan made active. The store links
      // the order it activates, from that order's shipped weight now, so
      // nothing shipped before (or during a pause) is credited. Another plan,
      // or an order the season already links, keeps no such link.
      if (s.campaign) {
        const [, sequenced] = command.args;
        const linked = [s.campaign.mission?.orderId, s.campaign.followOn?.orderId];
        if (
          s.planId === 'resequence' &&
          s.campaign.mission &&
          sequenced !== undefined &&
          validWorkplaceMission(sequenced) &&
          sequenced.creditedKg === 0 &&
          sequenced.evidence === 'current' &&
          !linked.includes(sequenced.orderId)
        )
          s.campaign.sequenced = structuredClone(sequenced);
        else delete s.campaign.sequenced;
      }
      record(s, 'team', 'activated', translate(wm, 'evActivated'));
      if (fromReserve > 1e-8)
        record(
          s,
          'members',
          'reserve-funded',
          translate(wm, 'evReserveFunded', { amount: formatFixed(fromReserve, 2) })
        );
      break;
    }
    case 'withdraw': {
      const m = member(command.args[0]);
      if (
        !m ||
        !['deliberating', 'active'].includes(s.phase) ||
        (m.coverConsent !== true && !m.sharing)
      )
        return reject('rejNoConsentToWithdraw');
      const withdrawingCover = m.coverConsent === true;
      m.sharing = false;
      m.shareUntilMinute = null;
      m.coverConsent = false;
      if (s.activeCoverMemberId === m.id) releaseCover(s);
      if (withdrawingCover && !m.refusalRespected) {
        m.refusalRespected = true;
        s.refusalsRespected += 1;
      }
      record(s, m.id, 'withdrawn', translate(wm, 'evWithdrawn'));
      break;
    }
    case 'stop': {
      if (!['deliberating', 'active'].includes(s.phase)) return reject('rejNoScenario');
      settle(s, translate(wm, 'settleStopped'));
      break;
    }
    case 'tick': {
      const [delta, shipped, emergency, observation, followOnObservation, sequencedObservation] =
        command.args;
      if (
        (!['active', 'review'].includes(s.phase) &&
          !(s.phase === 'deliberating' && workplaceMission(s))) ||
        s.mode === 'pilot' ||
        !finite(delta) ||
        delta <= 0 ||
        delta > 1e6 ||
        !finite(shipped) ||
        shipped < 0 ||
        shipped > 1e9 ||
        typeof emergency !== 'boolean'
      )
        return reject('rejNoTick');
      const links = () =>
        JSON.stringify([workplaceMission(s), s.campaign?.followOn, s.campaign?.sequenced]);
      const beforeMission = links();
      const observing = !(s.phase === 'review' && (s.campaign?.shift === 2 || s.improvement));
      const missionDelivered = observing ? observeMission(s, observation) : 0;
      // The follow-on order earns only from fresh receipts in active work; bad
      // evidence there stops its credit but never settles the commitment.
      const followOnDelivered =
        observing && s.campaign?.followOn && followOnObservation
          ? observeLink(s.campaign.followOn, followOnObservation)
          : 0;
      // Review 2: so does the order a resequenced shift made active.
      const sequencedDelivered =
        observing && s.campaign?.sequenced && sequencedObservation
          ? observeLink(s.campaign.sequenced, sequencedObservation)
          : 0;
      if (s.phase === 'deliberating') {
        if (links() === beforeMission) return reject('rejNoMissionReceipt');
        break;
      }
      const activeMission = workplaceMission(s);
      if (s.phase === 'active' && activeMission && activeMission.evidence !== 'current') {
        settle(s, translate(wm, 'settleMissionChanged'));
        break;
      }
      if (s.phase === 'review') {
        if (emergency || !s.members.some((m) => m.recoveryOwedMinutes > 0)) {
          if (links() !== beforeMission) break;
          return reject('rejNoRecovery');
        }
        deliverRecovery(s, delta);
        break;
      }
      if (emergency) {
        // Nor does safety: an E-stop or drill pauses a campaign shift, which
        // resumes with its rest and obligations intact (shiftResumable).
        settle(s, pausesCampaign(s) ? SAFETY_PAUSE_DETAIL : translate(wm, 'settleEmergency'));
        break;
      }
      const elapsed = Math.max(0, Math.min(delta, s.durationMinutes - s.minute));
      const delivered =
        s.mode === 'game'
          ? (workplaceMission(s)
              ? missionDelivered + followOnDelivered + sequencedDelivered
              : shipped) *
            (elapsed / delta)
          : 0;
      const ordinaryRest = Math.max(0, Math.min(s.minute + elapsed, 90) - Math.max(s.minute, 75));
      for (const m of s.members) m.restMinutes += ordinaryRest;
      const startMinute = s.minute;
      s.minute += elapsed;
      if (
        s.campaign?.shift === 1 &&
        s.campaign.mondaySample === undefined &&
        s.minute >= mondayMinute(s) &&
        s.campaign.inspectionUntilMinute !== null &&
        s.minute >= s.campaign.inspectionUntilMinute &&
        !s.campaign.inspectionComplete
      ) {
        s.campaign.inspectionComplete = true;
        record(s, 'quality', 'inspection-completed', translate(wm, 'evInspectionCompleted'));
      }
      observeMondaySample(s, startMinute, observation);
      s.shippedKg += delivered;
      s.finance.operatingRevenue += delivered * REVENUE_PER_KG;
      s.finance.operatingCost += delivered * COST_PER_KG;
      s.finance.cash += delivered * (REVENUE_PER_KG - COST_PER_KG);
      const pay = elapsed * WAGE;
      for (const m of s.members) m.earnedPay += pay;
      s.finance.cash -= pay * s.members.length;
      s.finance.wagesPaid += pay * s.members.length;
      s.finance.wageReserve = Math.max(0, s.finance.wageReserve - pay * s.members.length);
      const coverMemberId = s.activeCoverMemberId;
      let coveredMinutes = 0;
      const m = member(coverMemberId ?? '');
      if (m && m.coverConsent === true) {
        const cover = Math.min(elapsed, s.coverRemainingMinutes);
        coveredMinutes = cover;
        if (cover > 0 && m.extraMinutes === 0) m.recoveryOwedMinutes = planOf(s).recoveryMinutes;
        const earned = cover * planOf(s).compensationPerMinute;
        m.extraMinutes += cover;
        m.compensationPaid += earned;
        s.finance.compensationPaid += earned;
        s.finance.cash -= earned;
        s.finance.compensationReserve = Math.max(0, s.finance.compensationReserve - earned);
        s.coverRemainingMinutes -= cover;
        if (s.coverRemainingMinutes <= 1e-8) releaseCover(s);
      }
      deliverRecovery(s, elapsed, coverMemberId, coveredMinutes);
      for (const m of s.members)
        if (m.shareUntilMinute !== null && m.shareUntilMinute <= s.minute) {
          m.sharing = false;
          m.shareUntilMinute = null;
        }
      if (s.minute >= s.durationMinutes) settle(s, translate(wm, 'settleEnded'));
      break;
    }
    case 'elect': {
      const [voter, candidate] = command.args;
      if (
        !deliberating ||
        s.governance !== 'member-vote' ||
        !s.practices.includes('cooperative') ||
        !member(voter) ||
        !member(candidate) ||
        s.chairBallots[voter] === candidate
      )
        return reject('rejElect');
      s.chairBallots[voter] = candidate;
      s.electedChair =
        s.members.find((m) => Object.values(s.chairBallots).filter((v) => v === m.id).length >= 3)
          ?.id ?? null;
      record(s, voter, 'chair-ballot', translate(wm, 'evChairBallot', { candidate }));
      break;
    }
    case 'voteSurplus': {
      const [voter, destination] = command.args;
      // A paused shift has not ended: its remaining wages would shrink the
      // surplus below a share already paid (restore then rejects the save).
      // Working if sobras wait for the resumed shift to end.
      if (campaignShiftPause(s)) return reject('rejSurplusPaused');
      // 5.5: sobras are the season's, settled once it has ended (art. 44).
      if (s.phase === 'review' && !seasonEnded(s)) return reject('rejSurplusSeasonEnd');
      if (
        s.phase !== 'review' ||
        s.distributionComplete ||
        !s.practices.includes('gainsharing') ||
        !member(voter) ||
        !DESTINATIONS.includes(destination) ||
        s.surplusBallots[voter] === destination
      )
        return reject('rejSurplusVote');
      s.surplusBallots[voter] = destination;
      record(s, voter, 'surplus-ballot', translate(wm, 'evSurplusBallot', { destination }));
      break;
    }
    case 'distributeSurplus': {
      // Review 2: a season left early settles what it earned so far by the
      // statutory default (the store asks, as it keeps the left season).
      const leaving = command.args[0] === 'left' && !!s.campaign && !seasonEnded(s);
      if (campaignShiftPause(s) && !leaving) return reject('rejSurplusPaused');
      if (s.phase === 'review' && !seasonEnded(s) && !leaving) return reject('rejSurplusSeasonEnd');
      // Review 2: a charter without shared surplus settles it too, in its own
      // terms (surplusOutcome), so a season's pool is never lost at archive;
      // only a season does, never a standalone exercise.
      if (
        s.phase !== 'review' ||
        s.distributionComplete ||
        (!s.practices.includes('gainsharing') && !s.campaign) ||
        s.finance.wageReserve > 0 ||
        s.finance.compensationReserve > 0 ||
        s.members.some((m) => m.recoveryOwedMinutes > 0) ||
        s.objections.some((o) => o.status === 'open')
      )
        return reject('rejSettleFirst');
      const outcome = leaving
        ? ({ destination: 'reserve', basis: 'left' } as const)
        : surplusOutcome(s);
      if (!outcome) return reject('rejSurplusAgree');
      const { destination } = outcome;
      // 5.5 (D18): the Reserve Fund and FATES first, then the members'
      // destination for the rest, in proportion to minutes worked
      // (sobrasSettlement, which quotes Lei 5.764/71).
      const sobras = sobrasSettlement(s, destination);
      if (sobras.pool <= 1e-8) return reject('rejNoSurplus');
      if (destination === 'members') {
        s.finance.cash -= sobras.remainder;
        s.finance.distributed += sobras.remainder;
        for (const m of s.members) m.earnedPay += sobras.shares[m.id] ?? 0;
      }
      if (destination === 'community') {
        s.finance.cash -= sobras.remainder;
        s.finance.communityAllocation += sobras.remainder;
      }
      s.sobras = sobras;
      s.distributionComplete = true;
      // Review 2: how it carried, when not by three of four, is on the record.
      if (outcome.basis !== 'majority')
        record(
          s,
          'members',
          outcome.basis === 'left' ? 'surplus-left' : 'surplus-basis',
          translate(
            wm,
            outcome.basis === 'chair'
              ? 'evSurplusChair'
              : outcome.basis === 'default'
                ? 'evSurplusDefault'
                : outcome.basis === 'left'
                  ? 'evSurplusLeft'
                  : 'evSurplusCharter'
          )
        );
      record(
        s,
        'members',
        'surplus-decided',
        translate(wm, 'evSurplusDecided', {
          destination,
          amount: formatFixed(sobras.remainder, 2),
          reserve: formatFixed(sobras.reserve, 2),
          fates: formatFixed(sobras.fates, 2),
        })
      );
      // Which need each authored role brought was met or outvoted, in words.
      if (outcome.basis !== 'charter' && outcome.basis !== 'left')
        for (const [id, [met, outvoted]] of Object.entries(SOBRAS_NEED_KEYS))
          if (member(id))
            record(
              s,
              id,
              'surplus-need',
              translate(wm, sobrasNeedMet(s, id, destination) ? met : outvoted)
            );
      break;
    }
    default:
      return reject('rejUnknownAction');
  }
  return { changed: true, reason: null, state: s };
}

/** Persist a settled, privacy-redacted snapshot, never live authority. */
export function saveWorkplace(s: WorkplaceState): unknown {
  const saved = structuredClone(s);
  if (saved.phase === 'active' || saved.phase === 'deliberating')
    // Kept English: workplaceFairness.ts matches the 'Reload safety' prefix.
    settle(saved, RELOAD_SAFETY_DETAIL);
  for (const m of saved.members) {
    m.preference = '';
    m.willingToCover = false;
  }
  return saved;
}

/** Why a shift settled, as settle() writes it, in either language. */
const SETTLE_REASON_KEYS = [
  'settleObjection',
  'settleStopped',
  'settleMissionChanged',
  'settleEmergency',
  'settleEnded',
  'reasonReloaded',
] as const;
const settledWith = (key: (typeof SETTLE_REASON_KEYS)[number], reason: unknown) =>
  LOCALES.some((locale) => wm[locale][key] === reason);
const knownSettleReason = (reason: unknown) =>
  typeof reason === 'string' &&
  LOCALES.some((locale) => SETTLE_REASON_KEYS.some((key) => wm[locale][key] === reason));

/**
 * Canonical shape validation rejects unknown identity/authority fields and non-finite money.
 * A retained record (an archived or left season, a handoff's origin) was never
 * itself reloaded, so `keepReason` keeps why its shift settled when that is one
 * of settle()'s own sentences; the live workplace reads as reloaded.
 * Working if an archived season reads 'Scenario ended' and a reloaded review
 * reads 'Reloaded a settled synthetic snapshot', and imported prose survives neither.
 */
export function restoreWorkplace(input: unknown, keepReason = false): WorkplaceState {
  if (input && typeof input === 'object' && 'improvement' in input)
    return restoreImprovementSnapshot(input);
  return restoreWorkplaceSnapshot(input, 400, false, keepReason);
}

/** Optional continuation decoder: each monetary anchor is independently checked.
 * Working if changed canonical cost, nested private data or erased origin rejects
 * the entire save, while old campaign bytes continue through their old decoder.
 */
function restoreImprovementSnapshot(input: object): WorkplaceState {
  const fallback = createWorkplace();
  const raw = input as WorkplaceState;
  const i = raw.improvement;
  if (
    !i ||
    typeof i !== 'object' ||
    Array.isArray(i) ||
    i.version !== 1 ||
    raw.campaign !== null ||
    !Array.isArray(i.history) ||
    i.history.length >= MAX_IMPROVEMENT_CYCLES ||
    !i.origin ||
    typeof i.origin !== 'object' ||
    'improvement' in i.origin ||
    (i.mission !== undefined && !validWorkplaceMission(i.mission))
  )
    return fallback;
  const {
    origin: _origin,
    history: _history,
    mission: _mission,
    version: _version,
    ...rawCurrentTerms
  } = i;
  // Optional planning evidence has no monetary authority. Quarantine malformed
  // evidence independently, preserving the valid wage and recovery ledger.
  // Working if a corrupt optional forecast cannot turn paid work into fresh capital.
  const cleanTerms = (rawTerms: ReturnType<typeof improvementTerms>) => {
    const { advice, episode, ...core } = rawTerms;
    const safeAdvice = validPackingAdvice(advice);
    const safeEpisode = validImprovementEpisode(episode);
    return {
      ...core,
      ...(safeAdvice ? { advice: safeAdvice } : {}),
      ...(safeEpisode ? { episode: safeEpisode } : {}),
    };
  };
  const currentTerms = cleanTerms(rawCurrentTerms);
  const termsKeys = Object.keys(freshImprovementTerms()).sort().join(',');
  const ids = ['packing', 'quality', 'maintenance', 'coordinator'];
  const validTerms = (terms: unknown): terms is ReturnType<typeof improvementTerms> => {
    if (!terms || typeof terms !== 'object' || Array.isArray(terms)) return false;
    const t = terms as ReturnType<typeof improvementTerms>;
    const a = HANDOFF_ARRANGEMENTS.find((a) => a.id === t.proposalId);
    return (
      Object.keys(t)
        .filter((k) => k !== 'advice' && k !== 'episode')
        .sort()
        .join(',') === termsKeys &&
      (t.proposalId === null
        ? t.proposerId === null && t.forecastKg === null && !t.funded
        : !!a && t.proposerId === a.author && finite(t.forecastKg) && t.forecastKg >= 0) &&
      ['acknowledged', 'funded', 'stopped', 'reviewAcknowledged'].every(
        (k) => typeof t[k as keyof typeof t] === 'boolean'
      ) &&
      Array.isArray(t.challenges) &&
      t.challenges.length <= 15 &&
      t.challenges.every(
        (c) =>
          c &&
          Object.keys(c).sort().join(',') === 'actorId,kind' &&
          [...ids, 'mind'].includes(c.actorId) &&
          IMPROVEMENT_CHALLENGES.includes(c.kind)
      ) &&
      new Set(t.challenges.map((c) => `${c.actorId}-${c.kind}`)).size === t.challenges.length &&
      !!t.ballots &&
      typeof t.ballots === 'object' &&
      !Array.isArray(t.ballots) &&
      Object.entries(t.ballots).every(
        ([id, v]) => ids.includes(id) && IMPROVEMENT_VERDICTS.includes(v)
      ) &&
      (t.verdict === null || IMPROVEMENT_VERDICTS.includes(t.verdict)) &&
      (!t.verdict || t.reviewAcknowledged)
    );
  };
  if (!validTerms(currentTerms)) return fallback;
  const origin = restoreWorkplaceSnapshot(i.origin, 400, false, true);
  if (
    origin.mode !== raw.mode ||
    !['idle', 'review'].includes(origin.phase) ||
    origin.seed !== i.origin.seed ||
    origin.phase !== i.origin.phase ||
    improvementObligations(origin).length ||
    origin.finance.cash !== i.origin.finance.cash
  )
    return fallback;
  const redactedOrigin = saveWorkplace(origin) as WorkplaceState;
  redactedOrigin.revision = i.origin.revision;
  const history: NonNullable<WorkplaceState['improvement']>['history'] = [];
  let openingCash = origin.finance.cash;
  let expectedSeed = origin.seed;
  const decodeShift = (
    snapshot: Omit<WorkplaceState, 'improvement'>,
    terms: ReturnType<typeof improvementTerms>
  ) => {
    if (
      !snapshot ||
      typeof snapshot !== 'object' ||
      'improvement' in snapshot ||
      snapshot.campaign !== null ||
      snapshot.seed !== expectedSeed ||
      snapshot.mode !== raw.mode ||
      snapshot.planId !== 'steady'
    )
      return null;
    const restored = restoreWorkplaceSnapshot(snapshot, openingCash);
    if (
      restored.phase !== 'review' ||
      restored.seed !== expectedSeed ||
      restored.finance.cash !== snapshot.finance.cash
    )
      return null;
    const shapedImprovement = { version: 1 as const, origin: redactedOrigin, history, ...terms };
    const shaped: WorkplaceState = {
      ...restored,
      improvement: shapedImprovement,
    };
    const unfrozen: WorkplaceState = {
      ...shaped,
      improvement: { ...shapedImprovement, forecastKg: null, stopped: false },
    };
    // A shift an earlier build forecast and priced (5.4 paces, 5.9 retention)
    // restores on the figures it was given; the current ones apply from now on.
    const forecastMatches = (legacy: boolean) =>
      terms.forecastKg !== null &&
      Math.abs(terms.forecastKg - improvementForecast(unfrozen, legacy).kg) <= 1e-6;
    const spendMatches = (legacy: boolean) =>
      Math.abs(
        restored.finance.improvementSpend - (terms.funded ? improvementCost(shaped, legacy) : 0)
      ) <= 1e-6;
    if (
      (terms.proposalId && !forecastMatches(false) && !forecastMatches(true)) ||
      (!spendMatches(false) && !spendMatches(true)) ||
      (terms.verdict && improvementReviewWinner(shaped) !== terms.verdict) ||
      (terms.verdict === 'adopt' && (!terms.funded || terms.stopped || restored.minute !== 90)) ||
      (terms.verdict && improvementObligations(restored).length) ||
      (!terms.funded && !terms.stopped && (restored.minute !== 0 || restored.shippedKg !== 0)) ||
      // An unstopped early ending is only a deliberation a reload interrupted.
      (restored.minute < 90 &&
        !terms.stopped &&
        (terms.funded || restored.reviewReason !== RELOAD_SAFETY_DETAIL))
    )
      return null;
    return restored;
  };
  for (const entry of i.history) {
    if (!entry || typeof entry !== 'object') return fallback;
    const { snapshot, ...rawTerms } = entry;
    const terms = cleanTerms(rawTerms);
    if (!validTerms(terms) || !terms.verdict) return fallback;
    const restored = decodeShift(snapshot, terms);
    if (!restored) return fallback;
    const redacted = saveWorkplace(restored) as WorkplaceState;
    redacted.revision = snapshot.revision;
    history.push({ ...structuredClone(terms), snapshot: redacted });
    openingCash = restored.finance.cash;
    expectedSeed = expectedSeed === 0xffffffff ? 1 : expectedSeed + 1;
  }
  const { improvement: _improvement, ...snapshot } = raw;
  const restored = decodeShift(snapshot, currentTerms);
  if (!restored) return fallback;
  const originalMission = origin.campaign?.mission;
  const restoredMission = i.mission;
  // On the season's own order the link must be the season's; once that order is
  // delivered a trial runs on the mill's next one (workplaceStore linkedMission).
  if (
    originalMission &&
    (!restoredMission ||
      (restoredMission.orderId === originalMission.orderId &&
        ['materialSessionId', 'startingShippedKg', 'originalTargetKg', 'targetKg'].some(
          (key) =>
            restoredMission[key as keyof typeof restoredMission] !==
            originalMission[key as keyof typeof originalMission]
        )))
  )
    return fallback;
  restored.improvement = {
    version: 1,
    origin: redactedOrigin,
    history,
    ...structuredClone(currentTerms),
    ...(i.mission ? { mission: structuredClone(i.mission) } : {}),
  };
  return restored;
}

function restoreWorkplaceSnapshot(
  input: unknown,
  openingCash = 400,
  historicalRenegotiated = false,
  keepReason = false
): WorkplaceState {
  const fallback = createWorkplace();
  if (!input || typeof input !== 'object' || Array.isArray(input)) return fallback;
  // Version-one standalone saves predate the optional campaign field. Settled
  // sobras are optional too (absent before they settle, and in every save
  // written before 5.5); they are checked against the books further down.
  // 5.9: the arrangements in place are optional too; a malformed list is
  // dropped, never the save.
  const {
    sobras: rawSobras,
    arrangementsInPlace: rawArrangements,
    ...raw
  } = input as Record<string, unknown>;
  const r: Record<string, unknown> = { ...raw, campaign: raw.campaign ?? null };
  if (!MODES.includes(r.mode as WorkplaceMode) || !validSeed(r.seed)) return fallback;
  const canonical = createWorkplace(r.mode as WorkplaceMode, r.seed);
  // Validate the entire structure before using the type assertion, then reconstruct private fields.
  const validShape = (value: unknown, sample: unknown): boolean => {
    if (typeof sample === 'number') return finite(value) && value >= 0 && value <= 1e12;
    if (typeof sample === 'boolean') return typeof value === 'boolean';
    if (typeof sample === 'string') return typeof value === 'string' && value.length <= 500;
    if (sample === null) return value === null;
    if (Array.isArray(sample)) return Array.isArray(value);
    if (sample && typeof sample === 'object') {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
      const o = value as Record<string, unknown>;
      const t = sample as Record<string, unknown>;
      return (
        Object.keys(o).length === Object.keys(t).length &&
        Object.keys(t).every(
          (key) => Object.prototype.hasOwnProperty.call(o, key) && validShape(o[key], t[key])
        )
      );
    }
    return false;
  };
  // Variable records and nullable fields are verified separately, rather than trusted by a cast.
  const template: Record<string, unknown> = {
    ...canonical,
    phase: '',
    electedChair: '',
    reviewReason: '',
    members: [],
    objections: [],
    events: [],
    chairBallots: {},
    surplusBallots: {},
    campaign: null,
  };
  const checked = {
    ...r,
    electedChair: r.electedChair ?? '',
    reviewReason: r.reviewReason ?? '',
    chairBallots: {},
    surplusBallots: {},
    campaign: null,
  };
  if (
    !validShape(checked, template) ||
    r.schemaVersion !== 1 ||
    !Number.isSafeInteger(r.revision) ||
    !['idle', 'review'].includes(String(r.phase)) ||
    r.durationMinutes !== 90 ||
    ![480, 600].includes(Number(r.targetKg)) ||
    !finite(r.minute) ||
    r.minute > 90 ||
    r.activeCoverMemberId !== null ||
    r.coverRemainingMinutes !== 0
  )
    return fallback;
  if (r.campaign !== null) {
    if (!r.campaign || typeof r.campaign !== 'object' || Array.isArray(r.campaign)) return fallback;
    const c = r.campaign as WorkplaceState['campaign'] & Record<string, unknown>;
    if (c.mission !== undefined && !validWorkplaceMission(c.mission)) return fallback;
    if (
      c.followOn !== undefined &&
      (!c.mission || !validWorkplaceMission(c.followOn) || c.followOn.orderId === c.mission.orderId)
    )
      return fallback;
    // Review 2: a season's number and a resequenced shift's link are optional
    // (older saves have neither); each must be well formed, like the rest.
    if (
      (c.season !== undefined && !validSeasonNumber(c.season)) ||
      (c.sequenced !== undefined &&
        (!c.mission ||
          !validWorkplaceMission(c.sequenced) ||
          c.sequenced.orderId === c.mission.orderId ||
          c.sequenced.orderId === c.followOn?.orderId))
    )
      return fallback;
    // 5.10 and 5.9: a season's draw and the reserve it opened with are
    // optional (older seasons have neither); each must be exactly what the
    // season's first seed draws and a bounded amount.
    const {
      mission: _mission,
      followOn: _followOn,
      sequenced: _sequenced,
      season: _season,
      draw: _draw,
      reserveBrought: _reserveBrought,
      understoodChecks: _understoodChecks,
      mondaySample: _mondaySample,
      ...campaignShape
    } = c;
    const seasonSeed = Array.isArray(c.history) && c.history.length ? c.history[0]?.seed : r.seed;
    if (
      (c.draw !== undefined && !validSeasonDraw(c.draw, Number(seasonSeed))) ||
      (c.reserveBrought !== undefined && (!validReserve(c.reserveBrought) || c.reserveBrought <= 0))
    )
      return fallback;
    const monday = campaignDraw(c).mondayMinute;
    if (
      !validShape(
        {
          ...campaignShape,
          decision: c.decision ?? '',
          inspectionUntilMinute: c.inspectionUntilMinute ?? 0,
        },
        {
          version: 1,
          profile: '',
          shift: 0,
          history: [],
          checks: {},
          decision: '',
          inspectionUntilMinute: 0,
          inspectionComplete: false,
          adviserAcknowledged: false,
          repairs: 0,
          agreementProved: false,
        }
      ) ||
      c.version !== 1 ||
      !WORKPLACE_PROFILES.includes(c.profile) ||
      !Number.isSafeInteger(c.shift) ||
      c.shift < 0 ||
      c.shift > 2 ||
      !Array.isArray(c.history) ||
      c.history.length !== c.shift ||
      r.mode !== 'game' ||
      c.adviserAcknowledged ||
      Object.keys(c.checks).length !== 0 ||
      (c.decision !== null &&
        !CAMPAIGN_SHIFTS[c.shift].choices.some(
          (d) => d.id === c.decision && !['penalize-refusal', 'skip-inspection'].includes(d.id)
        )) ||
      c.repairs !==
        (c.shift === 2 && ['protect-refusal', 'renegotiate'].includes(c.decision ?? '') ? 1 : 0) ||
      (c.shift !== 1 && (c.inspectionUntilMinute !== null || c.inspectionComplete)) ||
      (c.shift !== 1 && c.mondaySample !== undefined) ||
      (c.shift === 1 &&
        c.mondaySample === undefined &&
        (c.decision === null
          ? c.inspectionUntilMinute !== null || c.inspectionComplete
          : !finite(c.inspectionUntilMinute) ||
            c.inspectionUntilMinute < monday + 5 ||
            c.inspectionUntilMinute > 95 ||
            c.inspectionComplete !== Number(r.minute) >= c.inspectionUntilMinute)) ||
      // 5.7: a held sample is read at or after Monday's minute, and the hold
      // ends only once the inspection minutes have run and the bench has read it.
      (c.shift === 1 &&
        c.mondaySample !== undefined &&
        (!validMondaySample(c.mondaySample) ||
          (c.mondaySample === null || c.decision === null
            ? c.inspectionUntilMinute !== null || c.inspectionComplete
            : !finite(c.inspectionUntilMinute) ||
              c.inspectionUntilMinute < c.mondaySample.heldAtMinute + 5 ||
              c.inspectionUntilMinute > 95 ||
              (c.inspectionComplete && Number(r.minute) < c.inspectionUntilMinute)) ||
          (c.mondaySample !== null &&
            (c.mondaySample.heldAtMinute < monday ||
              c.mondaySample.heldAtMinute > Number(r.minute)))))
    )
      return fallback;
    let cash = 400 + (c.reserveBrought ?? 0);
    let previousSeed: number | null = null;
    for (let i = 0; i < c.history.length; i++) {
      const h = c.history[i];
      const recordTemplate = campaignRecord({
        ...canonical,
        campaign: { ...c, shift: i, history: [] },
      });
      if (!h) return fallback;
      const { relationshipEvents: remembered, mondaySample: sample, ...historyShape } = h;
      const {
        relationshipEvents: _templateEvents,
        mondaySample: _templateSample,
        ...historyTemplate
      } = recordTemplate;
      if (
        (remembered !== undefined && !validRelationshipEvents(remembered)) ||
        (sample !== undefined && (i !== 1 || !validMondaySample(sample))) ||
        (sample === null && (h.decision !== null || h.inspectionComplete)) ||
        !validShape(
          { ...historyShape, decision: h.decision ?? '' },
          { ...historyTemplate, decision: '' }
        ) ||
        h.shift !== i ||
        !validSeed(h.seed) ||
        !Array.isArray(h.members) ||
        h.members.length !== 4 ||
        h.members.some(
          (m, index) =>
            !validShape(m, recordTemplate.members[index]) ||
            m.id !== canonical.members[index].id ||
            m.recoveryOwedMinutes !== 0
        ) ||
        !Number.isSafeInteger(h.objectionsRaised) ||
        h.objectionsRaised > 32 ||
        h.objectionsResolved !== h.objectionsRaised ||
        (h.decision !== null &&
          !CAMPAIGN_SHIFTS[i].choices.some(
            (d) => d.id === h.decision && !['penalize-refusal', 'skip-inspection'].includes(d.id)
          )) ||
        h.repairs !== 0 ||
        (i !== 1 && h.inspectionComplete) ||
        (h.inspectionComplete && (h.decision !== 'inspect' || h.minute < monday + 5)) ||
        (previousSeed !== null && h.seed !== (previousSeed + 1) >>> 0)
      )
        return fallback;
      const prior = createWorkplace('game', h.seed);
      Object.assign(prior, {
        phase: 'review',
        minute: h.minute,
        targetKg: h.targetKg,
        shippedKg: h.shippedKg,
        planId: h.planId,
        finance: h.finance,
        refusalsRespected: h.refusalsRespected,
        promisesKept: h.promisesKept,
        distributionComplete: h.finance.distributed > 0 || h.finance.communityAllocation > 0,
        practices: h.practices,
        workerAutonomy: h.workerAutonomy,
        governance: h.governance,
        aiAuthority: h.aiAuthority,
        events: remembered ?? [],
      });
      prior.members = prior.members.map((m, index) => ({
        ...m,
        ...h.members[index],
        preference: '',
        willingToCover: false,
      }));
      prior.objections = Array.from({ length: h.objectionsRaised }, (_, n) => ({
        id: `o-${n + 1}`,
        actorId: 'mind',
        kind: 'authority',
        statement: '',
        status: 'resolved',
        resolution: '',
      }));
      const decoded = restoreWorkplaceSnapshot(
        prior,
        cash,
        i === 0 && h.decision === 'renegotiate'
      );
      if (decoded.phase !== 'review') return fallback;
      cash = decoded.finance.cash;
      previousSeed = h.seed;
    }
    if (previousSeed !== null && r.seed !== (previousSeed + 1) >>> 0) return fallback;
    openingCash = cash;
  }
  const c = r.campaign as WorkplaceState['campaign'];
  if (
    r.targetKg !==
    (historicalRenegotiated || (c?.shift !== 1 && c?.decision === 'renegotiate') ? 480 : 600)
  )
    return fallback;
  if (
    !['directed', 'individual', 'team'].includes(String(r.workerAutonomy)) ||
    !['consultative', 'team-consent', 'member-vote'].includes(String(r.governance)) ||
    !['advice', 'bounded'].includes(String(r.aiAuthority)) ||
    !WORKPLACE_PLANS.some((p) => p.id === r.planId)
  )
    return fallback;
  if (
    !Array.isArray(r.practices) ||
    r.practices.some((p) => !PRACTICES.some((known) => known.id === p)) ||
    new Set(r.practices).size !== r.practices.length ||
    !Array.isArray(r.members) ||
    r.members.length !== 4
  )
    return fallback;
  for (let i = 0; i < canonical.members.length; i++) {
    const expected = { ...canonical.members[i], preference: '', willingToCover: false };
    const value: unknown = r.members[i];
    if (!validShape(value, expected)) return fallback;
    const m = value as typeof expected;
    if (
      m.id !== expected.id ||
      // A save written in either language restores; the copy is regenerated below.
      !LOCALES.some((locale) => {
        const known = memberCopy(createTranslator(bilateralWorkplaceMessages, locale))[i];
        return m.role === known.role && m.publicBoundary === known.publicBoundary;
      }) ||
      m.preference !== '' ||
      m.willingToCover ||
      m.sharing ||
      m.understood ||
      !expected.eligibleTasks.includes(m.chosenTask) ||
      // A save from before review 2 holds Maintenance's list without its
      // release qualification; it restores, and gains it below.
      (JSON.stringify(m.eligibleTasks) !== JSON.stringify(expected.eligibleTasks) &&
        !(
          m.id === 'maintenance' &&
          JSON.stringify(m.eligibleTasks) === JSON.stringify(expected.eligibleTasks.slice(0, 2))
        )) ||
      m.extraMinutes > 10 ||
      Math.abs(m.restMinutes - Math.max(0, Number(r.minute) - 75)) > 1e-6 ||
      m.recoveryMinutes > 10 ||
      m.recoveryOwedMinutes > 10 ||
      Math.abs(m.recoveryMinutes + m.recoveryOwedMinutes - (m.extraMinutes > 0 ? 10 : 0)) > 1e-6 ||
      Math.abs(m.compensationPaid - m.extraMinutes * 0.8) > 1e-6
    )
      return fallback;
  }
  const knownId = (v: unknown) =>
    typeof v === 'string' && canonical.members.some((m) => m.id === v);
  const validRecord = (v: unknown, check: (value: unknown) => boolean) =>
    !!v &&
    typeof v === 'object' &&
    !Array.isArray(v) &&
    Object.entries(v).every(([k, val]) => knownId(k) && check(val));
  if (
    !validRecord(r.chairBallots, knownId) ||
    !validRecord(r.surplusBallots, (v) => DESTINATIONS.includes(v as SurplusDestination)) ||
    (r.electedChair !== null && !knownId(r.electedChair))
  )
    return fallback;
  if (
    !Array.isArray(r.events) ||
    r.events.length > 120 ||
    !r.events.every((v) => validShape(v, { id: '', minute: 0, actorId: '', kind: '', detail: '' }))
  )
    return fallback;
  if (
    !Array.isArray(r.objections) ||
    r.objections.length > 32 ||
    !r.objections.every((v: unknown) => {
      if (!v || typeof v !== 'object') return false;
      const o = v as Record<string, unknown>;
      return (
        validShape(
          { ...o, resolution: o.resolution ?? '' },
          { id: '', actorId: '', kind: '', statement: '', status: '', resolution: '' }
        ) &&
        (knownId(o.actorId) || o.actorId === 'mind') &&
        KINDS.includes(o.kind as ObjectionKind) &&
        ['open', 'resolved'].includes(String(o.status))
      );
    })
  )
    return fallback;
  const s = structuredClone(r) as unknown as WorkplaceState;
  const f = s.finance;
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  // 5.5: settled sobras must be exactly what the season's books give.
  if (rawSobras !== undefined) {
    const o = rawSobras as WorkplaceState['sobras'];
    const ids = s.members.map((m) => m.id).join(',');
    if (
      !o ||
      typeof o !== 'object' ||
      Array.isArray(o) ||
      Object.keys(o).sort().join(',') !== 'destination,fates,pool,remainder,reserve,shares' ||
      !DESTINATIONS.includes(o.destination) ||
      ![o.pool, o.reserve, o.fates, o.remainder].every((n) => finite(n) && n >= 0 && n <= 1e12) ||
      !o.shares ||
      typeof o.shares !== 'object' ||
      Array.isArray(o.shares) ||
      Object.keys(o.shares).join(',') !== ids ||
      !Object.values(o.shares).every((n) => finite(n) && n >= 0 && n <= 1e12) ||
      !s.distributionComplete ||
      // A charter without shared surplus keeps it in the Reserve Fund (review 2).
      (!s.practices.includes('gainsharing') && o.destination !== 'reserve')
    )
      return fallback;
    s.sobras = structuredClone(o);
    const expected = sobrasSettlement(s, o.destination);
    // A season left early settles before its end, into the reserve (review 2).
    const leftSettled =
      o.destination === 'reserve' && s.events.some((e) => e.kind === 'surplus-left');
    if (
      (!seasonEnded(s) && !leftSettled) ||
      !near(o.pool, expected.pool) ||
      !near(o.reserve, o.pool * RESERVE_FUND_SHARE) ||
      !near(o.fates, o.pool * FATES_SHARE) ||
      !near(o.remainder, expected.remainder) ||
      s.members.some((m) => !near(o.shares[m.id], expected.shares[m.id])) ||
      !near(f.distributed, o.destination === 'members' ? o.remainder : 0) ||
      !near(f.communityAllocation, o.destination === 'community' ? o.remainder : 0)
    )
      return fallback;
  }
  // A member's return: its settled share, or an equal share an older build paid.
  const returned = (id: string) => (s.sobras ? (s.sobras.shares[id] ?? 0) : f.distributed / 4);
  if (
    !near(f.initialCapital, openingCash) ||
    f.wageReserve !== 0 ||
    f.compensationReserve !== 0 ||
    f.improvementSpend > 40 ||
    !near(f.wagesPaid, s.minute * WAGE * 4) ||
    !near(f.operatingRevenue, s.shippedKg * REVENUE_PER_KG) ||
    !near(f.operatingCost, s.shippedKg * COST_PER_KG) ||
    !near(
      f.compensationPaid,
      s.members.reduce((n, m) => n + m.compensationPaid, 0)
    ) ||
    !near(
      f.cash,
      f.initialCapital +
        f.operatingRevenue -
        f.operatingCost -
        f.wagesPaid -
        f.compensationPaid -
        f.improvementSpend -
        f.distributed -
        f.communityAllocation
    ) ||
    s.refusalsRespected !== s.members.filter((m) => m.refusalRespected).length ||
    s.aiActions > 1 ||
    s.promisesKept !== s.members.filter((m) => m.recoveryMinutes === 10).length ||
    s.members.filter((m) => m.extraMinutes > 0).length > 1 ||
    s.members.some((m) => !near(m.earnedPay, s.minute * WAGE + returned(m.id)))
  )
    return fallback;
  const earnedSurplus = Math.max(
    0,
    f.operatingRevenue - f.operatingCost - f.wagesPaid - f.compensationPaid - f.improvementSpend
  );
  if (
    // Settled sobras are the season's, checked against its books above.
    (!s.sobras && f.distributed + f.communityAllocation > earnedSurplus + 1e-6) ||
    ((f.distributed > 0 || f.communityAllocation > 0) && !s.distributionComplete)
  )
    return fallback;
  const elected =
    s.members.find((m) => Object.values(s.chairBallots).filter((v) => v === m.id).length >= 3)
      ?.id ?? null;
  if (s.electedChair !== elected) return fallback;
  // Persisted prose is not authoritative. Regenerate identities and known public receipts.
  s.members = s.members.map((m, i) => ({
    ...m,
    eligibleTasks: [...canonical.members[i].eligibleTasks],
    role: canonical.members[i].role,
    publicBoundary: canonical.members[i].publicBoundary,
    preference: canonical.members[i].preference,
    willingToCover: canonical.members[i].willingToCover,
  }));
  s.events = restoreRelationshipEvents(s.events);
  for (const history of s.campaign?.history ?? [])
    if (history.relationshipEvents)
      history.relationshipEvents = restoreRelationshipEvents(history.relationshipEvents);
  s.objections = s.objections.map((o) => {
    const pressure = CAMPAIGN_PRESSURES.find(
      (item) =>
        item.objection === o.statement && item.challenger === o.actorId && item.kind === o.kind
    );
    return {
      ...o,
      statement: pressure?.objection ?? translate(wm, 'objectionStatement', { kind: o.kind }),
      resolution:
        o.status === 'resolved' ? translate(wm, 'restoredResolution', { actor: o.actorId }) : null,
    };
  });
  // Imported prose never survives a restore; only the exact pause sentinels
  // do, so a shift a reload, a safety stop or an objection paused stays
  // resumable (shiftResumable). A live save from before pauses existed holds
  // the emergency or objection sentence (either language) on an unfinished
  // campaign shift: it becomes that pause. Retained records keep the sentence
  // and stay ended. Working if such a save loads resumable and an archived
  // season ended that way still reads incomplete.
  const legacyPause =
    !keepReason && s.phase === 'review' && pausesCampaign(s) && s.minute < s.durationMinutes
      ? settledWith('settleEmergency', s.reviewReason)
        ? SAFETY_PAUSE_DETAIL
        : settledWith('settleObjection', s.reviewReason)
          ? OBJECTION_PAUSE_DETAIL
          : null
      : null;
  s.reviewReason =
    s.phase !== 'review'
      ? null
      : s.reviewReason === RELOAD_SAFETY_DETAIL ||
          s.reviewReason === SAFETY_PAUSE_DETAIL ||
          s.reviewReason === OBJECTION_PAUSE_DETAIL ||
          (keepReason && knownSettleReason(s.reviewReason))
        ? s.reviewReason
        : (legacyPause ?? translate(wm, 'reasonReloaded'));
  s.workerAutonomy = mergedAutonomy(s.workerAutonomy);
  // 5.2: remembered checks are optional; a malformed record is dropped, never
  // the season (they are then simply asked again).
  keepArrangements(s, validArrangementsInPlace(rawArrangements));
  if (s.campaign) {
    const understood = validUnderstoodChecks(s.campaign.understoodChecks);
    if (understood) s.campaign.understoodChecks = understood;
    else delete s.campaign.understoodChecks;
  }
  s.revision += 1;
  return s;
}
