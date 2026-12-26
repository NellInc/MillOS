import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { withStableSchoolLinks } from './lib/school-page-guards.mjs';

const read = (file) => readFileSync(file, 'utf8');
const json = (file) => JSON.parse(read(file));
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');

function entries(root) {
  const files = new Map();
  for (const name of readdirSync(root, { recursive: true }).sort()) {
    const file = `${root}/${name}`;
    const stat = lstatSync(file);
    if (stat.isDirectory()) continue;
    assert(stat.isFile(), `Unexpected assembly entry: ${file}`);
    files.set(name, hash(readFileSync(file)));
  }
  return files;
}

const [mode, sha, runId] = process.argv.slice(2);
assert.match(sha, /^[0-9a-f]{40}$/);
assert.match(runId, /^[1-9]\d*$/);
const { currentVersion: version } = json('release-matrix.json');
const packageVersion = json('package.json').version;
assert.equal(version, 'v' + packageVersion.split('.').slice(0, 2).join('.'));
const buildId = `${version}-${sha.slice(0, 12)}`;
assert.deepEqual(json('dist/build-info.json'), { buildId, cacheVersion: buildId });
const files = entries('dist');
const digest = hash(JSON.stringify([...files]));
const receipt = { sha, runId, packageVersion, version, digest };

if (mode === 'digest') {
  console.log(digest);
} else if (mode === 'accept') {
  assert.equal(digest, process.env.MILLOS_CI_DIST_SHA256);
  writeFileSync('accepted.json', JSON.stringify(receipt) + '\n');
  console.log(receipt);
} else {
  assert(['verify', 'staged'].includes(mode));
  assert.deepEqual(json('accepted.json'), receipt);
  console.log(receipt);
  if (mode === 'staged') verifyStaging();
}

function verifyStaging() {
  // Mirrors build-pages-staging. Only these rewrites are allowed under the
  // current version. validate:releases independently checks root SEO and archives.
  for (const name of files.keys()) {
    if (/^v\d+\.\d+(?:\/|$)|(?:^|\/)\.DS_Store$/.test(name)) files.delete(name);
  }
  const canonical = `<link rel="canonical" href="https://www.millos.net/${version}/" />`;
  files.set(
    'index.html',
    hash(read('dist/index.html').replace(/<link\b[^>]*\brel=(["'])canonical\1[^>]*>/i, canonical))
  );
  for (const file of [
    'landing/teachers.html',
    'landing/teachers.pt-BR.html',
    'landing/index.html',
  ]) {
    let html = withStableSchoolLinks(read(`dist/${file}`));
    if (file === 'landing/index.html') {
      html = html.replaceAll(
        /https:\/\/www\.millos\.net\/v\d+\.\d+\/landing\/media\//g,
        `https://www.millos.net/${version}/landing/media/`
      );
    }
    files.set(file, hash(html));
  }
  for (const file of ['robots.txt', 'sitemap.xml']) {
    files.set(file, hash(readFileSync(`staging/${file}`)));
  }
  const staged = entries(`staging/${version}`);
  for (const [name, expected] of files) assert.equal(staged.get(name), expected, name);
  assert.equal(staged.size, files.size, 'Unexpected file in staged release');
  console.log(`Verified ${files.size} staged files for ${version}`);
}
