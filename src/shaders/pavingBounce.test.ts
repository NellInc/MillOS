import { afterEach, describe, expect, it } from 'vitest';
import { setVisualTerm } from '../runtime/visualTerms';
import { artTerm } from '../runtime/artSwitches';
import { SITE_LAYOUT } from '../constants/siteLayout';
import { pavingBounceText, pavingShare } from './pavingBounce';

const [X, , Z] = SITE_LAYOUT.landmarks.village.position;
const NOON = [0.268, 0.623, 0.735] as const;
const EVENING = [-0.869, 0.121, 0.479] as const;
/** The town hall's front looks at the square, to -z, away from the noon sun. */
const front = (y: number, sun: readonly [number, number, number] = NOON) =>
  pavingShare(X, y, Z + 21, [0, 0, -1], sun);

describe('what bright paving throws on shaded walls (E13)', () => {
  afterEach(() => setVisualTerm('artE13', 0));

  it('is in no shader while the entry is off', () => {
    artTerm('E13').value = 0;
    expect(pavingBounceText()).toBe('');
    artTerm('E13').value = 1;
    expect(pavingBounceText()).toContain('pavShare');
  });

  it('lights the lower part of a shaded wall most', () => {
    expect(front(1)).toBeGreaterThan(0.2);
    expect(front(1)).toBeGreaterThan(front(5));
    expect(front(5)).toBeGreaterThan(front(14) * 1.5);
  });

  it('is strongest at noon', () => {
    expect(front(2)).toBeGreaterThan(4 * front(2, EVENING));
  });

  it('leaves sunlit walls, floors and everything off the paving alone', () => {
    expect(pavingShare(X, 2, Z + 10, [0, 0, 1], NOON)).toBe(0);
    expect(pavingShare(X, 0, Z + 10, [0, 1, 0], NOON)).toBe(0);
    expect(pavingShare(0, 2, 0, [0, 0, -1], NOON)).toBe(0);
    // A wall on the paving's edge that looks away from it, over the grass.
    expect(pavingShare(X - 19, 2, Z, [-1, 0, 0], NOON)).toBe(0);
  });
});
