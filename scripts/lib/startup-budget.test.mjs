// @vitest-environment node
import { defaultSiteImports } from './startupChunks.ts';
import { expect, it } from 'vitest';
import { startupFiles } from './startup-budget.mjs';

const manifest = {
  'index.html': { file: 'entry.js', imports: ['shared'], dynamicImports: ['scene', 'scada'] },
  shared: { file: 'shared.js' },
  scene: { file: 'scene.js', imports: ['shared', 'common'], dynamicImports: ['ride'] },
  common: { file: 'common.js', imports: ['shared'] },
  '_index-hash.js': { file: 'index-hash.js', imports: ['common'] },
  scada: { file: 'scada.js' },
  ride: { file: 'ride.js' },
};
const preloads = { './MillScene': 'scene.js', './FactoryExterior': 'index-hash.js' };

it('retains the entry budget and counts shared world dependencies once without on-demand chunks', () => {
  const failures = [];
  expect(startupFiles(manifest, preloads, failures)).toEqual({
    entry: ['entry.js', 'shared.js'],
    startup: ['common.js', 'entry.js', 'index-hash.js', 'scene.js', 'shared.js'],
  });
  expect(failures).toEqual([]);
});

it('reports absent or stale build metadata instead of quietly measuring only the entry', () => {
  const failures = [];
  startupFiles(manifest, null, failures);
  startupFiles(manifest, { ...preloads, './terrain': 'gone.js' }, failures);
  expect(failures).toEqual([
    expect.stringContaining('metadata'),
    expect.stringContaining('gone.js'),
  ]);
});

it('runs the shipped preload selector, leaving on-demand views and inactive alternatives out', async () => {
  const site = await defaultSiteImports(process.cwd());
  expect(site).toEqual(
    expect.arrayContaining([
      './FactoryExterior',
      './FarmArea',
      './VillageArea',
      './terrain',
      './trouble/TroubleSignals',
    ])
  );
  expect(site).not.toContain('./OperationalWorldSignals');
  expect(site).not.toContain('./CascadeVisualization');
  expect(site).not.toContain('./HolographicDisplays');
}, 30000);
