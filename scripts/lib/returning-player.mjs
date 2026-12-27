/**
 * What validate-returning-player.mjs asks of a game that has come back, kept
 * apart from the script (which opens a browser) so every rule can be tested.
 *
 * A reading is what the running game says of itself, never what storage holds:
 * a restore that fails leaves the old record in place, so storage would agree
 * with itself while the player looked at a new mill.
 */

/** Playwright serializes this function into each new document, including offline reloads. */
export function prepareReturningVisit(page = window) {
  const { localStorage } = page;
  // Only benchmark mode applies ?quality=low. This check needs an ordinary,
  // advancing game, and the first-visit device probe defers to automation.
  if (localStorage.getItem('millos-graphics') === null) {
    localStorage.setItem(
      'millos-graphics',
      JSON.stringify({ state: { graphics: { quality: 'low' } }, version: 7 })
    );
  }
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
  page.__returningPlayerSave = localStorage.getItem('millos-physical-session');
  // Cross-check a stalled cover against long browser tasks. The old trials
  // could spend the last minute of the startup budget inside one task.
  if (page.PerformanceObserver?.supportedEntryTypes?.includes('longtask')) {
    const observer = new page.PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.duration > (page.__returningLongestTask?.duration ?? 0)) {
          page.__returningLongestTask = {
            start: Math.round(entry.startTime),
            duration: Math.round(entry.duration),
          };
        }
      }
    });
    observer.observe({ type: 'longtask', buffered: true });
  }
}

/** Losing Chromium may close the page without ever firing a page crash event. */
export function requireLiveVisit({ connected, closed, crashed }) {
  if (crashed) throw new Error('The page crashed');
  if (!connected) throw new Error('The browser disconnected');
  if (closed) throw new Error('The page closed');
}

/** Serialized by Playwright. Observe the real cover, including its recovery controls. */
export function readReturningStartup(doc = document) {
  const cover = doc.querySelector(
    '[data-millos-loading-cover], [role="dialog"][aria-label="Loading MillOS"]'
  );
  const data = doc.documentElement.dataset;
  const buttons = Array.from(cover?.querySelectorAll('button') ?? [], (button) =>
    button.textContent.trim()
  );
  const open = 'Open loaded scene (slow)';
  const low = 'Use low graphics';
  return {
    covered: !!cover,
    progress: cover?.querySelector('[aria-live]')?.textContent.trim(),
    visibility: doc.visibilityState,
    worldReady: data.millosWorldReady,
    batchesPending: data.millosStaticBatchesPending,
    ready: data.millosStartupReady,
    degraded: data.millosStartupDegraded,
    longestTask: doc.defaultView?.__returningLongestTask,
    // A prepared world can open. Only change quality if it still cannot open.
    action: buttons.includes(open) ? open : buttons.includes(low) ? low : null,
  };
}

/** A stalled renderer may never answer the poll. Enforce the original deadline on the host. */
export async function beforeDeadline(pending, deadline, what) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Timed out waiting for ${what}`)),
      deadline - Date.now()
    );
  });
  try {
    const result = await Promise.race([pending, timeout]);
    // An already resolved promise runs ahead of a timer, even when time is up.
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
    return result;
  } finally {
    clearTimeout(timer);
  }
}

/** Parse `--name=value` options. Unknown ones are refused, so a typo cannot pass quietly. */
export function parseOptions(argv) {
  const options = { url: '', dist: 'dist', out: 'test-results/returning-player', writeSave: '' };
  const names = { url: 'url', dist: 'dist', out: 'out', 'write-save': 'writeSave' };
  for (const argument of argv) {
    const [, name, value] = /^--([a-z-]+)=(.+)$/.exec(argument) ?? [];
    if (!names[name]) throw new Error(`Unknown option "${argument}"`);
    options[names[name]] = value;
  }
  if (options.url && !/^https?:\/\//.test(options.url))
    throw new Error('--url must be an http or https address');
  return options;
}

/** The path a build is served under, read from its own index.html ("/v0.40/"). */
export function deploymentBase(html) {
  const base = /src="([^"]*\/)assets\/main-[^"]+\.js"/.exec(html)?.[1];
  if (!base) throw new Error('This index.html names no application entry');
  return base;
}

/**
 * The Chronicle's own line: "Shift 1 of 27". Null when there is no charter on
 * show. Case-blind, as innerText gives the letters the stylesheet draws.
 */
export function readChronicleShift(text) {
  const [, shift, total] = /\bShift\s+(\d+)\s+of\s+(\d+)\b/i.exec(text) ?? [];
  return total ? { shift: Number(shift), total: Number(total) } : null;
}

const STOCK = ['totalFlourProduced', 'receivedKg', 'wasteKg', 'shippedKg'];
const CLOSED = ['fulfilled', 'cancelled'];
/** Kilograms and minutes are doubles; a save may round the last digits. */
const EPSILON = 0.01;

/**
 * Why a reading is too thin to prove anything. A fresh mill with no charter
 * would "come back" the same whether or not its save was read.
 */
export function thinReading(reading) {
  const problems = [];
  if (!reading?.campaign?.initialized) problems.push('the campaign has not started');
  if (!(reading?.campaign?.elapsedMinutes >= 30))
    problems.push('less than 30 game minutes were played');
  if (!reading?.campaign?.orders?.length) problems.push('there is no order');
  if (!(reading?.stock?.totalFlourProduced > 0)) problems.push('no flour was milled');
  if (!reading?.chronicle) problems.push('no Chronicle charter is signed');
  return problems;
}

/**
 * What a player would find wrong on coming back, in words; empty is a pass.
 * The mill runs on once it is back, so amounts may have grown, but the clock by
 * no more than `minutesAllowed`: beyond that the game made up time it did not play.
 */
export function compareReturn(before, after, { minutesAllowed }) {
  const problems = [];
  const say = (text) => problems.push(text);

  if (!after.campaign.initialized) say('the campaign did not restart');
  const minutes = after.campaign.elapsedMinutes - before.campaign.elapsedMinutes;
  if (
    ![before.campaign.elapsedMinutes, after.campaign.elapsedMinutes, minutesAllowed].every(
      Number.isFinite
    )
  )
    say('the plant clock could not be compared');
  else if (minutes < -EPSILON)
    say(`the plant clock went back ${(-minutes).toFixed(1)} game minutes`);
  else if (minutes > minutesAllowed)
    say(`the plant clock jumped ${minutes.toFixed(1)} game minutes (${minutesAllowed} allowed)`);

  const orders = new Map(after.campaign.orders.map((order) => [order.id, order]));
  for (const order of before.campaign.orders) {
    const now = orders.get(order.id);
    if (!now) {
      say(`order ${order.id} is gone`);
      continue;
    }
    if (!Number.isFinite(now.requiredKg) || now.requiredKg !== order.requiredKg)
      say(`order ${order.id} asks for ${now.requiredKg} kg, not ${order.requiredKg} kg`);
    if (![order.shippedKg, now.shippedKg].every(Number.isFinite))
      say(`order ${order.id} has no reading for deliveries`);
    else if (now.shippedKg < order.shippedKg - EPSILON)
      say(
        `order ${order.id} lost ${(order.shippedKg - now.shippedKg).toFixed(0)} kg of deliveries`
      );
    if (CLOSED.includes(order.status) && now.status !== order.status)
      say(`order ${order.id} was ${order.status} and is now ${now.status}`);
  }
  const active = orders.get(before.campaign.activeOrderId);
  if (
    before.campaign.activeOrderId !== after.campaign.activeOrderId &&
    !(active && CLOSED.includes(active.status))
  )
    say(`the order in hand changed to ${after.campaign.activeOrderId}`);

  if (![before.stock.initialInventoryKg, after.stock.initialInventoryKg].every(Number.isFinite))
    say('the opening stock could not be compared');
  else if (Math.abs(after.stock.initialInventoryKg - before.stock.initialInventoryKg) > EPSILON)
    say('the opening stock is a different mill’s');
  for (const total of STOCK)
    if (
      ![before.stock[total], after.stock[total]].every(Number.isFinite) ||
      after.stock[total] < before.stock[total] - EPSILON
    )
      say(`${total} fell from ${before.stock[total]} to ${after.stock[total]}`);

  if (before.chronicle) {
    const { shift, total } = before.chronicle;
    if (!after.chronicle) say('the Chronicle charter is gone');
    else if (![shift, total, after.chronicle.shift, after.chronicle.total].every(Number.isInteger))
      say('the Chronicle shift could not be compared');
    else if (after.chronicle.total !== total)
      say(`the Chronicle runs ${after.chronicle.total} shifts, not ${total}`);
    else if (after.chronicle.shift < shift || after.chronicle.shift > shift + 1)
      say(`the Chronicle is at shift ${after.chronicle.shift}, not ${shift}`);
  }
  return problems;
}

/** Game minutes the clock can have run: pace is game seconds per real second. */
export const minutesAllowed = (realMs, pace) => Math.ceil((realMs / 1000) * (pace / 60)) + 2;

/**
 * Hold a captured record to what physicalSession.test.ts needs of a fixture
 * before writing it: a whole plant that has been played, from this build.
 */
export function fixtureProblems(raw) {
  let record;
  try {
    record = JSON.parse(raw);
  } catch {
    return ['the record is not JSON'];
  }
  const problems = [];
  if (!Number.isInteger(record?.version)) problems.push('the record has no version');
  if (!(record?.operations?.elapsedMinutes > 0)) problems.push('the record was never played');
  if (!record?.operations?.orders?.length) problems.push('the record has no orders');
  if (!record?.material) problems.push('the record has no stock');
  if (!record?.participants?.length) problems.push('the record has no trucks or forklifts');
  return problems;
}
