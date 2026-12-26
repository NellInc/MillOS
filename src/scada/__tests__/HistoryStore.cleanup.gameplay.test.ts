import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HistoryStore } from '../HistoryStore';

/*
 * The hourly cleanup deleted every expired row in one transaction. A day's play
 * leaves hundreds of thousands; past ten seconds the transaction was aborted,
 * which puts all of them back, so the database never shrank again. Working if
 * a backlog too long for one transaction is still gone after one cleanup.
 */

const ROW_MS = 2;

/** One store of `rows` expired rows whose cursor takes ROW_MS a row; an abort undoes its deletes. */
function slowDatabase(rows: number) {
  const left = { tagHistory: rows, alarmHistory: 0 };
  const transaction = (storeName: keyof typeof left) => {
    let deleted = 0;
    let over = false;
    const tx = {
      oncomplete: null as (() => void) | null,
      onerror: null as (() => void) | null,
      onabort: null as (() => void) | null,
      error: null,
      abort: () => {
        if (over) return;
        over = true;
        tx.onabort?.();
      },
      objectStore: () => ({ index: () => ({ openCursor }) }),
    };
    const openCursor = () => {
      const request = { result: null as unknown, onsuccess: null as (() => void) | null };
      const step = () =>
        setTimeout(() => {
          if (over) return;
          let more = false;
          request.result =
            deleted < left[storeName]
              ? { delete: () => (deleted += 1), continue: () => (more = true) }
              : null;
          request.onsuccess?.();
          if (more) return void step();
          over = true;
          left[storeName] -= deleted;
          tx.oncomplete?.();
        }, ROW_MS);
      step();
      return request;
    };
    return tx;
  };
  return { left, database: { transaction, close: vi.fn() } as unknown as IDBDatabase };
}
const inside = (store: HistoryStore) =>
  store as unknown as { db: IDBDatabase | null; cleanup(): Promise<void> };

const keyRange = globalThis.IDBKeyRange;
beforeEach(() => {
  vi.useFakeTimers();
  globalThis.IDBKeyRange = { upperBound: () => ({}) } as unknown as typeof IDBKeyRange;
});
afterEach(() => {
  vi.useRealTimers();
  globalThis.IDBKeyRange = keyRange;
});

it('removes a backlog that takes longer than one transaction may last', async () => {
  const { left, database } = slowDatabase(9_000);
  const store = new HistoryStore();
  inside(store).db = database;
  const cleaning = inside(store).cleanup();
  await vi.advanceTimersByTimeAsync(9_000 * ROW_MS + 1_000);
  await cleaning;
  expect(left.tagHistory).toBe(0);
});

it('stops between two batches when the store closes, and keeps what was removed', async () => {
  const { left, database } = slowDatabase(9_000);
  const store = new HistoryStore();
  inside(store).db = database;
  void inside(store).cleanup();
  await vi.advanceTimersByTimeAsync(5_000);
  const closing = store.close(false);
  await vi.advanceTimersByTimeAsync(10_000);
  await closing;
  expect(left.tagHistory).toBeLessThan(9_000);
  expect(left.tagHistory).toBeGreaterThan(0);
  expect(database.close).toHaveBeenCalledOnce();
});
