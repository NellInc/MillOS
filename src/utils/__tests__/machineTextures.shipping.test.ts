import { existsSync } from 'node:fs';
import { TextureLoader } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MACHINE_TEXTURE_FOLDERS,
  SHIP_MACHINE_TEXTURES,
} from '../../constants/machineTextureShipping';
import {
  GRAPHICS_PRESETS,
  sanitizeGraphicsSettings,
  useGraphicsStore,
} from '../../stores/graphicsStore';
import { getModelTextures } from '../machineTextures';

describe('the machine texture set and the build', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    useGraphicsStore.setState({ graphics: GRAPHICS_PRESETS.medium });
  });

  it('ships as soon as any quality tier wants it', () => {
    const wanted = Object.values(GRAPHICS_PRESETS).some((tier) => tier.enableMachineTextures);
    expect(SHIP_MACHINE_TEXTURES || !wanted).toBe(true);
  });

  it('names folders that exist, so a rename cannot bring 18 MB back unseen', () => {
    for (const folder of MACHINE_TEXTURE_FOLDERS) {
      expect(existsSync(`public/${folder}`), folder).toBe(true);
    }
  });

  it('asks for no file it does not ship, even with the setting v0.20 saved', () => {
    const load = vi.spyOn(TextureLoader.prototype, 'load').mockImplementation(() => {
      throw new Error('a machine texture was requested');
    });
    const graphics = sanitizeGraphicsSettings({ quality: 'high', enableMachineTextures: true });
    expect(graphics.enableMachineTextures).toBe(true);
    useGraphicsStore.setState({ graphics });
    const maps = getModelTextures('conveyor', '512');
    if (SHIP_MACHINE_TEXTURES) return;
    expect(load).not.toHaveBeenCalled();
    expect(maps).toEqual({ roughness: null, normal: null, ao: null });
  });
});
