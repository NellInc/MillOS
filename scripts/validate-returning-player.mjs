#!/usr/bin/env node
/**
 * Plays a built MillOS for a few minutes, reloads it, and checks that the order
 * in hand, the stock and the Chronicle's shift came back; then reloads it again
 * with no network. Working if test-results/returning-player/result.json says
 * passed, and fails when `installPhysicalSession` is not called.
 *
 *   npm run build && node scripts/validate-returning-player.mjs
 *   node scripts/validate-returning-player.mjs --dist=<a built folder>
 *   node scripts/validate-returning-player.mjs --url=https://millos.net/v0.40/ \
 *     --write-save=src/utils/__tests__/fixtures/physical-saves/<date>-<build>-returning.json
 *
 * --write-save keeps the record the game had saved, exactly as its own reload
 * found it, and only once the game has come back from it. physicalSession.test.ts
 * restores every .json in that folder, so a save from the build live now guards
 * players who return to the next one.
 *
 * Headless and muted. Holds the repository's capture lock while it runs, and
 * closes its browser and its server on every way out.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import console from 'node:console';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { acquireCaptureLock } from './lib/capture-lock.mjs';
import { platformGpuArgs, withChromeLeakGuard } from './lib/chrome-launch-args.mjs';
import {
  beforeDeadline,
  compareReturn,
  deploymentBase,
  fixtureProblems,
  minutesAllowed,
  parseOptions,
  prepareReturningVisit,
  readChronicleShift,
  readReturningStartup,
  requireLiveVisit,
  thinReading,
} from './lib/returning-player.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const options = parseOptions(process.argv.slice(2));
const outDir = path.resolve(root, options.out);
const hosted = process.env.GITHUB_ACTIONS === 'true';
const STARTUP_MS = 5 * 60_000;
const PLAY_MS = 4 * 60_000;
const PLAYED_MINUTES = 60;

const report = {
  passed: false,
  phase: 'start',
  startups: [],
  steps: [],
  pageErrors: [],
  crashed: false,
};
// A runner can be stopped during a reload or teardown. Keep the last complete
// observation and never advertise a pass before the report is safely written.
const checkpoint = async () => {
  const file = path.join(outDir, 'result.json');
  await writeFile(file + '.tmp', `${JSON.stringify(report, null, 2)}\n`);
  await rename(file + '.tmp', file);
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const phase = async (name) => {
  report.phase = name;
  await checkpoint();
  console.log(`Returning player: ${name}`);
};

function checkVisit() {
  requireLiveVisit({
    connected: browser.isConnected(),
    closed: page.isClosed(),
    crashed: report.crashed,
  });
}

async function waitUntil(what, ms, check) {
  const deadline = Date.now() + ms;
  for (;;) {
    checkVisit();
    const value = await check(deadline);
    checkVisit();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
    await sleep(1000);
  }
}

/** Both old trial builds offered Low while stuck at zero on-time frames.
 * Use only controls the game offers. Neither a click nor a frame count proves it opened. */
async function waitForPlay(page) {
  const started = Date.now();
  const visit = { phase: report.phase, actions: [], transitions: [] };
  report.startups.push(visit);
  await checkpoint();
  await waitUntil('the game to open', STARTUP_MS, async (deadline) => {
    const sample = await beforeDeadline(
      page.evaluate(readReturningStartup),
      deadline,
      'the game to open'
    );
    visit.elapsedMs = Date.now() - started;
    // Keep each change of work or recovery action. A final screenshot alone
    // cannot distinguish time spent linking shaders from time spent settling.
    const stage = sample.progress?.split(' · ')[0];
    const previous = visit.transitions.at(-1);
    if (
      !previous ||
      previous.stage !== stage ||
      previous.action !== sample.action ||
      previous.covered !== sample.covered ||
      previous.visibility !== sample.visibility
    ) {
      visit.transitions.push({ atMs: visit.elapsedMs, stage, ...sample });
    }
    visit.last = sample;
    if (sample.covered) visit.lastCover = sample;
    await checkpoint();
    if (!sample.covered) {
      return beforeDeadline(
        page.getByTestId('game-interface').isVisible(),
        deadline,
        'the game to open'
      );
    }
    if (sample.action) {
      const button = page.getByRole('button', { name: sample.action, exact: true });
      // The slow world can open automatically between observation and click.
      const clicked = await button.click({ timeout: 2000 }).then(
        () => true,
        () => false
      );
      if (clicked) {
        visit.actions.push({ atMs: visit.elapsedMs, name: sample.action });
        if (sample.action === 'Open loaded scene (slow)') report.slowDoor = true;
        await checkpoint();
      }
    }
    return false;
  });
}

/** Press a button if it is there. */
async function pressIfShown(page, name, timeout = 2000) {
  const button = page.getByRole('button', { name }).first();
  const shown = await button
    .waitFor({ state: 'visible', timeout })
    .then(() => true)
    .catch(() => false);
  if (shown) await button.click({ timeout: 10_000 });
  return shown;
}

const openPanel = (page, mode) =>
  page.locator(`[data-dock-mode="${mode}"]`).first().click({ timeout: 20_000 });

const readPlant = (page) =>
  page.evaluate(() => {
    const domain = (domainId, fields) =>
      window.__MILLOS_AGENT__?.query({ view: 'domain', domainId, fields }).data?.state ?? null;
    const campaign = domain('campaign', [
      'initialized',
      'elapsedMinutes',
      'activeOrderId',
      'orders',
    ]);
    const stock = domain('material', ['totals'])?.totals;
    if (!campaign || !stock) return null;
    return {
      pace: domain('simulation', ['gameSpeed'])?.gameSpeed ?? 0,
      campaign: {
        ...campaign,
        orders: campaign.orders.map(({ id, status, requiredKg, shippedKg }) => ({
          id,
          status,
          requiredKg,
          shippedKg,
        })),
      },
      stock,
    };
  });

/** The shift the Chronicle workspace shows; the workspace is left closed. */
async function readChronicle(page) {
  await pressIfShown(page, 'Think it over');
  await openPanel(page, 'chronicle');
  try {
    return await waitUntil('the Chronicle workspace', 20_000, async () => {
      const text = await page.locator('body').innerText();
      const shift = readChronicleShift(text);
      if (shift) return shift;
      // An unsigned Chronicle is an answer too: the charter did not come back.
      return /sign the charter/i.test(text) && { unsigned: true };
    });
  } finally {
    await pressIfShown(page, 'Close sidebar panel');
  }
}

/** Reload, then hold the mill that came back against the one that was left. */
async function comeBack(page, label, before) {
  await phase(`${label}: reload`);
  const leftAt = Date.now();
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 120_000 });
  await waitForPlay(page);
  const plant = await waitUntil('the plant to answer', 30_000, () => readPlant(page));
  // A clock held at the reading resumes at the pace under the hold: standard, as set above.
  const allowed = minutesAllowed(Date.now() - leftAt, before.pace || 30);
  const chronicle = await readChronicle(page);
  const after = { ...plant, chronicle: chronicle.unsigned ? null : chronicle };
  const problems = compareReturn(before, after, { minutesAllowed: allowed });
  report.steps.push({ label, before, after, minutesAllowed: allowed, problems });
  await checkpoint();
  await page.screenshot({ path: path.join(outDir, `${label}.png`) }).catch(() => {});
  if (problems.length) throw new Error(`${label}: ${problems.join('; ')}`);
}

/** The mill as it is left: read last, so the reload follows at once. */
async function readBefore(page) {
  const chronicle = await readChronicle(page);
  const plant = await readPlant(page);
  if (!plant) throw new Error('The plant did not answer');
  const reading = { ...plant, chronicle: chronicle.unsigned ? null : chronicle };
  const thin = thinReading(reading);
  if (thin.length) throw new Error(`Nothing to compare: ${thin.join('; ')}`);
  return reading;
}

const lock = await acquireCaptureLock('returning-player', { root });
let browser, server, page;
try {
  await mkdir(outDir, { recursive: true });
  await checkpoint();
  let address = options.url;
  if (!address) {
    const dist = path.resolve(root, options.dist);
    const base = deploymentBase(await readFile(path.join(dist, 'index.html'), 'utf8'));
    server = await preview({
      root,
      base,
      build: { outDir: dist },
      preview: { host: '127.0.0.1', port: 4397, strictPort: true },
    });
    address = `http://127.0.0.1:4397${base}`;
  }
  await phase('browser');
  browser = await chromium.launch({
    headless: true,
    chromiumSandbox: true,
    // CI installs Playwright's full Chromium without the headless shell.
    channel: 'chromium',
    args: withChromeLeakGuard([
      '--mute-audio',
      ...platformGpuArgs(),
      // The hosted Mac's compositor needs its software path (see the Build job).
      ...(hosted ? ['--enable-gpu', '--disable-gpu-compositing'] : []),
    ]),
  });
  report.browser = browser.version();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    locale: 'en-GB',
    serviceWorkers: 'allow',
  });
  await context.addInitScript(prepareReturningVisit);
  page = await context.newPage();
  page.on('crash', () => (report.crashed = true));
  page.on('pageerror', (error) => report.pageErrors.push(String(error)));

  await phase('first visit');
  await page.goto(address, { waitUntil: 'domcontentloaded', timeout: 180_000 });
  await waitForPlay(page);
  await pressIfShown(page, /^Close$/, 8000);

  await phase('sign a charter');
  await openPanel(page, 'chronicle');
  const sign = page.getByRole('button', { name: /^Sign the charter/ }).first();
  await sign.scrollIntoViewIfNeeded({ timeout: 20_000 });
  await sign.click({ timeout: 20_000 });
  await pressIfShown(page, 'Think it over', 4000);
  await pressIfShown(page, 'Close sidebar panel');

  await phase('play');
  await openPanel(page, 'overview');
  await page
    .getByRole('button', { name: /^Fastest, 4x/ })
    .first()
    .click({ timeout: 20_000 });
  await waitUntil(`${PLAYED_MINUTES} game minutes`, PLAY_MS, async () => {
    await pressIfShown(page, 'Think it over', 200);
    const plant = await readPlant(page);
    report.lastPlay = { pace: plant?.pace, elapsedMinutes: plant?.campaign.elapsedMinutes };
    await checkpoint();
    return plant?.campaign.elapsedMinutes >= PLAYED_MINUTES;
  });
  await page
    .getByRole('button', { name: /^Standard, 1x/ })
    .first()
    .click({ timeout: 20_000 });
  await pressIfShown(page, 'Close sidebar panel');

  const first = await readBefore(page);
  await comeBack(page, 'online', first);
  const saved = await page.evaluate(() => window.__returningPlayerSave);
  const unfit = fixtureProblems(saved);
  if (unfit.length) throw new Error(`The game's own save: ${unfit.join('; ')}`);

  // This load went through the service worker, so everything it used is kept.
  await phase('wait for the offline copy');
  await waitUntil('the service worker', 60_000, () =>
    page.evaluate(() => !!navigator.serviceWorker?.controller)
  );
  await sleep(5000);
  const second = await readBefore(page);
  await context.setOffline(true);
  await server?.close();
  server = undefined;
  // A page that can still reach the network would pass without being offline.
  const reachable = await page.evaluate(async () => {
    const probe = new URL(`offline-probe-${Date.now()}.txt`, document.baseURI);
    return fetch(probe, { cache: 'no-store' }).then(
      (response) => response.ok || response.status === 404,
      () => false
    );
  });
  if (reachable) throw new Error('The page can still reach the network');
  await comeBack(page, 'offline', second);
  checkVisit();
  if (report.pageErrors.length) throw new Error('The game reported a browser error');

  if (options.writeSave) {
    const target = path.resolve(root, options.writeSave);
    // 'wx': a fixture is evidence of one build, so an old one is never written over.
    await writeFile(target, saved, { flag: 'wx' });
    report.save = target;
    console.log(`Save written: ${target}`);
  }
  await phase('closing browser');
} catch (error) {
  report.error = error instanceof Error ? error.message : String(error);
  console.error(`Returning player FAILED: ${report.error}`);
  process.exitCode = 1;
  await checkpoint();
  await page?.screenshot({ path: path.join(outDir, 'failed.png') }).catch(() => {});
} finally {
  try {
    await Promise.all([browser?.close(), server?.close()]);
  } finally {
    await lock.release();
  }
}
report.cleanupComplete = true;
if (!process.exitCode && (report.crashed || report.pageErrors.length)) {
  report.error = 'The game reported a browser error during shutdown';
  console.error(`Returning player FAILED: ${report.error}`);
  process.exitCode = 1;
}
if (process.exitCode) {
  await checkpoint();
} else {
  report.passed = true;
  await phase('passed');
}
