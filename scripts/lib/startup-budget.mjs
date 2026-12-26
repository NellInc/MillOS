// Follow only static edges from each requested root. A dynamic descendant
// (e.g. an operator opening SCADA) has its own trigger and is not implied.
export function startupFiles(manifest, preloads, failures) {
  const keys = new Map(Object.entries(manifest).map(([key, record]) => [record.file, key]));
  const seen = new Set();
  const files = new Set();
  function visit(key) {
    if (seen.has(key)) return;
    seen.add(key);
    if (!Object.hasOwn(manifest, key)) {
      failures.push(`Manifest import is missing: ${key}`);
      return;
    }
    const record = manifest[key];
    if (record.file?.endsWith('.js')) files.add(record.file);
    for (const dependency of record.imports ?? []) visit(dependency);
  }
  visit('index.html');
  const entry = [...files].sort();
  if (!preloads?.['./MillScene'] || !preloads['./FactoryExterior']) {
    failures.push('Missing startup preload metadata. Rebuild with the startup-chunks plugin.');
  }
  for (const [source, file] of Object.entries(preloads ?? {})) {
    if (!keys.has(file) || !file.endsWith('.js')) {
      failures.push(`Startup chunk missing from manifest: ${source} (${file})`);
    } else {
      visit(keys.get(file));
    }
  }
  return { entry, startup: [...files].sort() };
}
