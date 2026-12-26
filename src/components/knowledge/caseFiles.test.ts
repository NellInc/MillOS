import { afterEach, expect, it } from 'vitest';
import { setLocale } from '../../i18n';
import { getKnowledgeEntries } from '../../stores/knowledgeStore';
import { CASE_FILES, caseFile, type CaseFileId } from './caseFiles';
import { cases, caseFromSearch, schoolSearch } from './caseList';

afterEach(() => setLocale('en'));

it('says exactly what Datalinks says, in both languages', () => {
  const ids = new Set<CaseFileId>(Object.values(CASE_FILES).flat());
  expect(ids.size).toBeGreaterThan(4);
  for (const locale of ['en', 'pt-BR'] as const) {
    setLocale(locale);
    for (const id of ids) {
      const entry = getKnowledgeEntries().find((candidate) => candidate.id === id)!;
      const { title, brief, article, sources } = entry;
      expect(caseFile(id)).toEqual({ title, brief, article, sources });
      expect(article).not.toMatch(/\{\w+\}/);
    }
  }
});

it('addresses every case in both languages and sends anything else to the list', () => {
  for (const id of cases) {
    expect(caseFromSearch(schoolSearch(id, 'en'))).toBe(id);
    expect(schoolSearch(id, 'pt-BR')).toBe(`?case=${id}&lang=pt-BR`);
  }
  expect(caseFromSearch('?case=GREY')).toBe('grey');
  for (const search of ['', '?case=', '?case=sourdough', '?case=dispatch', '?case=toString'])
    expect(caseFromSearch(search)).toBeNull();
  expect(schoolSearch(null, 'en')).toBe('');
});
