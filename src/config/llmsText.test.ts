import fs from 'node:fs';
import path from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { installMillOSAgentRuntime } from '../agent/adapters/runtime/installAgentRuntime';

const text = fs.readFileSync(path.resolve(__dirname, '../../public/llms.txt'), 'utf8');

let remove: (() => void) | null = null;
afterEach(() => {
  remove?.();
  remove = null;
});

// An agent reads this file before it has seen any code, so what the file names
// has to be there when the mill has loaded.
it('names the control interface and only calls that it has', () => {
  remove = installMillOSAgentRuntime(window);
  const handle = (window as unknown as Record<string, unknown>).__MILLOS_AGENT__ as Record<
    string,
    unknown
  >;
  expect(text).toContain('window.__MILLOS_AGENT__');
  const calls = [...text.matchAll(/`(\w+)\(\)`/g)].map((match) => match[1]);
  expect(calls).toContain('capabilities');
  for (const call of calls) expect(typeof handle[call], call).toBe('function');
  const { items } = (handle.capabilities as () => { data: { items: unknown[] } })().data;
  expect(items.length).toBeGreaterThan(0);
  expect(text).toMatch(/real browser with WebGL.*once the 3D mill has loaded/);
});
