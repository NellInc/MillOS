import { expect, it } from 'vitest';
import { feedAdvice, findingLine, readWalkFinding, walkFindingText } from './walkFinding';

const finding = {
  tagId: 'RM103.FT001.PV',
  unit: 't/h',
  site: 'mill' as const,
  before: 4,
  after: 3,
  paired: { tagId: 'RM103.IT001.PV', unit: 'A', before: 10, after: 12 },
  prediction: 'lower' as const,
};

it('gives every mill the advice its own feed and motor call for', () => {
  for (const mill of ['RM101', 'RM102', 'RM103', 'RM104']) {
    const pair = { ...finding.paired, tagId: `${mill}.IT001.PV` };
    expect(feedAdvice(`${mill}.FT001.PV`, 4, 3, pair)).toContain('Less grain');
    expect(feedAdvice(`${mill}.FT001.PV`, 4, 0)).toContain('reached zero');
  }
  // Another mill's motor says nothing about this feed.
  expect(feedAdvice('RM102.FT001.PV', 4, 3, finding.paired)).toBeUndefined();
  expect(feedAdvice('SIFTER_A.IT001.PV', 4, 3)).toBeUndefined();
});

it('reads in the language asked for, whichever is on screen', () => {
  expect(findingLine(finding, 'en')).toBe(
    'Mill · RM103.FT001.PV: 4.00 → 3.00 t/h. RM103.IT001.PV: 10.00 → 12.00 A. ' +
      'Less grain, more current. Check the roll gap and compare the next scan before adjusting feed. ' +
      'Prediction matched: Lower.'
  );
  const pt = findingLine(finding, 'pt-BR');
  expect(pt).toContain('Moinho · RM103.FT001.PV: 4,00 → 3,00 t/h.');
  expect(pt).toContain('Menos grãos e mais corrente.');
  expect(pt).toContain('Previsão confirmada: Menor.');
});

it('keeps a sound saved finding and refuses anything else', () => {
  expect(readWalkFinding(JSON.parse(JSON.stringify(finding)))).toEqual(finding);
  expect(readWalkFinding({ ...finding, prediction: 'sideways', paired: { tagId: 3 } })).toEqual({
    tagId: finding.tagId,
    unit: 't/h',
    site: 'mill',
    before: 4,
    after: 3,
  });
  for (const broken of [
    null,
    'text',
    {},
    { ...finding, site: 'roof' },
    { ...finding, before: null },
    { ...finding, tagId: '' },
  ])
    expect(walkFindingText(broken, 'en')).toBeNull();
});
