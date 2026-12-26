import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  activateWaitingServiceWorker,
  clearServiceWorkerCache,
  getBuildCacheDiagnostics,
  getServiceWorkerBuildInfo,
  getServiceWorkerCacheStats,
  registerServiceWorker,
  registerServiceWorkerWithUpdatePolicy,
  reportBuildOpened,
  SERVICE_WORKER_UPDATE_ACTIVE_MESSAGE,
  SERVICE_WORKER_UPDATE_WAITING_MESSAGE,
  serviceWorkerCachePrefix,
  serviceWorkerScopeKey,
  unregisterServiceWorker,
} from '../serviceWorkerRegistration';

interface ServiceWorkerHarness {
  container: ServiceWorkerContainer;
  registration: ServiceWorkerRegistration;
  installing: ServiceWorker;
  unregister: ReturnType<typeof vi.fn>;
  containerRemoveListener: ReturnType<typeof vi.fn>;
  registrationRemoveListener: ReturnType<typeof vi.fn>;
}

const originalServiceWorkerDescriptor = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');

type WorkerMessageType = 'CLEAR_CACHE' | 'GET_BUILD_INFO';

interface PublicWorkerHarness {
  dispatchMessage: (type: WorkerMessageType) => Promise<unknown>;
  deleteCache: ReturnType<typeof vi.fn>;
  openCache: ReturnType<typeof vi.fn>;
  remainingCacheNames: () => string[];
}

function executePublicWorker(
  scope: string,
  initialCaches: ReadonlyMap<string, readonly string[]>
): PublicWorkerHarness {
  const cacheContents = new Map(
    [...initialCaches].map(([name, urls]) => [name, [...urls]] as const)
  );
  const listeners = new Map<string, (event: unknown) => void>();
  const deleteCache = vi.fn(async (name: string): Promise<boolean> => cacheContents.delete(name));
  const openCache = vi.fn(async (name: string) => ({
    keys: async () => (cacheContents.get(name) ?? []).map((url) => ({ url })),
  }));
  const cacheStorage = {
    keys: async (): Promise<string[]> => [...cacheContents.keys()],
    delete: deleteCache,
    open: openCache,
  };
  const workerGlobal = {
    registration: { scope },
    location: { origin: new URL(scope).origin },
    clients: { claim: vi.fn().mockResolvedValue(undefined), matchAll: async () => [] },
    skipWaiting: vi.fn().mockResolvedValue(undefined),
    addEventListener: (type: string, listener: (event: unknown) => void): void => {
      listeners.set(type, listener);
    },
  };
  const source = readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8');
  runInNewContext(
    source,
    {
      URL,
      caches: cacheStorage,
      console: { warn: vi.fn() },
      self: workerGlobal,
    },
    { filename: 'public/sw.js' }
  );

  return {
    deleteCache,
    openCache,
    remainingCacheNames: () => [...cacheContents.keys()],
    dispatchMessage: async (type) => {
      const listener = listeners.get('message');
      if (!listener) throw new Error('The real worker did not install its message listener');

      const pending: Promise<unknown>[] = [];
      let reply: unknown;
      listener({
        data: { type },
        ports: [
          {
            postMessage: (value: unknown): void => {
              reply = value;
            },
          },
        ],
        waitUntil: (value: Promise<unknown>): void => {
          pending.push(Promise.resolve(value));
        },
      });
      await Promise.all(pending);
      return reply == null ? reply : JSON.parse(JSON.stringify(reply));
    },
  };
}

function installServiceWorkerHarness(options?: {
  controller?: ServiceWorker | null;
  waiting?: ServiceWorker | null;
}): ServiceWorkerHarness {
  const installingTarget = new EventTarget();
  const installing = Object.assign(installingTarget, {
    state: 'installing' as ServiceWorkerState,
    postMessage: vi.fn(),
    scriptURL: '/sw.js',
  }) as unknown as ServiceWorker;

  const registrationTarget = new EventTarget();
  const unregister = vi.fn().mockResolvedValue(true);
  const update = vi.fn().mockResolvedValue(undefined);
  Object.defineProperties(registrationTarget, {
    installing: { configurable: true, get: () => installing },
    waiting: { configurable: true, get: () => options?.waiting ?? null },
    scope: { configurable: true, value: 'http://localhost:3000/' },
    unregister: { configurable: true, value: unregister },
    update: { configurable: true, value: update },
  });
  const registration = registrationTarget as unknown as ServiceWorkerRegistration;

  const containerTarget = new EventTarget();
  Object.defineProperties(containerTarget, {
    controller: { configurable: true, get: () => options?.controller ?? null },
    register: {
      configurable: true,
      value: vi.fn().mockResolvedValue(registration),
    },
    getRegistration: {
      configurable: true,
      value: vi.fn().mockResolvedValue(registration),
    },
  });
  const container = containerTarget as unknown as ServiceWorkerContainer;
  const containerRemoveListener = vi.spyOn(container, 'removeEventListener');
  const registrationRemoveListener = vi.spyOn(registration, 'removeEventListener');

  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: container,
  });

  return {
    container,
    registration,
    installing,
    unregister,
    containerRemoveListener,
    registrationRemoveListener,
  };
}

class MockMessagePort {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onmessageerror: ((event: MessageEvent) => void) | null = null;
  close = vi.fn();
}

class MockMessageChannel {
  static instances: MockMessageChannel[] = [];

  port1 = new MockMessagePort();
  port2 = new MockMessagePort();

  constructor() {
    MockMessageChannel.instances.push(this);
  }
}

beforeEach(() => {
  MockMessageChannel.instances = [];
  vi.stubEnv('VITE_ENABLE_SW', 'true');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  if (originalServiceWorkerDescriptor) {
    Object.defineProperty(navigator, 'serviceWorker', originalServiceWorkerDescriptor);
  } else {
    Reflect.deleteProperty(navigator, 'serviceWorker');
  }
});

describe('service worker scope isolation', () => {
  it('never intercepts OAuth callbacks or caches no-store navigation responses', async () => {
    const scope = 'http://127.0.0.1:3001/';
    const listeners = new Map<string, (event: unknown) => void>();
    const put = vi.fn().mockResolvedValue(undefined);
    const fetcher = vi
      .fn()
      .mockResolvedValue(new Response('private', { headers: { 'Cache-Control': 'no-store' } }));
    const workerGlobal = {
      registration: { scope },
      location: { origin: new URL(scope).origin },
      addEventListener: (type: string, listener: (event: unknown) => void): void => {
        listeners.set(type, listener);
      },
    };
    runInNewContext(readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8'), {
      URL,
      caches: { open: async () => ({ match: async () => null, put }) },
      fetch: fetcher,
      self: workerGlobal,
      // A real worker global has timers; navigation races the network against one.
      setTimeout: (...args: Parameters<typeof setTimeout>) => globalThis.setTimeout(...args),
      clearTimeout: (id: ReturnType<typeof setTimeout>) => globalThis.clearTimeout(id),
    });
    const listener = listeners.get('fetch');
    expect(listener).toBeDefined();
    const dispatch = async (url: string) => {
      let intercepted: Promise<Response> | undefined;
      const pending: Promise<unknown>[] = [];
      listener!({
        request: { url, method: 'GET', mode: 'navigate', headers: new Headers() },
        respondWith: (value: Promise<Response>) => {
          intercepted = value;
        },
        waitUntil: (value: Promise<unknown>) => {
          pending.push(value);
        },
      });
      if (intercepted) await intercepted;
      await Promise.all(pending);
      return Boolean(intercepted);
    };
    expect(await dispatch(`${scope}auth/callback?code=private&state=private`)).toBe(false);
    expect(await dispatch(`${scope}api/chatgpt/status`)).toBe(false);
    expect(await dispatch(`${scope}private`)).toBe(true);
    expect(fetcher).toHaveBeenCalledOnce();
    expect(put).not.toHaveBeenCalled();
  });

  it('creates stable keys for root and version paths', () => {
    expect(serviceWorkerScopeKey('/')).toBe('root');
    expect(serviceWorkerScopeKey('/v0.30/')).toBe('v0.30');
    expect(serviceWorkerScopeKey('operator preview')).toBe('operator_preview');
  });

  it('does not share cache prefixes across deployment scopes', () => {
    expect(serviceWorkerCachePrefix('/')).toBe('mill-root-');
    expect(serviceWorkerCachePrefix('/v0.20/')).toBe('mill-v0.20-');
    expect(serviceWorkerCachePrefix('/')).not.toBe(serviceWorkerCachePrefix('/v0.20/'));
  });

  it('executes the real worker and isolates cache diagnostics and clearing to its scope', async () => {
    const scope = 'https://mill.example/v0.30/';
    const shellCache = 'mill-v0.30-shell-development';
    // As the builds published up to December 2026 called theirs.
    const worldCache = 'millos-v0.30-world-development';
    const foreignVersionCache = 'millos-v0.20-shell-development';
    const foreignRootCache = 'mill-root-shell-development';
    const harness = executePublicWorker(
      scope,
      new Map([
        [shellCache, [`${scope}index.html`, `${scope}assets/app-123456.js`]],
        [worldCache, [`${scope}models/mill.glb`]],
        [foreignVersionCache, ['https://mill.example/v0.20/index.html']],
        [foreignRootCache, ['https://mill.example/index.html']],
      ])
    );

    await expect(harness.dispatchMessage('GET_BUILD_INFO')).resolves.toEqual({
      buildId: 'development',
      cacheVersion: 'development',
      scope,
      scopeKey: 'v0.30',
      caches: {
        [shellCache]: {
          entries: 2,
          urls: ['/v0.30/index.html', '/v0.30/assets/app-123456.js'],
          truncated: false,
        },
        [worldCache]: {
          entries: 1,
          urls: ['/v0.30/models/mill.glb'],
          truncated: false,
        },
      },
    });
    expect(harness.openCache.mock.calls.map(([name]) => name)).toEqual(
      [shellCache, worldCache].sort()
    );

    await expect(harness.dispatchMessage('CLEAR_CACHE')).resolves.toEqual({ success: true });
    expect(harness.deleteCache.mock.calls.map(([name]) => name).sort()).toEqual(
      [shellCache, worldCache].sort()
    );
    expect(harness.remainingCacheNames().sort()).toEqual(
      [foreignRootCache, foreignVersionCache].sort()
    );
  });
});

const SW_SCOPE = 'https://mill.example/v0.40/';
const SW_SHELL = 'mill-v0.40-shell-development';
const SW_OPTIONAL = 'mill-v0.40-optional-development';
const SW_ENTRY_ASSETS = {
  [`${SW_SCOPE}assets/main-DwV4wW66.js`]: SW_SHELL,
  [`${SW_SCOPE}assets/three-core-BUfJVMRh.js`]: SW_SHELL,
  [`${SW_SCOPE}assets/main-H6np7miq.css`]: SW_SHELL,
  [`${SW_SCOPE}assets/recharts-AbCdEf12.js`]: SW_OPTIONAL,
};
// Shaped like the built index.html: hashed entry graph plus foreign and
// non-asset links that must never be precached.
const SW_SHELL_HTML = `<!doctype html><html><head>
<link rel="canonical" href="https://www.millos.net/" />
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter" />
<script type="module" crossorigin src="/v0.40/assets/main-DwV4wW66.js"></script>
<link rel="modulepreload" crossorigin href="/v0.40/assets/three-core-BUfJVMRh.js">
<link rel="modulepreload" crossorigin href="/v0.40/assets/recharts-AbCdEf12.js">
<link rel="stylesheet" crossorigin href="/v0.40/assets/main-H6np7miq.css">
</head><body><div id="root"></div></body></html>`;

interface NetworkWorkerHarness {
  dispatch: (type: string, event: Record<string, unknown>) => Promise<void>;
  navigate: (
    url: string,
    resultingClientId?: string
  ) => {
    response: Promise<Response>;
    settled: () => boolean;
    lifetime: () => Promise<unknown>;
  };
  /** A page's request for one file; resolves once the worker has also stored it. */
  load: (url: string, clientId: string) => Promise<Response>;
  cached: (cacheName: string, url: string) => Response | undefined;
  cacheNames: () => string[];
}

function executeNetworkWorker(
  fetcher: (input: string | { url: string }, init?: RequestInit) => Promise<Response>,
  initial: Record<string, Record<string, string>> = {},
  registration: { waiting?: object } = {}
): NetworkWorkerHarness {
  const store = new Map<string, Map<string, Response>>();
  for (const [name, entries] of Object.entries(initial)) {
    store.set(
      name,
      new Map(Object.entries(entries).map(([url, body]) => [url, new Response(body)]))
    );
  }
  const keyOf = (request: string | { url: string }): string =>
    typeof request === 'string' ? request : request.url;
  const listeners = new Map<string, (event: unknown) => void>();
  runInNewContext(readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8'), {
    URL,
    Response,
    console: { warn: vi.fn() },
    fetch: fetcher,
    setTimeout: (...args: Parameters<typeof setTimeout>) => globalThis.setTimeout(...args),
    clearTimeout: (id: ReturnType<typeof setTimeout>) => globalThis.clearTimeout(id),
    caches: {
      keys: async () => [...store.keys()],
      delete: async (name: string) => store.delete(name),
      match: async (request: string | { url: string }, options: { cacheName: string }) =>
        store.get(options.cacheName)?.get(keyOf(request))?.clone(),
      open: async (name: string) => {
        if (!store.has(name)) store.set(name, new Map());
        const entries = store.get(name)!;
        return {
          match: async (request: string | { url: string }) => entries.get(keyOf(request))?.clone(),
          put: async (request: string | { url: string }, response: Response) => {
            entries.set(keyOf(request), response);
          },
          delete: async (request: string | { url: string }) => entries.delete(keyOf(request)),
          keys: async () => [...entries.keys()].map((url) => ({ url })),
        };
      },
    },
    self: {
      registration: { scope: SW_SCOPE, ...registration },
      location: { origin: new URL(SW_SCOPE).origin },
      clients: {
        claim: vi.fn().mockResolvedValue(undefined),
        matchAll: vi.fn().mockResolvedValue([{ url: SW_SCOPE }]),
      },
      skipWaiting: vi.fn().mockResolvedValue(undefined),
      addEventListener: (type: string, listener: (event: unknown) => void): void => {
        listeners.set(type, listener);
      },
    },
  });

  return {
    cached: (cacheName, url) => store.get(cacheName)?.get(url),
    cacheNames: () => [...store.keys()],
    load: async (url, clientId) => {
      const pending: Promise<unknown>[] = [];
      let response!: Promise<Response>;
      listeners.get('fetch')!({
        request: { url, method: 'GET', mode: 'cors', headers: new Headers() },
        clientId,
        respondWith: (value: Promise<Response>) => {
          response = value;
        },
        waitUntil: (value: Promise<unknown>) => pending.push(value),
      });
      const answer = await response;
      await Promise.all(pending);
      return answer;
    },
    dispatch: async (type, event) => {
      const pending: Promise<unknown>[] = [];
      listeners.get(type)!({
        ...event,
        waitUntil: (value: Promise<unknown>) => pending.push(value),
      });
      await Promise.all(pending);
    },
    navigate: (url, resultingClientId = '') => {
      const pending: Promise<unknown>[] = [];
      let response!: Promise<Response>;
      let done = false;
      listeners.get('fetch')!({
        request: { url, method: 'GET', mode: 'navigate', headers: new Headers() },
        resultingClientId,
        respondWith: (value: Promise<Response>) => {
          response = value;
        },
        waitUntil: (value: Promise<unknown>) => pending.push(value),
      });
      void response.then(() => {
        done = true;
      });
      return {
        response,
        settled: () => done,
        lifetime: async () => {
          await response;
          // waitUntil may be registered after respondWith settles its race.
          await Promise.all(pending);
        },
      };
    },
  };
}

function deferredResponse(): { promise: Promise<Response>; resolve: (value: Response) => void } {
  let resolveResponse!: (value: Response) => void;
  const promise = new Promise<Response>((resolve) => {
    resolveResponse = resolve;
  });
  return { promise, resolve: resolveResponse };
}

function warmShellCache(withEntryAssets: boolean): Record<string, Record<string, string>> {
  const caches: Record<string, Record<string, string>> = {
    [SW_SHELL]: { [SW_SCOPE]: SW_SHELL_HTML, [`${SW_SCOPE}index.html`]: SW_SHELL_HTML },
  };
  if (!withEntryAssets) return caches;
  for (const [url, cacheName] of Object.entries(SW_ENTRY_ASSETS)) {
    caches[cacheName] = { ...(caches[cacheName] ?? {}), [url]: `asset ${url}` };
  }
  return caches;
}

describe('service worker offline shell', () => {
  it.each(['offline', '5xx', 'stall'])(
    'keeps a cached landing page separate from the simulator on %s',
    async (outage) => {
      vi.useFakeTimers();
      const cached = warmShellCache(true);
      const url = SW_SCOPE + 'landing/';
      cached[SW_SHELL][url] = '<script src="landing.js"></script>';
      const network = deferredResponse();
      const worker = executeNetworkWorker(async () => {
        if (outage === 'offline') throw new Error('offline');
        if (outage === '5xx') return new Response('', { status: 503 });
        return network.promise;
      }, cached);
      const navigation = worker.navigate(url);
      await vi.advanceTimersByTimeAsync(5000);
      expect(navigation.settled()).toBe(true);
      expect(await (await navigation.response).text()).toBe(cached[SW_SHELL][url]);
      network.resolve(new Response('landing'));
      await navigation.lifetime();
    }
  );

  it('rejects a partial install without replacing the last bootable index', async () => {
    const next = SW_SHELL_HTML.replace('main-DwV4wW66.js', 'main-unready.js');
    const worker = executeNetworkWorker(async (input) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.endsWith('main-unready.js')) return new Response('missing', { status: 404 });
      return new Response(url in SW_ENTRY_ASSETS ? 'asset' : next);
    }, warmShellCache(true));
    await expect(worker.dispatch('install', {})).rejects.toThrow();
    expect(await worker.cached(SW_SHELL, `${SW_SCOPE}index.html`)?.text()).toBe(SW_SHELL_HTML);
  });

  it('falls back to the complete index when a refreshed URL depends on an uncached bundle', async () => {
    const cached = warmShellCache(true);
    cached[SW_SHELL][SW_SCOPE] = SW_SHELL_HTML.replace('main-DwV4wW66.js', 'main-unready.js');
    const worker = executeNetworkWorker(async () => {
      throw new Error('offline');
    }, cached);
    expect(await (await worker.navigate(SW_SCOPE).response).text()).toBe(SW_SHELL_HTML);
  });

  it('precaches the hashed entry graph named by index.html, each into the cache that serves it', async () => {
    const fetcher = vi.fn(async (input: string | { url: string }) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url === SW_SCOPE || url === `${SW_SCOPE}index.html`) return new Response(SW_SHELL_HTML);
      if (url in SW_ENTRY_ASSETS) return new Response(`asset ${url}`);
      throw new Error(`unexpected fetch ${url}`);
    });
    const worker = executeNetworkWorker(fetcher);

    await worker.dispatch('install', {});

    for (const [url, cacheName] of Object.entries(SW_ENTRY_ASSETS)) {
      expect(worker.cached(cacheName, url), url).toBeDefined();
    }
    expect(await worker.cached(SW_SHELL, `${SW_SCOPE}index.html`)?.text()).toBe(SW_SHELL_HTML);
    const fetched = fetcher.mock.calls.map(([input]) =>
      typeof input === 'string' ? input : input.url
    );
    expect(fetched.some((url) => url.includes('fonts.googleapis.com'))).toBe(false);
    expect(fetched.some((url) => url.includes('millos.net'))).toBe(false);
  });

  // The cover waits for some of the game's JSON, so one stalled request held it.
  it('answers a stored data file too when the network stalls', async () => {
    vi.useFakeTimers();
    const url = `${SW_SCOPE}textures/civic-square-lamp-depth.json`;
    const network = deferredResponse();
    const worker = executeNetworkWorker(() => network.promise, { [SW_SHELL]: { [url]: 'stored' } });
    let body: string | undefined;
    const loading = worker.load(url, 'page').then(async (response) => {
      body = await response.text();
    });
    await vi.advanceTimersByTimeAsync(5000);
    network.resolve(new Response('fresh'));
    await loading;
    expect(body).toBe('stored');
  });

  it("does not answer the next build's page with this build's data file", async () => {
    vi.useFakeTimers();
    const url = `${SW_SCOPE}textures/civic-square-lamp-depth.json`;
    const network = deferredResponse();
    const caches = warmShellCache(true);
    caches[SW_SHELL][url] = 'stored';
    const worker = executeNetworkWorker(
      (input) =>
        (typeof input === 'string' ? input : input.url) === url
          ? network.promise
          : Promise.resolve(new Response(SW_SHELL_HTML.replace('main-DwV4wW66', 'main-Next1234'))),
      caches
    );
    await worker.navigate(SW_SCOPE, 'next-page').lifetime();
    const loading = worker.load(url, 'next-page');
    await vi.advanceTimersByTimeAsync(5000);
    network.resolve(new Response('fresh'));
    expect(await (await loading).text()).toBe('fresh');
  });

  it('serves the complete cached shell when a navigation stalls, then refreshes it from the late response', async () => {
    vi.useFakeTimers();
    const network = deferredResponse();
    const worker = executeNetworkWorker(() => network.promise, warmShellCache(true));

    const navigation = worker.navigate(SW_SCOPE);
    await vi.advanceTimersByTimeAsync(5000);

    expect(navigation.settled()).toBe(true);
    expect(await (await navigation.response).text()).toBe(SW_SHELL_HTML);

    network.resolve(new Response('fresh shell'));
    await navigation.lifetime();
    expect(await worker.cached(SW_SHELL, SW_SCOPE)?.text()).toBe('fresh shell');
  });

  it('keeps network-first freshness when the network answers inside the timeout', async () => {
    vi.useFakeTimers();
    const worker = executeNetworkWorker(
      async () => new Response('network shell'),
      warmShellCache(true)
    );

    const navigation = worker.navigate(SW_SCOPE);
    await vi.advanceTimersByTimeAsync(0);

    expect(await (await navigation.response).text()).toBe('network shell');
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    { name: 'no cached shell', caches: {} },
    { name: 'a cached shell whose entry bundle is not cached', caches: warmShellCache(false) },
  ])('keeps waiting for a slow network when there is $name', async ({ caches }) => {
    vi.useFakeTimers();
    const network = deferredResponse();
    const worker = executeNetworkWorker(() => network.promise, caches);

    const navigation = worker.navigate(SW_SCOPE);
    await vi.advanceTimersByTimeAsync(10000);
    expect(navigation.settled()).toBe(false);

    network.resolve(new Response('network shell'));
    expect(await (await navigation.response).text()).toBe('network shell');
  });

  it('still serves the cached shell at once when the network rejects', async () => {
    const worker = executeNetworkWorker(async () => {
      throw new TypeError('Failed to fetch');
    }, warmShellCache(false));

    const navigation = worker.navigate(`${SW_SCOPE}?scene=overview`);
    expect(await (await navigation.response).text()).toBe(SW_SHELL_HTML);
  });

  it('caches what a first visit fetched before the worker controlled it, each where its route reads', async () => {
    const lamp = `${SW_SCOPE}textures/civic-square-lamp-depth.json?v=abc`;
    const quote = `${SW_SCOPE}assets/LoadingQuote-DW8DvFiE.js`;
    const model = `${SW_SCOPE}models/mill.glb`;
    const alreadyCached = `${SW_SCOPE}assets/main-DwV4wW66.js`;
    const fetcher = vi.fn(
      async (input: string | { url: string }) =>
        new Response(`body ${typeof input === 'string' ? input : input.url}`)
    );
    const worker = executeNetworkWorker(fetcher, { [SW_SHELL]: { [alreadyCached]: 'cached' } });
    const reply = vi.fn();

    await worker.dispatch('message', {
      data: {
        type: 'CACHE_URLS',
        urls: [
          lamp,
          quote,
          `${quote}#again`,
          model,
          alreadyCached,
          `${SW_SCOPE}Boogie%20Party.mp3`,
          `${SW_SCOPE}sw.js`,
          `${SW_SCOPE}api/chat`,
          'https://other.example/v0.40/assets/x-AbCdEf12.js',
          'https://mill.example/v0.30/assets/old-AbCdEf12.js',
          42,
        ],
      },
      ports: [{ postMessage: reply }],
    });

    // The .json is served network-first from the shell cache, so it must land there.
    expect(await worker.cached(SW_SHELL, lamp)?.text()).toBe(`body ${lamp}`);
    expect(worker.cached(SW_SHELL, quote)).toBeDefined();
    expect(worker.cached('mill-v0.40-world-development', model)).toBeDefined();
    const fetched = fetcher.mock.calls.map(([input]) =>
      typeof input === 'string' ? input : input.url
    );
    expect(fetched.sort()).toEqual([lamp, model, quote].sort());
    expect(reply).toHaveBeenCalledWith({ cached: 3 });
  });

  it('ignores a malformed CACHE_URLS payload', async () => {
    const fetcher = vi.fn(async () => new Response('x'));
    const worker = executeNetworkWorker(fetcher);
    const reply = vi.fn();

    await worker.dispatch('message', {
      data: { type: 'CACHE_URLS', urls: 'not-a-list' },
      ports: [{ postMessage: reply }],
    });

    expect(fetcher).not.toHaveBeenCalled();
    expect(reply).toHaveBeenCalledWith({ cached: 0 });
  });
});

// Install stores a build's entry files and nothing else, and the browser changes
// over by itself once the last tab is closed. A player who then started with no
// network met a cover that could not finish, where a whole game had been.
describe('the build that last opened here', () => {
  const OLD_SHELL = 'millos-v0.40-shell-old';
  const OLD_WORLD = 'millos-v0.40-world-old';
  const OLD_HTML = SW_SHELL_HTML.replace('main-DwV4wW66.js', 'main-OldOld12.js');
  const panel = `${SW_SCOPE}assets/SCADAPanel-OldOld12.js`;
  const texture = `${SW_SCOPE}textures/brick.webp`;
  const depth = `${SW_SCOPE}textures/lamp-depth.json`;
  const played = {
    [OLD_SHELL]: {
      [`${SW_SCOPE}index.html`]: OLD_HTML,
      [`${SW_SCOPE}assets/main-OldOld12.js`]: 'old main',
      [`${SW_SCOPE}assets/three-core-BUfJVMRh.js`]: 'three',
      [`${SW_SCOPE}assets/main-H6np7miq.css`]: 'styles',
      [depth]: 'old depth',
    },
    'millos-v0.40-optional-old': {
      [`${SW_SCOPE}assets/recharts-AbCdEf12.js`]: 'charts',
      [panel]: 'old panel',
    },
    [OLD_WORLD]: { [texture]: 'old brick' },
  };
  const served: Record<string, string> = {
    [`${SW_SCOPE}index.html`]: SW_SHELL_HTML,
    ...Object.fromEntries(Object.keys(SW_ENTRY_ASSETS).map((url) => [url, `asset ${url}`])),
    [texture]: 'new brick',
  };

  /** This build installed and took over where these caches were. */
  async function takeOver(before: Record<string, Record<string, string>>) {
    const network = { up: true };
    const fetcher = vi.fn(async (input: string | { url: string }) => {
      const url = typeof input === 'string' ? input : input.url;
      if (!network.up) throw new TypeError('Failed to fetch');
      return url in served ? new Response(served[url]) : new Response('gone', { status: 404 });
    });
    const worker = executeNetworkWorker(fetcher, before);
    await worker.dispatch('install', {});
    await worker.dispatch('activate', {});
    fetcher.mockClear();
    return { worker, network, fetcher };
  }
  const opened = (cacheVersion: string) => {
    const urls = Object.keys(SW_ENTRY_ASSETS);
    return { data: { type: 'BUILD_OPENED', cacheVersion, entry: urls[0], urls } };
  };
  const text = async (response: Promise<Response>) => (await response).text();

  it('opens again when a newer one took over and there is no network', async () => {
    const { worker, network, fetcher } = await takeOver(played);
    network.up = false;
    expect(await text(worker.navigate(`${SW_SCOPE}?lang=en`, 'page').response)).toBe(OLD_HTML);
    fetcher.mockClear();
    expect(await text(worker.load(panel, 'page'))).toBe('old panel');
    expect(await text(worker.load(texture, 'page'))).toBe('old brick');
    expect(await text(worker.load(depth, 'page'))).toBe('old depth');
    // On a network that goes nowhere each of those would have been a long wait.
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('opens again on a network that never answers', async () => {
    const { worker, fetcher } = await takeOver(played);
    vi.useFakeTimers();
    fetcher.mockImplementation(() => new Promise<Response>(() => {}));
    const navigation = worker.navigate(SW_SCOPE);
    await vi.advanceTimersByTimeAsync(5000);
    expect(navigation.settled()).toBe(true);
    expect(await text(navigation.response)).toBe(OLD_HTML);
  });

  it('makes room once this build has opened, and not on another build’s word', async () => {
    const { worker, network } = await takeOver(played);
    await worker.dispatch('message', opened('old'));
    expect(worker.cacheNames()).toEqual(expect.arrayContaining(Object.keys(played)));
    await worker.dispatch('message', opened('development'));
    expect(worker.cacheNames().sort()).toEqual([SW_OPTIONAL, SW_SHELL].sort());
    network.up = false;
    expect(await text(worker.navigate(SW_SCOPE).response)).toBe(SW_SHELL_HTML);
  });

  it('hands over the files the two share, and none that could have changed', async () => {
    const { worker, network, fetcher } = await takeOver(played);
    expect(await text(worker.load(panel, 'new page'))).toBe('old panel');
    expect(fetcher).not.toHaveBeenCalled();
    expect(await text(worker.load(texture, 'new page'))).toBe('new brick');
    await worker.dispatch('message', opened('development'));
    network.up = false;
    expect(await text(worker.load(panel, 'new page'))).toBe('old panel');
    expect(await text(worker.load(texture, 'new page'))).toBe('new brick');
  });

  it('is passed over when a file it opens from is missing', async () => {
    const { worker, network } = await takeOver({
      ...played,
      'millos-v0.40-optional-old': { [panel]: 'old panel' },
    });
    network.up = false;
    expect(await text(worker.navigate(SW_SCOPE).response)).toBe(SW_SHELL_HTML);
  });

  it('is kept whole over one that was installed later and never opened', async () => {
    const { [OLD_WORLD]: world, ...rest } = played;
    const { worker } = await takeOver({
      ...rest,
      'millos-v0.40-shell-unopened': { [`${SW_SCOPE}index.html`]: 'unopened' },
      // Fetched by the older build while the later one was already installed.
      [OLD_WORLD]: world,
      'millos-v0.30-shell-elsewhere': { x: 'another scope' },
    });
    expect(worker.cacheNames().sort()).toEqual(
      [...Object.keys(played), SW_SHELL, SW_OPTIONAL, 'millos-v0.30-shell-elsewhere'].sort()
    );
  });

  it('is this one when a release is rolled back before it ever opened', async () => {
    const { worker, network } = await takeOver({ ...warmShellCache(true), ...played });
    expect(worker.cacheNames().sort()).toEqual([SW_OPTIONAL, SW_SHELL].sort());
    network.up = false;
    expect(await text(worker.navigate(SW_SCOPE).response)).toBe(SW_SHELL_HTML);
  });

  it('is never one that still waits to take over', async () => {
    const worker = executeNetworkWorker(
      async () => {
        throw new TypeError('Failed to fetch');
      },
      { ...warmShellCache(true), 'millos-v0.40-shell-next': played[OLD_SHELL] },
      { waiting: {} }
    );
    expect(await text(worker.navigate(SW_SCOPE).response)).toBe(SW_SHELL_HTML);
    await worker.dispatch('message', opened('development'));
    expect(worker.cacheNames()).toContain('millos-v0.40-shell-next');
  });
});

describe('service worker lifecycle', () => {
  it('replaces stale registration listeners and releases the active listeners on unregister', async () => {
    const harness = installServiceWorkerHarness({ controller: {} as ServiceWorker });
    const firstUpdate = vi.fn();
    const secondUpdate = vi.fn();

    await registerServiceWorker({ onUpdate: firstUpdate });
    await registerServiceWorker({ onUpdate: secondUpdate });

    Object.assign(harness.installing, { state: 'installed' as ServiceWorkerState });
    harness.registration.dispatchEvent(new Event('updatefound'));
    harness.installing.dispatchEvent(new Event('statechange'));

    expect(firstUpdate).not.toHaveBeenCalled();
    expect(secondUpdate).toHaveBeenCalledOnce();
    expect(harness.containerRemoveListener).toHaveBeenCalledWith(
      'controllerchange',
      expect.any(Function)
    );
    expect(harness.registrationRemoveListener).toHaveBeenCalledWith(
      'updatefound',
      expect.any(Function)
    );

    expect(await unregisterServiceWorker()).toBe(true);
    const callsAfterUnregister = secondUpdate.mock.calls.length;
    harness.registration.dispatchEvent(new Event('updatefound'));
    harness.installing.dispatchEvent(new Event('statechange'));
    expect(secondUpdate).toHaveBeenCalledTimes(callsAfterUnregister);
  });

  it.each([
    {
      failure: 'returns false',
      configure: (unregister: ReturnType<typeof vi.fn>) => unregister.mockResolvedValue(false),
    },
    {
      failure: 'rejects',
      configure: (unregister: ReturnType<typeof vi.fn>) =>
        unregister.mockRejectedValue(new DOMException('Registration is busy', 'InvalidStateError')),
    },
  ])('retains active update listeners when unregister $failure', async ({ configure }) => {
    const harness = installServiceWorkerHarness({ controller: {} as ServiceWorker });
    const onUpdate = vi.fn();
    await registerServiceWorker({ onUpdate });
    configure(harness.unregister);

    await expect(unregisterServiceWorker()).resolves.toBe(false);

    Object.assign(harness.installing, { state: 'installed' as ServiceWorkerState });
    harness.registration.dispatchEvent(new Event('updatefound'));
    harness.installing.dispatchEvent(new Event('statechange'));
    expect(onUpdate).toHaveBeenCalledOnce();

    harness.unregister.mockResolvedValue(true);
    await unregisterServiceWorker();
  });

  it('releases active update listeners when no scoped registration remains', async () => {
    const harness = installServiceWorkerHarness({ controller: {} as ServiceWorker });
    const onUpdate = vi.fn();
    await registerServiceWorker({ onUpdate });
    Object.defineProperty(harness.container, 'getRegistration', {
      configurable: true,
      value: vi.fn().mockResolvedValue(undefined),
    });

    await expect(unregisterServiceWorker()).resolves.toBe(true);

    Object.assign(harness.installing, { state: 'installed' as ServiceWorkerState });
    harness.registration.dispatchEvent(new Event('updatefound'));
    harness.installing.dispatchEvent(new Event('statechange'));
    expect(onUpdate).not.toHaveBeenCalled();
    expect(harness.unregister).not.toHaveBeenCalled();
  });

  it('does not let an older successful unregister release a newer registration listener', async () => {
    const harness = installServiceWorkerHarness({ controller: {} as ServiceWorker });
    let resolveUnregister!: (result: boolean) => void;
    harness.unregister.mockReturnValue(
      new Promise<boolean>((resolve) => {
        resolveUnregister = resolve;
      })
    );
    const firstUpdate = vi.fn();
    const secondUpdate = vi.fn();
    await registerServiceWorker({ onUpdate: firstUpdate });

    const unregistering = unregisterServiceWorker();
    await registerServiceWorker({ onUpdate: secondUpdate });
    resolveUnregister(true);
    await expect(unregistering).resolves.toBe(true);

    Object.assign(harness.installing, { state: 'installed' as ServiceWorkerState });
    harness.registration.dispatchEvent(new Event('updatefound'));
    harness.installing.dispatchEvent(new Event('statechange'));
    expect(firstUpdate).not.toHaveBeenCalled();
    expect(secondUpdate).toHaveBeenCalledOnce();

    harness.unregister.mockResolvedValue(true);
    await unregisterServiceWorker();
  });

  it('cleans up activation listeners when posting to the waiting worker throws', async () => {
    vi.useFakeTimers();
    const waiting = {
      postMessage: vi.fn(() => {
        throw new DOMException('Worker is no longer active', 'InvalidStateError');
      }),
    } as unknown as ServiceWorker;
    const harness = installServiceWorkerHarness({ waiting });

    await expect(activateWaitingServiceWorker()).resolves.toBe(false);

    expect(harness.containerRemoveListener).toHaveBeenCalledWith(
      'controllerchange',
      expect.any(Function)
    );
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps the newest registration callbacks when concurrent registrations resolve out of order', async () => {
    const harness = installServiceWorkerHarness({ controller: {} as ServiceWorker });
    let resolveFirst!: (registration: ServiceWorkerRegistration) => void;
    let resolveSecond!: (registration: ServiceWorkerRegistration) => void;
    const firstRegistration = new Promise<ServiceWorkerRegistration>((resolve) => {
      resolveFirst = resolve;
    });
    const secondRegistration = new Promise<ServiceWorkerRegistration>((resolve) => {
      resolveSecond = resolve;
    });
    Object.defineProperty(harness.container, 'register', {
      configurable: true,
      value: vi.fn().mockReturnValueOnce(firstRegistration).mockReturnValueOnce(secondRegistration),
    });
    const firstUpdate = vi.fn();
    const secondUpdate = vi.fn();

    const firstResult = registerServiceWorker({ onUpdate: firstUpdate });
    const secondResult = registerServiceWorker({ onUpdate: secondUpdate });
    resolveSecond(harness.registration);
    await secondResult;
    resolveFirst(harness.registration);
    await firstResult;

    Object.assign(harness.installing, { state: 'installed' as ServiceWorkerState });
    harness.registration.dispatchEvent(new Event('updatefound'));
    harness.installing.dispatchEvent(new Event('statechange'));
    expect(firstUpdate).not.toHaveBeenCalled();
    expect(secondUpdate).toHaveBeenCalledOnce();

    expect(await unregisterServiceWorker()).toBe(true);
  });

  it('observes an earlier successful registration when a newer concurrent attempt fails', async () => {
    const harness = installServiceWorkerHarness({ controller: {} as ServiceWorker });
    let resolveFirst!: (registration: ServiceWorkerRegistration) => void;
    let rejectSecond!: (error: Error) => void;
    const firstRegistration = new Promise<ServiceWorkerRegistration>((resolve) => {
      resolveFirst = resolve;
    });
    const secondRegistration = new Promise<ServiceWorkerRegistration>((_resolve, reject) => {
      rejectSecond = reject;
    });
    Object.defineProperty(harness.container, 'register', {
      configurable: true,
      value: vi.fn().mockReturnValueOnce(firstRegistration).mockReturnValueOnce(secondRegistration),
    });
    const firstUpdate = vi.fn();
    const secondUpdate = vi.fn();
    const secondError = vi.fn();

    const firstResult = registerServiceWorker({ onUpdate: firstUpdate });
    const secondResult = registerServiceWorker({ onUpdate: secondUpdate, onError: secondError });
    rejectSecond(new Error('newer registration failed'));
    await expect(secondResult).resolves.toBeNull();
    resolveFirst(harness.registration);
    await expect(firstResult).resolves.toBe(harness.registration);

    Object.assign(harness.installing, { state: 'installed' as ServiceWorkerState });
    harness.registration.dispatchEvent(new Event('updatefound'));
    harness.installing.dispatchEvent(new Event('statechange'));
    expect(secondError).toHaveBeenCalledOnce();
    expect(firstUpdate).toHaveBeenCalledOnce();
    expect(secondUpdate).not.toHaveBeenCalled();

    expect(await unregisterServiceWorker()).toBe(true);
  });
});

describe('service worker update policy', () => {
  function policyHarness(controlled: boolean) {
    const options: { controller: ServiceWorker | null; waiting: ServiceWorker | null } = {
      controller: controlled ? ({} as ServiceWorker) : null,
      waiting: null,
    };
    const harness = installServiceWorkerHarness(options);
    // skipWaiting -> activate -> clients.claim() fires controllerchange here.
    const postMessage = vi.fn(() => {
      harness.container.dispatchEvent(new Event('controllerchange'));
    });
    const waitingWorker = { postMessage } as unknown as ServiceWorker;
    let sessionActive = false;
    const policy = {
      isSessionActive: vi.fn(() => sessionActive),
      reload: vi.fn(),
      warn: vi.fn(),
    };
    const findUpdate = (): void => {
      Object.assign(harness.installing, { state: 'installed' as ServiceWorkerState });
      harness.registration.dispatchEvent(new Event('updatefound'));
      harness.installing.dispatchEvent(new Event('statechange'));
    };
    const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
    return {
      harness,
      postMessage,
      policy,
      findUpdate,
      settle,
      leaveWaiting: () => {
        options.waiting = waitingWorker;
      },
      openScene: () => {
        sessionActive = true;
      },
    };
  }

  afterEach(async () => {
    await unregisterServiceWorker();
  });

  it('parks a mid-session update without reloading, then activates it at the next startup before the scene opens', async () => {
    // Session 1: the scene is open when the deploy is found.
    const first = policyHarness(true);
    await registerServiceWorkerWithUpdatePolicy(first.policy);
    first.openScene();
    first.leaveWaiting();
    first.findUpdate();
    first.harness.container.dispatchEvent(new Event('controllerchange')); // another tab
    await first.settle();

    expect(first.postMessage).not.toHaveBeenCalled();
    expect(first.policy.reload).not.toHaveBeenCalled();
    expect(first.policy.warn).toHaveBeenCalledWith(SERVICE_WORKER_UPDATE_WAITING_MESSAGE);
    expect(first.policy.warn).toHaveBeenCalledWith(SERVICE_WORKER_UPDATE_ACTIVE_MESSAGE);

    // Session 2: a reload of one tab does not activate a waiting worker, so
    // startup must, or the build is stranded until every tab closes.
    const next = policyHarness(true);
    next.leaveWaiting();
    await registerServiceWorkerWithUpdatePolicy(next.policy);
    await vi.waitFor(() => expect(next.policy.reload).toHaveBeenCalledOnce());
    expect(next.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    await next.settle();
    expect(next.policy.reload).toHaveBeenCalledOnce();
  });

  it('activates a pre-scene update and reloads exactly once when both triggers fire', async () => {
    const run = policyHarness(true);
    run.leaveWaiting();
    await registerServiceWorkerWithUpdatePolicy(run.policy);
    run.findUpdate();
    await run.settle();
    run.harness.container.dispatchEvent(new Event('controllerchange'));
    await run.settle();

    expect(run.postMessage).toHaveBeenCalledOnce();
    expect(run.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(run.policy.reload).toHaveBeenCalledOnce();
    expect(run.policy.warn).not.toHaveBeenCalled();
  });

  it('offers a build found mid-session, and only that one', async () => {
    const run = policyHarness(true);
    const onNewVersion = vi.fn();
    await registerServiceWorkerWithUpdatePolicy({ ...run.policy, onNewVersion });
    expect(onNewVersion).not.toHaveBeenCalled();
    run.openScene();
    run.leaveWaiting();
    run.findUpdate();
    expect(onNewVersion).toHaveBeenCalledOnce();
    expect(run.policy.reload).not.toHaveBeenCalled();

    // Before the scene opens the build is taken at once, so there is nothing to offer.
    const next = policyHarness(true);
    onNewVersion.mockClear();
    next.leaveWaiting();
    await registerServiceWorkerWithUpdatePolicy({ ...next.policy, onNewVersion });
    await vi.waitFor(() => expect(next.policy.reload).toHaveBeenCalledOnce());
    expect(onNewVersion).not.toHaveBeenCalled();
  });

  // Offline the new one's files cannot be fetched, so taking it up would only
  // load the one on this device twice.
  it('keeps the build it has when a player starts offline with a new one waiting', async () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    try {
      const run = policyHarness(true);
      run.leaveWaiting();
      await registerServiceWorkerWithUpdatePolicy(run.policy);
      await run.settle();
      expect(run.postMessage).not.toHaveBeenCalled();
      expect(run.policy.reload).not.toHaveBeenCalled();
    } finally {
      Reflect.deleteProperty(navigator, 'onLine');
    }
  });

  it.each([false, true])('tells the worker what a build opened with (cut short: %s)', (cut) => {
    const postMessage = vi.fn();
    installServiceWorkerHarness({ controller: { postMessage } as unknown as ServiceWorker });
    const script = document.head.appendChild(document.createElement('script'));
    script.type = 'module';
    script.src = '/assets/main-DwV4wW66.js';
    const model = `${window.location.origin}/models/silo.glb`;
    const entries = vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
      { name: script.src, initiatorType: 'script', responseStatus: 200 },
      { name: model, initiatorType: 'fetch', responseStatus: 200 },
      { name: `${model}?gone`, initiatorType: 'fetch', responseStatus: 404 },
      { name: `${window.location.origin}/Boogie%20Party.mp3`, initiatorType: 'audio' },
      ...Array.from({ length: cut ? 996 : 1 }, () => ({
        name: 'https://fonts.googleapis.com/css2?family=Inter',
        initiatorType: 'link',
      })),
    ] as unknown as PerformanceEntryList);
    reportBuildOpened();
    entries.mockRestore();
    script.remove();
    const urls = [script.src, model];
    expect(postMessage.mock.calls).toEqual([
      [{ type: 'BUILD_OPENED', cacheVersion: 'development', entry: script.src, urls, cut }],
    ]);
    installServiceWorkerHarness({ controller: null });
    expect(reportBuildOpened).not.toThrow();
  });

  // The browser lists 250 loaded files unless told otherwise; a start has more.
  it.each([true, false])('has room for the whole list of files (controlled: %s)', async (on) => {
    const room = vi.fn();
    vi.stubGlobal('performance', Object.assign(performance, { setResourceTimingBufferSize: room }));
    try {
      await registerServiceWorkerWithUpdatePolicy(policyHarness(on).policy);
      expect(room).toHaveBeenCalledWith(1000);
    } finally {
      Reflect.deleteProperty(performance, 'setResourceTimingBufferSize');
      vi.unstubAllGlobals();
    }
  });

  it('activates a waiting worker on an uncontrolled page without reloading it', async () => {
    const run = policyHarness(false);
    run.leaveWaiting();
    await registerServiceWorkerWithUpdatePolicy(run.policy);
    await vi.waitFor(() => expect(run.postMessage).toHaveBeenCalledOnce());
    await run.settle();

    expect(run.policy.reload).not.toHaveBeenCalled();
  });

  it('hands the first controller the same-origin resources fetched before it, without media', async () => {
    const run = policyHarness(false);
    const origin = window.location.origin;
    const quote = `${origin}/assets/LoadingQuote-DW8DvFiE.js`;
    const lamp = `${origin}/textures/civic-square-lamp-depth.json?v=1`;
    const entries = vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
      { name: quote, initiatorType: 'script' },
      { name: lamp, initiatorType: 'fetch' },
      { name: `${origin}/Boogie%20Party.mp3`, initiatorType: 'audio' },
      { name: 'https://fonts.googleapis.com/css2?family=Inter', initiatorType: 'link' },
    ] as unknown as PerformanceEntryList);
    try {
      await registerServiceWorkerWithUpdatePolicy(run.policy);
      const controllerPost = vi.fn();
      Object.defineProperty(run.harness.container, 'controller', {
        configurable: true,
        get: () => ({ postMessage: controllerPost }),
      });
      run.harness.container.dispatchEvent(new Event('controllerchange'));

      expect(controllerPost).toHaveBeenCalledOnce();
      expect(controllerPost).toHaveBeenCalledWith({ type: 'CACHE_URLS', urls: [quote, lamp] });
      expect(run.policy.reload).not.toHaveBeenCalled();

      // A scene that opened before there was a worker is reported to the first one.
      run.openScene();
      run.harness.container.dispatchEvent(new Event('controllerchange'));
      expect(controllerPost).toHaveBeenLastCalledWith(
        expect.objectContaining({ type: 'BUILD_OPENED' })
      );
    } finally {
      entries.mockRestore();
    }
  });
});

describe('build cache diagnostics failures', () => {
  it('returns partial diagnostics when scoped registration lookup rejects', async () => {
    const harness = installServiceWorkerHarness({ controller: null });
    Object.defineProperty(harness.container, 'getRegistration', {
      configurable: true,
      value: vi
        .fn()
        .mockRejectedValue(new DOMException('Service worker state unavailable', 'UnknownError')),
    });

    await expect(getBuildCacheDiagnostics()).resolves.toMatchObject({
      supported: true,
      controlled: false,
      controllerScriptUrl: null,
      registrationScope: null,
      updateWaiting: false,
      installing: false,
      worker: null,
      cacheEntries: 0,
    });
  });

  it('returns registration diagnostics when worker diagnostics rejects', async () => {
    const harness = installServiceWorkerHarness();
    Object.defineProperty(harness.container, 'controller', {
      configurable: true,
      get: () => {
        throw new DOMException('Controller state unavailable', 'InvalidStateError');
      },
    });

    await expect(getBuildCacheDiagnostics()).resolves.toMatchObject({
      supported: true,
      controlled: false,
      controllerScriptUrl: null,
      registrationScope: 'http://localhost:3000/',
      updateWaiting: false,
      installing: true,
      worker: null,
      cacheEntries: 0,
    });
  });
});

describe('service worker message resources', () => {
  it('degrades every direct message API when the controller getter throws', async () => {
    const harness = installServiceWorkerHarness();
    Object.defineProperty(harness.container, 'controller', {
      configurable: true,
      get: () => {
        throw new DOMException('Controller state unavailable', 'InvalidStateError');
      },
    });
    const prefix = serviceWorkerCachePrefix('/');
    const deleteCache = vi.fn().mockResolvedValue(true);
    vi.stubGlobal('caches', {
      keys: vi.fn().mockResolvedValue([`${prefix}shell`, 'foreign-cache']),
      delete: deleteCache,
    });

    await expect(getServiceWorkerCacheStats()).resolves.toBeNull();
    await expect(getServiceWorkerBuildInfo()).resolves.toBeNull();
    await expect(clearServiceWorkerCache()).resolves.toBe(true);
    expect(deleteCache).toHaveBeenCalledOnce();
    expect(deleteCache).toHaveBeenCalledWith(`${prefix}shell`);
  });

  it('returns null and closes the reply port when message transfer throws', async () => {
    vi.useFakeTimers();
    const controller = {
      postMessage: vi.fn(() => {
        throw new DOMException('Transfer failed', 'DataCloneError');
      }),
    } as unknown as ServiceWorker;
    installServiceWorkerHarness({ controller });
    vi.stubGlobal('MessageChannel', MockMessageChannel);

    await expect(getServiceWorkerCacheStats()).resolves.toBeNull();

    const [{ port1 }] = MockMessageChannel.instances;
    expect(port1.close).toHaveBeenCalledOnce();
    expect(MockMessageChannel.instances[0].port2.close).toHaveBeenCalledOnce();
    expect(port1.onmessage).toBeNull();
    expect(port1.onmessageerror).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('settles an unresponsive request at the deadline and releases its handlers', async () => {
    vi.useFakeTimers();
    const controller = { postMessage: vi.fn() } as unknown as ServiceWorker;
    installServiceWorkerHarness({ controller });
    vi.stubGlobal('MessageChannel', MockMessageChannel);

    const result = getServiceWorkerCacheStats();
    await vi.advanceTimersByTimeAsync(5000);

    await expect(result).resolves.toBeNull();
    const [{ port1 }] = MockMessageChannel.instances;
    expect(port1.close).toHaveBeenCalledOnce();
    expect(port1.onmessage).toBeNull();
    expect(port1.onmessageerror).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('settles a message decoding error immediately and releases its timeout', async () => {
    vi.useFakeTimers();
    const controller = { postMessage: vi.fn() } as unknown as ServiceWorker;
    installServiceWorkerHarness({ controller });
    vi.stubGlobal('MessageChannel', MockMessageChannel);

    const result = getServiceWorkerCacheStats();
    const [{ port1 }] = MockMessageChannel.instances;
    port1.onmessageerror?.(new MessageEvent('messageerror'));

    await expect(result).resolves.toBeNull();
    expect(port1.close).toHaveBeenCalledOnce();
    expect(port1.onmessage).toBeNull();
    expect(port1.onmessageerror).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('direct cache fallback failures', () => {
  it('returns false when enumerating browser caches rejects', async () => {
    installServiceWorkerHarness({ controller: null });
    vi.stubGlobal('caches', {
      keys: vi.fn().mockRejectedValue(new DOMException('Storage unavailable', 'UnknownError')),
      delete: vi.fn(),
    });

    await expect(clearServiceWorkerCache()).resolves.toBe(false);
  });

  it('returns false without touching foreign scopes when a scoped cache deletion rejects', async () => {
    installServiceWorkerHarness({ controller: null });
    const prefix = serviceWorkerCachePrefix('/');
    const deleteCache = vi.fn((name: string) => {
      if (name === `${prefix}broken`) {
        return Promise.reject(new DOMException('Cache is locked', 'InvalidStateError'));
      }
      return Promise.resolve(true);
    });
    vi.stubGlobal('caches', {
      keys: vi.fn().mockResolvedValue([`${prefix}shell`, `${prefix}broken`, 'foreign-cache']),
      delete: deleteCache,
    });

    await expect(clearServiceWorkerCache()).resolves.toBe(false);
    expect(deleteCache).toHaveBeenCalledTimes(2);
    expect(deleteCache).not.toHaveBeenCalledWith('foreign-cache');
  });
});

describe('public/sw.js fetch resilience', () => {
  function runWorkerWithFetch(options: {
    scope?: string;
    fetchMock: ReturnType<typeof vi.fn>;
    openCacheFails?: boolean;
  }) {
    const scope = options.scope ?? 'http://localhost:3000/v0.40/';
    const listeners = new Map<string, (event: unknown) => void>();
    const cacheMap = new Map<string, Map<string, Response>>();
    const cacheStorage = {
      keys: async () => [...cacheMap.keys()],
      delete: async (name: string) => cacheMap.delete(name),
      open: async (name: string) => {
        if (options.openCacheFails) {
          throw new DOMException('Cache storage unavailable', 'InvalidStateError');
        }
        let store = cacheMap.get(name);
        if (!store) {
          store = new Map();
          cacheMap.set(name, store);
        }
        return {
          match: async (req: Request | string) =>
            store!.get(typeof req === 'string' ? req : req.url),
          put: async (req: Request | string, res: Response) => {
            store!.set(typeof req === 'string' ? req : req.url, res);
          },
          keys: async () => [...store!.keys()].map((url) => ({ url })),
        };
      },
    };
    const workerGlobal = {
      registration: { scope },
      location: { origin: new URL(scope).origin },
      clients: { claim: vi.fn().mockResolvedValue(undefined), matchAll: async () => [] },
      skipWaiting: vi.fn().mockResolvedValue(undefined),
      addEventListener: (type: string, listener: (event: unknown) => void): void => {
        listeners.set(type, listener);
      },
    };
    const source = readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8');
    runInNewContext(
      source,
      {
        URL,
        Response,
        Headers,
        fetch: options.fetchMock,
        caches: cacheStorage,
        console: { warn: vi.fn() },
        setTimeout,
        clearTimeout,
        self: workerGlobal,
      },
      { filename: 'public/sw.js' }
    );
    return async (request: Request): Promise<Response> => {
      const listener = listeners.get('fetch');
      if (!listener) throw new Error('fetch listener not registered');
      let responsePromise: Promise<Response> | undefined;
      const pending: Promise<unknown>[] = [];
      listener({
        request,
        respondWith: (p: Promise<Response>) => {
          responsePromise = p;
        },
        waitUntil: (p: Promise<unknown>) => {
          pending.push(Promise.resolve(p));
        },
      });
      if (!responsePromise) throw new Error('worker did not intercept request');
      const response = await responsePromise;
      await Promise.all(pending);
      return response;
    };
  }

  it('retries a transient 503 on cacheFirst world assets and returns the recovered 200', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('busy', { status: 503 }))
      .mockResolvedValueOnce(new Response('glb-ok', { status: 200 }));
    const dispatchFetch = runWorkerWithFetch({ fetchMock });

    const response = await dispatchFetch(
      new Request('http://localhost:3000/v0.40/models/world/barn-crafted.glb')
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('glb-ok');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('degrades to network cleanly when CacheStorage rejects during cacheFirst', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('asset-ok', { status: 200 }));
    const dispatchFetch = runWorkerWithFetch({ fetchMock, openCacheFails: true });

    const response = await dispatchFetch(
      new Request('http://localhost:3000/v0.40/models/world/barn-crafted.glb')
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('asset-ok');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('routes phonon chunks to the optional cache and buffers body before cache.put', async () => {
    const scope = 'http://localhost:3000/v0.40/';
    const listeners = new Map<string, (event: unknown) => void>();
    const openedCaches: string[] = [];
    const putSpy = vi.fn().mockResolvedValue(undefined);
    const cacheStorage = {
      open: async (name: string) => {
        openedCaches.push(name);
        return {
          match: async () => undefined,
          put: putSpy,
        };
      },
    };
    let resolveBody!: (buf: ArrayBuffer) => void;
    const bodyPromise = new Promise<ArrayBuffer>((resolve) => {
      resolveBody = resolve;
    });
    const makeResponse = (arrayBufferImpl: () => Promise<ArrayBuffer>) => ({
      status: 200,
      statusText: 'OK',
      type: 'basic',
      headers: new Headers({ 'Content-Type': 'application/javascript' }),
      clone: () => ({
        status: 200,
        statusText: 'OK',
        type: 'basic',
        headers: new Headers({ 'Content-Type': 'application/javascript' }),
        arrayBuffer: arrayBufferImpl,
      }),
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(makeResponse(() => bodyPromise))
      .mockResolvedValueOnce(
        makeResponse(() => Promise.reject(new DOMException('Aborted', 'AbortError')))
      );

    runInNewContext(
      readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8'),
      {
        URL,
        Response,
        Headers,
        fetch: fetchMock,
        caches: cacheStorage,
        console: { warn: vi.fn() },
        setTimeout,
        clearTimeout,
        self: {
          registration: { scope },
          location: { origin: new URL(scope).origin },
          addEventListener: (type: string, listener: (event: unknown) => void): void => {
            listeners.set(type, listener);
          },
        },
      },
      { filename: 'public/sw.js' }
    );

    const listener = listeners.get('fetch')!;
    let responsePromise!: Promise<Response>;
    const pending: Promise<unknown>[] = [];
    listener({
      request: new Request('http://localhost:3000/v0.40/assets/phonon-abc12345.js'),
      respondWith: (p: Promise<Response>) => {
        responsePromise = p;
      },
      waitUntil: (p: Promise<unknown>) => {
        pending.push(Promise.resolve(p));
      },
    });
    await responsePromise;
    await Promise.resolve();

    // Routed to optional cache (not shell) and cache.put must wait for body buffering.
    expect(openedCaches).toEqual(['mill-v0.40-optional-development']);
    expect(putSpy).not.toHaveBeenCalled();

    resolveBody(new TextEncoder().encode('export default 1;').buffer);
    await Promise.all(pending);
    expect(putSpy).toHaveBeenCalledTimes(1);

    // An aborted stream must never invoke cache.put.
    const abortPending: Promise<unknown>[] = [];
    let abortResponsePromise!: Promise<Response>;
    listener({
      request: new Request('http://localhost:3000/v0.40/assets/phonon-aborted99.js'),
      respondWith: (p: Promise<Response>) => {
        abortResponsePromise = p;
      },
      waitUntil: (p: Promise<unknown>) => {
        abortPending.push(Promise.resolve(p));
      },
    });
    await abortResponsePromise;
    await Promise.all(abortPending);
    expect(putSpy).toHaveBeenCalledTimes(1);
  });

  it('aborts a stalled attempt-1 hashed chunk fetch at timeout and retries untimed on attempt 2', async () => {
    vi.useFakeTimers();
    const scope = 'http://localhost:3000/v0.40/';
    const listeners = new Map<string, (event: unknown) => void>();
    const signals: Array<AbortSignal | undefined> = [];
    const fetchMock = vi.fn((_req: unknown, init?: RequestInit) => {
      signals.push(init?.signal ?? undefined);
      if (signals.length === 1) {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('Timed out', 'AbortError'))
          );
        });
      }
      return Promise.resolve(new Response('export const ok = true;', { status: 200 }));
    });

    runInNewContext(
      readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8'),
      {
        URL,
        Response,
        Headers,
        AbortController,
        fetch: fetchMock,
        caches: {
          open: async () => ({
            match: async () => undefined,
            put: vi.fn().mockResolvedValue(undefined),
          }),
        },
        console: { warn: vi.fn() },
        setTimeout: (...args: Parameters<typeof setTimeout>) => globalThis.setTimeout(...args),
        clearTimeout: (id: ReturnType<typeof setTimeout>) => globalThis.clearTimeout(id),
        self: {
          registration: { scope },
          location: { origin: new URL(scope).origin },
          addEventListener: (type: string, listener: (event: unknown) => void): void => {
            listeners.set(type, listener);
          },
        },
      },
      { filename: 'public/sw.js' }
    );

    const listener = listeners.get('fetch')!;
    let responsePromise!: Promise<Response>;
    const pending: Promise<unknown>[] = [];
    listener({
      request: new Request('http://localhost:3000/v0.40/assets/AICommandCenter-abc12345.js'),
      respondWith: (p: Promise<Response>) => {
        responsePromise = p;
      },
      waitUntil: (p: Promise<unknown>) => {
        pending.push(Promise.resolve(p));
      },
    });

    // Advance past the 5000ms attempt-1 timeout + 250ms retry backoff delay.
    await vi.advanceTimersByTimeAsync(5300);

    const response = await responsePromise;
    await Promise.all(pending);

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('export const ok = true;');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(signals[0]?.aborted).toBe(true);
    expect(signals[1]).toBeUndefined();
  });

  it('bypasses audio and video element requests without a Range header', async () => {
    const scope = 'http://localhost:3000/v0.40/';
    const listeners = new Map<string, (event: unknown) => void>();
    const fetchMock = vi.fn().mockResolvedValue(new Response('ok', { status: 200 }));

    runInNewContext(
      readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8'),
      {
        URL,
        Response,
        Headers,
        fetch: fetchMock,
        caches: {
          open: async () => ({
            match: async () => undefined,
            put: vi.fn().mockResolvedValue(undefined),
          }),
        },
        console: { warn: vi.fn() },
        setTimeout,
        clearTimeout,
        self: {
          registration: { scope },
          location: { origin: new URL(scope).origin },
          addEventListener: (type: string, listener: (event: unknown) => void): void => {
            listeners.set(type, listener);
          },
        },
      },
      { filename: 'public/sw.js' }
    );

    const listener = listeners.get('fetch')!;
    const dispatch = async (request: {
      url: string;
      method: string;
      destination: string;
      headers: Headers;
    }) => {
      let intercepted: Promise<Response> | undefined;
      const pending: Promise<unknown>[] = [];
      listener({
        request,
        respondWith: (p: Promise<Response>) => {
          intercepted = p;
        },
        waitUntil: (p: Promise<unknown>) => {
          pending.push(Promise.resolve(p));
        },
      });
      if (intercepted) await intercepted;
      await Promise.all(pending);
      return Boolean(intercepted);
    };

    expect(
      await dispatch({
        url: 'http://localhost:3000/v0.40/audio/millos-originals/01-the-mill-wakes.mp3',
        method: 'GET',
        destination: 'audio',
        headers: new Headers(),
      })
    ).toBe(false);
    expect(
      await dispatch({
        url: 'http://localhost:3000/v0.40/video/intro.mp4',
        method: 'GET',
        destination: 'video',
        headers: new Headers(),
      })
    ).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();

    // Normal script chunks are still intercepted.
    expect(
      await dispatch({
        url: 'http://localhost:3000/v0.40/assets/AICommandCenter-abc12345.js',
        method: 'GET',
        destination: 'script',
        headers: new Headers(),
      })
    ).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
