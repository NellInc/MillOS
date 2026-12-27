// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { describe, expect, test } from 'vitest';
import { useGraphicsStore } from '../../src/stores/graphicsStore';
import { omitRestore, verifyControl } from '../returning-player-control.mjs';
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
} from './returning-player.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const source = (relative) => readFileSync(path.join(ROOT, relative), 'utf8');

const reading = () => ({
  campaign: {
    initialized: true,
    elapsedMinutes: 90,
    activeOrderId: 'b',
    orders: [
      { id: 'a', status: 'fulfilled', requiredKg: 1000, shippedKg: 1000 },
      { id: 'b', status: 'active', requiredKg: 2000, shippedKg: 500 },
    ],
  },
  stock: {
    totalFlourProduced: 400,
    initialInventoryKg: 9000,
    receivedKg: 100,
    wasteKg: 5,
    shippedKg: 1500,
  },
  chronicle: { shift: 1, total: 27 },
});
/** The mill as it came back, with one thing changed. */
const after = (change) => {
  const next = reading();
  change?.(next);
  return compareReturn(reading(), next, { minutesAllowed: 10 });
};

test('an ordinary first visit starts on Low and a reload keeps the player’s choices and save', () => {
  const { window } = new JSDOM('', { url: 'https://example.test/v0.40/?quality=low' });
  try {
    const { name, version, merge } = useGraphicsStore.persist.getOptions();
    prepareReturningVisit(window);
    const initial = JSON.parse(window.localStorage.getItem(name));
    expect(merge(initial?.state, useGraphicsStore.getState()).graphics.quality).toBe('low');
    expect(initial.version).toBe(version);
    expect(window.__returningPlayerSave).toBeNull();

    const choice = JSON.stringify({ version, state: { graphics: { quality: 'high' } } });
    const save = JSON.stringify(reading());
    window.localStorage.setItem(name, choice);
    window.localStorage.setItem('millos-physical-session', save);
    prepareReturningVisit(window);
    expect(window.localStorage.getItem(name)).toBe(choice);
    expect(window.__returningPlayerSave).toBe(save);
    expect(window.localStorage.getItem('millos-physical-session')).toBe(save);
  } finally {
    window.close();
  }
});

describe('a mill that came back whole', () => {
  test('passes unchanged, and after it has run on', () => {
    expect(after()).toEqual([]);
    expect(
      after((mill) => {
        mill.campaign.elapsedMinutes += 9;
        mill.campaign.orders[1].shippedKg += 300;
        mill.stock.shippedKg += 300;
        mill.stock.totalFlourProduced += 40;
        mill.chronicle.shift += 1;
      })
    ).toEqual([]);
    // The order in hand may be delivered, and the next one taken up.
    expect(
      after((mill) => {
        Object.assign(mill.campaign.orders[1], { status: 'fulfilled', shippedKg: 2000 });
        mill.campaign.orders.push({ id: 'c', status: 'active', requiredKg: 5, shippedKg: 0 });
        mill.campaign.activeOrderId = 'c';
      })
    ).toEqual([]);
  });
});

describe('a mill that did not', () => {
  test.each([
    ['a new game', (mill) => (mill.campaign.elapsedMinutes = 0), /clock went back 90/],
    ['time it did not play', (mill) => (mill.campaign.elapsedMinutes += 11), /clock jumped 11/],
    ['a clock that cannot be read', (mill) => (mill.campaign.elapsedMinutes = NaN), /clock/],
    ['no active campaign', (mill) => (mill.campaign.initialized = false), /campaign/],
    ['a missing delivery count', (mill) => delete mill.campaign.orders[1].shippedKg, /deliveries/],
    ['a missing starting stock', (mill) => delete mill.stock.initialInventoryKg, /opening stock/],
    ['a missing shift', (mill) => delete mill.chronicle.shift, /shift/],
    ['a lost order', (mill) => mill.campaign.orders.shift(), /order a is gone/],
    ['a changed order', (mill) => (mill.campaign.orders[1].requiredKg = 1), /asks for 1 kg/],
    ['lost deliveries', (mill) => (mill.campaign.orders[1].shippedKg = 0), /lost 500 kg/],
    ['a reopened order', (mill) => (mill.campaign.orders[0].status = 'active'), /was fulfilled/],
    ['another order in hand', (mill) => (mill.campaign.activeOrderId = 'a'), /order in hand/],
    ['another mill’s stock', (mill) => (mill.stock.initialInventoryKg = 1), /opening stock/],
    ['less flour', (mill) => (mill.stock.totalFlourProduced = 0), /totalFlourProduced fell/],
    ['a stock figure missing', (mill) => delete mill.stock.shippedKg, /shippedKg fell/],
    ['no charter', (mill) => (mill.chronicle = null), /charter is gone/],
    ['another charter', (mill) => (mill.chronicle.total = 63), /runs 63 shifts/],
    ['shifts it did not play', (mill) => (mill.chronicle.shift = 3), /at shift 3/],
  ])('says so: %s', (_what, change, words) => {
    const problems = after(change);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(words);
  });
});

describe('a reading that would prove nothing', () => {
  test('is refused before the reload', () => {
    expect(thinReading(reading())).toEqual([]);
    expect(thinReading(null)).toHaveLength(5);
    const fresh = reading();
    fresh.campaign.elapsedMinutes = 3;
    fresh.stock.totalFlourProduced = 0;
    fresh.chronicle = null;
    expect(thinReading(fresh)).toHaveLength(3);
  });
});

describe('a visit interrupted while the loading cover is up', () => {
  const live = { connected: true, closed: false, crashed: false };

  test('allows an open page to keep loading', () => {
    expect(() => requireLiveVisit(live)).not.toThrow();
  });

  test('recovers the first-visit stall through Low and never presses Reload', () => {
    const { window } = new JSDOM(`
      <div data-millos-loading-cover>
        <div aria-live="polite">Settling the animation · 0 of 45 frames on time</div>
        <button>Reload</button>
        <button>Use low graphics</button>
      </div>`);
    try {
      const doc = window.document;
      const cover = doc.querySelector('[data-millos-loading-cover]');
      expect(readReturningStartup(doc)).toMatchObject({
        covered: true,
        action: 'Use low graphics',
        progress: expect.stringContaining('0 of 45'),
      });
      cover.insertAdjacentHTML('beforeend', '<button>Open loaded scene (slow)</button>');
      expect(readReturningStartup(doc).action).toBe('Open loaded scene (slow)');
      cover.innerHTML = '<button>Reload</button>';
      expect(readReturningStartup(doc)).toMatchObject({ covered: true, action: null });
      cover.remove();
      expect(readReturningStartup(doc).covered).toBe(false);
    } finally {
      window.close();
    }
  });

  test('stops a startup poll even when the renderer no longer answers', async () => {
    await expect(
      beforeDeadline(new Promise(() => {}), Date.now() + 10, 'the game to open')
    ).rejects.toThrow('Timed out waiting for the game to open');
  });

  test('a late reply cannot beat an already expired startup timer', async () => {
    await expect(
      beforeDeadline(Promise.resolve(true), Date.now() - 5, 'the game to open')
    ).rejects.toThrow('Timed out waiting for the game to open');
  });

  test.each([
    [{ connected: false, closed: true }, /browser disconnected/],
    [{ closed: true }, /page closed/],
    [{ crashed: true }, /page crashed/],
  ])('reports %j immediately instead of a game timeout', (change, reason) => {
    expect(() => requireLiveVisit({ ...live, ...change })).toThrow(reason);
  });
});

describe('the browser control for physical restore', () => {
  test('removes the one install call from the actual entry and rejects a missing call', () => {
    const original = source('src/main.tsx');
    const changed = omitRestore(original);
    expect(changed).not.toContain('installPhysicalSession();');
    expect(() => omitRestore(changed)).toThrow();
    expect(() => omitRestore(original + original)).toThrow();
  });

  test('only accepts an actual clock reset after play alongside two passing reloads', () => {
    const clean = { crashed: false, pageErrors: [], cleanupComplete: true };
    const normal = {
      code: 0,
      report: {
        ...clean,
        passed: true,
        steps: ['online', 'offline'].map((label) => ({
          label,
          before: reading(),
          after: reading(),
          minutesAllowed: 2,
          problems: [],
        })),
      },
    };
    const before = reading();
    const reset = reading();
    reset.campaign.elapsedMinutes = 0;
    reset.stock.totalFlourProduced = 0;
    const problems = compareReturn(before, reset, { minutesAllowed: 2 });
    const disabled = {
      code: 1,
      report: {
        ...clean,
        passed: false,
        phase: 'online: reload',
        error: 'online: ' + problems.join('; '),
        steps: [{ label: 'online', before, after: reset, minutesAllowed: 2, problems }],
      },
    };
    expect(() => verifyControl(normal, disabled)).not.toThrow();
    expect(() => verifyControl(normal, normal)).toThrow();
    for (const change of [
      { crashed: true },
      { pageErrors: ['late error'] },
      { cleanupComplete: false },
      { steps: [] },
      { error: 'Timed out' },
      { phase: 'first visit' },
    ]) {
      expect(() =>
        verifyControl(normal, { ...disabled, report: { ...disabled.report, ...change } })
      ).toThrow();
    }
    for (const [minutes, flour] of [
      [89, 0],
      [0, 400],
    ]) {
      reset.campaign.elapsedMinutes = minutes;
      reset.stock.totalFlourProduced = flour;
      const step = disabled.report.steps[0];
      step.problems = compareReturn(before, reset, step);
      disabled.report.error = 'online: ' + step.problems.join('; ');
      expect(() => verifyControl(normal, disabled)).toThrow();
    }
    reset.campaign.elapsedMinutes = 0;
    reset.stock.totalFlourProduced = 0;
    disabled.report.steps[0].problems = problems;
    disabled.report.error = 'online: ' + problems.join('; ');
    expect(() => verifyControl(normal, disabled)).not.toThrow();
    normal.report.steps.pop();
    expect(() => verifyControl(normal, disabled)).toThrow();
  });
});

describe('small readers', () => {
  test('the clock may run for the time that passed, at the pace set', () => {
    expect(minutesAllowed(60_000, 30)).toBe(32);
    expect(minutesAllowed(0, 120)).toBe(2);
  });

  test('options', () => {
    expect(parseOptions([])).toMatchObject({ url: '', dist: 'dist', writeSave: '' });
    expect(parseOptions(['--url=https://millos.net/v0.40/?a=1', '--write-save=x.json'])).toEqual({
      url: 'https://millos.net/v0.40/?a=1',
      dist: 'dist',
      out: 'test-results/returning-player',
      writeSave: 'x.json',
    });
    expect(() => parseOptions(['--write-saves=x'])).toThrow('Unknown option');
    expect(() => parseOptions(['--url=millos.net'])).toThrow('http');
  });

  test('the path a build is served under', () => {
    expect(deploymentBase('<script src="/v0.40/assets/main-ab.js"></script>')).toBe('/v0.40/');
    expect(deploymentBase('<script src="/assets/main-ab.js"></script>')).toBe('/');
    expect(() => deploymentBase('<p>')).toThrow('no application entry');
  });

  test('the Chronicle’s shift', () => {
    expect(readChronicleShift('Policy\nShift 4 of 27\nUpkeep')).toEqual({ shift: 4, total: 27 });
    expect(readChronicleShift('SHIFT 12 OF 63')).toEqual({ shift: 12, total: 63 });
    expect(readChronicleShift('Sign the charter')).toBeNull();
  });
});

// The script reads the running app, so each name it uses is checked against the
// app's own source. A renamed button would otherwise look like a broken save.
describe('what the script expects of the app', () => {
  test.each([
    ['src/components/chronicle/ChronicleOverview.messages.ts', ["m7: 'Shift'", "m8: 'of'"]],
    ['src/components/chronicle/CharterScreen.messages.ts', ["'Sign the charter'"]],
    ['src/components/chronicle/ChronicleEventHost.messages.ts', ["'Think it over'"]],
    ['src/simulation/pace.messages.ts', ["'Standard, 1x'", "'Fastest, 4x'"]],
    [
      'src/agent/adapters/runtime/runtimeProjection.ts',
      ['initialInventoryKg:', 'totalFlourProduced:', 'elapsedMinutes:', 'activeOrderId:'],
    ],
    ['src/stores/storage.ts', ["PHYSICAL_SESSION_KEY = 'millos-physical-session'"]],
  ])('%s', (file, words) => {
    const text = source(file);
    for (const word of words) expect(text).toContain(word);
  });
});

describe('a record fit to be a fixture', () => {
  const saves = 'src/utils/__tests__/fixtures/physical-saves';
  test('is one like the live saves already kept', () => {
    const live = readdirSync(path.join(ROOT, saves)).filter((name) =>
      /bb193231.*\.json$/.test(name)
    );
    expect(live.length).toBeGreaterThan(0);
    for (const name of live) expect(fixtureProblems(source(`${saves}/${name}`))).toEqual([]);
  });
  test('is not an empty or broken one', () => {
    expect(fixtureProblems('{')).toEqual(['the record is not JSON']);
    expect(fixtureProblems('{}')).toHaveLength(5);
    expect(existsSync(path.join(ROOT, saves))).toBe(true);
  });
});
