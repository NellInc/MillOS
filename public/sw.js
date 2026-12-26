/**
 * MillOS version isolated service worker.
 *
 * Every deployment scope and build receives its own cache namespace. Navigation
 * uses a network first strategy (falling back to a complete cached shell when
 * the network stalls), while immutable assets use cache first.
 */

const GENERATED_BUILD_ID = '__MILLOS_BUILD_ID__';
const GENERATED_CACHE_VERSION = '__MILLOS_CACHE_VERSION__';
const BUILD_ID = GENERATED_BUILD_ID.startsWith('__') ? 'development' : GENERATED_BUILD_ID;
const CACHE_VERSION = GENERATED_CACHE_VERSION.startsWith('__')
  ? 'development'
  : GENERATED_CACHE_VERSION;
const SCOPE_URL = new URL(self.registration.scope);
const SCOPE_PATH = SCOPE_URL.pathname.endsWith('/') ? SCOPE_URL.pathname : `${SCOPE_URL.pathname}/`;
const SCOPE_KEY =
  SCOPE_PATH === '/' ? 'root' : SCOPE_PATH.replace(/^\/|\/$/g, '').replace(/[^a-zA-Z0-9._-]/g, '_');
// Not `millos-`: the archived releases on this site clear every cache that
// starts so, and one visit to them took this build's offline copy away.
const CACHE_PREFIX = `mill-${SCOPE_KEY}-`;
// What the builds published up to December 2026 called theirs.
const OLD_CACHE_PREFIX = `millos-${SCOPE_KEY}-`;
const CACHE_NAMES = {
  shell: `${CACHE_PREFIX}shell-${CACHE_VERSION}`,
  world: `${CACHE_PREFIX}world-${CACHE_VERSION}`,
  optional: `${CACHE_PREFIX}optional-${CACHE_VERSION}`,
  archive: `${CACHE_PREFIX}archive-${CACHE_VERSION}`,
};
const CURRENT_CACHES = new Set(Object.values(CACHE_NAMES));
const LEGACY_ROOT_CACHES = new Set(['millos-static-v4', 'millos-audio-v4', 'millos-models-v4']);
const WORLD_EXTENSIONS = new Set(['.glb', '.gltf', '.bin', '.hdr', '.ktx2']);
const OPTIONAL_EXTENSIONS = new Set(['.mp3', '.ogg', '.wav', '.m4a']);
const OPTIONAL_CHUNK_PATTERN =
  /(rapier|recharts|charts?|postprocessing|web[._-]?llm|webgpu|scada|phonon)/i;
const HASHED_ASSET_PATTERN = /\/assets\/.+-[a-zA-Z0-9_-]{6,}\.[a-zA-Z0-9]+$/;
const ARCHIVE_PATH_PATTERN = /^\/v\d+\.\d+(?:\/|$)/;
const INDEX_URL = new URL('index.html', SCOPE_URL).href;
// Notes in a build's shell cache, since the browser stops an idle worker and all
// it remembers with it: the page whose scene last opened under that build's
// worker, kept beside the files it opened with; that the older build asked for a
// file the server no longer has; and, by its client id, a page of another build.
const OPENED_PAGE_URL = new URL('last-opened-page', SCOPE_URL).href;
const OLDER_BUILD_GONE_URL = new URL('older-build-gone', SCOPE_URL).href;
const pageNoteUrl = (id) => new URL(`page-${id}`, SCOPE_URL).href;
// Working if a stalled navigation serves the cached shell after this long, but
// only when that shell's whole entry graph is cached too; a network that
// answers first always wins, and a cold cache keeps waiting as before.
const NAVIGATION_NETWORK_TIMEOUT_MS = 4000;
const RETRYABLE_NETWORK_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504]);
const ASSET_FETCH_MAX_ATTEMPTS = 2;
const ASSET_FETCH_RETRY_DELAY_MS = 250;
const HASHED_ASSET_TIMEOUT_MS = 5000;

async function safeOpenCache(cacheName) {
  try {
    return await caches.open(cacheName);
  } catch {
    return null;
  }
}

/**
 * A file is looked up by its address alone, as shellIsComplete does. Where the
 * host sends `Vary: Origin`, as Vite's own server does, a page's request for its
 * script has an Origin header and would miss the copy install stored without one.
 */
const BY_ADDRESS = { ignoreVary: true };

async function safeCacheMatch(cache, request) {
  if (!cache) return undefined;
  try {
    return await cache.match(request, BY_ADDRESS);
  } catch {
    return undefined;
  }
}

/** Which cache of this scope a name is, under either prefix; null for anyone else's. */
function scopeCache(name) {
  const prefix = [CACHE_PREFIX, OLD_CACHE_PREFIX].find((start) => name.startsWith(start));
  if (!prefix) return null;
  const [kind, ...version] = name.slice(prefix.length).split('-');
  return { kind, version: version.join('-') };
}

const isOtherBuildCache = (name) => scopeCache(name) !== null && !CURRENT_CACHES.has(name);

const isGamePage = ({ pathname }) =>
  pathname === SCOPE_PATH || pathname === `${SCOPE_PATH}index.html`;

/**
 * The build that last opened here keeps its files until this one has opened
 * too. Install stores this build's entry files and nothing else, so a player
 * whose next start has no network, or one that goes nowhere, would meet a cover
 * that cannot finish where a whole game used to be. Of the builds that came
 * before this one it is the newest whose worker saw a page open. The published
 * builds left no such note, and each cleared the others as it took over: then it
 * is the oldest. keys() lists caches in the order they were made. A release that
 * was rolled back is newer than the build it gave way to, and is not read.
 * Working if a release taken up as the network went still opens the game that
 * was there before it, and the first start that opens the release frees the room.
 */
async function findOlderCaches() {
  const names = await caches.keys();
  // Not there when the player cleared the cache while this build waited.
  const own = names.indexOf(CACHE_NAMES.shell);
  const shells = names
    .slice(0, own < 0 ? names.length : own)
    .filter((name) => scopeCache(name)?.kind === 'shell');
  let last = shells[0];
  for (const cacheName of shells) {
    if (await matchIn([cacheName], OPENED_PAGE_URL)) last = cacheName;
  }
  if (!last) return [];
  const { version } = scopeCache(last);
  return names.filter((name) => isOtherBuildCache(name) && scopeCache(name).version === version);
}

let olderCaches = null;
function olderCacheNames() {
  olderCaches ??= findOlderCaches().catch(() => []);
  return olderCaches;
}

async function matchIn(cacheNames, request) {
  for (const cacheName of cacheNames) {
    try {
      const found = await caches.match(request, { ...BY_ADDRESS, cacheName });
      if (found) return found;
    } catch {
      // As with a missing cache: ask the next one.
    }
  }
  return undefined;
}

const matchOlderBuild = async (request) => matchIn(await olderCacheNames(), request);

/** For a hashed name, which is the same file whichever build stored it. */
async function matchAnyBuild(request) {
  try {
    return await matchIn((await caches.keys()).filter(isOtherBuildCache), request);
  } catch {
    return undefined;
  }
}

const leaveNote = (url, text = '') =>
  caches
    .open(CACHE_NAMES.shell)
    .then((cache) => cache.put(url, new Response(text)))
    .catch(() => {});

/** A tab other than `own` may be playing any build whose files are here, and ask for them. */
async function isPlayedElsewhere(own) {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const pages = windows.filter((page) => isGamePage(new URL(page.url)));
  return own ? pages.some(({ id }) => id !== own) : pages.length > 1;
}

/**
 * Every build goes but this one, those in `kept` and, while it installs or waits
 * or where `spareNewer` says so, a newer one, whose caches come after this one's.
 */
async function dropBuilds(kept, spareNewer = false) {
  const names = await caches.keys();
  // Replaced meanwhile: which builds are kept is the next worker's to say.
  if (self.serviceWorker?.state === 'redundant') return;
  const { installing, waiting } = self.registration;
  const newer =
    spareNewer || installing || waiting
      ? names.slice(Math.max(0, names.indexOf(CACHE_NAMES.shell)))
      : [];
  await Promise.all(
    names
      .filter(
        (name) =>
          (isOtherBuildCache(name) && !kept.includes(name) && !newer.includes(name)) ||
          (SCOPE_PATH === '/' && LEGACY_ROOT_CACHES.has(name))
      )
      .map((name) => caches.delete(name))
  );
}

/** Whether that made room. If not yet, the next start says again that this build has opened. */
async function dropOlderBuild(openedBy) {
  const names = await olderCacheNames();
  if (await isPlayedElsewhere(openedBy)) return false;
  olderCaches = Promise.resolve([]);
  // Some browsers do not tell a worker that it has been replaced.
  await dropBuilds([], !self.serviceWorker);
  return names.length > 0;
}

/** The page stored here that boots from the script `entry`, which no other build has. */
async function pageBootedFrom(cache, entry) {
  for (const { url } of await cache.keys()) {
    if (!isGamePage(new URL(url))) continue;
    const page = await safeCacheMatch(cache, url);
    if (page && (await entryAssetsOf(page)).includes(entry)) return page;
  }
  return null;
}

/**
 * The scene of the page `openedBy` has opened, and `urls` are the files it loaded.
 * Its build is whole here once every one of them is, which only the caches can
 * say: a stopped worker forgets the file it had no room for. The page is then
 * kept for a start with no network, whichever build it is of: the next one may be
 * played under this worker before its own has installed. Only this build's own
 * word lets the others go.
 * A list without the page's own script is not the list of its files (some
 * browsers keep it to themselves), nor is one that was cut. It proves nothing,
 * and the build that was here before stays.
 */
async function buildOpened({ cacheVersion, entry, urls, cut }, openedBy) {
  // What is still on its way in need not be fetched again.
  await Promise.all(storing);
  const cache = await caches.open(CACHE_NAMES.shell);
  const page = await pageBootedFrom(cache, entry);
  // The older build's page, whose files are in that build's caches, or one that
  // these caches no longer hold: a start with no network could not open it.
  if (!page) return;
  const own = cacheVersion === CACHE_VERSION;
  const known = Array.isArray(urls) && urls.includes(entry) && !cut;
  const canMakeRoom =
    own && known && (await olderCacheNames()).length > 0 && !(await isPlayedElsewhere(openedBy));
  const { whole } = await storeLoadedFiles(urls, {
    attempts: 1,
    makeRoom: canMakeRoom ? () => dropOlderBuild(openedBy) : null,
  });
  if (!known || !whole) return;
  await cache.put(OPENED_PAGE_URL, page).catch(() => {});
  if (own) await dropOlderBuild(openedBy);
}

/**
 * Which build the pages here are of: 'next' for one the network sent that is not
 * this one, 'older' for one opened with the older build's shell, which reads its
 * files first, and 'older opened' once its scene has. Empty for this build's own.
 */
const pageBuilds = new Map();

function pageBuild(id) {
  if (!id) return '';
  if (!pageBuilds.has(id))
    pageBuilds.set(
      id,
      safeOpenCache(CACHE_NAMES.shell)
        .then((cache) => safeCacheMatch(cache, pageNoteUrl(id)))
        .then((note) => note?.text() ?? '')
    );
  return pageBuilds.get(id);
}

/** `build` may be a promise, and `event` one that still runs. */
function notePageBuild(event, id, build) {
  const known = Promise.resolve(build).catch(() => '');
  pageBuilds.set(id, known);
  event.waitUntil(known.then((name) => name && leaveNote(pageNoteUrl(id), name)));
}

async function fetchWithRetry(
  request,
  init,
  maxAttempts = ASSET_FETCH_MAX_ATTEMPTS,
  attemptTimeoutMs = 0
) {
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const candidate =
      typeof request === 'string'
        ? request
        : typeof request?.clone === 'function'
          ? request.clone()
          : request;
    const useTimeout =
      attempt < maxAttempts &&
      attemptTimeoutMs > 0 &&
      typeof AbortController === 'function' &&
      !(init && init.signal);
    let timer;
    let fetchInit = init;
    if (useTimeout) {
      const controller = new AbortController();
      timer = setTimeout(() => controller.abort(), attemptTimeoutMs);
      fetchInit = { ...(init || {}), signal: controller.signal };
    }
    try {
      const response = fetchInit ? await fetch(candidate, fetchInit) : await fetch(candidate);
      if (!RETRYABLE_NETWORK_STATUSES.has(response.status) || attempt >= maxAttempts) {
        return response;
      }
    } catch (error) {
      lastError = error;
      if (attempt >= maxAttempts) throw lastError;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
    await new Promise((resolve) => setTimeout(resolve, ASSET_FETCH_RETRY_DELAY_MS * attempt));
  }
  throw lastError;
}

/**
 * The hashed entry graph a shell document boots from: its module scripts,
 * module preloads and stylesheets, limited to this scope's immutable assets.
 */
function entryAssetUrls(html) {
  const urls = new Set();
  for (const [tag, name] of html.matchAll(/<(script|link)\b[^>]*>/gi)) {
    const attributes = {};
    for (const [, key, value] of tag.matchAll(/([a-zA-Z-]+)\s*=\s*["']([^"']*)["']/g)) {
      attributes[key.toLowerCase()] = value;
    }
    const isEntry =
      name.toLowerCase() === 'script'
        ? attributes.type === 'module' && attributes.src
        : /^(?:modulepreload|stylesheet)$/i.test(attributes.rel || '') && attributes.href;
    if (!isEntry) continue;
    let url;
    try {
      url = new URL(attributes.src || attributes.href, SCOPE_URL);
    } catch {
      continue;
    }
    if (
      url.origin === self.location.origin &&
      isRequestWithinScope(url) &&
      HASHED_ASSET_PATTERN.test(url.pathname)
    ) {
      urls.add(url.href);
    }
  }
  return [...urls];
}

/** The same for a stored page; none when it cannot be read. */
async function entryAssetsOf(shellResponse) {
  try {
    return entryAssetUrls(await shellResponse.clone().text());
  } catch {
    return [];
  }
}

/** No two builds boot from the same files. */
async function isSameBuild(page, other) {
  return String(await entryAssetsOf(page)) === String(await entryAssetsOf(other));
}

async function matchThisBuild(url) {
  return safeCacheMatch(await safeOpenCache(cacheNameFor(new URL(url))), url);
}

async function shellIsComplete(shellResponse, matchFile = matchThisBuild) {
  const urls = await entryAssetsOf(shellResponse);
  if (urls.length === 0) return false;
  for (const url of urls) {
    if (!(await matchFile(url))) return false;
  }
  return true;
}

function getExtension(url) {
  const pathname = new URL(url).pathname;
  const filename = pathname.substring(pathname.lastIndexOf('/') + 1);
  const lastDot = filename.lastIndexOf('.');
  return lastDot >= 0 ? filename.substring(lastDot).toLocaleLowerCase() : '';
}

function isCacheable(response) {
  return (
    response.status === 200 &&
    response.type !== 'error' &&
    !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(response.headers.get('Cache-Control') || '')
  );
}

function isRequestWithinScope(requestUrl) {
  return requestUrl.pathname.startsWith(SCOPE_PATH);
}

/** Auth, API, the worker itself and dev-server paths always go to the network. */
function isNeverCached(requestUrl) {
  const scopedPath = requestUrl.pathname.slice(SCOPE_PATH.length - 1);
  return (
    /^\/(?:auth|api)\//.test(scopedPath) ||
    requestUrl.pathname.startsWith('/api/chatgpt/') ||
    requestUrl.pathname === '/auth/callback' ||
    requestUrl.pathname.endsWith('/sw.js') ||
    requestUrl.pathname.includes('/__vite') ||
    requestUrl.pathname.includes('/@')
  );
}

function cacheNameFor(requestUrl) {
  const extension = getExtension(requestUrl.href);
  // Classify against the scope-relative path: a /v0.40/-scoped worker sees
  // /v0.40/ on every request, and only a root-scoped worker serves archives.
  const scopedPath = requestUrl.pathname.slice(SCOPE_PATH.length - 1);
  if (SCOPE_PATH === '/' && ARCHIVE_PATH_PATTERN.test(scopedPath)) return CACHE_NAMES.archive;
  if (WORLD_EXTENSIONS.has(extension) || /\/(?:models|textures|hdri|draco)\//i.test(scopedPath)) {
    return CACHE_NAMES.world;
  }
  if (OPTIONAL_EXTENSIONS.has(extension) || OPTIONAL_CHUNK_PATTERN.test(scopedPath)) {
    return CACHE_NAMES.optional;
  }
  return CACHE_NAMES.shell;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAMES.shell).then(async (cache) => {
      // Publish the new index last. A partial install must reject before
      // activate can retire the previous build, including on a same-key retry.
      const shell = await fetchWithRetry(INDEX_URL, { cache: 'no-store' });
      if (!isCacheable(shell)) throw new Error('Cannot cache the application index');
      // The entry bundle loads before this worker exists on a first visit, so
      // it never passes the fetch handler. Precache the graph index.html names,
      // so one visit is enough to boot offline. Hashed names are immutable, so
      // the browser's HTTP cache usually answers. Working if one visit followed
      // by an offline reload boots past the inline loader.
      const entryUrls = entryAssetUrls(await shell.clone().text());
      if (!entryUrls.length) throw new Error('Missing application entry graph');
      await Promise.all(
        entryUrls.map(async (url) => {
          const response = await fetchWithRetry(url);
          if (!isCacheable(response)) {
            throw new Error(`Precache failed with status ${response.status}`);
          }
          const target = await caches.open(cacheNameFor(new URL(url)));
          await target.put(url, response);
        })
      );
      await cache.put(INDEX_URL, shell);
    })
  );
});

// The build that last opened stays until this one has too, and so does every
// other while a second tab may be playing it.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      if (!(await isPlayedElsewhere())) await dropBuilds(await olderCacheNames());
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const requestUrl = new URL(request.url);
  if (requestUrl.origin !== self.location.origin || !isRequestWithinScope(requestUrl)) return;
  if (isNeverCached(requestUrl)) return;

  // Let the browser stream media requests directly (ranged or unranged);
  // teeing an HTMLMediaElement stream through Cache Storage stalls audio
  // and can wedge the worker's fetch pipeline on cold contexts.
  if (
    request.headers.has('range') ||
    request.destination === 'audio' ||
    request.destination === 'video'
  ) {
    return;
  }

  const extension = getExtension(request.url);
  if (request.mode === 'navigate' || extension === '.html' || extension === '.json') {
    event.respondWith(networkFirst(event, request, CACHE_NAMES.shell));
    return;
  }

  const cacheName = cacheNameFor(requestUrl);
  if (
    HASHED_ASSET_PATTERN.test(requestUrl.pathname) ||
    cacheName !== CACHE_NAMES.shell ||
    extension
  ) {
    event.respondWith(cacheFirst(event, request, cacheName));
  }
});

/** The files on their way into the caches. */
const storing = new Set();
function whileStoring(done) {
  storing.add(done);
  return done.finally(() => storing.delete(done));
}

/**
 * Store a response without holding it back from the page. Buffer the cloned
 * body outside Cache Storage before calling cache.put() so a slow or stalled
 * stream never holds a Cache Storage write lock across reads on the same cache.
 * A rejected stream or put (for example QuotaExceededError) must not turn a
 * good network response into an offline error.
 */
function cacheInBackground(event, cache, request, networkResponse) {
  // Only install owns the canonical fallback. An ordinary navigation can
  // fetch HTML for the next build before its bundles have reached this cache.
  if (request.url === INDEX_URL || !isCacheable(networkResponse)) return;
  const clone = networkResponse.clone();
  event.waitUntil(
    whileStoring(
      (async () => {
        try {
          if (typeof clone.arrayBuffer === 'function' && typeof Response === 'function') {
            const body = await clone.arrayBuffer();
            await cache.put(
              request,
              new Response(body, {
                status: clone.status,
                statusText: clone.statusText,
                headers: clone.headers,
              })
            );
          } else {
            await cache.put(request, clone);
          }
        } catch {
          // An aborted stream or QuotaExceededError; the page already received the
          // response, and buildOpened finds the file missing.
        }
      })()
    )
  );
}

async function cacheFirst(event, request, cacheName) {
  const build = await pageBuild(event.clientId);
  if (build.startsWith('older')) {
    const older = await matchOlderBuild(request);
    if (older) return older;
  }
  const cache = await safeOpenCache(cacheName);
  const cachedResponse = await safeCacheMatch(cache, request);
  const isHashedAsset = HASHED_ASSET_PATTERN.test(new URL(request.url).pathname);
  // The next build may mean another file by the same name. This build's copy
  // stays as it is, for its own pages and for want of a network.
  if (cachedResponse && !isHashedAsset && build === 'next') {
    const theirs = await fetchWithRetry(request).catch(() => null);
    return theirs?.ok ? theirs : cachedResponse;
  }
  if (cachedResponse) return cachedResponse;

  if (isHashedAsset) {
    // The same name is the same file, so this build takes it over from another.
    const same = await matchAnyBuild(request);
    if (same) {
      if (cache) cacheInBackground(event, cache, request, same);
      return same;
    }
  }
  let networkResponse = null;
  try {
    networkResponse = await fetchWithRetry(
      request,
      undefined,
      ASSET_FETCH_MAX_ATTEMPTS,
      isHashedAsset ? HASHED_ASSET_TIMEOUT_MS : 0
    );
  } catch {
    // Out of reach, which is one way of having no good answer.
  }
  if (!networkResponse?.ok) {
    // The older build's copy of a file whose name does not say which build it is
    // of. A web worker's request, such as the lettering's for its font, does not
    // say which page it is for either, and a font that fails holds the cover up.
    const older = await matchOlderBuild(request);
    if (older) return older;
  }
  if (!networkResponse) {
    return new Response('Offline', {
      status: 503,
      statusText: 'Service Unavailable',
    });
  }
  // It was never stored whole: the player may have left as it loaded. A file
  // missed after the scene has opened, such as a panel's, costs only itself.
  if (networkResponse.status === 404 && build === 'older')
    event.waitUntil(leaveNote(OLDER_BUILD_GONE_URL));
  if (cache) cacheInBackground(event, cache, request, networkResponse);
  return networkResponse;
}

/**
 * Resolve with the cached shell only when the network has not answered within
 * NAVIGATION_NETWORK_TIMEOUT_MS and that shell can boot from cache. Otherwise
 * resolve null, and the caller keeps waiting on the same network request.
 * A data file the scene opens with has the same limit: without one, the shell
 * came up in four seconds and its cover then waited minutes for that file.
 */
async function cachedShellIfNetworkStalls(event, cache, networkPromise) {
  let timer;
  const stalled = await Promise.race([
    networkPromise.then(
      () => false,
      () => false
    ),
    new Promise((resolve) => {
      timer = setTimeout(() => resolve(true), NAVIGATION_NETWORK_TIMEOUT_MS);
    }),
  ]);
  clearTimeout(timer);
  if (!stalled) return null;
  if (event.request.mode !== 'navigate') return safeCacheMatch(cache, event.request);

  return cachedFallback(event, cache, { answering: true, requireComplete: true });
}

/**
 * The page a start without a good answer opens: the one that last opened here,
 * under this worker or the last build's, before any that never has. `answering`
 * says the server is slow or in trouble rather than out of reach.
 */
async function cachedFallback(event, cache, { answering = false, requireComplete = false } = {}) {
  const { request } = event;
  const exact = await safeCacheMatch(cache, request);
  // The landing page and archived releases have their own entry points.
  // Never substitute the current simulator for a different document.
  if (request.mode !== 'navigate' || !isGamePage(new URL(request.url)))
    return exact || matchOlderBuild(request);

  const opened = await safeCacheMatch(cache, OPENED_PAGE_URL);
  if (opened && (await shellIsComplete(opened))) return opened;

  const index = await safeCacheMatch(cache, INDEX_URL);
  // A file it needs is gone from the server, so it cannot start; this build can,
  // from a server that answers at all.
  const gone = answering && (await safeCacheMatch(cache, OLDER_BUILD_GONE_URL));
  const older =
    !gone && ((await matchOlderBuild(OPENED_PAGE_URL)) || (await matchOlderBuild(INDEX_URL)));
  if (older && (await shellIsComplete(older, matchOlderBuild))) {
    // This build, played before its worker was here: an ordinary start, which
    // takes its files over from the caches they are in.
    if (index && (await isSameBuild(older, index))) return index;
    if (event.resultingClientId) notePageBuild(event, event.resultingClientId, 'older');
    return older;
  }

  // `exact` may be the next build's page, which an ordinary visit stored.
  for (const page of [index, exact]) {
    if (page && (await shellIsComplete(page))) return page;
  }
  // Once the network actually failed, a partial shell is the last resort.
  return requireComplete ? null : index || exact;
}

async function networkFirst(event, request, cacheName) {
  const build = request.mode === 'navigate' ? '' : await pageBuild(event.clientId);
  if (build.startsWith('older')) {
    const older = await matchOlderBuild(request);
    if (older) return older;
  }
  const cache = await safeOpenCache(cacheName);
  const networkPromise = fetch(request, { cache: 'no-store' });
  // Another build's page waits: a slow answer is right for it, and this copy may not be.
  if (cache && !build) {
    const stalledShell = await cachedShellIfNetworkStalls(event, cache, networkPromise);
    if (stalledShell) {
      // The late answer still refreshes the cached shell for the next load.
      event.waitUntil(
        networkPromise
          .then((response) =>
            request.url !== INDEX_URL && isCacheable(response)
              ? cache.put(request, response)
              : undefined
          )
          .catch(() => {})
      );
      return stalledShell;
    }
  }

  let networkResponse;
  try {
    networkResponse = await networkPromise;
  } catch {
    const cachedResponse = await cachedFallback(event, cache);
    if (cachedResponse) return cachedResponse;
    return new Response('Offline', {
      status: 503,
      statusText: 'Service Unavailable',
    });
  }
  const { status } = networkResponse;
  if ((status >= 500 || RETRYABLE_NETWORK_STATUSES.has(status)) && cache) {
    const cachedResponse = await cachedFallback(event, cache, { answering: true });
    if (cachedResponse) return cachedResponse;
  }
  const pageId = request.mode === 'navigate' && event.resultingClientId;
  if (cache && pageId && isGamePage(new URL(request.url))) {
    const page = networkResponse.clone();
    notePageBuild(
      event,
      pageId,
      safeCacheMatch(cache, INDEX_URL).then(async (index) =>
        index && !(await isSameBuild(page, index)) ? 'next' : ''
      )
    );
  }
  if (cache) cacheInBackground(event, cache, request, networkResponse);
  return networkResponse;
}

self.addEventListener('message', (event) => {
  if (!event.data || typeof event.data !== 'object') return;
  const { type } = event.data;

  if (type === 'SKIP_WAITING') {
    event.waitUntil(self.skipWaiting());
    return;
  }

  if (type === 'BUILD_OPENED') {
    const page = event.source?.id;
    event.waitUntil(
      (async () => {
        if ((await pageBuild(page)) === 'older') notePageBuild(event, page, 'older opened');
        await buildOpened(event.data, page);
      })()
    );
    return;
  }

  if (type === 'CACHE_URLS') {
    event.waitUntil(
      whileStoring(storeLoadedFiles(event.data.urls).catch(() => ({ cached: 0 }))).then(
        ({ cached }) => event.ports?.[0]?.postMessage({ cached })
      )
    );
    return;
  }

  if (type === 'CLEAR_CACHE') {
    event.waitUntil(
      clearScopedCaches()
        .then((success) => event.ports[0]?.postMessage({ success }))
        .catch(() => event.ports[0]?.postMessage({ success: false }))
    );
    return;
  }

  if (type === 'GET_CACHE_SIZE') {
    event.waitUntil(
      getCacheStats()
        .then((stats) => event.ports[0]?.postMessage(stats))
        .catch(() => event.ports[0]?.postMessage({}))
    );
    return;
  }

  if (type === 'GET_BUILD_INFO') {
    event.waitUntil(
      getCacheStats()
        .catch(() => ({}))
        .then((cachesForScope) =>
          event.ports[0]?.postMessage({
            buildId: BUILD_ID,
            cacheVersion: CACHE_VERSION,
            scope: SCOPE_URL.href,
            scopeKey: SCOPE_KEY,
            caches: cachesForScope,
          })
        )
    );
  }
});

const MAX_BACKFILL_URLS = 1000;
const BACKFILL_CONCURRENCY = 4;
const MEDIA_EXTENSIONS = new Set([...OPTIONAL_EXTENSIONS, '.mp4', '.webm']);

/** Those of `rawUrls` that the fetch handler would store. */
function storableUrls(rawUrls) {
  const urls = new Map();
  for (const raw of Array.isArray(rawUrls) ? rawUrls.slice(0, MAX_BACKFILL_URLS) : []) {
    if (typeof raw !== 'string') continue;
    let url;
    try {
      url = new URL(raw, SCOPE_URL);
    } catch {
      continue;
    }
    url.hash = '';
    if (url.origin !== self.location.origin || !isRequestWithinScope(url)) continue;
    if (isNeverCached(url) || MEDIA_EXTENSIONS.has(getExtension(url.href))) continue;
    urls.set(url.href, url);
  }
  return [...urls.values()];
}

/**
 * Store the files a page has loaded that these caches do not hold: those it
 * fetched before this worker controlled it, which never passed the fetch handler,
 * and those a stopped worker or a full browser left out. Each goes to the cache
 * its fetch route reads (.json and .html are served network-first from the shell
 * cache). Media streams stay uncached, as in the fetch handler.
 * `cached` is how many that added, and `whole` that none is missing any more.
 * Once one finds no room the rest are not put either: with `makeRoom` they are
 * all fetched first, and only then does the older build give its room up.
 * Working if one visit followed by an offline reload boots past the loader, and
 * if no network that fails here costs the older build.
 */
async function storeLoadedFiles(rawUrls, { attempts, makeRoom = null } = {}) {
  const queue = storableUrls(rawUrls);
  const inHand = [];
  let cached = 0;
  let whole = true;
  const store = async (url, cache) => {
    const same = HASHED_ASSET_PATTERN.test(url.pathname) && (await matchAnyBuild(url.href));
    const response = same || (await fetchWithRetry(url.href, undefined, attempts));
    if (!isCacheable(response)) {
      // A file the server says it does not have, or not to keep, is none to miss.
      if (RETRYABLE_NETWORK_STATUSES.has(response.status)) whole = false;
      return;
    }
    if (inHand.length === 0) {
      const put = await cache.put(url.href, response.clone()).then(
        () => true,
        () => false
      );
      if (put) {
        cached += 1;
        return;
      }
    }
    const { status, statusText, headers } = response;
    const file = new Response(await response.blob(), { status, statusText, headers });
    if (makeRoom) {
      inHand.push(() => cache.put(url.href, file));
      return;
    }
    whole = false;
    queue.length = 0;
  };
  const drain = async () => {
    for (let url = queue.shift(); url; url = queue.shift()) {
      const extension = getExtension(url.href);
      const cache = await safeOpenCache(
        extension === '.json' || extension === '.html' ? CACHE_NAMES.shell : cacheNameFor(url)
      );
      if (await safeCacheMatch(cache, url.href)) continue;
      // Not to be had now: the next start tries again.
      if (cache) await store(url, cache).catch(() => (whole = false));
      else whole = false;
    }
  };
  await Promise.all(Array.from({ length: BACKFILL_CONCURRENCY }, drain));
  if (inHand.length > 0) {
    whole &&= await makeRoom();
    for (const put of whole ? inHand : [])
      await put().then(
        () => (cached += 1),
        () => (whole = false)
      );
  }
  return { cached, whole };
}

async function clearScopedCaches() {
  const names = await caches.keys();
  const results = await Promise.all(
    names.filter((name) => scopeCache(name)).map((name) => caches.delete(name))
  );
  return results.every(Boolean);
}

async function getCacheStats() {
  const stats = {};
  const names = await caches.keys();
  for (const name of names.filter((candidate) => scopeCache(candidate)).sort()) {
    const cache = await safeOpenCache(name);
    if (!cache) continue;
    try {
      const requests = await cache.keys();
      stats[name] = {
        entries: requests.length,
        urls: requests.slice(0, 100).map((request) => new URL(request.url).pathname),
        truncated: requests.length > 100,
      };
    } catch {
      // Ignore caches removed or locked mid-inspection.
    }
  }
  return stats;
}
