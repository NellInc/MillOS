import { afterEach, describe, expect, it } from 'vitest';
import { artTerm } from '../runtime/artSwitches';
import { drySettsCrown, drySettsKey, drySettsRoughness } from './drySetts';

const parts = [drySettsKey, drySettsRoughness, drySettsCrown];

describe('dry setts in the sun (A7)', () => {
  afterEach(() => {
    artTerm('A7').value = 0;
  });

  it('adds nothing to the paving while the entry is off', () => {
    artTerm('A7').value = 0;
    expect(parts.map((part) => part())).toEqual(['', '', '']);
  });

  it('declares its weight once, before the shine reads it', () => {
    artTerm('A7').value = 1;
    const text = parts.slice(1).map((part) => part());
    expect(text[0].split('float settDry').length).toBe(2);
    expect(text[1]).toContain('settDry');
    // Rain gives the polish back.
    expect(text[0]).toContain('uSurfaceWetness');
  });
});
