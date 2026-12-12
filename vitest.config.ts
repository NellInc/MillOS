import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react-swc';
import { resolve } from 'path';

const maxWorkers = Math.max(1, Number.parseInt(process.env.VITEST_MAX_WORKERS ?? '1', 10) || 1);
// The default limit guards against a hung test. CI's runners differ by about
// 1.6x from one run to the next (the same shard took 593 s and 949 s on
// 2026-12-12) and some thirty tests take 6-10 s on an ordinary one, so on a
// slow runner tests that had nothing wrong timed out at 10 s. CI gets room for
// that; a local run keeps the short limit.
const testTimeout = process.env.CI ? 30_000 : 10_000;

export default defineConfig({
  plugins: [react() as any],
  test: {
    globals: true,
    environment: 'jsdom',
    // The suite imports Three.js + large app modules; keep local defaults at 1
    // worker for heap safety while allowing CI shards to opt into VITEST_MAX_WORKERS.
    pool: 'forks',
    fileParallelism: maxWorkers > 1,
    maxWorkers,
    // Node 25+ installs its own global `localStorage`, which shadows jsdom's:
    // under Node 26 the storage tests read stale values and storage spies see
    // no writes, while Node 24 passes. The flag is accepted by both (Node 24
    // rejects the newer `--no-webstorage`). Working if the storage tests pass
    // identically under either version.
    execArgv: ['--no-experimental-webstorage'],
    // The capture/benchmark harness under scripts/ enforces gates of its own
    // (see scripts/lib/diagnostics.mjs). A gate that has never been observed to
    // fail is not known to be a gate, so its logic is unit-tested alongside the
    // app rather than trusted because it reads correctly.
    include: ['src/**/*.{test,spec}.{ts,tsx}', 'scripts/**/*.{test,spec}.mjs'],
    exclude: [
      'node_modules',
      'dist',
      'scada-proxy',
      'src/0.10 Archive/**',
      'src/**/node_modules/**',
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html', 'lcov'],
      include: ['src/scada/**/*.ts'],
      exclude: ['src/scada/**/*.test.ts', 'src/scada/**/*.bench.ts', 'src/scada/index.ts'],
    },
    benchmark: {
      include: ['src/**/*.bench.ts'],
      reporters: ['default'],
      outputJson: 'benchmark-results.json',
    },
    setupFiles: ['./src/test/setup.ts'],
    testTimeout,
  },
  resolve: {
    alias: {
      '@': resolve(__dirname, './src'),
    },
  },
});
