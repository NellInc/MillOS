/**
 * What a chronicle came to, in the parts the Score tab, the ending and the kept
 * records on the charter screen share.
 */
import { useState } from 'react';
import { Link2, Medal as MedalIcon } from 'lucide-react';
import type { ChronicleState } from '../../chronicle/engine';
import { readEpilogueSlide, type EpilogueSlideRef } from '../../chronicle/epilogue';
import {
  ENGINE_MARKS,
  isFiledOutcome,
  localizedMarkLabel,
  recordEntries,
} from '../../chronicle/record';
import type { DecisionMark, Medal } from '../../chronicle/types';
import { valleyLink, type CharterChoice } from '../../chronicle/valley';
import { useLocale, useT } from '../../i18n';
import { resultsMessages } from './results.messages';
import { messages as scoreMessages } from './ScoreTab.messages';
import { BUTTON, Section } from './shared';

const RANK_KEYS = {
  'a sack-carrier': 'x25',
  'an apprentice miller': 'x26',
  'a journeyman miller': 'x27',
  'a master miller': 'x28',
  'a millwright of renown': 'x29',
  'a steward of the cooperative': 'x30',
  'a founder of the federation': 'x31',
  'the keeper of the millstream': 'x32',
  'the spirit of the millstream': 'x33',
} as const;

/** A rank's canonical title in the language shown now. */
export function useRankLabel(): (rank: string) => string {
  const t = useT(scoreMessages);
  return (rank) =>
    Object.prototype.hasOwnProperty.call(RANK_KEYS, rank)
      ? t(RANK_KEYS[rank as keyof typeof RANK_KEYS])
      : rank;
}

const MEDAL_CLASS: Record<Medal, string> = {
  gold: 'text-amber-300',
  silver: 'text-slate-200',
  bronze: 'text-orange-300',
};
const MEDAL_KEY: Record<Medal, 'm22' | 'm23' | 'm24'> = {
  gold: 'm22',
  silver: 'm23',
  bronze: 'm24',
};
export const medalClass = (medal: Medal) =>
  Object.prototype.hasOwnProperty.call(MEDAL_CLASS, medal) ? MEDAL_CLASS[medal] : 'text-slate-200';
export const medalKey = (medal: Medal): 'm22' | 'm23' | 'm24' =>
  Object.prototype.hasOwnProperty.call(MEDAL_KEY, medal) ? MEDAL_KEY[medal] : 'm24';

export function MedalTag({ medal }: { medal: Medal }) {
  const t = useT(scoreMessages);
  return (
    <span className={`inline-flex items-center gap-1 capitalize ${medalClass(medal)}`}>
      <MedalIcon className="h-3.5 w-3.5" aria-hidden="true" />
      {t(medalKey(medal))}
    </span>
  );
}

export function EpilogueList({ slides }: { slides: readonly EpilogueSlideRef[] }) {
  const locale = useLocale();
  return (
    <ol className="space-y-2 text-xs leading-5">
      {slides.map((slide) => {
        const entry = readEpilogueSlide(slide, locale);
        return (
          <li key={entry.id}>
            <span className="font-semibold text-white">{entry.title}. </span>
            <span className="text-slate-200">{entry.text}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** Copy a link to a valley; a browser that refuses gets the link to select instead. */
export function CopyValleyLink({ seed, choice }: { seed: number; choice: CharterChoice }) {
  const t = useT(resultsMessages);
  const link = valleyLink(window.location.href, seed, choice);
  const [tried, setTried] = useState<{ link: string; copied: boolean } | null>(null);
  // Another number or choice is another link: neither outcome speaks for it.
  const outcome = tried?.link === link ? tried : null;
  const copy = async () => {
    try {
      // No optional chaining: an unsupported context must reach the fallback.
      if (!navigator.clipboard) throw new Error('Clipboard API unavailable');
      await navigator.clipboard.writeText(link);
      setTried({ link, copied: true });
    } catch {
      setTried({ link, copied: false });
    }
  };
  return (
    <>
      <button type="button" className={BUTTON} onClick={() => void copy()}>
        <Link2 className="mr-1.5 inline h-4 w-4" aria-hidden="true" />
        {outcome?.copied ? t('linkCopied') : t('copyLink')}
      </button>
      <span role="status" className="sr-only">
        {outcome?.copied ? t('linkCopied') : ''}
      </span>
      {outcome && !outcome.copied && (
        <span className="basis-full space-y-1">
          <span role="alert" className="block text-xs text-amber-200">
            {t('copyFailed')}
          </span>
          <input
            type="text"
            readOnly
            value={link}
            aria-label={t('valleyLink')}
            onFocus={(event) => event.currentTarget.select()}
            className="min-h-11 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          />
        </span>
      )}
    </>
  );
}

const PROMISES = {
  'promise-kept': 'promisesKept',
  'promise-broken': 'promisesBroken',
  'owed-pasta': 'promisesOwed',
} as const;
type PromiseKey = (typeof PROMISES)[keyof typeof PROMISES];
const promiseOf = (mark: DecisionMark): PromiseKey | null =>
  Object.prototype.hasOwnProperty.call(PROMISES, mark.id)
    ? PROMISES[mark.id as keyof typeof PROMISES]
    : null;

/**
 * The mill's word and its rulings (CS9), as the record has them. They earn no
 * points: scoring one would name it the right answer. What the engine filed (a
 * front that held, a quota missed) was nobody's ruling and is left out.
 */
export function ConductSection({ state }: { state: Pick<ChronicleState, 'marks'> }) {
  const t = useT(resultsMessages);
  const groups: Record<PromiseKey | 'rulings', DecisionMark[]> = {
    promisesKept: [],
    promisesBroken: [],
    promisesOwed: [],
    rulings: [],
  };
  for (const mark of recordEntries(state)) {
    if (ENGINE_MARKS.includes(mark.id) || isFiledOutcome(mark)) continue;
    groups[promiseOf(mark) ?? 'rulings'].push(mark);
  }
  const shown = (Object.keys(groups) as (keyof typeof groups)[]).filter(
    (key) => groups[key].length > 0
  );
  if (!shown.length) return null;
  return (
    <Section title={t('conduct')}>
      {shown.map((key) => (
        <div key={key} className="text-xs leading-5">
          <h4 className="font-semibold text-white">{t(key)}</h4>
          <ul className="space-y-1 text-slate-200">
            {groups[key].map((mark) => {
              const ruling = localizedMarkLabel(mark.id);
              return (
                <li key={mark.id}>
                  {mark.actor === 'ai-partner' ? t('partnerRuling', { ruling }) : ruling}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </Section>
  );
}
