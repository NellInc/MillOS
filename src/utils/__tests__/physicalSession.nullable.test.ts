import { beforeAll, expect, it } from 'vitest';
import * as ts from 'typescript';
import { NULLABLE_PHYSICAL_FIELDS, SAVED_RECORD_LISTS } from '../physicalSession';

// The type of the captured record is the authority for both tables here, read
// from the real source rather than a copy.
// Logistics has its own validator; version and participants are not field-checked.
const CHECKED_DOMAINS = new Set([
  'production',
  'material',
  'operations',
  'game',
  'maintenance',
  'trucks',
  'quality',
  'safety',
  'achievements',
  'tick',
  'clock',
]);
let checker: ts.TypeChecker;
const domains = new Map<string, ts.Symbol[]>();
beforeAll(() => {
  const root = process.cwd();
  const configPath = ts.findConfigFile(root, ts.sys.fileExists, 'tsconfig.json')!;
  const config = ts.parseJsonConfigFileContent(
    ts.readConfigFile(configPath, ts.sys.readFile).config,
    ts.sys,
    root
  );
  const file = `${root}/src/utils/physicalSession.ts`;
  const program = ts.createProgram([file], {
    ...config.options,
    noEmit: true,
    skipLibCheck: true,
  });
  checker = program.getTypeChecker();
  ts.forEachChild(program.getSourceFile(file)!, (node) => {
    if (!ts.isFunctionDeclaration(node) || node.name?.text !== 'capturePhysicalSession') return;
    const captured = checker.getReturnTypeOfSignature(checker.getSignatureFromDeclaration(node)!);
    for (const domain of checker.getPropertiesOfType(captured))
      if (CHECKED_DOMAINS.has(domain.name))
        domains.set(domain.name, checker.getPropertiesOfType(checker.getTypeOfSymbol(domain)));
  });
  expect([...domains.keys()].sort()).toEqual([...CHECKED_DOMAINS].sort());
}, 120_000);

const parts = (type: ts.Type) => (type.isUnion() ? type.types : [type]);
const admits = (type: ts.Type, flags: ts.TypeFlags) =>
  parts(type).some((part) => part.flags & flags);
const isOptional = (field: ts.Symbol) =>
  Boolean(field.flags & ts.SymbolFlags.Optional) ||
  admits(checker.getTypeOfSymbol(field), ts.TypeFlags.Undefined);

// The decode's field check needs to know which saved fields may legitimately be
// null. Working if every top-level field whose type admits null (or is optional,
// which a fresh page would omit) is listed, and nothing else is.
it('lists exactly the saved fields whose type admits null', () => {
  const derived: Record<string, string[]> = {};
  const optional: string[] = [];
  for (const [domain, fields] of domains)
    for (const field of fields) {
      // data() drops undefined values, so `?` and `| undefined` both vanish from defaults.
      if (isOptional(field)) optional.push(`${domain}.${field.name}`);
      if (admits(checker.getTypeOfSymbol(field), ts.TypeFlags.Null))
        (derived[domain] ??= []).push(field.name);
    }
  // An optional field is absent from a fresh page's defaults, so a record
  // carrying it would be rejected as unknown; none may exist.
  expect(optional).toEqual([]);
  const listed = Object.fromEntries(
    Object.entries(NULLABLE_PHYSICAL_FIELDS).map(([domain, fields]) => [domain, [...fields].sort()])
  );
  expect(
    Object.fromEntries(Object.entries(derived).map(([domain, fields]) => [domain, fields.sort()]))
  ).toEqual(listed);
});

/** Lists the decode does not check, and why an entry that is no record is harmless there. */
const UNCHECKED_LISTS: Record<string, string> = {
  'game.celebrations.milestoneQueue':
    'read one entry at a time by HudResult, which passes over any it cannot show',
  'material.processGenealogy': 'saved empty',
  'production._indices.heatMapIndex': 'read one key at a time, where nothing reads as absent',
  'safety._incidentIndices.incidentHeatMapIndex': 'read one key at a time, the same way',
};

// An empty entry in one of these once passed the decode and then crashed the
// interface on every load. Working if a list of records added to a saved store
// fails here until it is in the table, by words its type says every record has.
it('names every saved list of records, by words each record must have', () => {
  const found: Record<string, ts.Type> = {};
  const visit = (path: string, type: ts.Type, depth: number) => {
    if (type.isUnion() || !(type.flags & ts.TypeFlags.Object)) return;
    const map = type.symbol?.name === 'Map';
    if (map || checker.isArrayType(type)) {
      const entry = checker.getTypeArguments(type as ts.TypeReference)[map ? 1 : 0];
      const record = parts(entry).some(
        (part) => part.flags & ts.TypeFlags.Object && !checker.isArrayType(part)
      );
      if (record) found[path] = entry;
    } else if (depth < 2)
      for (const field of checker.getPropertiesOfType(type))
        // One a save may lack is read by its own store, as is anything optional.
        if (!isOptional(field))
          visit(`${path}.${field.name}`, checker.getTypeOfSymbol(field), depth + 1);
  };
  for (const [domain, fields] of domains)
    for (const field of fields) visit(`${domain}.${field.name}`, checker.getTypeOfSymbol(field), 1);

  const listed = Object.fromEntries(
    Object.entries(SAVED_RECORD_LISTS).flatMap(([domain, lists]) =>
      Object.entries(lists).map(([path, words]) => [`${domain}.${path}`, words])
    )
  );
  expect(Object.keys(found).sort()).toEqual(
    [...Object.keys(listed), ...Object.keys(UNCHECKED_LISTS)].sort()
  );
  for (const [path, words] of Object.entries(listed)) {
    expect(admits(found[path], ts.TypeFlags.Null | ts.TypeFlags.Undefined), path).toBe(false);
    for (const word of words) {
      const field = checker.getPropertyOfType(found[path], word);
      expect(field && !isOptional(field), `${path} ${word}`).toBe(true);
      expect(
        parts(checker.getTypeOfSymbol(field!)).every(
          (part) => part.flags & ts.TypeFlags.StringLike
        ),
        `${path} ${word}`
      ).toBe(true);
    }
  }
});
