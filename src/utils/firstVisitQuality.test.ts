import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyFirstVisitQuality, isWeakDevice } from './firstVisitQuality';
import { getStorageStats } from './resourcePersistence';

describe('blocked storage resilience', () => {
  const originalLocalStorageDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'localStorage'
  );

  afterEach(() => {
    if (originalLocalStorageDescriptor) {
      Object.defineProperty(globalThis, 'localStorage', originalLocalStorageDescriptor);
    }
    vi.restoreAllMocks();
  });

  it('applyFirstVisitQuality does not throw when reading globalThis.localStorage throws SecurityError', () => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('Blocked storage', 'SecurityError');
      },
    });

    expect(() =>
      applyFirstVisitQuality(undefined, () => ({ renderer: 'SwiftShader', cores: 2 }))
    ).not.toThrow();
    expect(applyFirstVisitQuality(undefined, () => ({ renderer: 'SwiftShader', cores: 2 }))).toBe(
      false
    );
  });

  it('getStorageStats does not throw when localStorage.getItem throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked storage', 'SecurityError');
    });

    expect(() => getStorageStats()).not.toThrow();
    expect(getStorageStats()).toEqual({
      resourceCount: 0,
      estimatedSize: '0.0 KB',
      oldestResource: null,
    });
  });

  it('identifies weak devices by renderer, memory, or core count', () => {
    expect(isWeakDevice({ renderer: 'Google SwiftShader' })).toBe(true);
    expect(isWeakDevice({ renderer: 'Apple M1 Max', deviceMemoryGb: 4 })).toBe(true);
    expect(isWeakDevice({ renderer: 'Apple M1 Max', cores: 4 })).toBe(true);
    expect(isWeakDevice({ renderer: 'Apple M1 Max', deviceMemoryGb: 32, cores: 10 })).toBe(false);
  });
});
