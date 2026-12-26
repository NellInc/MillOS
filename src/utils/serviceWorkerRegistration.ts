type ServiceWorkerCallback = (registration: ServiceWorkerRegistration) => void;

export interface ServiceWorkerConfig {
  onSuccess?: ServiceWorkerCallback;
  onUpdate?: ServiceWorkerCallback;
  onError?: (error: Error) => void;
}

export interface ServiceWorkerCacheEntry {
  entries: number;
  urls: string[];
  truncated?: boolean;
}

export type ServiceWorkerCacheStats = Record<string, ServiceWorkerCacheEntry>;

export interface ServiceWorkerBuildInfo {
  buildId: string;
  cacheVersion: string;
  scope: string;
  scopeKey: string;
  caches: ServiceWorkerCacheStats;
}

export interface BuildCacheDiagnostics {
  appBuildId: string;
  appCacheVersion: string;
  online: boolean;
  supported: boolean;
  controlled: boolean;
  controllerScriptUrl: string | null;
  registrationScope: string | null;
  updateWaiting: boolean;
  installing: boolean;
  worker: ServiceWorkerBuildInfo | null;
  cacheEntries: number;
}

export const APP_BUILD_ID =
  typeof __MILLOS_BUILD_ID__ === 'string' ? __MILLOS_BUILD_ID__ : 'development';
export const APP_CACHE_VERSION =
  typeof __MILLOS_CACHE_VERSION__ === 'string' ? __MILLOS_CACHE_VERSION__ : 'development';

function basePath(): string {
  const configured = import.meta.env?.BASE_URL || '/';
  return configured.endsWith('/') ? configured : `${configured}/`;
}

export function serviceWorkerScopeKey(scopePath = basePath()): string {
  const normalized = scopePath.startsWith('/') ? scopePath : `/${scopePath}`;
  const withTrailingSlash = normalized.endsWith('/') ? normalized : `${normalized}/`;
  if (withTrailingSlash === '/') return 'root';
  return withTrailingSlash.replace(/^\/|\/$/g, '').replace(/[^a-zA-Z0-9._-]/g, '_');
}

/** Not `millos-`: the archived releases on this site clear every cache that starts so. */
export function serviceWorkerCachePrefix(scopePath = basePath()): string {
  return `mill-${serviceWorkerScopeKey(scopePath)}-`;
}

export function isServiceWorkerSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
}

function emitStatusChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('millos:service-worker-status'));
  }
}

let registrationAttempt = 0;
let activeRegistrationAttempt = 0;
let invalidatedRegistrationAttempt = 0;
let releaseRegistrationListeners: (() => void) | null = null;

function replaceRegistrationListeners(
  registration: ServiceWorkerRegistration,
  container: ServiceWorkerContainer,
  config?: ServiceWorkerConfig
): void {
  releaseRegistrationListeners?.();

  const workerListeners = new Map<ServiceWorker, EventListener>();
  const stopTrackingWorker = (worker: ServiceWorker): void => {
    const listener = workerListeners.get(worker);
    if (!listener) return;
    worker.removeEventListener('statechange', listener);
    workerListeners.delete(worker);
  };

  const onUpdateFound = (): void => {
    const installingWorker = registration.installing;
    if (!installingWorker || workerListeners.has(installingWorker)) return;

    emitStatusChange();
    const onStateChange = (): void => {
      emitStatusChange();
      if (installingWorker.state === 'redundant') {
        stopTrackingWorker(installingWorker);
        return;
      }
      if (installingWorker.state !== 'installed') return;

      stopTrackingWorker(installingWorker);
      if (container.controller) {
        config?.onUpdate?.(registration);
      } else {
        config?.onSuccess?.(registration);
      }
    };
    workerListeners.set(installingWorker, onStateChange);
    installingWorker.addEventListener('statechange', onStateChange);
  };

  registration.addEventListener('updatefound', onUpdateFound);
  container.addEventListener('controllerchange', emitStatusChange);

  let released = false;
  const release = (): void => {
    if (released) return;
    released = true;
    registration.removeEventListener('updatefound', onUpdateFound);
    container.removeEventListener('controllerchange', emitStatusChange);
    for (const worker of workerListeners.keys()) {
      stopTrackingWorker(worker);
    }
    if (releaseRegistrationListeners === release) {
      releaseRegistrationListeners = null;
    }
  };
  releaseRegistrationListeners = release;
}

export async function registerServiceWorker(
  config?: ServiceWorkerConfig
): Promise<ServiceWorkerRegistration | null> {
  if (!isServiceWorkerSupported()) return null;

  const isDev = import.meta.env?.DEV;
  const forceEnable = import.meta.env?.VITE_ENABLE_SW === 'true';
  if (isDev && !forceEnable) return null;

  const attempt = ++registrationAttempt;
  try {
    const scope = basePath();
    const container = navigator.serviceWorker;
    const registration = await container.register(`${scope}sw.js`, {
      scope,
      updateViaCache: 'none',
    });

    // Promote the newest successful attempt, rather than only the newest
    // started attempt. A later concurrent failure must not permanently suppress
    // an earlier success, while a later success still replaces older callbacks.
    if (attempt > invalidatedRegistrationAttempt && attempt > activeRegistrationAttempt) {
      activeRegistrationAttempt = attempt;
      replaceRegistrationListeners(registration, container, config);
      emitStatusChange();
    }
    return registration;
  } catch (error) {
    config?.onError?.(error as Error);
    emitStatusChange();
    return null;
  }
}

export async function unregisterServiceWorker(): Promise<boolean> {
  const releaseListeners = releaseRegistrationListeners;
  // Claim the attempt number now, but only invalidate in-flight registrations
  // once the unregister has actually succeeded; a failed unregister must not
  // leave a concurrent successful register() without its listeners.
  const attempt = ++registrationAttempt;
  if (!isServiceWorkerSupported()) return false;
  try {
    const registration = await navigator.serviceWorker.getRegistration(basePath());
    if (!registration) {
      invalidatedRegistrationAttempt = Math.max(invalidatedRegistrationAttempt, attempt);
      releaseListeners?.();
      return true;
    }

    const unregistered = (await registration.unregister()) === true;
    if (unregistered) {
      invalidatedRegistrationAttempt = Math.max(invalidatedRegistrationAttempt, attempt);
      releaseListeners?.();
    }
    return unregistered;
  } catch {
    return false;
  }
}

const UPDATE_CHECK_DEADLINE_MS = 10_000;

export async function updateServiceWorker(): Promise<boolean> {
  if (!isServiceWorkerSupported()) return false;
  try {
    const registration = await navigator.serviceWorker.getRegistration(basePath());
    if (!registration) return false;
    // update() fetches the worker script; on a stalled connection it can hang,
    // and the diagnostics panel holds its buttons until it settles.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => resolve('timeout'), UPDATE_CHECK_DEADLINE_MS);
    });
    let outcome: 'done' | 'timeout';
    try {
      const updatePromise = registration.update().then(() => 'done' as const);
      // Swallow a late rejection if the deadline fires before update() settles.
      updatePromise.catch(() => undefined);
      outcome = await Promise.race([updatePromise, deadline]);
    } finally {
      clearTimeout(timer);
    }
    if (outcome === 'timeout') return false;
    emitStatusChange();
    return true;
  } catch {
    return false;
  }
}

export async function activateWaitingServiceWorker(): Promise<boolean> {
  if (!isServiceWorkerSupported()) return false;
  const container = navigator.serviceWorker;
  let registration: ServiceWorkerRegistration | undefined;
  try {
    registration = await container.getRegistration(basePath());
  } catch {
    return false;
  }
  const waiting = registration?.waiting;
  if (!waiting) return false;

  return new Promise((resolve) => {
    let settled = false;
    function onControllerChange(): void {
      finish(true);
    }
    function finish(result: boolean): void {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      container.removeEventListener('controllerchange', onControllerChange);
      resolve(result);
    }
    const timeout = window.setTimeout(() => finish(false), 5000);
    container.addEventListener('controllerchange', onControllerChange);
    try {
      waiting.postMessage({ type: 'SKIP_WAITING' });
    } catch {
      finish(false);
    }
  });
}

export const SERVICE_WORKER_UPDATE_WAITING_MESSAGE =
  'A new MillOS build is waiting; reload to activate it.';
export const SERVICE_WORKER_UPDATE_ACTIVE_MESSAGE =
  'A new MillOS build is now active; reload to use it.';

export interface ServiceWorkerUpdatePolicy {
  /** True once the scene has opened; a build update must never reload it. */
  isSessionActive: () => boolean;
  reload: () => void;
  warn: (message: string) => void;
  /** A new build is ready and only a reload the player chooses will bring it. */
  onNewVersion?: () => void;
}

/**
 * Register the worker and decide when a new build may reload the page.
 *
 * A new worker used to park in `waiting` until every tab closed, so a deploy
 * never reached open tabs; activating it and reloading fixed that, but did so
 * mid-session too. The rule now has four parts:
 * (a) an update found while the scene is open stays waiting, with a warning;
 * (b) a controller change never reloads a tab whose scene is open;
 * (c) at the next startup, before the scene opens, a waiting worker is
 *     activated and the page reloads once, so a build is never stranded.
 * (d) offline, a waiting worker stays waiting: the build this device can
 *     still play would only load twice. That build is safe either way: the
 *     worker keeps its files until the new one has opened (reportBuildOpened),
 *     also when the browser changes over by itself once the last tab is closed.
 * Working if an open scene is never reloaded by a deploy, the reload after a
 * deploy happens on the loader of the next startup instead, and an offline
 * startup keeps the build it has.
 */
let releaseUpdatePolicyListener: (() => void) | null = null;

// Startup fetches a few hundred resources; the default 250-entry buffer would
// drop the ones the worker most needs to be told of.
const RESOURCE_TIMING_BUFFER_SIZE = 1000;

/**
 * The files of this site the page has loaded so far, but for sounds, films and
 * what the server refused. `cut` says the browser had no room for all of them.
 */
function loadedFiles(): { urls: string[]; cut: boolean } {
  if (typeof performance?.getEntriesByType !== 'function') return { urls: [], cut: false };
  const prefix = `${window.location.origin}/`;
  const urls = new Set<string>();
  const entries = performance.getEntriesByType('resource');
  for (const entry of entries) {
    const { initiatorType, name, responseStatus } = entry as PerformanceResourceTiming;
    if (initiatorType === 'audio' || initiatorType === 'video' || responseStatus >= 400) continue;
    if (typeof name === 'string' && name.startsWith(prefix)) urls.add(name);
  }
  return { urls: [...urls], cut: entries.length >= RESOURCE_TIMING_BUFFER_SIZE };
}

/**
 * Hand the newly controlling worker every same-origin resource this page
 * fetched while uncontrolled. Those requests never reached its fetch handler,
 * so without this a first visit cannot boot offline. Best effort: failure only
 * costs offline boot. Working if one visit followed by an offline reload boots
 * past the loader.
 */
export function cacheResourcesLoadedBeforeControl(): void {
  try {
    const controller = navigator.serviceWorker?.controller;
    const urls = controller ? loadedFiles().urls : [];
    if (urls.length > 0) controller?.postMessage({ type: 'CACHE_URLS', urls });
  } catch {
    // A missed hand-off only costs offline boot on this visit.
  }
}

/**
 * The workers published up to December 2026 do not know the message below, and
 * this build is played under one of them first when its scene opens before its
 * own has installed. So the page leaves their caches the note that sw.js would.
 * Working if a start with no network then opens this build, and not one that was
 * installed here and never played.
 */
async function noteForPublishedWorker(entry: string): Promise<void> {
  const shells = `millos-${serviceWorkerScopeKey()}-shell-`;
  if (!(await caches.keys()).some((name) => name.startsWith(shells))) return;
  const name = `${shells}${(await getServiceWorkerBuildInfo())?.cacheVersion}`;
  if (!(await caches.has(name))) return;
  const shell = await caches.open(name);
  const scope = new URL(basePath(), window.location.origin);
  for (const { url } of await shell.keys()) {
    if (![scope.pathname, `${scope.pathname}index.html`].includes(new URL(url).pathname)) continue;
    const page = await shell.match(url);
    if (!page || !(await page.clone().text()).includes(new URL(entry).pathname)) continue;
    await shell.put(new URL('last-opened-page', scope).href, page);
    return;
  }
}

/**
 * Tell the worker this build's scene has opened, and with which files. It stores
 * those it lacks, keeps this page for a start with no network, and, being of the
 * same build, lets the last build's files go. The entry script names the page
 * among those the worker holds. Missed, it is said again at the next start.
 */
export async function reportBuildOpened(): Promise<void> {
  try {
    const controller = navigator.serviceWorker?.controller;
    const entry = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src;
    if (!controller) return;
    controller.postMessage({
      type: 'BUILD_OPENED',
      cacheVersion: APP_CACHE_VERSION,
      entry,
      ...loadedFiles(),
    });
    if (entry) await noteForPublishedWorker(entry);
  } catch {
    // The next start says it again.
  }
}

export async function registerServiceWorkerWithUpdatePolicy(
  policy: ServiceWorkerUpdatePolicy,
  config?: ServiceWorkerConfig
): Promise<ServiceWorkerRegistration | null> {
  if (!isServiceWorkerSupported()) return null;
  const container = navigator.serviceWorker;
  let hadController = false;
  try {
    hadController = Boolean(container.controller);
  } catch {
    hadController = false;
  }
  try {
    performance.setResourceTimingBufferSize?.(RESOURCE_TIMING_BUFFER_SIZE);
  } catch {
    // Older engines keep their default buffer.
  }

  let reloading = false;
  const reloadOnce = (): void => {
    if (reloading) return;
    if (policy.isSessionActive()) {
      policy.warn(SERVICE_WORKER_UPDATE_ACTIVE_MESSAGE);
      policy.onNewVersion?.();
      return;
    }
    reloading = true;
    policy.reload();
  };
  releaseUpdatePolicyListener?.();
  const onControllerChange = (): void => {
    // First install claims the page without a build change; only a
    // replacement controller means the shell on screen is stale. A first
    // claim instead hands over what this page loaded before it.
    if (hadController) {
      reloadOnce();
      return;
    }
    cacheResourcesLoadedBeforeControl();
    // A scene that opened first had no worker to tell.
    if (policy.isSessionActive()) void reportBuildOpened();
  };
  container.addEventListener('controllerchange', onControllerChange);
  releaseUpdatePolicyListener = () => {
    container.removeEventListener('controllerchange', onControllerChange);
    releaseUpdatePolicyListener = null;
  };

  let activating = false;
  const activateWaiting = (reloadWhenActivated: boolean): void => {
    if (activating || reloading) return;
    if (policy.isSessionActive() || navigator.onLine === false) {
      policy.warn(SERVICE_WORKER_UPDATE_WAITING_MESSAGE);
      policy.onNewVersion?.();
      return;
    }
    activating = true;
    void activateWaitingServiceWorker().then((activated) => {
      activating = false;
      if (!activated) {
        policy.warn(SERVICE_WORKER_UPDATE_WAITING_MESSAGE);
        policy.onNewVersion?.();
      } else if (reloadWhenActivated) reloadOnce();
    });
  };

  const registration = await registerServiceWorker({
    ...config,
    onUpdate: (updated) => {
      config?.onUpdate?.(updated);
      activateWaiting(true);
    },
  });
  // A build that finished installing in an earlier session. An uncontrolled
  // page already loaded its shell from the network, so only the controller
  // change (when there was a previous controller) reloads it.
  if (registration?.waiting) activateWaiting(false);
  return registration;
}

async function postMessageWithReply<T>(
  type: 'CLEAR_CACHE' | 'GET_CACHE_SIZE' | 'GET_BUILD_INFO',
  worker?: ServiceWorker | null
): Promise<T | null> {
  if (!isServiceWorkerSupported()) return null;
  let controller: ServiceWorker | null;
  try {
    controller = worker ?? navigator.serviceWorker.controller;
  } catch {
    return null;
  }
  if (!controller) return null;

  return new Promise((resolve) => {
    let messageChannel: MessageChannel;
    try {
      messageChannel = new MessageChannel();
    } catch {
      resolve(null);
      return;
    }

    let settled = false;
    function finish(value: T | null): void {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      messageChannel.port1.onmessage = null;
      messageChannel.port1.onmessageerror = null;
      messageChannel.port1.close();
      resolve(value);
    }
    const timeout = window.setTimeout(() => finish(null), 5000);
    messageChannel.port1.onmessage = (event: MessageEvent<T>) => finish(event.data);
    messageChannel.port1.onmessageerror = () => finish(null);
    try {
      controller.postMessage({ type }, [messageChannel.port2]);
    } catch {
      messageChannel.port2.close();
      finish(null);
    }
  });
}

async function clearDirectScopedCaches(): Promise<boolean> {
  if (typeof window === 'undefined' || !('caches' in window)) return false;
  try {
    const cacheStorage = window.caches;
    // The second is what the builds published up to December 2026 called theirs.
    const prefixes = [serviceWorkerCachePrefix(), `millos-${serviceWorkerScopeKey()}-`];
    const names = await cacheStorage.keys();
    const results = await Promise.allSettled(
      names
        .filter((name) => prefixes.some((prefix) => name.startsWith(prefix)))
        .map((name) => cacheStorage.delete(name))
    );
    return results.every((result) => result.status === 'fulfilled' && result.value);
  } catch {
    return false;
  }
}

export async function clearServiceWorkerCache(): Promise<boolean> {
  const response = await postMessageWithReply<{ success?: boolean }>('CLEAR_CACHE');
  if (response) return response.success === true;
  return clearDirectScopedCaches();
}

export async function getServiceWorkerCacheStats(): Promise<ServiceWorkerCacheStats | null> {
  return postMessageWithReply<ServiceWorkerCacheStats>('GET_CACHE_SIZE');
}

export async function getServiceWorkerBuildInfo(): Promise<ServiceWorkerBuildInfo | null> {
  return postMessageWithReply<ServiceWorkerBuildInfo>('GET_BUILD_INFO');
}

/**
 * Whether the newest worker here is of the build this page is. The network sends a
 * new release's page before its worker has installed, so the "new" build a page
 * finds can be its own. A build made without a commit has no name to tell it by.
 */
export async function isNewestWorkerOurs(): Promise<boolean> {
  if (!isServiceWorkerSupported() || APP_CACHE_VERSION.endsWith('-local')) return false;
  try {
    const registration = await navigator.serviceWorker.getRegistration(basePath());
    const info = await postMessageWithReply<ServiceWorkerBuildInfo>(
      'GET_BUILD_INFO',
      registration?.waiting
    );
    return info?.cacheVersion === APP_CACHE_VERSION;
  } catch {
    return false;
  }
}

export async function getBuildCacheDiagnostics(): Promise<BuildCacheDiagnostics> {
  const supported = isServiceWorkerSupported();
  let container: ServiceWorkerContainer | null = null;
  let registration: ServiceWorkerRegistration | undefined;
  let worker: ServiceWorkerBuildInfo | null = null;
  let controller: ServiceWorker | null = null;

  if (supported) {
    try {
      container = navigator.serviceWorker;
      registration = await container.getRegistration(basePath());
    } catch {
      registration = undefined;
    }

    try {
      worker = await getServiceWorkerBuildInfo();
    } catch {
      worker = null;
    }

    try {
      controller = container?.controller ?? null;
    } catch {
      controller = null;
    }
  }

  const cacheEntries =
    worker && worker.caches && typeof worker.caches === 'object'
      ? Object.values(worker.caches).reduce(
          (total, cache) =>
            total + (cache && Number.isFinite(cache.entries) ? Math.max(0, cache.entries) : 0),
          0
        )
      : 0;

  return {
    appBuildId: APP_BUILD_ID,
    appCacheVersion: APP_CACHE_VERSION,
    online: typeof navigator === 'undefined' ? true : navigator.onLine,
    supported,
    controlled: Boolean(controller),
    controllerScriptUrl: controller?.scriptURL ?? null,
    registrationScope: registration?.scope ?? null,
    updateWaiting: Boolean(registration?.waiting),
    installing: Boolean(registration?.installing),
    worker,
    cacheEntries,
  };
}

export function isRunningOffline(): boolean {
  return typeof navigator !== 'undefined' && !navigator.onLine;
}

export function addConnectivityListener(callback: (online: boolean) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handleOnline = (): void => callback(true);
  const handleOffline = (): void => callback(false);
  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);
  return () => {
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('offline', handleOffline);
  };
}
