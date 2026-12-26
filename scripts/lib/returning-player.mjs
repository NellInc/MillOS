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

  const minutes = after.campaign.elapsedMinutes - before.campaign.elapsedMinutes;
  if (!(minutes >= -EPSILON))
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
    if (now.requiredKg !== order.requiredKg)
      say(`order ${order.id} asks for ${now.requiredKg} kg, not ${order.requiredKg} kg`);
    if (now.shippedKg < order.shippedKg - EPSILON)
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

  if (Math.abs(after.stock.initialInventoryKg - before.stock.initialInventoryKg) > EPSILON)
    say('the opening stock is a different mill’s');
  for (const total of STOCK)
    if (!(after.stock[total] >= before.stock[total] - EPSILON))
      say(`${total} fell from ${before.stock[total]} to ${after.stock[total]}`);

  if (before.chronicle) {
    const { shift, total } = before.chronicle;
    if (!after.chronicle) say('the Chronicle charter is gone');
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
