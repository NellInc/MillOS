import { expect, it } from 'vitest';
import { SunShaftEffect } from '../environment/SunShafts';
import { SKYLIGHT_Z, SKYLIGHT_TIE_HEIGHT, deckPoint, skylightLocalX } from './roofDaylight';
import { aperture, roofPlane, ROOF_MASK_GLSL, ROOF_REFLECTION_GLSL } from './roofMask';

it('projects through the same two banks of skylights for shafts and reflected light', () => {
  const effect = new SunShaftEffect();
  expect(effect.getFragmentShader()).toContain(ROOF_MASK_GLSL);
  for (const z of SKYLIGHT_Z) expect(ROOF_MASK_GLSL).toContain(z.toFixed(5));
  for (const side of [-1, 1] as const) {
    const centre = deckPoint(side, skylightLocalX(side));
    expect(Math.abs(centre.x)).toBe(aperture.x);
    expect(centre.y + SKYLIGHT_TIE_HEIGHT).toBe(roofPlane);
  }
  expect(ROOF_REFLECTION_GLSL).toContain(roofPlane.toFixed(5));
  expect(ROOF_REFLECTION_GLSL).toContain('millRoofMask(hit, blur)');
  effect.dispose();
});
