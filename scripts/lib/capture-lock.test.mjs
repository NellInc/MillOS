// @vitest-environment node
import { test } from 'vitest';
import process from 'node:process';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { acquireCaptureLock, sharedLockRoot } from './capture-lock.mjs';

test('a freshly truncated heartbeat is not an abandoned capture lock', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'millos-lock-race-'));
  let accidental;
  try {
    await writeFile(path.join(root, '.capture.lock'), '');
    await assert.rejects(async () => {
      accidental = await acquireCaptureLock('contender', { root, timeoutMs: 0 });
    }, /Timed out/);
  } finally {
    await accidental?.release();
    await rm(root, { recursive: true, force: true });
  }
});

test('release removes its own complete record', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'millos-lock-release-'));
  const lock = await acquireCaptureLock('owner', { root });
  try {
    await lock.release();
    await assert.rejects(readFile(path.join(root, '.capture.lock')), { code: 'ENOENT' });
  } finally {
    await lock.release();
    await rm(root, { recursive: true, force: true });
  }
});

test('release preserves a replacement owned by someone else', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'millos-lock-owner-'));
  const lock = await acquireCaptureLock('owner', { root });
  try {
    const replacement = JSON.stringify({ pid: process.pid + 1000000, tag: 'replacement' });
    await writeFile(path.join(root, '.capture.lock'), replacement);
    await lock.release();
    assert.equal(await readFile(path.join(root, '.capture.lock'), 'utf8'), replacement);
  } finally {
    await lock.release();
    await rm(root, { recursive: true, force: true });
  }
});

test('a linked worktree takes the main checkout lock, so the two cannot render at once', async () => {
  const base = await mkdtemp(path.join(tmpdir(), 'millos-lock-worktree-'));
  const main = path.join(base, 'main');
  const linked = path.join(base, 'linked');
  await mkdir(path.join(main, '.git', 'worktrees', 'linked'), { recursive: true });
  await mkdir(linked, { recursive: true });
  await writeFile(
    path.join(linked, '.git'),
    `gitdir: ${path.join(main, '.git', 'worktrees', 'linked')}\n`
  );
  assert.equal(sharedLockRoot(linked), main);
  assert.equal(sharedLockRoot(main), main);

  const lock = await acquireCaptureLock('worktree-owner', { root: linked });
  let contender;
  // The holder is this process, so the re-entrancy variable must not let the
  // contender through as an inherited hold.
  const inherited = process.env.MILLOS_CAPTURE_LOCK_PID;
  try {
    assert.equal(lock.path, path.join(main, '.capture.lock'));
    await assert.rejects(readFile(path.join(linked, '.capture.lock')), { code: 'ENOENT' });
    delete process.env.MILLOS_CAPTURE_LOCK_PID;
    await assert.rejects(async () => {
      contender = await acquireCaptureLock('main-contender', { root: main, timeoutMs: 0 });
    }, /Timed out/);
  } finally {
    if (inherited !== undefined) process.env.MILLOS_CAPTURE_LOCK_PID = inherited;
    await contender?.release();
    await lock.release();
    await rm(base, { recursive: true, force: true });
  }
});

test('a relative worktree pointer resolves against the worktree itself', async () => {
  const base = await mkdtemp(path.join(tmpdir(), 'millos-lock-relative-'));
  try {
    const main = path.join(base, 'main');
    const linked = path.join(base, 'trees', 'linked');
    await mkdir(path.join(main, '.git', 'worktrees', 'linked'), { recursive: true });
    await mkdir(linked, { recursive: true });
    await writeFile(path.join(linked, '.git'), 'gitdir: ../../main/.git/worktrees/linked\n');
    assert.equal(sharedLockRoot(linked), main);
    // A `.git` file that names no worktree directory (a submodule) keeps its own root.
    await writeFile(path.join(linked, '.git'), 'gitdir: ../../main/.git/modules/linked\n');
    assert.equal(sharedLockRoot(linked), linked);
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});
