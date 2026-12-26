import type { Locale } from '../../i18n';
import { KNOWLEDGE_ENTRIES } from '../../stores/knowledgeStore';
import { cases, isSchoolCase, type SchoolCase } from './caseList';
import { prepareTexts, type PreparedText, type SearchText } from './datalinksSearch';
import { schoolCopy } from './MillSchool.messages';

const CASE = 'school:';

/** The case a search result stands for, or null when it is an entry. */
export function caseOfResult(id: string): SchoolCase | null {
  const name = id.startsWith(CASE) ? id.slice(CASE.length) : null;
  return isSchoolCase(name) ? name : null;
}

/** A case is found by its title, its question, its records and its two answers, never its solution. */
function caseText(id: SchoolCase, locale: Locale): SearchText {
  const copy = schoolCopy[locale];
  const parts = [`${id}A`, `${id}B`, `${id}C`, `${id}1`, `${id}2`, `${id}3`, `${id}X`, `${id}Y`];
  return {
    id: CASE + id,
    title: copy[id],
    brief: copy[`${id}Brief`],
    body: parts.map((key) => copy[key as keyof typeof copy]).join('\n'),
  };
}

const prepared = new Map<Locale, PreparedText[]>();

/**
 * Every entry and case ready to search, prepared the first time a language is
 * searched. `locale` must be the active one: an entry reads its copy in it.
 */
export function datalinksTexts(locale: Locale): PreparedText[] {
  let texts = prepared.get(locale);
  if (!texts) {
    texts = prepareTexts(
      [
        // A case leads the articles that match as well.
        ...cases.map((id) => caseText(id, locale)),
        ...KNOWLEDGE_ENTRIES.map((entry) => ({
          id: entry.id,
          title: entry.title,
          brief: entry.tooltip + '\n' + entry.brief,
          body: entry.article,
        })),
      ],
      locale
    );
    prepared.set(locale, texts);
  }
  return texts;
}
