import { describe, expect, it } from 'vitest';
import { ART_ENTRIES, artConst, artOn, artTerm, artTermsFrom, type ArtEntry } from '../artSwitches';
import { setVisualTerm, visualTerm } from '../visualTerms';

describe('art switches', () => {
  it('has the 130 entries of the report, eight halves and 32 finishing rounds', () => {
    expect(ART_ENTRIES.size).toBe(170);
    for (const entry of ['A25', 'B25', 'C16', 'D20', 'E18', 'F13', 'G10', 'H3'])
      expect(ART_ENTRIES.has(entry)).toBe(true);
    for (const entry of ['A26', 'C17', 'H4', 'A0']) expect(ART_ENTRIES.has(entry)).toBe(false);
  });

  it('starts from what has shipped, and an address can add, remove, take all or none', () => {
    const on = (search: string) => [...artTermsFrom(search, ['A1', 'F4']).on].sort();
    expect(on('')).toEqual(['A1', 'F4']);
    expect(on('?terms=B3')).toEqual(['A1', 'B3', 'F4']);
    expect(on('?terms=artB3,-artA1')).toEqual(['B3', 'F4']);
    expect(on('?terms=none')).toEqual([]);
    expect(on('?terms=none,B3')).toEqual(['B3']);
    expect(on('?terms=all')).toHaveLength(ART_ENTRIES.size);
    expect(on('?terms=all,-A1')).not.toContain('A1');
  });

  it('names an entry that does not exist, so a typo cannot pass for work that does nothing', () => {
    expect(artTermsFrom('?terms=A1,Z9,-B99').unknown).toEqual(['Z9', '-B99']);
    expect(() => artTerm('B99' as ArtEntry)).toThrow('B99');
  });

  it('writes one side of a switch into a shader, so nobody compiles the other', () => {
    const before = artTerm('A1').value;
    setVisualTerm('artA1', 1);
    expect(artConst('uArtA1', 'A1')).toBe('const float uArtA1 = 1.0;');
    setVisualTerm('artA1', 0);
    expect(artConst('uArtA1', 'A1')).toBe('const float uArtA1 = 0.0;');
    setVisualTerm('artA1', before);
  });

  it('is one value for a shader, a component and the page', () => {
    const term = artTerm('A1');
    const before = term.value;
    expect(term).toBe(visualTerm('artA1'));
    expect(setVisualTerm('artA1', 1)).toBe(true);
    expect(artOn('A1')).toBe(true);
    setVisualTerm('artA1', 0);
    expect(artOn('A1')).toBe(false);
    setVisualTerm('artA1', before);
  });
});
