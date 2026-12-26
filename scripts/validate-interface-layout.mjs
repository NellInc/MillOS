#!/usr/bin/env node
/**
 * Does the interface fit its screen? This draws the interface alone, without
 * the 3D world, in every state that crowds it, on every kind of screen and in
 * both languages. It names every two parts that meet, every part that leaves
 * the screen and every text cut short, and ends with exit code 1 if there are
 * any (2 if something could not be measured).
 *
 *   npm run validate:layout [-- --screens=phone,upright --states=stop+both,tour \
 *     --lang=en|pt-BR|all --pages=6 --pictures --out=test-results/interface-layout]
 *
 * It keeps a picture of every finding, and of every state with --pictures.
 * --build-only stops once the page is built, and --page=<folder> measures a
 * page built before, so another machine can do the browser's part.
 *
 * Run it after a change to src/index.css or to a card, a notice, a panel or the
 * status bar. The states are set through the stores, not by playing: it shows
 * where things stand, not whether they come at the right time (that is
 * playtest:surfaces, on a real build), and emulated touch is not a phone in the
 * hand. What a small screen has no room for waits out of sight by design; those
 * are listed as "waiting" and are not findings.
 *
 * Headless and silent. It takes the repository's capture lock for the browser.
 */
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { acquireCaptureLock } from './lib/capture-lock.mjs';
import { withChromeLeakGuard } from './lib/chrome-launch-args.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const options = { screens: '', states: '', lang: 'all', pages: '', page: '', out: '' };
const flags = { pictures: false, 'build-only': false };
for (const argument of process.argv.slice(2)) {
  const [, name, value] = /^--([a-z-]+)(?:=(.+))?$/.exec(argument) ?? [];
  if (name in flags && value === undefined) flags[name] = true;
  else if (name in options && value !== undefined) options[name] = value;
  else throw new Error(`Unknown option "${argument}"`);
}
const outDir = path.resolve(ROOT, options.out || 'test-results/interface-layout');

/** [width, height, interface scale in percent, safe-area insets]. */
const NOTCH = { top: 0, right: 47, bottom: 21, left: 47 };
const SCREENS = {
  // A phone held sideways.
  phone: {
    touch: true,
    sizes: [
      [932, 380, 100, NOTCH],
      [844, 390, 100],
      [844, 390, 150],
      [844, 340, 100, NOTCH],
      [844, 340, 150],
      [740, 360, 100],
      [667, 320, 100],
    ],
  },
  // A phone or a small tablet held upright.
  upright: {
    touch: true,
    sizes: [
      [744, 1133, 100],
      [390, 844, 100],
      [390, 844, 150],
      [390, 664, 100],
      [390, 664, 150],
      [360, 640, 100],
    ],
  },
  tablet: {
    touch: true,
    sizes: [
      [1133, 744, 100],
      [1133, 744, 150],
      [1024, 768, 100],
      [820, 1180, 100],
      [820, 1180, 150],
      [768, 1024, 100],
    ],
  },
  // A small window on a computer.
  window: {
    sizes: [
      [700, 800, 100],
      [700, 800, 150],
      [800, 700, 150],
      [683, 768, 100],
      [683, 650, 100],
      [683, 384, 100],
      [390, 844, 100],
      [390, 844, 150],
    ],
  },
  laptop: {
    sizes: [
      [1180, 820, 100],
      [1024, 768, 100],
      [1024, 768, 150],
      [960, 950, 100],
      [800, 900, 100],
    ],
  },
  desktop: {
    sizes: [
      [1920, 1080, 100],
      [1440, 900, 100],
      [1366, 650, 100],
      [1280, 720, 100],
      [1280, 720, 125],
      [1280, 720, 150],
      [1280, 480, 100],
    ],
  },
};

/**
 * What can stand on the screen together. `both` is the partner's question and
 * the last result, `line` an announcement, `stop` the forklifts' stop,
 * `facility` the whole plant's, `companion` the team's agreement card, `season`
 * the notice of a season that plays itself, `target` the open Target card,
 * `map` the walker's map, `way` the directions to a chosen place, `loaf` the bakery's
 * prompt, `pause` a named pause, `inspector` a picked machine's, `decision` and
 * `ending` the Chronicle's, `workspace` a panel opened from the dock, `sheet` the
 * same in a small layout.
 */
const STATES = [
  'plain both line line+both line+guide',
  'stop stop+both stop+both+line drill drill+both drill+both+line facility facility+both',
  'both+guide stop+guide stop+both+guide drill+both+guide',
  'inspector line+inspector both+inspector both+line+inspector pause+both+inspector',
  'stop+inspector stop+both+inspector facility+inspector drill+both+inspector',
  'map+inspector way+both+inspector stop+map+inspector guide+inspector tour+inspector',
  'target+both+inspector season+both+inspector',
  'stop+map map+both stop+map+both',
  'way way+both way+both+line stop+way+both drill+way loaf loaf+both loaf+both+line',
  'pause pause+both pause+line pause+map',
  'decision decision+both decision+line stop+decision drill+decision',
  'ending ending+both ending+line',
  'stop+menu stop+both+menu stop+bell',
  'season+both stop+season+both',
  'companion companion+both companion+season stop+companion stop+companion+season',
  'line+workspace stop+workspace stop+both+line+workspace drill+both+workspace',
  'guide+workspace both+guide+workspace stop+guide+workspace target+both+workspace',
  'sheet both+line+sheet stop+both+line+sheet way+both+line+sheet decision+line+sheet',
  'tour both+tour stop+tour stop+both+tour',
  'target target+both stop+target+both',
  'forklift+both stop+forklift stop+forklift+both',
].flatMap((row) => row.split(' '));

/** Every part that must keep clear of the others. */
const PARTS = {
  title: '[data-testid="emergency-banner"] > div',
  guidance: '[data-testid="emergency-banner"] + div > div',
  release: '[data-testid="emergency-banner"] + div > button',
  question: '[data-question-id]',
  result: '[data-testid="hud-result"]',
  line: '[data-pa-line] > div',
  caption: '[data-safety-offset] > div',
  player: '[data-music-player]',
  clock: '[data-compact-hud] [data-testid="hud-clock"]',
  bell: '[data-compact-hud] [data-notification-bell]',
  goal: '[data-testid="hud-upright-goal"]',
  bar: 'header[role="banner"]:not([data-compact-hud])',
  dock: '#navigation-dock',
  menu: '#navigation-dock [role="menu"]',
  pad: '[class~="size-[144px]"]',
  drive: '[data-walk-buttons]',
  views: '[data-view-buttons]',
  target: '[data-target-tracker="launcher"]',
  tracker: '[data-target-tracker="card"]',
  forklift: '#forklift-inspector',
  guide: '[data-shift-guide]',
  sidebar: '[data-context-sidebar]',
  map: '[data-map-on-foot], [data-walk-map]',
  way: '[data-walk-guide]',
  loaf: '[data-loaf-prompt]',
  decision: '[data-chronicle-card] > div',
  season: '[data-season-notice]',
  companion: '[data-agreement-companion]',
  'sheet title': 'aside[aria-modal="true"] > div > div:first-child span',
  'sheet close': 'aside[aria-modal="true"] > div > div:first-child > button',
  'sheet body': 'aside[aria-modal="true"] > div > div:last-child',
};

/**
 * What a word of a state brings on the screen. At every size at least one state must
 * show it (or have it wait): the Inspector's states once measured a screen without one.
 */
const SHOWS = {
  both: ['question'],
  stop: ['title'],
  drill: ['title'],
  facility: ['title'],
  line: ['line', 'caption'],
  guide: ['guide'],
  tour: ['guide'],
  inspector: ['sidebar'],
  workspace: ['sidebar'],
  forklift: ['forklift'],
  companion: ['companion'],
  season: ['season'],
  target: ['tracker'],
  map: ['map'],
  way: ['way'],
  loaf: ['loaf'],
  pause: ['clock'],
  decision: ['decision'],
  ending: ['decision'],
  menu: ['menu'],
  sheet: ['sheet title'],
};

const list = (text, known, what) => {
  const chosen = text ? text.split(',') : known;
  const unknown = chosen.filter((name) => !known.includes(name));
  if (unknown.length) throw new Error(`Unknown ${what}: ${unknown.join(', ')}`);
  return chosen;
};
const screens = list(options.screens, Object.keys(SCREENS), 'screens');
const states = list(options.states, STATES, 'states');
const languages =
  options.lang === 'all' ? ['en', 'pt-BR'] : list(options.lang, ['en', 'pt-BR'], 'language');

/** The interface's own code and styles, bundled into `folder`. */
async function buildPage(folder) {
  const require = createRequire(import.meta.url);
  const { default: postcss } = await import('postcss');
  const { default: tailwindcss } = await import('@tailwindcss/postcss');
  // The esbuild that Vite brings.
  const { build } = createRequire(require.resolve('vite/package.json'))('esbuild');
  await rm(folder, { recursive: true, force: true });
  await mkdir(folder, { recursive: true });
  await build({
    entryPoints: { page: path.join(ROOT, 'scripts/lib/interface-layout-page.mjs') },
    outdir: folder,
    bundle: true,
    format: 'esm',
    splitting: true,
    minify: true,
    target: 'es2022',
    jsx: 'automatic',
    logLevel: 'error',
    legalComments: 'none',
    external: ['/textures/*'],
    loader: { '.b64': 'text', '.css': 'empty', '.glsl': 'text' },
    define: {
      'import.meta.env': JSON.stringify({
        BASE_URL: '/',
        DEV: false,
        MODE: 'production',
        PROD: true,
        SSR: false,
      }),
      'process.env.NODE_ENV': '"production"',
      __APP_VERSION__: '"0"',
      __BUILD_ID__: '"layout"',
    },
    plugins: [
      {
        name: 'as-vite-reads-them',
        setup(bundle) {
          bundle.onResolve({ filter: /\?raw$/ }, ({ path: file, resolveDir }) => ({
            path: path.resolve(resolveDir, file.replace(/\?raw$/, '')),
            namespace: 'raw',
          }));
          bundle.onLoad({ filter: /.*/, namespace: 'raw' }, ({ path: file }) => ({
            contents: readFileSync(file, 'utf8'),
            loader: 'text',
          }));
          bundle.onResolve({ filter: /^@\// }, ({ path: file, kind }) =>
            bundle.resolve(`./${file.slice(2)}`, { resolveDir: ROOT, kind })
          );
        },
      },
    ],
  });
  const from = path.join(ROOT, 'src/index.css');
  const styles = await postcss([tailwindcss({ base: ROOT })]).process(await readFile(from), {
    from,
  });
  const fonts = [...new Set(styles.css.match(/[\w./-]*assets\/fonts\/[\w-]+\.woff2/g) ?? [])];
  let css = styles.css;
  for (const font of fonts) {
    const file = path.basename(font);
    await writeFile(
      path.join(folder, file),
      await readFile(path.join(ROOT, 'src/assets/fonts', file))
    );
    css = css.replaceAll(font, `/${file}`);
  }
  await writeFile(path.join(folder, 'page.css'), css);
  await writeFile(
    path.join(folder, 'index.html'),
    `<!doctype html><html lang="en" class="dark"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<link rel="stylesheet" href="/page.css">
<style>html,body{margin:0;height:100%;overflow:hidden;background:linear-gradient(#9fb7c9,#5d5a4e)}#root{position:fixed;inset:0}</style>
</head><body><div id="root"></div><script type="module" src="/page.js"></script></body></html>`
  );
}

const TYPES = { css: 'text/css', html: 'text/html', js: 'text/javascript', woff2: 'font/woff2' };
async function serve(folder) {
  const server = createServer(async (request, response) => {
    const name = path.basename(new URL(request.url, 'http://page').pathname) || 'index.html';
    const file = path.join(folder, name);
    if (!existsSync(file)) return response.writeHead(404).end();
    const type = TYPES[name.split('.').pop()] ?? 'application/octet-stream';
    return response.writeHead(200, { 'content-type': type }).end(await readFile(file));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return server;
}

// ---- What runs in the page ----

/** Before the page's own code: silence, a returning player, and slow timers held. */
function prepare() {
  const saved = (name, value) => localStorage.setItem(name, JSON.stringify(value));
  saved('millos-audio', { version: 2, muted: true, volume: 0, musicEnabled: false });
  saved('millos-ui', { state: { hasSeenIntro: true, playUpright: true }, version: 1 });
  const { setTimeout: start, clearTimeout: stop } = window;
  const held = new Map();
  let last = -1000;
  // What would leave by itself after a few seconds stays until the next state.
  // The opening's ten quiet seconds end the same way, before the first state.
  window.setTimeout = (run, ms, ...rest) => {
    if (!(ms >= 3500 && ms < 200_000)) return start(run, ms, ...rest);
    last -= 1;
    held.set(last, () => run(...rest));
    return last;
  };
  window.clearTimeout = (id) => {
    if (!held.delete(id)) stop(id);
  };
  window.endHeldTimers = () => {
    const all = [...held.values()];
    held.clear();
    all.forEach((run) => run());
  };
}

/** Closes what the last state opened, and sets the interface's scale. */
function clear(scale) {
  const { mobile, selectForklift, selectMachine, simulation, ui, walkTo } = window.layoutCheck;
  const press = (selector) => document.querySelector(selector)?.click();
  document.documentElement.style.fontSize = scale === 100 ? '' : `${scale}%`;
  dispatchEvent(new Event('resize'));
  press('#navigation-dock [aria-expanded="true"]');
  if (document.querySelector('[data-notifications-header]')) press('[data-notification-bell]');
  [...document.querySelectorAll('[data-context-sidebar] button[aria-label]')]
    .find((button) => /close|fechar/i.test(button.getAttribute('aria-label')))
    ?.click();
  press('[data-shift-guide="tour"] [data-tour-heading] button');
  selectMachine(null);
  selectForklift(null);
  mobile.setState({ mobilePanelVisible: false });
  ui.setState({ fpsMode: false });
  simulation.getState().releaseClock('restoreFailed');
  walkTo(null);
  window.endHeldTimers();
}

/** Sets one state: the parts of its name, as STATES describes them. */
function stage(parts) {
  const check = window.layoutCheck;
  const has = (...names) => names.some((name) => parts.includes(name));
  const inPortuguese = document.documentElement.lang.startsWith('pt');
  check.workplace.setState(({ workplace }) => ({
    workplace: {
      ...workplace,
      mode: has('companion', 'season') ? 'game' : 'review',
      phase: has('companion', 'season') ? 'deliberating' : 'idle',
    },
  }));
  check.autoplay.setState({ running: has('season') });
  check.safety.setState({ forkliftEmergencyStop: has('stop') });
  check.simulation.setState(({ celebrations }) => ({
    emergencyActive: has('drill', 'facility'),
    emergencyDrillMode: has('drill'),
    emergencyMachineId: has('drill') ? 'DRILL' : has('facility') ? 'E-STOP' : null,
    clockHolds: [],
    celebrations: { ...celebrations, milestoneQueue: [] },
  }));
  check.announcements.setState({
    announcements: [],
    lastAnnouncementTime: {},
    mode: 'focused',
    captionsEnabled: true,
  });
  check.ui.setState({
    alerts: [],
    hasSeenIntro: true,
    journeyVisible: has('guide'),
    fpsMode: has('map', 'way', 'loaf'),
    showMiniMap: has('map', 'way'),
  });
  if (has('way', 'loaf')) check.walkTo(has('loaf') ? 'bakery' : 'hall');
  if (has('pause')) check.simulation.getState().holdClock('restoreFailed');
  const { shift } = check.unsigned;
  check.chronicle.setState({
    chronicle: has('decision')
      ? {
          ...check.unsigned,
          status: 'active',
          pendingEvents: [
            {
              instanceId: 'layout',
              eventId: check.longestEvent,
              appearedShift: shift,
              lapsesShift: shift + 3,
            },
          ],
        }
      : { ...check.unsigned, ...(has('ending') && { status: 'ended' }) },
    deferredPrompts: [],
    endingDue: false,
    endingOpen: has('ending'),
  });
  check.ai.setState({ showProductionTarget: has('target') });
  check.selectMachine(has('inspector') ? 'rm-101' : null);
  check.selectForklift(
    has('forklift')
      ? { id: 'forklift-1', position: [0, 0, 0], rotation: 0, status: 'moving', cargo: 'pallet' }
      : null
  );
  check.proposals.getState().reset();
  if (has('both')) {
    check.proposals.getState().setDelegation('commitment', 'ask');
    check.campaign.getState().resetCampaign();
    const { orders } = check.campaign.getState();
    check.campaign.setState({
      elapsedMinutes: 100,
      orders: orders.slice(1),
      activeOrderId: orders[1].id,
    });
    check.stepPartnerProposals({
      qualityOf: () => 99,
      wearPace: () => 0,
      wearMultiplier: 1,
      qualityPenalty: 0,
    });
    check.ui.setState({ alerts: [] });
    check.simulation.getState().triggerCelebration('order_fulfilled', {
      value: 18000,
      customer: "Riverside Bakers' Cooperative",
      lateMinutes: 750,
      offSpecKg: 18000,
    });
  }
  if (has('line')) {
    const urgent = has('stop', 'drill', 'facility');
    check.announcements.getState().addAnnouncement({
      type: urgent ? 'emergency' : 'info',
      channel: urgent ? 'safety' : 'operational',
      priority: urgent ? 0 : 2,
      cooldownMs: 0,
      message: inPortuguese
        ? 'Simulado encerrado antes da hora. A linha espera ser religada.'
        : 'Drill stopped early. The line waits for a restart.',
    });
  }
  if (has('tour')) dispatchEvent(new CustomEvent('millos:replay-getting-started'));
  dispatchEvent(new Event('resize'));
}

/** Opens what only a press opens. */
function open(parts) {
  const press = (selector) => document.querySelector(selector).click();
  if (parts.includes('menu')) press('#navigation-dock [aria-haspopup="menu"]');
  if (parts.includes('workspace') || parts.includes('sheet'))
    press('button[data-dock-mode="safety"]');
  // The map's own keys: the first place on its list, and the map away again.
  if (parts.includes('way')) {
    dispatchEvent(new KeyboardEvent('keydown', { code: 'BracketRight', key: ']' }));
    window.layoutCheck.ui.setState({ showMiniMap: false });
  }
  if (!parts.includes('bell')) return;
  window.layoutCheck.ui.getState().addAlert({
    id: 'layout-check',
    type: 'warning',
    title: 'R.M. 101',
    message: 'R.M. 101',
    timestamp: new Date(),
    acknowledged: false,
  });
  press('[data-notification-bell]');
}

/** Where every part stands: which meet, are cut, leave the screen or wait. */
function measure(selectors) {
  const seen = {};
  const cut = new Set();
  const off = new Set();
  const waiting = new Set();
  const { innerHeight: high, innerWidth: wide } = window;
  // Compact layouts put what the game says in one column, which clips.
  const column = document.querySelector('[data-upright-stack]');
  const clip =
    getComputedStyle(column).overflowX === 'hidden' ? column.getBoundingClientRect() : null;
  const inColumn = (element) => {
    if (!column.contains(element)) return false;
    for (let node = element; node !== column; node = node.parentElement)
      if (getComputedStyle(node).position === 'fixed') return false;
    return true;
  };
  // An open sheet makes the rest inert and covers it. What is painted over it all the
  // same counts, and only the pile under a point tells, with everything woken for it.
  const sheet = document.querySelector('aside[aria-modal="true"]');
  const overSheet = (element) => {
    if (!sheet) return false;
    const { left, top, right, bottom } = element.getBoundingClientRect();
    const asleep = [...document.querySelectorAll('[inert]')];
    const solid = document.createElement('style');
    solid.textContent = '* { pointer-events: auto !important }';
    asleep.forEach((part) => (part.inert = false));
    document.head.append(solid);
    const pile = document.elementsFromPoint((left + right) / 2, (top + bottom) / 2);
    solid.remove();
    asleep.forEach((part) => (part.inert = true));
    const place = (part) => pile.findIndex((it) => part.contains(it));
    const covers = [sheet, sheet.previousElementSibling].map(place).filter((at) => at >= 0);
    return place(element) >= 0 && place(element) < Math.min(...covers);
  };
  const words = /title|guidance|release|question|result|line|caption|goal|way|loaf/;
  for (const [name, selector] of Object.entries(selectors))
    for (const element of document.querySelectorAll(selector)) {
      const shown = element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
      if (!shown || (element.closest('[inert]') && !overSheet(element))) continue;
      let { left, top, right, bottom } = element.getBoundingClientRect();
      if (right - left < 4 || bottom - top < 4) continue;
      if (inColumn(element)) {
        if (clip) {
          const whole = { right, bottom };
          left = Math.max(left, clip.left);
          top = Math.max(top, clip.top);
          right = Math.min(right, clip.right);
          bottom = Math.min(bottom, clip.bottom);
          const none = right - left < 4 || bottom - top < 4;
          if (!none && (right < whole.right - 1 || bottom < whole.bottom - 1)) cut.add(name);
          if (none) left = wide;
        }
      }
      if (left >= wide - 1 && (column.contains(element) || name === 'target')) {
        waiting.add(name);
        continue;
      }
      seen[name] = [left, top, right, bottom].map(Math.round);
      if (left < -1 || top < -1 || right > wide + 1 || bottom > high + 1) off.add(name);
      const spills =
        element.scrollHeight > element.clientHeight + 2 ||
        element.scrollWidth > element.clientWidth + 2;
      if (words.test(name) && spills) cut.add(name);
      // The Inspector scrolls down, but no line of it may end early, nor a named pause.
      if (name !== 'sidebar' && name !== 'clock') continue;
      for (const inner of element.querySelectorAll('*')) {
        if (!inner.checkVisibility() || inner.closest('.sr-only, svg')) continue;
        const text = [...inner.childNodes].filter(
          (node) => node.nodeType === 3 && node.data.trim()
        );
        if (!text.length) continue;
        const range = document.createRange();
        range.setStart(text[0], 0);
        range.setEndAfter(text.at(-1));
        const line = range.getBoundingClientRect();
        if (inner.scrollWidth > inner.clientWidth + 1 && inner.clientWidth > 0)
          cut.add(`${name}'s "${inner.textContent.trim().slice(0, 40)}"`);
        else if (line.right > right + 1 || line.left < left - 1)
          cut.add(`${name}'s "${inner.textContent.trim().slice(0, 40)}"`);
      }
    }
  const meets = [];
  // An open menu lies over the rest, as menus do, and so does a decision, but nothing
  // may lie over that.
  const names = Object.keys(seen).filter((name) => name !== 'menu');
  names.forEach((one, index) =>
    names.slice(index + 1).forEach((other) => {
      if ([one, other].includes('decision') && !/^(line|caption)$/.test(one)) return;
      const [a, b] = [seen[one], seen[other]];
      const across = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
      const down = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
      if (across > 1 && down > 1) meets.push(`${one} on ${other} (${across} x ${down} px)`);
    })
  );
  return { seen, meets, cut: [...cut], off: [...off], waiting: [...waiting] };
}

// ---- The run ----

const folder = options.page ? path.resolve(options.page) : path.join(outDir, 'page');
if (!options.page) {
  const started = Date.now();
  await buildPage(folder);
  console.log(`Page built in ${((Date.now() - started) / 1000).toFixed(1)} s: ${folder}`);
}
if (flags['build-only']) process.exit(0);

const started = Date.now();
const results = [];
const faults = new Set();
const lock = await acquireCaptureLock('validate-interface-layout', { root: ROOT });
let browser;
let server;
try {
  await mkdir(path.join(outDir, 'pictures'), { recursive: true });
  server = await serve(folder);
  browser = await chromium.launch({
    headless: true,
    args: withChromeLeakGuard(['--mute-audio']),
  });

  const lookAt = async ([screen, size, lang]) => {
    const [width, height, scale, insets] = size;
    const { touch = false } = SCREENS[screen];
    const at = `${width}x${height} at ${scale}%${insets ? ', notch' : ''}, ${lang}`;
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: touch,
      isMobile: touch,
      colorScheme: 'dark',
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    });
    try {
      await context.addInitScript(prepare);
      const page = await context.newPage();
      page.on('pageerror', (error) => faults.add(`${at}: ${String(error).slice(0, 200)}`));
      if (insets) {
        const session = await context.newCDPSession(page);
        await session.send('Emulation.setSafeAreaInsetsOverride', { insets });
      }
      await page.goto(`http://127.0.0.1:${server.address().port}/?lang=${lang}`);
      await page.waitForSelector('#navigation-dock', { timeout: 30_000 });
      const lettered = await page.evaluate(async () => {
        await Promise.all(
          ['Inter', '"JetBrains Mono"'].map((face) => document.fonts.load(`600 12px ${face}`))
        );
        return document.fonts.check('600 12px Inter');
      });
      if (!lettered) faults.add(`${at}: the interface's font did not load`);
      await page.waitForTimeout(300);
      // Large text can give a window the compact layout, so it is set first.
      await page.evaluate(clear, scale);
      await page.waitForTimeout(200);
      const layout = await page.evaluate(() => ({
        compact: Boolean(document.querySelector('[data-compact-layout]')),
        upright: document.documentElement.hasAttribute('data-upright'),
      }));
      const unseen = new Set();
      const shown = new Set();
      for (const state of states) {
        const parts = state.split('+');
        // A compact layout opens a panel as a sheet over everything, and nobody
        // walks the mill with the phone upright.
        if (parts.includes(layout.compact ? 'workspace' : 'sheet')) continue;
        if (layout.upright && /map|way|loaf/.test(state)) continue;
        await page.evaluate(clear, scale);
        await page.waitForTimeout(70);
        await page.evaluate(stage, parts);
        await page.waitForTimeout(130);
        await page.evaluate(open, parts);
        await page.waitForTimeout(230);
        // Taking a picture makes the browser draw, so what waited for a frame
        // has happened. On a busy machine something may still be on its way:
        // only what stays is a finding.
        const picture = () => page.screenshot({ type: 'jpeg', quality: 72 });
        let found;
        for (let look = 0; look < 4; look += 1) {
          await picture();
          found = await page.evaluate(measure, PARTS);
          if (!found.meets.length && !found.cut.length && !found.off.length) break;
          await page.waitForTimeout(150 + look * 200);
        }
        const problems = [
          ...found.meets,
          ...found.cut.map((name) => `${name} is cut`),
          ...found.off.map((name) => `${name} leaves the screen`),
        ];
        for (const word of parts) {
          const brought = SHOWS[word]?.some((it) => found.seen[it] || found.waiting.includes(it));
          (brought ? shown : unseen).add(word);
        }
        // An empty page has no faults either. A sheet takes the clock away.
        if (!found.seen.dock || !(found.seen.clock || found.seen.bar || parts.includes('sheet')))
          faults.add(`${at}, ${state}: the interface did not show`);
        if (problems.length || flags.pictures) {
          const name = `${screen}-${width}x${height}-${scale}${insets ? '-notch' : ''}-${lang}-${state}`;
          // Taken again: the first one may show the frame before the last change.
          await writeFile(path.join(outDir, 'pictures', `${name}.jpg`), await picture());
        }
        results.push({ screen, at, state, problems, seen: found.seen, waiting: found.waiting });
      }
      for (const word of unseen)
        if (SHOWS[word] && !shown.has(word)) faults.add(`${at}: no state with "${word}" showed it`);
    } catch (error) {
      faults.add(`${at}: ${String(error).split('\n')[0].slice(0, 300)}`);
    } finally {
      await context.close();
    }
  };

  const jobs = screens.flatMap((screen) =>
    SCREENS[screen].sizes.flatMap((size) => languages.map((lang) => [screen, size, lang]))
  );
  const pages = Number(options.pages) || Math.max(2, Math.min(8, availableParallelism() / 2));
  await Promise.all(
    Array.from({ length: Math.ceil(pages) }, async () => {
      for (let job = jobs.shift(); job; job = jobs.shift()) await lookAt(job);
    })
  );
} finally {
  await browser?.close();
  server?.close();
  await lock.release();
}

// A part that was renamed would never be found, and would never meet anything.
if (!options.screens && !options.states)
  for (const name of Object.keys(PARTS))
    if (!results.some(({ seen, waiting }) => seen[name] || waiting.includes(name)))
      faults.add(`No state showed the ${name}: does ${PARTS[name]} still name it?`);

const group = (pairs) => {
  const lines = new Map();
  for (const [line, where] of pairs) lines.set(line, [...(lines.get(line) ?? []), where]);
  return [...lines].sort().map(([line, where]) => `${line}: ${where.join(' | ')}`);
};
const findings = group(
  results.flatMap(({ at, state, problems }) => problems.map((text) => [`${state}: ${text}`, at]))
);
const waits = group(
  results.flatMap(({ at, state, waiting }) => waiting.map((name) => [`${name}, ${at}`, state]))
);
await writeFile(
  path.join(outDir, 'report.json'),
  JSON.stringify({ findings, faults: [...faults], waits, results })
);
for (const line of waits) console.log(`waiting  ${line}`);
for (const line of findings) console.log(`FOUND    ${line}`);
for (const line of faults) console.log(`FAULT    ${line}`);
console.log(
  `${results.length} states measured in ${Math.round((Date.now() - started) / 1000)} s: ` +
    `${findings.length} findings, ${faults.size} faults. ${outDir}`
);
process.exitCode = faults.size || !results.length ? 2 : findings.length ? 1 : 0;
