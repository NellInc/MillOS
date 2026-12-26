import { LOCALES, type Locale } from '../../i18n';

/**
 * Mill School's cases by id, and how to address one. Titles are
 * `schoolCopy[locale][id]`. Nothing here loads a case, so a search box or a
 * link elsewhere in the mill can import it freely.
 */
export const cases = [
  'grey',
  'wheat',
  'bakers',
  'energy',
  'noise',
  'mass',
  'partner',
  'near',
] as const;
export type SchoolCase = (typeof cases)[number];
// The dock exercise is offered from receipts only, outside the eight graded cases.
export type Case = SchoolCase | 'dispatch';

export const isSchoolCase = (id: unknown): id is SchoolCase =>
  (cases as readonly unknown[]).includes(id);

/** The School's own page. The address stays the same from one version to the next. */
export const SCHOOL_ADDRESS = 'https://www.millos.net/school/';

/** The case a link asks for, or null for the list (which is also what an unknown case opens). */
export function caseFromSearch(search: string): SchoolCase | null {
  const id = new URLSearchParams(search).get('case')?.trim().toLowerCase();
  return isSchoolCase(id) ? id : null;
}

/** `?case=grey&lang=pt-BR`; empty for the list in English. */
export function schoolSearch(id: Case | null, locale: Locale): string {
  const params = new URLSearchParams();
  if (id && id !== 'dispatch') params.set('case', id);
  if (locale !== LOCALES[0]) params.set('lang', locale);
  const query = params.toString();
  return query && '?' + query;
}
