import { describe, expect, it } from 'vitest';
import { fold, prepareTexts, searchTexts, type SearchText } from './datalinksSearch';

const all = () => true;
const texts: SearchText[] = [
  {
    id: 'body',
    title: 'Purifiers',
    brief: 'Air and sieves',
    body: '## Clean stock\n\nThe **ash** is in the bran. See [the paper](https://example.test/zebra) at {level}%.',
  },
  { id: 'brief', title: 'Bakers', brief: 'What ash means', body: 'Washed grain.' },
  { id: 'title', title: 'Ash and extraction', brief: 'Yield', body: 'Bran | shorts' },
  { id: 'none', title: 'Trucks', brief: 'Loads', body: 'Washed and flashed.' },
];
const find = (query: string, mayShow: (id: string) => boolean = all) =>
  searchTexts(prepareTexts(texts, 'en'), query, 'en', mayShow);

describe('searching Datalinks texts', () => {
  it('ranks a title over a brief over the article’s own words', () => {
    expect(find('ash')).toEqual(['title', 'brief', 'body']);
  });

  it('matches the start of a word in an article, never its middle', () => {
    expect(find('ash')).not.toContain('none');
    expect(find('wash')).toEqual(['brief', 'none']);
  });

  it('wants every word, wherever each one is', () => {
    expect(find('purifiers bran')).toEqual(['body']);
    expect(find('purifiers lorry')).toEqual([]);
  });

  it('leaves out marks, link addresses and unfilled figures', () => {
    expect(find('clean stock')).toEqual(['body']);
    expect(find('the paper')).toEqual(['body']);
    for (const mark of ['##', '**', '|', 'zebra', 'level']) expect(find(mark), mark).toEqual([]);
  });

  it('looks for a single letter in titles and briefs only', () => {
    expect(find('b')).toEqual(['brief']);
  });

  it('ignores capitals, accents and curly quotes in both languages', () => {
    expect(fold('  GRÃOS  e Moinhos ', 'pt-BR')).toBe('graos e moinhos');
    expect(fold('The mill’s', 'en')).toBe("the mill's");
    const portuguese = prepareTexts(
      [{ id: 'graos', title: 'Silo', brief: '', body: 'Os grãos sobem.' }],
      'pt-BR'
    );
    for (const query of ['graos', 'grãos', 'GRÃOS'])
      expect(searchTexts(portuguese, query, 'pt-BR', all), query).toEqual(['graos']);
  });

  it('returns nothing about a text that may not be shown', () => {
    expect(find('ash', (id) => id !== 'title')).toEqual(['brief', 'body']);
    expect(find('extraction', (id) => id !== 'title')).toEqual([]);
  });

  it('returns nothing for an empty query', () => {
    expect(find('   ')).toEqual([]);
  });
});
