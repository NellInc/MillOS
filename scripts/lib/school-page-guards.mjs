import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

/** Mill School's page: `school/index.html`, the second input in vite.config.ts. */
export const SCHOOL_ENTRY = 'school/index.html';
const TEACHERS_GUIDES = ['teachers.html', 'teachers.pt-BR.html'];
// A lesson should open on a school laptop. The page was estimated at about 140 KB
// when it was written; this allows growth, not the mill.
const MAX_SCHOOL_GZIP_BYTES = 400 * 1024;
// The game's own bundle and anything that draws, simulates in 3D, speaks or thinks.
const MILL_CHUNK_PATTERN =
  /(?:^|\/)(?:main|three|.*(?:rapier|postprocessing|web[._-]?llm|webgpu|phonon|scada))[^/]*\.js$/i;

/** Links between the front page, the guides and the School: relative in the source tree. */
const SCHOOL_LINK = /(\bhref=")\.\.\/school\//g;

/** Every file the page loads before anyone touches it, by the build's own manifest. */
function schoolGraph(manifest) {
  const files = new Set();
  const seen = new Set();
  const pending = [SCHOOL_ENTRY];
  while (pending.length > 0) {
    const key = pending.pop();
    if (seen.has(key) || !Object.hasOwn(manifest, key)) continue;
    seen.add(key);
    const record = manifest[key];
    for (const file of [record.file, ...(record.css ?? [])]) files.add(file);
    pending.push(...(record.imports ?? []), ...(record.dynamicImports ?? []));
  }
  return [...files];
}

/** Fonts and pictures a built stylesheet names that the build does not hold. */
function missingStyleFiles(distDirectory, stylesheet) {
  const css = fs.readFileSync(path.join(distDirectory, stylesheet), 'utf8');
  // An absolute address starts with the release's own base, so go by the file's name.
  const inBuild = (target) =>
    target.startsWith('/')
      ? path.join('assets', path.basename(target))
      : path.join(path.dirname(stylesheet), target);
  return [...css.matchAll(/url\(\s*["']?([^"')]+)/g)]
    .map(([, target]) => target)
    .filter((target) => !/^(?:data:|https?:|#)/.test(target))
    .filter((target) => !fs.existsSync(path.join(distDirectory, inBuild(target))));
}

/** What is wrong with the School in a finished build. Empty when it is fit to ship. */
export function validateSchoolBuild(distDirectory) {
  const page = path.join(distDirectory, SCHOOL_ENTRY);
  if (!fs.existsSync(page)) return [`Mill School is missing from the build: ${SCHOOL_ENTRY}`];
  const failures = [];
  for (const guide of TEACHERS_GUIDES) {
    if (!fs.existsSync(path.join(distDirectory, 'landing', guide)))
      failures.push(`Mill School has no teachers' guide: landing/${guide}`);
  }
  const frontPage = path.join(distDirectory, 'landing', 'index.html');
  if (!fs.existsSync(frontPage) || fs.readFileSync(frontPage, 'utf8').search(SCHOOL_LINK) < 0)
    failures.push('The front page has no link to ../school/');
  const manifestPath = path.join(distDirectory, '.vite', 'manifest.json');
  const manifest = fs.existsSync(manifestPath)
    ? JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    : {};
  if (!manifest[SCHOOL_ENTRY]?.isEntry) {
    failures.push(`The build manifest has no entry for ${SCHOOL_ENTRY}`);
    return failures;
  }
  const html = fs.readFileSync(page, 'utf8');
  if (!html.includes(`/${manifest[SCHOOL_ENTRY].file}`))
    failures.push(`${SCHOOL_ENTRY} does not load ${manifest[SCHOOL_ENTRY].file}`);
  let bytes = 0;
  for (const file of schoolGraph(manifest)) {
    if (MILL_CHUNK_PATTERN.test(file))
      failures.push(`Mill School downloads part of the mill: ${file}`);
    const absolute = path.join(distDirectory, file);
    if (!fs.existsSync(absolute)) failures.push(`Mill School loads a missing file: ${file}`);
    else if (file.endsWith('.js')) bytes += gzipSync(fs.readFileSync(absolute)).byteLength;
    else if (file.endsWith('.css'))
      for (const target of missingStyleFiles(distDirectory, file))
        failures.push(`${file} names a file that is not in the build: ${target}`);
  }
  if (bytes > MAX_SCHOOL_GZIP_BYTES)
    failures.push(
      `Mill School loads ${Math.round(bytes / 1024)} KB of script, above ${MAX_SCHOOL_GZIP_BYTES / 1024} KB.`
    );
  return failures;
}

/** Points a staged landing page at the School's address, which no release changes. */
export const withStableSchoolLinks = (html) => html.replace(SCHOOL_LINK, '$1/school/');

/**
 * Serve the School at /school/ as well as inside its release. It is the page
 * itself, not a redirect, so `?case=` and `?lang=` arrive with it; its files
 * are named by absolute path and come from the current release.
 */
export function stageSchool(outputDirectory, currentVersion) {
  const release = path.join(outputDirectory, currentVersion);
  const page = fs.readFileSync(path.join(release, SCHOOL_ENTRY), 'utf8');
  if (!page.includes(`/${currentVersion}/assets/`))
    throw new Error(`Mill School is not built for ${currentVersion}.`);
  fs.mkdirSync(path.join(outputDirectory, 'school'), { recursive: true });
  fs.writeFileSync(path.join(outputDirectory, SCHOOL_ENTRY), page);
  for (const guide of TEACHERS_GUIDES) {
    const file = path.join(release, 'landing', guide);
    fs.writeFileSync(file, withStableSchoolLinks(fs.readFileSync(file, 'utf8')));
  }
}
