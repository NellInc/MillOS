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
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import console from 'node:console';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { acquireCaptureLock } from './lib/capture-lock.mjs';
import { platformGpuArgs, withChromeLeakGuard } from './lib/chrome-launch-args.mjs';
import {
  compareReturn,
  deploymentBase,
  fixtureProblems,
  minutesAllowed,
  parseOptions,
  readChronicleShift,
  thinReading,
} from './lib/returning-player.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const options = parseOptions(process.argv.slice(2));
const outDir = path.resolve(root, options.out);
const hosted = process.env.GITHUB_ACTIONS === 'true';
const STARTUP_MS = 5 * 60_000;
const PLAY_MS = 4 * 60_000;
const PLAYED_MINUTES = 60;

const report = { passed: false, phase: 'start', steps: [], pageErrors: [], crashed: false };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const phase = (name) => {
  report.phase = name;
  console.log(`Returning player: ${name}`);
};

async function waitUntil(what, ms, check) {
  const deadline = Date.now() + ms;
  for (;;) {
    if (report.crashed) throw new Error(`The page crashed while waiting for ${what}`);
    const value = await check();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
    await sleep(1000);
  }
}

/** The cover gone and the interface up; a slow machine is let in by the slow door. */
const waitForPlay = (page) =>
  waitUntil('the game to open', STARTUP_MS, async () => {
    const slowDoor = page.getByRole('button', { name: 'Open loaded scene (slow)' });
    if (await slowDoor.isVisible().catch(() => false)) {
      report.slowDoor = true;
      await slowDoor.click({ timeout: 10_000 }).catch(() => {});
    }
    const covered = await page
      .evaluate(() => !!document.querySelector('[aria-label="Loading MillOS"]'))
      .catch(() => true);
    return !covered && (await page.getByTestId('game-interface').isVisible());
  });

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
  phase(`${label}: reload`);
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
  await page.screenshot({ path: path.join(outDir, `${label}.png`) }).catch(() => {});
  if (problems.length) throw new Error(`${label}: ${problems.join('; ')}`);
}

/** The mill as it is left: read last, so the reload follows at once. */
async function readBefore(page) {
  const chronicle = await readChronicle(page);
  const plant = await readPlant(page);
  if (!plant) throw new Error('The plant did not answer');
  return { ...plant, chronicle: chronicle.unsigned ? null : chronicle };
}

const lock = await acquireCaptureLock('returning-player', { root });
let browser, server, page;
try {
  await mkdir(outDir, { recursive: true });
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
  // The low tier: this asks about the save, not about the picture.
  const url = new URL(address);
  url.searchParams.set('quality', 'low');

  phase('browser');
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
  await context.addInitScript(() => {
    if (!localStorage.getItem('millos-audio')) {
      localStorage.setItem(
        'millos-audio',
        JSON.stringify({ version: 2, muted: true, volume: 0, musicEnabled: false, musicVolume: 0 })
      );
      localStorage.setItem(
        'millos-ui',
        JSON.stringify({ state: { hasSeenIntro: true }, version: 1 })
      );
    }
    // The record as this load finds it, before the game writes another.
    window.__returningPlayerSave = localStorage.getItem('millos-physical-session');
  });
  page = await context.newPage();
  page.on('crash', () => (report.crashed = true));
  page.on('pageerror', (error) => report.pageErrors.push(String(error)));

  phase('first visit');
  await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 180_000 });
  await waitForPlay(page);
  await pressIfShown(page, /^Close$/, 8000);

  phase('sign a charter');
  await openPanel(page, 'chronicle');
  const sign = page.getByRole('button', { name: /^Sign the charter/ }).first();
  await sign.scrollIntoViewIfNeeded({ timeout: 20_000 });
  await sign.click({ timeout: 20_000 });
  await pressIfShown(page, 'Think it over', 4000);
  await pressIfShown(page, 'Close sidebar panel');

  phase('play');
  await openPanel(page, 'overview');
  await page
    .getByRole('button', { name: /^Fastest, 4x/ })
    .first()
    .click({ timeout: 20_000 });
  await waitUntil(`${PLAYED_MINUTES} game minutes`, PLAY_MS, async () => {
    await pressIfShown(page, 'Think it over', 200);
    return (await readPlant(page))?.campaign.elapsedMinutes >= PLAYED_MINUTES;
  });
  await page
    .getByRole('button', { name: /^Standard, 1x/ })
    .first()
    .click({ timeout: 20_000 });
  await pressIfShown(page, 'Close sidebar panel');

  const first = await readBefore(page);
  const thin = thinReading(first);
  if (thin.length) throw new Error(`Nothing to compare: ${thin.join('; ')}`);
  await comeBack(page, 'online', first);
  const saved = await page.evaluate(() => window.__returningPlayerSave);
  const unfit = fixtureProblems(saved);
  if (unfit.length) throw new Error(`The game's own save: ${unfit.join('; ')}`);

  // This load went through the service worker, so everything it used is kept.
  phase('wait for the offline copy');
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

  if (options.writeSave) {
    const target = path.resolve(root, options.writeSave);
    // 'wx': a fixture is evidence of one build, so an old one is never written over.
    await writeFile(target, saved, { flag: 'wx' });
    report.save = target;
    console.log(`Save written: ${target}`);
  }
  report.passed = true;
  phase('passed');
} catch (error) {
  report.error = error instanceof Error ? error.message : String(error);
  console.error(`Returning player FAILED: ${report.error}`);
  await page?.screenshot({ path: path.join(outDir, 'failed.png') }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => {});
  await server?.close().catch(() => {});
  await writeFile(path.join(outDir, 'result.json'), `${JSON.stringify(report, null, 2)}\n`).catch(
    () => {}
  );
  await lock.release();
}
