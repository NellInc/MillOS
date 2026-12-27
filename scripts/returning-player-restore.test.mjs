// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, test, vi } from 'vitest';
import { compareReturn, thinReading } from './lib/returning-player.mjs';

// The physical record from a real returning visit, before the scene owners mount.
// Hold the independent charter constant. Only the physical restore changes.
const raw = readFileSync(
  join(
    dirname(fileURLToPath(import.meta.url)),
    '../src/utils/__tests__/fixtures/physical-saves/2026-12-24-63b7075b-returning.json'
  ),
  'utf8'
);
const key = 'millos-physical-session';

afterEach(() => {
  localStorage.clear();
  vi.unstubAllEnvs();
});

test.each([true, false])('compares the running mill with restore enabled = %s', async (restore) => {
  // Match savedGame.reload.test.ts. Each visit opens fresh stores over browser storage.
  vi.stubEnv('VITEST', '');
  vi.stubEnv('NODE_ENV', 'production');
  vi.resetModules();
  localStorage.setItem(key, raw);
  const { DEFAULT_CHARTER } = await import('../src/chronicle/charter');
  const { chronicleShifts } = await import('../src/chronicle/schedule');
  const { useChronicleStore } = await import('../src/stores/chronicleStore');
  const { installPhysicalSession } = await import('../src/utils/physicalSession');
  const { captureMillOSAgentState } =
    await import('../src/agent/adapters/runtime/runtimeProjection');
  useChronicleStore.getState().sign(DEFAULT_CHARTER, 21);
  const shift = () => {
    const state = useChronicleStore.getState().chronicle;
    return { shift: state.shift, total: chronicleShifts(state.charter) };
  };
  const saved = JSON.parse(raw);
  const before = { campaign: saved.operations, stock: saved.material, chronicle: shift() };
  expect(thinReading(before)).toEqual([]);
  const dispose = restore ? installPhysicalSession() : undefined;
  try {
    const { campaign, material } = captureMillOSAgentState().domains;
    const after = { campaign, stock: material.totals, chronicle: shift() };
    const problems = compareReturn(before, after, { minutesAllowed: 2 });
    expect(localStorage.getItem(key)).toBe(raw);
    if (restore) expect(problems).toEqual([]);
    else {
      expect(problems).toContainEqual(expect.stringContaining('clock went back'));
      expect(problems).toContainEqual(expect.stringContaining('totalFlourProduced fell'));
    }
  } finally {
    dispose?.();
  }
});
