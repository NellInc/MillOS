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
import { compareReturn, thinReading } from './lib/returning-player.mjs';

const script = fileURLToPath(import.meta.url);
const call = 'if (!isBenchmarkRuntime() && !journey) installPhysicalSession();';

export function omitRestore(source) {
  assert.equal(source.split(call).length, 2, 'Expected exactly one physical session install');
  return source.replace(call, '');
}

export function verifyControl(normal, disabled) {
  for (const { report } of [normal, disabled]) {
    assert.equal(report.cleanupComplete, true);
    assert.equal(report.crashed, false);
    assert.deepEqual(report.pageErrors, []);
    for (const step of report.steps) {
      assert.deepEqual(thinReading(step.before), []);
      assert.ok(step.before.campaign.elapsedMinutes >= 60);
      assert.deepEqual(step.problems, compareReturn(step.before, step.after, step));
    }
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
  // Require the loss of at least half an hour of play and actual production.
  assert.ok(before.campaign.elapsedMinutes - after.campaign.elapsedMinutes >= 30);
  assert.ok(after.stock.totalFlourProduced < before.stock.totalFlourProduced);
  assert.ok(problems.some((problem) => problem.includes('clock went back')));
  assert.ok(problems.some((problem) => problem.includes('totalFlourProduced fell')));
  assert.equal(report.error, 'online: ' + problems.join('; '));
}

async function buildGame(dist, disabled) {
  const { build } = await import('vite');
  await mkdir(dist);
  let changed = 0;
  await build({
    build: { outDir: dist, emptyOutDir: false },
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
}

async function runNode(args) {
  const child = spawn(process.execPath, args, { stdio: 'inherit' });
  const [code, signal] = await once(child, 'close');
  assert.equal(signal, null);
  return code;
}

async function visit(temp, results, mode) {
  const dist = path.join(temp, mode);
  const out = path.join(results, mode);
  // Vite exceeds the hosted Mac's default 2 GB heap. Release the whole module
  // graph before launching Chromium, and start the second build from scratch.
  console.log('Building restore control:', mode);
  assert.equal(await runNode(['--max-old-space-size=4096', script, '--build', temp, mode]), 0);
  const code = await runNode([
    'scripts/validate-returning-player.mjs',
    '--dist=' + dist,
    '--out=' + out,
  ]);
  return { code, report: JSON.parse(await readFile(path.join(out, 'result.json'), 'utf8')) };
}

if (process.argv[1] === script && process.argv[2] === '--build') {
  const [temp, mode] = process.argv.slice(3);
  assert.equal(path.dirname(temp), path.resolve(tmpdir()));
  assert.match(path.basename(temp), /^millos-restore-control-\w+$/);
  assert.ok(mode === 'normal' || mode === 'disabled');
  await buildGame(path.join(temp, mode), mode === 'disabled');
} else if (process.argv[1] === script) {
  const lock = await acquireCaptureLock('returning-player-control');
  try {
    const results = 'test-results/restore-control';
    await mkdir(results, { recursive: true });
    const out = await mkdtemp(path.join(results, 'pair-'));
    const temp = await mkdtemp(path.join(tmpdir(), 'millos-restore-control-'));
    try {
      const normal = await visit(temp, out, 'normal');
      const disabled = await visit(temp, out, 'disabled');
      verifyControl(normal, disabled);
      console.log('Normal reloads passed. The disabled build lost progress as expected.');
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
  } finally {
    await lock.release();
  }
}
