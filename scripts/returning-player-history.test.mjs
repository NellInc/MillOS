// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { returningHistory } from './returning-player-history.mjs';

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

describe('returning player on main', () => {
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
