import * as THREE from 'three';

export interface AssetFetchRetryOptions {
  /** Maximum total attempts per asset (initial try + retries). */
  maxAttempts?: number;
  /** Base backoff delay in ms for the first retry; doubles per retry. */
  baseDelayMs?: number;
  /** Maximum concurrent network asset downloads across FileLoader and ImageLoader. */
  maxConcurrent?: number;
}

const DEFAULT_MAX_ATTEMPTS = 3;
const DEFAULT_BASE_DELAY_MS = 400;
const DEFAULT_MAX_CONCURRENT = 20;
const RETRYABLE_HTTP_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504]);

interface FileCallbacks {
  onLoad?: (data: string | ArrayBuffer) => void;
  onProgress?: (event: ProgressEvent) => void;
  onError?: (err: unknown) => void;
}

interface ImageCallbacks {
  onLoad?: (image: HTMLImageElement) => void;
  onError?: (event: unknown) => void;
}

interface ActiveFileLoad {
  callbacks: FileCallbacks[];
  abortCurrent: () => void;
  cancelled: boolean;
}

interface ActiveImageLoad {
  image: HTMLImageElement;
  callbacks: ImageCallbacks[];
}

interface QueueEntry {
  priority: boolean;
  start: () => void;
}

type FileLoaderLoadFn = typeof THREE.FileLoader.prototype.load;
type ImageLoaderLoadFn = typeof THREE.ImageLoader.prototype.load;

interface LoaderWithAbort extends THREE.FileLoader {
  _abortController?: AbortController;
}

let installed = false;
let originalFileLoad: FileLoaderLoadFn | null = null;
let originalImageLoad: ImageLoaderLoadFn | null = null;

function isInlineUrl(url: string): boolean {
  return url.startsWith('data:') || url.startsWith('blob:');
}

function isPriorityAssetUrl(url: string): boolean {
  return /\/draco\/|\.wasm(?:$|\?)|\.json(?:$|\?)/i.test(url);
}

function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const name = (error as { name?: unknown }).name;
  return name === 'AbortError';
}

function isInvalidUrlError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: unknown }).code;
  if (code === 'ERR_INVALID_URL') return true;
  const cause = (error as { cause?: { code?: unknown } }).cause;
  if (cause?.code === 'ERR_INVALID_URL') return true;
  return (
    error instanceof TypeError &&
    typeof error.message === 'string' &&
    error.message.includes('Failed to parse URL')
  );
}

export function isRetryableAssetError(error: unknown): boolean {
  if (isAbortError(error) || isInvalidUrlError(error)) return false;
  if (error && typeof error === 'object' && 'response' in error) {
    const status = (error as { response?: { status?: unknown } }).response?.status;
    if (typeof status === 'number') {
      return RETRYABLE_HTTP_STATUSES.has(status);
    }
  }
  return true;
}

function createSilentManager(parent: THREE.LoadingManager): THREE.LoadingManager {
  const silent = new THREE.LoadingManager();
  silent.resolveURL = (url: string) => parent.resolveURL(url);
  silent.itemStart = () => {};
  silent.itemEnd = () => {};
  silent.itemError = () => {};
  return silent;
}

function computeRetryDelayMs(baseDelayMs: number, retryIndex: number): number {
  if (baseDelayMs <= 0) return 0;
  const exponential = baseDelayMs * Math.pow(2, retryIndex);
  // Small deterministic-range jitter so retried streams do not synchronize into a thundering herd.
  const jitter = Math.round(exponential * 0.2 * Math.random());
  return exponential + jitter;
}

/**
 * Installs bounded concurrency and automatic retry for Three.js FileLoader and
 * ImageLoader requests before startup asset preloading begins.
 *
 * WHY: `preloadStartupWorldAssets` enqueues 150+ GLB and texture downloads at
 * once. On HTTP/2 CDNs (Fastly/GitHub Pages), corporate proxies, or mobile
 * networks, firing 150+ simultaneous streams triggers transient stream resets,
 * 429/503 responses, and starves Vite's lazy scene JS chunks. Three's built-in
 * loaders have zero retry and immediately call `DefaultLoadingManager.itemError`,
 * which permanently halts startup on "Loading could not finish".
 *
 * This wrapper:
 * 1. Keeps `DefaultLoadingManager.itemStart`/`itemEnd` balanced (once per
 *    logical asset) and never fires `itemError` unless every retry fails.
 * 2. Caps in-flight binary/texture downloads so JS chunks and DRACO decoders
 *    retain immediate HTTP/2 priority.
 * 3. Retries transient network/stream/5xx/429 failures with backoff while
 *    failing fast on 404/403/401/400 and explicit aborts.
 */
export function installAssetFetchRetry(options: AssetFetchRetryOptions = {}): void {
  if (installed) return;
  installed = true;

  const rawMaxAttempts =
    typeof options.maxAttempts === 'number' && Number.isFinite(options.maxAttempts)
      ? options.maxAttempts
      : DEFAULT_MAX_ATTEMPTS;
  const rawBaseDelayMs =
    typeof options.baseDelayMs === 'number' && Number.isFinite(options.baseDelayMs)
      ? options.baseDelayMs
      : DEFAULT_BASE_DELAY_MS;
  const rawMaxConcurrent =
    typeof options.maxConcurrent === 'number' && Number.isFinite(options.maxConcurrent)
      ? options.maxConcurrent
      : DEFAULT_MAX_CONCURRENT;
  const maxAttempts = Math.max(1, Math.floor(rawMaxAttempts));
  const baseDelayMs = Math.max(0, Math.floor(rawBaseDelayMs));
  const maxConcurrent = Math.max(1, Math.floor(rawMaxConcurrent));

  let activeSlots = 0;
  const queue: QueueEntry[] = [];

  const pumpQueue = (): void => {
    while (activeSlots < maxConcurrent && queue.length > 0) {
      const next = queue.shift();
      if (!next) break;
      activeSlots += 1;
      next.start();
    }
  };

  const acquireSlot = (priority: boolean): Promise<() => void> =>
    new Promise((resolve) => {
      const entry: QueueEntry = {
        priority,
        start: () => {
          let released = false;
          resolve(() => {
            if (released) return;
            released = true;
            activeSlots = Math.max(0, activeSlots - 1);
            pumpQueue();
          });
        },
      };
      if (priority) {
        const insertAt = queue.findIndex((item) => !item.priority);
        if (insertAt === -1) queue.push(entry);
        else queue.splice(insertAt, 0, entry);
      } else {
        queue.push(entry);
      }
      pumpQueue();
    });

  const fileInFlightByManager = new WeakMap<THREE.LoadingManager, Map<string, ActiveFileLoad>>();
  const imageInFlightByManager = new WeakMap<THREE.LoadingManager, Map<string, ActiveImageLoad>>();

  const getFileMap = (manager: THREE.LoadingManager): Map<string, ActiveFileLoad> => {
    let map = fileInFlightByManager.get(manager);
    if (!map) {
      map = new Map();
      fileInFlightByManager.set(manager, map);
    }
    return map;
  };

  const getImageMap = (manager: THREE.LoadingManager): Map<string, ActiveImageLoad> => {
    let map = imageInFlightByManager.get(manager);
    if (!map) {
      map = new Map();
      imageInFlightByManager.set(manager, map);
    }
    return map;
  };

  originalFileLoad = THREE.FileLoader.prototype.load;
  originalImageLoad = THREE.ImageLoader.prototype.load;

  const baseFileLoad = originalFileLoad;
  const baseImageLoad = originalImageLoad;

  THREE.FileLoader.prototype.load = function patchedFileLoad(
    this: LoaderWithAbort,
    url: string,
    onLoad?: (data: string | ArrayBuffer) => void,
    onProgress?: (event: ProgressEvent) => void,
    onError?: (err: unknown) => void
  ) {
    const rawUrl = url === undefined ? '' : url;
    const withPath = this.path !== undefined ? this.path + rawUrl : rawUrl;
    const resolvedUrl = this.manager.resolveURL(withPath);

    if (isInlineUrl(resolvedUrl) || THREE.Cache.get(`file:${resolvedUrl}`) !== undefined) {
      return baseFileLoad.call(this, url, onLoad, onProgress, onError);
    }

    const outerManager = this.manager;
    const responseType = this.responseType;
    const mimeType = this.mimeType;
    const requestHeader = { ...this.requestHeader };
    const withCredentials = this.withCredentials;
    const dedupeKey = `${resolvedUrl}|${responseType}|${mimeType}`;
    const inFlightMap = getFileMap(outerManager);
    const existing = inFlightMap.get(dedupeKey);

    if (existing) {
      existing.callbacks.push({ onLoad, onProgress, onError });
      return;
    }

    const entry: ActiveFileLoad = {
      callbacks: [{ onLoad, onProgress, onError }],
      abortCurrent: () => {},
      cancelled: false,
    };
    inFlightMap.set(dedupeKey, entry);

    const priority = isPriorityAssetUrl(resolvedUrl);
    const abortSignals: AbortSignal[] = [];
    if (this._abortController?.signal) abortSignals.push(this._abortController.signal);
    if (outerManager.abortController?.signal)
      abortSignals.push(outerManager.abortController.signal);
    const isAborted = (): boolean => entry.cancelled || abortSignals.some((s) => s.aborted);

    let settled = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const cleanupAbortListeners = (): void => {
      for (const signal of abortSignals) {
        signal.removeEventListener('abort', handleAbort);
      }
    };

    const settleSuccess = (data: string | ArrayBuffer): void => {
      if (settled) return;
      settled = true;
      if (retryTimer !== undefined) {
        clearTimeout(retryTimer);
        retryTimer = undefined;
      }
      cleanupAbortListeners();
      inFlightMap.delete(dedupeKey);
      const callbacks = entry.callbacks;
      try {
        for (let i = 0; i < callbacks.length; i += 1) {
          try {
            callbacks[i].onLoad?.(data);
          } catch (callbackError) {
            console.error(
              '[MillOS Startup] Asset onLoad callback error:',
              resolvedUrl,
              callbackError
            );
          }
        }
      } finally {
        outerManager.itemEnd(resolvedUrl);
      }
    };

    const settleError = (error: unknown): void => {
      if (settled) return;
      settled = true;
      if (retryTimer !== undefined) {
        clearTimeout(retryTimer);
        retryTimer = undefined;
      }
      cleanupAbortListeners();
      inFlightMap.delete(dedupeKey);
      if (!isAbortError(error) && !isInvalidUrlError(error)) {
        console.error('[MillOS Startup] Asset failed after retries:', resolvedUrl, error);
      }
      const callbacks = entry.callbacks;
      try {
        for (let i = 0; i < callbacks.length; i += 1) {
          try {
            callbacks[i].onError?.(error);
          } catch (callbackError) {
            console.error(
              '[MillOS Startup] Asset onError callback error:',
              resolvedUrl,
              callbackError
            );
          }
        }
      } finally {
        outerManager.itemError(resolvedUrl);
        outerManager.itemEnd(resolvedUrl);
      }
    };

    const handleAbort = (): void => {
      entry.cancelled = true;
      if (retryTimer !== undefined) {
        clearTimeout(retryTimer);
        retryTimer = undefined;
        settleError(new DOMException('The operation was aborted.', 'AbortError'));
        return;
      }
      entry.abortCurrent();
    };
    for (const signal of abortSignals) {
      signal.addEventListener('abort', handleAbort, { once: true });
    }

    outerManager.itemStart(resolvedUrl);

    const runAttempt = (attempt: number): void => {
      if (isAborted()) {
        settleError(new DOMException('The operation was aborted.', 'AbortError'));
        return;
      }

      void acquireSlot(priority).then((releaseSlot) => {
        if (isAborted()) {
          releaseSlot();
          settleError(new DOMException('The operation was aborted.', 'AbortError'));
          return;
        }

        const attemptLoader = new THREE.FileLoader(createSilentManager(outerManager));
        attemptLoader.setResponseType(responseType);
        attemptLoader.setMimeType(mimeType);
        attemptLoader.setRequestHeader(requestHeader);
        attemptLoader.setWithCredentials(withCredentials);
        entry.abortCurrent = () => attemptLoader.abort();

        let attemptSettled = false;
        const onAttemptError = (error: unknown): void => {
          if (attemptSettled) return;
          attemptSettled = true;
          entry.abortCurrent = () => {};
          releaseSlot();

          if (attempt < maxAttempts && !isAborted() && isRetryableAssetError(error)) {
            const delayMs = computeRetryDelayMs(baseDelayMs, attempt - 1);
            retryTimer = setTimeout(() => {
              retryTimer = undefined;
              runAttempt(attempt + 1);
            }, delayMs);
            return;
          }
          settleError(error);
        };

        try {
          baseFileLoad.call(
            attemptLoader,
            resolvedUrl,
            (data) => {
              if (attemptSettled) return;
              attemptSettled = true;
              entry.abortCurrent = () => {};
              releaseSlot();
              settleSuccess(data);
            },
            (event) => {
              const callbacks = entry.callbacks;
              for (let i = 0; i < callbacks.length; i += 1) {
                try {
                  callbacks[i].onProgress?.(event);
                } catch (callbackError) {
                  console.error(
                    '[MillOS Startup] Asset onProgress callback error:',
                    resolvedUrl,
                    callbackError
                  );
                }
              }
            },
            onAttemptError
          );
        } catch (syncError) {
          onAttemptError(syncError);
        }
      });
    };

    runAttempt(1);
    return undefined;
  };

  THREE.ImageLoader.prototype.load = function patchedImageLoad(
    this: THREE.ImageLoader,
    url: string,
    onLoad?: (image: HTMLImageElement) => void,
    onProgress?: (event: ProgressEvent) => void,
    onError?: (err: unknown) => void
  ): HTMLImageElement {
    const withPath = this.path !== undefined ? this.path + url : url;
    const resolvedUrl = this.manager.resolveURL(withPath);

    if (isInlineUrl(resolvedUrl)) {
      return baseImageLoad.call(this, url, onLoad, onProgress, onError);
    }

    const cached = THREE.Cache.get(`image:${resolvedUrl}`) as HTMLImageElement | undefined;
    if (cached !== undefined && cached.complete === true && cached.naturalWidth > 0) {
      return baseImageLoad.call(this, url, onLoad, onProgress, onError);
    }

    const outerManager = this.manager;
    const inFlightMap = getImageMap(outerManager);
    const existing = inFlightMap.get(resolvedUrl);
    if (existing) {
      existing.callbacks.push({ onLoad, onError });
      return existing.image;
    }

    const image = document.createElementNS(
      'http://www.w3.org/1999/xhtml',
      'img'
    ) as HTMLImageElement;
    if (this.crossOrigin !== undefined) {
      image.crossOrigin = this.crossOrigin;
    }

    const entry: ActiveImageLoad = {
      image,
      callbacks: [{ onLoad, onError }],
    };
    inFlightMap.set(resolvedUrl, entry);
    THREE.Cache.add(`image:${resolvedUrl}`, image);
    outerManager.itemStart(resolvedUrl);

    const priority = isPriorityAssetUrl(resolvedUrl);

    const runAttempt = (attempt: number): void => {
      void acquireSlot(priority).then((releaseSlot) => {
        let attemptSettled = false;
        const removeListeners = (): void => {
          image.removeEventListener('load', handleLoad, false);
          image.removeEventListener('error', handleError, false);
        };

        const handleLoad = (): void => {
          if (attemptSettled) return;
          attemptSettled = true;
          removeListeners();
          releaseSlot();
          inFlightMap.delete(resolvedUrl);
          const callbacks = entry.callbacks;
          try {
            for (let i = 0; i < callbacks.length; i += 1) {
              try {
                callbacks[i].onLoad?.(image);
              } catch (callbackError) {
                console.error(
                  '[MillOS Startup] Image onLoad callback error:',
                  resolvedUrl,
                  callbackError
                );
              }
            }
          } finally {
            outerManager.itemEnd(resolvedUrl);
          }
        };

        const handleError = (event: unknown): void => {
          if (attemptSettled) return;
          attemptSettled = true;
          removeListeners();
          releaseSlot();
          if (attempt < maxAttempts) {
            const delayMs = computeRetryDelayMs(baseDelayMs, attempt - 1);
            setTimeout(() => {
              // Detach listeners before resetting src so clearing src never emits a spurious error.
              image.src = '';
              runAttempt(attempt + 1);
            }, delayMs);
            return;
          }
          THREE.Cache.remove(`image:${resolvedUrl}`);
          inFlightMap.delete(resolvedUrl);
          console.error('[MillOS Startup] Image failed after retries:', resolvedUrl);
          const callbacks = entry.callbacks;
          try {
            for (let i = 0; i < callbacks.length; i += 1) {
              try {
                callbacks[i].onError?.(event);
              } catch (callbackError) {
                console.error(
                  '[MillOS Startup] Image onError callback error:',
                  resolvedUrl,
                  callbackError
                );
              }
            }
          } finally {
            outerManager.itemError(resolvedUrl);
            outerManager.itemEnd(resolvedUrl);
          }
        };

        image.addEventListener('load', handleLoad, false);
        image.addEventListener('error', handleError, false);
        image.src = resolvedUrl;
      });
    };

    runAttempt(1);
    return image;
  };
}

/** Restores Three.js prototype loaders. For test teardown only. */
export function uninstallAssetFetchRetryForTests(): void {
  if (!installed) return;
  if (originalFileLoad) THREE.FileLoader.prototype.load = originalFileLoad;
  if (originalImageLoad) THREE.ImageLoader.prototype.load = originalImageLoad;
  originalFileLoad = null;
  originalImageLoad = null;
  installed = false;
}
