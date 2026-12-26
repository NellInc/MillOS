// @vitest-environment node
//
// Most of CLAUDE.md's topic sections live in `.claude/rules/`, while comments, lint messages and
// docs/DECISIONS.md go on citing them as sections of CLAUDE.md. These tests keep every rule
// findable: from its name to its file, and from the source it covers to the rule.
import { globSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (relative) => readFileSync(path.join(ROOT, relative), 'utf8');
const main = read('CLAUDE.md');

// One table row per file: | when | `.claude/rules/<file>` | Section · Section |
const rows = [...main.matchAll(/^\|.*\| `(\.claude\/rules\/[\w-]+\.md)` \| (.+) \|$/gm)].map(
  ([, file, sections]) => ({ file, sections: sections.split(' · ') })
);

describe('topic rules', () => {
  test('every rule file has one row in CLAUDE.md, and every row a file', () => {
    const files = readdirSync(path.join(ROOT, '.claude/rules')).map((f) => `.claude/rules/${f}`);
    expect(rows.map((row) => row.file).sort()).toEqual(files.sort());
  });

  test.each(rows)('$file: its row names every section it holds', ({ file, sections }) => {
    const prose = read(file).replace(/^```[\s\S]*?^```/gm, '');
    const titles = (levels) =>
      [...prose.matchAll(new RegExp(`^#{${levels}} (.+)$`, 'gm'))].map(([, title]) => title);
    const unnamed = titles('2,3').filter((title) => !sections.some((s) => title.startsWith(s)));
    expect(unnamed).toEqual([]);
    const missing = sections.filter((s) => !titles('2,4').some((title) => title.startsWith(s)));
    expect(missing).toEqual([]);
  });

  test.each(rows)('$file: every path it covers exists', ({ file }) => {
    const front = read(file).match(/^---\n([\s\S]*?)\n---\n/)[1];
    const globs = [...front.matchAll(/^ {2}- "(.+)"$/gm)].map(([, glob]) => glob);
    expect(globs.length).toBeGreaterThan(0);
    expect(globs.filter((glob) => globSync(glob, { cwd: ROOT }).length === 0)).toEqual([]);
  });

  test('a section cited by name can be found from CLAUDE.md', () => {
    const cited = [
      ...read('docs/DECISIONS.md').matchAll(/(?<!\/)CLAUDE\.md`? §([^(;,.`\n]+)/g),
      ...read('eslint.config.js').matchAll(/\(CLAUDE\.md: ([^)]+)\)/g),
    ].map(([, name]) => name.trim().toLowerCase());
    expect(cited.length).toBeGreaterThan(5);
    expect(cited.filter((name) => !main.toLowerCase().includes(name))).toEqual([]);
  });
});
