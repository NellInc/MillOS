/**
 * Searching Datalinks. Pure: the caller prepares its texts once per language
 * and asks as the player types. Capitals, accents and formatting marks never
 * count, so "graos" finds "grãos" and "**bold**" is found as "bold".
 *
 * A caller says what may be shown. A hidden text is dropped before anything is
 * returned, so its title, its words and the number of results all stay silent.
 */
export interface SearchText {
  id: string;
  title: string;
  /** Short texts about it: tooltip and brief. */
  brief: string;
  /** The article itself, or a case's records. */
  body: string;
}

/** The same texts, folded and ready to compare. */
export type PreparedText = SearchText;

/** Without capitals, accents or curly quotes, and with single spaces. */
export function fold(text: string, locale: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase(locale)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * An article's words alone. A link keeps its words and loses its address, a
 * figure still to be filled in is left out, and `words` drops every other mark.
 */
const withoutMarks = (article: string): string =>
  article
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\{\w+\}/g, ' ')
    .replace(/[*`]/g, '');

/** Words set apart by single spaces, with one in front, so " ash" finds "ashes", not "wash". */
const words = (folded: string): string => ' ' + folded.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function prepareTexts(texts: readonly SearchText[], locale: string): PreparedText[] {
  return texts.map((text) => ({
    id: text.id,
    title: fold(text.title, locale),
    brief: fold(text.brief, locale),
    body: words(fold(withoutMarks(text.body), locale)),
  }));
}

/**
 * The ids that match every word of the query, best first: by title, then by
 * tooltip or brief, then by the article's own words. Order within a rank is
 * the order prepared, so what should lead at equal rank is prepared first.
 */
export function searchTexts(
  prepared: readonly PreparedText[],
  query: string,
  locale: string,
  mayShow: (id: string) => boolean
): string[] {
  const asked = fold(query, locale);
  if (!asked) return [];
  const askedWords = asked.split(' ');
  // One letter is in every article, so it is looked for in titles and briefs only.
  const bodyWords = asked.length > 1 ? words(asked).trim().split(' ').filter(Boolean) : [];
  const ranked: Array<{ id: string; rank: number }> = [];
  for (const text of prepared) {
    if (!mayShow(text.id)) continue;
    let rank: number;
    if (askedWords.every((word) => text.title.includes(word))) rank = 0;
    else if (askedWords.every((word) => text.title.includes(word) || text.brief.includes(word)))
      rank = 1;
    else if (
      bodyWords.length > 0 &&
      bodyWords.every(
        (word) =>
          text.body.includes(' ' + word) || text.title.includes(word) || text.brief.includes(word)
      )
    )
      rank = 2;
    else continue;
    ranked.push({ id: text.id, rank });
  }
  return ranked.sort((a, b) => a.rank - b.rank).map((hit) => hit.id);
}
