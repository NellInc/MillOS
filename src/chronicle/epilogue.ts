import { epilogueKey, epilogueLine, type EpilogueKey } from './epilogue.messages';
import { createTranslator, formatFixed, getLocale, type Locale } from '../i18n';
/**
 * The epilogue (docs/CHRONICLE.md, system 24), after Awakening's closing
 * slides, which are chosen from the decisions made ("Alec ... conscripted"
 * becomes Ser Alec the Valiant). Each section shows its first slide whose
 * condition holds. Every slide is about an organisation or the mill, never a
 * person, and `steward.test.ts` plays seeded chronicles to prove every slide
 * can be reached: a slide that a more common mark always shadows is a reader in
 * name only.
 */
import { CERTIFIER_NAME, standingOf } from './certifier';
import { briefLabel, getBriefs } from './governance';
import { eraById, getEras, getImprovements, improvementById } from './plans';
import {
  conditionMet,
  ENGINE_MARKS,
  isFiledOutcome,
  millCharacter,
  type RecordContext,
} from './record';
import { recordMessages } from './record.messages';
import { TOP_ERA_ORDER } from './scoring';
import { getTrials, MEDAL_POINTS, trialById } from './trials';
import type {
  BriefId,
  Charter,
  ChronicleCondition,
  EraId,
  ImprovementId,
  Leaning,
  Medal,
  TrialId,
  TrialProgress,
} from './types';

export interface EpilogueSlide {
  when: ChronicleCondition;
  text: string;
}

export interface EpilogueSection {
  id: string;
  title: string;
  slides: EpilogueSlide[];
}

export const EPILOGUE_SECTIONS: readonly EpilogueSection[] = [
  {
    id: 'long-night',
    title: 'The long night',
    slides: [
      {
        when: { marks: { all: ['held-intake', 'held-floor'] } },
        text: 'Both fronts held. The mill’s account of the long night was read at the federation’s meeting for years, and the intake and the switch room were shown to every new member mill.',
      },
      {
        when: { marks: { all: ['fell-intake'] } },
        text: 'The intake flooded on the long night. The grain stores were dried out over a fortnight, and the intake was rebuilt higher the next summer.',
      },
      {
        when: { marks: { all: ['fell-floor'] } },
        text: 'The roller floor went dark on the long night. The switchgear was rebuilt after the winter, and the federation lent the mill spare switchgear until it was.',
      },
    ],
  },
  {
    id: 'cover',
    title: 'The standby cover',
    slides: [
      {
        when: { marks: { all: ['cover-intake'] } },
        text: 'The standby fitters at the intake became a fixture of every harvest, and the growers timed their lorries by them.',
      },
      {
        when: { marks: { all: ['cover-yard'] } },
        text: 'The standby cover in the dispatch yard kept the lorries moving through every breakdown.',
      },
      {
        when: { marks: { all: ['cover-thin'] } },
        text: 'The standby cover stayed spread across the site, and every area learned to wait a little for it.',
      },
      {
        when: { marks: { all: ['cover-floor'] } },
        text: 'The standby fitters stayed on the roller floor, where the switch room never went a shift without them.',
      },
    ],
  },
  {
    id: 'growers',
    title: 'The growers',
    slides: [
      {
        when: { marks: { all: ['grower-advanced'] } },
        text: 'The hail-struck farm repaid its advance in two harvests and became the valley’s most careful seed grower. Its lots were the first the laboratory ever passed without a retest.',
      },
      {
        when: {
          marks: { all: ['grower-terminated'] },
          party: { id: 'growers', notTier: 'warm' },
        },
        text: 'The ended contract was talked about at every weighbridge for a decade. The hill farms sold the mill only what they could not sell elsewhere.',
      },
      {
        when: { party: { id: 'growers', tier: 'warm' } },
        text: 'The growers’ cooperative and the mill planned each harvest together.',
      },
      {
        when: { marks: { all: ['grower-docked'] } },
        text: 'The hail-struck farm kept its contract after the docked payment and never delivered a short lot again.',
      },
    ],
  },
  {
    id: 'haulier',
    title: 'Valley Haulage',
    slides: [
      {
        when: { marks: { all: ['haulier-replaced'] } },
        text: 'Valley Haulage lost the mill’s collections to a larger firm and sold its lorries within the year.',
      },
      {
        when: { marks: { all: ['haulage-shared'] } },
        text: 'The collections stayed split between Valley Haulage and a larger firm, and neither came to know the yard well.',
      },
      {
        when: { marks: { all: ['haulier-terminated'] } },
        text: 'Valley Haulage never ran for the mill again, and the drivers who knew the yard went with it.',
      },
      {
        when: { marks: { all: ['haulier-sheltered'] } },
        text: 'Valley Haulage rebuilt its depot on higher ground and painted the mill’s name on its lorry doors.',
      },
      {
        when: { marks: { all: ['haulier-suspended'] } },
        text: 'Valley Haulage served its crop year’s notice without a missed run, and the notice was withdrawn.',
      },
    ],
  },
  {
    id: 'granary',
    title: 'The old granary',
    slides: [
      {
        when: { marks: { all: ['granary-village', 'promise-kept'] } },
        text: 'The village bakery kept the old granary and the polenta kitchen got its east bin. Both still carry the mill’s lease plates.',
      },
      {
        when: { marks: { all: ['granary-village', 'promise-broken'] } },
        text: 'The village bakery kept the old granary. The polenta kitchen told the federation that the mill’s promises were worth less than the paper they were written on.',
      },
      {
        when: { marks: { all: ['granary-village'] } },
        text: 'The village bakery kept the old granary and, in time, outgrew it.',
      },
      {
        when: { marks: { all: ['granary-pasta'] } },
        text: 'The polenta kitchen filled the old granary with cornmeal. The village bakery moved into a barn and later closed.',
      },
      {
        when: { marks: { all: ['granary-kept'] } },
        text: 'The seed merchant’s rent put a new roof on the old granary. The village never asked the mill for anything again.',
      },
    ],
  },
  {
    id: 'valley',
    title: 'The valley meeting',
    slides: [
      {
        when: { marks: { all: ['reserve-opened'] } },
        text: 'The valley remembered the year of the rebate as the year the mill paid back.',
      },
      {
        when: { marks: { all: ['meeting-heard'] } },
        text: 'The meeting’s minutes record the mill answering for its own record, and the custom stuck.',
      },
      {
        when: { marks: { all: ['meeting-dismissed'] } },
        text: 'The unanswered meeting became a story the valley told about the mill.',
      },
    ],
  },
  {
    id: 'standards',
    title: CERTIFIER_NAME,
    slides: [
      {
        when: { suspended: true },
        text: 'The mill’s approval was still suspended when the chronicle closed. The school kitchens bought elsewhere until it was restored.',
      },
      {
        when: { marks: { all: ['log-backdated', 'reinstated'] } },
        text: 'The suspension and the reinstatement audit stayed in the county’s file, and every later auditor read them first.',
      },
      {
        when: { marks: { any: ['log-reported', 'log-recleaned'] }, minStanding: 5 },
        text: 'The gap in the cleaning log was the last one. The county’s auditors called the mill’s log the best kept in the district.',
      },
    ],
  },
  {
    id: 'counting',
    title: 'The sack supplier',
    slides: [
      {
        when: { marks: { all: ['sacks-audited'] } },
        text: 'Counting at the gate became the mill’s practice: every delivery, every bale.',
      },
      {
        when: { marks: { all: ['sacks-blacklisted'] } },
        text: 'The sack supplier dropped without a count never worked for the mill again, and the short-counting was never proved.',
      },
    ],
  },
  {
    id: 'contracts',
    title: 'Contracts',
    slides: [
      {
        when: { marks: { all: ['precedent-kept'] } },
        text: 'The mill yard became known as the place a firm in trouble could ask for time.',
      },
      {
        when: { marks: { all: ['precedent-refused'] } },
        text: 'Firms learned that the mill held them to their contracts, except Valley Haulage, which was talked about.',
      },
    ],
  },
  {
    id: 'customers',
    title: 'The city wholesaler',
    slides: [
      {
        when: { marks: { all: ['wholesaler-first'] } },
        text: 'The city wholesaler kept first call. Riverside Bakers’ Cooperative found a second mill and split its orders between the two.',
      },
      {
        when: { marks: { all: ['coop-terms'] } },
        text: 'The city wholesaler bought on cooperative terms, and later joined the federation as a member.',
      },
    ],
  },
  {
    id: 'plant',
    title: 'The hired sifter',
    slides: [
      {
        when: { marks: { all: ['hire-sifter-large'] } },
        text: 'The hired sifter’s coarse screen was blamed for a season of speckled flour long after it went back.',
      },
    ],
  },
];

/**
 * Part three's sections (docs/CHRONICLE.md, systems 25-32). Their marks are the
 * engine's, so `governance.test.ts` plays seeded chronicles that use the
 * policies, the assembly and the reserve to prove every slide is reachable.
 */
export const GOVERNANCE_EPILOGUE_SECTIONS: readonly EpilogueSection[] = [
  {
    id: 'crew',
    title: 'The crew',
    slides: [
      {
        when: { marks: { all: ['crew-concession'], none: ['crew-overruled'] } },
        text: 'Every need the assembly’s changes touched was met another way. The minutes of those years read like a working agreement, and later assemblies copied them.',
      },
      {
        when: { marks: { all: ['crew-overruled', 'crew-concession'] } },
        text: 'Some needs were met another way and some were outvoted. Both stayed in the minutes, and the crew could say which was which.',
      },
      {
        when: { marks: { all: ['crew-overruled'] } },
        text: 'The assembly carried its changes over members’ needs, and the objections stayed in the minutes. The next steward’s first act was to read them aloud.',
      },
    ],
  },
  {
    id: 'plan',
    title: 'The federation’s plan',
    slides: [
      {
        when: { marks: { all: ['quota-raised'], none: ['quota-missed'] } },
        text: 'The mill beat every quota the federation set, and each one was raised to match. Its returns became the district’s yardstick, which the other mills did not thank it for.',
      },
      {
        when: { marks: { all: ['quota-raised', 'quota-missed'] } },
        text: 'The mill beat some quotas and missed others. Its returns showed both, and the federation learned to read a mill’s year rather than its best shift.',
      },
      {
        when: { marks: { all: ['quota-missed'] } },
        text: 'The mill fell short of the federation’s quota, and said so in its returns. The federation trusted the figures because they were not dressed up.',
      },
    ],
  },
  {
    id: 'warnings',
    title: 'Warnings',
    slides: [
      {
        when: { marks: { all: ['federation-broke-off'] } },
        text: 'The federation acted on its warning about the spot market, and its contracts went to member mills that took them.',
      },
      {
        when: { marks: { all: ['growers-broke-off'] } },
        text: 'The growers’ cooperative acted on its warning about buying any lot, and sold the best of its harvest elsewhere for a season.',
      },
      {
        when: { marks: { all: ['village-broke-off'] } },
        text: 'The village committee acted on its warning about lean stocks, and the bakery laid in its own flour for the winters after.',
      },
    ],
  },
  {
    id: 'administration',
    title: 'The administrator',
    slides: [
      {
        when: { marks: { all: ['administered'] } },
        text: 'For a few shifts the federation’s administrator ran the mill. The report it left praised the crew and said nothing about the steward.',
      },
      {
        when: { marks: { all: ['administration-refused'] } },
        text: 'The assembly refused the federation’s administrator and steered the mill through its bad year alone. The federation remembered it, and so did the members.',
      },
    ],
  },
  {
    id: 'reserve',
    title: 'The co-op reserve',
    slides: [
      {
        when: { marks: { all: ['reserve-kept'], none: ['reserve-drawn'] } },
        text: 'The co-op reserve was never touched. It paid for the new intake twenty years later.',
      },
      {
        when: { marks: { all: ['reserve-drawn', 'reserve-kept'] } },
        text: 'The co-op reserve carried the mill through a shortfall, and there was still money in it when the chronicle closed.',
      },
      {
        when: { marks: { all: ['reserve-drawn'] } },
        text: 'The co-op reserve was spent keeping the plant maintained when the fund ran dry.',
      },
    ],
  },
];

/**
 * Cooperative seasons worked on the floor while the charter ran (item 5.10).
 * The engine files their marks from the close's evidence; the slides say what
 * the seasons kept, never what anyone in them did.
 */
export const SEASON_EPILOGUE_SECTIONS: readonly EpilogueSection[] = [
  {
    id: 'seasons',
    title: 'The cooperative seasons',
    slides: [
      {
        when: { marks: { all: ['season-kept'], none: ['season-short'] } },
        text: 'Every cooperative season the floor worked kept both its delivery and its agreement. The agreement was renewed each year without a change.',
      },
      {
        when: { marks: { all: ['season-kept', 'season-short'] } },
        text: 'Some cooperative seasons kept their delivery and their agreement and some fell short. The members read the short ones first at the next assembly.',
      },
      {
        when: { marks: { all: ['season-short'] } },
        text: 'The cooperative seasons the floor worked fell short of their delivery or their agreement. The agreement was rewritten before the next one.',
      },
    ],
  },
];

/** What a line of the epilogue names, as ids and figures, so it reads in either language later. */
export interface EpilogueFacts {
  character?: Leaning | 'steady';
  standing?: number;
  suspended?: boolean;
  partner?: number;
  total?: number;
  brief?: BriefId;
  era?: EraId;
  trial?: TrialId;
  medal?: Medal;
  plan?: ImprovementId;
}

/** One line of an epilogue as chosen: its section, its line's key and the facts in it. */
export interface EpilogueSlideRef {
  id: string;
  text: EpilogueKey;
  facts?: EpilogueFacts;
}

/** The slice of Chronicle state the epilogue reads. ChronicleState satisfies it. */
export type EpilogueContext = RecordContext & {
  governance?: { brief: BriefId };
  era?: EraId;
  trials?: readonly TrialProgress[];
  charter?: Pick<Charter, 'length'> | null;
};

export interface OutcomeSlide {
  text: string;
  /** The facts the slide names, or null when it does not apply. */
  facts: (context: EpilogueContext) => EpilogueFacts | null;
}

/** The best medal won; of equals, the later trial, which is the harder one. */
function bestTrial(trials: readonly TrialProgress[]): { trial: TrialId; medal: Medal } | null {
  let best: { trial: TrialId; medal: Medal } | null = null;
  for (const { id, phase, medal } of trials) {
    if (phase !== 'passed' || !medal) continue;
    if (!best || MEDAL_POINTS[medal] >= MEDAL_POINTS[best.medal]) best = { trial: id, medal };
  }
  return best;
}

/**
 * What the mill became, won and built (CS3), told before what it decided. These
 * read outcomes rather than marks, and name them; `epilogueOutcomes.test.ts`
 * plays seeded chronicles to prove every slide is reached.
 */
export const OUTCOME_EPILOGUE_SECTIONS: ReadonlyArray<{
  id: string;
  title: string;
  slides: readonly OutcomeSlide[];
}> = [
  {
    id: 'era',
    title: 'How far the mill grew',
    slides: [
      {
        text: 'The mill grew as far as its charter allowed and closed it as a {era}. Stewards from other mills came to see how it was run.',
        facts: ({ era, charter }) =>
          era && eraById(era).order >= TOP_ERA_ORDER[charter?.length === 'short' ? 'short' : 'full']
            ? { era }
            : null,
      },
      {
        text: 'The mill signed as a village mill and closed its charter as a {era}. The plans it never drew up stayed in the drawer.',
        facts: ({ era }) => (era && eraById(era).order > 0 ? { era } : null),
      },
      {
        text: 'The mill was a village mill when it signed and a village mill when the charter closed. The valley always knew where to find it.',
        facts: ({ era }) => (era ? {} : null),
      },
    ],
  },
  {
    id: 'trials',
    title: 'The trials',
    slides: [
      {
        text: '{trial} was the trial people still brought up years later. The mill took {medal}.',
        facts: ({ trials }) => bestTrial(trials ?? []),
      },
      {
        // A charter without trials has none to tell of.
        text: 'The mill faced the valley’s trials and took no medal. The flour went out all the same.',
        facts: ({ trials }) => (trials?.length ? {} : null),
      },
    ],
  },
  {
    id: 'works',
    title: 'The works',
    slides: [
      {
        text: 'What the mill built stayed in use long after the charter closed. The last works finished: {plan}.',
        facts: ({ improvements }) => {
          let last: { plan: ImprovementId; shift: number } | null = null;
          for (const { id, phase, completesShift } of improvements) {
            if (phase !== 'installed') continue;
            const shift = completesShift ?? 0;
            if (!last || shift >= last.shift) last = { plan: id, shift };
          }
          return last && { plan: last.plan };
        },
      },
      {
        text: 'Nothing was built under this charter. The next steward took over the plant as the mill had signed for it.',
        facts: () => ({}),
      },
    ],
  },
];

const CHARACTER_LINE =
  'The valley came to call the mill {character}. {certifier} rated the mill {standing} of 9{suffix}.';
const PARTNER_LINES = {
  one: 'The AI partner made the one decision in the record.',
  all: 'The AI partner made every one of the {total} decisions in the record.',
  some: 'The AI partner made {partner} of the {total} decisions in the record.',
} as const;

const SECTION_TITLES: ReadonlyMap<string, string> = new Map([
  ['character', 'The mill'],
  ['partner', 'The AI partner'],
  ...[
    ...OUTCOME_EPILOGUE_SECTIONS,
    ...EPILOGUE_SECTIONS,
    ...GOVERNANCE_EPILOGUE_SECTIONS,
    ...SEASON_EPILOGUE_SECTIONS,
  ].map((section): [string, string] => [section.id, section.title]),
]);

/**
 * The epilogue for this record, as chosen: the mill's character first, then who
 * made the decisions if the AI partner made any, then what the mill became, won
 * and built, then one slide per section of the record.
 */
export function epilogueSlides(context: EpilogueContext): EpilogueSlideRef[] {
  const slides: EpilogueSlideRef[] = [];
  const add = (id: string, line: string, facts?: EpilogueFacts) => {
    const text = epilogueKey(line);
    if (text) slides.push({ id, text, ...(facts && Object.keys(facts).length ? { facts } : {}) });
  };
  add('character', CHARACTER_LINE, {
    character: millCharacter(context).leaning,
    standing: standingOf(context.certifier),
    ...(context.certifier.suspended ? { suspended: true } : {}),
  });
  const decisions = Object.values(context.marks).filter(
    (mark) => !ENGINE_MARKS.includes(mark.id) && !isFiledOutcome(mark)
  );
  const total = decisions.length;
  const partner = decisions.filter((mark) => mark.actor === 'ai-partner').length;
  const brief = context.governance?.brief;
  if (partner > 0)
    add('partner', PARTNER_LINES[partner < total ? 'some' : total === 1 ? 'one' : 'all'], {
      partner,
      total,
      ...(brief && brief !== 'conventional' ? { brief } : {}),
    });
  for (const section of OUTCOME_EPILOGUE_SECTIONS) {
    for (const slide of section.slides) {
      const facts = slide.facts(context);
      if (!facts) continue;
      add(section.id, slide.text, facts);
      break;
    }
  }
  for (const section of [
    ...EPILOGUE_SECTIONS,
    ...GOVERNANCE_EPILOGUE_SECTIONS,
    ...SEASON_EPILOGUE_SECTIONS,
  ]) {
    const slide = section.slides.find((candidate) => conditionMet(context, candidate.when));
    if (slide) add(section.id, slide.text);
  }
  return slides;
}

export interface EpilogueEntry {
  id: string;
  title: string;
  text: string;
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/**
 * A chosen line in words, from the live record or a kept one. `locale` is
 * English (the canonical text) or the language shown now.
 */
export function readEpilogueSlide(
  { id, text, facts = {} }: EpilogueSlideRef,
  locale: Locale = getLocale()
): EpilogueEntry {
  const english = locale === 'en';
  const { character, standing, partner, total, brief, era, trial, medal, plan } = facts;
  const params: Record<string, string> = {
    certifier: CERTIFIER_NAME,
    suffix: facts.suspended ? say(', under suspension', locale) : '',
  };
  if (character)
    params.character = createTranslator(recordMessages, locale)(`character_${character}`);
  if (standing !== undefined) params.standing = formatFixed(standing, 0, locale);
  if (partner !== undefined) params.partner = formatFixed(partner, 0, locale);
  if (total !== undefined) params.total = formatFixed(total, 0, locale);
  if (era) {
    const canonical = eraById(era).label;
    params.era = lowerFirst(
      english ? canonical : (getEras().find((entry) => entry.id === era)?.label ?? canonical)
    );
  }
  if (trial) {
    const canonical = trialById(trial).title;
    params.trial = english
      ? canonical
      : (getTrials().find((entry) => entry.id === trial)?.title ?? canonical);
  }
  if (medal) params.medal = say(medal, locale);
  if (plan) {
    const canonical = improvementById(plan)?.label ?? plan;
    params.plan = lowerFirst(
      english
        ? canonical
        : (getImprovements().find((entry) => entry.id === plan)?.label ?? canonical)
    );
  }
  const title = SECTION_TITLES.get(id) ?? '';
  return {
    id,
    title: say(title, locale),
    text:
      epilogueLine(text, locale, params) +
      (brief
        ? say(' It worked to the {brief} brief.', locale, {
            // English reads the label mid-sentence in lower case; pt-BR names it as written.
            brief: english
              ? briefLabel(brief).toLowerCase()
              : (getBriefs().find((entry) => entry.id === brief)?.label ?? brief),
          })
        : ''),
  };
}

/** Whether a saved section id is one this build can title. */
export function isEpilogueSection(id: unknown): id is string {
  return typeof id === 'string' && SECTION_TITLES.has(id);
}

/** Authored text in a language; a proper name (the certifier) has no key and stays as written. */
function say(line: string, locale: Locale, params?: Record<string, string>): string {
  const key = epilogueKey(line);
  return key ? epilogueLine(key, locale, params) : line;
}

/** The epilogue in canonical English. */
export function epilogue(context: EpilogueContext): EpilogueEntry[] {
  return epilogueSlides(context).map((slide) => readEpilogueSlide(slide, 'en'));
}

/** `epilogue()` in the current language; in English the two are identical. */
export function localizedEpilogue(context: EpilogueContext): EpilogueEntry[] {
  return epilogueSlides(context).map((slide) => readEpilogueSlide(slide));
}
