import { afterEach, describe, expect, it } from 'vitest';
import { setLocale } from '../../i18n';
import { epilogue, localizedEpilogue, readEpilogueSlide } from '../epilogue';
import {
  addKept,
  isKept,
  KEPT_CHRONICLES,
  keepChronicle,
  readKeptChronicles,
} from '../keptChronicles';
import { playChronicle } from './chronicleRun';

const ended = playChronicle(11, 'delegate', { length: 'short' }, 20_000).state;
const json = (value: unknown) => JSON.parse(JSON.stringify(value));

describe('a finished chronicle is kept (CS2)', () => {
  afterEach(() => setLocale('en'));

  it('keeps what it was and reads its epilogue back in either language', () => {
    const kept = keepChronicle(ended)!;
    expect(kept).toMatchObject({
      seed: 11,
      score: ended.finalScore!.total,
      rank: ended.finalScore!.rank,
      era: ended.era,
      charter: { length: 'short', grain: 'cooperative' },
    });
    expect(kept.medals).toEqual(
      ended.trials.flatMap(({ id, medal }) => (medal ? [{ trial: id, medal }] : []))
    );
    const [read] = readKeptChronicles(json([kept]));
    expect(read).toEqual(kept);
    expect(isKept([read], ended)).toBe(true);
    // The partner's line names a count, so this covers the figures too.
    expect(read.epilogue.some((slide) => slide.id === 'partner')).toBe(true);
    expect(read.epilogue.map((slide) => readEpilogueSlide(slide))).toEqual(epilogue(ended));
    setLocale('pt-BR');
    const portuguese = read.epilogue.map((slide) => readEpilogueSlide(slide));
    expect(portuguese).toEqual(localizedEpilogue(ended));
    expect(portuguese[0].text).not.toBe(epilogue(ended)[0].text);
    // Ids and figures only: no sentence is stored.
    expect(JSON.stringify(kept)).not.toMatch(/valley came|epilogue’s|The mill /);
  });

  it('keeps nothing of a chronicle that has not ended', () => {
    expect(keepChronicle({ ...ended, status: 'active' })).toBeNull();
    expect(keepChronicle({ ...ended, charter: null })).toBeNull();
  });

  it('keeps the last twelve', () => {
    const kept = keepChronicle(ended)!;
    let list = addKept([], null);
    for (let seed = 1; seed <= 15; seed++) list = addKept(list, { ...kept, seed });
    expect(list).toHaveLength(KEPT_CHRONICLES);
    expect(list[0].seed).toBe(4);
    expect(readKeptChronicles(json([...list, ...list]))).toHaveLength(KEPT_CHRONICLES);
  });

  it('drops what is not a record, and the parts of one it cannot read', () => {
    const kept = json(keepChronicle(ended));
    for (const junk of ['x', 4, null, { kept }]) expect(readKeptChronicles(junk)).toEqual([]);
    for (const bad of [
      null,
      [],
      { ...kept, seed: '11' },
      { ...kept, score: Number.NaN },
      { ...kept, rank: 'emperor' },
      { ...kept, era: 'constructor' },
      { ...kept, character: 'toString' },
      { ...kept, charter: { ...kept.charter, plant: 'new' } },
    ])
      expect(readKeptChronicles([bad])).toEqual([]);
    const [partly] = readKeptChronicles([
      {
        ...kept,
        medals: [{ trial: 'nope', medal: 'gold' }, null, { trial: 'inspection', medal: 'gold' }],
        recoveryMedals: ['tin', 'silver'],
        epilogue: [
          { id: 'era', text: 'm77' }, // names an era the facts lack
          { id: 'era', text: 'm77', facts: { era: 'district' } },
          { id: 'constructor', text: 'm77' },
          { id: 'works', text: 'm9999' },
          'x',
        ],
        extra: '<b>',
      },
    ]);
    expect(partly.medals).toEqual([{ trial: 'inspection', medal: 'gold' }]);
    expect(partly.recoveryMedals).toEqual(['silver']);
    expect(partly.epilogue).toEqual([{ id: 'era', text: 'm77', facts: { era: 'district' } }]);
    expect(partly).not.toHaveProperty('extra');
  });
});
