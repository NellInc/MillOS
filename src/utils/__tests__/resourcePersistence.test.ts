import { describe, expect, it } from 'vitest';
import {
  getGPUSettings,
  persistTexture,
  removePersistedResource,
  saveGPUSettings,
  suspendResourcePersistence,
} from '../resourcePersistence';

describe('resource persistence', () => {
  it('ignores invalid GPU setting values instead of clobbering valid persisted settings', () => {
    localStorage.removeItem('millos-gpu-settings');
    saveGPUSettings({ memoryBudget: 512, lodDistanceMultiplier: 1.5, lastQuality: 'high' });
    saveGPUSettings({ memoryBudget: Number.NaN, lodDistanceMultiplier: -2, lastQuality: '' });

    const loaded = getGPUSettings();
    expect(loaded.memoryBudget).toBe(512);
    expect(loaded.lodDistanceMultiplier).toBe(1.5);
    expect(loaded.lastQuality).toBe('high');
  });

  it('stops writing once Reset Simulation has suspended it', () => {
    saveGPUSettings({ lastQuality: 'high' });
    persistTexture('wood', '/textures/wood.jpg', 'test');
    expect(localStorage.getItem('millos-gpu-settings')).toContain('high');
    expect(localStorage.getItem('millos-gpu-resources')).toContain('wood');

    suspendResourcePersistence();
    localStorage.removeItem('millos-gpu-settings');
    localStorage.removeItem('millos-gpu-resources');
    saveGPUSettings({ lastQuality: 'low' });
    persistTexture('stone', '/textures/stone.jpg', 'test');
    removePersistedResource('wood');

    expect(localStorage.getItem('millos-gpu-settings')).toBeNull();
    expect(localStorage.getItem('millos-gpu-resources')).toBeNull();
  });
});
