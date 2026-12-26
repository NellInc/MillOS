import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { MessageCatalog, MessageTable } from '../index';

/*
 * GLOSSARY.md fixes one Portuguese word for each English term. This test holds
 * the pt-BR catalogs to the entries an English loan word could slip past:
 * every catalog in src is loaded, and each pt-BR message (a string, or the
 * source of a function message) is searched for the English word.
 */
const modules = import.meta.glob<Record<string, unknown>>('../../**/*.messages.ts', {
  eager: true,
});

const isCatalog = (value: unknown): value is MessageCatalog<MessageTable> =>
  typeof value === 'object' &&
  value !== null &&
  'en' in value &&
  'pt-BR' in value &&
  typeof (value as Record<string, unknown>)['pt-BR'] === 'object';

/** Text a pt-BR message can show: the string itself, or a function's string literals. */
const shownText = (message: unknown): string => {
  if (typeof message === 'string') return message;
  if (typeof message !== 'function') return '';
  return (String(message).match(/(['"`])(?:\\.|(?!\1)[^\\])*\1/g) ?? []).join(' ');
};

const ptMessages = Object.entries(modules).flatMap(([file, exports]) =>
  Object.values(exports)
    .filter(isCatalog)
    .flatMap((catalog) =>
      Object.entries(catalog['pt-BR']).map(([key, message]) => ({
        where: `${file.replace('../../', 'src/')} ${key}`,
        text: shownText(message),
      }))
    )
);

describe('pt-BR catalogs follow the glossary', () => {
  it('loads every catalog', () => {
    expect(ptMessages.length).toBeGreaterThan(1000);
  });

  it.each([['replay', 'reprodução', /\breplays?\b/i]])(
    'translates "%s" as "%s"',
    (_term, _word, english) => {
      const offenders = ptMessages.filter(({ text }) => english.test(text)).map((m) => m.where);
      expect(offenders).toEqual([]);
    }
  );
});

/*
 * "incidente" is a false friend the glossary bans for "ocorrência". English has
 * no such word, so every source file is read as text: that reaches the
 * Portuguese kept outside *.messages.ts too.
 */
describe('"incidente" stays out of the Portuguese', () => {
  const BANNED = /\bincidentes?\b/i;
  const src = join(process.cwd(), 'src');

  it('is in no source file', () => {
    const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter(
      (file) =>
        /\.(tsx?|json)$/.test(file) &&
        !/\.test\.tsx?$/.test(file) &&
        !file.startsWith('0.10 Archive')
    );
    expect(files.length).toBeGreaterThan(500);
    expect(files.filter((file) => BANNED.test(readFileSync(join(src, file), 'utf8')))).toEqual([]);
  });

  it.each([
    'Você provoca um incidente real e não pode trocar de cliente. Resolva o incidente e despache',
    'Resolva os incidentes graves e críticos antes do fechamento.',
    'Nenhum incidente grave ou crítico em aberto.',
  ])('would have caught: %s', (old) => {
    expect(BANNED.test(old)).toBe(true);
  });
});
