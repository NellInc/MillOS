import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  installAssetFetchRetry,
  isRetryableAssetError,
  uninstallAssetFetchRetryForTests,
} from './assetFetchRetry';

describe('assetFetchRetry', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    THREE.Cache.clear();
  });

  afterEach(() => {
    uninstallAssetFetchRetryForTests();
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('classifies retryable vs non-retryable errors accurately', () => {
    expect(isRetryableAssetError(new TypeError('Failed to fetch'))).toBe(true);
    expect(isRetryableAssetError({ response: { status: 503 } })).toBe(true);
    expect(isRetryableAssetError({ response: { status: 429 } })).toBe(true);
    expect(isRetryableAssetError({ response: { status: 502 } })).toBe(true);
    expect(isRetryableAssetError({ response: { status: 404 } })).toBe(false);
    expect(isRetryableAssetError({ response: { status: 403 } })).toBe(false);
    expect(isRetryableAssetError(new DOMException('aborted', 'AbortError'))).toBe(false);
  });

  it('retries transient FileLoader 503 and network errors without firing manager.itemError', async () => {
    installAssetFetchRetry({ maxAttempts: 3, baseDelayMs: 5, maxConcurrent: 4 });

    let calls = 0;
    globalThis.fetch = vi.fn(async () => {
      calls += 1;
      if (calls === 1) {
        return new Response('busy', { status: 503, statusText: 'Service Unavailable' });
      }
      if (calls === 2) {
        throw new TypeError('ERR_HTTP2_PROTOCOL_ERROR');
      }
      return new Response('ok-glb-bytes', { status: 200 });
    }) as unknown as typeof fetch;

    const manager = new THREE.LoadingManager();
    const onStart = vi.fn();
    const onEnd = vi.fn();
    const onError = vi.fn();
    manager.itemStart = onStart;
    manager.itemEnd = onEnd;
    manager.itemError = onError;

    const loader = new THREE.FileLoader(manager);
    const data = await new Promise<string | ArrayBuffer>((resolve, reject) => {
      loader.load('http://localhost:3000/models/test-silo.glb', resolve, undefined, reject);
    });

    expect(data).toBe('ok-glb-bytes');
    expect(calls).toBe(3);
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
  });

  it('fails fast on HTTP 404 without retrying and reports itemError once', async () => {
    installAssetFetchRetry({ maxAttempts: 3, baseDelayMs: 5, maxConcurrent: 4 });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    let calls = 0;
    globalThis.fetch = vi.fn(async () => {
      calls += 1;
      return new Response('missing', { status: 404, statusText: 'Not Found' });
    }) as unknown as typeof fetch;

    const manager = new THREE.LoadingManager();
    const onStart = vi.fn();
    const onEnd = vi.fn();
    const onError = vi.fn();
    manager.itemStart = onStart;
    manager.itemEnd = onEnd;
    manager.itemError = onError;

    const loader = new THREE.FileLoader(manager);
    await expect(
      new Promise<string | ArrayBuffer>((resolve, reject) => {
        loader.load('http://localhost:3000/models/missing.glb', resolve, undefined, reject);
      })
    ).rejects.toThrow();

    expect(calls).toBe(1);
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalledTimes(1);
  });

  it('caps concurrent FileLoader fetches and prioritizes draco decoder files', async () => {
    installAssetFetchRetry({ maxAttempts: 2, baseDelayMs: 5, maxConcurrent: 2 });

    let inFlight = 0;
    let peakInFlight = 0;
    const startedOrder: string[] = [];
    const resolvers: Array<() => void> = [];

    globalThis.fetch = vi.fn((input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      startedOrder.push(url);
      inFlight += 1;
      peakInFlight = Math.max(peakInFlight, inFlight);
      return new Promise<Response>((resolve) => {
        resolvers.push(() => {
          inFlight -= 1;
          resolve(new Response('ok', { status: 200 }));
        });
      });
    }) as unknown as typeof fetch;

    const manager = new THREE.LoadingManager();
    const loader = new THREE.FileLoader(manager);
    const loadOne = (url: string) =>
      new Promise<string | ArrayBuffer>((resolve, reject) => {
        loader.load(url, resolve, undefined, reject);
      });

    const p1 = loadOne('http://localhost:3000/models/a.glb');
    const p2 = loadOne('http://localhost:3000/models/b.glb');
    const p3 = loadOne('http://localhost:3000/models/c.glb');
    const p4 = loadOne('http://localhost:3000/draco/draco_decoder.wasm');

    // Allow microtasks for initial slot acquisition.
    await Promise.resolve();
    await Promise.resolve();
    expect(peakInFlight).toBe(2);
    expect(startedOrder).toHaveLength(2);

    // Finish all queued fetches step by step.
    while (resolvers.length > 0 || startedOrder.length < 4) {
      const next = resolvers.shift();
      if (next) next();
      await new Promise((r) => setTimeout(r, 0));
    }

    await Promise.all([p1, p2, p3, p4]);
    expect(peakInFlight).toBe(2);
    // The priority draco asset must start before the queued c.glb model.
    expect(startedOrder[2]).toContain('/draco/draco_decoder.wasm');
    expect(startedOrder[3]).toContain('/models/c.glb');
  });

  it('retries ImageLoader on transient image error without firing manager.itemError', async () => {
    installAssetFetchRetry({ maxAttempts: 3, baseDelayMs: 5, maxConcurrent: 4 });

    const manager = new THREE.LoadingManager();
    const onStart = vi.fn();
    const onEnd = vi.fn();
    const onError = vi.fn();
    manager.itemStart = onStart;
    manager.itemEnd = onEnd;
    manager.itemError = onError;

    const loader = new THREE.ImageLoader(manager);
    let loadedImage: HTMLImageElement | null = null;
    const done = new Promise<HTMLImageElement>((resolve, reject) => {
      loadedImage = loader.load('/textures/test-albedo.png', resolve, undefined, reject);
    });

    await new Promise((r) => setTimeout(r, 0));
    expect(loadedImage).not.toBeNull();
    // Simulate a transient network/image error on attempt 1.
    loadedImage!.dispatchEvent(new Event('error'));
    // Wait past the retry backoff, then succeed on attempt 2.
    await new Promise((r) => setTimeout(r, 20));
    loadedImage!.dispatchEvent(new Event('load'));

    const resolved = await done;
    expect(resolved).toBe(loadedImage);
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
  });

  it('settles with AbortError and clears in-flight state when aborted during retry backoff', async () => {
    installAssetFetchRetry({ maxAttempts: 3, baseDelayMs: 500, maxConcurrent: 4 });

    let calls = 0;
    globalThis.fetch = vi.fn(async () => {
      calls += 1;
      if (calls === 1) {
        return new Response('busy', { status: 503, statusText: 'Service Unavailable' });
      }
      return new Response('recovered-glb-bytes', { status: 200 });
    }) as unknown as typeof fetch;

    const manager = new THREE.LoadingManager();
    const onStart = vi.fn();
    const onEnd = vi.fn();
    const onError = vi.fn();
    manager.itemStart = onStart;
    manager.itemEnd = onEnd;
    manager.itemError = onError;

    const loader = new THREE.FileLoader(manager);
    const url = 'http://localhost:3000/models/abort-backoff.glb';
    const abortedLoad = new Promise<string | ArrayBuffer>((resolve, reject) => {
      loader.load(url, resolve, undefined, reject);
    });

    // Wait for attempt 1's 503 response to schedule the 500 ms retry backoff timer.
    await new Promise((r) => setTimeout(r, 20));
    expect(calls).toBe(1);

    loader.abort();

    await expect(abortedLoad).rejects.toMatchObject({ name: 'AbortError' });
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledTimes(1);

    // Subsequent load of the same URL must not be wedged in the in-flight dedupe map.
    const nextLoader = new THREE.FileLoader(manager);
    const data = await new Promise<string | ArrayBuffer>((resolve, reject) => {
      nextLoader.load(url, resolve, undefined, reject);
    });
    expect(data).toBe('recovered-glb-bytes');
    expect(calls).toBe(2);
    expect(onStart).toHaveBeenCalledTimes(2);
    expect(onEnd).toHaveBeenCalledTimes(2);
  });
});
