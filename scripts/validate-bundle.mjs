#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { checkStartupBudget, MAX_STARTUP_GZIP_BYTES, startupFiles } from './lib/startup-budget.mjs';
import { SCHOOL_ENTRY, validateSchoolBuild } from './lib/school-page-guards.mjs';
import {
  SOUNDTRACK_DIRECTORY,
  catalogueAudioFiles,
  compareShippedAudio,
  listAudioFiles,
} from './lib/shipped-audio.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function directoryArgument(flag, fallback) {
  const index = process.argv.indexOf(flag);
  const directory = index < 0 ? fallback : process.argv[index + 1];
  if (!directory || directory.startsWith('--')) throw new Error(`${flag} requires a directory.`);
  return path.resolve(projectRoot, directory);
}
const distDirectory = directoryArgument('--dist', 'dist');
const reportDirectory = directoryArgument('--report-dir', 'test-results');
const reportPath = path.join(reportDirectory, 'bundle-budget.json');
const MAX_INITIAL_GZIP_BYTES = 2.5 * 1024 * 1024;
// 160 MiB: lowered from 204 on 2026-12-24. The build measures 139.7 MiB now that it leaves out
// the ten songs only the archived versions play (47.5) and the machine textures behind a switch
// that is off (17.8).
// Before: 204 MiB, raised from 202 on 2026-12-12 at Nell's request to admit the expanded
// 26-asset WebP+Draco ProcThreeTree English countryside flora pack (2.50 MiB total;
// dist moved from 200.90 MiB -> 202.48 MiB, +1.58 MiB over the initial 8-asset pack).
// Earlier: 202 MiB (2026-12-12, 200.90 MiB, 8-asset 0.92 MiB pack) <- 200 MiB (2026-10-20, 170.59 MiB) <- 171 MiB (2026-10-18, pt-BR catalogs).
const MAX_CURRENT_DIST_BYTES = 160 * 1024 * 1024;
const OPTIONAL_CHUNK_PATTERN =
  /(rapier|recharts|charts?|postprocessing|web[._-]?llm|webgpu|scadapanel|scada-workspace)/i;

if (!fs.existsSync(distDirectory)) {
  throw new Error(`Build output does not exist: ${distDirectory}`);
}

const failures = [];
const warnings = [];
const manifestPath = path.join(distDirectory, '.vite', 'manifest.json');
if (!fs.existsSync(manifestPath)) {
  failures.push('Vite manifest is missing.');
}

const manifest = fs.existsSync(manifestPath)
  ? JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  : {};
// Two pages: the game and Mill School, which must never load the game.
const entryKeys = Object.keys(manifest).filter((key) => manifest[key].isEntry);
if (entryKeys.sort().join() !== ['index.html', SCHOOL_ENTRY].join()) {
  failures.push(`Expected index.html and ${SCHOOL_ENTRY} as entries, found: ${entryKeys.join()}.`);
}
failures.push(...validateSchoolBuild(distDirectory));

const preloadPath = path.join(distDirectory, '.vite', 'startup.json');
const preloads = fs.existsSync(preloadPath)
  ? JSON.parse(fs.readFileSync(preloadPath, 'utf8'))
  : null;
const { entry, startup } = startupFiles(manifest, preloads, failures);
const startupJavaScript = startup.map((file) => {
  const absolutePath = path.resolve(distDirectory, file);
  if (!absolutePath.startsWith(`${distDirectory}${path.sep}`)) {
    failures.push(`Initial asset escapes dist directory: ${file}`);
    return { file, bytes: 0, gzipBytes: 0 };
  }
  if (!fs.existsSync(absolutePath)) {
    failures.push(`Initial asset is missing: ${file}`);
    return { file, bytes: 0, gzipBytes: 0 };
  }
  const content = fs.readFileSync(absolutePath);
  return {
    file,
    bytes: content.byteLength,
    gzipBytes: gzipSync(content, { level: 9 }).byteLength,
  };
});

// Keep the historical budget and optional-chunk check scoped to the game entry.
const initialJavaScript = startupJavaScript.filter(({ file }) => entry.includes(file));
const startupGzipBytes = checkStartupBudget(startupJavaScript, failures);
const initialGzipBytes = initialJavaScript.reduce((total, file) => total + file.gzipBytes, 0);
if (initialGzipBytes > MAX_INITIAL_GZIP_BYTES) {
  failures.push(
    `Initial JavaScript is ${(initialGzipBytes / 1024 / 1024).toFixed(2)} MiB gzip, above the 2.50 MiB budget.`
  );
}

const preloadedOptionalChunks = initialJavaScript
  .map((file) => file.file)
  .filter((file) => OPTIONAL_CHUNK_PATTERN.test(file));
if (preloadedOptionalChunks.length > 0) {
  failures.push(`Optional chunks are in the initial graph: ${preloadedOptionalChunks.join(', ')}`);
}

const archiveDirectories = fs
  .readdirSync(distDirectory, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && /^v\d+\.\d+$/.test(entry.name))
  .map((entry) => entry.name);
if (archiveDirectories.length > 0) {
  failures.push(`Current build contains static archives: ${archiveDirectories.join(', ')}`);
}

// Check the exact union. An arbitrary file under audio/ still fails the build.
const catalogueAudio = catalogueAudioFiles(
  fs.readFileSync(path.join(projectRoot, 'src/audio/millosSoundtrackCatalog.ts'), 'utf8')
);
if (catalogueAudio.length === 0) {
  failures.push('The soundtrack catalogue names no audio, so the audio check cannot run.');
}
const effectAudio = catalogueAudioFiles(
  fs.readFileSync(path.join(projectRoot, 'src/audio/effects.ts'), 'utf8')
);
if (!effectAudio.length || effectAudio.some((file) => !file.startsWith('audio/effects/'))) {
  failures.push('The effects catalogue must list its files under audio/effects/.');
}
const shippedAudio = listAudioFiles(distDirectory);
const { unexpected: unexpectedAudio, missing: missingAudio } = compareShippedAudio(shippedAudio, [
  ...catalogueAudio,
  ...effectAudio,
]);
if (unexpectedAudio.length > 0) {
  failures.push(
    `Current build contains audio outside the catalogue: ${unexpectedAudio.join(', ')}`
  );
}
if (missingAudio.length > 0) {
  failures.push(`Current build is missing catalogue audio: ${missingAudio.join(', ')}`);
}

const soundtrackDirectory = path.join(distDirectory, SOUNDTRACK_DIRECTORY);
const soundtrackManifestPath = path.join(soundtrackDirectory, 'manifest.json');
if (!fs.existsSync(soundtrackManifestPath)) {
  failures.push('Current build is missing the MillOS soundtrack manifest.');
} else {
  try {
    const soundtrackManifest = JSON.parse(fs.readFileSync(soundtrackManifestPath, 'utf8'));
    if (soundtrackManifest.schemaVersion !== 1 || soundtrackManifest.trackCount !== 8) {
      failures.push('MillOS soundtrack manifest has an unexpected schema or track count.');
    }
    if (
      soundtrackManifest.lyricAlignment?.humanSynchronizationReviewed !== false ||
      soundtrackManifest.rightsAndRelease?.commercialUseEligibilityVerified !== false
    ) {
      failures.push('MillOS soundtrack manifest lost its human timing or commercial-rights gate.');
    }
    const tracks = Array.isArray(soundtrackManifest.tracks) ? soundtrackManifest.tracks : [];
    const referencedFiles = new Set([
      soundtrackManifest.lyricAlignment?.file,
      ...tracks.flatMap((track) => [
        track.file,
        track.artwork?.file,
        track.lyrics?.vtt?.file,
        track.lyrics?.lrc?.file,
      ]),
    ]);
    for (const referencedFile of referencedFiles) {
      if (typeof referencedFile !== 'string') {
        failures.push(`MillOS soundtrack manifest references a missing asset: ${referencedFile}`);
        continue;
      }
      const resolvedAssetPath = path.resolve(soundtrackDirectory, referencedFile);
      if (
        !resolvedAssetPath.startsWith(`${soundtrackDirectory}${path.sep}`) ||
        !fs.existsSync(resolvedAssetPath)
      ) {
        failures.push(`MillOS soundtrack manifest references a missing asset: ${referencedFile}`);
      }
    }
  } catch (error) {
    failures.push(`MillOS soundtrack manifest is unreadable: ${error.message}`);
  }
}

let totalDistBytes = 0;
const prohibitedBuildMetadata = [];
const pendingDirectories = [distDirectory];
while (pendingDirectories.length > 0) {
  const directory = pendingDirectories.pop();
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      pendingDirectories.push(absolutePath);
    } else {
      totalDistBytes += fs.statSync(absolutePath).size;
      if (entry.name === '.DS_Store' || entry.name === 'blocked_commands.log') {
        prohibitedBuildMetadata.push(path.relative(distDirectory, absolutePath));
      }
    }
  }
}
if (prohibitedBuildMetadata.length > 0) {
  failures.push(
    `Current build contains development metadata: ${prohibitedBuildMetadata.sort().join(', ')}`
  );
}
if (totalDistBytes > MAX_CURRENT_DIST_BYTES) {
  failures.push(
    `Current build is ${(totalDistBytes / 1024 / 1024).toFixed(2)} MiB, above the ${MAX_CURRENT_DIST_BYTES / 1024 / 1024} MiB budget.`
  );
}

const serviceWorkerPath = path.join(distDirectory, 'sw.js');
if (!fs.existsSync(serviceWorkerPath)) {
  failures.push('Service worker is missing.');
} else {
  const serviceWorker = fs.readFileSync(serviceWorkerPath, 'utf8');
  if (
    serviceWorker.includes('__MILLOS_BUILD_ID__') ||
    serviceWorker.includes('__MILLOS_CACHE_VERSION__')
  ) {
    failures.push('Service worker build placeholders were not finalized.');
  }
}
if (!fs.existsSync(path.join(distDirectory, 'build-info.json'))) {
  failures.push('Build diagnostics manifest is missing.');
}

if (initialJavaScript.some((file) => file.bytes === 0)) {
  warnings.push('One or more initial assets could not be measured.');
}

const report = {
  schemaVersion: 1,
  passed: failures.length === 0,
  budgets: {
    initialJavaScriptGzipBytes: MAX_INITIAL_GZIP_BYTES,
    startupJavaScriptGzipBytes: MAX_STARTUP_GZIP_BYTES,
    currentDistBytes: MAX_CURRENT_DIST_BYTES,
  },
  measured: {
    initialJavaScript,
    initialGzipBytes,
    preloads,
    startupJavaScript,
    startupGzipBytes,
    totalDistBytes,
    shippedAudio,
    archiveDirectories,
    prohibitedBuildMetadata,
  },
  failures,
  warnings,
};

fs.mkdirSync(reportDirectory, { recursive: true });
fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);

console.log(
  `Initial JavaScript: ${(initialGzipBytes / 1024 / 1024).toFixed(2)} MiB gzip across ${initialJavaScript.length} files.`
);
console.log(
  `Entry plus default world preloads: ${(startupGzipBytes / 1024 / 1024).toFixed(2)} MiB gzip across ${startupJavaScript.length} files (budget ${MAX_STARTUP_GZIP_BYTES / 1024 / 1024} MiB).`
);
console.log(`Current build: ${(totalDistBytes / 1024 / 1024).toFixed(2)} MiB.`);
console.log(`Report: ${path.relative(projectRoot, reportPath)}`);

if (failures.length > 0) {
  for (const failure of failures) console.error(`ERROR: ${failure}`);
  process.exitCode = 1;
} else {
  console.log('Bundle budget passed. The build fits.');
}
