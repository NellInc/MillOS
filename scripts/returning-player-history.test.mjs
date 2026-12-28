// @vitest-environment node
import { describe, expect, test } from 'vitest';
import {
  allAttempts,
  completeReport,
  requireRelease,
  returningHistory,
} from './returning-player-history.mjs';

const push = (id) => ({
  id,
  run_number: id,
  head_branch: 'main',
  event: 'push',
  status: 'completed',
});
const pass = (id) => ({
  run_id: id,
  name: 'Returning player (reports only)',
  labels: ['macos-26'],
  status: 'completed',
  conclusion: 'success',
  steps: [
    { name: 'Play, reload and compare, then reload offline', conclusion: 'success' },
    { name: 'Upload evidence', conclusion: 'success' },
  ],
});

describe('release evidence', () => {
  const sha = 'a'.repeat(40);
  const run = {
    ...push(448),
    path: '.github/workflows/ci.yml',
    head_sha: sha,
    head_repository: { full_name: process.env.GITHUB_REPOSITORY || 'NellInc/MillOS' },
    run_attempt: 1,
    conclusion: 'success',
  };
  const job = {
    ...pass(run.id),
    id: 123,
    name: 'Returning player',
    head_sha: sha,
    run_attempt: 1,
    started_at: '2026-12-28T10:00:00Z',
    steps: [
      { name: 'Verify the game used for both reloads', conclusion: 'success' },
      ...pass(run.id).steps,
    ],
  };

  test('Pages and tags require the exact main push, even after a successful qualification', () => {
    for (const other of [
      { event: 'workflow_dispatch' },
      { head_branch: 'trial' },
      { head_sha: 'b'.repeat(40) },
      { head_repository: { full_name: 'other/MillOS' } },
      { path: '.github/workflows/release.yml' },
      { conclusion: 'failure' },
      { status: 'in_progress' },
    ]) {
      const candidate = { ...run, ...other };
      expect(() => requireRelease(sha, '448', () => candidate)).toThrow(/main CI push/);
      expect(() => requireRelease(sha, undefined, () => ({ workflow_runs: [candidate] }))).toThrow(
        /main CI push/
      );
    }
    expect(() => requireRelease(sha, '449', () => run)).toThrow(/main CI push/);
    expect(() => requireRelease(sha, undefined, () => ({ workflow_runs: [] }))).toThrow(
      /main CI push/
    );
  });

  test('a green workflow alone cannot release the game', () => {
    const check = (jobs) =>
      requireRelease(sha, '448', (path) => {
        if (path === 'runs/448') return run;
        if (path.startsWith('runs/448/jobs?')) return { jobs, total_count: jobs.length };
        if (path === 'runs/448/artifacts?name=returning-player-1') return { artifacts: [] };
        throw new Error('Unexpected request ' + path);
      });
    expect(returningHistory([run, push(433)], (id) => [id === 448 ? job : pass(id)]).streak).toBe(
      2
    );
    for (const jobs of [
      [],
      [pass(448)],
      [{ ...job, run_attempt: 2 }],
      [{ ...job, conclusion: 'skipped', steps: [] }],
      [{ ...job, conclusion: 'failure' }],
    ])
      expect(() => check(jobs)).toThrow(/Missing required/);
    expect(() => check([{ ...job, head_sha: 'other' }])).toThrow(/Incomplete evidence/);
    expect(() => check([{ ...job, steps: pass(448).steps }])).toThrow(/Incomplete evidence/);
    expect(() => check([{ ...job, labels: ['linux'] }])).toThrow(/Different runner/);
    expect(() => check([{ ...job, id: 122, conclusion: 'failure' }, job])).toThrow(/Interrupted/);
    expect(() => check([job])).toThrow(/Unverified report/);
  });
});

describe('returning player on main', () => {
  test('interleaves fresh main qualifications with pushes by run number, never by attempt or SHA', () => {
    const dispatch = (id) => ({
      ...push(id),
      event: 'workflow_dispatch',
      conclusion: 'success',
      head_sha: 'same',
    });
    const verified = (id) => ({
      ...pass(id),
      steps: [
        { name: 'Verify the accepted main assembly for qualification', conclusion: 'success' },
        ...pass(id).steps,
      ],
    });
    const runs = [
      push(1),
      push(3),
      dispatch(4),
      dispatch(2),
      dispatch(4),
      { ...dispatch(5), head_branch: 'trial' },
      { ...dispatch(6), event: 'workflow_run' },
    ];
    const jobs = (id) => [id % 2 ? pass(id) : verified(id)];
    const history = returningHistory(runs, jobs);
    expect(history.rows.map((row) => row.number)).toEqual([4, 3, 2, 1]);
    expect(history.streak).toBe(4);
    expect(returningHistory(runs, (id) => [pass(id)]).streak).toBe(0);
    expect(returningHistory(runs, (id) => (id === 3 ? [] : jobs(id))).streak).toBe(1);
    expect(returningHistory([{ ...dispatch(4), conclusion: 'cancelled' }], jobs).streak).toBe(0);
    expect(
      returningHistory([dispatch(4)], () => [
        { ...verified(4), conclusion: 'failure' },
        verified(4),
      ]).streak
    ).toBe(0);
  });

  test('a successful upload still needs readings from the matching job, counting inherited results once', () => {
    const run = { ...push(428), head_sha: 'build' };
    const first = { ...pass(428), started_at: 'time', run_attempt: 2, head_sha: 'build' };
    const jobs = () => [{ ...first, run_attempt: 3 }, first];
    expect(returningHistory([run], jobs, () => false).streak).toBe(0);
    const checked = [];
    const history = returningHistory([run], jobs, (_, job) => {
      checked.push(job.run_attempt);
      return true;
    });
    expect(history.streak).toBe(1);
    expect(checked).toEqual([2]);
    expect(
      returningHistory(
        [run],
        () => [first, { ...first, run_attempt: 3, started_at: 'later' }],
        () => true
      ).streak
    ).toBe(0);
    expect(
      returningHistory(
        [run],
        () => [{ ...first, head_sha: 'different' }],
        () => true
      ).streak
    ).toBe(0);
  });

  test('finds the failed attempt after the first page and rejects a truncated page', () => {
    const full = Array.from({ length: 100 }, (_, id) => ({ ...pass(2), id }));
    const last = { ...pass(2), id: 100, conclusion: 'failure' };
    const pages = (path) => ({ total_count: 101, jobs: path.endsWith('page=1') ? full : [last] });
    expect(returningHistory([push(2)], (id) => allAttempts(pages, id)).streak).toBe(0);
    expect(() => allAttempts(() => ({ total_count: 101, jobs: [] }), 2)).toThrow(/Incomplete/);
  });

  test('replays both comparisons and keeps the original pre-cleanup reports readable', () => {
    const reading = {
      campaign: {
        initialized: true,
        elapsedMinutes: 70,
        orders: [{ id: 'a', requiredKg: 1000, shippedKg: 500, status: 'active' }],
        activeOrderId: 'a',
      },
      stock: {
        totalFlourProduced: 800,
        initialInventoryKg: 1000,
        receivedKg: 0,
        wasteKg: 0,
        shippedKg: 500,
      },
      chronicle: { shift: 0, total: 27 },
    };
    const steps = ['online', 'offline'].map((label) => ({
      label,
      before: reading,
      after: structuredClone(reading),
      minutesAllowed: 2,
      problems: [],
    }));
    const old = { steps, passed: true, phase: 'passed', crashed: false, pageErrors: [] };
    const current = { ...old, cleanupComplete: true };
    expect(completeReport(old, 428)).toBe(true);
    expect(completeReport(old, 431)).toBe(false);
    expect(completeReport(current, 431)).toBe(true);
    for (const bad of [
      {},
      { ...current, steps: steps.slice(0, 1) },
      { ...current, pageErrors: ['error'] },
      { ...current, cleanupComplete: false },
    ])
      expect(completeReport(bad, 431)).toBe(false);
    steps[1].after.stock.totalFlourProduced = 0;
    expect(completeReport(current, 431)).toBe(false);
  });

  test('counts a push once, even when a later attempt inherits the same successful job', () => {
    const pushes = [
      push(1),
      push(1),
      { ...push(2), event: 'pull_request' },
      { ...push(3), head_branch: 'trial' },
    ];
    const { rows, streak } = returningHistory(pushes, (id) => [
      { ...pass(id), conclusion: 'cancelled', steps: [] },
      pass(id),
      pass(id),
    ]);
    expect(rows).toHaveLength(1);
    expect(streak).toBe(1);
  });

  test.each([
    ['missing job', []],
    ['skipped job', [{ ...pass(2), conclusion: 'skipped', steps: [] }]],
    ['cancelled after play', [{ ...pass(2), conclusion: 'cancelled' }]],
    ['failed then rerun', [{ ...pass(2), conclusion: 'failure' }, pass(2)]],
    ['wrong runner', [{ ...pass(2), labels: ['ubuntu-24.04'] }]],
    ['another run', [pass(99)]],
    ['missing evidence', [{ ...pass(2), steps: pass(2).steps.slice(0, 1) }]],
    [
      'failed comparison',
      [{ ...pass(2), steps: [{ ...pass(2).steps[0], conclusion: 'failure' }, pass(2).steps[1]] }],
    ],
  ])('stops at a %s even if the overall workflow is green', (_, jobs) => {
    const history = returningHistory([push(1), push(3), push(2)], (id) =>
      id === 2 ? jobs : [pass(id)]
    );
    expect(history.streak).toBe(1);
  });

  test('reports the last twenty distinct pushes, without promoting the job', () => {
    const pushes = Array.from({ length: 21 }, (_, n) => push(n + 1));
    const history = returningHistory(pushes, (id) => [pass(id)]);
    expect(history.rows.map((row) => row.number)).toEqual(
      pushes
        .slice(1)
        .reverse()
        .map((p) => p.id)
    );
    expect(history.streak).toBe(20);
    pushes.at(-1).status = 'in_progress';
    expect(returningHistory(pushes, (id) => [pass(id)]).streak).toBe(0);
  });
});
