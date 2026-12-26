import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';

test('Pages promotes only the accepted run and exact current tree with known staging edits', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'millos-promotion-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const write = (name, text) => writeFileSync(join(cwd, name), text);
  const sha = 'a'.repeat(40);
  const run = (mode, runId = '42', expected = '', revision = sha) =>
    execFileSync(
      process.execPath,
      [resolve('scripts/release-assembly.mjs'), mode, revision, runId],
      {
        cwd,
        encoding: 'utf8',
        stdio: 'pipe',
        env: { MILLOS_CI_DIST_SHA256: expected },
      }
    ).trim();
  write('package.json', '{"version":"0.40.0"}');
  write('release-matrix.json', '{"currentVersion":"v0.40"}');
  for (const root of ['dist', 'staging/v0.40']) {
    mkdirSync(join(cwd, root, 'landing'), { recursive: true });
    write(
      root + '/build-info.json',
      '{"buildId":"v0.40-aaaaaaaaaaaa","cacheVersion":"v0.40-aaaaaaaaaaaa"}'
    );
    write(root + '/sw.js', 'worker');
    write(
      root + '/index.html',
      root === 'dist'
        ? '<link rel="canonical" href="/" />'
        : '<link rel="canonical" href="https://www.millos.net/v0.40/" />'
    );
    for (const name of ['index', 'teachers', 'teachers.pt-BR']) {
      write(
        root + '/landing/' + name + '.html',
        root === 'dist' ? 'href="../school/"' : 'href="/school/"'
      );
    }
    for (const name of ['robots.txt', 'sitemap.xml']) {
      write(root + '/' + name, root === 'dist' ? 'original' : 'generated');
      if (root !== 'dist') write('staging/' + name, 'generated');
    }
  }
  assert.throws(() => run('accept', '42', 'wrong'));
  run('accept', '42', run('digest'));
  run('verify');
  assert.throws(() => run('verify', '43'));
  assert.throws(() => run('verify', '42', '', sha.slice(0, 39) + 'b'));
  write('package.json', '{"version":"0.40.1"}');
  assert.throws(() => run('verify'));
  write('package.json', '{"version":"0.40.0"}');
  run('staged');
  for (const name of ['sw.js', 'landing/index.html', 'unexpected.js']) {
    const file = 'staging/v0.40/' + name;
    write(file, 'changed');
    assert.throws(() => run('staged'), /AssertionError/);
    if (name === 'unexpected.js') rmSync(join(cwd, file));
    else write(file, name === 'sw.js' ? 'worker' : 'href="/school/"');
  }
  write('dist/sw.js', 'changed');
  assert.throws(() => run('verify'));
});
