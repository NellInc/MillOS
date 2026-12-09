// @vitest-environment node
import { test, expect } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Buffer } from 'node:buffer';
import { runQueue, sha } from './tripo-world-queue.mjs';

// A submission interrupted between its durable intent and the paid POST's
// answer stays 'submitting' and blocks every later submit. Reconciling it is a
// person's call against the provider account; the queue gives that call a
// command, which spends nothing and never resubmits.

function fixture(providerTask = { task_id: 'task_found', status: 'running' }) {
  const dir = mkdtempSync(path.join(tmpdir(), 'millos-tripo-reconcile-'));
  const png = Buffer.from('89504e470d0a1a0a', 'hex');
  writeFileSync(path.join(dir, 'pilot.png'), png);
  writeFileSync(path.join(dir, 'source.tsx'), 'source');
  const plan = {
    approvedCapCredits: 5000,
    sourceHashes: { 'source.tsx': sha('source') },
    jobs: [
      {
        id: 'pilot',
        reference: 'pilot.png',
        referenceSha256: sha(png),
        reviewed: true,
        expectedCredits: 30,
        reserveCredits: 60,
        faceLimit: 4000,
      },
    ],
  };
  const ledger = {
    capCredits: 5000,
    jobs: {
      pilot: {
        status: 'submitting',
        reserveCredits: 60,
        balanceBefore: { balance: 500, frozen: 0 },
        startedAt: '2026-12-01T00:00:00.000Z',
      },
    },
  };
  writeFileSync(path.join(dir, 'billing-ledger.json'), JSON.stringify(ledger));
  const calls = [];
  const api = async (route, options) => {
    calls.push({ route, method: options?.method ?? 'GET' });
    if (route === `/tasks/${providerTask.task_id}`) return providerTask;
    if (route === '/account/balance') return { balance: 500, frozen: 0 };
    throw new Error(`Unexpected endpoint ${route}`);
  };
  const read = () => JSON.parse(readFileSync(path.join(dir, 'billing-ledger.json'), 'utf8'));
  return { dir, root: dir, plan, api, calls, read, clean: () => rmSync(dir, { recursive: true }) };
}

test('a task found in the provider account is attached, then polled as usual', async () => {
  const f = fixture();
  try {
    const out = await runQueue({ ...f, mode: 'reconcile', id: 'pilot', taskId: 'task_found' });
    expect(out.status).toBe('queued');
    const record = f.read().jobs.pilot;
    expect(record.taskId).toBe('task_found');
    expect(record.reserveCredits).toBe(60);
    expect(record.reconciledAt).toEqual(expect.any(String));
    expect(f.calls.every((c) => c.method === 'GET')).toBe(true);
  } finally {
    f.clean();
  }
});

test('no task in the account: the job stops blocking but keeps its reservation', async () => {
  const f = fixture();
  try {
    await runQueue({ ...f, mode: 'reconcile', id: 'pilot', taskId: 'none' });
    const record = f.read().jobs.pilot;
    expect(record.status).toBe('not_submitted');
    expect(record.reserveCredits).toBe(60);
    expect(f.calls).toEqual([]);
    const preflight = await runQueue({ ...f, mode: 'preflight' });
    expect(preflight.blockedBy).toEqual([]);
    expect(preflight.reservedCredits).toBe(60);
  } finally {
    f.clean();
  }
});

test('a task that already finished still blocks until --poll settles its credits', async () => {
  const f = fixture({ task_id: 'task_found', status: 'success', credits_consumed: 30 });
  try {
    await runQueue({ ...f, mode: 'reconcile', id: 'pilot', taskId: 'task_found' });
    const before = await runQueue({ ...f, mode: 'preflight' });
    expect(before.blockedBy.join(' ')).toContain('poll outstanding');
    const polled = await runQueue({ ...f, mode: 'poll', id: 'pilot' });
    expect(polled.status).toBe('success');
    expect(polled.reconciliationRequired).toBe(false);
    const record = f.read().jobs.pilot;
    expect(record.reportedCredits).toBe(30);
    expect(record.observedAccountDebit).toBe(0);
    expect(record.balanceAfter).toEqual({ balance: 500, frozen: 0 });
    expect((await runQueue({ ...f, mode: 'preflight' })).blockedBy).toEqual([]);
  } finally {
    f.clean();
  }
});

test('a job reconciled as never sent is not resubmitted under its id', async () => {
  const f = fixture();
  try {
    await runQueue({ ...f, mode: 'reconcile', id: 'pilot', taskId: 'none' });
    await expect(runQueue({ ...f, mode: 'submit', id: 'pilot' })).rejects.toThrow('never resubmit');
    expect(f.calls.some((c) => c.method === 'POST')).toBe(false);
    expect(f.read().jobs.pilot.reserveCredits).toBe(60);
  } finally {
    f.clean();
  }
});

test('a task ID already attached to another job is refused', async () => {
  const f = fixture();
  try {
    const ledger = f.read();
    ledger.jobs.other = { status: 'success', taskId: 'task_found', reserveCredits: 60 };
    writeFileSync(path.join(f.dir, 'billing-ledger.json'), JSON.stringify(ledger));
    await expect(
      runQueue({ ...f, mode: 'reconcile', id: 'pilot', taskId: 'task_found' })
    ).rejects.toThrow('already attached');
    expect(f.read().jobs.pilot.status).toBe('submitting');
  } finally {
    f.clean();
  }
});

test('reconcile refuses a mismatched task, and any job not left submitting', async () => {
  const f = fixture({ task_id: 'task_found', status: 'running' });
  try {
    await expect(
      runQueue({ ...f, mode: 'reconcile', id: 'pilot', taskId: 'task_other' })
    ).rejects.toThrow();
    expect(f.read().jobs.pilot.status).toBe('submitting');
    await runQueue({ ...f, mode: 'reconcile', id: 'pilot', taskId: 'task_found' });
    await expect(
      runQueue({ ...f, mode: 'reconcile', id: 'pilot', taskId: 'task_found' })
    ).rejects.toThrow('submitting');
  } finally {
    f.clean();
  }
});
