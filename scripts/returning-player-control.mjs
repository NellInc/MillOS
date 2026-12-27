// D-166. Two production builds and two fresh browser contexts on the same machine.
// The mutation exists only in Vite's input to the second build, never on disk in src/.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { acquireCaptureLock } from './lib/capture-lock.mjs';
import { thinReading } from './lib/returning-player.mjs';

const call = 'if (!isBenchmarkRuntime() && !journey) installPhysicalSession();';

export function omitRestore(source) {
  assert.equal(source.split(call).length, 2, 'Expected exactly one physical session install');
  return source.replace(call, '');
}

export function verifyControl(normal, disabled) {
  for (const { report } of [normal, disabled]) {
    assert.equal(report.crashed, false);
    assert.deepEqual(report.pageErrors, []);
  }
  assert.equal(normal.code, 0);
  assert.equal(normal.report.passed, true);
  assert.deepEqual(
    normal.report.steps.map((step) => step.label),
    ['online', 'offline']
  );
  for (const step of normal.report.steps) assert.deepEqual(step.problems, []);

  const { code, report } = disabled;
  assert.equal(code, 1);
  assert.equal(report.passed, false);
  assert.equal(report.phase, 'online: reload');
  assert.equal(report.steps.length, 1);
  const [{ label, before, after, problems }] = report.steps;
  assert.equal(label, 'online');
  assert.deepEqual(thinReading(before), []);
  assert.ok(before.campaign.elapsedMinutes >= 60);
  assert.ok(after.campaign.elapsedMinutes < before.campaign.elapsedMinutes);
  assert.ok(problems.some((problem) => problem.includes('clock went back')));
  assert.equal(report.error, 'online: ' + problems.join('; '));
}

async function visit(build, dist, out, disabled) {
  let changed = 0;
  await build({
    build: { outDir: dist },
    plugins: disabled
      ? [
          {
            name: 'omit-physical-session-for-control',
            enforce: 'pre',
            transform(source, id) {
              if (id !== path.resolve('src/main.tsx')) return;
              changed++;
              return { code: omitRestore(source), map: null };
            },
          },
        ]
      : [],
  });
  assert.equal(changed, disabled ? 1 : 0);
  const child = spawn(
    process.execPath,
    ['scripts/validate-returning-player.mjs', '--dist=' + dist, '--out=' + out],
    { stdio: 'inherit' }
  );
  const [code, signal] = await once(child, 'close');
  assert.equal(signal, null);
  return { code, report: JSON.parse(await readFile(path.join(out, 'result.json'), 'utf8')) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { build } = await import('vite');
  const lock = await acquireCaptureLock('returning-player-control');
  try {
    const results = 'test-results/restore-control';
    await mkdir(results, { recursive: true });
    const out = await mkdtemp(path.join(results, 'pair-'));
    const temp = await mkdtemp(path.join(tmpdir(), 'millos-restore-control-'));
    try {
      const normal = await visit(build, path.join(temp, 'normal'), path.join(out, 'normal'), false);
      const disabled = await visit(
        build,
        path.join(temp, 'disabled'),
        path.join(out, 'disabled'),
        true
      );
      verifyControl(normal, disabled);
      console.log('Normal reloads passed. The disabled build lost progress as expected.');
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
  } finally {
    await lock.release();
  }
}
