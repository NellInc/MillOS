import { describe, expect, it } from 'vitest';
import type * as THREE from 'three';
import { GPUResourceManager } from '../GPUResourceManager';
import { sanitizeNumber } from '../sanitize';

describe('sanitizeNumber and GPUResourceManager edge guards', () => {
  it('sanitizeNumber never returns a non-finite fallback for non-numeric inputs', () => {
    expect(sanitizeNumber(null, { fallback: Number.NaN })).toBe(0);
    expect(sanitizeNumber(undefined, { fallback: Number.POSITIVE_INFINITY })).toBe(0);
    expect(sanitizeNumber({}, { fallback: Number.NEGATIVE_INFINITY })).toBe(0);
    expect(sanitizeNumber(null, { fallback: 7 })).toBe(7);
  });

  it('GPUResourceManager keeps memory estimates finite on corrupt dimensions and prototype types', () => {
    const manager = new GPUResourceManager();
    const badTexture = {
      image: { width: Number.POSITIVE_INFINITY, height: -512 },
      dispose: () => {},
    } as unknown as THREE.Texture;
    const badTarget = {
      width: Number.NaN,
      height: -100,
      depthBuffer: true,
      dispose: () => {},
    } as unknown as THREE.WebGLRenderTarget;
    const protoResource = { dispose: () => {} } as unknown as THREE.Material;

    manager.register('texture', badTexture, 'test');
    manager.register('renderTarget', badTarget, 'test');
    manager.register('toString' as never, protoResource, 'test');

    const usage = manager.getMemoryUsage();
    expect(Number.isFinite(usage.textures.bytes)).toBe(true);
    expect(usage.textures.bytes).toBeGreaterThan(0);
    expect(usage.renderTargets.bytes).toBe(0);
    expect(Number.isFinite(usage.total.bytes)).toBe(true);
    expect(Number.isFinite(usage.total.budgetPercent)).toBe(true);
    manager.disposeAll();
  });
});
