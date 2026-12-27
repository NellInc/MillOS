// Run locally with "node scripts/returning-player-history.mjs" and an authenticated gh.
// This is evidence for D-166. A streak alone cannot authorize a release gate.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TARGET = 20;
const JOB = 'Returning player (reports only)';
const PLAY = 'Play, reload and compare, then reload offline';
const UPLOAD = 'Upload evidence';

function verdict(run, jobs) {
  if (run.status !== 'completed') return 'Pending';
  const checks = jobs.filter((job) => job.name === JOB && job.run_id === run.id);
  // An upstream failure can skip this job before any step starts. A later
  // execution can supply the one reading for this run. Never discard an
  // attempt that began and then failed, even if a retry passed.
  const started = checks.filter(
    (job) => job.steps?.length || !['cancelled', 'skipped'].includes(job.conclusion)
  );
  if (!started.length) return checks.length ? 'Never started' : 'No check';
  for (const job of started) {
    if (job.status !== 'completed' || job.conclusion !== 'success') return 'Interrupted or failed';
    if (!job.labels?.includes('macos-26')) return 'Different runner';
    for (const name of [PLAY, UPLOAD]) {
      if (!job.steps?.some((step) => step.name === name && step.conclusion === 'success'))
        return 'Incomplete evidence';
    }
  }
  return 'Passed';
}

export function returningHistory(runs, jobsFor) {
  const pushes = runs
    .filter((run) => run.event === 'push' && run.head_branch === 'main')
    .sort((a, b) => b.run_number - a.run_number);
  const distinct = new Map();
  for (const run of pushes) {
    if (distinct.has(run.id)) continue;
    const status = verdict(run, jobsFor(run.id));
    distinct.set(run.id, { id: run.id, number: run.run_number, status });
    if (distinct.size === TARGET) break;
  }
  const rows = [...distinct.values()];
  const firstMiss = rows.findIndex((row) => row.status !== 'Passed');
  return { rows, streak: firstMiss < 0 ? rows.length : firstMiss };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const repo = process.env.GITHUB_REPOSITORY || 'NellInc/MillOS';
  const api = (path) =>
    JSON.parse(
      execFileSync('gh', ['api', `repos/${repo}/actions/${path}`], {
        encoding: 'utf8',
        maxBuffer: 16 * 1024 * 1024,
      })
    );
  const runs = api(`workflows/ci.yml/runs?branch=main&event=push&per_page=${TARGET}`);
  const { rows, streak } = returningHistory(runs.workflow_runs, (id) => {
    const { jobs, total_count } = api(`runs/${id}/jobs?filter=all&per_page=100`);
    if (jobs.length !== total_count) throw new Error(`Incomplete attempt history for ${id}`);
    return jobs;
  });
  console.log(`## Returning player · ${streak}/${TARGET} consecutive main runs\n`);
  console.log(
    'Advisory only. Review all earlier failures and the restore-disabled control before promotion (D-166).\n'
  );
  console.log('| Main push | Save check |\n|---|---|');
  for (const row of rows) {
    console.log(
      `| [#${row.number}](https://github.com/${repo}/actions/runs/${row.id}) | ${row.status} |`
    );
  }
}
