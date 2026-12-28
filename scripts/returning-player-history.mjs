// Run locally with "node scripts/returning-player-history.mjs" and an authenticated gh.
// History preserves the D-166 evidence. Releases check the exact push separately.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareReturn, thinReading } from './lib/returning-player.mjs';

const TARGET = 20;
const EVENTS = ['push', 'workflow_dispatch'];
const JOB = 'Returning player';
const ADVISORY = 'Returning player (reports only)';
const VERIFY = 'Verify the game used for both reloads';
const QUALIFY = 'Verify the accepted main assembly for qualification';
const PLAY = 'Play, reload and compare, then reload offline';
const UPLOAD = 'Upload evidence';

function verdict(run, jobs, hasReport) {
  if (run.status !== 'completed') return 'Pending';
  const checks = jobs.filter((job) => [JOB, ADVISORY].includes(job.name) && job.run_id === run.id);
  // An upstream failure can skip this job before any step starts. A later
  // execution can supply the one reading for this run. Never discard an
  // attempt that began and then failed, even if a retry passed.
  const started = checks.filter(
    (job) => job.steps?.length || !['cancelled', 'skipped'].includes(job.conclusion)
  );
  if (!started.length) return checks.length ? 'Never started' : 'No check';
  const qualification = run.event === 'workflow_dispatch';
  if (qualification && run.conclusion !== 'success') return 'Interrupted or failed';
  for (const job of started) {
    if (job.status !== 'completed' || job.conclusion !== 'success') return 'Interrupted or failed';
    if (!job.labels?.includes('macos-26')) return 'Different runner';
    const required = [PLAY, UPLOAD];
    if (qualification) required.push(QUALIFY);
    else if (job.name === JOB) required.push(VERIFY);
    for (const name of required) {
      if (!job.steps?.some((step) => step.name === name && step.conclusion === 'success'))
        return 'Incomplete evidence';
    }
  }
  // A partial rerun can inherit a completed job, with a different job ID and
  // attempt but the very same start time. Check the original upload once.
  if (hasReport) {
    const seen = new Set();
    for (const job of started.sort((a, b) => a.run_attempt - b.run_attempt)) {
      if (!job.started_at || job.head_sha !== run.head_sha) return 'Incomplete evidence';
      if (seen.has(job.started_at)) continue;
      // An unnumbered legacy upload cannot prove two distinct executions.
      if (run.run_number < 430 && seen.size) return 'Unverified report';
      if (!hasReport(run, job)) return 'Unverified report';
      seen.add(job.started_at);
    }
  }
  return 'Passed';
}

export function returningHistory(runs, jobsFor, hasReport) {
  // Both events belong to ci.yml. Its run number orders even simultaneous
  // dispatches, and its run ID survives retries. A SHA may have many fresh Macs.
  const eligible = runs
    .filter((run) => EVENTS.includes(run.event) && run.head_branch === 'main')
    .sort((a, b) => b.run_number - a.run_number);
  const distinct = new Map();
  for (const run of eligible) {
    if (distinct.has(run.id)) continue;
    const status = verdict(run, jobsFor(run.id), hasReport);
    distinct.set(run.id, {
      id: run.id,
      number: run.run_number,
      event: run.event,
      sha: run.head_sha,
      status,
    });
    if (distinct.size === TARGET) break;
  }
  const rows = [...distinct.values()];
  const firstMiss = rows.findIndex((row) => row.status !== 'Passed');
  return { rows, streak: firstMiss < 0 ? rows.length : firstMiss };
}

export function allAttempts(api, id) {
  const jobs = [];
  for (let page = 1; ; page++) {
    const result = api(`runs/${id}/jobs?filter=all&per_page=100&page=${page}`);
    jobs.push(...result.jobs);
    if (
      jobs.length === result.total_count &&
      new Set(jobs.map((job) => job.id)).size === jobs.length
    )
      return jobs;
    if (!result.jobs.length || jobs.length >= result.total_count)
      throw new Error(`Incomplete attempt history for ${id}`);
  }
}

// Re-evaluate the actual readings. An upload can consist of screenshots alone,
// and an old success flag says nothing about a missing offline comparison.
export function completeReport(report, number) {
  try {
    return (
      report.passed === true &&
      report.phase === 'passed' &&
      !report.error &&
      report.crashed === false &&
      Array.isArray(report.pageErrors) &&
      !report.pageErrors.length &&
      // #431 introduced the explicit post-cleanup checkpoint.
      (report.cleanupComplete === true || (number < 431 && report.cleanupComplete === undefined)) &&
      report.steps.length === 2 &&
      report.steps.every(
        (step, i) =>
          step.label === ['online', 'offline'][i] &&
          !thinReading(step.before).length &&
          step.before.campaign.elapsedMinutes >= 60 &&
          Array.isArray(step.problems) &&
          !step.problems.length &&
          !compareReturn(step.before, step.after, step).length
      )
    );
  } catch {
    return false;
  }
}

function readArchive(api, run, name, file) {
  const { artifacts } = api(`runs/${run.id}/artifacts?name=${name}`);
  const [artifact] = artifacts;
  if (
    artifacts.length !== 1 ||
    artifact.name !== name ||
    artifact.expired ||
    artifact.workflow_run?.id !== run.id ||
    artifact.workflow_run.head_sha !== run.head_sha ||
    artifact.size_in_bytes > 16 * 1024 * 1024
  )
    return null;
  const zip = api(`artifacts/${artifact.id}/zip`, true);
  if ('sha256:' + createHash('sha256').update(zip).digest('hex') !== artifact.digest)
    throw new Error(`Archive digest mismatch for ${run.id}`);
  const dir = mkdtempSync(join(tmpdir(), 'millos-history-'));
  try {
    const path = join(dir, 'report.zip');
    writeFileSync(path, zip);
    // Read a single fixed member to stdout. Never unpack or execute archive contents.
    const data = execFileSync('unzip', ['-p', path, file], {
      encoding: 'utf8',
      maxBuffer: 8 * 1024 * 1024,
    });
    return { id: artifact.id, digest: artifact.digest, data: JSON.parse(data) };
  } catch (error) {
    // A screenshot-only or malformed upload should fail this reading alone.
    if (!(error instanceof SyntaxError) && error.status !== 11) throw error;
    console.warn(`Missing or malformed ${file} in artifact ${artifact.id}`);
    return null;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// Original screenshots expire after 7 or 30 days. Retain the small readings
// through the full window, bound to the originating run, revision and job.
function previousReports(api) {
  const runs = api(
    'workflows/returning-player-history.yml/runs?branch=main&event=workflow_run&status=success&per_page=5'
  );
  for (const run of runs.workflow_runs) {
    const saved = readArchive(
      api,
      run,
      `save-history-${run.id}-${run.run_attempt}`,
      'save-history.json'
    );
    if (saved) return saved.data;
  }
  return { reports: {}, interruptions: [] };
}

const repo = process.env.GITHUB_REPOSITORY || 'NellInc/MillOS';
function githubApi(path, binary = false) {
  const data = execFileSync('gh', ['api', `repos/${repo}/actions/${path}`], {
    maxBuffer: 16 * 1024 * 1024,
  });
  return binary ? data : JSON.parse(data.toString());
}

// Pages supplies the originating run. A tag must match the latest main push
// for its commit. Neither an advisory job nor an independent dispatch can ship.
export function requireRelease(sha, runId, api = githubApi) {
  assert.match(sha, /^[0-9a-f]{40}$/);
  if (runId !== undefined) assert.match(runId, /^[1-9]\d*$/);
  const run = runId
    ? api(`runs/${runId}`)
    : api(`workflows/ci.yml/runs?branch=main&event=push&head_sha=${sha}&per_page=1`)
        .workflow_runs[0];
  assert.ok(
    run?.path === '.github/workflows/ci.yml' &&
      (!runId || String(run.id) === runId) &&
      run.event === 'push' &&
      run.head_branch === 'main' &&
      run.head_repository?.full_name === repo &&
      run.head_sha === sha &&
      run.status === 'completed' &&
      run.conclusion === 'success',
    'A successful main CI push is required for this revision'
  );
  const jobs = allAttempts(api, run.id).filter((job) => job.name === JOB);
  assert.ok(
    jobs.some(
      (job) =>
        job.run_id === run.id && job.run_attempt === run.run_attempt && job.conclusion === 'success'
    ),
    'Missing required returning-player job on the release attempt'
  );
  const result = verdict(run, jobs, (_, job) => {
    const receipt = readArchive(api, run, `returning-player-${job.run_attempt}`, 'result.json');
    return completeReport(receipt?.data, run.run_number);
  });
  assert.equal(result, 'Passed', `Returning player on main #${run.run_number}: ${result}`);
  console.log(`Returning player passed both reloads on main #${run.run_number} (${sha})`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const api = githubApi;
  const runs = EVENTS.flatMap(
    (event) =>
      api(`workflows/ci.yml/runs?branch=main&event=${event}&per_page=${TARGET}`).workflow_runs
  );
  const previous = previousReports(api);
  const reports = {};
  const { rows, streak } = returningHistory(
    runs,
    (id) => allAttempts(api, id),
    (run, job) => {
      const key = [run.id, run.head_sha, job.started_at, job.id].join('/');
      // The first two main reports predate attempt-specific artifact names.
      const name =
        run.run_number < 430 ? 'returning-player' : `returning-player-${job.run_attempt}`;
      const receipt = previous.reports[key] ?? readArchive(api, run, name, 'result.json');
      if (!receipt || !completeReport(receipt.data, run.run_number)) return false;
      reports[key] = receipt;
      return true;
    }
  );
  const interruptions = new Set(previous.interruptions);
  for (const row of rows) {
    if (row.status === 'Interrupted or failed') interruptions.add(row.id);
    // Keep the original receipt through a pending partial rerun. It cannot
    // contribute to the streak until that exact job has been checked again.
    if (row.status === 'Pending') {
      for (const [key, receipt] of Object.entries(previous.reports)) {
        if (key.startsWith(row.id + '/')) reports[key] = receipt;
      }
    }
  }
  if (process.argv.includes('--record'))
    writeFileSync(
      'save-history.json',
      JSON.stringify({ rows, streak, reports, interruptions: [...interruptions] })
    );
  console.log(`## Returning player · ${streak}/${TARGET} consecutive main runs\n`);
  console.log('Pages and tagged releases require a passing save check on their own main push.\n');
  console.log('| Main run | Trigger | Save check |\n|---|---|---|');
  for (const row of rows) {
    console.log(
      `| [#${row.number}](https://github.com/${repo}/actions/runs/${row.id}) | ${row.event} | ${row.status} |`
    );
  }
  if (interruptions.size) console.log('\nEarlier interrupted or failed main checks to review\n');
  for (const id of interruptions)
    console.log(`- [Run ${id}](https://github.com/${repo}/actions/runs/${id})`);
}
