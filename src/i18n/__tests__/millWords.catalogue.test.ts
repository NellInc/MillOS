import { afterEach, describe, expect, it } from 'vitest';
import { overviewPanelMessages } from '../../components/ui-new/panels/OverviewPanel.messages';
import { KNOWLEDGE_ENTRIES } from '../../stores/knowledgeStore';
import { MILLING_SOURCES } from '../../stores/millingSources';
import { createTranslator, setLocale, type MessageCatalog, type MessageTable } from '../index';

/*
 * One word for one thing on the milling floor. In English "middlings" are the
 * pieces of endosperm the smooth rolls grind; the feed by-product sold with
 * bran is "shorts". In Portuguese the milling floor is "setor de moagem" and
 * nothing else, and a short fund is never a lack of material.
 */
const modules = import.meta.glob<Record<string, unknown>>('../../**/*.messages.ts', {
  eager: true,
});

const isCatalog = (value: unknown): value is MessageCatalog<MessageTable> =>
  typeof value === 'object' && value !== null && 'en' in value && 'pt-BR' in value;

const texts = (locale: 'en' | 'pt-BR') =>
  Object.entries(modules).flatMap(([file, exports]) =>
    Object.values(exports)
      .filter(isCatalog)
      .flatMap((catalog) =>
        Object.entries(catalog[locale]).map(([key, message]) => ({
          where: `${file.replace('../../', 'src/')} ${key}`,
          text: String(message),
        }))
      )
  );

const BY_PRODUCT =
  /\bbran\s*(?:,|&|\/|\+|and|or)\s*(?:and\s+)?middlings\b|\bmiddlings\s*(?:,|&|\/|\+|and|or)\s*(?:and\s+)?(?:bran|shorts|germ)\b|\bshorts\s*(?:,|&|\/|\+|and|or)\s*(?:and\s+)?middlings\b/i;

afterEach(() => setLocale('en'));

describe('words for the mill', () => {
  it('sees the forms it is meant to refuse', () => {
    for (const text of [
      'Bran and middlings',
      'bran & middlings',
      'middlings, bran',
      'shorts or middlings',
    ])
      expect(text).toMatch(BY_PRODUCT);
    for (const text of ['take fine bran out of the middlings', 'bran, shorts and germ'])
      expect(text).not.toMatch(BY_PRODUCT);
  });

  it('never joins bran and middlings as a by-product in English', () => {
    const english = texts('en');
    expect(english.length).toBeGreaterThan(1000);
    expect(english.filter(({ text }) => BY_PRODUCT.test(text)).map((m) => m.where)).toEqual([]);
    // The source keeps its own title.
    expect(MILLING_SOURCES.ksuMiddlings.title).toContain('Wheat Middlings');
  });

  it('prints the by-product’s stock id as shorts, or farelinho', () => {
    const material = (locale: 'en' | 'pt-BR') =>
      createTranslator(overviewPanelMessages, locale)('material', { value: 'middlings' });
    expect(material('en')).toBe('shorts');
    expect(material('pt-BR')).toBe('farelinho');
  });

  it('says once, in the purifier article, that feed merchants use the word differently', () => {
    const article = () => KNOWLEDGE_ENTRIES.find((e) => e.id === 'milling-purifiers')!.article;
    expect(article()).toContain('Feed merchants use the same word for something else');
    setLocale('pt-BR');
    expect(article()).toContain('O comércio de ração usa a mesma palavra para outra coisa');
  });

  it.each([
    [
      'a second name for the milling floor',
      /(?:piso|andar) d[ao]s? mo(?:agem|inhos)|andar de moagem/i,
    ],
    ['a contract ended for a harvest', /(?:rescisão|encerramento) de uma safra/i],
  ])('has no %s in Portuguese', (_what, banned) => {
    expect(
      texts('pt-BR')
        .filter(({ text }) => banned.test(text))
        .map((m) => m.where)
    ).toEqual([]);
  });
});
