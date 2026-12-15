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
const CACHE_PREFIX = `millos-${SCOPE_KEY}-`;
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

async function safeCacheMatch(cache, request) {
  if (!cache) return undefined;
  try {
    return await cache.match(request);
  } catch {
    return undefined;
  }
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

async function shellIsComplete(shellResponse) {
  let html;
  try {
    html = await shellResponse.clone().text();
  } catch {
    return false;
  }
  const urls = entryAssetUrls(html);
  if (urls.length === 0) return false;
  for (const url of urls) {
    const cache = await safeOpenCache(cacheNameFor(new URL(url)));
    if (!(await safeCacheMatch(cache, url))) return false;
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

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter(
              (name) =>
                (name.startsWith(CACHE_PREFIX) && !CURRENT_CACHES.has(name)) ||
                (SCOPE_PATH === '/' && LEGACY_ROOT_CACHES.has(name))
            )
            .map((name) => caches.delete(name))
        )
      )
      .then(() => self.clients.claim())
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
        // Ignore aborted streams or QuotaExceededError; the page already received the response.
      }
    })()
  );
}

async function cacheFirst(event, request, cacheName) {
  const cache = await safeOpenCache(cacheName);
  const cachedResponse = await safeCacheMatch(cache, request);
  if (cachedResponse) return cachedResponse;

  const isHashedAsset = HASHED_ASSET_PATTERN.test(new URL(request.url).pathname);
  let networkResponse;
  try {
    networkResponse = await fetchWithRetry(
      request,
      undefined,
      ASSET_FETCH_MAX_ATTEMPTS,
      isHashedAsset ? HASHED_ASSET_TIMEOUT_MS : 0
    );
  } catch {
    return new Response('Offline', {
      status: 503,
      statusText: 'Service Unavailable',
    });
  }
  if (cache) cacheInBackground(event, cache, request, networkResponse);
  return networkResponse;
}

/**
 * Resolve with the cached shell only when the network has not answered within
 * NAVIGATION_NETWORK_TIMEOUT_MS and that shell can boot from cache. Otherwise
 * resolve null, and the caller keeps waiting on the same network request.
 */
async function cachedShellIfNetworkStalls(cache, request, networkPromise) {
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

  return cachedFallback(cache, request, true);
}

async function cachedFallback(cache, request, requireComplete = false) {
  const exact = await safeCacheMatch(cache, request);
  if (request.mode !== 'navigate') return exact;
  // The landing page and archived releases have their own entry points.
  // Never substitute the current simulator for a different document.
  const path = new URL(request.url).pathname;
  if (path !== SCOPE_PATH && path !== SCOPE_PATH + 'index.html') return exact;
  if (exact && (await shellIsComplete(exact))) return exact;
  const index = request.url === INDEX_URL ? exact : await safeCacheMatch(cache, INDEX_URL);
  if (index && index !== exact && (await shellIsComplete(index))) return index;
  // Once the network actually failed, a partial shell is the last resort.
  return requireComplete ? null : exact || index;
}

async function networkFirst(event, request, cacheName) {
  const cache = await safeOpenCache(cacheName);
  const networkPromise = fetch(request, { cache: 'no-store' });
  if (request.mode === 'navigate' && cache) {
    const stalledShell = await cachedShellIfNetworkStalls(cache, request, networkPromise);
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
    const cachedResponse = await cachedFallback(cache, request);
    if (cachedResponse) return cachedResponse;
    return new Response('Offline', {
      status: 503,
      statusText: 'Service Unavailable',
    });
  }
  if (networkResponse.status >= 500 && cache) {
    const cachedResponse = await cachedFallback(cache, request);
    if (cachedResponse) return cachedResponse;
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

  if (type === 'CACHE_URLS') {
    event.waitUntil(
      cacheLoadedResources(event.data.urls)
        .catch(() => 0)
        .then((cached) => event.ports?.[0]?.postMessage({ cached }))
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

/**
 * Cache the same-origin resources a page fetched before this worker controlled
 * it. Those requests never passed the fetch handler, so a first visit left lazy
 * chunks and startup data uncached and an offline reload stopped on the loader.
 * Each URL goes to the cache its fetch route reads (.json and .html are served
 * network-first from the shell cache). Media streams stay uncached, as in the
 * fetch handler. Working if one visit followed by an offline reload boots past
 * the loader.
 */
const MAX_BACKFILL_URLS = 1000;
const BACKFILL_CONCURRENCY = 4;
const MEDIA_EXTENSIONS = new Set([...OPTIONAL_EXTENSIONS, '.mp4', '.webm']);

async function cacheLoadedResources(rawUrls) {
  if (!Array.isArray(rawUrls)) return 0;
  const queue = [];
  const seen = new Set();
  for (const raw of rawUrls.slice(0, MAX_BACKFILL_URLS)) {
    if (typeof raw !== 'string') continue;
    let url;
    try {
      url = new URL(raw, SCOPE_URL);
    } catch {
      continue;
    }
    url.hash = '';
    if (seen.has(url.href)) continue;
    seen.add(url.href);
    if (url.origin !== self.location.origin || !isRequestWithinScope(url)) continue;
    if (isNeverCached(url) || MEDIA_EXTENSIONS.has(getExtension(url.href))) continue;
    queue.push(url);
  }

  let cached = 0;
  const drain = async () => {
    for (let url = queue.shift(); url; url = queue.shift()) {
      const extension = getExtension(url.href);
      const cacheName =
        extension === '.json' || extension === '.html' ? CACHE_NAMES.shell : cacheNameFor(url);
      const cache = await safeOpenCache(cacheName);
      if (!cache || (await safeCacheMatch(cache, url.href))) continue;
      try {
        const response = await fetchWithRetry(url.href);
        if (!isCacheable(response)) continue;
        await cache.put(url.href, response);
        cached += 1;
      } catch {
        // A miss here only costs this one resource offline.
      }
    }
  };
  await Promise.all(Array.from({ length: BACKFILL_CONCURRENCY }, drain));
  return cached;
}

async function clearScopedCaches() {
  const names = await caches.keys();
  const results = await Promise.all(
    names.filter((name) => name.startsWith(CACHE_PREFIX)).map((name) => caches.delete(name))
  );
  return results.every(Boolean);
}

async function getCacheStats() {
  const stats = {};
  const names = await caches.keys();
  for (const name of names.filter((candidate) => candidate.startsWith(CACHE_PREFIX)).sort()) {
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
