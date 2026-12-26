import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';

const root = path.resolve(__dirname, '../..');
const SUFFIXES = ['', '.ts', '.tsx', '/index.ts', '/index.tsx'];

/** The project file or package a specifier names, the way Vite resolves it. */
function resolveImport(specifier: string, from: string): string {
  if (!/^(?:\.|@\/)/.test(specifier)) return specifier;
  const base = specifier.startsWith('@/')
    ? path.join(root, specifier.slice(2))
    : path.resolve(path.dirname(from), specifier.replace(/\?.*$/, ''));
  const file = SUFFIXES.map((suffix) => base + suffix).find(
    (candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile()
  );
  if (!file) throw new Error(`${path.relative(root, from)} imports ${specifier}: not found`);
  return file;
}

/** What a file makes the browser fetch: imports and re-exports, but not types. */
function importsOf(file: string): string[] {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest);
  return source.statements.flatMap((statement) => {
    let specifier: ts.Expression | undefined;
    if (ts.isImportDeclaration(statement)) {
      const clause = statement.importClause;
      const names = clause?.namedBindings;
      const typesOnly =
        clause?.isTypeOnly ||
        (clause &&
          !clause.name &&
          names &&
          ts.isNamedImports(names) &&
          names.elements.length > 0 &&
          names.elements.every((element) => element.isTypeOnly));
      if (!typesOnly) specifier = statement.moduleSpecifier;
    } else if (ts.isExportDeclaration(statement) && !statement.isTypeOnly) {
      specifier = statement.moduleSpecifier;
    }
    return specifier && ts.isStringLiteral(specifier) ? [resolveImport(specifier.text, file)] : [];
  });
}

const nameOf = (file: string) => (path.isAbsolute(file) ? path.relative(root, file) : file);

const walked = new Map<string, Map<string, string>>();

/** Everything reached from an entry, with the import chain that reached it. */
function graph(entry: string): Map<string, string> {
  const known = walked.get(entry);
  if (known) return known;
  const start = path.join(root, entry);
  const chains = new Map([[start, entry]]);
  const queue = [start];
  for (let file = queue.shift(); file; file = queue.shift()) {
    if (!/\.tsx?$/.test(file) || !path.isAbsolute(file)) continue;
    for (const next of importsOf(file)) {
      if (chains.has(next)) continue;
      chains.set(next, `${chains.get(file)} -> ${nameOf(next)}`);
      queue.push(next);
    }
  }
  const named = new Map([...chains].map(([file, chain]) => [nameOf(file), chain]));
  walked.set(entry, named);
  return named;
}

const FORBIDDEN = {
  'the 3D library': /(?:^|\/)three(?:\/|$)/,
  'its React renderer': /@react-three\//,
  'the central tick': /^src\/systems\//,
  'the plant clock': /^src\/stores\/gameSimulationStore/,
  sound: /^src\/(?:audio\/|utils\/audioManager)/,
  'the save system':
    /^src\/(?:utils\/physicalSession|stores\/(?:savedShiftStore|persistenceMigrations|storage|knowledgeStore)\.ts)/,
  'the mill itself': /^src\/(?:App|main|components\/MillScene)\.tsx/,
};
const reached = (entry: string, pattern: RegExp) =>
  [...graph(entry)].filter(([name]) => pattern.test(name)).map(([, chain]) => chain);

it.each(Object.entries(FORBIDDEN))('Mill School never loads %s', (_, pattern) => {
  expect(reached('src/school/main.tsx', pattern)).toEqual([]);
});

// The control: a walk that found nothing in the game would prove nothing above.
// It parses the whole game, which takes a busy machine a while.
it('finds every one of them from the game’s own entry', () => {
  for (const [what, pattern] of Object.entries(FORBIDDEN))
    expect(reached('src/main.tsx', pattern), what).not.toHaveLength(0);
}, 120_000);

it('defers nothing either, so what is walked above is all that can load', () => {
  for (const file of graph('src/school/main.tsx').keys())
    if (/^src\/.*\.tsx?$/.test(file))
      expect(fs.readFileSync(path.join(root, file), 'utf8'), file).not.toMatch(
        /\bimport\(\s*['"`]|new (?:Shared)?Worker\(/
      );
});

it('is a page of its own, which the game’s page does not mention', () => {
  const page = fs.readFileSync(path.join(root, 'school/index.html'), 'utf8');
  expect(page.match(/src="([^"]+)"/g)).toEqual(['src="/src/school/main.tsx"']);
  expect(graph('src/main.tsx').has('src/school/main.tsx')).toBe(false);
});
