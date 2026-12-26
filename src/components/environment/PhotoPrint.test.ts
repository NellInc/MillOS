import { afterEach, expect, it } from 'vitest';
import { ExposureEffect, PrintEffect } from './PhotoPrint';
import {
  isPostProcessingActive,
  GRAPHICS_PRESETS,
  sanitizeGraphicsSettings,
  useGraphicsStore,
} from '../../stores/graphicsStore';

const original = useGraphicsStore.getState().graphics;
afterEach(() => useGraphicsStore.setState({ graphics: original }));

it('makes a low-tier photo usable without turning on unrelated effects', () => {
  const preset = GRAPHICS_PRESETS.low;
  expect(isPostProcessingActive(preset)).toBe(false);
  for (const name of ['enableTemporalAA', 'enableLightShafts', 'enablePhotoMode']) {
    expect(isPostProcessingActive({ ...preset, [name]: true })).toBe(true);
  }
  for (const preset of Object.values(GRAPHICS_PRESETS)) {
    expect(
      preset.enablePhotoMode ||
        preset.enableJointRelief ||
        preset.enableTemporalAA ||
        preset.enableDenseGroves ||
        preset.enableHybridLighting
    ).toBe(false);
  }
});

it('clamps saved and live exposure and updates the print without replacing the effects', () => {
  const { setGraphicsSetting } = useGraphicsStore.getState();
  const exposure = new ExposureEffect();
  const print = new PrintEffect();
  setGraphicsSetting('photoExposure', -3);
  setGraphicsSetting('photoSilver', true);
  exposure.update();
  print.update();
  expect(exposure.uniforms.get('stops')!.value).toBe(-2);
  expect(print.uniforms.get('silver')!.value).toBe(1);
  expect(sanitizeGraphicsSettings({ photoExposure: 8 }).photoExposure).toBe(2);
  expect(sanitizeGraphicsSettings({ photoExposure: NaN }).photoExposure).toBe(0);
  exposure.dispose();
  print.dispose();
});
